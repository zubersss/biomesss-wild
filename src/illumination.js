// Stable world-space light sources. The panes track actual masonry, so a
// shattered window can never leave its glow suspended over a ruined wall.
import * as T from 'three/webgpu'
import {vec2,vec3,smoothstep,texture,mix,sin} from 'three/tsl'

function starMap(){
 const n=1536,raw=new Uint8Array(n*n*4)
 let seed=90191
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
 for(let k=0;k<9100;k++){
  const x=rand()*n,y=rand()*n,blue=rand(),brightness=rand()**8,r=.35+.75*brightness
  for(let j=(y|0)-2;j<=y+2;j++)for(let i=(x|0)-2;i<=x+2;i++){
   const d=(x-i)**2+(y-j)**2,intensity=Math.exp(-d/(r*r))*(.39+brightness)
   const p=4*((i+n)%n+n*((j+n)%n))
   raw[p]=Math.min(255,intensity*(254-96*blue))
   raw[p+1]=Math.min(255,intensity*219)
   raw[p+2]=Math.min(255,intensity*(159+98*blue));raw[p+3]=255
  }
 }
 const map=new T.DataTexture(raw,n,n)
 map.wrapT=map.wrapS=T.RepeatWrapping
 map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true
 return map
}
// Stereographic vault avoids a texture seam directly above the player.
// Both the mirrored and direct ray use it, keeping the lunar halo aligned.
export function firmament(noise,t,night,ribbons,moon){
 const stars=starMap()
 return (dir,toward)=>{
  const y=dir.y.max(0),uv=dir.xz.div(y.add(1))
  const uvSky=uv.mul(.49).add(.5)
  const high=texture(noise,uvSky.mul(1.2)).level(0)
  const fleck=texture(stars,uvSky).level(0).rgb
  const dust=uv.x.add(uv.y.mul(.37)).add(high.r.mul(.34)).abs()
  const band=smoothstep(0,.34,dust).oneMinus().mul(high.g.mul(.9).add(.21))
  const haze=mix(vec3(.022,.039,.061),vec3(.101,.092,.088),high.r).mul(band)
  const twinkle=sin(t.mul(2.15).add(high.g.mul(16))).mul(.18).add(.93)
  const sky=haze.add(fleck.mul(twinkle).mul(band.add(1.4))).mul(smoothstep(.015,.24,y))
  const angle=dir.x.mul(4.3).add(dir.z.mul(1.9)).add(t.mul(.078))
  const curl=sin(angle.add(sin(angle.mul(1.75).sub(t.mul(.1))))).mul(.11)
  const hem=y.sub(.41).add(curl).add(sin(angle.mul(3)).mul(.025))
  const rays=texture(noise,vec2(angle.mul(.36).add(t.mul(.035)),y.mul(.074))).level(0)
  const ribbon=(k,w)=>smoothstep(-.042,.012,k).mul(smoothstep(0,w,k).oneMinus())
  const glow=ribbon(hem,.38).mul(.68).add(ribbon(hem.add(.115),.16).mul(.47))
  const veil=mix(vec3(.052,.27,.186),vec3(.113,.126,.165),smoothstep(-.04,.19,hem))
    .mul(glow).mul(rays.g.mul(rays.r).mul(2.5).add(.11)).mul(ribbons)
  const disc=smoothstep(.99948,.99964,toward)
  const crater=texture(noise,dir.xy.sub(moon.xy).mul(3.4)).level(0)
  const moonlight=vec3(.98,.98,.94).mul(disc).mul(crater.r.mul(crater.g).mul(7).add(.96))
    .add(vec3(.18,.2,.24).mul(toward.pow(240)))
  return sky.add(veil).add(moonlight).mul(night)
 }
}

function haloMap(){
 const surface=document.createElement('canvas');surface.width=surface.height=96
 const c=surface.getContext('2d'),fall=c.createRadialGradient(48,48,0,48,48,48)
 for(const [r,a] of [[0,1],[.06,.93],[.14,.43],[.36,.15],[1,0]])fall.addColorStop(r,'rgba(255,255,255,'+a+')')
 c.fillStyle=fall;c.fillRect(0,0,96,96)
 return new T.CanvasTexture(surface)
}
export function lamps(scene,w){
 const panes=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),128)
 const glow=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:haloMap(),
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false}),440)
 for(const layer of [panes,glow]){
  layer.count=0;layer.frustumCulled=false;layer.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(layer)
 }
 glow.name='Fireflies and lantern halos';panes.name='Illuminated windows'
 const lights=[new T.PointLight(0xffbc76,0,9,1.65),new T.PointLight(0xffb346,0,21,1.6)]
 scene.add(...lights)
 const o=new T.Object3D(),color=new T.Color()
 let n=0,count=0,cam,focus=Infinity,parts,windows=[]
 // Keep a stable key for a moving source. The incumbent must lose by
 // a meaningful margin before the single local light changes hands.
 let previous=null,candidate=null,lastTime=0
 function light(x,y,z,r,hex,intensity){
  if(n>=440||intensity<.004)return
  o.position.set(x,y,z);o.scale.set(r,r,1);o.quaternion.copy(cam.quaternion);o.updateMatrix()
  glow.setMatrixAt(n,o.matrix);glow.setColorAt(n++,color.setHex(hex).multiplyScalar(intensity))
 }
 function beacon(x,y,z,ink,power,key){
  const d=(cam.position.distanceToSquared(o.position.set(x,y,z))+2)*(key===previous?.59:1)/Math.max(.01,power)
  if(d>=focus)return
  focus=d;candidate=key
  lights[1].position.copy(o.position);lights[1].color.setHex(ink);lights[1].intensity=power
 }
 let strength=0
 return {step(t,p,camera,night,weather,nature,flash=0,strike){
  n=count=0;cam=camera;focus=Infinity;lights[1].intensity=0;candidate=null
  lights[0].position.set(p.x-.47,p.y+2.26,p.z+.57)
   lights[0].intensity=night*.74
  if(parts!==w.structures.parts){
   parts=w.structures.parts
   windows=parts.filter(b=>b.color===0x27414c||b.color===0xffb45a)
  }
  if(night>.01){
   for(const b of windows){
    if(b.state!==0||count===128||Math.abs(b.x-p.x)+Math.abs(b.z-p.z)>305)continue
    const u=(.85+.08*Math.sin(b.id+t*2.9)+.08*Math.cos(t*6+b.z))*night
    o.position.set(b.x,b.y,b.z);o.quaternion.set(b.qx,b.qy,b.qz,b.qw)
    o.scale.set(b.w+.018,b.h+.018,b.d+.018);o.updateMatrix()
    panes.setMatrixAt(count,o.matrix);panes.setColorAt(count++,color.setHex(0xffad59).multiplyScalar(u*2.9))
    light(b.x,b.y+.09,b.z,4.6,0xff7832,.57*u)
    beacon(b.x,b.y,b.z,0xff963e,18*u,b)
   }
   for(let i=0;i<108;i++){
    const x=p.x+((i*12.368-p.x%34+51)%34)-17+.52*Math.sin(t*.77+i*9.4)
    const z=p.z+((i*23.729-p.z%34+51)%34)-17+.33*Math.sin(t+i*2.37)
    const y=Math.max(w.height(x,z),w.water.level(x,z))+.95+.48*Math.cos(t*1.2+i*4)+.019*(i%53)
    const d=Math.hypot(p.x-x,p.y-y,p.z-z)
    const intensity=night*(1-weather*.8)*Math.max(0,Math.min(1,(16-d)/4,d-1))*(.54+.46*Math.sin(i+t*2.67))
    light(x,y,z,.22+.12*(i%5)*.25,i%4?0xffd278:0xffecad,intensity*.78)
   }
  }
  for(const [k,s] of w.water.fire){
   const x=k%w.cols*2,z=Math.floor(k/w.cols)*2,y=w.heights[k]+1.2
   if(Math.abs(x-p.x)+Math.abs(z-p.z)>140)continue
   const u=Math.min(1,s)*(.8+.17*Math.sin(t*11+k))
   light(x,y,z,3.7,0xff6915,u*.32);beacon(x,y,z,0xff771f,30*u,k)
  }
  nature?.glow(light,beacon)
  if(strike&&flash>.08)beacon(strike.x,strike.y+3,strike.z,0xb5dcff,680*flash,strike)
  if(candidate!==previous)strength=0
  strength+=(1-strength)*(1-Math.exp(-Math.min(.1,Math.max(0,t-lastTime))*12))
  if(!flash||candidate!==strike)lights[1].intensity*=strength
  lastTime=t;previous=candidate
  for(const mesh of [glow,panes]){
   mesh.count=mesh===glow?n:count;mesh.visible=mesh.count>0
   if(mesh.count)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
  }
 }}
}
