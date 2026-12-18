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
  const x=504,z=110,k=z*513/2+x/2;
  assert.ok(world.base[k]>45);
  world.heights[k]=0;
  const saved=world.save();
  world.reset();world.restore(saved);
  assert.equal(world.height(x,z),0);
  world.damage(x,0,z,8,1);
  assert.equal(world.height(x,z),0);
});
