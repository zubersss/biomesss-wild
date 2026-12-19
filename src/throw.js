// Trace the travelled segment, with the same radius used for the packed
// cloud. Tests run only during the release, once for the whole mass.
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))

export function packedRadius(radius,strength){
 return clamp(.09*radius,.68,2.25)*(.74+.26*strength)
}

export function sweepThrow(world,strata,boss,start,dir,travel,r,out){
 const x=start.x,y=start.y,z=start.z
 const dx=dir.x,dy=dir.y,dz=dir.z
 let end=travel,kind=''
 // Treat a boundary of the playable valley as an exit, never an impact
 // with the last clamped row of height samples.
 if(dx>0)end=Math.min(end,(world.size-x)/dx)
 if(dx<0)end=Math.min(end,-x/dx)
 if(dz>0)end=Math.min(end,((world.depth??world.size)-z)/dz)
 if(dz<0)end=Math.min(end,-z/dz)
 if(end<0)return 'exit'
 const wall=world.hit(start,dir,end+.0001,r)
 if(wall&&wall.distance<=end){
  end=wall.distance;kind='wall'
 }
 if(boss?.active){
  const c=boss.position,sx=x-c.x,sy=y-c.y,sz=z-c.z
  const q=sx*dx+sy*dy+sz*dz
  const dist=sx*sx+sy*sy+sz*sz-(2.44+r)**2
  const det=q*q-dist
  if(det>=0&&(dist<=0||q<0)){
   const t=Math.max(0,-q-Math.sqrt(det))
   if(t<=end){kind='guardian';end=t}
  }
 }
 // Resolve the first crossing, even where a narrow ridge or overhang
 // is completely between the two frame positions.
 const steps=Math.max(1,Math.ceil(end/.25))
 let previous=0
 for(let i=0;i<=steps;i++){
  let d=i*end/steps
  if(!intersects(world,strata,x+dx*d,y+dy*d,z+dz*d,r)){previous=d;continue}
  if(i)for(let j=0;j<6;j++){
   const t=(previous+d)*.5
   if(intersects(world,strata,x+dx*t,y+dy*t,z+dz*t,r))d=t
   else previous=t
  }
  end=d
  const tx=x+dx*d,ty=y+dy*d,tz=z+dz*d
  const floor=strata.floor(tx,tz,ty)
  const ceiling=strata.ceiling(tx,tz)
  kind=ty<=ceiling&&ty+r>=ceiling?'roof':floor<(world.water?.level(tx,tz)??0)?'water':'ground'
  break
 }
 if(!kind)return end<travel?'exit':''
 out.x=x+dx*end;out.y=y+dy*end;out.z=z+dz*end
 if(kind==='wall'){
  out.x+=dx*r;out.y+=dy*r;out.z+=dz*r
 }else if(kind==='water')out.y=world.water?.level(out.x,out.z)??0
 else if(kind==='ground')out.y=strata.floor(out.x,out.z,out.y)
 else if(kind==='roof')out.y=strata.ceiling(out.x,out.z)
 return kind
}
function intersects(world,strata,x,y,z,r){
 const ceiling=strata.ceiling(x,z)
 return y-r<=Math.max(world.water?.level(x,z)??0,strata.floor(x,z,y))||(y<=ceiling&&y+r>=ceiling)
}
