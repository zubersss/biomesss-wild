import {Vector3} from 'three/webgpu'

const {abs,min,max,hypot,cos,exp}=Math
const clamp=(x,a=0,b=1)=>min(b,max(a,x))
const smooth=t=>t*t*(3-2*t)
// Integral of smooth(clamp(t)), so the released clock keeps its phase
// even if a long frame crosses the start or end of the fade.
const fadeArea=t=>t>=1?t-.5:t*t*t*(1-.5*t)
const tap=.24,charge=2.2,reach=150
const down=g=>g?.send&&cos(g.angle)<=-Math.SQRT1_2
const knee=(t,e)=>clamp(.5+.5*t/e)

// Both the renderer and the simulation read these records. The time
// envelope is in real seconds so a stopped clock can restart itself.
export function createSpaceTime(g){
 const w=g.world,p=g.p
 const zone={x:0,y:0,z:0,radius:1,scale:1,mode:'',on:0,whole:false,held:false,hand:new Vector3()}
 const lane={ax:0,ay:0,az:0,bx:0,by:0,bz:0,ux:0,uz:0,length:0,width:0,k:1,
  on:0,held:false,hand:new Vector3()}
 const point=new Vector3(),ray=new Vector3(),arrival=new Vector3()
 let life=0,tail=1,change=0,through=false,remaining=0,lastAge=0,travel=30
 let castAge=0,modeAge=0,skyChange=0,skyOffset=0
 function pace(x,y,z){
  if(zone.scale===1)return 1
  const d=(x-zone.x)**2+(y-zone.y)**2+(z-zone.z)**2,r=zone.radius**2
  if(d>=r)return 1
  if(d<=r*.25)return zone.scale
  return zone.scale+(1-zone.scale)*smooth(2*Math.sqrt(d/r)-1)
 }
 function clearZone(){
  zone.whole=zone.held=false;zone.on=life=change=0;zone.scale=1;zone.mode=''
  castAge=modeAge=skyChange=0
 }
 function clearLane(){
  remaining=lastAge=lane.on=0;lane.held=false;lane.k=1
 }
 function cancel(){
  if(zone.held)clearZone()
  if(lane.held)clearLane()
  through=false
 }
 function reset(){clearZone();clearLane();through=false;travel=30;skyOffset=0}
 function time(id,age,gesture,source,target,released){
  const slide=!!gesture?.send
  const back=id==='rewind'||down(gesture)
  const stop=!back&&!slide&&age<tap
  if(!released&&stop)return
  const amount=slide?clamp(gesture.strength??1):clamp((age-tap)/charge)
  zone.hand.copy(source)
  const timeRange=g.rangeKey==='slow'||g.rangeKey==='rewind'
  zone.whole=timeRange&&!!g.whole
  zone.x=zone.whole?w.size*.5:target.x
  zone.y=target.y
  zone.z=zone.whole?w.depth*.5:target.z
  zone.radius=max(.1,(timeRange&&(zone.whole?hypot(w.size,w.depth):g.wideRadius))||g.radius)
  const mode=back?'rewind':stop?'freeze':slide?'rush':'slow'
  // Holding slow for several seconds should not prime a subsequent flick.
  const fresh=!zone.held||age<castAge
  modeAge=(fresh||mode!==zone.mode?0:modeAge)+(fresh?age:age-castAge)
  castAge=age
  zone.mode=mode
  zone.held=!released
  zone.on=1
  // The old fast-forward clock keeps doubling, but physics tops out
  // at 12x. Only the recorder can go backwards, never a negative dt.
  const boost=slide?2**clamp((modeAge-1)/1.2,0,9):1
  const rush=(1+7*amount)*boost
  change=back?0:stop?-.98:slide?min(12,rush)-1:-.45-.5*amount
  skyChange=back?-2.5*min(1,(.2+.8*amount)*boost):slide?min(24,rush)-1:change
  zone.scale=1+change
  if(!released)return
  tail=back?.6:stop?.22:1
  life=stop?3+5*smooth(clamp((zone.radius-50)/1450)):tail
  if(back){g.undoMagic?.(target);return}
  g.visuals?.burst('rift',source,target,min(5,zone.radius*.25),slide?'#ffcd83':'#a7eaff')
  g.note?.(stop?'Time stopped':slide?'Fast forward':'Slow time')
 }
 function blink(source,target){
  clearLane()
  const dx=target.x-p.x,dz=target.z-p.z,d=hypot(dx,dz,p.flying?target.y-p.y:0)
  const u=min(1,reach/max(.001,d))
  const x=clamp(p.x+u*dx,1,w.size-1),z=clamp(p.z+u*dz,1,w.depth-1)
  const y=p.y+u*(target.y-p.y)
  point.copy(source)
  arrival.set(x,y,z)
  // Resolve walls before querying the final floor. An aimed tunnel
  // remains a tunnel and a roof can still be reached from above.
  for(let pass=0;pass<2;pass++){
   const roof=g.strata?.ceiling(arrival.x,arrival.z)??Infinity
   const ground=g.strata?.floor(arrival.x,arrival.z,y)??w.height(arrival.x,arrival.z)
   const water=w.water.level(arrival.x,arrival.z)
   const floor=max(ground,water)+(p.flying?.66:0)
   arrival.y=min(620,max(floor,p.flying?y:ground))
   if(y<=roof&&arrival.y+1.92>roof)arrival.y=roof-1.93
   if(arrival.y<floor||!Number.isFinite(arrival.y)){
    g.note?.('No room to land');return
   }
   if(!w.pushOut?.(arrival))break
   if(pass===1||hypot(arrival.x-p.x,arrival.z-p.z)>reach+.001||
      arrival.x<1||arrival.z<1||arrival.x>w.size-1||arrival.z>w.depth-1){
    g.note?.('Blink blocked');return
   }
  }
  p.x=arrival.x;p.y=arrival.y;p.z=arrival.z
  p.vx=p.vy=p.vz=0
  g.visuals?.burst('rift',point,point,1.8,'#a7f5ff')
  g.visuals?.burst('rift',point,arrival,3,'#c0bbff')
  const pool=w.water.level(p.x,p.z),ground=w.height(p.x,p.z)
  if(abs(p.y-pool)<.8&&ground<pool&&!w.water.frozen?.(p.x,p.z))w.ripple?.(p.x,p.z,.33,6)
  if(abs(p.y-max(pool,ground))<6)w.disturb?.(p.x,p.z,6,.5)
  g.note?.('Blink')
 }
 function orient(){
  const x=lane.bx-lane.ax,z=lane.bz-lane.az
  lane.length=hypot(x,z)
  if(lane.length<1)return false
  lane.ux=x/lane.length;lane.uz=z/lane.length
  return true
 }
 // The shared reticle falls back to a nearby point on a sky miss. A
 // held bend follows the same ray onward, leaving Blink and other casts
 // on the normal reticle. Probe only the part not traced by the camera.
 function below(t){
  const x=point.x+t*ray.x,z=point.z+t*ray.z
  return point.y+t*ray.y<=max(w.height(x,z),w.water.level(x,z))
 }
 function farAim(target){
  if(!g.aimMiss)return target
  ray.subVectors(target,g.camera.position).normalize()
  const dx=ray.x,dz=ray.z
  if(dx*dx+dz*dz<1e-6)return target
  point.copy(target).addScaledVector(ray,-45)
  let limit=12000
  if(dx)limit=min(limit,((dx>0?w.size-1:1)-point.x)/dx)
  if(dz)limit=min(limit,((dz>0?w.depth-1:1)-point.z)/dz)
  let d=min(670,limit)
  for(let stride=10;d<limit;stride*=1.09){
   let hi=min(limit,d+stride)
   if(!below(hi)){d=hi;continue}
   for(let i=0;i<10;i++){
    const mid=.5*(d+hi)
    if(below(mid))hi=mid
    else d=mid
   }
   d=hi;break
  }
  return point.addScaledVector(ray,d)
 }
 function bend(age,gesture,source,target,released){
  if(through){if(released)through=false;return}
  if(age<tap&&!gesture?.send){
   if(released)blink(source,target)
   return
  }
  target=farAim(target)
  lane.hand.copy(source)
  if(!lane.held){
   lane.ax=p.x;lane.ay=p.y;lane.az=p.z
   lane.bx=target.x;lane.by=target.y;lane.bz=target.z
   if(!orient()){clearLane();return}
   const start=min(6,lane.length*.25)
   lane.ax-=start*lane.ux;lane.az-=start*lane.uz
   lane.on=clamp((age-tap)/.6)
  }else{
   // Ease a large reticle jump as it crosses a ridge.
   const a=1-exp(-max(0,age-lastAge)/.12)
   lane.bx+=(target.x-lane.bx)*a;lane.bz+=(target.z-lane.bz)*a
   lane.by+=(target.y-lane.by)*a
  }
  lastAge=age
  if(!orient()){clearLane();return}
  const amount=gesture?.send?clamp(gesture.strength??1):clamp((age-tap)/charge)
  lane.width=clamp(max(g.radius*.6,lane.length*.35),4,80)
  lane.k=down(gesture)?max(1/(1+9*amount),min(1,lane.length/1200)):
   clamp(lane.length/40,10,400)**amount
  lane.held=!released
  remaining=40
  if(released){
   g.visuals?.burst('rift',source,target,3,lane.k<1?'#f6bfff':'#81f3ff')
   g.note?.(lane.k<1?'Stretch':'Fold')
  }
 }
 function cast(id,age,gesture,source,target,released){
  if(id!=='space'&&id!=='slow'&&id!=='rewind')return false
  if(!Number.isFinite(age+target.x+target.y+target.z)){cancel();return true}
  if(id==='space')bend(age,gesture,source,target,released)
  else time(id,age,gesture,source,target,released)
  return true
 }
 function step(dt){
  travel=30
  // Wide casts reach the cloud and meadow animation clock. Keep the
  // absolute phase after release, independent of day/night and game dt.
  if(zone.on&&zone.radius>40){
   const r=zone.radius
   const weight=zone.whole?1:smooth(clamp((r-40)/210))*
    (1-smooth(clamp(2*hypot(p.x-zone.x,p.z-zone.z)/r-1)))
   const elapsed=zone.held?dt:tail*(fadeArea(life/tail)-fadeArea(max(0,life-dt)/tail))
   skyOffset+=elapsed*weight*skyChange
  }
  if(life>0&&!zone.held){
   life=max(0,life-dt)
   zone.on=smooth(min(1,life/tail))
   zone.scale=1+zone.on*change
   if(!life)clearZone()
  }
  if(!remaining)return
  const {ax,az,ux,uz,length}=lane
  const x=p.x-ax,z=p.z-az,t=x*ux+z*uz
  const inside=abs(x*uz-z*ux)<lane.width
  if(!lane.held)remaining-=dt*pace((ax+lane.bx)*.5,(lane.ay+lane.by)*.5,(az+lane.bz)*.5)
  if(t>=length||remaining<=0||(!lane.held&&(!inside||t<=-3))){
   through=lane.held&&t>=length
   clearLane();return
  }
  // Roll up the lane behind a traveller. Backing out or stepping off
  // an already released lane closes it immediately.
  const behind=t-min(6,(length-t)/3)
  if(inside&&behind>0){
   lane.ax+=behind*ux;lane.az+=behind*uz;lane.ay=p.y;lane.length-=behind
  }
  lane.on=min(1,lane.on+dt/.6)
 }
 // Called after the ordinary displacement, before the caller's normal
 // contact checks. An animal can pass a proposed position separately.
 function motion(a,dt,next=a){
  if(!remaining||!lane.on||!dt)return
  const {ux,uz,length,width,k}=lane
  const mx=a.vx*dt,mz=a.vz*dt,x=next.x-mx-lane.ax,z=next.z-mz-lane.az
  const along=mx*ux+mz*uz,t=x*ux+z*uz,side=abs(x*uz-z*ux)
  const e=min(6,length*.25)
  if(!along||t<=-e)return
  // Compensate beyond the target so actors passing through the fold
  // decelerate out of it, with a wider shoulder for very strong bends.
  const r=1/k-1,offset=length*r,shoulder=.35*width
  const edge=max(width,shoulder+min(700,.6*abs(offset)))
  const run=max(length,1.5*abs(offset)),q=offset/run
  if(side>=edge||t>=length+run*1.25||a===p&&(side>=width||t>=length))return
  const weight=lane.on*(1-smooth(clamp((side-shoulder)/(edge-shoulder))))
  const ratio=1+weight*(r*knee(t,e)-(r+q)*knee(t-length,e)+q*knee(t-length-run,.25*run))
  const budget=a===p?travel:30
  let add=clamp(along*(1/max(1/400,ratio)-1),-budget,budget)
  if(a===p&&along>0&&add>0)add=min(add,max(0,length-t-along))
  if(a===p&&add*along>0&&abs(add)>.3){
   // Fast folded steps must not tunnel through a narrow standing wall.
   const sign=Math.sign(add)
   point.set(next.x,next.y+.93,next.z);ray.set(sign*ux,0,sign*uz)
   const wall=w.hit?.(point,ray,abs(add),.42)
   if(wall)add=sign*max(0,wall.distance-.01)
  }
  if(a===p)travel-=abs(add)
  next.x=clamp(next.x+ux*add,1,w.size-1)
  next.z=clamp(next.z+uz*add,1,w.depth-1)
 }
 const api={lane,zone,step,motion,pace,cancel,reset,sceneryTime:t=>t+skyOffset,
  hold:(id,age,gesture,source,target)=>cast(id,age,gesture,source,target,false),
  release:(id,age,gesture,source,target)=>cast(id,age,gesture,source,target,true)}
 if(g.scene)g.scene.userData.spaceTime=api
 return api
}
