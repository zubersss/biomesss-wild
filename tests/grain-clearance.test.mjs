import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three/webgpu'
import {createGrains} from '../src/grains.js'
import {watershed} from '../src/watershed.js'

function tray(enabled){
  const n=129,h=new Float32Array(n*n)
  for(let z=0;z<n;z++)for(let x=0;x<n;x++)h[x+n*z]=7+Math.sin(x*.1)+Math.cos(z*.14)
  const w={heightCalls:0,cols:n,rows:n,size:256,depth:256,biome:'prairie',version:0,rebuild:0,
    // Custom height functions without a known 2 m lattice always take the
    // exact path. Here both paths see precisely the same triangulated tray.
    heights:h,cell:enabled?2:undefined,
    height(x,z){
      this.heightCalls++
      const u=Math.max(0,Math.min(n-1,x*.5)),v=Math.max(0,Math.min(n-1,z*.5))
      const i=Math.min(n-2,u|0),j=Math.min(n-2,v|0),k=i+n*j
      const a=u-i,b=v-j
      if(a+b<=1)return h[k]+a*(h[k+1]-h[k])+b*(h[k+n]-h[k])
      return h[k+n+1]+(1-a)*(h[k+n]-h[k+n+1])+(1-b)*(h[k+1]-h[k+n+1])
    }}
  w.water=watershed(w)
  return w
}

test('Whirl and Gather skip airborne terrain probes without changing any grain state',async t=>{
  let seed
  t.mock.method(Math,'random',()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  async function run(enabled){
    seed=721
    const scene=new T.Scene(),world=tray(enabled),n=8192
    const bank=await createGrains(T,{},scene,world,n)
    const {position,grainMotion}=scene.children[0].geometry.attributes
    const p={x:128,y:9,z:128}
    const field={...p,radius:24,strength:1,dx:0,dy:0,dz:-1}
    const calls={},state=createHash('sha256')
    bank.emit(p.x,11,p.z,'grass',n,4)
    let tick=0
    for(const mode of ['gather','throw','whirl','drift']){
      field.mode=mode;field.y=mode==='whirl'?8:11
      world.heightCalls=0
      for(let i=0;i<40;i++){
        if(mode==='throw')field.z-=.42
        if(mode==='whirl')field.x+=.095
        bank.step(1/30,tick++/30,p,field)
        state.update(position.array);state.update(grainMotion.array)
      }
      calls[mode]=world.heightCalls
    }
    const counts=await bank.census()
    bank.dispose()
    return {calls,counts,state:state.digest('hex')}
  }
  const full=await run(false),fast=await run(true)
  assert.deepEqual(fast.counts,full.counts)
  assert.equal(fast.state,full.state)
  for(const mode of ['gather','whirl']){
    const before=full.calls[mode],after=fast.calls[mode]
    t.diagnostic(mode+' height() calls '+before+' -> '+after)
    assert(after<before*.7)
  }
})

test('Edited beds, inland ice, snow lifetime and fast sweeps retain exact contacts',async()=>{
  const scene=new T.Scene(),w=tray(true),bank=await createGrains(T,{},scene,w,2048)
  const {position:p,grainMotion:v}=scene.children[0].geometry.attributes
  const player={x:128,y:10,z:128}
  const seed=(i,x,y,kind,vx=0,life=20)=>{p.setXYZW(i,x,y,128,life);v.setXYZW(i,vx,0,0,kind+.56)}
  const step=()=>bank.step(.05,1,player)
  bank.emit(128,13,128,'wood',2048,0);step()
  const k=64+64*w.cols,bottom=w.heights[k]
  w.water.rain(128,128,5,7);w.water.freeze(128,128,4)
  seed(99,128,12,0);step()
  assert(p.getY(99)>bottom+6.9,'new ice supports sand')
  w.water.thaw(128,128,7,20)
  seed(99,128,12,0);seed(0,128,30,1,0,.001);step()
  assert(p.getY(99)<12,'sand can sink after the thaw')
  assert.equal(p.getW(0),0,'snow above water does not enter the persistent prefix')
  w.water.restore([])
  w.heights[k]=19;w.version++
  seed(99,128,14,0);step()
  assert(p.getY(99)>19,'raised ground is detected on its first frame')
  w.heights[k]=bottom;w.version++;step()
  // A narrow crest outside the cached square and a landing just inside.
  w.heights[k-14]=23;w.version++
  seed(99,96,14,10,180);step()
  assert(p.getX(99)<102&&p.getY(99)>19,'fast sweep retains its midpoint collision')
  bank.dispose()
})

test('An airborne patch reads at most its 27 by 27 samples only on a move or edit',async()=>{
  const scene=new T.Scene(),w=tray(true),p={x:128,y:30,z:128}
  let reads=0
  w.heights=new Proxy(w.heights,{get(a,k){if(typeof k==='string'&&/^\d+$/.test(k))reads++;return a[k]}})
  const bank=await createGrains(T,{},scene,w,4096)
  bank.emit(128,30,128,'leaf',4096,0)
  const step=()=>bank.step(1/30,.1,p)
  step();const first=reads
  assert(first>0&&first<=27*27)
  for(let i=0;i<15;i++){p.x+=.2;step()}
  assert.equal(reads,first)
  p.x+=8;step();assert.equal(reads,2*first)
  w.version++;step();assert.equal(reads,3*first)
  w.rebuild++;step();assert.equal(reads,4*first)
  bank.dispose()
})
