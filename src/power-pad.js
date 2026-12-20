// Arc, gesture thresholds and spell marks adapted from the owner's
// Biomesss src/ui/{touch,spellbook}.js and src/game/powers.js.
const ICONS = {
  boost: '<path d="M4 5.5 10.5 12 4 18.5 M13 5.5 19.5 12 13 18.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  sun: '<circle cx="12" cy="12" r="5.2" fill="currentColor"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3M4 4l2.2 2.2m11.6 11.6L20 20M4 20l2.2-2.2M17.8 6.2L20 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  wind: '<path d="M4 9h11a3 3 0 1 0-3-3M4 14h15a3 3 0 1 1-3 3M4 19h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  fire: '<path d="M12 2c1 4 5 5.500 5 10.500A5 5 0 0 1 7 13c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z" fill="currentColor"/>',
  water: '<path d="M12 2.500c3 4.500 6 7.500 6 11.500a6 6 0 0 1-12 0c0-4 3-7 6-11.500z" fill="currentColor"/>',
  gravity: '<circle cx="12" cy="12" r="3.200" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.600 2.600M16.400 16.400L19 19M19 5l-2.600 2.600M7.600 16.400L5 19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ice: '<path d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M12 5.500l-2.300-2M12 5.500l2.300-2M12 18.500l-2.300 2M12 18.500l2.300 2" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round"/>',
  lightning: '<path d="M6.500 12.500a4.250 4.250 0 0 1 .5-8.470A5.500 5.500 0 0 1 17.600 5.200 3.700 3.700 0 0 1 17.500 12.500z" fill="currentColor"/><path d="M13.400 13.400L8 20h3.300L9.900 24l5.900-7h-3.300l1.900-3.600z" fill="currentColor"/>',
  growth: '<path d="M12 21V11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 12C12 7 8 4 3 4c0 5 3.500 8 9 8zM12 14c0-4 3-7 8-7 0 4-3 7-8 7z" fill="currentColor"/>',
  mist: '<path d="M3 7h13M6 11h15M3 15h14M7 19h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  time: '<path d="M6 3h12M6 21h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7.500 3c0 4.500 4.500 6 4.500 9s-4.500 4.500-4.500 9M16.500 3c0 4.500-4.500 6-4.500 9s4.500 4.500 4.500 9" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/><path d="M9.400 6.500h5.200c-.6 1.600-2.600 2.400-2.600 3.800 0-1.400-2-2.200-2.600-3.800zM8.700 20.200c.8-2.600 3.300-3 3.300-5 0 2 2.500 2.400 3.300 5z" fill="currentColor"/>',
  space: '<circle cx="12" cy="12" r="8.600" fill="none" stroke="currentColor" stroke-width="2.200"/><path d="M12 6.800l1.300 3.900 3.900 1.300-3.900 1.300L12 17.200l-1.300-3.900L6.800 12l3.900-1.300z" fill="currentColor"/>',
  jump: '<path d="M12 19V6M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>',
  fly: '<path d="M3.500 18.500Q7.500 7 20.500 3.500Q17.500 12.500 3.500 18.500zM5 20Q12 12.500 21.500 10.500Q16.500 17 5 20zM7 21.500Q13 17.500 20 17Q14.500 21 7 21.500z" fill="currentColor"/>',
  tornado: '<path d="M3 4.500h18M5 8.500h14M7.500 12.500h10M10 16.500h6M12 20.500h3" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round"/>',
  throw: '<circle cx="7.500" cy="16.500" r="4.200" fill="currentColor"/><path d="M13 11l7.500-7M20.500 4h-5.500M20.500 4v5.500" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round"/>',
  hole: '<circle cx="12" cy="12" r="4.600" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="3.800" transform="rotate(-22 12 12)" fill="none" stroke="currentColor" stroke-width="1.900"/>',
  fireball: '<circle cx="15.500" cy="8.500" r="5" fill="currentColor"/><path d="M11 13L4 20M8.500 9.500L3 15M14.500 15.500L9.500 20.500" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linecap="round"/>',
  out: '<path d="M12 3.500c0.800 3.200 4.800 5 4.800 9.500a4.800 4.800 0 0 1-9.600 0c0-2.300 1.500-3.100 2-5C10.600 9.700 11.600 6.500 12 3.500z" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linejoin="round"/><path d="M4.500 4.500l15 15" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>',
  fields: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.700" stroke-dasharray="3.200 2.400"/><path d="M12 5.500v13M8.300 9l3.700-3.700L15.700 9M8.300 15l3.700 3.700 3.700-3.700" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
  sword: '<path d="M20 4L9.500 14.500M20 4l-1 4.200M20 4l-4.200 1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M6.500 12.500l5 5M8.300 15.700L4 20" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
  oneline: '<path d="M3 20L21 4" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-dasharray="2 2.200"/><path d="M8 13l7-7 3-1-1 3-7 7M7 12l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  crescent: '<path d="M3 15c3 3.500 15 3.500 18 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M6 11L17 4.500l2.500-.5-.8 2.400L8 13M5.500 10l3.200 4" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"/>',
  iaido: '<path d="M4 18.500L15 7.500l4-1.500-1.500 4L6.500 21z" fill="currentColor"/><path d="M15 7.500l5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 15.500l5.500 5.500" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
};

// One mark per spell, shared by the picker and the thumb pad.
const glyph = paths => `<svg viewBox="0 0 32 32" width="100%" height="100%" aria-hidden="true" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

export const SPELLS = [
  ['guard', 'Riposte', 'Reflect a hit within 1.5 seconds', '#91ebce',
    '<path d="M16 3 27 7v6q0 10-11 16Q5 23 5 13V7Z"/><path d="m10 18 6-9 6 9-6-3Z" fill="currentColor"/><path d="M16 15v7"/>'],
  ['door', 'Rift', 'Tap two places to link them', '#bdabff',
    '<ellipse cx="9" cy="14" rx="5.5" ry="10.5"/><ellipse cx="23" cy="18" rx="5.5" ry="10.5"/><path d="M9 16h14m-3-3 3 3-3 3"/>'],
  ['loop', 'Freefall', 'Stack two vertical portals', '#89d9ff',
    '<ellipse cx="16" cy="6.5" rx="12" ry="3.8"/><ellipse cx="16" cy="25.5" rx="12" ry="3.8"/><path d="M16 7v11m-4-4 4 4 4-4M6 13v4m20-4v4"/>'],
  ['shear', 'Sever', 'Slice through structures', '#ffd591',
    '<path d="M5 22 26 4l-8 11z" fill="currentColor"/><path d="M6 27Q17 24 28 12M4 15l2-4 4-2-4-1-2-4"/>'],
  ['sun', 'Sunfall', 'Hold to charge a molten star', '#ffac72',
    '<path d="M5 14 16 3m-5 13L24 3m-8 18L29 7M10 29l7-7"/><circle cx="10" cy="22" r="7" fill="currentColor"/><path d="m21 24 4-1 1-4 1 4 3 1-3 1-1 4-1-4Z" stroke-width="1.3"/>'],
  ['bolt', 'Skystrike', 'Hold to charge a lightning strike', '#ffe988',
    '<path d="m19 3-4 10h8L11 29l4-12H8Z" fill="currentColor"/><path d="m6 6-3 5m23-1-3 5m-1 6-4 6M8 24l-3 4"/>'],
  ['lance', 'Star Lance', 'Hold to repeat a piercing ray', '#ffd2f6',
    '<path d="m3 29 15-19 2-7 2 7 7 2-7 2-2 7-1-6Z" fill="currentColor" stroke-width="1.3"/><path d="M4 20 12 12m0 16 4-4M26 3l3 3m0-3-3 3"/>'],
  ['wave', 'Firebreak', 'Send a wave of flame', '#ff9580',
    '<path d="M7 24c-7-5 2-10 0-15 3 1 4 5 4 6 5-6 0-9 6-13-1 6 6 8 5 14 2-1 3-3 3-5 6 8 1 12-1 13"/><path d="m4 28 12-7 12 7-12-3Z" fill="currentColor"/>'],
  ['keep', 'Raise Keep', 'Summon a stone watchtower', '#bcdaca',
    '<path d="M6 4h4v4h4V4h4v4h4V4h4v8l-3 3 2 13H7l2-13-3-3ZM9 15h14"/><path d="M13 28v-5a3 3 0 0 1 6 0v5" fill="currentColor"/>']
].map(([key, name, tip, tint, paths]) => ({key, name, tip, tint, icon:glyph(paths)}));

export const spellByKey = new Map(SPELLS.map(spell => [spell.key, spell]));
export const pages=[
 [['wind','whirl','push'],['fire','fire','fireball','out'],['water','rain'],['gravity','gather','lift','hole','crush','fields','wildgravity'],['ice','ice']],
 [['lightning','storm','orb','wildstorm'],['mist','mist'],['growth','bloom','grow','heal','giant'],['time','slow','rewind'],['space','space']]
]
export const blades=[['iaido','dash'],['oneline','split'],['crescent','slash']]
const variants={gather:'wildgravity',storm:'wildstorm'}
export function choosePower(base,current){
 return base===current&&variants[base]||base
}
const lights=['light','localday','localnight','clear']
const double={fire:'out',gather:'fields',storm:'orb',bloom:'heal',light:'day'}
const destructiveTap=id=>id==='gather'||id==='storm'
const launch={whirl:'Tornado',fire:'Fireball',gather:'Throw',bloom:'Overgrowth'}
const directional={wildgravity:'Throw',wildstorm:'Send storm',whirl:'Stream',fire:'Fire stream',rain:'Surge',ice:'Ice wall',storm:'Bolt chain',mist:'Fog bank',bloom:'Wild growth'}
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+ICONS[k]+'</svg>'

// The first crossing, not time spent dragging, distinguishes a sweep
// from a charged send. Hysteresis keeps an unsteady thumb from repeatedly
// changing mode. A fully recentered pad can start another stroke.
export function castInput(g,now=()=>performance.now()){
 let start=0,tapped=-Infinity,prior='',base='',id='',gesture=null
 function begin(){
  if(id||g.casting)return false
  start=now();base=g.key
  id=(base===prior&&start-tapped<350&&double[base])||base
  prior='';gesture=null
  // Cancel the queued slam or bolt before casting its alternate form.
  if(id!==base&&destructiveTap(base))g.cancelTap?.()
  g.cast(base,Infinity,false,id)
  return true
 }
 function move(x,y){
  if(!id)return
  const d=Math.hypot(x,y),moving=!!gesture?.send
  if(d>(moving?.16:.32)){
   const strength=Math.max(0,Math.min(1,(d-.32)/(1.35-.32)))
   gesture={id,send:true,angle:Math.atan2(x,-y),strength,early:moving?gesture.early:now()-start<450}
  }else if(moving)gesture={id,send:false,angle:0,strength:0,early:false}
  else return gesture
  g.steer?.(gesture)
  return gesture
 }
 function finish(){
  if(!id)return
  const end=now()
  const tap=end-start<240&&base===id&&!gesture?.send
  // Finish the physical press immediately. Only the destructive impact
  // waits for a possible second tap, never a held cast or a throw.
  g.deferTap=tap&&destructiveTap(id)
  try{
   g.release(!!gesture?.send,gesture)
   if(tap){prior=base;tapped=end}
  }finally{g.deferTap=false;id='';gesture=null}
 }
 function cancel(){
  if(id)g.cancel()
  prior=id='';gesture=null
 }
 return {begin,move,finish,cancel,get id(){return id},get gesture(){return gesture}}
}

const wide=new Set(['whirl','push','rain','ice','storm','orb','mist','bloom','grow','giant','heal','slow','rewind'])
const limits={dash:[6,500,40],split:[4,1500,600],slash:[3,150,25]}
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
export function rangeFor(id,step){
 const blade=limits[id],large=wide.has(id)||id==='split'
 const [lo,hi]=blade||[4,large?1500:50],max=large?95:100
 const reach=Math.round(lo*(hi/lo)**clamp(step/max,0,1))
 return {rangeKey:id,radius:clamp(reach,4,50),wideRadius:!blade&&reach>50?reach:0,
  swordReach:blade?reach:0,whole:large&&step>=max}
}
function reachSlider(g){
 const el=id=>document.getElementById(id)
 const main=el('range'),depth=el('depth'),size=main.lastChild,cut=depth.lastChild
 // Store the raw thumb position. Converting a rounded 1500 m back into
 // a slider step could inadvertently arm a whole-map cast.
 const initial=g.radius||20,memory={}
 function slot(){return limits[g.key]?g.key:wide.has(g.key)?'wide':'regular'}
 function resize(){
  const r=rangeFor(g.key,+size.value)
  Object.assign(g,r)
  const reach=r.swordReach||r.wideRadius||r.radius
  memory[slot()]=+size.value
  const text=main.firstChild.textContent=r.whole?'Whole map':spellByKey.has(g.key)?Math.round(+size.value)+'%':reach+' m'
  main.classList.toggle('whole',r.whole)
  main.style.setProperty('--fill',size.value+'%')
  size.setAttribute('aria-valuetext',text)
 }
 function changeDepth(){
  g.cutDepth=Math.round(100**(+cut.value/100))
  depth.firstChild.textContent=g.cutDepth+' m'
  cut.setAttribute('aria-valuetext',g.cutDepth+' m')
  depth.style.setProperty('--fill',cut.value+'%')
 }
 function sync(){
  const k=slot(),large=k==='wide'||k==='split'
  const [lo,hi,def]=limits[k]||[4,large?1500:50,initial]
  size.value=memory[k]??(large?95:100)*Math.log(def/lo)/Math.log(hi/lo)
  depth.hidden=g.key!=='split'
  resize()
 }
 size.oninput=resize;cut.oninput=changeDepth;changeDepth()
 return {sync,nudge(delta,isDepth){
  if(isDepth&&depth.hidden)return
  const input=isDepth?cut:size
  input.value=clamp(+input.value+delta,+input.min,+input.max)
  input.oninput()
 }}
}
export function powerPad(g,select,catalog){
 const el=id=>document.getElementById(id)
 const dock=el('dock'),pad=el('cast'),knob=el('rune'),label=pad.querySelector('strong'),arrow=pad.querySelector('.tc-padarrow')
 const title=id=>catalog.get(id).title,padName=id=>id==='gather'?'Gravity':title(id)
 const input=castInput(g),range=reachSlider(g)
 let page=0,previous='whirl',blade='dash',drawn=false,radius=46
 let px=0,py=0,tm=0,over=null,bounds=null
 let castX=0,castY=0,last=0,turnX=0,turnY=0,moved=false
 function button(name,fn){
  const b=document.createElement('button')
  b.className='tc-btn tc-'+name;b.onclick=()=>{if(!input.id&&!g.casting)fn()};dock.append(b)
  return b
 }
 function pick(i){
  const row=(drawn?blades:pages[page])[i]
  if(!row)return
  const id=choosePower(row[1],g.key)
  select(id)
  const tip={
   gather:'Gravity · Hold to gather. Tap the icon again for Wild Gravity.',
   wildgravity:'Wild Gravity · Hold to pack. Flick to throw or release to drift.',
   storm:'Storm · Double tap the pad for ball lightning. Tap the icon again for Wild Storm.',
   wildstorm:'Wild Storm · Hold to charge. Flick to send or release to follow.'
  }
  g.note(tip[id]||catalog.get(id).school[3])
 }
 function next(){
  if(drawn)pick((blades.findIndex(row=>row[1]===g.key)+1)%blades.length)
  else{page=1-page;paint()}
 }
 function changeSword(){select(drawn?previous:blade)}
 function changeLight(){
  select(lights[(lights.indexOf(g.key)+1)%lights.length])
  g.note(title(g.key)+' · Tap the sun to change mode')
 }
 const arc=pages[0].map((_,i)=>button('sel',()=>pick(i)))
 const flip=button('page',next),sword=button('sword',changeSword),sun=button('sun',changeLight)
 for(const [b,key] of [[flip,'P'],[sword,'G'],[sun,'L']])b.setAttribute('aria-keyshortcuts',key)
 sword.ariaLabel='Toggle sword';sword.innerHTML=icon('sword')
 el('jump').innerHTML=icon('jump');el('fly').innerHTML=icon('fly');el('boost').innerHTML=icon('boost')
 function layout(){
  const s=Math.max(.74,Math.min(1.25,innerHeight/330,innerWidth/435))
  radius=s*46
  const place=(b,x,y,r)=>{
   b.style.width=b.style.height=2*r*s+'px'
   b.style.right=(x-r)*s+'px';b.style.bottom=(y-r)*s+'px'
  }
  const polar=(b,degrees,len,r)=>place(b,66-len*Math.cos(degrees*Math.PI/180),62-len*Math.sin(degrees*Math.PI/180),r)
  arc.forEach((b,i)=>polar(b,200+i*24,100,19))
  polar(flip,236,138,15);polar(sword,214,142,15);place(sun,97,201,17)
  place(el('jump'),157,45,29);place(el('fly'),224,42,26);place(pad,66,62,46)
  place(el('boost'),224,104,25)
  el('depth').style.bottom=el('range').style.bottom='calc(env(safe-area-inset-bottom) + '+184*s+'px)'
  dock.style.setProperty('--s',s)
 }
 addEventListener('resize',layout);layout()

 function paint(){
  flip.hidden=sun.hidden=drawn
  flip.ariaLabel='Next powers · Page '+(page+1)+' of 2'
  flip.innerHTML='<span class="tc-dots">'+pages.map((_,i)=>'<i class="'+(page===i?'on':'')+'"></i>').join('')+'</span>'
  arc.forEach((b,i)=>{
   const row=(drawn?blades:pages[page])[i]
   b.hidden=!row
   if(!row)return
   const selected=row.slice(1).includes(g.key)
   b.className='tc-btn tc-sel tc-'+(drawn?'sword':row[0])+(selected?' sel':'')
   const alt=variants[row[1]],wild=!!alt&&alt===g.key
   b.dataset.variant=alt?(wild?'II':'I'):''
   b.classList.toggle('tc-wild',wild)
   b.innerHTML=icon(row[0]);b.ariaLabel=title(wild?alt:row[1])
   b.title=alt&&selected?'Switch to '+title(wild?row[1]:alt):b.ariaLabel
   b.setAttribute('aria-keyshortcuts',String(i+1));b.setAttribute('aria-pressed',selected)
  })
  const light=lights.includes(g.key)
  sun.innerHTML=light?'<span>'+['Orb','Day','Night','Clear'][lights.indexOf(g.key)]+'</span>':icon('sun')
  sun.ariaLabel=light?title(g.key)+' · Next light mode':'Light'
  sword.classList.toggle('sel',drawn);sun.classList.toggle('sel',light)
  sword.setAttribute('aria-pressed',drawn);sun.setAttribute('aria-pressed',light)
 }
 function sync(){
  const bank=pages.findIndex(rows=>rows.some(row=>row.slice(1).includes(g.key)))
  const row=blades.find(row=>row[1]===g.key)
  drawn=!!row
  if(drawn)blade=g.key
  else previous=g.key
  if(bank>=0)page=bank
  const spell=spellByKey.get(g.key)
  const group=row||pages[bank]?.find(row=>row.slice(1).includes(g.key))
  const symbol=({fireball:'fireball',out:'out',hole:'hole',fields:'fields'})[g.key]||group?.[0]||'sun'
  const mode=lights.indexOf(g.key)
  knob.classList.toggle('tc-sky-mode',mode>0)
  if(mode>0)knob.textContent=['Orb','Day','Night','Clear'][mode]
  else knob.innerHTML=spell?.icon||icon(symbol)
  pad.className='tc-pad tc-'+(drawn?'sword':spell?'spell':group?.[0]||'sun')
  pad.classList.toggle('tc-wild',g.key==='wildgravity'||g.key==='wildstorm')
  label.textContent=padName(g.key);pad.ariaLabel='Cast '+title(g.key)
  pad.setAttribute('aria-keyshortcuts','E R')
  paint();range.sync()
 }
 function begin(e){
  if(!input.begin())return false
  px=py=0;over=null;tm=performance.now()
  if(drawn){
   bounds=sword.getBoundingClientRect()
   turnX=turnY=0;last=tm;moved=false;castX=e?.clientX||0;castY=e?.clientY||0
  }
  pad.classList.add('on')
  return true
 }
 function slide(x,y,e){
  if(!input.id)return
  if(drawn){
   const now=performance.now(),dx=x-px,dy=y-py
   const speed=Math.hypot(dx,dy)*1000/Math.max(1,now-tm)
   const t=clamp((speed-150)/750,0,1),gain=.3+.7*t*t*(3-2*t)
   g.p.yaw+=dx*gain*.0054;g.p.pitch=clamp(g.p.pitch-dy*gain*.0045,-1.43,1.2)
   px=x;py=y;tm=now
   if(e&&Math.hypot(x,y)>.32*radius)moved=true
   const b=bounds
   if(e&&Math.hypot(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2)<b.width*.57)over??=now
   else{over=null;sword.classList.remove('cancel')}
   return
  }
  const gesture=input.move(x/radius,y/radius)
  const k=Math.min(radius/(Math.hypot(x,y)||1),1/1.35)
  knob.style.transform='translate('+x*k+'px,'+y*k+'px)'
  arrow.style.opacity=gesture?.send?1:0;arrow.style.transform='rotate('+(gesture?.angle||0)+'rad)'
 }
 function clear(cancel=true){
  if(cancel||over!==null&&performance.now()-over>=300)input.cancel()
  else input.finish()
  over=null;sword.classList.remove('cancel')
  pad.classList.remove('on');knob.style.transform='';arrow.style.opacity=0
  label.textContent=padName(g.key);pad.style.removeProperty('--c')
 }
 function feedback(){
  const id=input.id,v=input.gesture
  if(!v?.send)return title(g.activeSpell||id)
  if(!v.early&&launch[id])return launch[id]
  const vertical=Math.cos(v.angle)
  if(id==='gather')return Math.abs(vertical)<.66?'Pull':vertical>0?'Lift':'Crush'
  if(id==='slow')return vertical<=-Math.SQRT1_2?'Rewind':'Fast forward'
  if(id==='space')return vertical<=-Math.SQRT1_2?'Stretch':'Fold'
  return directional[id]||title(id)
 }
 // Turn near the screen edge only after a deliberate drag. A stationary
 // thumb at the far side of the pad must still hold a steady aim.
 function edge(at,start,end){
  const width=radius*32/46,left=Math.min(width,start),right=Math.max(end-width,start)
  return clamp((at-right)/Math.max(1,end-right),0,1)
   -clamp((left-at)/Math.max(1,left),0,1)
 }
 function aimBlade(){
  const now=performance.now(),dt=clamp((now-last)*.001,0,.1);last=now
  const x=moved?edge(castX+px,castX,innerWidth):0,y=moved?edge(castY+py,castY,innerHeight):0
  g.p.yaw+=dt*(turnX*Math.PI/2+x*.698)
  g.p.pitch=clamp(g.p.pitch-dt*(turnY*Math.PI/2+y*.698),-1.43,1.2)
 }
 return {sync,begin,slide,clear,pick,next,changeLight,changeSword,nudge:range.nudge,
  arrows(x,y,strength){
   if(drawn){turnX=x;turnY=y;return}
   const k=radius*(.32+1.03*strength)/(Math.hypot(x,y)||1)
   slide(x*k,y*k)
  },
  step(){
   if(!input.id)return
   const ratio=Math.min(1,g.charge||0)
   pad.style.setProperty('--c',ratio*360+'deg')
   const cancel=over!==null&&performance.now()-over>=300
   if(cancel)sword.classList.add('cancel')
   if(drawn&&!cancel)aimBlade()
   const text=cancel?'Cancel':drawn?(g.whole?'Whole map':g.swordReach+' m'):
    input.id==='light'?Math.round(g.radius*(1+11*ratio*ratio))+' m':
    input.gesture?.send?feedback():Math.round(100*ratio)+'%'
   if(label.textContent!==text)label.textContent=text
  }}
}
