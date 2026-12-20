import test from 'node:test'
import assert from 'node:assert/strict'
import {rainFilm,filmResponse} from '../src/rain-film.js'

test('Film builds under precipitation, survives a change in sky and evaporates more slowly at night',()=>{
 const integrate=(w,r,n,dt,fps)=>{
  for(let i=0;i<dt*fps;i++)w=rainFilm(w,r,n,1/fps)
  return w
 }
 assert.equal(integrate(0,0,1,30,30),0)
 const rain=integrate(0,1,0,6,30)
 assert(rain>.9&&rain<1)
 assert(Math.abs(integrate(0,1,0,6,15)-rain)<1e-10)
 assert(Math.abs(integrate(0,1,0,6,120)-rain)<1e-10)
 assert(integrate(0,.1,0,6,30)<rain)
 const daylight=integrate(rain,0,0,18,30),moon=integrate(rain,0,1,18,30)
 assert(daylight>.2&&daylight<moon&&moon<rain)
 assert.equal(integrate(rain,0,0,150,30),0)
})

test('Wet surface sky return agrees with the traced angular samples and conserves energy',()=>{
 const angles=[.1,.16,.22,.3,.4,.55,.7,.84,.96,1]
 // Six 3072² height fields. Two azimuths per field, averaged over visible projected area.
 const returns=[
  [.27058,.22010,.17791,.13313,.09117,.05073,.03051,.02278,.02061,.0204],
  [.11219,.09583,.08202,.06669,.05168,.03636,.02745,.0229,.02091,.02054],
  [.05991,.05213,.04577,.0389,.03223,.025,.02001,.01675,.01468,.01408]
 ]
 for(const [i,[a,b,c,d]] of Object.values(filmResponse).entries()){
  const reflect=cos=>{const u=1-Math.min(1,Math.max(.10,cos));return a+b*u+c*u**3+d*u**6}
  for(const [j,mu] of angles.entries())assert(Math.abs(reflect(mu)-returns[i][j])<.00025)
  for(let j=0;j<100;j++){
   const r=reflect(j/100)
   assert(r>=reflect((j+1)/100)&&r>0&&r<.28)
   for(const coverage of [0,.12,.75,1]){
    const transmitted=1-coverage+coverage*(1-r)*(1-.26)
    assert(transmitted>=0&&transmitted+coverage*r<=1)
   }
  }
 }
})
