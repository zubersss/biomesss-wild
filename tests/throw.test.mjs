import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {World} from '../src/world.js'
import {packedRadius,sweepThrow} from '../src/throw.js'
import {createGrains} from '../src/grains.js'

const right={x:1,y:0,z:0},down={x:0,y:-1,z:0}
const none={size:1024,hit:()=>null}
const plain={floor:()=>0,ceiling:()=>Infinity}

test('Trace from the previous position, including a thin crest between frames',()=>{
 const out={}
 const start={x:1,y:2,z:2}
 const hill={...plain,floor:x=>Math.max(0,3-5*Math.abs(x-2))}
 assert.equal(sweepThrow(none,hill,null,start,right,3.2,.5,out),'ground')
 assert.ok(Math.abs(out.x-1.7)<.005)
 assert.equal(sweepThrow(none,hill,null,start,right,.2,.5,out),'')
 assert.equal(sweepThrow(none,plain,null,{...start,x:1023},right,2,.5,out),'exit')
})
test('A tunnel roof blocks a throw from either side and an intervening wall takes priority over a guardian',()=>{
 const out={}
 const cave={floor:(x,z,y)=>y>4?7:0,ceiling:()=>4}
 assert.equal(sweepThrow(none,cave,null,{x:4,y:3,z:4},{x:0,y:1,z:0},2,.2,out),'roof')
 assert.equal(out.y,4)
 assert.equal(sweepThrow(none,cave,null,{x:4,y:8,z:4},down,2,.2,out),'ground')
 assert.equal(out.y,7)
 const target={active:true,position:{x:8,y:3,z:5}},start={x:1,y:3,z:5}
 const wall={size:1024,hit:()=>({distance:1})}
 assert.equal(sweepThrow(wall,plain,target,start,right,10,.9,out),'wall')
 assert.equal(sweepThrow(none,plain,target,start,right,10,.9,out),'guardian')
})
test('Actual tower and waterline are hit before the end of a long step',()=>{
 const w=new World(),out={},surface={...plain,floor:(x,z)=>w.height(x,z)}
 assert.equal(sweepThrow(w,surface,null,{x:514,y:13,z:470},{x:0,y:0,z:-1},5,.7,out),'wall')
 assert.ok(out.z>468&&out.z<470)
 assert.equal(sweepThrow(w,surface,null,{x:565,y:2,z:470},down,4,.75,out),'water')
 assert.equal(out.y,0)
 assert.ok(packedRadius(50,1)>packedRadius(4,.5))
})
test('Gather lifts water from a lake, bursts on impact, and never mines from far above',async()=>{
 const scene=new T.Scene()
 const grains=await createGrains(T,{backend:{}},scene,{biome:'prairie',height:()=>-4},1024)
 const f={x:512,y:150,z:512,mode:'gather',radius:10,strength:1,dx:1,dy:0,dz:0}
 grains.step(1/30,0,f,f)
 assert.equal((await grains.census()).submitted,0)
 f.y=3
 for(let i=0;i<35;i++)grains.step(1/30,i/30,f,f)
 const held=await grains.census()
 assert.ok(held.captured>100)
 const geo=scene.children[0].geometry
 for(let i=0;i<held.submitted;i++)assert.equal(Math.floor(geo.getAttribute('grainMotion').getW(i)),5)
 Object.assign(f,{mode:'throw',impact:'water',strength:0})
 grains.step(1/30,1.2,f,f)
 assert.equal((await grains.census()).captured,0)
 for(let i=0;i<held.captured;i++)assert.ok(geo.getAttribute('grainMotion').getY(i)>0)
 grains.dispose()
})
