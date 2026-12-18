import * as T from 'three/webgpu'
import {createLight} from './light.js'
import {World} from './world.js'
import {createHero} from './hero.js'
import {createGuardian} from './guardian.js'
import {createGrains} from './grains.js'
import {createVisuals} from './visuals.js'
import {createMeadow} from './meadow.js'
import {$,catalog,controls} from './controls.js'
import {magic} from './magic.js'
import {runBench} from './bench.js'
import {createFracture} from './fracture.js'
import {createStrata} from './strata.js'
import {createDust} from './dust.js'
import {createFoley} from './foley.js'

const params=new URLSearchParams(location.search)
const biome=['prairie','jungle','dunes','snow'].includes(params.get('place'))?params.get('place'):'prairie'
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const bench=params.get('bench')==='all',key='wild.1.'+biome
const shore=!bench&&params.get('shore')==='1',preview=shore||params.has('demo')
const heroData=()=>({x:512,y:0,z:512,vx:0,vy:0,vz:0,yaw:.035,pitch:-.11,flying:false,health:100})
const note=t=>{clearTimeout(note.timer);$('notice').textContent=t;note.timer=setTimeout(()=>{$('notice').textContent=''},3400)}
function fail(e){
 console.error(e);$('load').hidden=false
 $('load').querySelector('p').textContent=e?.message||String(e)
 if(!params.has('gl')&&!$('retry')){
  const b=document.createElement('button');b.id='retry';b.textContent='Try WebGL2';b.onclick=()=>{params.set('gl','1');location.search=params};$('load').appendChild(b)
 }
}
async function start(){
 const renderer=new T.WebGPURenderer({canvas:$('world'),antialias:false,forceWebGL:params.get('gl')==='1',powerPreference:'high-performance'})
 await renderer.init()
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.13,2100)
 function fit(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5))
  renderer.setSize(innerWidth,innerHeight,false)
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
 }
 addEventListener('resize',fit);fit()
 const world=new World(biome),p=heroData(),aim=new T.Vector3(),dir=new T.Vector3()
 const strata=createStrata(T,scene,world),rocks=createFracture(T,scene,world),dust=createDust(T,scene,world)
 world.attach(T,scene)
 const light=createLight(scene,world,renderer,params.get('shadow')!=='0')
 const meadow=createMeadow(T,scene,world)
 const hero=createHero(T,scene),guardian=createGuardian(T,scene,world)
 const capacity=params.get('million')==='1'?1e6:clamp(+params.get('grains')||196608,1024,1e6)
 const grains=await createGrains(T,renderer,scene,world,capacity)
 const visuals=createVisuals(T,scene)
 world.petals=(x,y,z,color,count)=>grains.emit(x,y,z,'petal',Math.min(220,count),4.6)
 const field={mode:'idle',x:0,y:0,z:0,dx:0,dy:0,dz:-1,radius:20,strength:0}
 const g={world,scene,camera,renderer,p,aim,grains,visuals,guardian,meadow,field,rocks,strata,frame:0,radius:20,bench,note,
  key:'gather',guard:0,weather:0,shake:0,period:0,time:0,slow:0,paused:false,
  info:()=>[renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2',grains.stats.capacity.toLocaleString()+' slots',g.fps+' fps',renderer.domElement.width+' × '+renderer.domElement.height].join('   ·   '),
  save(){
   if(bench||preview)return false
   try{localStorage.setItem(key,JSON.stringify({world:world.save(),plants:meadow.save(),period:g.period,strata:strata.save(),rocks:rocks.save()}));return true}catch{return false}
  },
  reset(){world.reset();meadow.restore(null);g.resetMagic();strata.restore(null);rocks.restore(null);grains.clear?.();Object.assign(p,heroData());p.y=world.height(p.x,p.z);g.save();note('Valley restored')},
  jump(){if(!p.flying&&p.y<Math.max(0,strata.floor(p.x,p.z,p.y))+.14)p.vy=7.6}}
 g.sound=createFoley(g)
 magic(g)
 if(!bench&&!preview){
  try{const saved=JSON.parse(localStorage.getItem(key));if(saved?.world&&world.restore(saved.world)){meadow.restore(saved.plants);strata.restore(saved.strata);rocks.restore(saved.rocks);g.period=clamp(saved.period|0,0,2)}}catch{note('Could not read saved valley')}
 }
 if(params.has('sky'))g.period=clamp(+params.get('sky')|0,0,2)
 if(shore)Object.assign(p,{x:565,z:517,yaw:.055,pitch:-.16})
 p.y=world.height(p.x,p.z)
 if(+params.get('alt')>0){p.y+=clamp(+params.get('alt'),1,500);p.flying=true;p.pitch=-.86}
 const input=controls(g)
 const move=(dt)=>{
  const n=Math.max(1,Math.hypot(g.side,g.forward)),fwd=g.forward/n,side=g.side/n
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw),speed=p.flying?38:8
  const forward=fwd*(p.flying?Math.cos(p.pitch):1)
  const drag=1-Math.exp(-dt*(p.flying?5:13))
  p.vx+=((forward*s+side*c)*speed-p.vx)*drag;p.vz+=((side*s-forward*c)*speed-p.vz)*drag
  if(p.flying)p.vy+=((g.up?34:Math.sin(p.pitch)*fwd*speed)-p.vy)*drag
  else p.vy-=19.6*dt
  p.x=clamp(p.x+dt*p.vx,1,1023);p.z=clamp(p.z+dt*p.vz,1,1023)
  p.y=Math.min(620,p.y+p.vy*dt)
  world.pushOut(p)
  const ceiling=strata.ceiling(p.x,p.z)
  if(p.y<=ceiling&&p.y+1.92>ceiling){p.y=ceiling-1.92;p.vy=Math.min(p.vy,0)}
  const floor=Math.max(0,strata.floor(p.x,p.z,p.y))+(p.flying?.66:0)
  if(p.y<floor){p.y=floor;p.vy=Math.max(0,p.vy)}
 }
 const bossRay=new T.Ray(),sphere=new T.Sphere(),contact=new T.Vector3()
 function project(){
  camera.rotation.set(p.pitch,-p.yaw,0,'YXZ')
  camera.getWorldDirection(dir)
  const back=p.flying?6.8:4.35
  const x=p.x-dir.x*back,z=p.z-dir.z*back
  const y=p.y+2.03-dir.y*back
  camera.position.set(x,Math.max(strata.floor(x,z,y)+.48,y),z)
  if(g.shake>.002)camera.position.y+=Math.sin(g.time*85)*g.shake
  const origin=camera.position
  const wall=world.hit(origin,dir,270)
  let d=wall?wall.distance:670
  if(guardian.active){
   sphere.center.copy(guardian.position);sphere.radius=4
   if(bossRay.set(origin,dir).intersectSphere(sphere,contact))d=Math.min(d,contact.distanceTo(origin))
  }
  for(let i=back+1;i<d;i+=.48+i*.003){
   const x=origin.x+dir.x*i,z=origin.z+dir.z*i
   const rayY=origin.y+dir.y*i
   if(x<1||x>1023||z<1||z>1023||rayY<=Math.max(0,strata.floor(x,z,rayY))){d=i;break}
  }
  if(d===670)d=back+45
  aim.copy(origin).addScaledVector(dir,d)
  aim.x=clamp(aim.x,1,1023);aim.z=clamp(aim.z,1,1023)
 }
 const boss=document.createElement('div');boss.id='boss';$('hud').appendChild(boss)
 function draw(dt){
  input()
  move(dt*.5);move(dt*.5);project()
  const sim=dt*(g.slow>0?.24:1)
  g.time+=sim;g.shake*=Math.exp(-dt*7)
  g.updateMagic(sim)
  g.sound.step()
  world.step(sim,field)
  rocks.step(sim,field)
  dust(sim,camera,field)
  guardian.step(sim,g.time,p,g.guard>0,visuals.burst)
  if(p.health<=0){p.health=100;p.x=512;p.z=512;p.y=world.height(512,512);note('You fell · back in the meadow')}
  hero.step(dt,g.time,p,g.casting,catalog.get(g.key).color)
  meadow.step(sim,g.time,p,field)
  grains.step(sim,g.time,p,field)
  visuals.step(sim,g.time,p,field,g.casting?g.key:'')
  light.step(dt,g.time,p,camera,g.period,g.weather,g.power)
  renderer.info.reset()
  renderer.render(scene,camera)
  g.frame++
  if(g.frame%5===1){
   const alt=Math.round(p.y-world.height(p.x,p.z))
   $('height').textContent=alt+' m'+(params.has('fps')?' · '+(g.fps||'–')+' fps':'')
   boss.hidden=!guardian.active
   if(guardian.active)boss.textContent=guardian.name+'  '+Math.ceil(guardian.hp)+'  ·  '+(guardian.state==='warning'?'Dodge or guard':'Vitality '+Math.round(p.health))
  }
 }
 let last=0,next=0,report=0,frames=0
 function loop(now){
  if(document.hidden||g.paused){last=next=0;requestAnimationFrame(loop);return}
  if(now>=next-2){
   const dt=last?Math.min(1/15,(now-last)*.001):1/30
   last=now;next=(now-next>22?now:next)+1000/30
   try{draw(dt)}catch(e){fail(e);return}
   if(now-report>=1000){g.fps=Math.round(10000*(g.frame-frames)/(now-report))/10;frames=g.frame;report=now}
  }
  requestAnimationFrame(loop)
 }
 // Prewarm the real particle, moving stone, dust and burst pipelines under
 // the loading curtain. Use a tiny temporary sample and restore state before play.
 if(!params.has('cold')){
  const keep=rocks.save()
  grains.emit(p.x,p.y+2,p.z-5,'leaf',128,2)
  rocks.blast(p.x,p.y,p.z-5,6,.6)
  world.dust(p.x,p.y+1,p.z-5,.32)
  visuals.burst('splash',p,p,1,'#ffffff')
  g.casting=true
  draw(1/30)
  await renderer.backend.device?.queue.onSubmittedWorkDone()
  grains.clear();rocks.restore(keep);dust(10,camera,field)
  visuals.step(10,0,p,{...field,mode:'idle'})
  g.casting=false
 }
 draw(1/30);window.wild=g
 $('load').hidden=true;$('hud').hidden=bench
 if(!bench)note(shore?'Hold Gather, then swipe up to throw across the water · Practice only':'Drag to look · Open Spells to choose a power')
 addEventListener('pagehide',()=>g.save())
 addEventListener('visibilitychange',()=>{if(document.hidden&&!bench){g.cancel();g.save()}})
 requestAnimationFrame(loop);if(bench)runBench(g)
}
start().catch(fail)
