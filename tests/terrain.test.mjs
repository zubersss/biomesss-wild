import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createTerrain,terrainIndices,ridgeSlope,moonRidge} from '../src/terrain.js';
import {grassTint} from '../src/meadow.js';

test('cutting away a ridge opens only the light directions it occluded',()=>{
  const heights=new Float32Array(40*40);
  const sunlight=()=>ridgeSlope(heights,40,40,20,20,-1,-2);
  const moon=()=>ridgeSlope(heights,40,40,20,20,1,-3);
  heights[12*40+16]=12;
  assert.ok(sunlight()>.6);
  assert.equal(moon(),0);
  heights[12*40+16]=-3;
  assert.equal(sunlight(),0);
});

test('A near lip occludes moonlight between grid nodes and reopens after excavation',()=>{
  const heights=new Float32Array(40*40)
  heights[19*40+21]=4
  const ray=moonRidge(heights,40,20,20)
  assert.ok(ray>.6&&ray<.7)
  heights.fill(0)
  assert.equal(moonRidge(heights,40,20,20),0)
  assert.equal(moonRidge(heights,40,39,0),0)
})

test('All levels share every two-metre boundary segment, with no gaps or reversed faces',()=>{
  const {indices,ranges}=terrainIndices();
  for(const [start,count] of ranges){
    const unmatched=new Set();
    let twiceArea=0;
    for(let i=start;i<start+count;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      const area=((b/65|0)-(a/65|0))*(c%65-a%65)-((c/65|0)-(a/65|0))*(b%65-a%65);
      assert.ok(area>0);
      twiceArea+=area;
      for(const [i,j] of [[a,b],[b,c],[c,a]]){
        if(!unmatched.delete(j*4225+i))unmatched.add(i*4225+j);
      }
    }
    assert.equal(twiceArea,8192);
    assert.equal(unmatched.size,256);
    for(const k of unmatched){
      const a=Math.floor(k/4225),b=k%4225;
      assert.ok([1,65].includes(Math.abs(a-b)));
      assert.ok(a%65===0||a%65===64||a<65||a>=4160);
    }
  }
});

test('Local scars and border normals update only affected tiles and pack the same water heights',()=>{
  const base=new Float32Array(513*513).fill(7);
  const w={base,heights:base.slice(),biome:'prairie',version:0};
  const scene=new T.Scene(),h=new T.DataTexture(new Uint8Array(513*513*4),513,513);
  const update=createTerrain(T,scene,w,new T.Texture(),h);
  assert.equal(scene.children.length,64);
  assert.ok(scene.children.every(m=>m.receiveShadow&&!m.castShadow));
  const p={x:512,y:9,z:512};
  const terrain=scene.children.map(m=>m.geometry);
  const triangles=()=>terrain.reduce((n,g)=>n+g.drawRange.count/3,0);
  const low=triangles();
  update({...p,y:400});
  assert.ok(triangles()<low);
  for(const [x,z,count] of [[19,40,1],[64,64,4],[511,511,1]]){
    const versions=terrain.map(g=>g.attributes.position.version);
    const k=z*513+x;
    w.heights[k]-=11.12;w.version++;
    update(p);
    assert.equal(terrain.filter((g,i)=>g.attributes.position.version!==versions[i]).length,count);
    const [r,g,b,a]=h.image.data.slice(k*4,k*4+4);
    assert.ok(Math.abs((r*256+g)/128-64-w.heights[k])<1/256);
    assert.equal(b,Math.round(grassTint(2*x,2*z)*255));
    assert.equal(a,255);
  }
  update.dispose();
  assert.equal(scene.children.length,0);
});

function groundFixture(height){
  const n=257,base=Float32Array.from({length:n*n},(_,k)=>height(k%n,Math.floor(k/n)));
  const world={base,heights:base.slice(),cols:n,rows:n,biome:'prairie',version:0,changed:new Set(),rebuild:0};
  const scene=new T.Scene(),map=new T.DataTexture(new Uint8Array(n*n*4),n,n);
  const update=createTerrain(T,scene,world,new T.Texture(),map);
  const move=(alt=8)=>update({x:128,y:alt,z:192},1);
  move();
  const tile=(x,z)=>scene.getObjectByName('Hills '+x+' '+z).geometry.attributes;
  function read(tx,tz,x,z){
    const {position,horizon}=tile(tx,tz);
    for(let i=0;i<position.count;i++){
      if(position.getX(i)===2*x&&position.getZ(i)===2*z)return [...horizon.array.slice(i*4,i*4+4)];
    }
    assert.fail('Missing sample at '+x+','+z);
  }
  function edit(x,z,h,alt){
    const k=z*n+x;
    world.heights[k]=h;world.changed.add(k);world.version++;
    move(alt);
  }
  return {world,tile,read,move,edit,dispose(){update.dispose();map.dispose();}};
}

test('Flat and sloping ground keep an open horizon up to the world boundary',()=>{
  const g=groundFixture((x,z)=>9+x*.5+z*.75);
  for(const [tx,tz,x,z] of [[0,0,0,0],[0,1,64,90],[1,1,71,95],[3,3,256,256]]){
    assert.deepEqual(g.read(tx,tz,x,z),[0,0,0,255]);
  }
  g.dispose();
});

test('Exposed earth bounces warm light across a seam without rebuilding adjacent geometry',()=>{
  const g=groundFixture(()=>7);
  const adjacent=g.tile(0,1),other=g.tile(3,3);
  const vertices=adjacent.position.version,untouched=other.horizon.version;
  g.edit(72,96,43);
  const light=g.read(0,1,64,96);
  assert.ok(light[0]>light[1]&&light[1]>light[2]&&light[3]<255);
  assert.deepEqual(light,g.read(1,1,64,96));
  assert.equal(adjacent.position.version,vertices);
  assert.equal(other.horizon.version,untouched);
  assert.equal(g.world.changed.size,0);
  assert.deepEqual(g.world.lastTerrainEdit,{x:144,z:192,r:3,revision:0,version:1});
  const version=adjacent.horizon.version;
  g.move();
  assert.equal(adjacent.horizon.version,version);
  // Recycle fine geometry for the thinner airborne mesh and repeat
  // the edit there. Both sides retain all their shared edge samples.
  g.move(500);
  assert.ok(g.tile(0,1).horizon.count<65*65);
  assert.deepEqual(g.read(0,1,64,96),light);
  g.edit(72,96,7,500);
  assert.deepEqual(g.read(0,1,64,96),[0,0,0,255]);
  assert.deepEqual(g.read(1,1,64,96),[0,0,0,255]);
  g.dispose();
});

test('An excavated pit loses sky, keeps bounded diffuse bounce and clears on landscape restore',()=>{
  const g=groundFixture(()=>24);
  g.edit(36,98,5);
  const [red,green,blue,sky]=g.read(0,1,36,98);
  assert.ok(sky<60&&Math.min(red,green,blue)>0&&Math.max(red,green,blue)+sky<255);
  g.world.heights.set(g.world.base);
  g.world.rebuild++;g.world.version++;
  g.move();
  assert.deepEqual(g.read(0,1,36,98),[0,0,0,255]);
  assert.equal(g.world.lastTerrainEdit,null);
  g.dispose();
});

test('Incremental shading, normals and elevations match a full refresh at edges and corners',()=>{
  const g=groundFixture((x,z)=>7+.75*Math.sin(.24*x+z*.59));
  for(const alt of [10,450]){
    g.move(alt);
    for(const [x,z,h] of [[0,73,24],[63,65,22],[64,65,43],[107,66,18],[122,114,35],[256,256,14],[31,228,19],[35,236,15],[236,253,16]]){
      const k=z*g.world.cols+x;
      g.world.heights[k]=h+alt*.015;g.world.changed.add(k);
    }
    g.world.version++;g.move(alt);
    const capture=()=>{
      const records=[];
      for(let j=0;j<4;j++)for(let i=0;i<4;i++){
        const {position,normal,horizon,ridges}=g.tile(i,j);
        records.push(position.array.slice(),normal.array.slice(),horizon.array.slice(),ridges.array.slice());
      }
      return records;
    };
    const partial=capture();
    g.world.rebuild++;g.world.version++;g.move(alt);
    const complete=capture();
    for(let i=0;i<partial.length;i++){
      const bad=partial[i].findIndex((value,k)=>value!==complete[i][k]);
      assert.equal(bad,-1,'Stale data in terrain attribute '+i);
    }
  }
  g.dispose();
});

test('Distant sunlight crosses a tile seam and opens after a cut without a geometry refresh',()=>{
  const g=groundFixture(()=>0)
  // (64,64) is exactly 128 cells along the sun ray from (128,192).
  const tile=g.tile(2,3),before=tile.position.version
  const target=tile.ridges
  const left=g.tile(1,3).ridges
  g.edit(64,64,64)
  assert.ok(target.getX(0)>.21&&target.getX(0)<.23)
  assert.equal(target.getX(0),left.getX(64))
  assert.equal(target.getY(0),0)
  assert.equal(tile.position.version,before)
  g.edit(64,64,0)
  assert.equal(target.getX(0),0)
  assert.equal(left.getX(64),0)
  // The last fractional tap at (173.011,64) is off the sun ray.
  g.edit(173,64,80)
  assert.ok(target.getY(0)>.28)
  assert.equal(target.getX(0),0)
  g.edit(173,64,0)
  assert.equal(target.getY(0),0)
  g.dispose()
})
