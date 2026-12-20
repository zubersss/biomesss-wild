import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {Structures,lookouts} from '../src/structures.js'
import {createFracture} from '../src/fracture.js'
import {cylinderImmersion,boxImmersion,immersed} from '../src/buoyancy.js'

function close(a,b,eps=1e-9){
 assert(Math.abs(a-b)<=eps,`${a} vs ${b}, tolerance ${eps}`)
}

// Independent integration over strips across the log's circular end.
// Within one strip the immersed length is linear along the cylinder.
function strips(depth,axis,radius){
 let wet=0,area=0
 for(let i=0;i<4096;i++){
  const x=(i+.5)/2048-1,s=Math.sqrt(1-x*x),h=depth-x*radius
  area+=s
  wet+=s*(axis===0?Number(h>0):Math.min(1,Math.max(0,.5+.5*h/axis)))
 }
 return wet/area
}

test('The volume under a tilted cylinder agrees with numerical slices at every orientation',()=>{
 for(const angle of [0,1e-10,.017,.12,.53,.87,1.31,Math.PI/2]){
  const a=1.5*Math.sin(angle),b=.24*Math.cos(angle),reach=a+b
  let prev=0
  for(let i=-20;i<=20;i++){
   const depth=reach*i/20,draft=cylinderImmersion(depth,a,b)
   assert(draft>=prev&&draft<=1)
   close(draft+cylinderImmersion(-depth,a,b),1)
   close(draft,strips(depth,a,b),.00025)
   prev=draft
  }
 }
 const segment=(Math.PI/3-Math.sqrt(3)/4)/Math.PI
 close(cylinderImmersion(-.5,0,1),segment)
 close(cylinderImmersion(-.5,1,0),.25)
 for(const a of [1e-9,1e-7,1.01e-6,1e-5]){
  close(cylinderImmersion(-.5,a,1),segment,1e-7)
 }
})

test('A plank and log with the same waterline displace different volumes. Corners touch progressively',()=>{
 const box={w:4,h:2,d:1,qx:0,qy:0,qz:0,qw:1}
 const log={wood:1,ry:2,qx:Math.SQRT1_2,qy:0,qz:0,qw:Math.SQRT1_2}
 close(immersed(box,-.5,1),.25)
 assert(immersed(log,-.5,1)<.2)
 close(boxImmersion(-1,1,1,0),1/8)
 close(boxImmersion(-2,1,1,1),1/48)
 close(boxImmersion(-1,1,1,1),1/6)
 for(const angle of [.002,.23,.85,1.45]){
  const a=2*Math.sin(angle),b=Math.cos(angle)
  box.qz=Math.sin(.5*angle);box.qw=Math.cos(.5*angle)
  close(immersed(box,-.5,a+b),boxImmersion(-.5,a,b,0))
  close(boxImmersion(-.5,a,b,1e-11),boxImmersion(-.5,a,b,0),1e-8)
 }
})

function lake(){
 let level=0,current=0
 const w={size:4096,depth:3840,cols:2049,base:{},height:()=>-6,version:0,
  water:{level:()=>level,frozen:()=>false,revision:0,current(x,z,v){v.x=current;v.z=-.5*current}}}
 for(const b of lookouts)w.base[b.x/2+b.z/2*w.cols]=4
 const s=w.structures=new Structures(w),r=createFracture(T,new T.Scene(),w)
 function tick(seconds,hz=30){
  for(let i=0;i<seconds*hz;i++)r.step(1/hz)
  return r.save().rows[0]
 }
 return {w,s,r,tick,flow(v){current=v},rise(v){level=v;w.water.revision++}}
}

test('Rubble clips the surface gently and a full plunge loses momentum without a repeated splash',()=>{
 const {s,r,w}=lake()
 let waves=0
 w.ripple=()=>waves++
 const p={x:100,y:.99,z:100,vx:10,vy:-10,vz:0,spin:1,radius:1,mass:2}
 s.submerge(p,1.19,.02,1)
 assert(p.vx>9.99&&p.vx<10&&p.vy<0)
 assert.equal(s.splash,0)
 p.y=-.1
 s.submerge(p,.1,.02,1)
 assert(p.vx<9.2&&p.vy<0)
 s.step(1/30)
 for(let i=0;i<40;i++){
  const old=p.y
  p.vy-=.5;p.y+=p.vy/30
  s.submerge(p,old,1/30,1)
  s.step(1/30)
 }
 assert.equal(waves,1)
 assert(p.vy<0&&p.vy> -5&&p.vx<1)
 r.dispose()
})

test('An end-on log keeps more relative momentum than a broadside log at equal immersion',()=>{
 const {s,r,flow}=lake()
 flow(2)
 const log={wood:1,x:100,y:0,z:100,vx:12,vz:9,vy:0,spin:0,radius:.5,
  ry:1.5,qx:0,qy:0,qz:-Math.SQRT1_2,qw:Math.SQRT1_2}
 s.submerge(log,0,1/30,.25)
 assert(log.vx-2>log.vz+1&&log.vx<12&&log.vz> -1)
 log.vx=2;log.vz=-1
 s.submerge(log,0,1/30,.25)
 close(log.vx,2);close(log.vz,-1)
 r.dispose()
})

test('Split logs float at material density across frame rates and rejoin a current after reload',()=>{
 for(const hz of [15,30,60,144]){
  const {w,r,flow,tick}=lake()
  w.breakWood(100,2,100,0,0,0,3,.24,false,0)
  const row=tick(5,hz)
  assert.equal(r.moving,0)
  close(cylinderImmersion(-row[1],0,.24),.57,.01)
  const saved=JSON.parse(JSON.stringify(r.save()))
  assert.equal(saved.rows[0].length,25)
  r.restore(saved)
  assert.deepEqual(r.save(),saved)
  flow(2)
  const moved=tick(2,hz)
  assert(moved[0]>103&&moved[2]<98.6)
  close(moved[3],2,.015);close(moved[5],-1,.015)
  flow(0);tick(4,hz)
  assert.equal(r.moving,0)
  r.dispose()
 }
})

test('Ice carries timber above the lake. A draining bank strands it until enough water returns',()=>{
 const {w,r,flow,tick,rise}=lake()
 w.breakWood(100,2,100,0,0,0,3,.24,false,0)
 tick(4)
 w.water.frozen=()=>true;w.water.revision++
 const ice=tick(2)
 close(ice[1],.24);assert.equal(r.moving,0)
 w.water.frozen=()=>false;w.water.revision++
 close(tick(5)[1],-.026,.005)
 rise(-7);const dry=tick(4)
 close(dry[1],-5.76)
 rise(-5.9);flow(2)
 for(let i=0;i<30;i++){r.step(1/30);assert.equal(r.moving,0)}
 close(r.save().rows[0][0],dry[0])
 rise(-4.8);flow(0)
 close(tick(5)[1],-4.826,.005)
 assert.equal(r.moving,0)
 r.dispose()
})
