import test from 'node:test'
import assert from 'node:assert/strict'
import {createNature} from '../src/nature.js'
import {watershed} from '../src/watershed.js'
import {snare} from '../src/throw.js'

// A level floodplain on the same 2 m lattice as Wild, without a renderer.
// Keep the real watershed so wetness, ice, currents and fire are shared.
function plain(height=2){
 const n=49,heights=new Float32Array(n*n).fill(height),marked=new Set()
 const key=(x,z)=>Math.round(x/2)+n*Math.round(z/2)
 const ripples=[],visits=[],growth=[],notes=[]
 const w={cols:n,rows:n,size:96,depth:96,heights,base:heights.slice(),version:0,
  height:(x,z)=>heights[key(x,z)],clearAt:()=>false,mark:i=>marked.add(i),
  ripple:(...v)=>ripples.push(v),attract:(...v)=>visits.push(v)}
 const water=w.water=watershed(w)
 const nature=createNature(null,null,w,{nourish:(...v)=>growth.push(v)})
 const p={x:36,y:Math.max(height,0),z:48}
 const g={p,period:0,note:v=>notes.push(v)}
 const cast=(id,x=48,z=48)=>nature.cast(id,{x,y:0,z},20,1,g)
 const sites=id=>nature.save().filter(s=>s.id===id)
 let t=0
 function step(mode='idle',extra={}){
  const f={mode,strength:mode==='idle'?0:1,radius:16,dx:1,dz:0,x:48,y:Math.max(height,0),z:48,...extra}
  t+=.05
  nature.step(.05,t,p,f,g.period)
  return f
 }
 return {w,water,nature,p,g,cast,sites,step,marked,key,ripples,visits,growth,notes}
}

test('Wellspring extinguishes a fire, stops under ice, and resumes after thaw',()=>{
 const {water,cast,step,sites,growth,visits}=plain()
 water.heat(48,48,2,1)
 assert.equal(water.fire.size,1)
 assert(cast('spring'))
 assert.equal(water.fire.size,0)
 const level=water.level(48,48)
 assert(level>2)
 water.freeze(48,48,2)
 for(let i=0;i<12;i++)step()
 assert(sites('spring')[0].frozen)
 assert.equal(water.level(48,48),level)
 assert.equal(growth.length,1)
 water.thaw(48,48,2)
 for(let i=0;i<12;i++)step()
 assert(!sites('spring')[0].frozen)
 assert(water.level(48,48)>level)
 assert(growth.length>1&&visits.length>0)
})

test('Aurora updraft falls off at altitude, recharges locally and gently thaws ice at night',()=>{
 const {water,nature,p,g,cast,step,sites}=plain(-1)
 water.freeze(p.x,p.z,6,5)
 cast('aurora')
 assert.equal(g.period,2)
 for(let i=0;i<30;i++)step()
 assert(nature.lift(p)>.9)
 assert.equal(nature.lift({...p,y:30}),0)
 assert.equal(nature.lift({...p,x:90}),0)
 assert(water.frozen(p.x,p.z))
 const light=nature.aurora,before=sites('aurora')[0].life
 assert(light>0)
 nature.charge(92,92,5)
 assert.equal(sites('aurora')[0].life,before)
 nature.charge(p.x,p.z,4)
 assert(sites('aurora')[0].life>before)
 for(let i=0;i<8;i++)step()
 assert(nature.aurora>light)
 assert(water.liquid(p.x,p.z))
 assert.equal(water.fire.size,0)
 g.period=0
 step()
 assert.equal(nature.aurora,0)
 assert.equal(nature.lift(p),0)
 p.x+=12
 cast('aurora')
 assert.equal(sites('aurora').length,1)
 assert.equal(sites('aurora')[0].x,p.x)
})

test('Moon lilies ride wave currents and gusts, leave wakes and lock to ice',()=>{
 const {water,cast,step,sites,ripples,visits,nature}=plain(-1)
 cast('lanterns')
 const first=()=>sites('lanterns')[0]
 assert(visits.length>0)
 water.splash(46,48,8,1)
 step()
 assert(first().vx>.2)
 for(let i=0;i<12;i++)step('push')
 const {x,z}=first()
 assert(x>49)
 assert(ripples.length>0)
 water.freeze(x,z,4)
 step('push')
 assert.deepEqual([first().x,first().z,first().vx,first().vz],[x,z,0,0])
 water.thaw(x,z,4)
 step('whirl',{x:x-3,z})
 assert(first().vz>0)
 nature.charge(x,z,4)
 assert.equal(first().energy,1)
 const life=first().life
 step('fire')
 assert(first().life<life-1)
})

test('A frozen channel isolates distant lilies from a conducting strike until the ice melts',()=>{
 const {water,nature,cast,sites,step}=plain()
 for(let x=28;x<=48;x+=2)water.rain(x,48,2,.5)
 cast('lanterns')
 // The central lily is out of direct reach. Only a secondary arc can hit it.
 const strike=()=>{
  nature.charge(28,48,18)
  water.conduct(28,48,19.68,(x,y,z)=>nature.charge(x,z,4))
 }
 const charged=()=>sites('lanterns')[0].energy>0
 water.freeze(36,48,2)
 strike()
 assert(!charged())
 water.thaw(36,48,2)
 strike()
 assert(charged())
 for(let i=0;i<50;i++)step()
 assert(!charged())
})

test('Briar nets select the nearest patch, slow flying stone, yield to rain and burn away',()=>{
 const {water,cast,step,sites,growth}=plain()
 cast('vine',28)
 cast('vine',56)
 let field
 for(let i=0;i<10;i++)field=step()
 assert.equal(field.mode,'vine')
 assert.equal(field.x,28)
 const body={mass:2,vx:10,vy:5,vz:8,spin:3,flight:1}
 snare(body,.05,field.strength)
 assert(body.vx<10&&body.vz<8&&body.vy<5&&body.spin<3)
 assert.equal(body.flight,0)
 const before=sites('vine')[0].life
 for(let i=0;i<9;i++)assert.equal(step('rain',{x:28}).mode,'rain')
 assert(sites('vine')[0].life>before)
 assert(growth.length>2)
 water.heat(28,48,3,1)
 assert.equal(step().x,56)
 for(let i=0;i<20;i++)step()
 assert.deepEqual(sites('vine').map(s=>s.x),[56])
})

test('Prism reef raises editable ground, avoids protected samples and loses broken crystals',()=>{
 const {w,water,cast,sites,step,key,marked,ripples}=plain(-2)
 w.clearAt=x=>x===44
 w.strata={ceiling:x=>x===52?3:Infinity}
 water.freeze(48,48,4)
 cast('reef')
 assert.equal(w.version,1)
 assert(marked.has(key(48,48)))
 assert(!water.frozen(48,48))
 assert(w.height(48,48)>0&&ripples.length>0)
 for(const x of [44,52])assert.equal(w.height(x,48),-2)
 for(const k of marked)assert(w.heights[k]<=w.base[k]+10)
 const count=sites('reef').length
 assert(count>1)
 w.heights[key(48,48)]=-2
 step()
 assert.equal(sites('reef').length,count-1)
})

test('A reef cannot bridge deep water or stack a tower directly under the caster',()=>{
 const deep=plain(-12)
 deep.cast('reef')
 assert.equal(deep.marked.size,0)
 assert.equal(deep.w.version,0)
 assert(deep.notes.length>0)
 const {cast,p,sites}=plain()
 cast('reef',p.x,p.z)
 const reef=sites('reef')
 assert.equal(new Set(reef.map(s=>[s.x,s.z].join(','))).size,reef.length)
})

test('Nature checkpoints are bounded, detached and resilient to invalid sites',()=>{
 const {cast,nature,step}=plain()
 assert.equal(cast('unknown'),false)
 for(let i=0;i<8;i++)cast('lanterns')
 cast('vine')
 cast('reef')
 step('push')
 const saved=nature.save()
 assert(saved.length<=80&&saved.length>0)
 const copy=JSON.parse(JSON.stringify(saved))
 nature.restore(null)
 assert.deepEqual(nature.save(),[])
 nature.restore([null,...copy])
 copy[0].x=-4
 assert.deepEqual(nature.save(),saved)
 const s=saved[0]
 nature.restore([null,{...s,life:0},{...s,x:99},{...s,vx:NaN},{...s,id:'unknown'},
  {...s,id:'reef',anchor:undefined},{...s,r:0},{...s,energy:2},{...s,age:-1},s])
 assert.deepEqual(nature.save(),[s])
})
