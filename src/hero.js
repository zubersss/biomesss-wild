import {attribute,uniform} from 'three/tsl';
// A single skinned traveller in deep forest cloth. The robe shares
// the foot rig and the long back folds respond to the local wind.
export function createHero(T,scene){
  const bones=[],glow=[],finish=[],pos=[],colors=[],index=[],ids=[],weights=[];
  const col=new T.Color();
  function joint(name,parent,x,y,z){
    const b=new T.Bone();b.name=name;
    b.slot=bones.length;b.anchor=new T.Vector3(x,y,z);
    b.position.copy(b.anchor);
    if(parent){b.position.sub(parent.anchor);parent.add(b);}
    bones.push(b);return b;
  }
  function point(b,x,y,z,color,secondary=null,mix=0){
    col.setHex(color);
    const gem=color===pearl;
    const metal=color===gold;
    glow.push(gem?.24:0);
    finish.push(metal?.42:gem?.32:color===leather||color===tan?.64:.86,metal?.36:.015);
    pos.push(x,y,z);colors.push(col.r,col.g,col.b);
    ids.push(b.slot,secondary?.slot||0,0,0);weights.push(1-mix,mix,0,0);
    return pos.length/3-1;
  }
  function join(a,b,c,d){index.push(a,b,c,a,c,d);}
  // Ring data are height, half widths, tint, x and z centre.
  function form(b,rows,n=12){
    const start=pos.length/3;
    for(let j=0;j<rows.length;j++){
      const [y,w,d,color,x=0,z=0]=rows[j];
      for(let i=0;i<n;i++){
        const a=i*Math.PI*2/n;
        // Skin the lower rows of the tunic to the waist. Without these
        // weights a fast twist pulls the torso away from the belt.
        const blend=b===chest?Math.min(1,Math.max(0,(1.28-y)*3.4)):0;
        point(b,x+w*Math.sin(a),y,z+d*Math.cos(a),color,blend?hips:null,blend);
        const k=start+j*n+i,l=start+j*n+(i+1)%n;
        if(j)join(k-n,l-n,l,k);
      }
    }
    const top=start+(rows.length-1)*n;
    for(let i=1;i<n-1;i++)index.push(start,start+i+1,start+i,top,top+i,top+i+1);
  }
  function bead(b,x,y,z,w,h,d,color,n=8){
    form(b,[[y-h,w*.34,d*.34,color,x,z],[y,w,d,color,x,z],
      [y+h,w*.41,d*.41,color,x,z]],n);
  }
  const gold=0x998057,leather=0x392f27,tan=0x5f4935;
  const night=0x101f1a,pine=0x204832,moss=0x305e41,sage=0x426548;
  const pearl=0x9ea881;
  const hips=joint('hips',null,0,.91,0);
  const spine=joint('spine',hips,0,1,0);
  const chest=joint('shoulders',spine,0,1.19,0);
  const neck=joint('neck',chest,0,1.46,0);
  const head=joint('hood',neck,0,1.51,0);
  form(chest,[[.82,.206,.148,pine],[.98,.17,.124,moss],[1.11,.153,.119,pine],
    [1.308,.211,.146,moss],[1.402,.216,.116,moss],[1.461,.115,.093,pine]],18);
  form(hips,[[.91,.206,.152,leather],[.945,.193,.147,tan],[.958,.19,.143,leather]],16);
  bead(hips,0,.934,-.149,.028,.025,.01,gold);
  // Sweep an oval around the face then over the brow and into the
  // back of the hood. The face lies inside a deep, shadowed opening.
  const hood=[
    [.009,.01,-.061,0x0b1211],[.079,.094,-.096,0x0b1211],
    [.085,.115,-.132,0x0e1815],[.092,.129,-.155,night],
    [.097,.135,-.163,pine],[.1,.138,-.163,gold],[.102,.14,-.161,gold],
    [.108,.145,-.152,sage],[.132,.161,-.092,moss],[.145,.17,.01,moss],
    [.131,.161,.094,pine],[.096,.129,.146,moss],[.053,.077,.174,pine],
    [.025,.04,.182,pine],[.011,.017,.184,pine]];
  const slices=28;
  const crown=pos.length/3;
  for(let j=0;j<hood.length;j++){
    const [w,h,z,color]=hood[j];
    for(let k=0;k<slices;k++){
      const a=k*Math.PI*2/slices,c=Math.cos(a),s=Math.sin(a);
      const ridge=Math.max(0,c)**18;
      const fall=Math.max(0,-c),lip=Math.max(0,1-Math.abs(j-5)*.29);
      const id=point(head,w*s*(1-.095*c+.018*Math.sin(6*a)),
        1.629+h*c+lip*.02*ridge-.013*fall+.003*Math.max(0,j-10),
        z+fall*.047*Math.min(1,(hood.length-1-j)/6)-lip*(.024*ridge+.018*c)-.012*Math.cos(5*a)*fall*Math.min(1,(hood.length-j-1)*.28),color);
      const next=crown+j*slices+(k+1)%slices;
      if(j)join(next-slices,id-slices,id,next);
    }
  }
  const rear=crown+(hood.length-1)*slices;
  for(let i=1;i<slices-1;i++)index.push(crown,crown+i,crown+i+1,rear,rear+i+1,rear+i);
  // Folded shoulder cowl dips into a point in front, covers the neck
  // during turns and meets the long back panel below the shoulders.
  const collar=pos.length/3;
  const wrap=[[1.335,.25,.214,night],[1.346,.26,.223,moss],[1.349,.261,.224,gold],
    [1.352,.261,.224,gold],[1.358,.262,.224,moss],[1.386,.266,.224,moss],[1.442,.237,.185,sage],
    [1.459,.189,.165,pine],[1.491,.199,.168,moss],[1.523,.158,.14,pine]];
  for(let j=0;j<wrap.length;j++){
    const [y,w,d,color]=wrap[j];
    for(let i=0;i<slices;i++){
      const a=2*Math.PI*i/slices,c=Math.cos(a);
      const k=point(chest,w*Math.sin(a),y-(1-Math.max(0,j-4)/6)*(.064*c*c+.029*c+.012*Math.sin(2*a)),
        d*c+.008,color,neck,Math.max(0,j-6)*.108);
      const next=collar+j*slices+(i+1)%slices;
      if(j)join(k-slices,next-slices,next,k);
    }
  }
  bead(chest,0,1.347,-.216,.029,.035,.014,gold);
  bead(chest,0,1.348,-.226,.017,.022,.01,pearl);

  const limbs=[];
  for(const s of [-1,1]){
    const x=.112*s;
    const thigh=joint('thigh',hips,x,.865,0);
    const shin=joint('shin',thigh,x,.481,-.014);
    const foot=joint('boot',shin,x,.103,.003);
    form(thigh,[[.425,.074,.078,night,x,-.01],[.522,.088,.09,night,x,-.014],
      [.774,.102,.111,night,x],[.896,.094,.114,pine,x]],10);
    form(shin,[[.082,.058,.07,leather,x],[.19,.057,.074,tan,x,.01],
      [.344,.078,.088,leather,x,.017],[.39,.08,.09,tan,x,.01],[.487,.07,.078,night,x,-.01]],10);
    form(foot,[[.003,.064,.128,0x221f1b,x,-.047],[.027,.068,.134,leather,x,-.047],
      [.069,.064,.128,tan,x,-.052],[.117,.058,.085,leather,x,-.015],[.15,.054,.064,leather,x,.006]]);
    const u=.207*s,v=.254*s,w=.269*s;
    const shoulder=joint('clavicle',chest,.061*s,1.34,0);
    const upper=joint('sleeve',shoulder,u,1.374,0);
    const lower=joint('bracer',upper,v,1.073,0);
    const hand=joint('glove',lower,w,.846,-.023);
    // Continuous sleeve. Elbow rings share the flex, cuffs are slightly flared.
    const sleeve=[[.829,.056,.061,night,w,-.021,1],[.84,.08,.083,pine,w,-.02,1],
      [.851,.085,.09,gold,w,-.019,1],[.855,.085,.09,gold,w,-.019,1],
      [.867,.085,.092,moss,w,-.018,1],[.969,.073,.078,pine,v,-.012,1],
      [1.039,.076,.082,moss,v,0,.86],[1.071,.071,.075,pine,v,0,.5],
      [1.118,.083,.084,moss,v,0,.12],[1.284,.088,.094,pine,u+s*.023,0,0],
      [1.376,.086,.091,moss,u,0,0],[1.435,.054,.061,moss,u-s*.011,0,0]];
    const root=pos.length/3,ring=14;
    for(let j=0;j<sleeve.length;j++){
      const [y,r,d,color,cx,cz,t]=sleeve[j];
      for(let k=0;k<ring;k++){
        const a=k*Math.PI*2/ring,fold=1+.046*Math.sin(a*6+.26*j);
        const id=point(upper,cx+r*Math.sin(a)*fold,y,cz+d*Math.cos(a)*fold,color,lower,t);
        const next=root+j*ring+(k+1)%ring;
        if(j)join(id-ring,next-ring,next,id);
      }
    }
    const cap=root+(sleeve.length-1)*ring;
    for(let k=1;k<ring-1;k++)index.push(root,root+k+1,root+k,cap,cap+k,cap+k+1);
    bead(hand,w,.806,-.029,.035,.065,.051,leather);
    bead(hand,w-.024*s,.801,-.078,.016,.047,.016,tan,6);
    const fingers=[],tips=[];
    for(let i=0;i<4;i++){
      const z=-.065+i*.024;
      const b=joint('finger',hand,w,.793,z);
      bead(b,w,.777,z,.017,.027,.012,tan,5);
      const tip=joint('fingertip',b,w,.758,z);
      bead(tip,w,.741,z,.013,.024-Math.abs(i-1)*.004,.011,leather,5);
      tips.push(tip);
      fingers.push(b);
    }
    limbs.push({s,thigh,shin,foot,shoulder,upper,lower,hand,fingers,tips,
      goal:new T.Vector3(),hip:new T.Vector3(),planted:false,tilt:0,bank:0,
      a:shin.position.clone().normalize(),b:foot.position.clone().normalize(),
      upperLength:shin.position.length(),lowerLength:foot.position.length()});
  }

  // Split the ankle-length robe over the stride. Skin each half to
  // the knee and calf so boots can clear the front on tall steps.
  for(const l of limbs){
    const skirt=[[.952,.18,.139,pine,hips],[.821,.226,.166,moss,hips,l.thigh,.27],
      [.64,.246,.188,pine,hips,l.thigh,.68],[.505,.254,.199,moss,l.thigh,l.shin,.14],
      [.376,.264,.207,pine,l.thigh,l.shin,.38],[.212,.28,.216,moss,l.thigh,l.shin,.69],
      [.157,.288,.221,pine,l.thigh,l.shin,.79],[.141,.29,.222,night,l.thigh,l.shin,.82]];
    const count=16;
    for(let j=0;j<skirt.length;j++){
      const [y,w,d,color,b,b2,t]=skirt[j];
      for(let i=0;i<=count;i++){
        const arc=i/count,opening=.22*(1-y)**2-.035;
        const a=arc*(Math.PI-opening+.085)-.085;
        const fold=1+(.012+.062*(1-y))*Math.cos(9*a+.3*l.s+j*.093);
        const k=point(b,w*l.s*Math.sin(a)*fold,y+.071*arc**7*(1-y),
          d*Math.cos(a)*fold+.013*(1-y),color,b2,t);
        if(i&&j){
          if(l.s>0)join(k-1,k,k-count-1,k-count-2);
          else join(k,k-1,k-count-2,k-count-1);
        }
      }
    }
  }

  // The old flight fan now forms the internal ribs of one uninterrupted
  // cloak. Its centre falls freely. Outer folds fan open into the airstream.
  const mantle=joint('mantle',chest,0,1.377,.132);
  const pleat=joint('pleat',mantle,0,1.037,.159);
  const hem=joint('hem',pleat,0,.645,.211);
  const centre=joint('silk',hem,0,.343,.366);
  const fans=[];
  for(const s of [-1,1]){
    const hinge=joint('fan',pleat,.116*s,1.037,.159);
    const ribs=[];
    for(let j=0;j<5;j++){
      const a=(j+.5)*.32;
      const quill=joint('quill',hinge,s*.229*Math.sin(a),1.013,.164*Math.cos(a)+.053);
      const mid=joint('quill tip',quill,s*.317*Math.sin(a),.557,.209*Math.cos(a)+.106);
      const tip=joint('silk',mid,s*.374*Math.sin(a),.343,.232*Math.cos(a)+.13);
      ribs.push({quill,mid,tip,flex:0,velocity:0});
    }
    fans.push({hinge,ribs});
  }
  const rows=[
    [1.434,.194,.135,.011,pine],[1.391,.244,.153,.017,pine],
    [1.318,.277,.171,.033,moss],[1.205,.256,.172,.044,pine],
    [1.046,.226,.166,.054,pine],[.921,.236,.174,.069,moss],
    [.794,.254,.178,.079,moss],[.667,.286,.196,.098,moss],
    [.532,.319,.207,.112,moss],[.397,.35,.226,.126,moss],
    [.277,.378,.235,.135,moss],[.157,.394,.247,.147,pine],
    [.123,.397,.25,.151,moss],[.117,.398,.25,.152,gold],
    [.111,.398,.25,.152,gold],[.105,.398,.251,.153,moss],
    [.095,.399,.251,.154,pine]];
  const n=40;
  for(let j=0;j<rows.length;j++){
    const [y,w,d,z,color]=rows[j];
    for(let k=0;k<=n;k++){
      const s=k<n/2?-1:1,v=Math.abs(2*k/n-1),fall=j/16;
      const a=s*v*(1.6+.29*Math.sin(fall*2.4));
      const fold=Math.cos(12*a+.46*Math.sin(3*a+fall*4));
      const foldDepth=(.007+.028*fall)*(.79*fold+.21*Math.cos(a*5-fall));
      const rear=d+foldDepth,lateral=w+foldDepth*.44;
      const dy=(.118*v*v+.012*fold+.018*Math.sin(a*4))*fall**2;
      // Above the waist blend down the spine. Below it, interpolate
      // between neighbouring ribs to keep the trailing edge continuous.
      let from=j===0?chest:mantle,to=j===0?mantle:pleat,blend=j===0?.1:Math.min(1,(j-1)*.25);
      if(j>=6){
        const ribs=fans[s<0?0:1].ribs;
        const u=v*ribs.length,left=Math.min(ribs.length-1,Math.floor(u));
        const part=j<7?'quill':j<10?'mid':'tip';
        from=left?ribs[left-1][part]:j<7?pleat:j<10?hem:centre;
        to=ribs[left][part];blend=u-left;
      }
      const id=point(from,lateral*Math.sin(a),y+dy,z+rear*Math.cos(a),color,to,blend);
      const cavity=.89+.11*fold;
      for(let channel=0;channel<3;channel++)colors[3*id+channel]*=cavity;
      if(k&&j)join(id-1,id,id-n-1,id-n-2);
    }
  }

  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4));
  geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  geometry.setIndex(index);geometry.computeVertexNormals();
  geometry.setAttribute('inlay',new T.Float32BufferAttribute(glow,1));
  geometry.setAttribute('finish',new T.Float32BufferAttribute(finish,2));
  const material=new T.MeshStandardNodeMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide});
  const surface=attribute('finish','vec2'),damp=uniform(0);
  material.roughnessNode=surface.x.mul(damp.mul(-.24).add(1));
  material.metalnessNode=surface.y;
  const aureole=uniform(new T.Color(0xd8c5a2)),lumen=uniform(.082);
  material.emissiveNode=attribute('inlay','float').mul(aureole).mul(lumen);
  const mesh=new T.SkinnedMesh(geometry,material);
  mesh.name='Wanderer';mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.add(hips);
  const skeleton=new T.Skeleton(bones);
  mesh.bind(skeleton);
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.97,0),2.5);
  const spark=new T.Mesh(new T.IcosahedronGeometry(.054,1),new T.MeshBasicMaterial({color:0xffffff}));
  spark.name='Casting palm';
  limbs[1].hand.add(spark);spark.position.set(0,-.157,-.038);spark.visible=false;
  scene.add(mesh);
  let phase=0,run=0,flight=0,power=0,lastColor,lastVy=0,land=0,swim=0,release=0,held=false;
  let sway=0,turn=0,lastYaw,silkPhase=0,quillPhase=0,crosswind=0,billow=0,boost=0;
  const art=new Set(['aurora','spring','lanterns','reef','vine','fault','slip','vent','swarm','bridge']);
  let heldFor=0,followThrough=1;
  const palms=new Set(['gather','hole','lift','crush','bloom','giant','rain','ice']);
  const blades=new Set(['slash','dash','split','shear']);
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const q1=new T.Quaternion(),q2=new T.Quaternion(),q3=new T.Quaternion();
  const direction=new T.Vector3(),knee=new T.Vector3(),pole=new T.Vector3(),angles=new T.Euler();
  let jump=0,fan=0,openRate=0,skate=0,castingStyle='',previousX,previousZ,facing=0;
  let support,playerY;
  const enamel=new T.Color(0xd8c5a2);
  function bed(w,x,z){
    const ground=support?support.floor(x,z,playerY):w.height(x,z);
    return w.water?.frozen?.(x,z)?Math.max(ground,w.water.level(x,z)):ground;
  }
  // Stance locks a world point, even while strafing. Swing uses a
  // distance clock so speed changes also change the length of the step.
  function contact(l,p,w,stride,run,speed,cycle,dt,c,s,air){
    const u=(cycle+(l.s>0?.5:0))%1,duty=Math.min(.58,.65/stride);
    const distance=Math.min(.325,stride*duty*.5);
    const dx=(p.vx||0)/Math.max(.01,speed),dz=(p.vz||0)/Math.max(.01,speed);
    const lift=u<duty?0:(u-duty)/(1-duty);
    const advance=u<duty?distance-u*stride:distance*(2*lift*lift*(3-2*lift)-1);
    const angle=p.yaw-facing;
    const width=.123+.098*skate,ac=Math.cos(angle),as=Math.sin(angle);
    const x0=p.x+ac*l.s*width,z0=p.z+as*l.s*width;
    let x=x0+advance*dx*run,z=z0+advance*dz*run;
    const plant=u<duty&&run>.21&&air<.1&&skate<.12;
    if(plant&&l.planted&&Math.hypot(l.x-x,l.z-z)<.19){x=l.x;z=l.z;}
    l.x=x;l.z=z;l.planted=plant;
    const height=w?clamp(bed(w,x,z)-p.y,-.175,.22):0;
    const swing=Math.sin(Math.PI*lift)*run;
    l.goal.set((x-p.x)*c+(z-p.z)*s,.103+height+swing*(.125+.11*run),(z-p.z)*c-(x-p.x)*s);
    const easing=1-Math.exp(-dt*26);
    const pitch=w?Math.atan2(bed(w,x+as*.17,z-ac*.17)-bed(w,x-as*.095,z+ac*.095),.265):0;
    const roll=w?Math.atan2(bed(w,x+ac*.083,z+as*.083)-bed(w,x-ac*.083,z-as*.083),.166):0;
    l.tilt+=(clamp(pitch,-.54,.54)-.43*swing*(1-lift)-l.tilt)*easing;
    l.bank+=(clamp(roll,-.39,.39)-l.bank)*easing;
    l.hip.copy(l.thigh.position).applyQuaternion(hips.quaternion).add(hips.position);
    const leg=l.upperLength+l.lowerLength-.001;
    const span=(l.goal.x-l.hip.x)**2+(l.goal.z-l.hip.z)**2;
    return Math.min(0,Math.sqrt(Math.max(.21,leg*leg-span))-(l.hip.y-l.goal.y));
  }
  // Two-bone IK in mesh space. The thigh aims at the knee on the
  // flexion circle. Recover relative joint rotations from absolute axes.
  function plantLeg(l,weight){
    if(weight<.001)return;
    const a=l.upperLength,b=l.lowerLength;
    l.hip.copy(l.thigh.position).applyQuaternion(hips.quaternion).add(hips.position);
    direction.copy(l.goal).sub(l.hip);
    const d=clamp(direction.length(),.12,a+b-.0001);
    direction.normalize();
    pole.set(l.s*.063-Math.sin(facing),0,-Math.cos(facing));
    pole.addScaledVector(direction,-pole.dot(direction)).normalize();
    const along=(a*a-b*b+d*d)/(2*d);
    knee.copy(direction).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    q1.setFromUnitVectors(l.a,pole.copy(knee).normalize());
    q2.setFromUnitVectors(l.b,direction.multiplyScalar(d).sub(knee).normalize());
    l.thigh.quaternion.slerp(q3.copy(hips.quaternion).invert().multiply(q1),weight);
    l.shin.quaternion.slerp(q1.invert().multiply(q2),weight);
    q3.setFromEuler(angles.set(l.tilt,facing-l.s*.056,l.bank,'ZXY'));
    l.foot.quaternion.slerp(q2.invert().multiply(q3),weight);
  }
  return {
    mesh,
    // Releases can arrive between renders. Resolve just the glove's
    // parent chain, including the player's turn and the current arm pose.
    palm(out){return spark.getWorldPosition(out);},
    step(dt,time,p,casting,color,id='',world,strata,field,weather=0){
      support=strata;playerY=p.y;
      const speed=Math.hypot(p.vx||0,p.vz||0);
      const cos=Math.cos(p.yaw),sin=Math.sin(p.yaw);
      if(Math.hypot((previousX??p.x)-p.x,(previousZ??p.z)-p.z)>8){
        for(const l of limbs)l.planted=false;
        for(const bank of fans)for(const rib of bank.ribs)rib.flex=rib.velocity=0;
        crosswind=billow=damp.value=boost=0;
        run=jump=land=sway=turn=lastVy=facing=skate=0;lastYaw=p.yaw;
      }
      previousX=p.x;previousZ=p.z;
      const blend=1-Math.exp(-dt*10);
      swim+=((p.swimming?1:0)-swim)*blend;
      if(held&&!casting)followThrough=0;
      if(casting&&(!held||castingStyle!==id)){heldFor=0;followThrough=1;}
      if(casting)heldFor+=dt;
      followThrough=Math.min(1,followThrough+dt);
      // A short arm impulse starts at rest, peaks after the fingers
      // open and decays as the traveller recovers their balance.
      release=followThrough<1?followThrough*26*Math.exp(-followThrough*9.6):0;
      held=casting;
      if(casting)castingStyle=id;
      const nature=art.has(castingStyle)?1:0;
      const two=palms.has(castingStyle)||nature,slash=blades.has(castingStyle)?power:0;
      const falling=!p.swimming&&!p.flying&&(Math.abs(p.vy||0)>.35||(world&&p.y-bed(world,p.x,p.z)>.26));
      jump+=((falling?1:0)-jump)*(1-Math.exp(-dt*19));
      if(lastVy< -3&&p.vy===0&&!p.flying)land=Math.min(1,-lastVy*.074);
      lastVy=p.vy;land*=Math.exp(-dt*8);
      const delta=(lastYaw??p.yaw)-p.yaw;lastYaw=p.yaw;
      const goal=Math.min(.85,Math.max(-.85,Math.sin(delta)*4-((p.vx||0)*Math.cos(p.yaw)+(p.vz||0)*Math.sin(p.yaw))*.044));
      turn+=(goal-sway)*dt*80;turn*=Math.exp(-dt*9);sway+=turn*dt;
      flight+=((p.flying?1:0)-flight)*blend;
      boost+=((p.flying?clamp(Number(p.boost)||0,0,1):0)-boost)*(1-Math.exp(-dt*6));
      power+=((casting?1:0)-power)*(1-Math.exp(-dt*17));
      // On ice widen the stance, bend the knees and coast between pushes.
      const ice=!p.flying&&world?.water?.frozen?.(p.x,p.z)&&Math.abs(world.water.level(p.x,p.z)-p.y)<.14;
      skate+=((ice?clamp((speed-1)*.36,0,1):0)-skate)*blend;
      run+=(Math.min(1,speed*.26)*(1-flight)*(1-swim)*(1-.86*skate)-run)*blend;
      // Pivot the pelvis into a sidestep while the upper body keeps
      // sight of the reticle. Reverse foot travel when backing away.
      const fore=sin*(p.vx||0)-cos*(p.vz||0);
      const side=cos*(p.vx||0)+sin*(p.vz||0);
      const heading=clamp(-Math.atan2(side,Math.abs(fore)),-1.05,1.05)*run;
      facing+=(heading-facing)*(1-Math.exp(-dt*10));
      const stride=Math.min(3.48,1.15+.285*speed);
      phase=(phase+dt*Math.min(2.75,speed/stride)*(1-.67*skate)*Math.PI*2)%(Math.PI*2);
      const air=Math.min(1,jump+flight+swim);
      const open=clamp(flight+power*(nature?.64:.22)+.21*jump,0,1);
      const h=Math.min(dt,.067);
      openRate+=(open-fan)*h*111;openRate*=Math.exp(-h*12);fan=clamp(fan+openRate*h,0,1.04);
      lumen.value=.082+.51*power+.14*release+.035*flight;
      if(color!==lastColor){
        spark.material.color.set(color||'#ffcb55').lerp(enamel,.23).multiplyScalar(.82);
        lastColor=color;
      }
      aureole.value.copy(enamel).lerp(spark.material.color,.86*power);
      const step=Math.sin(phase)*clamp(fore/Math.max(.2,speed)+Math.abs(side)/Math.max(.2,speed),-1,1),breath=Math.sin(2.1*time),rush=Math.min(1,speed*.034);
      // Resolve active air in local axes. Only the costume responds here,
      // never player motion. Wet fabric darkens and flutters less until dry.
      const storm=clamp(weather,0,1);
      let breeze=storm*(.39+.16*Math.sin(time*1.6)),lift=0,rain=0;
      if(field?.radius>0&&field.strength>0){
        const dx=p.x-field.x,dz=p.z-field.z;
        const force=clamp(1-Math.hypot(dx,dz,p.y+1-field.y)/field.radius,0,1)*field.strength;
        if(field.mode==='push'||field.mode==='whirl'){
          const spin=field.mode==='whirl',r=Math.max(1,Math.hypot(dx,dz));
          const u=spin?-dz/r:(field.dx||0),v=spin?dx/r:(field.dz||0);
          breeze+=force*(u*cos+v*sin);
          lift=force*(.27+.57*Math.max(0,v*cos-u*sin));
        }else if(field.mode==='rain')rain=force;
        else if(field.mode==='fire')lift=.27*force;
      }
      const wet=p.swimming?1:Math.max(.41*storm,.76*rain);
      damp.value+=(wet-damp.value)*(1-Math.exp(-dt*(wet>damp.value?2.6:.19)));
      material.color.setScalar(1-.27*damp.value);
      const dry=1-.46*damp.value;
      crosswind+=(clamp(breeze,-1,1)*dry-crosswind)*blend;
      billow+=(Math.min(1,.24*storm+lift)*dry-billow)*blend;
      // Accumulate phase rather than rescaling elapsed time on takeoff.
      // Otherwise a small speed change late in a flight jumps many cycles.
      silkPhase=(silkPhase+h*(3.2+2.1*flight+1.6*billow))%(2*Math.PI);
      quillPhase=(quillPhase+h*(4.1+2.8*rush+2*billow+1.7*boost))%(2*Math.PI);
      mesh.position.set(p.x,p.y,p.z);mesh.rotation.y=-p.yaw;
      hips.position.y=.894+.007*breath+.036*run*Math.sin(phase)**2+.029*flight*breath-.19*land+.08*swim-.093*skate;
      // The torso, mantle and pleats all add pitch down the same chain.
      // Keep the tail below the wrists even at full forward speed.
      hips.rotation.set(-.11*run-flight*(.23+.48*rush+.21*boost)-.22*land-.68*swim-.24*skate,.072*run*step+facing,.035*run*step+.24*sway);
      let correction=0;
      for(const l of limbs){
        if(air>.999)l.planted=false;
        else correction=Math.min(correction,contact(l,p,world,stride,run,speed,phase/(2*Math.PI),dt,cos,sin,air));
      }
      hips.position.y+=Math.max(-.19,correction)*(1-air);
      const fault=castingStyle==='fault',slip=castingStyle==='slip',vent=castingStyle==='vent',
        cup=castingStyle==='swarm',thread=castingStyle==='bridge';
      const charge=1-Math.exp(-heldFor*4);
      const twist=-.137*run*step-(two?.05:.28)*power-.56*slash+(two?.07:.48)*release;
      spine.rotation.set(-.035*run+.017*breath,twist*.4-.41*facing,.055*sway);
      chest.rotation.set(.028*breath-.082*power-.24*release,twist*.6-.48*facing,.09*sway);
      if(fault)chest.rotation.x+=.19*charge*power-.29*release;
      if(cup)chest.rotation.x-=.11*power;
      neck.rotation.set(.15*(p.pitch||0),-.36*twist-.11*facing,-.05*sway);
      head.rotation.set(.069*run+flight*(.19+.36*rush+.16*boost)-.057*power+.5*swim+.39*(p.pitch||0)+.13*land,.168*power-.36*sway,.021*breath);
      const flow=dry*(.3+.21*run+.36*flight+.13*boost+.27*billow);
      for(let i=0;i<2;i++){
        const l=limbs[i],s=l.s,gait=s*run*step,up=Math.max(0,s*Math.cos(phase))*run;
        const swing=.093*Math.sin(3.1*time+s);
        const drift=Math.sin(time*5.2+s*1.57);
        const bank=fans[i];
        bank.hinge.rotation.set(-.03-.024*flight-.085*swim,.066*s*sway,s*fan*(.05-.07*boost));
        for(let j=0;j<bank.ribs.length;j++){
          const rib=bank.ribs[j],spread=(j+.5)/5;
          const wave=quillPhase-spread*1.67+s*.67;
          const flutter=flow*Math.sin(wave);
          const drag=.33*sway+.56*crosswind+.051*flow*Math.cos(wave);
          rib.velocity+=(drag-rib.flex)*h*107;
          rib.velocity*=Math.exp(-h*12);
          rib.flex=clamp(rib.flex+h*rib.velocity,-.79,.79);
          rib.quill.rotation.set(.047*flutter,.043*s*flutter,s*fan*spread*(.409-.19*boost));
          rib.mid.rotation.set(-.052-.038*flight+.1*flow*Math.sin(wave-.9)-.14*billow,
            .074*s*flutter,.165*sway+.165*crosswind+.044*flutter);
          rib.tip.rotation.set(-.041+.172*flow*Math.sin(wave-1.82)+.036*boost,
            .11*flow*Math.cos(wave),rib.flex);
        }
        const knee=jump*(.57+.32*s);
        l.thigh.rotation.set(.55*gait+.24*up+knee+swim*(.23*drift-.35)-flight*(.25+.098*s+.7*swing),0,.05*s*flight);
        l.shin.rotation.set(-.04-1.86*knee-.79*up-.29*swim-flight*(.26-.07*s-.34*swing),0,0);
        l.foot.rotation.set(.19*up-.036*run-.43*flight+.8*knee,0,0);
        plantLeg(l,1-air);
        const aim=s>0||two?1:.4;
        l.shoulder.rotation.set(.09*power+.09*drift*swim,-.16*gait,s*(.13*flight+.19*aim*power));
        const gather=power*nature;
        const arc=Math.sin(time*2.86+s*.93);
        const sweep=.24*arc;
        const weave=Math.sin(heldFor*4.8+s*1.35);
        const flourish=fault?.38+.74*charge:slip?.17+.071*weave:vent?.34+.52*charge:
          cup?-.45+.07*weave:thread?.24+.26*weave:castingStyle==='aurora'?.84+sweep:
          castingStyle==='lanterns'?.52+s*.39*Math.cos(time*2):
          castingStyle==='vine'?s*.37-.26:castingStyle==='reef'?-.54+.23*Math.sin(time*4):-.31+sweep;
        const spread=fault?.26:slip?.02:vent?.38:cup?-.38:thread?.27+.15*weave:
          castingStyle==='reef'?.85:castingStyle==='spring'?.22:.41;
        const pitch=clamp(p.pitch||0,-.75,.85);
        l.upper.rotation.set(-.46*gait+.5*swing+(power*1.24+release*1.02)*aim+.41*slash+swim*(1.41+1.24*drift)+flight*(.11+.15*s-.39*boost)*(1-aim*power),
          -.29*s*power,s*(.1+.13*power+.65*slash+.39*swim+.33*land+.73*skate+(.75-.32*boost)*flight*(1-aim*power)));
        l.lower.rotation.set(.19+.39*run+power*aim*.38+.14*flight,-s*(.15+.43*power),0);
        l.hand.rotation.set(.14*power,s*.25*power,.08*breath);
        l.upper.rotation.x=clamp(l.upper.rotation.x+power*aim*pitch+gather*flourish,-.98,2.74);
        l.upper.rotation.z+=s*(gather*(spread+(cup||slip||fault?.026*weave:sweep))+jump*.46);
        l.lower.rotation.x+=gather*(.1-sweep);
        l.hand.rotation.y+=s*gather*.38;
        if(fault){
          l.upper.rotation.x-=.78*release;
          l.lower.rotation.x+=.22*power;
          l.hand.rotation.x+=.44*release;
        }else if(cup){
          l.upper.rotation.y+=s*.58*power;
          l.lower.rotation.x+=.63*power;
          l.hand.rotation.y+=s*.79*power;
          l.hand.rotation.z+=s*(.43*power+.48*release);
        }else if(vent){
          l.hand.rotation.x-=.69*power;
          l.hand.rotation.y+=s*.95*power;
          l.upper.rotation.z+=s*.27*release;
        }else if(thread){
          l.hand.rotation.x+=.49*power*weave;
          l.hand.rotation.z+=s*.44*power*Math.cos(heldFor*4.8+s*1.35);
        }else if(slip){
          l.lower.rotation.x-=.22*power;
          l.upper.rotation.y+=s*(.56*power-.18*release);
          l.hand.rotation.y+=s*(.35+.22*weave)*power;
        }
        // Point the throwing palm forward, including during a dive.
        // A windup for a cut can lead behind the back, a Lance cannot.
        if(s>0&&!nature&&!blades.has(castingStyle)){
          const spin=castingStyle==='whirl'||castingStyle==='gather'||castingStyle==='hole';
          l.upper.rotation.y+=power*(.29+(spin?.095*weave:0));
          l.upper.rotation.z-=.15*power;
          l.upper.rotation.x+=(.14+.47*flight+(spin?.078*Math.cos(heldFor*4.8+1.35):0))*power+.12*release;
          l.lower.rotation.x-=.21*power;
          l.hand.rotation.x-=.24*power;
          if(spin)l.hand.rotation.z+=.29*power*weave;
        }
        for(let j=0;j<4;j++){
          const curl=.33*(1-power)+.21*slash+power*(cup?.38:fault?.55:thread&&j>0?.61:0);
          l.fingers[j].rotation.z=-s*(curl+.11*(j-1.5)*power);
          l.tips[j].rotation.z=-s*(curl*1.32-.17*gather);
        }
      }
      mantle.rotation.set(-.014-.125*run-.051*flight-.24*swim-.23*land-.09*billow,.24*sway,.36*sway+.075*crosswind);
      pleat.rotation.set(-.018-.181*run-.053*flight+.028*boost+.058*Math.cos(phase*2)*run-.14*billow,.038*step*run,.044*breath+.12*crosswind);
      hem.rotation.set(-.052-.073*run-.045*flight+.073*dry*Math.sin(silkPhase+run*Math.sin(phase))-.24*billow,
        .064*Math.sin(silkPhase)+.15*sway,.03*breath+.22*sway+.18*crosswind);
      centre.rotation.set(-.041+.17*flow*Math.sin(quillPhase-1.82),.055*Math.cos(silkPhase),.32*sway+.54*crosswind);
      spark.visible=power>.05;
      if(spark.visible){
        spark.scale.setScalar(power*(1+.14*Math.sin(time*11)));
      }
    },
    dispose(){
      scene.remove(mesh);skeleton.dispose();geometry.dispose();material.dispose();
      spark.geometry.dispose();spark.material.dispose();
    },
  };
}
