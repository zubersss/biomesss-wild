// Exercise the actual point material and the independent census kernel.
// Uses Playwright route interception, with no web server or external assets.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true,
  args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan']});
try{
  const page=await browser.newPage();
  const errors=[];
  page.on('console',e=>{
    if(['error','warning'].includes(e.type()))console.log(e.text());
    if(e.type()==='error')errors.push(e.text());
  });
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.hostname!=='localhost')return route.abort();
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:
      '<script type="importmap">{"imports":{"three/tsl":"/three.tsl.js","three/webgpu":"/three.webgpu.js"}}</script>'});
    if(!/^\/(grains|grain-settle|grain-water|three\.(core|webgpu|tsl))\.js$/.test(u.pathname))return route.abort();
    const path=fileURLToPath(new URL((u.pathname.startsWith('/grain')?'../src':'../node_modules/three/build')+u.pathname,import.meta.url));
    return route.fulfill({path,contentType:'text/javascript'});
  });
  await page.goto('http://localhost/');
  for(const forceWebGL of [false,true]){
    const value=await page.evaluate(async forceWebGL=>{
      const THREE=await import('three/webgpu'),{createGrains}=await import('/grains.js');
      const r=new THREE.WebGPURenderer({forceWebGL});
      await r.init();
      const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(50,1,.1,200);
      camera.position.set(512,12,537);camera.lookAt(512,5,512);
      const w={version:1,heights:new Float32Array(513**2),height:()=>0,biome:'dunes'};
      const g=await createGrains(THREE,r,scene,w,1000000);
      const p={x:512,y:5,z:512};
      const f={...p,mode:'gather',dx:1,dy:0,dz:0,strength:1,radius:20};
      g.emit(512,4,512,'sand',1000000,8);
      g.step(1/30,0,p,f);
      const rt=new THREE.RenderTarget(256,256);
      r.setRenderTarget(rt);
      r.render(scene,camera);
      const img=await r.readRenderTargetPixelsAsync(rt,0,0,256,256);
      let lit=0;for(let i=0;i<img.length;i+=4)if(img[i]>30)lit++;
      let chips=0;
      if(g.stats.gpu){
        scene.getObjectByName('Wild grains').visible=false;
        r.render(scene,camera);
        const flakes=await r.readRenderTargetPixelsAsync(rt,0,0,256,256);
        for(let i=0;i<flakes.length;i+=4)if(flakes[i]>30)chips++;
      }
      const start=await g.census();
      f.mode='throw';f.strength=0;
      g.step(1/30,.033,p,f);
      const end=await g.census();
      g.dispose();rt.dispose();
      w.base=new Float32Array(513**2).fill(8);w.heights=w.base.slice();
      w.height=(x,z)=>w.heights[Math.round(z/2)*513+Math.round(x/2)];
      const bank=await createGrains(THREE,r,scene,w,4096);
      f.mode='gather';f.strength=1;f.y=12;f.radius=13;
      for(let i=0;i<228;i++){
        if(i===55)f.mode='throw';
        if(i>=55&&i<75)f.x+=.85;
        if(i===75)f.strength=0;
        bank.step(1/30,i/30,p,i<76?f:null);
        if(i%12===0)await bank.census();
      }
      const settled=await bank.census(),delta=w.heights.reduce((s,h)=>s+h-8,0);
      const peak=w.heights.reduce((s,h)=>Math.max(s,h),8);
      bank.clear();
      const cleared=await bank.census();
      bank.dispose();
      // Identical streams, including a block behind the camera, one to
      // the side, an expired block, and visible grains near the lamp.
      const target=new THREE.RenderTarget(448,256);
      r.setRenderTarget(target);
      camera.aspect=448/256;camera.updateProjectionMatrix();
      const baseline=[],mismatches=[];
      const draws=[];
      for(const enabled of [false,true]){
        scene.userData.grainCull=enabled;
        const original=Math.random;
        let seed=359;
        Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
        const test=await createGrains(THREE,r,scene,w,1000000);
        Math.random=original;seed=359;
        const q=test.stats.capacity/4;
        const render=async i=>{
          r.render(scene,camera);
          const data=await r.readRenderTargetPixelsAsync(target,0,0,448,256);
          if(!enabled){baseline[i]=data;return;}
          let count=0;
          for(let j=0;j<data.length;j++)if(data[j]!==baseline[i][j])count++;
          mismatches.push(count);
        };
        scene.userData.orb=null;
        test.emit(512,12,512,'sand',q,5);
        test.emit(512,12,600,'leaf',q,2);
        test.emit(770,12,511,'wood',q,2);
        test.emit(512,10,513,'fire',q,4);
        for(let step=0;step<74;step++)test.step(1/30,step/30,p,null);
        await render(0);
        if(test.stats.gpu){
          const timer=[];
          for(let j=0;j<7;j++){
            const t=performance.now();
            for(let k=0;k<8;k++)r.render(scene,camera);
            await r.backend.device.queue.onSubmittedWorkDone();
            timer.push((performance.now()-t)/8);
          }
          draws.push(timer.sort((a,b)=>a-b)[3]);
          scene.getObjectByName('Wild grains').visible=false;
          await render(1);
        }
        scene.userData.orb={position:new THREE.Vector3(510,12,511),intensity:38,color:new THREE.Color(0xf8c069)};
        for(let j=0;j<6;j++)test.step(1/30,3+j/30,p,f);
        await render(2);
        test.dispose();
      }
      target.dispose();r.dispose();
      return {start,end,lit,chips,moved:settled.movedM3,peak,delta,cleared:cleared.live,mismatches,draws};
    },forceWebGL);
    console.log(value);
    const cap=forceWebGL?12288:1000000;
    assert.equal(value.start.gpu,!forceWebGL);
    assert.equal(value.start.live,cap);
    assert.equal(value.start.captured,cap);
    assert.ok(value.start.moving>cap*.99);
    assert.ok(value.lit>25);
    if(!forceWebGL)assert.ok(value.chips>10);
    assert.equal(value.end.captured,0);
    assert.equal(value.end.live,cap);
    assert.equal(value.end.moving,cap);
    assert.ok(value.moved>1&&value.peak>8);
    assert.equal(value.delta,0);
    assert.equal(value.cleared,0);
    assert.ok(value.mismatches.every(n=>n===0),'Particle images diverged');
    assert.deepEqual(errors,[]);
  }
}finally{await browser.close();}
