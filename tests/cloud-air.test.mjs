import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {vaporAtEye} from '../src/cloud-air.js'
const bytes=gunzipSync(readFileSync(new URL('../assets/vapor.gz',import.meta.url)))
const none={x:0,y:0,z:1,w:0},zero={x:0,y:0,z:0,w:0}
test('The mobile bake matches the independent A100 field probes to byte precision',()=>{
 assert.equal(bytes.length,112*48*112*4)
 assert.equal(bytes[(8*112+9)*4],Math.round(255*.204957395792))
 assert.equal(bytes[((51*48+22)*112+84)*4],Math.round(255*.021571367979))
 let mean=0
 for(let i=0;i<bytes.length;i+=4)mean+=bytes[i]
 assert(Math.abs(mean/(bytes.length*255/4)-.34160307)<.0001)
})
test('Eye contact is periodic, moves with wind, and clears in hot dry air',()=>{
 let touched=0
 for(let k=0;k<120;k++){
  const eye={x:476+k*19,z:302-k*7,y:553}
  const fog=vaporAtEye(bytes,eye,0,.3,none,zero)
  assert(fog>=0&&fog<=1)
  const moved={x:eye.x+1980+5.4*3,y:eye.y,z:eye.z-1980+1.85*3}
  assert(Math.abs(fog-vaporAtEye(bytes,moved,3,.3,none,zero))<1e-10)
  if(fog>.08)touched++
  assert.equal(vaporAtEye(bytes,eye,0,.3,{x:eye.x,y:eye.z,z:45,w:1},{...zero,w:-.77}),0)
  eye.y=419
  assert.equal(vaporAtEye(bytes,eye,0,1,none,zero),0)
 }
 assert(touched>3&&touched<120)
})
