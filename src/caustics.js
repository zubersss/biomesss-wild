// Depth polynomial for direct solar flux. Each row is indexed by the
// vertical component of the sun direction, then four coefficients for
// calm waves and four for a rough surface. Fit on the even wave frames.
const flux=[
 [.16,.082729,.329662,-.054681,-.002955,.115760,.630290,-.284317,.034716],
 [.25,.048227,.249243,-.011791,-.007525,.064216,.488921,-.161860,.013129],
 [.32,.035504,.202262,.005467,-.008152,.046025,.394129,-.090775,.001765],
 [.40,.026657,.161542,.013231,-.006978,.035095,.301906,-.033379,-.005922],
 [.46,.021971,.138267,.013784,-.005518,.029994,.246532,-.006838,-.008321],
 [.56,.016179,.108956,.010588,-.003184,.023657,.179819,.012604,-.007974],
 [.72,.009938,.076399,.005129,-.001066,.015402,.118870,.012208,-.003909]
]
const saturate=v=>Math.max(0,Math.min(1,v))
// Two surface encounters, projected over the actual animated wave
// slopes. Positive coefficients make the angular return monotone.
const calm=[1.303078,1.566238,17.454508,.000100]
const breeze=[1.494302,1.069893,16.385629,.917392]
const gale=[1.888325,1.247153,10.642835,7.019956]
export function lakeCurve(weather,out){
 const blend=saturate(weather*.17/.058)
 const storm=saturate((weather*.17-.058)/.112)
 for(let j=0;j<4;j++){
  const clear=calm[j]+(breeze[j]-calm[j])*blend
  out[j]=clear+(gale[j]-clear)*storm
 }
 return out
}
export function depthCurve(mu,weather,out){
 let i=1
 while(i<flux.length-1&&mu>flux[i][0])i++
 const a=flux[i-1],b=flux[i],sun=saturate((mu-a[0])/(b[0]-a[0]))
 // Same slope scale as the surface normal. The beam dies away under
 // heavier skies, so do not extrapolate past the last tested condition.
 const storm=saturate(weather*.17/.058)
 for(let j=0;j<4;j++){
  const x=a[j+1]+sun*(b[j+1]-a[j+1]),y=a[j+5]+sun*(b[j+5]-a[j+5])
  out[j]=x+storm*(y-x)
 }
 return out
}

export function createCaustics(T,uniform){
 const shift=uniform(new T.Vector3()),gain=uniform(new T.Vector4()),reflection=uniform(new T.Vector4())
 const curve=new Float32Array(4)
 return {shift,gain,reflection,update(sun,weather,beam,night){
  reflection.value.fromArray(lakeCurve(weather,curve))
  // Snell's law for incidence from air into water. Invert the flat
  // displacement to find the contributing surface point. Z holds
  // the deflection from a small local disturbance of the surface.
  const inv=1/Math.sqrt(1.333**2-1+sun.y*sun.y)
  shift.value.set(sun.x*inv,sun.z*inv,1-sun.y*inv)
  depthCurve(sun.y,weather,curve)
  // Decoding R8 yields ±3 deviations. The light returning through
  // the water also includes a part which never touched the bed.
  gain.value.fromArray(curve).multiplyScalar(6*.78*beam*(1-night))
 }}
}
