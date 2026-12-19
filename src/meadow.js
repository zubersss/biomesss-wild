import {attribute,uniform,vec2,vec3,mix,sin,smoothstep,texture,cameraPosition,normalViewGeometry,varying} from 'three/tsl';
import {expandPairs} from './grid.js';
import {createTrees} from './trees.js';
import {sunflowers} from './sunflowers.js';

const tau=Math.PI*2;
const saturate=x=>Math.max(0,Math.min(1,x));
function hash(x,z,s){
  let h=Math.imul(x,73856093)^Math.imul(z,19349663)^s;
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)/4294967296;
}

// Both the rooted tufts and the terrain use the same moisture field.
export function grassTint(x,z){
  const fold=Math.sin(.037*x+.071*z)+.52*Math.sin(.14*x-.089*z);
  return saturate(.24+.23*Math.sin(.029*x-.015*z+.8*fold)+.15*fold+.09*Math.sin(.07*x+.084*z));
}
function pollen(x,z){
  const hollow=Math.sin(.098*x+.106*z)+.54*Math.sin(.272*x-.126*z);
  // Ribbons follow folds of the valley. Broad quiet areas separate the colour banks.
  const swale=Math.cos(x*.185+z*.25+1.44*hollow);
  const garden=Math.max(0,1-Math.abs(508-z+1.3*Math.sin(x*.62))*.35)*saturate(2-Math.abs(x-512)*.2);
  return saturate(.18+.25*hollow+.53*swale+.10*Math.cos(.55*x-.17*z)+garden*.96);
}

// Signed horizontal bend and the remaining fraction of stems and petals.
// Updated only during a disturbance or recovery. A single vertex lookup
// lets different distances and newly streamed detail inherit the same cut.
export function createRoots(T,w,emit=(...args)=>w.petals?.(...args)){
  const n=(w.cols||513)-1,rows=(w.rows||513)-1
  const data=new Uint8Array(n*rows*4),active=[],listed=new Uint8Array(n*rows),edited=new Set()
  const window=n===512?data:new Uint8Array(512*512*4)
  let ox=0,oz=0
  const growth=new Uint8Array(n*rows);
  for(let k=0;k<data.length;k+=4){data[k]=data[k+1]=128;data[k+2]=data[k+3]=255;}
  const map=new T.DataTexture(window,512,512)
  map.wrapS=map.wrapT=T.RepeatWrapping
  function sync(k){
    const x=k%n,z=k/n|0
    if(x<ox||x>=ox+512||z<oz||z>=oz+512)return
    const m=4*((x&511)+512*(z&511))
    for(let i=0;i<4;i++)window[m+i]=data[k*4+i]
  }
  function follow(p){
    if(window===data)return
    const x=Math.min(n-512,Math.max(0,Math.round((p.x-512)/128)*64))
    const z=Math.min(rows-512,Math.max(0,Math.round((p.z-512)/128)*64))
    if(ox===x&&oz===z)return
    ox=x;oz=z;refresh()
  }
  function refresh(){
    if(window!==data)for(let j=oz;j<oz+512;j++){
      const k=4*(j*n+ox),base=(j&511)*2048,shift=(ox&511)*4
      window.set(data.subarray(k,k+2048-shift),base+shift)
      if(shift)window.set(data.subarray(k+2048-shift,k+2048),base)
    }
    map.needsUpdate=true
  }
  refresh()
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  let count=0,elapsed=0;
  function brush(x,z,r,force,mode,dx=0,dz=0){
    if(!(force>0 && r>0))return;
    let calls=0;
    const whirl=mode==='whirl',wind=whirl||mode==='push';
    const bloom=mode==='bloom'||mode==='giant';
    const remove=mode==='gather'||mode==='lift'||mode==='fire'||mode==='damage'||bloom;
    if(!wind&&mode!=='wake'&&!remove&&mode!=='crush'&&mode!=='throw')return;
    const reach=Math.max(2,r),gain=Math.min(1,force);
    for(let j=Math.max(0,Math.floor((z-reach)/2));j<=Math.min(rows-1,(z+reach)/2);j++){
      for(let i=Math.max(0,Math.floor((x-reach)/2));i<=Math.min(n-1,(x+reach)/2);i++){
        const a=i*2+1,b=j*2+1,u=a-x,v=b-z,d=Math.sqrt(u*u+v*v),k=j*n+i,m=4*k;
        const weight=saturate((1-d/reach)*2.15)*gain;
        if(weight<.02)continue;
        if(mode!=='wake')edited.add(k);
        if(bloom){
          data[m+2]=data[m+3]=255;
          growth[k]=Math.max(growth[k],mode==='giant'?2:1);sync(k);
          continue;
        }
        if(wind||mode==='wake'||mode==='crush'||mode==='throw'){
          const vx=whirl?-v:(dx||dz)?dx:u,vz=whirl?u:(dx||dz)?dz:v;
          const len=126*weight/Math.max(.001,Math.sqrt(vx*vx+vz*vz));
          data[m]=Math.round(128+vx*len);data[m+1]=Math.round(128+vz*len);
          if(!listed[k]){listed[k]=1;active[count++]=k;}
        }
        if(remove)data[m+2]=Math.max(0,data[m+2]-Math.ceil(weight*(mode==='damage'?420:72)));
        if(remove||wind){
          const prev=data[m+3];
          data[m+3]=Math.max(0,prev-Math.ceil(weight*(wind?68:128)));
          if(calls<2&&prev>138&&data[m+3]<=138&&pollen(a,b)>.34&&w.biome!=='dunes'&&w.biome!=='snow'){
            const y=w.height(a,b);
            if(y>.35&&!w.clearAt(a,b)){
              emit(a,y+1,b,flowerColor(a,b),Math.ceil(9+weight*25));calls++;
            }
          }
        }
        sync(k)
      }
    }
    map.needsUpdate=true;
  }
  function step(dt,f){
    elapsed+=dt;
    if(elapsed<1/15)return;
    if(count){
      // Small bends recover promptly. A flattened patch stays down longer.
      for(let j=count-1;j>=0;j--){
        const k=active[j],m=4*k,dx=data[m]-128,dz=data[m+1]-128;
        const d=Math.sqrt(dx*dx+dz*dz),q=Math.max(0,1-elapsed*(3.4-.019*d));
        if(d<4||q===0){listed[k]=0;active[j]=active[--count];data[m]=data[m+1]=128;}
        else{data[m]=Math.round(128+dx*q);data[m+1]=Math.round(128+dz*q);}
        sync(k)
      }
      map.needsUpdate=true;
    }
    elapsed=0;
    if(f&&f.mode!=='idle'&&Math.abs(f.y-w.height(f.x,f.z))<f.radius+5)
      brush(f.x,f.z,f.radius,f.strength,f.mode,f.dx,f.dz);
  }
  function save(){
    const changes=[];
    for(const i of edited){
      const k=i*4;
      if(data[k+2]!==255||data[k+3]!==255||growth[i])
        changes.push(i,data[k+2]+256*data[k+3]+65536*growth[i]);
    }
    return changes;
  }
  function restore(changes=[]){
    count=0;edited.clear();growth.fill(0);listed.fill(0);
    for(let k=0;k<data.length;k+=4){data[k]=data[k+1]=128;data[k+2]=data[k+3]=255;}
    for(let i=0;i<changes.length;i+=2){
      const index=changes[i],val=changes[i+1];
      if(!Number.isInteger(index)||index<0||index>=growth.length||!Number.isInteger(val)||val<0||val>196607)continue;
      data[4*index+2]=val&255;data[4*index+3]=(val>>8)&255;growth[index]=val>>16;edited.add(index);
    }
    refresh();
  }
  return {map,follow,brush,step,save,restore,growth,wave:uniform(new T.Vector4(0,0,-20,0)),remaining:k=>data[4*k+3]};
}

const blooms=[0xff354a,0xff6344,0xffbd26,0xfff1c1,0xa1afff,0xfb6ba7];
function flowerColor(x,z){
  const phase=Math.sin(x*.104+z*.143)+Math.cos(.18*x-.061*z)+.32*Math.sin(z*.43+x*.12);
  return blooms[Math.max(0,Math.min(5,Math.floor(3+phase*1.38)))];
}

// Shape colour channels store a shade, petal weight and centre weight.
// All blades pivot around their own roots. The flowers put up a bent
// stalk, a pair of opposite leaves and a cup of tapered folded petals.
function plant(T,flower,lod){
  const mesh=new T.InstancedBufferGeometry(),vertices=[],normals=[],color=[],faces=[];
  function pt(x,y,z,shade,bloom=0,eye=0){
    vertices.push(x,y,z);color.push(shade,bloom,eye);
    const a=Math.atan2(z,x); normals.push(.34*Math.cos(a),.94,.34*Math.sin(a));
    return vertices.length/3-1;
  }
  function ribbon(a,x,z,h,width,reach,curved){
    const c=Math.cos(a),s=Math.sin(a);
    const row=(y,t,r,w)=>pt(x+c*reach*t*t-s*w,y*h-.05,z+s*reach*t*t+c*w,r);
    let i=row(0,0,.39,-width),j=row(0,0,.47,width);
    if(curved){
      const l=row(.62,.66,.96,-width*.74),r=row(.62,.66,1.12,width*.74);
      faces.push(i,j,l,l,j,r);i=l;j=r;
    }
    faces.push(i,j,row(1,1,1.41,0));
  }
  if(!flower){
    const n=[5,4,3][lod];
    for(let i=0;i<n;i++){
      const a=i*2.39996,r=[.12,.32,.86][lod]*(i+1)/n;
      ribbon(a,r*Math.cos(a),r*Math.sin(a),.73+.28*Math.cos(i*4.81),
        [.044,.135,.39][lod],[.20,.38,.68][lod],lod===0);
    }
  }else{
    const h=lod===2?.52:1.21;
    if(lod<2)ribbon(.2,0,0,h+.09,lod?.043:.017,.066,false);
    if(!lod){
      for(const dir of [-1,1]){
        const y=dir>0?.48:.70,k=pt(.025,y,0,.72);
        pt(dir*.17,y+.14,-.1,.94);pt(dir*.17,y+.1,.07,1.12);pt(dir*.31,y+.16,-.03,1.24);
        faces.push(k,k+1,k+2,k+1,k+2,k+3);
      }
    }
    const n=[8,5,4][lod],radius=[.186,.287,.57][lod];
    const petal=(a,r,y,shade,t=1)=>pt(.065+r*Math.cos(a)*radius,h+radius*(y+.43*r*Math.sin(a)),
      .014+r*Math.sin(a)*radius,shade,t,1-t);
    const heart=petal(0,0,.24,1,0);
    for(let i=0;i<n;i++){
      const a=i*tau/n,r=1+.09*Math.sin(i*8.1);
      if(!lod){
        const root=petal(a-.45*tau/n,.27,.06,.76);
        const end=petal(a+.45*tau/n,.27,.06,.88);
        const left=petal(a-.35,r,.19,.95),right=petal(a+.33,r,.25,1.28);
        const point=petal(a,r+.12,.34,1.18);
        faces.push(heart,root,end,root,end,left,left,end,right,left,right,point);
      }else{
        const left=petal(a-.51,r,.14,1.1),right=petal(a+.51,r,.21,1.22);
        faces.push(heart,left,right);
      }
    }
  }
  mesh.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  mesh.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  mesh.setAttribute('ink',new T.Float32BufferAttribute(color,3));
  mesh.setIndex(faces);
  return mesh;
}

function surface(T,time,roots,flower,lo,hi,biome){
  const m=new T.MeshLambertNodeMaterial({side:T.DoubleSide});
  const root=attribute('plantRoot','vec4'),bed=attribute('plantBed','vec4'),ink=attribute('ink','vec3');
  const p=attribute('position','vec3'),xz=root.xz;
  const dist=root.xyz.sub(cameraPosition).length();
  const fade=smoothstep(hi*.74,hi,dist).oneMinus().mul(lo?smoothstep(lo*.56,lo,dist):smoothstep(.64,1.71,xz.sub(cameraPosition.xz).length()));
  const effect=texture(roots.map,xz.div(1024)).level(0);
  const lean=effect.xy.mul(255).sub(128).div(126);
  const wave=sin(xz.x.mul(.26).add(xz.y.mul(.146)).sub(time.mul(1.48))
    .add(sin(xz.y.mul(.35).add(xz.x.mul(.12)).sub(time.mul(.64)))));
  const curl=sin(xz.y.mul(1.02).sub(time.mul(2.43)).add(xz.x.mul(.47)).add(wave));
  const crest=smoothstep(.31,1,wave.add(curl.mul(.19)));
  // A radial compression wave follows a traveller crossing a bed or a
  // life spell. Both LODs agree on world phase and arrival time.
  const offset=xz.sub(roots.wave.xy),range=offset.length()
  const age=time.sub(roots.wave.z).max(0)
  const pulse=smoothstep(0,2.85,range.sub(age.mul(8.6)).abs()).oneMinus()
    .mul(smoothstep(0,2.5,age).oneMinus()).mul(roots.wave.w)
  const gust=wave.mul(.14).add(.17).add(crest.mul(.25)).add(curl.mul(.047));
  const rot=vec2(p.x.mul(bed.x).sub(p.z.mul(bed.y)),p.x.mul(bed.y).add(p.z.mul(bed.x)));
  const bend=lean.add(offset.div(range.max(1)).mul(pulse).mul(.67)).add(vec2(gust,gust.mul(.38).add(curl.mul(.13)))).mul(p.y.mul(p.y)).mul(flower?.54:1);
  const drop=lean.dot(lean).mul(.72).oneMinus();
  const bloom=flower?mix(1,effect.w,ink.y.add(ink.z)):1;
  const height=root.w.mul(fade).mul(effect.z).mul(bloom);
  const side=rot.add(bend);
  m.positionNode=root.xyz.add(vec3(side.x,p.y.mul(drop),side.y).mul(height));
  const pigment=biome==='dunes'?mix(vec3(.215,.097,.037),vec3(.46,.35,.09),bed.z):
    biome==='snow'?mix(vec3(.23,.28,.37),vec3(.68,.52,.31),bed.z):
    biome==='jungle'?mix(vec3(.01,.135,.095),vec3(.07,.32,.11),bed.z):
    mix(vec3(.029,.255,.129),vec3(.46,.385,.10),bed.z);
  const tip=smoothstep(.31,1.03,p.y);
  const straw=mix(pigment.mul(vec3(.56,.67,.95)),pigment.add(vec3(.079,.11,.018)),tip);
  let tint=straw.mul(ink.x).mul(bed.w).mul(wave.mul(.12).add(.96)).add(vec3(.18,.155,.045).mul(crest.mul(tip)));
  if(flower){
    tint=mix(tint,attribute('petal','vec3').mul(ink.x).mul(1.49),ink.y);
    tint=mix(tint,vec3(.44,.143,.021),ink.z);
  }
  m.colorNode=varying(tint.add(vec3(.28,.19,.05).mul(tip).mul(pulse)));
  m.normalNode=normalViewGeometry;
  return m;
}

// A moving square reuses the same slot for each world cell modulo its
// width. Only the entering strips are sampled on a move. The entire square
// fades within the covered radius, so a replaced slot is already invisible.
function layer(T,scene,w,time,roots,flower,index,n,spacing,lo,hi){
  const g=plant(T,flower,index),m=surface(T,time,roots,flower,lo,hi,w.biome);
  const attr=(name,size)=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(n*n*size),size);
    g.setAttribute(name,a);a.setUsage(T.DynamicDrawUsage);return a;
  };
  const root=attr('plantRoot',4),bed=attr('plantBed',4),petal=flower?attr('petal',3):null;
  const tint=new T.Color(),mesh=new T.Mesh(g,m);
  mesh.name=(flower?'Wildflowers ':'Tall grass ')+index;
  mesh.receiveShadow=index!==2;
  // Keep only live planting sites in the draw. Replacing a sparse slot
  // swaps its last neighbour into the gap, without copying the whole ring.
  const slots=new Int32Array(n*n).fill(-1),owner=new Int32Array(n*n);
  g.instanceCount=0;
  g.boundingSphere=new T.Sphere(new T.Vector3(),hi+180);
  scene.add(mesh);
  let left=-1e6,top=-1e6,revision=-1,repair=0;
  function sample(i,j){
    const key=((i%n+n)%n)+n*((j%n+n)%n),seed=flower?79:37;
    const x=(i+.08+.84*hash(i,j,seed))*spacing,z=(j+.08+.84*hash(i,j,seed+1))*spacing;
    const y=x<1||z<1||x>=w.size-1||z>=w.depth-1?-1:w.height(x,z);
    const dry=grassTint(x,z),r=hash(i,j,seed+3);
    const growth=roots.growth[(x>>1)+(w.cols-1)*(z>>1)];
    let size=.71+.46*r-.16*dry;
    if(!flower)size*=.76+.10*pollen(x,z);
    if(y<.27||w.clearAt(x,z)||y>103||Math.abs(w.height(x+1,z)-y)>.83||Math.abs(w.height(x,z+1)-y)>.83)size=0;
    if(!growth&&w.biome==='dunes'){
      const colony=pollen(x,z)
      size*=y<4&&r<.55?.46:colony>.46&&r>.31?.42+.47*colony:0
    }
    if(w.biome==='jungle'&&!flower)size*=1.24;
    if(!growth&&w.biome==='snow')size*=y<26&&r<.27?.47:0;
    if(flower){
      if(!growth&&hash(i,j,99)>pollen(x,z)*(w.biome==='jungle'?.29:index===2?.70:1.14))size=0;
      if(!growth&&(w.biome==='dunes'||w.biome==='snow'))size=0;
      size*=growth===2?1.84:1.09;
    }
    let k=slots[key];
    if(!size){
      if(k>=0){
        const end=--g.instanceCount;
        if(k!==end){
          root.copyAt(k,root,end);bed.copyAt(k,bed,end);if(petal)petal.copyAt(k,petal,end);
          owner[k]=owner[end];slots[owner[k]]=k;
        }
        slots[key]=-1;
      }
      return;
    }
    if(k<0){k=g.instanceCount++;slots[key]=k;owner[k]=key;}
    if(flower){
      tint.setHex(w.biome==='jungle'?(r<.15?0xffd255:0xe6276d):flowerColor(x,z));petal.setXYZ(k,tint.r,tint.g,tint.b);
    }
    const a=tau*hash(i,j,seed+2);
    root.setXYZW(k,x,y,z,size);bed.setXYZW(k,Math.cos(a),Math.sin(a),dry,.83+.31*r);
  }
  function step(p){
    const y=w.height(p.x,p.z);
    mesh.visible=p.y-y<hi+Math.min(135,hi*.26+14);
    if(!mesh.visible)return;
    const snap=index===2?2:4;
    const x=Math.floor(p.x/(spacing*snap))*snap-n/2,z=Math.floor(p.z/(spacing*snap))*snap-n/2;
    const moved=x!==left||z!==top;
    if(w.version!==revision){revision=w.version;if(!repair)repair=n;}
    if(!moved&&!repair)return;
    const reset=Math.abs(x-left)>=n||Math.abs(z-top)>=n;
    if(reset){
      for(let j=z;j<z+n;j++)for(let i=x;i<x+n;i++)sample(i,j);
      repair=0;
    }else{
      if(x!==left)for(let j=z;j<z+n;j++)for(let i=x>left?left+n:x;i<(x>left?x+n:left);i++)sample(i,j);
      if(z!==top)for(let j=z>top?top+n:z;j<(z>top?z+n:top);j++)for(let i=x;i<x+n;i++)sample(i,j);
      if(repair){
        const end=Math.max(0,repair-8);
        for(let j=end;j<repair;j++)for(let i=0;i<n;i++)sample(x+i,z+j);
        repair=end;
      }
    }
    left=x;top=z;
    g.boundingSphere.center.set(p.x,y,p.z);
    root.needsUpdate=bed.needsUpdate=true;
    if(petal)petal.needsUpdate=true;
  }
  function refresh(x,z,r){
    if(!r){left=top=-1e6;return;}
    for(let j=Math.max(top,Math.floor((z-r)/spacing));j<Math.min(top+n,Math.ceil((z+r)/spacing));j++)
      for(let i=Math.max(left,Math.floor((x-r)/spacing));i<Math.min(left+n,Math.ceil((x+r)/spacing));i++)sample(i,j);
    root.needsUpdate=bed.needsUpdate=true;
    if(petal)petal.needsUpdate=true;
  }
  return {step,mesh,refresh,dispose(){scene.remove(mesh);m.dispose();g.dispose();}};
}

export function createMeadow(T,scene,world){
  let bursts=0,trail=0,lastChime=-1;
  function emit(x,y,z,color,count){if(bursts++<2)world.petals?.(x,y,z,color,count);}
  const roots=createRoots(T,world,emit),time=uniform(0),trees=createTrees(T,scene,world,time,emit);
  const layers=[];
  const add=(...a)=>layers.push(layer(T,scene,world,time,roots,...a));
  const thin=world.biome==='dunes'||world.biome==='snow';
  add(false,0,thin?52:92,thin?.78:.41,0,16);
  add(false,1,thin?60:108,thin?1.96:1.1,16,52);
  if(!thin)add(false,2,96,3.6,52,156);
  add(true,0,60,.72,0,19);
  add(true,1,86,1.55,19,62);
  if(!thin)add(true,2,144,7.4,62,490);
  if(world.biome==='prairie')layers.push(sunflowers(T,scene,world,time,roots));
  const counts={get trees(){return trees.count;},plants:layers.length};
  return {
    counts,
    step(dt,t,p,f){
      time.value=t;roots.follow(p);roots.step(dt,f);
      const speed=Math.hypot(p.vx||0,p.vz||0);
      if(speed>1.2&&p.y-world.height(p.x,p.z)<2.8&&!p.swimming){
        trail+=speed*dt;
        if(trail>.68){
          trail%=.68;
          roots.brush(p.x,p.z,3.8,.83,'wake');
          const x=p.x+p.vx/speed,z=p.z+p.vz/speed,y=world.height(x,z);
          const k=(x>>1)+(world.cols-1)*(z>>1);
          const density=roots.growth[k]?1:thin?0:pollen(x,z);
          if(y>.36&&density>.24&&!world.clearAt(x,z)&&roots.remaining(k)>80){
            const ink=flowerColor(x,z)
            world.drift?.(x,y+.86,z,ink,Math.ceil(density*10),p.vx,p.vz)
            if(density>.52&&t>lastChime+.39){
              lastChime=t;world.chime?.(blooms.indexOf(ink))
              if(t-roots.wave.value.z>1.17)roots.wave.value.set(x,z,t,.83)
            }
          }
        }
      }
      for(const ring of layers)ring.step(p);
      trees.step(dt,t,p,f);
      bursts=0;
    },
    damage(x,y,z,radius,force=1){
      if(Math.abs(y-world.height(x,z))<radius+2)roots.brush(x,z,radius,force,'damage');
      trees.damage(x,y,z,radius,force);
    },
    bloom(x,z,radius,giant=false){
      roots.wave.value.set(x,z,time.value,1)
      roots.brush(x,z,radius,1,giant?'giant':'bloom');
      for(const ring of layers)ring.refresh?.(x,z,radius+2);
      trees.bloom(x,z,radius,giant);
    },
    save(){return {biome:world.biome,cols:world.cols,roots:roots.save(),trees:trees.save()};},
    restore(state){
      roots.wave.value.w=0
      const data=state?.biome===world.biome?state:null;
      roots.restore(data&&!data.cols?expandPairs(data.roots,512,world.cols-1):data?.roots);trees.restore(data?.trees);
      for(const ring of layers)ring.refresh?.();
    },
    dispose(){
      for(const ring of layers)ring.dispose();
      roots.map.dispose();trees.dispose();
    }
  };
}
