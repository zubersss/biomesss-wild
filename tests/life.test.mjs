import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createLife} from '../src/life.js'

function setup(){
 const w={size:4096,depth:3840,cols:2049,height:()=>4,clearAt:()=>false,
  water:{level:()=>0,fire:new Map(),frozen:()=>false},biome:'prairie'}
 const p={x:512,z:512,y:4},scene=new T.Scene(),life=createLife(T,scene,w)
 let t=0
 function advance(frames=1,f={mode:'idle'},period=0){
  for(let i=0;i<frames;i++)life.step(1/30,t+=1/30,p,f,period)
  scene.updateMatrixWorld(true)
 }
 advance()
 const lights=scene.children[0],skin=lights.children[0]
 return {w,p,life,advance,lights,skin,hart:life.actors.find(a=>a.kind==='hart')}
}

test('Herd, flock and residents share a weighted skin with linked moving joints',()=>{
 const {life,skin,lights,advance,hart}=setup()
 assert.equal(life.actors.length,25)
 assert.equal(skin.isSkinnedMesh,true)
 assert.equal(skin.geometry.index.count/3<20000,true)
 const {skinIndex,skinWeight}=skin.geometry.attributes
 assert(skinIndex.array.every(i=>i<skin.skeleton.bones.length))
 assert(skin.geometry.index.array.every(i=>i<skinIndex.count))
 for(let i=0;i<skinWeight.count;i++)assert(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1)<1e-6)
 const hand=life.actors[0].rig.arms[1],fore=hart.rig.legs[0],pinion=life.actors.at(-1).rig.wings[1]
 assert.equal(hand.elbow.parent,hand.shoulder)
 assert.equal(fore.knee.parent,fore.hip)
 assert.equal(fore.foot.parent,fore.knee)
 assert.equal(pinion.wrist.parent,pinion.shoulder)
 assert.equal(hart.rig.head.parent,hart.rig.neck)
 const before=pinion.wrist.rotation.z
 advance(19)
 assert.notEqual(pinion.wrist.rotation.z,before)
 skin.skeleton.update()
 assert(skin.skeleton.boneMatrices.every(Number.isFinite))
 assert(lights.instanceMatrix.array.every(Number.isFinite))
 assert(lights.count>0&&lights.count<=64)
 const lamp=life.actors[0].rig.beads[0]
 const center=lamp.b.localToWorld(new T.Vector3(0,lamp.y,0))
 const pose=new T.Matrix4()
 lights.getMatrixAt(0,pose)
 assert(center.distanceTo(new T.Vector3().setFromMatrixPosition(pose))<.001)
})

test('Beauty calls wildlife in, a blast interrupts it and herd fear eventually subsides',()=>{
 const {w,hart,advance,life}=setup()
 const x=hart.x-12,z=hart.z
 w.attract(x,z,20,9)
 advance(50)
 assert(hart.curious>0&&hart.panic===0&&Math.hypot(hart.x-x,hart.z-z)<11)
 w.disturb(hart.x,hart.z,1,1)
 assert(hart.curious===0&&hart.panic>0)
 const vx=hart.vx,vz=hart.vz
 assert(Math.hypot(vx,vz)>2)
 advance(2)
 assert(hart.y>4)
 advance(155)
 assert(life.actors.filter(a=>a.kind==='hart').every(a=>a.panic===0))
})

test('Frozen water supports the herd, thaw triggers a splash and a route to shore',()=>{
 const {w,hart,advance}=setup()
 const x=hart.x,z=hart.z
 let splashes=0
 w.ripple=()=>splashes++
 w.water.level=(a,b)=>Math.hypot(a-x,b-z)<2.1?6:0
 w.water.frozen=()=>true
 advance(2)
 assert.equal(hart.y,6);assert.equal(splashes,0)
 w.water.frozen=()=>false
 advance(10)
 assert(hart.swimming&&splashes>0)
 advance(125)
 assert(Math.hypot(hart.x-x,hart.z-z)>2.1)
 assert.equal(hart.y,4)
})

test('After a lift and landing deer settle back into grazing',()=>{
 const {hart,advance}=setup()
 hart.vy=7
 advance(6,undefined,2)
 assert(hart.air>.1&&hart.y>4)
 advance(96,undefined,2)
 assert.equal(hart.y,4)
 assert(hart.graze>.6)
})

test('Long flights preserve nearby habitats on return and reset clears them',()=>{
 const {p,life,hart,advance,lights}=setup()
 p.x=4086;p.z=3828;advance()
 assert(!life.actors.includes(hart))
 assert(life.actors.every(a=>a.x>=2&&a.x<=4094&&a.z>=2&&a.z<=3838))
 p.x=512;p.z=512;advance()
 assert(life.actors.includes(hart))
 life.reset()
 assert.equal(lights.visible,false)
 advance()
 assert(!life.actors.includes(hart)&&lights.visible)
})
