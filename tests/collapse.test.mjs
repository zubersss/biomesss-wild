import test from 'node:test';
import assert from 'node:assert/strict';
import {Structures,lookouts} from '../src/structures.js';
import {watershed} from '../src/watershed.js';
import * as T from 'three/webgpu';
import {World} from '../src/world.js';
import {createStrata} from '../src/strata.js';

function village(){
  const w={base:{},cols:513,rows:513,depth:1024,size:1024,version:0,
    height:()=>8,water:{level:()=>0,frozen:()=>false}};
  for(const b of lookouts)w.base[b.x/2+b.z/2*w.cols]=4;
  const s=w.structures=new Structures(w),house=s.buildings[2],foot=house.feet[0];
  const x=foot.x,z=foot.z,front=house.halfZ-.26;
  w.projectile=(p,dt)=>s.projectile(p,dt);
  const outputs=[];
  w.debrisParticles=(...v)=>outputs.push(v);
  function ticks(frames){
    for(let i=0;i<frames;i++){
      s.step(1/30);
      assert.ok(s.sweeps<=24);
    }
  }
  function excavate(){
    w.height=(a,b)=>Math.abs((a-x)*house.s+(b-z)*house.c)<.45?2:8;
    w.version++;
  }
  return {w,s,house,foot,front,outputs,ticks,excavate,blocked:()=>s.pushOut({x,z,y:house.y+.16},.35)};
}

test('Bore can pass through real prairie foundations, and a breach lets the sill drop into the tunnel',()=>{
  const w=new World('prairie'),a=w.strata=createStrata(T,new T.Scene(),w);
  const house=w.structures.buildings[2],base=house.baseCount,foot=house.feet[0];
  const {x,z}=foot;
  assert.ok(w.clearAt(x,z));
  assert.ok(a.bore({x:house.x-10,y:2.5,z:house.z},{x:1,y:0,z:0},19));
  assert.ok(w.height(x,z)<1&&a.floor(x,z,house.y)>8);
  w.step(1/30);
  assert.equal(house.baseCount,base);
  assert.ok(a.blast(x,house.y,z,3.8)>0);
  w.step(1/30);
  assert.equal(house.baseCount,base-1);
  for(let i=0;i<24;i++)w.step(1/30);
  assert.ok(house.baseCount<base-10&&house.baseCount>base/2);
  assert.ok(foot.y<house.y-1);
});

test('An intact passage supports a cottage. Breaking its roof drops the footing, then opens the wall',()=>{
  const {w,s,house,foot,outputs,ticks,excavate,blocked}=village(),base=house.baseCount;
  let covered=true;
  w.strata={floor:(x,z)=>covered?8:w.height(x,z),ceiling:()=>Infinity};
  assert.ok(blocked());
  excavate();ticks(8);
  assert.equal(house.baseCount,base);
  covered=false;w.version++;ticks(1);
  assert.equal(house.baseCount,base-1);
  assert.ok(foot.vy<0&&blocked());
  const snapshot=JSON.parse(JSON.stringify(s.save()));
  ticks(8);
  assert.ok(house.baseCount<base-8&&house.baseCount>base/2);
  assert.equal(blocked(),false);
  const replay=village();
  replay.excavate();replay.s.restore(snapshot);replay.ticks(8);
  assert.equal(replay.house.baseCount,house.baseCount);
  assert.equal(replay.blocked(),false);
  assert.deepEqual(replay.house.parts.map(p=>p.y),house.parts.map(p=>p.y));
  ticks(160);
  assert.equal(s.moving,0);
  assert.ok(outputs.length>0&&outputs.length<14);
  assert.ok(outputs.some(item=>item[3]==='wood'));
  w.height=()=>8;w.version++;
  s.repair(house.x,house.z,6);ticks(4);
  assert.ok(blocked());assert.equal(house.baseCount,base);
});

test('An isolated notch can be bridged, but losing both long sills drops the roof without an upward impulse',()=>{
  const {w,house,foot,front,ticks}=village(),base=house.baseCount;
  w.height=(x,z)=>Math.hypot(x-foot.x,z-foot.z)<.51?1:8;w.version++;
  ticks(10);
  assert.equal(house.baseCount,base);
  w.height=(x,z)=>Math.abs((x-house.x)*house.s+(z-house.z)*house.c)>.93*front?1:8;
  w.version++;ticks(1);
  assert.equal(house.baseCount,0);
  assert.ok(house.fall?.vy<0);
  ticks(160);
  assert.equal(house.fall,null);
  assert.ok(house.parts.every(p=>p.y>=w.height(p.x,p.z)));
});

test('A severed tower can strike the neighbouring cottage without a second spell',()=>{
  const {s,house,ticks}=village(),base=house.baseCount;
  const tower=s.raise(house.x,house.z+12,8);
  s.slice(tower.x,tower.y+4.15,tower.z,1,0,-1);
  assert.equal(house.baseCount,base);
  assert.ok(tower.fall&&!house.fall);
  ticks(230);
  assert.ok(s.strikes>0);
  assert.ok(house.baseCount<base);
  assert.equal(s.moving,0);
});

test('The strongest water entry transports volume forward with one ring and one spray',()=>{
  const {w,s,ticks,outputs}=village();
  const waves=[];w.ripple=(...v)=>waves.push(v);
  w.heights=new Float32Array(w.cols*w.rows).fill(8);
  const h=w.water=watershed(w);
  const total=h.rain(100,100,2,2);
  for(let i=0;i<80;i++){
    const body={x:100,y:9.95,z:100,vx:18,vy:i===43?-15:-5,vz:0,radius:.63,mass:4,spin:0};
    s.submerge(body,10.1,1/30);
  }
  ticks(1);
  assert.equal(waves.length,1);assert.equal(outputs.length,1);assert.equal(outputs[0][3],'water');
  assert.ok(waves[0][2]>.64);
  assert.ok(h.level(102,100)>h.level(98,100));
  const pooled=Array.from(h.wet.values()).reduce((sum,a)=>sum+4*a.depth,0);
  assert.ok(Math.abs(total-pooled)<1e-7);
});
