// node tools/powers-smoke.mjs [gl] — one unsaved world, real game renderer.
// Most probes advance just the simulation. Only representative views draw.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {catalog} from '../src/controls.js'
import {SPELLS} from '../src/power-pad.js'
import {launch} from './browser.mjs'

const gl=process.argv.includes('gl'),high=process.argv.includes('high'),browser=await launch(gl)
const folder='captures/powers-'+(gl?'gl':'gpu')+(high?'-high':''),errors=[],start=performance.now()
try{
 await mkdir(folder,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},hasTouch:true,deviceScaleFactor:high?3.75:1})
 page.on('pageerror',e=>errors.push(e.stack||e.message))
 page.on('console',m=>{
  if(m.type()==='error'||/validationerror|device lost|shader error|shader compilation failed/i.test(m.text()))
   errors.push(m.text().slice(0,600))
 })
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:8139'?
  route.fulfill({path:'dist/index.html',contentType:'text/html'}):route.abort())
 await page.addInitScript(()=>{
  const raf=window.requestAnimationFrame.bind(window)
  window.stopFrame=3
  window.requestAnimationFrame=fn=>raf(t=>{fn(t);if(window.wild?.frame>=window.stopFrame)wild.paused=true})
 })
 await page.goto('http://127.0.0.1:8139/?demo=1&place=prairie&gl='+Number(gl)+(high?'&quality=high&million=1':''),{timeout:90000})
 await page.waitForFunction(()=>window.wild?.frame>=3||document.querySelector('#retry'),null,{timeout:90000})
 assert.deepEqual(errors,[])
 const frame=async()=>{
  await page.evaluate(async()=>{
   window.stopFrame=wild.frame+1;wild.paused=false
   await new Promise((resolve,reject)=>{
    function wait(){
     if(!document.querySelector('#load').hidden)return reject(Error(document.querySelector('#load p').textContent))
     if(wild.frame>=window.stopFrame)return resolve()
     requestAnimationFrame(wait)
    }
    requestAnimationFrame(wait)
   })
   await wild.renderer.backend.device?.queue.onSubmittedWorkDone()
  })
  assert.deepEqual(errors,[])
 }
 const shot=async name=>page.screenshot({path:folder+'/'+name+'.png'})
 if(high){
  const settings=await page.evaluate(()=>[wild.renderer.getPixelRatio(),wild.scene.userData.highQuality,
   wild.scene.userData.sun.shadow.mapSize.x,wild.grains.stats.capacity,wild.info()])
  assert.deepEqual(settings.slice(0,4),[1.5,true,2048,gl?12288:1000000])
  console.log('High',settings)
 }
 const ui=await page.evaluate(()=>{
  const g=wild
  if(!g.preview||g.bench)throw Error('Expected an unsaved practice world')
  const labels=()=>[...document.querySelectorAll('#choices button')].map(b=>b.textContent)
  document.getElementById('choose').click()
  return {book:labels(),gpu:!!g.renderer.backend.isWebGPUBackend}
 })
 assert.equal(ui.gpu,!gl)
 assert.deepEqual(ui.book,SPELLS.map(s=>s.name))
 await shot('spellbook')
 const ids=await page.evaluate(()=>{
  const g=wild,w=g.world,p=g.p,fx=g.visuals,events=[],portals=[],used=new Set()
  const check=(ok,msg)=>{if(!ok)throw Error(g.key+' · '+msg)}
  const schools=[...document.querySelectorAll('#wheel button')].slice(0,8),all=[]
  for(const school of schools){
   school.click()
   for(const button of document.querySelectorAll('#choices button')){
    button.click();all.push(g.key)
   }
  }
  g.paused=true
  for(const id of ['fault','slip','vent','swarm','bridge','aurora','lanterns','spring','reef','vine','frost','bore']){
   g.cast(id);check(!g.casting,id+' should be unavailable')
  }
  const burst=fx.burst,gate=fx.portals,glove=g.aim.clone()
  let releasing=false
  fx.burst=(type,a,b,...rest)=>{
   // Dash teleports the traveller. The cut must start at the old glove.
   if(!releasing)g.hero.palm(glove)
   const atHand=glove.distanceTo(a)<1e-4
   check(Number.isFinite(a.x+a.y+a.z+b.x+b.y+b.z),'non-finite '+type)
   events.push({type,atHand});burst(type,a,b,...rest)
  }
  fx.portals=(a,b,loop)=>{portals.push([!!a,!!b,loop]);gate(a,b,loop)}
  function point(x=512,z=494){
   g.aim.set(x,Math.max(w.height(x,z),w.water.level(x,z)),z)
  }
  function ticks(n=1){
   for(let i=0;i<n;i++)g.updateMagic(.05)
   check(Number.isFinite(g.field.x+g.field.y+g.field.z+g.field.strength+p.x+p.y+p.z+g.weather),'invalid field')
  }
  function begin(id,n=6,gesture,variant=id){
   events.length=0;g.cast(id,Infinity,false,variant)
   check(g.casting&&g.activeSpell===variant,'cast rejected or redirected')
   used.add(id)
   if(gesture?.early)g.steer(gesture)
   ticks(n)
   if(gesture&&!gesture.early)g.steer(gesture)
  }
  function end(gesture){
   g.hero.palm(glove);releasing=true
   try{g.release(!!gesture?.send,gesture)}finally{releasing=false}
   check(!g.casting&&!g.activeSpell,'failed to release')
  }
  function cast(id,n,gesture,variant){begin(id,n,gesture,variant);end(gesture)}
  const seen=(id,hand=false)=>check(events.some(e=>e.type===id&&(!hand||e.atHand)),
   'missing '+id+(hand?' at glove':'')+' in '+JSON.stringify(events))
  function equip(label){
   document.getElementById('choose').click()
   const buttons=()=>[...document.querySelectorAll('#choices button')]
   for(const school of schools){
    const button=buttons().find(b=>b.textContent===label)
    if(button){button.click();g.paused=true;return}
    school.click()
   }
   const button=buttons().find(b=>b.textContent===label)
   check(button,'missing '+label);button.click();g.paused=true
  }
  window.probe={check,point,ticks,begin,end,cast,events,portals,used,seen,equip}
  equip('Light orb');begin('light',44)
  return all.sort()
 })
 assert.deepEqual(ids,[...catalog.keys()].sort())
 await frame()
 await page.evaluate(()=>{
  const g=wild,{check,end,seen,cast,ticks}=window.probe
  const palm=g.scene.getObjectByName('Casting palm')
  check(palm?.visible&&palm.parent.name==='glove'&&g.hero.mesh.visible,'hidden casting hand')
  const origin=g.hero.palm(g.aim.clone())
  check(origin.distanceTo(palm.getWorldPosition(g.aim.clone()))<1e-4,'palm origin')
  check(origin.project(g.camera).toArray().every(x=>Math.abs(x)<=1),'hand outside frame')
  check(g.power.distance>=10*g.radius&&g.power.intensity>200,'weak charge')
  end();seen('heal',true)
  const period=g.period
  cast('day',2);check(g.period===(period+1)%3,'global sky did not advance')
  cast('localday');check(g.power.zone?.period===0&&g.power.zone.radius===g.radius,'local day')
  cast('localnight');check(g.power.zone?.period===2,'local night')
  cast('clear');check(!g.power.zone&&g.period===(period+1)%3,'clearing changed global sky')
  g.period=period
 })
 await shot('palm')
 await page.evaluate(()=>{
  const g=wild,{equip,begin}=window.probe
  g.resetMagic();g.visuals.step(10,g.time,g.p,g.field)
  equip('Sunfall');begin('sun',34)
 })
 await frame()
 await page.evaluate(()=>{
  const g=wild,{end,seen}=window.probe
  end();seen('sun',true)
  g.visuals.step(.24,g.time,g.p,g.field)
 })
 await frame()
 await shot('sunfall')
 const result=await page.evaluate(()=>{
  const g=wild,w=g.world,p=g.p,f=g.field,clock=g.spaceTime
  const {check,point,ticks,begin,end,cast,portals,used,seen,equip,events}=window.probe
  const motion=(id,angle=0,early=true)=>({id,angle,early,send:true,strength:.95})
  const mode=expected=>check(f.mode===expected,'expected '+expected+', got '+f.mode)
  const clean=()=>{g.resetMagic();g.radius=10;g.rangeKey='';point()}
  clean()
  const height=w.height(512,494)
  g.deferTap=true;cast('gather',2);g.deferTap=false
  check(w.height(512,494)===height,'first tap of a gravity field cratered the ground')
  g.cancelTap();cast('gather',4,undefined,'fields')
  check(w.height(512,494)===height,'late slam after placing a field')
  g.deferTap=true;cast('storm',2);g.deferTap=false
  check(!events.some(e=>e.type==='bolt'),'premature storm discharge')
  g.cancelTap();clean()
  cast('gather',2)
  const cut=w.height(512,494)
  check(cut<height,'tap did not slam')
  cast('rewind')
  check(Math.abs(w.height(512,494)-height)<1e-4,'undo did not restore crater')
  g.undoMagic();check(w.height(512,494)===height,'empty undo was destructive')
  clean()
  cast('whirl',2);ticks();mode('push')
  cast('push');ticks();mode('push')
  begin('whirl',4,motion('whirl'));mode('push')
  g.steer({send:false});ticks();mode('whirl');end()
  cast('whirl',12,motion('whirl',Math.PI/2,false));ticks();mode('whirl')
  check(f.dx>.85,'tornado heading')
  clean()
  for(const [a,name] of [[0,'lift'],[Math.PI,'crush'],[Math.PI/2,'gather']]){
   begin('gather',4,motion('gather',a));mode(name);g.cancel()
  }
  cast('gather',4,motion('gather',Math.PI/2));mode('drift')
  check(f.x===g.aim.x&&f.z===g.aim.z,'pull left the reticle')
  cast('gather',12,motion('gather',Math.PI/2,false));mode('throw')
  check(f.dx>.85,'throw did not follow gesture')
  cast('gather',9);mode('drift')
  cast('lift');mode('lift')
  cast('fields');check(w.gravity.weight(g.aim.x,g.aim.z)<1,'gravity field')
  cast('gather',6,motion('fields',Math.PI),'fields')
  check(w.gravity.weight(g.aim.x,g.aim.z)>1,'double gravity field')
  cast('hole');ticks();mode('gather')
  g.radius=4;begin('gather',46);check(g.activeSpell==='hole','minimum hold');g.cancel()
  clean()
  begin('wildgravity',28);mode('gather')
  check(f.compact>.98&&f.radius>g.radius,'Wild Gravity failed to pack')
  end(motion('wildgravity'));mode('throw')
  check(f.compact>0,'mass lost at release')
  clean()
  cast('wildgravity',12);mode('drift')
  clean()
  cast('wildstorm',16);ticks(8)
  check(g.thunderhead.mode==='follow'&&g.rain>0,'Wild Storm failed to follow')
  clean()
  cast('wildstorm',18,motion('wildstorm',Math.PI/2));const stormX=g.thunderhead.x
  ticks(12)
  check(g.thunderhead.mode==='sent'&&g.thunderhead.x>stormX+1,'Wild Storm did not travel')
  clean()
  cast('slow',2);check(clock.zone.mode==='freeze','time tap')
  cast('slow',12);check(clock.zone.mode==='slow'&&clock.zone.scale<1,'time hold')
  cast('slow',12,motion('slow'));check(clock.zone.mode==='rush'&&clock.zone.scale>1,'fast forward')
  cast('space',12);check(clock.lane.k>1,'fold')
  cast('space',12,motion('space',Math.PI));check(clock.lane.k<1,'stretch')
  cast('space',2);check(Math.hypot(p.x-g.aim.x,p.z-g.aim.z)<2,'blink')
  g.journey(512,512)
  clean()
  cast('guard');check(g.guard>1,'riposte');seen('guard',true)
  cast('door');point(500,506);cast('door')
  check(portals.at(-1).join()==='true,true,false','unpaired rift')
  cast('loop');check(portals.at(-1).join()==='true,true,true','freefall orientation')
  clean()
  cast('mist');ticks();check(g.weather>0,'mist');seen('mist',true)
  cast('storm',2);seen('bolt',true)
  cast('storm',12);ticks();check(g.rain>0,'persistent rain')
  cast('orb');ticks(2);seen('bolt')
  clean()
  g.whole=true;g.wideRadius=1500;g.radius=50;g.rangeKey='whirl'
  begin('whirl',8);check(f.reach>=Math.hypot(w.size,w.depth)&&f.radius<=125,'whole wind');end()
  clean()
  g.rangeKey='rain';g.radius=50;cast('rain',8);ticks()
  check(g.rain>0&&g.shower.radius===50,'no wide rain')
  clean()
  g.rangeKey='bloom';g.radius=50;cast('bloom',8)
  check(g.meadow.growing,'missing broad growth');g.undoMagic()
  check(!g.meadow.growing,'growth survived undo')
  g.whole=false;g.wideRadius=0
  clean()
  point(504,504)
  cast('rain');seen('splash',true)
  check(w.water.wet.size>0,'empty rain')
  cast('ice');check(w.water.frozen(504,504),'ice on fresh rain')
  cast('fire');mode('fire')
  cast('out');seen('mist')
  cast('fire',12,motion('fire',0,false));seen('fireball',true)
  cast('fireball');seen('fireball',true)
  cast('lance');seen('lance',true)
  cast('wave');seen('wave',true)
  cast('bolt');seen('bolt',true)
  clean()
  cast('crush');seen('explosion')
  p.health=65;cast('heal');check(p.health===100,'revive')
  for(const id of ['bloom','grow','giant']){cast(id);seen('heal',true)}
  g.radius=4;begin('bloom',46);check(g.activeSpell==='giant','minimum bloom');g.cancel()
  clean()
  cast('keep');const tower=w.structures.summon
  check(tower&&tower.x===512&&tower.z===494,'keep did not rise at aim')
  g.aim.set(tower.x,tower.y+2,tower.z)
  cast('shear');seen('shear',true)
  cast('slash');seen('shear',true)
  const z=p.z
  cast('dash');check(Math.abs(p.z-z)>8,'dash');seen('shear',true)
  g.journey(512,512);point()
  const before=w.height(p.x,p.z)
  cast('split');ticks(3);check(w.height(p.x,p.z)<before,'split did not cut terrain')
  g.undoMagic()
  clean()
  g.visuals.step(10,g.time,p,f)
  equip('Time');begin('slow',30)
  return {used:[...used].sort(),undoDepth:height-cut}
 })
 assert.deepEqual(result.used,[...catalog.keys()].sort())
 await frame()
 await shot('time')
 const state=await page.evaluate(()=>{
  const g=wild
  const mesh=g.scene.getObjectByName('Wild magic')
  g.cancel()
  return {active:mesh.visible&&mesh.geometry.drawRange.count>0,saved:localStorage.getItem('nightfall.1.prairie')!==null}
 })
 assert.deepEqual(state,{active:true,saved:false})
 assert.deepEqual(errors,[])
 console.log(gl?'WebGL2':'WebGPU',result.used.length,'powers · undo',result.undoDepth.toFixed(2),'m ·',
  ((performance.now()-start)/1000).toFixed(1),'s ·',folder)
}finally{
 if(errors.length)console.error(errors.slice(0,4))
 await browser.close()
}
