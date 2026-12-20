import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import Attributes from 'three/src/renderers/common/Attributes.js'
import {AttributeType} from 'three/src/renderers/common/Constants.js'
import {Structures,lookouts} from '../src/structures.js'
import {createFracture} from '../src/fracture.js'

function flat(){
 const w={size:4096,depth:3840,cols:2049,base:{},height:()=>8,version:0,biome:'prairie',
  water:{level:()=>0,frozen:()=>false}}
 for(const b of lookouts)w.base[b.x/2+b.z/2*w.cols]=8
 w.structures=new Structures(w)
 return w
}

// Exercise Three's actual attribute revision and WebGPU range handling.
// The queue records bytes instead of sending them to a graphics device.
function recorder(scene){
 const renderer=new T.WebGPURenderer({canvas:{width:256,height:256}})
 const backend=renderer.backend,attrs=new Attributes(backend,renderer.info)
 let calls=0,bytes=0
 backend.device={queue:{writeBuffer(target,offset,array,start,count=array.length){
  calls++;bytes+=count*4
  target.set(array.subarray(start,start+count),offset/4)
 }}}
 return ()=>{
  calls=bytes=0
  for(const m of scene.children)if(m.visible&&m.isInstancedMesh){
   for(const attr of [m.instanceMatrix,m.instanceColor,m.geometry.attributes.craftTile]){
    if(!attr)continue
    const slot=backend.get(attr)
    if(!slot.buffer){
     slot.buffer=attr.array.slice()
     attrs.get(attr).version=attr.version
     attr.clearUpdateRanges()
    }else attrs.update(attr,AttributeType.VERTEX)
    const n=m.count*attr.itemSize
    assert.deepEqual(slot.buffer.subarray(0,n),attr.array.subarray(0,n))
   }
  }
  return {calls,bytes}
 }
}

test('A breach publishes all moving pieces while the turning wheels skip intact village blocks',()=>{
 const w=flat(),s=w.structures,scene=new T.Scene(),render=recorder(scene)
 s.attach(T,scene);render()
 const house=s.buildings[2],keep=s.raise(house.x,house.z+11)
 s.step(1/30);render()
 s.slice(keep.x,keep.y+2.05,keep.z,4.48,0,-1)
 for(let i=0;i<180;i++){
  s.step(1/30)
  // Simulate both hidden frames and draws between ticks. Multiple pending
  // spans must not lose old writes, even when the tower comes to rest.
  if(i%8)render()
 }
 assert.equal(s.moving,0);assert(s.strikes>0)
 s.step(1/30)
 const {calls,bytes}=render()
 assert(calls<=2&&bytes>0&&bytes<scene.children[0].instanceMatrix.array.byteLength*.4)
 s.dispose()
})

test('Resting rubble and timber require no uploads, and one moving log cannot dirty the rock batch',()=>{
 const w=flat(),scene=new T.Scene(),r=createFracture(T,scene,w),render=recorder(scene)
 r.blast(600,8,600,15)
 w.breakWood(100,10,100,0,0,0,3,.24,false,0)
 render()
 for(let i=0;i<210;i++){
  r.step(1/30)
  if(i%3)render()
 }
 assert.equal(r.moving,0)
 const storm={mode:'rain',x:600,y:10,z:600,strength:1,radius:50}
 for(let i=0;i<20;i++){
  r.step(1/30,storm)
  assert.deepEqual(render(),{calls:0,bytes:0})
 }
 w.breakWood(102,12,101,1,-2,0,2,.3,true)
 w.breakWood(106,12,101,2,-3,0,2,.3,false)
 r.step(1/30)
 assert.deepEqual(render(),{calls:2,bytes:2*(16+3)*4})
 r.step(1/30)
 assert.deepEqual(render(),{calls:1,bytes:2*16*4})
 const batch=scene.getObjectByName('Split timber'),m=new T.Matrix4()
 const rows=r.save().rows.filter(row=>row.length===25)
 rows.forEach((row,i)=>{
  batch.getMatrixAt(i,m)
  assert.deepEqual(m.elements.slice(12,15),row.slice(0,3).map(Math.fround))
 })
 r.dispose()
})

test('Camera and throw queries match a full scan after collapse and through rotating blades',()=>{
 const s=flat().structures,house=s.buildings[2],keep=s.raise(house.x,house.z+11)
 s.slice(keep.x,keep.y+2.05,keep.z,4.48,0,-1)
 const full=s.hit.bind({parts:s.parts})
 let hits=0
 for(let k=0;k<150;k++){
  s.step(1/30)
  if(k%10)continue
  const rays=[]
  for(const b of s.buildings)for(let i=0;i<6;i++){
   const a=b.blades.length?b.blades[(k+i*5)%b.blades.length]:b.parts[(k+i*7)%b.parts.length]
   const x=Math.sin(k+i),z=Math.cos(k+i)
   rays.push([{x:a.x+14*x,y:a.y+2,z:a.z+14*z},{x:-x,y:-2/14,z:-z},i===4?6.8:270,i%2?.4:0])
  }
  const fast=rays.map(q=>s.hit(...q))
  hits+=fast.filter(Boolean).length
  assert.deepEqual(fast,rays.map(q=>full(...q)))
 }
 assert(hits>500)
})
