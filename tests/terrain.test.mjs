import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createTerrain,terrainIndices} from '../src/terrain.js';
import {grassTint} from '../src/meadow.js';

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
