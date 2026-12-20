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

test('The mantle stays matte and only the inset jewels glow on the shared skin',()=>{
  const hero=createHero(T,new T.Scene());
  const {finish,color,inlay}=hero.mesh.geometry.attributes;
  let fabric=0,brass=0,gems=0;
  assert.equal(finish.count,color.count);
  for(let i=0;i<color.count;i++){
    const roughness=finish.getX(i),metal=finish.getY(i);
    if(roughness>.8){fabric++;assert.equal(inlay.getX(i),0);}
    if(metal>.2){brass++;assert.equal(inlay.getX(i),0);}
    if(inlay.getX(i)>0)gems++;
    assert(Math.max(color.getX(i),color.getY(i),color.getZ(i))<.85);
  }
  assert(fabric>1000&&brass>200&&gems>0&&gems<color.count*.1);
  hero.dispose();
});

test('A local gust changes the drape without moving the player and wet cloth dries gradually',()=>{
  const hero=createHero(T,new T.Scene());
  const p={x:3,y:0,z:4,yaw:0,vx:0,vy:0,vz:0};
  const field={x:3,y:1,z:4,mode:'push',dx:1,dz:0,strength:1,radius:10};
  const hem=hero.mesh.skeleton.bones.find(b=>b.name==='hem');
  const silk=hero.mesh.skeleton.bones.find(b=>b.name==='silk');
  let t=0;
  function advance(count){
    while(count-->0)hero.step(1/30,t+=1/30,p,false,'#cc9944','',null,null,field);
  }
  advance(38);
  const drape=hem.rotation.z,tail=silk.rotation.z;
  field.dx=-1;
  advance(38);
  assert(drape-hem.rotation.z>.2&&tail-silk.rotation.z>.8);
  assert.deepEqual([p.x,p.y,p.z,p.vx,p.vy,p.vz],[3,0,4,0,0,0]);
  p.swimming=true;advance(48);
  const wet=hero.mesh.material.color.r;
  assert(wet<.8);
  p.swimming=false;advance(5);
  assert(hero.mesh.material.color.r>wet&&hero.mesh.material.color.r<.83);
  advance(600);assert(hero.mesh.material.color.r>.99);
  hero.dispose();
});

test('Feathers and scarf retain their phase through a speed change late in a session',()=>{
  const pose=offset=>{
    const hero=createHero(T,new T.Scene());
    const p={x:0,y:4,z:0,yaw:0,vx:0,vy:0,vz:0,flying:false};
    for(let i=0;i<36;i++){
      p.vz=-i;p.flying=i>5;
      hero.step(1/30,offset+i/30,p,false,'#cc9944');
    }
    const angles=hero.mesh.skeleton.bones.filter(b=>b.name==='silk'||b.name==='quill')
      .map(b=>b.rotation.z);
    hero.dispose();
    return angles;
  };
  assert.deepEqual(pose(0),pose(28800));
});
