// A deterministic phone-sized check through the real input handlers, game
// movement, camera obstruction tests, skinned traveller and render passes.
import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const gl=process.argv.includes('gl'),out='captures/glide-'+(gl?'gl':'gpu')
const browser=await launch(gl)
try{
 await mkdir(out,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.38,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/ValidationError|Device Lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,300))})
 await page.route('http://127.0.0.1:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await page.addInitScript(()=>{
  // Gate the game loop between gestures, leaving touch input and Playwright
  // active. Fixed simulation time keeps slow software renders reproducible.
  const raf=requestAnimationFrame.bind(window)
  let now=0,seed=915
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  window.stopAt=6
  window.requestAnimationFrame=fn=>raf(()=>{
   const g=window.wild
   if(g&&g.frame>=window.stopAt)g.paused=true
   try{fn(now+=1000/15)}finally{if(g)g.paused=false}
  })
 })
 await page.goto('http://127.0.0.1:8139/?demo=1&gl='+Number(gl))
 const advance=async (frames=0)=>{
  if(frames)await page.evaluate(n=>{window.stopAt=wild.frame+n},frames)
  await page.waitForFunction(()=>window.wild?.frame>=window.stopAt||document.querySelector('#retry'),null,{timeout:110000})
  assert.deepEqual(errors,[])
 }
 await advance()
 assert.equal(await page.evaluate(()=>wild.grains.stats.gpu),!gl)
 const state=async (flying,boost,name)=>{
  const s=await page.evaluate(()=>{
   const {p,camera,scene}=wild,hero=scene.getObjectByName('Wanderer')
   const arm=Math.hypot(p.x-camera.position.x,p.y+2.2-camera.position.y,p.z-camera.position.z)
   return {flying:p.flying,boost:p.boost,speed:Math.hypot(p.vx,p.vz),rise:p.vy,arm,
    yaw:p.yaw,pitch:p.pitch,view:-camera.rotation.y,tilt:camera.rotation.x,z:p.z,
    visible:hero.visible,triangles:hero.geometry.index.count/3,
    ui:['fly','boost'].map(id=>document.getElementById(id).getAttribute('aria-pressed'))}
  })
  assert.deepEqual([s.flying,s.boost,s.ui],[flying,boost,[String(flying),String(boost)]])
  if(name){
   console.log(name,s)
   await page.screenshot({path:out+'/'+name+'.png'})
   assert.ok(s.visible&&s.arm>1&&s.arm<6.81)
   assert.ok(Math.abs(s.view-s.yaw)<.001&&Math.abs(s.tilt-s.pitch)<.001)
  }
  return s
 }
 const ground=await state(false,false,'ground')
 const fly=page.locator('#fly'),boost=page.locator('#boost')
 await boost.tap()
 await state(true,true)
 await fly.tap()
 await state(false,false)
 await fly.tap()
 await state(true,false)
 // Drag on the look side of the screen. Hold movement while switching speed.
 const cdp=await page.context().newCDPSession(page)
 const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]})
 await touch('touchStart',426,134)
 await touch('touchMove',462,119)
 await touch('touchEnd')
 await page.keyboard.down('Space')
 await page.keyboard.down('w')
 await advance(12)
 const normal=await state(true,false,'flight')
 assert(normal.speed>47&&normal.speed<=52.01&&normal.rise>30)
 assert(normal.z<ground.z-15&&normal.yaw>ground.yaw+.1&&normal.pitch>ground.pitch+.02)
 await boost.tap()
 await advance(12)
 const fast=await state(true,true,'fast')
 assert(fast.speed>112&&fast.speed<=120.01&&fast.rise>78&&fast.z<normal.z-45)
 await page.keyboard.up('Space')
 await page.keyboard.up('w')
 await boost.tap()
 await state(true,false)
 await page.keyboard.press('b')
 await state(true,true)
 await page.keyboard.press('f')
 await state(false,false)
 assert.deepEqual(errors,[])
 console.log('Flight controls and camera verified')
}finally{await browser.close()}
