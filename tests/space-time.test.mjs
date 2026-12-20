import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createSpaceTime} from '../src/space-time.js'
import {createProjection} from '../src/camera.js'
import {createLife} from '../src/life.js'

const near=(n,goal,eps=1e-7)=>assert.ok(Math.abs(n-goal)<eps,n+' differs from '+goal)
const slide=(angle,strength=1)=>({send:true,angle,strength})
function fixture(){
 const p={x:512,y:5,z:512,vx:0,vy:0,vz:0}
 const w={size:4096,depth:3840,cols:2049,biome:'prairie',height:()=>5,clearAt:()=>false,version:1,
  water:{level:()=>0,fire:new Map(),frozen:()=>false,wet:new Map()}}
 const events=[],undos=[]
 const g={scene:new T.Scene(),p,world:w,radius:20,
  visuals:{burst(type,a,b){events.push([type,a.clone(),b.clone()])}},undoMagic:q=>undos.push(q.clone())}
 const hand=new T.Vector3(512.3,6.4,511.7),aim=new T.Vector3(512,5,412)
 const s=w.spaceTime=createSpaceTime(g)
 return {p,w,g,s,hand,aim,events,undos}
}

test('Time tap stops only its 3D volume and eases out in real seconds',()=>{
 const {g,s,hand,aim,events}=fixture()
 assert.equal(g.scene.userData.spaceTime,s)
 s.hold('slow',.1,null,hand,aim)
 assert.equal(s.pace(512,5,412),1)
 s.release('slow',.1,null,hand,aim)
 assert.equal(s.zone.mode,'freeze')
 assert.deepEqual(events[0][1],hand)
 hand.x=0;aim.x=0
 near(s.pace(512,5,412),.02)
 near(s.pace(512,20,412),.51)
 near(s.pace(532,5,412),1)
 s.step(2.8);near(s.pace(512,5,412),.02,.03)
 s.step(.11);assert.ok(s.pace(512,5,412)>.5)
 s.step(.1);near(s.pace(512,5,412),1)
 assert.equal(s.zone.on,0)
})

test('Time follows a moving aim, accepts both range slots and reverses exactly once on release',()=>{
 const {s,g,w,aim,hand,undos}=fixture()
 g.rangeKey='slow';g.wideRadius=132
 s.hold('slow',3,null,hand,aim)
 near(s.zone.radius,132);near(s.pace(512,5,412),.05)
 aim.x+=200
 s.hold('slow',5,slide(-Math.PI/2),hand,aim)
 near(s.pace(512,5,412),1);near(s.pace(712,5,412),12)
 s.release('slow',5,slide(-Math.PI/2),hand,aim)
 s.step(.5);near(s.pace(712,5,412),6.5)
 s.step(.5);near(s.pace(712,5,412),1)
 g.rangeKey='rewind';g.whole=true
 s.hold('slow',.8,slide(-Math.PI),hand,aim)
 assert.equal(s.zone.mode,'rewind')
 near(s.zone.radius,Math.hypot(w.size,w.depth))
 assert.equal(undos.length,0)
 s.release('slow',.8,slide(-Math.PI),hand,aim)
 assert.deepEqual(undos,[aim])
 s.step(1);near(s.zone.on,0)
 s.release('rewind',0,null,hand,aim)
 assert.deepEqual(undos,[aim,aim])
 g.rangeKey='grow'
 s.release('slow',0,null,hand,aim)
 near(s.zone.radius,20)
})

test('Blink respects the 150 m limit, water and roofs, and sends both impulses from the hand',()=>{
 const {s,g,p,w,aim,hand,events}=fixture()
 aim.z=1;w.water.level=()=>9
 s.release('space',0,null,hand,aim)
 near(p.z,362);near(p.y,9)
 assert.deepEqual(events[0][1],hand);assert.deepEqual(events[1][1],hand)
 p.flying=true;aim.set(535,34,311)
 s.release('space',.11,null,hand,aim)
 near(p.x,535);near(p.y,34)
 aim.y=5;aim.z=280
 g.strata={floor:()=>8,ceiling:()=>9.4}
 s.release('space',.1,null,hand,aim)
 near(p.z,311);near(p.y,34)
})

test('Air blink is range limited vertically and a landing only splashes unfrozen water',()=>{
 const {s,p,w,aim,hand}=fixture()
 let splash=0,alarm=0
 w.water.level=()=>11;w.water.frozen=()=>true
 w.ripple=()=>splash++;w.disturb=()=>alarm++
 p.flying=true
 s.release('space',0,null,hand,aim.set(p.x,550,p.z))
 near(p.y,155)
 assert.equal(alarm,0)
 s.release('space',0,null,hand,aim.set(p.x,11,p.z))
 assert.equal(alarm,1);assert.equal(splash,0)
 w.water.frozen=()=>false
 s.release('space',0,null,hand,aim.set(p.x+4,11,p.z))
 assert.equal(splash,1)
})

test('Fold and stretch change only along-lane travel, preserve velocity and terminate on exit',()=>{
 for(const [gesture,k] of [[null,10],[slide(Math.PI),.1]]){
  const {s,hand,aim,p}=fixture()
  s.hold('space',3,gesture,hand,aim)
  near(s.lane.k,k)
  s.release('space',3,gesture,hand,aim)
  p.vx=1;p.vz=-5;p.x+=.1;p.z-=.5
  s.motion(p,.1)
  near(p.x,512.1);near(p.z,512-k*.5);near(p.vz,-5)
  p.x=590;s.step(.033);assert.equal(s.lane.on,0)
 }
})

test('A folded step sweeps masonry and respects a shared travel budget across substeps',()=>{
 const {s,p,w,aim,hand}=fixture()
 s.hold('space',3,null,hand,aim)
 p.vz=-80
 w.hit=(origin,dir,limit)=>({distance:Math.min(limit,1.15)})
 p.z-=.8;s.motion(p,.01);near(p.z,512-.8-1.14)
 w.hit=null
 for(let i=0;i<6;i++){p.z-=.8;s.motion(p,.01)}
 near(p.z,512-.8*7-30)
 p.z=400;s.step(.03)
 assert.equal(s.lane.on,0)
 s.hold('space',3.1,null,hand,aim)
 s.release('space',3.2,null,hand,aim)
 assert.equal(s.lane.on,0)
 s.hold('space',2,null,hand,aim)
 s.cancel()
 assert.equal(s.lane.on,0)
})

test('Local time changes actor and fish clocks without accelerating other individuals or duplicating rigs',()=>{
 const {s,p,w,g,aim,hand}=fixture()
 w.height=x=>x>520?-3:5
 const life=createLife(T,g.scene,w),idle={mode:'idle'}
 const tick=i=>life.step(1/30,i/30,p,idle,0)
 tick(1)
 const fish=life.fish.find(a=>a.active)
 assert.ok(fish)
 const a=life.actors[0],b=life.actors[1]
 a.panic=b.panic=2
 g.radius=4
 s.release('slow',.05,null,hand,aim.copy(a))
 tick(2)
 near(a.panic,2-.02/30);near(b.panic,2-1/30)
 const cooldown=fish.cooldown
 s.hold('slow',6,slide(0),hand,aim.copy(fish))
 tick(3)
 near(cooldown-fish.cooldown,.4)
 assert.ok(g.scene.children[0].count<=64)
 s.reset()
 near(s.pace(a.x,a.y,a.z),1)
})

test('Whole-map Time reaches the opposite corner and turns scenery without mutating the day preset',()=>{
 const {g,s,w,hand,aim}=fixture()
 g.rangeKey='slow';g.whole=true;g.period=2
 s.hold('slow',5,null,hand,aim.set(1,5,1))
 near(s.pace(w.size,5,w.depth),.05)
 s.step(1);near(s.sceneryTime(1),.05)
 s.hold('slow',5.01,slide(0),hand,aim)
 near(s.zone.scale,8)
 s.hold('slow',9,slide(0),hand,aim)
 near(s.zone.scale,12)
 s.step(1);near(s.sceneryTime(2),24.05)
 s.hold('slow',9.1,slide(Math.PI),hand,aim)
 s.step(1);near(s.sceneryTime(3),22.55)
 s.cancel();s.step(1);near(s.sceneryTime(4),23.55)
 assert.equal(g.period,2)
 s.reset();near(s.sceneryTime(4),4)
})

test('Small and distant casts leave the sky alone, broad cast fade is independent of frame size',()=>{
 for(const n of [1,60]){
  const {g,s,p,hand,aim}=fixture()
  s.hold('slow',3,null,hand,aim.copy(p))
  s.step(1);near(s.sceneryTime(1),1)
  g.rangeKey='slow';g.wideRadius=250
  aim.x+=260
  s.hold('slow',4,null,hand,aim)
  s.step(1);near(s.sceneryTime(2),2)
  aim.x=p.x+187.5
  s.release('slow',4,null,hand,aim)
  for(let i=0;i<n;i++)s.step(2/n)
  near(s.sceneryTime(4),4-.95*.5*.5)
 }
})

test('An open horizon extends Fold to distant ground, keeping a hit and a Blink on the reticle',()=>{
 const {g,s,w,p,hand,aim}=fixture()
 Object.assign(p,{z:2000,pitch:0,yaw:0})
 Object.assign(g,{aim,camera:new T.PerspectiveCamera(58,2,.13,2100),time:0,shake:0,
  guardian:{active:false},strata:{floor:()=>5,ceiling:()=>Infinity}})
 const project=createProjection(g,new T.Vector3(),{mesh:{}})
 w.hit=(_eye,dir)=>dir.z<0?{distance:45}:null
 project();assert.equal(g.aimMiss,false)
 s.hold('space',3,null,hand,aim)
 near(s.lane.bz,p.z-45)
 s.cancel();w.hit=()=>null
 w.height=(x,z)=>5+Math.max(0,1000-z)*.1
 g.strata.floor=w.height
 project();assert.equal(g.aimMiss,true)
 s.hold('space',3,null,hand,aim)
 near(s.lane.bz,978,.1);near(s.lane.by,7.2)
 near(aim.z,1955);assert.ok(s.lane.k>25)
 s.cancel();s.release('space',.1,null,hand,aim)
 near(p.z,1955)
})

test('The space lane pays back distance beyond its target and keeps transverse travel intact',()=>{
 const {s,hand,aim}=fixture()
 for(const [gesture,speed] of [[null,.6],[slide(Math.PI),3]]){
  s.hold('space',3,gesture,hand,aim)
  const a={vx:1,vz:-1},next={x:513,z:aim.z-31}
  s.motion(a,1,next)
  near(next.x,513);near(next.z,aim.z-30-speed)
  next.z=aim.z-31
  next.x=1500
  const z=next.z
  s.motion(a,1,next)
  near(next.z,z)
  s.cancel()
 }
})
