import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import * as T from 'three/webgpu'
import {depthCurve,createCaustics,lakeCurve} from '../src/caustics.js'

test('The sky return decreases continuously from grazing to the normal and matches the two-bounce reference',()=>{
 const mu=[.02,.035,.055,.08,.12,.16,.21,.28,.40]
 const references=[
  [.73009,.69162,.63743,.56911,.46385,.37134,.27930,.18814,.09828],
  [.64527,.61418,.57236,.51839,.43441,.35754,.27505,.18771,.09876],
  [.51567,.49097,.46139,.42501,.36736,.31245,.25134,.18103,.09985]
 ]
 for(let k=0;k<=170;k++){
  const [a,b,c,d]=lakeCurve(k/170,[])
  const reflect=m=>.02037319+(1-m)**2/(a+m*(b+m*(c+m*d)))
  assert(reflect(0)<1)
  assert(Math.abs(reflect(1)-((1.333-1)/(1.333+1))**2)<1e-7)
  for(let i=1;i<=128;i++)assert(reflect(i/128)<reflect((i-1)/128))
  const ref=references[[0,58,170].indexOf(k)]
  if(ref)for(const [i,u] of mu.entries())assert(Math.abs(reflect(u)-ref[i])<.009)
 }
})
import {packFocus} from '../tools/wave-pack.mjs'

test('The published wave volume preserves normals, foam and the phase of every light sample',async()=>{
 const [source,bake]=await Promise.all(['waterpack_v1','wave-focus'].map(n=>readFile(new URL('../assets/'+n+'.gz',import.meta.url))))
 const before=gunzipSync(source),after=gunzipSync(packFocus(source,bake)),focus=gunzipSync(bake)
 assert.equal(after.length,before.length)
 assert.deepEqual(after.subarray(0,64),before.subarray(0,64))
 let pixel=0
 for(let i=0;i<focus.length;i++){
  const k=64+4*i
  for(let j=k;j<k+3;j++)assert.equal(after[j],before[j])
  pixel=(pixel+after[k+3])&255
  assert.equal(pixel,focus[i])
 }
 for(let i=0;i<32;i++){
  const data=focus.subarray(16384*i,16384*(i+1))
  const average=data.reduce((a,b)=>a+b,0)/data.length
  assert(Math.abs(average-127.5)<.7,'Unbalanced frame '+i)
 }
 assert.throws(()=>packFocus(source,source),/Mismatched/)
})

test('The depth curve follows independent solar disk samples in clear and rough water',()=>{
 const conditions=[
  [.16,0,[.1682,.2234,.3541,.4493,.4949,.4814]],
  [.40,0,[.0746,.108,.1933,.2755,.347,.4375]],
  [.72,0,[.0329,.0489,.09,.1321,.1744,.2565]],
  [.40,1,[.1171,.17,.2984,.3994,.4563,.4638]]
 ]
 for(const [mu,weather,targets] of conditions){
  const [a,b,c,d]=depthCurve(mu,weather,[])
  for(const [i,z] of [.3,.5,1,1.5,2,3].entries()){
   assert(Math.abs(a+z*(b+z*(c+z*d))-targets[i])<.035)
  }
 }
})

test('Snell shift is finite at grazing, vanishes at zenith, and dark water has no moving sun patch',()=>{
 const focus=createCaustics(T,value=>({value}))
 const sun=new T.Vector3(0,1,0)
 focus.update(sun,0,1,0)
 assert.equal(focus.shift.value.x,0)
 assert.equal(focus.shift.value.y,0)
 for(const mu of [0,.16,.4,.75,1]){
  sun.set(Math.sqrt(1-mu*mu),mu,0)
  focus.update(sun,.25,1,0)
  const shift=focus.shift.value.x
  assert(Math.abs(1.333*shift/Math.hypot(shift,1)-sun.x)<1e-6)
  focus.update(sun,.1,1,1)
  assert.equal(focus.gain.value.length(),0)
  focus.update(sun,1,0,0)
  assert.equal(focus.gain.value.length(),0)
 }
})
