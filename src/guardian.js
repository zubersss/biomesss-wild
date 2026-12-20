import {attribute,uniform} from 'three/tsl';
// A single rig is resident only after the player summons it. All carved
// faces, feathers and fins share one skin. The spell and its target use
// two additional unlit meshes that only draw during an attack.
const TAU=Math.PI*2;
const designs={
  prairie:{name:'Ashwing',color:'#eca55e',ink:[0x36262b,0x743a2c,0xb85532,0xd59855,0xe9d6a8,0xe88d43]},
  dunes:{name:'The Gilded Coil',color:'#e5bd73',ink:[0x212b34,0x38565c,0x537a78,0xc49052,0xe7d29e,0x87beb3]},
  snow:{name:'Rime Sail',color:'#a6d5e6',ink:[0x253449,0x4d6583,0x809eb6,0xaecbd1,0xe6ece7,0x9bc6d8]},
  jungle:{name:'Orchid Regent',color:'#e5a1a6',ink:[0x272637,0x365655,0x914f6d,0xd78585,0xe5c59d,0x88b9a0]},
};

function carve(T,biome,design){
  const joints=[],glow=[],vertices=[],colors=[],skin=[],weight=[],indices=[],color=new T.Color();
  function bone(parent,x,y,z,kind,side=0,order=0){
    const b=new T.Bone();b.name=kind;b.side=side;b.order=order;b.idInSkin=joints.length;
    b.anchor=new T.Vector3(x,y,z);b.position.copy(b.anchor);
    if(parent){b.position.sub(parent.anchor);parent.add(b);}
    joints.push(b);return b;
  }
  const root=bone(null,0,0,0,'body');
  function vertex(b,x,y,z,ink){
    color.setHex(design.ink[ink]);colors.push(color.r,color.g,color.b);
    // Blend the quill root into its parent. The outer vane flexes
    // independently while the part attached to the wing stays sewn on.
    const mix=b.name==='primary'?Math.min(1,b.anchor.distanceTo({x,y,z})*.62):1;
    vertices.push(x,y,z);skin.push(b.idInSkin,b.parent?.idInSkin||0,0,0);weight.push(mix,1-mix,0,0);
    glow.push(ink===5?1:ink===4?.16:0);
    return vertices.length/3-1;
  }
  function tri(a,b,c){indices.push(a,b,c);}
  function quad(a,b,c,d){tri(a,b,c);tri(a,c,d);}
  function gem(b,x,y,z,w,h,d,ink,n=7){
    const start=vertices.length/3;
    for(let j=0;j<4;j++){
      const v=[-1,-.32,.43,1][j],r=[.28,1,.88,.33][j];
      for(let i=0;i<n;i++){
        const a=TAU*i/n+.13*j;
        vertex(b,x+w*r*Math.sin(a),y+h*v,z+d*r*Math.cos(a),ink);
        const k=start+j*n+i,l=start+j*n+(i+1)%n;
        if(j)quad(k-n,l-n,l,k);
      }
    }
    for(let i=1;i<n-1;i++){
      tri(start,start+i+1,start+i);
      const t=start+n*3;tri(t,t+i,t+i+1);
    }
  }
  // A ridged, asymmetrically tapered blade. Root and tip can be out of
  // plane to pick up different highlights as the joints turn.
  function blade(b,x,y,z,u,v,w,width,ink,curl=0){
    const dx=u-x,dy=v-y,len=Math.hypot(dx,dy)||1;
    const px=-dy*width/len,py=dx*width/len;
    const a=vertex(b,x,y,z,ink),tip=vertex(b,u,v,w,ink);
    const mx=x+dx*.39+px*curl,my=y+dy*.39+py*curl,mz=z+(w-z)*.39;
    const left=vertex(b,mx+px,my+py,mz,ink),right=vertex(b,mx-px,my-py,mz,ink);
    const ridge=vertex(b,mx,my,mz+width*.5,ink),back=vertex(b,mx,my,mz-width*.4,ink);
    tri(a,right,ridge);tri(a,ridge,left);tri(tip,left,ridge);tri(tip,ridge,right);
    tri(a,back,right);tri(a,left,back);tri(tip,back,left);tri(tip,right,back);
  }
  function ring(b,x,y,z,r,width,ink,n=18){
    const start=vertices.length/3;
    for(let i=0;i<n;i++){
      const a=TAU*i/n;
      for(let j=0;j<3;j++){
        const rr=r+(j-1)*width;
        vertex(b,x+rr*Math.sin(a),y+rr*Math.cos(a),z+(j===1?width:0),ink);
      }
    }
    for(let i=0;i<n;i++){
      const k=start+3*i,l=start+3*((i+1)%n);
      quad(k,l,l+1,k+1);quad(k+1,l+1,l+2,k+2);
    }
  }
  function eye(b,x,y,z,w,ink=5){
    blade(b,x,y-w*1.36,z,x,y+w*1.36,z,w,0);
    blade(b,x,y-w,z+w*.2,x,y+w,z+w*.2,w*.75,ink);
    blade(b,x,y-w*.71,z+w*.52,x,y+w*.71,z+w*.52,w*.23,4);
  }

  if(biome==='prairie'){
    // Ashwing's broken pinions form a long, flame-coloured fan.
    gem(root,0,.01,0,1.22,1.69,.91,0,10);
    const head=bone(root,0,.48,.51,'head');
    gem(head,0,1.12,.72,.76,.88,.75,1,9);
    blade(head,0,1.31,1.31,0,.46,2.18,.46,3);
    blade(head,0,1.38,1.39,0,.59,2.21,.17,4);
    for(let i=-2;i<=2;i++)blade(head,i*.13,1.56,.63,i*.36,3.04-.3*Math.abs(i),.1,.22,i%2?2:3);
    for(const s of [-1,1]){
      eye(head,.305*s,1.13,1.526,.139);
      blade(head,.12*s,1.29,1.53,.68*s,1.51,1.16,.13,4);
      blade(head,.05*s,1.49,1.41,1.32*s,2.03,.39,.26,0);
      for(let i=0;i<4;i++)blade(root,s*(.78-i*.06),.84-i*.32,.54,
        .04*s,.12-i*.42,1.02,.32,[3,2,1,2][i]);
      const wing=bone(root,s*.81,.52,0,'wing',s);
      gem(wing,s*1.65,.91,.04,1.11,.64,.58,1);
      blade(wing,.55*s,.45,.12,3.72*s,2.06,-.13,.71,0);
      for(let i=0;i<6;i++){
        const x=1.23+i*.4;
        blade(wing,s*x,1.2+i*.11,.09,s*(x+.27),-1.9+i*.036,-.85,.45,i%2?2:1,s*.22);
        blade(wing,s*(x-.23),1.15+i*.13,.42,s*(x+.36),-.52+i*.17,.16,.39,i%2?3:2);
      }
      const pinion=bone(wing,3.42*s,1.65,-.16,'pinion',s);
      for(let i=0;i<10;i++){
        const a=i*.179-.59,reach=3.76+i*.12;
        const x=(3.31+reach*Math.cos(a))*s,y=1.29+reach*Math.sin(a);
        const feather=bone(pinion,3.1*s,1.42,-.28,'primary',s,i);
        blade(feather,3.1*s,1.42,-.28,x,y,-.71-i*.07,.65,i%2?1:2,-s*.51);
        blade(feather,3.18*s,1.56,.01,x,y,-.62-i*.07,.29,i%3?3:4,-s*.74);
        blade(feather,x*.86+s*.51,y*.86+.21,-.51-i*.07,x+s*.21,y+.019,-.62-i*.07,.12,5);
      }
      gem(pinion,3.36*s,1.43,.25,.63,.5,.36,3);
      for(let i=0;i<3;i++){
        const x=s*(.54+i*.23);
        const ankle=bone(root,x,-1,-.03,'talon',s,i);
        blade(ankle,x,-1,-.03,x+.18*s,-1.86,-.08,.19,3);
        blade(ankle,x+.16*s,-1.72,-.08,x+.23*s,-2.18,.47,.12,4);
      }
    }
    for(let i=-2;i<=2;i++){
      const tail=bone(root,i*.31,-.79,-.5,'ribbon',i,i+2);
      blade(tail,i*.31,-.79,-.5,i*1.36,-4.8+Math.abs(i)*.65,-3.5,.61,i%2?3:2,i*.24);
      blade(tail,i*.31,-.82,-.31,i*1.21,-4.22+Math.abs(i)*.67,-3.1,.26,4);
    }
    eye(root,0,-.46,1.1,.28);
  }else if(biome==='dunes'){
    // A chain of articulated obsidian segments curls beneath a sun wheel.
    const halo=bone(root,0,1.2,-.9,'wheel');
    ring(halo,0,1.2,-.9,3.42,.162,3,28);
    ring(halo,0,1.2,-.89,3.11,.048,4,28);
    for(let i=0;i<20;i++){
      const a=i*TAU/20,l=i%2?4.21:4.91;
      blade(halo,Math.cos(a)*3.17,1.2+Math.sin(a)*3.17,-.89,
        l*Math.cos(a),1.2+l*Math.sin(a),-.91,.251,i%2?2:3,.38);
    }
    const head=bone(root,0,.41,.43,'head');
    gem(head,0,1,.5,1.49,1.23,1.11,0,10);
    gem(head,0,.53,1.27,1.05,.55,1.01,1,8);
    blade(head,0,1.57,1.48,0,.42,2.52,.45,3);
    eye(head,0,1.67,1.57,.26);
    for(const s of [-1,1]){
      blade(head,.61*s,1.19,1.67,1.33*s,1.41,1.12,.18,5);
      blade(head,.31*s,1.44,1.68,2.07*s,2.73,.45,.42,3);
      blade(head,.55*s,.45,2.07,.46*s,-.44,2.26,.145,4);
      for(let j=0;j<6;j++){
        const h=1.77-j*.36;
        blade(head,s*.89,h,.62,s*(2.69-j*.144),h+.33-j*.19,.37,.39,j%2?3:2);
      }
    }
    const jaw=bone(head,0,.36,1.11,'jaw');
    gem(jaw,0,.079,1.48,.98,.31,.85,2,9);
    for(const s of [-1,1]){
      const hood=bone(head,s*1.03,1.04,.47,'hood',s);
      for(let i=0;i<6;i++){
        const y=1.77-i*.37;
        blade(hood,s*1.18,y,.43,s*(3.52-i*.16),y+.8-i*.4,-.24,.49,i%2?0:2);
        blade(hood,s*1.26,y,.53,s*(3.48-i*.16),y+.8-i*.4,-.17,.112,3);
      }
      let chain=jaw;
      for(let j=0;j<5;j++){
        const x=s*(.59+.37*j),y=.14-.17*j-.043*j*j,z=1.97-.18*j;
        chain=bone(chain,x,y,z,'whisker',s,j);
        blade(chain,x,y,z,x+.37*s,y-.213-.086*j,z-.18,.095,3);
        if(j===4)gem(chain,x+.37*s,y-.56,z-.18,.17,.37,.194,5,6);
      }
    }
    let parent=root;
    for(let i=0;i<10;i++){
      const x=Math.sin(i*.6)*(.4+i*.087),y=-i*.64,z=-i*.37,r=1-i*.071;
      parent=bone(parent,x,y,z,'coil',1,i);
      gem(parent,x,y,z,r,.64,r*.77,i%2?1:0,7);
      blade(parent,x,y+.46,z+.76*r,x,y-.52,z+.73*r,.55*r,3);
      for(const s of [-1,1]){
        blade(parent,x+s*.36*r,y+.11,z,x+s*r*1.78,y-.84,z-.54,.26*r,2);
        blade(parent,x+s*.44*r,y+.19,z+r*.65,x+s*r*1.36,y-.63,z-.14,.095*r,5);
      }
    }
  }else if(biome==='snow'){
    // A broad glacial manta with knife-edged wings and a spine of ice.
    gem(root,0,.31,0,2.51,1.07,2.03,1,11);
    gem(root,0,-.34,.92,1.81,.76,1.51,3,10);
    for(let i=-3;i<=3;i++){
      const h=3.43-.4*Math.abs(i);
      blade(root,i*.53,.41,-.22,i*.76,h,-.99,.57,2);
      blade(root,i*.53,.43,.22,i*.76,h,-.99,.31,4);
    }
    eye(root,0,.05,2.34,.52);
    for(const s of [-1,1]){
      const wing=bone(root,s*1.71,.25,-.2,'wing',s);
      blade(wing,s*1.07,.26,.08,s*8.35,1.22,-1.31,1.34,1);
      for(let i=0;i<10;i++){
        const x=1.74+.597*i,y=.52+i*.062;
        const bladeJoint=bone(wing,s*x,y,.15,'primary',s,i);
        blade(bladeJoint,s*x,y,.15,s*(x+.83),y-2.74+.207*i,-1.92,.53,i%2?2:3);
        blade(bladeJoint,s*(x-.15),y-.2,.37,s*(x+1),y+.23,.21,.21,i%2?3:4);
        const spike=bone(bladeJoint,s*(x+.6),y-1.59+.115*i,-.94,'icicle',s,i);
        blade(spike,s*(x+.59),y-1.34+.113*i,-.87,s*(x+1.31),y-3.1+.23*i,-2.53,.246,3);
        blade(spike,s*(x+.66),y-1.39+.116*i,-.75,s*(x+1.29),y-3.07+.23*i,-2.37,.081,5);
      }
      const horn=bone(root,s*.87,.21,1.48,'pinion',s);
      blade(horn,s*.74,.16,1.41,s*2.94,.8,2.74,.34,4);
      blade(horn,s*2.61,.74,2.57,s*3.69,2.15,2.84,.24,3);
      blade(horn,s*1.08,-.37,1.89,s*1.41,-1.84,2.87,.36,2);
      blade(horn,s*.61,.47,1.99,s*1.56,.91,1.64,.118,5);
      const fin=bone(root,s*.58,-.33,-.53,'ribbon',s);
      blade(fin,s*.57,-.44,-.43,s*1.2,-1.93,-6.92,.52,2);
      const fluke=bone(fin,.96*s,-1.65,-6.22,'fluke',s);
      blade(fluke,s*.9,-1.63,-6.12,s*2.68,-1.41,-8.09,.6,4);
      for(let j=0;j<4;j++){
        blade(fluke,s*.94,-1.63,-6.12,s*(2+j*.73),-1.4+j*.42,-7.98-j*.13,.28,2+j%2);
      }
    }
  }else{
    // An orchid moth. Painted eyespots ride the same articulated panels
    // as the outer wing veins, so their parallax survives a folded pose.
    gem(root,0,-.32,0,.94,2.26,.73,0);
    gem(root,0,1.14,.42,1.06,.94,.73,1);
    for(let i=0;i<5;i++)eye(root,0,.33-.48*i,.7-.03*i,.28-.033*i,i%2?3:5);
    for(const s of [-1,1]){
      eye(root,.51*s,1.26,1.13,.27);
      const feeler=bone(root,s*.5,1.66,.37,'feeler',s);
      blade(feeler,s*.5,1.66,.37,s*1.81,3.62,.41,.14,3,-s*.8);
      gem(feeler,s*1.78,3.56,.41,.22,.3,.24,4);
      for(let i=0;i<7;i++){
        const x=.61+.164*i,y=1.87+i*.235;
        blade(feeler,s*x,y,.4,s*(x+.84),y+.38,.47,.092,i%2?4:3);
      }
      for(let j=0;j<2;j++){
        const wing=bone(root,.63*s,.51-j*1.04,0,j?'low':'moth',s);
        const cy=j?-1.76:2.28,sign=j?-1:1;
        for(let i=-3;i<=3;i++){
          const a=.53+i*.227,l=(j?5.56:7.15)-i*i*.137;
          const x=s*(.47+Math.cos(a)*l),y=sign*(.3+Math.sin(a)*l);
          blade(wing,s*.39,sign*.43,-.36,x,y,-.44,1.01,0);
          blade(wing,s*.51,sign*.34,-.24,x*.96,y*.96,-.23,.79,i%2?2:1);
          blade(wing,s*.73,sign*.33,.01,x*.89,y*.89,.04,.121,3);
          gem(wing,x*.91,y*.91,-.065,.14,.14,.11,4,5);
        }
        const x=s*(j?3.31:4.42);
        gem(wing,x,cy,.15,1.02,.95,.21,0);
        ring(wing,x,cy,.39,.82,.088,3,14);
        eye(wing,x,cy,.49,.51);
      }
      for(let i=0;i<3;i++){
        const tail=bone(root,s*(.56+i*.63),-.71,-.78,'ribbon',s,i);
        blade(tail,s*(.56+i*.61),-.75,-.72,s*(.88+i*.94),-5.11+i*.32,-1.6,.28,3-i%2);
        const x=s*(.87+i*.94),y=-4.99+i*.32;
        const brush=bone(tail,x,y,-1.54,'tassel',s,i);
        for(let j=-1;j<=1;j++)blade(brush,x,y,-1.54,x+j*.57,y-1.77+.28*Math.abs(j),-1.88,.22,j?3:5);
        ring(brush,x,y-.74,-1.58,.31,.045,4,10);
      }
    }
  }
  // Paired articulated display plumes unfold as an attack charges.
  const crest=joints.find(b=>b.name==='head')||root;
  const [height,span,drop]=({prairie:[1.33,.8,1.9],dunes:[.91,1.55,.52],jungle:[.63,1.04,2.46],snow:[1.13,1.8,1.19]})[biome];
  for(const s of [-1,1]){
    let parent=crest;
    for(let j=0;j<3;j++){
      const x=s*(.38+span*j*.48),y=height-drop*j*j*.10,z=1.05-j*.13;
      const u=x+s*.48*span,v=height-drop*(j+1)**2*.10;
      parent=bone(parent,x,y,z,'plume',s,j);
      blade(parent,x,y,z,u,v,z-.13,.16,2);
      blade(parent,x,y,z+.055,u,v,z-.078,.062,4);
      gem(parent,u,v,z-.13,.086,j===2?.32:.114,.105,j===2?5:3,5);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(skin,4));
  geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weight,4));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  geometry.setAttribute('radiance',new T.Float32BufferAttribute(glow,1));
  const material=new T.MeshStandardNodeMaterial({vertexColors:true,
    roughness:biome==='snow'?.39:biome==='dunes'?.54:.72,
    metalness:biome==='dunes'?.19:.02,side:T.DoubleSide});
  const pulse=uniform(0),flicker=uniform(0),tint=uniform(new T.Color(design.color));
  material.emissiveNode=tint.mul(attribute('radiance','float').mul(pulse).add(flicker));
  const mesh=new T.SkinnedMesh(geometry,material);
  mesh.name=design.name;mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.add(root);mesh.bind(new T.Skeleton(joints));
  mesh.boundingSphere=new T.Sphere(new T.Vector3(),12);
  function pose(time,charge,recoil,flash,bank=0){
    const cycle=time*(biome==='snow'?1.72:biome==='jungle'?4.42:3.27);
    const beat=Math.sin(cycle);
    // Keep the telegraph on the inlaid markings. A hit briefly lights
    // the whole body, then fur, feathers and ice return to scene lighting.
    pulse.value=.134+.049*Math.cos(time*2)+.83*charge+.28*recoil;
    flicker.value=.18*flash;
    root.rotation.set(.106+.078*beat+.17*recoil+.18*flash,.045*Math.sin(time*1.2),.047*Math.sin(time*1.5)+bank);
    for(let i=1;i<joints.length;i++){
      const b=joints[i],s=b.side,k=b.order;
      switch(b.name){
        case 'head':b.rotation.set(-.14*charge+.36*recoil+.066*beat,(1-charge)*.18*Math.sin(time*1.65),-.18*recoil);break;
        case 'plume':b.rotation.set(.08*Math.sin(time*3.4-k),s*.12*beat,s*(.15*Math.sin(time*3-k)+.26*charge-.25*recoil));break;
        case 'wing':b.rotation.set(.13*Math.sin(cycle+.8),s*(.077*beat+.26*charge),s*(.31*beat+.27*charge-.35*recoil));break;
        case 'primary':b.rotation.set(.21*Math.sin(cycle-.42-k*.21),s*.12*Math.sin(cycle*.78-.17*k),s*(.08*Math.sin(cycle-.28*k)+.049*(k-4)*charge));break;
        case 'talon':b.rotation.x=-.42+.14*Math.cos(cycle+k*.34)+.64*recoil;break;
        case 'jaw':b.rotation.x=.12+.34*charge+.14*recoil+.058*beat;break;
        case 'hood':b.rotation.y=s*(.36+.22*beat-.56*charge);break;
        case 'whisker':b.rotation.z=s*(.22*Math.sin(time*2.5-.74*k)+charge*.16);break;
        case 'icicle':b.rotation.x=.33*Math.sin(cycle-k*.38)+.4*charge;break;
        case 'fluke':b.rotation.x=.38*Math.cos(cycle-.43);b.rotation.z=s*.27*beat;break;
        case 'feeler':b.rotation.z=s*(.21*Math.sin(time*2.1)+.26*charge);break;
        case 'tassel':b.rotation.set(.35*Math.sin(time*2.44-k*.38),s*.33*beat,.27*Math.cos(time*2.33+.42*k));break;
        case 'pinion':b.rotation.z=s*(.23*Math.sin(cycle-.93)+.18*charge);break;
        case 'ribbon':b.rotation.z=.19*Math.sin(time*2.1+.46*k);b.rotation.x=.15*beat;break;
        case 'wheel':b.rotation.z=time*.34+.22*charge;break;
        case 'coil':b.rotation.z=.18*Math.sin(time*2.2-k*.68);b.rotation.x=.12*Math.cos(time*1.8-k*.53);break;
        case 'moth':b.rotation.y=s*(.39+.56*beat+.33*charge);b.rotation.z=s*(.06*beat+.19*charge);break;
        case 'low':b.rotation.y=s*(.31+.48*Math.sin(time*3.27-.59));break;
      }
    }
  }
  return {mesh,pose};
}

// A single ground seal for all attack warnings, generated once.
function warning(T){
  const points=[];
  for(let i=0;i<48;i++){
    const a=TAU*i/48,b=TAU*(i+1)/48;
    for(let j=0;j<2;j++){
      const r=j?.79:1;
      if(j&&i%4===3)continue;
      points.push(r*Math.sin(a),0,r*Math.cos(a),r*Math.sin(b),0,r*Math.cos(b));
    }
    if(i%6===0)points.push(Math.sin(a),0,Math.cos(a),.49*Math.sin(a),0,.49*Math.cos(a));
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  return new T.LineSegments(g,new T.LineBasicMaterial({color:0xff6528,transparent:true,
    opacity:.9,depthWrite:false}));
}

export function createGuardian(T,scene,world){
  const biome=designs[world.biome]?world.biome:'prairie',design=designs[biome];
  const position=new T.Vector3(),origin=new T.Vector3(),target=new T.Vector3();
  const projectile=new T.Vector3(),anchor=new T.Vector3();
  const tint=new T.Color(design.color);
  let model=null,seal,orb,active=false,hp=0,state='idle',clock=0,age=0,flash=0;
  let heading=0,turn=0,power=0,radius=0,flight=0,lean=0;
  function load(){
    if(model)return;
    model=carve(T,biome,design);seal=warning(T);
    // Core and eight orbiting sparks share a single instanced draw.
    orb=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({color:tint}),9);
    const o=new T.Object3D();
    for(let i=1;i<9;i++){
      const a=TAU*(i-1)/8;
      o.position.set(1.24*Math.cos(a),1.24*Math.sin(a),.37*Math.cos(3*a));
      o.scale.set(.098,.28,.098);o.rotation.z=a;o.updateMatrix();
      orb.setMatrixAt(i,o.matrix);
    }
    orb.computeBoundingSphere();
    scene.add(model.mesh,seal,orb);
  }
  function hide(){
    active=false;state='idle';
    if(model)model.mesh.visible=seal.visible=orb.visible=false;
  }
  function summon(p){
    load();hp=100;active=true;state='approach';age=clock=flash=turn=lean=power=0;
    // Turn inwards only when a spawn is too close to the edge of the map.
    const width=world.size||1024,depth=world.depth||1024;
    let x=Math.max(12,Math.min(width-12,p.x+Math.sin(p.yaw)*26));
    let z=Math.max(12,Math.min(depth-12,p.z-Math.cos(p.yaw)*26));
    if(Math.hypot(x-p.x,z-p.z)<17){
      const inward=Math.atan2(width*.5-p.x,depth*.5-p.z);
      x=p.x+26*Math.sin(inward);z=p.z+26*Math.cos(inward);
    }
    heading=Math.atan2(x-p.x,p.z-z);
    anchor.set(x,0,z);
    position.set(x,Math.max(world.height(x,z)+7,p.y+6.3),z);
    model.mesh.position.copy(position);model.mesh.rotation.y=Math.atan2(p.x-x,p.z-z);
    model.mesh.visible=true;seal.visible=orb.visible=false;model.pose(0,0,0,0);
    return true;
  }
  function hit(x,y,z,r,damage){
    if(!active||!(damage>0&&r>=0)||!Number.isFinite(x+y+z+r+damage))return false;
    const dx=x-position.x,dy=y-position.y,dz=z-position.z;
    if(dx*dx+dy*dy+dz*dz>(2.44+r)**2)return false;
    hp=Math.max(0,hp-damage);flash=1;
    if(hp===0)hide();
    return true;
  }
  function recover(){
    state='recover';clock=0;orb.visible=false;seal.visible=false;turn++;
  }
  function step(dt,time,p,guarded,burst){
    if(!active)return;
    dt=Math.min(.1,Math.max(0,dt));clock+=dt;age+=dt;
    flash=Math.max(0,flash-4.8*dt);
    const d=Math.hypot(p.x-position.x,p.z-position.z);
    if(d>175||Math.abs(position.y-p.y)>155){hide();return;}
    const moving=state==='approach'||state==='recover';
    if(moving){
      // Bank across the skyline. Close the distance if the player retreats.
      const drift=Math.sin(age*.84)*5,follow=Math.min(1,dt*1.7);
      if(d>31){
        anchor.x+=(p.x-position.x)/d*dt*9;
        anchor.z+=(p.z-position.z)/d*dt*9;
      }
      position.x+=(anchor.x+drift*Math.cos(heading)-position.x)*follow;
      position.z+=(anchor.z+drift*Math.sin(heading)-position.z)*follow;
      position.x=Math.max(10,Math.min((world.size||1024)-10,position.x));
      position.z=Math.max(10,Math.min((world.depth||1024)-10,position.z));
      const floor=world.height(position.x,position.z);
      const h=Math.max(floor+7,p.y+6.3);
      position.y=Math.max(floor+5.6,position.y+(h+.79*Math.sin(age*1.76)-position.y)*follow);
    }
    if(state==='approach'&&clock>=1.55){
      state='warning';clock=0;
      power=1-hp/100;radius=4.1+power*1.6;
      // One locked target. Steering clear of the seal avoids the attack.
      target.set(p.x,Math.max(p.y+.96,world.height(p.x,p.z)+1.1),p.z);
      seal.position.set(target.x,target.y-.79,target.z);seal.visible=true;
      orb.visible=true;orb.material.color.copy(tint);
      orb.rotation.set(0,model.mesh.rotation.y,0);
      origin.copy(position);origin.y-=.42;
      origin.x+=Math.sin(model.mesh.rotation.y)*2;origin.z+=Math.cos(model.mesh.rotation.y)*2;
      burst?.('guard',origin,origin,2.4,design.color);
    }
    let charge=0,recoil=0;
    if(state==='warning'){
      charge=Math.min(1,clock/(1.31-power*.29));
      seal.scale.setScalar(radius*(1+.064*Math.cos(clock*14)));
      seal.rotation.y=time*1.7;seal.material.opacity=.68+.3*charge;
      orb.rotation.z+=dt*(3+charge*7);
      orb.position.copy(origin);orb.scale.setScalar(.36+charge*1.11);
      if(charge>=1){
        state='shot';clock=0;projectile.copy(origin);
        flight=Math.max(.74,Math.min(1.42,origin.distanceTo(target)/29))-.09*power;
      }
    }else if(state==='shot'){
      const u=Math.min(1,clock/flight);
      // Ease out of the warning pose before folding into recoil.
      charge=Math.max(0,1-u*6);
      recoil=Math.min(1,u*6)*(1-u);
      projectile.lerpVectors(origin,target,u);
      // The projectile follows its visible path all the way into the
      // marked zone. Parry range uses this same position.
      const arc=4*u*(1-u);
      const bend=biome==='dunes'?4.5*Math.sin(TAU*u):biome==='jungle'?3.26:0;
      const rise=biome==='snow'?.67:biome==='dunes'?4:turn%2?5.25:2.75;
      projectile.y+=arc*rise;
      projectile.x+=arc*bend*Math.cos(heading);
      projectile.z+=arc*bend*Math.sin(heading);
      orb.position.copy(projectile);orb.rotation.z+=dt*8;
      orb.scale.setScalar(1.44-u*.46);
      const gap=Math.hypot(projectile.x-p.x,projectile.y-(p.y+1),projectile.z-p.z);
      if(guarded&&gap<3.16){
        state='return';clock=0;seal.visible=false;
        origin.copy(projectile);
        orb.material.color.setHex(0xc3e9e9);
        burst?.('guard',origin,origin,2.6,'#8fffff');
        burst?.('lance',origin,position,1.4,'#bafafa');
      }else if(u===1){
        if(gap<=radius)p.health=Math.max(0,(p.health??100)-Math.round(16+power*7));
        burst?.('explosion',target,target,radius,design.color);
        world.damage(target.x,target.y,target.z,radius,.31);
        recover();
      }
    }else if(state==='return'){
      const u=Math.min(1,clock/.43);
      projectile.lerpVectors(origin,position,u);
      orb.position.copy(projectile);
      if(u===1){
        burst?.('explosion',position,position,4.7,design.color);
        recover();hit(position.x,position.y,position.z,1,24);
      }
    }else if(state==='recover'&&clock>=1.14-power*.31){
      state='approach';clock=0;
    }
    if(!active)return;
    const m=model.mesh;
    m.position.copy(position);
    let bank=0;
    if(moving){
      const delta=Math.atan2(p.x-position.x,p.z-position.z)-m.rotation.y;
      const arc=Math.atan2(Math.sin(delta),Math.cos(delta));
      m.rotation.y+=arc*(1-Math.exp(-dt*8));
      bank=Math.max(-.33,Math.min(.33,arc*.48+.08*Math.cos(age*.84)));
    }
    lean+=(bank-lean)*(1-Math.exp(-dt*6));
    model.pose(age,charge,recoil,flash,lean);
  }
  function dispose(){
    hide();
    if(!model)return;
    orb.dispose();
    for(const object of [model.mesh,orb,seal]){
      scene.remove(object);object.geometry.dispose();object.material.dispose();
    }
    model.mesh.skeleton.dispose();model=null;
  }
  return {name:design.name,position,summon,hide,hit,step,dispose,
    get active(){return active;},get hp(){return hp;},get state(){return state;}};
}
