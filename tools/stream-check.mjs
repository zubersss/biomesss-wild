// Local proof only. Two WebRTC peers, game canvas only and one whitelisted
// input. No external signaling, no remote desktop, no camera or microphone.
import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan']})
const p=await browser.newPage({viewport:{width:960,height:448},hasTouch:true})
p.on('pageerror',e=>console.log(e.message))
try{
 await mkdir('captures',{recursive:true})
 await p.route('**/*',r=>r.request().url().startsWith('http://localhost:8139/')?r.fulfill({path:'dist/index.html',contentType:'text/html'}):r.abort())
 await p.goto('http://localhost:8139/?demo=1&million=1')
 await p.waitForFunction(()=>window.wild?.frame>4,{},{timeout:45000})
 const res=await p.evaluate(async()=>{
  const g=wild
  const host=new RTCPeerConnection({iceServers:[]}),client=new RTCPeerConnection({iceServers:[]})
  const media=g.renderer.domElement.captureStream(30)
  const video=document.createElement('video')
  video.autoplay=video.muted=video.playsInline=true
  video.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:50;pointer-events:none'
  client.ontrack=e=>{video.srcObject=new MediaStream([e.track]);document.body.appendChild(video)}
  const track=media.getVideoTracks()[0]
  track.contentHint='detail'
  const sender=host.addTrack(track,media)
  const control=client.createDataChannel('spells')
  let returned=false,ackMs=-1,sentAt=0
  host.ondatachannel=e=>{e.channel.onmessage=event=>{
   if(event.data!=='sun')return
   g.cast('sun',.74)
   e.channel.send('ok')
  }}
  control.onmessage=e=>{if(e.data==='ok'){returned=true;ackMs=performance.now()-sentAt}}
  const wait=ms=>new Promise(r=>setTimeout(r,ms))
  async function until(check,description){
   const start=performance.now()
   while(!check()){
    if(performance.now()-start>13000)throw Error([description,host.connectionState,client.connectionState,control.readyState,media.getVideoTracks()[0].readyState,video.readyState,video.videoWidth,g.frame].join(' '))
    await wait(30)
   }
  }
  async function transfer(a,b,sdp){
   await a.setLocalDescription(sdp)
   await until(()=>a.iceGatheringState==='complete','ICE gathering timeout')
   await b.setRemoteDescription(a.localDescription)
  }
  await transfer(client,host,await (async()=>{client.addTransceiver('video',{direction:'recvonly'});return client.createOffer()})())
  await transfer(host,client,await host.createAnswer())
  const params=sender.getParameters()
  params.degradationPreference='maintain-resolution'
  params.encodings[0].maxBitrate=8_000_000
  params.encodings[0].maxFramerate=30
  await sender.setParameters(params)
  await until(()=>control.readyState==='open'&&video.videoWidth>0,'no video or control channel')
  await wait(3200)
  const stats=async()=>Array.from((await client.getStats()).values()).find(x=>x.type==='inbound-rtp'&&x.kind==='video')
  const first=await stats(),begin=performance.now()
  sentAt=begin;control.send('sun')
  await until(()=>returned&&g.rocks.count>0,'no acknowledged impact')
  await wait(5400)
  const end=await stats(),seconds=(performance.now()-begin)*.001
  const result={resolution:[video.videoWidth,video.videoHeight],frames:end.framesDecoded-first.framesDecoded,seconds,fps:(end.framesDecoded-first.framesDecoded)/seconds,bytes:end.bytesReceived-first.bytesReceived,fragments:g.rocks.count,ackMs}
  g.paused=true
  return result
 })
 console.log(res)
 assert(res.frames>2&&res.bytes>0&&res.fragments>0)
 await p.screenshot({path:'captures/received.png'})
}finally{await p.close();await browser.close()}
