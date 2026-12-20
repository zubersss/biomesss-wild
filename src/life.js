// A fixed set of rigs serves the current valley. The flock and herd can
// change habitat, while residents always retain their individual homes.
import {createShoal,fishRig,schoolSize} from './shoal.js'
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
const range=(a,x,z)=>Math.hypot(a.x-x,a.z-z)
const tau=2*Math.PI
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const ivory=0xe3d7bd,coal=0x252732,boot=0x50392e,gold=0xc89b57,teal=0x3f6258
const signs=[-1,1]
const hazards=new Set(['fire','crush','lift','whirl','throw','push','gather'])
const exits=[3,7,14,24]
const noBuildings=[]
const feet=.15 // Metres from the swift rig centre to its folded breast.

// Bind poses are built once in metres, facing +Z. Every animal and person
// shares one skin draw. Luminous beads use a separate unlit instance batch.
function inhabitants(T,scene,biome){
 const bones=[],pos=[],index=[],colors=[],joints=[],weights=[],paint=new T.Color()
 const lights=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial(),64)
 lights.name='Valley inhabitants';lights.frustumCulled=false;lights.count=0
 lights.instanceMatrix.setUsage(T.DynamicDrawUsage)
 scene.add(lights)
 function joint(parent,name,x,y,z){
  const b=new T.Bone()
  b.name=name;b.slot=bones.length;b.anchor=new T.Vector3(x,y,z)
  b.position.copy(b.anchor)
  if(parent){b.position.sub(parent.anchor);parent.add(b)}
  bones.push(b)
  return b
 }
 function vertex(b,x,y,z,c,blend=0){
  const i=pos.length/3
  paint.setHex(c)
  pos.push(x,y,z);colors.push(paint.r,paint.g,paint.b)
  joints.push(b.slot,b.parent?.slot||0,0,0);weights.push(1-blend,blend,0,0)
  return i
 }
 // Tapered elliptical cross sections, with optional blending at the joint.
 function lathe(b,c,n,rows){
  const base=pos.length/3
  for(let j=0;j<rows.length;j++){
   const [x,y,z,rx,rz,tint=c,blend=0]=rows[j]
   for(let i=0;i<n;i++){
    const a=i*tau/n,k=vertex(b,x+Math.sin(a)*rx,y,z+Math.cos(a)*rz,tint,blend)
    const l=i===n-1?k-n+1:k+1
    if(j)index.push(k-n,l-n,l,l,k,k-n)
   }
  }
  const top=base+n*(rows.length-1)
  for(let i=1;i<n-1;i++)index.push(base,base+i+1,base+i,top,top+i,top+i+1)
 }
 function gem(b,c,x,y,z,r,h,d,n=5){
  lathe(b,c,n,[[x,y-h,z,r*.32,d*.32],[x,y,z,r,d],[x,y+h,z,r*.44,d*.44]])
 }
 // A four-sided ridge between arbitrary endpoints, also used for feathers.
 function plume(b,c,x,y,z,ex,ey,ez,r,depth=r){
  const dir=new T.Vector3(ex-x,ey-y,ez-z).normalize()
  const up=new T.Vector3(0,1,0)
  if(Math.abs(dir.y)>.98)up.set(0,0,1)
  const u=up.cross(dir).normalize(),v=dir.clone().cross(u).multiplyScalar(depth)
  u.multiplyScalar(r)
  const mid=new T.Vector3(x*.61+ex*.39,y*.61+ey*.39,z*.61+ez*.39)
  const k=vertex(b,x,y,z,c)
  vertex(b,ex,ey,ez,c)
  for(const s of [u,v,u.clone().negate(),v.clone().negate()])vertex(b,mid.x+s.x,mid.y+s.y,mid.z+s.z,c)
  for(let i=0;i<4;i++){
   const a=k+2+i,d=k+2+(i+1)%4
   index.push(k,d,a,k+1,a,d)
  }
 }
 function leg(root,x,y,z,side,end,fur){
  const human=end===0,l=human?.419:.421
  const hip=joint(root,human?'thigh':'haunch',x,y,z)
  const knee=joint(hip,human?'knee':'hock',x,y-l,z)
  const foot=joint(knee,human?'boot':'hoof',x,y-l*2,z)
  lathe(hip,fur,6,[[x,y-l-.05,z,.056,.066],[x,y-l*.68,z,.094,.106],[x,y-.03,z,.133,.173]])
  lathe(knee,boot,6,[[x,y-l*2-.01,z,.046,.047],[x,y-l*1.48,z,.06,.072],
    [x,y-l*1.2,z,.069,.084,human?gold:fur],[x,y-l+.035,z,.063,.083,fur,.4]])
  lathe(foot,coal,6,[[x,y-2*l-.064,z+.036,.074,human?.157:.093],[x,y-2*l-.02,z+.025,.081,human?.158:.10],[x,y-2*l+.046,z,.056,.064,boot]])
  return {hip,knee,foot,x,y,z,l,side,end}
 }
 function resident(id){
  const coat=[0xb86438,0x46647c,0x984e57,0x587164,0xae7246][id]
  const skin=[0x8e4531,0xca8054,0x713723,0xe6a172,0x9f533c][id]
  const root=joint(null,'resident',0,0,0),chest=joint(root,'spine',0,.89,0)
  const head=joint(chest,'face',0,1.407,.01),legs=[],arms=[],beads=[]
  lathe(chest,coat,10,[[0,.6,0,.264,.21,gold,.82],[0,.649,0,.28,.216,coat,.78],
   [0,.9,0,.194,.166,coat,.41],[0,.935,0,.193,.161,boot],[0,1.03,0,.179,.141,boot],
   [0,1.243,0,.232,.164,coat],[0,1.338,0,.249,.157,coat],[0,1.403,0,.134,.11,ivory]])
  gem(chest,gold,0,.969,.163,.054,.05,.029)
  gem(chest,ivory,0,1.372,0,.234,.074,.196,10)
  gem(head,skin,0,1.558,.034,.177,.195,.167,10)
  gem(head,coal,0,1.649,-.018,.197,.145,.177,9)
  lathe(head,coat,12,[[0,1.693,0,.316,.31,gold],[0,1.728,0,.399,.38,ivory],
   [0,1.754,0,.237,.234,boot],[0,1.836,0,.193,.196,coat],[0,1.931,0,.049,.054,ivory]])
  plume(head,coat,-.153,1.76,0,-.313,2.02,-.09,.039,.013)
  gem(chest,boot,0,1.096,-.213,.218,.246,.12,8)
  gem(chest,ivory,0,1.277,-.257,.242,.076,.076,8)
  for(const s of signs){
   const x=s*.27
   gem(head,coal,s*.068,1.568,.186,.021,.035,.015)
   gem(head,skin,s*.17,1.563,.027,.042,.056,.037)
   plume(chest,gold,0,1.166,.167,.159*s,1.321,.126,.017,.016)
   const shoulder=joint(chest,'shoulder',x,1.32,0)
   const elbow=joint(shoulder,'elbow',x,1.035,0)
   gem(shoulder,coat,x,1.19,0,.114,.2,.123,6)
   lathe(elbow,coat,6,[[x,.811,0,.087,.09,gold],[x,.854,0,.084,.085,ivory],[x,1.061,0,.08,.083,coat,.35]])
   gem(elbow,skin,x,.769,0,.059,.078,.067)
   arms.push({s,shoulder,elbow})
   legs.push(leg(root,s*.116,.843,0,s,0,teal))
   if(s===1){
    const lamp=joint(elbow,'pendant',x,.733,0)
    plume(lamp,boot,x,.741,0,x,.599,0,.019)
    for(const y of [.592,.446])gem(lamp,gold,x,y,0,.101,.038,.097)
    beads.push({b:lamp,r:.088,c:0xffc350,y:-.217})
   }
  }
  return {root,chest,head,legs,arms,beads}
 }
 function hart(id){
  const fur=biome==='snow'?0xb4a398:id%2?0xae754a:0x825139
  const root=joint(null,'hart',0,0,0),back=joint(root,'back',0,.914,0),legs=[],ears=[],beads=[]
  const neck=joint(back,'neck',0,1.082,.405),head=joint(neck,'muzzle',0,1.827,.405)
  const tail=joint(back,'tail',0,1.112,-.675)
  lathe(back,fur,12,[[0,.712,.07,.155,.5,ivory],[0,.913,0,.33,.825],[0,1.153,0,.339,.803],[0,1.319,-.034,.154,.648]])
  plume(tail,ivory,0,1.155,-.594,0,.975,-1.022,.113,.117)
  lathe(neck,fur,8,[[0,.905,.392,.249,.264,ivory,.73],[0,1.194,.405,.227,.206,fur,.35],
   [0,1.608,.405,.129,.137],[0,1.831,.405,.127,.147]])
  lathe(head,fur,8,[[0,1.692,.52,.103,.196,ivory],[0,1.823,.476,.189,.259],[0,1.965,.401,.136,.174]])
  gem(head,coal,0,1.77,.739,.091,.064,.083)
  for(const s of signs){
   const ear=joint(head,'ear',s*.11,1.925,.337)
   ears.push({ear,s})
   plume(ear,fur,s*.087,1.9,.333,s*.34,2.077,.277,.087,.046)
   plume(ear,ivory,s*.109,1.931,.367,s*.314,2.039,.309,.045,.027)
   gem(head,coal,s*.139,1.854,.586,.042,.043,.036)
   gem(head,ivory,s*.153,1.871,.604,.011,.013,.011,4)
   if(id%5===0||id%5===2){
    plume(head,gold,s*.081,1.889,.395,s*.307,2.382,.158,.055)
    plume(head,ivory,s*.193,2.153,.279,s*.462,2.34,.279,.036)
    plume(head,ivory,s*.252,2.24,.207,s*.142,2.526,.275,.034)
    beads.push({b:head,x:s*.142,y:.699,z:-.13,r:.024,c:0xc0ad8e})
   }
   for(let j=0;j<4;j++)gem(back,ivory,s*(.26+.05*Math.sin(.7*j)),1.109+.068*(j%2),-.448+j*.19,.025,.035,.049,4)
   for(const end of signs)legs.push(leg(root,.173*s,.886,.467*end,s,end,fur))
  }
  return {root,back,neck,head,tail,legs,ears,beads}
 }
 function swift(){
  const root=joint(null,'swift',0,0,0),head=joint(root,'beak',0,.032,.267)
  const tail=joint(root,'tail',0,0,-.235),wings=[]
  gem(root,ivory,0,0,0,.132,.133,.411,7)
  gem(head,teal,0,.055,.32,.136,.143,.146)
  plume(head,gold,0,.017,.357,0,.008,.577,.063,.051)
  for(const s of signs){
   const shoulder=joint(root,'wing',s*.073,0,.063),wrist=joint(shoulder,'wrist',s*.56,0,.012)
   plume(shoulder,teal,s*.021,0,.076,s*.65,0,.068,.236,.06)
   plume(shoulder,ivory,s*.028,0,-.072,s*.674,0,-.081,.181,.055)
   for(let i=0;i<5;i++)plume(wrist,i>2?teal:coal,s*.414,0,.115-i*.05,s*(1.194-.088*i),0,-.107-i*.081,.101,.029)
   plume(tail,coal,0,0,-.182,s*.193,0,-.763,.098,.037)
   gem(head,coal,s*.103,.08,.389,.032,.031,.031,4)
   wings.push({s,shoulder,wrist})
  }
  return {root,head,tail,wings,beads:[{b:head,y:.042,z:.168,r:.018,c:0xbd9256}]}
 }
 const rigs={resident:Array.from({length:5},(_,i)=>resident(i)),hart:Array.from({length:10},(_,i)=>hart(i)),swift:Array.from({length:10},swift),
  trout:Array.from({length:schoolSize},(_,i)=>fishRig(i,biome,joint,vertex,plume,index))}
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
 g.setIndex(index);g.computeVertexNormals()
 const skin=new T.SkinnedMesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
 skin.name='Herd, flock and villagers';skin.frustumCulled=false;skin.castShadow=true;skin.receiveShadow=true
 for(const b of bones)if(!b.parent)skin.add(b)
 skin.bind(new T.Skeleton(bones));lights.add(skin)
 const lamp=new T.Matrix4()
 let visible=false
 function begin(){
  visible=false;lights.count=0
  for(const b of skin.children)b.position.y=-5000
 }
 function illuminate(rig){
  visible=true
  for(const {b,x=0,y=0,z=0,r,c} of rig.beads){
   b.updateWorldMatrix(true,false)
   lamp.makeScale(r,r,r).setPosition(x,y,z).premultiply(b.matrixWorld)
   lights.setMatrixAt(lights.count,lamp)
   const light=b.name==='pendant'?1:.13+.61*(scene.userData.daylight??1)
   lights.setColorAt(lights.count++,paint.setHex(c).multiplyScalar(light))
  }
 }
 function end(){
  lights.visible=visible
  if(lights.count)lights.instanceMatrix.needsUpdate=lights.instanceColor.needsUpdate=true
 }
 return {rigs,begin,illuminate,end}
}

// Two-link IK. A hart changes from a diagonal trot to a leading foreleg
// and a delayed pair of hind legs. Shorter hoof contact gives a longer
// airborne stride without speeding the legs up like a windmill.
function stride(a,w,rig,scale,bob,speed){
 const step=Math.cos(a.phase),sin=Math.sin(a.turn),cos=Math.cos(a.turn)
 const amp=Math.min(1,speed*2),run=clamp((speed-1.6)*.41,0,1)
 const length=.24+.16*run
 const bound=a.kind==='hart'?run:0
 for(const leg of rig.legs){
  const {hip,knee,foot,x,y,z,l,side,end}=leg
  const diagonal=(side*(end||1)>0?0:Math.PI)+(end===-1?.19:0)
  const gallop=(end===-1?2.72:0)+(side===1?.21:-.21)
  const u=(a.phase+diagonal+bound*(gallop-diagonal))/tau
  const contact=.5-.22*bound,cycle=u-Math.floor(u)
  const swing=Math.max(0,(cycle-contact)/(1-contact))
  const lift=Math.sin(swing*Math.PI)*amp
  const reach=(cycle<contact?1-2*cycle/contact:2*swing*swing*(3-2*swing)-1)*amp*length
  const px=a.x+scale*(cos*x+sin*(z+reach)),pz=a.z+scale*(cos*(z+reach)-sin*x)
  const floor=Math.max(w.height(px,pz),w.water.level(px,pz))
  const slope=clamp((floor-a.y)/scale,-.12,.25)
  const vertical=y-.065+bob-slope-(.13+.086*run)*lift-.17*a.air
  const bend=Math.acos(clamp(Math.hypot(vertical,reach)/(2*l),.2,1))*(end===1?-1:1)
  hip.rotation.x=Math.atan2(-reach,vertical)-bend
  knee.rotation.x=2*bend
  foot.rotation.x=-(hip.rotation.x+knee.rotation.x)+lift*.27
 }
 return step*amp
}

function pose(a,w,t,dt,night){
 const r=a.rig,speed=Math.hypot(a.vx,a.vz),moving=Math.min(1,speed)
 const scale=a.kind==='hart'?(a.id%5===4?.71:1.08):1
 const breathe=Math.sin(2*t+a.id),sway=Math.sin(t*1.43+a.id)
 const bird=a.kind==='swift',folk=a.kind==='resident'
 const bound=a.kind==='hart'?clamp((speed-1.6)*.41,0,1):0
 const bob=bird?0:.011*breathe+.042*moving*Math.sin(a.phase)**2+.096*bound*(.5-.5*Math.cos(a.phase*2-1.52))
 r.root.position.set(a.x,a.y+bob*scale,a.z)
 r.root.scale.setScalar(scale)
 r.root.rotation.set(0,a.turn,0,'YXZ')
 // Looking at the player, a light or a sound does not interrupt footwork.
 const focus=a.curious>0&&!a.panic
 const listen=focus||a.panic||a.swimming?0:a.attention
 let watch=focus?clamp(wrap(Math.atan2(a.lookX-a.x,a.lookZ-a.z)-a.turn),-.78,.78):sway*.18
 if(listen){
  const bearing=wrap(Math.atan2(a.soundX-a.x,a.soundZ-a.z)-a.turn)
  watch+=(clamp(bearing,-.92,.92)-watch)*listen
 }
 a.gaze+=(watch-a.gaze)*(1-Math.exp(-dt*4))
 if(bird){
  const fold=a.fold,soar=clamp(1+3*Math.sin(.91*t+a.id*.51),0,1)
  const glide=a.glide+=((a.panic?0:soar*clamp(1.26-a.vy*.22,0,1)*(1-.65*listen))-a.glide)*(1-Math.exp(-dt*5.8))
  const beat=a.phase
  r.root.rotation.z=clamp(-a.bank*.64,-.79,.79)*(1-fold)
  r.root.rotation.x=-clamp(a.vy*.058,-.42,.48)-.07*fold
  r.head.rotation.set(-.14*listen,a.gaze,0)
  r.tail.rotation.x=.11*sway+.16*glide*(1-fold)+.06*fold
  r.tail.rotation.y=clamp(a.bank*.38,-.52,.52)
  for(const {s,shoulder,wrist} of r.wings){
   const beatScale=(1-glide)*(.94-.14*s*clamp(a.bank,-1,1))*(1-fold)
   shoulder.rotation.z=s*(.14+.87*Math.sin(beat)*beatScale)
   shoulder.rotation.y=s*1.14*fold
   wrist.rotation.z=s*(-.26+.54*Math.sin(beat-.86)*beatScale+.18*fold)
   wrist.rotation.y=s*((.17+.23*glide+.08*Math.cos(beat)+.11*s*clamp(a.bank,-1,1))*(1-fold)+1.04*fold)
  }
  return
 }
 const step=stride(a,w,r,scale,bob,speed)
 if(folk){
  r.chest.rotation.set(.036*breathe+.18*moving+.21*a.air,.14*step,.062*step)
  r.head.rotation.set(focus?-.24:.081*breathe-.16*listen,a.gaze-.1*step,.08*sway)
  for(const {s,shoulder,elbow} of r.arms){
   const wave=s<0&&focus?.86+.2*Math.sin(t*5):0
   shoulder.rotation.set(-step*s*.57-.13-.67*wave,0,s*(.17+.91*wave+.64*a.air))
   elbow.rotation.x=-.41-.28*moving-.76*wave
   if(s>0)r.beads[0].b.rotation.x=-shoulder.rotation.x-elbow.rotation.x-r.chest.rotation.x+.27*step+.04*breathe
  }
 }else{
  const grazing=!focus&&!a.panic&&!a.swimming&&a.air<.02?(1-moving)*(a.sheltering?.28:night?.94:clamp(.54+.76*Math.sin(.91*t+a.id*2.3),0,1)):0
  a.graze+=(grazing*(1-listen)-a.graze)*(1-Math.exp(-dt*(3.2+8*listen)))
  r.back.rotation.set(.045*step+.11*bound*Math.sin(a.phase),.034*step,.035*breathe)
  r.neck.rotation.set(.39+1.99*a.graze+.04*breathe-.19*Number(!!a.panic)-.13*listen,a.gaze*.76,.07*sway)
  r.head.rotation.set(-r.neck.rotation.x+.25+.64*a.graze+.06*sway,a.gaze*.58,0)
  r.tail.rotation.set(.46*breathe-.83*Number(!!a.panic),.38*sway,.12*step)
  for(const {s,ear} of r.ears){
   ear.rotation.y=s*(.36*Math.sin(t*3+a.id+s)*(1-listen)+.41*Number(!!a.panic))+.61*a.gaze*listen
   ear.rotation.z=s*(.17*breathe+.24*Math.cos(t*8+s)*Math.max(0,sway)**8)
  }
 }
}

export function createLife(T,scene,w){
 const actors=[],habitats=new Map(),batch=inhabitants(T,scene,w.biome)
 const shoal=createShoal(w,batch)
 let hx=-500,hz=-500,seed=1,sector,splashAt=0
 const refuges=[{},{}]
 const proposal={x:0,z:0}
 const strikes=Array.from({length:8},()=>({until:0}))
 let rainFor=0,storm=false,clock=0,nextStrike=0,lastDanger=0
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
 const inside=(x,z)=>x>=2&&z>=2&&x<=w.size-2&&z<=w.depth-2
 const surface=(x,z)=>Math.max(w.height(x,z),w.water.level(x,z))
 function skyline(x,z){
  let top=surface(x,z)
  for(const b of w.structures?.buildings||noBuildings){
   if(b.top&&(x-b.x)**2+(z-b.z)**2<(b.r+4)**2)top=Math.max(top,b.y+b.top+1.5)
  }
  return top
 }
 const burning=(x,z)=>w.water.fire?.has(Math.round(x/2)+w.cols*Math.round(z/2))
 function land(x,z){
  if(!inside(x,z)||w.clearAt(x,z)||burning(x,z))return false
  if(w.water.frozen?.(x,z))return true
  const y=w.height(x,z)
  if(y<.15||w.water.level(x,z)>y+.23)return false
  return Math.abs(y-w.height(x+1,z))<.59&&Math.abs(y-w.height(x,z+1))<.59&&
    Math.abs(y-w.height(x-1,z))<.59&&Math.abs(y-w.height(x,z-1))<.59
 }
 function add(kind,x,z,id){
  const a={kind,x,z,id,homeX:x,homeZ:z,y:surface(x,z),vx:0,vz:0,vy:0,turn:id*2,phase:id,
   time:0,panic:0,tx:x,tz:z,rig:batch.rigs[kind][id],gaze:0,graze:0,air:0,bank:0,curious:0,glide:0,
   roost:false,fold:0,rest:0,impulse:0,following:false,sheltering:false,windbreak:false,depart:0,
   soundX:0,soundZ:0,arrival:0,signal:0,attention:0,clockOffset:0}
  actors.push(a);return a
 }
 function reset(){
  shoal.reset()
  rainFor=clock=nextStrike=lastDanger=0;storm=false
  for(const s of strikes)s.until=0
  actors.length=0;hx=hz=-500;splashAt=0;habitats.clear();sector=undefined;batch.begin();batch.end()
  for(const [i,[x,z]] of [[498,479],[507,470],[484,474],[482,456],[512,476]].entries())add('resident',x,z,i)
 }
 reset()
 // Cache individual animals for the last eight habitats in this session.
 // A round trip preserves positions, headings and neighbours. Paused animals
 // forget expired stimuli and recheck water and terrain on re-entry.
 function populate(p,t){
  for(const g of refuges){g.safe=false;g.until=0}
  if(sector!==undefined){
   habitats.set(sector,{animals:actors.slice(5),left:t})
   if(habitats.size>8)habitats.delete(habitats.keys().next().value)
  }
  actors.length=5
  const i=Math.round(p.x/128),j=Math.round(p.z/128)
  sector=i+1024*j;seed=1+i*107+j*1471
  hx=clamp(i*128,12,w.size-12);hz=clamp(j*128,12,w.depth-12)
  const visited=habitats.get(sector)
  if(visited){
   habitats.delete(sector)
   for(const a of visited.animals){
    actors.push(a)
    a.time=0;a.sheltering=false;a.depart=0
    a.signal=a.attention=0
    if(t-visited.left>1){a.vx=a.vz=a.vy=a.panic=a.curious=a.impulse=0}
   }
   return
  }
  const near=range(p,512,512)<67
  for(let j=0;j<2;j++){
   let x=near&&j===0?526:hx+random()*110-55,z=near&&j===0?494:hz+random()*110-55
   for(let k=0;k<60&&!land(x,z);k++){x=hx+random()*138-69;z=hz+random()*138-69}
   if(!land(x,z))continue
   for(let i=0;i<5;i++)for(let trial=0;trial<18;trial++){
    const u=x+random()*9-4,v=z+random()*9-5
    if(land(u,v)&&actors.every(a=>range(a,u,v)>1.52)){
     add('hart',u,v,j*5+i);break
    }
   }
  }
  // Keep each calf with the same adult on return visits. Spawn checks can
  // omit a herd member on a narrow ledge, so never assume a fixed index.
  for(const a of actors)if(a.kind==='hart'&&a.id%5===4){
   a.dam=actors.find(b=>b.kind==='hart'&&b.id===a.id-1)||
    actors.find(b=>b.kind==='hart'&&b.id<a.id&&a.id-b.id<5)
  }
  for(let i=0;i<10;i++){
   const x=clamp(hx-29+i*3,2,w.size-2),z=clamp(hz-44+Math.sin(i*2.1)*8,2,w.depth-2)
   const a=add('swift',x,z,i)
   a.y+=10+random()*7
  }
 }
 function launch(a){
  if(a.fold>.08)a.vy=Math.max(a.vy,3.8)
  a.roost=false;a.rest=-4;a.depart=0
 }
 function alarm(a,x,z,power){
  a.signal=a.attention=0
  const d=range(a,x,z),angle=d>.02?Math.atan2(a.x-x,a.z-z):a.turn+2.4
  const dx=Math.sin(angle),dz=Math.cos(angle)
  a.panic=Math.max(a.panic,1.4+power*1.6);a.time=0;a.curious=0;a.sheltering=false
  if(a.roost)launch(a)
  a.tx=clamp(a.x+23*dx,2,w.size-2);a.tz=clamp(a.z+23*dz,2,w.depth-2)
  // A continuous source can renew fear every frame, but an impulse only
  // contributes the extra speed it imparts above the previous one.
  const kick=Math.max(0,Math.min(2,power)-a.impulse)
  a.impulse+=kick
  a.vx+=kick*5*dx;a.vz+=kick*5*dz;a.vy=Math.min(9,a.vy+kick*3)
 }
 function warn(a,x,z,power){
  alarm(a,x,z,power)
  if(a.kind!=='resident')for(const b of actors)
   if(a.kind===b.kind&&!b.panic&&range(b,a.x,a.z)<11)alarm(b,x,z,.24)
 }
 // Nearby blasts can scatter the herd. Beyond that reach the animal
 // hears the report later and turns its head without a physical kick.
 // Use the same travel time and terrain screening as the sound system.
 function report(x,y,z,power,r,thunder){
  if(!Number.isFinite(x+y+z+power+r))return
  if(Math.abs(y-surface(x,z))<12){
   let spot
   for(const s of strikes)if(s.until>clock&&(s.x-x)**2+(s.z-z)**2<1){spot=s;break}
   if(!spot){
    spot=strikes[nextStrike++%strikes.length]
    spot.x=x;spot.z=z;spot.radius2=0
   }
   const radius=thunder?12:clamp(r*.64,5,18)
   spot.radius2=Math.max(spot.radius2,radius*radius)
   spot.until=lastDanger=clock+3
  }
  const reach=thunder?140:Math.min(110,2*r+28)
  for(const a of actors){
   if(a.panic||a.curious||a.swimming||a.signal>0)continue
   const d=Math.hypot(a.x-x,a.y-y,a.z-z)
   if(d>=reach)continue
   const ridge=w.height((a.x+x)*.5,(a.z+z)*.5)>(a.y+y)*.5+1.2
   a.signal=Math.min(1,power*1.42*(1-d/reach))*(ridge?.48:1)
   a.arrival=clock+d/343+(thunder?.049:0)+.025*(a.id%4)
   a.soundX=x;a.soundZ=z
  }
 }
 function exposed(x,z){
  if(clock<lastDanger)for(const s of strikes)
   if(s.until>clock&&(s.x-x)**2+(s.z-z)**2<s.radius2)return true
  return false
 }
 // Only the animals that initially saw the threat warn their neighbours.
 // Otherwise a pair can repeatedly re-alarm one another forever.
 w.disturb=(x,z,r,u=1)=>{
  if(!(r>0&&u>0&&Number.isFinite(x+z+r+u)))return
  shoal.disturb(x,z,r,u)
  for(const a of actors)if(range(a,x,z)<r)warn(a,x,z,u)
  if(r>=8&&u>=.5)report(x,surface(x,z),z,u,r,false)
 }
 // The lighting system owns the flash. React to its location immediately,
 // even when another power briefly takes over the storm's field.
 const flash=w.flash
 w.flash=(x,y,z)=>{
  flash?.(x,y,z)
  for(const a of actors)if((a.x-x)**2+(a.y-y)**2+(a.z-z)**2<100)warn(a,x,z,.62)
  report(x,y,z,1,10,true)
 }
 w.attract=(x,z,radius,seconds=8)=>{
  if(!Number.isFinite(x+z+radius+seconds)||radius<=0)return
  shoal.attract(x,z,radius,seconds)
  for(const a of actors){
   if(range(a,x,z)>radius||a.panic)continue
   if(a.roost)launch(a)
   a.signal=a.attention=0
   a.curious=seconds;a.lookX=x;a.lookZ=z;a.time=0;a.sheltering=false
   // Leave a halo for the spell and distribute the audience around it.
   const angle=Math.atan2(a.x-x,a.z-z)+.21*Math.sin(a.id)
   const r=Math.min(radius*.51,3.8+(a.id%4)*.73)
   const u=x+r*Math.sin(angle),v=z+r*Math.cos(angle)
   const safe=land(u,v)
   a.tx=safe?u:a.x;a.tz=safe?v:a.z
  }
 }
 // A swift needs a clear descent beside a windbreak. A herd can also
 // fit beneath its canopy. Avoid floodwater, icy banks and recent strikes.
 function safeBank(x,z,p,bird){
  if(!land(x,z)||w.water.frozen?.(x,z)||w.water.level(x,z)>w.height(x,z)+.02)return false
  if(exposed(x,z))return false
  if((p.x-x)**2+(p.z-z)**2<64&&p.y-w.height(x,z)<6)return false
  return !bird||(!(w.canopyAt?.(x,z)>w.height(x,z))&&skyline(x,z)<=surface(x,z))
 }
 function refuge(out,x,z,id,p,bird){
  let best=-Infinity
  for(let i=0;i<12;i++){
   const angle=id*1.57+i*2.4,r=3+i*.92
   const u=x+r*Math.sin(angle),v=z+r*Math.cos(angle)
   if(!safeBank(u,v,p,bird))continue
   // Upwind terrain or a stand of trees breaks the prevailing south-east
   // gust. In an open field prefer the nearer dry bank.
   const y=w.height(u,v),up=w.height(u-4.5,v-2.4)
   const grove=w.canopyAt?.(u-4.5,v-2.4)>up+2
   const score=clamp(up-y,-2,3)+(grove?4:0)-.1*r
   if(score>best){best=score;out.tx=u;out.tz=v;out.windbreak=grove}
  }
  return best>-Infinity
 }
 function lostCover(a){
  if(!a.windbreak)return false
  const x=a.tx-4.5,z=a.tz-2.4
  return !(w.canopyAt?.(x,z)>w.height(x,z)+2)
 }
 function seekHerdCover(a,p,t){
  const herd=Math.floor(a.id/5),group=refuges[herd]
  if(t>=group.until){
   // One shared search per herd. Keep the centre stable until a flood
   // or a strike displaces the group, then plan again from the herd.
   if(!group.safe||!safeBank(group.tx,group.tz,p,false)||lostCover(group)){
    let x=0,z=0,n=0
    for(const b of actors)if(b.kind==='hart'&&Math.floor(b.id/5)===herd){
     x+=b.x;z+=b.z;n++
    }
    group.safe=refuge(group,x/n,z/n,herd,p,false)
   }
   group.until=t+(group.safe?.5:1.6)
  }
  if(!group.safe)return false
  if(!a.sheltering||a.time<=0){
   const angle=(a.id%5)*tau/5
   const x=group.tx+2*Math.sin(angle),z=group.tz+2*Math.cos(angle)
   const safe=safeBank(x,z,p,false)
   a.tx=safe?x:group.tx;a.tz=safe?z:group.tz
   a.time=.45+.04*(a.id%5)
  }
  a.sheltering=true
  return true
 }
 // Some of the flock rests while others keep hunting. Commit to a
 // clearing, rather than following the player with the landing spot.
 function seekRoost(a,p,night){
  if((!storm&&a.depart<=0&&(!night||a.id%3!==0))||a.curious){
   if(a.roost)launch(a)
   return false
  }
  if(a.roost){
   if(a.time<=0){
    a.time=.32
    const safe=storm?safeBank(a.tx,a.tz,p,true)&&!lostCover(a):
      land(a.tx,a.tz)&&!exposed(a.tx,a.tz)&&!w.water.frozen?.(a.tx,a.tz)&&!(w.canopyAt?.(a.tx,a.tz)>surface(a.tx,a.tz))
    if(!safe){
     launch(a);return false
    }
   }
   return true
  }
  if(a.rest<.58+(storm?.14:.29)*a.id)return false
  a.rest=-2
  if(storm){
   if(!refuge(a,a.x,a.z,a.id,p,true))return false
   a.roost=true;a.time=.32
   return true
  }
  for(let i=0;i<9;i++){
   const angle=a.id*1.57+i*2.4,r=13+2*i
   const x=p.x+Math.sin(angle)*r,z=p.z-Math.cos(angle)*r
   if(!land(x,z)||exposed(x,z)||w.water.frozen?.(x,z)||w.canopyAt?.(x,z)>surface(x,z)||skyline(x,z)>surface(x,z))continue
   a.windbreak=false
   a.tx=x;a.tz=z;a.roost=true;a.time=.32
   return true
  }
  return false
 }
 function target(a,p,t,night){
  const bird=a.kind==='swift',folk=a.kind==='resident'
  if(a.panic)return
  if(!bird&&w.water.level(a.x,a.z)>w.height(a.x,a.z)+.23&&!w.water.frozen?.(a.x,a.z)){
   // Flooded feet need a route out, even at night when home is underwater.
   if(a.time<=0||!a.swimming){
    a.swimming=true;a.time=1.5;a.curious=0;a.sheltering=false
    outer:for(const distance of exits)for(let i=0;i<10;i++){
     const angle=i*.1*tau+a.id, x=a.x+Math.sin(angle)*distance,z=a.z+Math.cos(angle)*distance
     if(land(x,z)){a.tx=x;a.tz=z;break outer}
    }
   }
   return
  }
  a.swimming=false
  if(burning(a.x,a.z)){warn(a,a.x-2,a.z,1);return}
  if(range(a,p.x,p.z)<(folk?1.52:a.curious?2:6)&&Math.abs(a.y-p.y)<4.6){
   warn(a,p.x,p.z,.46);return
  }
  if(bird){
   if(seekRoost(a,p,night))return
   const v=t*(a.curious?.69:.19)+a.id*.18
   const x=a.curious?a.lookX:hx,z=a.curious?a.lookZ:hz-12
   a.tx=clamp(x+Math.sin(v)*(a.curious?8:48)+Math.sin(a.id)*3,2,w.size-2)
   a.tz=clamp(z-Math.cos(v)*(a.curious?8:39)+a.id*.6,2,w.depth-2)
  }else if(!a.curious){
   if(a.dam){
    const b=a.dam,d=range(a,b.x,b.z)
    a.following=d>(a.following?2.6:4.3)
    if(a.following){
     a.tx=b.x;a.tz=b.z;a.sheltering=false
     return
    }
   }
   if(!folk&&storm&&seekHerdCover(a,p,clock))return
   if(a.sheltering){a.sheltering=false;a.time=0}
   if(night||range(a,a.homeX,a.homeZ)>26){
    a.tx=a.homeX;a.tz=a.homeZ;a.time=0
   }else if(a.time<=0){
    a.time=3+random()*7
    const radius=a.dam?2:11
    const x=(a.dam?.x??a.homeX)+(random()*2-1)*radius,z=(a.dam?.z??a.homeZ)+(random()*2-1)*radius
    if(land(x,z)){a.tx=x;a.tz=z}
   }
  }
 }
 function move(a,dt,t,p,f,night){
  const bird=a.kind==='swift',folk=a.kind==='resident'
  if(a.signal&&clock>=a.arrival){
   const intensity=a.signal*clamp((a.arrival+1.35-clock)*2,0,1)
   a.attention+=(intensity-a.attention)*(1-Math.exp(-dt*11))
   if(!intensity&&a.attention<.002)a.attention=a.signal=0
  }
  a.time-=dt;a.panic=Math.max(0,a.panic-dt);a.curious=Math.max(0,a.curious-dt)
  a.impulse=Math.max(0,a.impulse-1.2*dt)
  if(bird){
   a.rest=night||storm?a.rest+dt:0
   a.depart=Math.max(0,a.depart-dt)
  }
  a.following=a.following&&!a.panic&&!a.curious&&!a.swimming
  target(a,p,t,night)
  const d=range(a,a.tx,a.tz),v=Math.min(d*1.8,bird?11:a.panic?folk?4.3:8:a.following?5.2:a.sheltering?2.92:a.curious?2.33:folk?1.39:1.04)
  const gain=d>.42?v/d:0,drag=1-Math.exp(-dt*(bird&&!a.roost?2.3:5))
  let vx=(a.tx-a.x)*gain,vz=(a.tz-a.z)*gain
  let flockX=0,flockZ=0,near=0
  for(const b of actors)if(b!==a&&a.kind===b.kind){
   const dx=a.x-b.x,dz=a.z-b.z,q=dx*dx+dz*dz+(bird?(a.y-b.y)**2:0)
   if(q>0&&q<4){vx+=dx*(4-q);vz+=dz*(4-q)}
   if(q>121)continue
   if((bird&&!a.roost&&!b.roost&&!a.panic)||
      (a.kind==='hart'&&a.panic&&b.panic&&Math.floor(a.id/5)===Math.floor(b.id/5))){
    flockX+=b.vx;flockZ+=b.vz;near++
   }
  }
  if(near){
   const alignment=bird?.24:a.dam?.56:.35
   vx+=alignment*(flockX/near-vx);vz+=alignment*(flockZ/near-vz)
  }
  a.vx+=(vx-a.vx)*drag;a.vz+=(vz-a.vz)*drag
  if(f?.strength>0&&hazards.has(f.mode)){
   const dist=Math.hypot(a.x-f.x,a.y-f.y,a.z-f.z)
   const u=Math.max(0,1-dist/(f.radius+3))*f.strength*dt
   if(u>0){
    if(!a.panic)warn(a,f.x,f.z,.49)
    if(f.mode==='push'){a.vx+=(f.dx||0)*u*71;a.vz+=(f.dz||0)*u*71}
    if(f.mode==='lift'||f.mode==='whirl')a.vy=Math.min(9,a.vy+u*45)
    if(f.mode==='whirl'){a.vx-=(a.z-f.z)*u*4;a.vz+=(a.x-f.x)*u*4}
   }
  }
  const oldX=a.x,oldZ=a.z
  proposal.x=a.x+a.vx*dt;proposal.z=a.z+a.vz*dt
  if(w.spaceTime?.lane?.on)w.spaceTime.motion(a,dt,proposal)
  const x=clamp(proposal.x,2,w.size-2),z=clamp(proposal.z,2,w.depth-2)
  const water=w.water.level(a.x,a.z)
  const wet=water>w.height(a.x,a.z)+.23&&!w.water.frozen?.(a.x,a.z)
  const proposed=surface(x,z),stranded=wet||burning(a.x,a.z)||w.clearAt(a.x,a.z)
  if(bird||((!w.clearAt(x,z)||stranded)&&(land(x,z)||a.y>proposed+.28||stranded)&&proposed-a.y<.64)){
   a.x=x;a.z=z
  }else{
   // Walk around a new obstruction instead of repeatedly driving into it.
   const side=a.id%2?1:-1
   a.tx=a.x+side*a.vz*2;a.tz=a.z-side*a.vx*2;a.time=1.8
   a.vx=a.vz=0
  }
  const floor=bird?skyline(a.x,a.z):surface(a.x,a.z)
  if(bird){
   const ahead=skyline(clamp(a.x+.87*a.vx,2,w.size-2),clamp(a.z+.87*a.vz,2,w.depth-2))
   // Two samples ahead allow the flock to climb before entering a grove.
   // Stagger lookups so that each bird checks just four times per second.
   if(w.canopyAt&&t>=(a.scan??a.id*.02)){
    a.scan=t+.25
    a.canopy=Math.max(w.canopyAt(a.x+.36*a.vx,a.z+.36*a.vz),
      w.canopyAt(a.x+.89*a.vx,a.z+.89*a.vz))
   }
   const wetBank=w.height(a.x,a.z)<-.65&&!w.water.frozen?.(a.x,a.z)
   const dip=wetBank&&a.id%3===0&&!a.panic&&!a.roost&&Math.sin(.76*t+a.id*2.4)>.14
   const clearance=a.panic?23:dip?1.1:a.curious?5:night?6:12
   const aim=a.roost?feet+Math.min(6,d*.36):clearance+(dip?.19:1.65)*Math.sin(a.id+t)
   const alt=Math.max((a.canopy??-Infinity)+2.35,Math.max(floor,ahead)+aim)
   a.vy+=a.roost?((alt-a.y)*6.25-5*a.vy)*dt:((alt-a.y)*3.1-2.4*a.vy)*dt
   if(a.roost)a.vy=Math.max(-5,a.vy)
   const rest=a.roost&&d<1?clamp((1.18-a.y+floor)/.87,0,1):0
   a.fold+=(rest-a.fold)*(1-Math.exp(-dt*(rest>0?5:15)))
  }else a.vy-=19.6*dt
  a.y+=a.vy*dt
  const clearance=a.roost||a.fold>.03?feet:.78
  const minimum=floor+(bird?clearance:wet?-Math.min(.22,floor-w.height(a.x,a.z)):0)
  if(a.y<minimum){a.y=minimum;a.vy=Math.max(0,a.vy)}
  if(wet&&a.y<=floor+(bird?1.28:0)&&t>=(a.splash||0)){
   // Flooding may catch an entire herd at once. Stagger their wakes
   // while still letting every low pass startle the school beneath it.
   if(clock>=splashAt){w.ripple?.(a.x,a.z,bird?.034:.22,bird?.62:1.1);splashAt=clock+.28}
   if(bird)shoal.disturb(a.x,a.z,4.5,.15)
   a.splash=t+(bird?1.6:.72)
  }
  const speed=Math.hypot(a.vx,a.vz)
  const angle=speed>.15?wrap(Math.atan2(a.vx,a.vz)-a.turn):0
  a.turn+=angle*drag
  a.bank+=(angle-a.bank)*drag
  a.air+=(clamp((a.y-floor)*2.3,0,1)-a.air)*drag
  if(bird)a.phase+=dt*(a.panic?13:7.9+clamp(a.vy*.4,-1,3))
  else{
   const run=clamp((speed-1.6)*.41,0,1),stride=.24+.16*run
   const contact=a.kind==='hart'?.5-.22*run:.5
   const scale=a.kind==='hart'?(a.id%5===4?.71:1.08):1
   a.phase+=Math.PI*Math.hypot(a.x-oldX,a.z-oldZ)*contact/(stride*scale)
  }
 }
 return {actors,fish:shoal.fish,reset,step(dt,t,p,f,period,rain=0){
  // A second spell can take the field during a downpour. Only the
  // storm's own precipitation affects shelter, never Mist or local Water.
  clock+=dt
  rainFor=clamp(rainFor+(rain>.18?dt:-dt),0,2)
  if(!storm&&rainFor>1){
   storm=true
   for(const g of refuges){g.safe=false;g.until=0}
  }else if(storm&&rainFor<.1){
   storm=false
   for(const a of actors)if(a.roost)a.depart=.09*((a.id*7)%10)
  }
  if(range(p,hx,hz)>140)populate(p,t)
  batch.begin()
  for(const a of actors){
   if(range(a,p.x,p.z)>185)continue
   // Preserve each gait's phase on either side of a time field. Bound
   // accelerated simulation steps and still upload only one pose.
   const elapsed=w.spaceTime?dt*w.spaceTime.pace(a.x,a.y,a.z):dt
   a.clockOffset+=elapsed-dt
   const local=t+a.clockOffset
   const count=elapsed>dt?Math.min(8,Math.ceil(elapsed*16)):1
   for(let j=count-1;j>=0;j--)move(a,elapsed/count,local-j*(elapsed/count),p,f,period===2)
   if(Math.abs(a.y-p.y)<160){
    pose(a,w,local,elapsed,period===2)
    batch.illuminate(a.rig)
   }
  }
  shoal.step(dt,t,p,f)
  batch.end()
 }}
}
