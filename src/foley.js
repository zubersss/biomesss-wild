// Nonmusical field sounds. Two short mono noise buffers feed three gently
// changing beds and a bounded set of one-shots, all local to this valley.
const {hypot,min,max,sin,cos}=Math
const clamp=n=>min(1,max(0,n))
const ignore=()=>{}
const surfaces={
 // air cutoff, footfall cutoff, dry rustle, dry decay, wet damping
 prairie:[650,2300,.21,.22,.3],jungle:[880,3050,.22,.28,.24],
 snow:[360,980,.24,.29,0],dunes:[485,1660,.18,.33,.39]
}

export function createFoley(g,host=globalThis.window){
 const doc=host?.document
 const {world:w,p}=g,water=w.water,terrain=surfaces[w.biome]||surfaces.prairie
 const drift={x:0,z:0},voices=[]
 let ac,master,air,pressure,spray,noise,grit,quiet=false,closed=false
 let stride=0,x=p.x,z=p.z,vy=p.vy,shore=0,bankX=0,bankZ=0,probe=0,seed=1941
 // Don't perturb the randomness used by the simulation when audio is toggled.
 function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
 function silent(){return quiet||doc.hidden||g.paused||closed}
 function ready(){return ac&&ac.state==='running'&&!silent()}
 function channel(){
  const filter=ac.createBiquadFilter(),gain=ac.createGain(),pan=ac.createStereoPanner?.()
  filter.type='lowpass';filter.Q.value=-3
  gain.gain.value=0
  filter.connect(gain)
  if(pan){gain.connect(pan);pan.connect(master)}else gain.connect(master)
  return {filter,gain:gain.gain,pan:pan?.pan,end:0,source:null}
 }
 function loop(buffer,hz,rate){
  const v=channel(),s=ac.createBufferSource()
  s.buffer=buffer;s.loop=true;s.playbackRate.value=rate
  v.filter.frequency.value=hz;s.connect(v.filter);s.start(0,random()*2)
  return v
 }
 function open(){
  if(closed||quiet||doc.hidden)return
  const Context=host.AudioContext||host.webkitAudioContext
  if(!Context)return
  try{
   if(!ac){
    ac=new Context()
    master=ac.createGain();master.gain.value=g.paused?0:.42;master.connect(ac.destination)
    noise=ac.createBuffer(1,66150,22050);grit=ac.createBuffer(1,66150,22050)
    const a=noise.getChannelData(0),b=grit.getChannelData(0)
    // Short irregular clusters suggest impacts on leaves, sand or water.
    for(let i=0,envelope=0;i<a.length;i++){
     a[i]=2*random()-1
     envelope=random()<.002?.35+.65*random():envelope*.994
     b[i]=(2*random()-1)*(.07+.93*envelope)
    }
    air=loop(noise,terrain[0],.88);pressure=loop(noise,175,.61);spray=loop(grit,3400,1.04)
    for(let i=0;i<8;i++)voices.push(channel())
   }
   if(ac.state!=='running')ac.resume().catch(ignore)
  }catch{dispose()}
 }

 // One slot per family, so a storm, a collapsing wall or a school of fish
 // cannot monopolise the mixer. Reuse the pan/filter/gain chain after decay.
 function hit(slot,x,y,z,level,hz,endHz,seconds,attack=.007,rough=false,delay=0,trailX=0,trailZ=0){
  if(!ready()||!Number.isFinite(x+y+z+level)||level<=0)return
  const v=voices[slot],now=ac.currentTime
  if(v.end>now)return
  const dx=x-p.x,dz=z-p.z,d=hypot(dx,y-p.y,dz)
  if(d>(slot===0||slot===7?240:115))return
  const blocked=d>9&&w.height(p.x+dx*.5,p.z+dz*.5)>(p.y+y)*.5+1.2
  const range=slot===0||slot===7?40:15
  const gain=level*(blocked?.48:1)/hypot(1,d/range)
  if(gain<.012)return
  const start=now+delay+d/343,end=start+seconds,top=(blocked?.32:1)/(1+d*.008)
  const s=ac.createBufferSource()
  s.buffer=rough?grit:noise;s.connect(v.filter)
  v.filter.frequency.setValueAtTime(max(80,hz*top),start)
  v.filter.frequency.exponentialRampToValueAtTime(max(65,endHz*top),end)
  if(v.pan){
   const rightX=cos(p.yaw),rightZ=sin(p.yaw)
   v.pan.setValueAtTime(.86*(dx*rightX+dz*rightZ)/(d+1),start)
   if(trailX||trailZ){
    const u=dx+trailX,b=dz+trailZ
    v.pan.linearRampToValueAtTime(.86*(u*rightX+b*rightZ)/(hypot(u,y-p.y,b)+1),start+seconds*.48)
   }
  }
  v.gain.setValueAtTime(0,start)
  v.gain.linearRampToValueAtTime(gain,start+attack)
  v.gain.exponentialRampToValueAtTime(gain*.24,start+seconds*.55)
  v.gain.exponentialRampToValueAtTime(.0001,end)
  v.end=end;v.source=s
  s.onended=()=>{s.disconnect();if(v.source===s)v.source=null}
  s.start(start,random()*(3-seconds),seconds)
  return true
 }
 function thunder(x,y,z){
  if(!hit(0,x,y,z,1.1,360,78,1.95,.066,false,.049))return
  if(voices[7].end>ac.currentTime)return
  // A second, lower rumble from the strongest ridge facing the listener.
  // Probe only when the first arrival is actually audible. Delaying by
  // both legs of the path prevents echoes preceding the direct sound.
  const direct=hypot(x-p.x,y-p.y,z-p.z)
  let best=0,bx,by,bz,leg
  for(let i=0;i<8;i++){
   const a=i*Math.PI/4,dx=cos(a),dz=sin(a)
   let before=p.y
   for(let r=36;r<=144;r*=2){
    const u=p.x+dx*r,v=p.z+dz*r
    if(u<0||v<0||u>w.size||v>w.depth)break
    const h=w.height(u,v),rise=h-before
    before=h
    if(rise<6||h<p.y+5)continue
    const d=hypot(x-u,y-h,z-v),travel=d+hypot(r,h-p.y)
    if(travel-direct<27||travel>390)continue
    const score=clamp(2.4*rise/r)/(1+d/51)
    if(score>best){best=score;bx=u;by=h;bz=v;leg=d}
   }
  }
  if(best)hit(7,bx,by,bz,best*.78,245,79,1.68,.12,false,.049+leg/343)
 }
 function splash(x,z,strength,radius=1,footprint){
  if(!ready()||voices[1].end>ac.currentTime)return
  const n=clamp(.76*strength+.024*radius)
  if(n<.12&&hypot(x-p.x,z-p.z)>8)return
  const y=water.level(x,z),volume=.14+.57*n
  if(!footprint){
   hit(1,x,y,z,volume,4500,680,.2+.43*n,.015,true)
   return
  }
  // The debris solver already combines simultaneous entries. Keep the
  // sound in that same single slot and never retain its pooled footprint.
  const {timber,axisX=0,axisZ=0,span=0,vx=0,vz=0}=footprint
  if(!Number.isFinite(axisX+axisZ+span+vx+vz))return
  const speed=hypot(vx,vz)
  if(timber){
   // A broadside log makes a longer, brighter sheet of spray. End-on
   // entries cut a narrower channel. Pan with the wake in ripples.js.
   const cross=clamp(Math.abs(vx*axisZ-vz*axisX)*.12)
   const sheet=clamp(span*.42)*(.29+.71*cross)
   const along=.64*(vx*axisX+vz*axisZ),scale=span>.01?min(.92,span)/(9+speed):0
   hit(1,x,y,z,volume*.9,2900+1480*sheet,850+240*sheet,
    .24+.29*n+.16*sheet,.013+.02*sheet,true,0,(vx-axisX*along)*scale,(vz-axisZ*along)*scale)
  }else{
   // Stone loses horizontal speed quickly. A deeper plunge leaves a
   // muffled cavity collapse, a shallow strike a short, hard slap.
   const deep=clamp((y-w.height(x,z))/max(.5,radius))
   const drag=min(.054,.72/(1+speed))
   hit(1,x,y,z,volume*(.98-.15*deep),4070-1430*deep,470-310*deep,
    .18+.31*n+.16*deep,.008,true,0,vx*drag,vz*drag)
  }
 }
 function debris(x,y,z,power){
  if(!ready()||power<=.12||voices[2].end>ac.currentTime)return
  const depth=water.level(x,z)-y
  const underwater=depth>0&&water.liquid(x,z)?clamp(depth*.9):0
  const damp=max(underwater,terrain[4]*clamp(g.wetness||0))
  hit(2,x,y,z,(.16+.53*clamp(power))*(1-.64*underwater),
   terrain[1]*(1-.76*damp),490-325*damp,.41-.12*damp,.007+.021*underwater,true,.041)
 }
 function chime(){hit(3,p.x,p.y,p.z,.21,1800,4400,.34,.076,true)}
 function impact(type,from,to,r=3){
  if(!ready())return
  const {x,y,z}=to,u=.4+.6*clamp(r/11)
  switch(type){
   case 'explosion':hit(4,x,y,z,u,1380,95,.64);break
   case 'fault':hit(4,x,y,z,u,780,125,.27);break
   case 'splash':splash(x,z,u,r);break
   case 'ice':hit(5,x,y,z,.58*u,6400,1200,.47,.004,true);break
   case 'bolt':hit(5,x,y,z,.49,4900,780,.19,.003,true);break
   case 'mist':hit(5,x,y,z,.19*u,2200,5200,1.18,.19);break
   case 'heal':hit(3,x,y,z,.33,3200,960,.63,.082,true);break
   case 'guard':hit(5,x,y,z,.39,1840,360,.28);break
   case 'rift':hit(5,x,y,z,.33,340,1450,.52,.22);break
   case 'sun':hit(5,x,y,z,.49*u,450,1800,.74,.39);break
   case 'lance':if(r>=1)hit(5,from.x,from.y,from.z,.27,2600,700,.17);break
   case 'shear':hit(5,from.x,from.y,from.z,.34,2900,490,.29,.048);break
   case 'fireball':case 'wave':hit(5,from.x,from.y,from.z,.44*u,1400,310,.41,.075);break
  }
 }

 // Probe the shoreline only a few times per second. A moving current sounds
 // brighter, a frozen reach goes quiet, and the near bank follows the camera.
 function listen(t){
  let best=0,bx=0,bz=0,total=0
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   const a=p.x+i*7,b=p.z+j*7
   if(!water.liquid(a,b))continue
   const distance=hypot(a-p.x,water.level(a,b)-p.y,b-p.z)
   if(distance>16)continue
   water.current(a,b,drift)
   const amount=(.42+.58*clamp(.25*hypot(drift.x,drift.z)))*(1-distance/16)
   // Mix the direction, not the volume. Equal currents on opposite
   // banks cancel instead of flipping the entire wash left to right.
   const weight=amount*amount
   best=max(best,amount);total+=weight
   bx+=(a-p.x)*weight;bz+=(b-p.z)*weight
  }
  shore=best
  const scale=.75/(1e-8+total+hypot(bx,bz))
  bankX=bx*scale;bankZ=bz*scale
  if(water.fire.size&&random()<.72){
   let d=15,a,b
   for(const k of water.fire.keys()){
    const u=2*(k%w.cols),v=2*Math.floor(k/w.cols),dist=hypot(u-p.x,v-p.z)
    if(dist<d){d=dist;a=u;b=v}
   }
   if(d<15)hit(3,a,w.height(a,b),b,.19+random()*.2,4800,850,.11+.22*random(),.004,true)
  }
  probe=t+.28
 }
 function footfall(){
  const delta=hypot(p.x-x,p.z-z),landing=vy< -3&&p.vy===0
  x=p.x;z=p.z;vy=p.vy
  if(p.flying||p.swimming||vy!==0||delta>3){stride=0;return}
  if(!delta&&!landing)return
  // Follow the traveller's two contacts per stride, with a much longer
  // glide on ice. Keep a fast step's tail clear of the next foot.
  const speed=hypot(p.vx,p.vz),length=min(3.48,1.15+.285*speed)
  const ice=water.frozen(x,z)&&Math.abs(water.level(x,z)-p.y)<.15
  stride+=delta*2*(ice?.33:1)/length
  if(!landing&&stride<1)return
  stride=landing?0:stride%1
  if(water.liquid(x,z)&&water.level(x,z)>p.y)return // world.ripple handles wading
  const level=terrain[2]*(landing?1.9:.54+.46*clamp(speed/8))
  // Damp soil loses the high, loose-grain rustle and stops sooner.
  // The ground stays damp after the rain itself has passed.
  const damp=ice?0:terrain[4]*clamp(g.wetness||0)
  const decay=min(terrain[3],.36*length/max(1,speed))*(1-.53*damp)
  const cutoff=(ice?5100:terrain[1])*(.86+.28*random())*(1-damp)
  hit(6,x,p.y,z,level,cutoff,ice?1500:460-240*damp,decay,.009+.009*damp,true)
 }
 function step(){
  if(!ready())return
  footfall()
  if(g.frame%4)return
  const t=ac.currentTime,f=g.field
  if(t>=probe)listen(t)
  const dx=f.x-p.x,dz=f.z-p.z,d=hypot(dx,f.y-p.y,dz)
  const force=(f.mode==='whirl'||f.mode==='gather'||f.mode==='push'||f.mode==='throw'||f.mode==='crush'||f.mode==='lift')?
   clamp(f.strength)/hypot(1,d/max(16,f.radius)):0
  const movement=clamp(hypot(p.vx,p.vy,p.vz)*.024)
  // A storm surrounds the listener even while a second spell controls
  // the field. A local Rain cast fades with distance. Mist stirs air only.
  const storm=g.rain>0
  const rain=storm?clamp(g.rain):f.mode==='rain'?clamp(f.strength)/hypot(1,d/max(16,f.radius)):0
  const mist=clamp((g.weather||0)-rain)
  const swell=sin(g.time*.57)+.5*sin(g.time*1.34)
  // A tunnel roof shields the listener from the patter. Blasting it
  // away or walking out restores the sky sound via the same envelopes.
  const roof=g.strata?.ceiling?.(p.x,p.z)
  const sheltered=Number.isFinite(roof)&&p.y<roof
  const altitude=storm?clamp((p.y-max(w.height(p.x,p.z),water.level(p.x,p.z))-5)/42):0
  const patter=rain*(sheltered?.22:1-.46*altitude)
  const rightX=cos(p.yaw),rightZ=sin(p.yaw),pan=(dx*rightX+dz*rightZ)/(d+1)
  const bank=bankX*rightX+bankZ*rightZ
  const wash=shore*(.22+.044*swell),drops=.29*patter
  const sprayPan=(bank*wash+(storm?0:.8*pan*drops))/max(.0001,wash+drops)
  air.gain.setTargetAtTime((.074+.016*swell+.185*movement+.014*mist)*(sheltered?.56:1)+.24*force,t,.17)
  air.filter.frequency.setTargetAtTime(terrain[0]+swell*68+force*590+patter*660+mist*118+movement*420,t,.16)
  pressure.gain.setTargetAtTime(.41*force+.26*rain*(sheltered?.65:1),t,.17)
  pressure.filter.frequency.setTargetAtTime(f.mode==='gather'?138:240+42*sin(g.time*4),t,.15)
  pressure.pan?.setTargetAtTime(.81*force*pan,t,.12)
  spray.gain.setTargetAtTime(wash+drops,t,.31)
  spray.filter.frequency.setTargetAtTime(1970+patter*2580+shore*940,t,.24)
  spray.pan?.setTargetAtTime(sprayPan,t,.22)
 }
 function mute(){quiet=!quiet;volume();return quiet}
 function volume(){
  if(!ac||closed)return
  const t=ac.currentTime
  master.gain.setTargetAtTime(silent()?0:.42,t,.021)
  if(silent())for(const v of voices){
   if(v.source&&v.end>t){
    v.source.stop(t+.04);v.filter.frequency.cancelScheduledValues(t);v.pan?.cancelScheduledValues(t)
    v.gain.cancelScheduledValues(t);v.gain.setTargetAtTime(0,t,.008);v.end=t+.04
   }
  }
 }
 function dispose(){
  if(closed)return
  closed=true
  g.visuals?.onBurst?.(null)
  doc?.removeEventListener('visibilitychange',volume)
  host?.removeEventListener('pointerdown',open);host?.removeEventListener('keydown',open)
  if(ac&&ac.state!=='closed')ac.close().catch(ignore)
 }
 if(!g.bench&&doc){
  g.visuals?.onBurst?.(impact)
  doc.addEventListener('visibilitychange',volume)
  host.addEventListener('pointerdown',open);host.addEventListener('keydown',open)
 }
 return {step,impact,splash,thunder,debris,chime,mute,volume,dispose}
}
