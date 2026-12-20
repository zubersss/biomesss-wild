import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createLife} from '../src/life.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function valley(height=4,flash){
 const w={size:4096,depth:3840,cols:2049,biome:'prairie',version:1,
  height:()=>height,clearAt:()=>false,flash,water:{level:()=>0,fire:new Map(),frozen:()=>false}}
 const p={x:512,y:4,z:512},scene=new T.Scene(),life=createLife(T,scene,w)
 let t=0
 function advance(frames,period=0,field={mode:'idle'},precipitation=field.mode==='rain'?1:0){
  for(let i=0;i<frames;i++)life.step(1/30,t+=1/30,p,field,period,precipitation)
 }
 advance(1)
 const herd=life.actors.filter(a=>a.kind==='hart')
 const flock=life.actors.filter(a=>a.kind==='swift')
 return {w,p,herd,flock,fish:life.fish,advance,scene}
}

test('A separated calf rejoins its adult and a single alarm startles the herd without stacking kicks',()=>{
 const {herd,advance,w}=valley()
 const calf=herd[4],doe=calf.dam
 assert(herd.includes(doe)&&doe!==calf)
 calf.x=doe.x+15;calf.z=doe.z
 advance(90,2)
 assert(distance(calf,doe)<3)
 w.disturb(doe.x,doe.z,.2,1)
 assert(calf.panic>0&&doe.panic>0)
 const speed=Math.hypot(doe.vx,doe.vy,doe.vz)
 for(let i=0;i<60;i++)w.disturb(doe.x,doe.z,.2,1)
 assert.equal(Math.hypot(doe.vx,doe.vy,doe.vz),speed)
})

test('Swifts settle in stages, fold their wings, take off on alarm and leave at dawn',()=>{
 const {flock,w,advance,scene}=valley()
 advance(45,2)
 const roosting=flock.filter(a=>a.roost).length
 assert(roosting>0&&roosting<4)
 advance(315,2)
 const resting=flock.filter(a=>a.fold>.98)
 assert.equal(resting.length,4)
 const a=resting[0]
 assert(a.y>4&&a.y<4.22)
 assert(a.rig.wings[1].shoulder.rotation.y>1)
 // Measure clearance on posed mesh vertices, not the bone pivot.
 scene.updateMatrixWorld(true)
 const skin=scene.children[0].children[0],vertex=new T.Vector3()
 skin.skeleton.update()
 let low=Infinity
 const {position,skinIndex}=skin.geometry.attributes
 for(let i=0;i<position.count;i++){
  const joint=skinIndex.getX(i)
  if(joint<a.rig.root.slot||joint>=flock[1].rig.root.slot)continue
  skin.applyBoneTransform(i,vertex.fromBufferAttribute(position,i)).applyMatrix4(skin.matrixWorld)
  low=Math.min(low,vertex.y)
 }
 assert(low>=3.99&&low<4.06)
 w.disturb(a.x,a.z,.5,.8)
 advance(8,2)
 assert(!a.roost&&a.fold<.06&&a.y>5&&a.vy>0)
 advance(27,0)
 assert(resting.every(b=>!b.roost&&b.y>5))
})

test('Birds avoid blocked clearings and abandon a roost when the bank floods',()=>{
 const {flock,w,advance}=valley()
 w.canopyAt=()=>18
 advance(120,2)
 assert(flock.every(a=>!a.roost&&a.y>18))
 w.canopyAt=()=>-Infinity
 advance(390,2)
 const b=flock.find(a=>a.fold>.9)
 assert(b)
 w.water.level=(x,z)=>Math.hypot(x-b.x,z-b.z)<3?5:0
 advance(16,2)
 assert(!b.roost&&b.vy>0)
})

const rain={mode:'rain',x:512,y:5,z:512,radius:35,strength:1}

test('Mist and brief showers leave the flock hunting. A downpour brings the herd together in the lee',()=>{
 const {w,scene,flock,herd,advance}=valley()
 scene.userData.weather=1
 advance(120)
 advance(120,0,rain,0)
 advance(14,0,rain)
 assert(flock.every(a=>!a.roost)&&herd.every(a=>!a.sheltering))
 advance(16)
 w.canopyAt=(x,z)=>x<517&&x>508?11:-Infinity
 const calf=herd[4]
 advance(60,0,rain)
 const landing=flock.filter(a=>a.roost).length
 assert(landing>0&&landing<flock.length)
 advance(240,0,{mode:'idle'},1)
 assert(flock.filter(a=>a.fold>.98).length>5)
 assert(herd.slice(0,5).every(a=>a.sheltering&&a.x>517&&a.x<525))
 assert(distance(calf,calf.dam)<3)
 // Neither a high bank of mist after rain nor a change of sky traps
 // the flock on the ground. Normal night shifts resume afterwards.
 advance(68)
 assert(flock.some(a=>a.roost)&&flock.some(a=>!a.roost))
 advance(32)
 assert(flock.every(a=>!a.roost&&a.fold<.03))
 assert(herd.every(a=>!a.sheltering))
 advance(300,2)
 assert.equal(flock.filter(a=>a.roost).length,4)
})

test('A recent strike or rising water dislodges resting birds. Attraction and lift still interrupt shelter',()=>{
 let calls=0
 const {w,scene,flock,herd,advance}=valley(4,()=>{calls++})
 scene.userData.weather=1
 advance(300,0,rain)
 const a=flock.find(b=>b.fold>.9),x=a.x,z=a.z
 w.flash(x,4,z)
 assert.equal(calls,1)
 assert(!a.roost&&a.panic>0)
 advance(6,0,rain)
 assert(a.y>5&&a.vy>0)
 assert(flock.every(b=>!b.roost||distance(b,{x,z})>=10))
 const b=flock.find(v=>v.fold>.9&&!v.panic)
 assert(b)
 const shore={x:b.x,z:b.z}
 w.water.level=(x,z)=>distance(shore,{x,z})<2?5:0
 advance(17,0,rain)
 assert(!b.roost&&b.vy>0)
 const adult=herd.find(a=>a.sheltering)
 assert(adult)
 w.attract(adult.x+5,adult.z,9,5)
 advance(2,0,rain)
 assert(adult.curious&&!adult.sheltering)
 advance(3,0,{mode:'lift',strength:1,x:adult.x,y:4,z:adult.z,radius:7})
 assert(adult.panic&&!adult.curious&&adult.vy>0)
})

test('A school rises into Gather, arcs with Whirl, then re-enters the river without spamming ripples',()=>{
 const {fish,advance,w}=valley(-5)
 const a=fish[0],field={x:a.x+7,y:2.8,z:a.z,radius:18,strength:1,mode:'gather'}
 let ripples=0
 w.ripple=(x,z,height)=>{if(height===.056||height===.125)ripples++}
 for(const b of fish)b.cooldown=60
 advance(54,0,field)
 assert(distance(a,field)<3&&a.y>-.07&&!a.leaping)
 field.mode='whirl';field.y=0
 advance(3,0,field)
 assert(fish.some(b=>b.leaping)&&fish.some(b=>!b.leaping))
 advance(15,0,field)
 assert(a.y>1&&a.leaping)
 assert((a.x-field.x)*a.vz-(a.z-field.z)*a.vx>3)
 advance(100,0,field)
 assert(fish.every(b=>!b.leaping&&b.y<0))
 assert(ripples>=2&&ripples<=14)
})

test('Lift cannot draw fish through ice, and a nearby landing scatters them after thaw',()=>{
 const {fish,advance,w,p}=valley(-5)
 const a=fish[0],field={x:a.x,y:0,z:a.z,radius:16,strength:1,mode:'lift'}
 w.water.frozen=()=>true
 advance(25,0,field)
 assert(fish.every(b=>!b.leaping&&b.y<-.4))
 w.water.frozen=()=>false
 advance(9,0,field)
 assert(a.leaping&&a.y>0)
 advance(66)
 p.x=a.x+5;p.z=a.z;p.y=.3;p.vy=-11
 advance(1)
 assert(a.panic>0&&a.vx<0)
})
