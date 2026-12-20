import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createMeadow} from '../src/meadow.js'

function prairie(t){
 const scene=new T.Scene(),p={x:512,y:5,z:512}
 const w={biome:'prairie',size:1024,depth:1024,cols:513,rows:513,version:0,changed:new Set(),
  clearAt:()=>false,height:()=>5}
 const meadow=createMeadow(T,scene,w)
 t.after(()=>meadow.dispose())
 const rings=scene.children.filter(o=>o.name.startsWith('Tall grass '))
 const camera=new T.PerspectiveCamera(58,823/384,.13,2100)
 let time=0
 const step=view=>meadow.step(1/30,time+=1/30,p,{mode:'idle'},view)
 return {rings,camera,p,step}
}

test('Prairie sites fill the two inner tiers within the existing budget and retire on the climb',t=>{
 const {rings,camera,p,step}=prairie(t)
 assert.equal(rings.length,3)
 step()
 for(const [i,side] of [16,60].entries()){
  const {geometry:g}=rings[i],r=g.attributes.plantRoot
  let tufts=0
  for(let j=0;j<g.instanceCount;j++){
   if(Math.abs(r.getX(j)-p.x)<side/2&&Math.abs(r.getZ(j)-p.z)<side/2)tufts++
  }
  const density=tufts*g.userData.blades/(side*side)
  assert(density>[180,11][i],'not enough individual tips in tier '+i)
 }
 for(const [h,pitch,budget] of [[2.64,.11,251000],[7,.56,236000],[20,.8,117000],
   [50,1.1,59000],[220,1.54,46000],[300,1.54,0]]){
  p.y=5+h
  camera.position.set(p.x,p.y,p.z)
  camera.rotation.x=-pitch
  step(camera)
  let vertices=0
  for(const {geometry:g,visible} of rings)if(visible)vertices+=g.instanceCount*g.attributes.position.count
  assert(vertices<=budget,'grass vertex budget at '+h+' m')
  if(h!==300)assert(vertices>0)
 }
})

test('A small camera turn and translation keep a conservative margin for bent stems',t=>{
 const {rings,camera,p,step}=prairie(t)
 step()
 const sites=rings.map(({geometry:g})=>g.attributes.plantRoot.array.slice())
 camera.position.set(p.x,7.64,p.z)
 camera.rotation.set(-.11,.13,0,'YXZ')
 step(camera)
 const previous=rings.map(o=>o.geometry.attributes.plantRoot.version)
 camera.position.x+=.69
 camera.rotation.y-=.079
 step(camera)
 assert.deepEqual(rings.map(o=>o.geometry.attributes.plantRoot.version),previous)
 camera.updateMatrixWorld()
 const view=new T.Frustum().setFromProjectionMatrix(
   new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
 const sphere=new T.Sphere()
 for(let i=0;i<3;i++){
  const g=rings[i].geometry,r=g.attributes.plantRoot
  const kept=new Set()
  for(let k=0;k<g.instanceCount;k++)kept.add(r.getX(k)*2**24+r.getZ(k))
  const full=sites[i]
  let visible=0
  for(let j=0;j<full.length;j+=4){
   sphere.center.fromArray(full,j)
   const d=sphere.center.distanceTo(camera.position)
   // At these distances the tuft is fully grown for every random angle.
   if(d<[0,10,44][i]||d>[8,36,185][i])continue
   sphere.radius=full[j+3]*[1.46,2.20,5.11][i]
   if(!view.intersectsSphere(sphere))continue
   assert(kept.has(full[j]*2**24+full[j+2]),'visible stem rejected in tier '+i)
   visible++
  }
  assert(visible>0)
 }
})
