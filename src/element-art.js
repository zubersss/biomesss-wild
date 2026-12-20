// The four instanced garden meshes also carry the moving effects. All
// positions here are in metres, so the same shapes appear in the water.
const {sin,cos,PI,min,max}=Math
const tau=PI*2
const smooth=x=>min(1,max(0,x))
export function elementArt(seed,petal,crystal,halo,branch){
 function knot(x,y,z,r,c,t,k){
  for(let i=0;i<12;i++){
   const a=tau*i/12+t*.8,d=r*(.55+.05*cos(a*4))
   petal(x+d*sin(a),y+.18+.15*sin(a*3+t),z+d*cos(a),.37,.44,.66,c,k,a+1.26,-.1)
  }
  halo(x,y+.33,z,1.37*r,c,k*.16,3.6*k)
 }
 function draw(s,t,fade){
  const {id,x,y,z,r,age,energy}=s
  if(id==='bridge'){
   const shade=s.blocked?0xc3d8dc:0x9cbdca
   const k=fade*(s.blocked?.6:.92)
   knot(x,y,z,r,shade,t,k)
   if(!s.linked)return
   knot(s.tx,s.ty,s.tz,r,shade,-t,k)
   if(s.dry)return
   // The leading edge and the actual volume transfer share one clock.
   // Frost suspends the flow as a constellation of little ice crystals.
   const end=smooth(s.clock/s.delay)
   const dx=s.tx-x,dz=s.tz-z,span=max(1,Math.hypot(dx,dz)),nx=-dz/span,nz=dx/span
   // Twin capillary streams wind around the same ballistic arc. They
   // share the existing stem batch, including its normal-based moonlight.
   for(let strand=0;strand<2;strand++){
    let ax=x,ay=y+.25,az=z
    for(let j=1;j<=36;j++){
     const u=end*j/36,bow=4*u*(1-u)
     const twist=PI*strand+u*13.5-s.clock*3.4
     const width=bow*(.22+.12*sin(u*8-s.clock*2))
     const offset=bow*s.sway+cos(twist)*width
     const X=x+dx*u+nx*offset,Y=y+.25+(s.ty-y)*u+s.arc*bow+sin(twist)*width,Z=z+dz*u+nz*offset
     branch(ax,ay,az,X,Y,Z,fade*(.04+.02*cos(twist)),strand?0x7795a5:0xb2d0d3,s.blocked?1:1.53)
     ax=X;ay=Y;az=Z
    }
   }
   for(let j=0;j<112;j++){
    const a=j*2.39996,u=(j*.61803399+s.clock/s.delay)%1
    if(u>end)continue
    const phase=a+11*u,bow=4*u*(1-u),d=(.17+.26*(1-bow))*(.6+.12*(j%6))
    const X=x+dx*u+d*sin(phase)+nx*bow*s.sway,Z=z+dz*u+d*cos(phase)+nz*bow*s.sway
    const Y=y+.25+(s.ty-y)*u+s.arc*bow+d*sin(phase*2)
    const size=fade*(.031+.054*(j%5)/4)
    if(s.blocked){
     if(j%3===0)crystal(X,Y,Z,size,size*2.4,size,shade,1.3,a,.28)
    }else{
     seed(X,Y,Z,size,size*(1+.8*Math.abs(2*u-1)),size,j%3?shade:0xe6e5d9,k*1.35)
     if(j%10===0)halo(X,Y,Z,.83,shade,k*.22)
    }
   }
  }else if(id==='vent'){
   const steam=s.steam,k=fade*(.36+.64*energy)
   const shade=steam?0xf4d9b4:0xea8b48
   // Black glass splinters with an incandescent inner lining, and a
   // fountain of incandescent grit that turns pale in boiling water.
   for(let j=0;j<19;j++){
    const a=tau*j/19,d=r*(.32+.06*sin(17*j)),h=fade*(.32+.4*sin(j*11)**2)
    crystal(x+d*sin(a),y+.08,z+d*cos(a),.29,h,.32,0x6d5b50,.63,a,.41)
    petal(x+.62*d*sin(a),y+.21,z+.62*d*cos(a),.31,h*.8,.37,shade,k*1.23,a,-1.22)
   }
   for(let j=0;j<68;j++){
    const h=(age*(.39+.08*(j%4))+j*.61803)%1,a=j*2.39996+h*1.9
    const d=r*(.042+.34*h)*(.55+.17*(j%4))
    const X=x+d*sin(a),Z=z+d*cos(a),Y=y+.27+(steam?h:4*h*(1-h))*(2.5+3*energy)
    const w=(.03+.046*(j%5)/4)*(1-.5*h)
    seed(X,Y,Z,w,(steam?1.32:1+Math.abs(2*h-1)*1.58)*w,w,steam?0xc4d5d4:shade,k*(1-h)*1.65)
    if(j%6===0)halo(X,Y,Z,steam?1.1+1.7*h:.64,steam?0xe8e4d5:shade,k*(1-h)*.24)
   }
   halo(x,y+.7,z,r*.93,shade,.26*k,(steam?8:17)*k)
  }else if(id==='slip'){
   // A concave front: the centre runs ahead, the shoulders fold back.
   const {vx,vz}=s
   for(let j=0;j<75;j++){
    const u=(j%25)/12-1,layer=Math.floor(j/25)
    const a=2.3*u+7*age+layer*2.1,d=r*(.15-.48*u*u-.22*layer)
    const width=r*(.77+.04*cos(a))*u
    const X=x+vx*d-vz*width,Z=z+vz*d+vx*width
    const Y=y+(.31+.39*layer+.18*sin(a)+.3*u*u)+.9*(1-u*u)
    const shade=layer===1?0xdac598:0xbecfc1
    const scale=fade*(1-.7*u*u)
    petal(X,Y,Z,.11*scale,.12*scale,.64*scale,shade,.77,Math.atan2(vx,vz)+.31*sin(a),.27*cos(a))
    if(j%5===0)halo(X,Y,Z,.94,shade,scale*.18)
   }
  }else if(id==='swarm'){
   const k=s.frozen?.17:1
   for(let j=0;j<38;j++){
    const a=j*2.39996+t*(.35+.22*(j%4)),b=t*1.57+j*13.9
    const d=r*(.12+.61*(j%7)/6)*(.76+.24*cos(b))
    const X=x+sin(a)*d,Z=z+cos(a)*d
    const Y=y+.4+k*(.96+.37*cos(b)+.56*sin(.8*a+1.7*b))
    const pulse=.34+.66*sin(t*2.1+7*j)**4
    const v=fade*k*pulse*(1+energy),shade=j%3===0?0xedb25f:0xead88d
    seed(X,Y,Z,.035,.029,.061,shade,1.85*v,a,.09)
    const beat=.19+.87*sin(j+t*43)*k
    for(let side=-1;side<=1;side+=2)
     petal(X,Y,Z,.088,.064,.095,0xfffada,.46*v,a+side*1.21,beat)
    halo(X,Y,Z,.26+.53*pulse,shade,v*.46)
   }
   halo(x,y+1.2,z,2.8,0xe2c280,fade*k*.085,5*fade*k)
  }
 }
 return draw
}
