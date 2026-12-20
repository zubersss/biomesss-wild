import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
import {createHero} from '../src/hero.js';
import {createVisuals} from '../src/visuals.js';
import {catalog} from '../src/controls.js';

function setup(t){
  const scene=new T.Scene(),hero=createHero(T,scene),fx=createVisuals(T,scene);
  const batch=scene.getObjectByName('Wild magic'),position=batch.geometry.attributes.position;
  const p={x:512,y:6,z:512,vx:0,vy:0,vz:0,yaw:.7,pitch:-.21};
  t.after(()=>{fx.dispose();hero.dispose();});
  const vertex=i=>new T.Vector3().fromBufferAttribute(position,i);
  const centre=i=>vertex(i).add(vertex(i+1)).add(vertex(i+2)).add(vertex(i+3)).multiplyScalar(.25);
  return {scene,hero,fx,batch,position,p,vertex,centre};
}

test('The hand socket follows a moving, turning right glove before rendering and on release',t=>{
  const {hero,p,scene}=setup(t),out=new T.Vector3();
  const spark=scene.getObjectByName('Casting palm');
  assert.equal(spark.parent.name,'glove');
  assert.ok(spark.parent.anchor.x>0);
  for(const pose of [{vz:-6},{flying:true,vz:-52},{boost:true,vz:-120},{flying:false,swimming:true,vz:-3}]){
    Object.assign(p,pose);
    for(let i=0;i<24;i++){
      p.yaw+=.12;p.x+=.42;p.z-=.13;
      hero.mesh.visible=i%2===0;
      hero.step(1/30,i/30,p,i<18,'#ffe879','lance');
      assert.equal(hero.palm(out),out);
      scene.updateMatrixWorld(true);
      assert(out.distanceTo(new T.Vector3().setFromMatrixPosition(spark.matrixWorld))<1e-6);
      if(i===17&&!p.swimming){
        const local=hero.mesh.worldToLocal(out.clone());
        assert(local.z<-.15,'Lance must point forward from the palm');
      }
    }
  }
});

test('Every base power starts on the palm with bounded fingertip effects at horizon aim',t=>{
  const {hero,p,fx,batch,position,centre,vertex}=setup(t);
  const field={x:507,y:8,z:5,radius:50},out=new T.Vector3();
  for(const [key,spell] of catalog){
    for(let j=0;j<2;j++){
      p.yaw+=.2;
      hero.step(1/30,j,p,true,spell.color,key);
      fx.step(1/30,28800+j/30,p,field,key);
      assert(centre(0).distanceTo(hero.palm(out))<.001,key);
      assert.equal(batch.geometry.attributes.position,position);
      const cards=batch.geometry.drawRange.count/6;
      assert(cards>=10&&cards<=17,key);
      // A target marking may sit at the distant patch. No quad spans
      // the intervening space or turns into a streak on the hand.
      for(let i=0;i<cards;i++){
        const a=vertex(i*4),b=vertex(i*4+2);
        if(a.distanceTo(out)<2)assert(a.distanceTo(b)<1.3,key);
        else assert(a.distanceTo(field)<17&&b.distanceTo(field)<17,key);
      }
    }
  }
});

test('A launched fire spell starts small, snapshots the moving glove and clears the player',t=>{
  const {hero,p,fx,batch,vertex,centre}=setup(t);
  const out=new T.Vector3();
  for(const id of ['fireball','sun','wave']){
    for(let i=0;i<24;i++)hero.step(1/30,i/30,p,true,'#ffcc66',id);
    const launch=hero.palm(out).clone(),target=launch.clone().add(new T.Vector3(10,2,-60));
    fx.burst(id,out,target,44,'#ffcc66');
    p.x+=2;p.yaw+=.4;
    hero.step(1/30,1,p,false);
    hero.palm(out);
    fx.step(.1,1,p);
    assert(centre(0).distanceTo(launch)<.001,id);
    for(let i=0;i<batch.geometry.drawRange.count/6*4;i++)assert(vertex(i).distanceTo(launch)<.45,id);
    fx.step(1,1.1,p);
    assert(centre(0).distanceTo(launch)>2,id);
    fx.step(.1,2.1,p);
    assert.equal(batch.visible,false);
  }
});

test('Space and time anchors fade in the same bounded batch as a held spell',t=>{
  const {scene,p,fx,batch,position,vertex}=setup(t);
  const lane={ax:512,ay:9,az:512,bx:512,by:9,bz:20,ux:0,uz:-1,length:492,width:25,k:9,on:1};
  const zone={x:500,y:4,z:490,radius:20,scale:.02,mode:'freeze',on:1};
  scene.userData.spaceTime={lane,zone};
  for(const mode of ['rush','rewind','slow','freeze']){
    zone.mode=mode;
    fx.step(.033,1,p,null,'space');
    assert(batch.geometry.drawRange.count/6>80&&batch.geometry.drawRange.count/6<=111);
    assert(position.array.every(Number.isFinite));
  }
  lane.on=0;
  zone.radius=5615;
  fx.step(.033,1,p);
  assert(batch.visible);
  for(let i=0;i<batch.geometry.drawRange.count/6*4;i++)assert(vertex(i).distanceTo(zone)<10);
  lane.on=zone.on=0;
  fx.step(.033,1.033,p);
  assert.equal(batch.visible,false);
});
