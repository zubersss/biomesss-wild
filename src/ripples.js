import {Vector4} from 'three/webgpu'
import {If,dot,sin,smoothstep,uniform,vec3} from 'three/tsl'

// One wave packet per impact, regardless of how many fragments made it.
// Travel, geometric spreading and damping are evaluated once per frame.
export function createRipples(){
 const slots=Array.from({length:4},()=>({
  crest:uniform(new Vector4(0,0,0,0)),shape:uniform(new Vector4(0,0,0,0)),
  age:0,strength:0,radius:0
 }))
 function advance(slot,dt){
  const a=slot.crest.value,b=slot.shape.value
  const t=slot.age+=dt,s=slot.strength,r=slot.radius
  const width=.44+.34*Math.sqrt(r),speed=3.4+2.9*Math.sqrt(width)+s
  a.z=.31*r+speed*t
  const decay=Math.exp(-t*(.68+.27/width))/Math.sqrt(1+t*speed/(r+1))
  a.w=Math.sqrt(s)*decay
  if(a.w<.008){a.w=slot.strength=0;return}
  b.x=1/width
  b.y=(a.z+width*2.2)**2
  b.z=s*Math.exp(-t*1.45)
 }
 function impact(x,z,strength,radius){
  if(!Number.isFinite(x+z+strength+radius)||strength<=0||radius<=0)return
  const s=Math.min(1,strength),r=Math.min(24,radius)
  let pick=slots[0]
  for(const slot of slots){
   const a=slot.crest.value
   if(slot.strength&&slot.age<.115&&(a.x-x)**2+(a.y-z)**2<(.9+.26*(slot.radius+r))**2){
    // Retain the launch time to avoid a stationary ring under repeated hits.
    slot.strength=Math.min(1,Math.max(s,slot.strength)+.15*Math.min(s,slot.strength))
    slot.radius=Math.max(r,slot.radius)
    advance(slot,0)
    return
   }
   if(a.w<pick.crest.value.w)pick=slot
  }
  if(pick.crest.value.w>Math.sqrt(s))return
  pick.crest.value.set(x,z,0,0)
  pick.age=0;pick.radius=r;pick.strength=s
  advance(pick,0)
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
  for(const {crest,shape} of slots){
   If(crest.w.greaterThan(0),()=>{
    const delta=pos.xz.sub(crest.xy),d2=dot(delta,delta)
    If(d2.lessThan(shape.y),()=>{
     const r=d2.add(.0225).sqrt().toVar()
     const q=r.sub(crest.z).mul(shape.x).add(noise.mul(.38)).toVar()
     const falloff=smoothstep(-4.6,-.9,q).mul(smoothstep(.22,1.88,q).oneMinus())
     const filter=smoothstep(6000,39000,far.mul(shape.x).mul(shape.x)).oneMinus()
     const gain=falloff.mul(filter).mul(crest.w).toVar()
     const slope=sin(q.mul(3.8)).mul(gain).mul(.176).div(r)
     const cap=smoothstep(.08,.61,q.abs()).oneMinus().mul(shape.z).mul(gain)
     wave.addAssign(vec3(delta.mul(slope),cap))
    })
   })
  }
  return wave
 }
 return {slots,impact,step,surface}
}
