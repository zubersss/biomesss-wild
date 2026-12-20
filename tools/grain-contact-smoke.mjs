// Run from the project root with: node tools/grain-contact-smoke.mjs
// Chrome loads the source modules through Playwright, without a dev server.
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'

const browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan'
]})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  await page.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(u.origin!=='http://localhost')return route.abort()
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:
      '<script type="importmap">{"imports":{"three/tsl":"/three.tsl.js","three/webgpu":"/three.webgpu.js"}}</script>'})
    if(!/^\/(grains|grain-settle|grain-water|watershed|three\.(core|webgpu|tsl))\.js$/.test(u.pathname))return route.abort()
    const base=u.pathname.startsWith('/three.')?'../node_modules/three/build':'../src'
    const path=fileURLToPath(new URL(base+u.pathname,import.meta.url))
    return route.fulfill({path,contentType:'text/javascript'})
  })
  await page.goto('http://localhost/')
  const readings=[]
  for(const forceWebGL of [false,true]){
    const result=await page.evaluate(async forceWebGL=>{
      const [T,{createGrains},{watershed}]=await Promise.all([
        import('three/webgpu'),import('/grains.js'),import('/watershed.js')
      ])
      const r=new T.WebGPURenderer({forceWebGL})
      await r.init()
      const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.1,150)
      const target=new T.RenderTarget(64,64)
      r.setRenderTarget(target)
      camera.position.set(64,10,85);camera.lookAt(64,0,64)
      const n=65,w={size:128,depth:128,cols:n,rows:n,biome:'prairie',version:1,
        heights:new Float32Array(n*n).fill(-4),height(){return this.heights[0]}}
      const water=w.water=watershed(w)
      const bank=await createGrains(T,r,scene,w,4096)
      const gpu=bank.stats.gpu
      if(gpu===forceWebGL)throw new Error('Requested grain backend unavailable')
      const {position,grainMotion}=scene.getObjectByName('Wild grains').geometry.attributes
      const p={x:64,y:4,z:64}
      let frame=0
      function step(count,field){
        for(let i=0;i<count;i++)bank.step(1/30,frame++/30,p,field)
      }
      // Reserve the same contiguous slots the production emitter uses.
      // Then prescribe test positions, velocities, lifetimes and tints
      // so GL's random stream and the GPU hash receive identical inputs.
      function seed(rows){
        bank.clear()
        bank.emit(64,4,64,'wood',rows.length,1)
        step(1)
        const positions=new Float32Array(rows.length*4),motion=new Float32Array(rows.length*4)
        for(const [i,[x,y,z,kind]] of rows.entries()){
          positions.set([x,y,z,18],i*4)
          motion.set([0,0,0,kind+.61],i*4)
        }
        for(const [attribute,data] of [[position,positions],[grainMotion,motion]]){
          if(gpu)r.backend.device.queue.writeBuffer(r.backend.get(attribute).buffer,0,data)
          else attribute.array.set(data)
        }
      }
      async function read(){
        // Upload fallback attributes and exercise the real rendering path.
        // Read the device buffers on both backends, never a stale CPU mirror.
        r.render(scene,camera)
        const a=new Float32Array(await r.getArrayBufferAsync(position))
        const v=new Float32Array(await r.getArrayBufferAsync(grainMotion))
        if(!a.length||!v.length||!a.every(Number.isFinite)||!v.every(Number.isFinite))
          throw new Error('Invalid grain readback')
        return {a,v}
      }
      try{
        // The reservoir has no wet pages. Index zero has a coarse sand
        // tint so it cannot be selected as suspended fine dust.
        seed([[61,-.3,64,0],[65,.32,64,10],[67,.19,64,3],[64,-1.2,66,6],[64,-.15,62,7]])
        step(60)
        const lake=await read()
        step(15,{mode:'gather',x:64,y:3,z:64,radius:13,strength:1})
        const pull=await read()
        let held=0
        for(let i=0;i<4;i++)if(pull.a[i*4+3]<0&&pull.a[i*4+1]>1)held++

        // Opposite impulses accelerate both chips outward. An oblique
        // impact also gives the pair positive net horizontal momentum.
        seed([[60,.045,64,10],[68,.045,64,10]])
        water.splash(64,64,12,1,12,0)
        step(8)
        const wave=await read()
        water.restore()
        water.freeze(64,64,8)
        seed([[64,.55,64,0],[80,.55,64,0]])
        step(40)
        const frozen=await read()
        water.thaw(64,64,8,2)
        step(30)
        const thawed=await read()

        // A 2 m deep pond on a 2 m high shelf crosses multiple packed
        // pages. The outer chip must still land on bare terrain.
        w.heights.fill(2);w.version++
        const pond=[]
        for(let j=26;j<=38;j++)for(let i=26;i<=38;i++)pond.push([j*n+i,2,0,0,0])
        water.restore(pond)
        seed([[64,4.25,64,10],[62,3.72,63,0],[90,4.25,64,10]])
        step(54)
        const inland=await read()
        // Follow the same 4096 grains down through the air shortcut into
        // the inland pond.  Index pairs straddle the 24 metre bounds.
        const rows=Array.from({length:4096},(_,i)=>[32+(i%64),4.3+(i%19)*.3,32+(i>>6),[0,10,3,6][i%4]])
        async function trace(cell){
          w.cell=cell;frame=0
          seed(rows)
          step(16)
          const high=await read()
          step(52)
          const low=await read()
          return [high.a,high.v,low.a,low.v]
        }
        const direct=await trace(undefined),bounded=await trace(2)
        for(let a=0;a<4;a++)if(!direct[a].every((x,i)=>x===bounded[a][i]))
          throw new Error('Air bounds changed a grain at readback '+a+' on '+(gpu?'WebGPU':'WebGL2'))
        return {gpu,chip:lake.a[5],leaf:lake.a[9],sandY:lake.a[1],sandVy:lake.v[1],
          ice:lake.a[13],iceVy:lake.v[13],spark:lake.a[19],held,left:wave.v[0],right:wave.v[4],
          frozen:frozen.a[1],outside:frozen.a[5],thawed:thawed.a[1],
          pond:inland.a[1],submerged:inland.a[5],dry:inland.a[9]}
      }finally{
        bank.dispose();target.dispose();r.dispose()
      }
    },forceWebGL)
    console.log(forceWebGL?'WebGL2':'WebGPU',result)
    readings.push(result)
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(readings.map(r=>r.gpu),[true,false])
  for(const result of readings){
    assert.ok(Math.abs(result.chip)<.12&&Math.abs(result.leaf)<.12,'Floating wood and leaf')
    assert.ok(result.sandY< -1.4&&Math.abs(result.sandVy+.76)<.07,'Sand terminal speed')
    assert.ok(result.ice>-.9&&result.iceVy>.15,'Submerged ice rises at least 30 cm in two seconds')
    assert.equal(result.spark,0,'Water extinguishes the spark')
    assert.equal(result.held,4,'Gather recaptures existing grains')
    assert.ok(result.left<-.1&&result.right>.1&&result.left+result.right>.12,'Splash carries momentum')
    assert.ok(Math.abs(result.frozen)<.12&&result.outside<-.45,'Only frozen water supports sand')
    assert.ok(result.thawed<-.45,'Thawed sand sinks')
    assert.ok(Math.abs(result.pond-4)<.12&&result.submerged<3&&result.submerged>2,'Pond has its own level')
    assert.ok(Math.abs(result.dry-2)<.12,'Dry land outside the pond')
  }
  // All initial states and material tints are prescribed. Allow 5 mm
  // (or 5 mm/s) for differences in shader arithmetic and packed water.
  const [gpu,gl]=readings
  for(const key of Object.keys(gpu))if(key!=='gpu'){
    assert.ok(Math.abs(gpu[key]-gl[key])<.005,'Backend disagreement in '+key)
  }
}finally{
  await browser.close()
}
