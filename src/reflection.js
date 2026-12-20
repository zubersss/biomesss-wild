import * as T from 'three/webgpu'
import {uniform,texture,vec4,vec2,mix,smoothstep} from 'three/tsl'

// An auxiliary reflected view contributes actual moving geometry. The water
// shader separately traces relief and lights, so sky/land outside this camera
// and pools at different elevations do not sample the wrong image.
const look=new T.Vector3(),clipPlane=new T.Plane(),v=new T.Vector4(),corner=new T.Vector4()
export function reflectView(cam,mirror,level,system){
 mirror.coordinateSystem=system
 mirror.fov=cam.fov;mirror.aspect=cam.aspect;mirror.near=cam.near;mirror.far=cam.far
 mirror.updateProjectionMatrix()
 cam.getWorldDirection(look)
 look.y*=-1
 mirror.position.copy(cam.position);mirror.position.y=level*2-cam.position.y
 mirror.up.set(0,1,0).applyQuaternion(cam.quaternion);mirror.up.y*=-1
 mirror.lookAt(look.add(mirror.position))
 mirror.updateMatrixWorld()
 const plane=clipPlane.setComponents(0,1,0,-level-.005).applyMatrix4(mirror.matrixWorldInverse)
 // Move the near clipping plane onto the water. WebGL near Z is -1, WebGPU 0.
 v.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
 corner.set(Math.sign(v.x)||1,Math.sign(v.y)||1,1,1)
 corner.applyMatrix4(mirror.projectionMatrixInverse)
 const gl=system===T.WebGLCoordinateSystem,d=v.dot(corner)
 if(d<.0001)return false
 v.multiplyScalar((gl?2:1)/d)
 const e=mirror.projectionMatrix.elements
 e[2]=v.x;e[6]=v.y;e[10]=v.z+(gl?1:0);e[14]=v.w
 mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
 return true
}

// Search an eye-local footprint, independent of the number of wet cells.
// Favour visible water in front of the traveller over puddles behind them.
export function waterPlane(camera,w,previous=null){
 const {x,y,z}=camera.position
 if(y<.12)return null
 camera.getWorldDirection(look)
 let best=Infinity,level=null
 for(let j=-5;j<=5;j++)for(let i=-5;i<=5;i++){
  const x0=x+i*5,z0=z+j*5
  if(x0<0||z0<0||x0>w.size||z0>w.depth)continue
  const forward=i*look.x+j*look.z
  const d=i*i+j*j
  if(forward< -1||d>best+3)continue
  const h=w.water.level(x0,z0)
  if(y<h+.12||y>h+125||h-w.height(x0,z0)<.075||w.water.frozen(x0,z0))continue
  const score=d-.35*forward-(previous!==null&&Math.abs(h-previous)<.28?1.5:0)
  if(score<best){best=score;level=h}
 }
 return level
}
export function createReflection(scene,w,renderer,shadow,phone){
 const mirror=new T.PerspectiveCamera(),clear=new T.Color(),hidden=[]
 const target=new T.RenderTarget(4,4,{type:T.HalfFloatType,generateMipmaps:false})
 target.texture.name='Nightfall reflected geometry'
 // Even a dry first frame binds the sampler.
 renderer.initRenderTarget(target)
 const strength=uniform(0),plane=uniform(0),projection=uniform(new T.Matrix4())
 const sample=(pos,normal,fallback)=>{
  // Project the actual water point with the most recent reflected view.
  // Three's TextureNode accounts for the render-target origin on WebGL.
  const h=projection.mul(vec4(pos,1)).toVar()
  const uv=h.xy.div(h.w.max(.0001)).mul(vec2(.5,-.5)).add(.5)
    .add(normal.xz.mul(vec2(.095,.18))).toVar()
  const safe=uv.min(uv.oneMinus())
  const inside=smoothstep(0,.042,safe.x.min(safe.y)).mul(smoothstep(.05,.4,h.w))
  const pixel=texture(target.texture,uv).level(0).toVar()
  const weight=inside.mul(strength).mul(smoothstep(.07,.48,pos.y.sub(plane).abs()).oneMinus())
  return mix(fallback,pixel.rgb,pixel.a.clamp().mul(weight))
 }
 const stats={frames:0,level:null,width:0,height:0,enabled:true}
 let tick=0,prevVersion=-1
 const last=new T.Vector3(),rotation=new T.Quaternion()
 function capture(camera){
  if(!stats.enabled){strength.value=0;return}
  tick++
  if(phone&&tick%2===0&&strength.value>0&&prevVersion===w.version&&
   last.distanceToSquared(camera.position)<.52&&Math.abs(rotation.dot(camera.quaternion))>.9995)return
  const level=waterPlane(camera,w,stats.level)
  stats.level=level;strength.value=0
  if(level===null||!reflectView(camera,mirror,level,renderer.coordinateSystem))return
  plane.value=level
  projection.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
  const canvas=renderer.domElement
  const scale=Math.min(phone?.36:.6,(phone?520:960)/Math.max(canvas.width,canvas.height))
  target.setSize(Math.max(1,Math.round(canvas.width*scale)),Math.max(1,Math.round(canvas.height*scale)))
  const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha()
  const update=shadow.autoUpdate
  renderer.getClearColor(clear)
  try{
   for(const child of scene.children){
    if(!child.visible)continue
    if(child.userData.noMirror||child.name.startsWith('Tall grass ')||child.name.startsWith('Wildflowers ')){
     hidden.push(child);child.visible=false
    }
   }
   // The main camera refreshes the directional shadow once per frame.
   shadow.autoUpdate=false
   renderer.setRenderTarget(target)
   renderer.setClearColor(0,0)
   renderer.render(scene,mirror)
   strength.value=.92
   last.copy(camera.position);rotation.copy(camera.quaternion);prevVersion=w.version
   stats.frames++;stats.width=target.width;stats.height=target.height
  }finally{
   shadow.autoUpdate=update
   renderer.setRenderTarget(previous);renderer.setClearColor(clear,alpha)
   for(const child of hidden)child.visible=true
   hidden.length=0
  }
 }
 return {capture,sample,stats}
}
