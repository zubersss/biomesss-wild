// Compare exactly matched views through the real game shaders on each renderer.
import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const gl=process.argv.includes('gl'),browser=await launch(gl)
const quick=process.argv.includes('quick')
const compare=process.argv.includes('light')
const out='captures/sky-'+(gl?'gl':'gpu')+(compare?'-light':'')
const cases=[
 // label, time of day, weather, elevation, pitch, yaw, time
 ['day',0,0,23,.41,-.37,34],
 ['gold',1,0,18,.23,-.49,39],
 ['moon',2,0,29,.235,.35,82],
 ['storm',0,1,64,.31,.015,42],
 ['dark',2,.93,67,.33,.36,100],
 ['lake',0,.2,4,-.14,-.1,2],
 ['high',0,0,310,-.53,.044,4],
 ['base',0,.45,451,.33,.27,15],
 ['inside',1,.55,590,.24,.18,6],
 ['below',0,0,620,-.72,.18,6],
 ['beneath',2,.35,572,-.49,.53,21],
 ['horizon',0,.2,390,.05,2.2,31],
 ['drift',0,0,23,.41,-.37,34+8/30],
 ['star',2,0,29,.235,.35,82+8/30]
]
try{
 await mkdir(out,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.38,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/ValidationError|Device Lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,300))})
 await page.route('http://localhost:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await page.addInitScript(()=>{
  let seed=7489,last=-1,time=0
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const raf=requestAnimationFrame.bind(window)
  window.requestAnimationFrame=fn=>raf(now=>{
   if(now!==last){time+=1000/30;last=now}
   fn(time)
   if(window.wild?.frame>=5)wild.paused=true
  })
 })
 const baseline=new Map()
 for(const mode of process.argv.includes('new')?[1]:process.argv.includes('old')?[0]:[0,1]){
  await page.goto('http://localhost:8139/?outlook=1&gl='+Number(gl)+(compare?'&airlight=':'&cloudlight=')+mode)
  await page.waitForFunction(()=>window.wild?.paused||document.querySelector('#retry'),null,{timeout:110000})
  assert.deepEqual(errors,[])
  assert.equal(await page.evaluate(()=>wild.grains.stats.gpu),!gl)
  assert.ok(await page.evaluate(()=>wild.preview&&wild.p.flying&&wild.p.y>15&&
   Math.hypot(wild.p.x-wild.camera.position.x,wild.p.z-wild.camera.position.z)>3),'Scenic practice flight')
  await page.locator('#world').screenshot({path:out+'/start-'+mode+'.png'})
  await page.evaluate(()=>{
   document.querySelector('#hud').hidden=document.querySelector('#notice').hidden=true
   const g=wild
   // Move the test lens to the exact sampling coordinates below.
   // The day lens passes through the resting avatar at the lookout.
   g.scene.getObjectByName('Wanderer').visible=false
   // Compare in decoded sRGB. The first 43% of the frame excludes the
   // shore, tree line, HUD and character in the upward-facing views.
   window.sample=async (a,b)=>{
    const images=await Promise.all([a,b].filter(Boolean).map(async data=>{
     const image=await createImageBitmap(await (await fetch(data)).blob())
     const ctx=new OffscreenCanvas(image.width,image.height).getContext('2d')
     ctx.drawImage(image,0,0)
     const px=ctx.getImageData(0,0,image.width,Math.floor(image.height*.43)).data
     return Float32Array.from({length:px.length/4},(_,i)=>px[4*i]*.2126+px[4*i+1]*.7152+px[4*i+2]*.0722)
    }))
    let n=0,s=0,sq=0,white=0,error=0,large=0
    for(let i=0;i<images[0].length;i++){
     const x=images[0][i],d=images[1]?images[1][i]-x:0
     s+=x;sq+=x*x;white+=x>=251;error+=d*d;large+=Math.abs(d)>10;n++
    }
    return [s/n,Math.sqrt(Math.max(0,sq/n-(s/n)**2)),100*white/n,Math.sqrt(error/n),100*large/n].map(v=>+v.toFixed(4))
   }
  })
  const saved=new Map()
  for(const [name,sky,rain,level,pitch,yaw,time] of cases){
   if(quick&&['high','horizon','drift','star'].includes(name))continue
   const stats=await page.evaluate(async ([sky,rain,level,pitch,yaw,time])=>{
    const g=wild,{camera,light,scene,renderer,p}=g
    Object.assign(p,{x:565,z:517,y:level,yaw,pitch,flying:true})
    camera.position.set(p.x,level,p.z)
    camera.rotation.set(pitch,-yaw,0,'YXZ');camera.updateMatrixWorld()
    light.step(12,time,p,camera,sky,rain,g.power,g.nature)
    g.meadow.step(0,time,p,g.field,camera)
    await renderer.compileAsync(scene,camera)
    light.reflection?.capture(camera)
    renderer.render(scene,camera)
    renderer.info.reset();renderer.render(scene,camera)
    return [renderer.info.render.triangles,renderer.info.render.drawCalls,renderer.domElement.width,renderer.domElement.height]
   },[sky,rain,level,pitch,yaw,time])
   const image=await page.locator('#world').screenshot({path:out+'/'+name+'-'+mode+'.png'})
   const url='data:image/png;base64,'+image.toString('base64')
   const prior=name==='drift'?'day':name==='star'?'moon':null
   const score=await page.evaluate(([a,b])=>window.sample(a,b),[url,saved.get(prior)])
   if(name==='day'||name==='moon')saved.set(name,url)
   console.log(mode,name,stats.join('/'),score)
   if(!mode)baseline.set(name,{image,stats})
   else if(baseline.has(name)){
    const ref=baseline.get(name)
    const expected=ref.stats.slice()
    if(level>420){expected[0]+=192*(2*72-1);expected[1]++}
    assert.deepEqual(stats,expected)
    assert(!ref.image.equals(image),name+' stayed unchanged')
   }
   assert(score[0]>5&&score[0]<247&&score[1]>1,name+' clipped or uniform')
   if(name==='day')assert.ok(score[0]>120,'The lens was obstructed')
   if(prior)assert.ok(score[4]<.3,'Too many abrupt sky changes')
   assert.deepEqual(errors,[])
  }
  if(mode){
   // Hold the lens, light and wind clock still. Verify a cast can
   // change the density field and the disturbance decays on release.
   const shoot=async (spell,steps)=>{
    await page.evaluate(([spell,steps])=>{
     const {scene,camera,light,renderer,p,power,nature}=wild
     camera.position.set(565,320,517)
     camera.rotation.set(.61,.32,0,'YXZ');camera.updateMatrixWorld()
     const field={x:548,y:332,z:484,radius:38,mode:spell,strength:1}
     for(let j=0;j<steps;j++)light.step(.2,17,p,camera,0,.16,power,nature,false,0,field)
     renderer.render(scene,camera)
    },[spell,steps])
    const img=await page.locator('#world').screenshot({path:out+'/'+spell+'.png'})
    return 'data:image/png;base64,'+img.toString('base64')
   }
   const calm=await shoot('idle',65)
   for(const name of ['whirl','gather','fire','rain','push','idle']){
    const img=await shoot(name,name==='idle'?90:15)
    const result=await page.evaluate(([a,b])=>window.sample(a,b),[img,calm])
    console.log('cast',name,result)
    if(name==='idle')assert.ok(result[3]<.5,'Lingering cloud warp')
    else assert.ok(result[3]>.8,'No cloud change on '+name)
   }
   const flash=await page.evaluate(async ()=>{
    const {world,camera,renderer,light,p,scene,nature,power}=wild
    p.y=60;camera.position.set(p.x,p.y,p.z)
    camera.rotation.set(.39,0,0,'YXZ');camera.updateMatrixWorld()
    const values=[]
    for(const side of [0,-1,1]){
     light.step(12,42,p,camera,2,1,power,nature)
     if(side)world.flash(p.x+95*side,32,p.z-118)
     renderer.render(scene,camera)
     const c=renderer.domElement,ctx=new OffscreenCanvas(c.width,c.height).getContext('2d')
     ctx.drawImage(c,0,0)
     values.push([.15,.85].map(x=>{
      const d=ctx.getImageData(Math.round(c.width*x),Math.round(c.height*.34),20,20).data
      let l=0
      for(let i=1;i<d.length;i+=4)l+=d[i]
      return l/400
     }))
    }
    return values
   })
   console.log('flash at rest, west, east',flash)
   const [base,left,right]=flash
   assert(left[0]-base[0]>left[1]-base[1]+10&&right[1]-base[1]>right[0]-base[0]+10)
   assert.deepEqual(errors,[])
  }
 }
}finally{await browser.close()}
