import {attribute,uniform,vec2,vec3,color,mix,sin,smoothstep,texture,cameraPosition,normalViewGeometry,varying} from 'three/tsl';
import {expandPairs} from './grid.js';
import {createTrees} from './trees.js';
import {sunflowers} from './sunflowers.js';
import {thinLeaves} from './leaf-light.js';
import {meadowWave,meadowBands} from './meadow-wave.js';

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
  const bands=meadowBands(n,rows,growth);
  const frost=new Map();
  let snowVersion=0;
  function frozenAt(x,z){return !!frost.size&&frost.has((x>>1)+n*(z>>1));}
  function thaw(k){if(frost.delete(k))snowVersion++;}
  function seed(job,x,z){
    const x0=Math.max(0,x/2-8),x1=Math.min(n,x/2+8);
    const z0=Math.max(0,z/2-8),z1=Math.min(rows,z/2+8);
    let upload=false,changed=false;
    for(let j=z0;j<z1;j++){
      const d=job.r*job.r-(2*j+1-job.z)**2;
      if(d<0)continue;
      for(let i=x0;i<x1;i++){
        if((2*i+1-job.x)**2>d)continue;
        const k=j*n+i,m=k*4;
        if(frost.size)thaw(k);
        if(data[m]!==128||data[m+1]!==128||data[m+2]!==255||data[m+3]!==255){
          data[m]=data[m+1]=128;data[m+2]=data[m+3]=255;
          sync(k);
          if(i>=ox&&i<ox+512&&j>=oz&&j<oz+512)upload=true;
        }
        const v=job.giant?2:1;
        if(growth[k]<v){growth[k]=v;changed=true;}
        if(edited.size)edited.delete(k);
      }
      bands.dirty(j);
    }
    if(upload)map.needsUpdate=true;
    return changed;
  }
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
    const bloom=mode==='bloom'||mode==='giant',wet=mode==='wet';
    let touched=false;
    const remove=mode==='gather'||mode==='lift'||mode==='fire'||mode==='damage'||bloom;
    if(!wet&&!wind&&mode!=='wake'&&!remove&&mode!=='crush'&&mode!=='throw'&&mode!=='ice')return;
    const reach=Math.max(2,r),gain=Math.min(1,force);
    for(let j=Math.max(0,Math.floor((z-reach)/2));j<=Math.min(rows-1,(z+reach)/2);j++){
      for(let i=Math.max(0,Math.floor((x-reach)/2));i<=Math.min(n-1,(x+reach)/2);i++){
        const a=i*2+1,b=j*2+1,u=a-x,v=b-z,d=Math.sqrt(u*u+v*v),k=j*n+i,m=4*k;
        const weight=saturate((1-d/reach)*2.15)*gain;
        if(weight<.02)continue;
        if(mode==='ice'){
          if(!data[m+2])continue;
          const seconds=Math.ceil(8+10*weight),prior=frost.get(k)||0;
          if(!prior){
            if(frost.size>=4096)thaw(frost.keys().next().value);
            snowVersion++;
          }
          frost.set(k,Math.max(prior,seconds));continue;
        }
        if(frost.size&&frost.has(k)){
          // A first pulse warms the ice. A wind cannot strip the petals
          // underneath it. Gravity or an actual strike shears the crust.
          if(mode==='fire'){
            const left=frost.get(k)-2.4*weight;
            if(left>0)frost.set(k,left);
            else thaw(k);
            continue;
          }
          if(wet||wind||mode==='wake')continue;
          if(!bloom&&calls<2&&w.height(a,b)>.35){
            emit(a,w.height(a,b)+.7,b,0xb2f2ff,11);calls++;
          }
          thaw(k);
        }
        if(wet){
          // Rain returns stems first. It cannot introduce a non-native
          // species or restore a felled tree like the stronger Bloom spell.
          if(data[m+2]===255&&data[m+3]===255)continue;
          data[m+2]=Math.min(255,data[m+2]+Math.ceil(weight*52));
          if(data[m+2]>100)data[m+3]=Math.min(255,data[m+3]+Math.ceil(weight*34));
          if(data[m+2]===255&&data[m+3]===255&&!growth[k])edited.delete(k);
          sync(k);touched=true;continue;
        }
        touched=true;
        if(remove||wind)edited.add(k);
        if(bloom){
          data[m]=data[m+1]=128;data[m+2]=data[m+3]=255;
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
          data[m+3]=data[m+2]===0?0:Math.max(0,prev-Math.ceil(weight*(wind?68:128)));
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
    if(touched)map.needsUpdate=true;
  }
  function step(dt,f){
    elapsed+=dt;
    if(elapsed<1/15)return;
    if(frost.size)for(const k of frost.keys()){
      const next=frost.get(k)-elapsed;
      if(next>0)frost.set(k,next);
      else thaw(k);
    }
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
  function restore(changes=[],cold=[],wide){
    count=0;edited.clear();growth.fill(0);listed.fill(0);
    bands.restore(wide);
    frost.clear();snowVersion++;
    if(Array.isArray(cold))for(const entry of cold){
      if(!Array.isArray(entry)||frost.size>=4096)continue;
      const [i,life]=entry;
      if(Number.isInteger(i)&&i>=0&&i<growth.length&&Number.isFinite(life)&&life>0)
        frost.set(i,Math.min(18,life));
    }
    for(let k=0;k<data.length;k+=4){data[k]=data[k+1]=128;data[k+2]=data[k+3]=255;}
    for(let i=0;i<changes.length;i+=2){
      const index=changes[i],val=changes[i+1];
      if(!Number.isInteger(index)||index<0||index>=growth.length||!Number.isInteger(val)||val<0||val>196607)continue;
      data[4*index+2]=val&255;data[4*index+3]=(val>>8)&255;growth[index]=val>>16;edited.add(index);
    }
    refresh();
  }
  return {map,follow,brush,step,save,restore,growth,seed,bands,frozenAt,get snowVersion(){return snowVersion;},
    cold:()=>Array.from(frost),wave:uniform(new T.Vector4(0,0,-20,0)),moon:uniform(0),weather:uniform(0),remaining:k=>Math.min(data[4*k+2],data[4*k+3])};
}

// Field poppy, apricot, buttercup, flax, cornflower and campion.
const blooms=[0xc64943,0xdd794d,0xeab648,0xece2c2,0x94a2cb,0xc87888];
function flowerColor(x,z){
  const phase=Math.sin(x*.104+z*.143)+Math.cos(.18*x-.061*z)+.32*Math.sin(z*.43+x*.12);
  return blooms[Math.max(0,Math.min(5,Math.floor(3+phase*1.38)))];
}

// Shape channels store shade, then either petal and centre weights or
// the root of a blade. This lets a wide tuft follow a hillside.
// All blades pivot around their own roots. The flowers put up a bent
// stalk, a pair of opposite leaves and a cup of tapered folded petals.
function plant(T,flower,lod,prairie){
  const mesh=new T.InstancedBufferGeometry(),vertices=[],normals=[],color=[],faces=[];
  function pt(x,y,z,shade,bloom=0,eye=0){
    vertices.push(x,y,z);color.push(shade,bloom,eye);
    const a=Math.atan2(z,x); normals.push(.34*Math.cos(a),.94,.34*Math.sin(a));
    return vertices.length/3-1;
  }
  function ribbon(a,x,z,h,width,reach,curved,twist=0){
    const c=Math.cos(a),s=Math.sin(a);
    const row=(y,t,r,w)=>{
      const side=w+twist*t*t*t;
      return pt(x+c*reach*t*t-s*side,y*h-.054,z+s*reach*t*t+c*side,r,flower?0:x,flower?0:z);
    };
    let i=row(0,0,.39,-width),j=row(0,0,.47,width);
    if(curved){
      const l=row(.62,.66,.96,-width*.74),r=row(.62,.66,1.12,width*.74);
      faces.push(i,j,l,l,j,r);i=l;j=r;
    }
    faces.push(i,j,row(1,1,1.41,0));
  }
  if(!flower&&prairie){
    // Several tapered blades share their bottom edge vertices. Spread
    // tips out of plane for an open silhouette through the wind. Three
    // curved guard leaves shelter the inner shoots at walking distance.
    // Near: narrow, close-spaced points with a long folded outer leaf.
    // As tips fall below a pixel, a broader fan covers the gaps between
    // the same ribbons of wind seen from overhead.
    const fans=[4,4,3][lod],width=[.043,.217,.85][lod];
    const length=[.226,.55,1.71][lod],radius=[.144,.439,1.53][lod];
    let blades=0;
    if(!lod)for(let i=0;i<3;i++){
      const a=i*2.15+.62;
      ribbon(a,.119*Math.cos(a),.119*Math.sin(a),1.04-.117*i,.025,.234+.056*i,true,.093*(i-1));
      blades++;
    }
    for(let i=0;i<fans;i++){
      const count=i===0||(!lod&&i<3)?3:2;
      const a=i*2.39996+.38,c=Math.cos(a),s=Math.sin(a);
      const r=radius*(i+.74)/fans,x=r*c,z=r*s;
      const high=[.988,1.095,1.18][lod]-.051*i;
      const foot=j=>{
        const side=(j-count*.5)*width;
        return pt(x-s*side,-.054,z+c*side,.47+.054*(j%2),x-s*side,z+c*side);
      };
      let left=foot(0);
      for(let j=0;j<count;j++){
        const right=foot(j+1),lean=Math.sin(i*4.22+j*2.35);
        const side=(j+.5-count*.5)*width,spread=side*1.59+lean*width*.35;
        const reach=length*(.82+.31*lean);
        const tip=pt(x+c*reach-s*spread,high*(.92+.145*Math.sin(blades*4.07)),
          z+s*reach+c*spread,1.3+.125*lean,x-s*side,z+c*side);
        faces.push(left,right,tip);left=right;blades++;
      }
    }
    mesh.userData.blades=blades;
  }else if(!flower){
    // Long folded outer leaves and narrow upright shoots occupy the
    // same draw. Ten blades every .325 m gives 94.7 blades per m².
    const n=[10,7,5][lod];
    mesh.userData.blades=n;
    for(let i=0;i<n;i++){
      const a=i*2.39996,q=(i+1)/n,r=[.16,.38,1.06][lod]*q;
      const lean=Math.sin(i*4.81+.6);
      const h=.86+.21*lean-.12*q;
      ribbon(a,r*Math.cos(a),r*Math.sin(a),h,[.026,.082,.265][lod]*(1+.32*q),
        [.238,.4,.74][lod]*(.45+.71*q),!lod&&i<5,.117*lean);
    }
  }else{
    const h=lod===2?.77:1.21;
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
        const root=petal(a-.49*tau/n,.25,.06,.84);
        const end=petal(a+.49*tau/n,.25,.06,.96);
        const left=petal(a-.37,r*.85,.28,.94),right=petal(a+.31,r*.85,.35,1.18);
        const point=petal(a,r+.12,.5+.18*Math.sin(i*4.3),1.24);
        const fold=petal(a,.69,.12,1.12);
        faces.push(heart,root,end,root,end,fold,root,fold,left,fold,end,right,left,fold,point,fold,right,point);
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

function surface(T,time,roots,flower,lo,hi,biome,leafLight){
  const m=new T.MeshLambertNodeMaterial({side:T.DoubleSide});
  const root=attribute('plantRoot','vec4'),bed=attribute('plantBed','vec4'),ink=attribute('ink','vec3');
  const local=attribute('position','vec3'),xz=root.xz;
  const prairie=!flower&&biome==='prairie';
  const dist=root.xyz.sub(cameraPosition).length();
  // Spread the transition across successive tufts. Varying the cutover
  // prevents a bright, synchronised ring that follows the camera uphill.
  const reach=dist.mul(bed.x.mul(.03).add(1.03));
  const rise=lo?smoothstep(lo*(prairie?.60:.59),lo*(prairie?.84:.97),reach)
    :smoothstep(.68,1.83,xz.sub(cameraPosition.xz).length());
  const fade=smoothstep(hi*(prairie?.76:.75),hi,reach).oneMinus().mul(rise);
  const effect=texture(roots.map,xz.div(1024)).level(0);
  // Collapse torn petals at the disk, keeping partially plucked flowers
  // connected to their stems. Vary spread and cup by the local soil.
  let p=local;
  if(flower){
    const base=vec3(.065,lo>20?.77:1.21,.014);
    const spread=bed.w.mul(.92).add(bed.z.mul(.27)).add(.025);
    const cup=bed.w.mul(-1.28).add(2.61).add(bed.z.mul(.43));
    const shape=vec3(spread,cup,spread).mul(effect.w);
    p=mix(local,base.add(local.sub(base).mul(shape)),ink.y.add(ink.z));
  }
  const lean=effect.xy.mul(255).sub(128).div(126);
  const wave=sin(xz.x.mul(.26).add(xz.y.mul(.146)).sub(time.mul(1.48))
    .add(sin(xz.y.mul(.35).add(xz.x.mul(.12)).sub(time.mul(.64)))));
  // Short eddies would flicker between distant sites. Keep only the
  // travelling front where the tiny ripples are below sampling density.
  const distant=prairie&&lo>20;
  const middle=prairie&&lo>0&&!distant;
  const settle=middle?smoothstep(16,30,dist):null;
  let curl=distant?wave.mul(.22):sin(xz.y.mul(1.02).sub(time.mul(2.43)).add(xz.x.mul(.47)).add(wave));
  if(middle)curl=mix(curl,wave.mul(.22),settle);
  const crest=smoothstep(.31,1,wave.add(curl.mul(.19)));
  // A radial compression wave follows a traveller crossing a bed or a
  // life spell. Both LODs agree on world phase and arrival time.
  const offset=xz.sub(roots.wave.xy),range=offset.length()
  const age=time.sub(roots.wave.z).max(0)
  const pulse=smoothstep(0,2.85,range.sub(age.mul(8.6)).abs()).oneMinus()
    .mul(smoothstep(0,2.5,age).oneMinus()).mul(roots.wave.w)
  let ripple=distant?wave.mul(.12):sin(xz.x.mul(2.07).add(xz.y.mul(.84)).sub(time.mul(4.2)).add(bed.y.mul(.48)));
  if(middle)ripple=mix(ripple,wave.mul(.12),settle);
  const gust=wave.mul(.145).add(.175).add(crest.mul(.206)).add(curl.mul(.05)).add(ripple.mul(.036))
    .mul(roots.weather.mul(.68).add(1));
  const rot=vec2(p.x.mul(bed.x).sub(p.z.mul(bed.y)),p.x.mul(bed.y).add(p.z.mul(bed.x)));
  // The unused sign of the existing instance height carries the frost
  // bit. Reuse it at every distance without another texture lookup.
  const cold=root.w.negate().mul(32).clamp(0,1);
  const push=lean.add(offset.div(range.max(1)).mul(pulse).mul(.67))
    .add(vec2(gust,gust.mul(.38).add(curl.mul(.13)))).mul(cold.mul(-.88).add(1));
  const pressure=push.dot(push);
  // A crossing pulse and a spell can coincide. Curve towards the
  // combined pressure without stretching the blade to twice its size.
  const bend=prairie?push.mul(p.y.mul(p.y)).div(pressure.max(1).sqrt()):push.mul(p.y.mul(p.y)).mul(flower?.54:1);
  const drop=prairie?pressure.mul(.52).add(lean.dot(lean).mul(.15)).oneMinus().max(.19):
    lean.dot(lean).mul(.72).add(pulse.mul(.16)).add(gust.mul(gust).mul(.19)).oneMinus().max(.16);
  // Scaling width and height together otherwise squares the fade and
  // briefly exposes soil in the handover. Only correct the LOD coverage,
  // leaving gravity, cuts and recovery entirely under the roots field.
  const coverage=prairie?fade.sqrt():fade;
  let height=root.w.abs().mul(coverage).mul(effect.z);
  if(distant)height=height.mul(smoothstep(90,185,dist).mul(-.22).add(1));
  const side=rot.add(bend);
  let level=p.y.mul(drop);
  if(prairie){
    // Inverse-rotate the packed hillside gradient into tuft space.
    // All vertices of a blade rise from the same point on the slope.
    const g=bed.w.mul(1/2048);
    const slope=vec2(g.fract().mul(2),g.floor().mul(1/1024)).sub(1);
    const localSlope=vec2(slope.x.mul(bed.x).add(slope.y.mul(bed.y)),slope.y.mul(bed.x).sub(slope.x.mul(bed.y)));
    level=level.add(localSlope.dot(ink.yz));
  }
  m.positionNode=root.xyz.add(vec3(side.x,level,side.y).mul(height));
  const tip=smoothstep(.31,1.03,p.y);
  let tint;
  if(prairie){
    // Keep the shaded bases deep, then open the whole sward into
    // yellow-green glints on the moving wave. As separate shoots become
    // subpixel, converge on the same broad colour banks as the terrain.
    const bank=mix(color(0x4d712f),color(0xa89545),bed.z);
    const sun=mix(color(0x94aa52),color(0xdec579),bed.z);
    const glint=crest.mul(.61).add(.29).add(ripple.mul(.096));
    const blade=mix(bank,sun,glint.mul(tip)).mul(ink.x.mul(.74).add(.16));
    const mass=mix(bank,sun,wave.mul(.197).add(.25));
    const matching=smoothstep(9,76,dist);
    tint=mix(blade,mass,matching.mul(.94)).mul(root.w.abs().mul(.24).add(.81));
  }else{
    const pigment=biome==='dunes'?mix(vec3(.162,.095,.042),vec3(.39,.296,.105),bed.z):
      biome==='snow'?mix(vec3(.154,.18,.16),vec3(.39,.295,.152),bed.z):
      biome==='jungle'?mix(vec3(.031,.099,.04),vec3(.167,.247,.067),bed.z):
      mix(vec3(.085,.177,.048),vec3(.353,.303,.081),bed.z);
    const straw=mix(pigment.mul(vec3(.53,.6,.78)),pigment.add(vec3(.037,.042,.013)),tip);
    const subpixel=smoothstep(14,66,dist);
    const leaf=flower?straw.mul(ink.x):mix(straw.mul(ink.x),pigment.mul(1.13),subpixel.mul(.89));
    tint=leaf.mul(bed.w).mul(wave.mul(.089).add(.92)).add(vec3(.055,.046,.011).mul(crest.mul(tip)));
    if(flower){
      const petals=attribute('petal','vec3');
      tint=mix(tint,petals.mul(ink.x).mul(.94),ink.y);
      tint=mix(tint,vec3(.33,.132,.021),ink.z);
    }else{
      const shine=tip.mul(crest.mul(.64).add(.28)).mul(ripple.mul(.18).add(.92));
      tint=tint.add(vec3(.053,.046,.019).mul(shine));
    }
  }
  const rime=vec3(.52,.79,.93).mul(tip.mul(.41).add(.54));
  // Dampness darkens the cuticle. Moonlight cools highlights through
  // the ordinary sky and direct light, leaving unlit flowers in shadow.
  const wet=roots.weather.mul(-.16).add(1);
  const pale=mix(tint,tint.mul(.8).add(vec3(.022,.025,.029)),roots.moon.mul(.68));
  m.colorNode=varying(mix(pale.add(vec3(.093,.07,.025).mul(tip).mul(pulse)).mul(wet),rime,cold.mul(.83)));
  if(lo<20){
    const light=leafLight&&!flower?varying(mix(leafLight.fresh,leafLight.straw,bed.z)):null;
    thinLeaves(T,m,(flower?ink.y:tip).mul(cold.oneMinus()),light);
  }
  m.normalNode=normalViewGeometry;
  return m;
}

// A moving square reuses the same slot for each world cell modulo its
// width. Only the entering strips are sampled on a move. The entire square
// fades within the covered radius, so a replaced slot is already invisible.
function layer(T,scene,w,time,roots,flower,index,n,spacing,lo,hi){
  const prairie=!flower&&w.biome==='prairie';
  const g=plant(T,flower,index,prairie),m=surface(T,time,roots,flower,lo,hi,w.biome,scene.userData.leaf);
  const attr=(name,size)=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(n*n*size),size);
    g.setAttribute(name,a);return a;
  };
  const root=attr('plantRoot',4),bed=attr('plantBed',4),petal=flower?attr('petal',3):null;
  const tint=new T.Color(),mesh=new T.Mesh(g,m);
  mesh.name=(flower?'Wildflowers ':'Tall grass ')+index;
  mesh.receiveShadow=index!==2;
  // Cache the entire square on the CPU. Every recull packs just the
  // visible subset into the old instanced buffers, with no reallocations.
  const stride=flower?11:8,sites=new Float32Array(n*n*stride);
  g.instanceCount=0;
  g.boundingSphere=new T.Sphere(new T.Vector3(),hi+180);
  scene.add(mesh);
  let left=-1e6,top=-1e6,revision=-1,dirty=false,culled=false,snowVersion=-1;
  // The Prairie and Jungle assign blade size from the seed and tint,
  // independent of elevation. Snow and dunes also test altitude.
  const fixedSize=!flower&&(w.biome==='prairie'||w.biome==='jungle');
  // Maximum displacement of each prairie fan, including slope, full
  // flattening and the 0.7 m camera move allowed between reculls.
  const margin=prairie?[2.5,3.37,6.75][index]:0;
  // Report whether the compacted buffers could have changed. Losing a
  // previously occupied site matters as much as gaining a new one.
  function sample(i,j,terrain=false){
    const key=((i%n+n)%n)+n*((j%n+n)%n),seed=flower?79:37;
    const x=(i+.08+.84*hash(i,j,seed))*spacing,z=(j+.08+.84*hash(i,j,seed+1))*spacing;
    const off=key*stride,previous=sites[off+3];
    sites[off+3]=0;
    if(x<1||z<1||x>=w.size-1||z>=w.depth-1)return !!previous;
    const y=w.height(x,z);
    if(y<.27||w.clearAt(x,z)||y>103)return !!previous;
    const dx=w.height(x+1,z)-y,dz=w.height(x,z+1)-y;
    if(Math.abs(dx)>.83||Math.abs(dz)>.83)return !!previous;
    // Two 11-bit signed slopes in the existing float slot. The old
    // brightness variation follows height and needs no separate data.
    const slope=prairie?Math.round((1+dx)*1024)+2048*Math.round((1+dz)*1024):0;
    if(terrain&&fixedSize&&previous){
      sites[off+3]=previous;
      if(sites[off+1]===Math.fround(y)&&(!prairie||sites[off+7]===slope))return false;
      if(prairie)sites[off+7]=slope;
      sites[off+1]=y;
      return true;
    }
    const dry=grassTint(x,z),r=hash(i,j,seed+3);
    const growth=roots.growth[(x>>1)+(w.cols-1)*(z>>1)];
    let size=.71+.46*r-.16*dry;
    if(!flower)size*=prairie?.889+.104*pollen(x,z):.76+.10*pollen(x,z);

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
    if(!size)return !!previous;
    if(flower){
      tint.setHex(w.biome==='jungle'?(r<.15?0xdfba67:0xbb5161):flowerColor(x,z));
      tint.toArray(sites,off+8);
    }
    const a=tau*hash(i,j,seed+2);
    sites[off]=x;sites[off+1]=y;sites[off+2]=z;sites[off+3]=size;
    sites[off+4]=Math.cos(a);sites[off+5]=Math.sin(a);sites[off+6]=dry;sites[off+7]=prairie?slope:.83+.31*r;
    return true;
  }
  function compact(view){
    culled=!!view;
    const planes=view?.frustum.planes;
    // Pad by the longest animated stem, camera movement between reculls,
    // and the arc swept by the camera's angular threshold at this LOD.
    const pad=(flower?5.2:2.8)+hi*.092;
    const sweep=.0401/hi;
    // Match the per-site shader cutover. A camera may move by .7 m
    // between reculls, at most .742 m in the scaled reach metric.
    const limit=(hi+.78)**2,near=Math.max(0,lo*(prairie?.60:.59)-.78)**2;
    const eye=view?.eye;
    let k=0;
    next:for(let off=0;off<sites.length;off+=stride){
      const size=sites[off+3];
      if(!size)continue;
      const x=sites[off],y=sites[off+1],z=sites[off+2];
      if(eye){
        const d=(eye.x-x)**2+(eye.y-y)**2+(eye.z-z)**2;
        const scale=1.03+.03*sites[off+4],reach=d*scale*scale;
        if(reach>limit||reach<near)continue;
        // At most .0801 radians of camera rotation. (hi²+d)/(2*hi)
        // bounds the actual distance without a square root per site.
        const bound=prairie?margin+sweep*(hi*hi+d):pad;
        for(let j=0;j<6;j++){
          const plane=planes[j],normal=plane.normal;
          if(normal.x*x+normal.y*y+normal.z*z+plane.constant < -bound)continue next;
        }
      }
      root.setXYZW(k,x,y,z,roots.frozenAt(x,z)?-size:size);
      bed.setXYZW(k,sites[off+4],sites[off+5],sites[off+6],sites[off+7]);
      if(petal)petal.setXYZ(k,sites[off+8],sites[off+9],sites[off+10]);
      k++;
    }
    g.instanceCount=k;
    for(const attr of [root,bed,petal]){
      if(!attr||!k)continue;
      attr.clearUpdateRanges();attr.addUpdateRange(0,k*attr.itemSize);attr.needsUpdate=true;
    }
    dirty=false;
  }
  function step(p,view,edits){
    const y=w.height(p.x,p.z);
    mesh.visible=p.y-y<hi+Math.min(135,hi*.26+14);
    if(!mesh.visible)return;
    const snap=index===2?2:4,eye=view?.eye||p;
    const x=Math.round(eye.x/(spacing*snap))*snap-n/2,z=Math.round(eye.z/(spacing*snap))*snap-n/2;
    const moved=x!==left||z!==top;
    const change=w.version!==revision;
    const reset=Math.abs(x-left)>=n||Math.abs(z-top)>=n||
      (change&&(!edits||revision!==edits.revision));
    if(reset){
      for(let j=z;j<z+n;j++)for(let i=x;i<x+n;i++)sample(i,j);
    }else if(moved){
      if(x!==left)for(let j=z;j<z+n;j++)for(let i=x>left?left+n:x;i<(x>left?x+n:left);i++)sample(i,j);
      if(z!==top)for(let j=z>top?top+n:z;j<(z>top?z+n:top);j++)for(let i=x;i<x+n;i++)sample(i,j);
    }
    left=x;top=z;revision=w.version;
    if(change&&!reset){
      const rows=w.terrainRows;
      const valid=rows&&rows.first<=rows.last&&rows.version===revision&&rows.revision===edits.revision;
      refresh(edits.x,edits.z,edits.r,valid?rows:null);
    }
    if(reset||moved||dirty||view?.changed||culled!==!!view||roots.snowVersion!==snowVersion)compact(view);
    snowVersion=roots.snowVersion;
    g.boundingSphere.center.set(eye.x,eye.y,eye.z);
  }
  function refresh(x,z,r,rows,growthOnly=false){
    if(growthOnly&&fixedSize)return 0;
    if(!r){left=top=-1e6;return;}
    const a=Math.max(top,Math.floor((z-r)/spacing)),b=Math.min(top+n,Math.ceil((z+r)/spacing));
    const c=Math.max(left,Math.floor((x-r)/spacing)),d=Math.min(left+n,Math.ceil((x+r)/spacing));
    if(a>=b||c>=d)return 0;
    for(let j=a;j<b;j++){
      let from=c,to=d;
      if(rows){
        // An edited sample affects the adjacent 2 m triangles plus
        // the 1 m slope probe. Use the full jittered cell footprint.
        const first=Math.max(rows.first,Math.ceil((j*spacing-3)*.5));
        const last=Math.min(rows.last,Math.floor(((j+1)*spacing+3)*.5));
        let low=Infinity,high=-Infinity;
        for(let k=first;k<=last;k++)if(rows.low[k]<=rows.high[k]){
          low=Math.min(low,rows.low[k]);high=Math.max(high,rows.high[k]);
        }
        if(low>high)continue;
        from=Math.max(c,Math.floor((2*low-3)/spacing));
        to=Math.min(d,Math.ceil((2*high+3)/spacing));
      }
      for(let i=from;i<to;i++)if(sample(i,j,!!rows))dirty=true;
    }
    return (b-a)*(d-c);
  }
  return {step,mesh,refresh,dispose(){scene.remove(mesh);m.dispose();g.dispose();}};
}

export function createMeadow(T,scene,world){
  let bursts=0,trail=0,lastChime=-1;
  function emit(x,y,z,color,count){if(bursts++<2)world.petals?.(x,y,z,color,count);}
  const roots=createRoots(T,world,emit),time=uniform(0),trees=createTrees(T,scene,world,time,emit,roots.weather);
  const layers=[];
  const add=(...a)=>layers.push(layer(T,scene,world,time,roots,...a));
  const thin=world.biome==='dunes'||world.biome==='snow';
  const prairie=world.biome==='prairie';
  // Keep the close buffer at 96². Shortening the two inner cells gives
  // 185 and 11.5 physical blades/m² without adding a render pass.
  const close=prairie?11.82:14,mid=prairie?51.4:50;
  add(false,0,thin?56:96,thin?.60:prairie?.275:.325,0,close);
  add(false,1,thin?68:prairie?122:118,thin?1.68:prairie?.884:.92,close,mid);
  if(!thin)add(false,2,122,prairie?4.45:3.25,mid,prairie?262:188);
  add(true,0,60,.72,0,19);
  add(true,1,86,1.55,19,62);
  if(!thin)add(true,2,128,7.4,62,435);
  if(world.biome==='prairie')layers.push(sunflowers(T,scene,world,time,roots));
  function repair(job,x,z,first){
    // Structure parts and tunnel cells have their own sparse repair
    // routes. Visit the 2 m terrain vertices in the same order as roots.
    if(first){
      if(world.structures?.repair(job.x,job.z,job.r))world.version++;
      world.strata?.blast(job.x,world.height(job.x,job.z),job.z,job.r,true);
    }
    if(!world.heights||!world.base)return 0;
    const n=world.cols,x0=Math.max(0,x/2-8),x1=Math.min(n,x/2+8);
    const z0=Math.max(0,z/2-8),z1=Math.min(world.rows,z/2+8);
    let count=0;
    for(let j=z0;j<z1;j++){
      const d=job.r*job.r-(2*j-job.z)**2;
      if(d<0)continue;
      for(let i=x0;i<x1;i++){
        const k=j*n+i;
        if(world.heights[k]===world.base[k]||(2*i-job.x)**2>d)continue;
        world.heights[k]=world.base[k];world.mark(k);count++;
      }
    }
    if(count)world.version++;
    return count;
  }
  const wave=meadowWave(world,(job,tile,index)=>{
    const {x,z}=tile;
    let cost=job.repair?repair(job,x,z,index===0)*24:0;
    if(roots.seed(job,x,z)){
      for(const ring of layers)if(ring.refresh)cost+=ring.refresh(x,z,16,null,true);
    }
    const giant=job.giant&&index%job.interval===0&&(x-job.x)**2+(z-job.z)**2<=job.r*job.r;
    trees.bloom(x,z,23,giant,job);
    return cost;
  });
  // Both the view and dirty region are shared by all six grass/flower
  // layers. Keep one spare metre around the eye during camera movement.
  const view={frustum:new T.Frustum(),eye:new T.Vector3(),angles:new T.Quaternion()};
  const matrix=new T.Matrix4();
  let aspect=0,revision=-1;
  function frustum(camera){
    if(!camera?.isPerspectiveCamera){aspect=0;return null;}
    view.changed=view.eye.distanceToSquared(camera.position)>.49||
      Math.abs(view.angles.dot(camera.quaternion))<.9992||aspect!==camera.aspect;
    if(view.changed){
      camera.updateMatrixWorld();
      matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      view.frustum.setFromProjectionMatrix(matrix,camera.coordinateSystem,camera.reversedDepth);
      view.eye.copy(camera.position);view.angles.copy(camera.quaternion);aspect=camera.aspect;
    }
    return view;
  }
  function editBounds(){
    if(world.version===revision)return null;
    const previous=revision;revision=world.version;
    if(!world.changed?.size){
      const edits=world.lastTerrainEdit;
      return edits&&edits.version===revision&&edits.revision===previous?edits:null;
    }
    let left=Infinity,top=Infinity,right=-Infinity,end=-Infinity;
    for(const k of world.changed){
      const x=k%world.cols*2,z=Math.floor(k/world.cols)*2;
      left=Math.min(left,x);top=Math.min(top,z);right=Math.max(right,x);end=Math.max(end,z);
    }
    return {x:(left+right)*.5,z:(top+end)*.5,r:3+Math.max(right-left,end-top)*.5,revision:previous};
  }
  const counts={get trees(){return trees.count;},plants:layers.length};
  return {
    counts,
    nourish(x,z,r){
      roots.brush(x,z,r,1,'wet');
      trees.nourish(x,z,r);
    },
    night(level){roots.moon.value=saturate(level);},
    step(dt,t,p,f,camera){
      roots.weather.value=saturate(scene.userData.weather||0);
      time.value=t;roots.follow(p);roots.step(dt,f);
      if(dt>0&&wave.pending)wave.step();
      const speed=Math.hypot(p.vx||0,p.vz||0);
      if(speed>1.2&&p.y-world.height(p.x,p.z)<2.8&&!p.swimming){
        trail+=speed*dt;
        if(trail>.68){
          trail%=.68;
          roots.brush(p.x,p.z,3.8,.83,'wake');
          const x=p.x+p.vx/speed,z=p.z+p.vz/speed,y=world.height(x,z);
          const k=(x>>1)+(world.cols-1)*(z>>1);
          const density=roots.growth[k]?1:thin?0:pollen(x,z);
          if(x>=1&&z>=1&&x<world.size-1&&z<world.depth-1&&y>.36&&density>.24&&!world.clearAt(x,z)&&roots.remaining(k)>80&&!roots.frozenAt(x,z)){
            const ink=flowerColor(x,z)
            world.drift?.(x,y+.86,z,ink,Math.ceil(density*10),p.vx,p.vz)
            if(density>.52&&t>lastChime+.39){
              lastChime=t;world.chime?.(blooms.indexOf(ink))
              if(t-roots.wave.value.z>1.17)roots.wave.value.set(x,z,t,.83)
            }
          }
        }
      }
      const visible=frustum(camera),edits=editBounds();
      for(const ring of layers)ring.step(p,visible,edits);
      trees.step(dt,t,p,f,visible);
      bursts=0;
    },
    scorch(x,y,z,radius,force){
      roots.brush(x,z,radius,force,'fire');
      trees.scorch(x,y,z,radius,force);
    },
    damage(x,y,z,radius,force=1,kind,dx,dz){
      if(Math.abs(y-world.height(x,z))<radius+2)roots.brush(x,z,radius,force,'damage');
      trees.damage(x,y,z,radius,force,kind,dx,dz);
    },
    bloom(x,z,radius,giant=false){
      roots.wave.value.set(x,z,time.value,1)
      roots.brush(x,z,radius,1,giant?'giant':'bloom');
      for(const ring of layers)ring.refresh?.(x,z,radius+2);
      trees.bloom(x,z,radius,giant);
    },
    wideBloom(x,z,radius,id){
      if(!wave.add(x,z,radius,id))return false;
      roots.wave.value.set(x,z,time.value,1);
      return true;
    },
    get growing(){return wave.pending>0;},
    save(){
      const data={biome:world.biome,cols:world.cols,roots:roots.save(),cold:roots.cold(),trees:trees.save()};
      const wide=roots.bands.save();
      if(wide)data.wide=wide;
      if(wave.pending)data.waves=wave.save();
      return data;
    },
    restore(state){
      roots.wave.value.w=0;lastChime=-1;trail=0;revision=-1
      const data=state?.biome===world.biome?state:null;
      roots.restore(data&&!data.cols?expandPairs(data.roots,512,world.cols-1):data?.roots,data?.cold,data?.wide);
      wave.restore(data?.waves);
      trees.restore(data?.trees);
      for(const ring of layers)ring.refresh?.();
    },
    dispose(){
      for(const ring of layers)ring.dispose();
      roots.map.dispose();trees.dispose();
    }
  };
}
