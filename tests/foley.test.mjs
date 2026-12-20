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
  createBuffer(n,size,rate){
   const data=new Float32Array(size)
   buffers.push({size,rate,data});return {getChannelData:()=>data}
  }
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
test('Wind and soft contacts have bounded peaks, little DC, and less hiss than white noise',t=>{
 const {buffers,unlock,gains,sound}=rig(t)
 unlock()
 assert.ok(gains[0].gain.value>0&&gains[0].gain.value<=.12)
 for(const {data,rate} of buffers){
  assert(data.length>=rate*5)
  let sum=0,power=0,peak=0,change=0,prev=data.at(-1)
  for(const x of data){
   sum+=x;power+=x*x;peak=Math.max(peak,Math.abs(x))
   change+=(x-prev)**2;prev=x
  }
  const rms=Math.sqrt(power/data.length)
  assert(Math.abs(sum/data.length)<.008&&rms>.04&&rms<.19)
  assert(peak<=.721)
  assert(change/power<1.7,'white noise would be near 2')
  assert(Math.abs(data[0]-data.at(-1))<4*rms,'audible loop edge')
 }
 const level=gains[0].gain.value
 sound.mute();sound.mute();assert.equal(gains[0].gain.value,level)
})

test('Each spell contact stays inside its sample and quiet gain budget',t=>{
 const {g,p,sources,sound,contexts,unlock}=rig(t)
 unlock()
 for(const effect of ['sun','fireball','explosion','wave','guard','lance','bolt','shear','heal','mist','ice','splash','rift','fault']){
  contexts[0].currentTime+=3
  const before=sources.length
  g.visuals.burst(effect,p,p,9)
  assert.equal(sources.length,before+1,effect)
  const voice=sources.at(-1)
  assert(voice.offset>=0&&voice.offset+voice.duration<=6)
  assert(voice.next.next.gain.peak>0&&voice.next.next.gain.peak<=.58)
  assert(voice.next.frequency.value<=3500)
 }
 for(const mode of ['whirl','gather','lift','crush','drift','fire','push','throw','rain']){
  Object.assign(g.field,{mode,strength:1})
  g.rain=1;g.p.vx=52;contexts[0].currentTime+=4;sound.step()
  for(const s of sources.slice(0,3)){
   assert(s.next.next.gain.value>=0&&s.next.next.gain.value<.41)
   assert(s.playbackRate.value>.5&&s.playbackRate.value<1.1)
  }
 }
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
test('Thunder returns once from a facing bluff, following both legs of the sound path',t=>{
 const {world,sound,sources,unlock}=rig(t)
 world.size=world.depth=320
 world.height=(x,z)=>x>=105&&Math.abs(z-20)<1?19:0
 unlock()
 for(let i=0;i<30;i++)sound.thunder(49,1,20)
 assert.equal(sources.length,5)
 const [strike,echo]=sources.slice(-2)
 assert.ok(strike.next.next.next.pan.value<0&&echo.next.next.next.pan.value>0)
 assert.ok(echo.at>strike.at+.1&&echo.next.next.gain.peak<strike.next.next.gain.peak)
 assert.ok(Math.abs(echo.at-.049-(Math.hypot(57,18)+Math.hypot(36,19))/343)<1e-6)
 sound.mute()
 assert.equal(echo.stopAt,.04)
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
 const hz=sources[3].next.frequency.value
 assert(hz>2000&&hz<=3200,'wading retains a short, soft splash')
})
test('A sprint at 30 fps plays both contacts of each stride',t=>{
 const {p,g,sources,sound,contexts,unlock}=rig(t)
 unlock();p.vx=8
 for(let i=0;i<60;i++){
  g.frame=i;contexts[0].currentTime=i/30;p.x+=8/30;sound.step()
 }
 assert.equal(sources.length-3,Math.floor(16*2/3.43))
})

test('A log entering broadside leaves a brighter, slower wash than an end-on entry',t=>{
 const {world,p,sound,contexts,sources,unlock}=rig(t)
 unlock();world.height=()=>-4
 const shape={timber:true,axisX:1,axisZ:0,span:3,vx:9,vz:0}
 function entry(){
  contexts[0].currentTime+=1
  sound.splash(p.x,p.z,.75,3,shape)
  const s=sources.at(-1),pan=s.next.next.next.pan
  return {duration:s.duration,cutoff:s.next.frequency.value,trail:pan.peak}
 }
 const end=entry()
 Object.assign(shape,{axisX:0,axisZ:1})
 const side=entry()
 assert(side.cutoff>end.cutoff&&side.duration>end.duration)
 assert(side.trail>end.trail&&end.trail>0)
 shape.vx=-9
 assert.equal(sources.at(-1).next.next.next.pan.peak,side.trail)
 assert(entry().trail<0)
 for(let i=0;i<500;i++)sound.splash(p.x,p.z,1,5,shape)
 assert.equal(sources.length,6)
})

test('A sinking stone and submerged fragment sound softer at depth, without a second spray',t=>{
 const {world,p,sound,contexts,sources,unlock}=rig(t)
 unlock();world.water.liquid=()=>true
 function contact(depth){
  contexts[0].currentTime+=1;world.height=()=>-depth
  sound.splash(p.x,p.z,.8,2,{timber:false,vx:0,vz:0})
  const splash=sources.at(-1)
  sound.debris(p.x,-depth,p.z,.8)
  const rock=sources.at(-1)
  return {cut:splash.next.frequency.value,tail:splash.next.frequency.tail,duration:splash.duration,
   rockCut:rock.next.frequency.value,rockGain:rock.next.next.gain.peak}
 }
 const edge=contact(.15),deep=contact(3)
 assert(deep.cut<edge.cut&&deep.tail<edge.tail&&deep.duration>edge.duration)
 assert(deep.rockCut<edge.rockCut&&deep.rockGain<edge.rockGain)
 assert.equal(sources.length,7)
})

test('Opposing banks balance, camera and directed water casts turn the sound between probes',t=>{
 const {world,g,p,sources,sound,contexts,unlock}=rig(t)
 unlock();const pan=sources[2].next.next.next.pan
 world.water.liquid=(x,z)=>Math.abs(x-p.x)===7&&z===p.z
 sound.step();assert(Math.abs(pan.value)<1e-7)
 world.water.current=(x,z,out)=>{out.x=x>p.x?4:0}
 contexts[0].currentTime=.4;sound.step();assert(pan.value>0)
 p.yaw=Math.PI;sound.step();assert(pan.value<0)
 world.water.liquid=()=>false
 contexts[0].currentTime=.8;p.yaw=0
 Object.assign(g.field,{mode:'rain',strength:1,x:p.x+8})
 sound.step();assert(pan.value>0)
 g.field.x-=16;sound.step();assert(pan.value<0)
 g.rain=.9;sound.step();assert(Math.abs(pan.value)<1e-7)
 assert.equal(sources.length,3)
})

test('Storm patter softens inside a vault and in high flight, then returns over open ground',t=>{
 const {g,p,sources,sound,unlock}=rig(t)
 unlock();g.rain=1
 const spray=sources[2].next
 let roof=Infinity
 g.strata={ceiling:()=>roof}
 sound.step();const open=spray.next.gain.value,hz=spray.frequency.value
 roof=4;sound.step();const vault=spray.next.gain.value
 assert(vault<open&&spray.frequency.value<hz)
 p.flying=true;p.y=300;sound.step()
 assert(spray.next.gain.value<open&&spray.next.gain.value>vault)
 roof=Infinity;p.y=0;sound.step()
 assert.equal(spray.next.gain.value,open)
 assert.equal(sources.length,3)
})
