// Optical contact at the eye. Eight CPU byte samples are enough to put
// landscape and sky in the same cloud. Nothing is sampled below its base.
const unit=x=>Math.max(0,Math.min(1,x))
const ease=x=>x*x*(3-2*x)
const frac=x=>x-Math.floor(x)
export function vaporAtEye(bytes,eye,t,weather,area,curl){
 const h=(eye.y-420)/340
 if(h<=0||h>=1)return 0
 const dx=(eye.x-area.x)/area.z,dz=(eye.z-area.y)/area.z
 const rr=dx*dx+dz*dz,weight=(1-ease(unit((rr-.06)/.94)))*area.w
 const spin=Math.max(0,curl.z),pull=.72*Math.max(0,-curl.z)
 const x=eye.x+(curl.x*.56+dz*spin+dx*pull)*weight*area.z
 const z=eye.z+(curl.y*.56-dx*spin+dz*pull)*weight*area.z
 const humidity=(curl.w+spin*.36*Math.min(1,rr))*weight
 const u=112*frac((x-5.4*t)/1980+.13)-.5,v=h*48-.5,w=112*frac((z-1.85*t)/1980+.47)-.5
 const i=Math.floor(u),j=Math.floor(v),k=Math.floor(w),a=u-i,b=v-j,c=w-k
 let value=0
 for(let n=0;n<8;n++){
  const row=(j+(n>>1&1)+48)%48,col=(i+(n&1)+112)%112,slice=(k+(n>>2)+112)%112
  const q=bytes[((slice*48+row)*112+col)*4]
  value+=q*(n&1?a:1-a)*(n&2?b:1-b)*(n&4?c:1-c)
 }
 return ease(unit((value/255+humidity+.224*weather-.564)/.39))*unit(h/.12)*unit((1-h)/.21)
}
