// Normalized half-width, sampled more finely near the stem. Each texel is
// the blocked fraction of the direct beam through porous branch volumes.
// 12 x 24 per tree family, 4096 rays per cell on the full reference grid.
export const profiles={
 prairie:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA///2AAAAAAAAAAAA///2AAAAAAAAAAAA///1BwYFBAIAAAAA///zEg4MCggGAQAA///zJyMhHRcLBwAA///zUkxJQjIgEQYA///1fHd0bF5FHxAA///3pKKlp52BRx0A///60dXW08izfSoA/v787vHx8OzUozMA8/Pz9Pf7+/jmsEMA+/v7+/3+/fzvrE0A/v7+/v7//v3spj0A//////////3rlxoA/////////vzjZgcA/v7+/v7+/PO8KQAA7Ozs7/Ds4MFjBAAAr6+vrqukkGMcAAAAX19eXVdMNxcFAAAAGRkZGBQPCwQAAAAABQUFBQQCAAAAAAAAAAAAAAAAAAAAAAAA',
 jungle:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//++AAAAAAAAAAAA///ACQkICAcEAAAA///EGRkXFBANCAIA///KMC8uKyYeFg0A///SVFRVVVFELx8A///beHqCjImJYi4A///fi5Cqra6phi8A///mp6u3ys+3izAA/v7nqrHO3dW4eS8A+Pjnw8/c39m8cgoA1NTU19/p7dqkUQAA7u7t7/j28uCWGAAA+Pj08PT48M10AQAAz8/R2eDXwZhDAgAAcXFycnJyZUYgAAAAKioqKScjHBECAAAACgoKCQgGAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
 snow:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////jQAAAAAAAAAA////kggEAQAAAAAA////yYBxWz4dAgAA/////v38+eGUSwIA//////////70jzoA///////////9okMA///////////8ogoA///////////wPAAA//////////aVBQAA///////+9qlYAAAA/v7+/v775XUNAAAA/f39/PbgkzsAAAAA4ODe0amDXi8AAAAAICAgHhoSBgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
 dunes:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////YQAAAAAAAAAA////YQAAAAAAAAAA////YQAAAAAAAAAA////YQAAAAAAAAAA////YQAAAAAAAAAA////YQAAAAAAAAAA////YQAAAAAAAAAA///+YQAAAAAAAAAA///9YQAAAAAAAAAA8/PuWwkIBwUCAAAAMDAvLywnHBELBQAAiYmIhoB0Y0chEwUA9fX19fPt1adtJxQA/Pz8+/r36riFLBoAvr6+vLanim07GQoATExLSkY/MyETCgEADg4ODg0LCggGAQAABAQEBAMDAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
}
export function treeProfile(biome){
 const bits=atob(profiles[biome]||profiles.prairie)
 return (x,v)=>{
  if(Math.abs(x)>=1||v<=0||v>=1)return 0
  const a=Math.sqrt(Math.abs(x))*11,b=v*23
  const j=Math.min(10,Math.floor(a)),k=Math.min(22,Math.floor(b))
  const offset=k*12+j,u=a-j,t=b-k
  const lo=bits.charCodeAt(offset)*(1-u)+bits.charCodeAt(offset+1)*u
  const hi=bits.charCodeAt(offset+12)*(1-u)+bits.charCodeAt(offset+13)*u
  return (lo+(hi-lo)*t)/255
 }
}
