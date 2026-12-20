import {test} from 'node:test'
import assert from 'node:assert/strict'
import {finish} from '../src/ground-light.js'

// Independent scalar evaluator of the GPU approximation. The input
// directions share an unperturbed local tangent frame.
function reference([a,b,c,d],sun,eye,phi){
 const q=Math.sqrt((1-sun*sun)*(1-eye*eye))*Math.cos(phi)
 const ratio=a+q*(b+d*Math.max(q,0))/Math.sqrt((c+sun*sun)*(c+eye*eye))
 return Math.max(.22,Math.min(1.48,ratio))
}

test('Subpixel slopes agree with held-out 3072-square projections more closely than flat diffuse',()=>{
 // Held-out seed 1779, two spectra, both elevation sines .4.
 const traces=[
  [1.06724,1.04304,.98463,.92621,.90199],
  [1.35051,1.20436,.90805,.62343,.50614],
  [1.66055,1.2999,.77102,.34249,.1845]
 ]
 for(const [i,coeff] of [finish.fine,finish.loose,finish.broken].entries()){
  let fitted=0,flat=0
  for(let angle=0;angle<5;angle++){
   const expected=traces[i][angle]
   fitted+=(reference(coeff,.4,.4,angle*Math.PI/4)-expected)**2
   flat+=(1-expected)**2
  }
  assert(fitted<flat*.12)
 }
})

test('Slope response is reciprocal, bounded and azimuth-independent at the zenith',()=>{
 for(const coeff of Object.values(finish)){
  for(const sun of [0,.08,.12,.25,.4,.95,1]){
   for(const eye of [0,.13,.27,.5,.76,1]){
    for(const angle of [0,.11,.85,1.57,2.1,Math.PI]){
     const ratio=reference(coeff,sun,eye,angle)
     assert(ratio>=.22&&ratio<=1.48)
     assert.equal(ratio,reference(coeff,eye,sun,angle))
     if(sun===1||eye===1)assert.equal(ratio,coeff[0])
    }
   }
  }
 }
})
