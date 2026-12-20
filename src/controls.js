import {powerPad,SPELLS,spellByKey} from './power-pad.js'
export const schools=[
 ['Gravity','#d0b4ff','M5 16a11 11 0 1 0 22 0 11 11 0 1 0-22 0 M10 16a6 6 0 1 0 12 0 6 6 0 1 0-12 0 M2 22 30 10','Gather uses original Gravity. Slide to lift, crush or pull. Tap its arc icon again for Wild Gravity. Hold to pack, then flick to throw or release to drift.',['gather','Gather'],['wildgravity','Wild Gravity'],['lift','Lift'],['crush','Crush'],['hole','Black hole'],['fields','Gravity field']],
 ['Wind','#adf2dc','M3 13H20a4 4 0 1 0-4-4 M3 18h22a4 4 0 1 0-4-4 M7 23h10a3 3 0 1 1-3 3','Hold Wind, then slide for a tornado. Double tap the Storm pad for ball lightning. Tap the Storm icon again for Wild Storm. Release to follow or flick to send.',['whirl','Wind'],['push','Gust'],['storm','Storm'],['wildstorm','Wild Storm'],['orb','Ball lightning'],['mist','Mist']],
 ['Ember','#ffb986','M16 2C18 10 9 12 9 17L6 12Q-1 28 16 30Q33 28 25 11L22 15Q23 7 16 2ZM16 18Q8 26 16 29Q23 26 16 18Z','Slide Fire to fan flames. Hold still, then slide to charge a fireball. Double tap to put fires out.',['sun','Sunfall'],['fire','Fire'],['fireball','Fireball'],['out','Fire out'],['wave','Firebreak']],
 ['Tide','#a3deff','M16 2Q-6 28 16 29Q38 28 16 2ZM10 20Q11 24 15 24','Hold Water for a downpour, then slide for a surge. Hold Ice to freeze an area or slide to raise a wall.',['rain','Water'],['ice','Ice']],
 ['Light','#ffe7a4','M16 2v5M16 25v5M2 16h5M25 16h5M6 6l4 4M22 22l4 4M26 6l-4 4M10 22l-4 4M10 16a6 6 0 1 0 12 0 6 6 0 1 0-12 0','Tap the sun to cycle modes. Double tap the Orb pad to change time of day across the valley.',['light','Light orb'],['localday','Local day'],['localnight','Local night'],['clear','Clear sky'],['day','Time of day'],['bolt','Skystrike']],
 ['Life','#cae999','M5 29Q8 18 22 10M10 23Q1 5 29 4Q26 30 10 23ZM15 17l8-1M14 18l-1-6','Hold Bloom, then slide to send growth over the land. Double tap to revive. Hold at 4 m for giant trees.',['bloom','Bloom'],['grow','Overgrowth'],['heal','Revive'],['giant','Giant trees']],
 ['Space','#9dd9f2','M13 16a5 12 0 1 0-10 0 5 12 0 1 0 10 0 M29 16a5 12 0 1 0-10 0 5 12 0 1 0 10 0M9 16h14','Slide Time toward you to rewind or away to speed up. Tap Space to blink. Hold to fold distance or pull back to stretch it.',['slow','Time'],['rewind','Rewind'],['space','Space'],['door','Rift'],['loop','Freefall']],
 ['Blade','#ffe0b6','M3 29 12 20 M5 16l11 11 M9 20 23 4l6-1-1 7-15 13','Drag the pad to aim your sword. Adjust the length and depth of Heaven Splitter separately.',['dash','Iaido Dash'],['split','Heaven Splitter'],['slash','Side Slash'],['guard','Riposte'],['shear','Sever'],['lance','Star Lance'],['keep','Raise Keep']]
]
export const catalog=new Map(schools.flatMap(s=>s.slice(4).map(([id,title])=>
 [id,{title,school:s,color:spellByKey.get(id)?.tint||s[1]}])))
export const $=id=>document.getElementById(id)
const mark=s=>'<svg viewBox="0 0 32 32"><path d="'+s[2]+'"/></svg>'
export function travelQuery(search,q){
 const current=new URLSearchParams(search),next=new URLSearchParams(q)
 for(const key of ['quality','million','gl','aa']){
  if(!next.has(key)&&current.has(key))next.set(key,current.get(key))
 }
 return next.toString()
}
export function controls(g){
 const hud=$('hud'),wheel=$('wheel'),sheet=$('sheet'),journal=$('journal')
 const keys=new Set(),motion={x:0,z:0,up:false},cursor=new Map()
 const make=(root,label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;root.appendChild(b);return b}
 const pad=powerPad(g,select,catalog)
 let keyboard=false,strength=1
 function clear(){
  keyboard=false;cursor.clear();keys.clear();motion.stick=motion.x=motion.z=0;motion.up=false
  $('stick').classList.remove('sprint')
  $('stick').firstChild.style.transform='';$('stick').style.cssText=''
  pad.clear();if(g.casting)g.cancel()
 }
 function toggle(panel){
  clear();const on=panel.hidden
  journal.hidden=sheet.hidden=true
  panel.hidden=!on;g.paused=on;g.sound.volume()
  if(panel===sheet&&on){
   show()
   const choices=$('choices')
   ;(choices.querySelector('.selected')||choices.querySelector('button')).focus({preventScroll:true})
  }
  if(!on){
   document.documentElement.style.setProperty('--accent',catalog.get(g.key).color)
   $(panel===sheet?'choose':'menu').focus({preventScroll:true})
  }
  if(panel===journal&&on)$('info').textContent=g.info()
 }
 function select(id){
  g.key=id
  pad.sync()
  document.documentElement.style.setProperty('--accent',catalog.get(id).color)
  if(!sheet.hidden)toggle(sheet)
 }
 function show(s){
  const div=$('choices')
  document.documentElement.style.setProperty('--accent',s?s[1]:catalog.get(g.key).color)
  div.classList.toggle('book',!s)
  div.innerHTML='<h2>'+(s?s[0]:'Spellbook')+'</h2><p></p><div></div>'
  const grid=div.lastChild,hint=div.querySelector('p')
  hint.textContent=s?s[3]:'Choose a spell, or explore powers on the wheel.'
  back.hidden=!s
  function entry(id,name){
   const b=make(grid,name,()=>select(id))
   b.dataset.power=id
   b.classList.toggle('selected',id===g.key)
   b.setAttribute('aria-pressed',id===g.key)
   return b
  }
  if(s)for(const [id,name] of s.slice(4))entry(id,name)
  else for(const [index,{key,name,tip,tint,icon}] of SPELLS.entries()){
   const b=entry(key,name)
   b.dataset.spell=key;b.setAttribute('aria-keyshortcuts',String(index+1))
   b.innerHTML=icon+name;b.style.setProperty('--tint',tint);b.title=tip
   b.setAttribute('aria-description',tip)
   b.onfocus=b.onpointerenter=()=>{hint.textContent=tip}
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
 make(wheel,'Close',()=>toggle(sheet)).className='center'
 const back=make(wheel,'Spells',()=>{show();$('choices').querySelector('button').focus()})
 back.className='back'
 $('choose').onclick=()=>toggle(sheet)
 $('menu').onclick=$('close').onclick=()=>toggle(journal)
 $('day').onclick=()=>{g.period=(g.period+1)%3;toggle(journal)}
 $('expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{g.note('Full screen unavailable')}toggle(journal)}
 $('save').onclick=()=>{toggle(journal);g.note(g.save()?'Valley saved on this device':'This valley could not be saved')}
 if(g.preview)$('save').hidden=true
 $('reset').onclick=()=>{toggle(journal);g.reset()}
 const labels={prairie:'Prairie',dunes:'Dunes',snow:'Snow',jungle:'Jungle'}
 $('menu').lastChild.textContent=labels[g.world.biome]
 function travel(q){g.save();location.search=travelQuery(location.search,q)}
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
  wing.classList.toggle('fast',p.boost)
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
  const x=e.clientX,y=e.clientY,kind=button?.id||((e.pointerType!=='mouse'&&x<innerWidth*.42&&!motion.stick)?'walk':'look')
  if([...cursor.values()].some(v=>v.kind===kind))return
  if(kind==='cast'&&!pad.begin(e))return
  hud.setPointerCapture(e.pointerId)
  cursor.set(e.pointerId,{kind,x,y})
  if(kind==='jump'){motion.up=true;g.jump()}
  if(kind==='walk'){
   const b=$('stick'),r=b.offsetWidth/2
   motion.stick=r;b.style.left=(x-r)+'px';b.style.top=(y-r)+'px'
  }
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
   const b=$('stick'),r=motion.stick,d=Math.hypot(x,y),k=r/Math.max(r,d)
   if(d>r){
    v.x+=x*(1-k);v.y+=y*(1-k)
    b.style.left=(v.x-r)+'px';b.style.top=(v.y-r)+'px'
   }
   const strength=Math.max(0,(Math.min(1,d/r)-.12)/.88)
   motion.x=x*strength/(d||1);motion.z=-y*strength/(d||1)
   b.classList.toggle('sprint',d>.93*r)
   b.firstChild.style.transform='translate('+x*k+'px,'+y*k+'px)'
  }
  if(v.kind==='cast')pad.slide(x,y,e)
 }
 hud.onpointerup=hud.onpointercancel=hud.onlostpointercapture=e=>{
  const v=cursor.get(e.pointerId);if(!v)return
  cursor.delete(e.pointerId)
  if(v.kind==='walk'){motion.stick=motion.x=motion.z=0;$('stick').classList.remove('sprint');$('stick').firstChild.style.transform='';$('stick').style.cssText=''}
  if(v.kind==='cast'){
   const up=e.type==='pointerup'
   if(up)pad.slide(e.clientX-v.x,e.clientY-v.y,e)
   pad.clear(!up)
  }
  if(v.kind==='jump')motion.up=false
 }
 if(!g.bench){
  addEventListener('blur',clear)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()})
 }
 function steer(){
  pad.arrows(keys.has('ArrowRight')-keys.has('ArrowLeft'),keys.has('ArrowDown')-keys.has('ArrowUp'),strength)
 }
 addEventListener('keydown',e=>{
  if(e.repeat||g.bench||e.altKey||e.ctrlKey||e.metaKey)return
  if(e.code==='KeyQ'){toggle(sheet);return}
  if(!sheet.hidden&&/^Digit[1-9]$/.test(e.code)){
   const spell=SPELLS[Number(e.code.slice(-1))-1]
   if(spell)select(spell.key)
   return
  }
  if(e.code==='Escape'){toggle(sheet.hidden?journal:sheet);return}
  if(g.paused||!keyboard&&e.target?.tagName==='INPUT'&&e.code.startsWith('Arrow'))return
  keys.add(e.code)
  if(e.code==='Space'){e.preventDefault();g.jump()}
  if(e.code==='KeyF')fly()
  if(e.code==='KeyB')boost()
  if((e.code==='KeyR'||e.code==='KeyE')&&pad.begin()){
   keyboard=e.code
   if(keys.has('ArrowRight')||keys.has('ArrowLeft')||keys.has('ArrowUp')||keys.has('ArrowDown'))steer()
  }
  if(e.code.startsWith('Arrow')&&keyboard){e.preventDefault();steer()}
  if(/^Digit[6-9]$/.test(e.code)){strength=(Number(e.code.slice(-1))-5)/4;if(keyboard)steer()}
  if(e.code==='BracketLeft'||e.code==='BracketRight')pad.nudge(e.code==='BracketLeft'?-5:5)
  if(e.code==='Comma'||e.code==='Period')pad.nudge(e.code==='Comma'?-5:5,true)
  if(g.casting||e.shiftKey)return
  if(/^Digit[1-5]$/.test(e.code))pad.pick(Number(e.code.slice(-1))-1)
  if(e.code==='KeyG')pad.changeSword()
  if(e.code==='KeyL')pad.changeLight()
  if(e.code==='KeyP'||e.code==='Tab'&&e.target===document.body){e.preventDefault();pad.next()}
 })
 addEventListener('keyup',e=>{
  keys.delete(e.code)
  if(!keyboard)return
  if(e.code.startsWith('Arrow'))steer()
  if(e.code===keyboard){
   if(e.shiftKey)pad.arrows(0,-1,strength)
   keyboard=false;pad.clear(false)
  }
 })
 select(g.key)
 return ()=>{
  g.side=motion.x+keys.has('KeyD')-keys.has('KeyA')
  g.forward=motion.z+keys.has('KeyW')-keys.has('KeyS')
  g.up=motion.up||keys.has('Space')
  g.descend=g.p.flying&&(keys.has('KeyC')||!keyboard&&(keys.has('ShiftLeft')||keys.has('ShiftRight')))
  syncFlight()
  if(g.casting)pad.step()
 }
}
