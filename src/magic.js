import * as T from 'three/webgpu'
import {catalog} from './controls.js'
const rate=x=>Math.max(0,Math.min(1,x))
const ground=(world,q)=>world.height(q.x,q.z)
const actions={gather:'gather',hole:'gather',whirl:'whirl',lift:'lift',crush:'crush',push:'push',fire:'fire',rain:'rain',ice:'ice',frost:'ice',storm:'rain',out:'rain'}
const waits={sun:.78,fireball:.48,wave:.85}
export function magic(g){
 const {p,world:w,meadow:m,field:f,grains,visuals:fx,guardian:boss,aim}=g
 let held='',age=0,releaseAt=0,send=false,travel=0,duration=0,flight=0,delay=0,undo=null
 let a=null,b=null,loop=false,reentry=0,storm=0,cloud=0,flash=0,torch=0,hot=0,arc=0,chain=0
 const ball=new T.Vector3(),arcDir=new T.Vector3(),lastArc=new T.Vector3()
 const source=new T.Vector3(),target=new T.Vector3(),burn=new T.Vector3(),dir=new T.Vector3()
 const scheduled=[]
 const lamp=new T.Mesh(new T.SphereGeometry(1,18,12),new T.MeshBasicMaterial({color:0xffe5a6}))
 const flare=new T.Sprite(new T.SpriteMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
 const cv=document.createElement('canvas');cv.width=cv.height=96
 const ctx=cv.getContext('2d'),fade=ctx.createRadialGradient(48,48,0,48,48,48)
 fade.addColorStop(0,'#fff4bb');fade.addColorStop(.19,'#ffac45aa');fade.addColorStop(1,'#ff740000')
 ctx.fillStyle=fade;ctx.fillRect(0,0,96,96);flare.material.map=new T.CanvasTexture(cv)
 lamp.add(flare);flare.scale.set(13,13,1);g.scene.add(lamp)
 const power=g.power={x:0,y:0,z:0,intensity:0,distance:0}
 function backup(){if(!g.bench)undo={land:w.save(),plants:m.save(),rocks:g.rocks.save(),strata:g.strata.save()}}
 function debris(q,r){
  const type=w.biome==='snow'?'snow':w.biome==='dunes'?'sand':'dust'
  grains.emit(q.x,q.y+.2,q.z,type,Math.round(550*r),11+r)
 }
 function impact(id,q,r,u){
  const wet=ground(w,q)<0&&q.y<1
  fx.burst(wet?'splash':'explosion',q,q,r,wet?'#cdf5ff':'#ffab47')
  if(!wet){
   g.rocks.blast(q.x,q.y,q.z,r,u)
   g.strata.blast(q.x,q.y,q.z,r)
   w.damage(q.x,q.y,q.z,r,u)
   w.dust(q.x,q.y,q.z,u)
   m.damage(q.x,q.y,q.z,r,u)
   debris(q,r)
   if(['sun','fireball','wave','bolt','orb'].includes(id)){
    hot=4;burn.copy(q);burn.y=Math.max(q.y,w.height(q.x,q.z))+.5
    grains.emit(q.x,q.y+1,q.z,'fire',3000,16)
   }
  }else grains.emit(q.x,0,q.z,'water',9000,17)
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
 function cast(id,seconds=Infinity,throwIt=false){
  if(!catalog.has(id))return
  g.key=id;held=id;age=0;releaseAt=seconds;send=throwIt;travel=delay=0;f.mode='idle'
  if(!['slow','rewind','light','day','door','loop','mist','guard'].includes(id))backup()
  target.copy(aim)
  g.casting=true
 }
 function cancel(){held='';g.casting=false;travel=0;f.mode='idle'}
 function release(flick=false){
  if(!held)return
  const id=held,u=.37+.63*rate(age/1.55),r=g.radius,q=target.copy(aim),c=catalog.get(id).color
  held='';g.casting=false
  source.set(p.x,p.y+1.25,p.z)
  g.camera.getWorldDirection(dir)
  f.dx=dir.x;f.dy=dir.y;f.dz=dir.z
  f.mode='idle';f.radius=r
  if(id==='hole'){
   target.set(f.x,ground(w,f),f.z)
   impact(id,target,Math.min(13,r*.52),u)
   f.mode='crush';f.strength=1;travel=duration=.65;flight=0
   fx.burst('rift',source,target,r*.3,c);return
  }
  if(id==='gather'){
   f.mode=flick?'throw':'drift'
   travel=duration=flick?1.1:2.1
   flight=flick?39+u*16:1.25
   f.strength=1
   return
  }
  if(id==='whirl'){
   f.mode='whirl';travel=duration=1.6+Math.min(12,age*1.8);flight=flick?11:1.2;return
  }
  if(id==='light'){torch=45;lamp.position.copy(q);lamp.position.y+=2.6;return}
  if(id==='day'){g.period=(g.period+1)%3;return}
  if(id==='guard'){g.guard=1.5;fx.burst('guard',source,source,2,c);return}
  if(id==='mist'){cloud=9;fx.burst('mist',source,q,r,c);return}
  if(id==='storm'){storm=9+age;flash=0;return}
  if(id==='slow'){g.slow=g.slow>0?0:8;return}
  if(id==='rewind'){
   if(undo){grains.clear?.();w.restore(undo.land);m.restore(undo.plants);g.rocks.restore(undo.rocks);g.strata.restore(undo.strata);undo=null;scheduled.length=0;hot=storm=0;fx.burst('heal',q,q,r,c);g.note('Last change undone')}
   else g.note('Cast a spell first')
   return
  }
  if(id==='keep'){w.raise(q.x,q.z);fx.burst('heal',q,q,8,c);return}
  if(id==='loop'||id==='door'){
   const pos=q.clone();pos.y=Math.max(0,ground(w,pos))+(id==='door'?2.35:.24)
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
   m.damage(q.x,q.y,q.z,size,1);debris(q,size);boss.hit(q.x,q.y,q.z,size,28)
   if(id==='dash'){p.x+=dir.x*9;p.z+=dir.z*9;p.y=Math.max(p.y,w.height(p.x,p.z))}
   return
  }
  if(id==='sun'||id==='fireball'||id==='wave'){launch(id,q,u,r*u*(id==='sun'?.93:.58));return}
  if(id==='bolt'){launch('bolt',q,u,Math.min(16,r*.55));return}
  if(id==='orb'){
   arc=3.5;chain=0;ball.copy(source);arcDir.copy(dir);return
  }
  if(id==='lance'){if(age<.15)launch(id,q,.34,2.6);return}
  if(id==='crush'){impact(id,q,r*.55,u);return}
  if(id==='fire'){burn.copy(q);hot=6}
  if(id==='out'||id==='rain'){if(hot&&burn.distanceTo(q)<r){fx.burst('mist',burn,burn,6,'#ffffe9');hot=0}}
  if(id==='frost'){
   q.set(p.x,p.y+.5,p.z);f.radius=Math.min(50,r*1.5)
   boss.hit(q.x,q.y,q.z,f.radius,12);grains.emit(q.x,q.y,q.z,'ice',2800,15)
  }
  if(id==='frost'||id==='ice'||id==='out'||id==='rain')fx.burst(id==='ice'||id==='frost'?'ice':'splash',source,q,f.radius,c)
  if(actions[id]){
   Object.assign(f,{x:q.x,y:q.y,z:q.z,mode:actions[id],strength:u});travel=duration=.42+u*.51;flight=0
  }
 }
 function step(dt){
  const r=g.radius
  g.guard=Math.max(0,g.guard-dt);g.slow=Math.max(0,g.slow-dt)
  if(held){
   age+=dt
   const u=rate(age/1.35)
   g.camera.getWorldDirection(dir)
   let mode=actions[held]||'idle'
   const bound=mode==='gather'
   if(held==='hole'){
    target.copy(aim);target.y+=.7
    if((delay-=dt)<=0){delay=.16;fx.burst('rift',target,target,Math.min(4,r*.18),'#aa78ff')}
   }else if(bound||mode==='whirl'){
    const distance=bound?9:Math.min(25,r+6)
    target.set(p.x+dir.x*distance,p.y+2.9+dir.y*distance,p.z+dir.z*distance)
    target.y=mode==='whirl'?ground(w,target):Math.max(ground(w,target)+2.8,target.y)
   }else target.copy(aim)
   Object.assign(f,{mode,x:target.x,y:target.y,z:target.z,dx:dir.x,dy:dir.y,dz:dir.z,radius:r,strength:.48+.52*u})
   if(held==='light'){torch=45;lamp.position.copy(aim);lamp.position.y+=2.6;power.intensity=12+260*u*u;power.distance=9+112*u}
   if(held==='storm')storm=6
   if(held==='lance'&&(delay-=dt)<=0){source.set(p.x,p.y+1.4,p.z);launch('lance',aim,.3,2.6);delay=.42}
   if(age>=releaseAt)release(send)
  }else if(travel>0){
   travel=Math.max(0,travel-dt);f.strength=rate(travel/duration*1.4)
   f.x+=f.dx*dt*flight;f.z+=f.dz*dt*flight;f.y+=f.dy*dt*flight
   if(f.mode==='whirl')f.y=ground(w,f)
   if(f.mode==='throw'&&(f.y<ground(w,f)+.65||w.hit(f,dir,flight*dt+.5))){
    target.set(f.x,Math.max(f.y,ground(w,f)),f.z)
    impact('throw',target,Math.min(f.radius*.55,14),.8);f.strength=travel=0
   }
  }else{f.mode='idle';f.strength=0}
  if(arc>0){
   arc-=dt;chain-=dt;lastArc.copy(ball)
   ball.addScaledVector(arcDir,dt*14);ball.y=Math.max(ground(w,ball)+2,ball.y)
   fx.burst('lance',lastArc,ball,.45,'#d0eaff')
   if(chain<=0){
    chain=.42;const victim=boss.active&&ball.distanceTo(boss.position)<r
    if(victim)target.copy(boss.position)
    else{target.set(ball.x+Math.sin(arc*4)*5,0,ball.z+Math.cos(arc*5)*5);target.y=ground(w,target)}
    fx.burst('bolt',ball,target,3,'#b1dcff');boss.hit(target.x,target.y,target.z,4,9)
    grains.emit(target.x,target.y+.2,target.z,'ice',240,6)
   }
  }
  if(storm>0){
   storm-=dt;flash-=dt
   if(f.mode==='idle'){f.mode='rain';f.x=p.x;f.y=p.y+2;f.z=p.z;f.radius=r;f.strength=.9}
   if(flash<0){
    flash=.64+Math.random()*.73
    const x=p.x+Math.sin(g.time*4)*r,z=p.z-Math.cos(g.time*3)*r
    target.set(x,w.height(x,z),z);source.set(x,85,z);fx.burst('bolt',source,target,6,'#cbe3ff')
    boss.hit(x,target.y,z,10,10)
   }
  }
  if(hot>0){
   hot-=dt
   if(g.frame%3===0)grains.emit(burn.x,burn.y,burn.z,'fire',144,4)
  }
  for(let i=scheduled.length-1;i>=0;i--){
   const ev=scheduled[i]
   if((ev.t-=dt)<=0){impact(ev.id,ev.q,ev.r,ev.u);scheduled.splice(i,1)}
  }
  if(cloud>0)cloud-=dt
  g.weather=rate(Math.max(storm*.22,cloud*.4))
  reentry-=dt
  if(a&&b&&reentry<=0){
   for(const gate of [a,b]){
    const dist=loop?Math.hypot(p.x-gate.x,p.z-gate.z):Math.hypot(p.x-gate.x,p.y+1-gate.y)
    if(dist<(loop?3.8:3)&&Math.abs(loop?p.y-gate.y:p.z-gate.z)<(loop?1.9:1.1)){
     const other=gate===a?b:a
     p.x=other.x;p.z=other.z+(loop?0:Math.cos(p.yaw)*-1.6)
     p.y=other.y-(loop?2.4:1.8);if(loop){p.flying=false;p.vy=-12}
     reentry=.28;break
    }
   }
  }
  torch-=dt;lamp.visible=torch>0
  if(lamp.visible){
   power.x=lamp.position.x;power.y=lamp.position.y;power.z=lamp.position.z
   lamp.scale.setScalar(.12+.28*Math.sqrt(power.intensity/272))
  }else{
   power.intensity=hot>0?24:0;power.x=burn.x;power.y=burn.y;power.z=burn.z;power.distance=14
  }
 }
 Object.assign(g,{cast,release,cancel,updateMagic:step,resetMagic(){cancel();a=b=undo=null;fx.portals(null,null,false);arc=storm=hot=cloud=torch=0;scheduled.length=0}})
}
