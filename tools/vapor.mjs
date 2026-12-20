// Bake the continuous, periodic 3D water content field and three sunlight
// directions once. Sample spacing and transfer are in metres.
import {writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
const n=112,h=48,seed=7357,tex=new Uint8Array(n*h*n*4)
const lerp=(a,b,t)=>a+(b-a)*t,sat=x=>Math.min(1,Math.max(0,x))
const smooth=x=>x*x*(3-2*x)
const layers=[[4,2,.39],[8,3,.255],[16,6,.17],[32,12,.105],[64,24,.055],[112,36,.025]]
function hash(i,j,l,s){
 let t=Math.imul(i,374761393)^Math.imul(j,668265263)^Math.imul(l,1442695041)^Math.imul(s,31337)
 t=Math.imul(t^(t>>>13),1274126177)
 return ((t^(t>>>16))>>>0)/4294967296
}
function lattice(x,y,z,k,m,s){
 x*=k;y*=m;z*=k
 const a=Math.floor(x),b=(a+1)%k,c=Math.floor(y),d=(c+1)%m,e=Math.floor(z),f=(e+1)%k
 const u=smooth(x-a),v=smooth(y-c),w=smooth(z-e)
 const plane=l=>lerp(lerp(hash(a,c,l,s),hash(b,c,l,s),u),lerp(hash(a,d,l,s),hash(b,d,l,s),u),v)
 return lerp(plane(e),plane(f),w)
}
const index=(x,y,z)=>4*((z*h+y)*n+x)
let mean=0
for(let z=0;z<n;z++)for(let y=0;y<h;y++)for(let x=0;x<n;x++){
 const v=(y+.5)/h
 let f=0
 for(let j=0;j<layers.length;j++){
  const [k,m,a]=layers[j]
  f+=a*lattice((x+.5)/n,v,(z+.5)/n,k,m,seed+j)
 }
 const base=sat((f-.39-1.12*(v-.42)**2-Math.max(0,.205-v)*.59)*2.45+.34)
 mean+=base
 tex[index(x,y,z)]=Math.round(base*255)
}
console.log('Seed / two probes / mean',seed,tex[index(9,8,0)]/255,tex[index(84,22,51)]/255,mean/(n*n*h))
function sample(x,y,z){
 const i=Math.floor(x),j=Math.floor(y),l=Math.floor(z)
 const a=(i+n)%n,b=(a+1)%n,c=(j+h)%h,d=(c+1)%h,e=(l+n)%n,f=(e+1)%n
 const u=x-i,v=y-j,w=z-l
 const row=(r,p)=>lerp(tex[index(a,r,p)],tex[index(b,r,p)],u)
 return lerp(lerp(row(c,e),row(d,e),v),lerp(row(c,f),row(d,f),v),w)/255
}
const sun=[[-.46,.44,-.91],[-.46,.17,-.91],[.32,.269,-.91]]
const steps=Number(process.argv[2]||24),exp=Number(process.argv[3]||1.6),wet=Number(process.argv[4]||.30)
for(let y=0;y<h;y++)for(let l=0;l<sun.length;l++){
 const [a,b,c]=sun[l],v=(y+.5)/h,dy=1-v,path=dy*340*Math.hypot(a,b,c)/b
 const taps=[]
 for(let j=0;j<steps;j++){
  const u=(j+.5)/steps,d=u**exp*dy,t=v+d
  taps.push([a/b*d*340*n/1980,t*h-.5,c/b*d*340*n/1980,path*exp*u**(exp-1)/steps*sat(t/.12)*sat((1-t)/.21)])
 }
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  let depth=0
  for(const [dx,yy,dz,ds] of taps)depth+=ds*smooth(sat((sample(x+dx,yy,z+dz)-.564+.224*wet)/.39))
  tex[index(x,y,z)+l+1]=Math.round(255*Math.exp(-depth*.0085))
 }
}
const pack=gzipSync(tex,{level:9});console.log('Vapor',pack.length,steps,exp,wet)
writeFileSync(new URL('../assets/vapor.gz',import.meta.url),pack)
