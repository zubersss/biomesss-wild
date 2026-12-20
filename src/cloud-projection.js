// The three slices follow solar noon, last light and moonrise. The
// sampler wraps between the moon and the sun without flashing sunset.
// XY = baked slant to the middle of the wet layer, Z = texture slice,
// W = average beam transmission in the current weather.
const lamps=[[-.46,.44,-.91],[-.46,.17,-.91],[.32,.269,-.91]]
const mean=[[.554,.396,.250,.152],[.292,.159,.069,.026],[.455,.288,.154,.078]]
export function projectFront(phase,target,ease,wet,key,projection){
 const next=phase+(target-phase-3*Math.round((target-phase)/3))*ease
 phase=next-3*Math.floor(next/3)
 if(phase>=3)phase=0
 const a=Math.floor(phase),b=(a+1)%3,f=phase-a
 const i=wet<.35?0:wet<.70?1:2
 const t=Math.min(1,Math.max(0,(wet-.35*i)/(i===2?.30:.35)))
 key.x=(a===0?1-f:0)+(b===0?f:0)
 key.y=(a===1?1-f:0)+(b===1?f:0)
 key.z=(a===2?1-f:0)+(b===2?f:0)
 const left=(1-f)*122/(1980*lamps[a][1]),right=f*122/(1980*lamps[b][1])
 projection.x=lamps[a][0]*left+lamps[b][0]*right
 projection.y=lamps[a][2]*left+lamps[b][2]*right
 projection.z=(phase+.5)/3
 projection.w=(1-f)*(mean[a][i]*(1-t)+mean[a][i+1]*t)+f*(mean[b][i]*(1-t)+mean[b][i+1]*t)
 return phase
}

// Isotropic sky and lower-hemisphere escape from the 360-case A100
// scattering study, cell 50. The shared terms are collapsed for TSL.
export const escape={
 sky:[.213379,.602032,-.002459,-.009600,.044124],
 earth:[.782202,-.620794,-.018583,-.004616,-.031248]
}
