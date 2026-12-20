// Run node tools/cloud-optics.mjs [--quick] [--verify] [--json].
// Independent scalar reconstruction of the advected front and rain deck.
// Vary only extinction. Both methods use identical density, with no early
// exit, colour, horizon fade, camera motion or GPU timings in this test.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'

const rays=process.argv.includes('--quick')?1024:8192
const verify=process.argv.includes('--verify')
const seed=0xa8369d25
let state=seed
function random(){
  state^=state<<13;state^=state>>>17;state^=state<<5
  return (state>>>0)/4294967296
}
const pack=gunzipSync(readFileSync(new URL('../assets/cumulus.gz',import.meta.url)))
const n=256*64*256*2,m=n+64**3*2
assert.equal(pack.length,m+256**2*4,'Incomplete weather pack')
const atlas=pack.subarray(0,n),detail=pack.subarray(n,m),fronts=pack.subarray(m)
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
function smooth(a,b,v){
  const t=clamp((v-a)/(b-a),0,1)
  return t*t*(3-2*t)
}
function mix(a,b,t){return a+(b-a)*t}

// RepeatWrapping and LinearFilter. The two RG volumes are square in XZ,
// 64 in Y. Shift by half a texel before interpolation on each axis.
function volume(data,size,u,v,w){
  const x=u*size-.5,y=v*64-.5,z=w*size-.5
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
  const a=x-i,b=y-j,c=z-k,mask=size-1
  const first=2*((i&mask)+size*((j&63)+64*(k&mask)))
  const dx=(i&mask)===mask?-2*mask:2
  const dy=(j&63)===63?-126*size:2*size
  const dz=(k&mask)===mask?-128*size*mask:128*size
  const second=first+dy,third=first+dz,fourth=third+dy
  return mix(
    mix(mix(data[first],data[first+dx],a),mix(data[second],data[second+dx],a),b),
    mix(mix(data[third],data[third+dx],a),mix(data[fourth],data[fourth+dx],a),b),c
  )/255
}
function front(u,v,channel){
  const x=u*256-.5,y=v*256-.5,i=Math.floor(x),j=Math.floor(y)
  const a=channel+4*((i&255)+256*(j&255)),b=a+((j&255)===255?-255*1024:1024)
  const dx=(i&255)===255?-255*4:4
  return mix(mix(fronts[a],fronts[a+dx],x-i),mix(fronts[b],fronts[b+dx],x-i),y-j)/255
}
function density(x,z,h,storm){
  const sx=x/826+.16,sz=z/826+.34
  const red=front(sx*.124,sz*.124,0),blue=front(sx*.124,sz*.124,2),dew=front(sx*.124,sz*.124,3)
  const u=sx+.38*sz+.9*(blue-.5),v=sz-.21*sx+.47*(dew-.5),i=Math.floor(u),j=Math.floor(v)
  const tile=(i*7+j*13+i*j*3)&15
  const a=clamp(u-i,.018,.982),b=clamp(v-j,.018,.982)
  const rim=1-smooth(.36,.50,Math.max(Math.abs(a-.5),Math.abs(b-.5)))
  const level=clamp(h+.31*(blue-.5)+.19*(red-.5),.009,.991)
  const billow=volume(atlas,256,(a+(tile&3))*.25,level,(b+(tile>>2))*.25)
  const wisps=volume(detail,64,x*.0025,h,z*.0025)
  const body=smooth(.025,.48,billow+(wisps-.48)*.13)
  const cover=smooth(.23,.49,front(sx*.124,sz*.124,1)+storm*.41)
  const veil=smooth(.44,.82,red+storm*.35+wisps*.12)*(1-h)*.18
  const sheet=storm*storm*(dew*.4+red*.19+wisps*.28+.025)*smooth(.01,.24,h)*(1-smooth(.28,.69,h))
  return body*rim*cover+veil+sheet
}

// In the reference, Beer transmittance multiplies across segments. Sum
// optical depths and exponentiate once. Both coarse methods see identical
// samples on each ray, so their differences are purely from the transfer.
function march(x,z,dx,dz,storm,steps,out){
  let depth=0,prior=1,fit=1
  for(let i=0;i<steps;i++){
    const h=(i+.5)/steps
    const raw=density(x+dx*h,z+dz*h,h,storm)*9/steps
    if(out){
      prior*=1-Math.min(.96,raw)
      fit*=1-Math.min(.96,steps===6?1.16*raw/(1+.85*raw):1.04*raw/(1+.70*raw))
    }else depth+=raw
  }
  if(!out)return -Math.expm1(-depth)
  out[0]=1-prior;out[1]=1-fit
}

function metric(){
  let n=0,bias=0,squared=0,absolute=0
  const errors=[]
  return {
    add(value,reference){
      const delta=value-reference
      n++;bias+=delta;squared+=delta*delta;absolute+=Math.abs(delta)
      errors.push(Math.abs(delta))
    },
    result(){
      errors.sort((a,b)=>a-b)
      assert(n>0&&Number.isFinite(squared))
      return {n,rmse:Math.sqrt(squared/n),mae:absolute/n,bias:bias/n,p95:errors[Math.ceil(n*.95)-1]}
    }
  }
}
function method(){
  return {alpha:metric(),change1:metric(),change8:metric(),error1:metric(),error8:metric()}
}
function observe(stats,values,ref){
  for(let j=0;j<3;j++){
    assert(values[j]>=0&&values[j]<=1)
    stats.alpha.add(values[j],ref[j])
  }
  const a=values[1]-values[0],b=values[2]-values[0]
  stats.change1.add(a,0);stats.change8.add(b,0)
  stats.error1.add(a,ref[1]-ref[0]);stats.error8.add(b,ref[2]-ref[0])
}
function report(stats){
  return Object.fromEntries(Object.entries(stats).map(([k,m])=>[k,m.result()]))
}

// Guard the half-texel convention and negative repeats before the study.
for(const [bytes,size] of [[atlas,256],[detail,64]]){
  const i=size-1,j=21,k=0
  assert.equal(volume(bytes,size,(i+.5)/size-1,(j+.5)/64,(k+.5)/size),
    bytes[2*(i+size*(j+64*k))]/255)
  assert.equal(volume(bytes,size,0,.5/64,.5/size),(bytes[0]+bytes[2*(size-1)])/510)
}
assert.equal(front(-.5/256,.5/256,1),fronts[255*4+1]/255)
const modes=[6,14].map(steps=>({steps,prior:method(),fit:method()}))
const prior=new Float64Array(3),fit=new Float64Array(3),ref=new Float64Array(3)
const out=new Float64Array(2),deltas=[0,1/30,8/30],beer=method(),convergence=metric()
for(let i=0;i<rays;i++){
  // Uniform solid angle over the visible sky above the .115 horizon gate.
  // Half the views sample clear and fully stormy extremes, half transitions.
  const y=random()*620,mu=.115+.885*random(),az=random()*2*Math.PI
  const h=Math.sqrt((1-mu*mu)/(mu*mu+.013))
  const dx=h*Math.cos(az),dz=h*Math.sin(az),base=Math.max(1,635-y)
  const x=random()*4096+dx*base,z=random()*3840+dz*base,t=random()*300
  const storm=i%4<2?i%4:random()
  for(let j=0;j<3;j++){
    const u=x-5.4*(t+deltas[j]),v=z-1.85*(t+deltas[j])
    ref[j]=march(u,v,dx*352,dz*352,storm,384)
    if(verify)convergence.add(ref[j],march(u,v,dx*352,dz*352,storm,768))
  }
  observe(beer,ref,ref)
  for(const mode of modes){
    for(let j=0;j<3;j++){
      march(x-5.4*(t+deltas[j]),z-1.85*(t+deltas[j]),dx*352,dz*352,storm,mode.steps,out)
      prior[j]=out[0];fit[j]=out[1]
    }
    observe(mode.prior,prior,ref)
    observe(mode.fit,fit,ref)
  }
}
const result={source:'rain-deck',sha256:createHash('sha256').update(pack).digest('hex'),
  rays,seed,referenceSteps:384,beer:report(beer),convergence:verify?convergence.result():undefined,
  modes:modes.map(m=>({steps:m.steps,prior:report(m.prior),fit:report(m.fit)}))}
if(verify)assert(result.convergence.rmse<.001,'384-step reference is too coarse for this texture')
if(verify)for(const m of result.modes){
  for(const key of ['alpha','error1','error8'])assert(m.fit[key].rmse<m.prior[key].rmse,'Regression in '+key)
}
if(process.argv.includes('--json'))console.log(JSON.stringify(result))
else{
  console.log(rays+' fixed rays at 0, 1/30 and 8/30 s. Alpha in [0,1] against 384-step Beer.')
  console.log('Change is RMS variation from t=0. Drift error compares the signed change with Beer.')
  console.log('steps model alpha_RMSE MAE bias p95_abs change_1 change_8 drift_error_1 drift_error_8')
  function print(steps,name,s){
    const a=s.alpha
    console.log(steps,name,...[a.rmse,a.mae,a.bias,a.p95,s.change1.rmse,s.change8.rmse,s.error1.rmse,s.error8.rmse].map(v=>v.toFixed(7)))
  }
  print(384,'Beer',result.beer)
  for(const m of result.modes){print(m.steps,'prior',m.prior);print(m.steps,'fit',m.fit)}
  if(verify)console.log('384 vs 768-step Beer RMS',result.convergence.rmse.toExponential(5))
}
