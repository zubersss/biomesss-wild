// node tools/sky-veil.mjs [--check]   (--check never writes the pack)
// Transmission from the bottom of the cloud layer to the sky. RGBA stores
// four linear transmissions, not colour or opacity. The three independent
// slices use the day, golden hour and moon directions from vapor.mjs.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'

const src=gunzipSync(readFileSync(new URL('../assets/vapor.gz',import.meta.url)))
const file=new URL('../assets/sky-veil.gz',import.meta.url)
const W=112,H=48,N=160,levels=[0,.35,.7,1]
assert.equal(src.length,W*H*W*4)
const keys=[[-.46,.44,-.91],[-.46,.17,-.91],[.32,.269,-.91]].map(([x,y,z])=>
  [x/y*340/1980,z/y*340/1980,-.017*340*Math.hypot(x,y,z)/y])
const veil=new Uint8Array(N*N*keys.length*4)
const mix=(a,b,t)=>a+(b-a)*t
const sat=x=>Math.max(0,Math.min(1,x))
const wrap=(i,n)=>(i%n+n)%n
const index=(x,y,z)=>4*((z*H+y)*W+x)
function vapor(x,y,z){
  x=x*W-.5;y=y*H-.5;z=z*W-.5
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z)
  const a=wrap(ix,W),b=(a+1)%W,c=wrap(iy,H),d=(c+1)%H,e=wrap(iz,W),f=(e+1)%W
  const row=(j,k)=>mix(src[index(a,j,k)],src[index(b,j,k)],x-ix)
  return mix(mix(row(c,e),row(d,e),y-iy),mix(row(c,f),row(d,f),y-iy),z-iz)/255
}
function ray([du,dv,depth],u,v,steps,wet){
  const total=new Float64Array(wet.length)
  for(let i=0;i<steps;i++){
    const h=(i+.5)/steps,r=vapor(u+du*h,h,v+dv*h),fade=sat(h/.12)*sat((1-h)/.21)
    for(let j=0;j<wet.length;j++){
      const t=sat((r+.224*wet[j]-.564)/.39)
      total[j]+=t*t*(3-2*t)*fade
    }
  }
  for(let j=0;j<wet.length;j++)total[j]=Math.exp(depth*total[j]/steps)
  return total
}
const offset=(x,y,s)=>4*((s*N+y)*N+x)
for(let s=0;s<keys.length;s++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const t=ray(keys[s],(x+.5)/N,(y+.5)/N,48,levels)
  for(let c=0;c<4;c++)veil[offset(x,y,s)+c]=Math.round(255*t[c])
}

// Model texture filtering within a slice and interpolation between
// adjacent weather levels. Compare with directly integrating at that wetness.
function filter(s,u,v,wet){
  const x=u*N-.5,y=v*N-.5,i=Math.floor(x),j=Math.floor(y)
  const c=wet<.35?0:wet<.7?1:2,t=(wet-levels[c])/(levels[c+1]-levels[c])
  function at(a,b){
    const k=offset(wrap(a,N),wrap(b,N),s)+c
    return mix(veil[k],veil[k+1],t)/255
  }
  return mix(mix(at(i,j),at(i+1,j),x-i),mix(at(i,j+1),at(i+1,j+1),x-i),y-j)
}
const fmt=x=>+x.toFixed(6)
const samples=2048
let seed=7357
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
for(let s=0;s<keys.length;s++){
  const means=[0,0,0,0]
  for(let k=offset(0,0,s);k<offset(0,0,s+1);k+=4){
    for(let c=0;c<4;c++){
      if(c)assert(veil[k+c]<=veil[k+c-1])
      means[c]+=veil[k+c]/(255*N*N)
    }
  }
  let centers=0,weather=0,filtered=0
  for(let i=0;i<samples;i++){
    const u=rand(),v=rand(),wet=rand(),x=(Math.floor(u*N)+.5)/N,y=(Math.floor(v*N)+.5)/N
    const ref=ray(keys[s],x,y,768,[...levels,wet])
    for(let c=0;c<4;c++)centers+=(filter(s,x,y,levels[c])-ref[c])**2/4
    weather+=(filter(s,x,y,wet)-ref[4])**2
    filtered+=(filter(s,u,v,wet)-ray(keys[s],u,v,768,[wet])[0])**2
  }
  const rms=[centers,weather,filtered].map(x=>Math.sqrt(x/samples))
  console.log(['day','gold','moon'][s], 'means',means.map(fmt),'RMS centres / + weather / + bilinear',rms.map(fmt))
  assert(rms[0]<.01&&rms[1]<.02&&rms[2]<.02,'Cloud transmission error')
  assert.equal(filter(s,0,0,.5),filter(s,1,1,.5))
}
assert.equal(vapor(0,0,0),vapor(1,1,1))
const gz=gzipSync(veil,{level:9})
if(process.argv.includes('--check'))assert(gunzipSync(readFileSync(file)).equals(veil),'Stale sky-veil.gz')
else writeFileSync(file,gz)
console.log('Verified',veil.length,'bytes,',gz.length,'compressed')
