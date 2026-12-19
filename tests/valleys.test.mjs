import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {World} from '../src/world.js'
import {watershed} from '../src/watershed.js'
import {createLife} from '../src/life.js'
import {createRoots} from '../src/meadow.js'
import {COLS,ROWS,WIDTH,DEPTH,expandPairs} from '../src/grid.js'
import {createPetals} from '../src/petals.js'

function tray(){
 const w={cols:25,rows:23,size:48,depth:44,heights:new Float32Array(25*23).fill(10)}
 w.height=(x,z)=>w.heights[Math.round(x/2)+Math.round(z/2)*w.cols]
 w.water=watershed(w)
 return w
}
const volume=h=>h.save().reduce((sum,[,d])=>sum+4*d,0)
const near=(a,b)=>assert(Math.abs(a-b)<1e-5,a+' != '+b)

test('Rain drains into a cut, freezes, puts out fire and thaws',()=>{
 const w=tray(),h=w.water,k=10*25+10
 h.heat(20,20,2,1);assert.equal(h.fire.size,1)
 h.step(.1,{mode:'rain',x:20,y:11,z:20,radius:2,strength:1})
 assert.equal(h.fire.size,0)
 h.restore([]);w.heights[k+1]=6;h.rain(20,20,2,.6)
 h.freeze(20,20,2,2)
 h.step(.4);assert(h.frozen(20,20));near(volume(h),2.4);near(h.level(20,20),10.6)
 assert(h.heat(20,20,2,.06));assert(!h.frozen(20,20))
 h.step(1.5);assert(h.level(22,20)>6.25);assert(h.level(20,20)<=10.01)
 assert(h.save().every(([,d])=>d>=0))
})
test('Flow, directional wind and a gravity transfer conserve volume in a closed tray',()=>{
 const w=tray(),h=w.water
 h.rain(20,20,2,2)
 h.step(.1,{mode:'push',x:20,y:10,z:20,dx:1,dz:0,radius:4,strength:1})
 near(volume(h),8);assert(h.level(22,20)>h.level(18,20))
 const captured=h.take(20,20,6,3)
 near(captured,3);near(volume(h),5)
 assert(h.pour(36,32,4,captured));near(volume(h),8)
 assert(h.level(36,32)>10)
 h.freeze(36,32,4)
 near(h.take(36,32,4,3),0)
 const state=h.save()
 h.restore(JSON.parse(JSON.stringify(state)))
 assert.deepEqual(h.save(),state)
 h.splash(36,32,4,.8);assert(!h.frozen(36,32));near(volume(h),8)
})
test('The lake is an open reservoir, frost holds light objects and breaks under a fast strike',()=>{
 const w=new World(),h=w.water,s=w.structures
 const x=584,z=462
 assert(w.height(x,z)<0)
 near(h.take(x,z,6,12),12);near(volume(h),0)
 h.freeze(x,z,6,12)
 const stone={x,z,y:-.1,vy:-2,vx:0,vz:0,spin:0,radius:.6,color:0x776655}
 s.submerge(stone,.1,1/30)
 assert.equal(stone.y,0);assert(h.frozen(x,z))
 stone.y=-.2;stone.vy=-14;s.submerge(stone,.2,1/30)
 assert(!h.frozen(x,z));assert(stone.vy<0)
 const wood={...stone,color:0x63412e,y:-.6,vy:0}
 s.submerge(wood,-.6,1/30)
 assert(wood.vy>0)
})
test('All 15 old map areas remain editable and saves retain the old indices',()=>{
 assert.equal(WIDTH*DEPTH,15*1024**2)
 const w=new World()
 assert.equal(w.heights.length,COLS*ROWS)
 const original=w.height(510,514),k=257*513+255
 assert(w.restore({biome:'prairie',edits:[k,original-3]}))
 near(w.height(510,514),original-3)
 assert.deepEqual(expandPairs([511*512+3,9],512,COLS-1),[511*(COLS-1)+3,9])
 const x=WIDTH-18,z=DEPTH-16,y=w.height(x,z)
 w.damage(x,y,z,7,.71);const changed=w.height(x,z)
 assert(changed<y-.8);near(w.height(510,514),original-3)
 w.water.rain(x,z,5,.6)
 const saved=w.save();w.reset();near(w.height(x,z),y)
 w.restore(saved);near(w.height(x,z),changed);near(w.height(510,514),original-3)
 assert.deepEqual(w.water.save(),saved.water)
 const roots=createRoots(T,w)
 roots.brush(x,z,7,1,'damage');roots.follow({x,z})
 const m=((x/2&511)+(z/2&511)*512)*4
 assert.equal(roots.map.image.data[m+2],0)
 roots.follow({x:512,z:512})
 assert.equal(roots.map.image.data[m+2],255)
 roots.follow({x,z});assert.equal(roots.map.image.data[m+2],0)
 roots.map.dispose()
 const wheel=w.structures.buildings.find(b=>b.kind==='vane')
 const blade=wheel.blades[0],start=blade.y
 w.step(.06,{x:wheel.x,y:wheel.y+14,z:wheel.z,mode:'push',dx:.5,dz:0,strength:.8,radius:10})
 assert(wheel.omega>.21);assert.notEqual(blade.y,start)
 assert(w.slice(wheel.x,wheel.y+6,wheel.z,9)>0)
})
test('Restoring an old raised tower keeps detached pieces after inserting the wind wheels',()=>{
 const w=new World()
 w.raise(509,498);w.slice(509,w.height(509,498)+4,498,5)
 const s=w.structures,old=s.save(),offset=s.parts.length-s.spare-s.villageCount
 const last=s.summon.parts.at(-1)
 assert(last.state>0)
 old.buildings.splice(7,4)
 for(const pair of old.changed)if(pair[0]>=s.villageCount)pair[0]-=offset
 s.reset();s.restore(old)
 assert.equal(s.summon.parts.at(-1).state,last.state)
 assert.equal(s.summon.parts.at(-1).y,last.y)
})
test('Herd flees, habitat moves and passing a flower leaves its root intact',()=>{
 const w={size:WIDTH,depth:DEPTH,cols:COLS,rows:ROWS,height:()=>3,clearAt:()=>false,
  water:{level:()=>0,fire:new Map()},biome:'prairie'}
 const p={x:512,z:512,y:3},scene=new T.Scene(),life=createLife(T,scene,w),idle={mode:'idle',x:0,y:0,z:0,strength:0,radius:5}
 life.step(.03,0,p,idle,0)
 const a=life.actors.find(a=>a.kind==='hart'),x=a.x
 w.disturb(x-1,a.z,8,1);life.step(.04,.04,p,idle,0)
 assert(a.panic>0&&a.x>x)
 p.x=3850;p.z=3570;life.step(.04,.08,p,idle,0)
 assert(life.actors.some(a=>a.x>3800&&a.kind==='hart'))
 assert(scene.children[0].count>0&&scene.children[0].count<=640)
 assert(scene.children[0].instanceMatrix.array.every(Number.isFinite))
 const roots=createRoots(T,w)
 roots.brush(p.x,p.z,5,1,'wake')
 assert.deepEqual(roots.save(),[])
 const petals=createPetals(T,scene,w)
 petals.emit(p.x,4,p.z,0xff763d,60);petals.step(.03,.1,p,idle)
 assert.equal(scene.children[1].count,60)
 petals.step(8,8,p,idle);assert.equal(scene.children[1].count,0)
})
