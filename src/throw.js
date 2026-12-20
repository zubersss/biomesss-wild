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

// Rigid fragments share one contact model regardless of their source.
// A thin cave roof supports stones from above, and blocks rising debris
// from below. Never infer a roof crossing only from the final position.
export function rigidBed(world,p){
 const floor=world.strata?.floor(p.x,p.z,p.y)??world.height(p.x,p.z)
 if(!world.water?.frozen?.(p.x,p.z))return floor
 const ice=world.water.level(p.x,p.z)
 return p.y>=ice-.15?Math.max(floor,ice):floor
}

export function moveBody(world,p,dt,reach){
 const previous=p.y
 p.onIce=false
 p.buoyant=0
 // A wall sweep already consumed part of this interval before rebounding.
 p.remaining=1
 if(p.flight>0){
  p.flight=Math.max(0,p.flight-dt)
  world.projectile?.(p,dt)
 }
 const t=dt*p.remaining
 p.x+=p.vx*t;p.z+=p.vz*t;p.y+=p.vy*t
 if(p.held)return
 // Reflect at finite map edges rather than continuing along clamped terrain.
 if(p.x<0||p.x>world.size){p.x=clamp(p.x,0,world.size);p.vx*=-.25}
 if(p.z<0||p.z>world.depth){p.z=clamp(p.z,0,world.depth);p.vz*=-.25}
 const ceiling=world.strata?.ceiling(p.x,p.z)??Infinity
 if(previous<=ceiling&&p.y+reach>ceiling){
  p.y=ceiling-reach;p.vy=Math.min(0,-p.vy*.21);p.flight=0
 }else if(previous>ceiling&&p.y<=ceiling){
  // Crossing a thin vault from above must resolve on the upper surface.
  p.y=world.strata.floor(p.x,p.z,previous)+reach
 }
 if(p.y-reach<(world.water?.level(p.x,p.z)??0))
  world.structures?.submerge(p,previous,dt,reach)
}

// Roots wind around loose pieces, snubbing spin and momentum. The roots
// exert a downward force so a caught airborne object returns to the soil.
export function snare(p,dt,strength){
 const grip=dt*strength/Math.max(.75,Math.cbrt(p.mass)*.55)
 const drag=Math.exp(-18*grip)
 p.vx*=drag;p.vz*=drag;p.spin*=drag*drag
 if(p.vy>0)p.vy*=drag
 p.vy-=grip*12
 if(strength>.18)p.flight=0
}
