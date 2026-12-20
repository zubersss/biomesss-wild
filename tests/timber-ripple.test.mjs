import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {Fn,positionWorld,cameraPosition,float} from 'three/tsl'
import {Structures,lookouts} from '../src/structures.js'
import {createFracture} from '../src/fracture.js'
import {createRipples} from '../src/ripples.js'

function close(a,b){assert(Math.abs(a-b)<1e-8,`${a} differs from ${b}`)}
function lake(){
 const waves=[],impulses=[],spray=[]
 const w={size:4096,depth:3840,cols:2049,base:{},height:()=>-6,version:0,
  water:{level:()=>0,frozen:()=>false,current(x,z,v){v.x=1;v.z=2},splash(...args){impulses.push(args)}}}
 for(const b of lookouts)w.base[b.x/2+b.z/2*w.cols]=4
 const s=w.structures=new Structures(w),ripples=createRipples(w)
 w.ripple=(x,z,u,r,span)=>{
  if(ripples.impact(x,z,u,r,span))waves.push({...span})
 }
 w.debrisParticles=(...args)=>spray.push(args)
 return {w,s,ripples,waves,impulses,spray}
}

test('A falling split log snapshots its axis and relative speed while the physical impulse retains world velocity',()=>{
 for(const yaw of [0,Math.PI*.27,Math.PI*.5]){
  const {w,s,ripples,waves,impulses,spray}=lake()
  const rocks=createFracture(T,new T.Scene(),w)
  w.breakWood(100,.04,100,4,-9,-1,3.2,.24,false,yaw)
  rocks.step(1/60)
  s.step(1/30)
  assert.equal(waves.length,1)
  assert.equal(spray.length,1)
  assert.equal(impulses.length,1)
  const body=waves[0],packet=ripples.slots[0]
  assert(body.timber&&body.span>1.3&&body.span<=1.36)
  close(body.axisX,Math.cos(yaw));close(body.axisZ,Math.sin(yaw))
  close(body.vx,3);close(body.vz,-3)
  close(impulses[0][4],4);close(impulses[0][5],-1)
  close(packet.axis.value.z,body.span)
  assert(Math.sqrt(packet.shape.value.y)>packet.crest.value.z+body.span)
  // The next batch can reuse its footprint immediately.
  s.footprint.span=0
  close(packet.axis.value.z,body.span)
  rocks.dispose()
 }
})

test('The strongest impact owns the span, a vertical post and a stone each launch a round wave',()=>{
 function shape(patch){
  const {s,waves,impulses}=lake()
  const beam={x:100,z:100,y:-.04,vx:1,vy:-12,vz:2,spin:0,radius:.4,mass:1,
   qx:0,qy:0,qz:0,qw:1,w:4,h:.2,d:.3,color:0x63412e}
  for(let i=0;i<80;i++)s.submerge(i===32?{...beam,...patch}:{...beam,vy:-5},.08,1/60,.1)
  s.step(1/30)
  assert.equal(waves.length,1);assert.equal(impulses.length,1)
  return waves[0]
 }
 const beam=shape({qy:Math.SQRT1_2,qw:Math.SQRT1_2})
 close(beam.axisX,0);close(beam.axisZ,-1);close(beam.span,1.85)
 const post=shape({h:4,w:.3})
 assert(post.timber);close(post.span,0)
 const stone=shape({color:0x777777})
 assert(!stone.timber);close(stone.span,0)
})

test('Broadside entry travels further than end-on entry, then both advect with the current',()=>{
 function measure(hz,vx,vz){
  const {ripples}=lake(),packet=ripples.slots[0]
  ripples.impact(100,100,.8,2,{timber:true,axisX:1,axisZ:0,span:1.5,vx,vz})
  for(let i=0;i<hz;i++)ripples.step(1/hz)
  const {x,y}=packet.crest.value
  ripples.step(.2)
  close(packet.crest.value.x-x,.2);close(packet.crest.value.y-y,.4)
  return Math.hypot(x-101,y-102)
 }
 const across=measure(15,0,8),along=measure(15,8,0)
 assert(across>along&&along>0)
 close(measure(144,0,8),across);close(measure(30,0,0),0)
})

test('Player rings stay circular after reuse, and weak arrivals do not restart or turn a timber wave',()=>{
 const r=createRipples(),slot=r.slots[0]
 r.impact(100,100,1,3,{timber:true,axisX:0,axisZ:1,span:2,vx:4,vz:0})
 r.step(.05)
 const travel=slot.travel
 for(let i=0;i<100;i++)r.impact(100,100,.02,1)
 assert.equal(slot.travel,travel);close(slot.axis.value.z,2)
 assert.equal(r.slots.length,4);assert.equal(r.slots.filter(s=>s.strength).length,1)
 r.step(20)
 r.impact(50,60,.9,1.2)
 r.step(.2)
 assert.deepEqual(slot.axis.value.toArray(),[0,0,0])
 close(slot.crest.value.x,50);close(slot.crest.value.y,60)
})

// Build the same four ripple expressions as the lake material, without
// opening a browser or simulating a graphics device.
test('Both Three shader builders emit bounded line contacts for all four existing wave slots',()=>{
 for(const gl of [false,true]){
  const scene=new T.Scene(),renderer=new T.WebGPURenderer({canvas:{width:256,height:256},forceWebGL:gl})
  renderer._bindings={getSharedBindGroup:x=>x}
  const r=createRipples(),m=new T.MeshBasicNodeMaterial()
  m.colorNode=Fn(()=>r.surface(positionWorld,cameraPosition,float(0)))()
  const mesh=new T.Mesh(new T.PlaneGeometry(),m)
  scene.add(mesh)
  const b=renderer.backend.createNodeBuilder(mesh,renderer)
  b.scene=scene;b.camera=new T.PerspectiveCamera();b.build()
  assert.equal(b.fragmentShader.match(/clamp\(\s*dot\(/g)?.length,4)
  mesh.geometry.dispose();m.dispose()
 }
})
