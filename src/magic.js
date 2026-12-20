import * as T from 'three/webgpu'
import {catalog} from './controls.js'
import {packedRadius,sweepThrow} from './throw.js'
import {traverse,clearGate} from './rift.js'
const rate=x=>Math.max(0,Math.min(1,x))
const ground=(world,q)=>world.height(q.x,q.z)
const surface=(w,q)=>Math.max(ground(w,q),w.water.level(q.x,q.z))
const actions={gather:'gather',hole:'gather',whirl:'whirl',lift:'lift',crush:'crush',push:'push',fire:'fire',rain:'rain',ice:'ice',frost:'ice',storm:'rain',out:'rain'}
const waits={sun:.78,fireball:.48,wave:.85}
export function magic(g){
 const {p,world:w,meadow:m,field:f,grains,visuals:fx,guardian:boss,aim}=g
 let carried=0,intakeX=0,intakeZ=0
 function spill(x=intakeX,z=intakeZ){
  if(!carried)return
  const radius=Math.max(3,Math.sqrt(carried)*.82)
  if(!w.water.pour(x,z,radius,carried))w.water.pour(intakeX,intakeZ,radius,carried)
  w.ripple?.(x,z,.48,radius);carried=0
 }
 let held='',age=0,releaseAt=0,send=false,travel=0,duration=0,flight=0,delay=0,undo=null
 let latch=false,a=null,b=null,loop=false,reentry=0,storm=0,cloud=0,flash=0,torch=0,hot=0,arc=0,chain=0
 const shower=g.shower={x:0,z:0,radius:0,strength:0}
 const ball=new T.Vector3(),arcDir=new T.Vector3(),lastArc=new T.Vector3()
 const source=new T.Vector3(),target=new T.Vector3(),burn=new T.Vector3(),dir=new T.Vector3()
 const scheduled=[]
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
 function launch(id,q,u,r){
  const color=catalog.get(id).color
  if(id==='sun')source.set(q.x+10,q.y+55,q.z-10)
  fx.burst(id,source,q,r,color)
  if(waits[id])scheduled.push({id,q:q.clone(),r,u,t:waits[id]})
  else impact(id,q,r,u)
 }
 function cast(id,seconds=Infinity,throwIt=false,variant=id){
  if(!catalog.has(id))return
  spill(f.x,f.z)
  g.key=id;held=variant;g.activeSpell=held;g.charge=age=0;releaseAt=seconds;send=throwIt;travel=delay=0;f.mode='idle'
  f.impact='';loaded=false
  if(!['slow','rewind','light','day','door','loop','mist','guard'].includes(id))backup()
  target.copy(aim)
  g.casting=true
 }
 function cancel(){spill();held='';g.activeSpell='';g.casting=false;travel=0;f.mode='idle';f.strength=0;f.impact=''}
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
  if(!held)return
  const id=flick&&catalog.has(gesture?.id)?gesture.id:held,u=.37+.63*rate(age/1.55),r=g.radius,q=target.copy(aim),c=catalog.get(id).color
  held='';g.activeSpell='';g.casting=false
  source.set(p.x,p.y+1.25,p.z)
  g.camera.getWorldDirection(dir)
  if(flick&&gesture&&['gather','whirl','push','grow','fireball'].includes(id)){
   const s=Math.sin(gesture.angle),c=Math.cos(gesture.angle),x=dir.x,z=dir.z
   dir.x=c*x-s*z;dir.z=s*x+c*z
   if(id==='grow'||id==='fireball'){
    const d=source.distanceTo(q)
    q.copy(source).addScaledVector(dir,d)
    q.x=Math.max(1,Math.min(w.size-1,q.x));q.z=Math.max(1,Math.min(w.depth-1,q.z))
    q.y=Math.max(w.height(q.x,q.z),w.water.level(q.x,q.z))
   }
  }
  f.dx=dir.x;f.dy=dir.y;f.dz=dir.z
  f.mode='idle';f.radius=r
  if(g.nature.cast(id,q,r,u,g)){
   fx.burst('heal',source,q,Math.min(6,r*.3),c)
   return
  }
  // On a short touch, release may arrive before the first simulation tick.
  if(!age&&(id==='hole'||id==='gather'||id==='whirl'))aimField(id,r)
  if(id==='hole'){
   target.set(f.x,ground(w,f),f.z)
   impact(id,target,Math.min(13,r*.52),u)
   f.mode='crush';f.strength=1;travel=duration=.65;flight=0
   fx.burst('rift',source,target,r*.3,c);return
  }
  if(id==='gather'){
   if(!age){g.note('Hold Gather to collect material');return}
   ballRadius=packedRadius(r,f.strength)
   loaded=loaded||g.rocks.captured>0||w.structures.captured>0
   f.mode=flick?'throw':'drift'
   travel=duration=flick?1.1:2.1
   flight=flick?(39+u*16)*(.64+.36*(gesture?.strength??1)):1.25
   f.strength=1
   return
  }
  if(id==='whirl'){
   f.mode='whirl';travel=duration=1.6+Math.min(12,age*1.8);flight=flick?11:1.2;return
  }
  if(id==='light'){
   torch=45;lamp.position.copy(q);lamp.position.y+=2.6
   if(!age){power.intensity=12;power.distance=9}
   return
  }
  if(id==='day'){g.period=(g.period+1)%3;return}
  if(id==='guard'){g.guard=1.5;fx.burst('guard',source,source,2,c);return}
  if(id==='mist'){cloud=9;fx.burst('mist',source,q,r,c);return}
  if(id==='storm'){storm=9+age;shower.radius=r;flash=0;return}
  if(id==='slow'){g.slow=g.slow>0?0:8;return}
  if(id==='rewind'){
   if(undo){grains.clear?.();w.restore(undo.land);m.restore(undo.plants);g.nature.restore(undo.nature);g.period=undo.period;g.rocks.restore(undo.rocks);g.strata.restore(undo.strata);undo=null;scheduled.length=0;hot=storm=0;fx.burst('heal',q,q,r,c);g.note('Last change undone')}
   else g.note('Cast a spell first')
   return
  }
  if(id==='keep'){w.raise(q.x,q.z);fx.burst('heal',q,q,8,c);return}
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
   m.bloom(q.x,q.z,r,id==='giant')
   if(id==='grow')for(let k=1;k<=4;k++)m.bloom(q.x+dir.x*r*k*.57,q.z+dir.z*r*k*.57,r*.6)
   fx.burst('heal',source,q,r,c);grains.emit(q.x,q.y+.5,q.z,'petal',2200,7);return
  }
  if(id==='bore'){
   g.rocks.blast(q.x,q.y,q.z,r*.46,1)
   g.strata.bore(q,dir,r);m.damage(q.x,q.y,q.z,r*.44,1)
   w.dust(q.x,q.y,q.z,1);debris(q,r*.66);fx.burst('lance',source,q,r*.4,c);return
  }
  if(['shear','dash','slash'].includes(id)){
   const size=Math.min(r*.56,16)
   fx.burst('shear',source,q,size,c)
   const cut=w.slice(q.x,q.y,q.z,size,dir.z,-dir.x)
   if(!cut){g.rocks.blast(q.x,q.y,q.z,size*.52,.48);g.strata.blast(q.x,q.y,q.z,size*.52);w.damage(q.x,q.y,q.z,size*.52,.48)}
   m.damage(q.x,q.y,q.z,size,1,'cut',dir.x,dir.z);debris(q,size);boss.hit(q.x,q.y,q.z,size,28)
   if(id==='dash'){p.x=Math.max(1,Math.min(w.size-1,p.x+dir.x*9));p.z=Math.max(1,Math.min(w.depth-1,p.z+dir.z*9));p.y=Math.max(p.y,w.height(p.x,p.z))}
   return
  }
  if(id==='sun'||id==='fireball'||id==='wave'){launch(id,q,u,r*u*(id==='sun'?.93:.58));return}
  if(id==='bolt'){launch('bolt',q,u,Math.min(16,r*.55));return}
  if(id==='orb'){
   arc=3.5;chain=0;ball.copy(source);arcDir.copy(dir);return
  }
  if(id==='lance'){if(age<.15)launch(id,q,.34,2.6);return}
  if(id==='crush'){impact(id,q,r*.55,u);return}
  if(id==='fire'&&Math.abs(q.y-surface(w,q))<=r&&ground(w,q)>=w.water.level(q.x,q.z)){burn.copy(q);hot=6}
  if(id==='out'||id==='rain'){if(hot&&burn.distanceTo(q)<r){fx.burst('mist',burn,burn,6,'#ffffe9');hot=0}}
  if(id==='frost'){
   q.set(p.x,p.y+.5,p.z);f.radius=Math.min(50,r*1.5)
   boss.hit(q.x,q.y,q.z,f.radius,12);grains.emit(q.x,q.y,q.z,'ice',2800,15)
  }
  if(id==='frost'||id==='ice')w.water.freeze(q.x,q.z,f.radius)
  if(id==='out'||id==='rain')w.water.rain(q.x,q.z,f.radius,.12)
  if(id==='frost'||id==='ice'||id==='out'||id==='rain'){
   if(ground(w,q)<0&&q.y<2)w.ripple?.(q.x,q.z,u,f.radius)
   fx.burst(id==='ice'||id==='frost'?'ice':'splash',source,q,f.radius,c)
  }
  if(actions[id]){
   Object.assign(f,{x:q.x,y:q.y,z:q.z,mode:actions[id],strength:u});travel=duration=.42+u*.51;flight=0
  }
 }
 function step(dt){
  const r=g.radius
  f.impact='';f.downpour=false;rippleDelay-=dt
  g.guard=Math.max(0,g.guard-dt);g.slow=Math.max(0,g.slow-dt)
  if(held){
   age+=dt
   const u=rate(age/1.35)
   g.charge=rate(age/1.55)
   g.camera.getWorldDirection(dir)
   let mode=actions[held]||'idle'
   aimField(held,r)
   if(held==='hole'){
    if((delay-=dt)<=0){delay=.16;fx.burst('rift',target,target,Math.min(4,r*.18),'#aa78ff')}
   }
   if(held==='gather'&&f.y-Math.max(w.water.level(f.x,f.z),ground(w,f))<=r){
    loaded=true
    if(!carried){intakeX=f.x;intakeZ=f.z}
    const room=Math.max(0,Math.min(180,r*r*.22)-carried)
    if(room)carried+=w.water.take(f.x,f.z,Math.max(3,r*.55),Math.min(room,dt*r*1.83))
   }
   f.mode=mode;f.dx=dir.x;f.dy=dir.y;f.dz=dir.z;f.radius=r;f.strength=.48+.52*u
   if(held==='light'){torch=45;lamp.position.copy(aim);lamp.position.y+=2.6;power.intensity=12+260*u*u;power.distance=9+112*u}
   if(held==='storm'){storm=6;shower.radius=r;f.downpour=true}
   if(held==='lance'&&(delay-=dt)<=0){source.set(p.x,p.y+1.4,p.z);launch('lance',aim,.3,2.6);delay=.42}
   if(age>=releaseAt)release(send)
  }else if(travel>0){
   const dist=Math.min(travel,dt)*flight
   travel=Math.max(0,travel-dt);f.strength=rate(travel/duration*1.4)
   const contact=f.mode==='throw'&&loaded?sweepThrow(w,g.strata,boss,f,dir,dist,ballRadius*(.45+.55*f.strength),target):''
   if(contact){
    if(contact!=='exit'){
     hits[contact]++
     f.x=target.x;f.y=target.y;f.z=target.z;f.impact=contact
     if(carried>2){
      spill(target.x,target.z);fx.burst('splash',target,target,6,'#80caff')
      grains.emit(target.x,target.y+.22,target.z,'water',4700,11)
      boss.hit(target.x,target.y,target.z,6,12)
     }else impact('throw',target,Math.min(f.radius*.55,14),.8)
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
  if(storm>0){
   storm-=dt;flash-=dt
   if(storm>0&&f.mode==='idle'){
    f.mode='rain';f.downpour=true;f.x=p.x;f.y=p.y+2;f.z=p.z
    f.radius=shower.radius;f.strength=.9*rate(storm*.22)
   }
   // Preserve the storm footprint while another power owns the field.
   shower.x=f.downpour?f.x:p.x;shower.z=f.downpour?f.z:p.z
   if(storm>0&&flash<0){
    flash=.64+Math.random()*.73
    const x=p.x+Math.sin(g.time*4)*shower.radius,z=p.z-Math.cos(g.time*3)*shower.radius
    target.set(x,0,z);target.y=surface(w,target);discharge(target,10);source.set(x,target.y+85,z);fx.burst('bolt',source,target,6,'#cbe3ff')
    w.flash?.(target.x,target.y,target.z)
    boss.hit(x,target.y,z,10,10)
   }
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
  g.rain=shower.strength=rate(storm*.22)
  g.weather=Math.max(g.rain,rate(cloud*.4))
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
   power.x=lamp.position.x;power.y=lamp.position.y;power.z=lamp.position.z
   lamp.scale.setScalar(.12+.28*Math.sqrt(power.intensity/272))
  }else{
   power.intensity=hot>0?24:0;power.x=burn.x;power.y=burn.y;power.z=burn.z;power.distance=14
  }
 }
 Object.assign(g,{cast,release,cancel,updateMagic:step,resetMagic(){latch=false;reentry=0;g.nature.restore(null);carried=0;cancel();a=b=undo=null;fx.portals(null,null,false);arc=storm=hot=cloud=torch=0;scheduled.length=0}})
}
