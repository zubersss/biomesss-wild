import {Fn,If,dot,mix,smoothstep,vec2,vec3} from 'three/tsl'

// Crossed folds on a horizontal plane. The low frequencies set the
// saddles, the short ones break up the skyline. Sampling a direction
// instead of an azimuth leaves no seam at the back of the panorama.
const fold=x=>x.fract().sub(.5).abs().mul(2)
function profile(p){
 const valley=fold(dot(p,vec2(.83,-.58)))
 const spine=fold(dot(p,vec2(1.41,1.97)).add(valley.mul(.21)))
 const spur=fold(dot(p,vec2(-5.3,3.14)).add(spine.mul(.24)))
 const teeth=fold(dot(p,vec2(11.4,15.7)).sub(spur.mul(.39)))
 const scree=fold(dot(p,vec2(42.2,-21.6)).add(teeth.mul(.34)))
 return valley.mul(.29).add(spine.mul(.40)).add(spur.mul(.19))
   .add(teeth.mul(.083)).add(scree.mul(.037))
}

// The sky and its reflection see the same three mountain ranges.
// Each layer moves through a different angle as the observer climbs.
// Veil is the actual scene fog colour, matching the end of visible land.
export function horizonRidges(dir,air,origin,sunDir,night,fog,veil=air){
 return Fn(()=>{
  const result=vec3(air).toVar()
  If(dir.y.lessThan(.105),()=>{
   result.assign(veil)
   If(dir.y.greaterThan(-.42),()=>{
    const width=dir.xz.length().max(.85)
    const heading=dir.xz.div(width)
    const rise=dir.y.div(width)
    const eye=origin.y.clamp(0,800)
    const visibility=fog.mul(-.78).add(1)
    const side=heading.x.mul(sunDir.z).sub(heading.y.mul(sunDir.x))
    const glow=dot(heading,sunDir.xz).max(0)
    const haze=smoothstep(-.13,.024,rise.add(eye.mul(1/3120)))
    const mist=mix(veil,air,haze)
    // Hold the colour of the present sky in the distance. The shaded
    // faces pick up cool skylight and the crests catch a warmer edge.
    const blue=mix(veil,air,.19).mul(vec3(.48,.63,.78))
    const rim=vec3(.175,.129,.071).mul(night.oneMinus()).mul(visibility)
    function ridge(lower,distance,offset,scale,level,span,softness,strength){
     const p=heading.add(origin.xz.mul(1/distance)).mul(scale).add(offset)
     const peak=profile(p)
     const elevation=rise.add(eye.mul(1/distance))
     const depth=peak.mul(span).add(level).sub(elevation)
     const mask=smoothstep(-softness,softness,depth)
     const valley=smoothstep(-.105,.016,elevation).mul(.63).add(.37)
     const face=fold(dot(p,vec2(1.41,1.97)).add(depth.mul(4.1)))
     const lit=face.sub(.5).mul(side).add(.48)
     const snow=smoothstep(.61,.86,peak.sub(depth.mul(13)))
     const light=blue.mul(lit.mul(.27).add(.54)).add(rim.mul(lit.add(snow)))
     return mix(lower,light,mask.mul(valley).mul(strength).mul(visibility).mul(glow.mul(-.31).add(1)))
    }
    const peaks=ridge(mist,13800,vec2(.32,.71),1.23,.009,.091,.0031,.47)
    const range=ridge(peaks,5710,vec2(.69,-.13),.92,-.004,.073,.0025,.51)
    const hills=ridge(range,2730,vec2(-.42,.18),.66,-.018,.061,.0022,.54)
    result.assign(mix(veil,hills,smoothstep(-.17,-.017,rise.add(eye.mul(1/2720)))))
   })
  })
  return result
 })()
}
