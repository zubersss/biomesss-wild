// Exercise Storm through a change of power. Check the actual game loop,
// including the weather timer, wildlife, dry-down and practice save guard.
import {launch} from './browser.mjs'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'

const gl=process.argv.includes('gl'),browser=await launch(gl)
const folder='captures/storm-'+(gl?'gl':'gpu')
try{
 await mkdir(folder,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.38,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/ValidationError|Device Lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,240))})
 await page.route('http://localhost:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await page.addInitScript(()=>{
  let seed=104
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 })
 await page.goto('http://localhost:8139/?demo=1&gl='+Number(gl))
 await page.waitForFunction(()=>window.wild?.frame>4||document.querySelector('#retry'),null,{timeout:110000})
 assert.deepEqual(errors,[])
 const sample=()=>page.evaluate(()=>{
  const {rain,wetness,life,field,shower,world,p}=wild
  const depth=Math.max(0,world.water.level(p.x,p.z)-world.height(p.x,p.z))
  return {rain,wetness,depth,radius:shower.radius,field:field.mode,shelter:life.actors.filter(a=>a.sheltering).length,roost:life.actors.filter(a=>a.roost).length}
 })
 assert.equal(await page.evaluate(()=>wild.grains.stats.gpu),!gl)
 await page.evaluate(()=>{
  wild.cast('mist');wild.release()
  document.querySelector('#hud').hidden=document.querySelector('#notice').hidden=true
 })
 await page.waitForFunction(()=>wild.weather>.8)
 assert.equal((await sample()).wetness,0)
 // Keep the lightning ring clear of the flock's starting flight path.
 await page.evaluate(()=>{wild.radius=12;wild.cast('storm');wild.release()})
 await page.waitForFunction(()=>wild.wetness>.85)
 await page.evaluate(()=>{wild.radius=5;wild.cast('gather',3)})
 // A tap storm fades after 4.45 s of heavy rain, before saturation.
 await page.waitForFunction(()=>wild.wetness>.89&&wild.field.mode==='gather')
 const peak=await sample()
 assert(peak.radius===12&&peak.depth<.12,JSON.stringify(peak))
 assert(peak.rain>.7&&peak.shelter>0&&peak.roost>0,JSON.stringify(peak))
 await page.locator('#world').screenshot({path:folder+'/storm.png'})
 await page.waitForFunction(()=>wild.rain===0&&wild.wetness<.57,null,{timeout:100000})
 const clearing=await sample()
 assert(clearing.shelter===0&&!clearing.roost&&clearing.wetness>0,JSON.stringify(clearing))
 await page.locator('#world').screenshot({path:folder+'/clearing.png'})
 await page.evaluate(()=>wild.reset())
 assert.equal((await sample()).wetness,0)
 assert.equal(await page.evaluate(()=>localStorage.getItem('nightfall.1.prairie')),null)
 assert.deepEqual(errors,[])
 console.log(gl?'WebGL':'WebGPU',{peak,clearing})
}finally{await browser.close()}
