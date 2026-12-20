import * as T from 'three/webgpu'
import {Fn,Loop,float,vec2,vec3,mix,dot,smoothstep,texture3D,texture,cameraPosition} from 'three/tsl'
import clouds from '../assets/cumulus.gz'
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
 const n=256*64*256*2,m=n+64**3*2
 if(cloud.length!==m+256**2*4||water.length!==64+128*128*32*4)throw Error('Incomplete weather pack')
 const frames=water.subarray(64)
 for(let i=4;i<frames.length;i++)frames[i]+=frames[i-4]
 return {atlas:volume(cloud.subarray(0,n),256,64,256),detail:volume(cloud.subarray(n,m),64,64,64),
  fronts:volume(cloud.subarray(m),256,256,0,T.RGBAFormat),waves:volume(frames,128,128,32,T.RGBAFormat)}
}
// The ground sees the same front, sculpt and wind drift as the sky.
// Sample a broad mid-level slice in the vertex stage. The small wisps
// wash out over the distance from cloud base to receiver.
function cloudCell(world,h){
 const uv=world.div(826).add(vec2(.16,.34)),cell=uv.floor()
 const id=cell.x.mul(7).add(cell.y.mul(13)).add(cell.x.mul(cell.y).mul(3)).mod(16).add(16).mod(16)
 const st=uv.fract().clamp(.018,.982)
 const at=vec3(st.x.add(id.mod(4)).mul(.25),h,st.y.add(id.div(4).floor()).mul(.25))
 const rim=smoothstep(.36,.50,st.x.sub(.5).abs().max(st.y.sub(.5).abs())).oneMinus()
 return {uv,at,rim}
}
export function cloudShadow(pack,p,t,sun,storm){
 const slope=sun.xz.div(sun.y.max(0).pow(2).add(.013).sqrt())
 const world=p.xz.add(slope.mul(float(811).sub(p.y))).sub(vec2(t.mul(5.4),t.mul(1.85)))
 const {uv,at,rim}=cloudCell(world,.5)
 const front=texture(pack.fronts,uv.mul(.124)).level(0)
 const cover=smoothstep(.23,.49,front.g.add(storm.mul(.41)))
 const body=smoothstep(.018,.53,texture3D(pack.atlas,at).level(0).r)
 return body.mul(cover).mul(rim).mul(.54).oneMinus()
}
// A world-anchored horizontal slice through BMCL's hero atlas. The cell
// hash selects the sculpt, with slow wind advection in metres. The sky
// and the reflected ray take the same route, at different sample counts.
export function cloudMarch(pack,dir,t,sun,lit,air,storm,steps){
 return Fn(()=>{
  const sum=vec3(0).toVar(),through=float(1).toVar()
  const eye=cameraPosition,dy=dir.y.max(0).pow(2).add(.013).sqrt()
  const light=dot(dir,sun).max(0).pow(9)
  const base=float(635).sub(eye.y).max(1)
  const drift=vec2(t.mul(5.4),t.mul(1.85))
  const start=eye.xz.sub(drift).add(dir.xz.mul(base.div(dy))).toVar()
  Loop(steps,({i})=>{
   const h=float(i).add(.5).div(steps)
   const world=start.add(dir.xz.mul(h.mul(352).div(dy))).toVar()
   const {uv,at,rim}=cloudCell(world,h)
   const front=texture(pack.fronts,uv.mul(.124)).level(0)
   const billow=texture3D(pack.atlas,at).level(0).toVar()
   const wisps=texture3D(pack.detail,vec3(world.x.mul(.0025),h,world.y.mul(.0025))).level(0)
   const body=smoothstep(.025,.48,billow.r.add(wisps.r.sub(.48).mul(.13)))
   const veil=smoothstep(.44,.82,front.r.add(storm.mul(.35)).add(wisps.r.mul(.12))).mul(h.oneMinus()).mul(.18)
   const cover=smoothstep(.23,.49,front.g.add(storm.mul(.41)))
   const density=body.mul(rim).mul(cover).add(veil).mul(9/steps).min(.96).toVar()
   const shadow=texture3D(pack.atlas,at.add(sun.mul(vec3(.027,.105,.027)))).level(0).r
   const silver=light.mul(shadow.oneMinus()).mul(.85)
   const key=h.mul(.65).add(.49).sub(shadow.mul(.38)).sub(billow.g.mul(.29)).add(wisps.g.mul(.14)).clamp(0,1)
   const col=mix(air.mul(vec3(.35,.48,.71)),lit.mul(1.32),key).add(lit.mul(silver)).mul(storm.mul(-.54).add(1))
   sum.addAssign(col.mul(density).mul(through))
   through.mulAssign(density.oneMinus())
  })
  return sum.add(air.mul(through))
 })()
}
