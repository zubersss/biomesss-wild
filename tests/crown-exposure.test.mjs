import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {crownExposure} from '../src/crown-exposure.js'
import {createTrees} from '../src/trees.js'

const scales={prairie:[.10,.70,1.15],jungle:[.10,.70,1.5],snow:[.16,.62,1.74],dunes:[-.05,.39,1.2]}

test('A crown clips rays starting inside, adds overlapping chords and leaves tips open',()=>{
 for(const [biome,[shift,height,rate]] of Object.entries(scales)){
  const r=1.7,c={x:.2,y:3,z:-1,r},mid=c.y+shift*r
  const points=[c.x,mid,c.z,c.x,mid+height*r+.01,c.z]
  const [inside,tip]=crownExposure(biome,[c],points)
  const [overlap]=crownExposure(biome,[c,c],points)
  let single=0,double=0
  for(let i=0;i<16;i++){
   const cos2=(i+.5)/16
   const exit=r/Math.sqrt(1-cos2+cos2/(height*height))
   single+=Math.exp(-.71*rate*exit)/16
   double+=Math.exp(-.71*rate*exit*2)/16
  }
  assert(Math.abs(inside-single)<1e-7)
  assert(Math.abs(overlap-double)<1e-7)
  assert.equal(tip,1)
 }
})

test('An offset ray accumulates only the forward segment of a remote crown',()=>{
 const u=Math.sqrt(15.5/16),az=15*2.39996323
 const x=Math.sqrt(1-u*u)*Math.cos(az),z=Math.sqrt(1-u*u)*Math.sin(az)
 // At eight metres only the last of the 16 rays intersects this lobe.
 const r=.46,center={x:8*x,y:8*u-.1*r,z:8*z,r}
 const [actual]=crownExposure('prairie',[center],[0,0,0])
 const chord=2*r/Math.sqrt(x*x+z*z+u*u/.49)
 assert(Math.abs(actual-(15+Math.exp(-.71*1.15*chord))/16)<1e-7)
})

function energy(g){
 const {position,color}=g.attributes,index=g.index.array
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
 const sum=[0,0,0]
 for(let k=0;k<index.length;k+=3){
  a.fromBufferAttribute(position,index[k])
  b.fromBufferAttribute(position,index[k+1])
  c.fromBufferAttribute(position,index[k+2])
  const area=b.sub(a).cross(c.sub(a)).length()
  for(let j=k;j<k+3;j++)for(let i=0;i<3;i++)sum[i]+=area*color.array[3*index[j]+i]
 }
 return sum
}

function stand(biome,enabled){
 const scene=new T.Scene()
 scene.userData.crownLight=enabled
 const w={biome,size:1024,depth:1024,cols:513,rows:513,height:()=>3,clearAt:()=>false,version:0}
 const grove=createTrees(T,scene,w,uniform(0),()=>{})
 return {grove,models:scene.children.filter(o=>o.name.startsWith('Groves ·'))}
}

test('All twelve canopy prototypes retain their geometry and integrated channel energy',t=>{
 for(const biome of Object.keys(scales)){
  const before=stand(biome,false),after=stand(biome,true)
  t.after(()=>{before.grove.dispose();after.grove.dispose()})
  assert.equal(before.models.length,3)
  assert.equal(after.models.length,3)
  for(let i=0;i<3;i++){
   const a=before.models[i].geometry,b=after.models[i].geometry
   assert.deepEqual(a.index.array,b.index.array)
   assert.deepEqual(Object.keys(a.attributes),Object.keys(b.attributes))
   for(const name in a.attributes)if(name!=='color')assert.deepEqual(a.attributes[name].array,b.attributes[name].array)
   const old=energy(a),lit=energy(b)
   for(let j=0;j<3;j++)assert(Math.abs(lit[j]/old[j]-1)<1e-6)
   const color=a.attributes.color.array,shaded=b.attributes.color.array
   let cool=false,warm=false
   for(let j=0;j<color.length;j+=3){
    const red=shaded[j]/color[j],blue=shaded[j+2]/color[j+2]
    if(red<.97&&blue>red)cool=true
    if(red>1.03&&blue<red)warm=true
   }
   assert(cool&&warm,biome+' LOD '+i+' needs both cooler shade and warmer exposed edges')
  }
 }
})
