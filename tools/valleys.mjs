import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const gl=process.argv.includes('gl'),browser=await launch(gl),folder='captures/valleys-'+(gl?'gl':'gpu')
try{
 const page=await browser.newPage({viewport:{width:906,height:424},hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.stack);console.error(e.stack)})
 page.on('console',m=>{
  if(m.type()==='error'||/validationerror|device lost|shader error/i.test(m.text())){
   if(errors.length<3)console.error(m.text().slice(0,512))
   errors.push(m.text().slice(0,300))
  }
 })
 await mkdir(folder,{recursive:true})
 await page.route('http://127.0.0.1:8139/**',route=>route.fulfill({path:'dist/index.html',contentType:'text/html'}))
 // Stop between frames, so gestures work even on a software rasterizer.
 await page.addInitScript(()=>{
  const original=window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame=fn=>original(t=>{fn(t);if(window.wild&&wild.frame>=window.freezeAfter)wild.paused=true})
  window.freezeAfter=3
 })
 const ready=async()=>{await page.waitForFunction(()=>window.wild?.frame>=3||document.querySelector('#retry'),null,{timeout:90000});assert(await page.evaluate(()=>!!window.wild))}
 const show=async(name)=>{
  await page.evaluate(async()=>{
   window.freezeAfter=wild.frame+1;wild.paused=false
   await new Promise(resolve=>{function wait(){if(wild.frame>=window.freezeAfter)resolve();else requestAnimationFrame(wait)}wait()})
   await wild.renderer.backend.device?.queue.onSubmittedWorkDone()
  })
  await page.screenshot({path:folder+'/'+name+'.png'});console.log(name)
 }
 await page.goto('http://127.0.0.1:8139/?gl='+Number(gl))
 await ready()
 const status=await page.evaluate(()=>[wild.info(),wild.grains.stats.gpu,wild.life.actors.length])
 console.log(status);assert.equal(status[1],!gl);assert(status[2]>=20)
 await show('start')
 for(const group of [
  {wind:'whirl',fire:'fire',water:'rain',gravity:'gather',ice:'ice'},
  {lightning:'storm',mist:'mist',growth:'bloom',time:'slow',space:'space'}
 ]){
  for(const [key,id] of Object.entries(group)){
   await page.tap('.tc-sel.tc-'+key)
   assert.equal(await page.evaluate(()=>wild.key),id)
   if(id==='gather'||id==='storm'){
    await page.tap('.tc-sel.tc-'+key)
    assert.equal(await page.evaluate(()=>wild.key),id==='gather'?'wildgravity':'wildstorm')
    await page.tap('.tc-sel.tc-'+key)
    assert.equal(await page.evaluate(()=>wild.key),id)
   }
  }
  await page.tap('.tc-page')
 }
 await show('quick')
 const keys=await page.evaluate(()=>{
  const selected=[]
  for(const code of ['Digit1','Digit2','Digit3','Digit4','Digit5','KeyL','KeyL','KeyL','KeyL']){
   wild.paused=false
   for(const kind of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(kind,{code}))
   selected.push(wild.key)
  }
  return selected
 })
 assert.deepEqual(keys,['whirl','fire','rain','gather','ice','light','localday','localnight','clear'])
 await page.tap('#dock > .tc-sword:not(.tc-sel)')
 for(const [i,id] of ['dash','split','slash'].entries()){
  await page.locator('#dock .tc-sel:visible').nth(i).tap()
  assert.equal(await page.evaluate(()=>wild.key),id)
  assert.equal(await page.locator('#depth').isVisible(),id==='split')
 }
 await page.tap('#choose')
 assert.equal(await page.locator('#choices.book button').count(),9)
 await page.tap('#wheel button:first-child');await page.tap('#choices button:first-child')
 assert.equal(await page.evaluate(()=>wild.key),'gather')
 await page.evaluate(()=>{wild.paused=false;window.freezeAfter=wild.frame+1})
 const r=await page.locator('#cast').boundingBox()
 await page.evaluate(()=>{wild.paused=false;window.freezeAfter=wild.frame+15})
 await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down()
 await page.evaluate(()=>{for(let i=0;i<19;i++)wild.updateMagic(1/20)})
 await page.waitForTimeout(460)
 await page.mouse.move(r.x+r.width/2+65,r.y+r.height/2)
 await show('gather')
 await page.mouse.up()
 assert(await page.evaluate(()=>wild.field.mode==='throw'&&wild.field.dx>.8))
 await page.evaluate(()=>{
  const g=wild,w=g.world;g.cancel();g.grains.clear()
  g.journey(512,512);g.p.pitch=-.29
  const x=512,z=501
  w.damage(x,w.height(x,z),z,7,.95)
  g.meadow.damage(x,w.height(x,z),z,7,1)
  w.water.rain(x,z,6,1.4)
  for(let i=0;i<25;i++)w.water.step(.1)
  w.water.freeze(510,501,2.55)
  g.guardian.summon(g.p)
 })
 await show('ice')
 const waterHit=await page.evaluate(()=>{
  const g=wild,p=g.p
  g.cancel();g.guardian.hide()
  Object.assign(p,{x:584,z:480,y:1.4,yaw:0,pitch:-.23,flying:true})
  g.camera.rotation.set(p.pitch,0,0,'YXZ');g.aim.set(584,0,462)
  g.cast('gather')
  for(let i=0;i<28;i++)g.updateMagic(.05)
  g.release(true)
  for(let i=0;i<28;i++)g.updateMagic(.05)
  return g.impacts.water
 })
 assert.equal(waterHit,1)
 await show('splash')
 const changes=await page.evaluate(()=>{
  const g=wild,w=g.world
  const a=w.water.wet.size
  g.journey(3890,3580);g.p.pitch=-.68
  w.damage(3890,w.height(3890,3572),3572,8,.92)
  g.meadow.bloom(3890,3572,4)
  return [a,w.save().edits.length,g.save()]
 })
 console.log('wet cells, terrain records, saved',changes)
 assert(changes[0]>1&&changes[1]>10&&changes[2])
 await show('far')
 await page.evaluate(()=>wild.journey(3270,3112))
 await show('vane')
 await page.evaluate(()=>wild.journey(1710,1344))
 await show('river')
 await page.reload();await ready()
 const restored=await page.evaluate(()=>[wild.world.water.wet.size,wild.world.save().edits.length,wild.meadow.save().roots.length])
 console.log('restored',restored);assert(restored[0]>0&&restored[1]===changes[1]&&restored[2]>0)
 const spells=await page.evaluate(()=>{
  const g=wild,used=new Set()
  for(const s of Array.from(document.querySelectorAll('#wheel button')).slice(0,8)){
   s.click()
   for(const b of document.querySelectorAll('#choices button')){
    b.click();used.add(g.key);g.cast(g.key,.12);g.updateMagic(.05);g.release(true);g.updateMagic(.05)
   }
  }
  return used.size
 })
 assert.equal(spells,41)
 await show('spells')
 console.log(spells,'spells,',errors.length,'errors')
 assert.deepEqual(errors,[])
}finally{await browser.close()}
