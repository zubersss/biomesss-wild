import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createVisuals} from '../src/visuals.js';
import {createHero} from '../src/hero.js';

const player=Object.freeze({x:512,y:3,z:511,yaw:1.2,pitch:-.21});
test('Held projectile seal follows the casting glove and disappears on release',()=>{
  const scene=new T.Scene(),hero=createHero(T,scene),fx=createVisuals(T,scene);
  const batch=scene.getObjectByName('Wild magic'),pos=batch.geometry.getAttribute('position');
  let glove;
  hero.mesh.traverse(obj=>{if(obj.isMesh&&obj.parent?.name==='glove')glove=obj;});
  for(let i=1;i<4;i++){
    const p={...player,yaw:i};
    hero.step(.1,i,p,true,'#ff8819');
    fx.step(.1,i,p,{x:500,y:5,z:400,radius:20},'sun');
    const center=new T.Vector3();
    for(let j=0;j<4;j++)center.add(new T.Vector3().fromBufferAttribute(pos,j));
    assert.ok(center.multiplyScalar(.25).distanceTo(glove.getWorldPosition(new T.Vector3()))<.001);
  }
  fx.step(.1,4,player);
  assert.equal(batch.visible,false);
  fx.dispose();hero.dispose();
});
test('Delayed spell visuals snapshot their launch points and expire at impact',()=>{
  const scene=new T.Scene(),fx=createVisuals(T,scene),batch=scene.children[0];
  for(const [type,seconds] of [['sun',.78],['wave',.85],['fireball',.48],['guard',1.5]]){
    const origin=new T.Vector3(510,18,512),target=new T.Vector3(516,3,500);
    fx.burst(type,origin,target,5,'#ef8455');
    origin.x=target.y=NaN;
    fx.step(seconds-.01,1,player);
    assert.ok(batch.visible);
    fx.step(.02,1.01,player);
    assert.ok(batch.geometry.getAttribute('position').array.every(Number.isFinite));
    fx.step(.01,1.03,player);
    assert.equal(batch.visible,false);
  }
  fx.dispose();assert.equal(scene.children.length,0);
});
test('A charged effect retains highlight detail and no RGB channel is driven past white',()=>{
  const scene=new T.Scene(),fx=createVisuals(T,scene),mesh=scene.children[0];
  scene.userData.daylight=0;
  fx.burst('explosion',player,player,8,'#ff7323');
  fx.step(.01,1,player);
  const attr=mesh.geometry.getAttribute('color');
  let bright=0;
  for(let i=0;i<mesh.geometry.drawRange.count/6*4;i++){
    const max=Math.max(attr.getX(i),attr.getY(i),attr.getZ(i));
    assert(max>=0&&max<1);
    if(max>.65)bright++;
  }
  assert(bright>0);fx.dispose();
});
test('A pair of gates and simultaneous bursts share fixed buffers and one transparent mesh',()=>{
  const scene=new T.Scene(),fx=createVisuals(T,scene);
  const batch=scene.children[0],p=batch.geometry.getAttribute('position');
  const high={x:512,y:33,z:512};
  fx.portals(player,null,false);fx.step(.01,0,player);
  const doorway=batch.geometry.drawRange.count;
  fx.portals(player,high,true);fx.step(.01,.01,player);
  assert.equal(batch.geometry.drawRange.count,doorway*2);
  for(let i=0;i<60;i++)fx.burst('wave',player,high,18);
  fx.step(.03,.04,player,{mode:'whirl',...player,radius:15,strength:.9});
  assert.equal(scene.children.length,1);
  assert.ok(batch.material.forceSinglePass);
  assert.equal(batch.geometry.getAttribute('position'),p);
  assert.ok(batch.geometry.drawRange.count<=batch.geometry.index.count);
  assert.ok(p.array.every(Number.isFinite));
  fx.portals(null,null,false);
  fx.step(1,1,player);fx.step(.01,1.01,player);
  assert.equal(batch.geometry.drawRange.count,0);
  fx.dispose();
});
