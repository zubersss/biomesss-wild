// Inspect the arcana without loading the game. Optional argument writes a
// contact sheet from the WebGPU render target.
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true,
  args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan']});
try{
  const page=await browser.newPage(),errors=[];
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
    if(!/^\/(visuals|three\.(core|webgpu|tsl))\.js$/.test(u.pathname))return route.abort();
    const path=fileURLToPath(new URL((u.pathname==='/visuals.js'?'../src':'../node_modules/three/build')+u.pathname,import.meta.url));
    return route.fulfill({path,contentType:'text/javascript'});
  });
  await page.goto('http://localhost/');
  for(const forceWebGL of [false,true]){
    const result=await page.evaluate(async forceWebGL=>{
      const T=await import('three/webgpu'),{createVisuals}=await import('/visuals.js');
      const r=new T.WebGPURenderer({forceWebGL});
      await r.init();
      const scene=new T.Scene(),camera=new T.OrthographicCamera(-20,20,20,-20,.1,200);
      camera.position.set(0,0,50);camera.lookAt(0,0,0);
      scene.background=new T.Color(0x253448);
      const v=createVisuals(T,scene);
      function add(n,type,r=3.3,color='#8ee3ff',dx=0,dy=0,oy=0,ox=0){
        const X=(n%4)*10-15+ox,Y=15-10*Math.floor(n/4)+oy;
        v.burst(type,{x:X+dx,y:Y+dy,z:0},{x:X,y:Y,z:0},r,color);
      }
      add(0,'sun',6,'#ff741c',-1,6,-4);
      add(1,'fireball',5,'#ff741c',-10,4,-1,3);
      add(2,'explosion',4,'#ff741c',0,0,-.9);
      add(3,'wave',3.45,'#ff741c',0,0,-1.8);
      add(4,'bolt',3,'#446dff',-1,9,-4.6);
      add(5,'lance',2,'#f33762',-8,-4,2,4);
      add(6,'shear',3.3,'#e8c55f');add(7,'guard');
      add(8,'heal',3.3,'#58ef9e',0,0,-1.6);
      add(9,'mist',4);add(10,'ice',4);add(11,'splash',4);
      add(12,'rift',3.4,'#8bf0ff',0,0,-1.6);
      const p={x:15,y:4,z:0,pitch:0,yaw:0};
      v.portals({x:-5,y:-15,z:0},{x:5,y:-15,z:0},false);
      v.step(.226,4,p);
      v.step(.033,4.226,p,{x:15,y:-15,z:0,mode:'gather',strength:1,radius:24});
      const w=768,rt=new T.RenderTarget(w,w);
      r.setRenderTarget(rt);r.render(scene,camera);
      const calls=r.info.render.drawCalls;
      const pixels=await r.readRenderTargetPixelsAsync(rt,0,0,w,w);
      const canvas=document.createElement('canvas');canvas.width=canvas.height=w;
      const ctx=canvas.getContext('2d'),img=ctx.createImageData(w,w),lit=Array(16).fill(0);
      for(let y=0;y<w;y++)for(let x=0;x<w;x++){
        const Y=forceWebGL?w-y-1:y;
        const src=(x+Y*w)*4,dst=(x+y*w)*4;
        for(let j=0;j<3;j++)img.data[dst+j]=255*Math.sqrt(pixels[src+j]/255);
        img.data[dst+3]=255;
        if(Math.max(pixels[src],pixels[src+1],pixels[src+2])>50)
          lit[Math.floor(y*4/w)*4+Math.floor(x*4/w)]++;
      }
      ctx.putImageData(img,0,0);
      const triangles=scene.children[0].geometry.drawRange.count/3;
      v.dispose();rt.dispose();r.dispose();
      return {lit,triangles,calls,png:forceWebGL?'':canvas.toDataURL().split(',')[1]};
    },forceWebGL);
    if(result.png&&process.argv[2])await writeFile(process.argv[2],Buffer.from(result.png,'base64'));
    delete result.png;console.log(forceWebGL?'WebGL2':'WebGPU',result);
    assert.deepEqual(errors,[]);
    assert.ok(result.lit.every(n=>n>10));
    assert.equal(result.calls,1);
  }
}finally{await browser.close();}
