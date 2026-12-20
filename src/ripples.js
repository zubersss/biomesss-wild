import {Vector3,Vector4} from 'three/webgpu'
import {If,dot,sin,smoothstep,uniform,vec3} from 'three/tsl'

// Cosine-independent radial spectrum of a Gaussian impact. Columns are
// nondimensional water depth, mean group velocity, and velocity spread,
// integrated with weight k^3 exp(-k^2). See tools/water-reference.py.
const packets=[
 [.03,.173049,.00011],[.06,.244072,.000617],[.12,.341533,.003373],
 [.25,.471516,.018434],[.5,.578422,.068703],[1,.583382,.146363],
 [2,.509746,.163804],[4,.468779,.129437],[8,.460593,.108259],[16,.459632,.102962]
]
function propagate(slot,scale){
 const x=slot.depth/scale
 let i=1
 while(i<packets.length-1&&x>packets[i][0])i++
 const a=packets[i-1],b=packets[i]
 const p=Math.max(0,Math.min(1,(x-a[0])/(b[0]-a[0])))
 const v=Math.sqrt(9.81*scale)
 slot.speed=Math.min(Math.sqrt(9.81*slot.depth),v*(a[1]+(b[1]-a[1])*p))
 slot.spread=v*(a[2]+(b[2]-a[2])*p)*Math.min(1,x/.03)
}

// A long, flat contact launches parallel fronts with rounded ends.
// The saved axis is fixed at impact, independent of the rolling shaft.
function launchShape(slot,footprint){
 const axis=slot.axis.value
 axis.set(0,0,0);slot.runX=slot.runZ=0
 if(!footprint?.timber)return
 const {axisX:x,axisZ:z,span,vx,vz}=footprint
 if(!(span>.01&&Number.isFinite(x+z+span+vx+vz)))return
 axis.set(x,z,Math.min(4,span))
 // Relative motion imparts a short shove, stronger broadside. Later
 // motion is governed only by the local current and packet propagation.
 const along=.64*(vx*x+vz*z),scale=Math.min(.92,span)/(9+Math.hypot(vx,vz))
 slot.runX=(vx-x*along)*scale
 slot.runZ=(vz-z*along)*scale
}

// One wave packet per impact, regardless of how many fragments made it.
// Travel, geometric spreading and damping are evaluated once per frame.
export function createRipples(world){
 const water=world?.water
 const slots=Array.from({length:4},()=>({
  crest:uniform(new Vector4(0,0,0,0)),shape:uniform(new Vector4(0,0,0,0)),
  axis:uniform(new Vector3()),runX:0,runZ:0,
  age:0,strength:0,radius:0,depth:8,speed:0,spread:0,travel:0,dispersion:0,flow:{x:0,z:0}
 }))
 function advance(slot,dt){
  const a=slot.crest.value,b=slot.shape.value
  const t=slot.age+=dt,s=slot.strength,r=slot.radius
  const span=slot.axis.value.z
  const base=.44+.34*Math.sqrt(r)
  if(span&&dt&&t-dt<.4){
   // Integrated deceleration keeps the same displacement on long frames.
   const advance=(1-(t-dt)*2.5)**2-Math.max(0,1-t*2.5)**2
   a.x+=slot.runX*advance;a.y+=slot.runZ*advance
  }
  if(water&&dt){
   water.current(a.x,a.y,slot.flow)
   a.x+=slot.flow.x*dt;a.y+=slot.flow.z*dt
   const level=water.level(a.x,a.y)
   slot.depth=level-world.height(a.x,a.y)
   if(slot.depth<=0||water.frozen(a.x,a.y)){a.w=slot.strength=0;return}
   b.w=level
  }
  // Advect the packet and integrate speed so a change of depth cannot
  // relocate the front. Dispersion broadens the wake and lowers its peak.
  propagate(slot,base*2.8)
  slot.travel+=slot.speed*dt
  slot.dispersion+=slot.spread*dt
  const width=Math.sqrt(base*base+slot.dispersion*slot.dispersion)
  a.z=.31*r+slot.travel
  const decay=Math.exp(-t*(.46+.22/base+.22/(.4+slot.depth)))/Math.sqrt((1+slot.travel/(r+1))*width/base)
  a.w=Math.sqrt(s)*decay
  if(a.w<.008){a.w=slot.strength=0;return}
  b.x=1/width
  b.y=(a.z+width*2.2+span)**2
  b.z=s*Math.min(1,.35+s)*Math.exp(-t*1.85)
 }
 function impact(x,z,strength,radius,footprint){
  if(!Number.isFinite(x+z+strength+radius)||strength<=0||radius<=0)return
  const level=water?water.level(x,z):0
  const depth=world?level-world.height(x,z):8
  if(depth<=0||water?.frozen(x,z))return
  const s=Math.min(1,strength),r=Math.min(24,radius)
  let pick=slots[0]
  for(const slot of slots){
   const a=slot.crest.value
   if(slot.strength&&slot.age<.115&&(a.x-x)**2+(a.y-z)**2<(.9+.26*(slot.radius+r))**2){
    // Retain the launch time to avoid a stationary ring under repeated hits.
    if(s>slot.strength)launchShape(slot,footprint)
    slot.strength=Math.min(1,Math.max(s,slot.strength)+.15*Math.min(s,slot.strength))
    slot.radius=Math.max(r,slot.radius)
    advance(slot,0)
    return
   }
   if(a.w<pick.crest.value.w)pick=slot
  }
  if(pick.crest.value.w>Math.sqrt(s))return
  pick.crest.value.set(x,z,0,0)
  launchShape(pick,footprint)
  pick.shape.value.w=level
  pick.depth=depth
  pick.age=pick.travel=pick.dispersion=0;pick.radius=r;pick.strength=s
  advance(pick,0)
  return true
 }
 function step(dt){
  if(!(dt>0)||!Number.isFinite(dt))return
  for(const slot of slots)if(slot.strength)advance(slot,dt)
 }
 // The lake shader reads local slope and breaking foam. Restrict math to
 // the front of each wave, fading short wavelengths before they alias.
 function surface(pos,eye,noise){
  const wave=vec3(0).toVar()
  const d=pos.sub(eye)
  const far=dot(d,d).toVar()
  for(const {crest,shape,axis} of slots){
   If(crest.w.greaterThan(0),()=>{
    const delta=pos.xz.sub(crest.xy),d2=dot(delta,delta)
    If(d2.lessThan(shape.y),()=>{
     // The gradient points away from the nearest part of the wet span.
     // A zero-length source preserves the ordinary radial splash.
     const along=dot(delta,axis.xy).clamp(axis.z.negate(),axis.z)
     const local=delta.sub(axis.xy.mul(along)).toVar()
     const r=dot(local,local).add(.0225).sqrt().toVar()
     const q=r.sub(crest.z).mul(shape.x).add(noise.mul(.22)).toVar()
     const falloff=smoothstep(-4.6,-.9,q).mul(smoothstep(.22,1.88,q).oneMinus())
     const filter=smoothstep(6000,39000,far.mul(shape.x).mul(shape.x)).oneMinus()
     // A perched pool must not cast concentric rings on the lake below.
     const sameLevel=smoothstep(.35,1.6,pos.y.sub(shape.w).abs()).oneMinus()
     const gain=falloff.mul(filter).mul(crest.w).mul(sameLevel).toVar()
     // Shorter wavelengths trail behind the long leading crest.
     const slope=sin(q.mul(q.mul(-.28).add(3.35))).mul(gain).mul(.165).div(r)
     const cap=smoothstep(.08,.61,q.abs()).oneMinus().mul(shape.z).mul(gain)
     wave.addAssign(vec3(local.mul(slope),cap))
    })
   })
  }
  return wave
 }
 return {slots,impact,step,surface}
}
