import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {createTrees} from '../src/trees.js'

function stand(t,biome,branchCrown){
 const scene=new T.Scene()
 scene.userData.branchCrown=branchCrown
 const w={biome,size:1024,depth:1024,cols:513,rows:513,height:()=>5,clearAt:()=>false,version:0}
 const grove=createTrees(T,scene,w,uniform(0),()=>{})
 t.after(()=>grove.dispose())
 grove.step(1/30,1,{x:512,y:83,z:512},{mode:'idle'})
 return ['branch tips','crowns','distant','skyline'].map(k=>scene.getObjectByName('Groves · '+k))
}

test('Branch silhouettes preserve stand transforms, near meshes and the four existing levels',t=>{
 for(const biome of ['prairie','jungle','dunes','snow']){
  const before=stand(t,biome,false),after=stand(t,biome,true)
  for(let i=0;i<4;i++){
   const a=before[i],b=after[i]
   assert.equal(a.count,b.count)
   assert.deepEqual(a.instanceMatrix.array,b.instanceMatrix.array)
   const g=b.geometry
   assert(g.index.count<=a.geometry.index.count+9)
   assert(g.index.array.every(x=>x<g.attributes.position.count))
   assert(g.attributes.position.array.every(Number.isFinite))
   if(i<2||biome==='snow'){
    assert.deepEqual(g.attributes.position.array,a.geometry.attributes.position.array)
    assert.deepEqual(g.attributes.color.array,a.geometry.attributes.color.array)
   }
  }
  if(biome!=='snow'){
   assert.notDeepEqual(before[2].geometry.attributes.position.array,after[2].geometry.attributes.position.array)
   assert.equal(after[3].geometry.index.count,36)
  }
 }
})

test('Distant leaf clusters have solid centres, broken outlines and a solid bark texel',t=>{
 const mesh=stand(t,'prairie',true)[2],map=mesh.material.map
 assert(map.generateMipmaps&&map.minFilter===T.LinearMipmapLinearFilter)
 const {width:n,data}=map.image
 assert(n<=128)
 const alpha=(x,y)=>data[4*(y*n+x)+3]
 assert.equal(alpha(n/16,n/16),255)
 assert.equal(alpha(n/2,n/2),255)
 let holes=0,lit=0
 for(let i=0;i<128;i++){
  const a=i*Math.PI/64
  if(alpha(Math.floor(n*(.5+.46*Math.cos(a))),Math.floor(n*(.5+.46*Math.sin(a)))))lit++
  else holes++
 }
 assert(lit>10&&holes>10)
 assert.equal(mesh.geometry.attributes.uv.count,mesh.geometry.attributes.position.count)
})
