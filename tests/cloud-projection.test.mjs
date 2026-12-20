import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {projectFront,escape} from '../src/cloud-projection.js'
import {ribbon} from '../src/canopy.js'

test('The phase loop interpolates through the two adjacent cloud probes only',()=>{
 const key={},p={}
 for(let start=0;start<3;start++){
  const end=(start+1)%3
  for(let j=0;j<=100;j++){
   const angle=projectFront(start,end,j/100,.5,key,p)
   const w=[key.x,key.y,key.z]
   assert.ok(angle>=0&&angle<3)
   assert.ok(Math.abs(w[start]+w[end]-1)<1e-10)
   assert.ok(Math.abs(w[end]-j/100)<1e-10)
   assert.ok(Math.abs((p.z*3-.5)-angle)<1e-10)
  }
 }
 projectFront(0,2,1e-19,0,key,p)
 assert.ok(Math.abs(key.x-1)<1e-10&&key.y===0)
})

test('An empty or full cloud column tracks the same light on each weather slice',()=>{
 const bytes=gunzipSync(readFileSync(new URL('../assets/sky-veil.gz',import.meta.url)))
 const n=160*160,K=[[-.46,.44],[-.46,.17],[.32,.269]],key={},p={}
 assert.equal(bytes.length,n*3*4)
 for(let layer=0;layer<3;layer++){
  const [x,y]=K[layer]
  const sums=[0,0,0,0]
  for(let i=layer*n*4;i<(layer+1)*n*4;i+=4){
   for(let j=0;j<4;j++){
    sums[j]+=bytes[i+j]
    if(j)assert(bytes[i+j]<=bytes[i+j-1])
   }
  }
  for(let j=0;j<4;j++){
   projectFront(0,layer,1,[0,.35,.7,1][j],key,p)
   assert(Math.abs(p.w-sums[j]/(n*255))<.001)
   assert(Math.abs(p.x*1980-122*x/y)<1e-8)
   assert(Math.abs(p.y*1980+122*.91/y)<1e-8)
   assert(Math.abs(p.z*3-.5-layer)<1e-8)
  }
 }
})
test('Scattering fit is bounded for all optical inputs and weighted to sky toward the top',()=>{
 for(const wet of [0,1])for(const sun of [0,1])for(const density of [0,1])for(const height of [0,1]){
  const row=[1,height,density,wet,sun]
  const [sky,earth]=[escape.sky,escape.earth].map(v=>v.reduce((s,m,i)=>s+m*row[i],0))
  assert(sky>0&&earth>0&&sky+earth<=1.012&&sky+earth>.93)
  assert.equal(sky>earth,Boolean(height))
 }
})
test('Projected grass exposes the soil overhead and turns from shaded roots to tips at grazing angles',()=>{
 for(let i=0;i<ribbon.length;i++){
  for(let j=0;j<3;j++){
   const cover=ribbon[i][j]
   assert(cover>0&&cover<=1e5&&ribbon[i][j+3]<cover)
   if(i)assert(cover<ribbon[i-1][j])
  }
 }
 assert(ribbon[8][0]<ribbon[8][2]&&ribbon[0][0]>ribbon[0][2])
})
