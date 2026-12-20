import {expandPairs,COLS} from './grid.js'
import * as T from 'three/webgpu'
import {weatherPacks} from './weather.js'
import {createLight} from './light.js'
import {World} from './world.js'
import {createLife} from './life.js'
import {createPetals} from './petals.js'
import {createHero} from './hero.js'
import {createGuardian} from './guardian.js'
import {createGrains} from './grains.js'
import {createVisuals} from './visuals.js'
import {createMeadow} from './meadow.js'
import {$,catalog,controls} from './controls.js'
import {createNature} from './nature.js'
import {magic} from './magic.js'
import {createProjection} from './camera.js'
import {runBench} from './bench.js'
import {createFracture} from './fracture.js'
import {createTimberShade} from './timber-shade.js'
import {createStrata} from './strata.js'
import {createDust} from './dust.js'
import {createFoley} from './foley.js'
import {rainFilm} from './rain-film.js'

const params=new URLSearchParams(location.search)
const biome=['prairie','jungle','dunes','snow'].includes(params.get('place'))?params.get('place'):'prairie'
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const bench=params.get('bench')==='all',key='nightfall.1.'+biome
const garden=!bench&&biome==='prairie'&&params.get('garden')==='1'
const driftwood=!bench&&!garden&&biome==='prairie'&&params.get('driftwood')==='1'
const outlook=!bench&&!garden&&!driftwood&&biome==='prairie'&&params.get('outlook')==='1'
const shore=outlook||driftwood||!bench&&params.get('shore')==='1'
const breach=!bench&&!shore&&!garden&&biome==='prairie'&&params.get('breach')==='1'
const afterRain=!bench&&params.get('afterrain')==='1'
const preview=garden||shore||breach||afterRain||params.has('demo')
const heroData=()=>({x:512,y:0,z:512,vx:0,vy:0,vz:0,yaw:.035,pitch:-.11,flying:false,boost:false,swimming:false,nextSplash:0,health:100})
const note=t=>{clearTimeout(note.timer);$('notice').textContent=t;note.timer=setTimeout(()=>{$('notice').textContent=''},3400)}
function fail(e){
 console.error(e);$('load').hidden=false
 $('load').querySelector('p').textContent=e?.message||String(e)
 if(params.get('gl')!=='1'&&!$('retry')){
  const b=document.createElement('button');b.id='retry';b.textContent='Try WebGL2';b.onclick=()=>{params.set('gl','1');location.search=params};$('load').appendChild(b)
 }
}
async function start(){
 const high=params.get('quality')==='high'
 const renderer=new T.WebGPURenderer({canvas:$('world'),antialias:params.has('aa')?params.get('aa')==='1':high,forceWebGL:params.get('gl')==='1',powerPreference:'high-performance'})
 const packs=weatherPacks()
 await renderer.init()
 // The game resets counters in draw(). A separate display tick between
 // two paced frames must not erase the last submitted frame's stats.
 renderer.info.autoReset=false
 renderer.toneMapping=T.ACESFilmicToneMapping
 renderer.toneMappingExposure=1.08
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.13,2100)
 scene.userData.highQuality=high
 function fit(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,Math.sqrt(2304000/(innerWidth*innerHeight))))
  renderer.setSize(innerWidth,innerHeight,false)
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
 }
 addEventListener('resize',fit);fit()
 const world=new World(biome),p=heroData(),aim=new T.Vector3(),dir=new T.Vector3()
 const strata=createStrata(T,scene,world),rocks=createFracture(T,scene,world),dust=createDust(T,scene,world)
 const timberShade=params.get('waterline')==='0'?null:createTimberShade(T,scene,world,rocks.logs)
 world.strata=strata
 scene.userData.craft=params.get('craft')!=='0'
 scene.userData.treeCull=params.get('treecull')!=='0'
 scene.userData.branchCrown=params.get('branchcrown')!=='0'
 scene.userData.ridgeLight=params.get('ridgelight')!=='0'
 scene.userData.crownLight=params.get('crownlight')!=='0'
 scene.userData.grovelight=params.get('grovelight')!=='0'
 scene.userData.grainCull=params.get('graincull')==='1'
 scene.userData.relief=params.get('relief')!=='0'
 scene.userData.wetground=params.get('wetground')!=='0'
 world.attach(T,scene)
 const phone=matchMedia('(pointer: coarse)').matches
 const light=createLight(scene,world,renderer,params.get('shadow')!=='0',await packs,{
  phone,mirror:params.get('mirror')!=='0',atmosphere:params.get('air')!=='0',
  caustics:params.get('caustics')!=='0',waterlight:params.get('waterlight')!=='0',
  cloudlight:params.get('cloudlight')!=='0',airlight:params.get('airlight')!=='0',
  cloudshade:params.get('cloudshade')!=='0',leaflight:params.get('leaflight')!=='0'
 })
 // Reserve the practice keep's footprint when planting the village.
 // The same clearing field already protects the permanent buildings.
 const practiceHouse=breach&&world.structures.buildings[2]
 if(practiceHouse)world.raise(practiceHouse.x,practiceHouse.z+11)
 const meadow=createMeadow(T,scene,world)
 const life=createLife(T,scene,world),petals=createPetals(T,scene,world)
 const hero=createHero(T,scene),guardian=createGuardian(T,scene,world)
 const capacity=params.get('million')==='1'?1e6:clamp(+params.get('grains')||(phone?196608:500000),1024,1e6)
 const grains=await createGrains(T,renderer,scene,world,capacity)
 const visuals=createVisuals(T,scene)
 world.petals=petals.emit
 world.treeParticles=grains.emit
 world.debrisParticles=grains.emit
 const field={mode:'idle',x:0,y:0,z:0,dx:0,dy:0,dz:-1,radius:20,strength:0}
 const nature=createNature(T,scene,world,meadow)
 const g={nature,world,scene,camera,renderer,p,aim,grains,visuals,guardian,life,meadow,field,rocks,strata,light,hero,frame:0,radius:20,bench,preview,note,
  key:'gather',guard:0,weather:0,rain:0,wetness:afterRain?1:0,shake:0,period:0,time:0,slow:0,paused:false,
  info:()=>[(renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2')+(high?' · High':''),grains.stats.capacity.toLocaleString()+' slots',g.fps+' fps',renderer.domElement.width+' × '+renderer.domElement.height].join('   ·   '),
  save(){
   if(bench||preview)return false
   try{localStorage.setItem(key,JSON.stringify({world:world.save(),plants:meadow.save(),nature:nature.save(),period:g.period,strata:strata.save(),rocks:rocks.save()}));return true}catch{return false}
  },
  reset(){guardian.hide();world.reset();life.reset();petals.clear();meadow.restore(null);g.resetMagic();g.period=0;g.weather=g.rain=g.wetness=g.shake=g.guard=g.slow=0;strata.restore(null);rocks.restore(null);grains.clear?.();Object.assign(p,heroData());p.y=world.height(p.x,p.z);g.save();note('Valley restored')},
  journey(x,z){
   const home=x===512&&z===512
   g.cancel();guardian.hide();petals.clear()
   Object.assign(p,heroData(),{x,z,y:Math.max(world.water.level(x,z),world.height(x,z))+(home?0:x===552?13:14),
    flying:!home,pitch:home?-.11:x===552?-.18:-.16,yaw:x===552?.52:.035})
  },
  jump(){if(!p.flying&&p.y<Math.max(world.water.level(p.x,p.z),strata.floor(p.x,p.z,p.y))+.14)p.vy=7.6+6.8*nature.lift(p)}}
 g.sound=createFoley(g);world.chime=g.sound.chime;world.foley=g.sound
 magic(g)
 if(!bench&&!preview){
  try{const saved=JSON.parse(localStorage.getItem(key));if(saved?.world&&world.restore(saved.world)){meadow.restore(saved.plants);nature.restore(saved.nature);strata.restore(saved.world.cols?saved.strata:saved.strata?.map(([k,h])=>[expandPairs([k,0],513,COLS)[0],h]));rocks.restore(saved.rocks);g.period=clamp(saved.period|0,0,2)}}catch{note('Could not read saved valley')}
 }
 if(garden)g.period=2
 if(params.has('sky'))g.period=clamp(+params.get('sky')|0,0,2)
 if(shore)Object.assign(p,{x:565,z:517,yaw:.055,pitch:driftwood?-.24:-.16})
 p.y=world.height(p.x,p.z)
 if(outlook)Object.assign(p,{y:p.y+22,flying:true,yaw:g.period===2?.34:-.42,pitch:g.period===0?.33:.18})
 if(garden)Object.assign(p,{x:562,z:512,y:1.32,yaw:.004,pitch:-.095,flying:true})
 if(+params.get('alt')>0){p.y=Math.min(620,p.y+clamp(+params.get('alt'),1,620));p.flying=true;p.pitch=outlook?.47:-.86}
 const input=controls(g)
 let reveal=0
 const drift={x:0,z:0}
 const move=(dt)=>{
  const n=Math.max(1,Math.hypot(g.side,g.forward)),fwd=g.forward/n,side=g.side/n
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const pool=world.water.level(p.x,p.z),bed=strata.floor(p.x,p.z,p.y)
  const ice=world.water.frozen(p.x,p.z)
  const swim=!p.flying&&pool-bed>.78&&p.y<pool+.2&&!ice
  const sliding=ice&&!p.flying&&pool>=bed&&p.y<=pool+.11
  const speed=p.flying?(p.boost?120:52):swim?3.8:8
  if(swim)world.water.current(p.x,p.z,drift)
  else drift.x=drift.z=0
  p.swimming=swim
  const forward=fwd*(p.flying?Math.cos(p.pitch):1)
  const drag=1-Math.exp(-dt*(p.flying?5:sliding?(.83+Math.hypot(side,fwd)*1.75):swim?5.6:13))
  p.vx+=((forward*s+side*c)*speed+drift.x-p.vx)*drag;p.vz+=((side*s-forward*c)*speed+drift.z-p.vz)*drag
  if(p.flying)p.vy+=(((g.up||g.descend)?((+!!g.up)-(+!!g.descend))*(p.boost?84:34):Math.sin(p.pitch)*fwd*speed)-p.vy)*drag
  else if(swim)p.vy+=((pool-.68-p.y)*36-p.vy*8)*dt
  else p.vy-=(19.6-13*nature.lift(p))*dt
  p.x=clamp(p.x+dt*p.vx,1,world.size-1);p.z=clamp(p.z+dt*p.vz,1,world.depth-1)
  p.y=Math.min(620,p.y+p.vy*dt)
  g.spaceTime.motion(p,dt)
  world.pushOut(p)
  const ceiling=strata.ceiling(p.x,p.z)
  if(p.y<=ceiling&&p.y+1.92>ceiling){p.y=ceiling-1.92;p.vy=Math.min(p.vy,0)}
  const level=world.water.level(p.x,p.z)
  const floor=Math.max(p.flying||world.water.frozen(p.x,p.z)?level:-Infinity,strata.floor(p.x,p.z,p.y))+(p.flying?.66:0)
  if(level>floor&&p.y<level&&g.time>=(p.nextSplash||0)&&(p.vy<-2||Math.abs(p.vx)+Math.abs(p.vz)>1)){
   world.ripple(p.x,p.z,Math.min(.8,.17+Math.abs(p.vy)*.03),1.3);p.nextSplash=g.time+.38
  }
  if(p.y<floor){p.y=floor;p.vy=Math.max(0,p.vy)}
 }
 const project=createProjection(g,dir,hero)
 const boss=document.createElement('div');boss.id='boss';$('hud').appendChild(boss)
 function draw(dt,prime=false){
  input()
  // Keep collision probes closer than the traveller's 0.8 m diameter.
  // Include residual speed when leaving boost and simultaneous rise.
  const speed=Math.hypot(p.vx,p.vy,p.vz)
  const target=p.flying?(p.boost?147:63):10
  const peak=speed+Math.max(0,target-speed)*(1-Math.exp(-dt*5))
  const steps=Math.max(2,Math.ceil(peak*dt/.66))
  for(let i=0;i<steps;i++)move(dt/steps)
  project()
  const sim=dt
  g.time+=sim;g.shake*=Math.exp(-dt*7)
  const spell=g.activeSpell||g.key
  const gesture=spell==='wildgravity'?'gather':spell==='wildstorm'?'storm':spell
  hero.step(dt,g.time,p,g.casting,catalog.get(spell).color,gesture,world,strata,field,g.weather)
  g.updateMagic(sim)
  const sceneTime=g.spaceTime.sceneryTime(g.time)
  g.wetness=biome==='snow'?0:rainFilm(g.wetness,g.rain,light.night,sim)
  g.sound.step()
  world.water.step(sim,field,grains.emit,meadow.scorch,g.shower)
  world.step(sim,field)
  rocks.step(sim,field)
  timberShade?.step(camera.position)
  dust(sim,camera,field,g.time,g.weather)
  const targetBoss=guardian.position
  const bossTime=guardian.active?sim*g.spaceTime.pace(targetBoss.x,targetBoss.y,targetBoss.z):sim
  guardian.step(bossTime,g.time,p,g.guard>0,visuals.burst)
  if(p.health<=0){g.journey(512,512);g.guard=1.5;note('You fell · back in the meadow')}
  life.step(sim,g.time,p,field,g.period,g.rain)
  light.step(dt,sceneTime,p,camera,g.period,g.weather,g.power,g.nature,prime,g.wetness,field)
  meadow.night(light.night)
  meadow.step(sim,sceneTime,p,field,camera)
  petals.step(sim,g.time,p,field)
  grains.step(sim,g.time,p,field,g.weather)
  visuals.step(sim,g.time,p,field,g.casting?gesture:'')
  renderer.info.reset()
  light.reflection?.capture(camera)
  renderer.render(scene,camera)
  g.frame++
  if(reveal&&g.time>=reveal){reveal=0;$('hud').hidden=false;note('Try Gather on the fallen blocks · Practice only')}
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
  petals.emit(p.x,p.y+1.5,p.z-4,0xeabab0,1)
  g.casting=true
  draw(1/30,true)
  await renderer.backend.device?.queue.onSubmittedWorkDone()
  grains.clear();petals.clear();rocks.restore(keep);dust(10,camera,field)
  visuals.step(10,0,p,{...field,mode:'idle'})
  g.casting=false
 }
 if(garden){
  // An interactive, unsaved introduction using the real spells. Start
  // the bridge with its two endpoints, then let the live current take it.
  const place=(id,x,z,r)=>nature.cast(id,{x,z,y:0},r,1,g)
  place('lanterns',562,510,17);place('lanterns',550,507,14)
  place('swarm',556,512,17)
  if(g.period===2)place('aurora',557,512,18)
  place('bridge',566,494,20);place('bridge',538,494,20)
  place('vent',558,501,14)
 }
 if(driftwood){
  // Start in motion. Reuse the real split timber pool, impact spray
  // and water currents so Gather can recover every piece at the shore.
  world.breakWood(560.8,2.2,511,1.6,-.65,-.3,3.8,.33,false,.34)
  world.breakWood(566.3,1.4,508,.45,-.9,.32,3.2,.22,false,1.1)
  world.breakWood(569.7,3.4,511,-.93,-.4,-1.15,2.1,.27,false,-.54)
  world.breakWood(563.4,4.4,505,.9,-.33,.64,2.6,.18,true,1.9)
 }
 if(practiceHouse){
  g.journey(practiceHouse.x-14.5,practiceHouse.z+5.5)
  Object.assign(p,{y:practiceHouse.y+6.1,yaw:Math.PI/2,pitch:-.16})
  const action=document.createElement('button')
  action.id='sever-keep'
  action.innerHTML='<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M8 17V9L6 7V3h4v3h4V3h4v3h4V3h4v4l-2 2v2M24 17v7l2 4H6l2-4v-1M3 23l26-12"/></svg>Sever the keep'
  document.body.appendChild(action)
  action.onclick=()=>{
   const keep=world.structures.summon,reach=g.radius
   action.remove();g.cancel()
   g.aim.set(keep.x,keep.y+2.05,keep.z)
   g.radius=8;g.cast('shear');g.release();g.radius=reach
   reveal=g.time+3.6
  }
 }
 draw(1/30);window.wild=g
 $('load').hidden=true;$('hud').hidden=bench||breach
 if(!bench&&!breach)note(garden?'Moon garden · Try a gust across the water · Practice only':
  outlook?'Drag to follow the clouds · Practice only':
  driftwood?'Hold Gather to lift the logs · Flick to throw · Practice only':
  shore?'Hold Gather, then swipe up to throw across the water · Practice only':
  afterRain?'After the storm · Practice only':'Drag to look · Open Spells to choose a power')
 addEventListener('pagehide',()=>{g.cancel();g.save()})
 addEventListener('visibilitychange',()=>{if(document.hidden&&!bench){g.cancel();g.save()}})
 requestAnimationFrame(loop);if(bench)runBench(g)
}
start().catch(fail)
