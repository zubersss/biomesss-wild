// The same metres, liquid surfaces and elemental fields as the rest of Wild.
// A cast creates a small, bounded set of sites. Visuals are rebuilt from those
// sites, so a checkpoint never has to serialize particles, lights or meshes.
import {duration,elementPowers,validElement} from './elements.js'
import {elementArt} from './element-art.js'
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
const sat=v=>clamp(v,0,1)
const {cos,sin,hypot,PI}=Math
const tau=2*PI,angle=2.39996323
const limit=80
const lifespan={lanterns:175,aurora:80,spring:22,vine:30,reef:480,...duration}
const hints={
 lanterns:'Moon lilies · Gust scatters them. Ice holds them still.',
 spring:'Wellspring · Freeze the source to stop the flow',
 reef:'Prism reef · Walk the new stones or break them apart',
 vine:'Briar net · Catches loose stone. Water feeds it.',
 aurora:'Aurora · Jump in the rising lights. Skystrike recharges them.'
}
export function createNature(T,scene,w,meadow){
 const water=w.water,sites=[],drift={x:0,z:0}
 const art=scene?gardenArt(T,scene):null
 const surface=(x,z)=>Math.max(w.height(x,z),water.level(x,z))
 let shine=0,pulse=0
 const key=(x,z)=>Math.round(z*.5)*w.cols+Math.round(x*.5)
 function add(id,x,z,r,life,seed){
  if(x<1||z<1||x>w.size-1||z>w.depth-1)return
  if(sites.length===limit)sites.shift()
  sites.push({id,x,z,r,life,seed,y:surface(x,z),age:0,vx:0,vz:0,energy:0})
  return sites.at(-1)
 }
 const elements=elementPowers(w,meadow,sites,add,surface)
 // Grow a path with a walkable centre and a faceted shoulder. Skip building
 // footings, passages and water too deep for the +10 m terrain edit budget.
 function path(q,p,r){
  const d=hypot(q.x-p.x,q.z-p.z)
  const dx=d>.1?(q.x-p.x)/d:sin(p.yaw||0),dz=d>.1?(q.z-p.z)/d:-cos(p.yaw||0)
  let count=0
  for(let k=-2;k<=Math.min(5,Math.round(r*.18));k++){
   const ox=q.x+3.55*k*dx+sin(k*1.7)*dz,oz=q.z+3.55*k*dz-sin(k*1.7)*dx
   const x=2*Math.round(ox/2),z=2*Math.round(oz/2)
   if(x<4||z<4||x>w.size-4||z>w.depth-4)continue
   const idx=key(x,z),h=w.heights,low=h[idx]
   const y=Math.max(.47,low+.59,water.level(x,z)+.35)
   if(y>w.base[idx]+10||w.clearAt(x,z)||Number.isFinite(w.strata?.ceiling(x,z)))continue
   for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    const at=idx+i+j*w.cols,X=x+2*i,Z=z+2*j
    if(w.clearAt(X,Z)||Number.isFinite(w.strata?.ceiling(X,Z)))continue
    const target=Math.min(w.base[at]+10,y-.37*(i*i+j*j))
    if(target<=h[at])continue
    h[at]=target;w.mark(at)
   }
   water.thaw(x,z,2.6)
   water.splash(x,z,4,.39)
   w.ripple?.(x,z,.32,4)
   // Crystals grow off-centre so the actual tread stays clear.
   add('reef',x,z,1.2,lifespan.reef,k+2)
   sites.at(-1).anchor=h[idx]
   count++
  }
  if(count)w.version++
  return count
 }
 function cast(id,q,r,u,g){
  if(!Object.hasOwn(lifespan,id))return false
  if(Object.hasOwn(duration,id))return elements.cast(id,q,r,u,g)
  const p=g.p
  if(id==='aurora'){
   g.period=2
   for(let i=sites.length-1;i>=0;i--)if(sites[i].id===id)sites.splice(i,1)
   q.x=p.x;q.z=p.z
  }else{
   const dx=q.x-p.x,dz=q.z-p.z,n=Math.max(1,hypot(dx,dz)/(id==='reef'?26:16+9*u))
   q.x=clamp(p.x+dx/n,1,w.size-1);q.z=clamp(p.z+dz/n,1,w.depth-1)
  }
  const x=q.x,z=q.z
  q.y=surface(x,z)
  if(id==='lanterns'){
   const count=Math.round(9+u*12)
   for(let i=0;i<count;i++){
    const a=angle*i,d=Math.sqrt(i/count)*Math.min(10,r*.4)
    add(id,x+d*cos(a),z+d*sin(a),.32+.14*(i%5)/4,lifespan[id],i)
   }
   w.attract?.(x,z,34,12)
  }else if(id==='reef'){
   if(!path(q,p,r)){g.note('Aim at open ground or shallower water');return true}
   q.y=surface(x,z)
  }else{
   const radius=clamp(r*(id==='spring'?.22:.68),id==='spring'?3:5,id==='spring'?6:18)
   add(id,x,z,radius,lifespan[id]*(.65+.35*u),0)
   if(id==='spring'){
    water.thaw(x,z,radius)
    water.rain(x,z,radius,.82)
    meadow.nourish(x,z,radius*1.6)
   }else if(id==='aurora'){
    w.drift?.(x,q.y+1,z,0x7effdf,68,0,-2)
   }else if(id==='vine')meadow.nourish(x,z,radius*.7)
  }
  g.note(hints[id])
  return true
 }
 function charge(x,z,r){
  for(const s of sites){
   if(hypot(x-s.x,z-s.z)>r+s.r)continue
   if(s.id==='aurora')s.life=Math.min(105,s.life+14)
   if(s.id==='swarm'||s.id==='vent')s.energy=1
   if(s.id==='lanterns'||s.id==='reef'||s.id==='aurora')s.energy=1
  }
 }
 function lift(p){
  let force=0
  for(const s of sites)if(s.id==='aurora'&&shine>0){
   force=Math.max(force,sat((1-hypot(s.x-p.x,s.z-p.z)/s.r)*2)*sat((s.y+22-p.y)/11)*sat(s.life/4))
  }else if(s.id==='vent'&&s.energy>.15){
   force=Math.max(force,sat(1-hypot(s.x-p.x,s.z-p.z)/s.r)*sat((s.y+13-p.y)/7)*s.energy*sat(s.life))
  }
  return force
 }
 function step(dt,t,p,f,period,g){
  f.thermal=false
  shine=0;pulse-=dt
  const tick=pulse<=0
  if(tick)pulse+=.32
  let snare=null,distance=Infinity
  // Only one secondary driver may write the shared field. Apply it
  // before advecting other sites so the result is independent of order.
  if(f.mode==='idle'){
   let driver
   for(const s of sites){
    if(s.id==='vent'&&s.energy>.15)driver=s
    if(s.id==='slip'){driver=s;break}
   }
   if(driver){
    const s=driver,wind=s.id==='slip'
    f.thermal=!wind
    f.mode=wind?'push':'lift'
    f.x=s.x;f.y=s.y+.55;f.z=s.z;f.radius=s.r
    f.dx=wind?s.vx:0;f.dz=wind?s.vz:0;f.dy=wind?.09:1
    f.strength=(.5+.5*s.power)*sat(2*s.life)*(wind?1:s.energy*.68)
   }
  }
  if(tick&&f.mode==='rain'&&Math.abs(f.y-surface(f.x,f.z))<f.radius+6)meadow.nourish(f.x,f.z,f.radius)
  for(let i=sites.length-1;i>=0;i--){
   const s=sites[i],{x,z,id,r}=s
   s.life-=dt;s.age+=dt;s.energy=Math.max(0,s.energy-dt*.51)
   const d=hypot(f.x-x,f.z-z,f.y-s.y),effect=sat(1-d/f.radius)*f.strength
   const ice=water.frozen(x,z)
   const burning=water.fire.has(key(x,z))||(effect>0&&f.mode==='fire')
   if(id==='reef'&&Math.abs(w.height(x,z)-s.anchor)>.32)s.life=0
   if(id==='vine'&&burning)s.life-=dt*40
   if(id==='lanterns'&&burning){s.energy=1;s.life-=dt*25}
   if(s.life<=0){sites.splice(i,1);continue}
   if(Object.hasOwn(duration,id)){
    elements.step(s,dt,t,p,f,tick,burning,ice,effect,g)
    if(s.life<=0)sites.splice(i,1)
   }else if(id==='lanterns'){
    const wet=water.liquid(x,z)
    if(ice){s.vx=s.vz=0}
    else{
     water.current(x,z,drift)
     const wind=effect*(f.mode==='push'?10:f.mode==='whirl'?7:0)
     const k=1-Math.exp(-dt*(wet?2.4:4))
     const turn=f.mode==='whirl',div=Math.max(1,d)
     s.vx+=k*(drift.x+.19*sin(t*.57+s.seed)+wind*(turn?(f.z-z)/div:f.dx)-s.vx)
     s.vz+=k*(drift.z+.13*cos(t*.73+s.seed)+wind*(turn?(x-f.x)/div:f.dz)-s.vz)
     s.x=clamp(x+s.vx*dt,1,w.size-1);s.z=clamp(z+s.vz*dt,1,w.depth-1)
    }
    const base=surface(s.x,s.z)
    const goal=base+(wet||ice?.09:.91)+(ice?0:(wet?.044:.18)*sin(t*2+s.seed))
    s.y=Math.max(base+.04,s.y+(goal-s.y)*(1-Math.exp(-dt*6)))
    if(tick&&wet&&!ice&&hypot(s.vx,s.vz)>1.2&&s.seed%3===0)w.ripple?.(s.x,s.z,.12,1.3)
   }else{
    s.y=surface(x,z)
    if(id==='aurora'){
     shine=period===2?sat(s.age*.91)*sat(s.life/5)*(1+.48*s.energy):0
     if(tick&&shine>.1){
      w.drift?.(x,s.y+.4,z,0x83fedd,7,2*cos(t),2*sin(t))
      if(s.energy>.3)water.thaw(x,z,r,.21*s.energy)
     }
    }else if(id==='spring'){
     s.frozen=ice
     if(tick&&!ice){
      water.rain(x,z,r,.29);meadow.nourish(x,z,r*1.8)
      w.ripple?.(x,z,.19,r);w.attract?.(x,z,25,3)
     }
    }else if(id==='vine'){
     if(effect&&f.mode==='rain')s.life=Math.min(45,s.life+dt*5*effect)
     const gap=hypot(x-p.x,z-p.z)
     if(gap<distance&&!burning){snare=s;distance=gap}
    }
   }
  }
  // Direct control always wins. With several planted nets, the nearest
  // one supplies the physical constraint when the caster lets go.
  if(snare&&f.mode==='idle'){
   Object.assign(f,{mode:'vine',x:snare.x,y:snare.y+1,z:snare.z,radius:snare.r,strength:sat(snare.life)*sat(snare.age*3)})
  }
  art?.draw(sites,t,p,shine)
 }
 function restore(data){
  sites.length=0;pulse=shine=0
  if(!Array.isArray(data))return
  for(const s of data.slice(-limit)){
   if(!s||!Object.hasOwn(lifespan,s.id)||!Number.isFinite(s.x+s.y+s.z+s.vx+s.vz+s.seed+s.energy+s.age+s.r+s.life))continue
   if(s.r<=0||s.r>18||s.age<0||s.energy<0||s.energy>1||s.id==='reef'&&!Number.isFinite(s.anchor))continue
   if(s.x<1||s.x>w.size-1||s.z<1||s.z>w.depth-1||s.life<=0)continue
   if(Object.hasOwn(duration,s.id)&&!validElement(s,w))continue
   sites.push({...s})
  }
 }
 return {cast,step,lift,charge,restore,save:()=>sites.map(s=>({...s})),
  get aurora(){return shine},glow:(light,beacon)=>art?.glow(light,beacon)}
}

// Four shared draws for every garden. Individual illuminated petals have a
// pinched base, a raised central vein, and a pale, slightly recurved tip.
function gardenArt(T,scene){
 const layers=[],halos=new Float32Array(256*7),o=new T.Object3D(),tint=new T.Color(),up=new T.Vector3(0,1,0),axis=new T.Vector3()
 const sources=new Array(256),beacons=new WeakMap()
 let glowCount=0,source,lightIndex=0,daylight=1
 function halo(x,y,z,r,color,gain,watts=0){
  if(glowCount>=halos.length)return
  if(watts){
   let key=source
   if(lightIndex){
    let extra=beacons.get(source)
    if(!extra)beacons.set(source,extra=[])
    key=extra[lightIndex]??={}
   }
   sources[glowCount/7]=key
   lightIndex++
  }
  halos[glowCount++]=x;halos[glowCount++]=y;halos[glowCount++]=z
  halos[glowCount++]=r;halos[glowCount++]=color
  // Daylight washes out a halo, leaving the reflective core visible.
  halos[glowCount++]=gain*(.83-.51*daylight)
  halos[glowCount++]=watts*(1-.54*daylight)
 }
 function layer(name,geometry,capacity,material=new T.MeshBasicMaterial()){
  const mesh=new T.InstancedMesh(geometry,material,capacity)
  mesh.name=name;mesh.frustumCulled=false;mesh.count=0
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh);layers.push(mesh)
  return (x,y,z,w,h,d,ink,k=1,yaw=0,bend=0,quat)=>{
   if(mesh.count>=capacity)return
   if(quat)o.quaternion.copy(quat)
   else o.rotation.set(bend,yaw,0,'YXZ')
   o.position.set(x,y,z);o.scale.set(w,h,d);o.updateMatrix()
   mesh.setMatrixAt(mesh.count,o.matrix)
   // A ceiling on the common gain preserves hue and petal detail.
   if(material.isMeshBasicMaterial){
    k*=.68+.32*daylight
    if(k>.62)k=.62+.38*(k-.62)/(k-.24)
   }
   mesh.setColorAt(mesh.count++,tint.setHex(ink).multiplyScalar(k))
  }
 }
 const geom=new T.BufferGeometry(),verts=[],colors=[],tri=[]
 for(const [z,width,height,light] of [[0,.034,0,.21],[.39,.25,.087,.61],[.72,.24,.25,.85],[.91,.14,.43,.99],[1,.009,.48,.88]]){
  const base=verts.length/3
  for(const edge of [-1,0,1]){
   verts.push(edge*width,height+(edge?.042*sin(z*PI):.017),z)
   const v=light*(edge<0?.72:edge?.84:1)
   colors.push(v,v,v)
  }
  if(base)for(let i=base;i<base+2;i++)tri.push(i-3,i-2,i,i,i-2,i+1)
 }
 geom.setAttribute('position',new T.Float32BufferAttribute(verts,3))
 geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));geom.setIndex(tri)
 const petal=layer('Veined petals',geom,1650,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
 const seed=layer('Pollen, tears and rising dew',new T.IcosahedronGeometry(1,0),1536)
 const crystal=layer('Prism crowns',new T.OctahedronGeometry(1),480,new T.MeshStandardMaterial({flatShading:true,roughness:.22,metalness:.28}))
 const stem=layer('Briar stems',new T.CylinderGeometry(.75,1,1,5),1900,new T.MeshLambertMaterial())
 const lily=[0xe8c8b4,0xf3e7ce,0xe2bab8,0xececdc,0xf1dbbd]
 const glass=[0x9ebfc3,0x8eabb2,0xc3baaf,0xa7bec0]
 const rot=new T.Quaternion()
 const travelling=elementArt(seed,petal,crystal,halo,branch)
 function branch(a,b,c,x,y,z,r,color=0x85b952,gain=1){
  axis.set(x-a,y-b,z-c)
  const length=axis.length()
  rot.setFromUnitVectors(up,axis.normalize())
  stem((a+x)*.5,(b+y)*.5,(c+z)*.5,r,length+.023,r,color,gain,0,0,rot)
 }
 function flower(x,y,z,r,shade,t,energy=0,floating=false){
  const k=1+.48*energy
  for(let j=0;j<13;j++){
   const inner=j>7,a=j*(inner?tau/5:tau/8)+t,bend=inner?-.46:.09
   const h=r*(inner?.79:1)*(.95+.06*sin(j*2.49))
   petal(x,y,z,h,h,h,inner?0xffe6b4:shade,k,a,bend+.073*sin(j*2.18+t))
  }
  seed(x,y+.37*r,z,.21*r,.28*r,.21*r,0xffce7b,1.36*k)
  // Keep the bright part of a floating flower's glow above the opaque
  // water plane. Below the petal tips the reflection supplies its light.
  if(floating)halo(x,y+.66*r,z,3.15*r,0xf4d29b,.36*k,5*k)
  else halo(x,y+.61*r,z,4.5*r,0xe0b38b,.26*k,3.8*k)
 }
 function draw(sites,t,p,shine){
  daylight=sat(scene.userData.daylight??1)
  glowCount=0
  for(const layer of layers)layer.count=0
  // Recent casts get their full silhouette even in an old crowded garden.
  for(let index=sites.length-1;index>=0;index--){
   const s=sites[index]
   source=s;lightIndex=0
   const {id,x,y,z,r,age,life,energy,seed:i}=s
   if((x-p.x)**2+(z-p.z)**2>240**2)continue
   const fade=sat(age*2.24)*sat(life*.53)
   if(Object.hasOwn(duration,id)){
    travelling(s,t,fade)
   }else if(id==='lanterns'){
    flower(x,y,z,r*fade,lily[i%5],i+t*.19,energy,true)
    for(let j=0;j<3;j++){
     const h=(age*.46+j/3+i*.45)%1,a=h*5+i+j
     seed(x+.29*cos(a),y+.2+h*r*3.5,z+.29*sin(a),.015,.025,.015,0xeaca8c,sin(PI*h)*1.15*fade)
    }
   }else if(id==='reef'){
    for(let j=0;j<7;j++){
     const a=angle*j+i*.4,dx=x+.83*cos(a),dz=z+.83*sin(a),h=fade*(.34+.17*(j%4))
     const shade=glass[(i+j)%glass.length]
     crystal(dx,y+.079,dz,.24,h,.24,shade,1.27,a,.41)
     petal(dx,y+.07,dz,.17,h*.48,h*.89,shade,.74+energy,a,-.57)
     seed(dx+.39*h*sin(a),y+.08+.92*h,dz+.39*h*cos(a),.037,.059,.037,shade,.83+energy*1.24)
    }
    halo(x,y+.86,z,2.5,glass[i%4],.19+.37*energy,5+energy*4)
   }else if(id==='spring'){
    for(let j=0;j<92;j++){
     const a=tau*(j%7)/7,h=s.frozen?j/92:(age*.82+j*.053)%1,d=h*r*.47
     const H=fade*4*h*(1-h)*(2.6+.48*sin(j%7))
     const u=.036+.025*h
     seed(x+d*cos(a),y+H,z+d*sin(a),u,s.frozen?.121:.09,u,j%3?0x9fbfc5:0xdce4df,.69+.55*h)
    }
    halo(x,y+.68,z,3.7,0xabced1,.26,5)
   }else if(id==='vine'){
    for(let j=0;j<7;j++){
     let a=x,b=y-.36,c=z
     for(let k=1;k<=19;k++){
      const f=k*fade/19,q=tau*j/7+1.91*f+.062*sin(t+j)*f,d=r*(.52+.15*sin(j))*f
      const X=x+d*cos(q),Z=z+d*sin(q),Y=y+(.92+.44*cos(j*11))*sin(PI*f)+.71*f+.18*sin(f*14+j)
      branch(a,b,c,X,Y,Z,.047+.059*(1-f))
      if(k%2===0)petal(X,Y,Z,.59,.51,.74,0x78934e,.72,q+(k%4?1.21:-1.21),-.24)
      if(k===19)flower(X,Y,Z,.3*fade,0xd58776,j)
      a=X;b=Y;c=Z
     }
    }
   }else if(id==='aurora'){
    for(let j=0;j<142;j++){
     const f=(j*.027+age*.124)%1,a=j*angle+.88*t+4*f,d=r*(.24+(j%5)*.125)*(.68+.36*sin(f*PI))
     const X=x+d*cos(a),Y=y+17*f,Z=z+d*sin(a),shade=glass[j%4],m=sin(PI*f)*fade
     petal(X,Y,Z,.14*m,.23*m,.28*m,shade,.54+shine,a,-.58)
     if(!(j%3))halo(X,Y,Z,.64,shade,.34*m)
    }
   }
  }
  for(const m of layers){
   m.visible=!!m.count
   if(m.visible){
    m.instanceMatrix.clearUpdateRanges();m.instanceMatrix.addUpdateRange(0,m.count*16)
    m.instanceColor.clearUpdateRanges();m.instanceColor.addUpdateRange(0,m.count*3)
    m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true
   }
  }
 }
 function glow(light,beacon){
  for(let i=0;i<glowCount;i+=7){
   const x=halos[i],y=halos[i+1],z=halos[i+2],color=halos[i+4],watts=halos[i+6]
   light(x,y,z,halos[i+3],color,halos[i+5])
   if(watts)beacon(x,y,z,color,watts,sources[i/7])
  }
 }
 return {draw,glow}
}
