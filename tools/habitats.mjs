import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const gl=process.argv.includes('gl'),browser=await launch(gl)
const folder='captures/habitats-'+(gl?'gl':'gpu')
try{
 await mkdir(folder,{recursive:true})
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
 const errors=[]
 await page.route('http://127.0.0.1:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/ValidationError|Device Lost/i.test(m.text()))errors.push(m.text().slice(0,220))})
 for(const place of ['prairie','snow','dunes','jungle']){
  if(place==='snow')await page.setViewportSize({width:598,height:304})
  await page.goto('http://127.0.0.1:8139/?place='+place+'&gl='+Number(gl)+'&demo=1')
  await page.waitForFunction(()=>window.wild?.frame>=3||document.querySelector('#retry'),null,{timeout:120000})
  assert.deepEqual(errors,[])
  const info=await page.evaluate(()=>{
   wild.paused=true
   const actions=[...document.querySelectorAll('#dock > button')].map(b=>{
    const r=b.getBoundingClientRect()
    return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight
   })
   return {place:wild.world.biome,actions:actions.every(Boolean),count:actions.length,agents:wild.life.actors.length,gpu:wild.grains.stats.gpu}
  })
  console.log(info);assert(info.actions&&info.place===place&&info.count===11&&info.gpu===!gl)
  await page.screenshot({path:folder+'/'+place+'.png'})
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
