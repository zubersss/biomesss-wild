import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {createTrees} from '../src/trees.js'

function fixture(size=1024){
 const scene=new T.Scene(),p={x:514,y:305,z:498}
 const n=size/2+1
 const world={biome:'prairie',height:()=>5,clearAt:()=>false,version:0,
  size,depth:size,cols:n,rows:n,heights:new Float32Array(n*n).fill(5),
  water:{level:()=>0,wet:new Map(),frozen:()=>false}}
 const grove=createTrees(T,scene,world,uniform(0),()=>{})
 const far=scene.getObjectByName('Groves · distant')
 const camera=new T.PerspectiveCamera(58,823/384,.13,2100)
 const frustum=new T.Frustum()
 function look(yaw=0,pitch=-.8,x=0){
  camera.position.set(p.x+x,p.y+6,p.z+4)
  camera.rotation.set(pitch,yaw,0,'YXZ')
  camera.updateMatrixWorld()
  return frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
 }
 let t=0
 function step(update=true){
  grove.step(1/30,t+=1/30,p,{mode:'idle'},
   {frustum,angles:camera.quaternion,eye:camera.position,changed:update})
 }
 const records=()=>Array.from({length:far.count},(_,i)=>{
  const m=new T.Matrix4()
  far.getMatrixAt(i,m)
  return m
 })
 look()
 return {p,world,scene,far,grove,look,step,records}
}

const key=m=>m.elements[12]+','+m.elements[14]

test('A repack keeps untouched slots clean, while a moving hinge uploads its new pose',t=>{
 const {grove,scene,look,step,records,far}=fixture()
 t.after(()=>grove.dispose())
 function frame(x){
  // Move the camera far enough to trigger a new pack. Keep the full
  // forest inside the frustum so no slots change just from the turn.
  const frustum=look(0,-.8,x)
  for(const plane of frustum.planes)plane.constant=1e6
  step()
 }
 const skyline=scene.getObjectByName('Groves · skyline')
 const versions=()=>[far,skyline].flatMap(m=>[m.instanceMatrix.version,
  m.instanceColor.version,m.geometry.attributes.coating.version])
 frame(0)
 const trees=records(),before=versions()
 frame(7)
 assert.deepEqual(versions(),before)
 assert.deepEqual(records(),trees)
 const [x,y,z]=trees[0].elements.slice(12,15)
 grove.damage(x,y,z,.25,1,'cut',1,0)
 frame(0)
 assert.ok(far.instanceMatrix.version>before[0])
 assert.notDeepEqual(records()[0],trees[0])
})

test('Aerial bin bounds track local edits and recover after skipped terrain revisions',t=>{
 const {world,grove,scene,p,step,records}=fixture(3072)
 t.after(()=>grove.dispose())
 scene.userData.treeCull=false
 step()
 const original=records(),tree=original[0]
 const [x,,z]=tree.elements.slice(12,15)
 const match=()=>records().find(m=>key(m)===key(tree))
 let probes=0,height=-2
 world.height=(u,v)=>{
  probes++
  return Math.abs(u-x)<.1&&Math.abs(v-z)<.1?height:5
 }
 function edit(u,v){
  const revision=world.version++
  world.lastTerrainEdit={x:u,z:v,r:3,revision,version:world.version}
  step()
 }
 edit(x,z)
 assert.equal(match(),undefined)
 assert.ok(probes<original.length/4)
 p.x=p.z=2600
 height=5
 edit(x,z)
 edit(2600,2600)
 p.x=514;p.z=498
 step()
 assert.deepEqual(records(),original)
})

test('The outer canopy reaches across valleys, tapers, and survives the 620 m climb',t=>{
 const {scene,p,grove,look,step}=fixture(3072)
 t.after(()=>grove.dispose())
 const canopy=scene.getObjectByName('Groves · skyline')
 assert.ok(canopy.geometry.index.count/3<=12)
 p.x=p.z=1536
 for(const [height,edge] of [[0,820],[300,1240],[620,1240]]){
  p.y=5+height
  look(.75,-.84)
  step()
  const mat=new T.Matrix4()
  let far=0,small=0
  for(let k=0;k<canopy.count;k++){
   canopy.getMatrixAt(k,mat)
   const e=mat.elements,d=Math.hypot(e[12]-p.x,e[14]-p.z,height)
   assert.ok(d<edge&&e[5]>0)
   if(d>edge-130)far++
   if(e[5]<.3){
    assert.ok(d>edge-290)
    small++
   }
  }
  assert.ok(far>20&&small>20)
  const version=canopy.instanceMatrix.version
  step(false)
  assert.equal(canopy.instanceMatrix.version,version)
 }
})

test('Aerial culling keeps visible crowns across turns and the full between-refresh camera sweep',()=>{
 const {scene,far,grove,step,look,records}=fixture()
 scene.userData.treeCull=false;step()
 const all=records()
 scene.userData.treeCull=true
 for(const yaw of [0,1.3,-2.7]){
  look(yaw);step()
  assert(far.count>0&&far.count<all.length*.7)
  const before=far.instanceMatrix.version
  const batch=new Set(records().map(key))
  for(const turn of [0,.079,-.079]){
   // The meadow retains a cached frustum through a small camera arc.
   const frustum=look(yaw+turn,-.8,.65)
   for(const m of all){
    const sphere=far.geometry.boundingSphere.clone().applyMatrix4(m)
    if(frustum.intersectsSphere(sphere))assert(batch.has(key(m)))
   }
  }
  look(yaw,-.8,1);step()
  assert.equal(far.instanceMatrix.version,before)
 }
 for(const a of [far.instanceMatrix,far.instanceColor,far.geometry.attributes.coating]){
  assert.equal(a.usage,T.StaticDrawUsage)
 }
 grove.dispose()
})

test('High ground and elevated water in the reflection search retain the full stand',()=>{
 const {scene,world,far,grove,step}=fixture()
 scene.userData.treeCull=false;step()
 const full=far.count
 scene.userData.treeCull=true;step()
 assert(far.count<full)
 const k=251*world.cols+267
 world.water.surfaceRevision=1
 world.water.wet.set(k,{depth:1})
 step(false)
 assert(far.count<full)
 world.water.wet.set(k,{depth:195})
 world.water.surfaceRevision++
 step(false)
 assert.equal(far.count,full)
 world.water.wet.clear()
 step(false)
 assert(far.count<full)
 world.height=()=>220
 step(false)
 assert.equal(far.count,full)
 grove.dispose()
})

test('The shadow casters and the off-screen grove stay intact during low flight',()=>{
 const {scene,p,far,grove,look,step}=fixture()
 const near=scene.getObjectByName('Groves · branch tips')
 p.y=14;look()
 scene.userData.treeCull=false;step()
 const full=far.count,casters=near.count
 assert(near.castShadow&&casters>0)
 scene.userData.treeCull=true
 look(Math.PI);step()
 assert.equal(far.count,full)
 assert.equal(near.count,casters)
 grove.dispose()
})

test('Off-camera trees still topple, change pose on re-entry, and break into logs',()=>{
 const {world,scene,far,grove,step,look,records}=fixture()
 scene.userData.treeCull=false;step()
 const all=records()
 scene.userData.treeCull=true;step()
 const batch=new Set(records().map(key))
 const m=all.find(b=>!batch.has(key(b)))
 const [x,y,z]=m.elements.slice(12,15)
 let logs=0
 world.breakWood=()=>logs++
 grove.damage(x,y,z,.25,1,'cut',1,0)
 step(false)
 const dx=x-514,dz=z-502
 look(Math.atan2(-dx,-dz),-Math.atan2(311-y,Math.hypot(dx,dz)))
 step()
 const i=records().findIndex(b=>key(m)===key(b))
 assert(i>=0)
 const moving=far.instanceMatrix.version
 for(let i=0;i<7;i++)step(false)
 assert(far.instanceMatrix.version>moving)
 assert.notDeepEqual(records()[i].elements,m.elements)
 for(let i=0;i<40;i++)step(false)
 assert(logs>=1)
 assert(!records().some(b=>key(b)===key(m)))
 grove.dispose()
})
