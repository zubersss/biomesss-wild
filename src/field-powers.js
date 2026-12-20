// Original Biomesss gravity levels and travelling sword cuts, in world metres.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const levels=[-.1,.25,2,5]
export function gravityLevel(gesture){
 if(!gesture?.send)return 1
 return Math.cos(gesture.angle)>=0?(gesture.strength>=.6?0:1):(gesture.strength>=.6?3:2)
}
export function gravityFields(){
 const sites=[]
 function lay(q,r,gesture){
  if(!Number.isFinite(q.x+q.z+r)||r<=0)return
  for(let i=sites.length-1;i>=0;i--){
   const s=sites[i]
   if((q.x-s.x)**2+(q.z-s.z)**2<s.r*s.r)sites.splice(i,1)
  }
  if(sites.length===3)sites.shift()
  const level=gravityLevel(gesture)
  sites.push({x:q.x,z:q.z,r,life:30,weight:levels[level],delta:levels[level]-1})
  return level
 }
 function step(dt){
  for(let i=sites.length-1;i>=0;i--){
   const s=sites[i]
   if((s.life-=dt)<=0)sites.splice(i,1)
   else s.delta=(s.weight-1)*Math.min(1,s.life/3)
  }
 }
 function weight(x,z){
  let m=1
  for(let i=0;i<sites.length;i++){
   const s=sites[i],d=((s.x-x)**2+(s.z-z)**2)/(s.r*s.r)
   m+=s.delta*clamp((1-d)*3,0,1)
  }
  return clamp(m,-.1,5)
 }
 return {sites,lay,step,weight,reset(){sites.length=0}}
}

// Rising ice is a finite frozen water column. Heat thaws it, impacts
// fracture it and its water flows downhill when the wall melts.
export function raiseIce(w,x,z,r,power){
 const width=clamp(r*.19,3,6.5)
 w.water.rain(x,z,width,1.1+power*2.9)
 w.water.freeze(x,z,width+.4,12+17*power)
 w.ripple?.(x,z,power,width)
}

// Keep an area spell in world coordinates. Resolve the expensive ground
// strokes around the visitor inside that area, including after a teleport.
// Near the edge the local patch slides inward so the brush stays inside.
export function localPatch(out,area,p,limit){
 const {x,z,r}=area
 const dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz)
 const radius=Math.min(limit,r),k=d>0?clamp((r-radius)/d,0,1):0
 out.x=x+dx*k;out.z=z+dz*k;out.radius=radius
 return d<=r
}

// Travel in small sections. Long cuts never allocate a map-sized work list.
export function movingFronts(g){
 const {world:w,meadow:m}=g,fronts=[]
 function add(id,q,dir,r,reach,u,depth=0){
  const scale=Math.hypot(dir.x,dir.z)
  if(scale<.001)return
  if(fronts.length===5)fronts.shift()
  fronts.push({id,x:q.x,z:q.z,dx:dir.x/scale,dz:dir.z/scale,r,u,reach,depth,at:0,travel:0})
 }
 function step(dt){
  for(let j=fronts.length-1;j>=0;j--){
   const v=fronts[j],{id,r,u}=v
   const cut=id==='split',ice=id==='ice',water=id==='rain'
   const speed=cut?230:ice?85:water?28:id==='grow'?14:34
   const interval=cut?3.5:ice?3:Math.max(3,r*.44)
   v.travel+=speed*dt
   // Limit the worst frame after an interruption without skipping ground.
   for(let k=0;k<6&&v.at<=Math.min(v.travel,v.reach);k++,v.at+=interval){
    const x=v.x+v.dx*v.at,z=v.z+v.dz*v.at
    if(x<2||z<2||x>=w.size-2||z>=w.depth-2){v.at=Infinity;break}
    const y=w.height(x,z)
    if(cut){
     const width=clamp(3.3+v.depth*.049,3.3,8)
     w.slice(x,y+1.5,z,width+2,v.dz,-v.dx)
     w.damage(x,y,z,width,Math.min(10,v.depth/(width*.38)))
     m.damage(x,y,z,width,1,'cut',v.dx,v.dz)
     g.guardian.hit(x,y,z,width+1,18)
     if(k===0){g.strata.blast(x,y,z,width);g.rocks.blast(x,y,z,width,.74);w.dust(x,y,z,.53)}
    }else if(ice){
     raiseIce(w,x,z,r,u)
     g.grains.emit(x,Math.max(y,w.water.level(x,z)),z,'ice',96,3)
    }else if(water){
     w.water.rain(x,z,r,.21+.38*u)
     w.water.splash(x,z,r,.74,v.dx*10,v.dz*10)
     g.grains.emit(x,Math.max(y,w.water.level(x,z)),z,'water',290,5)
    }else if(id==='grow')m.bloom(x,z,r,false)
    else if(id==='storm'){
     g.strike(x,z,r,u)
    }else if(id==='mist'){
     v.y=Math.max(y,w.water.level(x,z))+1
     const q={x,y:v.y,z}
     g.visuals.burst('mist',q,q,r,'#b4c9cf')
    }else if(id==='fire'){
     w.water.heat(x,z,r,u)
     m.damage(x,y,z,r,u,'blast')
     g.grains.emit(x,y+.25,z,'fire',220,r*.54)
    }
   }
   if(v.at>v.reach)fronts.splice(j,1)
  }
 }
 return {add,step,clear(){fronts.length=0}}
}
