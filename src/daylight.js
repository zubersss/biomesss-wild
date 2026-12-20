// Linear-light atmospheric transport, baked in Wild Nightfall Skylight.
// See tools/natural-light.py for the reference integrators. Columns are
// elevation (degrees), direct beam RGB, horizontal sky irradiance RGB.
const solar=[
 [3,0.402293,0.134499,0.017578,0.014303,0.015511,0.017948],
 [6,0.57957,0.294392,0.091686,0.017462,0.022953,0.030043],
 [10,0.704944,0.454209,0.219127,0.019818,0.029377,0.042784],
 [14,0.773928,0.559986,0.329961,0.021236,0.033419,0.051787],
 [18,0.816686,0.63213,0.417011,0.022188,0.036162,0.058298],
 [24,0.856549,0.703998,0.512736,0.023151,0.038947,0.065234],
 [30,0.88131,0.750897,0.579995,0.023802,0.040841,0.070152],
 [42,0.90968,0.806773,0.665029,0.024637,0.043301,0.076804],
 [55,0.925507,0.838943,0.716397,0.025188,0.044947,0.081445],
 [72,0.93546,0.859541,0.750211,0.025601,0.046194,0.085062]
]
// Photon escape through a slab, indexed by sin(elevation) and optical
// thickness. Zero depth is the exact no-scattering boundary condition.
const tau=[0,.25,.5,1,2,3,5,8,12,18,26]
// 2 independent runs x 2,097,152 photons, up to 640 interactions.
// The higher order tail matters most at depths 18–26.
const cloud=[
 [.12,1,.6668,.56011,.47304,.39322,.34707,.28644,.22943,.18135,.13625,.10031],
 [.18,1,.77189,.65644,.54748,.45177,.3975,.32749,.26242,.2072,.15595,.1147],
 [.25,1,.84904,.74589,.62606,.51354,.45006,.37017,.29693,.23426,.17612,.12938],
 [.32,1,.89526,.81129,.69479,.56985,.49928,.41051,.32827,.25917,.19464,.14331],
 [.45,1,.94133,.8855,.79164,.66447,.58242,.47889,.38268,.30277,.22762,.16713],
 [.55,1,.95901,.91838,.84306,.72499,.64111,.52802,.42242,.3339,.25093,.18442],
 [.70,1,.97379,.94684,.8931,.7966,.71699,.59786,.48,.37919,.28544,.20974],
 [.95,1,.98489,.96913,.93661,.87156,.80882,.69795,.57002,.45286,.34067,.25077]
]
function within(a,b,v){return Math.max(0,Math.min(1,(v-a)/(b-a)))}
function upper(rows,x){
 let i=1
 while(i<rows.length-1&&x>rows[i][0])i++
 return i
}
export function transmission(mu,depth){
 const i=upper(cloud,mu),a=cloud[i-1],b=cloud[i]
 let j=1
 while(j<tau.length-1&&depth>tau[j])j++
 const x=within(tau[j-1],tau[j],depth),y=within(a[0],b[0],mu)
 const lo=a[j]+x*(a[j+1]-a[j]),hi=b[j]+x*(b[j+1]-b[j])
 return lo+y*(hi-lo)
}
// Separate the unscattered beam from the hemispherical light. Scatter
// returns as diffuse illumination and cannot cast a second sharp shadow.
export function daylight(mu,storm,out){
 const degrees=Math.asin(Math.max(0,Math.min(1,mu)))*180/Math.PI
 const i=upper(solar,degrees),a=solar[i-1],b=solar[i],f=within(a[0],b[0],degrees)
 for(let j=1;j<=6;j++)out[j-1]=a[j]+(b[j]-a[j])*f
 const tau=storm*storm*6
 out[6]=transmission(mu,tau)
 out[7]=Math.min(out[6],Math.exp(-tau/Math.max(.05,mu)))
 return out
}
