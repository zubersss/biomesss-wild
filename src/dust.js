import {attribute} from 'three/tsl'

// Relative suspended mass at 0, 0.5, 1, 2, 3, 4 seconds. Four seeds per
// profile in the 256³ velocity study, reduced to scalars for the phone.
const fine=[1,.8343,.6926,.4235,.2551,.1713]
const sand=[1,.6958,.4297,.1455,.0714,.0402]
const powder=[1,.7548,.5784,.3182,.165,.0867]
const damp=[1,.507,.209,.0382,.0109,.0028]
export function suspended(age,biome,rain){
 const profile=biome==='dunes'?sand:biome==='snow'?powder:fine
 const t=Math.max(0,Math.min(5,age<1?age*2:age+1)),i=Math.min(4,Math.floor(t)),u=t-i
 const dry=profile[i]+(profile[i+1]-profile[i])*u
 const wet=damp[i]+(damp[i+1]-damp[i])*u
 return (dry+(wet-dry)*Math.max(0,Math.min(1,rain)))*Math.max(0,Math.min(1,5-age))
}
// Sparse rolling dust around heavier fragments, separate from hard grains.
export function createDust(T,scene,w){
 const n=68,cv=document.createElement('canvas');cv.width=cv.height=96
 const c=cv.getContext('2d');let seed=127
 const rng=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
 for(let i=0;i<65;i++){
  const a=rng()*6.28,d=26*Math.sqrt(rng()),r=9+rng()*13
  const x=48+Math.sin(a)*d,y=48+Math.cos(a)*d
  const gradient=c.createRadialGradient(x,y,0,x,y,r)
  gradient.addColorStop(0,'#ffffff68');gradient.addColorStop(1,'#ffffff00')
  c.fillStyle=gradient;c.fillRect(0,0,96,96)
 }
 const tex=new T.CanvasTexture(cv)
 const mat=new T.MeshBasicNodeMaterial({map:tex,transparent:true,depthWrite:false,color:w.biome==='snow'?0xe8f2ff:w.biome==='dunes'?0xf5cb90:0xd1ad82})
 const mesh=new T.InstancedMesh(new T.PlaneGeometry(),mat,n)
 const opacity=new T.InstancedBufferAttribute(new Float32Array(n),1)
 mesh.geometry.setAttribute('suspension',opacity)
 mat.opacityNode=attribute('suspension','float')
 mesh.name='Windborne dust';mesh.userData.noMirror=true
 const light=new T.Color()
 mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh)
 const body=new T.Object3D(),pool=Array.from({length:n},()=>({age:0,end:0}))
 let cursor=0,budget=16,wind=0
 w.dust=(x,y,z,power)=>{
  const q=Math.max(.08,Math.min(1,power))
  w.foley?.debris(x,y,z,q)
  for(let k=0;k<2+q*6&&budget>0;k++,budget--){
   const p=pool[cursor++%n],angle=6.28*rng(),s=(2+6*q)*rng()
   p.drifting=false;p.x=x;p.y=y+.36;p.z=z;p.age=0;p.end=4.1+.9*rng()
   p.wet=w.water?.liquid?.(x,z)?1:scene.userData.weather||0
   p.dx=Math.cos(angle)*s;p.dy=q*(2+3*rng());p.dz=Math.sin(angle)*s;p.r=.5+q*(2+5*rng());p.angle=angle
  }
 }
 return (dt,camera,f)=>{
  budget=16;let i=0
  if(w.biome==='dunes'&&(wind-=dt)<0){
   wind=.16+rng()*.28
   const x=camera.position.x+rng()*49-35,z=camera.position.z+rng()*54-27,y=w.height(x,z)
   if(y>0&&Math.abs(camera.position.y-y)<17){
    const b=pool[cursor++%n]
    Object.assign(b,{x,y:y+.27,z,dx:11,dy:.49,dz:3.2,age:0,end:2+rng()*3,r:1.52+rng()*1.7,angle:0,drifting:true})
   }
  }
  const daylight=scene.userData.daylight??1,orb=scene.userData.orb
  const rain=scene.userData.weather||0
  const drag=Math.exp(-1.5*dt),settle=1-Math.exp(-2.25*dt)
  const fall=w.biome==='dunes'?.81:w.biome==='snow'?.28:.41
  for(const p of pool){
   if(p.age>=p.end)continue
   p.age+=dt
   if(p.age>=p.end)continue
   const u=Math.min(1,p.age/p.end),dx=p.x-f.x,dz=p.z-f.z,dy=p.y-f.y,d=Math.hypot(dx,dz)
   const influence=Math.max(0,1-Math.hypot(d,dy*.65)/Math.max(.1,f.radius))*f.strength*dt
   if(influence>0){
    if(f.mode==='whirl'){
     // Same spin as the fine grain column. A heavier impact cloud
     // remains wider, drawing inward and climbing more slowly.
     const spin=19/Math.max(1,d),follow=Math.min(1,6*influence)
     p.dx+=(-dx*1.4-dz*spin-p.dx)*follow;p.dz+=(-dz*1.4+dx*spin-p.dz)*follow
     p.dy+=influence*21
    }else if(f.mode==='gather'){
     const k=Math.min(1,6*influence)
     p.dx+=(-dx*2.8-p.dx)*k;p.dz+=(-dz*2.8-p.dz)*k;p.dy+=(-dy*2.8-p.dy)*k
    }else if(f.mode==='push'){
     p.dx+=(f.dx||0)*influence*66;p.dz+=(f.dz||0)*influence*66;p.dy+=(f.dy||0)*influence*66
    }else if(f.mode==='lift'||f.mode==='fire')p.dy+=18*influence
    else if(f.mode==='crush'||f.mode==='rain')p.dy-=33*influence
   }
   if(!p.drifting)p.wet=Math.max(p.wet,rain,f.mode==='rain'?Math.min(1,6*influence+p.wet):0)
   const loss=p.drifting?1:suspended(p.age,w.biome,p.wet)
   if(loss<.012){p.age=p.end;continue}
   const stream=(1.6+rain*2.6)*(.48+.32*Math.min(1,p.age*.5))
   p.x+=(p.dx+stream)*dt;p.z+=(p.dz+.33*stream)*dt
   // The initial hit carries its own momentum. Later dust slowly mixes
   // into the wind, with only suspended fines still rising in the wake.
   const target=p.drifting?-.45:(.79*loss-fall-.7*p.wet)
   p.dy+=(target-p.dy)*settle
   p.y=Math.max(w.height(p.x,p.z)+.14,p.y+dt*p.dy)
   p.dx*=drag;p.dz*=drag
   body.position.set(p.x,p.y,p.z);body.quaternion.copy(camera.quaternion);body.rotateZ(p.drifting?.04:p.angle+u*.55)
   body.scale.setScalar(p.r*(.42+.77*(1-Math.exp(-p.age*2.8))))
   if(p.drifting){body.scale.x*=2.73;body.scale.y*=.31}
   const exposure=Math.min(1,p.age*8)*Math.min(1,4*(1-u))
   light.setRGB(.15+.85*daylight,.20+.80*daylight,.34+.66*daylight)
   if(orb?.intensity>0){
    const warm=Math.min(1.7,.52*orb.intensity/(6+orb.position.distanceToSquared(body.position)))
    light.r+=orb.color.r*warm;light.g+=orb.color.g*warm;light.b+=orb.color.b*warm
   }
   opacity.setX(i,.38*exposure*loss)
   body.updateMatrix();mesh.setColorAt(i,light);mesh.setMatrixAt(i++,body.matrix)
  }
  mesh.count=i;mesh.visible=i>0;if(i)opacity.needsUpdate=mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
 }
}
