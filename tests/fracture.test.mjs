import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import { World } from '../src/world.js';
import { createFracture } from '../src/fracture.js';

function setup(){
  const world=new World(),scene=new T.Scene(),rocks=createFracture(T,scene,world);
  const dust=[];
  world.dust=(x,y,z,k)=>dust.push([x,y,z,k]);
  function advance(n,f){
    for(let i=0;i<n;i++){
      world.step(1/30,f);
      rocks.step(1/30,f);
      assert.ok(world.structures.sweeps<=24);
    }
  }
  return {world,scene,rocks,dust,advance};
}

test('Air bursts leave rock alone. A hillside fracture samples the old surface, settles and lands with dust',()=>{
  const {world,scene,rocks,dust,advance}=setup();
  const x=513,z=140,y=world.height(x,z);
  assert.equal(rocks.blast(x,y+30,z,15,1),0);
  assert.ok(rocks.blast(x,y,z,15,1)>18);
  const mesh=scene.children[0],m=new T.Matrix4();
  assert.equal(scene.children.length,1);
  assert.equal(mesh.count,rocks.count);
  const base=new T.Vector3(),up=new T.Vector3();
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,m);base.setFromMatrixPosition(m);up.setFromMatrixColumn(m,1);
    assert.ok(Math.abs(base.y+up.y-world.height(base.x,base.z))<.001);
  }
  world.damage(x,y,z,15,1);dust.length=0;
  advance(300);
  assert.ok(dust.length>0&&dust.length<80);
  assert.ok(dust.every(r=>r.every(Number.isFinite)&&r[3]<=1));
  assert.equal(rocks.moving,0);
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
  const revision=mesh.instanceMatrix.version;
  advance(5);
  assert.equal(mesh.instanceMatrix.version,revision);
});

test('Regathered terrain projectiles damage real structural supports without recursively deforming terrain',()=>{
  const {world,rocks,advance}=setup();
  const y=world.height(514,493);
  rocks.blast(514,y,493,11,1);world.damage(514,y,493,11,1);
  const revision=world.version,tower=world.structures.buildings[0],fixed=tower.baseCount;
  advance(210);
  assert.equal(rocks.moving,0);
  const field={mode:'gather',x:514,y:y+4,z:493,radius:23,strength:1};
  advance(32,field);
  assert.ok(rocks.captured>10);
  const snapshot=JSON.parse(JSON.stringify(rocks.save()));
  const n=rocks.captured;
  rocks.restore(null);assert.equal(rocks.count,0);
  rocks.restore(snapshot);assert.equal(rocks.captured,n);
  Object.assign(field,{mode:'throw',dx:0,dy:0,dz:-1});
  advance(36,field);
  assert.equal(rocks.captured,0);
  assert.ok(world.structures.strikes>0);
  assert.ok(tower.baseCount<fixed);
  assert.equal(world.version,revision);
});

test('The fixed rock budget never overwrites an active bundle and repeated saves contain finite values',()=>{
  const {world,rocks,advance}=setup(),h=world.height(512,512);
  for(let i=0;i<18;i++)rocks.blast(512,h,512,18,1);
  assert.equal(rocks.count,192);
  advance(2,{mode:'gather',x:512,y:h+5,z:512,radius:26,strength:1});
  assert.equal(rocks.captured,192);
  assert.equal(rocks.blast(512,h,512,30,1),0);
  assert.ok(rocks.save().rows.every(row=>row.every(Number.isFinite)));
  advance(2,{mode:'drift',dx:0,dy:0,dz:-1,strength:1,radius:26});
  assert.equal(rocks.captured,0);
  assert.equal(world.structures.strikes,0);
  rocks.dispose();
});

test('Tower debris stays bound to a moving Gather and a held Throw only launches it once',()=>{
  const {world,advance}=setup();
  const a=world.structures,b=a.buildings[0],n=b.baseCount;
  world.raise(514,498);
  world.slice(514,world.height(514,498)+4.16,498,5,-1,0);
  advance(220);
  const f={mode:'gather',x:503,y:13.56,z:498,radius:13,strength:1};
  advance(24,f);assert.ok(a.captured>50);
  const piece=a.parts.find(p=>p.held);
  f.x=514;advance(40,f);
  assert.ok(piece.held&&Math.hypot(piece.x-f.x,piece.y-f.y,piece.z-f.z)<3);
  const held=a.captured;
  Object.assign(f,{mode:'throw',dx:0,dy:0,dz:-1});
  advance(1,f);assert.equal(a.captured,0);assert.ok(a.flying>=held*.9);
  const speed=piece.vz;
  advance(5,f);
  assert.ok(Math.abs(piece.vz-speed)<1);
  advance(37,f);
  assert.ok(a.strikes>0&&a.strikes<10&&b.baseCount<n);
  assert.equal(a.flying,0);
});

test('A deep tunnel floor survives saves and nearby damage without jumping back to the excavation limit',()=>{
  const {world}=setup();
  const x=504,z=110,k=z*world.cols/2+x/2;
  assert.ok(world.base[k]>45);
  world.heights[k]=0;
  const saved=world.save();
  world.reset();world.restore(saved);
  assert.equal(world.height(x,z),0);
  world.damage(x,0,z,8,1);
  assert.equal(world.height(x,z),0);
});

test('Sleeping slabs keep their ground reference through save, excavation and Revive',()=>{
  const {world,scene,rocks,advance}=setup();
  const x=512,z=600,h=world.height(x,z);
  rocks.blast(x,h,z,10);world.damage(x,h,z,10);advance(220);
  rocks.restore(JSON.parse(JSON.stringify(rocks.save())));
  const [a,y,b]=rocks.save().rows[0],mesh=scene.children[0];
  const version=mesh.instanceMatrix.version;
  world.damage(300,world.height(300,300),300,8);advance(4);
  assert.equal(rocks.moving,0);
  assert.equal(mesh.instanceMatrix.version,version);
  world.damage(a,world.height(a,b),b,8);advance(4);
  assert.ok(rocks.moving>0&&rocks.save().rows[0][1]<y-.08);
  advance(160);
  const dropped=rocks.save().rows[0][1];
  assert.equal(rocks.moving,0);
  assert.ok(dropped<y-2);
  world.repair(a,b,10);advance(140);
  assert.ok(rocks.save().rows[0][1]>dropped+2);
  assert.equal(rocks.moving,0);
});

test('Masonry far from its original tower falls when a second crater removes its support',()=>{
  const {world,advance}=setup();
  const tower=world.raise(514,498);
  world.slice(514,tower.y+4.16,498,5,-1,0);advance(220);
  const f={mode:'gather',x:503,y:13.56,z:498,radius:13,strength:1};
  advance(24,f);f.x=514;advance(40,f);
  advance(1,{...f,mode:'throw',dx:0,dy:0,dz:1});advance(230);
  assert.equal(world.structures.moving,0);
  const p=tower.parts.find(part=>part.z>520),y=p.y;
  assert.equal(world.damage(p.x,world.height(p.x,p.z),p.z,7),0);
  advance(6);
  assert.ok(p.y<y-.12);
  advance(180);assert.equal(world.structures.moving,0);
});

test('Thrown lake rocks create a single wave, slow underwater and leave the bed dust-free',()=>{
  const {world,rocks,advance,dust}=setup();
  const x=565,z=470,waves=[];
  world.ripple=(...args)=>waves.push(args);
  rocks.blast(x,world.height(x,z),z,7);advance(210);
  assert.equal(waves.length,0);
  const f={mode:'gather',x,y:7,z,radius:25,strength:1};
  advance(36,f);assert.ok(rocks.captured>10);
  advance(1,{...f,mode:'throw',dx:0,dy:-1,dz:0});
  advance(4);
  const diving=rocks.save().rows.find(row=>row[1]<0&&row[4]<0);
  assert.ok(diving&&Math.abs(diving[4])<30);
  advance(180);
  assert.equal(waves.length,1);
  const [a,b,strength,radius]=waves[0];
  assert.ok(Math.hypot(a-x,b-z)<3&&strength>0&&strength<=1&&radius>=1&&radius<=5);
  assert.equal(dust.length,0);assert.equal(rocks.moving,0);
});

test('A falling tower and its regathered masonry share a bounded lake splash budget',()=>{
  const {world,advance,dust}=setup();
  const x=565,z=470,keep=world.raise(x,z),frames=[];
  let frame=0;
  world.ripple=()=>frames.push(frame);
  world.slice(x,keep.y+4.16,z,5,-1,0);
  for(;frame<220;frame++)advance(1);
  assert.ok(frames.length>0);
  for(let i=1;i<frames.length;i++)assert.ok(frames[i]-frames[i-1]>=3);
  const f={mode:'gather',x,y:7,z,radius:19,strength:1};
  advance(36,f);assert.ok(world.structures.captured>50);
  frames.length=0;
  advance(1,{...f,mode:'throw',dx:0,dy:-1,dz:0});
  advance(180);
  assert.equal(frames.length,1);assert.equal(dust.length,0);
  assert.equal(world.structures.moving,0);
});

test('Sever leaves real logs. Timber drifts on water, can be recaptured and restored beside stone',()=>{
  const {world,scene,rocks,advance}=setup();
  const x=565,z=470;
  assert.ok(world.breakWood(x,3,z,2,0,.1,3.4,.27,false,0));
  assert.ok(world.breakWood(x,5,z+2,1,3,0,2,.18,true,Math.PI*.5));
  const logs=scene.getObjectByName('Split timber'),m=new T.Matrix4();
  assert.equal(logs.count,2);
  logs.getMatrixAt(0,m);
  assert.ok(Math.abs(m.elements[4]-1.7)<.001);
  logs.getMatrixAt(1,m);
  assert.ok(Math.abs(m.elements[6]-1)<.001);
  assert.equal(scene.getObjectByName('Fracture').count,0);
  advance(180);
  const saved=JSON.parse(JSON.stringify(rocks.save()));
  for(const row of saved.rows){
    assert.ok(Math.abs(row[1])<.26,'floating shaft near water surface');
    assert.ok(row[0]>x);
  }
  assert.deepEqual(saved.rows.map(row=>row.at(-1)),[1,2]);
  rocks.restore(null);assert.equal(logs.visible,false);
  rocks.restore(saved);assert.equal(logs.count,2);
  rocks.blast(514,world.height(514,490),490,8,1);
  assert.equal(scene.getObjectByName('Fracture').count+logs.count,rocks.count);
  advance(25,{mode:'gather',x,y:5,z,radius:23,strength:1});
  assert.equal(rocks.captured,2);
  advance(3,{mode:'throw',x,y:5,z,radius:23,strength:1,dx:1,dy:0,dz:0});
  assert.ok(rocks.save().rows[0][3]>20);
  rocks.dispose();assert.equal(world.breakWood,undefined);assert.equal(scene.children.length,0);
});
