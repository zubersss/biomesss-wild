import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const gl=process.argv.includes('gl')
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan']})
const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.38,hasTouch:true})
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
page.on('console',e=>{if(e.type()==='error'){errors.push(e.text());if(errors.length<8)console.log(e.text().slice(0,480))}})
try{
 const out='captures/'+(gl?'interaction-gl':'interaction-gpu')
 await mkdir(out,{recursive:true})
 await page.route('http://localhost:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await page.goto('http://localhost:8139/?gl='+Number(gl))
 const ready=()=>page.waitForFunction(()=>window.wild?.frame>=2,{},{timeout:45000})
 await ready()
 const wait=async n=>page.waitForFunction(k=>wild.frame>=k,await page.evaluate(()=>wild.frame)+n,{timeout:30000})
 const snap=async tag=>page.screenshot({path:out+'/'+tag+'.png'})
 await page.tap('#choose');await page.tap('#wheel button:nth-child(3)');await page.tap('#choices button:first-child')
 await page.evaluate(()=>{wild.p.x=470;wild.p.z=403;wild.p.y=wild.world.height(470,403);wild.p.yaw=-.2;wild.p.pitch=-.02})
 await wait(4)
 await page.mouse.move(744,313);await page.mouse.down();await wait(25);await snap('charge');await page.mouse.up()
 await wait(10);await snap('sun')
 await page.waitForFunction(()=>wild.rocks.count>0,{},{timeout:5000})
 await snap('fracture');await wait(11);await snap('dust')
 const x=await page.evaluate(()=>[wild.rocks.count,wild.rocks.moving,wild.world.version,wild.aim.toArray(),wild.save()])
 console.log('rock count, moving, revision, aim, saved',x)
 assert(x[0]>0&&x[2]>0&&x[4])
 await page.reload();await ready()
 assert.equal(await page.evaluate(()=>wild.rocks.count),x[0])
 await page.evaluate(()=>wild.reset())
 const checks=await page.evaluate(()=>{
  const g=wild
  const used=[]
  for(let i=0;i<8;i++){
   document.querySelector('#choose').click()
   document.querySelectorAll('#wheel button')[i].click()
   for(const b of document.querySelectorAll('#choices button')){
    b.click()
    const id=g.key
    g.cast(id,.1);g.updateMagic(.05);g.release(true)
    g.updateMagic(.04);used.push(id)
   }
   if(!document.querySelector('#sheet').hidden)document.querySelector('#choose').click()
  }
  return used
 })
 console.log(checks)
 assert(new Set(checks).size>=34)
 await wait(12);await snap('spells')
 assert.equal(errors.length,0)
}finally{await browser.close()}
