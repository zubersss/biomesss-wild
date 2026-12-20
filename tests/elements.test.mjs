import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {catalog} from '../src/controls.js'
import {elements} from '../src/power-pad.js'
import {createNature} from '../src/nature.js'
import {watershed} from '../src/watershed.js'
import {traverse,clearGate} from '../src/rift.js'

function terrain(scene=null){
 const n=65,key=(x,z)=>Math.round(x/2)+n*Math.round(z/2)
 const heights=new Float32Array(n*n).fill(3),cuts=[],seeds=[],trails=[],nectar=[],shock=[]
 const inert=()=>{}
 const w={size:128,depth:128,cols:n,rows:n,heights,base:heights.slice(),version:0,
  height:(x,z)=>heights[key(x,z)],mark:inert,clearAt:()=>false,pushOut:inert,
  damage(x,y,z,r,u){heights[key(x,z)]-=u;cuts.push([x,z])},drift(...v){trails.push(v)}}
 const water=w.water=watershed(w)
 const meadow={damage:inert,nourish(...v){nectar.push(v)},bloom(...v){seeds.push(v)}}
 const nature=createNature(T,scene,w,meadow),p={x:32,z:64,y:3,yaw:0},notes=[]
 const g={p,note:v=>notes.push(v),rocks:{blast:inert},strata:{blast:inert},grains:{emit:inert},
  guardian:{hit(){shock.push(1);return true}},visuals:{burst:inert},shake:0}
 function cast(id,x=48,z=64,r=20,power=1){return nature.cast(id,{x,y:0,z},r,power,g)}
 let time=0
 function tick(count=1,mode='idle',dt=.05){
  let f
  for(let i=0;i<count;i++){
   f={mode,x:48,y:3,z:64,strength:mode==='idle'?0:1,radius:20,dx:1,dy:0,dz:0}
   time+=dt
   nature.step(dt,time,p,f,2,g)
  }
  return f
 }
 const site=id=>nature.save().find(s=>s.id===id)
 return {w,p,nature,water,site,cast,tick,key,cuts,shock,trails,seeds,nectar,notes}
}

test('The fourth quick page is a one-to-one subset of 45 named spells',()=>{
 assert.equal(catalog.size,45)
 assert.equal(elements.length,5)
 assert.equal(new Set(elements).size,5)
 for(const id of elements)assert(catalog.get(id).title.length)
})

test('Faultline travels over the ground, persists its frontier, hits a guardian once and stops at map limits',()=>{
 const {cast,tick,nature,cuts,shock,site,p}=terrain()
 cast('fault')
 tick()
 assert.equal(cuts.length,1)
 tick(8)
 const saved=nature.save()
 assert.equal(cuts.length,4)
 nature.restore(null);nature.restore(saved);tick(25)
 assert.equal(cuts.length,10)
 assert.equal(shock.length,1)
 assert.equal(site('fault').cracks,10)
 for(let j=1;j<cuts.length;j++)assert(cuts[j][0]>cuts[j-1][0])
 const second=terrain()
 second.cast('fault')
 second.tick(20,'idle',1/15)
 assert.deepEqual(second.cuts,cuts)
 p.x=119
 cast('fault',127,64);tick(30)
 assert(!site('fault'))
 assert(cuts.every(([x,z])=>x<=127&&z<=127&&x>=1&&z>=1))
})

test('Slipstream advances, pushes a floating lily and yields to a held cast',()=>{
 const {cast,tick,site,trails}=terrain()
 cast('lanterns',38);cast('slip')
 const x=site('slip').x
 const f=tick(5)
 assert.equal(f.mode,'push')
 assert(Math.abs(f.dx-1)<.0001)
 assert(site('slip').x>x+4)
 assert(site('lanterns').x>38)
 assert(trails.length)
 assert.equal(tick(1,'gather').mode,'gather')
 tick(66)
 assert(!site('slip'))
})

test('A thermal vent boils a wet patch, lifts a nearby jumper and cools in frost',()=>{
 const {water,cast,tick,p,site,nature}=terrain()
 water.rain(48,64,7,1)
 water.freeze(48,64,4)
 cast('vent')
 assert(!water.frozen(48,64))
 assert(site('vent').steam)
 p.x=48
 assert(nature.lift(p)>.85)
 assert.equal(tick().mode,'lift')
 water.freeze(48,64,7)
 tick(2,'ice')
 assert.equal(nature.lift(p),0)
 tick(25,'ice')
 assert(!site('vent'))
})

test('A pollinating swarm responds to wind, frost, rain and fire',()=>{
 const {cast,tick,site,seeds}=terrain()
 cast('swarm')
 tick(10,'push')
 const x=site('swarm').x
 assert(x>49&&seeds.length>0)
 tick(6,'ice')
 assert.equal(site('swarm').x,x)
 const life=site('swarm').life
 tick(6,'rain')
 assert(site('swarm').life>life)
 tick(16,'fire')
 assert(site('swarm').life<life-6)
})

test('Rain bridge has a real flight delay, conserves inland volume, stops under ice and reconnects after load',()=>{
 const {water,cast,tick,site,nature,nectar}=terrain()
 const volume=()=>[...water.wet.values()].reduce((sum,a)=>sum+a.depth*4,0)
 cast('bridge')
 assert(!site('bridge'))
 water.rain(48,64,6,1)
 const waterStart=volume()
 cast('bridge')
 cast('bridge',69)
 const s=site('bridge')
 assert(s.linked&&s.delay>1)
 tick(10)
 assert.equal(water.level(69,64),0)
 water.freeze(48,64,5)
 tick(80)
 assert(site('bridge').blocked)
 assert.equal(water.level(69,64),0)
 const copy=nature.save()
 nature.restore(null);nature.restore(copy)
 water.thaw(48,64,6)
 tick(10)
 assert.equal(water.level(69,64),0)
 tick(Math.ceil(s.delay/.05))
 assert(water.level(69,64)>3)
 assert(Math.abs(volume()-waterStart)<1e-5&&nectar.length)
 water.freeze(69,64,5)
 const before=water.level(48,64)
 tick(18)
 assert.equal(water.level(48,64),before)
 nature.restore([{...s,tx:NaN},{...s,tz:400},{...s,power:-1}])
 assert(!site('bridge'))
})

test('Frequent casts share bounded instancing and retain individual light identities',()=>{
 const scene=new T.Scene(),{cast,water,tick,nature}=terrain(scene)
 for(let i=0;i<20;i++)cast('lanterns')
 cast('vine');cast('vent');cast('slip');cast('swarm')
 water.rain(48,64,6,1)
 cast('bridge');cast('bridge',69)
 tick(8)
 const beacons=()=>{
  const keys=[]
  nature.glow((...data)=>assert(data.every(Number.isFinite)),(x,y,z,ink,watts,key)=>{assert(key);keys.push(key)})
  return keys
 }
 const initial=beacons()
 assert(initial.length>10)
 assert.equal(new Set(initial).size,initial.length)
 tick()
 assert.deepEqual(beacons(),initial)
 assert.equal(scene.children.length,4)
 for(const m of scene.children){
  assert(m.count>0&&m.count<=m.instanceMatrix.count)
  assert(m.instanceMatrix.array.every(Number.isFinite))
 }
 assert(nature.save().length<=80)
 nature.restore(null);tick()
 assert(scene.children.every(m=>!m.visible))
})

test('Moon lilies keep cream petals, amber highlights and soft local light at night',()=>{
 const scene=new T.Scene(),{cast,tick,nature}=terrain(scene)
 scene.userData.daylight=0
 cast('lanterns')
 nature.charge(48,64,14)
 tick(11)
 let lights=0
 nature.glow((x,y,z,r,color,gain)=>{
  assert(gain>0&&gain<.5)
  assert(color>>16>(color&255))
  lights++
 },(x,y,z,color,watts)=>assert(watts<8))
 assert(lights>12)
 const lily=scene.getObjectByName('Veined petals')
 assert.equal(lily.instanceColor.updateRanges[0].count,lily.count*3)
 const sample=new T.Color()
 for(let i=0;i<lily.count;i++){
  lily.getColorAt(i,sample)
  assert(sample.r>.2&&sample.r<1&&sample.g>.16&&sample.b>.08)
 }
})

test('A crosswind bows the arc, freezing the intake suspends the droplets and their clock',()=>{
 const {water,cast,tick,site}=terrain()
 water.rain(48,64,6,1)
 cast('bridge')
 cast('bridge',48,85)
 tick(9,'push')
 const {clock,sway}=site('bridge')
 assert(sway<-.8)
 water.freeze(48,64,6)
 tick(10,'push')
 assert.equal(site('bridge').clock,clock)
 assert.equal(site('bridge').sway,sway)
 water.thaw(48,64,6)
 tick(10)
 assert(site('bridge').clock>clock)
 assert(Math.abs(site('bridge').sway)<Math.abs(sway))
})

test('A swept right-angle rift maps the body and momentum in the same frame as the aperture',()=>{
 const {w}=terrain(),strata={floor:()=>3}
 const a={x:32,y:5,z:40,facing:0},b={x:80,y:5,z:40,facing:Math.PI/2}
 const p={x:32.5,y:3,z:38,vx:0,vz:-52,yaw:0}
 assert(traverse(p,{x:p.x,y:p.y,z:42},a,b,w,strata))
 assert(p.x<79&&p.z===39.5)
 assert(Math.abs(p.vx+52)<1e-6&&Math.abs(p.vz)<1e-6)
 assert(Math.abs(Math.sin(p.yaw)+1)<1e-6)
 assert(clearGate(p,b))
 p.x=80.1
 assert(!clearGate(p,b))
 p.z=45
 assert(!traverse(p,p,b,a,w,strata))
})
