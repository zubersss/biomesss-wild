// Run from the repo after build, with "gl" to exercise the fallback.
import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const gl=process.argv.includes('gl')
const browser=await launch(gl)
const dir='captures/dual-'+(gl?'gl':'gpu')
try{
 await mkdir(dir,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:3.75,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/ValidationError|Device Lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,250))})
 await page.route('http://127.0.0.1:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await page.goto('http://127.0.0.1:8139/?quality=high&million=1&gl='+Number(gl),{timeout:90000})
 await page.waitForFunction(()=>window.wild?.frame>=5||document.querySelector('#retry'),null,{timeout:95000})
 const snap=async n=>page.screenshot({path:dir+'/'+n+'.png',scale:'css'})
 const box=()=>page.locator('#cast').boundingBox()
 const cdp=await page.context().newCDPSession(page)
 const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
 const tap=async(cls,power)=>{
  await page.locator('.tc-sel.tc-'+cls).tap()
  assert.equal(await page.evaluate(()=>wild.key),power)
 }
 const down=async()=>{
  const b=await box(),p={x:b.x+b.width/2,y:b.y+b.height/2}
  await touch('touchStart',p)
  return p
 }
 const state=()=>page.evaluate(()=>({id:wild.key,mode:wild.field.mode,charge:wild.charge,pack:wild.field.compact,storm:wild.thunderhead.mode,rain:wild.rain,shots:wild.thunderhead.strikes}))
 const check=async()=>{assert.deepEqual(errors,[]);console.log(await state())}
 await check()
 await tap('gravity','wildgravity')
 await down()
 await page.waitForFunction(()=>wild.field.compact>.96)
 const grains=await page.evaluate(()=>wild.grains.census())
 assert.ok(grains.captured>0,JSON.stringify(grains))
 console.log(grains.live,grains.captured)
 await check();await snap('gravity')
 await touch('touchEnd')
 await page.waitForFunction(()=>wild.field.mode==='drift')
 await tap('gravity','gather')
 await page.tap('.tc-page')
 await tap('lightning','storm');await tap('lightning','wildstorm')
 const at=await down()
 await page.waitForFunction(()=>wild.charge>.7&&wild.rain>.3)
 await touch('touchMove',{x:at.x-75,y:at.y-34});await touch('touchEnd')
 await page.waitForFunction(()=>wild.thunderhead.mode==='sent'&&wild.thunderhead.strikes>=1)
 await snap('storm');await check()
 await tap('lightning','storm')
 await page.setViewportSize({width:749,height:298})
 await tap('lightning','wildstorm')
 await page.tap('#choose')
 await page.locator('#wheel').getByRole('button',{name:'Wind',exact:true}).tap()
 await page.locator('#choices [data-power=wildstorm]').tap()
 assert.equal(await page.evaluate(()=>wild.key),'wildstorm')
 await page.keyboard.down('e')
 await page.waitForFunction(()=>wild.thunderhead.mode==='held')
 await page.keyboard.up('e')
 await page.waitForFunction(()=>wild.thunderhead.mode==='follow')
 await check();await snap('small')
 await page.tap('#menu')
 await page.locator('#places').getByRole('button',{name:'Dunes',exact:true}).tap()
 await page.waitForURL(u=>u.searchParams.get('place')==='dunes',{timeout:90000})
 const params=new URL(page.url()).searchParams
 assert.equal(params.get('quality'),'high');assert.equal(params.get('million'),'1')
 await page.waitForFunction(()=>window.wild?.frame>=3||document.querySelector('#retry'),null,{timeout:95000})
 assert.equal(await page.evaluate(()=>wild.scene.userData.highQuality),true)
 assert.deepEqual(errors,[])
 console.log('Passed both variants and high quality across worlds')
}finally{await browser.close()}
