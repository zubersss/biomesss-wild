// Re-render one paused frame with and without distant stand rejection.
// Keep the camera, wind, exposure and shadow map inputs fixed between images.
import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const gl=process.argv.includes('gl'),browser=await launch(gl)
const folder='captures/flight-'+(gl?'gl':'gpu')
try{
 await mkdir(folder,{recursive:true})
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.38,hasTouch:true})
 const problems=[]
 page.on('pageerror',e=>problems.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/ValidationError|Device Lost/i.test(m.text()))problems.push(m.text().slice(0,240))})
 await page.route('http://127.0.0.1:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
 await page.goto('http://127.0.0.1:8139/?demo=1&gl='+Number(gl))
 await page.waitForFunction(()=>window.wild?.frame>=6||document.querySelector('#retry'),null,{timeout:80000})
 assert.deepEqual(problems,[])
 const gpu=await page.evaluate(()=>{
  const g=window.wild
  g.paused=true
  g.world.water.rain(509,486,36,.18)
  const q=g.renderer.backend.device?.queue
  window.bytesSent=0
  if(q){
   const send=q.writeBuffer.bind(q)
   q.writeBuffer=(buffer,off,from,start,len)=>{
    window.bytesSent+=len===undefined?from.byteLength-(start||0)*(from.BYTES_PER_ELEMENT||1):len*(from.BYTES_PER_ELEMENT||1)
    send(buffer,off,from,start,len)
   }
  }
  document.querySelector('#hud').hidden=true
  document.querySelector('#notice').hidden=true
  return !!q
 })
 assert.equal(gpu,!gl)
 for(const alt of [0,180,300,400]){
  await page.evaluate(alt=>{
   const {p,world,light,camera,renderer,scene,power,nature,meadow,field}=window.wild
   Object.assign(p,{x:514,z:498,yaw:0,y:world.height(514,498)+alt,pitch:alt?-.81:-.12,flying:!!alt,vx:0,vy:0,vz:0})
   camera.position.set(514,p.y+(alt?5:2),502)
   camera.rotation.set(p.pitch,0,0);camera.updateMatrixWorld()
   light.step(1/30,1,p,camera,0,0,power,nature)
   meadow.step(0,1,p,field,camera)
   renderer.render(scene,camera)
  },alt)
  const stats=[]
  let full
  for(const enabled of [false,true]){
   const draw=await page.evaluate(enabled=>{
    const {p,camera,renderer,scene,meadow,field}=window.wild
    scene.userData.treeCull=enabled
    meadow.step(0,1,p,field,camera)
    renderer.render(scene,camera)
    window.bytesSent=0
    renderer.info.reset()
    renderer.render(scene,camera)
    return {far:scene.getObjectByName('Groves · distant').count,triangles:renderer.info.render.triangles,bytes:window.bytesSent}
   },enabled)
   stats.push(draw)
   const image=await page.locator('#world').screenshot({path:folder+'/'+alt+(enabled?'-culled':'-all')+'.png'})
   if(!enabled)full=image
   else assert.ok(full.equals(image),'stand culling changed visible pixels at '+alt+' m')
  }
  console.log(alt,stats)
  if(!alt)assert.equal(stats[0].far,stats[1].far)
  else assert(stats[1].far<stats[0].far&&stats[1].triangles<stats[0].triangles)
  // Guard against accidentally re-uploading the entire runoff and grove buffers.
  if(gpu)assert(stats[1].bytes<500000)
 }
 assert.deepEqual(problems,[])
}finally{await browser.close()}
