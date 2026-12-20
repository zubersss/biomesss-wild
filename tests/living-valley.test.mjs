import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {createLife} from '../src/life.js'
import {createHero} from '../src/hero.js'
import {createTrees} from '../src/trees.js'
import {createRoots} from '../src/meadow.js'

function valley(){
 return {biome:'prairie',cols:513,rows:513,size:1024,depth:1024,version:0,
  clearAt:()=>false,height:()=>5,water:{level:()=>0,frozen:()=>false}}
}

function groveFixture(){
 const w=valley(),scene=new T.Scene(),chips=[],logs=[]
 w.treeParticles=(...args)=>chips.push(args)
 w.breakWood=(...args)=>logs.push(args)
 const grove=createTrees(T,scene,w,uniform(0),()=>{})
 const p={x:501,y:5,z:503},batch=scene.children[0]
 let t=0
 function step(n,mode='idle',strength=1){
  for(let i=0;i<n;i++)grove.step(1/30,t+=1/30,p,{...p,mode,strength,radius:1})
 }
 function index(){
  for(let i=0;i<batch.count;i++){
   const m=new T.Matrix4()
   batch.getMatrixAt(i,m)
   if(m.elements[12]===501&&m.elements[14]===503)return i
  }
  return -1
 }
 step(1)
 assert.ok(index()>=0)
 return {w,p,step,grove,logs,chips,index,batch}
}
test('Frost shields a stem and a tree, heat consumes the ice, water extinguishes the embers',()=>{
 const {w,p,step,grove,index,batch}=groveFixture()
 const roots=createRoots(T,w)
 roots.brush(501,503,3,1,'ice')
 roots.brush(501,503,3,1,'push',1,0)
 assert.deepEqual(roots.save(),[])
 roots.brush(501,503,3,1,'fire')
 assert(roots.frozenAt(501,503))
 assert.deepEqual(roots.save(),[])
 const cold=roots.cold()
 roots.restore();assert(!roots.frozenAt(501,503))
 roots.restore([],cold);assert(roots.frozenAt(501,503))
 for(let i=0;i<11;i++)roots.brush(501,503,3,1,'fire')
 assert(!roots.frozenAt(501,503))
 assert(roots.save().length>0)
 roots.map.dispose()
 step(3,'ice')
 const saved=grove.save()
 assert(saved.state.length)
 assert.equal(batch.geometry.attributes.coating.getX(index()),1)
 grove.scorch(p.x,p.y,p.z,1,.1)
 assert.deepEqual(grove.save().damage,[])
 grove.restore(saved)
 assert.deepEqual(grove.save(),saved)
 step(29,'fire')
 assert(grove.save().damage.length>0)
 assert(batch.geometry.attributes.coating.getX(index())<0)
 grove.nourish(p.x,p.z,3)
 step(120)
 assert.ok(index()>=0)
 assert.equal(batch.geometry.attributes.coating.getX(index()),0)
 grove.dispose()
})

test('Sever hinges the crown in the aimed direction, then releases a pair of aligned logs',()=>{
 const {w,grove,step,p,logs,index,batch}=groveFixture()
 const crown=w.canopyAt(p.x,p.z)
 assert(crown>p.y+4)
 grove.damage(p.x,p.y,p.z,1,1,'cut',0,1)
 step(12)
 const i=index(),matrix=new T.Matrix4()
 assert(i>=0);batch.getMatrixAt(i,matrix)
 assert.ok(matrix.elements[6]>.05)
 assert.equal(logs.length,0)
 const saved=grove.save()
 grove.restore(saved)
 step(70)
 assert.equal(logs.length,2)
 assert.ok(logs.every(r=>r[2]>p.z&&r[9]===Math.PI*.5&&!r[8]))
 assert.equal(index(),-1)
 grove.bloom(p.x,p.z,3)
 step(1);assert(index()>=0)
 assert.equal(w.canopyAt(p.x,p.z),crown)
 assert.deepEqual(grove.save().damage,[])
 grove.dispose()
 assert.equal(w.canopyAt,undefined)
})

test('Frozen timber fractures on a smaller blast, burning wood chars before collapse',()=>{
 const {grove,p,step,logs,index,chips}=groveFixture()
 step(2,'ice')
 grove.damage(p.x,p.y,p.z,1,.45,'blast')
 assert.equal(logs.length,2)
 assert(chips.some(a=>a[3]==='ice'&&a[4]>300))
 step(1)
 assert.equal(index(),-1)
 grove.bloom(p.x,p.z,3);step(1)
 step(112,'fire')
 assert(logs.some(row=>row[8]))
 assert(chips.some(row=>row[3]==='fire'))
 assert(chips.some(row=>row[3]==='ash'))
 assert.equal(index(),-1)
 grove.dispose()
})

test('Swimmers seek open water, turn and leap, then seek cover from frost or blasts',()=>{
 const w=valley(),scene=new T.Scene(),p={x:512,y:4,z:512}
 const life=createLife(T,scene,w)
 let t=0,ripples=0
 w.ripple=()=>ripples++
 function step(n){
  for(let i=0;i<n;i++)life.step(1/30,t+=1/30,p,{mode:'idle'},0)
 }
 step(1)
 assert(!life.fish.some(a=>a.active))
 w.height=()=>-5;w.version++
 step(1)
 assert.equal(life.fish.filter(a=>a.active).length,12)
 const a=life.fish[0]
 assert.equal(a.rig.tail.parent,a.rig.spine)
 assert.equal(a.rig.spine.parent,a.rig.root)
 const before=a.rig.tail.rotation.y
 step(29)
 assert(a.leaping&&a.y>0)
 assert.notEqual(a.rig.tail.rotation.y,before)
 step(19)
 assert(!a.leaping&&a.y<0&&ripples>=2)
 w.attract(a.x,a.z,14)
 assert(a.curious>0)
 w.disturb(a.x,a.z,7,1)
 assert(!a.curious&&a.panic>0)
 w.water.frozen=()=>true
 step(150)
 assert(life.fish.every(b=>!b.leaping&&b.y<-.41))
 w.height=()=>4;w.version++
 step(1);assert(life.fish.every(b=>!b.active))
})

test('The five travelling arts each have a distinct two-hand windup',()=>{
 const poses=new Set(),p={x:0,y:0,z:0,vx:0,vy:0,vz:0,yaw:0,pitch:0}
 for(const id of ['fault','vent','swarm','slip','bridge']){
  const scene=new T.Scene(),hero=createHero(T,scene)
  const wrists=hero.mesh.skeleton.bones.filter(b=>b.name==='glove')
  for(let i=0;i<32;i++)hero.step(1/30,i/30,p,true,'#eee788',id)
  const [left,right]=wrists.map(o=>o.getWorldPosition(new T.Vector3()))
  poses.add([left.y,right.y].map(x=>x.toFixed(2)).join(','))
  if(id==='swarm')assert(left.distanceTo(right)<.5)
  if(id==='fault')assert(left.y>1.7&&right.y>1.7)
  for(let i=0;i<28;i++)hero.step(1/30,1+i/30,p,false,'#eee788',id)
  assert(wrists.every(b=>b.getWorldPosition(new T.Vector3()).y<1))
  hero.dispose()
 }
 assert.equal(poses.size,5)
})

test('Soft grove shadows turn with the sun, cull with the camera and vanish with the tree',()=>{
 const w=valley(),scene=new T.Scene(),sun=scene.userData.sun=new T.DirectionalLight()
 const grove=createTrees(T,scene,w,uniform(0),()=>{})
 const p={x:501,z:503,y:245},field={mode:'idle'}
 const shade=scene.getObjectByName('Grove contact'),mesh=shade.geometry
 // Include the exact 2 m edge fans where full-detail terrain meets the
 // coarse level. A concavity and a ridge catch detached planar decals.
 let step=2
 w.groundStep=(x,z)=>x===384&&z===384?step:8
 w.height=(x,z)=>5+1.7*Math.sin(x*.34)+Math.sin(z*.22)
 w.version++
 sun.position.set(-4,4,-9)
 const frustum=new T.Frustum()
 frustum.planes[0].setComponents(1,0,0,-433)
 frustum.planes[1].setComponents(-1,0,0,588)
 frustum.planes[2].setComponents(0,0,1,-446)
 frustum.planes[3].setComponents(0,0,-1,574)
 const view={changed:true,frustum}
 grove.step(.033,0,p,field,view)
 const count=mesh.instanceCount
 assert(count>0&&count<=mesh.attributes.stamp.count&&shade.userData.noMirror)
 assert(shade.userData.axes.z>0)
 for(const a of [mesh.attributes.triA,mesh.attributes.triB,mesh.attributes.triC]){
  for(let i=0;i<count;i++){
   assert(Math.abs(a.getY(i)-w.height(a.getX(i),a.getZ(i)))<1e-5)
  }
 }
 // A cell level can change independently of view rotation, including
 // on the frame the caster climbs through an altitude boundary.
 step=8;view.changed=false
 grove.step(.033,.016,p,field,view)
 assert(mesh.instanceCount<count)
 step=2;view.changed=true
 sun.position.x=4
 grove.step(.033,.033,p,field,view)
 assert(shade.userData.axes.z<0)
 const flipped=mesh.instanceCount
 grove.damage(501,5,503,4,1,'blast')
 grove.step(.033,.066,p,field,view)
 assert(mesh.instanceCount<flipped)
 frustum.planes[0].setComponents(1,0,0,-5000)
 grove.step(.033,.1,p,field,view)
 assert.equal(mesh.instanceCount,0)
 assert(!shade.visible)
 grove.dispose()
})
