// Impact, flower and air effects. One noise buffer and two looping
// voices are shared for the lifetime of the page, with no remote assets.
export function createFoley(g){
 let ac,buffer,master,wind,windTone,rumble,quiet=false,next=0,level=0
 function noise(high){
  const s=ac.createBufferSource(),f=ac.createBiquadFilter(),gain=ac.createGain()
  s.buffer=buffer;s.loop=true;f.type='lowpass';f.frequency.value=high;gain.gain.value=0
  s.connect(f);f.connect(gain);gain.connect(master);s.start(0,Math.random())
  return {s,f,gain:gain.gain}
 }
 function open(){
  if(!window.AudioContext||g.bench)return
  if(ac){ac.resume().catch(()=>{});return}
  ac=new AudioContext()
  buffer=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate)
  const data=buffer.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
  master=ac.createGain();master.gain.value=.38;master.connect(ac.destination)
  const air=noise(800);wind=air.gain;windTone=air.f.frequency
  rumble=noise(135).gain
 }
 function burst(power,cutoff=860){
  if(!ac||quiet||ac.currentTime<next)return
  const t=ac.currentTime;next=t+.095
  const {s,f,gain}=noise(cutoff)
  f.frequency.exponentialRampToValueAtTime(120,t+.51)
  gain.setValueAtTime(0,t);gain.linearRampToValueAtTime(.68*power,t+.008)
  gain.exponentialRampToValueAtTime(.0001,t+.6+power*.47)
  s.stop(t+1.18)
 }
 // Colours in a flower bank share one note. The meadow rate-limits
 // attacks, so an individual blade can never trigger its own voice.
 function chime(i){
  if(!ac||quiet||g.paused)return
  const t=ac.currentTime,note=[293.66,329.63,440,493.88,587.33,659.26][i]
  const osc=ac.createOscillator(),env=ac.createGain()
  osc.frequency.value=note
  env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(.09,t+.04)
  env.gain.exponentialRampToValueAtTime(.0001,t+1.43)
  osc.connect(env);env.connect(master);osc.start(t);osc.stop(t+1.48)
 }
 function step(){
  if(!ac||g.frame%4)return
  const t=ac.currentTime,f=g.field
  const force=f.mode==='whirl'||f.mode==='gather'||f.mode==='push'?f.strength:0
  const movement=Math.min(1,Math.hypot(g.p.vx,g.p.vy,g.p.vz)*.024)
  wind.setTargetAtTime(.073+.019*Math.sin(g.time*.49)+.36*force+.185*movement,t,.17)
  windTone.setTargetAtTime(540+force*580+g.weather*1000+movement*220,t,.16)
  rumble.setTargetAtTime(.36*force+.35*g.weather,t,.21)
  if(g.shake>level+.022)burst(.55+g.shake*2)
  level=g.shake
 }
 function mute(){quiet=!quiet;volume();return quiet}
 function volume(){if(ac)master.gain.setTargetAtTime(quiet||document.hidden||g.paused?0:.38,ac.currentTime,.045)}
 addEventListener('visibilitychange',volume)
 addEventListener('pointerdown',open,{once:true})
 addEventListener('keydown',open,{once:true})
 return {step,burst,chime,mute,volume}
}
