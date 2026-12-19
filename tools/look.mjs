import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
const browser=await launch((process.argv[3]||'gl=1').includes('gl=1'))
try{
const out='captures/'+process.argv[2]; await mkdir(out,{recursive:true})
const page=await browser.newPage({viewport:{width:960,height:450},hasTouch:true})
page.on('pageerror',e=>console.error(e.stack))
page.on('console',m=>{if(['warning','error'].includes(m.type()))console.log(m.text().slice(0,650))})
await page.route('http://127.0.0.1:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
await page.goto('http://127.0.0.1:8139/?demo=1&'+(process.argv[3]||'gl=1'))
await page.waitForFunction(()=>window.wild?.frame>=3||document.querySelector('#retry')||document.querySelector('#load p').textContent.includes('Instance'),null,{timeout:90000})
const shot=async name=>{console.log(name,await page.evaluate(()=>[wild.info(),wild.renderer.info.render.calls,wild.renderer.info.render.triangles,wild.frame]));await page.screenshot({path:out+'/'+name+'.png'})}
await shot('start')
for(let name of process.argv.slice(4)){
 if(name==='wheel'){await page.tap('#choose');await shot(name);await page.tap('#wheel .center');continue}
 const f=await page.evaluate(name=>{
 const g=wild,p=g.p
 Object.assign(p,({lake:{x:552,z:515,yaw:.52,y:13,pitch:-.18,flying:true},sky:{pitch:.26},air:{x:519,y:263,z:601,flying:true,pitch:-.96,yaw:.17},far:{x:2000,z:2398,y:274,flying:true,pitch:-.55},night:{x:512,z:512,yaw:0,y:8,flying:false,pitch:-.11}})[name])
 if(name==='vane')g.journey(3270,3112)
 if(name==='river')g.journey(1710,1344)
 if(name==='walk'){g.journey(512,512);p.vz=-7;for(let i=0;i<12;i++){p.z-=.4;g.meadow.step(.06,g.time+i*.06,p,g.field)}p.vz=0}
 if(name==='dusk')g.period=1
 if(name==='night')g.period=2
 if(name==='boss')g.guardian.summon(p)
 return g.frame},name)
 await page.waitForFunction(i=>wild.frame>=i,f+(['night','dusk'].includes(name)?23:2),{timeout:120000})
 await shot(name)
}
}finally{await browser.close()}
