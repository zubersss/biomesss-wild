// Run against an existing dist build. Pass gpu or gl to check just one path.
// The analyser is in the page's output graph, never on the microphone or system mix.
import {launch} from './browser.mjs'
import assert from 'node:assert/strict'

function monitor(){
 const connect=AudioNode.prototype.connect,start=AudioBufferSourceNode.prototype.start
 const history=[]
 let meter,graphCount=0,loops=0,peakVoices=0
 AudioNode.prototype.connect=function(to,...args){
  if(to!==this.context.destination)return connect.call(this,to,...args)
  graphCount++
  meter=this.context.createAnalyser()
  meter.fftSize=4096
  connect.call(this,meter,...args)
  return connect.call(meter,to)
 }
 // Count overlapping scheduled playback rather than JS 'ended' callbacks.
 // On software rendering those callbacks can run well after the audio stopped.
 const stop=AudioBufferSourceNode.prototype.stop
 AudioBufferSourceNode.prototype.start=function(...args){
  const result=start.apply(this,args)
  const at=Math.max(args[0]||0,this.context.currentTime)
  if(this.loop)loops++
  else history.push({node:this,at,end:at+(args[2]??this.buffer.duration)})
  // Thunder and falling rocks can be queued before the earlier wavefronts
  // are scheduled. Check all boundaries after each insertion.
  for(const onset of history)peakVoices=Math.max(peakVoices,loops+history.filter(s=>s.at<=onset.at&&onset.at<s.end).length)
  return result
 }
 AudioBufferSourceNode.prototype.stop=function(...args){
  const result=stop.apply(this,args),s=history.find(s=>s.node===this)
  if(s)s.end=Math.min(s.end,args[0]||0)
  return result
 }
 window.foleyProbe={
  stats:()=>({graphCount,loops,shots:history.length,peakVoices,state:meter?.context.state}),
  async sample(){
   const ac=meter.context,samples=new Float32Array(meter.fftSize)
   const deadline=performance.now()+12000,after=ac.currentTime+.44
   let n=0,sum=0,peak=0,last=-1
   // Clear old samples and allow the volume and field envelopes to settle.
   while(n<4){
    if(performance.now()>deadline)throw Error('Audio clock stalled in state '+ac.state)
    await new Promise(done=>setTimeout(done,42))
    if(ac.currentTime<after||ac.currentTime-last<.04)continue
    last=ac.currentTime
    meter.getFloatTimeDomainData(samples)
    for(const x of samples){sum+=x*x;peak=Math.max(peak,Math.abs(x))}
    n++
   }
   return {rms:Math.sqrt(sum/(n*samples.length)),peak}
  }
 }
}

async function check(gl){
 const browser=await launch(gl)
 try{
  const page=await browser.newPage({viewport:{width:823,height:384},hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.stack))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,420))})
  await page.route('http://127.0.0.1:8139/**',r=>r.fulfill({path:'dist/index.html',contentType:'text/html'}))
  await page.addInitScript(monitor)
  await page.goto('http://127.0.0.1:8139/?demo=1&grains=8192&gl='+Number(gl))
  await page.waitForFunction(()=>window.wild?.frame>=4||document.querySelector('#retry'),null,{timeout:90000})
  const backend=await page.evaluate(()=>window.wild?(wild.renderer.backend.isWebGPUBackend?'gpu':'gl'):'failed')
  assert.equal(backend,gl?'gl':'gpu',errors.join(' '))
  const stats=()=>page.evaluate(()=>foleyProbe.stats())
  const sample=()=>page.evaluate(()=>foleyProbe.sample())
  const journal=page.locator('#journal')
  const toggle=async label=>journal.getByRole('button',{name:'Sound '+label,exact:true}).tap()
  const checkMute=({peak})=>assert.ok(peak<1e-6,'Residual signal '+peak)
  assert.equal((await stats()).graphCount,0,'Audio initialized before a gesture')
  await page.keyboard.press('2')
  await page.waitForFunction(()=>foleyProbe.stats().state==='running')
  const ambient=await sample()
  assert.ok(ambient.rms>1e-5,'No ambient output')
  await page.keyboard.down('r')
  await page.waitForFunction(()=>wild.casting&&wild.field.mode==='whirl'&&wild.field.strength>=.64,null,{timeout:60000})
  const whirl=await sample()
  await page.keyboard.up('r')
  assert.ok(whirl.rms>ambient.rms*1.2,'Whirl did not raise the ambient level')

  await page.tap('#menu')
  assert.equal(await page.evaluate(()=>wild.paused),true)
  const paused=await sample();checkMute(paused)
  await toggle('on')
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(()=>wild.paused),false)
  await page.tap('#cast')
  const muted=await sample();checkMute(muted)

  await page.tap('#menu');await toggle('off');await page.keyboard.press('Escape')
  const resumed=await sample()
  assert.ok(resumed.rms>1e-5,'Sound did not return after unmuting')
  await page.tap('#choose')
  await page.locator('#wheel').getByRole('button',{name:'Blade',exact:true}).tap()
  await page.locator('#choices').getByRole('button',{name:'Riposte',exact:true}).tap()
  assert.equal(await page.evaluate(()=>wild.key),'guard')
  const before=(await stats()).shots
  await page.tap('#cast')
  assert.ok((await stats()).shots>before,'Cast did not start a one-shot')

  // Invoke real effect entry points in a burst. No synthetic audio sources.
  await page.evaluate(()=>{
   const {world,visuals,p}=wild
   for(let i=0;i<120;i++){
    world.flash(p.x,p.y,p.z)
    world.foley.splash(p.x,p.z,.72,3)
    world.dust(p.x,p.y,p.z,.75)
    world.chime(1)
    visuals.burst('explosion',p,p,9)
    visuals.burst('bolt',p,p,6)
   }
  })
  const result=await stats()
  assert.equal(result.graphCount,1);assert.equal(result.loops,3)
  // Three ambient layers and at most eight effect slots, including a ridge echo.
  assert.ok(result.peakVoices>=8&&result.peakVoices<=11,'Unexpected voice count '+JSON.stringify(result))
  assert.deepEqual(errors,[])
  console.log(backend,{ambient,whirl,paused,muted,resumed,...result})
 }finally{await browser.close()}
}

const paths=process.argv.slice(2)
for(const gl of [false,true])if(!paths.length||paths.includes(gl?'gl':'gpu'))await check(gl)
