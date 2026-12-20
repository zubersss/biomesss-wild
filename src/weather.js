import * as T from 'three/webgpu'
import {Fn,Loop,If,Break,float,vec2,vec3,mix,dot,smoothstep,texture3D,texture,cameraPosition} from 'three/tsl'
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
// The terrain, lake and sky all look up the same moving weather field.
function cloudCell(pack,world,h,weather,frontAt=world){
 const uv=world.div(826).add(vec2(.16,.34))
 const front=texture(pack.fronts,frontAt.div(826).add(vec2(.16,.34)).mul(.124)).level(0)
 // Vary the spacing with the slow channels of the same weather front.
 // Shear before taking the cell ID so adjacent columns don't line up.
 const coords=weather?uv.add(vec2(uv.y.mul(.38),uv.x.mul(-.21))).add(front.ba.sub(.5).mul(vec2(.9,.47))):uv
 const cell=coords.floor()
 const id=cell.x.mul(7).add(cell.y.mul(13)).add(cell.x.mul(cell.y).mul(3)).mod(16).add(16).mod(16)
 const st=coords.fract().clamp(.018,.982)
 const level=weather?float(h).add(front.b.sub(.5).mul(.31)).add(front.r.sub(.5).mul(.19)).clamp(.009,.991):h
 const at=vec3(st.x.add(id.mod(4)).mul(.25),level,st.y.add(id.div(4).floor()).mul(.25))
 const rim=smoothstep(.36,.50,st.x.sub(.5).abs().max(st.y.sub(.5).abs())).oneMinus()
 return {front,at,rim}
}
export function cloudShadow(pack,p,t,sun,storm,weather=true){
 const slope=sun.xz.div(sun.y.max(0).pow(2).add(.013).sqrt())
 const world=p.xz.add(slope.mul(float(811).sub(p.y))).sub(vec2(t.mul(5.4),t.mul(1.85)))
 // The single body sample at 30% height follows the direct ray.
 // Front coverage is less sensitive to height and stays at mid-level.
 const {front,at,rim}=cloudCell(pack,weather?world.sub(slope.mul(70.4)):world,weather?.3:.5,weather,world)
 const cover=smoothstep(.23,.49,front.g.add(storm.mul(.41)))
 const body=smoothstep(.018,.53,texture3D(pack.atlas,at).level(0).r)
 if(weather){
  const veil=smoothstep(.44,.82,front.r.add(storm.mul(.35)).add(.0576))
  // Global extinction is already in daylight(). Keep only spatial
  // variation here, so a cloud bank doesn't dim the beam twice.
  const shade=body.mul(cover).mul(rim).mul(veil.mul(-.15433).add(.41779))
   .add(veil.mul(.18385)).add(cover.mul(.15571))
  return shade.mul(.71).oneMinus()
 }
 return body.mul(cover).mul(rim).mul(.54).oneMinus()
}
// A world-anchored horizontal slice through BMCL's hero atlas. The cell
// hash selects the sculpt, with slow wind advection in metres. The sky
// and the reflected ray take the same route, at different sample counts.
export function cloudMarch(pack,dir,t,sun,lit,air,storm,steps,weather=true,origin=cameraPosition,night=float(0)){
 return Fn(()=>{
  const sum=vec3(0).toVar(),through=float(1).toVar()
  const eye=weather?origin:cameraPosition,dy=dir.y.max(0).pow(2).add(.013).sqrt()
  const light=dot(dir,sun).max(0).pow(9)
  const dusk=lit.g.sub(lit.b).sub(.09).max(0)
  const ambient=mix(vec3(.485,.595,.80).add(dusk.mul(vec3(.23,.08,-.43))),vec3(.058,.08,.122),night)
  const source=lit.mul(night.mul(-.49).add(1))
  const base=float(635).sub(eye.y).max(1)
  const drift=vec2(t.mul(5.4),t.mul(1.85))
  const start=eye.xz.sub(drift).add(dir.xz.mul(base.div(dy))).toVar()
  Loop(steps,({i})=>{
   if(weather)If(through.lessThan(.003),()=>Break())
   const h=float(i).add(.5).div(steps)
   const world=start.add(dir.xz.mul(h.mul(352).div(dy))).toVar()
   const {front,at,rim}=cloudCell(pack,world,h,weather)
   const billow=texture3D(pack.atlas,at).level(0).toVar()
   const wisps=texture3D(pack.detail,vec3(world.x.mul(.0025),h,world.y.mul(.0025))).level(0)
   const body=smoothstep(.025,.48,billow.r.add(wisps.r.sub(.48).mul(.13)))
   const veil=smoothstep(.44,.82,front.r.add(storm.mul(.35)).add(wisps.r.mul(.12))).mul(h.oneMinus()).mul(.18)
   const cover=smoothstep(.23,.49,front.g.add(storm.mul(.41)))
   const mass=body.mul(rim).mul(cover)
   // Build a low rain deck across the spaces between the larger billows.
   // The same fine structure erodes its windward edge as weather clears.
   const sheet=weather?storm.mul(storm).mul(front.a.mul(.4).add(front.r.mul(.19)).add(wisps.r.mul(.28)).add(.025))
     .mul(smoothstep(.01,.24,h)).mul(smoothstep(.28,.69,h).oneMinus()):float(0)
   const raw=mass.add(veil).add(sheet).mul(9/steps).toVar()
   // At 6 steps reflections cross much more cloud in a single tap.
   // Fit transmittance and motion against the same 384-step reference.
   const coarse=steps===6
   const density=(weather?raw.mul(coarse?1.16:1.04).div(raw.mul(coarse?.85:.70).add(1)):raw).min(.96).toVar()
   if(weather){
    // The atlas stores sixteen independent shapes. A 32 metre sun
    // probe must stay inside this tile and leave through the cloud top.
    const tile=at.xz.mul(4).floor()
    const xy=at.xz.add(sun.xz.mul(32/3304)).clamp(tile.add(.018).mul(.25),tile.add(.982).mul(.25))
    const y=at.y.add(sun.y.mul(32/352))
    const sample=texture3D(pack.atlas,vec3(xy.x,y.clamp(.009,.991),xy.y)).level(0).r
    const tap=y.lessThan(1).select(sample,0)
    const shade=at.y.mul(-.558038).add(.753931).add(storm.mul(.006635)).sub(sun.y.mul(.352336))
      .add(billow.r.mul(.238185)).sub(billow.g.mul(.315413)).add(rim.mul(.021052))
      .add(cover.mul(.169032)).add(mass.mul(.068299)).add(veil.mul(.597416)).add(tap.mul(.307271)).clamp().toVar()
    const beam=shade.oneMinus().mul(storm.mul(-.83).add(1))
    // Diffuse irradiance from the open part of the sky, estimated
    // using the original sculpt's density and occlusion channels.
    const open=at.y.mul(.771726).add(.975441).add(billow.r.mul(2.520839))
      .sub(billow.g.mul(3.92806)).sub(mass.mul(.16842)).sub(cover.mul(.158427))
      .sub(storm.mul(.030514)).clamp()
    const fill=h.mul(.16).add(.30).add(open.mul(.49)).add(wisps.g.mul(.12))
    const edge=light.mul(mass.mul(-.55).add(1))
    const highlight=beam.mul(edge.mul(2.28).add(.88)).add(edge.mul(.18).mul(storm.oneMinus()))
    const col=ambient.mul(fill).mul(storm.mul(-.46).add(1)).add(source.mul(highlight))
    sum.addAssign(col.mul(density).mul(through))
    through.mulAssign(density.oneMinus())
    return
   }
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
