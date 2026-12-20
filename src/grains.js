import {attribute, uint, uniformArray, varying, storage, instanceIndex, uniform, vec2, mix,
  vec4, modelViewMatrix, cameraProjectionMatrix, positionGeometry} from 'three/tsl';
import {createSettling,PARCELS} from './grain-settle.js';

// Positions and remaining seconds (negative while bound), velocities and
// material + tint. Each point owns eight floats, including at full capacity.
const materials=['sand','snow','grass','leaf','petal','water','ice','fire','ash','dust'];
const dark=[0x86532e,0x859ab0,0x344520,0x233c20,0x8f3425,0x3389a3,0x6494af,0xed4815,0x543f35,0x785634];
const colors=[0xdeb373,0xeff6ff,0x93913e,0x738038,0xdc934a,0xe5ffff,0xc6ecfa,0xffc349,0x987969,0xb78b50];
const modes=['idle','whirl','gather','lift','push','crush','throw','drift','fire','rain','ice'];
const batch=16, extra=16+8*batch, size=extra+4;
function groundType(world){
  return world.biome==='snow'?1:world.biome==='dunes'?0:world.biome==='jungle'?3:2;
}
const gpuCode=({cols=513,rows=513})=>/* wgsl */`
struct Source { origin:vec4f, shape:vec4f }
struct Frame {
  center:vec4f, heading:vec4f, tick:vec4f, span:vec4f, sources:array<Source,16>, bed:vec4f
}
@group(0) @binding(0) var<uniform> f:Frame;
@group(0) @binding(1) var<storage,read_write> places:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> motion:array<vec4f>;
@group(0) @binding(3) var<storage,read> heights:array<f32>;
@group(0) @binding(4) var<storage,read_write> counts:array<atomic<u32>>;
@group(0) @binding(5) var<storage,read_write> parcels:array<vec4u>;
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
  let a=heights[i];let b=heights[i+1u];let c0=heights[i+${cols}u];let e=heights[i+${cols+1}u];
  if (d.x+d.y<=1.) {
    return vec3f(a+d.x*(b-a)+d.y*(c0-a),.5*(b-a),.5*(c0-a));
  }
  return vec3f(e+(1.-d.x)*(c0-e)+(1.-d.y)*(b-e),.5*(e-c0),.5*(e-b));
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
  let dt=f.tick.x;
  let t=f.tick.y;
  let mode=u32(f.tick.z);
  let strength=f.heading.w;
  let radius=f.center.w;
  let center=f.center.xyz;
  let sampleGrain=f.bed.x>=0.&&(i&u32(f.bed.z))==0u;
  let parcel=i>>u32(f.bed.y);
  let lane=(i+arrayLength(&places)-u32(f.span.x))%arrayLength(&places);
  var p=places[i];
  var v=motion[i];
  if(lane<u32(f.span.y)){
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
      if(bed<0.&&mode<=5u){kind=5.;}
      y=max(0.,bed)+.09+.28*q;
    }
    if(sampleGrain){
      let pickup=select(0u,cellAt(xz),src.shape.w==1.&&kind==f.bed.x);
      parcels[parcel]=vec4u(pickup,0u,u32(f.tick.w)+1u,u32(f.bed.w));
    }
    if(src.shape.w==2.){y+=q*11.;}
    let force=src.shape.y*(.4+.6*rand(seed+79u));
    let h=force*(.16+.84*q);
    let lift=select(force*(1.5-q),-force,src.shape.w==2.);
    let seconds=select(17.+13.*rand(seed+83u),.6+1.5*q,kind==7.);
    p=vec4f(xz.x,y,xz.y,seconds);
    v=vec4f(h*dir.x,lift,h*dir.y,kind+.01+.97*rand(seed+7u));
  }
  if(p.w==0.){return;}
  var kind=u32(v.w);
  let tint=fract(v.w);
  let plant=kind>=2u&&kind<=4u;
  let flame=kind==7u;
  let floater=plant||kind==1u||kind>=7u;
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
  let gravity=select(select(12.,select(4.,3.+2.*tint,plant),floater),-5.,flame);
  var breeze=vec3f(1.9+.8*f.heading.z,tint-.5,.78+f.heading.x);
  if(plant&&!held&&mode!=2u){
    let leaf=fract(t*(.47+.55*tint)+tint);
    let flutter=1.-4.*abs(leaf-.5);
    breeze+=vec3f(flutter*1.5,flutter*.81,3.2*(tint-.5)-.82*flutter);
  }
  speed+=((breeze-speed)*select(.16,.84,floater)-vec3f(0,gravity,0))*dt;
  if(mode==2u&&(dist2<radius*radius*1.4||held)){
    // Each orbit has its own angular speed, latitude and interior radius.
    let a=6.283185*tint+t*(.7+.6*rand(i+42u));
    let y=rand(i+52u)*2.-1.;
    let s=sqrt(max(0.,1.-y*y));
    let ball=clamp(.09*radius,.68,2.25)*(.74+.26*strength);
    let offset=vec3f(s*cos(a),y,s*sin(a))*ball*pow(.01+.99*rand(i+5u),.33333);
    let gap=delta+offset;
    bound=true;
    life=max(life,5.);
    let chase=clipSpeed(gap*(7.+strength*6.),18.+3.*radius);
    speed=mix(speed,chase,min(1.,dt*16.));
  }else if(held&&mode>=11u){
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
    let peel=select(select(.16,.28,kind==0u),.04,kind==1u)+select(.71,.81,kind==1u)*tint;
    bound=strength>peel&&dist2<radius*radius*4.;
    // Sample a volume, avoiding square faces on a high-count release.
    let angle=6.283185*rand(i+169u);
    let vertical=rand(i+435u)*2.-1.;
    let horizontal=sqrt(max(0.,1.-vertical*vertical));
    let scatter=vec3f(horizontal*cos(angle),vertical,horizontal*sin(angle))*
      (.21+.42*rand(i+16u));
    if(bound){
      speed=clipSpeed((delta+scatter*2.2)*12.,90.);
    }else{
      let spread=select(select(1.,1.36,kind==0u),.52,kind==1u);
      let drive=select(1.8,20.+19.*strength,blast)*(.84+.32*rand(i+103u));
      speed=f.heading.xyz*drive+scatter*spread*select(3.,12.,blast);
    }
  }else if(mode==1u&&abs(delta.y)<radius*2.3){
    // Helical shell, broad at the mouth. Offset confinement provides
    // centripetal acceleration even for a travelling vortex.
    let d=length(delta.xz);
    if(d<radius*1.38){
      let axis=delta.xz/max(.01,d);
      let rise=clamp((-delta.y+.5)/radius,0.,1.);
      let band=radius*(.14+.18*tint+.42*rise);
      let swirl=axis*(d-band)*6.+vec2f(-axis.y,axis.x)*(5.+radius*.75+strength*12.);
      let up=radius*(.66+tint*.52)-max(0.,-delta.y)*.68;
      speed=mix(speed,vec3f(swirl.x,up,swirl.y),min(1.,dt*9.));
      life=max(life,2.);
    }
  }else if(dist2<radius*radius){
    let pull=(1.-dist2/(radius*radius))*(.32+strength);
    if(mode==3u){speed.y+=61.*pull*dt;}
    if(mode==4u){speed+=f.heading.xyz*102.*pull*dt;}
    if(mode==5u){speed.y-=106.*pull*dt;}
    if(mode==8u){speed.y+=19.*pull*dt;}
    if(mode==10u&&kind!=6u){speed*=max(0.,1.-dt*17.*pull);}
  }
  if(flame&&(mode==1u||mode==4u)&&dist2<radius*radius*2.25){
    let wake=select(f.heading.xyz,vec3f(.71,.26,.34),dot(f.heading.xyz,f.heading.xyz)<.01);
    speed+=(wake*(12.+strength*24.)+vec3f(0,5,0))*dt;
    life=max(life,1.4+1.5*tint);
  }
  point+=speed*dt;
  let bed=surface(point.xz);
  let floorY=select(bed.x,max(0.,bed.x),plant||kind==5u||flame)+.036;
  if(point.y<floorY){
    point.y=floorY;
    let bounce=select(select(.28,.08,floater),.54+.21*tint,kind==6u);
    speed=vec3f(speed.x*.75,max(0.,-speed.y)*bounce,speed.z*.75);
    if(kind<=1u&&!bound){
      // Reuse the four terrain loads for the gradient. Snow settles on
      // steeper slopes. Sand rolls and sheds its momentum more slowly.
      let snow=kind==1u;
      let slip=clamp(length(bed.yz)-select(.62,.905,snow),0.,1.);
      let slide=speed.xz*select(.86,.46,snow)-bed.yz*slip*dt*9.;
      speed=vec3f(slide.x,speed.y,slide.y);
      if(sampleGrain&&slip<.04&&dot(speed,speed)<.36&&parcels[parcel].x!=0u&&parcels[parcel].y==0u){
        parcels[parcel].y=cellAt(point.xz);
      }
    }
    if(kind==5u||flame){life=min(life,.16);}
  }
  // A small reusable prefix stays on the ground between casts. Queue
  // rotation naturally replaces the old residue as new soil is lifted.
  if(i<min(1024u,arrayLength(&places)/64u)&&kind<=4u){life=max(life,.2);}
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
    let speed=motion[i].xyz;
    if(life!=0.){
      atomicAdd(&sums[0],1u);
      if(dot(speed,speed)>.01){atomicAdd(&sums[1],1u);}
      if(life<0.){atomicAdd(&sums[2],1u);}
    }
  }
  workgroupBarrier();
  if(lane<3u){atomicAdd(&counts[lane],atomicLoad(&sums[lane]));}
}`;

async function gpuBank(renderer,world,position,velocity){
  const backend=renderer.backend,d=backend.device,q=d.queue;
  const code=d.createShaderModule({label:'Wild grain dynamics',code:gpuCode(world)});
  const layout=d.createBindGroupLayout({entries:['uniform','storage','storage','read-only-storage','storage','storage']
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
  const counts=d.createBuffer({size:12,usage:U.STORAGE|U.COPY_SRC|U.COPY_DST});
  const read=d.createBuffer({size:12,usage:U.COPY_DST|U.MAP_READ});
  const bytes=PARCELS*16;
  const records=d.createBuffer({size:bytes,usage:U.STORAGE|U.COPY_SRC|U.COPY_DST});
  const receipts=d.createBuffer({size:bytes,usage:U.COPY_DST|U.MAP_READ});
  const group=d.createBindGroup({layout,entries:[uniforms,backend.get(position).buffer,
    backend.get(velocity).buffer,surface,counts,records].map((buffer,binding)=>({binding,resource:{buffer}}))});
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
      if(version!==world.version){
        if(version<0||world.renderedVersion>version||!world.changed?.size||world.changed.size>12000||world.rebuild!==lastRebuild){
          q.writeBuffer(surface,0,world.heights);
        }else{
          const changes=Array.from(world.changed).sort((a,b)=>a-b);
          for(let i=0;i<changes.length;){
            const start=changes[i++];
            while(i<changes.length&&changes[i]-changes[i-1]<256)i++;
            q.writeBuffer(surface,start*4,world.heights,start,changes[i-1]+1-start);
          }
        }
        version=world.version;lastRebuild=world.rebuild;
      }
      q.writeBuffer(uniforms,0,frame);
      run(move,n,collect);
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
    dispose(){uniforms.destroy();surface.destroy();counts.destroy();read.destroy();records.destroy();receipts.destroy();}
  };
}

// WebGL2 uses a smaller particle pool and the same material and field inputs.
function cpuBank(world,position,velocity){
  const p=position.array,v=velocity.array,cap=p.length/4;
  const records=new Uint32Array(4*PARCELS);
  function cell(x,z){
    return x<1||z<1||x>(world.size||1024)-1||z>(world.depth||1024)-1?0:Math.floor(x*.5+.5)+(world.cols||513)*Math.floor(z*.5+.5);
  }
  function sample(f,i){return f[extra]>=0&&((i>>2)&f[extra+2])===0;}
  const random=Math.random;
  function step(f,n){
    const dt=f[8],t=f[9],mode=f[10],r=f[3],power=f[7];
    let source=16;
    for(let j=0;j<f[13];j++){
      while(j>=f[source+3])source+=8;
      const i=4*((f[12]+j)%cap),a=random()*6.283185,s=Math.sin(a),c=Math.cos(a);
      const off=f[source+6]*Math.sqrt(random()),force=f[source+5]*(.4+.6*random());
      let kind=f[source+4];const style=f[source+7];
      p[i]=f[source]+c*off;p[i+2]=f[source+2]+s*off;
      if(style===1){
        const bed=world.height(p[i],p[i+2]);
        if(bed<0&&mode<=5)kind=5;
        p[i+1]=Math.max(0,bed)+.14;
      }else p[i+1]=f[source+1]+random()*(style===2?11:.3);
      p[i+3]=kind===7?.6+1.5*random():17+13*random();
      v[i]=c*force;v[i+1]=force*(style===2?-1:1);v[i+2]=s*force;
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
      const x=f[0]-p[i],y=f[1]-p[i+1],z=f[2]-p[i+2],dist=x*x+y*y+z*z;
      let kind=Math.floor(v[i+3]);
      const seed=v[i+3]-kind,held=p[i+3]<0;
      let life=Math.abs(p[i+3])-dt,bound=false;
      if(mode===10&&kind===5&&dist<r*r){
        v[i+3]++;kind=6;
        v[i+1]=Math.min(v[i+1],-4-6*seed);
        life=Math.max(life,7+4*seed);
      }
      v[i]+=(1.6-v[i])*.51*dt;v[i+2]+=(.81-v[i+2])*.51*dt;
      const plant=kind>=2&&kind<=4;
      v[i+1]-=(kind===7?-4:kind===0||kind===5||kind===6?12:plant?3+2*seed:4)*dt;
      if(plant&&!held&&mode!==2){
        const flutter=1-4*Math.abs(((t*(.47+.55*seed)+seed)%1)-.5);
        v[i]+=1.5*flutter*dt;v[i+1]+=.81*flutter*dt;
        v[i+2]+=dt*(3.2*(seed-.5)-.82*flutter);
      }
      if(mode===2&&(dist<r*r*1.4||held)){
        const a=seed*6.283+t*(1+seed),rad=Math.min(2.25,Math.max(.7,r*.09));
        const j=(i*31%113)/56-1,scale=rad*Math.sqrt(1-j*j)*(.3+.7*((i%131)/131));
        const k=Math.min(1,16*dt);
        v[i]+=k*((x+scale*Math.cos(a))*10-v[i]);
        v[i+1]+=k*((y+rad*j)*10-v[i+1]);
        v[i+2]+=k*((z+scale*Math.sin(a))*10-v[i+2]);
        bound=true;life=Math.max(life,5);
      }else if(held&&mode>=11){
        const wet=mode===12,s=(3+random()*10)*(wet?.83:1),a=random()*6.283185,k=wet?1.5:-6;
        v[i]=f[4]*k+s*Math.cos(a);v[i+1]=f[5]*k+s*(.38+random())*(wet?.55:1);v[i+2]=f[6]*k+s*Math.sin(a);
        if(wet&&kind===5)life=Math.min(life,1.6);
      }else if(held&&(mode===6||mode===7)){
        const threshold=kind===1?.04+.81*seed:kind===0?.28+.71*seed:.16+.71*seed;
        bound=power>threshold&&dist<4*r*r;
        const push=(mode===6?20+19*power:1.8)*(.84+.32*(i%223)/223);
        const angle=i*2.39996,h=(i%397)/198-1,w=Math.sqrt(1-h*h);
        const scale=(.21+.42*seed)*(bound?22:(mode===6?12:3)*(kind===1?.52:kind===0?1.36:1));
        v[i]=(bound?x*10:f[4]*push)+Math.cos(angle)*w*scale;
        v[i+1]=(bound?y*10:f[5]*push)+h*scale;
        v[i+2]=(bound?z*10:f[6]*push)+Math.sin(angle)*w*scale;
      }else if(mode===1&&x*x+z*z<r*r*1.9&&Math.abs(y)<r*2.3){
        const d=Math.max(.01,Math.sqrt(x*x+z*z)),k=Math.min(1,dt*9);
        const band=r*(.14+.18*seed)+Math.min(r,Math.max(0,-y))*.42;
        const pull=(d-band)*6/d,spin=(5+r*.75+power*12)/d;
        v[i]+=k*(x*pull-z*spin-v[i]);v[i+2]+=k*(z*pull+x*spin-v[i+2]);
        v[i+1]+=k*(r*(.66+seed*.52)-Math.max(0,-y)*.68-v[i+1]);
      }else if(dist<r*r){
        const push=(1-dist/(r*r))*(.32+power)*dt;
        if(mode===4)for(let j=0;j<3;j++)v[i+j]+=102*f[4+j]*push;
        if(mode===10&&kind!==6)for(let j=0;j<3;j++)v[i+j]*=Math.max(0,1-17*push);
        v[i+1]+=(mode===3?61:mode===5?-106:mode===8?19:0)*push;
      }
      if(kind===7&&(mode===1||mode===4)&&dist<r*r*2.25){
        const force=(12+24*power)*dt,aimed=f[4]||f[5]||f[6];
        v[i]+=(aimed?f[4]:.71)*force;v[i+1]+=(aimed?f[5]:.26)*force+5*dt;
        v[i+2]+=(aimed?f[6]:.34)*force;life=Math.max(life,1.4+1.5*seed);
      }
      p[i]+=v[i]*dt;p[i+1]+=v[i+1]*dt;p[i+2]+=v[i+2]*dt;
      const bed=world.height(p[i],p[i+2]);
      const h=(plant||kind===5||kind===7?Math.max(0,bed):bed)+.036;
      if(p[i+1]<h){
        p[i+1]=h;v[i]*=.75;v[i+1]=Math.max(0,-v[i+1])*(kind===6?.54+.21*seed:.18);v[i+2]*=.75;
        if(kind<=1&&!bound&&f[extra]>=0){
          const gx=world.height(p[i]+1,p[i+2])+.036-h,gz=world.height(p[i],p[i+2]+1)+.036-h;
          const slip=Math.min(1,Math.max(0,Math.sqrt(gx*gx+gz*gz)-(kind===1?.905:.62)));
          const drag=kind===1?.46:.86;
          v[i]=v[i]*drag-gx*slip*dt*9;v[i+2]=v[i+2]*drag-gz*slip*dt*9;
          if(sample(f,i)&&slip<.04&&v[i]**2+v[i+1]**2+v[i+2]**2<.36){
            const j=4*((i>>2)>>f[extra+1]);
            if(records[j]&&!records[j+1])records[j+1]=cell(p[i],p[i+2]);
          }
        }
        if(kind===5||kind===7)life=Math.min(life,.16);
      }
      if(i/4<Math.min(1024,Math.floor(cap/64))&&kind<=4)life=Math.max(life,.2);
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
  const sun=scene.children.find(child=>child.isDirectionalLight);
  function particleColor(pos,motion){
    const k=uint(motion.w),seed=motion.w.fract();
    const paint=mix(shade.element(k),palette.element(k),seed);
    const movement=motion.xyz.dot(motion.xyz).mul(.035).clamp(0,1);
    const q=pos.sub(centerLight.xyz).mul(centerLight.w);
    const near=q.dot(q).oneMinus().clamp(0,1);
    const facing=q.y.sub(q.x.mul(.41)).add(q.z.mul(.28)).mul(.88).sub(.37);
    const directional=facing.mul(near).add(1).clamp(.28,1.14);
    const ambient=movement.mul(.39).add(.52).mul(daylight).mul(directional);
    return paint.mul(k.equal(7).select(1.42,ambient));
  }
  material.colorNode=varying(particleColor(positionGeometry,attribute('grainMotion','vec4')));
  const points=new THREE.Points(geometry,material);
  points.name='Wild grains';points.frustumCulled=false;points.visible=false;scene.add(points);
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
    const angle=seed.mul(28).add(clock.mul(seed.add(.4)).mul(2.3));
    const axis=vec2(angle.cos(),angle.sin()),cross=vec2(axis.y,axis.x.negate());
    const scale=seed.mul(.74).add(.54).mul(kind.equal(0).select(.042,.104));
    const shift=axis.mul(positionGeometry.y).add(cross.mul(positionGeometry.x))
      .mul(scale).add(modelViewMatrix.mul(vec4(b.xyz,0)).xy.mul(positionGeometry.y.mul(.0025)));
    const center=modelViewMatrix.mul(vec4(a.xyz,1));
    m.vertexNode=cameraProjectionMatrix.mul(center.add(vec4(shift,0,0)));
    m.colorNode=varying(particleColor(a.xyz,b).mul(positionGeometry.y.mul(.24).add(1.09)));
    flakes=new THREE.Mesh(g,m);flakes.frustumCulled=false;flakes.visible=false;
    flakes.name='Near grain silhouettes';scene.add(flakes);
  }
  const stats={capacity:cap,gpu,submitted:0,emitted:0,live:0,moving:0,captured:0,movedM3:0};
  const settling=createSettling(world,cap,stats);
  const f=new Float32Array(size);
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
  function step(dt,time,p,field){
    const m=field?.impact?(field.impact==='water'?12:11):Math.max(0,modes.indexOf(field?.mode));
    const x=field?.x??p.x,y=field?.y??p.y,z=field?.z??p.z;
    const r=Math.max(1,field?.radius||8),strength=Math.min(1,Math.max(0,field?.strength??1));
    dt=Math.max(0,Math.min(dt,.066));
    const inReach=m>5||y-Math.max(0,world.height(x,z))<=r;
    if(strength>0&&dt>0&&inReach&&((m>=1&&m<=5)||(m>=8&&m<=10))){
      const rate=m===2?.54:m===1?.36:m===9?.14:.085;
      const type=m===8?7:m===9?5:m===10?6:groundType(world);
      const n=Math.max(1,cap*rate*dt*(.4+strength*.6));
      const added=add(x,m===9?y+5:y,z,type,n,m===9?14:2+strength*5,r*(m===2?.88:.67),m===9?2:1);
      if(added&&type===settling?.material){
        f[extra+3]=settling.weight(r,strength);watch=31;
      }
    }
    inactive=total||m?0:inactive+dt;
    if(inactive>30.1){cursor=active=Math.min(active,remnant);}
    const start=cursor;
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
    daylight.value=sun?Math.min(1,.26+.32*sun.intensity):1;
    f[0]=x;f[1]=y;f[2]=z;f[3]=r;
    f[4]=field?.dx||0;f[5]=field?.dy||0;f[6]=field?.dz||0;f[7]=strength;
    f[8]=dt;f[9]=time;f[10]=m;f[11]=serial++%1048576;
    f[12]=start;f[13]=total;f[14]=queued;f[15]=active;
    delay-=dt;
    const collect=watch>0&&!reading&&delay<=0;
    bank.step(f,active,collect);total=queued=0;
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
    total=queued=cursor=active=inactive=watch=delay=0;
    stats.emitted=stats.submitted=stats.live=stats.moving=stats.captured=stats.movedM3=0;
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
