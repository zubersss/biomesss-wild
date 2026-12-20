// Only pages touched by the watershed need uploading. One u32 per node:
// depth in mm, ice bit, signed current in 4 cm/s increments along X and Z.
// A dry 16 m tile takes one directory read. The lake itself is implicit.
export function createWetPages(cols,rows){
  const across=Math.ceil(cols/8),count=across*Math.ceil(rows/8);
  const data=new Uint32Array(count*65);
  let last=-1,owner=null,top=0,length=0;
  const flow=x=>Math.round(Math.max(-127,Math.min(127,(x||0)*25)))&255;
  return {data,get depth(){return top;},pack(water){
    if(!water?.wet?.size){last=-1;owner=null;top=0;return 0;}
    if(owner===water&&last===water.surfaceRevision&&last!==undefined)return 0;
    last=water.surfaceRevision;owner=water;top=0;
    data.fill(0,0,length);length=count;
    for(const node of water.wet.values()){
      const depth=Math.min(32767,Math.round(1000*node.depth));
      if(!node.ice&&!depth)continue;
      const x=node.k%cols,z=Math.floor(node.k/cols),tile=(z>>3)*across+(x>>3);
      if(!data[tile]){data[tile]=length;length+=64;}
      data[data[tile]+(x&7)+8*(z&7)]=depth|(node.ice?32768:flow(node.vx)<<16|flow(node.vz)<<24);
      top=Math.max(top,depth);
    }
    return length;
  }};
}

// Reference immersion half-width (m), displaced weight fraction, linear and
// quadratic drag. Water balance applies to grain centres, the point represents
// the dry tip of floating material so a chip is still visible at equilibrium.
const grit=[.022,.38,4,5.2],leaf=[.026,3.8,6,4];
export const hydro=[...grit,...leaf,...leaf,...leaf,...leaf,...grit,
  .054,1.09,2.6,2,...grit,...leaf,...grit,.048,1.76,3,2.4];

// CPU fallback operates in place. Approach from the air uses the fraction
// of this step after entry. Do not cancel the spell impulse or pin the chip
// to the waterline. Lift and Whirl must be able to pull it free again.
export function immerse(p,v,i,kind,h,dt,dx,dy,dz,drag,weight,bx,by,bz,cx,cz){
  const j=4*kind,r=hydro[j],float=hydro[j+1]>1;
  const contact=h+(float?2*r:r),under=contact-p[i+1];
  if(under<=0)return;
  const submerged=dy<0?Math.min(1,under/-dy):1,wet=dt*submerged;
  const ax=drag*(v[i]-bx),ay=drag*(v[i+1]-by)+weight,az=drag*(v[i+2]-bz);
  const x=v[i]-cx+ax*wet,y=v[i+1]+ay*wet,z=v[i+2]-cz+az*wet;
  // Use the early pressure sample from the moving-lake fit on fast
  // entry. Bias it forward during slow bobbing to damp the spring.
  // Predict with pre-air velocity so still water stays still.
  const phase=.65-.25*Math.min(1,Math.abs(y));
  const q=Math.max(0,Math.min(1,(under+dy*submerged-phase*y*wet)/(2*r)));
  const fraction=q*q*(3-2*q);
  const k=wet*fraction*(hydro[j+2]+hydro[j+3]*Math.sqrt(x*x+y*y+z*z));
  const gravity=kind>=1&&kind<=4||kind===8?4.2:9.8;
  const a=cx+x/(1+k),b=(y+wet*gravity*(hydro[j+1]*fraction-1))/(1+k),c=cz+z/(1+k);
  const blend=(.5+.18*k)/(1+.18*k);
  const carry=wet*(1-blend);
  p[i]+=wet*(blend*(a-v[i])+carry*ax);
  p[i+1]+=wet*(blend*(b-v[i+1])+carry*ay);
  p[i+2]+=wet*(blend*(c-v[i+2])+carry*az);
  v[i]=a;v[i+1]=b;v[i+2]=c;
}

export const waterCode=(cols,rows)=>/* wgsl */`
@group(0) @binding(6) var<storage,read> wetPages:array<u32>;
fn riverWord(i:vec2u)->u32{
  let tile=wetPages[(i.y>>3u)*${Math.ceil(cols/8)}u+(i.x>>3u)];
  if(tile==0u){return 0u;}
  return wetPages[tile+(i.x&7u)+8u*(i.y&7u)];
}
fn riverValue(bits:u32)->vec3f{
  return vec3f(f32(bits&32767u)*.001,f32(bitcast<i32>(bits<<8u)>>24u)*.04,f32(bitcast<i32>(bits)>>24u)*.04);
}
// Level, ice and velocity. Use the same diagonal as the edited terrain.
fn waterAt(p:vec2f,bed:f32,above:f32)->vec4f{
  var h=0.;var ice=0.;var flow=vec2f(0.);
  if(f.lake.x>0.&&above<=max(f.lake.y,-bed)+.12){
    let c=clamp(p*.5,vec2f(0.),vec2f(${cols-1}.,${rows-1}.)-.001);
    let i=vec2u(c);
    let d=fract(c);
    let near=d.x+d.y<=1.;
    let d0=abs(1.-d.x-d.y);
    let b=riverWord(i+vec2u(1,0));
    let u=riverWord(i+vec2u(0,1));
    let a=riverWord(select(i,i+vec2u(1,1),near==false));
    let sample=riverValue(a)*d0+riverValue(b)*select(1.-d.y,d.x,near)+riverValue(u)*select(1.-d.x,d.y,near);
    let closest=select(select(a,b,d.y<.5),select(u,a,d.y<.5),d.x<.5);
    ice=select(0.,1.,(closest&32768u)!=0u);
    if(sample.x>.005){h=max(0.,bed+sample.x);flow=sample.yz;}
  }
  return vec4f(h,ice,flow);
}
// Spawning only needs height and ice, and bound grains cannot immerse.
// Ask for surge velocity only after a grain actually enters the lake.
fn surgeFlow(p:vec2f,base:vec2f)->vec2f{
  var flow=base;
  for(var j=0u;j<u32(f.lake.z);j++){
    let impulse=f.surge[2u*j];
    let delta=p-impulse.xy;
    let r=length(delta);
    if(r<impulse.z){
      let axis=f.surge[2u*j+1u];
      var dir=axis.xy;
      if(axis.z>0.){dir=select(delta,vec2f(-delta.y,delta.x),axis.z>1.)/max(.001,r);}
      flow+=dir*((1.-r/impulse.z)*impulse.w);
    }
  }
  return flow;
}
`;
