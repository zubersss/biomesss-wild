// Heights are metres, indexed by z first. All simulation, picking and
// destruction use this same grid, including when there is no renderer.
import {watershed} from './watershed.js'
import { Structures, town, lookouts } from './structures.js';

import {WIDTH,DEPTH,COLS as N,ROWS,expandPairs} from './grid.js'
const LAST=N-1, END=ROWS-1;
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
function smooth(a,b,x){
  const u=clamp((x-a)/(b-a),0,1);
  return u*u*(3-2*u);
}
function hash(x,z,seed){
  let h=Math.imul(x,374761393)^Math.imul(z,668265263)^seed;
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/2147483648-1;
}
function noise(x,z,scale,seed){
  x/=scale;z/=scale;
  const i=Math.floor(x),j=Math.floor(z);
  const u=smooth(i,i+1,x),v=smooth(j,j+1,z);
  return (1-v)*((1-u)*hash(i,j,seed)+u*hash(i+1,j,seed))+
    v*((1-u)*hash(i,j+1,seed)+u*hash(i+1,j+1,seed));
}

function landscape(biome){
  const heights=new Float32Array(N*ROWS);
  const desert=biome==='dunes',snow=biome==='snow',jungle=biome==='jungle';
  const seed=snow?3907:desert?2718:jungle?8221:137;
  for(let j=0;j<ROWS;j++){
    const z=j*2;
    const river=1730+320*Math.sin(z*.004)+135*Math.sin(z*.009+1.4)
    const bankScale=1/Math.hypot(1,1.28*Math.cos(z*.004)+1.215*Math.cos(z*.009+1.4))
    for(let i=0;i<N;i++){
      const x=i*2,dx=x-512,dz=z-486,r=Math.sqrt(dx*dx+dz*dz);
      const broad=noise(x,z,130,seed),fold=noise(x,z,53,seed+3);
      const fine=noise(x,z,18,seed+15),edge=noise(x,z,7,seed+93);
      const range=smooth(110,395,r+fold*37);
      const peak=1-Math.abs(noise(x+fold*24,z+broad*35,108,seed+12));
      const ridges=peak*peak*(snow?121:desert?51:71)+broad*31+fold*22+fine*8+edge*3;
      const hills=smooth(37,120,r)*(10+19*broad+8*fold+1.7*fine+.3*edge);
      const ripple=desert?Math.sin(z*.14+x*.062+fold*1.9)+.54*Math.sin(z*.236+x*.12):0;
      let h=8+.52*Math.sin(x*.1+z*.043)+.39*Math.sin(z*.16)+.3*fine+
        hills+range*(21+ridges)+ripple*(.32+smooth(18,104,r)*4.3);
      // A long scalloped shore bends into the view from the right.
      const sx=(x-584+.28*(z-462))/50,sz=(z-462)/64;
      const lake=Math.sqrt(sx*sx+sz*sz)+fine*.064+edge*.019;
      const shore=smooth(.66,1.25,lake);
      h=(-6+3.6*lake)*(1-shore)+h*shore;
      if(jungle)h+=smooth(65,170,r)*(.6+fold)*11;
      // A braided watershed beyond the old basin. Low floodplains give
      // way to broken shelves, a lakes district and high alpine spines.
      if(x>1024||z>1024){
        const macro=noise(x+fold*52,z+broad*90,450,seed+41);
        const valley=noise(x,z,277,seed+81);
        const high=smooth(-.29,.62,macro+.26*valley);
        const shelf=18+12*valley+9*broad+5*fold+1.7*fine+.55*edge;
        const crag=high*(40+ridges*(snow?1.65:1.32)+75*macro);
        const delta=Math.min(Math.abs(x-river+fold*17)*bankScale,Math.abs(z-2480-246*Math.sin(x*.004)+broad*29)*.8);
        const width=(desert?10:29)+19*(1+valley);
        const channel=smooth(width*.32,width*1.7+23,delta);
        // Give streams a shoulder. In the mountains a narrow channel
        // carved straight through the full ridge made a sheer wall.
        const rise=smooth(width*.93,width+298,delta)*smooth(-.69,-.07,valley+.14*fold)
        const outside=shelf+crag*rise+ripple*(3+4*high);
        const basin=smooth(-.81,-.42,valley+.14*fold+.05*fine);
        const land=-6+(outside+6)*channel*basin;
        h+=(land-h)*smooth(0,155,Math.max(x,z)-1024);
      }
      heights[j*N+i]=h;
    }
  }
  // Grade only the footprints. The winding lane between them still rises
  // and falls with the grass. No terrain rebuild is needed after damage.
  for(const b of [...town,...lookouts]){
    const level=b.level??Math.max(2,heights[b.x/2+b.z/2*N])
    const r=b.pad+5;
    for(let j=Math.floor((b.z-r)/2);j<=Math.ceil((b.z+r)/2);j++)
      for(let i=Math.floor((b.x-r)/2);i<=Math.ceil((b.x+r)/2);i++){
        const w=1-smooth(b.pad,b.pad+5,Math.hypot(i*2-b.x,j*2-b.z));
        const k=j*N+i;
        heights[k]+=(level-heights[k])*w;
      }
  }
  return heights;
}

export class World {
  constructor(biome='prairie'){
    this.biome=biome;this.size=WIDTH;this.depth=DEPTH;this.cols=N;this.rows=ROWS;
    this.changed=new Set();this.edited=new Set();this.rebuild=0;this.cell=2;this.version=0;
    this.base=landscape(biome);
    this.heights=this.base.slice();
    this.water=watershed(this);this.structures=new Structures(this);
  }
  mark(k){
    this.changed.add(k);this.edited.add(k);
  }
  attach(THREE,scene){this.structures.attach(THREE,scene);}
  dispose(){this.structures.dispose();}
  // Match the b–d diagonal of terrainIndices, including on crater walls.
  height(x,z){
    const u=clamp(.5*x,0,LAST),v=clamp(.5*z,0,END)
    const ix=Math.min(LAST-1,Math.floor(u)),iz=Math.min(END-1,Math.floor(v))
    const a=u-ix,b=v-iz,k=iz*N+ix,h=this.heights
    if(a+b<=1)return h[k]+a*(h[k+1]-h[k])+b*(h[k+N]-h[k])
    return h[k+N+1]+(1-a)*(h[k+N]-h[k+N+1])+(1-b)*(h[k+1]-h[k+N+1])
  }
  // Early saves enumerate trees in rejection-sampling order.
  seedHeight(x,z){
    const u=clamp(.5*x,0,LAST),v=clamp(.5*z,0,END);
    const ix=Math.min(LAST-1,Math.floor(u)),iz=Math.min(END-1,Math.floor(v));
    const a=u-ix,b=v-iz,k=iz*N+ix,h=this.heights;
    return (h[k]+a*(h[k+1]-h[k]))*(1-b)+(h[k+N]+a*(h[k+N+1]-h[k+N]))*b;
  }
  solidAt(x,z){return this.height(x,z);}
  clearAt(x,z){
    const keep=this.structures.summon;
    if(keep&&(x-keep.x)**2+(z-keep.z)**2<28)return true;
    if(x>1024||z>1024){
      for(const b of lookouts)if((x-b.x)**2+(z-b.z)**2<(b.pad+1)**2)return true
      return false
    }
    for(let i=0;i<town.length;i++){
      const b=town[i],dx=x-b.x,dz=z-b.z;
      if(dx*dx+dz*dz<(b.pad+.9)**2)return true;
    }
    return false;
  }
  hit(origin,dir,range=200,pad=0){return this.structures.hit(origin,dir,range,pad);}
  projectile(p,dt){return this.structures.projectile(p,dt);}
  pushOut(p,r=.4){return this.structures.pushOut(p,r);}
  slice(x,y,z,radius,dx=1,dz=0){return this.structures.slice(x,y,z,radius,dx,dz);}
  raise(x,z){
    if(!Number.isFinite(x+z))return null;
    const tower=this.structures.raise(clamp(x,4,WIDTH-4),clamp(z,4,DEPTH-4));
    this.version++;
    return tower;
  }
  repair(x,z,radius){
    if(!Number.isFinite(x+z+radius)||radius<=0)return 0;
    let count=0;
    for(let j=Math.max(0,Math.ceil((z-radius)/2));j<=Math.min(END,(z+radius)/2);j++)
      for(let i=Math.max(0,Math.ceil((x-radius)/2));i<=Math.min(LAST,(x+radius)/2);i++){
        const k=j*N+i;
        if((2*i-x)**2+(2*j-z)**2<=radius*radius&&this.heights[k]!==this.base[k]){
          this.heights[k]=this.base[k];this.mark(k);count++;
        }
      }
    count+=this.structures.repair(x,z,radius);
    if(count)this.version++;
    return count;
  }
  damage(x,y,z,radius,force=1){
    if(!(radius>0&&force>0&&Number.isFinite(x+y+z+radius+force)))return 0;
    const altitude=Math.max(0,y-this.height(x,z));
    const ground=force*(1-smooth(0,radius,altitude));
    if(ground>.001){
      const r=Math.max(2.9,Math.sqrt(radius*radius-altitude*altitude));
      const depth=Math.min(18,r*.38*ground);
      let moved=false;
      for(let j=Math.max(0,Math.floor((z-r)*.5));j<=Math.min(END,(z+r)*.5);j++){
        for(let i=Math.max(0,Math.floor((x-r)*.5));i<=Math.min(LAST,(x+r)*.5);i++){
          const d=((i*2-x)**2+(j*2-z)**2)/(r*r);
          if(d>=1)continue;
          const k=j*N+i;
          // Excavated bowl with a continuous, low ejecta rim.
          const delta=(1-d)**2*(2.72*d-1)*depth;
          // A tunnel floor may already be below the normal excavation
          // limit. A new impact must not lift it back up to that limit.
          const h=clamp(this.heights[k]+delta,Math.min(this.heights[k],this.base[k]-45),this.base[k]+10);
          if(h!==this.heights[k]){this.heights[k]=h;this.mark(k);moved=true;}
        }
      }
      if(moved)this.version++;
    }
    return this.structures.damage(x,y,z,radius,force);
  }
  step(dt,field){this.structures.step(Math.min(.1,Math.max(0,dt)),field);}
  reset(){
    this.changed.clear();this.edited.clear();this.rebuild++;this.heights.set(this.base);this.version++;
    this.water.restore();this.structures.reset();
  }
  save(sparse=false){
    const edits=[];
    // Spell undo visits only marked samples. Full checkpoints also include
    // raw height writes made by tools outside the simulation.
    if(sparse){
      for(const k of this.edited)if(this.heights[k]!==this.base[k])edits.push(k,this.heights[k])
    }else for(let i=0;i<this.heights.length;i++)if(this.heights[i]!==this.base[i])edits.push(i,this.heights[i]);
    return {cols:N,biome:this.biome,edits,water:this.water.save(),structures:this.structures.save()};
  }
  restore(data){
    if(data?.biome!==this.biome||!Array.isArray(data.edits))return false;
    this.reset();
    const a=data.cols===N?data.edits:expandPairs(data.edits,513,N);
    for(let i=0;i<a.length;i+=2){
      const k=a[i];
      if(Number.isInteger(k)&&k>=0&&k<this.heights.length&&Number.isFinite(a[i+1])){
        this.heights[k]=clamp(a[i+1],Math.min(0,this.base[k]-45),this.base[k]+10);this.mark(k);
      }
    }
    this.water.restore(data.water);this.structures.restore(data.structures);
    return true;
  }
}
