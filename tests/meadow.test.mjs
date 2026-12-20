import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createMeadow,createRoots,grassTint} from '../src/meadow.js';
import {createPetals} from '../src/petals.js';
import {sunflowerMesh} from '../src/sunflowers.js';
import {World} from '../src/world.js';

test('Wind bends the grass and releases petals. Gravity also removes stems.',()=>{
  const w={biome:'prairie',height:()=>5,clearAt:()=>false};
  const roots=createRoots(T,w),data=roots.map.image.data;
  const k=(256*512+256)*4;
  roots.brush(513,513,7,1,'push',1,0);
  assert.ok(data[k]>245 && data[k+3]<255);
  assert.equal(data[k+2],255);
  for(let i=0;i<90;i++)roots.step(1/30);
  assert.deepEqual([...data.slice(k,k+3)],[128,128,255]);
  for(let i=0;i<5;i++)roots.brush(513,513,7,1,'gather');
  assert.deepEqual([...data.slice(k+2,k+4)],[0,0]);
  roots.brush(513,513,7,1,'bloom');
  assert.deepEqual([...data.slice(k,k+4)],[128,128,255,255]);
  roots.map.dispose();
});

test('Blender sunflower keeps independent petal vertices, colours and smooth normals',()=>{
  const g=sunflowerMesh(T);
  const {position:p,normal:n,color:c,rayWeight:r}=g.attributes;
  assert.ok(g.index.count/3<1800);
  assert.ok(g.index.array.every(i=>i<p.count));
  assert.equal(r.array.reduce((total,x)=>total+x),34*15);
  for(let i=0;i<p.count;i++){
    assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<.009);
    if(r.getX(i))assert.ok(c.getX(i)>c.getZ(i));
  }
  g.dispose();
});

test('Streaming rings follow the caster, stay rooted and preserve edits across reloads',()=>{
  const world=new World(),scene=new T.Scene(),p={x:512,y:9,z:512};
  const meadow=createMeadow(T,scene,world),idle={mode:'idle'};
  const trees=meadow.counts.trees;
  let t=0;
  function advance(){meadow.step(1/30,t+=1/30,p,idle);}
  advance();
  const flowers=scene.children.find(o=>o.name.includes('Sunflowers'));
  assert.equal(flowers.geometry.instanceCount,12);
  assert.equal(scene.children.length,10);
  meadow.damage(509,world.height(509,509),509,5,1);
  meadow.bloom(512,512,2,true);
  assert.equal(meadow.counts.trees,trees+1);
  const save=JSON.parse(JSON.stringify(meadow.save()));
  assert.ok(save.roots.length>0);
  meadow.restore(null);advance();
  assert.equal(meadow.counts.trees,trees);
  assert.equal(meadow.save().roots.length,0);
  meadow.restore(save);advance();
  assert.deepEqual(meadow.save(),save);
  for(const [x,z] of [[514,509],[525,520],[702,243],[0,0],[512,512]]){
    p.x=x;p.z=z;p.y=world.height(x,z)+1;advance();
    for(const {geometry:g} of scene.children){
      const root=g.attributes.plantRoot;
      if(!root)continue;
      assert.ok(g.instanceCount<=root.count);
      for(let i=0;i<g.instanceCount;i+=17){
        const x=root.getX(i),z=root.getZ(i);
        assert.ok(grassTint(x,z)>=0&&grassTint(x,z)<=1);
        assert.ok(!world.clearAt(x,z));
        assert.ok(Math.abs(world.height(x,z)-root.getY(i))<.002);
      }
    }
  }
  p.y=400;advance();
  assert.equal(flowers.visible,false);
  assert.equal(scene.getObjectByName('Tall grass 0').visible,false);
  assert.equal(scene.getObjectByName('Wildflowers 2').visible,true);
  meadow.dispose();
  assert.equal(scene.children.length,0);
});

test('Showers restore scorched stems before flowers and leave healthy ground unchanged',()=>{
  const w={biome:'prairie',height:()=>5,clearAt:()=>false};
  const roots=createRoots(T,w),k=4*(513>>1)*(512+1),data=roots.map.image.data;
  const shower=()=>roots.brush(513,513,7,1,'wet');
  shower();assert.deepEqual(roots.save(),[]);
  roots.brush(513,513,5,1,'damage');
  assert.deepEqual([...data.slice(k+2,k+4)],[0,0]);
  shower();assert.deepEqual([...data.slice(k+2,k+4)],[52,0]);
  const saved=roots.save();
  roots.restore(saved);shower();
  assert.deepEqual([...data.slice(k+2,k+4)],[104,34]);
  for(let i=0;i<20;i++)shower();
  assert.deepEqual(roots.save(),[]);
  roots.map.dispose();
});

test('Culling follows camera turns, roots track moving edits and trunks recover from gusts',()=>{
  const w={size:1024,depth:1024,cols:513,rows:513,version:0,changed:new Set(),biome:'prairie',
    height:()=>5,clearAt:()=>false};
  const p={x:512,y:5,z:512},scene=new T.Scene(),meadow=createMeadow(T,scene,w);
  const camera=new T.PerspectiveCamera(54,1.6,.1,1500);
  camera.position.set(512,6,512);
  let t=0;
  const step=(cam,f={mode:'idle'})=>meadow.step(1/30,t+=1/30,p,f,cam);
  const g=scene.getObjectByName('Tall grass 0').geometry,root=g.attributes.plantRoot;
  step();const full=g.instanceCount;
  assert.equal(full,96**2);
  function forward(){
    step(camera);
    assert.ok(g.instanceCount>0&&g.instanceCount<full*.53);
    let mean=0;
    for(let j=0;j<g.instanceCount;j++)mean+=root.getZ(j)-512;
    return mean/g.instanceCount;
  }
  assert.ok(forward()<-2);
  camera.rotation.y=Math.PI;
  assert.ok(forward()>2);
  w.height=(x,z)=>5+Math.max(0,1-Math.hypot(x-514,z-516)*.5);
  w.changed.add(257+258*513);w.version++;
  camera.position.x=p.x=514;
  step(camera);
  let raised=0;
  for(let i=0;i<g.instanceCount;i++){
    assert.ok(Math.abs(w.height(root.getX(i),root.getZ(i))-root.getY(i))<.001);
    if(root.getY(i)>5)raised++;
  }
  assert.ok(raised>15);
  step();assert.equal(g.instanceCount,full);
  const batch=scene.getObjectByName('Groves · branch tips').instanceMatrix;
  const rest=batch.array.slice();
  for(let i=0;i<8;i++)step(null,{x:500,y:7,z:503,mode:'push',dx:1,dz:0,radius:9,strength:1});
  assert.notDeepEqual(batch.array,rest);
  for(let i=0;i<150;i++)step();
  assert.deepEqual(batch.array,rest);
  const n=meadow.counts.trees;
  for(let i=0;i<24;i++)meadow.nourish(500,503,11);
  assert.equal(meadow.counts.trees,n);
  assert.deepEqual(meadow.save().trees.damage,[]);
  meadow.dispose();
});

test('A released petal rides the current, then comes to rest on ice',()=>{
  const water={level:()=>2,frozen:()=>false,current:(x,z,v)=>Object.assign(v,{x:2,z:0})};
  const scene=new T.Scene(),p={x:5,y:2,z:5};
  const petals=createPetals(T,scene,{height:()=>-1,water});
  const mesh=scene.getObjectByName('Drifting petals'),m=new T.Matrix4();
  petals.emit(5,2,5,0xff6677,1);
  function advance(n){
    for(let i=0;i<n;i++)petals.step(.02,i*.02,p,{...p,mode:'rain',radius:10,strength:3});
    mesh.getMatrixAt(0,m);
    return m.elements[12];
  }
  const x=advance(35);
  assert.ok(Math.abs(m.elements[13]-2.036)<.001);
  assert.ok(advance(15)>x+.4);
  water.frozen=()=>true;
  const stop=advance(3);
  assert.ok(Math.abs(advance(8)-stop)<.03);
  assert.equal(mesh.count,1);
});
