import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const gl=process.argv.includes('gl'),browser=await launch(gl)
const dir='captures/nightfall-'+(gl?'gl':'gpu')
try{
 await mkdir(dir,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.5,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/validationerror|device lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,420))})
 await page.route('http://localhost:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 const url='http://localhost:8139/?garden=1&gl='+Number(gl)
 const shot=async name=>page.screenshot({path:dir+'/'+name+'.png'})
 for(const variant of ['','&mirror=0&sky=1']){
  await page.goto(url+variant)
  await page.waitForFunction(()=>window.wild?.frame>=8||document.querySelector('#load b,#retry'),null,{timeout:120000})
  assert.deepEqual(errors,[])
  await page.waitForFunction(()=>wild.time>2.4,null,{timeout:120000})
  const stats=await page.evaluate(()=>({
   gpu:wild.grains.stats.gpu,level:wild.light.reflection?.stats.level,period:wild.period,
   captures:wild.light.reflection?.stats.frames||0,sites:wild.nature.save().length,save:wild.save(),
   dpr:wild.renderer.getPixelRatio()
  }))
  console.log(variant||'mirror',stats)
  assert.equal(stats.gpu,!gl)
  assert.equal(stats.period,variant?1:2)
  assert.equal(stats.save,false)
  assert.ok(stats.sites>=5&&stats.dpr<=1.5)
  if(!variant){assert.equal(stats.level,0);assert.ok(stats.captures>0)}
  else assert.equal(stats.captures,0)
  await shot(variant?'dusk':'night')
  if(!variant){
   await page.locator('#menu').tap()
   await page.getByRole('button',{name:'Water mirrors on'}).tap()
   await page.locator('#close').tap()
   assert.equal(await page.evaluate(()=>wild.light.reflection.stats.enabled),false)
   await page.waitForFunction(f=>wild.frame>=f+3,await page.evaluate(()=>wild.frame))
   await shot('fallback')
  }
  assert.deepEqual(errors,[])
 }
}finally{await browser.close()}
