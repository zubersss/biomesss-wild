import * as T from 'three/webgpu'
import {Fn,vec3,vec2,uniform,positionWorld,cameraPosition,normalize,mix,smoothstep,texture,dot,reflect,clamp,float,If,Loop,Break} from 'three/tsl'
import {createTerrain} from './terrain.js'
import {createRipples} from './ripples.js'
function noise(){
 const n=512, a=new Uint8Array(n*n*4)
 let seed=157
 const vals=Float32Array.from({length:n*n},()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 function sample(x,y,s){
  x*=s/n;y*=s/n
  const i=x|0,j=y|0,u=x-i,v=y-j,l=u*u*(3-2*u),k=v*v*(3-2*v)
  const o=i+j*n,b=(i+1)%s+j*n,d=((j+1)%s-j)*n
  return (1-k)*((1-l)*vals[o]+l*vals[b])+k*((1-l)*vals[o+d]+l*vals[b+d])
 }
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const k=j*n+i
  a[k*4]=255*(.46*sample(i,j,8)+.24*sample(i,j,16)+.16*sample(i,j,32)+.09*sample(i,j,64)+.05*sample(i,j,128))
  a[k*4+1]=255*(.48*sample(i,j,64)+.32*sample(i,j,128)+.2*vals[k]);a[k*4+2]=vals[k]*255;a[k*4+3]=255
 }
 const t=new T.DataTexture(a,n,n)
 t.wrapS=t.wrapT=T.RepeatWrapping;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t
}
const C=h=>new T.Color(h)
export function createLight(scene,w,renderer,shadows){
 const noiseMap=noise(),heights=new T.DataTexture(new Uint8Array(513*513*4),513,513)
 // Both packed height bytes enter the decoder linearly. Let the hardware
 // interpolate them together so reflections don't step from cell to cell.
 heights.minFilter=heights.magFilter=T.LinearFilter
 const land=createTerrain(T,scene,w,noiseMap,heights)
 const sun=new T.DirectionalLight(0xffebc0,2.25),ambient=new T.HemisphereLight(0xfff8ef,0x94a579,1.3)
 scene.add(sun,sun.target,ambient)
 if(shadows){
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-51,right:51,top:51,bottom:-51,near:.5,far:240});sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.08;sun.shadow.bias=-.00038
 }
 const t=uniform(0),skyColor=uniform(C(0x458ac4)),horizon=uniform(C(0xffebbe)),cloudLight=uniform(C(0xfff7e6)),disk=uniform(C(0xffe1a3)),day=uniform(1),sunDir=uniform(new T.Vector3()),fog=uniform(0)
 const orb=new T.PointLight(0xffb15d,0,85,1.5);scene.add(orb)
 const lamp=uniform(new T.Vector3()),watts=uniform(0)
 scene.fog=new T.FogExp2(0xffecd0,.0025)
 const skyShader=dir=>{
  const y=dir.y.max(0),toward=dot(dir,sunDir).max(0)
  const coord=dir.xz.div(y.add(.085)).mul(.073).add(t.mul(vec2(.0013,.0002)))
  const n=texture(noiseMap,coord), mass=n.r.mul(.84).add(texture(noiseMap,coord.mul(2.45).sub(t.mul(.001))).r.mul(.16))
  const opacity=smoothstep(.46,.655,mass.add(fog.mul(.11))).mul(smoothstep(0,.08,y))
  const rim=texture(noiseMap,coord.add(sunDir.xz.mul(.008))).r
  const clouds=mix(horizon.mul(.65),cloudLight,smoothstep(.35,.76,rim).oneMinus().mul(.81).add(.19))
  const clear=mix(horizon,skyColor,smoothstep(0,.63,y).pow(.45))
  const glow=toward.pow(15).mul(.32).add(toward.pow(340).mul(.8)).add(smoothstep(.99945,.99995,toward).mul(4))
  const stars=smoothstep(.96,.998,texture(noiseMap,dir.xy.mul(1.12)).b).mul(day.oneMinus()).mul(y)
  return mix(clear.add(stars),clouds,opacity).add(disk.mul(glow).mul(opacity.mul(-.77).add(1)))
 }
 const skyMat=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false})
 skyMat.colorNode=skyShader(normalize(positionWorld.sub(cameraPosition)))
 const sky=new T.Mesh(new T.SphereGeometry(1620,36,18),skyMat);sky.renderOrder=10;scene.add(sky)
 // Trace reflected rays against the editable height field at increasing distances.
 const ripples=createRipples()
 w.ripple=ripples.impact
 const waterMat=new T.MeshBasicNodeMaterial()
 waterMat.colorNode=Fn(()=>{
  const pos=positionWorld.toVar(),dir=normalize(pos.sub(cameraPosition))
  const a=texture(noiseMap,pos.xz.mul(vec2(.026,.066)).add(t.mul(.007))).r.toVar()
  const b=texture(noiseMap,pos.xz.mul(vec2(.057,.11)).sub(t.mul(.009))).r.toVar()
  const wave=ripples.surface(pos,cameraPosition,a.sub(b))
  const normal=normalize(vec3(a.sub(.5).mul(.13).add(wave.x),1,b.sub(.5).mul(.16).add(wave.y)))
  const ray=reflect(dir,normal).toVar()
  const reflected=skyShader(ray).toVar()
  const distance=float(1.6).toVar()
  Loop(15,()=>{
   const hit=pos.add(ray.mul(distance)).toVar()
   const sample=texture(heights,hit.xz.add(1).div(1026)).level(0)
   const h=sample.r.mul(510).add(sample.g.mul(255/128)).sub(64)
   If(h.greaterThan(hit.y.add(.2)),()=>{
    reflected.assign(mix(vec3(.074,.14,.048),vec3(.29,.254,.134),sample.b).mul(day.mul(.95).add(.07)).add(horizon.mul(distance.mul(.001))))
    Break()
   })
   distance.mulAssign(1.44)
  })
  const fresnel=clamp(dot(dir,normal).add(1),0,1).pow(3).mul(.68).add(.27)
  const toLamp=lamp.sub(pos), shine=dot(ray,normalize(toLamp)).max(0).pow(128).mul(watts).div(toLamp.dot(toLamp).add(2))
  const water=mix(vec3(.021,.195,.181).mul(day.mul(.94).add(.06)),reflected,fresnel)
  const foam=wave.z.mul(smoothstep(.27,.66,b)).mul(.81).min(.85)
  return mix(water,cloudLight.mul(vec3(.78,.94,1)),foam).add(vec3(1,.48,.12).mul(shine))
 })()
 const lake=new T.Mesh(new T.PlaneGeometry(1024,1024),waterMat);lake.rotation.x=-Math.PI/2;lake.position.set(512,0,512);scene.add(lake)
 const states=[
 [0x338dcf,0xdbedfa,0xfff8ec,0xffe1a4,0xfff1d0,0xf7fbff,2.62,1.49,.56],
 [0x514d85,0xffb17e,0xffd5a9,0xff985a,0xffae6a,0xd2bbd5,1.7,.92,.15],
 [0x07102c,0x34446b,0x53678e,0x97c9f7,0x91b4ee,0x91a6da,.34,.4,.55]
 ].map(s=>s.map((v,i)=>i<6?C(v):v))
 const lights=[skyColor.value,horizon.value,cloudLight.value,disk.value,sun.color,ambient.color]
 let initial=true,elevation=.46
 return {orb,step(dt,time,p,camera,period,weather,power){
  ripples.step(dt)
  const state=states[period],u=initial?1:1-Math.exp(-2.2*dt)
  initial=false;t.value=time;fog.value+=(weather-fog.value)*u
  for(let i=0;i<6;i++)lights[i].lerp(state[i],u)
  day.value+=((period===2?.07:period===1?.64:1)-day.value)*u
  ambient.intensity+=(state[7]-ambient.intensity)*u
  sun.intensity+=(state[6]*(1-.6*fog.value)-sun.intensity)*u
  elevation+=(state[8]-elevation)*u
  const v=sunDir.value;v.set(-.52,elevation,-.81).normalize()
  sun.target.position.set(Math.round(p.x),w.height(p.x,p.z),Math.round(p.z)-14)
  sun.position.copy(sun.target.position).addScaledVector(v,105)
  sky.position.copy(camera.position)
  scene.fog.color.copy(horizon.value);scene.fog.density=.0022-.00115*Math.min(1,Math.max(0,(p.y-w.height(p.x,p.z))/295))+fog.value*.01
  orb.position.copy(power);orb.intensity=power.intensity;orb.distance=power.distance;lamp.value.copy(orb.position);watts.value=orb.intensity
  land(p,time)
 }}
}
