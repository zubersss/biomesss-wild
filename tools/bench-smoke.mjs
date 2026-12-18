// Synthetic timing verifies navigation, result retention and the report UI.
// These frames are a clock fixture, never a device performance measurement.
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  for(const million of [false,true]){
    const page=await browser.newPage({viewport:million?{width:320,height:640}:{width:749,height:298}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.hostname!=='localhost')return route.abort();
      if(u.pathname==='/bench.js')return route.fulfill({contentType:'text/javascript',
        path:fileURLToPath(new URL('../src/bench.js',import.meta.url))});
      if(u.pathname!=='/')return route.abort();
      return route.fulfill({contentType:'text/html',body:`<!doctype html><body><script type="module">
        import {runBench} from '/bench.js';
        const query=new URLSearchParams(location.search);
        const g={frame:0,p:{},renderer:{domElement:{width:800,height:360}},
          world:{biome:query.get('place'),height:()=>3},
          cast(key){
            if(key==='sun'&&this.p.yaw!==.78)throw Error('Sunfall aimed at tower');
            if(key==='shear'&&(this.p.yaw!==0||this.p.pitch!==.105))throw Error('Sever missed tower');
          },release(){},
          grains:{stats:{gpu:true,capacity:1000000},
            emit(){sessionStorage.emits=Number(sessionStorage.emits||0)+1;},
            async census(){return {live:111,moving:103,captured:94,submitted:140};}}};
        let frame=0,now=100;
        window.requestAnimationFrame=fn=>queueMicrotask(()=>{
          now+=1000/60;
          if(++frame%2===0)g.frame++;
          if(frame===1032)now+=50;
          if(frame<10000)fn(now);
        });
        runBench(g);
      </script>`});
    });
    await page.goto('http://localhost/?bench=all&place=snow'+(million?'&million=1':''),{waitUntil:'commit'});
    const report=page.getByRole('textbox');
    await report.waitFor({timeout:12000});
    const text=await report.inputValue();
    assert.match(text,/Prairie .+800×360/);
    assert.match(text,/Dunes .+800×360/);
    assert.equal(text.match(/Overall · 29\.9\d fps · p95 33\.3 ms · 1 hitches/g)?.length,2);
    assert.equal(text.match(/111\/103\/94\/140/g)?.length,18);
    assert.equal(await page.evaluate(()=>Number(sessionStorage.emits||0)),million?2:0);
    assert.match(await page.getByRole('link').getAttribute('href'),/\?place=snow/);
    const rect=await page.getByRole('button').boundingBox();
    assert.ok(rect.y+rect.height<=page.viewportSize().height);
    assert.deepEqual(errors,[]);
    console.log('Prairie + dunes navigation, result retention and mobile layout passed, million',million);
    await page.close();
  }
}finally{await browser.close();}
