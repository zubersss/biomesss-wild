// Both schools use the existing inhabitants' skeleton, shadow and glint
// buffers. Bodies cross the water plane during a leap. Submerged fish
// are hidden by the water until their next feeding pass.
export const schoolSize=12
const {min,max,sin,cos,hypot,exp,atan2,PI}=Math
const turn=a=>atan2(sin(a),cos(a))
const clamp=(n,a,b)=>min(b,max(a,n))

export function fishRig(id,biome,joint,vertex,plume,index){
 const cool=biome==='snow'||id%3===1
 const back=cool?0x425d62:0x833e2e,side=cool?0x79a8a3:0xc79556
 const fin=cool?0x96b7aa:0xc76b45,pearl=cool?0xd2dfd9:0xe2cfb1
 const root=joint(null,'trout',0,0,0)
 const spine=joint(root,'caudal spine',0,0,-.08),tail=joint(spine,'tail fan',0,0,-.39)
 const fins=[],beads=[]
 // Blended rings of the body narrow into a tail stock.
 let last
 for(const [z,w,h,y,b,blend] of [
  [-.45,.031,.053,0,tail,.22],[-.29,.068,.096,.003,spine,.09],
  [-.12,.131,.165,.01,spine,.49],[.105,.134,.168,.024,root,0],
  [.26,.101,.111,.016,root,0],[.391,.03,.032,0,root,0]]){
  let base
  for(let j=0;j<8;j++){
   const a=j*PI*.25
   const c=j===0?back:j>=3&&j<=5?pearl:j===1||j===7?((id+Math.round(z*9))%3?side:pearl):fin
   const k=vertex(b,sin(a)*w,y+cos(a)*h,z,c,blend)
   if(!j)base=k
   if(last!==undefined){
    const n=j===7?0:j+1
    index.push(last+j,k,base+n,base+n,last+n,last+j)
   }
  }
  if(last===undefined)for(let j=1;j<7;j++)index.push(base,base+j,base+j+1)
  last=base
 }
 for(let j=1;j<7;j++)index.push(last,last+j+1,last+j)
 plume(root,fin,0,.13,.09,0,.238,-.198,.011,.095)
 for(const s of [-1,1]){
  plume(tail,fin,0,0,-.393,0,.151*s,-.687,.017,.083)
  const wing=joint(root,'pectoral',s*.106,-.02,.099)
  plume(wing,side,s*.11,-.02,.1,.31*s,-.096,-.106,.057,.015)
  fins.push(wing)
  plume(root,0x182731,s*.078,.056,.32,s*.096,.077,.224,.024,.024)
 }
 beads.push({b:root,r:.017,y:.155,z:.186,c:cool?0xa2c4ba:0xdca86b})
 return {root,spine,tail,fins,beads}
}

export function createShoal(w,batch){
 const groups=[{x:0,z:0,valid:false},{x:0,z:0,valid:false}]
 const fish=batch.rigs.trout.map((rig,i)=>({
  rig,i,group:groups[i%2],scale:.73+.57*((i*17)%13)/13,
  x:0,y:0,z:0,vx:0,vz:0,vy:0,angle:0,beat:i,panic:0,curious:0,active:false,leaping:false,clockOffset:0
 }))
 const stream={x:0,z:0}
 const proposal={x:0,z:0}
 const deep=(x,z)=>x>2&&z>2&&x<w.size-2&&z<w.depth-2&&w.height(x,z)<-.69
 let lastX=-999,lastZ=-999,rev=-1,wake=0
 function reset(){
  lastX=lastZ=-999;wake=0
  for(const g of groups)g.valid=false
  for(const a of fish)a.active=false
 }
 function seed(p){
  lastX=p.x;lastZ=p.z;rev=w.version
  // Find real deep channels rather than populating every rain puddle.
  // Leave occupied pools alone while they're in view.
  for(let j=0;j<groups.length;j++){
   const group=groups[j]
   if(group.valid&&deep(group.x,group.z)&&hypot(group.x-p.x,group.z-p.z)<47)continue
   group.valid=false
   for(let k=0;k<128;k++){
    const d=5+.44*k,theta=k*2.39996+j*1.19
    const x=p.x+d*sin(theta),z=p.z+d*cos(theta)
    if(!deep(x,z)||!deep(x-2,z)||!deep(x+2,z)||!deep(x,z-2)||!deep(x,z+2))continue
    const other=groups[1-j]
    if(other.valid&&hypot(x-other.x,z-other.z)<14)continue
    group.x=x;group.z=z;group.valid=true
    break
   }
   for(const a of fish)if(a.group===group){
    a.active=group.valid
    if(!a.active)continue
    const angle=a.i*1.2
    a.x=group.x+1.43*sin(angle);a.z=group.z+1.43*cos(angle)
    if(!deep(a.x,a.z)){a.x=group.x;a.z=group.z}
    a.y=w.water.level(a.x,a.z)-.37;a.vx=a.vy=a.vz=a.panic=a.curious=a.pull=0
    a.angle=angle;a.leaping=false;a.cooldown=.68+a.i*1.14;a.clockOffset=0
   }
  }
 }
 function disturb(x,z,r,power){
  for(const a of fish)if(a.active&&hypot(a.x-x,a.z-z)<r){
   if(w.water.frozen?.(a.x,a.z))continue
   const d=atan2(a.x-x,a.z-z)+.29*sin(a.i)
   if(!a.panic&&!a.leaping&&a.y>w.water.level(a.x,a.z)-.36)ripple(a,.071)
   a.panic=max(a.panic,1.15+min(2.2,power));a.curious=0
   if(!a.leaping){a.vx=sin(d)*4.1;a.vz=cos(d)*4.1}
  }
 }
 // A startled school should not evict every player or spell ripple.
 function ripple(a,size){
  if(wake>0)return
  w.ripple?.(a.x,a.z,size,.62)
  wake=.28
 }
 function attract(x,z,r,seconds){
  for(const a of fish)if(a.active&&!a.panic&&hypot(a.x-x,a.z-z)<r){
   a.curious=seconds;a.lookX=x;a.lookZ=z
  }
 }
 function swim(a,dt,t,p,f,display){
  if(!deep(a.x,a.z)){a.active=false;a.group.valid=false;lastX=-999;return}
  let ice=w.water.frozen?.(a.x,a.z)
  a.panic=max(0,a.panic-dt);a.curious=max(0,a.curious-dt);a.cooldown-=dt
  const phase=.305*t+.37*a.i+a.i%2
  const tx=a.curious?a.lookX+sin(phase)*2.48:a.group.x+sin(phase)*6
  const tz=a.curious?a.lookZ+cos(phase)*2.48:a.group.z+cos(phase)*5.4
  const d=max(.4,hypot(tx-a.x,tz-a.z)),speed=a.panic?3.2:ice?.51:1.52
  let vx=speed*(tx-a.x)/d,vz=speed*(tz-a.z)/d
  if(a.panic){vx=a.vx*.93;vz=a.vz*.93}
  for(const b of fish)if(b!==a&&b.active&&a.group===b.group){
   const dx=a.x-b.x,dz=a.z-b.z,h=dx*dx+dz*dz
   if(h<1.44){vx+=dx*(1.44-h)*2.35;vz+=dz*(1.44-h)*2.35}
   else if(h<9&&!a.panic){vx+=(b.vx-vx)*.065;vz+=(b.vz-vz)*.065}
  }
  if(!ice&&w.water.current){
   w.water.current(a.x,a.z,stream)
   vx+=clamp(stream.x,-3,3);vz+=clamp(stream.z,-3,3)
  }
  const dx=a.x-p.x,dz=a.z-p.z,near=dx*dx+dz*dz
  if(!ice&&!a.panic&&near<49&&Math.abs(p.y-w.water.level(a.x,a.z))<1.8){
   const impact=clamp(-(p.vy||0)*.12,0,1)
   if(near<6+42*impact)disturb(p.x,p.z,3.85+4*impact,.25+impact)
  }
  const distance=!ice&&f?.strength>0&&f.mode!=='idle'?hypot(f.x-a.x,f.y-a.y,f.z-a.z):Infinity
  const field=distance<f?.radius?f.strength*(1-distance/f.radius):0
  const mode=field?f.mode:''
  if(!a.panic&&(mode==='fire'||mode==='crush'||mode==='throw'))disturb(f.x,f.z,f.radius,.69)
  const lift=mode==='lift'||mode==='whirl'
  // Stagger the reaction by body size and distance. Sustained updrafts
  // launch each fish once, without resetting a jump already in flight.
  if(!lift&&!a.leaping)a.pull=0
  else if(lift&&a.pull>=0)a.pull+=dt*field
  const swept=lift&&a.pull>.035+.35*(a.scale-.73)+.009*a.i
  if(mode==='whirl'||mode==='gather'){
   const sx=a.x-f.x,sz=a.z-f.z,r=max(.45,hypot(sx,sz))
   const inward=clamp((r-(mode==='gather'?1.24:2.1))*1.7,-2,5.2)
   const spin=mode==='whirl'?7.6:1.3
   const k=min(1,field*1.7)
   vx+=k*((-sx*inward-sz*spin)/r-vx)
   vz+=k*((-sz*inward+sx*spin)/r-vz)
  }else if(mode==='push'){
   vx+=(f.dx||0)*5*field;vz+=(f.dz||0)*5*field
  }
  const gain=1-exp(-dt*(mode==='whirl'?6.2:a.leaping?.54:3.5))
  a.vx+=gain*(vx-a.vx);a.vz+=gain*(vz-a.vz)
  proposal.x=a.x+a.vx*dt;proposal.z=a.z+a.vz*dt
  if(w.spaceTime?.lane?.on)w.spaceTime.motion(a,dt,proposal)
  const {x,z}=proposal
  if(deep(x,z)){
   a.x=x;a.z=z
   ice=w.water.frozen?.(x,z)
  }else{
   a.vx=clamp(a.group.x-a.x,-2,2);a.vz=clamp(a.group.z-a.z,-2,2)
   a.panic=0
  }
  const v=hypot(a.vx,a.vz)
  const turnRate=v>.1?turn(atan2(a.vx,a.vz)-a.angle):0
  a.angle+=turnRate*(1-exp(-dt*5.1))
  const surface=w.water.level(a.x,a.z)
  if(!a.leaping&&!ice&&(swept||(!lift&&a.cooldown<=0&&!a.panic&&near<40*40))){
   a.vy=swept?3.9+field*3.32/a.scale:3.42+.63*sin(a.i)
   if(swept)a.pull=-1
   a.leaping=true;a.cooldown=10.43+3.1*cos(a.i)
   ripple(a,.056)
  }
  if(a.leaping){
   a.y+=a.vy*dt-4.905*dt*dt;a.vy-=9.81*dt
   if(a.vy<0&&a.y<surface-.045){
    a.leaping=false;a.vy=0
    if(!ice)ripple(a,.125)
   }
  }else{
   const depth=ice||a.panic?.53:mode==='gather'||lift?.035:a.curious?.059:.122+.097*cos(t*1.17+.74*a.i)
   a.y+=(surface-depth-a.y)*(1-exp(-dt*4.7))
  }
  a.beat+=dt*(4.2+v*3.6)
  if(!display||a.y<surface-.4||near>64*64)return
  const {root,spine,tail,fins}=a.rig
  root.position.set(a.x,a.y,a.z);root.scale.setScalar(a.scale)
  root.rotation.set(-clamp(a.vy*.32,-1,1)+.06*sin(a.beat*.4),a.angle,-clamp(turnRate*.34,-.5,.5),'YXZ')
  spine.rotation.y=.23*sin(a.beat)+.11*turnRate
  tail.rotation.y=.42*sin(a.beat-.83)
  fins[0].rotation.z=-.17-.22*sin(a.beat*.64)
  fins[1].rotation.z=-fins[0].rotation.z
  batch.illuminate(a.rig)
 }
 return {fish,disturb,attract,reset,step(dt,t,p,f){
  if(p.y-w.height(p.x,p.z)>95)return
  wake=max(0,wake-dt)
  if(Math.abs(p.x-lastX)+Math.abs(p.z-lastZ)>22||rev!==w.version)seed(p)
  for(const a of fish)if(a.active){
   const elapsed=w.spaceTime?dt*w.spaceTime.pace(a.x,a.y,a.z):dt
   a.clockOffset+=elapsed-dt
   const count=elapsed>dt?min(8,Math.ceil(elapsed*16)):1
   for(let j=count-1;j>=0&&a.active;j--)
    swim(a,elapsed/count,t+a.clockOffset-j*(elapsed/count),p,f,j===0)
  }
 }}
}
