// The five travelling powers share the garden's save, rewind and site budget.
// One active site per spell. Recasting redirects a power rather than spawning
// another unbounded set of physics jobs.
const {sin,cos,hypot,min,max}=Math
const clamp=(x,a,b)=>max(a,min(x,b))
const sat=x=>clamp(x,0,1)
export const duration={fault:2.3,slip:3,vent:16,swarm:48,bridge:42}
const hints={
 fault:'Faultline · Rain or a stream will flood the cut',
 slip:'Slipstream · Carry leaves, loose stone and surface water',
 vent:'Sun vent · Jump over the plume. Frost cools it down.',
 swarm:'Glow swarm · Guide the fireflies with Gust to pollinate a clearing',
 bridge:'Rain bridge · Aim at another spot and cast again'
}
export function validElement(s,w){
 if(!Number.isFinite(s.power)||s.power<0||s.power>1||s.life>duration[s.id]+1)return false
 if(s.id==='bridge'&&s.linked){
  if(!Number.isFinite(s.tx+s.ty+s.tz+s.arc+s.delay+s.clock+s.sway))return false
  if(s.arc<=0||s.arc>32||s.delay<=0||s.clock<0||Math.abs(s.sway)>6)return false
  if(s.tx<1||s.tz<1||s.tx>w.size-1||s.tz>w.depth-1||hypot(s.tx-s.x,s.tz-s.z)>65)return false
 }
 return s.id!=='fault'||Number.isInteger(s.cracks)&&s.cracks>=0&&s.cracks<=12
}

export function elementPowers(w,meadow,sites,add,surface){
 const water=w.water
 const inside=(x,z)=>x>=1&&z>=1&&x<=w.size-1&&z<=w.depth-1
 function cast(id,q,r,power,g){
  const p=g.p,prior=sites.find(s=>s.id===id)
  const dx=q.x-p.x,dz=q.z-p.z,d=hypot(dx,dz)
  const ux=d>.01?dx/d:sin(p.yaw||0),uz=d>.01?dz/d:-cos(p.yaw||0)
  // Start the two travelling fronts clear of the player's footing. Other
  // spells use the aimed surface, including the water in a raised pool.
  const range=id==='fault'?clamp(d*.4,4+r*.09,12):id==='slip'?3:min(d,id==='bridge'?52:32)
  const x=q.x=clamp(p.x+ux*range,1,w.size-1),z=q.z=clamp(p.z+uz*range,1,w.depth-1)
  q.y=surface(x,z)
  if(id==='bridge'){
   if(prior&&!prior.linked){
    const span=hypot(x-prior.x,z-prior.z)
    if(span<prior.r*2+1){g.note('Move the outlet farther from the intake');return true}
    if(span>64){g.note('The outlet must be within 64 m');return true}
    if(water.frozen(x,z)){g.note('Thaw the outlet first');return true}
    // Choose a ballistic arch that clears intervening hills, not a flat
    // line through the ground. Flow reaches the outlet after the flight.
    let arc=3.3+span*.21
    for(let i=1;i<16;i++){
     const u=i/16,dy=surface(prior.x+(x-prior.x)*u,prior.z+(z-prior.z)*u)-prior.y-(q.y-prior.y)*u
     arc=max(arc,(dy+.45)/(4*u*(1-u)))
    }
    if(arc>32){g.note('A ridge blocks the water. Aim closer.');return true}
    Object.assign(prior,{linked:true,tx:x,tz:z,ty:q.y,arc,delay:Math.sqrt(8*arc/9.81),
     age:0,clock:0,sway:0,life:duration.bridge*(.5+.5*power),power:(power+prior.power)*.5})
    g.note('Rain bridge · Freeze either end to stop the flow')
    return true
   }
   if(!water.liquid(x,z)){g.note('Aim Rain bridge at flowing water first');return true}
  }
  if(prior)sites.splice(sites.indexOf(prior),1)
  const radius=id==='fault'?clamp(.22*r,3.4,6.8):id==='bridge'?clamp(.12*r,2,4):
   id==='slip'?clamp(.54*r,4,14):clamp(.35*r,3,9)
  const s=add(id,x,z,radius,duration[id]*(.64+.36*power),0)
  s.power=power
  if(id==='slip'||id==='fault'){
   s.vx=ux;s.vz=uz
   if(id==='fault')s.cracks=0
  }else if(id==='swarm'){
   s.seed=0
   w.attract?.(x,z,32,8)
   meadow.nourish(x,z,radius)
  }else if(id==='vent'){
   s.steam=!!water.heat(x,z,radius*.55,.3+power*.64)||water.liquid(x,z)
   s.energy=1
  }
  g.note(hints[id])
  return true
 }
 function rupture(s,g){
  // Schedule by elapsed simulation time. Slow time, low frame rate and
  // restoring a save mid-cast produce the same fault spacing and length.
  const n=Math.round(4+6*s.power)
  while(s.cracks<n&&s.age>=s.cracks*.12){
   const i=s.cracks++,shift=sin(i*2.42)*s.r*.23
   if(i){
    s.x+=s.r*.76*s.vx-shift*s.vz
    s.z+=s.r*.76*s.vz+shift*s.vx
   }
   const {x,z,r}=s
   if(!inside(x,z)){s.life=0;return}
   const h=w.height(x,z),strength=(.55+.5*s.power)*(1-.38*i/n)
   const wet=water.liquid(x,z),ice=water.frozen(x,z)
   if(ice)water.thaw(x,z,r,1)
   g?.rocks.blast(x,h,z,r,strength)
   g?.strata.blast(x,h,z,r)
   w.damage(x,h,z,r,strength)
   meadow.damage(x,h,z,r,strength,'impact')
   s.y=surface(x,z)
   w.disturb?.(x,z,r*2,strength)
   if(wet||ice){water.splash(x,z,r,strength);w.ripple?.(x,z,strength,r)}
   else w.dust?.(x,h,z,strength)
   if(g){
    const matter=ice?'ice':wet?'water':w.biome==='snow'?'snow':w.biome==='dunes'?'sand':'dust'
    g.grains.emit(x,s.y+.12,z,matter,Math.round(r*260),6+r)
    g.visuals.burst('fault',s,s,r,wet||ice?'#81dfff':'#ffc27c')
    if(!s.struck)s.struck=!!g.guardian.hit(x,h,z,r,32*strength)
    const distance=hypot(g.p.x-x,g.p.z-z)
    g.shake=max(g.shake,.064*strength*sat((42-distance)/35))
   }
  }
 }
 function flow(s,tick,dt,f){
  const {x,z,tx,tz,r}=s
  s.y=surface(x,z)
  if(!s.linked)return
  s.ty=surface(tx,tz)
  s.blocked=water.frozen(x,z)||water.frozen(tx,tz)
  s.dry=!s.blocked&&!water.liquid(x,z)
  if(s.blocked||s.dry)return
  s.clock+=dt
  // Resolve the crosswind at the closest point on the arch. The spray
  // can bow in the middle without moving either anchored endpoint.
  const dx=tx-x,dz=tz-z,span=hypot(dx,dz)
  let gust=0
  if(f.mode==='push'&&span>0){
   const u=sat(((f.x-x)*dx+(f.z-z)*dz)/(span*span))
   const h=s.y+(s.ty-s.y)*u+s.arc*4*u*(1-u)
   const weight=sat(1-hypot(x+u*dx-f.x,h-f.y,z+u*dz-f.z)/f.radius)
   gust=6*weight*f.strength*(dx*f.dz-dz*f.dx)/span
  }
  s.sway+=(gust-s.sway)*(1-Math.exp(-dt*4))
  if(!tick||s.clock<s.delay)return
  // Never create water where the source runs dry. Return a rejected
  // transfer to the source, including at the wet-cell allocation limit.
  const volume=water.take(x,z,r,1.5+5*s.power)
  if(!volume)return
  if(!water.pour(tx,tz,r,volume)){
   water.pour(x,z,r,volume)
   return
  }
  s.ty=surface(tx,tz)
  // Height determines impact speed. Split the impulse into the horizontal
  // velocity of the travelling stream and the radial splash on arrival.
  const fallSpeed=4*s.arc/s.delay+(s.y-s.ty)/s.delay
  const impulse=clamp(volume*max(0,fallSpeed)*.003,0,.27)
  water.splash(tx,tz,r*1.25,impulse,dx/s.delay,dz/s.delay)
  w.ripple?.(x,z,.15,r);w.ripple?.(tx,tz,.34,r)
  meadow.nourish(tx,tz,r*1.6)
 }
 function step(s,dt,t,p,f,tick,burning,ice,effect,g){
  const {id,x,z,r,power}=s
  s.y=surface(x,z)
  if(id==='bridge'){flow(s,tick,dt,f);return}
  if(id==='fault'){rupture(s,g);return}
  if(id==='vent'){
   const cold=effect*(f.mode==='ice'?1:f.mode==='rain'?.42:0)
   s.life-=dt*(cold*9+(ice?6:0))
   s.energy=ice?0:sat(s.energy+dt*(1.3-cold*4))
   if(tick&&s.energy>.2){
    s.steam=!!water.heat(x,z,r*.49,.12*power)||water.liquid(x,z)
    if(s.steam)w.ripple?.(x,z,.16,r*.6)
    g?.grains.emit(x,s.y+.22,z,s.steam?'water':'ash',162,6+3*power)
   }
   return
  }
  if(id==='slip'){
   const speed=11+11*power
   const nx=x+s.vx*speed*dt,nz=z+s.vz*speed*dt
   if(!inside(nx,nz)){s.life=0;return}
   const y=surface(nx,nz)
   if(y-s.y>max(.95,dt*speed*1.8)){s.life=0;return}
   s.x=nx;s.z=nz;s.y=y
   if(tick){
    if(water.liquid(nx,nz))w.ripple?.(nx,nz,.27,r)
    else if(!ice&&w.biome!=='dunes'&&w.biome!=='snow')w.drift?.(nx,y+.56,nz,0xb9d572,17,s.vx*speed,s.vz*speed)
   }
   return
  }
  // Fireflies follow a bounded meander with inertia. A gust redirects the
  // swarm, a vortex sweeps it around, and a frozen patch goes dormant.
  const wind=effect*(f.mode==='push'?14:f.mode==='whirl'?11:0)
  const turn=f.mode==='whirl',d=max(1,hypot(f.x-x,f.z-z)),k=1-Math.exp(-dt*2.3)
  s.vx+=k*(1.2*cos(t*.63)+wind*(turn?(f.z-z)/d:f.dx)-s.vx)
  s.vz+=k*(1.4*sin(t*.39)+wind*(turn?(x-f.x)/d:f.dz)-s.vz)
  s.frozen=ice||effect>.15&&f.mode==='ice'
  if(s.frozen){s.vx=s.vz=0;return}
  if(burning){s.life-=dt*22;s.vx+=dt*7;s.vz-=dt*4}
  if(effect&&f.mode==='rain')s.life=min(duration.swarm,s.life+dt*4*effect)
  s.x=clamp(x+dt*s.vx,1,w.size-1);s.z=clamp(z+dt*s.vz,1,w.depth-1)
  s.y=surface(s.x,s.z)
  if(tick&&!burning){
   w.attract?.(s.x,s.z,18,3)
   if(!water.liquid(s.x,s.z)&&!w.clearAt(s.x,s.z)&&s.age>=s.seed){
    meadow.bloom(s.x,s.z,r*.48)
    s.seed=s.age+3.2
   }
  }
 }
 return {cast,step}
}
