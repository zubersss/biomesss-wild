import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three/webgpu'
import {createProjection} from '../src/camera.js'
import {Structures} from '../src/structures.js'

function setup(){
 const g={
  world:{size:4096,depth:3840,water:{level:()=>0},hit:()=>null},
  strata:{floor:()=>0,ceiling:()=>Infinity},
  p:{x:100,z:100,y:0,pitch:0,yaw:0},
  camera:new PerspectiveCamera(58,2,.13,2100),
  guardian:{active:false},aim:new Vector3(),time:0,shake:0
 }
 const hero={mesh:{}},dir=new Vector3()
 const project=createProjection(g,dir,hero)
 return Object.assign(g,{hero,dir,project})
}
test('Backing into masonry retracts the camera without targeting a wall behind the hero',()=>{
 const g=setup()
 const parts=[{x:100,y:2,z:101,w:5,h:5,d:.4,state:0,qx:0,qy:0,qz:0,qw:1}]
 g.world.hit=Structures.prototype.hit.bind({parts})
 g.project()
 const cam=g.camera.position
 assert.ok(cam.z>100&&cam.z<100.7)
 assert.equal(g.hero.mesh.visible,false)
 assert.equal(g.aim.z,1) // unobstructed sight out to the map boundary
 // Facing the other way, a target less than a metre away still registers.
 g.p.yaw=Math.PI;g.time+=1/30;g.project()
 assert.ok(Math.abs(g.aim.z-100.8)<.001)
 assert.ok(cam.z>95.28&&cam.z<99)
 assert.equal(g.hero.mesh.visible,true)
 g.time+=1;g.project()
 assert.ok(Math.abs(cam.z-95.28)<.001)
})
test('An intervening crest shortens the arm even when the full camera endpoint is clear',()=>{
 const g=setup()
 g.strata.floor=(_x,z)=>Math.max(0,4-4*Math.abs(z-102))
 g.project()
 assert.ok(g.camera.position.z<101.5)
 assert.equal(g.aim.z,1)
 g.strata.floor=()=>0
 g.world.water.level=()=>1.5
 g.p.pitch=.72;g.time+=1;g.project()
 assert.ok(g.camera.position.y>1.5)
 assert.ok(g.aim.clone().sub(g.camera.position).normalize().distanceTo(g.dir)<1e-7)
})
test('A tunnel limits camera swing and stops the upward spell ray at its underside',()=>{
 const g=setup()
 Object.assign(g.strata,{count:1,ceiling:()=>3,floor:(_x,_z,y)=>y>3?4:0})
 g.p.pitch=-.65;g.project()
 assert.ok(g.camera.position.y<3)
 assert.ok(Math.abs(g.aim.y)<.005)
 g.p.pitch=.65;g.time+=1;g.project()
 assert.ok(Math.abs(g.aim.y-3)<.005)
 g.p.y=4;g.p.pitch=-.65;g.time+=1;g.project()
 assert.ok(g.camera.position.y>6)
 assert.ok(Math.abs(g.aim.y-4)<.005)
})
test('A guardian can be targeted unless another surface is closer',()=>{
 const g=setup()
 Object.assign(g.guardian,{active:true,position:new Vector3(100,2.2,80)})
 g.project()
 assert.equal(g.aim.z,84)
 g.strata.floor=(_x,z)=>z<90?5:0
 g.project()
 assert.ok(Math.abs(g.aim.z-90)<.005)
})
