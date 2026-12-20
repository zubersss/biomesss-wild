import {attribute,normalViewGeometry,positionLocal,sin,vec3} from 'three/tsl';

const tau=Math.PI*2;
function random(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

// One mipmapped spray per grove. Each branch starts at the base of
// its card. Leaves grow alternately along the rachis and side shoots.
function sprayMap(T){
  const pixels=new Uint8Array(256*256*4),rand=random(546);
  for(let i=0;i<pixels.length;i+=4){
    pixels[i]=pixels[i+1]=pixels[i+2]=255;
    if(i%1024<128&&i<32768)pixels[i+3]=255; // neutral swatch for bark
  }
  function leaf(x,y,dx,dy,w,lum,stem=false){
    const length=Math.hypot(dx,dy),c=dx/length,s=dy/length;
    const x0=Math.max(36,Math.floor(Math.min(x,x+dx)-w)),x1=Math.min(255,Math.max(x,x+dx)+w);
    const y0=Math.max(0,Math.floor(Math.min(y,y+dy)-w)),y1=Math.min(255,Math.max(y,y+dy)+w);
    for(let v=y0;v<=y1;v++)for(let u=x0;u<=x1;u++){
      const t=((u-x)*c+(v-y)*s)/length,d=(v-y)*c-(u-x)*s;
      if(t<0||t>1||Math.abs(d)>w*(stem?1-.58*t:4*t*(1-t)))continue;
      const i=(u+256*v)*4;
      const a=Math.min(255,lum+27*t+(Math.abs(d)<.54?22:d>0?-11:9));
      pixels[i]=pixels[i+1]=pixels[i+2]=a;pixels[i+3]=255;
    }
  }
  leaf(146,0,1,237,3,104,true);
  for(let j=0;j<10;j++){
    const sign=j%2?1:-1,dy=44+rand()*22,dx=(76+22*rand())*(1-.047*j)*sign,y=12+16*j;
    leaf(146,y,dx,dy,1.8,126,true);
    for(let k=0;k<8;k++){
      const t=.16+.119*k,angle=Math.atan2(dy,dx)+(k===7?0:(k%2?-1:1)*(.58+.61*rand()));
      const len=25+rand()*18;
      leaf(146+t*dx,y+t*dy,Math.cos(angle)*len,Math.sin(angle)*len,6+rand()*4,128+rand()*94);
    }
  }
  leaf(146,205,-6,48,12,217);
  const map=new T.DataTexture(pixels,256,256);
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

// All tiers share branch and crown centres. The most distant silhouette
// is still three-dimensional when viewed straight down from a flight.
function grow(T,biome,lod){
  const pine=biome==='snow',palm=biome==='dunes',jung=biome==='jungle';
  const vertices=[],colors=[],flex=[],indices=[],uv=[],g=new T.BufferGeometry();
  const rand=random(45639),leafRand=random(875);
  const bark=new T.Color(palm?0x986434:0x674833);
  const high=new T.Color(pine?0xd2eeff:palm?0x9bac47:jung?0x7ec251:0x84c27d);
  const low=new T.Color(pine?0x224153:jung?0x083c3b:0x18594d);
  function pt(x,y,z,col,light=1,bend=.1,u=.0625,v=.0625){
    vertices.push(x,y,z);flex.push(bend);uv.push(u,v);
    colors.push(col.r*light,col.g*light,col.b*light);
    return flex.length-1;
  }
  function limb(a,b,r0,r1){
    const n=lod||r0<.06?3:6;
    const dir=b.clone().sub(a).normalize(),u=new T.Vector3(0,0,1).cross(dir).normalize();
    const v=dir.clone().cross(u);
    const at=flex.length;
    for(let i=0;i<n;i++){
      const c=Math.cos(i*tau/n),s=Math.sin(i*tau/n);
      const x=c*u.x+s*v.x,y=c*u.y+s*v.y,z=c*u.z+s*v.z;
      pt(a.x+x*r0,a.y+y*r0,a.z+z*r0,bark,.74,0);
      pt(b.x+x*r1,b.y+y*r1,b.z+z*r1,bark,1.19,.06);
      const j=at+2*i,k=at+2*((i+1)%n);
      indices.push(j,k,j+1,j+1,k,k+1);
    }
  }
  function crown(x,y,z,r,a){
    if(lod<2&&!pine&&!palm){
      // Tilted shoots, each rooted at its branch tip. The first six
      // are identical at both levels, with finer offshoots near us.
      const rng=random(719+Math.floor(a*146)),count=lod?6:13;
      for(let j=0;j<count;j++){
        const t=j*2.4+a,c=Math.cos(t),s=Math.sin(t),rise=.07+.58*Math.sin(j*2.21+a);
        const len=r*(.93+.37*rng()),w=r*(.57+.17*rng()),roll=2.93*rng()-1.465;
        const side=w*Math.cos(roll),tilt=w*Math.sin(roll);
        const base=flex.length,rows=lod?1:2;
        const shade=.79+.41*rise+.31*rng();
        for(let k=0;k<=rows;k++){
          const v=k/rows,l=v*len;
          for(let h=-1;h<=1;h+=2){
            pt(x+c*l-h*s*side,y+l*rise+.16*len*Math.sin(v*Math.PI)+h*tilt,z+s*l+h*c*side,
              k?high:low,shade*(.73+.34*v),.13+.72*v,h<0?.145:1,v);
          }
          const i=base+2*k;
          if(k)indices.push(i-2,i-1,i,i,i-1,i+1);
        }
      }
      return;
    }
    if(pine){
      // Drooping fir boughs have a separate snow shelf and a dark skirt.
      const n=lod===2?5:lod?9:16
      const tip=pt(x,y+r*1.14,z,high,1.12,.54)
      for(let j=0;j<n;j++){
        const t=tau*j/n+a,rad=r*(.78+.2*leafRand()),dx=Math.cos(t)*rad,dz=Math.sin(t)*rad
        const h=y-r*(.18+.18*leafRand())
        const k=pt(x+dx*.83,h+.31*r,z+dz*.83,high,.74+.35*leafRand(),.78)
        pt(x+dx,h,z+dz,low,1.1,.97)
        pt(x+dx*.37,h+.07*r,z+dz*.37,low,.54,.3)
        const l=j===n-1?tip+1:k+3
        indices.push(tip,l,k,k,l,k+1,k+1,l,l+1,k+1,l+1,k+2,k+2,l+1,l+2)
      }
      return
    }
    const n=lod===2?4:lod?6:9,ry=r*(palm?.24:.71);
    const bottom=pt(x,y-.76*ry,z,low,.78),top=pt(x,y+ry,z,high,1.09,.68);
    const rings=lod===2?1:lod?2:3;
    for(let b=0;b<rings;b++){
      for(let j=0;j<n;j++){
        const t=j*tau/n+a+.22*b,d=r*(.80+.39*leafRand())*(rings===3&&b!==1?.76:1);
        const dx=Math.cos(t)*d,dz=Math.sin(t)*d;
        const edge=pt(x+dx,y+ry*((b-.5*(rings-1))*.53+(leafRand()-.54)*.40),z+dz,
          b===rings-1||(j%5===0&&b)?high:low,.69+.44*leafRand(),.71);
        const next=j===n-1?edge-n+1:edge+1;
        if(!b)indices.push(bottom,edge,next);
        else indices.push(edge-n,edge,next-n,next-n,edge,next);
        if(b===rings-1)indices.push(top,next,edge);
      }
    }
    if(lod)return;
    // Each twig carries alternating pairs of leaves. Long tapered
    // fronds on palms share a rib and droop below the crown.
    for(let j=0;j<8;j++){
      const t=j*2.4+a,dx=Math.cos(t)*r,dz=Math.sin(t)*r;
      const rise=(j%2?.25+.37*leafRand():-.28-.15*leafRand())*ry;
      const end=new T.Vector3(x+dx,y+rise,z+dz);
      limb(new T.Vector3(x,y,z),end,.048,.012);
      for(let k=0;k<6;k++){
        const q=.41+.12*k,side=k%2?1:-1;
        const l=(palm?.82:.45)*(.78+.46*leafRand());
        const bx=x+q*dx,bz=z+q*dz,by=y+q*rise;
        const u=(dx*.82-side*.58*dz)*l,v=(dz*.82+side*.58*dx)*l;
        const c=k>3?high:low,dy=(palm?-.51:leafRand()*.44-.26)*r;
        const root=pt(bx,by,bz,c,.83,.13);
        pt(bx+.46*u-.32*v,by+.45*dy+.06,bz+.46*v+.32*u,c,1.16,.72);
        pt(bx+.46*u+.32*v,by+.44*dy+.11,bz+.46*v-.32*u,c,.93,.72);
        pt(bx+u,by+dy,bz+v,c,1.24,1);
        indices.push(root,root+1,root+2,root+1,root+3,root+2);
      }
    }
  }
  const V=T.Vector3;
  const foot=new V(0,-.24,0),fork=new V(.12,palm?4.1:2.23,.09);
  const tip=new V(.57,pine?8.7:palm?6.7:jung?11:6.3,-.08);
  limb(foot,fork,.44,.24);
  limb(fork,tip,.26,.068);
  if(!lod)for(let j=0;j<5;j++){
    const a=tau*j/5;
    limb(new V(0,.67,0),new V(.76*Math.cos(a),-.06,.76*Math.sin(a)),.17,.06);
  }
  const groups=pine?6:palm?5:9,endpoints=[];
  for(let j=0;j<groups;j++){
    const t=j/groups,a=j*2.4;
    const p=fork.clone().lerp(tip,palm?.91:.04+.87*t);
    const d=(palm?1.45:pine?.32:jung?3.82:2.98)*(1-.68*t)*(.79+.4*rand());
    const end=p.clone().add(new V(Math.cos(a)*d,pine?.4:palm?.16:1.3+.91*rand(),Math.sin(a)*d));
    if(lod===0){
      const bend=p.clone().lerp(end,.52);
      bend.x-=.35*Math.sin(a);bend.y-=.33*Math.cos(a*1.5);bend.z+=.35*Math.cos(a);
      limb(p,bend,.127,.078);limb(bend,end,.081,.025);
    }else if(lod===1)limb(p,end,.143,.036);
    const r=pine?2.38-1.64*t:palm?1.22:(1.65+.41*rand())*(1-.18*t);
    if(lod===2&&j%2)continue;
    crown(end.x,end.y,end.z,r*(lod===2?1.14:1),a);
    if(jung&&!lod)endpoints.push(end);
  }
  if(jung&&!lod){
    // Hooked vines hang from the canopy. Free tips carry the most wind.
    for(let j=0;j<endpoints.length;j++){
      const {x,y,z}=endpoints[j];
      const n=Math.min(4+j%5,Math.floor((y-.7)/.64));
      let k
      for(let i=0;i<=n;i++){
        const u=x+.16*(Math.sin(i*.83+j)-Math.sin(j))
        k=pt(u-.037,y-i*.64,z,low,1.15,i/n)
        pt(u+.037,y-i*.64,z,low,1.24,i/n)
        if(i)indices.push(k-2,k-1,k,k,k-1,k+1)
      }
      const q=pt(vertices[3*k]+.037,y-n*.64,z,low,1,1)
      pt(x-.24,y-n*.64-.36,z+.1,high,.85,1);pt(x+.026,y-n*.64-.57,z+.31,high,.8,1)
      indices.push(q,q+1,q+2)
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('twig',new T.Float32BufferAttribute(flex,1));
  g.setIndex(indices);g.computeVertexNormals();
  if(lod<2&&!pine&&!palm){
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    // Light a leaf spray as a volume. Its two sides share the same
    // soft normal so that swaying across the view never flips it black.
    const normal=g.attributes.normal;
    for(let i=0;i<flex.length;i++)if(flex[i]>.1){
      const x=.18*vertices[i*3],z=.18*vertices[i*3+2],y=.66+.5*flex[i];
      const len=Math.hypot(x,y,z);normal.setXYZ(i,x/len,y/len,z/len);
    }
  }
  return g;
}

export function createTrees(T,scene,w,time,emit){
  const rand=random(948512),trees=[],jungle=w.biome==='jungle',dunes=w.biome==='dunes';
  const count=jungle?2850:dunes?390:1480;
  const seedHeight=(w.seedHeight||w.height).bind(w);
  function plant(x,z){
    const y=seedHeight(x,z);
    if(y<.36||y>113||w.clearAt(x,z)||Math.abs(seedHeight(x+1,z)-y)>.94)return;
    if(Math.abs(x-512)<5&&z>473&&z<520)return;
    const k=.76+rand()*.87;
    const color=new T.Color(.84+.48*Math.sin(x*.047+z*.061)**2,.91+.18*rand(),.76+.42*rand());
    if(w.biome==='prairie'&&rand()<.10)color.setRGB(1.4,.71,.67);
    trees.push({x,y:w.height(x,z),z,k,color,yaw:rand()*tau,fall:0,dir:0,hp:1});
  }
  for(let i=0;i<count;i++){
    const x=4+rand()*1016,z=4+rand()*1016;
    if(dunes&&seedHeight(x,z)>5)continue;
    if(!jungle&&Math.sin(.05*x+.017*z)+Math.sin(.047*z-.03*x)<-.63)continue;
    plant(x,z);
    if(rand()<.37)plant(x+rand()*11-5,z+rand()*11-5);
  }
  if(!dunes)for(const [x,z] of [[501,503],[524,496],[531,499],[493,483],[517,476]])plant(x,z);
  const legacyNatural=trees.length
  // Independent stream after the legacy grove. Its saved indices stay valid.
  for(let i=0;i<count*15;i++){
    const x=6+rand()*(w.size-12),z=6+rand()*(w.depth-12)
    if(x<1024&&z<1024)continue
    if(Math.abs(seedHeight(x,z+2)-seedHeight(x,z-2))>2.3)continue
    if(dunes&&seedHeight(x,z)>9)continue
    if(!jungle&&Math.sin(x*.043+z*.016)+Math.sin(z*.052-x*.03)<-.24)continue
    plant(x,z)
    if(rand()<.35)plant(x+rand()*9-4,z+rand()*9-4)
  }
  const batches=[],natural=trees.length,maxGiants=24;
  // Keep save IDs in generation order. Spatial bins accelerate local fire,
  // storms and healing, which formerly traversed the whole biome per cell.
  const unit=128,cols=Math.ceil(w.size/unit),rows=Math.ceil(w.depth/unit);
  const bins=Array.from({length:rows*cols},()=>[]);
  const touched=new Set(),bending=new Set(),falling=new Set();
  const bucket=(x,n)=>Math.min(n-1,Math.max(0,Math.floor(x/unit)));
  const bin=tr=>bins[bucket(tr.z,rows)*cols+bucket(tr.x,cols)];
  trees.forEach((tr,i)=>{tr.id=i;bin(tr).push(tr);});
  function visit(x,z,r,fn){
    const left=Math.max(0,Math.floor((x-r)/unit)),right=Math.min(cols-1,Math.floor((x+r)/unit));
    const top=Math.max(0,Math.floor((z-r)/unit)),bottom=Math.min(rows-1,Math.floor((z+r)/unit));
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const list=bins[j*cols+i];
      for(let k=0;k<list.length;k++)fn(list[k]);
    }
  }
  // The largest neighbourhood bounds every batch even if all giants
  // are planted in one place. Avoid three copies of the whole forest.
  function capacity(radius){
    const d=Math.ceil(radius/unit);
    let peak=0;
    for(let z=0;z<rows;z++)for(let x=0;x<cols;x++){
      let n=0;
      for(let j=Math.max(0,z-d);j<=Math.min(rows-1,z+d);j++)
        for(let i=Math.max(0,x-d);i<=Math.min(cols-1,x+d);i++)n+=bins[j*cols+i].length;
      peak=Math.max(n,peak);
    }
    return peak+maxGiants;
  }
  const sprays=!dunes&&w.biome!=='snow'?sprayMap(T):null;
  for(let i=0;i<3;i++){
    const mat=new T.MeshLambertNodeMaterial({side:T.DoubleSide,vertexColors:true});
    if(i!==2){
      if(sprays){
        mat.map=sprays;mat.alphaTest=i?.26:.4;mat.normalNode=normalViewGeometry;
      }
      const gust=sin(positionLocal.x.mul(.26).add(positionLocal.z.mul(.146)).sub(time.mul(1.48)));
      const motion=gust.mul(attribute('twig','float')).mul(.14);
      mat.positionNode=positionLocal.add(vec3(motion,motion.mul(.36),motion.mul(.52)));
    }
    const m=new T.InstancedMesh(grow(T,w.biome,i),mat,capacity([51,189,650][i]));
    m.name=['Groves · branch tips','Groves · crowns','Groves · distant'][i];
    m.castShadow=m.receiveShadow=i===0;
    m.count=0;
    m.boundingSphere=new T.Sphere(new T.Vector3(w.size/2,128,w.depth/2),Math.hypot(w.size,w.depth)*.53);
    scene.add(m);batches.push(m);
  }
  let lx=Infinity,ly=0,lz=0,revision=-1,dirty=true;
  const obj=new T.Object3D();
  function ground(tr){
    if(tr.version!==w.version){
      tr.y=w.height(tr.x,tr.z);tr.version=w.version;
    }
  }
  function damage(x,y,z,r,force=1){
    visit(x,z,r+4,tr=>{
      if(tr.fall)return;
      ground(tr);
      const dx=tr.x-x,dz=tr.z-z,dy=Math.max(0,tr.y-y,y-tr.y-(jungle?11:7)*tr.k);
      const d=dx*dx+dz*dz+dy*dy,reach=r+tr.k;
      if(d>reach*reach)return;
      tr.hp-=force*(1.41-.77*d/(reach*reach));
      touched.add(tr.id);
      if(tr.hp<=0){
        tr.fall=.001;tr.dir=Math.atan2(dz,dx);falling.add(tr);
        emit(tr.x,tr.y+4*tr.k,tr.z,0xaec45b,24);
        dirty=true;
      }
    });
  }
  // Gusts bend trunks in the direction of the force. A vortex drives
  // tangentially and a larger, heavier specimen deflects less.
  function bend(dt,f){
    if(f&&(f.mode==='push'||f.mode==='whirl'||f.mode==='throw')&&f.strength>0)
      visit(f.x,f.z,f.radius+5,tr=>{
        ground(tr);
        const x=tr.x-f.x,z=tr.z-f.z,alt=Math.max(0,tr.y-f.y,f.y-tr.y-8*tr.k);
        const d=Math.hypot(x,z,alt),strength=1-d/(f.radius+tr.k);
        if(strength<=0||tr.fall||d<.01)return;
        const whirl=f.mode==='whirl';
        const force=strength*f.strength*dt*12/Math.max(1,tr.k);
        if(!bending.has(tr)){
          tr.vx=tr.vz=tr.bx=tr.bz=0;bending.add(tr);
        }
        tr.vx+=force*(whirl?-z/d:f.dx||0);tr.vz+=force*(whirl?x/d:f.dz||0);
      });
    if(bending.size)dirty=true;
    const drag=Math.exp(-dt*4.9);
    for(const tr of bending){
      tr.vx=(tr.vx-42*tr.bx*dt)*drag;tr.vz=(tr.vz-42*tr.bz*dt)*drag;
      tr.bx=Math.max(-.34,Math.min(.34,tr.bx+tr.vx*dt));
      tr.bz=Math.max(-.34,Math.min(.34,tr.bz+tr.vz*dt));
      if(tr.fall||Math.abs(tr.bx)+Math.abs(tr.bz)+Math.abs(tr.vx)+Math.abs(tr.vz)<.002){
        tr.bx=tr.bz=0;bending.delete(tr);
      }
    }
  }
  function giantTree(x,z,k){
    if(trees.length>=natural+maxGiants||!(x>0&&x<w.size&&z>0&&z<w.depth&&k>0&&k<=4))return;
    const y=w.height(x,z);
    if(y<=.3||w.clearAt(x,z))return;
    const tr={x,y,z,k,color:new T.Color(0xdbffca),yaw:x+z,fall:0,dir:0,hp:1,id:trees.length};
    trees.push(tr);bin(tr).push(tr);
    dirty=true;
  }
  function bloom(x,z,r,giant){
    let nearby=false;
    visit(x,z,Math.max(r,4),tr=>{
      const d=(tr.x-x)**2+(tr.z-z)**2;
      if(d<=r*r){tr.hp=1;tr.fall=0;touched.delete(tr.id);falling.delete(tr);dirty=true;}
      if(d<16)nearby=true;
    });
    if(giant&&!nearby)giantTree(x,z,Math.min(4,2.8+.08*r));
  }
  function save(){
    const damage=[],giants=[];
    for(const i of [...touched].sort((a,b)=>a-b))damage.push(i,Math.max(0,trees[i].hp));
    for(let i=natural;i<trees.length;i++){
      const {x,z,k}=trees[i];giants.push([x,z,k]);
    }
    return {natural,damage,giants};
  }
  function restore(saved){
    for(const tr of bending){tr.bx=tr.bz=0;}
    for(const id of touched){trees[id].hp=1;trees[id].fall=0;}
    bending.clear();falling.clear();touched.clear();
    while(trees.length>natural)bin(trees.pop()).pop();
    dirty=true;
    if(Array.isArray(saved?.giants))for(const a of saved.giants)if(Array.isArray(a))giantTree(a[0],a[1],a[2]);
    const damage=saved?.damage||[];
    for(let j=0;j<damage.length;j+=2){
      const id=damage[j],old=saved.natural??legacyNatural;
      const tr=trees[id<old?id:natural+id-old],hp=damage[j+1];
      if(tr&&Number.isInteger(damage[j])&&Number.isFinite(hp)&&hp>=0&&hp<=1){tr.hp=hp;tr.fall=hp?0:4;if(hp<1)touched.add(tr.id);}
    }
  }
  function step(dt,t,p,f){
    if(f&&(f.mode==='crush'||f.mode==='fire'||f.mode==='lift')&&f.strength>.5)
      damage(f.x,f.y,f.z,f.radius,dt*f.strength*.69);
    bend(Math.min(.08,dt),f);
    if(falling.size)dirty=true;
    for(const tr of falling){
      tr.fall+=dt;
      if(tr.fall>3.5)falling.delete(tr);
    }
    const changed=w.version!==revision;
    if(!dirty&&!changed&&Math.abs(p.x-lx)+Math.abs(p.y-ly)+Math.abs(p.z-lz)<5)return;
    dirty=false;revision=w.version;lx=p.x;ly=p.y;lz=p.z;
    for(const m of batches)m.count=0;
    visit(p.x,p.z,650,tr=>{
      const dx=tr.x-p.x,dz=tr.z-p.z,horizontal=dx*dx+dz*dz;
      if(tr.fall>3.5||horizontal>650*650)return;
      ground(tr);
      const dy=tr.y-p.y,d=horizontal+dy*dy;
      if(d>650*650||tr.y<0)return;
      const m=batches[d<51*51?0:d<189*189?1:2];
      const angle=Math.min(1.48,tr.fall*tr.fall*1.9);
      obj.position.set(tr.x,tr.y-Math.max(0,tr.fall-1.8)*2.6,tr.z);
      obj.rotation.set(angle*Math.sin(tr.dir)+(tr.bz||0),tr.yaw,-angle*Math.cos(tr.dir)-(tr.bx||0),'ZXY');
      const width=tr.k*(.94+.18*Math.sin(3*tr.yaw));
      obj.scale.set(width,tr.k,width);obj.updateMatrix();
      m.setMatrixAt(m.count,obj.matrix);m.setColorAt(m.count++,tr.color);
    });
    for(const m of batches){
      if(!m.count)continue;
      for(const attr of [m.instanceMatrix,m.instanceColor]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,m.count*attr.itemSize);attr.needsUpdate=true;
      }
    }
  }
  return {step,damage,save,restore,bloom,get count(){return trees.length;},dispose(){
    sprays?.dispose();
    for(const m of batches){scene.remove(m);m.geometry.dispose();m.material.dispose();m.dispose();}
  }};
}
