import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const gl=process.argv.includes('gl'),browser=await launch(gl)
const out='captures/crown-'+(gl?'gl':'gpu')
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
  window.requestAnimationFrame=fn=>raf(now=>{
   if(now!==r){r=now;t+=1000/30}
   fn(t)
   if(window.wild?.frame>=(window.stopAt||5))wild.paused=true
  })
 })
 for(const place of ['timber','prairie','jungle','dunes','snow']){
  const baseline=new Map(),logs=place==='timber'
  for(const enabled of [0,1]){
   const flag=logs?'driftwood=1&waterline=':'place='+place+'&crownlight='
   await page.goto('http://localhost:8139/?demo=1&gl='+Number(gl)+'&'+flag+enabled+(logs?'':'&grovelight='+enabled))
   await page.waitForFunction(()=>window.wild?.paused||document.querySelector('#retry'),null,{timeout:75000})
   assert.deepEqual(errors,[])
   assert.equal(await page.evaluate(()=>wild.grains.stats.gpu),!gl)
   await page.evaluate(logs=>{
    const g=wild
    document.querySelector('#hud').hidden=document.querySelector('#notice').hidden=true
    if(logs){
     // Only advance the timber. Keep time and the camera fixed.
     for(let i=0;i<180;i++)g.rocks.step(1/30,null)
     g.grains.clear()
     for(const name of ['Wild grains','Near grain silhouettes']){
      const t=g.scene.getObjectByName(name)
      if(t)t.visible=false
     }
     window.stopAt=6;g.paused=false
    }
   },logs)
   if(logs)await page.waitForFunction(()=>wild.paused&&wild.frame===6)
   const views=logs?[['day',0,0],['dusk',0,1],['night',0,2]]:
    [['ground',0,0],['hills',44,1],['flight',300,0]]
   for(const [label,alt,sky] of views){
    const stats=await page.evaluate(async ([alt,sky,logs])=>{
     const g=wild,{p,world,light,camera,scene,renderer}=g
     if(logs){
      camera.position.set(565,2.4,517);camera.rotation.set(-.32,-.055,0,'YXZ')
     }else if(alt){
      Object.assign(p,{x:512,y:world.height(512,512)+alt,z:512,yaw:0,pitch:alt>120?-.84:-.42,flying:true})
      camera.position.set(512,p.y+3,512);camera.rotation.set(p.pitch,0,0,'YXZ')
     }
     camera.updateMatrixWorld()
     light.step(10,1,p,camera,sky,0,g.power,g.nature)
     g.meadow.step(0,1,p,g.field,camera)
     await renderer.compileAsync(scene,camera)
     light.reflection?.capture(camera)
     renderer.render(scene,camera)
     renderer.info.reset();renderer.render(scene,camera)
     return {triangles:renderer.info.render.triangles,calls:renderer.info.render.drawCalls,shade:scene.getObjectByName('Waterline shade')?.count||0}
    },[alt,sky,logs])
    const img=await page.locator('#world').screenshot({path:out+'/'+place+'-'+label+'-'+enabled+'.png'})
    if(!enabled)baseline.set(label,{img,stats})
    else{
     const before=baseline.get(label)
     if(logs){
      assert.equal(stats.shade,4)
      assert.equal(stats.calls,before.stats.calls+1)
     }else assert.deepEqual(stats,before.stats)
     const delta=await page.evaluate(async urls=>{
      const data=await Promise.all(urls.map(async uri=>{
       const img=await createImageBitmap(await (await fetch(uri)).blob())
       const ctx=new OffscreenCanvas(img.width,img.height).getContext('2d')
       ctx.drawImage(img,0,0)
       return ctx.getImageData(0,0,img.width,img.height).data
      }))
      let n=0,max=0,signed=0
      for(let i=0;i<data[0].length;i++){
       const d=data[1][i]-data[0][i]
       if(Math.abs(d)>1)n++
       max=Math.max(max,Math.abs(d));signed+=d
      }
      return [n,max,signed/data[0].length]
     },[before.img,img].map(b=>'data:image/png;base64,'+b.toString('base64')))
     console.log(place,label,stats,delta)
     if(logs||label==='flight')assert(delta[0]>10)
     if(logs)assert(delta[2]<0)
     assert(Math.abs(delta[2])<1)
    }
   }
   assert.deepEqual(errors,[])
  }
 }
}finally{await browser.close()}
