import {moveBody,rigidBed,snare} from './throw.js';
import {driftWake,logDensity} from './buoyancy.js';

// Stone and timber share one rigid pool. Each material has its own
// compact instanced draw, allocated up front and submitted only when used.
const LIMIT=192,CELL=6;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function smooth(x){
  const t=clamp(x,0,1);
  return t*t*(3-2*t);
}
const caps={prairie:0x83984c,dunes:0xe5bf7f,snow:0xe0eff7,jungle:0x526e3d};
const ore={prairie:0x886348,dunes:0xb0764d,snow:0x63768a,jungle:0x604a38};

// Sharp fracture faces, a weathered rim and a darker interior. Vertex
// colours belong to faces, so a rotated chunk retains its original turf.
function rock(T,biome){
  const top=caps[biome]||caps.prairie,interior=ore[biome]||ore.prairie;
  const p=[],c=[],tint=new T.Color(),rings=[];
  const n=7;
  for(let j=0;j<4;j++){
    const ring=[];
    for(let i=0;i<n;i++){
      const a=Math.PI*2*i/n+.14*j+.09*Math.sin(i*4.11+j);
      const r=[.89,1,.86,.49][j]*(.87+.13*Math.sin(i*3.41+j*.5));
      const y=[.96,.68,-.32,-.88][j]+(j?.12:.04)*Math.cos(i*5.2+j);
      ring.push([r*Math.sin(a),y,r*Math.cos(a)]);
    }
    rings.push(ring);
  }
  function tri(x,y,z,color,k){
    p.push(...x,...y,...z);
    tint.setHex(color).multiplyScalar(k);
    for(let j=0;j<3;j++)c.push(tint.r,tint.g,tint.b);
  }
  for(let i=0;i<n;i++){
    const k=(i+1)%n;
    tri([0,1,0],rings[0][i],rings[0][k],top,.93+.19*Math.sin(7*i));
    tri([0,-1,0],rings[3][k],rings[3][i],interior,.56);
    for(let j=0;j<3;j++){
      const a=rings[j][i],b=rings[j][k],d=rings[j+1][i],e=rings[j+1][k];
      tri(a,d,e,j===0?top:interior,.82+.19*Math.sin(i+j));
      tri(a,e,b,j===0?top:interior,.65+.25*Math.cos(i-j));
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(c,3));
  g.computeVertexNormals();return g;
}

const keys=['x','y','z','vx','vy','vz','spin','rx','ry','rz','mass','radius',
  'brightness','qx','qy','qz','qw','ax','ay','az','rest','asleep','held','flight'];

// One sealed mesh for the whole timber pool. Ridges run along the shaft,
// narrowing onto broken fibres at the two ends. All detail is vertex data.
function timber(T){
  const pos=[],colors=[],tint=new T.Color(),n=16,rings=[];
  function tri(a,b,c,ink,light=1){
    for(const point of [a,b,c]){
      pos.push(point[0],point[1],point[2]);
      tint.setHex(ink??point[3]).multiplyScalar(light);
      colors.push(tint.r,tint.g,tint.b);
    }
  }
  // An irregular sequence of raised, sun-bleached bark, russet and deep
  // furrows. Keep the same ridges connected even where the stem twists.
  const bark=[0x966348,0x573729,0xc28e63,0xae7752,0x795039,0x58392a,0xa96e45,0xcc986b,
    0x694434,0xb98159,0xa47456,0x603b2b,0xd09e72,0x956143,0x714633,0xb67e54];
  for(let j=0;j<4;j++){
    const ring=[];
    for(let i=0;i<n;i++){
      const groove=i===1||i===5||i===8||i===11||i===14;
      const a=i*2*Math.PI/n+.062*Math.sin(i*2.3+j*.84)+.048*j;
      const r=.917+.017*j+.032*Math.sin(i*1.92+j)-Number(groove)*.117;
      const broken=.89+.075*Math.cos(i*1.26+3*j)+.035*Math.sin(i*2.61);
      const y=j===0?broken:j===3?-broken:(j===1?.33:-.31)+.115*Math.sin(i*2.28+j);
      ring.push([r*Math.sin(a),y,r*Math.cos(a),bark[i]]);
    }
    rings.push(ring);
  }
  for(let j=0;j<3;j++)for(let i=0;i<n;i++){
    if(j===1&&i===10)continue; // joined to the broken branch below
    const k=(i+1)%n,a=rings[j][i],b=rings[j][k],d=rings[j+1][i],e=rings[j+1][k];
    const light=.97+.13*Math.cos(i*3.7+j*1.91);
    tri(a,d,e,j===2&&i===14?0xd6a06b:null,light);
    tri(a,e,b,j===0&&i===8?0xe0b47e:null,light*.94);
  }
  const mantle=pos.length/3;
  // Replace a patch in the bark, rather than intersecting the trunk with
  // a second cylinder. The short stub projects less than a third of a radius.
  const patch=[rings[1][10],rings[2][10],rings[2][11],rings[1][11]];
  const angle=10.5*2*Math.PI/n+.072,s=Math.sin(angle),c=Math.cos(angle);
  const collar=[],stub=[];
  for(let i=0;i<4;i++){
    const edge=i<2?-1:1,tip=i===0||i===3?1:-1;
    const h=1.169+.048*Math.cos(i*3);
    collar.push([.966*s+edge*.154*c,tip*.113,.966*c-edge*.154*s]);
    stub.push([h*s+edge*.109*c,.068+tip*.069,h*c-edge*.109*s]);
  }
  for(let i=0;i<4;i++){
    const k=(i+1)%4;
    tri(patch[i],patch[k],collar[k],0x885036);
    tri(patch[i],collar[k],collar[i],i%2?0xc18a59:0xa86c43);
    tri(collar[i],collar[k],stub[k],0x76452c);
    tri(collar[i],stub[k],stub[i],0x9e643c);
    tri(stub[i],stub[k],[1.157*s,.068,1.157*c],i===0?0xcb9057:0xf2c991);
  }
  for(const end of [0,3]){
    const rim=rings[end],sap=[],heart=[],sign=end?-1:1;
    const core=[.04,sign*.872,-.034];
    for(let i=0;i<n;i+=2){
      const [x,y,z]=rim[i],scale=.733/Math.hypot(x,z);
      const grain=.47+.045*Math.cos(i*.72+end);
      sap.push([x*scale,y*.62+sign*.34,z*scale]);
      heart.push([x*grain+.03,y*.32+sign*.602,z*grain-.026]);
    }
    for(let i=0;i<n/2;i++){
      const j=(i+1)%(n/2),u=end?j:i,v=end?i:j;
      const a=rim[2*u],b=rim[2*i+1],c=rim[2*v];
      const shade=.94+.06*Math.cos(3.3*i+end);
      tri(a,b,sap[u],0xa66d45,shade);
      tri(b,c,sap[v],0xc08a55,shade);
      tri(b,sap[v],sap[u],0xe7b776,shade);
      tri(sap[u],sap[v],heart[u],0xffdb9a,shade);
      tri(heart[u],sap[v],heart[v],0xebb274,shade);
      tri(core,heart[u],heart[v],i===end?0x98552d:0xc5804a,shade);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  // Soften the long facets without smoothing the splinters or cut faces.
  const normal=g.getAttribute('normal'),v=new T.Vector3();
  for(let i=0;i<mantle;i++){
    v.fromBufferAttribute(normal,i).multiplyScalar(.57);
    v.x+=pos[i*3]*.43;v.z+=pos[i*3+2]*.43;v.normalize();
    normal.setXYZ(i,v.x,v.y,v.z);
  }
  return g;
}

export function createFracture(T,scene,w){
  const mesh=new T.InstancedMesh(rock(T,w.biome),
    new T.MeshStandardMaterial({vertexColors:true,roughness:1}),LIMIT);
  mesh.name='Fracture';mesh.visible=false;mesh.count=0;
  mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.boundingSphere=new T.Sphere(new T.Vector3(),0);
  scene.add(mesh);
  const logs=new T.InstancedMesh(timber(T),mesh.material,LIMIT);
  logs.name='Split timber';logs.visible=false;logs.count=0;
  logs.castShadow=logs.receiveShadow=true;
  logs.boundingSphere=new T.Sphere(new T.Vector3(),0);
  const up=new T.Vector3(0,1,0),axis=new T.Vector3(),q=new T.Quaternion(),rotation=new T.Quaternion();
  const transform=new T.Object3D(),tint=new T.Color();
  const parts=Array.from({length:LIMIT},(_,i)=>{
    const u=(i*.61803399)%1*2-1,s=Math.sqrt(1-u*u);
    return {gx:s*Math.cos(i*2.4),gy:u,gz:s*Math.sin(i*2.4),bed:0,wood:0,slot:i};
  });
  const head=new Int16Array(64*64),next=new Int16Array(LIMIT);
  let count=0,moving=0,captured=0,serial=0,clock=0,dustTime=0;
  let impact=0,contact=null,bedVersion=w.version,wetVersion=w.water?.revision;
  let packed=0,repack=false;
  // DynamicDrawUsage forces Three's WebGPU backend to upload even when
  // no instance moved. Use explicit revisions and one range per attribute.
  const uploads=[mesh,logs].map(batch=>({batch,lo:LIMIT,hi:-1,first:LIMIT,last:-1,
    matrices:{start:0,count:0},colors:{start:0,count:0}}));
  function publish(attr,range,lo,hi){
    let start=lo*attr.itemSize,end=(hi+1)*attr.itemSize;
    // A second spell can create or move pieces before the next draw.
    const pending=attr.updateRanges[0];
    if(pending){
      start=Math.min(start,pending.start);
      end=Math.max(end,pending.start+pending.count);
    }else attr.updateRanges.push(range);
    range.start=start;range.count=end-start;
    attr.needsUpdate=true;
  }
  function write(p,color=false){
    const changes=uploads[p.wood?1:0],batch=changes.batch,i=p.slot;
    transform.position.set(p.x,p.y,p.z);
    transform.scale.set(p.rx,p.ry,p.rz);
    transform.quaternion.set(p.qx,p.qy,p.qz,p.qw);
    transform.updateMatrix();
    batch.setMatrixAt(i,transform.matrix);
    changes.lo=Math.min(changes.lo,i);changes.hi=Math.max(changes.hi,i);
    if(color){
      if(!p.wood)tint.setScalar(p.brightness);
      else{
        if(p.wood===2)tint.setRGB(.69,1,1.36);
        else tint.setRGB(1.08+.12*p.gy,1.09+.06*p.gx,1.12-.14*p.gy);
        tint.multiplyScalar(p.brightness);
      }
      batch.setColorAt(i,tint);
      changes.first=Math.min(changes.first,i);changes.last=Math.max(changes.last,i);
    }
    const b=batch.boundingSphere;
    if(!i&&color)b.center.copy(transform.position);
    b.radius=Math.max(b.radius,transform.position.distanceTo(b.center)+4);
  }
  function flush(){
    if(repack){
      packed=mesh.count=logs.count=0;
      mesh.boundingSphere.radius=logs.boundingSphere.radius=0;
      repack=false;
    }
    while(packed<count){
      const p=parts[packed++],batch=p.wood?logs:mesh;
      p.slot=batch.count++;write(p,true);
    }
    mesh.visible=mesh.count>0;logs.visible=logs.count>0;
    if(logs.visible&&!logs.parent)scene.add(logs);
    for(const u of uploads){
      if(u.hi<0)continue;
      publish(u.batch.instanceMatrix,u.matrices,u.lo,u.hi);
      if(u.last>=0)publish(u.batch.instanceColor,u.colors,u.first,u.last);
      u.lo=u.first=LIMIT;u.hi=u.last=-1;
    }
  }
  function slot(x,z){
    if(count<LIMIT)return count++;
    // Prefer distant sleeping chips. Preserve nearby logs, large slabs
    // and every moving or carried object when the valley fills up.
    let best=-1,score=-1;
    for(let i=0;i<count;i++){
      const k=(serial+i)%count,p=parts[k];
      if(!p.asleep||p.held||p.flight)continue;
      const d=(p.x-x)**2+(p.z-z)**2;
      const rank=(1+d)/(.65+p.radius+(p.wood?1:0));
      if(rank>score){best=k;score=rank;}
    }
    if(best>=0)repack=true;
    return best;
  }
  function breakWood(x,y,z,vx,vy,vz,length,radius,charred=false,yaw){
    if(!Number.isFinite(x+y+z+vx+vy+vz+length+radius)||length<=0||radius<=0)return false;
    const i=slot(x,z);if(i<0)return false;
    const p=parts[i],a=Number.isFinite(yaw)?yaw:serial*2.39996323;
    serial++;
    p.wood=charred?2:1;
    p.x=x;p.y=y;p.z=z;p.vx=vx;p.vy=vy;p.vz=vz;
    p.rx=p.rz=clamp(radius,.075,.7);p.ry=clamp(length*.5,.25,2);
    p.radius=Math.max(.12,Math.cbrt(p.rx*p.rz*p.ry));
    p.mass=Math.max(.045,Math.PI*2*p.rx*p.rz*p.ry*logDensity);
    p.brightness=(charred?.21:1)*(.94+.11*Math.cos(serial*2.7));
    q.setFromUnitVectors(up,axis.set(Math.cos(a),0,Math.sin(a)));
    p.qx=q.x;p.qy=q.y;p.qz=q.z;p.qw=q.w;
    p.ax=-Math.sin(a);p.ay=0;p.az=Math.cos(a);
    p.spin=Math.sin(serial*4.1)*clamp(Math.hypot(vx,vy,vz)*.41,0,4);
    p.buoyant=p.rest=p.asleep=p.held=p.flight=0;
    moving++;flush();return true;
  }
  w.breakWood=breakWood;
  function blast(x,y,z,r,force=1){
    if(!(r>0&&force>0&&Number.isFinite(x+y+z+r+force)))return 0;
    // Re-launch existing material first. An explosion on an old pile
    // still does work if there are no spare rigid-body slots.
    for(let i=0;i<count;i++){
      const p=parts[i];if(!p.asleep)continue;
      const dx=p.x-x,dy=p.y-y,dz=p.z-z,d=Math.hypot(dx,dy,dz);
      const pulse=force*(1-d/(r+p.radius))/(.6+.4*Math.cbrt(p.mass));
      if(pulse<=.04)continue;
      const speed=Math.min(21,13*pulse),k=speed/Math.max(1,d);
      p.vx=k*dx+.56*p.gx;p.vz=k*dz+.56*p.gz;p.vy=.59*speed+dy*k*.26;
      p.spin+=p.gx*speed*.31;p.asleep=p.rest=0;moving++;
    }
    const h=w.height(x,z),alt=Math.max(0,y-h);
    // Same radial profile as World.damage, sampled before the crater
    // changes. A high air burst cannot summon rocks from empty space.
    const power=force*(1-smooth(alt/r));
    const radius=Math.max(2.9,Math.sqrt(Math.max(0,r*r-alt*alt)));
    const depth=Math.min(18,.38*radius*power);
    if(depth<.19)return 0;
    const n=clamp(Math.ceil(4+Math.sqrt(radius)*5.5*power),4,32);
    let made=0;
    for(let i=0;i<n;i++){
      const index=slot(x,z);if(index<0)break;
      const p=parts[index],a=serial++*2.39996323;
      p.wood=p.buoyant=0;
      const u=Math.sin(a),v=Math.cos(a),jitter=Math.sin(a*4.65);
      const t=.51*Math.sqrt((i+.23)/n),d=t*t;
      p.x=x+t*u*radius;p.z=z+t*v*radius;
      const cut=depth*(1-d)**2*(1-2.72*d);
      const scale=clamp(radius*(.082+.088*(1-t*1.6))*(.93+.13*jitter),.26,3.1);
      p.rx=scale;p.rz=scale*(.82+.16*Math.cos(a*3.77));
      p.ry=clamp(cut*.43,.084,scale*.86);
      p.radius=Math.min(2.62,Math.cbrt(p.rx*p.rz*p.ry)*.92);
      p.mass=Math.max(.055,p.rx*p.ry*p.rz*3.9);
      p.brightness=.87+.14*Math.sin(a*3.13);
      // Fit the top face to the local tangent of the sampled hill.
      const dx=w.height(p.x-scale,p.z)-w.height(p.x+scale,p.z);
      const dz=w.height(p.x,p.z-scale)-w.height(p.x,p.z+scale);
      axis.set(dx,2*scale,dz).normalize();
      q.setFromUnitVectors(up,axis).multiply(rotation.setFromAxisAngle(up,a));
      p.qx=q.x;p.qy=q.y;p.qz=q.z;p.qw=q.w;
      p.y=w.height(p.x,p.z)-axis.y*p.ry;
      const speed=(3.6+power*11)*(.84+.22*jitter)/(.8+.21*Math.cbrt(p.mass));
      p.vx=u*speed*(.34+t);p.vz=v*speed*(.34+t);
      p.vy=speed*(1.13-t)+power*3.1;
      axis.set(v,.54*Math.sin(a*7),-u).normalize();
      p.ax=axis.x;p.ay=axis.y;p.az=axis.z;
      p.spin=(1.75+2.15*Math.cos(a*2.32))/(1+.36*Math.cbrt(p.mass));
      p.rest=p.asleep=p.held=p.flight=0;
      made++;moving++;
    }
    // Magic supplies the initial dust cloud. This solver emits the
    // individual landing puffs, gated by the largest impulse in a step.
    if(made)flush();
    return made;
  }
  function fieldForce(p,f,dt,sin,cos){
    if(p.held&&f?.mode!=='gather'){
      p.held=0;
      if(f?.mode==='throw'){
        const speed=clamp(56-2*Math.cbrt(p.mass),44,55);
        p.vx=speed*(f.dx||0)+p.gx*1.6;
        p.vy=speed*(f.dy||0)+p.gy;
        p.vz=speed*(f.dz||0)+p.gz*1.6;
        p.flight=1.4;p.spin+=p.gx*3;
      }else{
        p.vx=p.gx*2+(f?.dx||0);
        p.vy=1+p.gy;p.vz=p.gz*2+(f?.dz||0);
      }
    }
    if(!f||f.mode==='throw'||f.mode==='drift'||f.mode==='rain'||f.mode==='fire')return;
    const x=f.x-p.x,y=f.y-p.y,z=f.z-p.z,d=Math.hypot(x,y,z);
    if(d>f.radius&&!p.held)return;
    const pull=1/(.71+.29*Math.cbrt(p.mass));
    const k=dt*f.strength*pull*Math.max(0,1-d/f.radius);
    if(f.mode==='vine'){
      if(!p.asleep)snare(p,dt,f.strength*Math.max(0,1-d/f.radius));
      return;
    }
    if(f.mode==='ice'){
      const drag=Math.exp(-5.65*k);
      p.spin*=drag*drag;p.vx*=drag;p.vz*=drag;return;
    }
    if(f.mode==='gather'){
      const a=1-Math.exp(-21*pull*dt),speed=Math.min(12*pull,55/Math.max(1,d));
      const r=clamp(f.radius*.09,.65,2.6);
      p.vx+=((x+r*(p.gx*cos-p.gz*sin))*speed-p.vx)*a;
      p.vz+=((z+r*(p.gx*sin+p.gz*cos))*speed-p.vz)*a;
      p.vy+=((y+r*p.gy)*speed-p.vy)*a;
      p.held=1;p.flight=0;
    }else if(f.mode==='whirl'){
      const spin=Math.min(4,(9+.87*f.radius)/Math.max(.5,Math.hypot(x,z)));
      p.vx+=(x*2+z*spin-p.vx)*5*k;
      p.vz+=(z*2-x*spin-p.vz)*5*k;
      p.vy+=56*k;p.spin+=5*k;
    }else if(f.mode==='lift')p.vy+=67*k;
    else if(f.mode==='crush')p.vy-=85*k;
    else if(f.mode==='push'){
      p.vx+=102*k*(f.dx||0);p.vy+=102*k*(f.dy||0);p.vz+=102*k*(f.dz||0);
    }else return;
    p.asleep=p.rest=0;
  }
  function pair(p,i){
    const x=Math.floor(p.x/CELL),z=Math.floor(p.z/CELL),cell=(x&63)+64*(z&63);
    // Only the occupied 3×3 neighbourhood is visited. The 6 m cell
    // exceeds the largest colliding diameter and every pair is seen once.
    for(let a=x-1;a<=x+1;a++)for(let b=z-1;b<=z+1;b++){
      for(let j=head[(a&63)+64*(b&63)];j>=0;j=next[j]){
        const q=parts[j];
        const dx=p.x-q.x,dy=p.y-q.y,dz=p.z-q.z,r=p.radius+q.radius;
        const s=dx*dx+dy*dy+dz*dz;
        // Revalidate support even between sleeping neighbours. The skin
        // covers the gap left by the previous positional correction.
        if((p.asleep||q.asleep)&&s<(r+.06)**2){
          if(dy>.035*r)p.support=true;
          if(dy<-.035*r)q.support=true;
        }
        if(p.asleep&&q.asleep)continue;
        if(s>r*r||s<.000001)continue;
        const d=Math.sqrt(s),nx=dx/d,ny=dy/d,nz=dz/d;
        const v=nx*(p.vx-q.vx)+ny*(p.vy-q.vy)+nz*(p.vz-q.vz);
        const share=q.mass/(p.mass+q.mass);
        if(v<0){
          if(-v*share>1.32&&p.asleep)p.asleep=p.rest=0;
          if(-v*(1-share)>1.32&&q.asleep)q.asleep=q.rest=0;
        }
        const k=p.asleep?0:q.asleep?1:share;
        const push=(r-d)*.81,bounce=Math.max(0,-v*1.16);
        p.x+=nx*push*k;p.y+=ny*push*k;p.z+=nz*push*k;
        q.x-=nx*push*(1-k);q.y-=ny*push*(1-k);q.z-=nz*push*(1-k);
        p.vx+=nx*bounce*k;p.vy+=ny*bounce*k;p.vz+=nz*bounce*k;
        q.vx-=nx*bounce*(1-k);q.vy-=ny*bounce*(1-k);q.vz-=nz*bounce*(1-k);
        if(ny>.06)p.support=true;
        if(ny<-.06)q.support=true;
      }
    }
    next[i]=head[cell];head[cell]=i;
  }
  function supportRadius(p){
    // The support radius changes when a broad slab rolls onto its edge.
    const a=2*(p.qx*p.qy+p.qz*p.qw)*p.rx,b=1-2*(p.qx*p.qx+p.qz*p.qz);
    const c=2*(p.qy*p.qz-p.qx*p.qw)*p.rz;
    const side=Math.sqrt(a*a+c*c);
    if(p.wood)return Math.abs(b)*p.ry+side;
    return Math.max(Math.abs(b)*p.ry*.91+side*.48,side*.83+Math.abs(b)*p.ry*.59);
  }
  function tick(dt,f,last){
    clock+=dt;
    const sin=Math.sin(clock*1.28),cos=Math.cos(clock*1.28);
    head.fill(-1);
    for(let i=0;i<count;i++){
      const p=parts[i];
      p.support=false;
      const h=w.spaceTime&&w.spaceTime.zone.scale!==1?Math.min(.04,dt*w.spaceTime.pace(p.x,p.y,p.z)):dt;
      const gravity=w.gravity?.sites.length?w.gravity.weight(p.x,p.z):1;
      if(gravity<0)p.asleep=p.rest=0;
      if(f||p.held)fieldForce(p,f,h,sin,cos);
      if(!p.asleep){
        if(!p.held)p.vy-=h*gravity*(p.flight>0?5.5:15);
        q.set(p.qx,p.qy,p.qz,p.qw);
        rotation.setFromAxisAngle(axis.set(p.ax,p.ay,p.az),p.spin*h);
        q.premultiply(rotation).normalize();
        p.qx=q.x;p.qy=q.y;p.qz=q.z;p.qw=q.w;
        moveBody(w,p,h,supportRadius(p));
      }
      if(!p.held&&!p.flight)pair(p,i);
    }
    moving=captured=0;
    for(let i=0;i<count;i++){
      const p=parts[i];
      if(p.asleep){
        if(p.support||p.buoyant||p.y<=p.bed+supportRadius(p)+.07)continue;
        // A lower stone may have been lifted by a power without changing
        // a single vertex in the heightfield.
        p.asleep=p.rest=0;
      }
      if(p.held){captured++;moving++;if(last)write(p);continue;}
      const bed=rigidBed(w,p),floor=bed+supportRadius(p);
      if(p.y<=floor){
        const force=clamp(-p.vy*.07*Math.cbrt(p.mass),0,1);
        if(!p.onIce&&bed>=(w.water?.level(p.x,p.z)??0)&&force>impact){impact=force;contact=p;}
        p.y=floor;p.support=true;p.flight=0;
        if(p.vy<0)p.vy*=-.19;
        // Ground slope biases the recoil, giving larger pieces a short
        // downhill roll before friction stops them.
        if(!p.onIce){
          const k=.066*Math.min(10,p.vy+.53)*dt*10;
          p.vx+=k*(w.height(p.x-1,p.z)-w.height(p.x+1,p.z));
          p.vz+=k*(w.height(p.x,p.z-1)-w.height(p.x,p.z+1));
        }
      }
      // Once an end touches down, torque tips the shaft toward the bed.
      // Floating logs trim to the waterline and can ride a later current.
      let leveling=false;
      if(p.wood&&(p.support||p.buoyant)){
        const tilt=clamp(1-2*(p.qx*p.qx+p.qz*p.qz),-1,1);
        const dx=2*(p.qx*p.qy-p.qz*p.qw),dz=2*(p.qy*p.qz+p.qx*p.qw);
        const h=Math.hypot(dx,dz);
        if(h>.001){p.ax=-dz/h;p.az=dx/h;}
        const slope=p.buoyant||p.onIce?0:clamp((w.height(p.x+dx,p.z+dz)-w.height(p.x-dx,p.z-dz))*.5,-.74,.74);
        const error=tilt-slope;
        if(Math.abs(error)>.034){
          p.spin+=(-5*error-p.spin)*(1-Math.exp(-dt*15));
          leveling=true;
        }
      }
      if(p.support){
        const grip=Math.exp(-dt*(p.onIce?.72:14.91));
        p.vx*=grip;p.vz*=grip;if(!leveling)p.spin*=Math.exp(-dt*(p.onIce?1.6:20.55));
        if(!leveling&&Math.abs(p.vy)<.91&&Math.abs(p.vx)+Math.abs(p.vz)<(p.onIce?.18:1.57))p.rest+=dt;
        else p.rest=0;
      }else if(p.vy<-1)p.rest=0;
      if(p.rest>.16){p.asleep=1;p.bed=bed;p.vx=p.vy=p.vz=p.spin=0;}
      else moving++;
      // A piece that sleeps on the first substep is skipped on the
      // second one. Publish its final transform before it goes dormant.
      if(last||p.asleep)write(p);
    }
  }
  const flow={x:0,z:0};
  let driftDelay=0;
  function step(dt,field){
    if(!count||dt<=0)return;
    if(logs.count&&(driftDelay-=dt)<=0){
      driftDelay=.1;
      const water=w.water;
      if(water)for(let i=0;i<count;i++){
        const p=parts[i];if(!p.wood||!p.asleep)continue;
        if(water.frozen?.(p.x,p.z)?p.buoyant:
          driftWake(p,water,water.level(p.x,p.z),p.bed,supportRadius(p),flow)){
          p.asleep=p.rest=0;moving++;
        }
      }
    }
    // Editing a different part of the map must not disturb settled piles.
    if(bedVersion!==w.version||wetVersion!==w.water?.revision){
      bedVersion=w.version;wetVersion=w.water?.revision;
      for(let i=0;i<count;i++){
        const p=parts[i];
        if(p.asleep&&Math.abs(rigidBed(w,p)-p.bed)>.01){
          p.asleep=p.rest=0;moving++;
        }
      }
    }
    const f=field?.mode&&field.mode!=='idle'&&field.radius>0&&field.strength>0?field:null;
    if(!moving&&!f)return;
    impact=0;dustTime-=dt;
    const steps=dt>1/60?2:1;
    for(let i=0;i<steps;i++)tick(Math.min(dt/steps,1/30),f,i===steps-1);
    if(impact>.24&&dustTime<=0){
      dustTime=.12;w.dust?.(contact.x,contact.y,contact.z,impact);
    }
    flush();
  }
  function save(){
    const rows=[];
    for(let i=0;i<count;i++){
      const p=parts[i],row=keys.map(k=>p[k]);
      if(p.wood)row.push(p.wood);
      rows.push(row);
    }
    return {rows,serial,clock};
  }
  function restore(data){
    count=moving=captured=0;dustTime=0;repack=true;
    serial=data?.serial||0;clock=data?.clock||0;
    if(Array.isArray(data?.rows)){
      for(const row of data.rows){
        if(count===LIMIT)break;
        if(!Array.isArray(row)||!row.every(Number.isFinite))continue;
        if(row.length!==keys.length&&(row.length!==keys.length+1||![1,2].includes(row[keys.length])))continue;
        const p=parts[count];
        p.wood=row[keys.length]||0;p.buoyant=0;
        for(let j=0;j<keys.length;j++)p[keys[j]]=row[j];
        if(!p.asleep)moving++;
        else{
          p.bed=rigidBed(w,p);
          // The persisted rows predate the water model. Reconstruct the
          // floating state instead of changing the save format.
          if(p.wood&&w.water&&!w.water.frozen?.(p.x,p.z)&&p.y>p.bed+supportRadius(p)+.015&&
             w.water.level(p.x,p.z)>p.bed)p.buoyant=1;
        }
        if(p.held)captured++;
        count++;
      }
    }
    flush();
  }
  function dispose(){
    if(w.breakWood===breakWood)delete w.breakWood;
    scene.remove(logs);logs.dispose();logs.geometry.dispose();
    scene.remove(mesh);mesh.dispose();mesh.geometry.dispose();mesh.material.dispose();
  }
  return {blast,step,save,restore,dispose,logs,get count(){return count;},
    get moving(){return moving;},get captured(){return captured;}};
}
