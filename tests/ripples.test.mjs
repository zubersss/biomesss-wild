import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRipples} from '../src/ripples.js'

test('Lake waves travel outwards with decaying slope and shorter-lived foam',()=>{
 const {slots,impact,step}=createRipples()
 impact(584,462,.8,7)
 const {crest,shape}=slots[0]
 assert.deepEqual(crest.value.toArray().slice(0,2),[584,462])
 for(let i=0;i<24;i++){
  const distance=crest.value.z,gain=crest.value.w,foam=shape.value.z
  step(1/30)
  assert.ok(crest.value.z>distance)
  assert.ok(crest.value.w>0&&crest.value.w<gain)
  assert.ok(shape.value.z/foam<crest.value.w/gain)
  assert.ok(shape.value.y>crest.value.z**2)
 }
 step(10)
 assert.equal(crest.value.w,0)
})

test('Fragment bursts reuse four slots and do not relaunch the same wave every frame',()=>{
 const {slots,impact,step}=createRipples()
 impact(584,462,1,9)
 const ring=slots[0].crest.value
 step(.06)
 const d=ring.z
 for(let i=0;i<800;i++)impact(584+Math.cos(i),462+Math.sin(i),.11,1)
 assert.equal(ring.z,d)
 assert.equal(slots.filter(s=>s.strength).length,1)
 for(let i=0;i<50;i++)impact(200+12*i,439,.35,2)
 assert.equal(slots.filter(s=>s.strength).length,4)
 assert.equal(ring.x,584)
 step(10)
 assert.ok(slots.every(s=>!s.strength&&!s.crest.value.w))
 impact(NaN,100,1,1)
 impact(100,100,0,3)
 impact(100,100,1,-1)
 assert.ok(slots.every(s=>!s.strength))
})

test('An inland wave travels with the current, slows in the shallows and dies under ice',()=>{
 let ice=false
 const w={height:x=>x<0?8:x<20?6.85:0,water:{
  level:()=>7,frozen:()=>ice,current(x,z,out){out.x=2;out.z=-.5}
 }}
 const {slots,impact,step}=createRipples(w)
 impact(-2,24,1,3)
 assert(!slots.some(s=>s.strength))
 impact(12,24,.7,3);impact(26,24,.7,3)
 step(.5)
 const [shallow,deep]=slots
 assert(shallow.crest.value.z<deep.crest.value.z)
 assert.equal(shallow.shape.value.w,7)
 assert.equal(shallow.crest.value.x,13)
 assert.equal(shallow.crest.value.y,23.75)
 assert(shallow.crest.value.z<=.93+.5*Math.sqrt(9.81*.15))
 ice=true;step(.01)
 assert(!slots.some(s=>s.strength))
 impact(26,24,.6,2)
 assert(!slots.some(s=>s.strength))
})
