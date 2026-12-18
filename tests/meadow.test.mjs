import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createMeadow,createRoots,grassTint} from '../src/meadow.js';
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
