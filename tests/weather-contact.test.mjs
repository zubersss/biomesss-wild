import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {suspended,createDust} from '../src/dust.js'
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

test('Impact strength interpolates the 384³ low-wind mass samples, including the four second tail',()=>{
 for(const [biome,wet,light,hard] of [
  ['prairie',0,.497,.4397],['dunes',0,.205,.1566],['snow',0,.3485,.3293],['jungle',1,.0586,.0437]
 ]){
  assert.ok(Math.abs(suspended(2,biome,wet,.42)-light)<1e-9)
  assert.ok(Math.abs(suspended(2,biome,wet,1)-hard)<1e-9)
  assert.ok(Math.abs(suspended(2,biome,wet,.71)-(light+hard)*.5)<1e-9)
 }
 assert.ok(Math.abs(suspended(4,'prairie',0,.42)-.2469)<1e-9)
 assert.ok(Math.abs(suspended(4,'dunes',0,1)-.0526)<1e-9)
})

function plume(){
 const w={biome:'prairie',height:()=>0},camera=new T.PerspectiveCamera(),scene=new T.Scene()
 const prev=globalThis.document
 let step
 try{
  globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})}
  step=createDust(T,scene,w)
 }finally{
  if(prev===undefined)delete globalThis.document
  else globalThis.document=prev
 }
 const mesh=scene.children[0],a=mesh.instanceMatrix.array
 const field={mode:'idle',strength:1,x:50,y:3,z:50,radius:10,dx:-1,dy:0,dz:0}
 w.dust(50,3,50,1)
 return {mesh,w,field,advance(mode,n,hz=30){
  field.mode=mode
  for(let i=0;i<n;i++)step(1/hz,camera,field)
  return [a[12],a[13],a[14]]
 }}
}

test('Gather redirects a plume once on a lateral throw, then its velocity relaxes towards the wind',()=>{
 const toss=plume(),soft=plume()
 toss.advance('gather',18);soft.advance('gather',18)
 const [x]=toss.advance('throw',10),[drift]=soft.advance('drift',10)
 assert.ok(x<drift-7)
 const [a]=toss.advance('throw',30),[b]=toss.advance('throw',30)
 assert.ok(a<x&&b-a>a-x&&a>22)
 assert.ok(soft.advance('idle',60)[0]>drift)
})

test('Motion is stable across frame sizes, clears at prewarm, and respects the terrain',()=>{
 const low=plume(),high=plume()
 const a=low.advance('idle',40,20),b=high.advance('idle',120,60)
 assert.ok(a.every((v,j)=>Math.abs(v-b[j])<.07))
 low.w.height=()=>7
 assert.ok(low.advance('crush',5)[1]>=7.13)
 low.advance('idle',1,.1)
 assert.equal(low.mesh.count,0);assert.equal(low.mesh.visible,false)
})

test('Whirl carries dust from positive X towards positive Z and up with the grains',()=>{
 const vortex=plume(),idle=plume()
 vortex.field.x-=4
 const [,height,z]=vortex.advance('whirl',7),[,rest,still]=idle.advance('idle',7)
 assert.ok(z>still+1&&height>rest)
 const [,apex]=idle.advance('idle',30)
 assert.ok(idle.advance('idle',75)[1]<apex)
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
