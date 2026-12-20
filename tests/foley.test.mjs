import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createFoley} from '../src/foley.js'
import {createVisuals} from '../src/visuals.js'
import * as T from 'three/webgpu'

// Record Web Audio events without requiring a browser, speaker or device permission.
function rig(t,bench=false,biome='prairie'){
 const windows=new EventTarget(),doc=new EventTarget(),sources=[],contexts=[],buffers=[],gains=[]
 windows.document=doc
 function param(){return {value:0,
  setValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v},
  linearRampToValueAtTime(v){this.peak=v},exponentialRampToValueAtTime(v){this.tail=v},
  cancelScheduledValues(){this.cancelled=true}}}
 const node=()=>({connect(next){this.next=next},disconnect(){}})
 windows.AudioContext=class{
  constructor(){contexts.push(this);this.currentTime=0;this.state='running'}
  createBuffer(n,size,rate){buffers.push({size,rate});return {getChannelData:()=>new Float32Array(size)}}
  createBufferSource(){return {...node(),playbackRate:param(),stop(at){this.stopAt=at},start(at,offset,duration){
   this.at=at;this.duration=duration;this.offset=offset;sources.push(this)
  }}}
  createGain(){const n={...node(),gain:param()};gains.push(n);return n}
  createBiquadFilter(){return {...node(),Q:param(),frequency:param()}}
  createStereoPanner(){return {...node(),pan:param()}}
  async close(){this.state='closed'}
  async resume(){this.state='running'}
 }
 const world={cols:201,biome,height:()=>0,water:{level:()=>0,liquid:()=>false,
  current(){},frozen:()=>false,fire:new Map()}}
 const visuals=createVisuals(T,new T.Scene())
 const p={x:70,y:0,z:20,yaw:0,vx:0,vy:0,vz:0}
 const g={world,visuals,p,bench,frame:0,time:0,weather:0,field:{...p,radius:10,mode:'idle',strength:0}}
 const sound=createFoley(g,windows)
 t.after(()=>{sound.dispose();visuals.dispose()})
 return {g,p,world,sources,contexts,buffers,gains,doc,sound,unlock:()=>windows.dispatchEvent(new Event('pointerdown'))}
}

test('Only a gesture opens the shared noise bank and benchmarks remain silent',t=>{
 const r=rig(t)
 r.sound.step();r.g.visuals.burst('explosion',r.p,r.p)
 assert.equal(r.contexts.length,0)
 r.unlock();r.unlock()
 assert.equal(r.contexts.length,1);assert.equal(r.buffers.length,2)
 assert.equal(r.sources.length,3);assert.ok(r.sources.every(s=>s.loop))
 r.sound.dispose();r.unlock()
 assert.equal(r.contexts[0].state,'closed');assert.equal(r.contexts.length,1)
})
test('Benchmark installs no audio graph and does no acoustic work',t=>{
 const r=rig(t,true)
 r.unlock();r.sound.step();r.g.visuals.burst('guard',r.p,r.p)
 assert.equal(r.contexts.length,0)
})
test('Real visual contacts pan, arrive later at distance, and soften behind a ridge',t=>{
 const {g,world,p,sources,contexts,unlock}=rig(t)
 unlock()
 function shot(x){
  g.visuals.burst('explosion',p,{...p,x},10)
  const s=sources.at(-1),gain=s.next.next
  const delay=s.at-contexts[0].currentTime
  contexts[0].currentTime+=1
  return {delay,pan:gain.next.pan.value,level:gain.gain.peak,hz:s.next.frequency.value}
 }
 const left=shot(65),right=shot(105)
 assert.ok(left.pan<0&&right.pan>0&&right.delay>left.delay&&right.level<left.level)
 assert.ok(Math.abs(right.delay-35/343)<1e-5)
 world.height=()=>5
 const behind=shot(105)
 assert.ok(behind.level<right.level&&behind.hz<right.hz)
 g.visuals.burst('lance',p,p,.45);shot(290)
 assert.equal(sources.length,6)
})
test('An impact storm stays bounded and muting cancels delayed thunder',t=>{
 const {g,p,sources,sound,doc,gains,contexts,unlock}=rig(t)
 unlock()
 for(let i=0;i<250;i++){
  sound.thunder(210,2,20);sound.chime();sound.splash(70,20,.6,3);sound.debris(70,1,20,.8)
  g.visuals.burst('bolt',p,p,6);g.visuals.burst('explosion',p,p,8)
 }
 assert.equal(sources.length,9)
 assert.ok(sources[3].at>.4)
 assert.equal(sound.mute(),true)
 assert.equal(gains[0].gain.value,0);assert.ok(sources[3].stopAt<sources[3].at)
 contexts[0].currentTime=3
 sound.thunder(70,1,20)
 assert.equal(sound.mute(),false)
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));sound.chime()
 doc.hidden=false;g.paused=true;sound.volume();sound.chime()
 assert.equal(gains[0].gain.value,0);assert.equal(sources.length,9)
 g.paused=false;sound.volume();sound.chime()
 assert.ok(gains[0].gain.value>0);assert.equal(sources.length,10)
})
test('Shore sound follows the wet bank, ice silences it and weather returns a centered wash',t=>{
 const {world,g,sound,sources,contexts,unlock}=rig(t)
 unlock()
 const spray=sources[2].next.next
 world.water.liquid=(x,z)=>x===77&&z===20
 world.water.current=(x,z,out)=>{out.x=4}
 sound.step()
 assert.ok(spray.gain.value>0&&spray.next.pan.value>0)
 world.water.liquid=()=>false;world.water.frozen=()=>true
 contexts[0].currentTime=.4;sound.step()
 assert.equal(spray.gain.value,0)
 Object.assign(g.field,{mode:'rain',strength:1});sound.step()
 assert.ok(spray.gain.value>0);assert.equal(spray.next.pan.value,0)
})
test('Contact sounds follow travel, excluding flight, teleport and swimming',t=>{
 const {p,sources,sound,contexts,unlock}=rig(t)
 unlock();p.flying=true;p.x+=2;sound.step()
 p.flying=false;p.swimming=true;p.x+=2;sound.step()
 p.swimming=false;p.x+=11;sound.step()
 assert.equal(sources.length,3)
 p.x+=2;sound.step()
 assert.equal(sources.length,4)
 contexts[0].currentTime+=1
 p.vy=-4;sound.step();p.vy=0;sound.step()
 assert.equal(sources.length,5)
})
test('Mist gently stirs air while storm rain continues across a power change',t=>{
 const {g,sound,sources,unlock}=rig(t)
 unlock();sound.step()
 const air=sources[0].next.next.gain,pressure=sources[1].next.next.gain,spray=sources[2].next.next.gain
 const calm=air.value
 g.weather=1;g.rain=0;sound.step()
 assert(air.value>calm&&air.value<calm*1.25)
 assert.equal(spray.value,0);assert.equal(pressure.value,0)
 g.rain=.7;Object.assign(g.field,{mode:'rain',strength:1});sound.step()
 const rain=spray.value,thrum=pressure.value
 assert(rain>0&&thrum>0)
 g.field.mode='gather';sound.step()
 assert.equal(spray.value,rain);assert(pressure.value>thrum)
 g.rain=.2;sound.step()
 assert(spray.value>0&&spray.value<rain)
 g.rain=0;g.weather=0;g.field.mode='rain';sound.step()
 const near=spray.value
 g.field.x+=70;sound.step()
 assert(spray.value>0&&spray.value<near*.3)
 assert.equal(sources.length,3)
})
test('Damp soil and sand give a softer, shorter footfall while snow and ice stay unchanged',t=>{
 function contact(biome,wetness,ice=false){
  const {g,p,world,sources,sound,unlock}=rig(t,false,biome)
  unlock();g.wetness=wetness;world.water.frozen=()=>ice
  p.x+=2;sound.step()
  assert.equal(sources.length,4)
  const voice=sources[3]
  return {cutoff:voice.next.frequency.value,tail:voice.next.frequency.tail,decay:voice.duration}
 }
 for(const biome of ['prairie','dunes','jungle']){
  const dry=contact(biome,0),damp=contact(biome,.5),wet=contact(biome,1)
  for(const key of ['cutoff','tail','decay'])assert(dry[key]>damp[key]&&damp[key]>wet[key])
 }
 assert.deepEqual(contact('snow',0),contact('snow',1))
 assert.deepEqual(contact('prairie',0,true),contact('prairie',1,true))
})
test('Wading leaves the impact to the ripple splash without a second footfall',t=>{
 const {g,p,world,sources,sound,unlock}=rig(t)
 unlock();g.wetness=1;world.water.liquid=()=>true;world.water.level=()=>.19
 p.x+=2;sound.step()
 assert.equal(sources.length,3)
 sound.splash(p.x,p.z,.5,1.3)
 assert.equal(sources.length,4)
 assert(sources[3].next.frequency.value>4000)
})
test('A sprint at 30 fps plays both contacts of each stride',t=>{
 const {p,g,sources,sound,contexts,unlock}=rig(t)
 unlock();p.vx=8
 for(let i=0;i<60;i++){
  g.frame=i;contexts[0].currentTime=i/30;p.x+=8/30;sound.step()
 }
 assert.equal(sources.length-3,Math.floor(16*2/3.43))
})
