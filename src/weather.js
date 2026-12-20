import * as T from 'three/webgpu'
import {Fn,Loop,If,Break,float,vec2,vec3,mix,dot,smoothstep,texture3D,uniform,exp2} from 'three/tsl'
import clouds from '../assets/vapor.gz'
import ocean from '../assets/waterpack_v1.gz'

async function open(data){
 const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
 return new Uint8Array(await new Response(stream).arrayBuffer())
}
function volume(bytes,x,y,z,format=T.RGFormat){
 const map=z?new T.Data3DTexture(bytes,x,y,z):new T.DataTexture(bytes,x,y)
 map.format=format
 map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping
 map.magFilter=map.minFilter=T.LinearFilter
 map.needsUpdate=true
 return map
}
export async function weatherPacks(){
 const [cloud,water]=await Promise.all([open(clouds),open(ocean)])
 const n=112*48*112*4
 if(cloud.length!==n||water.length!==64+128*128*32*4)throw Error('Incomplete weather pack')
 const frames=water.subarray(64)
 for(let i=4;i<frames.length;i++)frames[i]+=frames[i-4]
 return {vapor:volume(cloud,112,48,112,T.RGBAFormat),waves:volume(frames,128,128,32,T.RGBAFormat),
  flow:weatherFlow()}
}

// A spell displaces a patch of air in the wind frame. Let its wake
// travel with the front and progressively mix back into the air.
export function weatherFlow(){
 const area=uniform(new T.Vector4(0,0,1,0)),curl=uniform(new T.Vector4())
 let swirl=0
 function step(dt,field,eye,dir){
  const a=area.value,c=curl.value,m=field?.mode
  const pull=m==='gather',lift=m==='lift',spin=m==='whirl',push=m==='push'||m==='throw'
  const dry=m==='fire'||m==='crush',wet=m==='rain'||m==='ice'
  if(!(spin||pull||lift||push||dry||wet)||!field.strength){
   a.w*=Math.exp(-dt*.57);a.x+=dt*5.4;a.y+=dt*1.85
   if(a.w<.001)a.w=0
   return
  }
  // Ground casts rise into the air up ahead, overhead casts meet the
  // first bank along the sight line. Stay anchored when a spell travels.
  const reach=Math.max(180,Math.min(1050,(535-eye.y)/Math.max(.12,dir.y)))
  const project=field.downpour?0:Math.min(1,Math.max(0,(455-field.y)/270))
  const x=field.x+project*dir.x*reach,z=field.z+project*dir.z*reach
  const r=164+field.radius*4.8
  const gain=1-Math.exp(-dt*4.5)
  if(a.w<.01||Math.hypot(a.x-x,a.y-z)>r*2){a.set(x,z,r,0);c.set(0,0,0,0);swirl=0}
  a.x+=(x-a.x)*gain;a.y+=(z-a.y)*gain;a.z+=(r-a.z)*gain
  a.w+=(Math.min(1,field.strength)-a.w)*gain
  swirl=spin?Math.min(2.8,swirl+dt*.97):swirl*Math.exp(-dt*3)
  c.x+=((push?-dir.x:.0)-c.x)*gain;c.y+=((push?-dir.z:.0)-c.y)*gain
  c.z+=((spin?swirl:pull?-1:lift?-.6:0)-c.z)*gain
  c.w+=((wet?.53:dry?-.77:spin?-.34:pull?.45:lift?.28:-.31)-c.w)*gain
 }
 return {area,curl,step}
}

// Continuous weather volume. One sample gives water content and direct
// transmission along the day, sunset and moon directions. The horizontal
// axes wrap. The top and bottom of the deck taper to clear air.
function column(pack,xz,t){
 const a=pack.flow.area,c=pack.flow.curl
 const delta=xz.sub(a.xy).div(a.z)
 const rr=dot(delta,delta)
 const influence=smoothstep(.06,1,rr).oneMinus().mul(a.w)
 const shear=vec2(delta.y,delta.x.negate()).mul(c.z.max(0))
 const squeeze=delta.mul(c.z.min(0).negate().mul(.72))
 const offset=c.xy.mul(.56).add(shear).add(squeeze).mul(influence.mul(a.z))
 const point=xz.add(offset).sub(vec2(t.mul(5.4),t.mul(1.85)))
 const humidity=c.w.mul(influence).add(c.z.max(0).mul(.36).mul(rr.min(1)).mul(influence))
 return vec3(point.x.div(1980).add(.13),humidity,point.y.div(1980).add(.47))
}
export function cloudShadow(pack,p,t,sun,storm,enabled=true){
 if(!enabled)return float(1)
 const slope=sun.xz.div(sun.y.max(.13))
 const f=column(pack,p.xz.add(slope.mul(float(542).sub(p.y))),t)
 const v=texture3D(pack.vapor,vec3(f.x,.39,f.z)).level(0)
 const water=smoothstep(.44,.87,v.r.add(f.y).add(storm.mul(.16)))
 return water.mul(-.48).add(1)
}

export function cloudMarch(pack,dir,t,sun,lit,air,storm,steps,origin,night){
 return Fn(()=>{
  const sum=vec3(0).toVar(),through=float(1).toVar()
  const dy=dir.y.max(.001).pow(2).add(.008).sqrt().toVar()
  const base=float(420).sub(origin.y).max(0)
  const span=float(760).sub(origin.y).sub(base).max(0).toVar()
  const start=origin.xz.add(dir.xz.mul(base.div(dy))).toVar()
  // Near the horizon distant detail is lost to haze. Bound the tap
  // spacing and taper the fine noise before it produces stripes.
  const stride=span.div(dy.max(.247).mul(steps)).toVar()
  const detail=smoothstep(.19,.61,dir.y).mul(steps>8?.163:.074)
  const height=origin.y.sub(420).max(0).div(340)
  const dusk=night.mul(9.09).min(1).mul(float(1).sub(night).mul(1.124).clamp())
  const key=vec3(dusk.add(night).oneMinus().max(0),dusk,night.mul(1.124).sub(.124).max(0)).toVar()
  const glare=dot(dir,sun).max(0).pow(13)
  const fill=mix(mix(vec3(.44,.565,.735),vec3(.46,.39,.405),dusk),vec3(.049,.070,.10),night)
  const direct=lit.mul(night.mul(-.64).add(1)).mul(storm.mul(-.86).add(1)).toVar()
  const bright=glare.mul(1.6).add(.98)
  Loop(steps,({i})=>{
   If(through.lessThan(.005),()=>Break())
   // Bias the primary samples toward the cloud base. Keep the optical
   // depth integral unchanged by scaling each segment by its Jacobian.
   const u=float(i).add(.5).div(steps)
   const n=(steps>8?u.mul(u.mul(.25).add(.75)):u).mul(steps)
   const h=height.add(span.mul(n).div(340*steps)).toVar()
   const world=start.add(dir.xz.mul(n.mul(stride))).toVar()
   const uv=column(pack,world,t).toVar()
   const bank=texture3D(pack.vapor,vec3(uv.x,h,uv.z)).level(0).toVar()
   const edge=texture3D(pack.vapor,vec3(uv.x.mul(4.71).add(t.mul(.002)),h.mul(.55).add(.17),uv.z.mul(4.71))).level(0).r
   const vapor=bank.r.add(uv.y).add(storm.mul(.224)).add(edge.sub(.42).mul(detail))
   const fade=h.div(.12).clamp().mul(h.oneMinus().div(.21).clamp())
   const mass=smoothstep(.564,.954,vapor).mul(fade).toVar()
   const width=steps>8?stride.mul(u.mul(.50).add(.75)):stride
   const alpha=exp2(mass.mul(width).mul(-.0245258)).oneMinus().toVar()
   const beam=dot(bank.gba,key).clamp().pow(2).mul(storm.sub(.3).max(0).mul(-.4).add(1))
   const sky=fill.mul(h.mul(.53).add(.38).add(mass.oneMinus().mul(.16))).mul(storm.mul(-.47).add(1))
   const scatter=direct.mul(bright).mul(beam.mul(.89).add(.125))
   sum.addAssign(sky.add(scatter).mul(alpha).mul(through))
   through.mulAssign(alpha.oneMinus())
  })
  return sum.add(air.mul(through))
 })()
}
