import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const test=process.argv.includes('million')?'million':'base'
const high=process.argv.includes('high')
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan']})
const p=await b.newPage({viewport:{width:823,height:384},deviceScaleFactor:high?3.75:1.38,hasTouch:true})
const errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());if(errors.length<4)console.log(m.text().slice(0,400))}})
try{
 await mkdir('captures',{recursive:true})
 await p.route('http://127.0.0.1:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await p.goto('http://127.0.0.1:8139/?bench=all&place=prairie&million='+(test==='million'?1:0)+(high?'&quality=high':''),{timeout:90000})
 const results=p.locator('textarea')
 await results.waitFor({timeout:240000})
 const report=await results.inputValue()
 await p.evaluate(()=>{wild.paused=true})
 console.log(report)
 await writeFile('captures/route-'+test+(high?'-high':'')+'.txt',report)
 if(high){
  assert.equal(await p.evaluate(()=>wild.scene.userData.highQuality),true)
  assert.equal(report.match(/1234×576/g)?.length,2)
 }
 assert(report.includes('Prairie')&&report.includes('Dunes'))
 assert.equal(errors.length,0)
}finally{await p.close();await b.close()}
