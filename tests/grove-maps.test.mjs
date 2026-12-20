import assert from 'node:assert/strict'
import test from 'node:test'
import {crc32} from 'node:zlib'
import {profiles,treeProfile} from '../src/grove-maps.js'

test('all four direct-light masks match the ray study and fade without wrapping',()=>{
 const checks={prairie:427563685,jungle:1596917917,snow:1229979865,dunes:1130743991}
 for(const [key,hash] of Object.entries(checks)){
  const bytes=Buffer.from(profiles[key],'base64')
  assert.equal(bytes.length,12*24)
  assert.equal(crc32(bytes),hash)
  const p=treeProfile(key)
  assert(p(0,.25)>.85)
  for(let j=0;j<=50;j++)for(let i=0;i<=50;i++){
   const x=i/50,y=j/50,c=p(x,y)
   assert(c>=0&&c<=1)
   assert.equal(c,p(-x,y))
   if(x===1||y===1||!y)assert.equal(c,0)
  }
 }
})
