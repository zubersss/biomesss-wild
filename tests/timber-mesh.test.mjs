import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createFracture} from '../src/fracture.js'

test('Split trunks have closed outward bark and splintered end grain in one bounded instance mesh',()=>{
 const w={biome:'prairie'},scene=new T.Scene(),rocks=createFracture(T,scene,w)
 w.breakWood(100,5,100,0,0,0,3.8,.33,false,.34)
 w.breakWood(101,6,105,0,0,0,2,.18,true,1.9)
 const mesh=scene.getObjectByName('Split timber')
 assert(mesh.isInstancedMesh&&mesh.count===2)
 assert.equal(scene.children.filter(m=>m.visible).length,1)
 const {position,normal,color}=mesh.geometry.attributes
 const vertex=i=>new T.Vector3().fromBufferAttribute(position,i)
 assert(position.count/3<=220&&position.count===color.count&&normal.count===position.count)
 let volume=0,outer=0,pale=0,light=0,dark=0
 const edges=new Set()
 for(let i=0;i<position.count;i+=3){
  const a=vertex(i),b=vertex(i+1),c=vertex(i+2)
  const face=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a))
  assert(face.lengthSq()>1e-6)
  volume+=face.dot(a)/6
  for(let j=0;j<3;j++){
   const k=i+j,v=vertex(k),next=vertex(i+(j+1)%3)
   const edge=v.toArray()+'|'+next.toArray()
   assert(!edges.has(edge))
   edges.add(edge)
   const n=new T.Vector3().fromBufferAttribute(normal,k)
   assert(Math.abs(n.length()-1)<1e-5&&n.dot(face)>0)
   const radius=Math.hypot(v.x,v.z)
   assert(Math.abs(v.y)<=1&&radius<1.23)
   if(radius>1)outer++
   if(Math.abs(v.y)>.75&&color.getX(k)>.76)pale++
   if(Math.abs(v.y)<.5&&radius<1){
    if(color.getX(k)>.4)light++
    if(color.getX(k)<.16)dark++
   }
  }
 }
 for(const edge of edges){
  const [a,b]=edge.split('|')
  assert(edges.has(b+'|'+a))
 }
 assert(volume>4&&volume<=2*Math.PI)
 assert(outer<position.count*.08&&pale>12&&light>12&&dark>12)
 const bark=new T.Color(),char=new T.Color()
 mesh.getColorAt(0,bark);mesh.getColorAt(1,char)
 assert(char.r<bark.r*.25&&char.g<bark.g*.35)
 const state=rocks.save()
 rocks.restore(null);rocks.restore(state)
 const restored=new T.Color()
 mesh.getColorAt(1,restored)
 assert(restored.equals(char))
 rocks.dispose()
})
