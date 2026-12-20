import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {flyingFire,gravityFields} from '../src/field-powers.js'
import {createVisuals} from '../src/visuals.js'
import {magic} from '../src/magic.js'

const noop=()=>{}
function fixture(){
 const world={size:300,depth:300,height:()=>1,water:{level:()=>0,heat:noop,take:()=>0,liquid:()=>false},hit:noop,structures:{captured:0},gravity:gravityFields()}
 const hits=[],steam=[],field={x:40,y:2,z:100,radius:12,strength:1,dx:1,dy:0,dz:0,mode:'idle'}
 const g={world,field,guardian:{active:false},strata:{floor:world.height,ceiling:()=>Infinity},shower:{strength:0},
  grains:{emit:noop},spaceTime:{pace:()=>1,motion:noop},visuals:{burst:id=>steam.push(id)}}
 const fire=flyingFire(g,(id,q,r,u)=>hits.push({id,...q,r,u}))
 const shot=()=>fire.launch({x:40,y:2.4,z:100},{x:90,y:1,z:100},12,1)
 return {g,world,fire,hits,shot,steam,field}
}

test('The palm arc reaches its physical target consistently and cannot skip walls or water',()=>{
 for(const hz of [20,30,60]){
  const {fire,shot,hits,world}=fixture()
  const b=shot()
  for(let i=0;i<hz;i++)fire.step(1/hz)
  assert(b.y>5&&b.x<70&&b.live)
  for(let i=0;i<hz;i++)fire.step(1/hz)
  assert.equal(hits.length,1)
  assert(Math.abs(hits[0].x-90)<.04)
  assert.equal(hits[0].y,1)
  world.hit=(p,d,range,pad)=>{
   const distance=(60-p.x-pad)/d.x
   if(distance>=0&&distance<=range)return {distance}
  }
  shot()
  for(let i=0;i<hz;i++)fire.step(1/hz)
  assert(Math.abs(hits[1].x-60)<.01)
  world.hit=noop;world.water.level=()=>2
  shot()
  for(let i=0;i<2*hz;i++)fire.step(1/hz)
  assert.equal(hits[2].y,2)
  assert(hits[2].x<90)
 }
})

test('Time, gravity and wind act in flight. Water strips heat and quench cancels every pending hit',()=>{
 const {g,fire,shot,hits,world,field,steam}=fixture()
 const b=shot()
 g.spaceTime.pace=()=>.02
 fire.step(.05)
 assert(b.x-40<.03)
 g.spaceTime.pace=()=>1
 world.gravity.lay(b,50,{send:true,angle:Math.PI,strength:1})
 for(let i=0;i<30;i++)fire.step(1/30)
 assert(hits[0].x<65)
 world.gravity.reset()
 const a=shot()
 field.mode='push';field.dx=0;field.dz=1
 Object.assign(g.shower,{strength:1,x:52,z:100,radius:50})
 for(let i=0;i<10;i++)fire.step(1/30)
 assert(a.z>100&&a.heat<.83)
 fire.quench(a,2)
 assert(!a.live)
 assert.deepEqual(steam,['mist'])
 fire.step(1)
 assert.equal(hits.length,1)
})

test('A shot can be caught, sent or drawn into a spinning column, and contacts a black hole',()=>{
 const {fire,shot,field}=fixture()
 const b=shot()
 field.mode='gather';field.x=45;field.y=4
 for(let i=0;i<18;i++)fire.step(1/30)
 assert(b.carried&&Math.abs(b.x-field.x)<.5)
 field.mode='throw';field.x+=2
 fire.step(1/30)
 assert(b.vx>12)
 field.mode='whirl';field.x=b.x-3
 for(let i=0;i<12;i++)fire.step(1/30)
 assert(b.spinning&&b.z>100)
 fire.step(1/30,null,b);assert(!b.live)
 for(let i=0;i<8;i++)shot()
 assert.equal(fire.bodies.length,3)
 fire.clear()
 assert(!fire.bodies.some(s=>s.live))
})

test('The rendered hot core follows the simulated body without interpolation to a stale target',t=>{
 const {fire,shot}=fixture(),scene=new T.Scene(),fx=createVisuals(T,scene)
 t.after(()=>fx.dispose())
 const batch=scene.getObjectByName('Wild magic'),pos=batch.geometry.attributes.position
 const b=shot(),p={x:39,y:1,z:100,yaw:0,pitch:-.3}
 fx.burst('fireball',b,{x:90,y:1,z:100},b.blast,'#fba461',b)
 for(let j=0;j<32;j++){
  fx.step(1/30,j/30,p)
  const centre=new T.Vector3()
  for(let i=0;i<4;i++)centre.add(new T.Vector3().fromBufferAttribute(pos,i))
  assert(centre.multiplyScalar(.25).distanceTo(b)<.001)
  assert(batch.visible)
  fire.step(1/30)
 }
 fire.clear();fx.step(1/30,2,p)
 assert(!batch.visible)
})

test('Late Gather and Whirl steer during touch, turn with inertia and coast without a second launch',t=>{
 const {g,field}=fixture()
 globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop:noop}),fillRect:noop})})}
 t.after(()=>{delete globalThis.document})
 const p={x:100,y:1,z:100,yaw:0}
 Object.assign(g,{p,scene:new T.Scene(),bench:true,aim:new T.Vector3(100,1,85),hero:{palm:v=>v.set(100,2.3,99)},
  camera:new T.PerspectiveCamera(),nature:{step:noop,restore:noop},rocks:{captured:0},radius:12,time:0,guard:0,slow:0})
 magic(g)
 for(const id of ['gather','whirl']){
  g.cast(id)
  for(let i=0;i<14;i++)g.updateMagic(1/30)
  const origin={...field}
  g.steer({send:true,early:false,angle:Math.PI/2,strength:1})
  g.updateMagic(1/30)
  assert(g.casting&&field.dx>.99)
  assert(field.x>origin.x&&field.x<origin.x+2)
  assert(Math.abs(field.z-origin.z)<.01)
  g.steer({send:true,early:false,angle:0,strength:1})
  g.updateMagic(1/30)
  assert(field.dx>.5&&field.dz<0)
  const z=field.z
  g.release(false)
  assert(!g.casting)
  g.updateMagic(1/30)
  assert(field.z<z&&field.z>z-2)
  g.cancel()
 }
})
