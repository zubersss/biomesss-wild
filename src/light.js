import {firmament,lamps} from './illumination.js'
import {createReflection} from './reflection.js'
import {skylight} from './skylight.js'
import {horizonRidges} from './horizon.js'
import {vaporAtEye} from './cloud-air.js'
import {cloudMarch,cloudShadow,lowBanks} from './weather.js'
import {daylight} from './daylight.js'
import {createLeafLight} from './leaf-transport.js'
import {runoff} from './watershed.js'
import * as T from 'three/webgpu'
import {attribute,Fn,vec3,vec2,uniform,positionWorld,cameraPosition,normalize,mix,smoothstep,texture,dot,reflect,clamp,float,texture3D,If,Loop,Break} from 'three/tsl'
import {createTerrain} from './terrain.js'
import {createRipples} from './ripples.js'
import {waterColumn} from './water-column.js'
import {createCaustics} from './caustics.js'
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
export function createLight(scene,w,renderer,shadows,packs,{phone=false,mirror=true,atmosphere=true,cloudshade=true,leaflight=true,caustics=true,waterlight=true,cloudlight=true,airlight=true}={}){
 const noiseMap=noise(),heights=new T.DataTexture(new Uint8Array(513*513*4),513,513)
 // Both packed height bytes enter the decoder linearly. Let the hardware
 // interpolate them together so reflections don't step from cell to cell.
 heights.minFilter=heights.magFilter=T.LinearFilter
 const sun=new T.DirectionalLight(0xffebc0,2.25),ambient=new T.HemisphereLight(0xfff8ef,0x9e7880,1.3)
 scene.add(sun,sun.target,ambient)
 scene.userData.sun=sun
 const high=scene.userData.highQuality===true
 const shadowSize=high?2048:1024
 if(shadows){
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-51,right:51,top:51,bottom:-51,near:.5,far:240});sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(shadowSize,shadowSize);sun.shadow.normalBias=high?.05:.08;sun.shadow.bias=high?-.00024:-.00038
 }
 const t=uniform(0),skyColor=uniform(C(0x458ac4)),horizon=uniform(C(0xffebbe)),cloudLight=uniform(C(0xfff7e6)),disk=uniform(C(0xffe1a3)),day=uniform(1),sunDir=uniform(new T.Vector3()),fog=uniform(0)
 const night=uniform(0),ribbons=uniform(0),vault=firmament(noiseMap,t,night,ribbons,sunDir),lightsAtNight=lamps(scene,w)
 scene.fog=new T.FogExp2(0xffecd0,.0025)
 const veil=uniform(scene.fog.color),look=new T.Vector3(),mist=uniform(0)
 const land=createTerrain(T,scene,w,noiseMap,heights,cloudshade?cloudShadow(packs,positionWorld,t,sunDir,fog,cloudlight,airlight):null,airlight?fog:null,veil)
 const energy=new Float32Array(8),beam=uniform(1),diffuse=uniform(1)
 const leaf=scene.userData.leaf=leaflight?createLeafLight(T,uniform,w.biome):null
 const orb=new T.PointLight(0xffb15d,0,85,1.5);scene.add(orb)
 scene.userData.orb=orb
 const reflection=mirror?createReflection(scene,w,renderer,sun.shadow,phone&&!high):null
 const atmosphereLight=atmosphere?skylight():null
 const flash=uniform(0),strike=new T.Vector3(),bolt=uniform(new T.Vector3())
 const banks=airlight&&cloudlight?lowBanks(scene,packs,t,sunDir,cloudLight,fog,night,flash):null
 const altitude=uniform(0)
 w.flash=(x,y,z)=>{strike.set(x,y,z);bolt.value.set(x,y+85,z);flash.value=1;w.foley?.thunder(x,y,z)}
 const lamp=uniform(new T.Vector3()),watts=uniform(0)
 const skyShader=(dir,steps=20,origin=cameraPosition)=>{
  const y=dir.y.max(0),toward=dot(dir,sunDir).max(0)
  const paint=mix(horizon,skyColor,smoothstep(0,.51,y).pow(.52).max(altitude.mul(.56)))
  const clear=atmosphereLight?mix(paint,atmosphereLight.radiance(dir,sunDir,night),night.mul(-.18).add(.34)):paint
  const glow=toward.pow(18).mul(.23).add(toward.pow(310).mul(1.06)).add(smoothstep(.99961,.99989,toward).mul(6))
  const stars=vault(dir,toward).mul(fog.mul(-.79).add(1))
  const air=horizonRidges(dir,clear.mul(diffuse).add(disk.mul(glow).mul(night.mul(-.985).add(1)).mul(beam)).add(stars.mul(diffuse)),origin,sunDir,night,fog,veil)
  return Fn(()=>{
    const sky=air.toVar()
    if(cloudlight)If(y.greaterThan(.075),()=>{
     const clouds=cloudMarch(packs,dir,t,sunDir,cloudLight,sky,fog,steps,origin,night,airlight)
     sky.assign(mix(sky,clouds,smoothstep(.075,.275,y)))
    })
    // The luminous column and its reflection share a physical origin.
    // A distant strike lifts the sky on that side of the valley only.
    If(flash.greaterThan(.001),()=>{
     const source=bolt.sub(origin)
     const distance=dot(source,source)
     const alignment=dot(dir,source).div(distance.max(.01).sqrt()).clamp()
     const gain=alignment.pow(6).mul(.88).add(.12).mul(flash)
       .mul(fog.mul(.62).add(.36)).div(distance.mul(.000011).add(1))
     sky.addAssign(vec3(.51,.64,.8).mul(gain))
    })
    return mix(sky,veil,mist.mul(.67))
  })()

 }
 const skyMat=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false})
 skyMat.colorNode=skyShader(normalize(positionWorld.sub(cameraPosition)),high?32:20)
 const sky=new T.Mesh(new T.SphereGeometry(2040,36,18),skyMat);sky.renderOrder=10;scene.add(sky)
 sky.userData.noMirror=true
 // Trace reflected rays against the editable height field at increasing distances.
 const ripples=createRipples(w),column=waterColumn(T,uniform,w.biome)
 const focus=createCaustics(T,uniform)
 w.ripple=(x,z,strength,radius,footprint)=>{
  if(ripples.impact(x,z,strength,radius,footprint))w.foley?.splash(x,z,strength,radius,footprint)
 }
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
  // Terrain can hide the entire sky from a ripple. Trace the existing
  // height field first, then march the clouds only on rays that escape.
  const reflected=vec3(-1).toVar()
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
  If(reflected.x.lessThan(0),()=>reflected.assign(skyShader(ray,high?12:8,pos)))
  // Keep the facet direction for the mirror. Weight its brightness by
  // the amount of sky that can escape the surrounding waves.
  const mu=dot(dir,normal).negate().clamp().toVar(),grazing=mu.oneMinus()
  const c=focus.reflection
  const fresnel=waterlight?
   grazing.mul(grazing).div(c.x.add(mu.mul(c.y.add(mu.mul(c.z.add(mu.mul(c.w))))))).add(.02037319):
   grazing.pow(5).mul(.79).add(grazing.mul(.16)).add(.021)
  const toLamp=lamp.sub(pos), shine=dot(ray,normalize(toLamp)).max(0).pow(128).mul(watts).div(toLamp.dot(toLamp).add(2))
  const bed=mix(column.near,column.mid,smoothstep(.15,1,depth))
  const bright=float(1).toVar()
  // A thrown block and its wake refract the pattern in the same
  // coordinates as the surface waves. Skip buried and distant caustics.
  const strength=fade.mul(smoothstep(.02,.28,depth))
  If(depth.lessThan(4).and(strength.greaterThan(0)).and(focus.gain.x.greaterThan(.0001)),()=>{
   const shift=focus.shift.xy.add(wave.xy.mul(focus.shift.z)).mul(depth)
   const contrast=fft(travel.add(shift).div(14)).w.sub(.5)
   const c=focus.gain
   const curve=c.x.add(depth.mul(c.y.add(depth.mul(c.z.add(depth.mul(c.w))))))
   bright.addAssign(contrast.mul(curve).mul(strength).max(-.86))
  })
  const shallows=bed.mul(bright)
  const deep=mix(shallows,column.deep,smoothstep(1,4,depth))
  const alignment=dot(ray,sunDir).clamp(0,1)
  const glint=atmosphereLight?atmosphereLight.glint(alignment,fog):alignment.pow(164).mul(1.8)
  const sparkle=glint.mul(disk).mul(beam)
  const view=reflection?reflection.sample(pos,normal,reflected.add(sparkle)):reflected.add(sparkle)
  const water=mix(deep.mul(day.mul(.94).add(.084)).mul(diffuse),view,fresnel)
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
 const ice=mix(vec3(.137,.241,.284),vec3(.68,.79,.83),chip.g.mul(.68).add(crack.mul(.33))).mul(day.mul(.95).add(.09)).mul(diffuse)
 const mask=smoothstep(.32,.68,attribute('frost','float').add(chip.b.sub(.5).mul(.28)))
 const film=attribute('film','float')
 flood.opacityNode=smoothstep(.004,.14,film).mul(.73).add(smoothstep(.08,.34,film).mul(.27))
 const pool=mix(column.near.mul(day.add(.06)).mul(diffuse),waterMat.colorNode,smoothstep(.03,.81,film).mul(.4).add(.29))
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
 w.biome==='snow'?[0x50779a,0xe3e3db,0xebeff2,0xffefce,2.62,1.78,.32]:
 w.biome==='dunes'?[0x417ba3,0xeee0c5,0xffecd5,0xffe3bb,3.58,1.68,.52]:
 w.biome==='jungle'?[0x427899,0xd3ded9,0xfff1de,0xffedcd,3.42,1.31,.66]:
 [0x3c75a4,0xf1e6cd,0xfff7eb,0xffe7bf,3.15,1.63,.44],
 [0x455675,0xecaa7b,0xffd4a9,0xffbc79,2.37,1.18,.17],
 [0x091423,0x43556b,0x8494a4,0xe4ebf2,.73,.61,.269]
 ].map(s=>s.map((v,i)=>i<4?C(v):v))
 const lights=[skyColor.value,horizon.value,cloudLight.value,disk.value]
 const moon=C(0xbacde1),starlight=C(0x96abc5),overcast=C(0xa1acb2)
 let key=0,fill=0
 let initial=true,elevation=.46
 const shadowX=new T.Vector3(),shadowY=new T.Vector3()
 return {orb,reflection,get night(){return night.value},step(dt,time,p,camera,period,weather,power,nature,prime=false,wetness=0,field=null){
  const zone=power.zone
  if(zone&&Math.hypot(zone.x-p.x,zone.z-p.z)<zone.radius)period=zone.period
  camera.getWorldDirection(look)
  packs.flow.step(dt,field,camera.position,look)
  ripples.step(dt)
  const state=states[period],u=initial?1:1-Math.exp(-2.2*dt)
  if(atmosphereLight)atmosphereLight.phase.value+=(period-atmosphereLight.phase.value)*u
  flash.value*=Math.exp(-dt*10)
  initial=false;t.value=time;fog.value+=(weather-fog.value)*u
  packs.flow.illuminate(period,u,fog.value)
  for(let i=0;i<4;i++)lights[i].lerp(state[i],u)
  night.value+=((period===2?1:period===1?.11:0)-night.value)*u
  ribbons.value+=((nature?.aurora||0)*.82-ribbons.value)*u
  day.value+=((period===2?.07:period===1?.64:1)-day.value)*u
  scene.userData.daylight=1-night.value
  scene.userData.weather=fog.value
  key+=(state[4]-key)*u;fill+=(state[5]-fill)*u
  elevation+=(state[6]-elevation)*u
  const v=sunDir.value;v.set(-.46+.78*night.value,elevation,-.91).normalize()
  const e=daylight(v.y,fog.value,energy)
  const n=night.value,scattered=e[6]-e[7]
  beam.value=e[7];diffuse.value=.32+.68*e[6]
  leaf?.update(v.y,e[7])
  // White balance relative to the observer, retaining the warm beam
  // and the measured cooler sky. The ground returns a soft earth bounce.
  sun.color.setRGB(1,e[1]/e[0],e[2]/e[0]).lerp(moon,n)
  column.update(v.y,fog.value,sun.color,n)
  focus.update(v,fog.value,caustics?e[7]:0,n)
  ambient.color.setRGB(.36+.64*e[3]/e[5],.36+.64*e[4]/e[5],1).lerp(starlight,n).lerp(overcast,fog.value*.58)
  ambient.groundColor.setRGB(.31-.18*n,.267-.113*n,.185+.035*n)
  ambient.intensity=(fill+.16*n)*diffuse.value+key*scattered*v.y
  sun.intensity=key*(.09+.91*e[7])+flash.value*2.4
  land.sunSlope.set(v.y/Math.hypot(v.x,v.z),night.value)
  // Anchor shadow texels in the light's frame to avoid metre-scale jumps.
  const target=sun.target.position
  target.set(p.x,w.height(p.x,p.z),p.z-14)
  const texel=102/shadowSize,axis=shadowX.set(v.z,0,-v.x).normalize()
  shadowY.crossVectors(v,axis)
  const x=target.dot(axis),y=target.dot(shadowY)
  target.addScaledVector(axis,Math.round(x/texel)*texel-x)
  target.addScaledVector(shadowY,Math.round(y/texel)*texel-y)
  sun.position.copy(sun.target.position).addScaledVector(v,105)
  sky.position.copy(camera.position)
  if(banks){
   banks.visible=camera.position.y>420||prime
   banks.position.copy(camera.position)
  }
  altitude.value=Math.min(1,Math.max(0,(p.y-w.height(p.x,p.z))/295))
  scene.fog.color.copy(horizon.value).lerp(skyColor.value,.48+altitude.value*.23).multiplyScalar(diffuse.value)
  if(land.film){
   land.film.water.value=wetness
   land.film.sky.value.copy(horizon.value).lerp(skyColor.value,.48).multiplyScalar(diffuse.value)
  }
  scene.fog.density=.00182-.00117*altitude.value+fog.value*(.00295-.00194*altitude.value)+
   (w.biome==='jungle'?.0018:w.biome==='snow'?.001:0)*(1-.7*altitude.value)
  const contact=cloudlight?vaporAtEye(packs.vapor.image.data,camera.position,time,fog.value,packs.flow.area.value,packs.flow.curl.value):0
  mist.value+=(contact-mist.value)*(1-Math.exp(-dt*4.6))
  scene.fog.density+=mist.value*.0055
  orb.position.copy(power);orb.intensity=power.intensity;orb.distance=power.distance;lamp.value.copy(orb.position);watts.value=orb.intensity
  lightsAtNight.step(time,p,camera,night.value,weather,nature,flash.value,strike)
  land(p,time);updateWater(prime)
 }}
}
