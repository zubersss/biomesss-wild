import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createLeafLight,groundLight} from '../src/leaf-transport.js'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'

test('canopy energy is bounded, interpolated and accounts for direct gaps',()=>{
 const buf=new Float64Array(16)
 let last=0
 for(let i=0;i<=1000;i++){
  assert.equal(groundLight(i/1000,buf),buf)
  for(let k=0;k<16;k+=4){
   for(let j=0;j<3;j++)assert.ok(buf[k+j]>=buf[k+3]&&buf[k+j]<1)
  }
  assert.ok(buf[3]>=last)
  last=buf[3]
 }
 groundLight(.4,buf)
 assert.ok(Math.abs(buf[9]-.12744)<1e-6)
})
test('fresh, dry and needle responses separate scattering from shadowing',()=>{
 const broad=createLeafLight(T,uniform,'prairie'),pine=createLeafLight(T,uniform,'snow')
 const reusable=broad.crown.value
 broad.update(.4,1);pine.update(.4,1)
 assert.ok(broad.fresh.value.y>broad.fresh.value.x)
 assert.ok(broad.straw.value.x>broad.straw.value.y)
 assert.ok(pine.crown.value.y<broad.crown.value.y)
 const hard=broad.shade
 broad.update(.4,0)
 assert.ok(broad.shade>0&&broad.shade<hard&&hard<1)
 assert.equal(broad.crown.value,reusable)
})
