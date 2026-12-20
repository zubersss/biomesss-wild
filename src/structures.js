import {moveBody,rigidBed,snare} from './throw.js';
import {beamDensity,logDensity,immersed,driftWake} from './buoyancy.js';
import {masonry} from './masonry.js'

// One static instance buffer per primitive, shared by the entire village.
// A stone or timber keeps its instance when its support fails.
export const town=[
  {kind:'tower',x:514,z:466,pad:4.35,level:8.15,yaw:-.12},
  {kind:'mill',x:476,z:455,pad:5.6,level:9.42,yaw:.43},
  {kind:'house',x:492,z:473,pad:5.7,level:8.22,yaw:.38},
  {kind:'house',x:502,z:451,pad:5.5,level:8.54,yaw:-.19},
  {kind:'house',x:484,z:465,pad:5.15,level:8.82,yaw:.82},
  {kind:'house',x:490,z:448,pad:5.25,level:9.04,yaw:-.22},
  {kind:'house',x:470,z:477,pad:5.6,level:8.54,yaw:.91},
];
// Landmark bases occupy graded footprints. The last tower in older
// saves is the player's summoned one, so migrate its indices on load.
export const lookouts=[
  {kind:'vane',x:1710,z:1300,pad:5,yaw:-.16,ink:0xea5325},
  {kind:'vane',x:3270,z:3070,pad:5,yaw:.18,ink:0x22bca9},
  {kind:'vane',x:1310,z:3410,pad:5,yaw:.37,ink:0xe0a633},
  {kind:'vane',x:3524,z:872,pad:5,yaw:-.32,ink:0xb44b69},
]
const TAU=2*Math.PI,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wood=0x63412e,oak=0x966443,dark=0x392a28,glaze=0x27414c;
const stone=[0xa29b90,0xbbb2a2,0xada898,0xb2a58e,0xa49b8d];
const timber=new Set([wood,oak,dark,0x674638])
const damaging=new Set(['gather','whirl','push','crush','lift','fire'])
const FIXED=0,BONDED=1,FREE=2,REST=3;
// Sweeps are only needed when a fast projectile is near a standing house.
// Limit the work per contact solve even if a whole tower was gathered.
const SWEEPS=12,IMPACTS=2;
const box=0,cone=1,attic=2;

// Rotate about Y, then local X and Z. Retain the original orientation
// to tip an attached section about a common horizontal axis.
function orient(p,yaw,pitch,roll){
  const cy=Math.cos(.5*yaw),sy=Math.sin(.5*yaw);
  const cx=Math.cos(.5*pitch),sx=Math.sin(.5*pitch);
  const cz=Math.cos(.5*roll),sz=Math.sin(.5*roll);
  p.qx=cy*sx*cz+sy*cx*sz;p.qy=sy*cx*cz-cy*sx*sz;
  p.qz=cy*cx*sz-sy*sx*cz;p.qw=cy*cx*cz+sy*sx*sz;
}
function rotate(p){
  const s=Math.sin(.5*p.angle),w=Math.cos(.5*p.angle),x=p.uz*s,z=-p.ux*s;
  p.qx=w*p.ax+x*p.aw-z*p.ay;
  p.qy=w*p.ay+z*p.ax-x*p.az;
  p.qz=w*p.az+z*p.aw+x*p.ay;
  p.qw=w*p.aw-x*p.ax-z*p.az;
}
function bottom(p){
  return .5*(p.w*Math.abs(2*(p.qx*p.qy+p.qz*p.qw))+
    p.h*Math.abs(1-2*(p.qx*p.qx+p.qz*p.qz))+
    p.d*Math.abs(2*(p.qy*p.qz-p.qx*p.qw)));
}
// The splash is queued for the next frame. Snapshot the shaft direction
// and velocity now, before the next rotation or the splash's own current.
function footprint(out,p,flow){
  out.vx=p.vx-flow.x;out.vz=p.vz-flow.z;
  out.axisX=1;out.axisZ=out.span=0;
  out.timber=!!p.wood||timber.has(p.color);
  if(!out.timber||!Number.isFinite(p.qw))return;
  const x=p.qx,y=p.qy,z=p.qz,w=p.qw;
  let dx,dy,dz,half,side;
  // Split logs run along local Y. A building can lose a lintel,
  // upright or floorboard, with its long edge along any local axis.
  if(p.wood||p.h>=p.w&&p.h>=p.d){
    dx=2*(x*y-z*w);dy=1-2*(x*x+z*z);dz=2*(y*z+x*w);
    half=p.wood?p.ry:.5*p.h;side=p.wood?p.rx:.5*Math.max(p.w,p.d);
  }else if(p.w>p.d){
    dx=1-2*(y*y+z*z);dy=2*(x*y+z*w);dz=2*(x*z-y*w);
    half=.5*p.w;side=.5*Math.max(p.h,p.d);
  }else{
    dx=2*(x*z+y*w);dy=2*(y*z-x*w);dz=1-2*(x*x+y*y);
    half=.5*p.d;side=.5*Math.max(p.w,p.h);
  }
  const planar=Math.sqrt(dx*dx+dz*dz),tilt=Math.abs(dy);
  if(!(planar>.001&&half>side))return;
  // Only the part intersecting the waterline launches a crest. A shaft
  // dropped almost vertically should make a nearly round entrance.
  const cross=p.wood?side*planar:Math.max(0,bottom(p)-half*tilt);
  out.span=planar*Math.min(half-side,cross/Math.max(.001,tilt));
  out.axisX=dx/planar;out.axisZ=dz/planar;
}
// A vault carries the building until its roof actually breaks. Water and
// loose ice do not serve as load-bearing foundations.
function bearingHeight(w,x,z,y){
  return w.strata?.floor(x,z,y)??w.height(x,z);
}
function bearings(b){
  const w=b.owner.world;
  b.feet=[];
  for(const p of b.parts){
    if(p.level||!p.load)continue;
    b.feet.push(p);
    const a=p.anchors=[];
    // Sample both ends of each long footing so it can span a narrow
    // hole but loses bearing when most of the span is excavated.
    function point(x,z){
      const u=p.x+x*b.c+z*b.s,v=p.z+z*b.c-x*b.s;
      a.push(u,v,Math.min(b.y,bearingHeight(w,u,v,p.y)));
    }
    point(0,0);
    if(p.w>2){point(-p.w*.38,0);point(p.w*.38,0);}
    if(p.d>2){point(0,-p.d*.38);point(0,p.d*.38);}
  }
}
function undermined(w,p){
  const a=p.anchors;
  let lost=0;
  for(let i=0;i<a.length;i+=3){
    if(bearingHeight(w,a[i],a[i+1],p.home[1])<a[i+2]-.58)lost++;
  }
  return lost*6>a.length;
}

// An intact building has a cheap whole-footprint collision. After damage,
// only surviving components at the traveller's height still block a breach.
function pushPiece(player,p,r){
  if(p.state!==FIXED)return false;
  const dx=player.x-p.x,dz=player.z-p.z;
  if(dx*dx+dz*dz>(r+.5*(p.w+p.h+p.d))**2)return false;
  const half=bottom(p);
  if(player.y+1.64<=p.y-half||player.y+.11>=p.y+half)return false;
  const a=p.qx,b=p.qy,c=p.qz,d=p.qw;
  // Project all three oriented axes onto XZ, retaining the horizontal
  // extents of tilted frames, shutters and rafters.
  const xx=1-2*(b*b+c*c),xz=2*(a*c-b*d),length=Math.hypot(xx,xz);
  const ux=length>.0001?xx/length:1,uz=length>.0001?xz/length:0;
  const yx=2*(a*b-c*d),yz=2*(b*c+a*d),zx=2*(a*c+b*d),zz=1-2*(a*a+b*b);
  const w=.5*(length*p.w+Math.abs(ux*yx+uz*yz)*p.h+Math.abs(ux*zx+uz*zz)*p.d);
  const h=.5*(Math.abs(ux*yz-uz*yx)*p.h+Math.abs(ux*zz-uz*zx)*p.d);
  const x=dx*ux+dz*uz,z=dz*ux-dx*uz;
  let u=x-clamp(x,-w,w),v=z-clamp(z,-h,h);
  const dist=Math.hypot(u,v);
  if(dist>=r)return false;
  if(dist>.0001){u*=r/dist-1;v*=r/dist-1;}
  else if(w-Math.abs(x)<h-Math.abs(z)){u=(x<0?-1:1)*(w+r)-x;v=0;}
  else{v=(z<0?-1:1)*(h+r)-z;u=0;}
  player.x+=u*ux-v*uz;player.z+=u*uz+v*ux;
  return true;
}
function freeze(p){
  p.ax=p.qx;p.ay=p.qy;p.az=p.qz;p.aw=p.qw;p.angle=0;
}
// Project a world ray onto the local axes of a stone or timber. A padded
// box also catches a fast, finite-width projectile between two steps.
function boxHit(p,x,y,z,u,v,w,limit,pad){
  const a=p.qx,b=p.qy,c=p.qz,d=p.qw;
  let t=0,exit=limit;
  for(let j=0;j<3;j++){
    let ax,ay,az,r;
    if(j===0){ax=1-2*(b*b+c*c);ay=2*(a*b+c*d);az=2*(a*c-b*d);r=p.w*.5+pad;}
    else if(j===1){ax=2*(a*b-c*d);ay=1-2*(a*a+c*c);az=2*(b*c+a*d);r=p.h*.5+pad;}
    else{ax=2*(a*c+b*d);ay=2*(b*c-a*d);az=1-2*(a*a+b*b);r=p.d*.5+pad;}
    const pos=ax*x+ay*y+az*z,vel=ax*u+ay*v+az*w;
    if(Math.abs(vel)<1e-7){if(Math.abs(pos)>r)return limit;continue;}
    const t0=(-r-pos)/vel,t1=(r-pos)/vel;
    t=Math.max(t,Math.min(t0,t1));exit=Math.min(exit,Math.max(t0,t1));
    if(t>exit)return limit;
  }
  return t;
}
function part(b,level,x,y,z,w,h,d,color,load=0,ry=0,rx=0,rz=0,shape=box){
  const p={shape,level,load,color,w,h,d,
    mass:clamp(w*h*d*(timber.has(color)?beamDensity:2.3),.085,26),
    x:b.x+x*b.c+z*b.s,y:b.y+y,z:b.z+z*b.c-x*b.s,
    id:b.owner.counts[shape]++,state:FIXED,health:1,vx:0,vy:0,vz:0,spin:0,rest:0,bed:0,
    radius:clamp(Math.cbrt(w*h*d)*.43,.15,.72),dirty:true,held:0,flight:0,
    frost:0,scorch:0,coat:0};
  // A stable point inside the bundle, keyed to the actual piece.
  const k=b.owner.parts.length+1,lat=(k*.754877666%1)*2-1;
  const distance=Math.cbrt(k*.569840296%1),rad=distance*Math.sqrt(1-lat*lat);
  p.gx=rad*Math.sin(k*2.39996323);p.gz=rad*Math.cos(k*2.39996323);p.gy=distance*lat;
  orient(p,b.yaw+ry,rx,rz);
  p.home=[p.x,p.y,p.z,p.qx,p.qy,p.qz,p.qw];
  b.parts.push(p);b.owner.parts.push(p);
  if(load){b.support[level]+=load;b.total[level]+=load;}
  return p;
}
function house(b,i){
  const w=6.3+(i%3)*.42,d=4.6+(i%2)*.57,h=3.62+(i%3)*.22;
  const wall=[0xffe3b4,0xe8c697,0xf4dfbb,0xe4c6a6][i%4];
  const snowy=b.owner.world.biome==='snow';
  const roof=snowy?0xcbd9e0:[0x49585a,0xb36b46,0x994d35,0x4d6362][i%4];
  const face=d*.5,peak=h+2.34;
  b.h=peak+.95;b.r=Math.hypot(w,d)*.5;
  b.halfX=w*.5+.22;b.halfZ=face+.26;
  // Stone footing, framed plaster bays and load-bearing corner posts.
  for(const s of [-1,1]){
    part(b,0,0,.2,s*face,w+.28,.72,.43,stone[i%5],2);
    part(b,0,s*w*.5,.2,0,.43,.72,d,stone[(i+1)%5],2);
    for(let a=-1;a<=1;a++){
      const x=a*w/3;
      part(b,1,x,h*.5+.21,s*face,w/3-.035,h-.48,.21,wall,1);
      if(a===0&&s===1){
        part(b,1,0,1.34,face+.17,1.26,2.55,.2,wood);
        part(b,1,0,2.61,face+.24,1.61,.19,.22,dark);
        part(b,1,.39,1.43,face+.31,.12,.12,.12,0xf7b451);
        part(b,0,0,.14,face+.46,1.83,.3,.85,stone[1]);
      }else{
        const sz=face+.17;
        part(b,1,x,2.17,s*sz,1.07,1.33,.13,dark);
        part(b,1,x,2.17,s*(sz+.079),.88,1.08,.055,(i+a)%3?glaze:0xffb45a);
        part(b,1,x,2.17,s*(sz+.12),.073,1.16,.045,oak);
        part(b,1,x,2.24,s*(sz+.12),.93,.07,.046,oak);
        part(b,1,x,1.48,s*(sz+.14),1.3,.13,.28,wood);
        if(s===1&&a&&i%2)for(const k of [-1,1])
          part(b,1,x+k*.724,2.18,s*(sz+.04),.37,1.23,.09,0x3d6263);
      }
    }
    for(let j=0;j<4;j++)part(b,1,w*(j/3-.5),h*.5,s*(face+.115),.19,h,.24,wood,2);
    part(b,1,s*w*.5,h*.5+.21,0,.2,h-.48,d,wall,2);
    part(b,1,0,h-.06,s*(face+.11),w+.29,.26,.23,dark,1);
    part(b,2,s*w*.5,h+1.17,0,d,2.35,.22,wall,0,Math.PI/2,0,0,attic);
    part(b,2,s*(w*.5+.13),h+.94,0,.16,2.06,.22,wood);
    part(b,2,s*(w*.5+.12),h,0,.18,.24,d+.36,dark);
    for(const k of [-1,1]){
      part(b,2,s*(w*.5+.146),h+.61,k*.51,.12,.75,.52,dark);
      part(b,2,s*(w*.5+.223),h+.61,k*.51,.05,.61,.39,i%2?glaze:0xd89b65);
    }
    // Four overlapping courses per side, with a projecting eave.
    const angle=Math.atan2(2.34,face),span=Math.hypot(2.34,face)+.63;
    for(let j=0;j<4;j++){
      const t=span*(j+.5)/4;
      part(b,2,0,peak-t*Math.sin(angle),s*t*Math.cos(angle),w+.94,.21,span*.25+.08,
        roof+(j%2?0x070504:0),0,0,s*angle).shingles=!snowy;
    }
    for(const a of [-1,1])
      part(b,2,a*(w*.5+.46),peak-.09-span*.5*Math.sin(angle),s*span*.5*Math.cos(angle),
        .16,.28,span,wood,0,0,s*angle);
  }
  part(b,2,0,peak+.03,0,w+1.06,.29,.36,dark);
  if(i%2===0){
    // Small gabled porch with two carved posts.
    for(const side of [-1,1]){
      part(b,1,side*.98,1.31,face+1.15,.19,2.56,.19,oak);
      part(b,1,side*.98,.27,face+1.15,.34,.53,.34,stone[2]);
      part(b,2,side*.66,2.945,face+.87,1.52,.19,1.81,roof,0,0,0,-side*.46);
      part(b,2,side*.66,2.85,face+1.75,1.54,.17,.16,wood,0,0,0,-side*.46);
    }
    part(b,2,0,2.6,face+1.61,2.36,.19,.17,wood);
  }
  part(b,2,w*.27,peak-.33,-.85,.76,2.48,.68,stone[3]);
  part(b,2,w*.27,peak+.91,-.85,.94,.23,.84,0x674638);
  for(const a of [-1,1]){
    part(b,1,a*(w*.5+.12),h*.58,0,.15,Math.hypot(d*.66,h*.86),.19,wood,0,0,a*.81);
    part(b,1,a*w*.33,3.06,face+.2,.14,1.52,.14,wood,0,0,0,a*.84);
  }
}
function tower(b){
  b.r=3.24;b.h=12.55;
  const n=14,dh=1.025;
  for(let j=0;j<11;j++){
    const band=j===0||j===7||j===10;
    const r=j===0?2.87:j>=10?2.88:2.66;
    for(let i=0;i<n;i++){
      if((j===1||j===2)&&i===0)continue;
      if((j===5||j===8)&&i%4===1)continue;
      const a=TAU*(i+(j%2&&j>2?.5:0))/n;
      part(b,j,r*Math.sin(a),dh*(j+.5)-.13,r*Math.cos(a),
        2*r*Math.tan(Math.PI/n)+.06,dh,band?.91:.64,
        band?0x807668:stone[(i+3*j)%5],1,a);
      if(j===10&&i%2===0)
        part(b,11,r*Math.sin(a),dh*11+.43,r*Math.cos(a),1.24,1.15,.89,stone[i%5],0,a);
    }
  }
  part(b,1,0,1.63,2.75,1.35,3.38,.38,wood);
  for(const s of [-1,1])part(b,1,s*.73,1.64,3,.17,3.36,.17,dark);
  for(const y of [.76,1.72,2.68])part(b,1,0,y,3,1.35,.12,.16,dark);
  for(let i=0;i<7;i++){
    const a=TAU*i/7;
    part(b,9,3.05*Math.sin(a),9.87,3.05*Math.cos(a),.57,1.17,.54,stone[i%5],0,a,.26);
  }
  for(const s of [-1,1]){
    const a=.61*s;
    part(b,8,3.07*Math.sin(a),7.94,3.07*Math.cos(a),.91,2.91,.13,0x982e27,0,a);
    part(b,8,3.15*Math.sin(a),8.14,3.15*Math.cos(a),.34,.34,.07,0xffc969,0,a,0,.785);
  }
  part(b,10,0,11.14,0,4.17,.25,4.17,0x55443c);
  part(b,11,-1.6,13,.38,.125,3.88,.125,wood);
  part(b,11,-.58,14.46,.38,2.08,.88,.08,0x9a3026);
}
// A wind-driven solar wheel. The twelve sails are built from the same
// breakable solids as the tower, with local pivots retained after repair.
function vane(b){
  b.r=2.8;b.h=21;b.hub=14.4
  const brass=0xf3b34f,slate=0x234753
  for(let i=0;i<10;i++){
    const r=4.65-.28*i
    part(b,i,0,i+.49,0,r,1,r,i===1||i===8?brass:i%2?slate:0x396269,2)
    for(const s of [-1,1])part(b,i,0,i+.5,s*(r*.5+.05),.48,1.01,.15,i%3?b.ink:brass)
  }
  part(b,9,0,12,0,1.15,5.8,1.15,slate,1)
  part(b,10,0,b.hub,1,1.86,1.86,2.22,brass,1)
  function blade(x,y,z,w,h,ink,roll){
    const p=part(b,11,0,0,0,w,h,.32,ink)
    p.bx=x;p.by=y;p.bz=z;p.roll=roll
    b.blades.push(p);rotor(b,p)
    p.home=[p.x,p.y,p.z,p.qx,p.qy,p.qz,p.qw]
  }
  for(let i=0;i<24;i++){
    const a=TAU*i/24,c=Math.cos(a),s=Math.sin(a)
    blade(6*c,6*s,1.77,.3,1.61,brass,a)
    if(i%2)continue
    blade(3.48*c,3.48*s,1.58,5.4,.29,brass,a)
    blade(4.13*c-.44*s,4.13*s+.44*c,1.83,3.61,.88,i%4?b.ink:0xffe8b8,a+.24)
    blade(6.73*c,6.73*s,1.82,1.19,.32,brass,a+.32)
  }
  blade(0,0,2.21,2.22,2.22,b.ink,.785)
  blade(0,0,2.45,1.09,1.09,brass,0)
}
function rotor(b,p){
  const a=b.turn,x=p.bx*Math.cos(a)-p.by*Math.sin(a),y=p.bx*Math.sin(a)+p.by*Math.cos(a);
  p.x=b.x+x*b.c+p.bz*b.s;p.z=b.z-x*b.s+p.bz*b.c;
  p.y=b.y+(b.hub??8.69)+y;
  orient(p,b.yaw,0,p.roll+a);
  p.dirty=true;
}
function mill(b){
  b.r=3.65;b.h=14;
  for(let j=0;j<5;j++){
    const r=3.1-.213*j;
    for(let i=0;i<12;i++){
      const a=i*TAU/12;
      if(j===0&&!i)continue;
      part(b,j,r*Math.sin(a),j*1.95+.9,r*Math.cos(a),.565*r,2,.52,
        j===0?stone[i%5]:0xffe2b8,1,a,-.103);
      part(b,j,r*Math.sin(a),j*1.95+1.84,r*Math.cos(a),.583*r,.21,.64,wood,0,a);
      if((j===1||j===3)&&i%3===1)
        part(b,j,(r+.32)*Math.sin(a),j*1.95+1,(r+.32)*Math.cos(a),.65,1.18,.16,glaze,0,a);
    }
  }
  part(b,0,0,1.04,3.22,1.85,2.23,.3,wood);
  part(b,5,0,11.63,0,5.71,4.17,5.71,b.owner.world.biome==='snow'?0xd7e2ed:0x624239,0,0,0,0,cone);
  part(b,5,0,13.83,0,.15,1.23,.15,wood);
  part(b,4,0,8.69,2.8,1.05,1.05,2.2,dark);
  for(let i=0;i<4;i++){
    const angle=i*TAU/4+.23;
    function wing(x,y,w,h,z,color){
      const p=part(b,4,0,0,0,w,h,.14,color);
      p.bx=x*Math.cos(angle)-y*Math.sin(angle);
      p.by=x*Math.sin(angle)+y*Math.cos(angle);
      p.bz=z;p.roll=angle;
      rotor(b,p);b.blades.push(p);
    }
    wing(0,3.6,.22,7.36,3.81,wood);
    wing(.76,4.63,1.31,4.78,3.66,0xffe9be);
    wing(1.41,4.6,.105,4.98,3.77,oak);
    for(let j=0;j<5;j++)wing(.73,2.29+j*1.19,1.65,.095,3.8,oak);
    wing(.77,6.55,1.22,.34,3.755,0xb04a34);
  }
}

// A few convex shapes are sufficient for the entire village. Batches survive
// resets, so restoring an old save never leaks geometry or material handles.
function gable(T){
  const v=[-.5,-.5,-.5,.5,-.5,-.5,0,.5,-.5,-.5,-.5,.5,.5,-.5,.5,0,.5,.5];
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(v,3));
  g.setIndex([0,2,1,3,4,5,0,1,4,0,4,3,0,3,5,0,5,2,1,2,5,1,5,4]);
  const flat=g.toNonIndexed();flat.computeVertexNormals();g.dispose();return flat;
}

// A spell and the windmill can both update the village before a render.
// Retain earlier writes until Three consumes this range on GPU upload.
function pendingRange(attribute,lo,hi,range){
  const start=lo*attribute.itemSize,end=(hi+1)*attribute.itemSize
  const ranges=attribute.updateRanges,pending=ranges[0]
  if(pending){
    // A previous update may have left two spans unconsumed. Collapse
    // to one conservative union, never dropping the second span.
    const last=ranges[ranges.length-1]
    const until=Math.max(end,last.start+last.count)
    pending.start=Math.min(start,pending.start)
    pending.count=until-pending.start
    ranges.length=1
  }else if(range){
    range.start=start;range.count=end-start;ranges.push(range)
  }else attribute.addUpdateRange(start,end-start)
  attribute.needsUpdate=true
}

const plaster=new Set([0xffe3b4,0xe8c697,0xf4dfbb,0xe4c6a6])
function finishTile(p){
  if(p.shingles)return 6
  if(timber.has(p.color))return p.h>Math.max(p.w,p.d)?5:4
  if(plaster.has(p.color))return 3
  return stone.includes(p.color)||p.color===0x807668?p.id%3:7
}
class Batch {
  constructor(T,geometry,n,scene,craft){
    this.finish=craft?masonry(T,geometry,n):null
    const mat=this.finish?.material||new T.MeshStandardMaterial({roughness:.88,metalness:0});
    const mesh=this.mesh=new T.InstancedMesh(geometry,mat,n);
    mesh.name='Village';mesh.castShadow=true;mesh.receiveShadow=true;
    // commit() publishes the full pending range, even across a shadow pass.
    // A stationary batch needs no new upload after the renderer consumes it.
    mesh.boundingSphere=new T.Sphere(new T.Vector3(490,10,465),47);
    this.object=new T.Object3D();this.color=new T.Color();this.ice=new T.Color(0xcceaff);
    this.min=this.start=n;this.max=this.end=-1;
    this.first={start:0,count:0};this.last={start:0,count:0};
    this.gap=0;
    scene.add(mesh);
  }
  update(p,init){
    const o=this.object,m=this.mesh;
    o.position.set(p.x,p.y,p.z);
    o.quaternion.set(p.qx,p.qy,p.qz,p.qw);
    o.scale.set(p.w,p.h,p.d);o.updateMatrix();
    m.setMatrixAt(p.id,o.matrix);
    if(init&&this.finish)this.finish.set(p.id,finishTile(p))
    // Apply a finish on the same instance, including when its support
    // lets go. Quantization keeps melting frost from uploading every frame.
    const coat=Math.round(16*p.frost)+32*Math.round(16*p.scorch);
    if(init||p.coat!==coat){
      p.coat=coat;
      m.setColorAt(p.id,this.color.setHex(p.color).multiplyScalar(1-.8*p.scorch).lerp(this.ice,.77*p.frost));
      this.start=Math.min(this.start,p.id);this.end=Math.max(this.end,p.id);
    }
    // _sync visits each shape in increasing instance order. Look for the
    // largest untouched gap between the mill, cottages and remote wheels.
    if(this.max>=0&&p.id-this.max-1>this.gap){
      this.gap=p.id-this.max-1;this.split=p.id;
    }
    this.min=Math.min(this.min,p.id);this.max=Math.max(this.max,p.id);
    const s=m.boundingSphere;
    s.radius=Math.max(s.radius,o.position.distanceTo(s.center)+Math.max(p.w,p.h,p.d));
  }
  commit(init){
    const m=this.mesh;
    if(this.max<0)return;
    const attr=m.instanceMatrix;
    // At most one extra write, and only to skip at least 6 KiB.
    if(this.gap>=96&&!attr.updateRanges.length){
      this.first.start=this.min*16;
      this.first.count=(this.split-this.gap-this.min)*16;
      this.last.start=this.split*16;
      this.last.count=(this.max-this.split+1)*16;
      attr.updateRanges.push(this.first,this.last);
      attr.needsUpdate=true;
    }else pendingRange(attr,this.min,this.max,this.first);
    if(init&&this.finish)pendingRange(this.finish.finish,this.min,this.max)
    if(this.end>=0){
      pendingRange(m.instanceColor,this.start,this.end);
      this.start=m.count;this.end=-1;
    }
    this.min=m.count;this.max=-1;this.gap=0;
  }
}

export class Structures {
  constructor(world){
    this.world=world;
    this.head=new Int32Array(128*128);
    this.flow={x:0,z:0};
    this.footprint={timber:false,axisX:1,axisZ:0,span:0,vx:0,vz:0};
    this.leading={};
    this.reset();
  }
  reset(){
    this.parts=[];this.counts=[0,0,0];this.buildings=[];this.moving=0;this.summon=null;
    this.chilled=this.thaw=0;
    this.bedVersion=this.world.version;this.wetVersion=this.world.water?.revision;
    this.splash=this.splashDelay=this.driftDelay=0;
    this.chipDelay=this.chipPower=0;
    this.contactStrength=0;
    this.captured=this.flying=this.strikes=this.arc=this.cursor=this.sweeps=0;
    for(let i=0;i<town.length;i++){
      this._build(town[i],i);
    }
    this.villageCount=this.parts.length
    for(const site of lookouts)this._build({...site,level:this.world.base[site.x/2+site.z/2*this.world.cols]})
    this.spare=this.buildings[0].parts.length;
    this.next=new Int32Array(this.parts.length+this.spare);
    this._sync(true);
  }
  _build(def,i){
    const b={...def,y:def.level,c:Math.cos(def.yaw),s:Math.sin(def.yaw),owner:this,cool:0,
      parts:[],blades:[],turn:0,fall:null,support:new Int16Array(12),total:new Int16Array(12)};
    this.buildings.push(b);
    if(b.kind==='mill')mill(b);
    else if(b.kind==='tower')tower(b);
    else if(b.kind==='vane')vane(b);
    else house(b,i);
    b.top=b.h;b.baseCount=b.parts.length;
    // Bound every possible fixed piece, including all rotations of the
    // sails. Removing a piece can only make this bound more conservative.
    b.aimY=b.y+.5*b.h;b.aimRadius=0;
    for(const p of b.parts){
      const distance=p.bx===undefined?Math.hypot(p.x-b.x,p.y-b.aimY,p.z-b.z):
        Math.abs(b.y+(b.hub??8.69)-b.aimY)+Math.hypot(p.bx,p.by,p.bz);
      b.aimRadius=Math.max(b.aimRadius,distance+.5*Math.hypot(p.w,p.h,p.d));
    }
    bearings(b);
    return b;
  }
  // A second tower has reserved instances at the tail of the stone batch.
  // Recasting replaces the old summon without rebuilding the village.
  raise(x,z,level=this.world.height(x,z)){
    if(this.summon){
      this.parts.length-=this.spare;this.counts[box]-=this.spare;
      this.buildings.pop();
    }
    this.summon=this._build({...town[0],x,z,level});
    this._recount();
    this._sync(true);
    return this.summon;
  }
  repair(x,z,r){
    let count=0;
    for(const b of this.buildings){
      if(Math.hypot(x-b.x,z-b.z)>r+b.r)continue;
      for(const p of b.parts){
        if(p.state===FIXED&&p.health===1&&!p.frost&&!p.scorch)continue;
        [p.x,p.y,p.z,p.qx,p.qy,p.qz,p.qw]=p.home;
        p.vx=p.vy=p.vz=p.spin=p.rest=p.held=p.flight=p.caveIn=0;
        p.frost=p.scorch=0;p.health=1;p.state=FIXED;p.dirty=true;count++;
      }
      for(const p of b.blades)rotor(b,p);
      b.fall=null;b.cool=0;b.top=b.h;b.baseCount=b.parts.length;b.support.set(b.total);
    }
    if(count){
      this._recount();
      this._sync();
    }
    return count;
  }
  attach(T,scene){
    if(this.batches)return;
    const geometry=[new T.BoxGeometry(),new T.ConeGeometry(.5,1,12),gable(T)];
    this.batches=geometry.map((g,i)=>new Batch(T,g,this.counts[i]+(i===box&&!this.summon?this.spare:0),scene,i===box&&scene.userData?.craft!==false&&T.MeshStandardNodeMaterial));
    this._sync(true);
  }
  dispose(){
    if(!this.batches)return;
    for(const {mesh,finish} of this.batches){
      finish?.map.dispose()
      mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();
    }
    this.batches=null;
  }
  _sync(init=false){
    if(!this.batches)return;
    if(init)this.batches[box].mesh.count=this.counts[box];
    for(let i=0;i<this.parts.length;i++){
      const p=this.parts[i];
      if(!init&&!p.dirty)continue;
      this.batches[p.shape].update(p,init);p.dirty=false;
    }
    for(let i=0;i<3;i++)this.batches[i].commit(init);
  }
  hit(origin,direction,range,pad=0){
    // Transform the view ray into each intact stone's own frame.
    // Test each slab without allocations or a triangle walk.
    let best=range,found=false;
    const u=direction.x,v=direction.y,w=direction.z,n=u*u+v*v+w*w;
    // Most camera rays miss whole buildings. A padded oriented box can
    // grow by sqrt(3) times the padding at its farthest corner.
    const groups=this.buildings;
    for(let i=0;i<(groups?.length??1);i++){
      let parts=this.parts;
      if(groups){
        const b=groups[i];if(!b.baseCount)continue;
        const x=origin.x-b.x,y=origin.y-b.aimY,z=origin.z-b.z;
        const q=n?clamp(-(x*u+y*v+z*w)/n,0,best):0;
        if((x+q*u)**2+(y+q*v)**2+(z+q*w)**2>(b.aimRadius+Math.sqrt(3)*pad+.001)**2)continue;
        parts=b.parts;
      }
      for(let j=0;j<parts.length;j++){
        const p=parts[j];if(p.state!==FIXED)continue;
        const t=boxHit(p,origin.x-p.x,origin.y-p.y,origin.z-p.z,u,v,w,best,pad);
        if(t<best){best=t;found=true;}
      }
    }
    return found?{x:origin.x+best*direction.x,y:origin.y+best*direction.y,
      z:origin.z+best*direction.z,distance:best}:null;
  }
  pushOut(p,r=.4){
    let touched=false;
    for(let i=0;i<this.buildings.length;i++){
      const b=this.buildings[i];if(!b.top||p.y>b.y+b.top||p.y<b.y-2)continue;
      const x=p.x-b.x,z=p.z-b.z,rr=b.r+r;
      if(b.baseCount<b.parts.length){
        if(x*x+z*z<(rr+2.4)**2){
          for(let j=0;j<b.parts.length;j++)if(pushPiece(p,b.parts[j],r))touched=true;
        }
        continue;
      }
      if(b.kind==='house'){
        // Resolve the player's circle against the rotated wall footprint.
        // A circumscribed circle used to block the street outside a door.
        let u=b.c*x-b.s*z,v=b.s*x+b.c*z;
        const du=u-clamp(u,-b.halfX,b.halfX),dv=v-clamp(v,-b.halfZ,b.halfZ);
        const d=Math.hypot(du,dv);
        if(d>=r)continue;
        if(d){u+=du*(r/d-1);v+=dv*(r/d-1);}
        else if(b.halfX-Math.abs(u)<b.halfZ-Math.abs(v))u=(u<0?-1:1)*(b.halfX+r);
        else v=(v<0?-1:1)*(b.halfZ+r);
        p.x=b.x+b.c*u+b.s*v;p.z=b.z-b.s*u+b.c*v;touched=true;
        continue;
      }
      if(x*x+z*z>=rr*rr)continue;
      const d=Math.hypot(x,z);
      p.x=b.x+(d?x/d:1)*rr;p.z=b.z+(d?z/d:0)*rr;touched=true;
    }
    return touched;
  }
  _kick(b,p,vx,vy,vz){
    if(p.state===FIXED){
      b.support[p.level]-=p.load;b.baseCount--;
      if(p.anchors)p.caveIn=.11+.022*(p.id%4);
    }
    freeze(p);p.state=FREE;p.rest=p.held=p.flight=0;
    p.vx=vx;p.vy=vy;p.vz=vz;
    const d=Math.hypot(vx,vz);
    p.ux=d>.01?vx/d:1;p.uz=d>.01?vz/d:0;
    p.spin=.8+2.1*Math.sin(p.id*19.234);
    this.moving++;
  }
  _scatter(b,impact=false){
    const g=b.fall;if(!g)return;
    // A handful of the faster fragments can strike a neighbouring wall.
    // The existing swept projectile budget still caps all contacts.
    let flying=0;
    for(let i=0;i<b.parts.length;i++){
      const p=b.parts[i];if(p.state!==BONDED)continue;
      const impulse=.24+.25*Math.sin(i*9.3);
      this._kick(b,p,p.vx+impulse*(p.x-g.x),Math.max(-5,.53*p.vy)+Math.sin(i*2.5),
        p.vz+impulse*(p.z-g.z));
      p.spin+=g.spin;
      if(impact&&flying<8&&p.mass>.3&&p.vx*p.vx+p.vz*p.vz>36){
        p.flight=.23;flying++;
      }
    }
    if(flying)b.cool=Math.max(b.cool,.25);
    b.fall=null;
  }
  _tip(b,level,dx,dz,blast){
    if(b.fall)this._scatter(b);
    const l=Math.hypot(dx,dz);
    const g={x:0,y:0,z:0,n:0,ux:l>.01?dx/l:1,uz:l>.01?dz/l:0,angle:0,
      speed:blast?3.85:2.67,spin:blast?.73:.46,vy:blast?3.5:.18,t:blast?0:-.12};
    let ledge=0;
    for(let i=0;i<b.parts.length;i++){
      const p=b.parts[i];if(p.state!==FIXED)continue;
      if(p.level<level){
        ledge=Math.max(ledge,p.y+bottom(p)-b.y);continue;
      }
      b.support[p.level]-=p.load;b.baseCount--;
      p.state=BONDED;freeze(p);p.ux=g.ux;p.uz=g.uz;
      g.x+=p.x;g.y+=p.y;g.z+=p.z;g.n++;
    }
    b.top=ledge;
    if(!g.n)return 0;
    g.x/=g.n;g.y/=g.n;g.z/=g.n;
    for(let i=0;i<b.parts.length;i++){
      const p=b.parts[i];if(p.state!==BONDED)continue;
      p.rx=p.x-g.x;p.ry=p.y-g.y;p.rz=p.z-g.z;
    }
    b.fall=g;this.moving+=g.n;
    return g.n;
  }
  slice(x,y,z,r,dx=1,dz=0){
    let n=0;
    for(const b of this.buildings){
      if(!b.top||Math.hypot(x-b.x,z-b.z)>r+b.r||y<b.y-.3||y>b.y+b.top+.3)continue;
      const scale=b.kind==='house'?2:b.kind==='mill'?1.95:b.kind==='vane'?1:1.025;
      const level=clamp(Math.round((y-b.y)/scale),1,b.kind==='house'?2:b.kind==='mill'?5:11);
      n+=this._tip(b,level,dx,dz,false);
    }
    return n;
  }
  _check(b,dx,dz,gravity=false){
    if(!b.baseCount){b.top=0;return 0;}
    for(let j=0;j<b.total.length;j++){
      if(!b.total[j]||b.support[j]*2>b.total[j])continue;
      let above=false;
      for(let i=0;i<b.parts.length;i++){
        const p=b.parts[i];
        if(p.state===FIXED&&p.level>=j){above=true;break;}
      }
      if(above){
        const n=this._tip(b,j,dx,dz,!gravity);
        if(gravity&&b.fall){
          // A support failure tips down into the gap without a fictitious
          // explosion launching the whole building into the air.
          b.fall.vy=-.34;b.fall.speed=1.34;b.fall.spin=.36;b.fall.t=-.06;
        }
        return n;
      }
      break;
    }
    return 0;
  }
  _undercut(b){
    if(!b.support[0])return 0;
    let lost=0,x=0,z=0;
    for(const foot of b.feet){
      if(foot.state!==FIXED||!undermined(this.world,foot))continue;
      const dx=foot.x-b.x,dz=foot.z-b.z;
      this._kick(b,foot,.21*dx,-.81,.21*dz);
      x+=dx;z+=dz;lost++;
    }
    return lost?lost+this._check(b,x,z,true):0;
  }
  _shedBay(b,foot){
    // The fractured base is moving already. Locate the wall resting on
    // its original position, keeping adjacent corners on their own sills.
    const fx=foot.home[0],fz=foot.home[2],dx=fx-b.x,dz=fz-b.z;
    const length=Math.hypot(dx,dz);
    if(length<.1)return;
    // A ring of staggered stone can bridge an isolated missing block.
    // Losing a neighbour as well opens the unsupported course.
    if(b.kind!=='house'){
      let gap=false;
      for(const other of b.feet){
        if(other!==foot&&other.state!==FIXED&&(other.home[0]-fx)**2+(other.home[2]-fz)**2<3.6){
          gap=true;break;
        }
      }
      if(!gap)return;
    }
    const nx=dx/length,nz=dz/length,house=b.kind==='house';
    const span=house?.42*Math.max(foot.w,foot.d):.82;
    let lost=0;
    for(const p of b.parts){
      if(p.state!==FIXED||p.level>1||p.anchors)continue;
      const x=p.x-fx,z=p.z-fz;
      const side=x*nz-z*nx,depth=x*nx+z*nz;
      if(Math.abs(side)>span||depth<-.63||depth>(house?1.72:.76))continue;
      const speed=.61+.26*p.gy+.18*Math.abs(side);
      this._kick(b,p,nx*speed+.32*p.gx,-.68+.46*p.gy,nz*speed+.32*p.gz);
      lost++;
    }
    if(lost)this._check(b,nx,nz,true);
  }
  damage(x,y,z,r,force){
    let count=0;
    for(const b of this.buildings){
      if(Math.hypot(x-b.x,z-b.z)>r+b.pad+7)continue;
      if(b.fall&&Math.hypot(x-b.fall.x,y-b.fall.y,z-b.fall.z)<r+b.r)this._scatter(b);
      for(let i=0;i<b.parts.length;i++){
        const p=b.parts[i];if(p.state===BONDED)continue;
        const dx=p.x-x,dy=p.y-y,dz=p.z-z,d=Math.hypot(dx,dy,dz);
        const f=force*clamp(1-(d-p.radius)/r,0,1);
        if(f<=0)continue;
        if(p.state===FIXED&&(p.health-=f*3.5*(1+.75*p.frost))>0)continue;
        const speed=11*f/Math.max(1,d);
        this._kick(b,p,dx*speed+1.3*Math.sin(i*3.1),2+f*(5+3*Math.cos(i)),dz*speed+Math.cos(i));
        count++;
      }
      count+=this._undercut(b);
      count+=this._check(b,b.x-x,b.z-z);
    }
    return count;
  }
  _fall(b,g,dt){
    if((g.t+=dt)<0)return;
    g.spin+=dt*.72;g.angle+=dt*g.spin;
    g.vy-=dt*12;g.y+=dt*g.vy;g.x+=dt*g.speed*g.ux;g.z+=dt*g.speed*g.uz;
    const c=Math.cos(g.angle),s=Math.sin(g.angle);
    let contact=false,lift=0;
    let leading=null,front=-Infinity;
    const water=this.world.water;
    for(let i=0;i<b.parts.length;i++){
      const p=b.parts[i];if(p.state!==BONDED)continue;
      const a=p.rx*g.ux+p.rz*g.uz,d=a*(c-1)+p.ry*s,h=p.ry*c-a*s;
      const y0=p.y;
      p.x=g.x+p.rx+g.ux*d;p.z=g.z+p.rz+g.uz*d;p.y=g.y+h;
      p.angle=g.angle;rotate(p);p.dirty=true;
      p.vx=g.ux*(g.speed+h*g.spin);p.vz=g.uz*(g.speed+h*g.spin);
      p.vy=g.vy-(a+d)*g.spin;
      if(p.vy< -1&&a+d+p.radius>front){leading=p;front=a+d+p.radius;}
      const low=p.y-bottom(p);
      const bed=rigidBed(this.world,p);
      if(low<=bed&&p.vy<0){
        contact=true;
        this._chips(p,bed);
      }
      if(!g.wet&&water&&p.vy<-3){
        const level=water.level(p.x,p.z);
        if(y0>=level&&p.y<level&&bed<level){
          this._wave(p,level,dt,1.4);g.wet=true;
        }
      }
      if(b.top&&(p.x-b.x)**2+(p.z-b.z)**2<b.r*b.r)
        lift=Math.max(lift,b.y+b.top-low);
    }
    // Sweep the leading edge of a falling section once per substep.
    // Its neighbours push behind the leading stone until the bond fails.
    if(leading&&g.t>.18){
      const p=this.leading;
      p.vx=leading.vx;p.vy=leading.vy;p.vz=leading.vz;
      p.x=leading.x-p.vx*dt;p.y=leading.y-p.vy*dt;p.z=leading.z-p.vz*dt;
      p.radius=leading.radius;p.spin=0;
      if(this.projectile(p,dt,b,Math.min(28,1+g.n*.19)))contact=true;
    }
    if(contact||g.t>3.75){
      this.contactStrength=Math.max(this.contactStrength,Math.min(1,.34+Math.abs(g.vy)*.063));
      this._scatter(b,contact);
    }else if(lift>0){
      g.y+=lift;g.vy=Math.max(g.vy,0);g.speed+=dt*Math.min(6,1+g.angle*5);
      for(let i=0;i<b.parts.length;i++)if(b.parts[i].state===BONDED)b.parts[i].y+=lift;
    }
  }
  _affect(b,p,f,dt){
    // A release only acts on the pieces the player has already collected.
    if(f.mode==='throw'||f.mode==='drift'||p.held)return false;
    const x=f.x-p.x,y=f.y-p.y,z=f.z-p.z,r=f.radius;
    const d=Math.sqrt(x*x+y*y+z*z);
    if(d>=r)return false;
    const v=(1-d/r)*f.strength,mode=f.mode;
    if(mode==='vine'){
      if(p.state===FREE)snare(p,dt,v);
      return false;
    }
    if(mode==='ice'){
      if(!p.frost)this.chilled++;
      this._frost(p,Math.min(1,p.frost+2.8*v*dt));
      if(p.state===FREE){
        const drag=Math.exp(-3.7*dt*v);
        p.vx*=drag;p.vz*=drag;p.spin*=drag*drag;
      }
      return false;
    }
    // Decorative or unknown fields must not abrade a fixed structure.
    if(!damaging.has(mode))return false;
    let lost=false;
    let heat=0;
    if(mode==='fire'){
      if(p.y<(this.world.water?.level(p.x,p.z)??0))return false;
      const energy=v*dt,spent=Math.min(energy,.52*p.frost);
      if(spent>0)this._frost(p,Math.max(0,p.frost-spent/.52));
      heat=(energy-spent)*(timber.has(p.color)?3.1:.28);
      if(heat<=0)return false;
      const soot=Math.min(1,p.scorch+heat*.97);
      if(Math.round(16*soot)!==Math.round(16*p.scorch))p.dirty=true;
      p.scorch=soot;
    }
    if(p.state===FIXED){
      const power=mode==='crush'?6:mode==='whirl'?1.7:1.24;
      p.health-=mode==='fire'?heat:v*power*dt*(mode==='crush'?1+.75*p.frost:1);
      if(p.health>0)return false;
      this._kick(b,p,0,.5,0);lost=true;
    }
    if(mode==='fire')return lost;
    p.state=FREE;p.rest=0;
    const k=v*dt;
    if(mode==='whirl'){
      const a=30/Math.max(1,Math.hypot(x,z));
      p.vx+=(x*3+z*a-p.vx)*k*3;
      p.vz+=(z*3-x*a-p.vz)*k*3;
      p.vy+=k*41;p.spin+=k*4;
    }else if(mode==='gather'){
      p.held=1;p.flight=0;
    }else if(mode==='lift')p.vy+=k*55;
    else if(mode==='crush')p.vy-=k*82;
    else{
      const impulse=k*85/Math.cbrt(Math.max(.37,p.mass));
      p.vx+=impulse*(f.dx||0);p.vy+=impulse*(f.dy||0);p.vz+=impulse*(f.dz||0);
    }
    return lost;
  }
  _carry(p,f,dt){
    if(f?.mode==='gather'){
      // A damped spring follows the moving hand even if the aim swings
      // outside the original pickup radius. No teleporting to the centre.
      const r=clamp(.087*f.radius,.64,2.24),k=1-Math.exp(-22*dt);
      const x=f.x+r*(p.gx*this.cos-p.gz*this.sin)-p.x;
      const y=f.y+r*p.gy-p.y,z=f.z+r*(p.gx*this.sin+p.gz*this.cos)-p.z;
      const speed=Math.min(9+f.strength*3,58/Math.max(.1,Math.hypot(x,y,z)));
      p.vx+=(x*speed-p.vx)*k;p.vy+=(y*speed-p.vy)*k;p.vz+=(z*speed-p.vz)*k;
      p.spin+=(.84+1.4*p.gy-p.spin)*k;
      return;
    }
    p.held=0;
    if(f?.mode==='throw'){
      const speed=37+16*f.strength+p.gy*2;
      p.vx=(f.dx||0)*speed+p.gx*1.7;
      p.vy=(f.dy||0)*speed+p.gy*1.3;
      p.vz=(f.dz||0)*speed+p.gz*1.7;
      p.flight=1.3;p.spin+=p.gx*5;
    }else{
      // A soft release drifts apart without acquiring projectile damage.
      const drift=f?.mode==='drift'?1.28:0;
      p.vx=(f?.dx||0)*drift+1.64*p.gx;
      p.vy=(f?.dy||0)*drift+.75+1.42*p.gy;
      p.vz=(f?.dz||0)*drift+1.64*p.gz;
    }
  }
  projectile(p,dt,source=null,load=1){
    if(this.budget<=0||this.hits>=IMPACTS)return false;
    const u=p.vx*dt,v=p.vy*dt,w=p.vz*dt;
    let best=1,wall=null,stone=null;
    for(let j=0;j<this.buildings.length&&this.budget>0;j++){
      const b=this.buildings[j];if(b===source||!b.baseCount||b.cool>0)continue;
      const reach=b.kind==='mill'||b.kind==='vane'?9:b.pad+1;
      if(Math.abs(p.x-b.x)>reach+Math.abs(u)||Math.abs(p.z-b.z)>reach+Math.abs(w)||
          p.y+Math.abs(v)<b.y-1||p.y-Math.abs(v)>b.y+b.top+3)continue;
      this.budget--;this.sweeps++;
      for(let i=0;i<b.parts.length;i++){
        const q=b.parts[i];if(q.state!==FIXED)continue;
        const x=p.x-q.x,y=p.y-q.y,z=p.z-q.z;
        const extent=.5*(q.w+q.d+q.h)+p.radius;
        if(Math.abs(x)>extent+Math.abs(u)||Math.abs(y)>extent+Math.abs(v)||Math.abs(z)>extent+Math.abs(w))continue;
        const entry=boxHit(q,x,y,z,u,v,w,best,p.radius);
        if(entry<best){wall=b;stone=q;best=entry;}
      }
    }
    if(!wall)return false;
    const speed=Math.hypot(p.vx,p.vy,p.vz);
    const energy=clamp(speed*speed*p.radius*.0011*load,.23,1.6);
    p.x+=best*u;p.y+=best*v;p.z+=best*w;
    p.remaining=1-best;
    wall.cool=.102;this.hits++;this.strikes++;
    this.contactStrength=Math.max(this.contactStrength,Math.min(1,energy));
    // Transfer the impulse once, then allow nearby supports to fail as
    // a group. Never recursively call damage() on the whole settlement.
    const r=.94+energy*1.33;
    for(let i=0;i<wall.parts.length;i++){
      const q=wall.parts[i];if(q.state!==FIXED)continue;
      const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z;
      const f=q===stone?1:Math.max(0,1-Math.hypot(dx,dy,dz)/r);
      if(!f||(q.health-=energy*f*1.63*(1+.75*q.frost))>0)continue;
      const transfer=.24*f;
      this._kick(wall,q,p.vx*transfer+dx,Math.max(1,p.vy*transfer+3*energy),p.vz*transfer+dz);
    }
    this._check(wall,p.vx,p.vz);
    p.vx*=-.19;p.vz*=-.19;p.vy=2+energy;p.spin*=-.6;p.flight=0;
    if(p.y>=(this.world.water?.level(p.x,p.z)??0))this.world.dust?.(p.x,p.y,p.z,Math.min(1,energy));
    return true;
  }
  _chips(p,bed){
    if(this.chipDelay>0||p.vy> -3.8||p.onIce||p.buoyant||
      bed<(this.world.water?.level(p.x,p.z)??0))return;
    const power=Math.min(1,-p.vy*.069*Math.cbrt(p.mass));
    if(power<=this.chipPower)return;
    this.chipPower=power;this.chipX=p.x;this.chipY=bed;this.chipZ=p.z;
    this.chipType=timber.has(p.color)?'wood':this.world.biome==='snow'?'snow':this.world.biome==='dunes'?'sand':'dust';
  }
  _wave(p,level,dt,massScale,current){
    if(this.splashDelay>1e-6)return;
    const strength=Math.min(1,-p.vy*(.028+.03*p.radius)*massScale);
    if(strength>this.splash){
      const elapsed=Math.min(dt,(p.y-level)/p.vy);
      this.splash=strength;
      this.splashX=p.x-p.vx*elapsed;this.splashZ=p.z-p.vz*elapsed;
      this.splashVX=p.vx;this.splashVZ=p.vz;
      this.splashRadius=Math.min(5,1+p.radius*1.4+strength*massScale);
      if(!current){
        current=this.flow;current.x=current.z=0;
        this.world.water?.current?.(p.x,p.z,current);
      }
      footprint(this.footprint,p,current);
    }
  }
  // Both debris pools report water entry here. Merge simultaneous entries
  // before emitting the strongest wave at the start of the next frame.
  submerge(p,oldY,dt,reach=0){
    const water=this.world.water,level=water?.level(p.x,p.z)??0;
    const bed=this.world.height(p.x,p.z);
    if(bed>=level)return;
    if(water?.frozen?.(p.x,p.z)&&oldY>=level-Math.max(.15,reach*.25)){
      const weight=clamp(Math.cbrt(p.mass??1),.6,2.4);
      if(-p.vy*weight>9&&water.splash)water.splash(p.x,p.z,3+p.radius,1,p.vx,p.vz);
      else{
        p.onIce=true;p.flight=0;p.y=level+reach;
        if(p.vy<0)p.vy*=-.12;
        p.support=true;
        return;
      }
    }
    // React as soon as an edge gets wet. Only the centre crossing makes
    // a wave, so a rolling edge cannot repeatedly spray the same water.
    const height=reach||p.radius;
    const draft=immersed(p,level-p.y,height);
    if(!draft)return;
    const floating=p.wood||timber.has(p.color);
    const density=p.wood?logDensity:floating?beamDensity:2.3;
    const flow=this.flow;
    flow.x=flow.z=0;
    water?.current?.(p.x,p.z,flow);
    if(oldY>=level&&p.y<level&&p.vy<-3)this._wave(p,level,dt,1,flow);
    // Entry resistance depends on the volume actually plunged into the
    // water this step. A grazing edge cannot lose half its speed in one tick.
    let entry=0;
    if(p.vy<-1&&oldY>level-height){
      entry=Math.max(0,draft-immersed(p,level-oldY,height))*Math.min(.66,(-p.vy-1)*.062);
    }
    const drag=Math.exp(-entry-dt*draft*(floating?10:2.65));
    const couple=floating?1:.13;
    const dx=p.vx-flow.x*couple,dz=p.vz-flow.z*couple;
    p.vx-=dx*(1-drag);p.vz-=dz*(1-drag);
    if(p.wood){
      // Water exerts less drag along the shaft than broadside. Project
      // relative momentum onto its current axis. At rest with the current
      // the correction vanishes, regardless of which way the log points.
      const x=2*(p.qx*p.qy-p.qz*p.qw),z=2*(p.qy*p.qz+p.qx*p.qw);
      const along=(x*dx+z*dz)*(1-drag)*.46;
      p.vx+=along*x;p.vz+=along*z;
    }
    p.vy*=drag;p.spin*=drag;
    // Let a compressed throw enter as one bundle before individual
    // fragments collide. End its reduced-gravity flight shortly afterwards.
    if(draft>=.5&&p.flight>0)p.flight=Math.min(p.flight,.12);
    // Gravity is applied before the next movement. Add buoyancy after
    // drag so equilibrium displacement does not depend on frame rate.
    p.vy+=dt*15*draft/density;
    if(floating){
      // A grounded timber in a shallow film must not wake on every
      // flow probe. It floats again once water can support its weight.
      p.buoyant=Number(draft>density-.06||p.y>bed+height+.015);
      if(Math.abs(draft-density)<.012&&Math.abs(oldY-p.y)<.06*dt&&
        flow.x*flow.x+flow.z*flow.z<.09*.09)p.support=true;
    }
  }
  _recount(){
    this.moving=this.captured=this.flying=this.chilled=0;
    for(let i=0;i<this.parts.length;i++){
      const p=this.parts[i];
      if(p.frost)this.chilled++;
      if(p.state===FREE||p.state===BONDED)this.moving++;
      if(p.held)this.captured++;
      if(p.flight>0)this.flying++;
    }
  }
  // 1.6 m spatial bins. The grid wraps but the distances do not, so a
  // fragment crossing a bin boundary never collides with a distant copy.
  _contact(p,i){
    const x=Math.floor(p.x/1.6),z=Math.floor(p.z/1.6),cell=(x&127)+128*(z&127);
    for(let u=x-1;u<=x+1;u++)for(let v=z-1;v<=z+1;v++){
      for(let j=this.head[(u&127)+128*(v&127)];j>=0;j=this.next[j]){
        const a=this.parts[j];
        const dx=p.x-a.x,dy=p.y-a.y,dz=p.z-a.z,r=p.radius+a.radius;
        const sq=dx*dx+dy*dy+dz*dz;
        if((p.state===REST||a.state===REST)&&sq<(r+.06)**2){
          if(dy>.035*r)p.support=true;
          if(dy<-.035*r)a.support=true;
        }
        if(sq>=r*r||sq<1e-7||(p.state===REST&&a.state===REST))continue;
        const d=Math.sqrt(sq),nx=dx/d,ny=dy/d,nz=dz/d;
        const dv=nx*(p.vx-a.vx)+ny*(p.vy-a.vy)+nz*(p.vz-a.vz);
        const share=a.mass/(a.mass+p.mass);
        // A moving block can dislodge a sleeping neighbour. Small impulses
        // do not keep a settled pile jittering indefinitely.
        if(p.state===REST&&-dv*share>1.5){p.state=FREE;p.rest=0;p.dirty=true;}
        if(a.state===REST&&-dv*(1-share)>1.5){a.state=FREE;a.rest=0;a.dirty=true;}
        const k=p.state===REST?0:a.state===REST?1:share;
        const push=.7*(r-d),bounce=Math.max(0,-1.13*dv);
        p.x+=nx*push*k;p.y+=ny*push*k;p.z+=nz*push*k;
        a.x-=nx*push*(1-k);a.y-=ny*push*(1-k);a.z-=nz*push*(1-k);
        p.vx+=nx*bounce*k;p.vy+=ny*bounce*k;p.vz+=nz*bounce*k;
        a.vx-=nx*bounce*(1-k);a.vy-=ny*bounce*(1-k);a.vz-=nz*bounce*(1-k);
        if(ny>.06)p.support=true;
        if(ny<-.06)a.support=true;
      }
    }
    this.next[i]=this.head[cell];this.head[cell]=i;
  }
  _tick(dt,f){
    this.budget=SWEEPS;this.hits=0;
    if(f?.mode==='gather'){
      this.arc+=dt*1.28;this.sin=Math.sin(this.arc);this.cos=Math.cos(this.arc);
    }
    for(let j=0;j<this.buildings.length;j++){
      const b=this.buildings[j];
      if(b.fall)this._fall(b,b.fall,dt);
      for(const foot of b.feet){
        if(foot.caveIn>0&&(foot.caveIn-=dt)<=0)this._shedBay(b,foot);
      }
      if(!f||f.mode==='throw'||f.mode==='drift')continue;
      // Loose objects can travel anywhere. Only skip an intact assembly.
      if(b.baseCount===b.parts.length&&
        (b.x-f.x)**2+(b.aimY-f.y)**2+(b.z-f.z)**2>(b.aimRadius+f.radius+.001)**2)continue;
      let loss=false;
      for(let i=0;i<b.parts.length;i++){
        const p=b.parts[i];
        if(p.state!==BONDED&&this._affect(b,p,f,dt))loss=true;
      }
      if(loss)this._check(b,b.x-f.x,b.z-f.z);
    }
    this.head.fill(-1);
    for(let i=0;i<this.parts.length;i++){
      const j=(this.cursor+i)%this.parts.length,p=this.parts[j];
      const gravity=this.world.gravity?.sites.length?this.world.gravity.weight(p.x,p.z):1;
      if(p.state===REST&&gravity<0){p.state=FREE;p.rest=0;}
      if(p.state===REST)p.support=false;
      if(p.state===FREE){
        const clock=this.world.spaceTime;
        const h=clock&&clock.zone.scale!==1?Math.min(.04,dt*clock.pace(p.x,p.y,p.z)):dt;
        if(p.held)this._carry(p,f,h);
        if(!p.held)p.vy-=h*gravity*(p.flight>0?5:15);
        p.angle+=h*p.spin;rotate(p);p.dirty=true;p.support=false;
        moveBody(this.world,p,h,bottom(p));
      }
      if((p.state===FREE&&!p.held&&!p.flight)||p.state===REST)this._contact(p,j);
    }
    if(!this.budget||this.hits)this.cursor=(this.cursor+29)%this.parts.length;
    this.captured=this.flying=this.moving=0;
    for(let i=0;i<this.parts.length;i++){
      const p=this.parts[i];
      if(p.state===BONDED)this.moving++;
      if(p.state===REST&&!p.support&&!p.buoyant&&p.y>p.bed+bottom(p)+.07){
        p.state=FREE;p.rest=0;
      }
      if(p.state!==FREE)continue;
      if(p.held){this.captured++;this.moving++;continue;}
      const bed=rigidBed(this.world,p),floor=bed+bottom(p);
      if(p.y<=floor){
        this._chips(p,bed);
        p.y=floor;p.support=true;p.flight=0;
        if(p.vy<0)p.vy*=-.21;
      }
      if(p.flight>0)this.flying++;
      if(p.support){
        // A block squeezed between two neighbours dissipates a small
        // downward slip instead of chattering against both indefinitely.
        if(p.vy<0)p.vy*=Math.exp(-dt*14);
        const grip=Math.exp(-dt*(p.onIce?.72:18.9));
        p.vx*=grip;p.vz*=grip;p.spin*=Math.exp(-dt*(p.onIce?1.6:23));
        if(Math.abs(p.vy)<.84&&Math.abs(p.vx)+Math.abs(p.vz)<(p.onIce?.18:1.4))p.rest+=dt;
        else p.rest=0;
      }else if(p.vy<-.85)p.rest=0;
      if(p.rest>.14){
        p.state=REST;p.bed=bed;p.vx=p.vy=p.vz=p.spin=0;
      }else this.moving++;
    }
  }
  _frost(p,value){
    if(Math.round(16*value)!==Math.round(16*p.frost))p.dirty=true;
    if(!value&&p.frost)this.chilled--;
    p.frost=value;
  }
  step(dt,field){
    this.contactStrength=this.sweeps=this.hits=0;this.budget=SWEEPS;
    this.chipDelay=Math.max(0,this.chipDelay-dt);
    if(this.chilled&&(this.thaw+=dt)>=.12){
      for(let i=0;i<this.parts.length;i++){
        const p=this.parts[i];
        if(p.frost)this._frost(p,Math.max(0,p.frost-.059*this.thaw));
      }
      this.thaw=0;
    }
    if(this.splashDelay>0)this.splashDelay-=dt;
    if(this.splash&&this.splashDelay<=1e-6){
      // One aggregate impact drives the rendered ring, spray and actual
      // water transfer. The incoming horizontal velocity biases the fan.
      const x=this.splashX,z=this.splashZ,u=this.splash,r=this.splashRadius;
      const water=this.world.water,level=water?.level(x,z)??0;
      if(this.world.height(x,z)<level&&!water?.frozen?.(x,z)){
        water?.splash?.(x,z,r,u,this.splashVX,this.splashVZ);
        this.world.ripple?.(x,z,u,r,this.footprint);
        this.world.debrisParticles?.(x,level+.07,z,'water',Math.round(70+680*u),4+9*u);
      }
      this.splashDelay=.1+.07*u;this.splash=0;
    }
    // Check each stone's actual resting place, even far from its original
    // building. Comparing the old bed preserves piles on unchanged ground.
    const water=this.world.water;
    const changed=this.bedVersion!==this.world.version||this.wetVersion!==water?.revision;
    // Tunnels, fault lines and displaced material may edit the bed
    // without ever calling damage(). This is a version-gated check of
    // the few foundation samples, independent of the terrain area.
    if(this.bedVersion!==this.world.version){
      for(const b of this.buildings)this._undercut(b);
    }
    // Wind over the open lake changes the surface current without any
    // change to water volume. Sample dormant flotsam at 10 Hz as well.
    this.driftDelay-=dt;
    if(changed||(water?.current&&this.driftDelay<=0)){
      this.driftDelay=.1;
      this.bedVersion=this.world.version;this.wetVersion=water?.revision;
      for(let i=0;i<this.parts.length;i++){
        const p=this.parts[i];
        if(p.state!==REST||(!changed&&!p.buoyant))continue;
        const displaced=timber.has(p.color)&&water&&
          (water.frozen?.(p.x,p.z)?p.buoyant:
            driftWake(p,water,water.level(p.x,p.z),p.bed,bottom(p),this.flow));
        if(displaced||(changed&&Math.abs(rigidBed(this.world,p)-p.bed)>.01)){
          p.state=FREE;p.rest=0;this.moving++;
        }
      }
    }
    for(let i=0;i<this.buildings.length;i++){
      const b=this.buildings[i];b.cool=Math.max(0,b.cool-dt);
    }
    for(const mill of this.buildings)if(mill.top&&mill.blades.length){
      const free=mill.hub?.21:.36;
      const hub=mill.y+(mill.hub??8.69);
      const wind=field&&(field.mode==='push'||field.mode==='whirl')?
        Math.max(0,1-Math.hypot(field.x-mill.x,(field.y??hub)-hub,field.z-mill.z)/(field.radius+6))*field.strength:0;
      // Air through the rotor, rather than across its edge, drives it.
      // Reverse wind can stop or reverse the wheel. Missing sails reduce torque.
      const drive=field?.mode==='push'?-mill.s*(field.dx||0)-mill.c*(field.dz||0):1;
      let fixed=0;
      for(const blade of mill.blades)if(blade.state===FIXED)fixed++;
      const target=(free+wind*drive*4.3)*fixed/mill.blades.length;
      const rate=mill.hub?.95:1.35,delta=(mill.omega??free)-target,decay=Math.exp(-dt*rate);
      mill.omega=target+delta*decay;
      mill.turn+=dt*target+delta*(1-decay)/rate;
      for(let i=0;i<mill.blades.length;i++){
        const p=mill.blades[i];if(p.state===FIXED)rotor(mill,p);
      }
    }
    const active=field&&(damaging.has(field.mode)||field.mode==='vine'||field.mode==='ice'||
      field.mode==='throw'||field.mode==='drift');
    const f=active&&field.strength>0&&field.radius>0?field:null;
    if(dt>0&&(this.moving||f)){
      const n=dt>1/60?2:1;
      for(let i=0;i<n;i++)this._tick(Math.min(1/30,dt/n),f);
    }
    if(this.chipPower){
      const u=this.chipPower,x=this.chipX,y=this.chipY,z=this.chipZ;
      this.world.dust?.(x,y,z,u);
      this.world.debrisParticles?.(x,y+.08,z,this.chipType,Math.round(40+280*u),1+7*u);
      this.chipDelay=.11;this.chipPower=0;
    }
    this._sync();
  }
  save(){
    const changed=[];
    for(let i=0;i<this.parts.length;i++){
      const p=this.parts[i];if(!p.state&&p.health===1&&!p.frost&&!p.scorch)continue;
      const record={};
      for(const key of properties)if(p[key]!==undefined)record[key]=p[key];
      changed.push([i,record]);
    }
    const s=this.summon;
    return {changed,arc:this.arc,cursor:this.cursor,strikes:this.strikes,summon:s?[s.x,s.z,s.y]:null,
      buildings:this.buildings.map(b=>({turn:b.turn,omega:b.omega,top:b.top,cool:b.cool,fall:b.fall?{...b.fall}:null}))};
  }
  restore(data){
    if(data?.summon?.length===3&&data.summon.every(Number.isFinite))this.raise(...data.summon);
    if(!data||!Array.isArray(data.buildings)||!Array.isArray(data.changed))return
    const legacy=data.buildings.length===town.length+Number(!!this.summon)
    if(!legacy&&data.buildings.length!==this.buildings.length)return
    const shift=this.parts.length-this.villageCount-(this.summon?this.spare:0)
    for(const [index,record] of data.changed){
      const p=this.parts[legacy&&index>=this.villageCount?index+shift:index];if(!p||!record)continue;
      for(const key of properties)if(Number.isFinite(record[key]))p[key]=record[key];
      p.frost=clamp(p.frost,0,1);p.scorch=clamp(p.scorch,0,1);
      if(p.state===REST)p.bed=rigidBed(this.world,p);
    }
    this.arc=data.arc||0;this.cursor=data.cursor||0;this.strikes=data.strikes||0;
    this._recount();
    for(let j=0;j<this.buildings.length;j++){
      const b=this.buildings[j]
      if(legacy&&b.kind==='vane')continue
      const saved=data.buildings[legacy&&b===this.summon?town.length:j]
      b.omega=saved.omega
      b.turn=saved.turn;b.top=saved.top;b.cool=saved.cool||0;b.fall=saved.fall?{...saved.fall}:null;
      for(const p of b.parts)if(p.state!==FIXED){b.support[p.level]-=p.load;b.baseCount--;}
      for(const p of b.blades)if(p.state===FIXED)rotor(b,p);
    }
    this._sync(true);
  }
}
const properties=['state','health','x','y','z','qx','qy','qz','qw','vx','vy','vz','spin',
  'buoyant','angle','ax','ay','az','aw','ux','uz','rx','ry','rz','rest','held','flight','frost','scorch','caveIn'];
