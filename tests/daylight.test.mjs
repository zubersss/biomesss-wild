import {test} from 'node:test'
import assert from 'node:assert/strict'
import {daylight,transmission} from '../src/daylight.js'

test('measured direct beam warms as it passes through more atmosphere',()=>{
 const out=new Float64Array(8)
 let last=0
 for(let i=3;i<=72;i++){
  assert.equal(daylight(Math.sin(i*Math.PI/180),0,out),out)
  assert.ok(out[0]>=out[1]&&out[1]>=out[2]&&out[2]/out[0]>=last)
  assert.ok(out[5]>=out[4]&&out[4]>=out[3]&&out[3]>0)
  last=out[2]/out[0]
  assert.equal(out[6],1)
  assert.equal(out[7],1)
 }
})
test('cloud transmission loses energy with depth and separates diffuse from direct',()=>{
 const out=new Float64Array(8)
 for(let m=1;m<=100;m++){
  let peak=1
  for(let i=0;i<=260;i++){
   const e=transmission(m/100,i/10)
   assert.ok(e>0&&e<=peak+1e-12)
   peak=e
  }
  for(let j=0;j<=100;j++){
   daylight(m/100,j/100,out)
   assert.ok(out[7]>=0&&out[7]<=out[6]&&out[6]<=1)
  }
 }
 assert.equal(transmission(.45,3),.58242)
 assert.ok(Math.abs(transmission(.45,4)-(.58242+.47889)/2)<1e-7)
})
