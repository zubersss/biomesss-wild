import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createHero} from '../src/hero.js';

test('The traveller keeps one skin through walking, flight and spell poses',()=>{
  const scene=new T.Scene(),hero=createHero(T,scene),m=hero.mesh;
  assert.equal(scene.children.length,1);
  assert.ok(m.isSkinnedMesh&&m.geometry.index.count<3*5400);
  const skeleton=m.skeleton,weights=m.geometry.attributes.skinWeight;
  for(let i=0;i<weights.count;i++)assert.ok(Math.abs(weights.getX(i)+weights.getY(i)-1)<1e-6);
  const p={x:512,y:8,z:512,yaw:1.32,vx:4,vy:0,vz:0,flying:false};
  const pose=(flight,casting)=>{
    p.flying=flight;
    for(let i=0;i<32;i++)hero.step(1/30,i/30,p,casting,'#f78143');
    scene.updateMatrixWorld(true);skeleton.update();
    assert.ok(skeleton.boneMatrices.every(Number.isFinite));
    assert.equal(m.rotation.y,-p.yaw);
    return skeleton.boneMatrices.slice();
  };
  const walk=pose(false,false),fly=pose(true,false),cast=pose(true,true);
  assert.notDeepEqual(walk,fly);assert.notDeepEqual(fly,cast);
  assert.equal(m.skeleton,skeleton);
  hero.dispose();assert.equal(scene.children.length,0);
});

test('Boots settle on each slope, ice or raised floor and lock during stance',()=>{
  const scene=new T.Scene(),hero=createHero(T,scene);
  const boots=hero.mesh.skeleton.bones.filter(b=>b.name==='boot');
  assert.equal(boots.length,2);
  const p={x:50,y:8,z:100,yaw:0,vx:0,vy:0,vz:0},world={height:x=>8+.4*(x-50)};
  let time=0;
  function advance(n,strata){
    while(n-->0){
      p.z+=p.vz/30;
      hero.step(1/30,time+=1/30,p,false,'#ffe680','',world,strata);
    }
    scene.updateMatrixWorld(true);
    return boots.map(b=>b.getWorldPosition(new T.Vector3()));
  }
  for(const v of advance(20))assert.ok(Math.abs(v.y-world.height(v.x)-.103)<.002);
  world.height=()=>4;
  world.water={frozen:()=>true,level:()=>8};
  for(const v of advance(20))assert.ok(Math.abs(v.y-8.103)<.002);
  p.y=10;
  const strata={floor:()=>10};
  for(const v of advance(20,strata))assert.ok(Math.abs(v.y-10.103)<.002);
  p.vz=-4;
  let previous=advance(20,strata);
  const locks=[0,0],lift=[0,0];
  for(let i=0;i<75;i++){
    const now=advance(1,strata);
    now.forEach((v,j)=>{
      if(v.distanceTo(previous[j])<.001)locks[j]++;
      lift[j]=Math.max(lift[j],v.y-p.y);
    });
    previous=now;
  }
  assert.ok(locks.every(n=>n>10));
  assert.ok(lift.every(height=>height>.25));
  hero.dispose();
});

test('The feather fans unfold in flight and each nature spell has a distinct gesture',()=>{
  const poses=new Set(),p={x:0,y:3,z:0,yaw:0,vx:0,vy:0,vz:0};
  for(const id of ['aurora','spring','lanterns','reef','vine']){
    const scene=new T.Scene(),hero=createHero(T,scene),bones=hero.mesh.skeleton.bones;
    const wrists=bones.filter(b=>b.name==='glove'),tips=bones.filter(b=>b.name==='quill tip');
    assert.equal(tips.length,10);
    const span=()=>Math.max(...tips.map(b=>Math.abs(b.getWorldPosition(new T.Vector3()).x)));
    const closed=span();
    for(let i=0;i<32;i++)hero.step(1/30,i/30,p,true,'#0099dd',id);
    poses.add(wrists.map(b=>b.getWorldPosition(new T.Vector3()).y.toFixed(2)).join(','));
    for(let i=0;i<32;i++)hero.step(1/30,1+i/30,{...p,flying:true},false);
    assert.ok(span()>closed+.15);
    hero.dispose();
  }
  assert.equal(poses.size,5);
});

test('Above walking speed on ice the traveller glides with a wide, low stance',()=>{
  const scene=new T.Scene(),hero=createHero(T,scene);
  const p={x:0,y:8,z:50,yaw:0,vx:0,vy:0,vz:-6};
  const world={height:()=>5,water:{frozen:()=>true,level:()=>8}};
  const boots=hero.mesh.skeleton.bones.filter(b=>b.name==='boot');
  for(let i=0;i<65;i++){
    p.z-=.2;
    hero.step(1/30,i/30,p,false,'#dfa547','',world);
    if(i<50)continue;
    for(const b of boots){
      const ankle=b.getWorldPosition(new T.Vector3());
      assert.ok(Math.abs(ankle.x)>.19);
      assert.ok(ankle.y>8.09&&ankle.y<8.16);
    }
  }
  hero.dispose();
});
