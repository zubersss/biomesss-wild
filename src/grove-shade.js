import {attribute,texture,uv} from 'three/tsl'

const {sin,cos,min,max,abs,hypot}=Math
const saturate=n=>min(1,max(0,n))

// Static projection of a trunk and clustered canopy. Prefilter the
// individual penumbrae so the distant outline doesn't sparkle on a turn.
function penumbra(T,pine){
 const n=64,data=new Uint8Array(n*n*4)
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=(i+.5)*2/n-1,y=(j+.5)*2/n-1
  const base=(x*x*4+(y+.48)**2*5)
  let coverage=.76*saturate(1-base)
  for(let k=0;k<9;k++){
   const a=k*2.399963,d=.49-.032*k
   const u=x-cos(a)*d*(pine?.66:1),v=y-.21-sin(a)*d*.66
   const shadow=saturate(1-u*u*3.75-v*v*4.73)
   coverage+=(1-coverage)*shadow*.59
  }
  data[4*(i+j*n)+3]=Math.round(255*coverage)
 }
 const map=new T.DataTexture(data,n,n)
 map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
 map.needsUpdate=true
 return map
}

export function groveShade(T,parent,scene,w,height){
 const trees=[],g=new T.PlaneGeometry(2,2),mat=new T.MeshBasicNodeMaterial({
  color:0x0b2331,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
 })
 const count=parent.instanceMatrix.count
 const strength=new T.InstancedBufferAttribute(new Float32Array(count),1)
 strength.setUsage(T.DynamicDrawUsage);g.setAttribute('groveFalloff',strength)
 const map=penumbra(T,w.biome==='snow')
 mat.opacityNode=texture(map,uv()).a.mul(attribute('groveFalloff','float'))
 const m=new T.InstancedMesh(g,mat,count),matrix=new T.Matrix4()
 m.name='Grove contact';m.userData.noMirror=true;m.frustumCulled=false;m.count=0
 m.instanceMatrix.setUsage(T.DynamicDrawUsage);parent.add(m)
 let oldX=0,oldZ=0,oldDay=-1,oldHeight=-1
 function draw(p,view,changed){
  const sun=scene.userData.sun
  if(!sun){m.visible=false;return}
  const x=sun.target.position.x-sun.position.x,z=sun.target.position.z-sun.position.z
  const len=hypot(x,z)||1,u=x/len,v=z/len
  const elev=(sun.position.y-sun.target.position.y)/len
  const day=scene.userData.daylight??1
  if(!changed&&!view?.changed&&abs(oldX-u)+abs(oldZ-v)<.018&&abs(oldHeight-elev)<.05&&abs(oldDay-day)<.04)return
  oldX=u;oldZ=v;oldDay=day;oldHeight=elev
  const planes=view?.frustum.planes
  let n=0
  next:for(const tr of trees){
   if(tr.fall)continue
   const dx=p.x-tr.x,dz=p.z-tr.z,dy=p.y-tr.y,d=Math.sqrt(dx*dx+dy*dy+dz*dz)
   const opacity=saturate((d-39)/29)*saturate((612-d)/149)*saturate(tr.y*.6)
   if(!opacity)continue
   const k=tr.k,L=k*height*min(1.24,.57/max(.22,elev)),half=L*.68+1.7*k
   const width=(w.biome==='jungle'?5.2:w.biome==='snow'?3.05:4.19)*k
   const cx=tr.x+u*L*.5,cz=tr.z+v*L*.5
   if(planes)for(const plane of planes){
    const normal=plane.normal
    if(normal.x*cx+normal.y*tr.y+normal.z*cz+plane.constant < -half*2.4-21)continue next
   }
   // Tilt each card onto its local tangent plane. Keep it near the
   // receiver as terrain is excavated, and fade stamps at the waterline.
   const h=w.height(cx,cz)
   if(h<.32)continue
   const slopeX=(w.height(cx+width,cz)-w.height(cx-width,cz))*.5/width
   const slopeZ=(w.height(cx,cz+width)-w.height(cx,cz-width))*.5/width
   const skew=abs(slopeX)+abs(slopeZ)
   if(skew>1.9)continue
   const bias=.087+.26*saturate((d-70)/180)
   matrix.set(-v*width,u*half,0,cx,
    (u*slopeZ-v*slopeX)*width,(u*slopeX+v*slopeZ)*half,1,h+bias,
    u*width,v*half,0,cz,0,0,0,1)
   strength.setX(n,(.175+.36*day)*opacity*saturate(h*.63)*saturate(1.9-skew))
   m.setMatrixAt(n++,matrix)
   if(n===count)break
  }
  m.count=n;m.visible=n>0
  if(n)for(const attr of [m.instanceMatrix,strength]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true
  }
 }
 return {draw,trees,dispose(){parent.remove(m);g.dispose();mat.dispose();m.dispose();map.dispose()}}
}
