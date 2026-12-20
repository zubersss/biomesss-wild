import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createGuardian} from '../src/guardian.js';

function duel(biome='prairie',dt=1/30){
  const scene=new T.Scene(),blasts=[],events=[];
  const world={biome,height:()=>8,damage:(...args)=>blasts.push(args)};
  const boss=createGuardian(T,scene,world);
  const p={x:512,y:8,z:512,yaw:0,health:100};
  let age=0;
  function step(n,guard=false){
    while(n-->0){
      age+=dt;
      boss.step(dt,age,p,guard,(type,from,to,r,color)=>{
        assert.ok(Number.isFinite(from.x+from.y+from.z+to.x+to.y+to.z+r));
        assert.ok(/^#[0-9a-f]{6}$/i.test(color));
        events.push(type);
      });
      scene.updateMatrixWorld(true);
    }
  }
  return {scene,boss,p,step,blasts,events};
}

test('The four summoned guardians have independent silhouettes in one skin each',()=>{
  const names=new Set(),shapes=new Set();
  for(const place of ['prairie','dunes','snow','jungle']){
    const {scene,boss,p,step}=duel(place);
    step(15);
    assert.equal(boss.active,false);assert.equal(scene.children.length,0);
    assert.ok(boss.summon(p));
    assert.ok(boss.position.z<p.z&&boss.position.y>p.y);
    const mesh=scene.children[0];
    assert.ok(mesh.isSkinnedMesh);assert.equal(scene.children.length,3);
    assert.ok(mesh.geometry.index.count/3<4608);
    assert.ok(mesh.skeleton.bones.length>=25);
    const weights=mesh.geometry.attributes.skinWeight;
    for(let i=0;i<weights.count;i++)assert.ok(Math.abs(weights.getX(i)+weights.getY(i)-1)<1e-6);
    names.add(boss.name);shapes.add(mesh.geometry.attributes.position.count);
    step(5);mesh.skeleton.update();
    const first=mesh.skeleton.boneMatrices.slice();
    step(37);mesh.skeleton.update();
    assert.ok(mesh.skeleton.boneMatrices.every(Number.isFinite));
    assert.notDeepEqual(first,mesh.skeleton.boneMatrices);
    boss.summon(p);assert.equal(scene.children[0],mesh);
    boss.dispose();assert.equal(scene.children.length,0);
  }
  assert.equal(names.size,4);assert.equal(shapes.size,4);
});

test('Guardian flashes remain local to their marking channels between hits',()=>{
  for(const place of ['prairie','dunes','snow','jungle']){
    const {scene,boss,p,step}=duel(place);
    boss.summon(p);step(58);
    const mesh=scene.children[0],marks=mesh.geometry.attributes.radiance.array;
    const shine=marks.filter(n=>n>.5).length;
    assert(shine>0&&shine<marks.length*.2);
    assert(marks.filter(n=>n===0).length>marks.length*.5);
    assert(mesh.material.metalness<.2&&mesh.material.roughness>.36);
    boss.dispose();
  }
});

test('A locked target allows a sidestep, an unguarded hit damages once',()=>{
  for(const dodge of [false,true]){
    const {boss,p,step,blasts,events}=duel();
    boss.summon(p);step(52);
    assert.equal(boss.state,'warning');
    if(dodge)p.x+=8;
    step(42);assert.equal(boss.state,'shot');
    step(30);assert.equal(boss.state,'recover');
    assert.equal(blasts.length,1);assert.equal(blasts[0][0],512);
    assert.equal(p.health,dodge?100:84);
    assert.equal(events.filter(type=>type==='explosion').length,1);
  }
});

test('A guard returns the moving shot, preventing ground damage even with skipped frames',()=>{
  for(const dt of [1/30,.1]){
    const {boss,p,step,blasts,events}=duel('snow',dt);
    boss.summon(p);
    step(Math.ceil(4.7/dt),true);
    assert.equal(p.health,100);assert.equal(blasts.length,0);
    assert.equal(boss.hp,76);assert.ok(events.includes('lance'));
  }
});

test('Direct hits have a radius, defeat stops the pending attack and a fresh summon resets health',()=>{
  const {boss,p,scene,step,blasts}=duel();
  boss.summon(p);step(95);
  const {x,y,z}=boss.position;
  assert.equal(boss.hit(x+25,y,z,1,100),false);
  assert.equal(boss.hit(x,y,z,1,100),true);
  assert.equal(boss.hp,0);assert.equal(boss.active,false);
  assert.ok(scene.children.every(o=>!o.visible));
  step(90);assert.equal(blasts.length,0);
  boss.summon(p);assert.equal(boss.hp,100);
});

test('Summoning toward a corner preserves a safe initial distance and map bounds',()=>{
  const {boss,p,step}=duel('snow');
  Object.assign(p,{x:2,z:2,yaw:0});
  boss.summon(p);
  assert.ok(Math.hypot(boss.position.x-p.x,boss.position.z-p.z)>17);
  for(let i=0;i<120;i++){
    step(1);
    assert.ok(boss.position.x>=10&&boss.position.z>=10);
    assert.ok(boss.position.y>=13.6);
  }
  boss.dispose();
});
