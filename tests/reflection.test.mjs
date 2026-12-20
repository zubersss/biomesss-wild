import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {reflectView,waterPlane,createReflection} from '../src/reflection.js'
import {skyTables} from '../src/skylight.js'

for(const system of [T.WebGLCoordinateSystem,T.WebGPUCoordinateSystem]){
 test('water projects the same world point, clips below the surface and preserves handedness '+system,()=>{
  const cam=new T.PerspectiveCamera(58,1.91,.13,2100),mirror=new T.PerspectiveCamera()
  cam.position.set(14,11,37)
  cam.lookAt(8,4,12)
  cam.coordinateSystem=system
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  assert.ok(reflectView(cam,mirror,4,system))
  assert.equal(mirror.position.y,-3)
  const sample=new T.Vector3(7,4,8),direct=sample.clone().project(cam),reflected=sample.clone().project(mirror)
  assert.ok(Math.abs(direct.x+reflected.x)<1e-6)
  assert.ok(Math.abs(direct.y-reflected.y)<1e-6)
  const boundary=system===T.WebGLCoordinateSystem?-1:0
  assert.ok(sample.setY(3.9).project(mirror).z<boundary)
  assert.ok(sample.set(7,4.1,8).project(mirror).z>boundary)
 })
}
test('choose the local water surface, reject dry ground, ice and underwater view',()=>{
 const cam=new T.PerspectiveCamera()
 cam.position.set(50,12,50)
 let ground=10,h=0,ice=false
 const w={size:100,depth:100,height:()=>ground,water:{level:()=>h,frozen:()=>ice}}
 assert.equal(waterPlane(cam,w),null)
 ground=-2;assert.equal(waterPlane(cam,w),0)
 ground=9;h=10;assert.equal(waterPlane(cam,w),10)
 ice=true;assert.equal(waterPlane(cam,w),null)
 ice=false;cam.position.y=8;assert.equal(waterPlane(cam,w),null)
})
test('a failed mirror capture restores target, visibility and shadow updates',()=>{
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(),mesh=new T.Mesh(),shadow={autoUpdate:true}
 mesh.userData.noMirror=true;scene.add(mesh)
 cam.position.set(30,5,30)
 cam.lookAt(30,0,10)
 let bound=null,alpha=.7,initialized=false
 const renderer={
  coordinateSystem:T.WebGPUCoordinateSystem,domElement:{width:800,height:400},
  initRenderTarget(){initialized=true},getRenderTarget:()=>bound,setRenderTarget:t=>{bound=t},
  getClearColor:()=>{},getClearAlpha:()=>alpha,setClearColor:(c,a)=>{alpha=a},
  render(){assert.ok(!mesh.visible && !shadow.autoUpdate && initialized && bound);throw Error('interrupted')}
 }
 const r=createReflection(scene,{size:100,depth:100,height:()=>-3,water:{level:()=>0,frozen:()=>false}},renderer,shadow,true)
 assert.throws(()=>r.capture(cam),/interrupted/)
 assert.ok(mesh.visible&&shadow.autoUpdate)
 assert.equal(alpha,.7);assert.equal(bound,null)
})
test('baked sky has no azimuth seam overhead and the storm lobe broadens',()=>{
 const {air,glitter}=skyTables()
 const a=air.image.data,g=glitter.image.data
 assert.equal(a.length,12*10*3*4)
 for(let z=0;z<3;z++){
  const last=(z*120+108)*4
  for(let i=1;i<12;i++)assert.deepEqual(a.slice(last+4*i,last+4*i+3),a.slice(last,last+3))
 }
 assert.ok(g[0]>g[128]&&g[48]<g[176])
})
