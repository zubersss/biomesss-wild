import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {World} from '../src/world.js'
import {createStrata} from '../src/strata.js'
test('Bore leaves a walkable floor, intact roof and independent upper collision after reload',()=>{
 const w=new World(),s=createStrata(T,new T.Scene(),w)
 const q={x:184,z:220,y:12}
 w.heights.fill(56);w.base.fill(56)
 s.bore(q,{x:0,y:0,z:-1},20)
 assert(s.count>10)
 assert(s.ceiling(184,202)>14)
 assert(s.floor(184,202,10)<11)
 assert.equal(s.floor(184,202,60),56)
 const save=JSON.parse(JSON.stringify({t:s.save(),w:w.save()}))
 const hit=s.blast(184,19,202,10)
 assert(hit>0);assert(s.floor(184,202,60)<11)
 w.restore(save.w);s.restore(save.t)
 assert.equal(s.floor(184,202,60),56)
 assert(s.floor(184,202,10)<11)
})
