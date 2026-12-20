// A second solid interval above a carved passage. Empty columns cost nothing.
// Each entry is a complete two-metre cell. The original roof can be blasted
// open from above or below, and carries the player while they walk above it.
import {COLS as n, ROWS} from './grid.js'
const key=(x,z)=>Math.floor(z/2)*n+Math.floor(x/2)
const lim=(v,a,b)=>Math.min(b,Math.max(a,v))
function at(cell,s,x,z){
 const a=x*.5%1,b=z*.5%1
 return a+b<1?cell[s]*(1-a-b)+a*cell[s+1]+b*cell[s+2]:
  cell[s+3]*(a+b-1)+(1-b)*cell[s+1]+(1-a)*cell[s+2]
}
export function createStrata(T,scene,w){
 const cells=new Map()
 const offsets=[0,1,n,n+1]
 let mesh=null
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true})
 function build(){
  if(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh=null}
  if(!cells.size)return
  const g=new T.BufferGeometry(),pos=[],col=[],idx=[]
  const tone=new T.Color()
  for(const [k,h] of cells){
   const x=k%n*2,z=Math.floor(k/n)*2
   function face(a,b,c,d,color){
    const base=pos.length/3
    tone.setHex(color).multiplyScalar(.88+.12*Math.sin(k*732.12))
    for(const i of [a,b,c,d]){
     pos.push(x+2*(i&1),h[i],z+(i&2));col.push(tone.r,tone.g,tone.b)
    }
    idx.push(base,base+1,base+2,base+2,base+1,base+3)
   }
   face(0,2,1,3,w.biome==='snow'?0xcad6dd:w.biome==='dunes'?0xca9159:0x8e9262)
   face(4,5,6,7,0x655343)
   if(!cells.has(k-1))face(0,4,2,6,0x847258)
   if(!cells.has(k+1))face(1,3,5,7,0x89745d)
   if(!cells.has(k-n))face(0,1,4,5,0x847258)
   if(!cells.has(k+n))face(2,6,3,7,0x877058)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.setIndex(idx);g.computeVertexNormals()
  mesh=new T.Mesh(g,mat);mesh.castShadow=true;mesh.receiveShadow=true;mesh.name='Exposed strata';scene.add(mesh)
 }
 function bore(q,dir,radius){
  const span=Math.min(92,24+1.85*radius),radiusM=lim(radius*.29,4,10)
  const length=Math.hypot(dir.x,dir.z)||1,u=dir.x/length,v=dir.z/length
  const x=q.x-u*6,z=q.z-v*6,y=Math.max(.1,q.y-2.4)
  const ex=x+u*span,ez=z+v*span,grade=lim(dir.y*.24,-.14,.14)
  const h=w.heights,lo=new Map(),top=new Map()
  const boundary=(a,b,side,span=n)=>lim(Math.floor(((side>0?Math.max(a,b):Math.min(a,b))+side*(radiusM+2))/2),1,span-2)
  const left=boundary(x,ex,-1),right=boundary(x,ex,1)
  const front=boundary(z,ez,-1,ROWS),back=boundary(z,ez,1,ROWS)
  for(let j=front;j<=back;j++)for(let i=left;i<=right;i++){
   const k=j*n+i,dx=i*2-x,dz=j*2-z,along=lim(dx*u+dz*v,0,span)
   const side=Math.hypot(dx-along*u,dz-along*v)
   if(side>=radiusM)continue
   const arc=Math.sqrt(1-(side/radiusM)**2),floor=Math.max(.1,y+grade*along+1.4*(1-arc))
   // Village clearings exclude plants, not excavation. The rock interval
   // below a footing can carry it until the ceiling is actually breached.
   if(h[k]<=floor)continue
   top.set(k,h[k]);lo.set(k,floor+1.8+radiusM*.7*arc)
   h[k]=floor;w.mark(k)
  }
  if(!top.size)return false
  for(const [k] of top){
   if(!offsets.every(o=>top.has(k+o)&&top.get(k+o)>lo.get(k+o)+.7))continue
   cells.set(k,[...offsets.map(o=>top.get(k+o)),...offsets.map(o=>lo.get(k+o))])
  }
  w.version++;build();return true
 }
 function blast(x,y,z,r,repair=false){
  let removed=0
  for(const [k,h] of cells){
   if((x-k%n*2-1)**2+(z-Math.floor(k/n)*2-1)**2>r*r)continue
   if(!repair&&(y+r<h[4]||y-r>h[0]))continue
   cells.delete(k);removed++
  }
  if(removed){build();w.version++}
  return removed
 }
 function floor(x,z,y){
  const c=cells.size?cells.get(key(x,z)):null
  return c&&y>at(c,4,x,z)?at(c,0,x,z):w.height(x,z)
 }
 function ceiling(x,z){
  const c=cells.size?cells.get(key(x,z)):null
  return c?at(c,4,x,z):Infinity
 }
 function restore(list){
  cells.clear()
  if(Array.isArray(list))for(const [k,h] of list)if(Number.isInteger(k)&&k>=0&&k<n*ROWS&&Array.isArray(h)&&h.length===8&&h.every(Number.isFinite))cells.set(k,h)
  build()
 }
 return {bore,blast,floor,ceiling,save:()=>Array.from(cells),restore,get count(){return cells.size}}
}
