import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createHero} from '../src/hero.js';

test('The traveller keeps one skin through walking, flight and spell poses',()=>{
  const scene=new T.Scene(),hero=createHero(T,scene),m=hero.mesh;
  assert.equal(scene.children.length,1);
  assert.ok(m.isSkinnedMesh&&m.geometry.index.count<3*4000);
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
