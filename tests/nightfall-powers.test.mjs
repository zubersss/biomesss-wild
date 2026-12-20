import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {magic} from '../src/magic.js'
import {catalog} from '../src/controls.js'

const noop=()=>{}
const right={send:true,angle:Math.PI/2,strength:1,early:false}
function valley(t){
 const doc=globalThis.document
 globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop:noop}),fillRect:noop})})}
 t.after(()=>{if(doc)globalThis.document=doc;else delete globalThis.document})
 const hits=[],flashes=[],bursts=[],palm=new T.Vector3(151,2.4,149)
 const storage={save:noop,restore:noop}
 const wet={level:()=>0,liquid:()=>false,splash:noop,take:()=>0,heat:noop}
 const w={size:640,depth:640,height:()=>1,water:wet,structures:{captured:0},hit:noop,dust:noop,
  damage:(x,y,z,r,u)=>hits.push({x,y,z,r,u}),flash:(x,y,z)=>flashes.push({x,y,z}),
  save:()=>hits.slice(),restore:record=>hits.splice(0,hits.length,...record)}
 const f={mode:'idle',x:0,y:0,z:0,strength:0,radius:10}
 const p={x:150,y:1,z:150,yaw:0,health:100}
 const g={p,world:w,field:f,scene:new T.Scene(),aim:new T.Vector3(150,1,120),
  hero:{palm:v=>v.copy(palm)},camera:new T.PerspectiveCamera(),
  nature:{...storage,step:noop,charge:noop},rocks:{...storage,captured:0,blast:noop},
  visuals:{burst:(id,a,b)=>bursts.push({id,start:{...a},end:{...b}}),portals:noop},
  grains:{emit:noop,clear:noop},guardian:{hit:noop},meadow:{...storage,damage:noop},
  strata:{...storage,floor:w.height,ceiling:()=>Infinity,blast:noop},
  radius:12,period:0,time:0,weather:0,rain:0,shake:0,frame:1,guard:0,slow:0,note:noop}
 magic(g)
 const tick=(n=1,hz=30)=>{for(let i=0;i<n;i++){g.time+=1/hz;g.updateMagic(1/hz)}}
 return {g,f,w,tick,wet,p,bursts,hits,flashes,palm,cell:g.thunderhead}
}

test('Nightfall gravity starts at the glove, packs instantly and waits for release to throw',t=>{
 const {g,f,tick,palm,bursts}=valley(t)
 assert(catalog.has('wildgravity'))
 g.cast('gather');tick();assert.equal(f.mode,'idle')
 tick(9);const ordinary=f.radius;assert.equal(f.compact,0)
 g.cancel();g.cast('wildgravity');tick()
 assert.deepEqual(bursts.at(-1).start,{...palm})
 assert.equal(f.mode,'gather')
 assert(f.compact>.5&&f.z<palm.z&&f.z>palm.z-9)
 tick(44)
 assert(f.radius>ordinary*1.5&&f.compact===1)
 g.steer(right);tick(4)
 assert.equal(f.mode,'gather');assert.equal(f.x,palm.x)
 g.release(true,right);assert.equal(f.mode,'throw')
 const z=f.z
 tick(4)
 assert(f.x>palm.x+6&&f.dy<0&&f.z===z)
 g.cancel();assert.equal(f.compact,0)
 g.radius=4;g.cast('wildgravity');tick(72)
 assert.equal(g.activeSpell,'wildgravity')
 g.release(false);tick()
 assert.equal(f.mode,'drift');assert(f.compact>0)
 g.cast('gather');tick(72);assert.equal(g.activeSpell,'hole')
})

test('A heavier throw departs slower and hits harder. Payload follows an arc and sweeps the first contact',t=>{
 const {g,tick,f,hits}=valley(t)
 function shot(count,hz){
  g.rocks.captured=count
  g.cast('wildgravity');tick(2*hz,hz);g.release(true,right)
  tick(hz/5,hz)
  const x=f.x
  tick(hz,hz)
  assert.equal(f.compact,0)
  return {x,impact:hits.at(-1)}
 }
 const light=shot(0,30),heavy=shot(36,30)
 assert(heavy.x<light.x&&heavy.impact.u>light.impact.u)
 assert(heavy.impact.x<light.impact.x)
 for(const hz of [20,60])assert(Math.abs(heavy.impact.x-shot(36,hz).impact.x)<.06)
 assert.equal(g.impacts.ground,4)
 assert.equal(hits.length,4)
 g.cast('rewind');tick(2);g.release()
 assert.equal(hits.length,3)
})

test('Captured water is returned once on gentle release or cancellation',t=>{
 const {g,wet,tick}=valley(t)
 let taken=0,returned=0
 wet.take=(x,z,r,amount)=>{taken+=amount;return amount}
 wet.pour=(x,z,r,amount)=>{returned+=amount;return true}
 g.cast('wildgravity');tick(40)
 assert(taken>0&&returned===0)
 g.release(false);tick(105)
 assert.equal(returned,taken)
 g.cast('wildgravity');tick(20);g.cancel();g.cancel()
 assert(Math.abs(returned-taken)<1e-8)
})

test('A sent thunderhead is seeded at the glove, crosses the wind, strikes roofs and outlives other casts',t=>{
 const {g,w,tick,cell,f,p,bursts,flashes,hits,palm,wet}=valley(t)
 assert(catalog.has('wildstorm'))
 w.hit=()=>({y:9})
 wet.level=()=>2;wet.liquid=()=>true
 wet.conduct=()=>assert.fail('Lightning reached water under an intact roof')
 g.cast('wildstorm')
 assert.deepEqual(bursts[0].start,{...palm})
 tick(66)
 g.release(true,right)
 assert.equal(cell.mode,'sent')
 const x=cell.x,v=cell.vx,modes=new Set()
 for(let i=0;i<150;i++){tick();modes.add(f.mode)}
 assert(modes.has('push')&&modes.has('rain'))
 assert(cell.x>x+25&&cell.vx<v)
 assert(flashes.length>4&&flashes.length<14)
 assert.equal(hits.length,flashes.length)
 assert(flashes.every(q=>q.y===9&&Math.hypot(q.x-p.x,q.z-p.z)>=10))
 const life=cell.life
 g.cast('wildgravity');tick(15)
 assert.equal(f.mode,'gather');assert(cell.life<life&&g.rain>0)
 g.cancel();g.resetMagic();tick()
 assert.equal(cell.mode,'idle');assert.equal(g.rain,0);assert.equal(cell.strikes,0)
 assert.equal(p.health,100)
})

test('Follow mode trails the traveller and discharges into water. Rewind and expiry clear weather',t=>{
 const {g,tick,p,cell,wet,hits}=valley(t)
 let count=0
 wet.level=()=>2;wet.liquid=()=>true;wet.conduct=()=>++count
 g.cast('wildstorm');tick(12);g.release()
 assert.equal(cell.mode,'follow')
 p.x+=30
 tick(80)
 assert(cell.x>170&&count>0)
 assert.equal(hits.length,0)
 g.cast('rewind');tick(8);g.release();tick()
 assert.equal(cell.mode,'idle');assert.equal(g.rain,0)
 g.cast('wildstorm');g.release();tick(450)
 assert.equal(cell.mode,'idle');assert.equal(g.rain,0)
 g.cast('storm');tick(12);g.release();tick()
 assert.equal(cell.mode,'idle');assert(g.rain>0)
})
