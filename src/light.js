import {firmament,lamps} from './illumination.js'
import {createReflection} from './reflection.js'
import {skylight} from './skylight.js'
import {cloudMarch} from './weather.js'
import {runoff} from './watershed.js'
import * as T from 'three/webgpu'
import {attribute,Fn,vec3,vec2,uniform,positionWorld,cameraPosition,normalize,mix,smoothstep,texture,dot,reflect,clamp,float,texture3D,If,Loop,Break} from 'three/tsl'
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
export function createLight(scene,w,renderer,shadows,packs,{phone=false,mirror=true,atmosphere=true}={}){
 const noiseMap=noise(),heights=new T.DataTexture(new Uint8Array(513*513*4),513,513)
 // Both packed height bytes enter the decoder linearly. Let the hardware
 // interpolate them together so reflections don't step from cell to cell.
 heights.minFilter=heights.magFilter=T.LinearFilter
 const land=createTerrain(T,scene,w,noiseMap,heights)
 const sun=new T.DirectionalLight(0xffebc0,2.25),ambient=new T.HemisphereLight(0xfff8ef,0x9e7880,1.3)
 scene.add(sun,sun.target,ambient)
 scene.userData.sun=sun
 if(shadows){
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-51,right:51,top:51,bottom:-51,near:.5,far:240});sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.08;sun.shadow.bias=-.00038
 }
 const t=uniform(0),skyColor=uniform(C(0x458ac4)),horizon=uniform(C(0xffebbe)),cloudLight=uniform(C(0xfff7e6)),disk=uniform(C(0xffe1a3)),day=uniform(1),sunDir=uniform(new T.Vector3()),fog=uniform(0)
 const night=uniform(0),ribbons=uniform(0),vault=firmament(noiseMap,t,night,ribbons,sunDir),lightsAtNight=lamps(scene,w)
 const orb=new T.PointLight(0xffb15d,0,85,1.5);scene.add(orb)
 scene.userData.orb=orb
 const reflection=mirror?createReflection(scene,w,renderer,sun.shadow,phone):null
 const atmosphereLight=atmosphere?skylight():null
 const flash=uniform(0),strike=new T.Vector3()
 const altitude=uniform(0)
 w.flash=(x,y,z)=>{strike.set(x,y,z);flash.value=1}
 const lamp=uniform(new T.Vector3()),watts=uniform(0)
 scene.fog=new T.FogExp2(0xffecd0,.0025)
 const skyShader=(dir,steps=14)=>{
  const y=dir.y.max(0),toward=dot(dir,sunDir).max(0)
  const paint=mix(horizon,skyColor,smoothstep(0,.51,y).pow(.52).max(altitude.mul(.56)))
  const clear=atmosphereLight?mix(paint,atmosphereLight.radiance(dir,sunDir,night),night.mul(-.18).add(.34)):paint
  const glow=toward.pow(18).mul(.42).add(toward.pow(310).mul(1.46)).add(smoothstep(.9989,.99975,toward).mul(6))
  const stars=vault(dir,toward)
  const air=clear.add(disk.mul(glow).mul(night.mul(-.955).add(1))).add(stars)
  const clouds=cloudMarch(packs,dir,t,sunDir,cloudLight,air,fog,steps)
  return mix(air,clouds,smoothstep(.115,.29,y).mul(night.mul(-.76).add(1).add(fog.mul(.71)).min(1)))
   .add(vec3(.28,.42,.68).mul(flash).mul(fog.add(.06)))
 }
 const skyMat=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false})
 skyMat.colorNode=skyShader(normalize(positionWorld.sub(cameraPosition)))
 const sky=new T.Mesh(new T.SphereGeometry(1620,36,18),skyMat);sky.renderOrder=10;scene.add(sky)
 sky.userData.noMirror=true
 // Trace reflected rays against the editable height field at increasing distances.
 const ripples=createRipples()
 w.ripple=ripples.impact
 const waterMat=new T.MeshBasicNodeMaterial()
 waterMat.colorNode=Fn(()=>{
  const pos=positionWorld.toVar(),dir=normalize(pos.sub(cameraPosition))
  const a=texture(noiseMap,pos.xz.mul(vec2(.026,.066)).add(t.mul(.007))).r.toVar()
  const b=texture(noiseMap,pos.xz.mul(vec2(.057,.11)).sub(t.mul(.009))).r.toVar()
  const wave=ripples.surface(pos,cameraPosition,a.sub(b))
  const sampleAt=xz=>texture(heights,xz.sub(land.origin).add(1).div(1026)).level(0)
  const depth=pos.y.sub(dot(sampleAt(pos.xz).rg,vec2(510,255/128)).sub(64)).max(0).toVar()
  const travel=pos.xz.sub(t.mul(vec2(.14,.052)))
  const fft=uv=>texture3D(packs.waves,vec3(uv,t.mul(.125).add(.5/32))).level(0)
  const data=fft(travel.div(14)).toVar()
  const fade=smoothstep(62,240,pos.sub(cameraPosition).length()).oneMinus()
  const slope=data.xy.mul(2).sub(1).mul(fog.mul(.17).add(.105)).mul(fade).mul(smoothstep(.02,.28,depth))
  const normal=normalize(vec3(a.sub(.5).mul(.09).add(wave.x).add(slope.x),1,b.sub(.5).mul(.14).add(wave.y).add(slope.y)))
  const ray=reflect(dir,normal).toVar()
  const reflected=skyShader(ray,6).toVar()
  const distance=float(1.6).toVar()
  Loop(15,()=>{
   const hit=pos.add(ray.mul(distance)).toVar()
   const sample=sampleAt(hit.xz)
   const h=sample.r.mul(510).add(sample.g.mul(255/128)).sub(64)
   If(h.greaterThan(hit.y.add(.2)),()=>{
    reflected.assign(mix(vec3(.035,.105,.118),vec3(.28,.239,.134),sample.b).mul(day.mul(.95).add(.07)).add(horizon.mul(distance.mul(.001))))
    Break()
   })
   distance.mulAssign(1.44)
  })
  const fresnel=clamp(dot(dir,normal).add(1),0,1).pow(3).mul(.56).add(.18)
  const toLamp=lamp.sub(pos), shine=dot(ray,normalize(toLamp)).max(0).pow(128).mul(watts).div(toLamp.dot(toLamp).add(2))
  const shift=sunDir.xz.div(sunDir.y.max(.28)).mul(depth.min(3.5)).mul(.48)
  const focus=fft(travel.add(shift).div(11)).w
  const bright=focus.mul(focus.mul(1.15).add(1.85)).clamp(.28,2.85)
  const bed=mix(vec3(.34,.51,.34),vec3(.028,.31,.295),smoothstep(0,1.55,depth))
  const shallows=bed.mul(mix(1,bright,fade.mul(.59)))
  const deep=mix(shallows,vec3(.009,.108,.174),smoothstep(1,5,depth))
  const alignment=dot(ray,sunDir).clamp(0,1)
  const glint=atmosphereLight?atmosphereLight.glint(alignment,fog):alignment.pow(164).mul(1.8)
  const sparkle=glint.mul(disk).mul(fog.mul(-.82).add(1))
  const view=reflection?reflection.sample(pos,normal,reflected.add(sparkle)):reflected.add(sparkle)
  const water=mix(deep.mul(day.mul(.94).add(.084)),view,fresnel)
  const edge=smoothstep(.05,.55,depth).oneMinus().mul(smoothstep(.44,.78,a.add(b.mul(.2)))).mul(smoothstep(.016,.24,depth))
  const foam=wave.z.mul(smoothstep(.27,.66,b)).mul(.81).add(edge.mul(.46)).add(data.z.mul(fade).mul(fog.add(.17))).min(.85)
  return mix(water,cloudLight.mul(vec3(.78,.94,1)),foam).add(vec3(1,.48,.12).mul(shine))
 })()
 const lake=new T.Mesh(new T.PlaneGeometry(w.size,w.depth),waterMat)
 lake.userData.noMirror=true
 lake.rotation.x=-Math.PI/2;lake.position.set(w.size/2,0,w.depth/2);scene.add(lake)
 // The flood mesh shares the lake shader. A coverage attribute blends
 // fractured frost along individual edges, including partially thawed cells.
 const flood=new T.MeshBasicNodeMaterial({side:T.DoubleSide,transparent:true})
 const chip=texture(noiseMap,positionWorld.xz.mul(.225))
 const crack=smoothstep(.004,.025,chip.r.sub(.53).abs()).oneMinus()
 const ice=mix(vec3(.074,.36,.52),vec3(.55,.88,1),chip.g.mul(.68).add(crack.mul(.33))).mul(day.mul(.95).add(.09))
 const mask=smoothstep(.32,.68,attribute('frost','float').add(chip.b.sub(.5).mul(.28)))
 const film=attribute('film','float')
 flood.opacityNode=smoothstep(.004,.14,film).mul(.73).add(smoothstep(.08,.34,film).mul(.27))
 const pool=mix(vec3(.035,.215,.248).mul(day.add(.06)),waterMat.colorNode,smoothstep(.03,.81,film).mul(.4).add(.29))
 // Flow maps use two phase-shifted samples. Each one reaches zero weight
 // before wrapping, so a winding channel never stretches its foam forever.
 const current=attribute('currentXZ','vec2')
 const phase=t.mul(.72).fract()
 const drift=age=>texture(noiseMap,positionWorld.xz.sub(current.mul(age).mul(5/.72)).mul(.17)).g
 const stream=mix(drift(phase),drift(phase.add(.5).fract()),phase.mul(2).sub(1).abs())
 const crest=smoothstep(.53,.71,stream).mul(smoothstep(.03,.65,current.length()))
 const spray=mix(pool,cloudLight.mul(vec3(.68,.91,.94)),crest.mul(.67))
 flood.colorNode=mix(spray,ice,mask)
 const updateWater=runoff(T,scene,w,flood)
 const states=[
 w.biome==='snow'?[0x3f70a4,0xf7ddec,0xf0faff,0xffce98,0xffd597,0xc7dfff,2.73,1.78,.32]:
 w.biome==='dunes'?[0x247bb4,0xffc684,0xffe3b8,0xffaf53,0xffcc88,0xdac7ed,3.63,1.68,.52]:
 w.biome==='jungle'?[0x276786,0xc6eee1,0xffefcc,0xffcf76,0xffe09d,0xa5d8cc,3.49,1.31,.66]:
 [0x176ac4,0xffdda3,0xfff4df,0xffcf7a,0xffdf9c,0xbadfff,3.25,1.63,.44],
 [0x453b88,0xff9562,0xffb582,0xff7b39,0xff9050,0xc6bbed,2.34,1.1,.17],
 [0x071031,0x59568e,0x7483b7,0x94c4ff,0x8ebdff,0x819fea,.92,.54,.269]
 ].map(s=>s.map((v,i)=>i<6?C(v):v))
 const lights=[skyColor.value,horizon.value,cloudLight.value,disk.value,sun.color,ambient.color]
 let initial=true,elevation=.46
 const shadowX=new T.Vector3(),shadowY=new T.Vector3()
 return {orb,reflection,get night(){return night.value},step(dt,time,p,camera,period,weather,power,nature){
  ripples.step(dt)
  const state=states[period],u=initial?1:1-Math.exp(-2.2*dt)
  if(atmosphereLight)atmosphereLight.phase.value+=(period-atmosphereLight.phase.value)*u
  flash.value*=Math.exp(-dt*10)
  initial=false;t.value=time;fog.value+=(weather-fog.value)*u
  for(let i=0;i<6;i++)lights[i].lerp(state[i],u)
  night.value+=((period===2?1:period===1?.11:0)-night.value)*u
  ribbons.value+=(.067+(nature?.aurora||0)*1.24-ribbons.value)*u
  day.value+=((period===2?.07:period===1?.64:1)-day.value)*u
  scene.userData.daylight=1-night.value
  ambient.intensity+=(state[7]+.28*night.value-ambient.intensity)*u
  ambient.groundColor.setRGB(.38-.22*night.value,.23-.09*night.value,.13+.12*night.value)
  sun.intensity+=(state[6]*(1-.6*fog.value)+flash.value*2.4-sun.intensity)*u
  elevation+=(state[8]-elevation)*u
  const v=sunDir.value;v.set(-.46+.78*night.value,elevation,-.91).normalize()
  land.sunSlope.set(v.y/Math.hypot(v.x,v.z),night.value)
  // Anchor shadow texels in the light's frame to avoid metre-scale jumps.
  const target=sun.target.position
  target.set(p.x,w.height(p.x,p.z),p.z-14)
  const texel=102/1024,axis=shadowX.set(v.z,0,-v.x).normalize()
  shadowY.crossVectors(v,axis)
  const x=target.dot(axis),y=target.dot(shadowY)
  target.addScaledVector(axis,Math.round(x/texel)*texel-x)
  target.addScaledVector(shadowY,Math.round(y/texel)*texel-y)
  sun.position.copy(sun.target.position).addScaledVector(v,105)
  sky.position.copy(camera.position)
  altitude.value=Math.min(1,Math.max(0,(p.y-w.height(p.x,p.z))/295))
  scene.fog.color.copy(horizon.value).lerp(skyColor.value,.52+altitude.value*.23)
  scene.fog.density=.00255-.00158*altitude.value+fog.value*.01+
   (w.biome==='jungle'?.0018:w.biome==='snow'?.001:0)*(1-.7*altitude.value)
  orb.position.copy(power);orb.intensity=power.intensity;orb.distance=power.distance;lamp.value.copy(orb.position);watts.value=orb.intensity
  lightsAtNight.step(time,p,camera,night.value,weather,nature,flash.value,strike)
  land(p,time);updateWater()
 }}
}
