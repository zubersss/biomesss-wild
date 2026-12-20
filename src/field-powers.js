import {Vector3} from 'three/webgpu'
import {sweepThrow} from './throw.js'
// Original Biomesss gravity levels and travelling sword cuts, in world metres.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const levels=[-.1,.25,2,5]
export function gravityLevel(gesture){
 if(!gesture?.send)return 1
 return Math.cos(gesture.angle)>=0?(gesture.strength>=.6?0:1):(gesture.strength>=.6?3:2)
}
export function gravityFields(){
 const sites=[]
 function lay(q,r,gesture){
  if(!Number.isFinite(q.x+q.z+r)||r<=0)return
  for(let i=sites.length-1;i>=0;i--){
   const s=sites[i]
   if((q.x-s.x)**2+(q.z-s.z)**2<s.r*s.r)sites.splice(i,1)
  }
  if(sites.length===3)sites.shift()
  const level=gravityLevel(gesture)
  sites.push({x:q.x,z:q.z,r,life:30,weight:levels[level],delta:levels[level]-1})
  return level
 }
 function step(dt){
  for(let i=sites.length-1;i>=0;i--){
   const s=sites[i]
   if((s.life-=dt)<=0)sites.splice(i,1)
   else s.delta=(s.weight-1)*Math.min(1,s.life/3)
  }
 }
 function weight(x,z){
  let m=1
  for(let i=0;i<sites.length;i++){
   const s=sites[i],d=((s.x-x)**2+(s.z-z)**2)/(s.r*s.r)
   m+=s.delta*clamp((1-d)*3,0,1)
  }
  return clamp(m,-.1,5)
 }
 return {sites,lay,step,weight,reset(){sites.length=0}}
}

// Rising ice is a finite frozen water column. Heat thaws it, impacts
// fracture it and its water flows downhill when the wall melts.
export function raiseIce(w,x,z,r,power){
 const width=clamp(r*.19,3,6.5)
 w.water.rain(x,z,width,1.1+power*2.9)
 w.water.freeze(x,z,width+.4,12+17*power)
 w.ripple?.(x,z,power,width)
}

// Keep an area spell in world coordinates. Resolve the expensive ground
// strokes around the visitor inside that area, including after a teleport.
// Near the edge the local patch slides inward so the brush stays inside.
export function localPatch(out,area,p,limit){
 const {x,z,r}=area
 const dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz)
 const radius=Math.min(limit,r),k=d>0?clamp((r-radius)/d,0,1):0
 out.x=x+dx*k;out.z=z+dz*k;out.radius=radius
 return d<=r
}

// One Nightfall storm at a time. Its centre is independent of the
// short-lived rain brush, so using another power does not redirect it.
export function thunderhead(g,flash){
 const {world:w,p}=g
 const cell={mode:'idle',life:0,age:0,x:0,z:0,r:0,vx:0,vz:0,strength:0,
  gust:0,wx:0,wz:0,strikes:0,charge,release,step,clear}
 const point=new Vector3(),sky=new Vector3(),down=new Vector3(0,-1,0)
 let span=0,energy=0,bearing=0,speed=0,next=0
 function clear(){
  cell.mode='idle';cell.strength=cell.gust=cell.life=cell.vx=cell.vz=0
  cell.age=cell.strikes=cell.r=0
 }
 function charge(aim,r,age,dt){
  if(cell.mode!=='held'){
   clear()
   cell.mode='held';cell.x=aim.x;cell.z=aim.z
   next=.56
  }
  const k=1-Math.exp(-dt*6)
  cell.x+=(aim.x-cell.x)*k;cell.z+=(aim.z-cell.z)*k
  energy=clamp(age/2.2,0,1)
  cell.r=clamp(12+r*(.88+.58*energy),16,78)
  cell.life=span=13+Math.min(26,age*3.4)
 }
 function release(dir,send,amount){
  cell.mode=send?'sent':'follow'
  bearing=Math.atan2(dir.z,dir.x);speed=send?4+10*amount:0
  cell.vx=speed*Math.cos(bearing);cell.vz=speed*Math.sin(bearing)
 }
 function strike(){
  // Exposed high ground, wet channels and elevated structures attract
  // the leader. Skip the caster's immediate area even during fast flight.
  const angle=cell.strikes*2.399963+cell.age*1.3
  let best=-Infinity
  for(let i=0;i<5;i++){
   const a=angle+i*2.4,r=cell.r*(.28+.14*i)
   const x=cell.x+Math.cos(a)*r,z=cell.z+Math.sin(a)*r
   if(x<2||z<2||x>w.size-2||z>w.depth-2||(p.x-x)**2+(p.z-z)**2<100)continue
   const h=w.height(x,z),water=w.water.level(x,z)
   const score=Math.max(h,water)+(water>h?6:0)+4*Math.sin(11.7*a)
   if(score>best){point.set(x,Math.max(h,water),z);best=score}
  }
  if(!Number.isFinite(best))return
  sky.set(point.x,point.y+96,point.z)
  const roof=w.hit(sky,down,96)
  if(roof)point.y=roof.y
  sky.x-=cell.wx*14;sky.z-=cell.wz*14
  cell.strikes++
  flash(sky,point,cell.strength)
 }
 function step(dt){
  if(cell.mode==='idle')return
  const d=dt*g.spaceTime.pace(cell.x,w.height(cell.x,cell.z),cell.z)
  if(cell.mode!=='held'){
   cell.life-=d
   if(cell.life<=0){clear();return}
   if(cell.mode==='follow'){
    // Inertia lets the rain trail behind a running traveller.
    const dx=p.x-cell.x,dz=p.z-cell.z
    const drag=Math.exp(-d*3.6),k=Math.min(2,42/Math.max(1,Math.hypot(dx,dz)))*(1-drag)
    cell.vx=cell.vx*drag+dx*k
    cell.vz=cell.vz*drag+dz*k
   }else{
    const a=bearing+.21*Math.sin(cell.age*.72)
    cell.vx=speed*Math.cos(a);cell.vz=speed*Math.sin(a)
    speed*=Math.exp(-d*.062)
   }
   cell.x=clamp(cell.x+d*cell.vx,1,w.size-1)
   cell.z=clamp(cell.z+d*cell.vz,1,w.depth-1)
  }
  const t=cell.age+=d
  const envelope=clamp(cell.life/(span*.25),0,1)
  const gust=.5+.5*Math.sin(2.42*t+.67*Math.sin(t*.95))
  const angle=.94*t+.42*Math.sin(1.6*t)
  cell.strength=envelope*(.56+.44*energy)*(.81+.19*gust)
  cell.gust=cell.strength*gust*gust
  cell.wx=Math.cos(angle);cell.wz=Math.sin(angle)
  if((next-=d)<=0){
   strike()
   next=(1.22+.43*Math.sin(3.58*t))*(1.16-.31*energy)
  }
 }
 return cell
}

// Travel in small sections. Long cuts never allocate a map-sized work list.
export function movingFronts(g){
 const {world:w,meadow:m}=g,fronts=[]
 function add(id,q,dir,r,reach,u,depth=0){
  const scale=Math.hypot(dir.x,dir.z)
  if(scale<.001)return
  if(fronts.length===5)fronts.shift()
  fronts.push({id,x:q.x,z:q.z,dx:dir.x/scale,dz:dir.z/scale,r,u,reach,depth,at:0,travel:0})
 }
 function step(dt){
  for(let j=fronts.length-1;j>=0;j--){
   const v=fronts[j],{id,r,u}=v
   const cut=id==='split',ice=id==='ice',water=id==='rain'
   const speed=cut?230:ice?85:water?28:id==='grow'?14:34
   const interval=cut?3.5:ice?3:Math.max(3,r*.44)
   v.travel+=speed*dt
   // Limit the worst frame after an interruption without skipping ground.
   for(let k=0;k<6&&v.at<=Math.min(v.travel,v.reach);k++,v.at+=interval){
    const x=v.x+v.dx*v.at,z=v.z+v.dz*v.at
    if(x<2||z<2||x>=w.size-2||z>=w.depth-2){v.at=Infinity;break}
    const y=w.height(x,z)
    if(cut){
     const width=clamp(3.3+v.depth*.049,3.3,8)
     w.slice(x,y+1.5,z,width+2,v.dz,-v.dx)
     w.damage(x,y,z,width,Math.min(10,v.depth/(width*.38)))
     m.damage(x,y,z,width,1,'cut',v.dx,v.dz)
     g.guardian.hit(x,y,z,width+1,18)
     if(k===0){g.strata.blast(x,y,z,width);g.rocks.blast(x,y,z,width,.74);w.dust(x,y,z,.53)}
    }else if(ice){
     raiseIce(w,x,z,r,u)
     g.grains.emit(x,Math.max(y,w.water.level(x,z)),z,'ice',96,3)
    }else if(water){
     w.water.rain(x,z,r,.21+.38*u)
     w.water.splash(x,z,r,.74,v.dx*10,v.dz*10)
     g.grains.emit(x,Math.max(y,w.water.level(x,z)),z,'water',290,5)
    }else if(id==='grow')m.bloom(x,z,r,false)
    else if(id==='storm'){
     g.strike(x,z,r,u)
    }else if(id==='mist'){
     v.y=Math.max(y,w.water.level(x,z))+1
     const q={x,y:v.y,z}
     g.visuals.burst('mist',q,q,r,'#b4c9cf')
    }else if(id==='fire'){
     w.water.heat(x,z,r,u)
     m.damage(x,y,z,r,u,'blast')
     g.grains.emit(x,y+.25,z,'fire',220,r*.54)
    }
   }
   if(v.at>v.reach)fronts.splice(j,1)
  }
 }
 return {add,step,clear(){fronts.length=0}}
}

// Fireballs are small enough to trace individually. Carry the hot core
// across casts, and let the effect batch sample this same body. Three
// slots, including any shot being carried by Gather or riding a tornado.
export function flyingFire(g,impact){
 const {world:w,field:f,spaceTime:clock,visuals:fx}=g
 const bodies=Array.from({length:3},()=>({live:false,serial:0}))
 const next=new Vector3(),dir=new Vector3(),hit=new Vector3()
 let serial=0
 function launch(source,q,r,u){
  let b=bodies[0]
  for(const slot of bodies){
   if(!slot.live){b=slot;break}
   if(slot.serial<b.serial)b=slot
  }
  const t=.9+Math.hypot(q.x-source.x,q.z-source.z)/50
  const blast=clamp(.45*r,3,14)*(.6+.4*u)
  const size=clamp(blast*.19,.46,1.46)
  Object.assign(b,{live:true,serial:++serial,age:0,x:source.x,y:source.y,z:source.z,
   vx:(q.x-source.x)/t,vy:(q.y+size*.3-source.y)/t+4.9*t,vz:(q.z-source.z)/t,
   heat:1,blast,size,u,carried:false,spinning:false,ember:0})
  return b
 }
 function extinguish(b){
  b.live=false
  fx.burst('mist',b,b,Math.max(2,b.size*4),'#dde7ee')
 }
 function quench(q,r){
  for(const b of bodies)if(b.live&&(q.x-b.x)**2+(q.z-b.z)**2<=r*r)extinguish(b)
 }
 function advance(b,dt,wind,sink){
  const x=b.x,y=b.y,z=b.z,wet=g.shower
  if(sink&&(sink.x-x)**2+(sink.z-z)**2<72&&Math.abs(sink.y-y)<11){b.live=false;return}
  const dx=f.x-x,dy=f.y-y,dz=f.z-z,d2=dx*dx+dz*dz
  const intensity=clamp(1-d2/(f.radius*f.radius),0,1)*f.strength
  let rain=f.mode==='rain'&&Math.abs(dy)<Math.max(30,f.radius)?intensity:0
  if(wet.strength>0&&(wet.x-x)**2+(wet.z-z)**2<wet.radius*wet.radius)rain=Math.max(rain,wet.strength)
  b.heat*=Math.exp(-.7*dt*rain)
  if(b.heat*b.size<.32){extinguish(b);return}

  // The velocity follows the gathering hand through a damped spring.
  // Preserve some momentum when another power lets go of a caught shot.
  const pull=f.mode==='gather'||(b.carried&&(f.mode==='throw'||f.mode==='drift'))
  const capture=pull&&d2+dy*dy<f.radius*f.radius
  const draft=f.mode==='push'||f.mode==='whirl'?f:wind
  b.spinning=false
  if(capture){
   b.carried=true
   const drive=1-Math.exp(-13*dt),lead=f.mode==='throw'?48:0
   const k=6*Math.min(1,12/Math.max(.1,Math.hypot(dx,dy,dz)))
   b.vx+=(k*dx+lead*f.dx-b.vx)*drive
   b.vy+=(k*dy+lead*f.dy-b.vy)*drive
   b.vz+=(k*dz+lead*f.dz-b.vz)*drive
  }else{
   b.carried=false
   if(f.mode==='lift'||f.mode==='crush')b.vy+=dt*intensity*(f.mode==='lift'?23:-39)
   if(draft){
    const ax=x-draft.x,az=z-draft.z,d=Math.hypot(ax,az)
    const reach=draft.radius,force=clamp(2-2*d/reach,0,1)*draft.strength
    if(force>0&&Math.abs(y-draft.y)<Math.max(20,reach)){
     if(draft.mode==='push'){
      const along=b.vx*draft.dx+b.vz*draft.dz
      const speed=Math.max(0,43-along)*(1-Math.exp(-.65*force*dt))
      b.vx+=draft.dx*speed;b.vz+=draft.dz*speed
     }else if(d<reach*.6){
      // Match the grain solver's positive XZ rotation. The tangential
      // component and inward correction carry heat around a moving core.
      b.spinning=true
      const orbit=clamp(reach*.27,1.3,5),inv=1/Math.max(.1,d)
      const gain=1-Math.exp(-8*force*dt),inward=clamp((orbit-d)*4,-23,8)
      b.vx+=((ax*inward-az*10)*inv-b.vx)*gain
      b.vz+=((az*inward+ax*10)*inv-b.vz)*gain
      b.vy+=(clamp((draft.y+2.7+1.3*Math.sin(b.age*4)-y)*3,-14,12)-b.vy)*gain
      if((b.ember-=dt)<=0){
       b.ember=.12
       g.grains.emit(x,y,z,'fire',72,4)
       if(y-w.height(x,z)<4)w.water.heat(x,z,2.6,b.u*b.heat*.5)
      }
     }
    }
   }
  }
  const gravity=capture?0:9.8*w.gravity.weight(x,z)
  next.set(x+b.vx*dt,y+dt*(b.vy-.5*gravity*dt),z+b.vz*dt)
  b.vy-=gravity*dt
  clock.motion(b,dt,next)
  dir.set(next.x-x,next.y-y,next.z-z)
  const distance=dir.length()
  b.age+=dt
  const core=Math.min(.13+b.age*3,b.size*b.heat)*.3
  const contact=sweepThrow(w,g.strata,g.guardian,b,dir.normalize(),distance,core,hit)
  if(contact){
   b.live=false
   if(contact!=='exit')impact('fireball',hit,b.blast*b.heat,b.u*b.heat)
   return
  }
  b.x=next.x;b.y=next.y;b.z=next.z
  if(b.age>(b.carried?14:10))extinguish(b)
 }
 function step(dt,wind,sink){
  for(const b of bodies)if(b.live){
   const duration=dt*clock.pace(b.x,b.y,b.z)
   const steps=Math.min(12,Math.ceil(duration*24))
   for(let i=0;i<steps&&b.live;i++)advance(b,duration/steps,wind,sink)
  }
 }
 return {launch,step,quench,bodies,clear(){for(const b of bodies)b.live=false}}
}
