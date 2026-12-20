import {dot,If,mix,normalView,positionViewDirection,vec4} from 'three/tsl'

// Rain accumulates faster than it evaporates. Integrate the two competing
// rates together so the same storm has the same effect at different fps.
export function rainFilm(wet,rain,night,dt){
 if(!wet&&!rain)return 0
 const input=.74*rain,rate=input+.06-.036*night
 const next=wet+(input/rate-wet)*(-Math.expm1(-rate*dt))
 return next<.001&&!rain?0:next
}

// Uniform-sky reflectance of a film with refractive index 1.333.
// Projected, visible area from tools/wet-reference.py at three RMS slopes.
// Use u = 1 - cos(view) and a positive basis for monotone falloff.
export const filmResponse={
 fine:[.020358,.0071537,.2954229,.0532984],
 loose:[.0203785,.0143019,.1034466,.006452],
 broken:[.0139756,.0173784,.0333204,.0111279]
}

export function reflectRain(light,film,open,soil,rock,absorption,retention){
 If(film.water.greaterThan(0),()=>{
  const c=mix(mix(vec4(...filmResponse.fine),vec4(...filmResponse.loose),soil),vec4(...filmResponse.broken),rock)
  const u=dot(normalView,positionViewDirection).clamp(.10,1).oneMinus().toVar()
  const cube=u.mul(u).mul(u).toVar()
  const sky=c.x.add(u.mul(c.y)).add(cube.mul(c.z.add(cube.mul(c.w)))).toVar()
  // Sparse films bead in the hollows first. Steep faces drain quickly.
  const amount=film.water.mul(retention).toVar()
  const transmit=sky.oneMinus().mul(absorption.oneMinus())
  const diffuse=mix(1,transmit,amount).toVar()
  light.directDiffuse.mulAssign(diffuse)
  light.indirectDiffuse.mulAssign(diffuse)
  light.indirectSpecular.addAssign(film.sky.mul(open.mul(amount).mul(sky)))
 })
}
