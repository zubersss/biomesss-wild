// Nonmusical field sounds. Two mono noise buffers feed three gently
// changing beds and a bounded set of one-shots, all local to this valley.
const {hypot,min,max,sin,cos}=Math
const clamp=n=>min(1,max(0,n))
const ignore=()=>{}
const masterLevel=.115,sampleRate=22050,bedDuration=6
const surfaces={
 // air cutoff, footfall cutoff, dry rustle, dry decay, wet damping
 prairie:[720,1780,.165,.25,.3],jungle:[910,2180,.16,.28,.24],
 snow:[430,960,.17,.31,0],dunes:[545,1440,.15,.33,.39]
}

// Correlated air pressure at three scales, and a separate bed of irregular
// soft contacts. Remove very slow drift and crossfade the ends of the loops.
// Generated only once on unlock. No oscillators, audio worklet or downloads.
function fillBuffers(air,surface,random){
 const seam=4096,n=air.length
 let low=0,mid=0,high=0,dc=0,brush=0,drop=0,swell=.8,goal=.8,remaining=0
 for(let i=0;i<n+seam;i++){
  if(--remaining<0){goal=.58+.42*random();remaining=1900+13300*random()}
  swell+=.00052*(goal-swell)
  const a=2*random()-1,b=2*random()-1
  low+=.019*(a-low);mid+=.087*(a-mid);high+=.39*(a-high)
  dc+=.0032*(low-dc)
  const body=.63*(low-dc)+.64*mid+.27*high
  const wind=body*swell
  brush+=.53*(b-brush)
  drop=random()<.0031?.18+.72*random():drop*.9905
  const grain=.39*body+(.16+drop)*(.75*brush+.16*b)
  const j=i<n?i:i-n,m=i<n?1:1-j/seam
  air[j]+=m*(max(-.72,min(.72,wind))-air[j])
  surface[j]+=m*(max(-.72,min(.72,grain))-surface[j])
 }
}

export function createFoley(g,host=globalThis.window){
 const doc=host?.document
 const {world:w,p}=g,water=w.water,terrain=surfaces[w.biome]||surfaces.prairie
 const drift={x:0,z:0},voices=[]
 let ac,master,air,pressure,spray,noise,grit,quiet=false,closed=false
 let stride=0,x=p.x,z=p.z,vy=p.vy,shore=0,bankX=0,bankZ=0,probe=0,seed=1941
 let gust=0,turn=0,nextWind=0,foot=1
 // Don't perturb the randomness used by the simulation when audio is toggled.
 function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
 function silent(){return quiet||doc.hidden||g.paused||closed}
 function ready(){return ac&&ac.state==='running'&&!silent()}
 function channel(){
  const filter=ac.createBiquadFilter(),gain=ac.createGain(),pan=ac.createStereoPanner?.()
  filter.type='lowpass';filter.Q.value=-4
  gain.gain.value=0
  filter.connect(gain)
  if(pan){gain.connect(pan);pan.connect(master)}else gain.connect(master)
  return {filter,gain:gain.gain,pan:pan?.pan,end:0,source:null}
 }
 function loop(buffer,hz,rate){
  const v=channel(),s=ac.createBufferSource()
  s.buffer=buffer;s.loop=true;s.playbackRate.value=rate
  v.filter.frequency.value=hz;v.speed=s.playbackRate
  s.connect(v.filter);s.start(0,random()*bedDuration)
  return v
 }
 function open(){
  if(closed||quiet||doc.hidden)return
  const Context=host.AudioContext||host.webkitAudioContext
  if(!Context)return
  try{
   if(!ac){
    ac=new Context()
    master=ac.createGain();master.gain.value=0;master.connect(ac.destination)
    noise=ac.createBuffer(1,sampleRate*bedDuration,sampleRate)
    grit=ac.createBuffer(1,sampleRate*bedDuration,sampleRate)
    fillBuffers(noise.getChannelData(0),grit.getChannelData(0),random)
    air=loop(noise,terrain[0],.88);pressure=loop(noise,175,.61);spray=loop(grit,2100,.96)
    for(let i=0;i<8;i++)voices.push(channel())
    volume()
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
  const gain=min(.58,level)*(blocked?.48:1)/hypot(1,d/range)
  if(gain<.012)return
  const start=now+delay+d/343,end=start+seconds,top=(blocked?.32:1)/(1+d*.008)
  const s=ac.createBufferSource()
  s.buffer=rough?grit:noise;s.connect(v.filter)
  const onset=max(80,hz*top),tail=max(65,endHz*top)
  v.filter.frequency.setValueAtTime(onset,start)
  // A brief contact followed by a quieter body, with no long filter sweep.
  v.filter.frequency.exponentialRampToValueAtTime(.28*onset+.72*tail,start+seconds*.32)
  v.filter.frequency.exponentialRampToValueAtTime(tail,end)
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
  v.gain.exponentialRampToValueAtTime(gain*(rough?.28:.38),start+seconds*.59)
  v.gain.exponentialRampToValueAtTime(.00001,end)
  v.end=end;v.source=s
  s.onended=()=>{s.disconnect();if(v.source===s)v.source=null}
  s.start(start,random()*(bedDuration-seconds),seconds)
  return true
 }
 function thunder(x,y,z){
  if(!hit(0,x,y,z,.55,315,102,2.31,.096,false,.049))return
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
  if(best)hit(7,bx,by,bz,best*.47,220,89,1.89,.16,false,.049+leg/343)
 }
 function splash(x,z,strength,radius=1,footprint){
  if(!ready()||voices[1].end>ac.currentTime)return
  const n=clamp(.76*strength+.024*radius)
  if(n<.12&&hypot(x-p.x,z-p.z)>8)return
  const y=water.level(x,z),volume=.095+.36*n
  if(!footprint){
   hit(1,x,y,z,volume,3200-810*n,980,.21+.44*n,.021,true)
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
   hit(1,x,y,z,volume*.9,2160+950*sheet,850+240*sheet,
    .24+.29*n+.16*sheet,.013+.02*sheet,true,0,(vx-axisX*along)*scale,(vz-axisZ*along)*scale)
  }else{
   // Stone loses horizontal speed quickly. A deeper plunge leaves a
   // muffled cavity collapse, a shallow strike a short, hard slap.
   const deep=clamp((y-w.height(x,z))/max(.5,radius))
   const drag=min(.054,.72/(1+speed))
   hit(1,x,y,z,volume*(.98-.15*deep),2680-960*deep,470-310*deep,
    .18+.31*n+.16*deep,.008,true,0,vx*drag,vz*drag)
  }
 }
 function debris(x,y,z,power){
  if(!ready()||power<=.12||voices[2].end>ac.currentTime)return
  const depth=water.level(x,z)-y
  const underwater=depth>0&&water.liquid(x,z)?clamp(depth*.9):0
  const damp=max(underwater,terrain[4]*clamp(g.wetness||0))
  hit(2,x,y,z,(.12+.32*clamp(power))*(1-.64*underwater),
   terrain[1]*(1-.76*damp),490-325*damp,.41-.12*damp,.007+.021*underwater,true,.041)
 }
 function chime(){hit(3,p.x,p.y,p.z,.105,1900,1280,.48,.094,true)}
 function impact(type,from,to,r=3){
  if(!ready())return
  const {x,y,z}=to,u=.4+.6*clamp(r/11)
  switch(type){
   case 'explosion':hit(4,x,y,z,.55*u,940,186,.84,.018);break
   case 'fault':hit(4,x,y,z,.48*u,620,210,.39,.016,true);break
   case 'splash':splash(x,z,u,r);break
   case 'ice':hit(5,x,y,z,.345*u,3460,1300,.58,.011,true);break
   case 'bolt':hit(5,x,y,z,.35,2890,770,.31,.008,true);break
   case 'mist':hit(5,x,y,z,.12*u,1300,1020,1.44,.31);break
   case 'heal':
    if(g.key==='spring'||g.key==='bridge'||g.key==='reef')splash(x,z,.32,r)
    else if(g.key==='keep'||g.key==='fault')debris(x,y,z,u)
    else if(g.key==='vent'||g.key==='slip')hit(3,x,y,z,.21,740,570,.74,.162)
    else hit(3,x,y,z,.18,1750,980,.85,.135,true)
    break
   case 'guard':hit(5,x,y,z,.28,1350,440,.32,.016,true);break
   case 'rift':hit(5,x,y,z,.18,460,720,.68,.23);break
   case 'sun':hit(5,x,y,z,.28*u,660,960,.76,.34);break
   case 'lance':if(r>=1)hit(5,from.x,from.y,from.z,.21,1790,770,.22,.019);break
   case 'shear':hit(5,from.x,from.y,from.z,.235,1630,610,.34,.06);break
   case 'fireball':hit(5,from.x,from.y,from.z,.29*u,1120,510,.48,.092,true);break
   case 'wave':hit(5,from.x,from.y,from.z,.34*u,820,290,.68,.145);break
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
  if(water.fire.size&&random()<.48){
   let d=15,a,b
   for(const k of water.fire.keys()){
    const u=2*(k%w.cols),v=2*Math.floor(k/w.cols),dist=hypot(u-p.x,v-p.z)
    if(dist<d){d=dist;a=u;b=v}
   }
   if(d<15)hit(3,a,w.height(a,b),b,.08+random()*.13,2370,910,.14+.21*random(),.012,true)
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
  const level=terrain[2]*(landing?1.55:.49+.51*clamp(speed/8))*(.86+.14*random())
  // Damp soil loses the high, loose-grain rustle and stops sooner.
  // The ground stays damp after the rain itself has passed.
  const damp=ice?0:terrain[4]*clamp(g.wetness||0)
  const decay=min(terrain[3],.36*length/max(1,speed))*(1-.53*damp)*(.93+.07*random())
  const cutoff=(ice?2710:terrain[1])*(.83+.27*random())*(1-damp)
  foot=landing?1:-foot
  const side=landing?0:.145*foot
  hit(6,x+side*cos(p.yaw),p.y,z+side*sin(p.yaw),level,cutoff,ice?1190:460-240*damp,
   decay,.016+.009*damp,ice||!landing)
 }
 function step(){
  if(!ready())return
  footfall()
  if(g.frame%4)return
  const t=ac.currentTime,f=g.field
  if(t>=probe)listen(t)
  const dx=f.x-p.x,dz=f.z-p.z,d=hypot(dx,f.y-p.y,dz)
  const reach=clamp(f.strength)/hypot(1,d/max(16,f.radius))
  const rotating=f.mode==='whirl',held=f.mode==='gather'||f.mode==='crush'
  const force=rotating||held||f.mode==='push'||f.mode==='throw'||f.mode==='lift'?reach:0
  const drift=f.mode==='drift'?reach:0
  const flame=f.mode==='fire'?reach:g.casting&&g.activeSpell==='light'?.13*clamp(g.charge||0):0
  const movement=clamp(hypot(p.vx,p.vy,p.vz)*.024)
  // A storm surrounds the listener even while a second spell controls
  // the field. A local Rain cast fades with distance. Mist stirs air only.
  const storm=g.rain>0
  const rain=storm?clamp(g.rain):f.mode==='rain'?reach:0
  const mist=clamp((g.weather||0)-rain)
  // Irregular wind swells shift over seconds. Only update three existing
  // voices and let Web Audio interpolate between weather observations.
  if(t>=nextWind){
   gust=2*random()-1;turn=2*random()-1;nextWind=t+1.4+3.2*random()
   air.speed.setTargetAtTime(.84+.082*gust,t,.94)
   pressure.speed.setTargetAtTime(.62+.079*turn,t,1.14)
   spray.speed.setTargetAtTime(.97-.085*gust,t,.79)
  }
  const swell=.64*gust+.36*sin(g.time*.49+turn)
  // A tunnel roof shields the listener from the patter. Blasting it
  // away or walking out restores the sky sound via the same envelopes.
  const roof=g.strata?.ceiling?.(p.x,p.z)
  const sheltered=Number.isFinite(roof)&&p.y<roof
  const altitude=storm?clamp((p.y-max(w.height(p.x,p.z),water.level(p.x,p.z))-5)/42):0
  const patter=rain*(sheltered?.22:1-.46*altitude)
  const rightX=cos(p.yaw),rightZ=sin(p.yaw),pan=(dx*rightX+dz*rightZ)/(d+1)
  const bank=bankX*rightX+bankZ*rightZ
  const wash=shore*(.135+.026*swell),drops=.19*patter
  const rustle=.086*flame+.044*drift
  const sprayPan=(bank*wash+.65*pan*((storm?0:drops)+rustle))/max(.0001,wash+drops+rustle)
  const breeze=(.063+.012*swell+.088*movement+.009*mist)*(sheltered?.56:1)
  const lift=force*(held?.068:rotating?.154:.115)
  air.gain.setTargetAtTime(breeze+lift+.039*drift,t,.33)
  air.filter.frequency.setTargetAtTime(terrain[0]+swell*92+lift*1640+patter*260+mist*75+movement*202,t,.37)
  air.pan?.setTargetAtTime(.18*turn+pan*.3*force,t,.54)
  pressure.gain.setTargetAtTime((held?.255:.186)*force+.125*rain*(sheltered?.65:1),t,.25)
  pressure.filter.frequency.setTargetAtTime(held?174:276+31*swell,t,.32)
  pressure.pan?.setTargetAtTime(.72*force*pan,t,.21)
  spray.gain.setTargetAtTime(min(.29,wash+drops+rustle),t,.41)
  spray.filter.frequency.setTargetAtTime(1470+patter*1270+shore*525+flame*546,t,.36)
  spray.pan?.setTargetAtTime(sprayPan,t,.34)
 }
 function mute(){quiet=!quiet;volume();return quiet}
 function volume(){
  if(!ac||closed)return
  const t=ac.currentTime
  master.gain.setTargetAtTime(silent()?0:masterLevel,t,silent()?.021:.085)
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
