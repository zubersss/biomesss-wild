import {attribute,uniform} from 'three/tsl';
// Original articulated traveller. One indexed mesh shares a skeleton with
// the layered mantle, individual fingers and a pair of silk scarf tails.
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
    // Keep the cloth and all brass stitching lit by the scene. Only
    // small inset jewels and the eyes respond to the casting pulse.
    const gem=color===pearl;
    const metal=color===gold||color===light;
    glow.push(gem?(b===head?1:b.name==='earring'?.58:.24):0);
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
  function thread(b,ax,ay,az,bx,by,bz,width,color){
    const dx=bx-ax,dy=by-ay,length=Math.hypot(dx,dy)||1;
    const u=width*dy/length,v=-width*dx/length;
    const k=point(b,ax-u,ay-v,az,color);
    point(b,ax+u,ay+v,az,color);point(b,bx+u,by+v,bz,color);point(b,bx-u,by-v,bz,color);
    join(k,k+1,k+2,k+3);
  }
  const gold=0xc59a5c,light=0xe2c790,leather=0x54342a,tan=0x875b42;
  const night=0x1a303a,blue=0x36576a,jade=0x436f71,ice=0x83a9a2;
  const ochre=0xc87448,sun=0xd7a659,red=0x873c36;
  const poppy=0xb84938,wine=0x713239,ivory=0xe6d9bc;
  const pearl=0xa2cac1;
  const hips=joint('hips',null,0,.91,0);
  const spine=joint('spine',hips,0,1,0);
  const chest=joint('shoulders',spine,0,1.19,0);
  const neck=joint('neck',chest,0,1.46,0);
  const head=joint('hood',neck,0,1.51,0);
  // Fitted tunic, leather belt and crossed sash.
  form(chest,[[.82,.214,.151,night],[.98,.176,.134,blue],
    [1.11,.156,.124,jade],[1.34,.229,.151,blue],[1.427,.207,.121,jade],
    [1.48,.092,.085,night]]);
  form(hips,[[.864,.221,.159,leather],[.937,.217,.157,tan],[.953,.21,.151,gold]]);
  bead(hips,0,.914,-.166,.056,.052,.019,gold);
  bead(hips,0,.914,-.183,.032,.03,.01,night);
  thread(chest,-.179,1.399,-.143,.131,.961,-.134,.035,leather);
  thread(chest,-.164,1.404,-.147,.146,.966,-.138,.004,gold);
  bead(hips,.187,.87,-.084,.079,.103,.072,leather);
  bead(hips,.19,.91,-.133,.076,.046,.034,tan);
  bead(hips,.192,.896,-.166,.014,.015,.008,gold);
  // Deep cowl and a shaded, inset face.
  form(head,[[1.428,.133,.127,night,0,.029],[1.486,.184,.163,blue,0,.024],
    [1.635,.171,.193,jade,0,.018],[1.748,.15,.17,jade,0,.033],
    [1.819,.104,.121,0x567f7e,0,.046],[1.861,.027,.041,ice,0,.095]],16);
  bead(head,0,1.61,-.116,.143,.166,.093,gold,14);
  bead(head,0,1.605,-.134,.131,.152,.097,0x192029,14);
  for(const s of [-1,1]){
    bead(head,.052*s,1.627,-.226,.031,.012,.008,pearl);
    bead(head,.158*s,1.563,-.03,.016,.046,.023,gold);
    thread(head,0,1.832,.154,s*.079,1.75,.183,.006,gold);
    thread(head,s*.079,1.75,.183,s*.133,1.575,.12,.005,gold);
  }
  // A fan of enamelled seed husks. Each half of the crest trails the
  // turn of the head. The ridge splits the light across the two faces.
  const crests=[];
  for(const s of [-1,1]){
    const b=joint('crest',head,s*.118,1.663,.05);crests.push(b);
    for(let j=0;j<3;j++){
      const x=.133+j*.036,y=1.66-j*.041;
      const k=point(b,s*.112,y,.059,gold);
      point(b,s*x,y+.135,.107,ivory);
      point(b,s*(x+.111),y+.32-j*.058,.211,light);
      point(b,s*(x+.08),y+.084,.136,gold);
      point(b,s*(x+.035),y+.115,.163,j===1?ochre:ivory);
      index.push(k,k+1,k+4,k+1,k+2,k+4,k+2,k+3,k+4,k+3,k,k+4);
    }
    bead(b,s*.14,1.655,.075,.038,.064,.041,light,6);
    thread(head,0,1.588,.212,s*.118,1.694,.17,.012,light);
  }
  bead(head,0,1.696,.217,.038,.067,.025,pearl,8);
  const earrings=[];
  for(const s of [-1,1]){
    const e=joint('earring',head,.173*s,1.63,.026);
    earrings.push(e);
    thread(e,.173*s,1.63,.026,.206*s,1.532,.064,.009,gold);
    bead(e,.206*s,1.532,.064,.029,.047,.023,pearl,6);
  }
  // Tall wrapped scarf collar, cast in sandstone and amber.
  form(chest,[[1.365,.171,.149,red,0,-.024],[1.397,.219,.176,ochre,0,-.012],
    [1.434,.233,.172,sun,0,-.01],[1.47,.171,.16,red,0,-.019],
    [1.509,.203,.174,ochre,0,-.026],[1.54,.177,.156,sun,0,-.048]],16);

  const limbs=[];
  for(const s of [-1,1]){
    const x=.112*s;
    const thigh=joint('thigh',hips,x,.865,0);
    const shin=joint('shin',thigh,x,.481,-.014);
    const foot=joint('boot',shin,x,.103,.003);
    form(thigh,[[.425,.075,.081,night,x,-.01],[.522,.102,.11,blue,x,-.014],
      [.774,.123,.133,night,x],[.896,.094,.122,night,x]]);
    form(shin,[[.082,.064,.083,leather,x],[.19,.068,.077,tan,x,.01],
      [.344,.089,.101,leather,x,.017],[.387,.099,.101,gold,x,.014],
      [.416,.101,.106,tan,x,.01],[.487,.079,.08,night,x,-.01]]);
    form(foot,[[.003,.086,.155,0x281e20,x,-.05],[.034,.091,.165,leather,x,-.05],
      [.085,.088,.151,tan,x,-.055],[.154,.058,.079,leather,x,.006]]);
    const u=.228*s,v=.277*s,w=.29*s;
    const shoulder=joint('clavicle',chest,.061*s,1.34,0);
    const upper=joint('sleeve',shoulder,u,1.374,0);
    const lower=joint('bracer',upper,v,1.073,0);
    const hand=joint('glove',lower,w,.846,-.023);
    form(upper,[[1.036,.064,.068,blue,v],[1.113,.085,.081,jade,v],
      [1.267,.101,.105,night,v],[1.38,.099,.101,blue,u],[1.438,.058,.073,jade,u]]);
    form(upper,[[1.248,.107,.112,gold,v],[1.27,.113,.122,leather,v],
      [1.375,.115,.127,tan,u],[1.425,.085,.102,gold,u]]);
    form(lower,[[.829,.043,.046,night,w,-.022],[.873,.057,.053,leather,w,-.017],
      [1,.077,.074,tan,v],[1.033,.084,.074,gold,v],[1.08,.067,.061,blue,v]]);
    for(let i=0;i<3;i++)bead(lower,v+s*.058,.89+.042*i,-.01,.016,.013,.017,gold,6);
    bead(hand,w,.806,-.029,.04,.069,.059,leather);
    bead(hand,w-.029*s,.801,-.078,.019,.052,.019,tan,6);
    for(let j=0;j<3;j++){
      const a=.104+j*.031;
      thread(foot,x-s*.053,a-.028,-.182+.022*j,x+s*.053,a,-.177+.02*j,.008,gold);
    }
    bead(upper,u+s*.075,1.364,.067,.038,.055,.047,light);
    bead(upper,u+s*.083,1.364,.104,.026,.037,.024,pearl,6);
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

  // The mantle has two joints below the shoulders. Blend through each
  // fold so that the stitching bends with the cloth.
  const mantle=joint('mantle',chest,0,1.378,.115);
  const pleat=joint('pleat',mantle,0,1.012,.172);
  const hem=joint('hem',pleat,0,.679,.216);
  const rows=[
    [1.405,.178,.151,.021,blue,mantle],[1.339,.33,.209,.022,jade,mantle],
    [1.208,.297,.212,.043,blue,mantle,pleat,.08],
    [1.037,.252,.203,.077,blue,mantle,pleat,.44],
    [.91,.27,.207,.094,0x195068,pleat],[.727,.316,.23,.109,blue,pleat,hem,.28],
    [.509,.351,.253,.153,jade,pleat,hem,.86],
    [.42,.383,.267,.168,blue,hem],[.372,.39,.269,.178,gold,hem],
    [.351,.391,.279,.18,night,hem],[.332,.396,.286,.184,ice,hem]];
  const n=36;
  const cloak=[wine,ochre,poppy,poppy,red,wine,red,poppy,light,red,ivory];
  for(let j=0;j<rows.length;j++){
    const [y,w,d,z,color,b,b2,t]=rows[j];
    for(let k=0;k<=n;k++){
      const a=(k/n-.5)*3.21;
      const fold=.018*Math.cos(a*14)*(.2+.8*j/rows.length);
      const dy=(Math.abs(a)**2*.078+.055*Math.cos(a*8))*(j/rows.length)**2;
      const stitched=j===6&&k%4===2;
      const id=point(b,w*Math.sin(a),y+dy,z+(d+fold)*Math.cos(a),
        k===0||k===n?light:stitched?sun:cloak[j],b2,t);
      // Self-shade the valleys between pleats without a shadow map sample.
      const cavity=.91+.09*Math.cos(a*14);
      for(let channel=0;channel<3;channel++)colors[3*id+channel]*=cavity;
      if(k&&j)join(id-1,id,id-n-1,id-n-2);
    }
  }
  // Compass rose and contrasting fitted shoulder yoke.
  for(const s of [-1,1]){
    thread(mantle,0,1.167,.272,s*.148,1.298,.249,.014,ivory);
    thread(mantle,s*.148,1.298,.22,s*.242,1.337,.164,.009,light);
  }
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,l=i%2?.059:.097;
    thread(mantle,.024*Math.sin(a),1.252+.024*Math.cos(a),.277,
      l*Math.sin(a),1.252+l*Math.cos(a),.274,i%2?.006:.01,light);
  }
  bead(mantle,0,1.252,.272,.043,.043,.012,gold);
  bead(mantle,0,1.252,.286,.027,.027,.01,pearl);

  // A folding fan of flight feathers. The shoulder drives the leading
  // edge. Individually hinged blades follow with different wind loads.
  const fans=[];
  for(const s of [-1,1]){
    const hinge=joint('fan',mantle,.258*s,1.325,.161);
    const feathers=[];
    for(let j=0;j<5;j++){
      const ax=(.256-j*.024)*s,ay=1.339-j*.026,az=.18+j*.029;
      const quill=joint('quill',hinge,ax,ay,az);
      const mid=joint('quill tip',quill,ax+.057*s,ay-.336,az+.113);
      feathers.push({quill,mid});
      for(let t=0;t<=7;t++){
        const u=t/7,width=.009+.053*Math.sin(Math.PI*u)**.72;
        const len=.56+.049*(4-j);
        const x=ax+s*(.053+.017*(2-j))*u*2,y=ay-u*len,z=az+.141*u+.12*u*u;
        const blend=Math.max(0,Math.min(1,(u-.26)*2.18));
        for(let k=-2;k<=2;k++){
          const ink=t===7?pearl:t===6?light:Math.abs(k)===2?gold:
            k===0?(j%2?ivory:ochre):j%2?wine:red;
          const id=point(quill,x+k*width*.5,y,z+width*(.88-.44*Math.abs(k)),ink,mid,blend);
          if(k>-2&&t)join(id-1,id,id-5,id-6);
        }
      }
    }
    fans.push({hinge,feathers});
    for(let j=0;j<3;j++){
      const x=(.092+j*.046)*s,y=1.124+j*.047;
      thread(mantle,x,y,.287-j*.024,x+.041*s,y-.079,.295-j*.021,.009,light);
    }
  }

  const tails=[];
  for(let i=0;i<2;i++){
    const chain=[];
    for(let j=0;j<=6;j++){
      const x=-.105-j*(i?.037:.016),y=1.492-j*(i?.13:.177),z=.169+.083*j;
      const b=joint('silk',j?chain[j-1]:chest,x,y,z);
      b.flex=0;b.velocity=0;chain.push(b);
      const width=i?.052:.073;
      for(let k=0;k<4;k++){
        const u=[-1,-.82,.82,1][k];
        const id=point(b,x+width*u,y+(j===6?.04*u:0),z+.026*Math.sin(j*1.3+k),
          k===0||k===3?light:j===5?red:i?ivory:sun);
        if(j&&k)join(id-1,id,id-4,id-5);
      }
    }
    tails.push(chain);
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
  const spark=new T.Mesh(new T.IcosahedronGeometry(.096,1),new T.MeshBasicMaterial({color:0xffffff}));
  limbs[1].hand.add(spark);spark.position.set(0,-.157,-.038);spark.visible=false;
  scene.add(mesh);
  let phase=0,run=0,flight=0,power=0,lastColor,lastVy=0,land=0,swim=0,release=0,held=false;
  let sway=0,turn=0,lastYaw,silkPhase=0,quillPhase=0,crosswind=0,billow=0;
  const art=new Set(['aurora','spring','lanterns','reef','vine','fault','slip','vent','swarm','bridge']);
  let heldFor=0,followThrough=1;
  const palms=new Set(['gather','hole','lift','crush','bloom','giant','rain','ice']);
  const blades=new Set(['slash','dash','shear','lance']);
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
    step(dt,time,p,casting,color,id='',world,strata,field,weather=0){
      support=strata;playerY=p.y;
      const speed=Math.hypot(p.vx||0,p.vz||0);
      const cos=Math.cos(p.yaw),sin=Math.sin(p.yaw);
      if(Math.hypot((previousX??p.x)-p.x,(previousZ??p.z)-p.z)>8){
        for(const l of limbs)l.planted=false;
        for(const chain of tails)for(const b of chain)b.flex=b.velocity=0;
        crosswind=billow=damp.value=0;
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
      billow+=((.24*storm+lift)*dry-billow)*blend;
      // Accumulate phase rather than rescaling elapsed time on takeoff.
      // Otherwise a small speed change late in a flight jumps many cycles.
      silkPhase=(silkPhase+h*(3.2+2.1*flight+1.6*billow))%(2*Math.PI);
      quillPhase=(quillPhase+h*(4.1+2.8*rush+2*billow))%(2*Math.PI);
      mesh.position.set(p.x,p.y,p.z);mesh.rotation.y=-p.yaw;
      hips.position.y=.894+.007*breath+.036*run*Math.sin(phase)**2+.029*flight*breath-.19*land+.08*swim-.093*skate;
      hips.rotation.set(-.11*run-flight*(.29+.6*rush)-.22*land-.68*swim-.24*skate,.072*run*step+facing,.035*run*step+.24*sway);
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
      head.rotation.set(.069*run+flight*(.23+.46*rush)-.057*power+.5*swim+.39*(p.pitch||0)+.13*land,.168*power-.36*sway,.021*breath);
      for(let i=0;i<2;i++){
        const l=limbs[i],s=l.s,gait=s*run*step,up=Math.max(0,s*Math.cos(phase))*run;
        const swing=.093*Math.sin(3.1*time+s);
        const drift=Math.sin(time*5.2+s*1.57);
        crests[i].rotation.z=s*(.062*breath-.22*flight-.26*power)+.39*sway;
        earrings[i].rotation.set(-.42*flight-.3*run+.11*drift,0,s*.13+.44*sway);
        const bank=fans[i];
        bank.hinge.rotation.set(-.12-.31*flight-.17*swim,.14*s*sway,s*(.045+1.36*fan+.14*jump));
        for(let j=0;j<bank.feathers.length;j++){
          const f=bank.feathers[j],flutter=Math.sin(quillPhase-j*.73+s)*(dry+.43*billow)+.53*s*crosswind;
          f.quill.rotation.z=s*((2-j)*(.047+.2*fan)+.027*flutter);
          f.mid.rotation.set(-.031-.17*fan+.094*flutter,.09*s*flutter,s*(.043*flutter-.088*fan));
        }
        const knee=jump*(.57+.32*s);
        l.thigh.rotation.set(.55*gait+.24*up+knee+swim*(.23*drift-.35)-flight*(.27+.18*s+swing),0,.05*s*flight);
        l.shin.rotation.set(-.04-1.86*knee-.79*up-.29*swim-flight*(.4-.15*s+swing),0,0);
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
        l.upper.rotation.set(-.46*gait+.5*swing+(power*1.24+release*1.02)*aim+.41*slash+swim*(1.41+1.24*drift)+flight*(.15+.26*s),
          -.29*s*power,s*(.1+.13*power+.65*slash+.39*swim+.33*land+.73*skate+.91*flight*(1-aim*power)));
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
        for(let j=0;j<4;j++){
          const curl=.33*(1-power)+.21*slash+power*(cup?.38:fault?.55:thread&&j>0?.61:0);
          l.fingers[j].rotation.z=-s*(curl+.11*(j-1.5)*power);
          l.tips[j].rotation.z=-s*(curl*1.32-.17*gather);
        }
        for(let j=0;j<tails[i].length;j++){
          const k=silkPhase-j*.87+i,root=j===0;
          // Propagate a turn down the ribbon with damped rotational
          // springs. Local differences keep the chain from winding up.
          const b=tails[i][j],parent=root?sway*.76+.62*crosswind:tails[i][j-1].flex;
          b.velocity+=(parent-b.flex)*h*141;
          b.velocity*=Math.exp(-h*14);
          b.flex=clamp(b.flex+h*b.velocity,-.87,.87);
          b.rotation.set((root?-.2-.35*run-.56*flight-.3*billow:0)+.127*dry*Math.sin(k),
            .09*dry*Math.cos(k),(root?-.23+b.flex:b.flex-parent)+.077*dry*Math.cos(k));
        }
      }
      mantle.rotation.set(-.034-.16*run-.28*flight-.32*swim-.23*land-.09*billow,.24*sway,.36*sway+.075*crosswind);
      pleat.rotation.set(-.026-.146*run-.21*flight+.058*Math.cos(phase*2)*run-.14*billow,.038*step*run,.044*breath+.12*crosswind);
      hem.rotation.set(-.08-.16*run-.18*flight+.105*dry*Math.sin(silkPhase+run*Math.sin(phase))-.24*billow,
        .087*Math.sin(time*2.9)+.41*sway,.06*breath+.47*sway+.17*crosswind);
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
