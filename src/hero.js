// Original articulated traveller. One indexed mesh shares a skeleton with
// the layered mantle, individual fingers and a pair of silk scarf tails.
export function createHero(T,scene){
  const bones=[],pos=[],colors=[],index=[],ids=[],weights=[];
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
        point(b,x+w*Math.sin(a),y,z+d*Math.cos(a),color);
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
  const gold=0xe9b05b,light=0xffd988,leather=0x552c24,tan=0x94533b;
  const night=0x112a37,blue=0x20516a,jade=0x237c80,ice=0x68cbb7;
  const ochre=0xff6034,sun=0xffcb55,red=0xa01b24;
  const poppy=0xf03527,wine=0x952139,ivory=0xffefc7;
  const hips=joint('hips',null,0,.91,0);
  const chest=joint('shoulders',hips,0,1.04,0);
  const head=joint('hood',chest,0,1.49,0);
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
    [1.819,.104,.121,0x389390,0,.046],[1.861,.027,.041,ice,0,.095]],16);
  bead(head,0,1.61,-.116,.143,.166,.093,gold,14);
  bead(head,0,1.605,-.134,.131,.152,.097,0x192029,14);
  for(const s of [-1,1]){
    bead(head,.052*s,1.627,-.226,.031,.009,.008,light);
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
  bead(head,0,1.696,.217,.036,.066,.023,ivory,6);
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
    const upper=joint('sleeve',chest,u,1.374,0);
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
    const fingers=[];
    for(let i=0;i<4;i++){
      const z=-.065+i*.024;
      const b=joint('finger',hand,w,.793,z);
      bead(b,w,.757,z,.017,.048-Math.abs(i-1)*.006,.012,tan,5);
      fingers.push(b);
    }
    limbs.push({s,thigh,shin,foot,upper,lower,hand,fingers});
  }

  // The mantle has two joints below the shoulders. Blend through each
  // fold so that the golden stitching bends with the teal cloth.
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
  const n=27;
  const cloak=[wine,ochre,poppy,poppy,red,wine,red,poppy,light,red,ivory];
  for(let j=0;j<rows.length;j++){
    const [y,w,d,z,color,b,b2,t]=rows[j];
    for(let k=0;k<=n;k++){
      const a=(k/n-.5)*3.21;
      const fold=.018*Math.cos(a*14)*(.2+.8*j/rows.length);
      const dy=(Math.abs(a)**2*.078+.055*Math.cos(a*8))*(j/rows.length)**2;
      const id=point(b,w*Math.sin(a),y+dy,z+(d+fold)*Math.cos(a),
        k===0||k===n?light:cloak[j],b2,t);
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
  bead(mantle,0,1.252,.286,.027,.027,.01,ice);

  const tails=[];
  for(let i=0;i<2;i++){
    const chain=[];
    for(let j=0;j<=6;j++){
      const x=-.105-j*(i?.037:.016),y=1.492-j*(i?.13:.177),z=.169+.083*j;
      const b=joint('silk',j?chain[j-1]:chest,x,y,z);
      chain.push(b);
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
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.82,side:T.DoubleSide});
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
  let sway=0,turn=0,lastYaw;
  const palms=new Set(['gather','hole','lift','crush','bloom','giant','rain','ice']);
  const blades=new Set(['slash','dash','shear','lance']);
  return {
    mesh,
    step(dt,time,p,casting,color,id='',world){
      const speed=Math.hypot(p.vx||0,p.vz||0);
      const blend=1-Math.exp(-dt*10);
      swim+=((p.swimming?1:0)-swim)*blend;
      if(held&&!casting)release=1;
      held=casting;release*=Math.exp(-dt*6);
      const two=palms.has(id),slash=blades.has(id)?power:0;
      if(lastVy< -3&&p.vy===0&&!p.flying)land=Math.min(1,-lastVy*.074);
      lastVy=p.vy;land*=Math.exp(-dt*8);
      const delta=(lastYaw??p.yaw)-p.yaw;lastYaw=p.yaw;
      const goal=Math.min(.85,Math.max(-.85,Math.sin(delta)*4-((p.vx||0)*Math.cos(p.yaw)+(p.vz||0)*Math.sin(p.yaw))*.044));
      turn+=(goal-sway)*dt*80;turn*=Math.exp(-dt*9);sway+=turn*dt;
      flight+=((p.flying?1:0)-flight)*blend;
      power+=((casting?1:0)-power)*(1-Math.exp(-dt*17));
      run+=(Math.min(1,speed*.26)*(1-flight)*(1-swim)-run)*blend;
      phase+=dt*Math.max(3,Math.min(14,speed*2.03));
      const step=Math.sin(phase),breath=Math.sin(2.1*time),rush=Math.min(1,speed*.034);
      mesh.position.set(p.x,p.y,p.z);mesh.rotation.y=-p.yaw;
      hips.position.y=.91+.007*breath+.038*run*step*step+.029*flight*breath-.19*land+.16*swim;
      hips.rotation.set(-.11*run-flight*(.29+.6*rush)-.22*land-.68*swim,.072*run*step,.035*run*step+.24*sway);
      chest.rotation.set(.028*breath-.082*power-.24*release,-.137*run*step-(two?.05:.28)*power-.56*slash+.48*release,.11*sway);
      head.rotation.set(.069*run+flight*(.23+.46*rush)-.057*power+.5*swim+.39*(p.pitch||0)+.13*land,.168*power-.36*sway,.021*breath);
      for(let i=0;i<2;i++){
        const l=limbs[i],s=l.s,gait=s*run*step,up=Math.max(0,s*Math.cos(phase))*run;
        const swing=.093*Math.sin(3.1*time+s);
        const drift=Math.sin(time*5.2+s*1.57);
        crests[i].rotation.z=s*(.062*breath-.22*flight-.26*power)+.39*sway;
        const rise=world&&!p.flying&&!p.swimming?Math.min(.16,Math.max(0,world.height(p.x+s*.14*Math.cos(p.yaw),p.z+s*.14*Math.sin(p.yaw))-p.y)):0;
        const knee=.66*land+rise*3.6;
        l.thigh.rotation.set(.55*gait+.24*up+knee+swim*(.23*drift-.35)-flight*(.27+.18*s+swing),0,.05*s*flight);
        l.shin.rotation.x=-.04-1.86*knee-.79*up-.29*swim-flight*(.4-.15*s+swing);
        l.foot.rotation.x=.19*up-.036*run-.43*flight+.8*knee;
        const aim=s>0||two?1:.4;
        l.upper.rotation.set(-.46*gait+.5*swing+(power*1.24+release*1.02)*aim+.41*slash+swim*(1.41+1.24*drift)+flight*(.15+.26*s),
          -.29*s*power,s*(.1+.13*power+.65*slash+.39*swim+.33*land+.91*flight*(1-aim*power)));
        l.lower.rotation.set(.19+.39*run+power*aim*.38+.14*flight,-s*(.15+.43*power),0);
        l.hand.rotation.set(.14*power,s*.25*power,.08*breath);
        for(let j=0;j<4;j++)l.fingers[j].rotation.z=s*(.27*(1-power)+.14*(j-1.5)*power);
        for(let j=0;j<tails[i].length;j++){
          const k=time*(3.2+flight*2.1)-j*.87+i,root=j===0;
          tails[i][j].rotation.set((root?-.2-.35*run-.56*flight:0)+.127*Math.sin(k),
            .09*Math.cos(.67*k),(root?-.23+sway*.87:0)+.077*Math.cos(k));
        }
      }
      mantle.rotation.set(-.034-.16*run-.28*flight-.32*swim-.23*land,.24*sway,.36*sway);
      pleat.rotation.set(-.026-.146*run-.21*flight+.058*Math.cos(phase*2)*run,.038*step*run,.044*breath);
      hem.rotation.set(-.08-.16*run-.18*flight+.105*Math.sin(time*3.7+run*phase),.087*Math.sin(time*2.9)+.41*sway,.06*breath+.47*sway);
      spark.visible=power>.05;
      if(spark.visible){
        if(color!==lastColor){spark.material.color.set(color||'#ffcb55');lastColor=color;}
        spark.scale.setScalar(power*(1+.14*Math.sin(time*11)));
      }
    },
    dispose(){
      scene.remove(mesh);skeleton.dispose();geometry.dispose();material.dispose();
      spark.geometry.dispose();spark.material.dispose();
    },
  };
}
