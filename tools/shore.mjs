import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan']})
const driftwood=process.argv.includes('driftwood')
await mkdir('captures/shore',{recursive:true})
try{
 for(const fallback of [false,true]){
  const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.38,hasTouch:true})
  try{
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,420))})
   await page.route('http://localhost:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
   await page.addInitScript(()=>localStorage.setItem('nightfall.1.prairie','protected'))
   await page.goto('http://localhost:8139/?shore=1&gl='+Number(fallback)+(driftwood?'&driftwood=1':''))
   await page.waitForFunction(()=>window.wild?.frame>=4,{},{timeout:42000})
   const backend=await page.evaluate(()=>wild.grains.stats.gpu?'gpu':'gl')
   assert.equal(backend,fallback?'gl':'gpu',errors.join(' '))
   const capture=async name=>page.screenshot({path:'captures/shore/'+backend+'-'+(driftwood?'logs-':'')+name+'.png'})
   if(driftwood){
    await page.waitForFunction(()=>wild.time>4.5)
    const heights=await page.evaluate(()=>wild.rocks.save().rows.map(row=>row[1]))
    assert.equal(heights.length,4)
    assert(heights.every(height=>Math.abs(height)<.19),JSON.stringify(heights))
   }
   await capture('ready')
   const button=await page.locator('#cast').boundingBox()
   const x=button.x+button.width/2,y=button.y+button.height/2
   const cdp=await page.context().newCDPSession(page)
   const finger=(type,top)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y:top}]})
   await finger('touchStart',y)
   await page.waitForFunction(()=>wild.casting&&wild.field.mode==='gather'&&wild.field.strength>.92)
   const held=await page.evaluate(()=>wild.grains.census())
   assert(held.captured>0)
   if(driftwood)assert.equal(await page.evaluate(()=>wild.rocks.captured),4)
   await capture('held')
   await finger('touchMove',y-64)
   await finger('touchEnd',y-64)
   await page.waitForFunction(()=>wild.impacts.water===1,{},{timeout:7000})
   const result=await page.evaluate(async()=>{
    const impacts={...wild.impacts}
    const now=await wild.grains.census()
    return {impacts,captured:now.captured,save:wild.save(),local:localStorage.getItem('nightfall.1.prairie')}
   })
   console.log(backend,held.captured,result)
   if(driftwood)assert.equal(await page.evaluate(()=>wild.rocks.captured),0)
   assert.deepEqual(result,{impacts:{ground:0,water:1,guardian:0,roof:0,wall:0,conduction:0},captured:0,save:false,local:'protected'})
   await capture('spray')
   await page.waitForTimeout(570)
   await capture('wake')
   await page.evaluate(()=>{wild.paused=true})
   assert.deepEqual(errors,[])
  }finally{await page.close()}
 }
}finally{await browser.close()}
