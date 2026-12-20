import {attribute, uint, uniformArray, varying, storage, instanceIndex, uniform, vec2, mix,
  vec3, vec4, modelViewMatrix, cameraProjectionMatrix, positionGeometry, modelViewProjection,
  Fn, If, varyingProperty} from 'three/tsl';
import {createSettling,PARCELS} from './grain-settle.js';
import {hydro,createWetPages,waterCode,immerse} from './grain-water.js';

// Positions and remaining seconds (negative while bound), velocities and
// material + tint. Each point owns eight floats, including at full capacity.
const materials=['sand','snow','grass','leaf','petal','water','ice','fire','ash','dust','wood'];
const dark=[0x86532e,0x859ab0,0x344520,0x233c20,0x8f3425,0x3389a3,0x6494af,0xed4815,0x543f35,0x785634,0x58372b];
const colors=[0xdeb373,0xeff6ff,0x93913e,0x738038,0xdc934a,0xe5ffff,0xc6ecfa,0xffc349,0x987969,0xb78b50,0xcb9056];
const modes=['idle','whirl','gather','lift','push','crush','throw','drift','fire','rain','ice','impact','splash','vine'];
const batch=16, extra=16+8*batch, air=extra+4, travel=air+4, profiles=travel+4;
const waterProfiles=profiles+4*materials.length,lake=waterProfiles+hydro.length,patch=lake+4+10*8;
const zones=patch+4,size=zones+20;
// Drag per second, downward acceleration, restitution and wind coupling.
// Gravity acts on all solid particles. Drag creates different terminal
// velocities. Heat provides buoyancy for fire and suspended ash.
const aero=[
  .46,9.81,.19,.72,   2.86,9.81,.025,.95,  1.97,9.81,.08,1.08,
  2.7,9.81,.09,1.10,  4.35,9.81,.055,1.2,  .4,9.81,.02,.8,
  .21,9.81,.6,.55,    1.52,-5.1,.03,1.2,  3.8,2.5,.05,1.14,
  3.68,3.7,.04,1.06,  .88,9.81,.24,.79
];
function groundType(world){
  return world.biome==='snow'?1:world.biome==='dunes'?0:world.biome==='jungle'?3:2;
}
const gpuCode=({cols=513,rows=513})=>/* wgsl */`
struct Source { origin:vec4f, shape:vec4f }
struct Frame {
  center:vec4f, heading:vec4f, tick:vec4f, span:vec4f, sources:array<Source,16>, bed:vec4f,
  air:vec4f, travel:vec4f, profiles:array<vec4f,${materials.length}>,
  hydro:array<vec4f,${materials.length}>,lake:vec4f,surge:array<vec4f,20>,clearance:vec4f,
  clockCenter:vec4f,localTime:vec4f,gravity:array<vec4f,3>
}
@group(0) @binding(0) var<uniform> f:Frame;
@group(0) @binding(1) var<storage,read_write> places:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> motion:array<vec4f>;
@group(0) @binding(3) var<storage,read> heights:array<f32>;
@group(0) @binding(4) var<storage,read_write> counts:array<atomic<u32>>;
@group(0) @binding(5) var<storage,read_write> parcels:array<vec4u>;
${waterCode(cols,rows)}
fn hash(i:u32)->u32{
  var v=i*747796405u+2891336453u;
  v=((v>>((v>>28u)+4u))^v)*277803737u;
  return (v>>22u)^v;
}
fn rand(i:u32)->f32{return f32(hash(i)&0xffffffu)*.000000059604644775;}
fn surface(p:vec2f)->vec3f{
  let c=clamp(p*.5,vec2f(0),vec2f(${cols-1}.0,${rows-1}.0)-vec2f(.001));
  let d=fract(c);
  let i=u32(c.x)+${cols}u*u32(c.y);
  let near=d.x+d.y<=1.;
  let a=heights[select(i+${cols+1}u,i,near)];
  let b=heights[i+1u];let c0=heights[i+${cols}u];
  if (near) {
    return vec3f(a+d.x*(b-a)+d.y*(c0-a),.5*(b-a),.5*(c0-a));
  }
  return vec3f(a+(1.-d.x)*(c0-a)+(1.-d.y)*(b-a),.5*(a-c0),.5*(a-b));
}
fn cellAt(p:vec2f)->u32{
  if(any(p<vec2f(1.))||any(p>vec2f(${2*cols-3}.,${2*rows-3}.))){return 0u;}
  let cell=vec2u(p*.5+.5);
  return cell.x+${cols}u*cell.y;
}
fn clipSpeed(v:vec3f,limit:f32)->vec3f{
  return v*min(1.,limit*inverseSqrt(max(dot(v,v),.001)));
}
@compute @workgroup_size(128)
fn simulate(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  if(i>=u32(f.span.w)){return;}
  var dt=f.tick.x;
  let t=f.tick.y;
  let mode=u32(f.tick.z);
  let strength=f.heading.w;
  let radius=f.center.w;
  let center=f.center.xyz;
  var p=places[i];
  // The ring wraps at most once per step. Most slots are outside the
  // write span, especially while flying above an earlier impact.
  var lane=0u;
  var spawn=false;
  if(f.span.y>0.){
    let start=u32(f.span.x);
    lane=select(i,i+arrayLength(&places),i<start)-start;
    spawn=lane<u32(f.span.y);
    if(spawn&&i<u32(f.travel.w)&&p.w!=0.){
      // Keep local recaptures. Reserve an eighth for new spray and sparks.
      let nearby=mode==2u&&dot(center-p.xyz,center-p.xyz)<1.4*radius*radius;
      if(nearby||p.w<0.){spawn=(hash(i+873u)&7u)==0u;}
    }
  }
  if(!spawn&&p.w==0.){return;}
  let sampleGrain=f.bed.x>=0.&&(i&u32(f.bed.z))==0u;
  let parcel=i>>u32(f.bed.y);
  var v:vec4f;
  if(spawn){
    var j=0u;
    while(j+1u<u32(f.span.z)&&lane>=u32(f.sources[j].origin.w)){j++;}
    let src=f.sources[j];
    let seed=i+u32(f.tick.w)*1103515245u;
    let a=rand(seed)*6.283185;
    let dir=vec2f(cos(a),sin(a));
    let offset=dir*(src.shape.z*sqrt(rand(seed+434u)));
    let xz=src.origin.xz+offset;
    let q=rand(seed+133u);
    var kind=src.shape.x;
    if(kind==2.||kind==3.){
      kind=select(kind,9.,q>.84);
      kind=select(kind,4.,q>.965);
    }
    var y=src.origin.y+.3*q;
    if(src.shape.w==1.){
      let bed=surface(xz).x;
      // Whirl and gravity draw from the actual shoreline. Rain and
      // explicit impact sources keep their assigned materials.
      let pool=waterAt(xz,bed,0.);
      if(bed<pool.x&&mode<=5u){kind=select(5.,6.,pool.y>0.);}
      y=max(pool.x,bed)+.09+.28*q;
    }
    if(sampleGrain){
      let pickup=select(0u,cellAt(xz),src.shape.w==1.&&kind==f.bed.x);
      parcels[parcel]=vec4u(pickup,0u,u32(f.tick.w)+1u,u32(f.bed.w));
    }
    if(src.shape.w==2.){y+=q*11.;}
    if(src.shape.w==3.){y+=q*26.;}
    let force=src.shape.y*(.4+.6*rand(seed+79u));
    let h=force*(.16+.84*q);
    let lift=select(force*(1.5-q),-force,src.shape.w==2.);
    let seconds=select(17.+13.*rand(seed+83u),.6+1.5*q,kind==7.);
    p=vec4f(xz.x,y,xz.y,seconds);
    v=vec4f(h*dir.x,lift,h*dir.y,kind+.01+.97*rand(seed+7u));
    if(src.shape.w==3.){
      // Raindrops enter with downwind velocity. They do not fan
      // radially outward from the centre like a hand-cast water jet.
      v=vec4f(f.air.x*.69+dir.x*.78,-force,f.air.z*.69+dir.y*.78,v.w);
    }
  }else{
    v=motion[i];
  }
  var kind=u32(v.w);
  let tint=fract(v.w);
  if(f.clockCenter.w>0.){
    let zone=distance(p.xyz,f.clockCenter.xyz)/f.clockCenter.w;
    dt=min(.085,dt*mix(f.localTime.x,1.,smoothstep(.5,1.,zone)));
  }
  var gravity=1.;
  for(var j=0u;j<u32(f.localTime.y);j++){
    let g=f.gravity[j];
    let offset=(p.xz-g.xy)*g.z;
    gravity+=g.w*clamp(3.*(1.-dot(offset,offset)),0.,1.);
  }
  let delta=center-p.xyz;
  let dist2=dot(delta,delta);
  let held=p.w<0.;
  var bound=false;
  var life=abs(p.w)-dt;
  var speed=v.xyz;
  var point=p.xyz;
  // Freeze the existing droplet in place, keeping its incoming momentum.
  // It gets one solid impact response from now on, even outside the field.
  if(mode==10u&&kind==5u&&dist2<radius*radius){
    v.w+=1.;kind=6u;
    speed.y=min(speed.y,-4.-6.*tint);
    life=max(life,7.+4.*tint);
  }
  if(mode==8u&&dist2<radius*radius){
    if(kind==6u){kind=5u;v.w=5.+tint;}
    else if((kind>=2u&&kind<=4u)||kind==10u){kind=8u;v.w=8.+tint;speed.y+=2.+tint;}
  }
  let plant=kind>=2u&&kind<=4u;
  let flame=kind==7u;
  let floating=plant||kind==1u||kind==8u||kind==9u;
  // A sampled bulk parcel represents the soil. The suspended dust
  // fraction is too light to move a full parcel across the landscape.
  let fine=!sampleGrain&&(floating||kind==0u)&&i<arrayLength(&places)/4u&&tint<.27;
  let grain=f.profiles[kind];
  let gust=f.air.w;
  // Leave the camera out of the wind field. Neighbouring grains sample
  // the same eddy, but tumble at slightly different rates.
  var breeze=f.air.xyz;
  if(!held&&(floating||fine)){
    let eddy=1.-4.*abs(fract(.028*point.x-.042*point.z+.15*t)-.5);
    let flutter=1.-4.*abs(fract(t*(.37+.58*tint)+tint)-.5);
    let flow=vec3f(1.5*flutter-.83*eddy,flutter*.72+eddy*.63,1.7*eddy-.82*flutter+1.95*(tint-.5));
    breeze+=flow*(1.+.56*gust);
  }
  let drag=select(grain.x*(.82+.38*tint),4.1,fine);
  let weight=select(grain.y,1.75+gust*1.4,fine)*clamp(gravity,-.1,5.);
  speed=(speed+dt*(drag*breeze-vec3f(0,weight,0)))/(1.+dt*drag);
  if((mode==9u||mode==10u)&&flame&&dist2<radius*radius){life=min(life,.15);}
  if(mode==2u&&(dist2<radius*radius*1.4||held)){
    // Each orbit has its own angular speed, latitude and interior radius.
    let a=6.283185*tint+t*(.7+.6*rand(i+42u));
    let y=rand(i+52u)*2.-1.;
    let s=sqrt(max(0.,1.-y*y));
    let ball=clamp(.09*radius,.68,2.25)*(.74+.26*strength)*(1.-.28*f.localTime.z);
    let offset=vec3f(s*cos(a),y,s*sin(a))*ball*pow(.01+.99*rand(i+5u),.33333);
    let gap=delta+offset;
    bound=true;
    if(!held&&sampleGrain&&f32(kind)==f.bed.x&&parcels[parcel].y!=0u){
      // A settled parcel can travel again. Its next debit is from the
      // latest landing, never from the original dune a second time.
      parcels[parcel]=vec4u(parcels[parcel].y,0u,u32(f.tick.w)+1u,u32(f.bed.w));
    }
    life=max(life,17.+13.*rand(i+83u));
    let chase=clipSpeed(gap*(7.+strength*6.),(18.+3.*radius)*(.42+.58*grain.w));
    speed=mix(speed,chase,min(1.,dt*(10.+6.*grain.w)));
  }else if(held&&(mode==11u||mode==12u)){
    // One contact impulse, then normal flight. Break outwards off stone
    // or kick a shorter, heavier fan back up from the water.
    let wet=mode==12u;
    let a=rand(i+9u)*6.283185;
    let s=(3.+rand(i+43u)*10.)*select(1.,.83,wet);
    let rebound=select(-6.,1.5,wet);
    speed=f.heading.xyz*rebound+vec3f(s*cos(a),s*(.38+rand(i+173u))*select(1.,.55,wet),s*sin(a));
    if(wet&&kind==5u){life=min(life,1.6);}
  }else if(held&&(mode==6u||mode==7u)){
    // Strands peel independently. A flick retains forward momentum while
    // a gentle release eventually falls under the local drift.
    let blast=mode==6u;
    let peel=select(select(.16,.28,kind==0u),.04,kind==1u)+select(.71,.81,kind==1u)*rand(i+77u);
    bound=strength>peel&&dist2<radius*radius*4.;
    // Sample a volume, avoiding square faces on a high-count release.
    let angle=6.283185*rand(i+169u);
    let vertical=rand(i+435u)*2.-1.;
    let horizontal=sqrt(max(0.,1.-vertical*vertical));
    let scatter=vec3f(horizontal*cos(angle),vertical,horizontal*sin(angle))*
      (.21+.42*rand(i+16u));
    if(bound){
      let holdSize=clamp(.09*radius,.68,2.25)*(1.-.28*f.localTime.z);
      // Advance with the swept centre, spring only the relative error.
      // A world-space spring alone always trails a fast-moving contact.
      let guide=delta-f.travel.xyz*dt+scatter*holdSize*(1.37+.46*(1.-strength));
      speed=clipSpeed(f.travel.xyz+guide*12.,select(13.,90.,blast));
    }else{
      let spread=select(select(1.,1.36,kind==0u),.52,kind==1u);
      let drive=(20.+19.*strength)*(.84+.32*rand(i+103u));
      let drift=mix(clipSpeed(speed,4.),breeze,.44)+vec3f(-scatter.z,.44,scatter.x);
      speed=select(drift,f.heading.xyz*drive,blast)+scatter*spread*select(4.,12.,blast);
    }
  }else if(mode==1u&&abs(delta.y)<radius*2.3){
    // Helical shell, broad at the mouth. Offset confinement provides
    // centripetal acceleration even for a travelling vortex.
    let d=length(delta.xz);
    if(d<radius*1.38){
      var axis=delta.xz/max(.01,d);
      if(d<.01){
        let theta=rand(i+129u)*6.283185;
        axis=vec2f(cos(theta),sin(theta));
      }
      let rise=clamp((-delta.y+.5)/radius,0.,1.);
      let band=radius*(.14+.18*tint+.42*rise);
      // Axis points inward. Match the circulation of the water, grass,
      // animal and rubble fields so released material keeps its spin.
      let swirl=axis*(d-band)*6.+vec2f(axis.y,-axis.x)*(5.+radius*.75+strength*12.);
      let up=radius*(.66+tint*.52)*grain.w-max(0.,-delta.y)*.68;
      speed=mix(speed,vec3f(swirl.x,up,swirl.y),min(1.,dt*9.*grain.w));
      life=max(life,17.+13.*rand(i+83u));
    }
  }else if(dist2<radius*radius){
    let pull=(1.-dist2/(radius*radius))*(.32+strength);
    if(mode==3u){speed.y+=61.*pull*dt;}
    if(mode==4u){speed+=f.heading.xyz*102.*grain.w*pull*dt;}
    if(mode==5u){speed.y-=106.*pull*dt;}
    if(mode==8u){speed.y+=19.*pull*dt;}
    if(mode==10u&&kind!=6u){speed*=max(0.,1.-dt*17.*pull);}
    if(mode==13u){speed*=1./(1.+dt*21.*pull);speed.y-=dt*pull*13.;}
  }
  if(flame&&(mode==1u||mode==4u)&&dist2<radius*radius*2.25){
    let wake=select(f.heading.xyz,vec3f(.71,.26,.34),dot(f.heading.xyz,f.heading.xyz)<.01);
    speed+=(wake*(12.+strength*24.)+vec3f(0,5,0))*dt;
    life=max(life,1.4+1.5*tint);
  }
  let step=speed*dt;
  point+=step;
  // A loose fast grain still needs its midpoint sweep. The persistent
  // snow prefix needs the water flag even high above the surface.
  let sweep=!bound&&dot(step.xz,step.xz)>4.;
  let airborne=point.y>f.clearance.z&&all(abs(point.xz-f.clearance.xy)<=vec2f(f.clearance.w));
  var bed=vec3f(0.);
  var pool=vec4f(0.);
  if(!airborne||sweep||(kind==1u&&i<1024u)){
    bed=surface(point.xz);
    if(sweep&&point.y>bed.x+.036){
      let midpoint=point-.5*step;
      let ridge=surface(midpoint.xz);
      if(midpoint.y<ridge.x+.036){point=midpoint;bed=ridge;}
    }
    pool=waterAt(point.xz,bed.x,point.y-bed.x);
  }
  let frozen=pool.y>0.&&pool.x>bed.x;
  let liquid=pool.x>bed.x&&!frozen;
  if(frozen){bed=vec3f(pool.x,0,0);}
  if(liquid&&!bound&&point.y<pool.x+.12){
    let profile=f.hydro[kind];
    let rides=profile.y>1.;
    let under=pool.x+select(profile.x,2.*profile.x,rides)-point.y;
    if(under>0.){
      if(flame||kind==5u){life=0.;}
      if(kind==1u||kind==8u||kind==9u){life=min(life,.55+tint);}
      let portion=select(1.,min(1.,under/max(.000001,-step.y)),step.y<0.);
      let wet=dt*portion;
      // Replace only the submerged share of the air impulse. Let loose
      // grains dive and resurface through the animated lake, in its flow.
      var current=pool.zw;
      if(bed.x<0.&&(point.y-bed.x)+bed.x<=.12){current=surgeFlow(point.xz,current);}
      let flow=vec3f(current.x,0.,current.y);
      let undo=wet*(drag*(speed-breeze)+vec3f(0.,weight,0.));
      let rel=speed-flow+undo;
      let phase=.65-.25*min(1.,abs(rel.y));
      let fraction=smoothstep(0.,2.*profile.x,under+step.y*portion-phase*rel.y*wet);
      let k=wet*fraction*(profile.z+profile.w*length(rel));
      let g=select(9.8,4.2,plant||kind==1u||kind==8u);
      let after=flow+(rel+vec3f(0.,wet*g*(profile.y*fraction-1.),0.))/(1.+k);
      point+=mix(undo,after-speed,(.5+.18*k)/(1.+.18*k))*wet;
      speed=after;
    }
  }
  let floorY=bed.x+.036;
  if(point.y<floorY){
    point.y=floorY;
    let grainContact=kind<=1u&&!bound;
    // The last millimetres of the bed shelter settled grains from the
    // ambient current. Magical impulses and strong gusts still lift them.
    if(grainContact&&!fine&&!liquid){speed-=breeze*(dt*drag/(1.+dt*drag)*(.96-.54*gust));}
    let normal=normalize(vec3f(-bed.y,1.,-bed.z));
    let closing=max(0.,-dot(normal,speed));
    let bounce=select(0.,grain.z*(.91+.34*tint),closing>1.1&&!liquid);
    let tangent=speed+normal*closing;
    if(grainContact){
      // Coulomb friction limits the tangential impulse in proportion
      // to the normal load. This replaces frame-count-dependent damping.
      let snow=kind==1u;
      let mu=select(select(.62,.905,snow),.105,frozen);
      let grip=select(mu,mu*.74,dot(tangent,tangent)>.19);
      let slip=max(0.,1.-grip*closing*(1.+bounce)*inverseSqrt(max(.0000001,dot(tangent,tangent))));
      speed=tangent*slip+normal*(closing*bounce);
      if(closing<1.1){
        // Keep the corrected endpoint on the local contact plane. This
        // also prevents sub-frame creeping of otherwise stationary soil.
        let correction=speed.xz*dt-step.xz;
        point+=vec3f(correction.x,dot(correction,bed.yz),correction.y);
      }
      // Cohesive snow binds along both supported grid edges. The raw
      // diagonal can be steeper than either edge on a fresh mound.
      let stable=select(dot(bed.yz,bed.yz)<.4356,max(abs(bed.y),abs(bed.z))<.945,snow);
      if(!liquid&&!frozen&&sampleGrain&&stable&&dot(speed,speed)<.36&&parcels[parcel].x!=0u&&parcels[parcel].y==0u){
        parcels[parcel].y=cellAt(point.xz);
      }
    }else{
      speed=tangent*select(.75,1./(1.+dt*1.5),frozen)+normal*(closing*bounce);
      if(dot(speed,speed)<.012&&dot(bed.yz,bed.yz)<.2025){speed=vec3f(0.);}
    }
    if(kind==5u||flame){life=min(life,.16);}
  }
  // Long lived dust uses the front quarter. At 30 s the rest can be
  // skipped without freezing any airborne debris or adding a sort pass.
  if(fine&&!bound){life+=.5*dt;}
  // A small reusable prefix stays on the ground between casts. Queue
  // rotation naturally replaces the old residue as new soil is lifted.
  if(i<min(1024u,arrayLength(&places)/64u)&&kind<=4u&&!(liquid&&kind==1u)){life=max(life,.2);}
  if(life<=0.||any(point.xz<vec2f(0))||any(point.xz>vec2f(${2*cols-2}.,${2*rows-2}.))){
    places[i]=vec4f(0,-1.e6,0,0);
    return;
  }
  places[i]=vec4f(point,select(life,-life,bound));
  motion[i]=vec4f(speed,v.w);
}
// A separate on-demand query keeps counters and readbacks off the frame path.
var<workgroup> sums:array<atomic<u32>,3>;
@compute @workgroup_size(128)
fn inspect(@builtin(global_invocation_id) id:vec3u,@builtin(local_invocation_index) lane:u32){
  let i=id.x;
  if(i<u32(f.span.w)){
    let life=places[i].w;
    if(life!=0.){
      let speed=motion[i].xyz;
      atomicAdd(&sums[0],1u);
      if(dot(speed,speed)>.01){atomicAdd(&sums[1],1u);}
      if(life<0.){atomicAdd(&sums[2],1u);}
    }
  }
  workgroupBarrier();
  if(lane<3u){atomicAdd(&counts[lane],atomicLoad(&sums[lane]));}
}`;

// A row upload can be tens of bytes instead of a copy of the whole valley.
// Only reuse the interval when it bridges precisely the last GPU revision.
// A reset, skipped update or imported map must refresh every height.
export function syncBed(q,surface,world,version,lastRebuild){
  const h=world.heights,rows=world.terrainRows;
  if(version===world.version&&lastRebuild===world.rebuild)return 0;
  if(version>=0&&world.rebuild===lastRebuild&&rows?.revision===version&&rows.version===world.version){
    let bytes=0;
    for(let j=rows.first;j<=rows.last;j++){
      if(rows.low[j]>rows.high[j])continue;
      const start=j*world.cols+rows.low[j],size=rows.high[j]-rows.low[j]+1;
      q.writeBuffer(surface,4*start,h,start,size);
      bytes+=size*4;
    }
    return bytes;
  }
  q.writeBuffer(surface,0,h);
  return h.byteLength;
}

// A single 48 m square follows the field in 8 m steps. Both triangular
// interpolants stay below their node maxima. Include a border node, the
// lake at zero and at least .12 m for ice and the tallest floating tip.
// Everything else, including a fast swept throw, keeps exact contacts.
function contactPatch(world){
  let lastX,lastZ,version,rebuild,grid,water,wetRevision,ceiling=0;
  return (f,n,gpuDepth)=>{
    f[patch+3]=-1;
    if(n<2048||world.cell!==2||world.version===undefined)return;
    const x=Math.round(f[0]/8)*4,z=Math.round(f[2]/8)*4;
    const h=world.heights,cols=world.cols,rows=world.rows;
    // GPU water already reports its deepest packed node. Only the CPU
    // fallback needs to check local wet nodes on a surface revision.
    const hyd=gpuDepth===undefined&&world.water?.wet?.size?world.water:null;
    const rev=hyd?.surfaceRevision;
    if(!h||!cols||!rows||(hyd&&rev===undefined))return;
    if(x!==lastX||z!==lastZ||version!==world.version||rebuild!==world.rebuild||
       h!==grid||hyd!==water||rev!==wetRevision){
      let top=-Infinity,depth=0;
      const lo=Math.max(0,x-13),hi=Math.min(cols-1,x+13);
      for(let j=Math.max(0,z-13);j<=Math.min(rows-1,z+13);j++){
        const end=j*cols+hi;
        for(let k=j*cols+lo;k<=end;k++){
          top=Math.max(top,h[k]);
          if(hyd)depth=Math.max(depth,hyd.wet.get(k)?.depth||0);
        }
      }
      lastX=x;lastZ=z;version=world.version;rebuild=world.rebuild;
      grid=h;water=hyd;wetRevision=rev;ceiling=top+depth;
    }
    if(!Number.isFinite(ceiling))return;
    f[patch]=2*x;f[patch+1]=2*z;
    f[patch+2]=Math.max(0,ceiling+(gpuDepth??0))+.13;
    f[patch+3]=24;
  };
}

async function gpuBank(renderer,world,position,velocity){
  const backend=renderer.backend,d=backend.device,q=d.queue;
  const code=d.createShaderModule({label:'Wild grain dynamics',code:gpuCode(world)});
  const layout=d.createBindGroupLayout({entries:['uniform','storage','storage','read-only-storage','storage','storage','read-only-storage']
    .map((type,binding)=>({binding,visibility:GPUShaderStage.COMPUTE,buffer:{type}}))});
  const pipe=d.createPipelineLayout({bindGroupLayouts:[layout]});
  const [move,inspect]=await Promise.all(['simulate','inspect'].map(entryPoint=>
    d.createComputePipelineAsync({label:'Grains '+entryPoint,layout:pipe,compute:{module:code,entryPoint}})));
  // Three's WebGPU backend gives storage attributes both vertex and storage
  // usage. Reuse those actual buffers, avoiding a CPU mirror update or copy.
  backend.createStorageAttribute(position);
  backend.createStorageAttribute(velocity);
  const U=GPUBufferUsage;
  const uniforms=d.createBuffer({size:4*size,usage:U.UNIFORM|U.COPY_DST});
  let lastRebuild=-1;
  const surface=d.createBuffer({size:world.heights.byteLength,usage:U.STORAGE|U.COPY_DST});
  const pages=createWetPages(world.cols||513,world.rows||513);
  const clearance=contactPatch(world);
  const water=d.createBuffer({size:pages.data.byteLength,usage:U.STORAGE|U.COPY_DST});
  const counts=d.createBuffer({size:12,usage:U.STORAGE|U.COPY_SRC|U.COPY_DST});
  const read=d.createBuffer({size:12,usage:U.COPY_DST|U.MAP_READ});
  const bytes=PARCELS*16;
  const records=d.createBuffer({size:bytes,usage:U.STORAGE|U.COPY_SRC|U.COPY_DST});
  const receipts=d.createBuffer({size:bytes,usage:U.COPY_DST|U.MAP_READ});
  const group=d.createBindGroup({layout,entries:[uniforms,backend.get(position).buffer,
    backend.get(velocity).buffer,surface,counts,records,water].map((buffer,binding)=>({binding,resource:{buffer}}))});
  let version=-1;
  function run(pipeline,n,collect=false){
    const enc=d.createCommandEncoder();
    if(pipeline===inspect)enc.clearBuffer(counts);
    const pass=enc.beginComputePass();
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(Math.ceil(n/128));pass.end();
    if(pipeline===inspect)enc.copyBufferToBuffer(counts,0,read,0,12);
    if(collect)enc.copyBufferToBuffer(records,0,receipts,0,bytes);
    q.submit([enc.finish()]);
  }
  return {
    step(frame,n,collect){
      const bytes=syncBed(q,surface,world,version,lastRebuild);
      version=world.version;lastRebuild=world.rebuild;
      const words=pages.pack(world.water);
      if(words)q.writeBuffer(water,0,pages.data,0,words);
      frame[lake]=world.water?.wet?.size||0;
      frame[lake+1]=pages.depth*.001;
      frame[lake+2]=world.water?.writeSurges?.(frame,lake+4)||0;
      clearance(frame,n,frame[lake+1]);
      q.writeBuffer(uniforms,0,frame);
      run(move,n,collect);
      return bytes+4*words;
    },
    async collect(accept){
      await receipts.mapAsync(GPUMapMode.READ);
      try{accept(new Uint32Array(receipts.getMappedRange()));}
      finally{receipts.unmap();}
    },
    clear(){q.writeBuffer(records,0,new Uint8Array(bytes));version=-1;},
    async census(n){
      run(inspect,n);
      await read.mapAsync(GPUMapMode.READ);
      const [live,moving,captured]=new Uint32Array(read.getMappedRange());
      read.unmap();
      return {live,moving,captured};
    },
    dispose(){uniforms.destroy();surface.destroy();water.destroy();counts.destroy();read.destroy();records.destroy();receipts.destroy();}
  };
}

// WebGL2 uses a smaller particle pool and the same material and field inputs.
function cpuBank(world,position,velocity){
  const flow={x:0,z:0};
  const clearance=contactPatch(world);
  const p=position.array,v=velocity.array,cap=p.length/4;
  const records=new Uint32Array(4*PARCELS);
  function cell(x,z){
    return x<1||z<1||x>(world.size||1024)-1||z>(world.depth||1024)-1?0:Math.floor(x*.5+.5)+(world.cols||513)*Math.floor(z*.5+.5);
  }
  function sample(f,i){return f[extra]>=0&&((i>>2)&f[extra+2])===0;}
  const random=Math.random;
  function step(f,n){
    clearance(f,n);
    const frame=f[8],t=f[9],mode=f[10],r=f[3],power=f[7];
    let source=16;
    for(let j=0;j<f[13];j++){
      while(j>=f[source+3])source+=8;
      const i=4*((f[12]+j)%cap);
      if(i<4*f[travel+3]&&p[i+3]!==0&&((i>>2)&7)!==5&&
        (p[i+3]<0||mode===2&&((p[i]-f[0])**2+(p[i+1]-f[1])**2+(p[i+2]-f[2])**2<1.4*r*r)))continue;
      const a=random()*6.283185,s=Math.sin(a),c=Math.cos(a);
      const off=f[source+6]*Math.sqrt(random()),force=f[source+5]*(.4+.6*random());
      let kind=f[source+4];const style=f[source+7];
      p[i]=f[source]+c*off;p[i+2]=f[source+2]+s*off;
      if(style===1){
        const bed=world.height(p[i],p[i+2]);
        const pool=world.water?.level(p[i],p[i+2])||0;
        if(bed<pool&&mode<=5)kind=world.water?.frozen(p[i],p[i+2])?6:5;
        p[i+1]=Math.max(pool,bed)+.14;
      }else p[i+1]=f[source+1]+random()*(style===2?11:style===3?26:.3);
      p[i+3]=kind===7?.6+1.5*random():17+13*random();
      v[i]=c*force;v[i+1]=force*(style===2?-1:1);v[i+2]=s*force;
      if(style===3){v[i]=f[air]*.69+c*.78;v[i+1]=-force;v[i+2]=f[air+2]*.69+s*.78;}
      const chance=random();
      v[i+3]=((kind===2||kind===3)&&chance>.84?(chance>.965?4:9):kind)+random()*.99;
      if(sample(f,i)){
        const j=4*((i>>2)>>f[extra+1]);
        records[j]=style===1&&kind===f[extra]?cell(p[i],p[i+2]):0;
        records[j+1]=0;records[j+2]=f[11]+1;records[j+3]=f[extra+3];
      }
    }
    for(let i=0;i<n*4;i+=4){
      if(!p[i+3])continue;
      const dt=f[zones+3]>0?Math.min(.085,frame*world.spaceTime.pace(p[i],p[i+1],p[i+2])):frame;
      const x=f[0]-p[i],y=f[1]-p[i+1],z=f[2]-p[i+2],dist=x*x+y*y+z*z;
      let kind=Math.floor(v[i+3]);
      const seed=v[i+3]-kind,held=p[i+3]<0;
      let life=Math.abs(p[i+3])-dt,bound=false;
      if(mode===10&&kind===5&&dist<r*r){
        v[i+3]++;kind=6;
        v[i+1]=Math.min(v[i+1],-4-6*seed);
        life=Math.max(life,7+4*seed);
      }
      if(mode===8&&dist<r*r){
        if(kind===6){kind=5;v[i+3]=kind+seed;}
        else if((kind>=2&&kind<=4)||kind===10){kind=8;v[i+3]=kind+seed;v[i+1]+=2+seed;}
      }
      const plant=kind>=2&&kind<=4;
      const floating=plant||kind===1||kind===8||kind===9;
      const fine=!sample(f,i)&&(floating||kind===0)&&i<4*Math.floor(cap/4)&&seed<.27;
      let bx=f[air],by=f[air+1],bz=f[air+2];
      if(!held&&(floating||fine)){
        const wave=.028*p[i]-.042*p[i+2]+.15*t;
        const eddy=1-4*Math.abs(wave-Math.floor(wave)-.5);
        const flutter=1-4*Math.abs(((t*(.37+.58*seed)+seed)%1)-.5);
        const boost=1+.56*f[air+3];
        bx+=boost*(1.5*flutter-.83*eddy);by+=boost*(.72*flutter+.63*eddy);
        bz+=boost*(1.7*eddy-.82*flutter+1.95*(seed-.5));
      }
      const k0=4*kind,wind=aero[k0+3];
      const gravity=f[zones+5]?world.gravity.weight(p[i],p[i+2]):1;
      const drag=fine?4.1:aero[k0]*(.82+.38*seed),weight=(fine?1.75+1.4*f[air+3]:aero[k0+1])*gravity;
      const resistance=1/(1+dt*drag);
      v[i]=(v[i]+dt*drag*bx)*resistance;
      v[i+1]=(v[i+1]+dt*(drag*by-weight))*resistance;
      v[i+2]=(v[i+2]+dt*drag*bz)*resistance;
      if((mode===9||mode===10)&&kind===7&&dist<r*r)life=Math.min(life,.15);
      if(mode===2&&(dist<r*r*1.4||held)){
        if(!held&&sample(f,i)&&kind===f[extra]){
          const k=4*((i>>2)>>f[extra+1]);
          if(records[k+1]){
            records[k]=records[k+1];records[k+1]=0;
            records[k+2]=f[11]+1;records[k+3]=f[extra+3];
          }
        }
        const a=seed*6.283+t*(.7+.6*(i%541)/541);
        const ball=Math.min(2.25,Math.max(.68,r*.09))*(.74+.26*power)*(1-.28*f[zones+6]);
        const rad=ball*Math.cbrt(.01+.99*(i%131)/131);
        const j=(i*31%113)/56-1,scale=rad*Math.sqrt(1-j*j);
        const ax=x+scale*Math.cos(a),ay=y+rad*j,az=z+scale*Math.sin(a);
        const spring=Math.min(7+6*power,(18+3*r)*(.42+.58*wind)/Math.sqrt(ax*ax+ay*ay+az*az+.0001));
        const k=Math.min(1,(10+6*wind)*dt);
        v[i]+=k*(ax*spring-v[i]);v[i+1]+=k*(ay*spring-v[i+1]);v[i+2]+=k*(az*spring-v[i+2]);
        bound=true;life=Math.max(life,17+13*(i%223)/223);
      }else if(held&&(mode===11||mode===12)){
        const wet=mode===12,s=(3+random()*10)*(wet?.83:1),a=random()*6.283185,k=wet?1.5:-6;
        v[i]=f[4]*k+s*Math.cos(a);v[i+1]=f[5]*k+s*(.38+random())*(wet?.55:1);v[i+2]=f[6]*k+s*Math.sin(a);
        if(wet&&kind===5)life=Math.min(life,1.6);
      }else if(held&&(mode===6||mode===7)){
        const rank=(i*17%293)/293;
        const threshold=kind===1?.04+.81*rank:kind===0?.28+.71*rank:.16+.71*rank;
        bound=power>threshold&&dist<4*r*r;
        const push=(20+19*power)*(.84+.32*(i%223)/223);
        const angle=i*2.39996,h=(i%397)/198-1,w=Math.sqrt(1-h*h);
        const ax=Math.cos(angle)*w*(.21+.42*seed),ay=h*(.21+.42*seed),az=Math.sin(angle)*w*(.21+.42*seed);
        if(bound){
          const scale=Math.min(2.25,Math.max(.68,r*.09))*(1.37+.46*(1-power))*(1-.28*f[zones+6]);
          const gain=1-12*dt;
          const gx=(x+ax*scale)*12+gain*f[travel],gy=(y+ay*scale)*12+gain*f[travel+1],gz=(z+az*scale)*12+gain*f[travel+2];
          const rate=Math.min(1,(mode===6?90:13)/Math.sqrt(gx*gx+gy*gy+gz*gz+.0001));
          v[i]=gx*rate;v[i+1]=gy*rate;v[i+2]=gz*rate;
        }else{
          const scale=(mode===6?12:4)*(kind===1?.52:kind===0?1.36:1);
          const drift=.56*Math.min(1,4/Math.sqrt(v[i]**2+v[i+1]**2+v[i+2]**2+.0001));
          v[i]=(mode===6?f[4]*push:v[i]*drift+.44*bx-az)+ax*scale;
          v[i+1]=(mode===6?f[5]*push:v[i+1]*drift+.44*by+.44)+ay*scale;
          v[i+2]=(mode===6?f[6]*push:v[i+2]*drift+.44*bz+ax)+az*scale;
        }
      }else if(mode===1&&x*x+z*z<r*r*1.9&&Math.abs(y)<r*2.3){
        const d=Math.max(.01,Math.sqrt(x*x+z*z)),k=Math.min(1,dt*9*wind);
        const band=r*(.14+.18*seed)+Math.min(r,Math.max(0,-y))*.42;
        const ax=d===.01?Math.cos(i*2.39996):x/d,az=d===.01?Math.sin(i*2.39996):z/d;
        const pull=(d-band)*6,spin=5+r*.75+power*12;
        v[i]+=k*(ax*pull+az*spin-v[i]);v[i+2]+=k*(az*pull-ax*spin-v[i+2]);
        v[i+1]+=k*(r*(.66+seed*.52)*wind-Math.max(0,-y)*.68-v[i+1]);
        life=Math.max(life,17+13*(i%223)/223);
      }else if(dist<r*r){
        const push=(1-dist/(r*r))*(.32+power)*dt;
        if(mode===4)for(let j=0;j<3;j++)v[i+j]+=102*f[4+j]*wind*push;
        if(mode===10&&kind!==6)for(let j=0;j<3;j++)v[i+j]*=Math.max(0,1-17*push);
        if(mode===13){for(let j=0;j<3;j++)v[i+j]/=1+21*push;v[i+1]-=13*push;}
        v[i+1]+=(mode===3?61:mode===5?-106:mode===8?19:0)*push;
      }
      if(kind===7&&(mode===1||mode===4)&&dist<r*r*2.25){
        const force=(12+24*power)*dt,aimed=f[4]||f[5]||f[6];
        v[i]+=(aimed?f[4]:.71)*force;v[i+1]+=(aimed?f[5]:.26)*force+5*dt;
        v[i+2]+=(aimed?f[6]:.34)*force;life=Math.max(life,1.4+1.5*seed);
      }
      const dx=v[i]*dt,dy=v[i+1]*dt,dz=v[i+2]*dt;
      p[i]+=dx;p[i+1]+=dy;p[i+2]+=dz;
      const sweep=!bound&&dx*dx+dz*dz>4;
      const clear=!sweep&&p[i+1]>f[patch+2]&&Math.abs(p[i]-f[patch])<=f[patch+3]&&
        Math.abs(p[i+2]-f[patch+1])<=f[patch+3]&&!(kind===1&&i<4096);
      let bed=clear?0:world.height(p[i],p[i+2]);
      if(sweep&&p[i+1]>bed+.036){
        const ridge=world.height(p[i]-.5*dx,p[i+2]-.5*dz);
        if(p[i+1]-.5*dy<ridge+.036){
          p[i]-=.5*dx;p[i+1]-=.5*dy;p[i+2]-=.5*dz;bed=ridge;
        }
      }
      const pool=!clear&&world.water?.wet?.size?world.water.level(p[i],p[i+2]):0;
      const frozen=bed<pool&&world.water?.frozen(p[i],p[i+2]);
      const liquid=bed<pool&&!frozen;
      if(liquid&&!bound&&p[i+1]<pool+.12){
        const j=4*kind;
        if(p[i+1]<pool+hydro[j]*(hydro[j+1]>1?2:1)){
          if(kind===7||kind===5)life=0;
          if(kind===1||kind===8||kind===9)life=Math.min(life,.55+seed);
          world.water?.current(p[i],p[i+2],flow);
          immerse(p,v,i,kind,pool,dt,dx,dy,dz,drag,weight,bx,by,bz,flow.x,flow.z);
        }
      }
      const floor=(frozen?pool:bed)+.036;
      if(p[i+1]<floor){
        p[i+1]=floor;
        const granular=kind<=1&&!bound;
        let gx=0,gz=0;
        if(!frozen&&world.heights){
          // Match the same two-metre triangles as the compute path.
          const n=world.cols||513,rows=world.rows||513,h=world.heights;
          const sx=Math.max(0,Math.min(n-1.001,p[i]*.5)),sz=Math.max(0,Math.min(rows-1.001,p[i+2]*.5));
          const k=Math.floor(sx)+n*Math.floor(sz),other=sx%1+sz%1>1;
          gx=other?(h[k+n+1]-h[k+n])*.5:(h[k+1]-h[k])*.5;
          gz=other?(h[k+n+1]-h[k+1])*.5:(h[k+n]-h[k])*.5;
        }else if(!frozen){
          gx=(world.height(p[i]+1,p[i+2])-world.height(p[i]-1,p[i+2]))*.5;
          gz=(world.height(p[i],p[i+2]+1)-world.height(p[i],p[i+2]-1))*.5;
        }
        const slope2=gx*gx+gz*gz,ny=1/Math.sqrt(1+slope2),nx=-gx*ny,nz=-gz*ny;
        const shield=granular&&!fine&&!liquid?dt*drag*resistance*(.96-.54*f[air+3]):0;
        const vx=v[i]-bx*shield,vy=v[i+1]-by*shield,vz=v[i+2]-bz*shield;
        const closure=Math.max(0,-(nx*vx+ny*vy+nz*vz));
        const tx=vx+nx*closure,ty=vy+ny*closure,tz=vz+nz*closure;
        const bounce=closure>1.1&&!liquid?aero[k0+2]*(.91+.34*seed):0;
        const speed2=tx*tx+ty*ty+tz*tz;
        const grip=(frozen?.105:kind===1?.905:.62)*(speed2>.19?.74:1);
        const slip=granular?Math.max(0,1-grip*closure*(1+bounce)/Math.sqrt(Math.max(.0000001,speed2))):frozen?1/(1+dt*1.5):.75;
        v[i]=tx*slip+nx*closure*bounce;
        v[i+1]=ty*slip+ny*closure*bounce;
        v[i+2]=tz*slip+nz*closure*bounce;
        if(granular){
          if(closure<1.1){
            const mx=v[i]*dt-dx,mz=v[i+2]*dt-dz;
            p[i]+=mx;p[i+1]+=gx*mx+gz*mz;p[i+2]+=mz;
          }
          const stable=kind===1?Math.max(Math.abs(gx),Math.abs(gz))<.945:slope2<.4356;
          if(!liquid&&!frozen&&sample(f,i)&&stable&&v[i]**2+v[i+1]**2+v[i+2]**2<.36){
            const j=4*((i>>2)>>f[extra+1]);
            if(records[j]&&!records[j+1])records[j+1]=cell(p[i],p[i+2]);
          }
        }else if(slope2<.2025&&v[i]**2+v[i+1]**2+v[i+2]**2<.012)v[i]=v[i+1]=v[i+2]=0;
        if(kind===5||kind===7)life=Math.min(life,.16);
      }
      if(fine&&!bound)life+=.5*dt;
      if(i/4<Math.min(1024,Math.floor(cap/64))&&kind<=4&&!(liquid&&kind===1))life=Math.max(life,.2);
      if(life<=0||p[i]<0||p[i+2]<0||p[i]>(world.size||1024)||p[i+2]>(world.depth||1024)){p[i+1]=-1e6;p[i+3]=0;}
      else p[i+3]=bound?-life:life;
    }
    position.needsUpdate=velocity.needsUpdate=true;
  }
  async function census(n){
    let live=0,moving=0,captured=0;
    for(let i=0;i<4*n;i+=4)if(p[i+3]){
      live++;if(p[i+3]<0)captured++;
      if(v[i]**2+v[i+1]**2+v[i+2]**2>.01)moving++;
    }
    return {live,moving,captured};
  }
  return {step,census,collect:accept=>accept(records),clear(){records.fill(0);},dispose(){}};
}

export async function createGrains(THREE,renderer,scene,world,capacity=131072){
  let gpu=!!renderer.backend?.isWebGPUBackend;
  let cap=Math.min(1000000,Math.max(1,Math.floor(capacity)));
  let position,velocity,bank;
  if(gpu){
    position=new THREE.StorageBufferAttribute(cap,4);
    velocity=new THREE.StorageBufferAttribute(cap,4);
    try{bank=await gpuBank(renderer,world,position,velocity);}
    catch(e){console.warn('GPU particle pipeline unavailable, using bounded CPU pool',e);gpu=false;}
  }
  if(!gpu){
    cap=Math.min(cap,12288);
    position=new THREE.BufferAttribute(new Float32Array(4*cap),4);
    velocity=new THREE.BufferAttribute(new Float32Array(4*cap),4);
    bank=cpuBank(world,position,velocity);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',position);geometry.setAttribute('grainMotion',velocity);geometry.setDrawRange(0,0);
  const material=new THREE.PointsNodeMaterial({size:1,sizeAttenuation:false});
  const palette=uniformArray(colors.map(x=>new THREE.Color(x)));
  const shade=uniformArray(dark.map(x=>new THREE.Color(x)));
  const centerLight=uniform(new THREE.Vector4()),daylight=uniform(1);
  const torch=uniform(new THREE.Vector4()),warm=uniform(new THREE.Color(0xffa75c));
  const sun=scene.children.find(child=>child.isDirectionalLight);
  const cull=scene.userData.grainCull!==false;
  function particleColor(pos,motion){
    const k=uint(motion.w),seed=motion.w.fract();
    const paint=mix(shade.element(k),palette.element(k),seed);
    const movement=motion.xyz.dot(motion.xyz).mul(.035).clamp(0,1);
    const q=pos.sub(centerLight.xyz).mul(centerLight.w);
    const near=q.dot(q).oneMinus().clamp(0,1);
    const facing=q.y.sub(q.x.mul(.41)).add(q.z.mul(.28)).mul(.88).sub(.37);
    const directional=facing.mul(near).add(1).clamp(.28,1.14);
    // Both switches are uniform over the entire draw. At zero field
    // scale q=0, so the original directional factor is exactly 1-.37.
    const facingLight=cull?centerLight.w.equal(0).select(.63,directional):directional;
    const ambient=movement.mul(.39).add(.52).mul(daylight).mul(facingLight);
    const offset=pos.sub(torch.xyz);
    const reflected=warm.mul(torch.w.div(offset.dot(offset).add(6)).clamp(0,1.8));
    const glow=cull?torch.w.equal(0).select(vec3(0),reflected):reflected;
    const falling=k.equal(5).and(motion.y.lessThan(-5));
    const lit=falling.select(vec3(.31,.42,.50).mul(seed.mul(.47).add(.62)),paint).mul(glow.add(ambient));
    return k.equal(7).select(paint.mul(1.62),lit);
  }
  const motion=attribute('grainMotion','vec4');
  // Reuse Three's projected position. The particle bank parks expired
  // entries at y=-1e6 on both backends. Leave hardware clipping, depth
  // and draw order unchanged, skipping only the unused vertex lighting.
  material.colorNode=varying(cull?Fn(()=>{
    const clip=modelViewProjection,tint=vec3(0).toVar();
    const inFrame=clip.xy.abs().lessThanEqual(clip.w.mul(1.01)).all();
    If(inFrame.and(positionGeometry.y.notEqual(-1e6)),()=>{
      tint.assign(particleColor(positionGeometry,motion));
    });
    return tint;
  })():particleColor(positionGeometry,motion));
  const points=new THREE.Points(geometry,material);
  points.name='Wild grains';points.frustumCulled=false;points.visible=false;points.userData.noMirror=true;scene.add(points);
  // Give a sparse sample of the *same* grains finite silhouettes up close.
  // The points remain the full population. No extra simulated grains, bank
  // copies or camera-facing geometry are generated on the CPU.
  const stride=32,clock=uniform(0);
  let flakes;
  if(gpu){
    const g=new THREE.InstancedBufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute([0,1,0,-.42,-.17,0,.10,-1,0,.48,.11,0],3));
    g.setIndex([0,1,2,2,3,0]);g.instanceCount=0;
    const id=instanceIndex.mul(stride);
    const a=storage(position,'vec4',cap).toReadOnly().element(id);
    const b=storage(velocity,'vec4',cap).toReadOnly().element(id);
    const m=new THREE.MeshBasicNodeMaterial();
    const seed=b.w.fract(),kind=uint(b.w);
    const tumble=b.xyz.dot(b.xyz).mul(.64).clamp(0,1);
    const angle=seed.mul(28).add(clock.mul(seed.add(.4)).mul(2.3).sin().mul(tumble).mul(2.6));
    const axis=vec2(angle.cos(),angle.sin()),cross=vec2(axis.y,axis.x.negate());
    const airborne=kind.equal(8).or(kind.equal(9));
    const scale=seed.mul(.74).add(.54).mul(kind.equal(0).select(.042,airborne.select(.051,.104)));
    const speed=modelViewMatrix.mul(vec4(b.xyz,0)).xy
    const fall=kind.equal(5).and(b.y.lessThan(-5))
    const flake=axis.mul(positionGeometry.y).add(cross.mul(positionGeometry.x))
      .mul(scale).add(speed.mul(positionGeometry.y.mul(.0025)));
    const drop=speed.mul(positionGeometry.y.mul(.006)).add(vec2(positionGeometry.x.mul(.027),0))
    const shift=fall.select(drop,flake)
    const center=modelViewMatrix.mul(vec4(a.xyz,1));
    const project=cameraProjectionMatrix.mul(center.add(vec4(shift,0,0)));
    const color=particleColor(a.xyz,b).mul(positionGeometry.y.mul(.24).add(1.09));
    if(cull){
      // All four corners share view depth. Keep silhouettes straddling
      // the viewport even if their centre is just outside the picture.
      const tint=varyingProperty('vec3','grainTint');
      m.vertexNode=Fn(()=>{
        const clip=vec4(2,2,2,1).toVar();
        tint.assign(vec3(0));
        If(a.w.notEqual(0).and(center.z.lessThan(0)),()=>{
          clip.assign(project);
          tint.assign(color);
        });
        return clip;
      })();
      m.colorNode=tint;
    }else{
      m.vertexNode=project;
      m.colorNode=varying(color);
    }
    flakes=new THREE.Mesh(g,m);flakes.frustumCulled=false;flakes.visible=false;
    flakes.name='Near grain silhouettes';flakes.userData.noMirror=true;scene.add(flakes);
  }
  const stats={capacity:cap,gpu,submitted:0,emitted:0,live:0,moving:0,captured:0,movedM3:0,terrainBytes:0};
  const settling=createSettling(world,cap,stats);
  const f=new Float32Array(size);
  f.set(aero,profiles);
  f.set(hydro,waterProfiles);
  let total=0,queued=0,cursor=0,active=0,serial=0,inactive=0,pending;
  let epoch=0,watch=0,delay=0,reading=null;
  const remnant=Math.min(1024,Math.floor(cap/64));
  f[extra]=settling?.material??-1;
  f[extra+1]=settling?.shift??0;f[extra+2]=(settling?.stride??1)-1;
  function add(x,y,z,kind,count,force,range,style){
    if(queued>=batch)return 0;
    count=Math.min(cap-total,Math.floor(count));
    if(!(count>0))return 0;
    const i=16+8*queued++;
    total+=count;
    f[i]=x;f[i+1]=y;f[i+2]=z;f[i+3]=total;
    f[i+4]=kind;f[i+5]=force;f[i+6]=range;f[i+7]=style;
    return count;
  }
  function emit(x,y,z,kind,count=128,force=6){
    const type=Number.isInteger(kind)?kind:materials.indexOf(kind);
    return add(x,y,z,type>=0&&type<colors.length?type:groundType(world),count,force,.48,0);
  }
  function step(dt,time,p,field,weather=0){
    const m=field?.impact?(field.impact==='water'?12:11):Math.max(0,modes.indexOf(field?.mode));
    const x=field?.x??p.x,y=field?.y??p.y,z=field?.z??p.z;
    const r=Math.max(1,field?.radius||8),strength=Math.min(1,Math.max(0,field?.strength??1));
    dt=Math.max(0,Math.min(dt,.066));
    const inReach=m>5||y-Math.max(0,world.height(x,z))<=r;
    // Thermal lift advects the grains already here. The vent supplies
    // its own droplets and ash, so it cannot excavate turf from a lake.
    if(!field?.thermal&&strength>0&&dt>0&&inReach&&((m>=1&&m<=5)||(m>=8&&m<=10))){
      const rate=m===2?.54+.44*(field.compact||0):m===1?.36:m===9?.14:.085;
      const type=m===8?7:m===9?5:m===10?6:groundType(world);
      const n=Math.max(1,cap*rate*dt*(.4+strength*.6));
      const rain=m===9&&field.downpour;
      const added=add(x,m===9?y+(rain?14:5):y,z,type,n,m===9?14:2+strength*5,r*(m===2?.88:rain?1:.67),m===9?(rain?3:2):1);
      if(added&&type===settling?.material){
        f[extra+3]=settling.weight(r,strength);watch=31;
      }
    }
    inactive=total||m?0:inactive+dt;
    if(inactive>30.1){
      const limit=inactive>60.1?remnant:Math.floor(cap/4);
      cursor=active=Math.min(active,limit);
    }
    const start=cursor;
    f[travel+3]=active;
    active=Math.min(cap,active+total);cursor=(cursor+total)%cap;
    stats.emitted+=total;stats.submitted=active;
    points.visible=active>0;geometry.setDrawRange(0,active);
    if(flakes){
      clock.value=time;
      flakes.visible=active>0;
      flakes.geometry.instanceCount=Math.ceil(active/stride);
    }
    if(!active)return;
    centerLight.value.set(x,y,z,m===2||m===6||m===7?1/Math.min(4,Math.max(1.15,r*.15)):0);
    const daylightAmount=scene.userData.daylight;
    daylight.value=daylightAmount!==undefined?.15+.85*daylightAmount:sun?Math.min(1,.26+.32*sun.intensity):1;
    const orb=scene.userData.orb;
    if(orb?.intensity>0){
      torch.value.set(orb.position.x,orb.position.y,orb.position.z,.55*orb.intensity);
      warm.value.copy(orb.color);
    }else torch.value.w=0;
    // Ambient wind stays in world space when the camera pans. Squalls
    // entrain more loose material and push rain toward the ground.
    const gust=Math.max(0,Math.min(1,weather||0));
    f[air]=1.52+.55*Math.sin(time*.42)+4.3*gust;
    f[air+1]=.08*Math.cos(time*.83)-.48*gust;
    f[air+2]=.72+.67*Math.cos(time*.21)+2.5*gust;
    f[air+3]=gust;
    // Measure the actual flight segment. Never carry a new cast across a
    // teleport, paused frame or a jump in aim. Leave the throw impulse
    // separate from the velocity of the hand and from gentle settling.
    const dx=x-f[0],dy=y-f[1],dz=z-f[2],limit=(m===6?58:2)*dt;
    const reciprocal=(m===6||m===7)&&(f[10]===2||f[10]===m)&&dt>0&&
      dx*dx+dy*dy+dz*dz<=limit*limit ? 1/dt:0;
    f[travel]=dx*reciprocal;f[travel+1]=dy*reciprocal;f[travel+2]=dz*reciprocal;
    // Only the local patch emits visible grains. Existing airborne grains
    // anywhere in a wide wind or cold snap still feel the original field.
    const reach=field?.reach;
    f[0]=reach?field.centreX:x;f[1]=y;f[2]=reach?field.centreZ:z;f[3]=reach||r;
    f[4]=field?.dx||0;f[5]=field?.dy||0;f[6]=field?.dz||0;f[7]=strength;
    f[8]=dt;f[9]=time;f[10]=m;f[11]=serial++%1048576;
    const zone=world.spaceTime?.zone,sites=world.gravity?.sites;
    f[zones+3]=0;
    if(zone&&zone.scale!==1&&zone.radius>0){
      f[zones]=zone.x;f[zones+1]=zone.y;f[zones+2]=zone.z;
      f[zones+3]=zone.radius;f[zones+4]=zone.scale;
    }
    f[zones+5]=sites?.length||0;
    f[zones+6]=field?.compact||0;
    for(let i=0;i<f[zones+5];i++){
      const s=sites[i],j=zones+8+4*i;
      f[j]=s.x;f[j+1]=s.z;f[j+2]=1/s.r;f[j+3]=s.delta;
    }
    f[12]=start;f[13]=total;f[14]=queued;f[15]=active;
    delay-=dt;
    const collect=watch>0&&!reading&&delay<=0;
    stats.terrainBytes+=bank.step(f,active,collect)||0;total=queued=0;
    if(watch>0)watch-=dt;
    if(collect){
      delay=.45;
      const request=epoch;
      const result=bank.collect(records=>{if(epoch===request)settling.commit(records);});
      if(result)reading=result.catch(e=>{
        if(epoch===request)console.warn('Grain landing readback interrupted',e);
      }).finally(()=>{reading=null;});
    }
  }
  async function census(){
    if(!pending){
      const submitted=active;
      const query=submitted?bank.census(submitted):Promise.resolve({live:0,moving:0,captured:0});
      const request=epoch;
      pending=query.then(result=>{
        if(request===epoch)Object.assign(stats,result);
        return {...stats,submitted:request===epoch?submitted:stats.submitted};
      }).finally(()=>{pending=null;});
    }
    return pending;
  }
  function clear(){
    epoch++;settling?.clear();bank.clear();
    f[10]=0;
    total=queued=cursor=active=inactive=watch=delay=0;
    stats.terrainBytes=stats.emitted=stats.submitted=stats.live=stats.moving=stats.captured=stats.movedM3=0;
    geometry.setDrawRange(0,0);points.visible=false;
    if(flakes){flakes.geometry.instanceCount=0;flakes.visible=false;}
  }
  function dispose(){
    epoch++;
    if(flakes){scene.remove(flakes);flakes.geometry.dispose();flakes.material.dispose();}
    scene.remove(points);geometry.dispose();material.dispose();bank.dispose();
  }
  return {step,emit,census,stats,clear,dispose};
}
