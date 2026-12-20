// Attach the same scene, camera and wave phase to each material for comparison.
import {launch} from './browser.mjs'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'

const gl=process.argv.includes('gl'),browser=await launch(gl)
const mirrors=process.argv.includes('waterlight')
const out='captures/'+(mirrors?'waterlight-':'refraction-')+(gl?'gl':'gpu')
try{
 await mkdir(out,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.38,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/ValidationError|Device Lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,260))})
 await page.route('http://localhost:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await page.addInitScript(()=>{
  let s=92745,last=-1,time=0
  Math.random=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
  const raf=requestAnimationFrame.bind(window)
  window.requestAnimationFrame=fn=>raf(now=>{
   if(now!==last){time+=1000/30;last=now}
   fn(time)
   if(window.wild?.frame>=5)wild.paused=true
  })
 })
 const baseline=new Map()
 for(const enabled of [0,1]){
  await page.goto('http://localhost:8139/?shore=1&gl='+Number(gl)+(mirrors?'&waterlight=':'&caustics=')+enabled)
  await page.waitForFunction(()=>window.wild?.paused||document.querySelector('#retry'),null,{timeout:110000})
  assert.deepEqual(errors,[])
  assert.equal(await page.evaluate(()=>wild.grains.stats.gpu),!gl)
  await page.evaluate(()=>{document.querySelector('#hud').hidden=document.querySelector('#notice').hidden=true})
  for(const [name,sky,level,pitch,rain] of [
   ['day',0,3.2,-.26,0],['underfoot',0,5.7,-1.06,0],['sunset',1,4,-.41,0],
   ['moon',2,4,-.41,0],['rain',0,6,-.72,1],['high',0,310,-1.15,0]
  ]){
   const stats=await page.evaluate(async ([sky,level,pitch,rain])=>{
    const g=wild,{camera,light,scene,renderer,p}=g
    Object.assign(p,{x:565,z:517,y:level,yaw:.055,pitch,flying:true})
    camera.position.set(p.x,level,p.z)
    camera.rotation.set(pitch,-p.yaw,0,'YXZ');camera.updateMatrixWorld()
    light.step(10,1,p,camera,sky,rain,g.power,g.nature)
    g.meadow.step(0,1,p,g.field,camera)
    await renderer.compileAsync(scene,camera)
    light.reflection?.capture(camera)
    renderer.render(scene,camera)
    renderer.info.reset();renderer.render(scene,camera)
    return {triangles:renderer.info.render.triangles,calls:renderer.info.render.calls}
   },[sky,level,pitch,rain])
   const image=await page.locator('#world').screenshot({path:out+'/'+name+'-'+enabled+'.png'})
   if(!enabled)baseline.set(name,{image,stats})
   else{
    const ref=baseline.get(name)
    assert.deepEqual(stats,ref.stats)
    const same=ref.image.equals(image)
    if(name==='underfoot'||name==='sunset')assert(!same,name+' water did not change')
    if(mirrors)assert(!same,'No reflection change at '+name)
    if(!mirrors&&!same&&['moon','rain','high'].includes(name)){
     // Chrome's GL screenshots can differ by one quantization step
     // across fresh contexts. Compare the actual colour channels.
     const delta=await page.evaluate(async urls=>{
      const buffers=await Promise.all(urls.map(async uri=>{
       const img=await createImageBitmap(await (await fetch(uri)).blob())
       const ctx=new OffscreenCanvas(img.width,img.height).getContext('2d')
       ctx.drawImage(img,0,0)
       return ctx.getImageData(0,0,img.width,img.height).data
      }))
      let count=0,max=0
      for(let i=0;i<buffers[0].length;i++){
       const change=Math.abs(buffers[0][i]-buffers[1][i])
       if(change)count++
       max=Math.max(max,change)
      }
      return {count,max}
     },[ref.image,image].map(b=>'data:image/png;base64,'+b.toString('base64')))
     console.log(name,delta)
     assert(delta.max<=1&&delta.count<32,'Unexpected caustic contrast in '+name)
    }
    console.log(name,stats,same?'identical':'changed')
   }
  }
  assert.deepEqual(errors,[])
 }
}finally{await browser.close()}
