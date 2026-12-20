import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createHero} from '../src/hero.js';

test('The forest robe covers a human-scale figure in matte green with a recessed hood',t=>{
  const hero=createHero(T,new T.Scene());
  t.after(()=>hero.dispose());
  const {geometry,skeleton}=hero.mesh;
  const {position,skinIndex,color,finish}=geometry.attributes;
  const hood=new T.Box3(),shade=new T.Color(),p=new T.Vector3();
  let cloth=0,green=0,opening=0,peak=0;
  for(let i=0;i<position.count;i++){
    shade.fromBufferAttribute(color,i).convertLinearToSRGB();
    p.fromBufferAttribute(position,i);
    if(finish.getX(i)>.8){
      cloth++;
      if(shade.g>shade.r&&shade.g>shade.b&&shade.g<.4)green++;
    }
    peak=Math.max(peak,p.y);
    if(skeleton.bones[skinIndex.getX(i)].name==='hood'){
      hood.expandByPoint(p);
      if(Math.abs(p.x)<.05&&Math.abs(p.y-1.63)<.06&&p.z<0&&p.z>-.12&&shade.g<.12)opening++;
    }
  }
  assert(green>cloth*.9&&cloth>1000);
  assert(opening>0&&hood.min.z<-.17);
  assert(hood.max.y===peak&&peak>1.73&&peak<1.87);
  assert(hood.max.x-hood.min.x<.32);
});

test('Boost draws in the arms and flowing hem gradually, then releases the folds',t=>{
  const scene=new T.Scene(),hero=createHero(T,scene);
  t.after(()=>hero.dispose());
  const {mesh}=hero,{skeleton,geometry}=mesh;
  const {position,skinIndex}=geometry.attributes;
  const wrists=skeleton.bones.filter(b=>b.name==='glove'),rim=[];
  for(let i=0;i<position.count;i++){
    if(skeleton.bones[skinIndex.getX(i)].name==='silk'&&position.getY(i)<.12)rim.push(i);
  }
  assert(rim.length>=20);
  const p={x:0,y:14,z:0,vx:0,vy:0,vz:-54,yaw:0,pitch:-.0425,flying:true};
  // Match the follow camera after the glide smoke test's touch drag.
  const camera=new T.PerspectiveCamera(58,823/384,.13,2100);
  camera.rotation.x=p.pitch;
  camera.position.set(0,2.2-6.8*Math.sin(p.pitch),6.8*Math.cos(p.pitch));
  camera.updateMatrixWorld();
  const boots=skeleton.bones.filter(b=>b.name==='boot');
  const screenY=b=>b.getWorldPosition(new T.Vector3()).sub(mesh.position).project(camera).y;
  const samples=[];
  let previous;
  for(let i=0;i<120;i++){
    p.boost=i>=40&&i<80;
    hero.step(1/30,i/30,p,false);
    scene.updateMatrixWorld(true);
    const pose=rim.map(j=>mesh.getVertexPosition(j,new T.Vector3()));
    if(i>=40){
      const highest=Math.max(...pose.map(v=>v.clone().project(camera).y));
      assert(Math.min(...wrists.map(screenY))>highest,'hem folded up across the hands');
      assert(Math.abs(screenY(boots[0])-screenY(boots[1]))<.065,'exaggerated scissor kick');
      for(let j=0;j<rim.length;j++){
        assert(pose[j].distanceTo(previous[j])<.09,'edge jumped during a speed change');
        if(j&&rim[j]===rim[j-1]+1)assert(pose[j].distanceTo(pose[j-1])<.13,'fold stretched apart');
      }
    }
    previous=pose;
    if(i%40===39){
      const x=pose.map(v=>v.x);
      const hands=wrists.map(b=>b.getWorldPosition(new T.Vector3()));
      samples.push({hem:Math.max(...x)-Math.min(...x),arms:hands[0].distanceTo(hands[1])});
    }
  }
  for(const s of [samples[0],samples[2]]){
    assert(s.hem>samples[1].hem+.05);
    assert(s.arms>samples[1].arms+.16);
  }
});
