// Adapted from zubersss/biomesss src/ui/touch.js @ 69ff6e8.
// Reuse the original glyphs, power arcs, pad travel and tap/hold modifiers.
// IDs on the right are Wild spells, including those in the full wheel.
const motif=d=>'<path d="'+d+'" stroke="currentColor" stroke-linejoin="round" fill="none" stroke-width="1.6" stroke-linecap="round"/>'
const ICONS = {
  boost: '<path d="M4 5.5 10.5 12 4 18.5 M13 5.5 19.5 12 13 18.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>',
  fault:motif('M2 17L7 9L10 12 M13 11L16 8L22 17H15 M16 2L9 10L13 13L7 22 M3 5L5 6 M19 5L21 3'),
  slip:motif('M2 9Q6 12 11 8T21 6 M2 13Q6 16 11 12T21 10 M2 17Q6 20 11 16T21 14 M18 2L22 6L17 7'),
  vent:motif('M2 20L8 13H16L22 20Z M10 20L13 16 M8 10Q3 8 8 4 M12 10C16 7 9 6 13 2 M16 10Q21 8 17 5'),
  swarm:motif('M12 20C8 17 8 12 12 10C16 12 16 17 12 20Z M10 14H14 M12 10C5 -2 -2 12 9 13 M12 10C19 -2 26 12 15 13 M2 17H6 M4 15V19 M18 3H22 M20 1V5'),
  bridge:motif('M2 16C2 4 22 4 22 16 M6 16C6 9 18 9 18 16 M1 19Q4 17 7 19T13 19T19 19T23 19 M12 2V5 M10.5 3.5H13.5'),
  lanterns:motif('M12 18Q4 18 2 10Q8 10 12 18Q16 10 22 10Q20 18 12 18 M8 12Q8 7 12 3Q16 7 16 12M5 21H19'),
  aurora:motif('M2 16Q6 16 9 11T15 10T22 6 M2 20Q6 20 9 15T15 14T22 10 M4 6H10M7 3V9'),
  spring:motif('M12 17V6M10 17Q7 4 3 10M14 17Q17 4 21 10 M7 16Q-1 20 12 21Q25 20 17 16M12 3V2'),
  reef:motif('M12 21L8 9L12 2L16 9Z M9 20L4 16L2 9L8 12 M15 20L20 16L22 9L16 12 M8 9H16'),
  vine:motif('M3 21C15 20 19 9 12 10C6 10 8 20 15 20Q20 20 21 13 M6 13Q0 10 3 4Q9 5 6 13M12 7Q13 1 20 3Q19 9 12 7Z'),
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
  back: '<path d="M11 5l-7 7 7 7M4.500 12H20.500" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>',
  more: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.700" stroke-dasharray="0.100 3.830" stroke-linecap="round"/><path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="2.500" stroke-linecap="round"/>',
  tornado: '<path d="M3 4.500h18M5 8.500h14M7.500 12.500h10M10 16.500h6M12 20.500h3" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round"/>',
  throw: '<circle cx="7.500" cy="16.500" r="4.200" fill="currentColor"/><path d="M13 11l7.500-7M20.500 4h-5.500M20.500 4v5.500" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round"/>',
  hole: '<circle cx="12" cy="12" r="4.600" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="3.800" transform="rotate(-22 12 12)" fill="none" stroke="currentColor" stroke-width="1.900"/>',
  fireball: '<circle cx="15.500" cy="8.500" r="5" fill="currentColor"/><path d="M11 13L4 20M8.500 9.500L3 15M14.500 15.500L9.500 20.500" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linecap="round"/>',
  out: '<path d="M12 3.500c0.800 3.200 4.800 5 4.800 9.500a4.800 4.800 0 0 1-9.600 0c0-2.300 1.500-3.100 2-5C10.600 9.700 11.600 6.500 12 3.500z" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linejoin="round"/><path d="M4.500 4.500l15 15" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>',
  fields: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.700" stroke-dasharray="3.200 2.400"/><path d="M12 5.500v13M8.300 9l3.700-3.700L15.700 9M8.300 15l3.700 3.700 3.700-3.700" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
  sword: '<path d="M20 4L9.500 14.500M20 4l-1 4.200M20 4l-4.200 1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M6.500 12.500l5 5M8.300 15.700L4 20" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
  oneline: '<path d="M3 20L21 4" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-dasharray="2 2.200"/><path d="M8 13l7-7 3-1-1 3-7 7M7 12l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  crescent: '<path d="M3 15c3 3.500 15 3.500 18 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M6 11L17 4.500l2.500-.5-.8 2.400L8 13M5.500 10l3.200 4" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"/>',
  flying: '<path d="M11 13l7-7 2.500-.7-.7 2.500-7 7M10 12l3.500 3.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 21l4-4M2.500 16.500l3-3M7.500 21.500l3-3" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/>',
  iaido: '<path d="M4 18.500L15 7.500l4-1.500-1.500 4L6.500 21z" fill="currentColor"/><path d="M15 7.500l5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 15.500l5.500 5.500" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
  ward: '<circle cx="12" cy="12" r="8.500" fill="none" stroke="currentColor" stroke-width="1.200" stroke-dasharray="1.500 2"/><path d="M12 3.500v6M19.400 16.300l-5.200-3M4.600 16.300l5.200-3" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
  spacecut: '<path d="M12 2l-2.500 4 3 3-3.500 3.500 3 3.500-2.500 3.500 2.500 2.500 2.500-3-2.500-3 3-3.500-3-3.500 2.500-3.500z" fill="#000" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round"/><path d="M6 6l-2 6 2 6M18 6l2 6-2 6" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/>',
  timecut: '<path d="M8 3h9M6 21h9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M9 3c0 4 3.500 5.500 3.500 7.500M16.500 3c0 3-2 4.500-3 5.500M7 21c0-4 3.500-5.500 3.500-8.500M14 21c0-4-2.500-5.500-3.500-8.500" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round"/><path d="M3 18L21 6" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
};
export const elements=['fault','slip','vent','swarm','bridge']
const pages=[
 [['wind','whirl','push'],['fire','fire','fireball','wave','sun'],['water','rain','out'],['gravity','gather','lift','hole','crush'],['ice','ice','frost']],
 [['lightning','bolt','orb','storm'],['mist','mist'],['growth','bloom','grow','heal','giant'],['time','slow','rewind'],['space','door','loop','bore']],
 ['aurora','lanterns','spring','reef','vine'].map(id=>[id,id]),
 elements.map(id=>[id,id]),
 [['iaido','dash'],['oneline','shear'],['crescent','slash'],['ward','guard','keep'],['flying','lance']]
]
const swordPage=pages.length-1
const light=['sun','light','day']
const glyph=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+ICONS[k]+'</svg>'
const double={fire:'out',gather:'lift',bolt:'orb',bloom:'heal',light:'day',ice:'frost',door:'loop'}
const small={gather:'hole',bloom:'giant'}
const launch={fire:'fireball',bloom:'grow'}
export function powerPad(g,select,catalog){
 const el=id=>document.getElementById(id)
 const dock=el('dock'),pad=el('cast'),knob=el('rune'),label=pad.querySelector('strong'),arrow=pad.querySelector('.tc-padarrow')
 const title=id=>catalog.get(id).title
 let page=0,previous=0,last=0,lastId='',choice='',radius=46,active=false
 function button(name,fn){
  const b=document.createElement('button')
  b.className='tc-btn tc-'+name;b.onclick=()=>{if(!g.casting)fn()};dock.append(b)
  return b
 }
 function choose(group){
  const list=group.slice(1),id=list[(list.indexOf(g.key)+1)%list.length]
  select(id);g.note(title(id)+(list.length>1?' · Tap again for '+title(list[(list.indexOf(id)+1)%list.length]):''))
 }
 const arc=pages[0].map((_,i)=>button('sel',()=>choose(pages[page][i])))
 const flip=button('page',()=>{page=(page+1)%swordPage;paint()})
 const sword=button('sword',()=>{if(page===swordPage){page=previous;select(pages[page][0][1])}else{previous=page;select('dash')}})
 const sun=button('sun',()=>choose(light))
 flip.ariaLabel='Next powers';sword.ariaLabel='Toggle sword';sun.ariaLabel='Lantern or change sky'
 sword.innerHTML=glyph('sword');sun.innerHTML=glyph('sun')
 el('jump').innerHTML=glyph('jump');el('fly').innerHTML=glyph('fly');el('boost').innerHTML=glyph('boost')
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
  el('range').style.bottom='calc(env(safe-area-inset-bottom) + '+184*s+'px)'
  dock.style.setProperty('--s',s)
 }
 addEventListener('resize',layout);layout()
 function paint(){
  flip.hidden=page===swordPage
  flip.ariaLabel='Next powers · Page '+(page+1)+' of '+swordPage
  flip.innerHTML='<span class="tc-dots">'+pages.slice(0,swordPage).map((_,i)=>'<i class="'+(page===i?'on':'')+'"></i>').join('')+'</span>'
  arc.forEach((b,i)=>{
   const row=pages[page][i]
   b.className='tc-btn tc-sel tc-'+(page===swordPage?'sword':row[0])+(row.slice(1).includes(g.key)?' sel':'')
   b.innerHTML=glyph(row[0]);b.ariaLabel=row.slice(1).map(title).join(' / ');b.title=b.ariaLabel
   if(elements.includes(row[0]))b.setAttribute('aria-keyshortcuts','Shift+'+(i+1))
   else b.removeAttribute('aria-keyshortcuts')
   b.setAttribute('aria-pressed',b.classList.contains('sel'))
  })
  sword.classList.toggle('sel',page===swordPage);sun.classList.toggle('sel',light.slice(1).includes(g.key))
 }
 function sync(){
  const bank=pages.findIndex(rows=>rows.some(row=>row.slice(1).includes(g.key)))
  if(bank>=0)page=bank
  else if(page===swordPage)page=previous
  const row=pages.flat().find(row=>row.slice(1).includes(g.key))||light
  const icon=({fireball:'fireball',out:'out',hole:'hole',lift:'fields'})[g.key]||row[0]
  knob.innerHTML=glyph(icon)
  pad.className='tc-pad tc-'+(bank===swordPage?'sword':row[0])
  label.textContent=title(g.key);pad.ariaLabel='Cast '+title(g.key)
  pad.setAttribute('aria-keyshortcuts','R')
  paint()
 }
 function begin(){
  const now=performance.now(),repeat=now-last<340&&lastId===g.key
  choice=(repeat&&double[g.key])||(g.radius===4&&small[g.key])||g.key
  last=repeat?0:now;lastId=g.key
  active=true;pad.classList.add('on');g.cast(g.key,Infinity,false,choice)
 }
 function slide(x,y){
  const d=Math.hypot(x,y),send=d>radius*.34,k=Math.min(.6*radius/(d||1),.6/1.35)
  knob.style.transform='translate('+x*k+'px,'+y*k+'px)'
  arrow.style.opacity=send?1:0;arrow.style.transform='rotate('+Math.atan2(x,-y)+'rad)'
  const id=send?(choice==='slow'&&y>0?'rewind':launch[choice]||choice):choice
  return {send,id,angle:Math.atan2(x,-y),strength:Math.min(1,d/(radius*1.35))}
 }
 function clear(){
  active=false;pad.classList.remove('on');knob.style.transform='';arrow.style.opacity=0
  label.textContent=title(g.key);pad.style.removeProperty('--c')
 }
 return {sync,begin,slide,clear,step(gesture){
  if(!active)return
  const ratio=Math.min(1,g.charge||0)
  pad.style.setProperty('--c',ratio*360+'deg')
  const name=gesture?.send&&choice==='gather'?'Throw':title(gesture?.id||choice)
  label.textContent=name+' '+Math.round(100*ratio)+'%'
 }}
}
