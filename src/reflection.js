import * as T from 'three/webgpu'
import {uniform,texture,screenUV,vec2,mix,smoothstep} from 'three/tsl'

// An auxiliary reflected view contributes actual moving geometry. The water
// shader separately traces relief and lights, so sky/land outside this camera
// and pools at different elevations do not sample the wrong image.
export function reflectView(cam,mirror,level,system){
 mirror.coordinateSystem=system
 mirror.fov=cam.fov;mirror.aspect=cam.aspect;mirror.near=cam.near;mirror.far=cam.far
 mirror.updateProjectionMatrix()
 const look=cam.getWorldDirection(new T.Vector3())
 look.y*=-1
 mirror.position.copy(cam.position);mirror.position.y=level*2-cam.position.y
 mirror.up.set(0,1,0).applyQuaternion(cam.quaternion);mirror.up.y*=-1
 mirror.lookAt(look.add(mirror.position))
 mirror.updateMatrixWorld()
 const plane=new T.Plane(new T.Vector3(0,1,0),-level-.005).applyMatrix4(mirror.matrixWorldInverse)
 // Move the near clipping plane onto the water. WebGL near Z is -1, WebGPU 0.
 const v=new T.Vector4(...plane.normal,plane.constant)
 const corner=new T.Vector4(Math.sign(v.x)||1,Math.sign(v.y)||1,1,1)
 corner.applyMatrix4(mirror.projectionMatrixInverse)
 const gl=system===T.WebGLCoordinateSystem,d=v.dot(corner)
 if(d<.0001)return false
 v.multiplyScalar((gl?2:1)/d)
 const e=mirror.projectionMatrix.elements
 e[2]=v.x;e[6]=v.y;e[10]=v.z+(gl?1:0);e[14]=v.w
 mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
 return true
}

export function createReflection(scene,w,renderer){
 const mirror=new T.PerspectiveCamera(),clear=new T.Color(),hidden=[]
 const target=new T.RenderTarget(4,4,{type:T.HalfFloatType})
 const strength=uniform(0),plane=uniform(0)
 const sample=(pos,normal,fallback)=>{
  const uv=vec2(screenUV.x.oneMinus(),screenUV.y).add(normal.xz.mul(vec2(.14,.225)))
  const safe=uv.min(uv.oneMinus()).min(.06)
  const inside=smoothstep(0,.044,safe.x.min(safe.y))
  const pixel=texture(target.texture,uv).level(0).toVar()
  const confidence=inside.mul(strength).mul(smoothstep(.08,.7,pos.y.sub(plane).abs()).oneMinus())
  return mix(fallback,pixel.rgb,pixel.a.clamp().mul(confidence))
 }
 // Pick one surface. A pool should not capture a distant lake's reflection.
 function choose(camera){
  const {x,y,z}=camera.position
  if(y<.12||y>135)return null
  let best=Infinity,level=null
  for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
   const X=x+i*6,Z=z+j*6
   if(X<0||Z<0||X>w.size||Z>w.depth)continue
   const ground=w.height(X,Z),h=w.water.level(X,Z),d=i*i+j*j
   if(d>=best||y<h+.12||h-ground<.071)continue
   best=d;level=h
  }
  if(best>2)for(const [idx,v] of w.water.wet){
   if(v.depth<.13)continue
   const d=((idx%w.cols*2-x)**2+(Math.floor(idx/w.cols)*2-z)**2)/36
   const h=w.heights[idx]+v.depth
   if(d<best&&d<24&&y>h+.12){best=d;level=h}
  }
  return level
 }
 function capture(camera,enabled){
  strength.value=0
  if(!enabled)return
  const level=choose(camera)
  if(level===null||!reflectView(camera,mirror,level,renderer.coordinateSystem))return
  plane.value=level;strength.value=.94
  const canvas=renderer.domElement
  const scale=Math.min(.65,960/Math.max(canvas.width,canvas.height))
  target.setSize(Math.max(1,Math.round(canvas.width*scale)),Math.max(1,Math.round(canvas.height*scale)))
  const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha()
  renderer.getClearColor(clear)
  try{
   for(const child of scene.children){
    if(!child.visible||!child.isMesh)continue
    if(child.userData.noMirror||child.name==='Runoff and ice'||child.name.startsWith('Tall grass ')){
     hidden.push(child);child.visible=false
    }
   }
   renderer.setRenderTarget(target)
   renderer.setClearColor(0,0)
   renderer.render(scene,mirror)
  }finally{
   renderer.setRenderTarget(previous);renderer.setClearColor(clear,alpha)
   for(const child of hidden)child.visible=true
   hidden.length=0
  }
 }
 return {capture,sample}
}
