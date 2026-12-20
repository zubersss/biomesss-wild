import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createLife} from '../src/life.js'

function valley(){
 const w={size:4096,depth:3840,cols:2049,biome:'prairie',version:0,
  height:()=>4,clearAt:()=>false,water:{level:()=>0,fire:new Map(),frozen:()=>false}}
 const p={x:512,y:4,z:512},life=createLife(T,new T.Scene(),w),idle={mode:'idle'}
 let t=0
 function advance(n,storm=false){
  for(let i=0;i<n;i++)life.step(1/30,t+=1/30,p,idle,storm?0:2,storm?1:0)
 }
 advance(1)
 const herd=life.actors.filter(a=>a.kind==='hart')
 const flock=life.actors.filter(a=>a.kind==='swift')
 return {w,p,herd,flock,life,advance}
}

test('Thunder travels before deer turn to listen. A ridge damps the cue and grazing resumes',()=>{
 const {w,herd,advance}=valley(),deer=herd[0]
 advance(270)
 assert(deer.graze>.9)
 const x=deer.x+68,z=deer.z
 w.flash(x,4,z)
 advance(6) // 0.2 seconds, before the 68 m / 343 m/s + 49 ms arrival.
 assert.equal(deer.attention,0)
 assert(deer.graze>.9)
 advance(17)
 const clear=deer.attention
 assert(clear>.65&&deer.gaze>.4&&deer.graze<.4)
 assert.equal(deer.panic,0)
 assert.equal(deer.y,4)
 advance(60)
 assert(deer.attention===0&&deer.graze>.9)
 w.height=u=>Math.abs(u-x+34)<2?12:4
 w.flash(x,4,z)
 advance(23)
 assert(Math.abs(deer.attention/clear-.48)<.01)
})

test('Only substantial nearby impacts interrupt grazing, and attraction overrides the cue',()=>{
 const {w,herd,advance}=valley(),deer=herd[0]
 advance(150)
 w.disturb(deer.x-21,deer.z,12,.2)
 advance(21)
 assert.equal(deer.attention,0)
 w.disturb(deer.x-21,deer.z,12,1)
 advance(21)
 assert(deer.attention>.6&&deer.gaze<-.4)
 assert(!deer.panic&&deer.y===4)
 w.attract(deer.x+6,deer.z,10,4)
 advance(1)
 assert(deer.curious>0&&!deer.attention&&!deer.signal)
})

test('A second strike does not erase the first unsafe clearing and the flock returns after recovery',()=>{
 const {w,flock,advance}=valley(),bird=flock[0]
 advance(410)
 assert(bird.roost&&bird.fold>.9)
 // Just outside the blast, but too close to stay on the ground.
 w.flash(bird.x+11,4,bird.z)
 w.flash(788,4,788)
 assert(!bird.panic&&bird.roost)
 advance(14)
 assert(!bird.roost&&bird.vy>0)
 advance(320)
 assert(bird.roost&&bird.fold>.9)
})

test('Loss of an upwind stand moves the herd to new cover and the sheltered swifts take flight',()=>{
 const {w,herd,flock,advance}=valley()
 let probes=0
 w.canopyAt=x=>{probes++;return x>508&&x<517?11:-Infinity}
 advance(360,true)
 assert(herd.slice(0,5).every(a=>a.sheltering&&a.x<525))
 const resting=flock.filter(a=>a.windbreak&&a.roost&&a.fold>.9)
 assert(resting.length>1)
 assert(probes<360*9,'A sheltered flock should reuse its previous search')
 w.canopyAt=x=>x>521&&x<527?11:-Infinity
 advance(14,true)
 assert(resting.every(a=>!a.roost))
 advance(176,true)
 assert(herd.slice(0,5).every(a=>a.sheltering&&a.x>525))
 const calf=herd[4]
 assert(Math.hypot(calf.x-calf.dam.x,calf.z-calf.dam.z)<3)
 advance(100)
 assert(herd.every(a=>!a.sheltering))
})
