import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createGrains,syncBed} from '../src/grains.js';
import {createSettling} from '../src/grain-settle.js';

const player=Object.freeze({x:512,y:4,z:512});
const world={height:()=>0,biome:'dunes'};
function fixture(scene,capacity=512){
  return createGrains(THREE,{backend:{}},scene,world,capacity);
}
test('CPU fallback respects the smaller physical pool and distinguishes submitted and moving',async()=>{
  const scene=new THREE.Scene();
  const bank=await fixture(scene,1000000);
  assert.equal(bank.stats.gpu,false);
  assert.equal(bank.stats.capacity,12288);
  assert.equal(bank.emit(512,1,512,'snow',1000000,4),12288);
  assert.equal(bank.emit(512,1,512,'sand',5,1),0);
  bank.step(1/30,0,player);
  const result=await bank.census();
  assert.equal(result.submitted,12288);
  assert.equal(result.live,12288);
  assert.equal(result.captured,0);
  bank.dispose();
  assert.equal(scene.children.length,0);
});
test('Gather draws local sand into a volume, peels on release and leaves a bounded residue',async()=>{
  const scene=new THREE.Scene(),bank=await fixture(scene);
  const field={...player,mode:'gather',radius:14,strength:1,dx:1,dy:0,dz:0};
  for(let i=0;i<90;i++)bank.step(1/30,i/30,player,field);
  const held=await bank.census();
  assert.equal(held.live,512);assert.equal(held.captured,512);
  const points=scene.children[0].geometry.getAttribute('position');
  let close=0,above=0,below=0;
  for(let i=0;i<points.count;i++){
    if(Math.hypot(points.getX(i)-512,points.getY(i)-4,points.getZ(i)-512)<2)close++;
    if(points.getY(i)>4.15)above++;
    if(points.getY(i)<3.85)below++;
  }
  assert.ok(close>375&&above>80&&below>80);
  field.mode='drift';field.strength=.5;
  bank.step(1/30,3,player,field);
  const half=await bank.census();
  assert.ok(half.captured>80&&half.captured<430);
  field.mode='throw';field.strength=0;
  bank.step(1/30,3.04,player,field);
  assert.equal((await bank.census()).captured,0);
  for(let i=0;i<935;i++)bank.step(1/30,3.1+i/30,player);
  const tail=await bank.census();
  assert.ok(tail.live>8&&tail.live<=128);
  assert.equal(tail.submitted,128);
  for(let i=935;i<1840;i++)bank.step(1/30,3.1+i/30,player);
  const after=await bank.census();
  assert.equal(after.live,8);
  assert.equal(after.submitted,8);
  bank.dispose();
});
test('Whirl matches the circulation of water and petals, even after the emitter wraps',async()=>{
  const scene=new THREE.Scene(),bank=await fixture(scene,256);
  const field={...player,mode:'whirl',radius:12,strength:1};
  for(let i=0;i<200;i++)bank.step(1/30,i/30,player,field);
  const g=scene.children[0].geometry;
  const p=g.getAttribute('position'),v=g.getAttribute('grainMotion');
  let orbit=0;
  for(let i=0;i<p.count;i++){
    const moment=(p.getX(i)-512)*v.getZ(i)-(p.getZ(i)-512)*v.getX(i);
    // Wet cells and detached petals follow (-dz, +dx) in the XZ plane.
    if(moment>8)orbit++;
  }
  assert.ok(orbit>140);
  assert.ok(bank.stats.emitted>bank.stats.capacity);
  assert.ok(p.array.every(Number.isFinite));
  assert.equal((await bank.census()).live,256);
  bank.dispose();
});
test('Ice freezes only water within reach, hail rebounds and crosswind carries fire',async()=>{
  const scene=new THREE.Scene(),bank=await fixture(scene);
  const field={...player,mode:'ice',radius:10,strength:1};
  bank.emit(512,.3,512,'water',32,0);
  bank.emit(560,.3,512,'water',32,0);
  bank.emit(512,5,512,'fire',32,0);
  const g=scene.children[0].geometry;
  const v=g.getAttribute('grainMotion');
  bank.step(1/30,0,player,field);
  assert.equal(Math.floor(v.getW(0)),6);
  assert.equal(Math.floor(v.getW(32)),5);
  field.mode='push';field.dx=1;
  for(let i=1;i<=5;i++)bank.step(1/30,i/30,player,field);
  assert.ok(v.getY(0)>0);
  assert.ok(v.getX(64)>20&&g.getAttribute('position').getW(64)>1);
  bank.dispose();
});
test('A charged throw travels with the swept collision centre at multiple frame rates',async()=>{
  for(const hz of [20,30,60]){
    const scene=new THREE.Scene(),bank=await fixture(scene,4096);
    const f={mode:'gather',x:512,y:7,z:512,strength:1,radius:12,dx:1,dy:0,dz:0};
    for(let i=0;i<3*hz;i++)bank.step(1/hz,i/hz,player,f);
    f.mode='throw';
    for(let i=0;i<hz*.5;i++){
      f.x+=55/hz;bank.step(1/hz,3+i/hz,player,f);
    }
    const points=scene.children[0].geometry.attributes.position;
    let held=0,mean=0;
    for(let i=0;i<points.count;i++)if(points.getW(i)<0){
      held++;mean+=points.getX(i);
    }
    assert.ok(held>4000);
    assert.ok(Math.abs(f.x-mean/held)<.1,'mass and contact centre align at '+hz+' Hz');
    bank.dispose();
  }
});

test('Repeated bursts on a saturated hold preserve the original material through launch and recapture',async()=>{
  const scene=new THREE.Scene(),bank=await fixture(scene,4096);
  const f={...player,mode:'gather',radius:12,strength:1,dx:0,dy:0,dz:-1};
  bank.emit(512,5,512,'wood',4096,1);
  const v=scene.children[0].geometry.attributes.grainMotion;
  function timber(){
    let n=0;
    for(let i=0;i<v.count;i++)if(Math.floor(v.getW(i))===10)n++;
    return n;
  }
  for(let i=0;i<90;i++)bank.step(1/30,i/30,player,f);
  assert.equal(timber(),3584);
  f.mode='throw';
  for(let i=0;i<20;i++){
    bank.emit(480,8,500,'fire',1200,1);
    f.z--;bank.step(1/30,3+i/30,player,f);
  }
  assert.equal((await bank.census()).captured,3584);
  f.mode='drift';f.strength=0;
  for(let i=0;i<6;i++)bank.step(1/30,4+i/30,player,f);
  assert.equal((await bank.census()).captured,0);
  f.mode='gather';f.strength=1;
  for(let i=0;i<45;i++)bank.step(1/30,5+i/30,player,f);
  assert.equal(timber(),3584);
  assert.ok((await bank.census()).captured>=3584);
  bank.clear();
  bank.emit(512,5,512,'ash',4096,1);
  bank.step(1/30,7,player,f);
  assert.equal(timber(),0,'a reset invalidates all previous slots');
  bank.dispose();
});

test('Dry grains settle at rest and slide on steep slopes where the snow still holds',async()=>{
  async function slide(slope,kind,hz){
    const scene=new THREE.Scene(),world={height:x=>100+(x-512)*slope,biome:'dunes'};
    const bank=await createGrains(THREE,{},scene,world,256);
    const {position:p,grainMotion:v}=scene.children[0].geometry.attributes;
    bank.emit(512,100,512,kind,256,0);
    bank.step(.02,0,player);
    p.setXYZW(180,512,100.036,512,25);v.setXYZW(180,0,0,0,kind==='snow'?1.5:.5);
    for(let i=0;i<hz*2;i++)bank.step(1/hz,i/hz,player);
    const x=p.getX(180);
    assert.ok(Math.abs(p.getY(180)-world.height(x)-.036)<.002);
    bank.dispose();return 512-x;
  }
  for(const rate of [20,30,60]){
    assert.ok(Math.abs(await slide(.12,'sand',rate))<.002);
    assert.ok(Math.abs(await slide(.71,'snow',rate))<.002);
    const travel=await slide(.71,'sand',rate);
    assert.ok(travel>1.4&&travel<2.35);
    assert.ok(await slide(.97,'snow',rate)>.02);
  }
});

test('Free high-speed debris cannot tunnel over a narrow crest between frames',async()=>{
  const scene=new THREE.Scene(),world={biome:'prairie',height:x=>Math.max(0,5-3*Math.abs(x-512))};
  const bank=await createGrains(THREE,{},scene,world,16);
  bank.emit(510,1,512,'wood',16,0);
  bank.step(.02,0,player);
  const {position:p,grainMotion:v}=scene.children[0].geometry.attributes;
  p.setXYZW(1,510,1,512,20);v.setXYZW(1,80,0,0,10.5);
  bank.step(.05,.07,player);
  assert.ok(p.getX(1)<512.1&&p.getY(1)>=world.height(p.getX(1)));
  bank.dispose();
});

test('Local edits transfer only the changed row spans. Reset or skipped revisions refresh the full grid',()=>{
  const h=new Float32Array(40),sent=[];
  const q={writeBuffer:(_,offset,data,start=0,n=data.length)=>sent.push([offset,start,n])};
  const terrainRows={low:[2,5,0,6],high:[7,2,4,6],first:0,last:3,revision:5,version:6};
  const world={heights:h,terrainRows,version:6,cols:10,rebuild:2};
  assert.equal(syncBed(q,null,world,5,2),48);
  assert.deepEqual(sent,[[8,2,6],[80,20,5],[144,36,1]]);
  assert.equal(syncBed(q,null,world,6,2),0);
  assert.equal(syncBed(q,null,world,4,2),h.byteLength);
  assert.equal(syncBed(q,null,world,5,1),h.byteLength);
  assert.deepEqual(sent.slice(3),[[0,0,40],[0,0,40]]);
});

test('Terminal speed depends on material and free wind stays independent from aim',async()=>{
  const scene=new THREE.Scene(),bank=await fixture(scene,2048);
  const g=scene.children[0].geometry,v=g.getAttribute('grainMotion'),p=g.getAttribute('position');
  bank.emit(512,22,512,'snow',768,0);
  bank.emit(512,22,512,'sand',128,0);
  bank.emit(512,22,512,'petal',128,0);
  bank.emit(512,22,512,'wood',128,0);
  for(let i=0;i<30;i++)bank.step(1/30,i/30,player,{mode:'idle',dx:-1,dz:-1});
  assert.ok(p.getY(810)<p.getY(1060)&&p.getY(1060)<p.getY(932));
  assert.ok(p.getY(810)<p.getY(700));
  const wind=v.getX(810);
  bank.step(1/30,1,player,{mode:'idle',dx:1,dz:1});
  assert.ok(v.getX(810)>wind&&v.getX(810)-wind<.03);
  const f={mode:'fire',x:512,y:19,z:512,radius:10,strength:1};
  bank.step(1/30,1.03,player,f);
  assert.equal(Math.floor(v.getW(1060)),8);
  assert.equal(Math.floor(v.getW(810)),0);
  assert.equal(Math.floor(v.getW(932)),8);
  bank.dispose();
});
function plain(biome){
  const base=new Float32Array(513**2).fill(8),heights=base.slice();
  return {biome,base,heights,version:0,height:(x,z)=>heights[Math.round(z/2)*513+Math.round(x/2)]};
}
test('A landing debits its origin exactly once, never below the loose layer or under buildings',()=>{
  const world=plain('dunes'),stats={movedM3:0};
  const s=createSettling(world,1000000,stats);
  const a=256*513+256,b=a+30,records=new Uint32Array(s.slots*4);
  assert.ok(s.slots<=512);
  records.set([a,b,77,512]);
  world.clearAt=(x,z)=>x===512&&z===512;
  assert.equal(s.commit(records),0);
  world.clearAt=()=>false;
  records[2]++;
  assert.equal(s.commit(records),512);
  assert.equal(s.commit(records),0);
  assert.equal(stats.movedM3,.5);
  for(let n=0;n<64;n++){records[2]++;s.commit(records);}
  assert.ok(world.heights[a]>=5.6);
  assert.equal(world.heights.reduce((sum,h)=>sum+h-8,0),0);
  assert.equal(world.version,Math.ceil(stats.movedM3/.5));
  assert.equal(createSettling(plain('prairie'),1000000,{}),null);
  assert.equal(createSettling(plain('jungle'),1000000,{}),null);
});
for(const biome of ['dunes','snow'])test(biome+' terrain follows real landings, including after ring wrap',async()=>{
  const scene=new THREE.Scene(),w=plain(biome),g=await createGrains(THREE,{},scene,w,3072);
  const f={x:512,y:12,z:512,radius:12,dx:1,dy:0,dz:0,mode:'gather',strength:1};
  for(let i=0;i<75;i++)g.step(1/30,i/30,player,f);
  assert.equal(w.version,0);
  assert.ok(g.stats.emitted>g.stats.capacity);
  f.mode='throw';
  for(let i=0;i<23;i++){f.x+=.75;g.step(1/30,2.5+i/30,player,f);}
  f.strength=0;g.step(1/30,3.3,player,f);
  for(let i=0;i<200;i++)g.step(1/30,3.4+i/30,player);
  assert.ok(g.stats.movedM3>1);
  let taken=0,piled=0;
  for(let j=0;j<w.heights.length;j++){
    const d=w.heights[j]-8;
    if(d<0)taken-=d;
    if(d>0)piled+=d;
  }
  assert.ok(taken>0);
  assert.equal(taken,piled);
  assert.equal(taken*4,g.stats.movedM3);
  const before=w.version;
  for(let i=0;i<50;i++)g.step(1/30,10+i/30,player);
  assert.equal(w.version,before);
  g.clear();
  assert.equal((await g.census()).live,0);
  g.emit(512,11,512,biome==='snow'?'snow':'sand',3072,7);
  for(let i=0;i<150;i++)g.step(1/30,12+i/30,player);
  assert.equal(w.version,before);
  g.dispose();
});
