// The herd and flock share a transient habitat, so flight across 15 km²
// does not need a map-sized list of actors. Villagers keep their own homes.
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const range=(a,x,z)=>Math.hypot(a.x-x,a.z-z)
export function createLife(T,scene,w){
 const actors=[],box=new T.IcosahedronGeometry(1,0),m=new T.MeshLambertMaterial({flatShading:true})
 const mesh=new T.InstancedMesh(box,m,640),frame=new T.Object3D(),part=new T.Object3D()
 const matrix=new T.Matrix4(),tint=new T.Color()
 mesh.name='Valley inhabitants';mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.count=0;scene.add(mesh)
 let cursor=0,hx=-500,hz=-500,seed=1
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
 function land(x,z){
  const y=w.height(x,z)
  return y>.38&&y>w.water.level(x,z)-.2&&!w.clearAt(x,z)&&
   Math.abs(y-w.height(x+1,z))<.57&&Math.abs(y-w.height(x,z+1))<.57
 }
 function add(kind,x,z,id){
  const a={kind,x,z,id,homeX:x,homeZ:z,y:w.height(x,z),vx:0,vz:0,vy:0,turn:id*2,phase:id,time:0,panic:0,tx:x,tz:z}
  actors.push(a);return a
 }
 function reset(){
  actors.length=0;hx=hz=-500
  for(const [i,[x,z]] of [[498,479],[507,470],[484,474],[482,456],[512,476]].entries())add('resident',x,z,i)
 }
 reset()
 function populate(p){
  actors.length=5;hx=p.x;hz=p.z
  seed=1+Math.floor(hx/50)*107+Math.floor(hz/50)*1471
  const near=range(p,512,512)<45
  for(let j=0;j<2;j++){
   let x=near&&j===0?526:hx+random()*110-55,z=near&&j===0?494:hz+random()*110-55
   for(let k=0;k<30&&!land(x,z);k++){x=hx+random()*138-69;z=hz+random()*138-69}
   for(let i=0;i<5;i++){
    const u=clamp(x+7*random()-3,2,w.size-2),v=clamp(z+9*random()-4,2,w.depth-2)
    if(land(u,v))add('hart',u,v,i)
   }
  }
  for(let i=0;i<10;i++){
   const x=clamp(hx-29+i*3,2,w.size-2),z=clamp(hz-44+Math.sin(i*2.1)*8,2,w.depth-2)
   add('swift',x,z,i).y=Math.max(w.height(x,z),p.y)+10+random()*7
  }
 }
 function alarm(a,x,z,power){
  const d=Math.max(.2,range(a,x,z))
  a.panic=1.4+power*1.6;a.time=0
  a.tx=a.x+23*(a.x-x)/d;a.tz=a.z+23*(a.z-z)/d
  a.vx+=power*5*(a.x-x)/d;a.vz+=power*5*(a.z-z)/d;a.vy+=power*3
 }
 w.disturb=(x,z,r,u)=>{for(const a of actors)if(range(a,x,z)<r)alarm(a,x,z,u)}
 function move(a,dt,t,p,f,night){
  const bird=a.kind==='swift',folk=a.kind==='resident',asleep=night&&!bird&&a.panic<=0
  a.time-=dt;a.panic=Math.max(0,a.panic-dt)
  if(!a.panic){
   if(range(a,p.x,p.z)<(folk?1.9:7)&&Math.abs(a.y-p.y)<6)alarm(a,p.x,p.z,.43)
   else if(w.water.fire.size&&w.water.fire.has(Math.round(a.x/2)+Math.round(a.z/2)*w.cols))alarm(a,a.x-2,a.z-1,.85)
   else if(bird){
    const v=t*.19+a.id*.051
    a.tx=hx+Math.sin(v)*48+Math.sin(a.id)*7;a.tz=hz-12-Math.cos(v)*39+a.id
   }else if(asleep){a.tx=a.homeX;a.tz=a.homeZ}
   else if(a.time<=0){
    a.time=3+random()*7
    const x=a.homeX+random()*22-11,z=a.homeZ+random()*22-11
    if(land(x,z)){a.tx=x;a.tz=z}
   }
  }
  const d=range(a,a.tx,a.tz),v=Math.min(d*1.8,bird?11:a.panic?folk?4.3:8:folk?1.39:1.04)
  const gain=(d>.5?v/d:0),drag=1-Math.exp(-dt*(bird?2.3:5))
  let vx=(a.tx-a.x)*gain,vz=(a.tz-a.z)*gain
  for(const b of actors)if(b!==a&&a.kind===b.kind){
   const dx=a.x-b.x,dz=a.z-b.z,q=dx*dx+dz*dz
   if(q>0&&q<4){vx+=dx*(4-q);vz+=dz*(4-q)}
   else if(q<120&&a.panic&&!b.panic&&!folk)alarm(b,b.x-a.vx,b.z-a.vz,.21)
  }
  a.vx+=(vx-a.vx)*drag;a.vz+=(vz-a.vz)*drag
  const dist=Math.hypot(a.x-f.x,a.y-f.y,a.z-f.z)
  if(f.mode!=='idle'&&dist<f.radius+3){
   const u=Math.max(0,1-dist/(f.radius+3))*f.strength*dt
   if(!a.panic)alarm(a,f.x,f.z,.49)
   if(f.mode==='push'){a.vx+=f.dx*u*71;a.vz+=f.dz*u*71}
   if(f.mode==='lift'||f.mode==='whirl'){a.vy=Math.min(9,a.vy+u*45)}
   if(f.mode==='whirl'){a.vx-=(a.z-f.z)*u*4;a.vz+=(a.x-f.x)*u*4}
  }
  const x=clamp(a.x+a.vx*dt,2,w.size-2),z=clamp(a.z+a.vz*dt,2,w.depth-2)
  const bed=w.height(x,z),surface=Math.max(bed,w.water.level(x,z))
  if(bird||((a.y>surface+.3||land(x,z))&&bed-a.y<.65)){a.x=x;a.z=z}
  else{a.tx=a.homeX;a.tz=a.homeZ;a.time=0;a.vx=a.vz=0}
  const floor=Math.max(w.height(a.x,a.z),w.water.level(a.x,a.z))
  if(bird){
   const alt=floor+(a.panic?23:night?4:12)+2*Math.sin(a.id+t)
   a.vy+=((alt-a.y)*3.1-2.4*a.vy)*dt
  }else a.vy-=19.6*dt
  a.y+=a.vy*dt
  if(a.y<floor){a.y=floor;a.vy=Math.max(0,a.vy)}
  const speed=Math.hypot(a.vx,a.vz)
  if(speed>.16){
   const angle=Math.atan2(a.vx,a.vz)-a.turn
   a.turn+=Math.atan2(Math.sin(angle),Math.cos(angle))*drag
  }
  a.phase+=dt*Math.min(16,3.22*speed)
  return Math.min(1,speed*.89)
 }
 // Local joints are evaluated into one matrix stream. Y is up, +Z forward.
 function piece(x,y,z,rx,ry,rz,color,pitch=0,roll=0){
  part.position.set(x,y,z);part.rotation.set(pitch,0,roll);part.scale.set(rx,ry,rz);part.updateMatrix()
  mesh.setMatrixAt(cursor,matrix.multiplyMatrices(frame.matrix,part.matrix))
  mesh.setColorAt(cursor++,tint.setHex(color))
 }
 const bone=0xffe4ae,dark=0x322633,black=0x211b28
 function draw(a,t,speed,night){
  const bird=a.kind==='swift',folk=a.kind==='resident'
  const step=Math.sin(a.phase),breathe=Math.sin(2*t+a.id)
  const scale=bird?1:folk?1:a.id===4?.71:1.08
  frame.position.set(a.x,a.y+.044*speed*step*step,a.z);frame.rotation.set(0,a.turn,0)
  frame.scale.setScalar(scale);frame.updateMatrix()
  if(bird){
   const beat=.82*Math.sin(t*(a.panic?13:7.9)+a.id)
   piece(0,0,0,.14,.14,.44,bone);piece(0,.037,.33,.127,.128,.15,dark)
   piece(0,.043,.47,.036,.035,.147,0xff982d)
   for(const s of [-1,1]){
    const u=Math.cos(beat)*.74,v=Math.sin(beat)*.74
    piece(s*u*.5,v*.5,.02,.48,.064,.24,bone,0,s*beat)
    piece(s*(u+.25),v-.077,-.073,.46,.083,.213,dark,0,s*(beat*.38-.31))
    piece(.07*s,0,-.4,.12,.049,.26,dark,0,s*.22)
   }
  }else if(folk){
   const coat=[0xff7538,0x367684,0xaa3153,0x43987e,0xc5803f][a.id]
   piece(0,.84,0,.33,.46,.23,coat);piece(0,1.18,0,.31,.41,.21,coat)
   piece(0,1.39,0,.32,.094,.246,bone);piece(0,1.59,.025,.216,.253,.2,0x874132)
   piece(0,1.72,0,.255,.185,.24,dark);piece(0,1.78,0,.437,.068,.42,0xf7ac49)
   piece(0,1.86,0,.26,.16,.258,bone)
   for(const s of [-1,1]){
    const k=s*speed*step
    piece(.071*s,1.59,.194,.025,.026,.02,black)
    piece(.27*s,1.2,-.087*k,.105,.233,.118,coat,.41*k)
    piece(.28*s,1-.026*breathe,.068-.19*k,.078,.173,.091,0xab6247,.34*k-.54)
    piece(.124*s,.56,.104*k,.106,.285,.119,dark,-.48*k)
    piece(.124*s,.23,.194*k,.093,.238,.092,0x52362d,.24*k)
    piece(.124*s,.072,.065+.169*k,.092,.088,.171,black)
   }
  }else{
   const fur=w.biome==='snow'?0xa3848a:a.id%2?0xc46a39:0x974128
   const graze=a.panic?0:(1-speed)*(night?.98:.5+.5*Math.sin(t*.92+a.id))
   const lift=1.11+.024*breathe,angle=.32+1.81*graze
   const y=lift+.69*Math.cos(angle),z=.45+.69*Math.sin(angle)
   piece(0,1.01,0,.385,.438,.91,fur)
   piece(0,.91,.08,.318,.29,.832,bone)
   piece(0,1.19,-.77,.145,.16,.283,bone,-.42)
   piece(0,(y+lift)/2,(z+.45)/2,.2,.51,.236,fur,angle)
   piece(0,y,z,.207,.258,.326,fur,graze)
   piece(0,y-.075-.18*graze,z+.227,.13,.13,.181,dark,graze)
   for(const s of [-1,1]){
    piece(s*.154,y+.03,z+.119,.045,.044,.045,black)
    piece(.194*s,y+.19,z-.062,.103,.229,.07,bone,.2,-s*.93)
    if(a.id%2===0&&a.id!==4){
     piece(s*.241,y+.42,z-.07,.043,.343,.05,bone,-.3,-s*.39)
     piece(s*.4,y+.54,z-.076,.037,.204,.04,bone,.07,-s*.84)
    }
    for(const end of [-1,1]){
     const k=step*s*end*speed,up=Math.max(0,Math.cos(a.phase)*s*end)*speed
     piece(s*.189,.747,end*.47+.124*k,.124,.364,.17,fur,-k*.55)
     piece(s*.189,.295+up*.099,end*.47+.228*k-.08*up,.062,.296,.072,dark,.38*up)
     piece(s*.189,.07+up*.178,end*.47+.22*k-.152*up,.075,.089,.102,black)
    }
   }
  }
 }
 return {actors,reset,step(dt,t,p,f,period){
  if(range(p,hx,hz)>140)populate(p)
  cursor=0
  for(const a of actors){
   if(range(a,p.x,p.z)>185)continue
   const speed=move(a,dt,t,p,f,period===2)
   if(Math.abs(a.y-p.y)<160)draw(a,t,speed,period===2)
  }
  mesh.count=cursor;mesh.visible=cursor>0
  if(cursor)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
 }}
}
