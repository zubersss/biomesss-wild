import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createMeadow,createRoots} from '../src/meadow.js'
import {meadowWave} from '../src/meadow-wave.js'

function garden(t,biome){
 const w={size:1024,depth:1024,cols:513,rows:513,biome,version:0,
  changed:new Set(),height:()=>5,clearAt:()=>false,mark(k){this.changed.add(k)}}
 const scene=new T.Scene(),m=createMeadow(T,scene,w),p={x:512,y:5,z:512}
 t.after(()=>m.dispose())
 let tick=0
 const step=()=>m.step(1/30,++tick/30,p,{mode:'idle'})
 step()
 function finish(){
  for(let i=0;i<180&&m.growing;i++)step()
  assert(!m.growing)
 }
 return {m,w,scene,p,step,finish}
}
function coverage(data){
 let count=0
 for(let i=1;i<data.wide.length;i+=2)count+=data.wide[i]>>1
 return count
}

test('Wide growth begins at the aim, resumes after a save, and covers the whole valley in all biomes',t=>{
 for(const biome of ['prairie','jungle','dunes','snow']){
  const {m,scene,p,step,finish}=garden(t,biome)
  const ring=scene.getObjectByName('Wildflowers 0').geometry
  assert(m.wideBloom(512,512,1450,'bloom'))
  step()
  const first=JSON.parse(JSON.stringify(m.save()))
  assert(m.growing&&first.waves.length===1)
  assert(coverage(first)>0&&coverage(first)<512*512)
  assert(ring.instanceCount>20)
  m.restore(null);assert(!m.growing)
  m.restore(first);finish()
  const result=m.save()
  assert.equal(coverage(result),512*512)
  assert.equal(result.roots.length,0)
  assert.equal(result.wide.length,1024)
  assert(!result.waves)
  p.x=820;p.z=921;step()
  assert.equal(ring.instanceCount,ring.attributes.plantRoot.count)
  m.damage(820,5,921,8,1)
  const damaged=m.save()
  assert(damaged.roots.length>0)
  m.restore(damaged);step();assert.deepEqual(m.save(),damaged)
 }
})

test('Wide Revive clips edited terrain, repairs buildings, and restores only roots inside the circular boundary',t=>{
 const {m,w,finish}=garden(t,'prairie')
 const repair=[],vault=[]
 w.base=new Float32Array(w.cols*w.rows).fill(5)
 w.heights=w.base.slice()
 w.structures={repair(...args){repair.push(args);return 1}}
 w.strata={blast(...args){vault.push(args)}}
 const x=508.3,z=507.4,r=161
 const k=256*w.cols+256
 w.heights[k]=2;w.heights[k+80]=3
 m.wideBloom(x,z,r,'heal');finish()
 assert.equal(w.heights[k],5);assert.equal(w.heights[k+80],3)
 assert.deepEqual(repair,[[x,z,r]])
 assert.deepEqual(vault,[[x,5,z,r,true]])
 const data=m.save()
 let expected=0
 for(let j=1;j<1024;j+=2)for(let i=1;i<1024;i+=2)if((i-x)**2+(j-z)**2<=r*r)expected++
 assert.equal(coverage(data),expected)
 m.wideBloom(0,0,1450,'giant');finish()
 const planted=m.save()
 assert(!!planted.trees.giants.length&&planted.trees.giants.length<=24)
 for(let i=1;i<planted.wide.length;i+=2)assert.equal(planted.wide[i]%2,1)
})

test('Full-scale sweeps bound per-frame work and save the 3.9 million roots in row runs',t=>{
 const w={size:4096,depth:3840,cols:2049,rows:1921,biome:'prairie',height:()=>5,clearAt:()=>false}
 const roots=createRoots(T,w)
 t.after(()=>roots.map.dispose())
 let work=0,ticks=0
 const wave=meadowWave(w,(job,tile)=>{
  roots.seed(job,tile.x,tile.z);work++;return 0
 })
 assert(!wave.add(0,0,NaN,'grow'))
 assert(wave.add(4096,3840,Math.hypot(4096,3840),'grow'))
 while(wave.pending&&ticks<700){
  work=0;wave.step();ticks++
  assert(work<=64)
 }
 assert(!wave.pending)
 assert(roots.growth.every(v=>v===1))
 assert.equal(roots.save().length,0)
 const data=roots.bands.save()
 assert(JSON.stringify(data).length<28000)
 roots.restore([],[],data)
 assert.equal(roots.growth[0],1)
 assert.equal(roots.growth.at(-1),1)
})
