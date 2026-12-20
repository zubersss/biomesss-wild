import {dot,inverseSqrt,mix,normalView,positionViewDirection,vec4} from 'three/tsl'

// RMS gradients .18, .46 and .82. See tools/relief-reference.py.
// Fit to the projected visible area of lit microfacets. Each material
// stores the base ratio, tangent gain, slope variance term and peak gain.
// One scalar multiplies all three channels, preserving the incident colour.
export const finish={
 fine:[.982959,.016032,.006013,.000758],
 loose:[.901538,.093015,.061932,.023624],
 broken:[.772995,.198124,.126501,.073536]
}

export function terrainBeam(light,soil,rock){
 const c=mix(mix(vec4(...finish.fine),vec4(...finish.loose),soil),vec4(...finish.broken),rock).toVar()
 const l=dot(normalView,light).clamp().toVar()
 const v=dot(normalView,positionViewDirection).clamp().toVar()
 // Unnormalized tangent dot. This is zero at the zenith and has no
 // azimuth singularity there. The response is reciprocal on exchange.
 const q=dot(light,positionViewDirection).sub(l.mul(v)).toVar()
 const inv=inverseSqrt(l.mul(l).add(c.z).mul(v.mul(v).add(c.z)))
 // The trace loses projected area accuracy close to the horizon.
 // Limit extreme contrast and leave the cosine and sky term to Three.
 return c.x.add(q.mul(c.y.add(c.w.mul(q.max(0)))).mul(inv)).clamp(.22,1.48)
}
