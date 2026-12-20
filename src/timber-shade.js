import {attribute,varying} from 'three/tsl'

// Sky visibility beside a partly submerged trunk. The coefficients are
// blocked daylight fractions from cosine-weighted rays against a finite
// cylinder at 57% displacement, averaged over 12 water and sky samples.
// Values are symmetric across the axis. The end caps taper earlier.
const across=[0,.89,.97,1.07,1.24,1.49,1.84,2.29,2.89]
const shade=[.44,.43546,.25604,.18523,.12266,.07659,.04528,.0262,0]
const length=[-1.35,-1.16,-1.01,-.9,0,.9,1.01,1.16,1.35]
const ends=[0,.11,.445,.995,1,.995,.445,.11,0]
const limit=48
export function createTimberShade(T,scene,w,logs){
 const g=new T.BufferGeometry(),p=[],alpha=[],indices=[]
 const n=2*across.length-1
 for(let i=0;i<length.length;i++)for(let j=0;j<n;j++){
  const u=j-across.length+1,k=Math.abs(u),index=i*n+j
  p.push(length[i],0,Math.sign(u)*across[k])
  alpha.push(shade[k]*ends[i])
  if(i&&j)indices.push(index-n-1,index-n,index-1,index-n,index,index-1)
 }
 g.setIndex(indices)
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('coverage',new T.Float32BufferAttribute(alpha,1))
 const amount=new T.InstancedBufferAttribute(new Float32Array(limit),1)
 g.setAttribute('weight',amount)
 const m=new T.MeshBasicNodeMaterial({color:0x031214,transparent:true,depthWrite:false,
   polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
 m.opacityNode=varying(attribute('coverage','float').mul(attribute('weight','float')))
 const patch=new T.InstancedMesh(g,m,limit),matrix=new T.Matrix4()
 patch.name='Waterline shade';patch.userData.noMirror=true
 patch.count=0;patch.visible=false;patch.renderOrder=1
 patch.instanceMatrix.setUsage(T.DynamicDrawUsage)
 patch.boundingSphere=new T.Sphere(new T.Vector3(),0)
 function step(camera){
  let size=0
  const a=logs.instanceMatrix.array,bounds=patch.boundingSphere
  bounds.radius=0
  for(let i=0;i<logs.count&&size<limit;i++){
   const j=i*16,x=a[j+12],y=a[j+13],z=a[j+14]
   const d2=(x-camera.x)**2+(z-camera.z)**2+(y-camera.y)**2
   if(d2>70*70)continue
   const level=w.water.level(x,z)
   if(level<=w.height(x,z)||w.water.frozen(x,z))continue
   const dx=a[j+4],dy=a[j+5],dz=a[j+6],half=Math.sqrt(dx*dx+dz*dz)
   const r=Math.hypot(a[j],a[j+1],a[j+2])
   if(half<.001||r<.001)continue
   const u=dx/half,v=dz/half
   // Clip the span to the waterline when one end tips out of the lake.
   const h=level-y,lean=Math.abs(dy),sign=dy<0?-1:1
   const low=Math.max(-1,(h-r)/Math.max(.0001,lean))
   const high=Math.min(1,(h+r)/Math.max(.0001,lean))
   if(high<=low)continue
   const f=.5*(low+high)*sign,L=half*(high-low)*.46
   const scale=Math.min(1,1.08-Math.abs(h-f*dy)/r)*Math.min(1,L/r)
   if(scale<=.015)continue
   const cx=x+dx*f,cz=z+dz*f
   matrix.set(u*L,0,-v*r,cx, 0,1,0,level+.003, v*L,0,u*r,cz, 0,0,0,1)
   patch.setMatrixAt(size,matrix)
   amount.setX(size,scale*Math.min(1,(4900-d2)/3300))
   if(!size)bounds.center.set(cx,level,cz)
   bounds.radius=Math.max(bounds.radius,Math.hypot(cx-bounds.center.x,cz-bounds.center.z,level-bounds.center.y)+5)
   size++
  }
  patch.visible=size>0;patch.count=size
  if(!size)return
  if(!patch.parent)scene.add(patch)
  patch.instanceMatrix.needsUpdate=amount.needsUpdate=true
 }
 return {step,dispose(){scene.remove(patch);patch.dispose();g.dispose();m.dispose()}}
}
