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
 const mat=new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,color:w.biome==='snow'?0xe8f2ff:w.biome==='dunes'?0xf5cb90:0xd1ad82,opacity:.29})
 const mesh=new T.InstancedMesh(new T.PlaneGeometry(),mat,n)
 mesh.name='Windborne dust';mesh.userData.noMirror=true
 const light=new T.Color()
 mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh)
 const body=new T.Object3D(),pool=Array.from({length:n},()=>({age:0,end:0}))
 let cursor=0,budget=16,wind=0
 w.dust=(x,y,z,power)=>{
  const q=Math.max(.08,Math.min(1,power))
  for(let k=0;k<2+q*6&&budget>0;k++,budget--){
   const p=pool[cursor++%n],angle=6.28*rng(),s=(2+6*q)*rng()
   p.drifting=false;p.x=x;p.y=y+.36;p.z=z;p.age=0;p.end=1.5+rng()*2.5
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
  for(const p of pool){
   if(p.age>=p.end)continue
   p.age+=dt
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
   p.x+=(p.dx+1.6)*dt;p.dy-=dt*1.55;p.y=Math.max(w.height(p.x,p.z)+.14,p.y+dt*p.dy);p.z+=p.dz*dt
   p.dx*=1-dt*1.5;p.dz*=1-dt*1.5
   body.position.set(p.x,p.y,p.z);body.quaternion.copy(camera.quaternion);body.rotateZ(p.drifting?.04:p.angle+u*.55)
   body.scale.setScalar(p.r*(.38+.86*Math.sin(Math.PI*u))*Math.min(1,(1-u)*3))
   if(p.drifting){body.scale.x*=2.73;body.scale.y*=.31}
   const exposure=Math.min(1,4*u)*Math.min(1,3*(1-u))
   light.setRGB(.15+.85*daylight,.20+.80*daylight,.34+.66*daylight)
   if(orb?.intensity>0){
    const warm=Math.min(1.7,.52*orb.intensity/(6+orb.position.distanceToSquared(body.position)))
    light.r+=orb.color.r*warm;light.g+=orb.color.g*warm;light.b+=orb.color.b*warm
   }
   body.scale.multiplyScalar(.38+.62*exposure)
   body.updateMatrix();mesh.setColorAt(i,light);mesh.setMatrixAt(i++,body.matrix)
  }
  mesh.count=i;mesh.visible=i>0;if(i)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
 }
}
