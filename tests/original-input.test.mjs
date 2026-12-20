import assert from 'node:assert/strict'
import test from 'node:test'
import {catalog,schools} from '../src/controls.js'
import {castInput,pages,blades,SPELLS,rangeFor} from '../src/power-pad.js'

test('Only original powers, with ten bases, three blades and the nine hand-cast spells',()=>{
 const ids='whirl push fire fireball out rain gather lift crush hole fields ice storm orb mist bloom grow heal giant slow rewind space dash split slash light day localday localnight clear guard door loop shear sun bolt lance wave keep'.split(' ')
 assert.deepEqual([...catalog.keys()].sort(),ids.sort())
 assert.equal(schools.flatMap(s=>s.slice(4)).length,ids.length)
 assert.deepEqual(pages.map(page=>page.map(row=>row[1])),[
  ['whirl','fire','rain','gather','ice'],['storm','mist','bloom','slow','space']
 ])
 assert.deepEqual(blades.map(row=>row[1]),['dash','split','slash'])
 assert.deepEqual(SPELLS.map(s=>s.key),['guard','door','loop','shear','sun','bolt','lance','wave','keep'])
 for(const spell of SPELLS){
  assert.equal(catalog.get(spell.key).title,spell.name)
  assert.equal(catalog.get(spell.key).color,spell.tint)
 }
})

function fixture(key){
 let elapsed=0
 const steps=[],casts=[],releases=[]
 const g={key,cast(base,time,send,id){
  assert.equal(time,Infinity);assert.equal(send,false)
  casts.push([base,id]);g.casting=true
 },steer:v=>steps.push(v),release(flick,gesture){
   releases.push({flick,gesture});g.casting=false
 },cancel(){g.casting=false}}
 const pad=castInput(g,()=>elapsed)
 return {steps,casts,releases,g,pad,tick:ms=>elapsed+=ms}
}

test('Double starts after release, requires a short first tap, and is consumed exactly once',()=>{
 for(const [base,id] of Object.entries({fire:'out',gather:'fields',storm:'orb',bloom:'heal',light:'day'})){
  const {pad,tick,casts}=fixture(base)
  pad.begin();tick(239);pad.finish()
  tick(349);pad.begin();pad.finish()
  tick(10);pad.begin();tick(240);pad.finish()
  pad.begin();pad.finish();tick(350);pad.begin();pad.finish()
  assert.deepEqual(casts.map(c=>c[1]),[base,id,base,base,base])
 }
})

test('Gravity and Storm defer the first impact and cancel it before the alternate cast',()=>{
 for(const [key,variant] of [['gather','fields'],['storm','orb']]){
  const {pad,g,tick}=fixture(key),order=[]
  const {cast,release}=g
  g.cast=(...args)=>{order.push(args[3]);cast(...args)}
  g.release=(...args)=>{order.push(g.deferTap?'queue':'release');release(...args)}
  g.cancelTap=()=>order.push('cancel')
  pad.begin();tick(239);pad.finish()
  assert.equal(g.deferTap,false);assert.equal(g.casting,false);assert.equal(pad.id,'')
  tick(349);pad.begin();tick(30);pad.finish()
  assert.deepEqual(order,[key,'queue','cancel',variant,'release'])
  assert.equal(g.deferTap,false)
 }
})

test('Holds, throws, other powers and expired double windows leave prior impacts alone',()=>{
 const {pad,g,tick}=fixture('gather'),flags=[]
 const {release}=g
 g.release=(...args)=>{flags.push(g.deferTap);release(...args)}
 g.cancelTap=()=>assert.fail('Unrelated tap cancelled')
 pad.begin();tick(240);pad.finish()
 pad.begin();pad.move(1,0);pad.finish()
 pad.begin();pad.finish();tick(350);pad.begin();pad.finish()
 g.key='fire';pad.begin();pad.finish();pad.begin();pad.finish()
 assert.deepEqual(flags,[false,false,true,true,false,false])
})

test('A short early stroke stays early while held. Recenter stops steering, the next send starts at 450 ms',()=>{
 for(const id of ['whirl','gather','bloom','fire','slow','space','ice','storm','rain','mist']){
  const {pad,steps,tick,releases}=fixture(id)
  pad.begin();tick(449);pad.move(0,-.32)
  assert.equal(steps.length,0)
  pad.move(.6,0);tick(1);pad.move(.17,0)
  assert(steps[0].early&&steps[1].early&&steps[1].send)
  assert.equal(steps[0].angle,Math.PI/2)
  pad.move(0,.16);assert.deepEqual(steps[2],{id,angle:0,early:false,send:false,strength:0})
  pad.move(0,-1.35);pad.finish()
  assert.deepEqual(releases,[{flick:true,gesture:{id,angle:0,early:false,send:true,strength:1}}])
 }
})

test('Cancelled casts, changed powers and completed drags never arm a double',()=>{
 const {pad,g,casts,releases}=fixture('fire')
 pad.begin();assert.equal(pad.begin(),false);pad.cancel()
 pad.begin();pad.move(0,-1);pad.finish()
 pad.begin();pad.finish();g.key='light';pad.begin();pad.finish();pad.cancel()
 pad.begin();pad.finish()
 assert.equal(releases.length,4)
 assert(casts.every(([base,id])=>base===id))
})

test('Wide radii and sword settings do not leak into a different choice. The minimum is held by game logic',()=>{
 for(const id of ['whirl','rain','storm','bloom','ice','mist','slow']){
  assert.equal(rangeFor(id,0).radius,4)
  assert.equal(rangeFor(id,95).wideRadius,1500)
  assert.equal(rangeFor(id,95).whole,false)
  assert.equal(rangeFor(id,100).whole,true)
 }
 for(const id of ['fire','space','gather','guard','keep','light']){
  assert.deepEqual(rangeFor(id,100),{rangeKey:id,radius:50,wideRadius:0,swordReach:0,whole:false})
 }
 for(const [id,lo,hi] of [['dash',6,500],['split',4,1500],['slash',3,150]]){
  assert.equal(rangeFor(id,0).swordReach,lo)
  assert.equal(rangeFor(id,100).swordReach,hi)
  assert.equal(rangeFor(id,100).whole,id==='split')
  assert.equal(rangeFor(id,100).wideRadius,0)
 }
})
