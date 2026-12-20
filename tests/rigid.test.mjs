import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {Structures, lookouts} from '../src/structures.js'
import {createFracture} from '../src/fracture.js'
import {moveBody} from '../src/throw.js'

function flat(){
  const w={size:4096,depth:3840,cols:2049,base:{},height:()=>-6,version:0,
    water:{level:()=>0,frozen:()=>false,revision:0}}
  for(const s of lookouts)w.base[s.x/2+s.z/2*w.cols]=4
  w.structures=new Structures(w)
  return w
}
function loose(w,wood=false){
  const b=w.structures.buildings[wood?2:0]
  const p=wood?b.parts.find(p=>p.color===0x63412e):b.parts[0]
  w.structures._kick(b,p,0,0,0)
  return Object.assign(p,{x:100,y:1,z:100,spin:0})
}
function rock(w){
  const rocks=createFracture(T,new T.Scene(),w)
  rocks.blast(100,-6,100,6)
  const data=rocks.save()
  data.rows.length=1
  Object.assign(data.rows[0],{0:100,1:1,2:100,3:0,4:0,5:0,6:0})
  rocks.restore(data)
  return rocks
}

test('A vine field arrests throws and spin in both debris pools without attacking walls',()=>{
  const w=flat(),s=w.structures,p=loose(w),rocks=rock(w)
  Object.assign(p,{y:5,vx:20,spin:6,flight:1.3})
  const data=rocks.save()
  Object.assign(data.rows[0],{1:5,3:20,6:6,23:1.3})
  rocks.restore(data)
  const f={x:100,y:5,z:100,radius:16,strength:1,mode:'vine'}
  for(let i=0;i<8;i++){s.step(1/30,f);rocks.step(1/30,f)}
  const r=rocks.save().rows[0]
  assert(p.vx<1&&Math.abs(p.spin)<.1&&p.y<5&&!p.flight)
  assert(r[3]<1&&Math.abs(r[6])<.1&&r[1]<5&&!r[23])
  const fixed=s.buildings[2].parts[0]
  for(const mode of ['vine','bloom']){
    s.step(1/30,{...f,mode,x:fixed.x,y:fixed.y,z:fixed.z})
    assert.equal(fixed.health,1)
  }
  rocks.dispose()
})
test('Lifting the bottom rock wakes the unsupported top without a terrain edit',()=>{
  const w=flat(),rocks=rock(w)
  w.height=()=>0
  const data=rocks.save(),lower=data.rows[0]
  lower.splice(0,24,100,.5,100,0,0,0,0,.5,.5,.5,1,.5,1,0,0,0,1,1,0,0,.17,1,0,0)
  const top=lower.slice();top[1]=1.5
  data.rows.push(top)
  rocks.restore(data)
  for(let i=0;i<20;i++)rocks.step(1/30,{mode:'gather',x:100+Math.min(4,.35*i),y:.5,z:100,radius:.65,strength:1})
  assert.equal(rocks.captured,1)
  assert(rocks.save().rows[1][1]<.55)
  assert.equal(w.version,0)
  rocks.dispose()
})
test('A saturated blast relaunches resting pieces instead of deleting them',()=>{
  const w=flat(),rocks=rock(w)
  w.height=()=>0
  const data=rocks.save()
  data.rows=Array.from({length:192},(_,i)=>[100+i%12,.45,100+Math.floor(i/12),0,0,0,0,.42,.41,.4,1,.43,1,0,0,0,1,1,0,0,.17,1,0,0])
  rocks.restore(data)
  assert.equal(rocks.blast(106,0,108,24,1),0)
  assert.equal(rocks.count,192)
  assert.equal(rocks.moving,192)
  assert(rocks.save().rows.every(r=>r[4]>0&&r[21]===0))
  rocks.dispose()
})

test('Sleeping masonry and stones stay above lake ice and sink when the ice melts',()=>{
  const w=flat(),p=loose(w),rocks=rock(w)
  w.water.frozen=()=>true
  for(let i=0;i<90;i++){w.structures.step(1/30);rocks.step(1/30)}
  assert.equal(w.structures.moving+rocks.moving,0)
  assert(p.y>0&&rocks.save().rows[0][1]>0)
  w.water.frozen=()=>false
  w.water.revision++
  for(let i=0;i<60;i++){w.structures.step(1/30);rocks.step(1/30)}
  assert(p.y<-3&&rocks.save().rows[0][1]<-3)
  rocks.dispose()
})

test('Still timber floats, follows a new current and settles after the flow stops',()=>{
  const w=flat(),p=loose(w,true)
  for(let i=0;i<180;i++)w.structures.step(1/30)
  assert.equal(w.structures.moving,0)
  assert(Math.abs(p.y)<.5)
  // Open water has a current even when depth and revision stay unchanged.
  w.water.current=(x,z,out)=>{out.x=2;out.z=-1}
  for(let i=0;i<45;i++)w.structures.step(1/30)
  assert(p.x>102&&p.z<99)
  w.water.current=(x,z,out)=>{out.x=out.z=0}
  w.water.revision++
  for(let i=0;i<120;i++)w.structures.step(1/30)
  assert.equal(w.structures.moving,0)
  assert(Math.abs(p.y)<.5)
})

test('A wheel coasts after a gust and reverses under opposing wind',()=>{
  const s=flat().structures,b=s.buildings.find(b=>b.kind==='vane')
  const f={x:b.x,y:b.y+b.hub,z:b.z,radius:7,strength:1,mode:'push',dx:-b.s,dz:-b.c}
  for(let i=0;i<10;i++)s.step(1/30,f)
  const peak=b.omega
  s.step(1/30)
  assert(peak>b.omega&&b.omega>.21)
  for(let i=0;i<18;i++)s.step(1/30,{...f,dx:b.s,dz:b.c})
  assert(b.omega<0)
})

test('Fast projectiles respect thin vaults, world edges and the remaining time after a wall hit',()=>{
  const w=flat(),p=loose(w)
  w.strata={ceiling:()=>3,floor:(x,z,y)=>y>3?3.2:0}
  p.vy=80
  moveBody(w,p,.04,.2)
  assert.equal(p.y,2.8)
  assert(p.vy<0)
  Object.assign(p,{y:4,vy:-80})
  moveBody(w,p,.04,.2)
  assert(Math.abs(p.y-3.4)<1e-6)
  Object.assign(p,{x:1,y:6,vy:0,vx:-35})
  moveBody(w,p,.04,.2)
  assert(p.x===0&&p.vx>0)
  Object.assign(p,{x:100,vx:40,flight:1})
  w.projectile=p=>{p.x+=1;p.remaining=.5;p.vx=-10;p.flight=0}
  moveBody(w,p,.05,.2)
  assert.equal(p.x,100.75)
})

test('A rotated cottage blocks its walls while leaving the adjacent street passable',()=>{
  const s=flat().structures,b=s.buildings[2]
  const at=d=>({x:b.x+b.s*d,z:b.z+b.c*d,y:b.y+1})
  const street=at(b.halfZ+1)
  assert.equal(s.pushOut(street),false)
  const wall=at(b.halfZ-.1)
  assert.equal(s.pushOut(wall),true)
  assert(Math.abs(Math.hypot(wall.x-b.x,wall.z-b.z)-b.halfZ-.4)<1e-6)
})

test('Timber takes heat faster than stone and flooded walls resist fire',()=>{
  const w=flat(),s=w.structures,b=s.buildings[2],stone=b.parts[0]
  const wood=b.parts.find(p=>p.color===0x63412e)
  const f={mode:'fire',x:b.x,y:b.y+1,z:b.z,radius:10,strength:1}
  s.step(1/30,f)
  assert(wood.health<stone.health&&stone.health<1)
  const health=wood.health
  w.water.level=()=>20
  s.step(1/30,f)
  assert.equal(wood.health,health)
})

test('Timber stores frost before taking heat and restores its finish on repair',()=>{
  const w=flat(),s=w.structures,b=s.buildings[2],wood=b.parts.find(p=>p.color===0x63412e)
  const scene=new T.Scene()
  s.attach(T,scene)
  const batch=s.batches[wood.shape].mesh,color=new T.Color()
  const tint=()=>{batch.getColorAt(wood.id,color);return color.getHex()}
  const base=tint(),field={mode:'ice',x:wood.x,y:wood.y,z:wood.z,radius:8,strength:1}
  for(let i=0;i<14;i++)s.step(1/30,field)
  assert(wood.frost>.8&&wood.health===1&&s.chilled>0)
  assert.notEqual(tint(),base)
  const saved=JSON.parse(JSON.stringify(s.save()))
  const other=flat().structures
  other.restore(saved)
  assert.equal(other.parts[s.parts.indexOf(wood)].frost,wood.frost)
  field.mode='fire'
  for(let i=0;i<6;i++)s.step(1/30,field)
  assert(wood.frost>0&&wood.frost<.75&&wood.health===1&&wood.scorch===0)
  for(let i=0;i<12;i++)s.step(1/30,field)
  assert(wood.frost===0&&wood.scorch>0&&wood.health<1)
  assert.notEqual(tint(),base)
  s.repair(b.x,b.z,8)
  assert.equal(tint(),base)
  assert.equal(wood.frost+wood.scorch,0)
  s.dispose()
})

test('A frozen section chips at lower impact energy and thaws over time',()=>{
  const w=flat(),s=w.structures,p=s.buildings[0].parts[0]
  w.height=()=>12
  const field={mode:'ice',x:p.x,y:p.y,z:p.z,radius:3,strength:1}
  for(let i=0;i<14;i++)s.step(1/30,field)
  const control=flat()
  control.height=w.height
  control.structures.damage(p.x,p.y,p.z,1,.19)
  s.damage(p.x,p.y,p.z,1,.19)
  assert.equal(control.structures.buildings[0].parts[0].state,0)
  assert.notEqual(p.state,0)
  for(let i=0;i<190;i++)s.step(.1)
  assert.equal(s.chilled,0)
  assert.equal(p.frost,0)
})

test('A floating beam reaches the same waterline at low and high frame rates',()=>{
  const levels=[]
  for(const hz of [15,60,144]){
    const w=flat(),p=loose(w,true)
    w.water.current=(x,z,out)=>{out.x=out.z=0}
    for(let i=0;i<5*hz;i++)w.structures.step(1/hz)
    assert.equal(w.structures.moving,0)
    levels.push(p.y)
  }
  assert(Math.max(...levels)-Math.min(...levels)<.02)
})

test('A heavy stone wakes a resting plank and transfers momentum without adding energy',()=>{
  const w=flat(),s=w.structures,a=loose(w),b=loose(w,true)
  assert(a.mass>b.mass)
  a.vx=12
  b.x=a.x+a.radius+b.radius-.02
  b.state=3
  const momentum=a.mass*a.vx,energy=a.mass*a.vx**2
  s.head.fill(-1)
  s._contact(a,s.parts.indexOf(a))
  s._contact(b,s.parts.indexOf(b))
  assert.equal(b.state,a.state)
  assert(b.vx>a.vx)
  assert(Math.abs(a.mass*a.vx+b.mass*b.vx-momentum)<1e-8)
  assert(a.mass*a.vx**2+b.mass*b.vx**2<energy)
})
