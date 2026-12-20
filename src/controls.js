import {powerPad,elements} from './power-pad.js'
export const schools=[
 ['Gravity','#d0b4ff','M5 16a11 11 0 1 0 22 0 11 11 0 1 0-22 0 M10 16a6 6 0 1 0 12 0 6 6 0 1 0-12 0 M2 22 30 10','Gather and throw debris, or split the ground with Faultline.',['gather','Gather'],['hole','Black hole'],['lift','Lift'],['crush','Crush'],['fault','Faultline']],
 ['Wind','#adf2dc','M3 13H20a4 4 0 1 0-4-4 M3 18h22a4 4 0 1 0-4-4 M7 23h10a3 3 0 1 1-3 3','Bend the meadow, send a vortex or sweep a path with Slipstream.',['whirl','Whirl'],['push','Gust'],['mist','Mist'],['storm','Storm'],['slip','Slipstream']],
 ['Ember','#ffb986','M16 2C18 10 9 12 9 17L6 12Q-1 28 16 30Q33 28 25 11L22 15Q23 7 16 2ZM16 18Q8 26 16 29Q23 26 16 18Z','Drop a star or turn ice into a rising steam vent.',['sun','Sunfall'],['fireball','Fireball'],['fire','Flame'],['wave','Firebreak'],['vent','Sun vent']],
 ['Tide','#a3deff','M16 2Q-6 28 16 29Q38 28 16 2ZM10 20Q11 24 15 24','Feed a stream or raise stepping stones in the shallows.',['rain','Water'],['ice','Ice'],['out','Quench'],['frost','Frost nova'],['spring','Wellspring'],['reef','Prism reef']],
 ['Light','#ffe7a4','M16 2v5M16 25v5M2 16h5M25 16h5M6 6l4 4M22 22l4 4M26 6l-4 4M10 22l-4 4M10 16a6 6 0 1 0 12 0 6 6 0 1 0-12 0','Float lilies, charge a lake or ride an aurora updraft.',['light','Lantern'],['day','Sunshift'],['bolt','Skystrike'],['orb','Ball lightning'],['lanterns','Moon lilies'],['aurora','Aurora']],
 ['Life','#cae999','M5 29Q8 18 22 10M10 23Q1 5 29 4Q26 30 10 23ZM15 17l8-1M14 18l-1-6','Regrow clearings. Steer a Glow swarm with the wind.',['bloom','Bloom'],['grow','Overgrowth'],['giant','Giant trees'],['heal','Revive'],['vine','Briar net'],['swarm','Glow swarm']],
 ['Space','#9dd9f2','M13 16a5 12 0 1 0-10 0 5 12 0 1 0 10 0 M29 16a5 12 0 1 0-10 0 5 12 0 1 0 10 0M9 16h14','Link rifts, bend time or cast Rain bridge on water, then land.',['door','Rift'],['loop','Freefall'],['slow','Slow time'],['rewind','Rewind'],['bore','Bore'],['bridge','Rain bridge']],
 ['Blade','#ffe0b6','M3 29 12 20 M5 16l11 11 M9 20 23 4l6-1-1 7-15 13','Sever a tower. Time a guard to return a shot.',['shear','Sever'],['dash','Iaido dash'],['guard','Riposte'],['keep','Raise Keep'],['lance','Star Lance'],['slash','Side slash']]
]
export const catalog=new Map(schools.flatMap(s=>s.slice(4).map(([id,title])=>[id,{title,school:s,color:s[1]}])))
export const $=id=>document.getElementById(id)
const mark=s=>'<svg viewBox="0 0 32 32"><path d="'+s[2]+'"/></svg>'
export function controls(g){
 const hud=$('hud'),wheel=$('wheel'),sheet=$('sheet'),journal=$('journal')
 const keys=new Set(),motion={x:0,z:0,up:false},cursor=new Map()
 const make=(root,label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;root.appendChild(b);return b}
 const pad=powerPad(g,select,catalog)
 function clear(){cursor.clear();keys.clear();motion.x=motion.z=0;motion.up=false;$('stick').firstChild.style.transform='';$('stick').style.cssText='';pad.clear();if(g.casting)g.cancel()}
 function toggle(panel){
  clear();const on=panel.hidden
  journal.hidden=sheet.hidden=true
  panel.hidden=!on;g.paused=on;g.sound.volume()
  if(panel===sheet&&on){
   show(catalog.get(g.key).school)
   wheel.querySelector('.selected').focus({preventScroll:true})
  }
  if(panel===sheet&&!on)$('choose').focus({preventScroll:true})
  if(panel===journal&&on)$('info').textContent=g.info()
 }
 function select(id){
  g.key=id;const s=catalog.get(id)
  pad.sync()
  document.documentElement.style.setProperty('--accent',s.color)
  if(!sheet.hidden)toggle(sheet)
 }
 function show(s){
  document.documentElement.style.setProperty('--accent',s[1])
  const div=$('choices');div.innerHTML='<div class="eyebrow">SPELLCRAFT</div><h2>'+s[0]+'</h2><p>'+s[3]+'</p><div></div>'
  for(const [id,name] of s.slice(4)){
   const b=make(div.lastChild,name,()=>select(id))
   b.classList.toggle('selected',id===g.key)
   b.setAttribute('aria-pressed',id===g.key)
   if(elements.includes(id))b.setAttribute('aria-keyshortcuts','Shift+'+(elements.indexOf(id)+1))
  }
  schools.forEach((row,i)=>{
   wheel.children[i].classList.toggle('selected',s===row)
   wheel.children[i].setAttribute('aria-pressed',s===row)
  })
 }
 schools.forEach((s,i)=>{
  const a=Math.PI*i/4,b=make(wheel,s[0],()=>show(s))
  b.innerHTML=mark(s)+s[0]
  b.style.cssText='left:'+(50+40*Math.sin(a))+'%;top:'+(50-40*Math.cos(a))+'%;--accent:'+s[1]
 })
 make(wheel,'Close',()=>{toggle(sheet);select(g.key)}).className='center'
 $('choose').onclick=()=>toggle(sheet)
 $('menu').onclick=$('close').onclick=()=>toggle(journal)
 $('day').onclick=()=>{g.period=(g.period+1)%3;toggle(journal)}
 $('expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{g.note('Full screen unavailable')}toggle(journal)}
 $('save').onclick=()=>{toggle(journal);g.note(g.save()?'Valley saved on this device':'This valley could not be saved')}
 if(g.preview)$('save').hidden=true
 $('reset').onclick=()=>{toggle(journal);g.reset()}
 $('range').lastChild.oninput=e=>{g.radius=+e.target.value;$('range').firstChild.textContent=g.radius+' m'}
 const labels={prairie:'Prairie',dunes:'Dunes',snow:'Snow',jungle:'Jungle'}
 $('menu').lastChild.textContent=labels[g.world.biome]
 function travel(q){g.save();location.search=q}
 for(const k in labels)make($('places'),labels[k],()=>travel('place='+k)).classList.toggle('active',k===g.world.biome)
 for(const [name,x,z] of [['Village',512,512],['Lake',552,515],['North fork',1710,1344],['Jade wheel',3270,3112],['Amber wheel',1310,3454]]){
  make($('journeys'),name,()=>{toggle(journal);g.journey(x,z);g.note(name)})
 }
 make($('places'),'Face guardian',()=>{toggle(journal);g.guardian.summon(g.p)})
 const audio=make($('trial').parentElement,'Sound on',()=>{audio.textContent=g.sound.mute()?'Sound off':'Sound on'})
 if(g.light?.reflection){
  const mode=g.light.reflection.stats
  const mirror=make($('trial').parentElement,'Water mirrors on',()=>{
   mode.enabled=!mode.enabled
   mirror.textContent=mode.enabled?'Water mirrors on':'Water mirrors off'
   mirror.setAttribute('aria-pressed',String(mode.enabled))
  })
  mirror.setAttribute('aria-pressed','true')
 }
 $('trial').onclick=()=>travel('bench=all&place='+g.world.biome)
 $('stress').onclick=()=>travel('bench=all&place='+g.world.biome+'&million=1')
 const wing=$('fly'),fast=$('boost')
 let lastFlying,lastBoost
 function syncFlight(){
  const p=g.p
  if(!p.flying)p.boost=false
  if(lastFlying===p.flying&&lastBoost===p.boost)return
  lastFlying=p.flying;lastBoost=p.boost
  wing.classList.toggle('flying',p.flying)
  wing.setAttribute('aria-pressed',p.flying)
  fast.setAttribute('aria-pressed',p.boost)
 }
 function fly(){
  const p=g.p
  p.boost=false;p.flying=!p.flying;p.vy=p.flying?6:0
  syncFlight()
 }
 function boost(){
  const p=g.p
  if(!p.flying){p.flying=true;p.vy=9;p.boost=true}
  else p.boost=!p.boost
  syncFlight()
  g.note(p.boost?'Extra Fast Flight':'Normal flight')
 }
 wing.onclick=fly;fast.onclick=boost
 function down(e){
  if(g.paused||e.target.closest('input,label'))return
  const button=e.target.closest('button')
  if(button&&!['cast','jump'].includes(button.id))return
  const x=e.clientX,y=e.clientY,kind=button?.id||((e.pointerType!=='mouse'&&x<innerWidth*.4&&y>innerHeight*.3)?'walk':'look')
  if([...cursor.values()].some(v=>v.kind===kind))return
  hud.setPointerCapture(e.pointerId)
  cursor.set(e.pointerId,{kind,x,y,send:false})
  if(kind==='cast')pad.begin()
  if(kind==='jump'){motion.up=true;g.jump()}
  if(kind==='walk'){const b=$('stick');b.style.left=(x-b.offsetWidth/2)+'px';b.style.top=(y-b.offsetHeight/2)+'px'}
 }
 hud.onpointerdown=down
 hud.onpointermove=e=>{
  const v=cursor.get(e.pointerId);if(!v)return
  const x=e.clientX-v.x,y=e.clientY-v.y
  if(v.kind==='look'){
   g.p.yaw+=x*.0054;g.p.pitch=Math.max(-1.43,Math.min(1.2,g.p.pitch-y*.0045))
   v.x=e.clientX;v.y=e.clientY
  }
  if(v.kind==='walk'){
   const d=Math.max(41,Math.hypot(x,y))
   motion.x=x/d;motion.z=-y/d;$('stick').firstChild.style.transform='translate('+34*motion.x+'px,'+(-34*motion.z)+'px)'
  }
  if(v.kind==='cast')v.gesture=pad.slide(x,y)
 }
 hud.onpointerup=hud.onpointercancel=hud.onlostpointercapture=e=>{
  const v=cursor.get(e.pointerId);if(!v)return
  cursor.delete(e.pointerId)
  if(v.kind==='walk'){motion.x=motion.z=0;$('stick').firstChild.style.transform='';$('stick').style.cssText=''}
  if(v.kind==='cast'){if(e.type==='pointerup')g.release(!!v.gesture?.send,v.gesture);else g.cancel();pad.clear()}
  if(v.kind==='jump')motion.up=false
 }
 if(!g.bench)addEventListener('blur',clear)
 addEventListener('keydown',e=>{
  if(e.repeat||g.bench)return
  keys.add(e.code)
  if(e.code==='KeyE')toggle(sheet)
  if(e.code==='Escape')toggle(sheet.hidden?journal:sheet)
  if(g.paused)return
  if(e.code==='Space'){e.preventDefault();g.jump()}
  if(e.code==='KeyF')fly()
  if(e.code==='KeyB'&&!e.ctrlKey&&!e.metaKey&&!e.altKey)boost()
  if(!g.casting&&e.code==='KeyR')g.cast(g.key,Infinity)
  if(!g.casting&&/^Digit[1-8]$/.test(e.code)){
   const index=Number(e.code.slice(-1))-1
   select(e.shiftKey&&elements[index]||schools[index][4][0])
  }
 })
 addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyR')g.release(e.shiftKey)})
 select(g.key)
 return ()=>{
  g.side=motion.x+keys.has('KeyD')-keys.has('KeyA')
  g.forward=motion.z+keys.has('KeyW')-keys.has('KeyS')
  g.up=motion.up||keys.has('Space')
  syncFlight()
  if(g.casting)pad.step([...cursor.values()].find(v=>v.kind==='cast')?.gesture)
 }
}
