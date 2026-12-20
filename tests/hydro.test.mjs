import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {watershed,runoff} from '../src/watershed.js'

function tray(cols=25,rows=21){
 const heights=new Float32Array(cols*rows).fill(10)
 const id=(x,z)=>Math.round(x/2)+cols*Math.round(z/2)
 const w={cols,rows,heights,size:2*(cols-1),depth:2*(rows-1),height:(x,z)=>heights[id(x,z)],version:0}
 const h=w.water=watershed(w)
 const water=()=>[...h.wet.values()].reduce((s,a)=>s+a.depth*4,0)
 return {w,h,id,water}
}
const near=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b)
const gust={mode:'push',x:20,y:10,z:20,radius:12,strength:1,dx:1,dz:0}

test('Storm and Water have separate volume budgets through a change of power',()=>{
 const shower={x:20,z:20,radius:8,strength:1}
 const field={...gust,mode:'rain',radius:8,downpour:true}
 const {water,h}=tray()
 const source=tray().h.rain(20,20,8,.0016)
 h.step(.1,field,null,null,shower)
 near(water()+h.soaked,source)
 h.step(.1,{...field,mode:'gather'},null,null,shower)
 near(water()+h.soaked,2*source)
 h.step(.1,{...field,downpour:false},null,null,shower)
 near(water()+h.soaked,(3+.084/.0016)*source)
 const flat=tray()
 for(let i=90;i>0;i--){
  shower.strength=Math.min(1,.022*i)
  flat.h.step(.1,field,null,null,shower)
 }
 const pool=flat.h.level(20,20)-10
 assert(pool>.005&&pool<.112)
})

test('A forked strike respects an ice plug, a dry channel and corner contact',()=>{
 const {h,w,id}=tray()
 for(let x=10;x<=32;x+=2)h.rain(x,20,2,.4)
 w.heights[id(30,22)]=-2
 h.rain(22,22,2,.6)
 h.freeze(20,20,2,8)
 assert(!h.liquid(20,20))
 let arc=[]
 const capture=(x,y,z)=>arc.push([x,y,z])
 assert.equal(h.conduct(20,20,20,capture),0)
 assert.equal(h.conduct(10,20,25,capture),1)
 assert.deepEqual(arc,[[18,10.4,20]])
 h.thaw(20,20,2)
 assert(h.liquid(20,20));arc=[]
 const count=h.conduct(10,20,25,capture)
 assert(count<=8&&count>0)
 assert(arc.some(p=>p[0]>=30))
 h.take(22,20,2,20)
 arc=[];h.conduct(10,20,25,capture)
 assert.deepEqual(arc,[[20,10.4,20]])
})
test('A lake arc uses the water surface and remains inside the strike radius',()=>{
 const {h,w}=tray()
 w.heights.fill(-5)
 let points=0
 assert.equal(h.conduct(20,20,10,(x,y,z)=>{
   points++;assert.equal(y,0);assert(Math.hypot(x-20,z-20)<=10)
 }),8)
 assert.equal(points,8)
 assert.equal(h.wet.size,0)
})
test('A thaw conserves the water under the crust, then heat boils off the excess',()=>{
 const {h,water}=tray()
 h.rain(20,20,2,1);h.freeze(20,20,2,25)
 assert(h.thaw(20,20,2,.25))
 near(water(),4);assert(h.frozen(20,20))
 assert(!h.pour(20,20,2,10))
 h.heat(20,20,2,.25)
 near(water(),4);assert(h.frozen(20,20))
 h.thaw(20,20,12,1)
 assert(!h.frozen(20,20));assert.equal(h.fire.size,0)
 near(water(),4)
 h.heat(20,20,2,.2)
 assert(water()<4)
})
test('Wind carries embers with its heading and stops at a soaked barrier',()=>{
 const {h,w,id}=tray()
 h.heat(20,20,2,1);h.step(.31,gust)
 assert(h.fire.has(id(22,20)));assert(!h.fire.has(id(18,20)))
 w.heights[id(24,20)]=-1
 h.step(.3,gust);assert(!h.fire.has(id(24,20)))
 h.rain(20,20,6,.23);assert.equal(h.fire.size,0)
 h.restore([])
 h.heat(20,20,2,1);h.step(.31,{...gust,dx:-1})
 assert(h.fire.has(id(18,20)));assert(!h.fire.has(id(22,20)))
})
test('Water push creates drift and no transfer through ice or cliffs',()=>{
 const {h,w,id,water}=tray()
 h.rain(20,20,2,1);h.rain(22,20,2,1);h.freeze(22,20,2)
 h.step(.1,gust)
 near(h.wet.get(id(22,20)).depth,1)
 const v=h.current(22,20,{x:8,z:-9});assert.deepEqual(v,{x:0,z:0})
 h.thaw(22,20,2);h.step(.1,gust)
 assert(h.current(22,20).x>0)
 near(water()+h.soaked,8)
 h.restore([]);h.rain(20,20,2,.8);w.heights[id(22,20)]=20
 h.splash(20,20,8,1)
 near(water(),3.2);assert(!h.liquid(22,20));assert(h.liquid(20,22))
 assert(!h.liquid(20,28))
})
test('Reservoir drift decays after a gust, frozen surface remains still',()=>{
 const {w,h}=tray();w.heights.fill(-1)
 const rev=h.revision
 h.step(.3,{...gust,y:1});assert(h.current(20,20).x>0)
 assert(h.revision>rev);assert.equal(h.surfaceRevision,0)
 h.freeze(20,20,2)
 assert.equal(h.current(20,20).x,0)
 h.thaw(20,20,2);h.step(1)
 near(h.current(20,20).x,0)
})
test('Partitioned timesteps agree, evaporation and infiltration are explicit sinks',()=>{
 const a=tray(),b=tray()
 for(const {h} of [a,b])h.rain(19,17,4,.15)
 const start=a.water()
 a.h.step(1.2)
 for(let i=0;i<72;i++)b.h.step(1/60)
 assert.deepEqual(a.h.save(),b.h.save())
 near(start,a.water()+a.h.soaked)
 assert(a.h.soaked>0)
})
test('A saturated wet front retains mass and refuses an impossible destination',()=>{
 const {h,w,water}=tray(110,110)
 const state=[]
 for(let z=1;z<81;z++)for(let x=1;x<81;x++)state.push([z*w.cols+x,.12,0])
 h.restore(state)
 const start=water()
 assert.equal(h.wet.size,6400)
 assert(!h.pour(200,200,4,40));h.flow(.1)
 near(start,water());assert.equal(h.wet.size,6400)
})
test('Runoff shares vertices and skips mesh uploads while an ice sheet is stationary',()=>{
 const {w,h}=tray()
 const scene=new T.Scene(),m=new T.MeshBasicMaterial()
 const update=runoff(T,scene,w,m),mesh=scene.children[0],g=mesh.geometry
 for(const a of [g.index,...Object.values(g.attributes)])assert.equal(a.usage,T.StaticDrawUsage)
 update();assert.equal(mesh.visible,false)
 h.rain(20,20,2,.5);h.freeze(20,20,2);update()
 assert.equal(g.drawRange.count,24)
 assert.equal(new Set(g.index.array.slice(0,24)).size,9)
 const v=g.attributes.position.version,index=g.index.version
 h.step(.5);update();assert.equal(g.attributes.position.version,v)
 h.thaw(20,20,2);update();assert(g.attributes.position.version>v)
 assert.equal(g.index.version,index)
 h.restore([]);update();assert.equal(mesh.visible,false)
 m.dispose();g.dispose()
})

test('Disconnected rain at capacity covers each 3 by 3 patch once, including its dry edge',()=>{
 const {w,h}=tray(241,241)
 const scene=new T.Scene(),m=new T.MeshBasicMaterial()
 const update=runoff(T,scene,w,m),g=scene.children[0].geometry
 const state=[]
 for(let j=1;j<240;j+=3)for(let i=1;i<240;i+=3)state.push([i+j*w.cols,.2,0])
 h.restore(state);update()
 assert.equal(g.drawRange.count,6400*24)
 assert.equal(new Set(g.index.array).size,6400*9)
 const {position}=g.attributes,keys=new Set()
 for(let i=0;i<position.count;i++)keys.add(position.getX(i)+w.cols*position.getZ(i))
 assert.equal(keys.size,6400*9)
 m.dispose();g.dispose()
})

test('Emptying and refilling a neighbour preserves the same edges as a freshly loaded channel',()=>{
 const a=tray(),b=tray()
 for(let i=0;i<5;i++){
  a.h.rain(20,20,2,.6);a.h.rain(22,20,2,.75)
  a.h.take(22,20,2,50);a.h.rain(22,20,2,.35)
  if(i===2)a.h.freeze(22,20,2,.12)
  b.h.restore(a.h.save())
  a.h.flow(.1);b.h.flow(.1)
  assert.deepEqual(a.h.save(),b.h.save())
 }
})

test('foam follows the simulated current and stops on ice',()=>{
 const {h,w}=tray(),scene=new T.Scene(),m=new T.MeshBasicMaterial()
 const update=runoff(T,scene,w,m),mesh=scene.children[0]
 assert.ok(mesh.userData.noMirror)
 h.rain(20,20,2,1);h.step(.1,gust);update()
 const {currentXZ,position}=mesh.geometry.attributes
 function check(frozen){
  let checked=0
  for(let i=0;i<position.count;i++)if(position.getX(i)===22&&position.getZ(i)===20){
   assert.ok(Math.abs(currentXZ.getX(i)*5-h.current(22,20).x)<.0002)
   assert.equal(currentXZ.getX(i)===0,frozen)
   checked++
  }
  assert.equal(checked,1)
 }
 check(false);h.freeze(22,20,4);update();check(true)
 m.dispose();mesh.geometry.dispose()
})

test('A remote impact cannot accelerate or damp an existing channel current',()=>{
 const {h}=tray()
 h.rain(20,20,2,1)
 h.step(.1,gust)
 const v=h.current(22,20)
 assert(v.x>.1)
 h.rain(36,10,2,1)
 h.splash(36,10,3,.9)
 assert.deepEqual(h.current(22,20),v)
})

test('Saved momentum crosses a level channel without crossing a high lip or creating water',()=>{
 const {w,h,id,water}=tray()
 w.heights.fill(24)
 for(let x=18;x<=22;x+=2)w.heights[id(x,20)]=10
 const load=[18,20,22].map(x=>[id(x,20),1,0,2,0])
 h.restore(load)
 assert.deepEqual(h.save(),load)
 h.flow(.1)
 assert(h.level(22,20)>11)
 assert(h.level(18,20)<11)
 assert(!h.wet.has(id(24,20)))
 near(water(),12)
 const record=h.save()
 const before=h.current(21,20)
 h.restore(record)
 assert.deepEqual(h.current(21,20),before)
 h.restore([[id(20,20),1,0]])
 near(h.current(20,20).x,0)
})

test('Current follows the terrain diagonal, stays continuous and respects a frozen cell',()=>{
 const {h,id}=tray()
 h.restore([[id(20,20),1,0,0,0],[id(22,20),1,0,2,0],[id(20,22),1,0,0,4],[id(22,22),1,0,1,1]])
 assert.deepEqual(h.current(21,20.5),{x:1,z:1})
 assert.deepEqual(h.current(21,21.5),{x:.75,z:2.25})
 assert(Math.abs(h.current(21.001,21).x-h.current(20.999,21).x)<.003)
 h.freeze(22,20,2)
 assert.deepEqual(h.current(22,20),{x:0,z:0})
})

test('An oblique jet carries water downrange and preserves the incoming volume',()=>{
 const {h,water}=tray()
 h.rain(20,20,2,2)
 h.splash(20,20,4,.29,18,0)
 assert(h.level(22,20)>h.level(18,20))
 assert(h.current(20,20).x>0)
 near(water(),8)
})
