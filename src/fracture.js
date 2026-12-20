import {moveBody,rigidBed,snare} from './throw.js';

// The fine ejecta are particles. This single instanced batch carries the
// larger pieces that keep their mass, collide, and can be picked up again.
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

export function createFracture(T,scene,w){
  const mesh=new T.InstancedMesh(rock(T,w.biome),
    new T.MeshStandardMaterial({vertexColors:true,roughness:1}),LIMIT);
  mesh.name='Fracture';mesh.visible=false;mesh.count=0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.boundingSphere=new T.Sphere(new T.Vector3(),0);
  scene.add(mesh);
  const up=new T.Vector3(0,1,0),axis=new T.Vector3(),q=new T.Quaternion(),rotation=new T.Quaternion();
  const transform=new T.Object3D(),tint=new T.Color();
  const parts=Array.from({length:LIMIT},(_,i)=>{
    const u=(i*.61803399)%1*2-1,s=Math.sqrt(1-u*u);
    return {gx:s*Math.cos(i*2.4),gy:u,gz:s*Math.sin(i*2.4),bed:0};
  });
  const head=new Int16Array(64*64),next=new Int16Array(LIMIT);
  let count=0,moving=0,captured=0,serial=0,clock=0,dirty=false,dustTime=0;
  let impact=0,contact=null,bedVersion=w.version,wetVersion=w.water?.revision;
  function write(p,i,color=false){
    transform.position.set(p.x,p.y,p.z);
    transform.scale.set(p.rx,p.ry,p.rz);
    transform.quaternion.set(p.qx,p.qy,p.qz,p.qw);
    transform.updateMatrix();
    mesh.setMatrixAt(i,transform.matrix);
    if(color)mesh.setColorAt(i,tint.setScalar(p.brightness));
    const b=mesh.boundingSphere;
    if(!i&&color)b.center.copy(transform.position);
    b.radius=Math.max(b.radius,transform.position.distanceTo(b.center)+4);
    dirty=true;
  }
  function flush(withColor=false){
    mesh.visible=!!count;mesh.count=count;
    if(!dirty)return;
    mesh.instanceMatrix.needsUpdate=true;
    if(withColor&&mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    dirty=false;
  }
  function slot(){
    if(count<LIMIT)return count++;
    // Recycle only dormant chips. A held projectile must never disappear
    // because another explosion occurred elsewhere in the world.
    for(let i=0;i<count;i++){
      const k=(serial+i)%count;
      if(parts[k].asleep)return k;
    }
    return -1;
  }
  function blast(x,y,z,r,force=1){
    if(!(r>0&&force>0&&Number.isFinite(x+y+z+r+force)))return 0;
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
      const index=slot();if(index<0)break;
      const p=parts[index],a=serial++*2.39996323;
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
      write(p,index,true);made++;moving++;
    }
    // Magic supplies the initial dust cloud. This solver emits the
    // individual landing puffs, gated by the largest impulse in a step.
    if(made)flush(true);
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
    if(!f||f.mode==='throw'||f.mode==='drift')return;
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
      p.vx+=(x*2+z*4-p.vx)*5*k;
      p.vz+=(z*2-x*4-p.vz)*5*k;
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
        const q=parts[j];if(p.asleep&&q.asleep)continue;
        const dx=p.x-q.x,dy=p.y-q.y,dz=p.z-q.z,r=p.radius+q.radius;
        const s=dx*dx+dy*dy+dz*dz;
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
    return Math.max(Math.abs(b)*p.ry*.91+side*.48,side*.83+Math.abs(b)*p.ry*.59);
  }
  function tick(dt,f){
    clock+=dt;
    const sin=Math.sin(clock*1.28),cos=Math.cos(clock*1.28);
    head.fill(-1);
    for(let i=0;i<count;i++){
      const p=parts[i];
      p.support=false;
      if(f||p.held)fieldForce(p,f,dt,sin,cos);
      if(!p.asleep){
        if(!p.held)p.vy-=dt*(p.flight>0?5.5:15);
        q.set(p.qx,p.qy,p.qz,p.qw);
        rotation.setFromAxisAngle(axis.set(p.ax,p.ay,p.az),p.spin*dt);
        q.premultiply(rotation).normalize();
        p.qx=q.x;p.qy=q.y;p.qz=q.z;p.qw=q.w;
        moveBody(w,p,dt,supportRadius(p));
      }
      if(!p.held&&!p.flight)pair(p,i);
    }
    moving=captured=0;
    for(let i=0;i<count;i++){
      const p=parts[i];if(p.asleep)continue;
      if(p.held){captured++;moving++;write(p,i);continue;}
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
      if(p.support){
        const grip=Math.exp(-dt*(p.onIce?.72:14.91));
        p.vx*=grip;p.vz*=grip;p.spin*=Math.exp(-dt*(p.onIce?1.6:20.55));
        if(Math.abs(p.vy)<.91&&Math.abs(p.vx)+Math.abs(p.vz)<(p.onIce?.18:1.57))p.rest+=dt;
        else p.rest=0;
      }else if(p.vy<-1)p.rest=0;
      if(p.rest>.16){p.asleep=1;p.bed=bed;p.vx=p.vy=p.vz=p.spin=0;}
      else moving++;
      write(p,i);
    }
  }
  function step(dt,field){
    if(!count||dt<=0)return;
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
    for(let i=0;i<steps;i++)tick(Math.min(dt/steps,1/30),f);
    if(impact>.24&&dustTime<=0){
      dustTime=.12;w.dust?.(contact.x,contact.y,contact.z,impact);
    }
    flush();
  }
  function save(){
    const rows=[];
    for(let i=0;i<count;i++)rows.push(keys.map(k=>parts[i][k]));
    return {rows,serial,clock};
  }
  function restore(data){
    count=moving=captured=0;dustTime=0;
    serial=data?.serial||0;clock=data?.clock||0;
    if(Array.isArray(data?.rows)){
      for(const row of data.rows){
        if(count===LIMIT)break;
        if(!Array.isArray(row)||row.length!==keys.length||!row.every(Number.isFinite))continue;
        const p=parts[count];
        for(let j=0;j<keys.length;j++)p[keys[j]]=row[j];
        if(!p.asleep)moving++;
        else p.bed=rigidBed(w,p);
        if(p.held)captured++;
        write(p,count++,true);
      }
    }
    flush(true);
  }
  function dispose(){
    scene.remove(mesh);mesh.dispose();mesh.geometry.dispose();mesh.material.dispose();
  }
  return {blast,step,save,restore,dispose,get count(){return count;},
    get moving(){return moving;},get captured(){return captured;}};
}
