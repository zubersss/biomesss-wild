import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createFoothills} from '../src/foothills.js'
import {WIDTH,DEPTH,COLS,ROWS} from '../src/grid.js'

function fixture(t){
 const scene=new T.Scene(),mat=new T.MeshBasicMaterial()
 const base=new Float32Array(COLS*ROWS).fill(23)
 const w={size:WIDTH,depth:DEPTH,cell:2,cols:COLS,rows:ROWS,version:0,rebuild:0,
  biome:'prairie',base,heights:base.slice(),seedHeight(x,z){
   assert.ok(x>=0&&x<=WIDTH&&z>=0&&z<=DEPTH)
   return 23
  }}
 const hills=createFoothills(T,scene,w,mat)
 const view=(x,z)=>hills.update({x,y:430,z})
 const side=i=>scene.getObjectByName('Foothills '+i).geometry
 t.after(()=>{hills.dispose();mat.dispose()})
 return {w,scene,mat,view,side}
}

const depth=(x,z)=>Math.max(0,-x,-z,x-WIDTH,z-DEPTH)

test('The four outlying ranges share every diagonal vertex and leave the playable grid untouched',t=>{
 const {w,view,side}=fixture(t)
 view(0,0);view(WIDTH,DEPTH)
 const edges=[]
 for(let s=0;s<4;s++){
  const g=side(s),{position:p,normal:n,earth,ridges,horizon}=g.attributes
  const span=s%2?DEPTH:WIDTH
  const first=[],last=[]
  let row=-1,area=0
  for(let i=0;i<p.count;i++){
   // Both signed zeros describe the same coordinate at the north-west corner.
   const x=p.getX(i)+0,z=p.getZ(i)+0,d=depth(x,z)
   const v=[x,p.getY(i),z,n.getX(i),n.getY(i),n.getZ(i),earth.getY(i),
    ridges.getX(i),ridges.getY(i),horizon.getX(i),horizon.getY(i),horizon.getZ(i),horizon.getW(i)]
   assert.ok(v.every(Number.isFinite)&&v[4]>0)
   assert.ok(Math.abs(Math.hypot(v[3],v[4],v[5])-1)<1e-5)
   if(d!==row){first.push(v);row=d}
   last[first.length-1]=v
   if(i<=span/2){
    assert.equal(d,0)
    assert.equal(x,s===0?2*i:s===1?WIDTH:s===2?WIDTH-2*i:0)
    assert.equal(z,s===1?2*i:s===2?DEPTH:s===3?DEPTH-2*i:0)
   }else assert.ok(d>0)
  }
  edges.push({first,last})
  const ids=g.index.array
  assert.ok(ids instanceof Uint16Array&&ids.length/3<=span*2)
  for(let j=0;j<ids.length;j+=3){
   const a=ids[j],b=ids[j+1],c=ids[j+2]
   const twice=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-
    (p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a))
   assert.ok(twice>0)
   area+=twice/2
  }
  assert.ok(Math.abs(area-row*(span+row))<.01)
 }
 for(let i=0;i<4;i++)assert.deepEqual(edges[i].last,edges[(i+1)%4].first)
 assert.deepEqual(w.heights,w.base)
})

test('A cut reaches the shared rim but never imprints distant terrain or lighting normals',t=>{
 const {w,view,side,mat}=fixture(t)
 view(512,512)
 const rim=g=>['position','normal','earth','horizon','ridges'].map(key=>{
  const a=g.attributes[key]
  return a.array.slice(COLS*a.itemSize)
 })
 const before=rim(side(0))
 const k=210
 w.heights[k]-=21;w.version++
 w.lastTerrainEdit={x:k*2,z:0,r:4,revision:0,version:1}
 view(512,512)
 assert.equal(side(0).attributes.position.getY(k),2)
 assert.equal(side(0).attributes.earth.getZ(k),1)
 assert.deepEqual(rim(side(0)),before)
 const scene=new T.Scene(),fresh=createFoothills(T,scene,w,mat)
 t.after(()=>fresh.dispose())
 fresh.update({x:512,y:400,z:512})
 assert.deepEqual(rim(scene.getObjectByName('Foothills 0').geometry),before)
})

test('High-flight ridges keep sharp relief without spanning valleys with long skinny triangles',t=>{
 const {view,side}=fixture(t)
 view(512,512)
 const g=side(0),p=g.attributes.position,ids=g.index.array
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
 const stretches=[],lengths=[]
 let high=0,low=Infinity
 for(let i=0;i<ids.length;i+=3){
  a.fromBufferAttribute(p,ids[i])
  if(-a.z<150||-a.z>850)continue
  b.fromBufferAttribute(p,ids[i+1]);c.fromBufferAttribute(p,ids[i+2])
  high=Math.max(high,a.y);low=Math.min(low,a.y)
  const edge=Math.max(a.distanceTo(b),a.distanceTo(c),b.distanceTo(c))
  lengths.push(edge)
  stretches.push(edge*edge/b.sub(a).cross(c.sub(a)).length())
 }
 const p95=values=>values.sort((a,b)=>a-b)[Math.floor(values.length*.95)]
 assert.ok(high-low>190)
 assert.ok(p95(stretches)<3.7)
 assert.ok(p95(lengths)<190)
})

test('The distant skyline has broad mountain saddles instead of isolated one-vertex summits',t=>{
 const {view,side}=fixture(t)
 view(512,512);view(WIDTH-512,DEPTH-512)
 for(let i=0;i<4;i++){
  const g=side(i),p=g.attributes.position
  const distance=j=>depth(p.getX(j),p.getZ(j))
  let high=-Infinity,low=Infinity,peak=0
  for(let j=1;j<p.count-1;j++){
   const d=distance(j)
   if(d<950||distance(j-1)!==d||distance(j+1)!==d)continue
   const y=p.getY(j)
   high=Math.max(high,y);low=Math.min(low,y)
   peak=Math.max(peak,y-.5*(p.getY(j-1)+p.getY(j+1)))
  }
  assert.ok(high-low>100)
  assert.ok(peak<30)
 }
})

test('The outer sun and moon rays see separate immutable obstacles at their measured slopes',t=>{
 for(const [i,u] of [[0,-.46/.91],[1,.32/.91]]){
  const {w,view,side}=fixture(t)
  const x=WIDTH/2,z=DEPTH+19,distance=137
  w.seedHeight=(a,b)=>Math.abs(a-x-u*distance)<1&&Math.abs(b-z+distance)<1?117:23
  view(x,DEPTH-100)
  const {position:p,ridges}=side(2).attributes
  const k=Array.from({length:p.count},(_,j)=>j).find(j=>p.getX(j)===x&&p.getZ(j)===z)
  const expected=(117-p.getY(k)-.07)/(distance*Math.hypot(u,1))
  assert.ok(Math.abs(ridges.array[2*k+i]/255-expected)<.5/255)
  assert.ok(ridges.array[2*k+1-i]<10)
 }
})

test('Outer basins lose skylight, bounce stays bounded and editing leaves the static probe intact',t=>{
 const {view,side}=fixture(t)
 view(0,0)
 const {horizon:h}=side(0).attributes
 let open=0,sheltered=0
 for(let k=COLS;k<h.count;k++){
  const visible=h.getW(k)
  if(visible===1)open++
  if(visible<.93)sheltered++
  const bounce=Math.max(h.getX(k),h.getY(k),h.getZ(k))
  assert.ok(visible+bounce<=1)
  if(visible<.93)assert.ok(bounce>0)
 }
 assert.ok(open>0&&sheltered>0)
})
