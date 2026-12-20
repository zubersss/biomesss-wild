// Matched paired views of the same materials under fixed light.
// Request a fresh compiled game with only the terrain response changed.
import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const gl=process.argv.includes('gl'),browser=await launch(gl)
const rain=process.argv.includes('rain')
const out='captures/'+(rain?'rain-':'relief-')+(gl?'gl':'gpu')
try{
 await mkdir(out,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.38,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/Device Lost|ValidationError|shader error/i.test(m.text()))errors.push(m.text().slice(0,280))})
 await page.route('http://localhost:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await page.addInitScript(()=>{
  const raf=requestAnimationFrame.bind(window)
  let s=725341,r=-1,t=0
  Math.random=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
  window.landFrame=5
  window.requestAnimationFrame=fn=>raf(now=>{
   if(now!==r){r=now;t+=1000/30}
   fn(t)
   if(window.wild?.frame>=landFrame)wild.paused=true
  })
 })
 for(const place of rain?['dunes','prairie','snow','jungle']:['prairie','dunes']){
  const draws=new Map()
  for(const enable of [0,1]){
   await page.goto('http://localhost:8139/?demo=1&gl='+Number(gl)+'&place='+place+(rain?'&afterrain=1&wetground=':'&relief=')+enable)
   await page.waitForFunction(()=>window.wild?.paused||document.querySelector('#retry'),null,{timeout:110000})
   assert.deepEqual(errors,[])
   assert.equal(await page.evaluate(()=>wild.grains.stats.gpu),!gl)
   await page.evaluate(()=>{document.querySelector('#hud').hidden=document.querySelector('#notice').hidden=true})
   const views=rain?[['ground',0,0,.035],['day',35,0,.035],['dusk',80,1,.035],['night',38,2,.035],['dry',35,0,.035]]:
    [['ground',0,0,.035],['day',300,0,.035],['dusk',300,1,.035],['reverse',220,1,2.64],['night',140,2,.035]]
   for(const [label,alt,sky,yaw] of views){
    const stats=await page.evaluate(async ([alt,sky,yaw,dry])=>{
     const g=wild,{p,world,light,camera,scene,renderer}=g
     if(alt){
      Object.assign(p,{x:512,y:world.height(512,512)+alt,z:512,yaw,pitch:-.84,flying:true})
      camera.position.set(512,p.y+4,512);camera.rotation.set(p.pitch,-yaw,0,'YXZ');camera.updateMatrixWorld()
      light.step(9,1,p,camera,sky,0,g.power,g.nature,false,dry?0:g.wetness)
      g.meadow.step(0,1,p,g.field,camera)
     }
     // Allow asynchronous pipeline compilation to finish on both
     // backends before comparing any draw counts at the paused frame.
     await renderer.compileAsync(scene,camera)
     renderer.render(scene,camera)
     renderer.info.reset()
     renderer.render(scene,camera)
     return {triangles:renderer.info.render.triangles,frame:g.frame}
    },[alt,sky,yaw,label==='dry'])
    const image=await page.locator('#world').screenshot({path:out+'/'+place+'-'+label+'-'+enable+'.png'})
    if(!enable)draws.set(label,{image,stats})
    else{
     const reference=draws.get(label)
     assert.deepEqual(stats,reference.stats)
     assert.equal(reference.image.equals(image),rain&&(label==='dry'||place==='snow'),place+' '+label)
    }
   }
   assert.deepEqual(errors,[])
   console.log(place,enable,views.map(v=>v[0]).join(', '))
  }
 }
}finally{await browser.close()}
