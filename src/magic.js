import * as T from 'three/webgpu'
import {createSpaceTime} from './space-time.js'
import {gravityFields,gravityLevel,movingFronts,localPatch,flyingFire,thunderhead} from './field-powers.js'
import {catalog} from './controls.js'
import {packedRadius,sweepThrow} from './throw.js'
import {traverse,clearGate} from './rift.js'
const rate=x=>Math.max(0,Math.min(1,x))
const ground=(world,q)=>world.height(q.x,q.z)
const surface=(w,q)=>Math.max(ground(w,q),w.water.level(q.x,q.z))
const actions={gather:'gather',wildgravity:'gather',hole:'gather',whirl:'whirl',lift:'lift',crush:'crush',push:'push',fire:'fire',rain:'rain',ice:'ice',storm:'rain'}
const waits={sun:.78,wave:.85}
export function magic(g){
 const {p,world:w,meadow:m,field:f,grains,visuals:fx,guardian:boss,aim}=g
 const clock=g.spaceTime=w.spaceTime=createSpaceTime(g)
 const gravity=w.gravity=gravityFields(),fronts=movingFronts(g)
 const fire=g.fireballs=flyingFire(g,impact)
 const head=g.thunderhead=thunderhead(g,downstroke)
 const core=new T.Vector3(),heavyMotion=new T.Vector3()
 let heavy=0,heft=0,intake=0
 const wind=new T.Vector3(),strike=new T.Vector3(),velocity=new T.Vector3()
 let guiding=''
 let steer=null,wide=0,blade=0,whole=false,vacuum=0,windLife=0,windMode=''
 const gale={},sink={},storms=[],mist={}
 const focus={x:0,z:0,r:0},squall={x:0,z:0,r:0,life:0},cold={x:0,z:0,r:0,life:0}
 function setArea(area,q,r,life){
  area.x=q.x;area.z=q.z;area.r=r;area.life=life
 }
 function focusField(area,limit){
  // The real centre still drives the airborne grains over the full disk.
  f.centreX=area.x;f.centreZ=area.z;f.reach=area.r
  localPatch(f,area,p,limit)
  f.y=surface(w,f)+.5
 }
 let carried=0,intakeX=0,intakeZ=0
 function spill(x=intakeX,z=intakeZ){
  if(!carried)return
  const radius=Math.max(3,Math.sqrt(carried)*.82)
  if(!w.water.pour(x,z,radius,carried))w.water.pour(intakeX,intakeZ,radius,carried)
  w.ripple?.(x,z,.48,radius);carried=0
 }
 let held='',age=0,releaseAt=0,send=false,travel=0,duration=0,flight=0,delay=0,undo=null
 let latch=false,a=null,b=null,loop=false,reentry=0,storm=0,cloud=0,torch=0,hot=0,arc=0,chain=0
 const shower=g.shower={x:0,z:0,radius:0,strength:0}
 const ball=new T.Vector3(),arcDir=new T.Vector3(),lastArc=new T.Vector3()
 const source=new T.Vector3(),target=new T.Vector3(),burn=new T.Vector3(),dir=new T.Vector3()
 const scheduled=[]
 let pendingTap=null
 g.cancelTap=()=>{pendingTap=null}
 function finishTap(){
  const t=pendingTap
  if(!t)return
  pendingTap=null
  if(t.id==='bolt')launch('bolt',t.q,t.u,t.r)
  else impact('crush',t.q,t.r,t.u)
 }
 const last=new T.Vector3().copy(p)
 let rippleDelay=0,ballRadius=0,loaded=false
 const hits=g.impacts={conduction:0,ground:0,wall:0,water:0,guardian:0,roof:0}
 const lamp=new T.Mesh(new T.SphereGeometry(1,18,12),new T.MeshBasicMaterial({color:0xffe5a6}))
 const flare=new T.Sprite(new T.SpriteMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
 const cv=document.createElement('canvas');cv.width=cv.height=96
 const ctx=cv.getContext('2d'),fade=ctx.createRadialGradient(48,48,0,48,48,48)
 fade.addColorStop(0,'#fff4bb');fade.addColorStop(.19,'#ffac45aa');fade.addColorStop(1,'#ff740000')
 ctx.fillStyle=fade;ctx.fillRect(0,0,96,96);flare.material.map=new T.CanvasTexture(cv)
 lamp.add(flare);flare.scale.set(13,13,1);g.scene.add(lamp)
 const power=g.power={x:0,y:0,z:0,intensity:0,distance:0}
 function backup(){if(!g.bench)undo={land:w.save(true),period:g.period,nature:g.nature.save(),plants:m.save(),rocks:g.rocks.save(),strata:g.strata.save()}}
 function undoMagic(){
  if(!undo){g.note('Cast a spell first');return}
  grains.clear?.();w.restore(undo.land);m.restore(undo.plants);g.nature.restore(undo.nature)
  g.period=undo.period;g.rocks.restore(undo.rocks);g.strata.restore(undo.strata)
  undo=null;fronts.clear();fire.clear();head.clear();gravity.reset();scheduled.length=storms.length=0
  pendingTap=null;hot=storm=vacuum=windLife=cloud=squall.life=cold.life=arc=0;g.note('Last change undone')
 }
 g.undoMagic=undoMagic
 // A late slide sends the already gathered mass from where it is. The
 // thumb pilots it until lift-off, without moving the launch point to a
 // fresh point on the camera ray or firing again on pointer-up.
 g.steer=v=>{
  if(v?.send&&!v.early&&age>0&&(held==='gather'||held==='whirl')){
   const id=held
   release(true,v)
   guiding=g.activeSpell=id;g.casting=true
  }
  steer=v
 }
 function pilot(dt){
  if(!guiding)return
  age+=dt
  if(guiding==='whirl'&&windLife>0){
   const extra=Math.max(0,3+Math.min(22,age*2.4)-gale.life)
   windLife+=extra;gale.life+=extra
  }
  if(!steer?.send)return
  const u=rate(steer.strength??1)
  if(guiding==='whirl'&&windLife>0){
   orient(steer);dir.y=0;dir.setLength(10+12*(.37+.63*u))
   velocity.copy(wind).multiplyScalar(gale.v).lerp(dir,1-Math.exp(-dt/.12))
   gale.v=velocity.length()
   wind.copy(velocity).normalize()
  }else if(guiding==='gather'&&travel>0&&f.mode==='throw'){
   orient(steer)
   dir.multiplyScalar((39+(.37+.63*u)*16)*(.64+.36*u))
   velocity.set(f.dx,f.dy,f.dz).multiplyScalar(flight).lerp(dir,1-Math.exp(-dt/.15))
   flight=velocity.length()
   dir.copy(velocity).normalize()
   f.dx=dir.x;f.dy=dir.y;f.dz=dir.z
  }
 }
 function orient(gesture){
  g.camera.getWorldDirection(dir)
  if(gesture?.send){
   const s=Math.sin(gesture.angle),c=Math.cos(gesture.angle),x=dir.x,z=dir.z
   dir.x=c*x-s*z;dir.z=s*x+c*z
  }
 }
 function debris(q,r){
  const type=w.biome==='snow'?'snow':w.biome==='dunes'?'sand':'dust'
  grains.emit(q.x,q.y+.2,q.z,type,Math.round(550*r),11+r)
 }
 // Connected cells are selected before the impulse can break ice or
 // evaporate a channel. One strike can shock a guardian at most once.
 function discharge(q,r){
  if(Math.abs(q.y-surface(w,q))>r)return false
  g.nature.charge(q.x,q.z,r*1.5)
  if(!w.water.liquid(q.x,q.z))return false
  const end=new T.Vector3()
  let shock=false
  hits.conduction+=w.water.conduct(q.x,q.z,r*1.64,(x,y,z)=>{
   end.set(x,y+.24,z)
   fx.burst('bolt',q,end,2,'#a6fbff')
   w.ripple?.(x,z,.27,3)
   g.nature.charge(x,z,4)
   if(!shock&&boss.active&&end.distanceTo(boss.position)<6&&q.distanceTo(boss.position)>r+4){
    boss.hit(x,y,z,5,12);shock=true
   }
  })
  return true
 }
 function impact(id,q,r,u){
  const level=w.water.level(q.x,q.z),wet=ground(w,q)<level&&q.y<level+1
  const flame=['sun','fireball','wave','bolt','orb'].includes(id)
  const touches=Math.abs(q.y-surface(w,q))<=r
  const conducted=id==='bolt'&&discharge(q,r)
  if(id==='bolt')w.flash?.(q.x,q.y,q.z)
  if(touches){
   if(flame&&!conducted&&w.water.heat(q.x,q.z,r,u))fx.burst('mist',q,q,r,'#e4fcff')
   w.water.splash(q.x,q.z,r,u)
   w.disturb?.(q.x,q.z,r+10,u)
  }
  fx.burst(wet?'splash':'explosion',q,q,r,wet?'#cdf5ff':'#ffab47')
  if(!wet){
   g.rocks.blast(q.x,q.y,q.z,r,u)
   g.strata.blast(q.x,q.y,q.z,r)
   w.damage(q.x,q.y,q.z,r,u)
   w.dust(q.x,q.y,q.z,u)
   m.damage(q.x,q.y,q.z,r,u,flame?'blast':'impact')
   debris(q,r)
   if(touches&&flame&&!conducted&&!w.water.level(q.x,q.z)){
    hot=4;burn.copy(q);burn.y=Math.max(q.y,w.height(q.x,q.z))+.5
    grains.emit(q.x,q.y+1,q.z,'fire',3000,16)
   }
  }else{
   w.ripple?.(q.x,q.z,Math.max(.24,u),r)
   grains.emit(q.x,level,q.z,'water',9000,17)
  }
  boss.hit(q.x,q.y,q.z,r,u*38)
  g.shake=Math.max(g.shake,u*.19)
 }
 // The hand seeds the cloud once. Further discharges connect the
 // moving cloud base to terrain, connected water or the first roof.
 function downstroke(sky,q,strength){
  // Do not charge a pool through an intact roof just above the water.
  const wet=q.y<=surface(w,q)+.05&&discharge(q,8)
  const power=.42+.58*strength
  fx.burst('bolt',sky,q,4.2+2.6*power,'#d2e7ff')
  w.flash?.(q.x,q.y,q.z)
  w.disturb?.(q.x,q.z,23,power)
  if(wet){
   w.ripple?.(q.x,q.z,power,6)
   w.water.splash(q.x,q.z,6,power)
   fx.burst('splash',q,q,3.5,'#bdddf6')
  }else{
   const r=2.6+1.7*power
   w.damage(q.x,q.y,q.z,r,power*.56)
   m.damage(q.x,q.y,q.z,r,power*.85,'blast')
   g.rocks.blast(q.x,q.y,q.z,r,power)
   if(Math.abs(q.y-w.height(q.x,q.z))<1){
    w.water.heat(q.x,q.z,r,.4*power)
    w.dust(q.x,q.y,q.z,power*.46)
   }
   grains.emit(q.x,q.y+.45,q.z,'ash',130,8)
  }
  boss.hit(q.x,q.y,q.z,8,14*power)
 }
 function launch(id,q,u,r){
  const color=catalog.get(id).color
  g.hero.palm(source)
  fx.burst(id,source,q,r,color)
  if(waits[id])scheduled.push({id,q:q.clone(),r,u,t:waits[id]})
  else impact(id,q,r,u)
 }
 function cast(id,seconds=Infinity,throwIt=false,variant=id){
  if(!catalog.has(id)||!catalog.has(variant))return
  // The input pad cancels a matching double before starting its alternate
  // cast. A different power must see the first impact in its undo snapshot.
  finishTap()
  if(held||guiding)cancel()
  steer=null;wide=g.rangeKey===id?g.wideRadius||0:0;whole=g.rangeKey===id&&g.whole
  if(whole&&wide)wide=Math.hypot(w.size,w.depth)+160
  blade=g.rangeKey===id?g.swordReach:0
  spill(f.x,f.z)
  g.key=id;held=variant;g.activeSpell=held;g.charge=age=0;releaseAt=seconds;send=throwIt;travel=delay=0;f.mode='idle'
  f.impact='';f.compact=heavy=heft=intake=0;loaded=false
  if(!['slow','rewind','space','light','day','localday','localnight','clear','door','loop','mist','guard'].includes(id))backup()
  if(id==='wildstorm'||id==='wildgravity'){
   g.hero.palm(source)
   core.copy(source)
   if(id==='wildstorm'){
    head.charge(aim,g.radius,0,0)
    target.copy(aim);target.y=surface(w,target)+96
    fx.burst('bolt',source,target,2.7,catalog.get(id).color)
   }else{
    g.camera.getWorldDirection(dir)
    target.copy(source).addScaledVector(dir,2.6)
    fx.burst('rift',source,target,1.4,catalog.get(id).color)
   }
  }
  target.copy(aim)
  g.casting=true
 }
 function cancel(){
  if(held==='wildstorm')head.clear()
  clock.cancel();steer=null;spill();guiding=held='';g.activeSpell='';g.casting=false
  travel=heavy=f.compact=0;f.mode='idle';f.strength=0;f.impact=''
 }
 function aimField(id,r){
  if(id==='hole'){
   target.copy(aim);target.y+=.7
  }else if(id==='gather'||id==='whirl'){
   const distance=id==='gather'?9:Math.min(25,r+6)
   target.set(p.x+dir.x*distance,p.y+2.9+dir.y*distance,p.z+dir.z*distance)
   const level=surface(w,target)
   target.y=id==='whirl'?level:Math.max(level+2.8,target.y)
  }else target.copy(aim)
  f.x=target.x;f.y=target.y;f.z=target.z
 }
 function release(flick=false,gesture){
  if(guiding){guiding=g.activeSpell='';g.casting=false;steer=null;return}
  if(!held)return
  const tap=age<.24&&!flick,early=flick&&gesture?.early
  let id=held
  const pull=id==='gather'&&early&&Math.abs(Math.cos(gesture.angle))<.66
  if(id==='gather'&&early&&!pull)id=Math.cos(gesture.angle)>0?'lift':'crush'
  else if(id==='gather'&&tap)id='crush'
  else if(id==='whirl'&&(early||tap))id='push'
  else if(id==='fire'&&flick&&!early)id='fireball'
  else if(id==='bloom'&&flick&&!early)id='grow'
  else if(id==='storm'&&tap)id='bolt'
  const u=.37+.63*(flick?(gesture?.strength??1):rate(age/2.2)),r=g.radius,q=target.copy(aim),c=catalog.get(id).color
  held='';g.activeSpell='';g.casting=false;steer=null
  g.hero.palm(source)
  orient(gesture)
  if(g.deferTap&&!flick&&(id==='bolt'||id==='crush')){
   pendingTap={id,q:q.clone(),u,r:id==='bolt'?Math.min(16,r*.55):r*.55,at:performance.now()+350}
   return
  }
  if(flick&&(id==='grow'||id==='fireball')){
   const d=id==='fireball'?(15+95*rate(gesture?.strength??1))/Math.max(.1,Math.hypot(dir.x,dir.z)):Math.min(110,source.distanceTo(q))
   q.copy(source).addScaledVector(dir,d)
   q.x=Math.max(1,Math.min(w.size-1,q.x));q.z=Math.max(1,Math.min(w.depth-1,q.z))
   q.y=surface(w,q)
  }
  f.dx=dir.x;f.dy=dir.y;f.dz=dir.z
  f.mode='idle';f.radius=r;f.reach=0
  if(id==='slow'||id==='rewind'||id==='space'){
   clock.release(id,age,gesture,source,q,dir);return
  }
  if(id==='fields'){
   const level=gravity.lay(q,r,gesture)
   g.note(['Weightless','Light gravity','Heavy gravity','Crushing gravity'][level]+' · 30 s')
   fx.burst('rift',source,q,Math.min(7,r*.3),c)
   if(level===3)impact('crush',q,r*.46,.85)
   f.mode=level<2?'lift':'crush';f.strength=.35
   f.x=q.x;f.y=q.y;f.z=q.z;travel=duration=.25;flight=0;return
  }
  if(!age&&(id==='hole'||id==='gather'||id==='whirl'))aimField(id,r)
  if(id==='hole'){
   spill(f.x,f.z)
   vacuum=g.key==='gather'?9:14
   Object.assign(sink,{x:f.x,y:f.y,z:f.z})
   fx.burst('rift',source,sink,4,c);return
  }
  if(id==='wildstorm'){
   head.release(dir,flick,rate(gesture?.strength??1))
   return
  }
  if(id==='wildgravity'){
   if(!age){g.note('Hold Nightfall Gravity to gather material');return}
   heavy=.53+.47*rate(age/1.35)
   const solids=(g.rocks.captured||0)+(w.structures.captured||0)
   heft=rate(carried/140+solids/36)
   loaded=loaded||solids>0
   f.mode=flick?'throw':'drift';f.strength=1;f.compact=heavy
   ballRadius=packedRadius(r,heavy)
   travel=duration=flick?1.85:3.1
   flight=flick?(35+20*heavy)*(.66+.34*rate(gesture?.strength??1))/(1+.16*heft):1.14
   heavyMotion.copy(dir).multiplyScalar(flight)
   return
  }
  if(id==='gather'){
   // A sideways pull draws material into the point under the reticle.
   // Releasing it lets the pieces coast without launching a gust.
   if(pull){f.x=q.x;f.y=q.y;f.z=q.z;flick=false}
   if(!age){g.note('Hold Gather to collect material');return}
   ballRadius=packedRadius(r,f.strength)
   loaded=loaded||g.rocks.captured>0||w.structures.captured>0
   f.mode=flick?'throw':'drift'
   travel=duration=flick?1.1:2.1
   flight=flick?(39+u*16)*(.64+.36*(gesture?.strength??1)):1.25
   f.strength=1
   return
  }
  if(id==='whirl'||id==='push'){
   windMode=id;windLife=id==='push'?1.7:3+Math.min(22,age*2.4)
   wind.copy(dir);wind.y=0;wind.normalize()
   const at=id==='push'?p:wide&&age?focus:f
   Object.assign(gale,{x:at.x,y:f.y+1,z:at.z,r:wide||r,u,v:id==='push'?25:flick?10+12*u:1.2,life:windLife})
   return
  }
  if(id==='light'){
   torch=18+20*g.charge;lamp.position.copy(q);lamp.position.y+=1.8
   power.intensity=12+260*g.charge*g.charge;power.distance=r*(1+11*g.charge*g.charge)
   power.vx=flick?dir.x*55*u:0;power.vz=flick?dir.z*55*u:0
   fx.burst('heal',source,lamp.position,1.5,c);return
  }
  if(id==='localday'||id==='localnight'||id==='clear'){
   power.zone=id==='clear'?null:{x:q.x,z:q.z,radius:r,period:id==='localday'?0:2}
   fx.burst('rift',source,q,r*.18,c);return
  }
  if(id==='day'){g.period=(g.period+1)%3;return}
  if(id==='guard'){g.guard=1.5;fx.burst('guard',source,source,2,c);return}
  if(id==='mist'){
   cloud=tap?4:11+8*u
   Object.assign(mist,{x:q.x,z:q.z,r:wide||r})
   if(flick)fronts.add('mist',q,dir,r,2*r,u)
   fx.burst('mist',source,q,r,c);return
  }
  if(id==='storm'){
   if(flick){fronts.add('storm',q,dir,Math.max(12,r),Math.min(120,30+age*21),u);return}
   if(storms.length===3)storms.shift()
   const life=45+75*rate(age/5)
   storms.push({x:q.x,z:q.z,r:wide||r,life,span:life,flash:0})
   return
  }
  if(id==='keep'){w.raise(q.x,q.z);fx.burst('heal',source,q,8,c);return}
  if(id==='loop'||id==='door'){
   latch=false;const pos=q.clone();pos.y=surface(w,pos)+(id==='door'?2.35:.24)
   pos.facing=p.yaw
   if(id==='loop'){a=pos;b=a.clone();b.y+=18+r;loop=true}
   else if(!a||b){a=pos;b=null;loop=false;g.note('Aim somewhere else for the second rift')}
   else b=pos
   fx.portals(a,b,loop);fx.burst('rift',source,pos,3,c);return
  }
  if(['heal','grow','giant','bloom'].includes(id)){
   if(id==='heal'){w.repair(q.x,q.z,r);g.strata.blast(q.x,q.y,q.z,r,true);p.health=100}
   if(wide)m.wideBloom(q.x,q.z,whole?Math.hypot(w.size,w.depth):wide,id)
   else m.bloom(q.x,q.z,r,id==='giant')
   if(id==='grow')fronts.add(id,q,dir,r*.6,68,u)
   fx.burst('heal',source,q,r,c);grains.emit(q.x,q.y+.5,q.z,'petal',2200,7);return
  }
  if(id==='split'){
   const reach=whole?Math.hypot(w.size,w.depth):blade||600
   fronts.add('split',p,dir,r,reach,u,g.cutDepth||30)
   fx.burst('shear',source,q,18,c);return
  }
  if(['shear','dash','slash'].includes(id)){
   const size=id==='slash'?blade||25:Math.min(r*.56,16)
   if(id==='dash'){
    const length=blade||40
    q.copy(source).addScaledVector(dir,length)
    q.x=Math.max(1,Math.min(w.size-1,q.x));q.z=Math.max(1,Math.min(w.depth-1,q.z))
    for(let d=2;d<length;d+=3){
     const x=p.x+dir.x*d,z=p.z+dir.z*d
     if(x<1||z<1||x>=w.size-1||z>=w.depth-1)break
     const y=Math.max(w.height(x,z)+1.2,source.y+dir.y*d)
     w.slice(x,y,z,3.3,dir.z,-dir.x);m.damage(x,y,z,3,1,'cut',dir.x,dir.z)
    }
    p.x=q.x;p.z=q.z;p.y=Math.max(p.flying?q.y:0,w.height(p.x,p.z),w.water.level(p.x,p.z))
    w.pushOut(p);q.set(p.x,p.y+1,p.z)
   }
   if(id==='slash')q.set(p.x,p.y+1.1,p.z)
   fx.burst('shear',source,q,size,c)
   const cut=w.slice(q.x,q.y,q.z,size,dir.z,-dir.x)
   if(!cut&&id==='shear'){g.rocks.blast(q.x,q.y,q.z,size*.52,.48);g.strata.blast(q.x,q.y,q.z,size*.52);w.damage(q.x,q.y,q.z,size*.52,.48)}
   m.damage(q.x,q.y,q.z,size,1,'cut',dir.x,dir.z);debris(q,Math.min(25,size));boss.hit(q.x,q.y,q.z,size,28)
   return
  }
  if(id==='fireball'){
   const shot=fire.launch(source,q,r,u)
   fx.burst('fireball',source,q,shot.blast,c,shot)
   return
  }
  if(id==='sun'||id==='wave'){launch(id,q,u,r*u*(id==='sun'?.93:.58));return}
  if(id==='bolt'){launch('bolt',q,u,Math.min(16,r*.55));return}
  if(id==='orb'){
   arc=14;chain=0;ball.copy(source);arcDir.copy(dir);return
  }
  if(id==='lance'){if(!age)launch(id,q,.34,2.6);return}
  if(flick&&['rain','ice','fire'].includes(id)){
   const reach=id==='ice'?Math.max(8,wide||r):id==='rain'&&wide?wide:Math.min(138,2*r)
   fronts.add(id,q,dir,id==='ice'?r:Math.min(13,r*.5),reach,u)
   fx.burst(id==='ice'?'ice':id==='rain'?'splash':'wave',source,q,r,c);return
  }
  if(id==='crush'){impact(id,q,r*.55,u);return}
  if(id==='fire'&&Math.abs(q.y-surface(w,q))<=r&&ground(w,q)>=w.water.level(q.x,q.z)){burn.copy(q);hot=6}
  if(id==='out'||id==='rain'){if(hot&&burn.distanceTo(q)<r){fx.burst('mist',burn,burn,6,'#ffffe9');hot=0}}
  if(id==='ice'){
   w.water.freeze(q.x,q.z,r)
   if(wide)setArea(cold,q,wide,14+12*u)
  }
  if(id==='out')quench(q,r)
  if(id==='rain'){
   if(wide)setArea(squall,q,wide,6+18*u)
   else w.water.rain(q.x,q.z,r,.12)
  }
  if(id==='ice'||id==='out'||id==='rain'){
   if(ground(w,q)<0&&q.y<2)w.ripple?.(q.x,q.z,u,r)
   fx.burst(id==='ice'?'ice':id==='out'?'mist':'splash',source,q,r,c)
  }
  if(actions[id]){
   Object.assign(f,{x:q.x,y:q.y,z:q.z,mode:actions[id],strength:u});travel=duration=.42+u*.51;flight=0
  }
 }
 function quench(q,r){
  fire.quench(q,2*r)
  const rr=r*r
  for(const k of w.water.fire.keys()){
   if((k%w.cols*2-q.x)**2+(Math.floor(k/w.cols)*2-q.z)**2<rr)w.water.fire.delete(k)
  }
  if(burn.distanceTo(q)<r)hot=0
 }
 g.strike=(x,z,r,u)=>{
  strike.set(x,0,z);strike.y=surface(w,strike)
  g.hero.palm(source)
  fx.burst('bolt',source,strike,6,'#cbe3ff')
  w.flash?.(x,strike.y,z)
  discharge(strike,Math.min(13,r))
  boss.hit(x,strike.y,z,10,10+5*u)
 }
 function step(dt){
  if(pendingTap&&performance.now()>=pendingTap.at)finishTap()
  const r=g.radius
  gravity.step(dt);clock.step(dt);fronts.step(dt);pilot(dt)
  if(vacuum>0){
   vacuum-=dt
   if(vacuum<=0)impact('hole',sink,22,2.45)
  }
  if(windLife>0){
   windLife-=dt
   gale.x+=wind.x*gale.v*dt;gale.z+=wind.z*gale.v*dt
   gale.y=surface(w,gale)+.55
  }
  f.impact='';f.downpour=false;f.reach=f.compact=0;rippleDelay-=dt
  g.guard=Math.max(0,g.guard-dt);g.slow=Math.max(0,g.slow-dt)
  if(held){
   age+=dt
   const dense=held==='wildgravity'
   const u=rate(age/(dense?1.35:2.2))
   g.charge=u
   // A launch direction chosen on the pad must not swing the packed
   // mass around the player before release.
   orient(dense?null:steer)
   let mode=actions[held]||'idle'
   // The first touch in a double must not rip grass out, extract
   // material or change the weather while the gesture is undecided.
   const choosing=age<.24&&!steer?.send&&(held==='gather'||held==='storm')
   if(choosing)mode='idle'
   if(r<5.2&&age>=2.2&&!steer?.send){
    if(held==='gather'){spill();held=g.activeSpell='hole'}
    if(held==='bloom')held=g.activeSpell='giant'
   }
   if(dense){
    g.hero.palm(source)
    target.copy(source).addScaledVector(dir,9)
    target.y=Math.max(target.y+1.1,surface(w,target)+2.8)
    core.lerp(target,1-Math.exp(-dt*13))
    f.x=core.x;f.y=core.y;f.z=core.z
   }else aimField(held,r)
   if(held==='wildstorm')head.charge(aim,r,age,dt)
   if(held==='slow'||held==='rewind'||held==='space')clock.hold(held,age,steer,g.hero.palm(source),aim,dir)
   if(held==='out')quench(aim,r)
   if(held==='fields')mode=gravityLevel(steer)<2?'lift':'crush'
   if(steer?.send&&steer.early){
    if(held==='whirl')mode='push'
    if(held==='gather'){
     if(Math.abs(Math.cos(steer.angle))<.66){f.x=aim.x;f.y=aim.y;f.z=aim.z}
     else mode=Math.cos(steer.angle)>0?'lift':'crush'
    }
   }
   if(held==='hole'){
    if((delay-=dt)<=0){delay=.16;fx.burst('rift',target,target,Math.min(4,r*.18),'#aa78ff')}
   }
   const reach=dense?Math.min(82,2+r*(1.16+.8*u)):r
   if((dense||held==='gather')&&mode==='gather'&&f.y-surface(w,f)<=reach){
    loaded=true
    if(!carried){intakeX=f.x;intakeZ=f.z}
    const room=Math.max(0,(dense?Math.min(300,r*r*.4):Math.min(180,r*r*.22))-carried)
    intake+=dt
    if(room&&(!dense||intake>=.1||age===dt)){
     carried+=w.water.take(f.x,f.z,Math.max(3,r*(dense?.7:.55)),Math.min(room,intake*r*(dense?3.2:1.83)))
     intake=0
    }
   }
   f.mode=mode;f.dx=dir.x;f.dy=dir.y;f.dz=dir.z;f.radius=r;f.strength=.48+.52*u
   if(dense){f.compact=.53+.47*u;f.radius=reach;f.strength=.76+.24*u}
   if(held==='gather'&&mode==='gather')f.radius=r*(1+.85*rate(age/4.7))
   if(held==='hole'){f.radius=32+118*u;f.reach=32+288*u;f.centreX=f.x;f.centreZ=f.z}
   if(wide&&(held==='whirl'||held==='push'||held==='rain'||held==='ice')){
    setArea(focus,f,wide,0)
    focusField(focus,held==='whirl'||held==='push'?125:50)
    if(held==='rain')f.downpour=true
   }
   if(!dense&&steer?.send&&steer.early)f.strength=.12+.88*steer.strength
   if(held==='light'){
    torch=45;lamp.position.copy(aim);lamp.position.y+=2.6
    power.vx=power.vz=0;power.intensity=12+260*u*u;power.distance=r*(1+11*u*u)
   }
   if(held==='storm'){shower.radius=r;f.downpour=true}
   if(held==='lance'&&(delay-=dt)<=0){launch('lance',aim,.3,2.6);delay=.42}
   if(age>=releaseAt)release(send)
  }else if(travel>0){
   const step=Math.min(travel,heavy?dt*clock.pace(f.x,f.y,f.z):dt)
   if(heavy&&f.mode==='throw'){
    // The swept segment uses the midpoint velocity. Heavy loads depart
    // slower, local gravity changes their arc, and time can hold them aloft.
    const dv=9.8*step*gravity.weight(f.x,f.z)
    dir.copy(heavyMotion);dir.y-=.5*dv
    flight=dir.length();dir.normalize()
    heavyMotion.y-=dv
    f.dx=dir.x;f.dy=dir.y;f.dz=dir.z
   }
   const dist=step*flight
   travel=Math.max(0,travel-step);f.strength=rate(travel/duration*1.4)
   f.compact=heavy*f.strength
   const contact=f.mode==='throw'&&loaded?sweepThrow(w,g.strata,boss,f,dir,dist,ballRadius*(.45+.55*f.strength),target):''
   if(contact){
    if(contact!=='exit'){
     hits[contact]++
     f.x=target.x;f.y=target.y;f.z=target.z;f.impact=contact
     if(carried>2){
      spill(target.x,target.z);fx.burst('splash',target,target,6,'#80caff')
      grains.emit(target.x,target.y+.22,target.z,'water',4700,11)
      boss.hit(target.x,target.y,target.z,6,12)
     }else if(heavy)impact('throw',target,Math.min(18,f.radius*(.55+.21*heavy)),.8+.47*heavy+.36*heft)
     else impact('throw',target,Math.min(f.radius*.55,14),.8)
    }
    spill(f.x,f.z);f.strength=travel=0
   }else{
    f.x+=f.dx*dist;f.z+=f.dz*dist;f.y+=f.dy*dist
    if(!travel)spill(f.x,f.z)
    if(f.mode==='whirl')f.y=surface(w,f)
   }
  }else{f.mode='idle';f.strength=0}
  if(arc>0){
   arc-=dt;chain-=dt;lastArc.copy(ball)
   ball.addScaledVector(arcDir,dt*14);ball.y=Math.max(ground(w,ball)+2,ball.y)
   fx.burst('lance',lastArc,ball,.45,'#d0eaff')
   if(chain<=0){
    chain=.42;const victim=boss.active&&ball.distanceTo(boss.position)<r
    if(victim)target.copy(boss.position)
    else{target.set(ball.x+Math.sin(arc*4)*5,0,ball.z+Math.cos(arc*5)*5);target.y=surface(w,target);discharge(target,5)}
    fx.burst('bolt',ball,target,3,'#b1dcff');boss.hit(target.x,target.y,target.z,4,9)
    grains.emit(target.x,target.y+.2,target.z,'ice',240,6)
   }
  }
  if(f.mode==='idle'&&vacuum>0){
   f.x=sink.x;f.y=sink.y;f.z=sink.z;f.mode='gather';f.radius=103+43*rate(vacuum/6);f.strength=1
   f.reach=320;f.centreX=f.x;f.centreZ=f.z
  }else if(f.mode==='idle'&&windLife>0){
   f.x=gale.x;f.y=gale.y;f.z=gale.z;f.mode=windMode;f.radius=Math.min(125,gale.r)
   if(gale.r>125)focusField(gale,125)
   f.strength=gale.u*rate(windLife*2/gale.life);f.dx=wind.x;f.dy=0;f.dz=wind.z
  }
  storm=0
  if(cold.life>0){
   cold.life-=dt
   if(f.mode==='idle'&&localPatch(f,cold,p,50)){
    f.mode='ice';f.strength=rate(cold.life*.3);f.y=surface(w,f)
   }
  }
  if(squall.life>0)squall.life-=dt
  if(held==='rain'&&wide)setArea(squall,aim,wide,1)
  if(squall.life>0&&localPatch(shower,squall,p,50))storm=rate(squall.life)*(.36+.64*Math.pow(50/squall.r,.36))
  for(let i=storms.length-1;i>=0;i--){
   const s=storms[i],tick=dt*clock.pace(s.x,w.height(s.x,s.z),s.z)
   s.life-=tick
   if(s.life<=0){storms.splice(i,1);continue}
   s.x+=.6*tick;s.z+=.33*tick
   const fade=rate(s.life/(.4*s.span)),distance=Math.hypot(p.x-s.x,p.z-s.z)
   const weight=fade*rate(1.45-distance/Math.max(180,s.r*1.3))
   if(weight>storm){
    storm=weight;localPatch(shower,s,p,50)
   }
   if((s.flash-=tick)<=0){
    s.flash=1.05+Math.random()*1.6
    const arc=g.time*3,span=.61*Math.min(120,s.r)
    g.strike(s.x+Math.sin(arc)*span,s.z+Math.cos(arc)*span,9,fade)
   }
  }
  if(held==='storm'&&(age>=.24||steer?.send)){
   storm=Math.max(storm,.32+.68*rate(age/5))
   setArea(focus,aim,wide||r,0);localPatch(shower,focus,p,50)
  }
  if(head.mode!=='idle'){
   head.step(dt)
   const distance=Math.hypot(p.x-head.x,p.z-head.z)
   const weight=head.strength*rate(1.5-distance/Math.max(165,head.r*2))
   if(weight>storm){
    storm=weight;localPatch(shower,head,p,50)
   }
   // Rainfall continues through the separate shower record. In gusts
   // only, drive trees, loose stones, waves and already airborne grains.
   if(f.mode==='idle'&&head.gust>.32){
    f.mode='push';f.downpour=true;f.strength=head.gust*.73
    f.x=head.x;f.z=head.z;f.y=surface(w,head)+2
    f.radius=Math.min(head.r,44);f.dx=head.wx;f.dy=.09;f.dz=head.wz
   }
  }
  if(storm>0&&f.mode==='idle'){
   f.mode='rain';f.downpour=true;f.x=shower.x;f.z=shower.z;f.y=surface(w,f)+2
   f.radius=shower.radius;f.strength=.9*storm
  }
  if(hot>0){
   hot-=dt
   if(w.water.level(burn.x,burn.z)>ground(w,burn)||f.mode==='rain'&&burn.distanceTo(f)<f.radius)hot=0
   if(hot>0&&g.frame%3===0)grains.emit(burn.x,burn.y,burn.z,'fire',144,4)
  }
  if(rippleDelay<=0&&(f.mode==='whirl'||f.mode==='gather'||f.mode==='push'||f.mode==='rain')&&
    Math.abs(f.y-surface(w,f))<=f.radius&&w.water.liquid(f.x,f.z)){
   w.ripple?.(f.x,f.z,.18+.31*f.strength,Math.min(12,f.radius*.48));rippleDelay=.52
  }
  for(let i=scheduled.length-1;i>=0;i--){
   const ev=scheduled[i]
   if((ev.t-=dt)<=0){impact(ev.id,ev.q,ev.r,ev.u);scheduled.splice(i,1)}
  }
  g.nature.step(dt,g.time,p,f,g.period,g)
  if(cloud>0)cloud-=dt
  g.rain=shower.strength=storm
  if(windLife>0){
   gale.mode=windMode;gale.radius=gale.r;gale.dx=wind.x;gale.dz=wind.z
   gale.strength=gale.u*rate(windLife*2/gale.life)
  }
  fire.step(dt,windLife>0?gale:null,vacuum>0?sink:null)
  if(cloud>0){
   mist.x+=dt*1.1;mist.z+=dt*.45
   if(f.mode==='fire'||f.mode==='ice')cloud-=dt*3
  }
  g.weather=Math.max(g.rain,cloud>0?rate(cloud*.4)*rate(1.5-Math.hypot(p.x-mist.x,p.z-mist.z)/(mist.r+28)):0)
  reentry-=dt
  if(latch&&clearGate(p,a)&&clearGate(p,b))latch=false
  if(a&&b&&!latch&&reentry<=0){
   if(loop){
    const entry=Math.abs(p.y-a.y)<1.9?a:Math.abs(p.y-b.y)<1.9?b:null
    if(entry&&Math.hypot(p.x-entry.x,p.z-entry.z)<3.8){
     const other=entry===a?b:a
     p.x=other.x;p.z=other.z;p.y=other.y-2.4;p.flying=false;p.vy=-12
     reentry=.28
    }
   }else if(traverse(p,last,a,b,w,g.strata)||traverse(p,last,b,a,w,g.strata)){
    latch=true;reentry=.28
   }
  }
  last.copy(p)
  torch-=dt;lamp.visible=torch>0
  if(lamp.visible){
   if(held!=='light'){
    const drag=Math.exp(-1.35*dt)
    lamp.position.x+=power.vx*(1-drag)/1.35;lamp.position.z+=power.vz*(1-drag)/1.35
    power.vx*=drag;power.vz*=drag
    const floor=surface(w,lamp.position)
    lamp.position.y=Math.max(floor+.86,lamp.position.y+(floor+1.85-lamp.position.y)*(1-Math.exp(-dt*6)))
   }
   power.x=lamp.position.x;power.y=lamp.position.y;power.z=lamp.position.z
   lamp.scale.setScalar(.12+.28*Math.sqrt(power.intensity/272))
  }else{
   power.intensity=hot>0?24:0;power.x=burn.x;power.y=burn.y;power.z=burn.z;power.distance=14
  }
 }
 Object.assign(g,{cast,release,cancel,updateMagic:step,resetMagic(){
  pendingTap=null;clock.reset();gravity.reset();fronts.clear();fire.clear();head.clear();storms.length=0
  power.zone=null;vacuum=windLife=cold.life=squall.life=0;latch=false;reentry=0
  g.nature.restore(null);carried=0;cancel();a=b=undo=null;fx.portals(null,null,false)
  arc=storm=hot=cloud=torch=g.weather=g.rain=shower.strength=0;scheduled.length=0
 }})
}
