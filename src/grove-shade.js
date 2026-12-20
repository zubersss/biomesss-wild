import {attribute,dot,texture,uniform,varying,vec2} from 'three/tsl'
import {treeProfile} from './grove-maps.js'

const {sin,cos,min,max,abs,hypot}=Math
const saturate=n=>min(1,max(0,n))

// Static projection of a trunk and clustered canopy. Prefilter the
// individual penumbrae so the distant outline doesn't sparkle on a turn.
function penumbra(T,pine,biome){
 const n=64,data=new Uint8Array(n*n*4)
 const profile=biome&&treeProfile(biome)
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=(i+.5)*2/n-1,y=(j+.5)*2/n-1
  if(profile){
   // Fit within the original receiver budget. Keep the foot under
   // the trunk, taper the edges before the receiver mesh runs out.
   const edge=saturate((1-x*x-y*y)*6)
   const value=profile(x,(y+.72)*.60)
   const foot=saturate(1-(x*x+(y+.55)**2)*7)
   if(i&&j&&i<n-1&&j<n-1)data[4*(i+j*n)+3]=Math.round(255*edge*min(1,value+.32*foot*(1-value)))
   continue
  }
  const base=(x*x*4+(y+.48)**2*5)
  let coverage=.76*saturate(1-base)
  for(let k=0;k<9;k++){
   const a=k*2.399963,d=.49-.032*k
   const u=x-cos(a)*d*(pine?.66:1),v=y-.21-sin(a)*d*.66
   const shadow=saturate(1-u*u*3.75-v*v*4.73)
   coverage+=(1-coverage)*shadow*.59
  }
  if(i&&j&&i<n-1&&j<n-1)data[4*(i+j*n)+3]=Math.round(255*coverage)
 }
 const map=new T.DataTexture(data,n,n)
 map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
 map.needsUpdate=true
 return map
}

export function groveShade(T,parent,scene,w,height){
 // Stamp the receiving terrain triangles, including the stitched cells
 // around tile boundaries. A planar quad can hover over a crater or cut
 // across a slope. This mesh shares the exact land vertices, with a depth
 // bias at rasterization instead of a fixed vertical offset.
 const trees=[],g=new T.InstancedBufferGeometry(),mat=new T.MeshBasicNodeMaterial({
  color:0x15242b,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
 })
 const limit=w.biome==='jungle'?32768:18432
 const half=(w.biome==='jungle'?4.2:w.biome==='snow'?2.78:3.73)
 function buffer(name,size){
  const a=new T.InstancedBufferAttribute(new Float32Array(limit*size),size)
  // draw() already publishes each changed span. WebGPU treats dynamic
  // usage as a full upload even if the view and sun have stayed still.
  g.setAttribute(name,a)
  return a
 }
 const fitted=scene.userData.grovelight!==false
 const a=buffer('triA',fitted?4:3),b=buffer('triB',3),c=buffer('triC',3)
 const stamp=buffer('stamp',4),attributes=[a,b,c,stamp]
 const map=penumbra(T,w.biome==='snow',fitted?w.biome:null)
 const axes=uniform(new T.Vector4()),base=attribute('position','vec3'),spot=attribute('stamp','vec4')
 const first=attribute('triA',fitted?'vec4':'vec3')
 const vertex=first.xyz.mul(base.x).add(attribute('triB','vec3').mul(base.y))
  .add(attribute('triC','vec3').mul(base.z))
 const delta=vertex.xz.sub(spot.xy)
 // A rise on the receiving triangle intercepts a higher branch. Limit
 // the local adjustment to keep the decal inside its stitched footprint.
 const v=dot(delta,axes.zw).mul(spot.z)
 const rise=fitted?vertex.y.sub(first.w).mul(spot.z).div(2.1*height).clamp(-.10,.10):0
 const tex=varying(vec2(dot(delta,axes.xy).mul(spot.z),v.add(rise)).add(.5))
 mat.opacityNode=texture(map,tex).a.mul(varying(spot.w.mul(vertex.y.mul(1.8).clamp(0,1))))
 mat.positionNode=vertex
 g.setAttribute('position',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1],3))
 g.instanceCount=0
 const m=new T.Mesh(g,mat)
 m.name='Grove contact';m.userData.noMirror=true;m.frustumCulled=false
 m.userData.axes=axes.value;parent.add(m)
 const heights=w.heights,cols=w.cols
 const y=heights?(x,z)=>heights[(x>>1)+(z>>1)*cols]:(x,z)=>w.height(x,z)
 let n=0,cx,cz,scale,shade,projectX,projectZ,span,foot
 let oldX=0,oldZ=0,oldDay=-1,oldHeight=-1,oldWeather=-1
 const lastAngle=new T.Quaternion(),lastEye=new T.Vector3()
 const tiles=Math.ceil(w.size/128),steps=new Uint8Array(tiles*Math.ceil(w.depth/128))
 const tileKeys=new Uint16Array(steps.length)
 let tileCount=0
 function receiversChanged(){
  if(!w.groundStep)return false
  for(let i=0;i<tileCount;i++){
   const k=tileKeys[i]
   if(steps[k]!==w.groundStep((k%tiles)*128,Math.floor(k/tiles)*128))return true
  }
  return false
 }
 function triangle(x0,z0,x1,z1,x2,z2){
  if(n>=limit)return
  if(fitted)a.setXYZW(n,x0,y(x0,z0),z0,foot)
  else a.setXYZ(n,x0,y(x0,z0),z0)
  b.setXYZ(n,x1,y(x1,z1),z1)
  c.setXYZ(n,x2,y(x2,z2),z2)
  stamp.setXYZW(n++,cx,cz,scale,shade)
 }
 function edge(x,z,dx,dz,mx,mz,split){
  const count=split?max(abs(dx),abs(dz))/2:1
  dx/=count;dz/=count
  for(let i=0;i<count;i++){
   triangle(mx,mz,x,z,x+dx,z+dz)
   x+=dx;z+=dz
  }
 }
 function footprint(left,top,right,bottom){
  for(let tz=(top>>7)*128;tz<bottom;tz+=128)for(let tx=(left>>7)*128;tx<right;tx+=128){
   const step=w.groundStep?w.groundStep(tx,tz):4
   if(!step)continue
   const key=(tx+tz*tiles)>>7
   if(!steps[key]){steps[key]=step;tileKeys[tileCount++]=key}
   const endX=min(tx+128,right),endZ=min(tz+128,bottom)
   const ix=max(tx,Math.floor(left/step)*step),iz=max(tz,Math.floor(top/step)*step)
   const radius=.5*step*(abs(projectX)+abs(projectZ))
   const wLimit=half/scale+radius,lLimit=span/scale+radius
   for(let z=iz;z<endZ;z+=step)for(let x=ix;x<endX;x+=step){
    const mx=x+step*.5,mz=z+step*.5
    const dx=mx-cx,dz=mz-cz
    const l=abs(projectX*dx+projectZ*dz),w=abs(projectZ*dx-projectX*dz)
    if(l>lLimit||w>wLimit)continue
    const e=max(0,l-radius)*scale/span,h=max(0,w-radius)*scale/half
    if(e*e+h*h>1.12)continue
    const x1=x+step,z1=z+step
    if(step===2||(x>tx&&z>tz&&x1<tx+128&&z1<tz+128)){
     triangle(x,z,x,z1,x1,z)
     triangle(x1,z,x,z1,x1,z1)
    }else{
     edge(x,z,0,step,mx,mz,x===tx)
     edge(x,z1,step,0,mx,mz,z1===tz+128)
     edge(x1,z1,0,-step,mx,mz,x1===tx+128)
     edge(x1,z,-step,0,mx,mz,z===tz)
    }
    if(n>=limit)return
   }
  }
 }
 function draw(p,view,changed){
  const sun=scene.userData.sun
  if(!sun){m.visible=false;return}
  const x=sun.target.position.x-sun.position.x,z=sun.target.position.z-sun.position.z
  const len=hypot(x,z)||1,u=x/len,v=z/len
  const elev=(sun.position.y-sun.target.position.y)/len
  const day=scene.userData.daylight??1,weather=scene.userData.weather||0
  const shadeGain=scene.userData.leaf?.shade??(1-weather*.68)
  // The padded projection can survive small camera turns. A changed LOD
  // or physical edit always refreshes the receiver regardless of angle.
  const turned=view?.changed&&(!view.angles||abs(lastAngle.dot(view.angles))<.99982||lastEye.distanceToSquared(view.eye)>16)
  if(!changed&&!turned&&abs(oldX-u)+abs(oldZ-v)<.018&&abs(oldHeight-elev)<.03&&abs(oldDay-day)<.04&&abs(oldWeather-weather)<.05&&!receiversChanged())return
  if(view?.angles){lastAngle.copy(view.angles);lastEye.copy(view.eye)}
  steps.fill(0);tileCount=0
  oldX=projectX=u;oldZ=projectZ=v;oldDay=day;oldHeight=elev;oldWeather=weather
  const planes=view?.frustum.planes
  const length=height*min(1.24,.57/max(.22,elev))
  span=length*.68+1.7
  axes.value.set(-.5*v/half,.5*u/half,.5*u/span,.5*v/span)
  n=0
  // Fill the nearby cells first under an exceptionally crowded skyline.
  for(let pass=0;pass<2;pass++)next:for(const tr of trees){
   if(n>=limit)break
   if(tr.fall)continue
   const dx=p.x-tr.x,dz=p.z-tr.z,dy=p.y-tr.y,d2=dx*dx+dy*dy+dz*dz
   if(+(d2>321*321)!==pass)continue
   const d=Math.sqrt(d2),opacity=saturate((d-39)/29)*saturate((555-d)/117)*saturate(tr.y*.6)
   if(!opacity)continue
   const k=tr.k,L=k*length
   foot=tr.y
   cx=tr.x+u*L*.5;cz=tr.z+v*L*.5
   if(planes)for(const plane of planes){
    const normal=plane.normal
    if(normal.x*cx+normal.y*tr.y+normal.z*cz+plane.constant < -span*k*2.4-28)continue next
   }
   const rX=k*(abs(v)*half+abs(u)*span),rZ=k*(abs(u)*half+abs(v)*span)
   scale=1/k
   shade=(.12+.38*day)*opacity*shadeGain*saturate((limit-n)/1376)
   footprint(max(0,cx-rX),max(0,cz-rZ),min(w.size,cx+rX),min(w.depth,cz+rZ))
  }
  g.instanceCount=n;m.visible=n>0
  if(n)for(const attr of attributes){
   attr.clearUpdateRanges();attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true
  }
 }
 return {draw,trees,dispose(){parent.remove(m);g.dispose();mat.dispose();map.dispose()}}
}
