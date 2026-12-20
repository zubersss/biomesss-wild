import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { World } from '../src/world.js';

const advance=(world,frames,field)=>{for(let i=0;i<frames;i++)world.step(1/30,field);};

test('All four worlds have continuous grids, dry spawn, village clearings and a low lake',()=>{
  const seen=new Set();
  for(const biome of ['prairie','dunes','snow','jungle']){
    const w=new World(biome);
    assert.equal(w.heights.length,2049*1921);
    assert.ok(w.heights.every(Number.isFinite));
    assert.ok(w.height(512,512)>6&&w.height(512,512)<10);
    assert.ok(w.height(565,470)<0);
    assert.ok(w.clearAt(514,466)&&w.clearAt(476,455));
    assert.equal(w.clearAt(512,504),false);
    seen.add(w.height(504,110));
    const edge=w.height(106,112)+w.height(104,114)
    assert.ok(Math.abs(edge*.5-w.height(105,113))<1e-5)
    assert.ok(Math.abs(edge*.25+w.height(104,112)*.5-w.height(104.5,112.5))<1e-5)
    assert.ok(Math.abs(edge*.25+w.height(106,114)*.5-w.height(105.5,113.5))<1e-5)
    assert.equal(w.height(5000,5000),w.heights.at(-1));
  }
  assert.equal(seen.size,4);
});

test('Damage deforms terrain locally, undercuts foundations and round-trips through JSON',()=>{
  const w=new World('prairie');
  const h=w.height(514,466),other=w.height(504,424);
  w.damage(514,110,466,5,1);assert.equal(w.version,0);
  assert.ok(w.damage(514,h,466,10,1)>0);
  assert.ok(w.height(514,466)<h-3&&w.version===1);
  assert.equal(w.height(504,424),other);
  assert.equal(w.structures.buildings[0].top,0);
  advance(w,15);
  const saved=JSON.parse(JSON.stringify(w.save())),crater=w.height(514,466);
  const positions=w.structures.parts.map(p=>p.y);
  w.reset();
  assert.equal(w.height(514,466),h);assert.equal(w.structures.moving,0);
  assert.ok(w.restore(saved));
  assert.equal(w.height(514,466),crater);
  assert.deepEqual(w.structures.parts.map(p=>p.y),positions);
  advance(w,240);assert.equal(w.structures.moving,0);
  assert.equal(w.restore({...saved,biome:'snow'}),false);
});

test('A bonded tower crown holds its shape until impact, then breaks into resting solids',()=>{
  const w=new World('prairie'),tower=w.structures.buildings[0];
  const hit=w.hit({x:514,y:13,z:512},{x:0,y:0,z:-1});
  assert.ok(hit.distance>42&&hit.distance<44);
  assert.equal(w.hit({x:514,y:13,z:512},{x:0,y:0,z:-1},20),null);
  const released=w.slice(hit.x,hit.y,hit.z,6,-1,0);
  assert.ok(released>50&&released<tower.parts.length);
  assert.ok(tower.top>0&&tower.top<7);
  const crown=tower.parts.filter(p=>p.state);
  const a=crown[0],b=crown.at(-1);
  const separation=()=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  const distance=separation();
  advance(w,20);
  assert.ok(Math.abs(distance-separation())<1e-5&&a.angle>0);
  let impacts=0;
  for(let i=0;i<240;i++){
    w.step(1/30);if(w.structures.contactStrength>0)impacts++;
  }
  assert.equal(impacts,1);assert.equal(w.structures.moving,0);
  for(const p of crown){
    assert.ok(p.y>=w.height(p.x,p.z));
    assert.ok(Math.abs(Math.hypot(p.qx,p.qy,p.qz,p.qw)-1)<1e-5);
  }
  assert.ok(Math.abs(distance-separation())>.1);
  const near=crown[0];
  w.step(1/30,{mode:'gather',x:near.x,y:near.y+4,z:near.z,radius:7,strength:1});
  assert.ok(w.structures.moving>0);
});

test('A thrown bundle can graze masonry just outside the centre ray',()=>{
  const s=new World().structures,origin={x:517.5,y:13,z:512},dir={x:0,y:0,z:-1};
  assert.equal(s.hit(origin,dir,60),null);
  assert.equal(s.hit(origin,dir,30,.7),null);
  const hit=s.hit(origin,dir,60,.7);
  assert.ok(hit.distance>43&&hit.distance<46);
});

test('Three draws cover the village, including turning sails, loose timbers and reset',()=>{
  const w=new World('prairie'),scene=new THREE.Scene();
  w.attach(THREE,scene);
  const meshes=scene.children.slice();
  assert.equal(meshes.length,3);
  assert.ok(meshes.every(m=>m.isInstancedMesh&&m.instanceMatrix.array.every(Number.isFinite)));
  assert.equal(meshes.reduce((n,m)=>n+m.count,0),w.structures.parts.length);
  const tile=meshes[0].geometry.attributes.craftTile;
  assert.equal(tile.count,meshes[0].instanceMatrix.count);
  const coords=tile.array.slice(0,meshes[0].count*2);
  assert.ok(coords.every(c=>c>0&&c<1));
  assert.ok(new Set(coords).size>=6);
  const mill=w.structures.buildings[1],x=mill.blades[0].x;
  advance(w,12);assert.notEqual(mill.blades[0].x,x);
  const player={x:514,y:8.5,z:466};
  assert.ok(w.pushOut(player));assert.ok(Math.abs(player.x-514)>3);
  w.slice(476,mill.y+5,455,4);
  advance(w,35);
  assert.ok(w.structures.moving>0);
  assert.deepEqual(tile.array.slice(0,meshes[0].count*2),coords);
  w.reset();
  assert.ok(meshes.every((m,i)=>m===scene.children[i]&&m.instanceMatrix.array.every(Number.isFinite)));
  assert.equal(w.structures.buildings[1].blades[0].x,x);
});

test('Raise Keep reuses one slot, saves mid-fall and Revive restores it and the ground',()=>{
  const w=new World('prairie'),scene=new THREE.Scene();
  w.attach(THREE,scene);
  const stone=scene.children[0];
  stone.instanceMatrix.clearUpdateRanges();stone.instanceColor.clearUpdateRanges();
  const old=scene.children[0].count,roof=w.raise(520,506);
  assert.ok(w.clearAt(520,506));
  const limit=scene.children[0].count;
  assert.equal(limit,old+roof.parts.length);
  // A spinning sail commits a second matrix update before the GPU
  // receives the summoned keep. The tail must survive the second write.
  advance(w,1);
  for(const attr of [stone.instanceMatrix,stone.instanceColor]){
    assert.equal(attr.updateRanges.length,1);
    const {start,count}=attr.updateRanges[0];
    assert.ok(start<=old*attr.itemSize&&start+count>=limit*attr.itemSize);
  }
  w.raise(510,494);assert.equal(scene.children[0].count,limit);
  assert.equal(w.clearAt(520,506),false);
  const h=w.height(510,494);
  w.slice(510,h+5.2,494,4);
  advance(w,21);
  const snapshot=JSON.parse(JSON.stringify(w.save()));
  const first=w.structures.summon.parts.at(-1);
  advance(w,1);
  w.restore(snapshot);advance(w,1);
  const restored=w.structures.summon.parts.at(-1);
  assert.equal(first.y,restored.y);
  assert.equal(first.qw,restored.qw);
  w.damage(510,h,494,8,1);
  assert.ok(w.height(510,494)<h);
  assert.ok(w.repair(510,494,10)>0);
  assert.equal(w.height(510,494),h);
  assert.equal(w.structures.summon.baseCount,roof.parts.length);
  w.reset();assert.equal(scene.children[0].count,old);
  w.dispose();assert.equal(scene.children.length,0);
});
