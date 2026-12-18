import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import {createGrains} from '../src/grains.js';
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
  const after=await bank.census();
  assert.equal(after.live,8);
  assert.equal(after.submitted,8);
  bank.dispose();
});
test('Whirl imparts angular velocity to debris and the emitter wraps without losing positions',async()=>{
  const scene=new THREE.Scene(),bank=await fixture(scene,256);
  const field={...player,mode:'whirl',radius:12,strength:1};
  for(let i=0;i<200;i++)bank.step(1/30,i/30,player,field);
  const g=scene.children[0].geometry;
  const p=g.getAttribute('position'),v=g.getAttribute('grainMotion');
  let orbit=0;
  for(let i=0;i<p.count;i++){
    const moment=(p.getX(i)-512)*v.getZ(i)-(p.getZ(i)-512)*v.getX(i);
    if(moment< -8)orbit++;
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
