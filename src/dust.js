import {attribute} from 'three/tsl'

// Relative suspended mass at 0, .5, 1, 2, 3, 4 s. The two columns are
// .42 and 1.0 impacts at 1.6 m/s in the 384³ wind pairs. The faster runs
// may lose mass at the domain boundary, so wind affects transport only.
const fine=[1,1, .847,.8489, .7225,.7133, .497,.4397, .3374,.2698, .2469,.1868]
const sand=[1,1, .7185,.7123, .4826,.4451, .205,.1566, .1139,.085, .0682,.0526]
const powder=[1,1, .7631,.7665, .5921,.5924, .3485,.3293, .1979,.1719, .1125,.0918]
const damp=[1,1, .531,.5209, .2471,.2161, .0586,.0437, .0189,.0147, .0055,.0047]
const unit=v=>Math.max(0,Math.min(1,v))
function mass(a,i,t,k){
 const low=a[i]+t*(a[i+2]-a[i]),high=a[i+1]+t*(a[i+3]-a[i+1])
 return low+(high-low)*k
}
export function suspended(age,biome,rain,power=1){
 const profile=biome==='dunes'?sand:biome==='snow'?powder:fine
 const t=Math.max(0,Math.min(5,age<1?age*2:age+1)),i=Math.min(4,Math.floor(t))
 const k=unit((power-.42)/.58),dry=mass(profile,2*i,t-i,k)
 return (dry+(mass(damp,2*i,t-i,k)-dry)*unit(rain))*unit(5-age)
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
 let cursor=0,budget=16,wind=0,clock=0
 const fall=w.biome==='dunes'?.81:w.biome==='snow'?.28:.41
 w.dust=(x,y,z,power=.42)=>{
  const q=Math.max(.08,unit(power)),wet=w.water?.liquid?.(x,z)?1:scene.userData.weather||0
  w.foley?.debris(x,y,z,q)
  for(let k=0;k<2+q*6&&budget>0;k++,budget--){
   const p=pool[cursor++%n],angle=6.28*rng(),s=(2+6*q)*Math.sqrt(rng())
   p.drifting=false;p.held=false;p.power=q;p.wet=wet
   p.x=x;p.y=y+.36;p.z=z;p.age=0;p.end=5
   p.dx=Math.cos(angle)*s;p.dy=q*(2+3*rng());p.dz=Math.sin(angle)*s;p.r=.5+q*(2+5*rng());p.angle=angle
  }
 }
 return (dt,camera,f,time=clock+dt,weather=scene.userData.weather||0)=>{
  budget=16;let i=0
  // Prewarm advances by ten seconds to flush every slot.
  if(dt>=5){for(const p of pool)p.end=0;mesh.visible=false;mesh.count=0;return}
  clock=time
  const rain=unit(weather),daylight=scene.userData.daylight??1,orb=scene.userData.orb
  // Same world-space gust and eddy phase as the fine grains.
  const wx=1.52+.55*Math.sin(time*.42)+4.3*rain,wz=.72+.67*Math.cos(time*.21)+2.5*rain
  const wy=.08*Math.cos(time*.83)-.48*rain
  if(w.biome==='dunes'&&(wind-=dt)<0){
   wind=.16+rng()*.28
   const x=camera.position.x+rng()*49-35,z=camera.position.z+rng()*54-27,y=w.height(x,z)
   if(y>0&&Math.abs(camera.position.y-y)<17){
    const b=pool[cursor++%n],push=9/Math.hypot(wx,wz)
    b.x=x;b.y=y+.27;b.z=z;b.dx=wx*push;b.dy=.49;b.dz=wz*push
    b.age=0;b.end=2+rng()*3;b.r=1.52+rng()*1.7;b.angle=0
    b.drifting=true;b.held=false;b.power=.42;b.wet=rain
   }
  }
  // Integrate relaxation over the whole interval so a hard impulse
  // carries the same distance on a short or a long frame.
  const drag=1-Math.exp(-1.75*dt),settle=1-Math.exp(-2.25*dt)
  const mode=f.mode,r=Math.max(.1,f.radius||0)
  const follow=mode==='gather'?1-Math.exp(-12*dt):mode==='whirl'?1-Math.exp(-7*f.strength*dt):0
  for(const p of pool){
   if(p.age>=p.end)continue
   p.age+=dt
   if(p.age>=p.end)continue
   const u=p.age/p.end,dx=p.x-f.x,dz=p.z-f.z,dy=p.y-f.y
   const dist2=dx*dx+dz*dz+dy*dy*.43
   const influence=f.strength>0?Math.max(0,1-dist2/(r*r))*f.strength*dt:0
   if(p.held&&mode!=='gather'){
    p.held=false
    // Apply the release once, including a sideways flick. The plume
    // then sheds momentum faster than the rocks travelling inside it.
    const speed=mode==='throw'&&!f.impact?24+13*f.strength:mode==='drift'?1.25:0
    p.dx=p.dx*.21+(f.dx||0)*speed;p.dz=p.dz*.21+(f.dz||0)*speed
    p.dy=p.dy*.21+(f.dy||0)*speed+.57
   }
   if(mode==='gather'&&(influence>0||p.held)){
    p.held=true
    const rate=Math.min(5.8,43/Math.sqrt(.01+dist2))
    p.dx+=(-dx*rate-p.dx)*follow;p.dz+=(-dz*rate-p.dz)*follow;p.dy+=(-dy*rate-p.dy)*follow
   }else if(mode==='whirl'&&f.strength>0&&Math.abs(dy)<2.3*r&&dx*dx+dz*dz<1.9*r*r){
    const d=Math.max(.1,Math.sqrt(dx*dx+dz*dz))
    const band=r*(.185+.019*p.r+.42*unit(dy/r))
    const spin=(5+.75*r+12*f.strength)/d,pull=5*(band-d)/d
    p.dx+=(dx*pull-dz*spin-p.dx)*follow;p.dz+=(dz*pull+dx*spin-p.dz)*follow
    p.dy+=(r*.68-.65*Math.max(0,dy)-p.dy)*follow
   }else if(influence>0){
    if(mode==='push'){
     p.dx+=(f.dx||0)*influence*66;p.dz+=(f.dz||0)*influence*66;p.dy+=(f.dy||0)*influence*66
    }else if(mode==='lift'||mode==='fire')p.dy+=18*influence
    else if(mode==='crush'||mode==='rain')p.dy-=33*influence
   }
   p.wet=Math.max(p.wet,rain,mode==='rain'?unit(6*influence+p.wet):0)
   const loss=p.drifting?1-.9*p.wet:suspended(p.age,w.biome,p.wet,p.power)
   if(loss<.003){p.age=p.end;continue}
   const wave=.028*p.x-.042*p.z+.15*time
   const eddy=(1-4*Math.abs(wave-Math.floor(wave)-.5))*(1+.56*rain)
   const bx=wx-.32*eddy,bz=wz+.65*eddy
   const target=wy+.23*eddy-(p.drifting?.45:fall+.7*p.wet)
   p.x+=bx*dt+(p.dx-bx)*(drag/1.75);p.z+=bz*dt+(p.dz-bz)*(drag/1.75)
   p.y+=target*dt+(p.dy-target)*(settle/2.25)
   p.dx+=(bx-p.dx)*drag;p.dz+=(bz-p.dz)*drag;p.dy+=(target-p.dy)*settle
   const floor=w.height(p.x,p.z)+.14
   if(p.y<floor){p.y=floor;p.dy=Math.max(0,p.dy)}
   body.position.set(p.x,p.y,p.z);body.quaternion.copy(camera.quaternion);body.rotateZ(p.drifting?.04:p.angle+u*.55)
   body.scale.setScalar(p.r*(.42+.77*(1-Math.exp(-p.age*2.8))))
   if(p.drifting){body.scale.x*=2.73;body.scale.y*=.31}
   const exposure=Math.min(1,p.age*8)*(p.drifting?Math.min(1,4*(1-u)):1)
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
