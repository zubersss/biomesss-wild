import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {fog,densityFogFactor,vec3,float} from 'three/tsl'
import {createGrains} from '../src/grains.js'

const player={x:512,y:5,z:512}
const world={height:()=>0,heights:new Float32Array(513*513),biome:'dunes',version:1}

function testView(){
 const camera=new T.PerspectiveCamera(50,1,.1,200)
 camera.position.set(512,12,537)
 camera.lookAt(512,5,512)
 camera.updateMatrixWorld()
 return camera
}

test('The same mixed debris, dead slots and offscreen grains retain their state and order',async t=>{
 let seed=0
 t.mock.method(Math,'random',()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 async function sample(cull){
  seed=53
  const scene=new T.Scene(),n=512
  scene.userData.grainCull=cull
  const bank=await createGrains(T,{backend:{}},scene,world,n*4)
  // One visible spray, two outside the camera, and a quarter expiring.
  bank.emit(512,6,512,'sand',n,5)
  bank.emit(512,4,600,'leaf',n,2)
  bank.emit(770,4,511,'wood',n,2)
  bank.emit(512,6,513,'fire',n,4)
  for(let i=0;i<74;i++)bank.step(1/30,i/30,player)
  const {geometry}=scene.children[0],{position,grainMotion}=geometry.attributes
  const counts=await bank.census()
  assert.equal(geometry.drawRange.count,4*n)
  assert.equal(counts.live,3*n)
  const camera=testView(),clip=new T.Vector4()
  let skipped=0
  for(let i=0;i<position.count;i++){
   clip.fromBufferAttribute(position,i)
   if(!clip.w)assert.equal(clip.y,-1e6)
   clip.w=1
   clip.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
   if(Math.max(Math.abs(clip.x),Math.abs(clip.y))>1.01*clip.w||position.getY(i)===-1e6)skipped++
  }
  assert.equal(skipped,3*n)
  bank.dispose()
  return [counts,position.array,grainMotion.array]
 }
 assert.deepEqual(await sample(true),await sample(false))
})

// Exercise Three's real shader builders in Node. Stub only the allocation
// hooks, without pretending to dispatch a GPU simulation or draw pixels.
test('WGSL and GLSL guard unused lighting without a second point projection',async t=>{
 const globals=['GPUShaderStage','GPUBufferUsage']
 for(const key of globals)if(!(key in globalThis)){
  globalThis[key]={}
  t.after(()=>{delete globalThis[key]})
 }
 const identity=x=>x
 const device={queue:{},createShaderModule:identity,createBindGroupLayout:identity,
  createPipelineLayout:identity,createComputePipelineAsync:identity,
  createBuffer:()=>({destroy(){}}),createBindGroup:identity}
 const gpu={isWebGPUBackend:true,device,createStorageAttribute(){},get:()=>({buffer:{}})}
 for(const gl of [false,true]){
  const scene=new T.Scene()
  const renderer=new T.WebGPURenderer({canvas:{width:256,height:256},forceWebGL:gl})
  renderer._bindings={getSharedBindGroup:identity}
  const bank=await createGrains(T,{backend:gl?{}:gpu},scene,world,2048)
  assert.equal(bank.stats.gpu,!gl)
  for(const mesh of scene.children){
   const b=renderer.backend.createNodeBuilder(mesh,renderer)
   b.scene=scene;b.camera=testView()
   b.fogNode=fog(vec3(.7,.8,.9),densityFogFactor(float(.003)))
   b.build()
   const shader=b.vertexShader
   assert.equal(shader.match(/cameraProjectionMatrix\s*\*/g)?.length,1)
   if(mesh.isPoints){
    const guard=shader.indexOf('-1000000.0')
    assert(guard>0&&guard<shader.indexOf('grainMotion.w'))
    assert.match(shader,/abs\( VERTEX_v_modelViewProjection\.xy/)
   }else{
    const guard=shader.indexOf('.w != 0.0')
    assert(guard>0&&guard<shader.indexOf('sin('))
    assert.match(b.fragmentShader,/grainTint/)
   }
  }
  bank.dispose()
 }
})
