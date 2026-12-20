// node tools/collapse-smoke.mjs [gpu|gl] after building. Render the real
// phone scene at fixed simulation intervals. This is not a benchmark.
import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const gl=process.argv.includes('gl'),out='captures/collapse-'+(gl?'gl':'gpu')
const browser=await launch(gl)
try{
 const page=await browser.newPage({viewport:{width:823,height:384},deviceScaleFactor:1.5,hasTouch:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.stack||e.message))
 page.on('console',m=>{
  if(m.type()==='error'||/validationerror|device lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,500))
 })
 await page.route('**/*',route=>route.request().url().startsWith('http://localhost:8139/')?
  route.fulfill({path:'dist/index.html',contentType:'text/html'}):route.abort())
 // Use the normal game loop for every frame, including flight, particles,
 // lighting and contacts. Stop between frames for compositor readback.
 await page.addInitScript(()=>{
  const raf=requestAnimationFrame.bind(window)
  let stamp=-1,t=0
  window.stopFrame=3
  window.requestAnimationFrame=fn=>raf(now=>{
   if(now!==stamp){stamp=now;t+=1000/30}
   fn(t)
   if(window.wild?.frame>=window.stopFrame)wild.paused=true
  })
 })
 await page.addInitScript(()=>localStorage.setItem('nightfall.1.prairie','save-protected'))
 await page.goto('http://localhost:8139/?breach=1&gl='+Number(gl))
 const wait=async()=>{
  await page.waitForFunction(()=>window.wild?.frame>=window.stopFrame||document.querySelector('#retry,#load b'),null,{timeout:180000})
  assert.deepEqual(errors,[])
  assert.ok(await page.evaluate(()=>window.wild?.paused&&wild.frame===window.stopFrame),'Game failed to reach the requested frame')
 }
 await wait()
 await mkdir(out,{recursive:true})
 assert.equal(await page.evaluate(()=>wild.preview&&!wild.save()),true)
 async function shot(name,frames){
  await page.evaluate(n=>{window.stopFrame=wild.frame+n;wild.paused=false},frames)
  await wait()
  const data=await page.evaluate(async()=>{
   const g=wild,s=g.world.structures,t=s.summon,b=s.buildings[2]
   await g.renderer.backend.device?.queue.onSubmittedWorkDone()
   return {frame:g.frame,gpu:g.grains.stats.gpu,triangles:g.renderer.info.render.triangles,
    tower:t.baseCount,house:b.baseCount,angle:t.fall?.angle??null,
    moving:s.moving,hits:s.strikes,camera:g.camera.position.toArray()}
  })
  assert.equal(data.gpu,!gl)
  assert.ok(data.triangles>0)
  await page.screenshot({path:out+'/'+name+'.png'})
  assert.deepEqual(errors,[])
  console.log(name,data)
  return data
 }
 // Let the collision arm ease from the loading pose to its flying reach.
 const before=await shot('01-before',22)
 assert.ok(before.house>0&&before.tower>0&&before.hits===0&&before.moving===0)
 await page.getByRole('button',{name:'Sever the keep'}).tap()
 assert.equal(await page.evaluate(()=>wild.radius),20)
 const falling=await shot('02-collapse',36)
 assert.ok(falling.tower<before.tower/2&&falling.angle>.6&&falling.moving>60)
 assert.equal(falling.house,before.house)
 const impact=await shot('03-impact',28)
 assert.ok(impact.hits>0&&impact.angle===null&&impact.moving>0)
 assert.ok(impact.house<before.house,'The cottage must lose supports from the falling keep')
 const after=await shot('04-aftermath',90)
 assert.ok(after.house<=impact.house&&after.tower<=falling.tower)
 assert.equal(after.moving,0)
 assert.equal(await page.evaluate(()=>!document.querySelector('#hud').hidden&&localStorage.getItem('nightfall.1.prairie')==='save-protected'),true)
 assert.ok(after.camera.every((v,i)=>Math.abs(v-before.camera[i])<.01),'Camera moved during the comparison')
 assert.deepEqual(errors,[])
}finally{await browser.close()}
