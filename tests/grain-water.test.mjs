import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWetPages,hydro,immerse} from '../src/grain-water.js'
import {watershed} from '../src/watershed.js'

test('water page directory follows edits, negative currents, ice-only lake tiles and a dry interval',()=>{
 const w={cols:513,rows:513,size:1024,depth:1024,heights:new Float32Array(513*513).fill(3),height:()=>3}
 const pages=createWetPages(513,513),hyd=watershed(w),stride=65
 const word=(x,z)=>{
  const tile=pages.data[(x>>3)+stride*(z>>3)]
  return tile?pages.data[tile+(x&7)+8*(z&7)]:0
 }
 w.heights[7+513*9]=-1
 hyd.restore([[20*513+18,.442,0,-2.6,1.2],[7+513*9,0,10]])
 assert.equal(pages.pack(hyd),stride**2+128)
 assert.equal(pages.pack(hyd),0)
 const packed=word(18,20)
 assert.equal(packed&32767,442)
 assert.equal(packed<<8>>24,-65)
 assert.equal(packed>>24,30)
 assert.equal(word(7,9),32768)
 assert.equal(word(8,9),0)
 assert.equal(pages.depth,442)
 hyd.restore()
 assert.equal(pages.pack(hyd),0)
 assert.equal(pages.depth,0)
 hyd.restore([[8*513+8,.07,0]])
 assert.equal(pages.pack(hyd),stride**2+64)
 assert.equal(word(7,9),0)
 assert.equal(word(18,20),0)
 assert.equal(word(8,8),70)
})

test('surface impulse records carry the same momentum as the lake solver and expire',()=>{
 const w={cols:33,rows:33,size:64,depth:64,heights:new Float32Array(33*33).fill(-3),height:()=>-3}
 const water=watershed(w),slots=new Float32Array(80)
 water.splash(32,32,10,1,9,0)
 assert.equal(water.writeSurges(slots,0),2)
 const current=water.current(37,32)
 assert(Math.abs(current.x-(slots[3]+slots[11]*slots[12])*.5)<1e-5)
 assert.equal(current.z,0)
 for(let i=0;i<20;i++)water.step(.1,{mode:'idle'})
 assert.equal(water.writeSurges(slots,0),0)
})

test('wet contact obeys buoyancy and sand terminal velocity across frame rates',()=>{
 for(const hz of [20,30,60])for(const kind of [0,3,6,10]){
  const dt=1/hz,drag=.9,weight=9.81,p=[0,-.08,0],v=[-.4,-1,1]
  for(let t=0;t<5*hz;t++){
   for(let j=0;j<3;j++){
    v[j]=(v[j]-(j===1?weight*dt:0))/(1+dt*drag)
    p[j]+=v[j]*dt
   }
   immerse(p,v,0,kind,0,dt,v[0]*dt,v[1]*dt,v[2]*dt,drag,weight,0,0,0,.3,-.1)
  }
  assert(Math.abs(v[0]-.3)<.02&&Math.abs(v[2]+.1)<.02)
  if(!kind){
   const [,b,L,Q]=hydro
   const terminal=(Math.sqrt(L*L+4*Q*9.8*(1-b))-L)/(2*Q)
   assert(Math.abs(v[1]+terminal)<.005)
   assert(p[1]<-3)
  }else{
   assert(p[1]>0&&p[1]<.06)
   assert(Math.abs(v[1])<.03)
  }
 }
})
