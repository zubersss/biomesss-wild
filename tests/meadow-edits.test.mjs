import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createMeadow} from '../src/meadow.js'
import {createTerrain} from '../src/terrain.js'

function patch(biome,y){
 const n=513,scene=new T.Scene(),base=new Float32Array(n*n).fill(y)
 const p={x:512,y:y+2,z:512},idle={mode:'idle'}
 let probes=0
 const w={biome,cols:n,rows:n,size:1024,depth:1024,
  changed:new Set(),version:0,rebuild:0,water:{level:()=>0,frozen:()=>false},
  base,heights:base.slice(),clearAt:()=>false,
  height(x,z){
   probes++
   const u=Math.max(0,Math.min(512,x/2)),v=Math.max(0,Math.min(512,z/2))
   const ix=Math.min(511,Math.floor(u)),iz=Math.min(511,Math.floor(v)),k=iz*n+ix
   const a=u-ix,b=v-iz,h=this.heights
   return a+b<=1?h[k]*(1-a-b)+h[k+1]*a+h[k+n]*b:
    h[k+n+1]*(a+b-1)+h[k+1]*(1-b)+h[k+n]*(1-a)
  }}
 const map=new T.DataTexture(new Uint8Array(n*n*4),n,n)
 const land=createTerrain(T,scene,w,new T.Texture(),map)
 const plants=createMeadow(T,scene,w)
 const rings=scene.children.filter(o=>o.geometry?.attributes.plantRoot)
 function deform(cells,offset){
  for(const [x,z] of cells){
   const k=z*n+x
   w.heights[k]=y+offset;w.changed.add(k)
  }
  w.version++;land(p,1)
 }
 function step(){
  probes=0
  plants.step(1/30,1,p,idle)
  return probes
 }
 function snapshot(){
  const result=[]
  for(const {geometry:g} of rings){
   result.push(g.instanceCount)
   for(const name of ['plantRoot','plantBed','petal']){
    const a=g.attributes[name]
    if(a)result.push(a.array.slice(0,g.instanceCount*a.itemSize))
   }
  }
  return result
 }
 function compare(){
  const before=snapshot()
  plants.restore(plants.save())
  const probes=step()
  assert.deepEqual(snapshot(),before)
  return probes
 }
 function dispose(){plants.dispose();land.dispose();map.dispose()}
 step()
 return {p,w,deform,step,compare,dispose,plants,snapshot}
}

test('Scattered terrain edits refresh only overlapping meadow rows and match a rebuild',t=>{
 const g=patch('prairie',5)
 t.after(g.dispose)
 const cells=[[203,200],[249,251],[256,256],[270,256],[280,321],[201,323]]
 g.deform(cells,-2)
 const sparse=g.step()
 assert(sparse<g.compare()/5)
 g.deform(cells,0)
 g.step();g.compare()
 // A changed view can recycle plant slots before the same edit is applied.
 g.p.x+=3;g.p.z-=5
 g.deform([[249,251],[256,249],[256,256],[264,258]],.45)
 g.step();g.compare()
 // Hidden layers missing two heightfield revisions must resample on return.
 g.p.y=320
 g.deform([[256,256]],-3);g.step()
 g.deform([[255,256]],1);g.step()
 g.p.y=6;g.step();g.compare()
})

test('Height-sensitive colonies and flowering sites survive edits and repairs',t=>{
 for(const [biome,y] of [['dunes',4.1],['snow',26.1]]){
  const g=patch(biome,y)
  t.after(g.dispose)
  g.plants.bloom(512,512,4)
  g.step()
  const original=g.snapshot(),cells=[]
  for(let j=251;j<=261;j++)for(let i=251;i<=261;i++)cells.push([i,j])
  g.deform(cells,-.25);g.step();g.compare()
  assert.notDeepEqual(g.snapshot(),original)
  g.deform(cells,0);g.step()
  assert.deepEqual(g.snapshot(),original)
 }
})
