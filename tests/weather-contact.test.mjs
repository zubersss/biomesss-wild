import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {suspended} from '../src/dust.js'
import {columnFlux,waterColumn} from '../src/water-column.js'
import {createRipples} from '../src/ripples.js'
import {runoff,watershed} from '../src/watershed.js'

test('Suspended fines settle by material, with faster removal in rain',()=>{
 for(const kind of ['dunes','prairie','snow','jungle']){
  let dry=1,wet=1
  for(let i=0;i<=150;i++){
   const t=i/30,a=suspended(t,kind,0),b=suspended(t,kind,1)
   assert.ok(a>=0&&b>=0&&a<=dry&&b<=wet&&b<=a)
   dry=a;wet=b
  }
  assert.equal(dry+wet,0)
 }
 assert.ok(suspended(2,'prairie',0)>suspended(2,'snow',0))
 assert.ok(suspended(2,'snow',0)>suspended(2,'dunes',0))
})

test('Photon response remains finite and deeper beds lose red first',()=>{
 const v=new Float64Array(9)
 for(const name of ['prairie','snow','jungle','dunes']){
  const model=waterColumn(T,uniform,name),slot=model.near.value
  for(let i=0;i<=101;i++){
   const u=i/100
   assert.equal(columnFlux(name,u,v),v)
   assert.ok(v.every(x=>x>0&&x<1))
   assert.ok(v[6]<v[3]&&v[3]<v[0]&&v[6]<v[7])
   model.update(u,1-u*.9,{r:1,g:.82,b:.6},u*.8)
   assert.equal(model.near.value,slot)
   for(const c of [model.near,model.mid,model.deep])assert.ok(c.value.toArray().every(x=>x>0&&x<1))
  }
 }
})

test('A travelling wave slows on a shelf, spreads, then stops over drained ground',()=>{
 let deep=5
 const lake=createRipples({height:()=>-deep,water:{level:()=>0,frozen:()=>false,current(x,z,out){out.x=1;out.z=0}}})
 const front=lake.slots[0],rim=front.crest.value
 assert.ok(lake.impact(20,5,1,2))
 const width=front.shape.value.x
 assert.equal(lake.impact(20,5,.8,2),undefined)
 lake.step(.4);assert.ok(front.shape.value.x<width)
 const before=rim.z
 deep=.05;lake.step(.1)
 assert.ok(rim.z>before&&rim.z-before<=Math.sqrt(.05*9.81)*.1+1e-12)
 deep=0;lake.step(.05);assert.equal(rim.w,0)
})

test('Prewarming uses one degenerate triangle and preserves real flood data',()=>{
 const cols=19,w={cols,rows:cols,size:36,depth:36,height:()=>5,version:0,heights:new Float32Array(cols*cols).fill(5)}
 const h=w.water=watershed(w),scene=new T.Scene(),m=new T.MeshBasicMaterial()
 const update=runoff(T,scene,w,m),mesh=scene.children[0]
 update(true)
 assert.equal(mesh.geometry.drawRange.count,3)
 assert.deepEqual([...mesh.geometry.index.array.slice(0,3)],[0,0,0])
 update();assert.equal(mesh.visible,false)
 assert.equal(h.wet.size,0)
 h.rain(12,12,2,.5);update()
 const s=new T.Scene(),withSave=runoff(T,s,w,m)
 withSave(true)
 assert.equal(s.children[0].geometry.drawRange.count,mesh.geometry.drawRange.count)
 assert.ok(mesh.geometry.drawRange.count>3)
 withSave();assert.equal(s.children[0].visible,true)
 mesh.geometry.dispose();s.children[0].geometry.dispose();m.dispose()
})
