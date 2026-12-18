import {attribute,cameraPosition,clamp,color,float,mix,positionWorld,sin,smoothstep,texture,uniform,varying,vec2} from 'three/tsl';
import {grassTint} from './meadow.js';
import {canopy} from './canopy.js';

const N=513,L=64,S=L+1,tiles=8;
const sat=x=>Math.min(1,Math.max(0,x));

// Three ranges of a single shared index buffer. The outer side of each
// boundary cell visits all 2 m edge samples regardless of neighbour LOD.
export function terrainIndices(){
  const data=[],ranges=[];
  for(const stride of [1,2,4]){
    const start=data.length;
    for(let z=0;z<L;z+=stride)for(let x=0;x<L;x+=stride){
      const a=z*S+x,b=a+stride*S,c=b+stride,d=a+stride;
      if(stride===1||(x>0&&z>0&&z+stride<L&&x+stride<L)){
        data.push(a,b,d,d,b,c);continue;
      }
      const mid=a+(S+1)*stride/2;
      function edge(k,step,full){
        if(full)for(let j=0;j<stride;j++,k+=step)data.push(mid,k,k+step);
        else data.push(mid,k,k+step*stride);
      }
      edge(a,S,x===0);edge(b,1,z+stride===L);
      edge(c,-S,x+stride===L);edge(d,-1,z===0);
    }
    ranges.push([start,data.length-start]);
  }
  return {indices:Uint16Array.from(data),ranges};
}

// Piecewise interpolation of the measured hemisphere, evaluated per
// vertex. Coverage and bounced light share the same nine angles.
function fieldLight(biome){
  const [cover,bounce]=canopy[biome],angles=[.08,.16,.25,.34,.46,.60,.75,.90,1];
  const up=cameraPosition.sub(positionWorld).normalize().y;
  let field=vec2(cover[0]/1000,bounce[0]/1000);
  for(let i=1;i<angles.length;i++){
    const f=clamp(up.sub(angles[i-1]).div(angles[i]-angles[i-1]),0,1);
    const delta=vec2((cover[i]-cover[i-1])/1000,(bounce[i]-bounce[i-1])/1000);
    field=field.add(delta.mul(f));
  }
  return varying(field);
}

function surface(T,biome,noise,clock){
  const m=new T.MeshLambertNodeMaterial();
  // Noise follows metres in world space. Each successive scale warps
  // the next. Automatic mips retire the small ridges during flight.
  const p=positionWorld.xz,y=positionWorld.y,soil=attribute('earth','vec3');
  const field=fieldLight(biome);
  const hills=texture(noise,p.mul(1/327).add(vec2(.096,.214)));
  const patches=texture(noise,p.mul(1/47).add(hills.rg.mul(.14)));
  const grit=texture(noise,p.mul(vec2(.27,.41)).add(patches.rg.mul(.11)));
  const dry=clamp(soil.x.add(patches.r.sub(.5).mul(.27)),0,1);
  const ridge=patches.g.sub(.5).mul(.21).add(grit.g.sub(.5).mul(.19));
  const pores=grit.b.sub(.5).mul(.19);
  const crest=hills.r.sub(.5).mul(.17).add(hills.g.sub(.5).mul(.21));
  const cuts=smoothstep(.22,.74,soil.z.add(ridge.mul(.32)));
  const grassy=biome==='prairie'||biome==='jungle';
  const cliff=smoothstep(grassy?.69:.41,grassy?1.59:.89,soil.y.add(patches.r.sub(.5).mul(.44)).add(crest));
  const stone=mix(color(0x454950),color(0xa4a798),patches.r);
  const sand=mix(color(0xb58450),color(0xf5dca2),patches.r.mul(.34).add(hills.r.mul(.66)));
  let ground;
  if(biome==='dunes'){
    const beds=sin(y.mul(1.75).add(hills.r.mul(9))).mul(.115).add(.85);
    ground=mix(sand.mul(beds),color(0xaa5531),cliff);
    ground=ground.mul(field.x.mul(.085).add(field.y).add(.94));
  }else if(biome==='snow'){
    const snow=mix(color(0xbcd0df),color(0xfffaf3),hills.r);
    ground=mix(snow,stone.mul(.65),cliff);
    ground=ground.mul(field.x.mul(-.11).add(field.y).add(.98));
  }else{
    const jungle=biome==='jungle';
    const greens=mix(color(jungle?0x23673e:0x518c40),color(jungle?0x78963f:0xa5a444),dry);
    const light=mix(color(jungle?0x639c3a:0xa2d54d),color(jungle?0xbab343:0xf5cc69),dry);
    // Match the phases that physically bend the near grasses. Long
    // shoulders keep moving beyond the last ring of separate blades.
    const wave=sin(p.x.mul(.26).add(p.y.mul(.146)).sub(clock.mul(1.48))
      .add(sin(p.y.mul(.35).add(p.x.mul(.12)).sub(clock.mul(.64)))));
    const opening=wave.mul(.24).add(.29).mul(patches.r.add(.47));
    const cover=field.x.mul(.76).add(field.y);
    const grass=mix(greens,light,opening.mul(cover));
    const turf=mix(grass,stone,cliff);
    const snow=smoothstep(92,133,y.add(hills.g.mul(21)));
    ground=mix(turf,color(0xdae4e1),snow.mul(cliff.oneMinus()));
  }
  const shore=smoothstep(.34,2.8,y.add(patches.g.mul(.55)));
  const beach=mix(color(0x9b7953),sand,smoothstep(-.55,.8,y));
  const dirt=mix(color(0x533626),color(0x996537),grit.r);
  const albedo=mix(mix(beach,ground,shore),dirt,cuts);
  m.colorNode=albedo.mul(float(.98).add(crest).add(ridge).add(pores));
  return m;
}

export function createTerrain(T,scene,world,noiseMap,heights){
  const {indices,ranges}=terrainIndices(),index=new T.BufferAttribute(indices,1);
  const clock=uniform(0),mat=surface(T,world.biome,noiseMap,clock);
  const all=[],h=world.heights,last=h.slice(),packed=heights.image.data;
  const dirty=new Uint8Array(tiles*tiles),tint=new Float32Array(h.length);
  for(let i=0;i<h.length;i++)tint[i]=grassTint((i%N)*2,Math.floor(i/N)*2);
  function encode(i){
    const k=i*4,height=Math.min(65535,Math.max(0,Math.round((h[i]+64)*128)));
    packed[k]=height>>>8;packed[k+1]=height&255;
    packed[k+2]=Math.round(tint[i]*255);packed[k+3]=255;
  }
  function fill(tile){
    const {g,x,z}=tile,{position,normal,earth}=g.attributes;
    let lo=Infinity,hi=-Infinity;
    for(let j=0;j<S;j++)for(let i=0;i<S;i++){
      const u=x+i,v=z+j,k=v*N+u,b=j*S+i;
      const dx=(h[k+(u<N-1?1:0)]-h[k-(u>0?1:0)])*.25;
      const dz=(h[k+(v<N-1?N:0)]-h[k-(v>0?N:0)])*.25;
      const inv=1/Math.sqrt(dx*dx+dz*dz+1);
      position.setXYZ(b,u*2,h[k],v*2);
      normal.setXYZ(b,-dx*inv,inv,-dz*inv);
      earth.setXYZ(b,tint[k],Math.sqrt(dx*dx+dz*dz),sat(Math.abs(h[k]-world.base[k])*.91));
      lo=Math.min(lo,h[k]);hi=Math.max(hi,h[k]);
    }
    position.needsUpdate=normal.needsUpdate=earth.needsUpdate=true;
    g.boundingSphere.center.set(2*x+64,(lo+hi)*.5,2*z+64);
    g.boundingSphere.radius=Math.sqrt(8192+(hi-lo)**2*.25);
    tile.lo=lo;tile.hi=hi;
  }
  for(let i=0;i<h.length;i++)encode(i);
  heights.needsUpdate=true;
  for(let j=0;j<tiles;j++)for(let i=0;i<tiles;i++){
    const g=new T.BufferGeometry();
    for(const key of ['position','normal','earth'])
      g.setAttribute(key,new T.BufferAttribute(new Float32Array(S*S*3),3));
    g.setIndex(index);
    g.boundingSphere=new T.Sphere();
    const mesh=new T.Mesh(g,mat),tile={g,mesh,x:i*L,z:j*L,lod:-1};
    mesh.name='Hills '+i+' '+j;mesh.receiveShadow=true;
    scene.add(mesh);all.push(tile);fill(tile);
  }
  let version=world.version;
  function sync(){
    version=world.version;
    dirty.fill(0);
    // A changed border sample affects the neighbouring normals one
    // cell away. Avoid uploading any position buffers outside that halo.
    for(let k=0;k<h.length;k++){
      if(h[k]===last[k])continue;
      last[k]=h[k];encode(k);
      const u=k%N,v=Math.floor(k/N);
      for(let z=Math.max(0,(v-2)>>6);z<=Math.min(7,(v+1)>>6);z++)
        for(let x=Math.max(0,(u-2)>>6);x<=Math.min(7,(u+1)>>6);x++)dirty[8*z+x]=1;
    }
    for(let k=0;k<all.length;k++)if(dirty[k])fill(all[k]);
    heights.needsUpdate=true;
  }
  function update(p,time=performance.now()*.001){
    clock.value=time;
    if(version!==world.version)sync();
    for(const tile of all){
      const dx=Math.max(0,Math.abs(p.x-2*tile.x-64)-64);
      const dz=Math.max(0,Math.abs(p.z-2*tile.z-64)-64);
      const dy=Math.max(0,p.y-tile.hi,tile.lo-p.y);
      const d2=dx*dx+dz*dz+dy*dy;
      const near=tile.lod===0?92:78,mid=tile.lod===1?237:211;
      const lod=d2<near*near?0:d2<mid*mid?1:2;
      if(tile.lod!==lod){
        tile.g.setDrawRange(ranges[lod][0],ranges[lod][1]);tile.lod=lod;
      }
    }
  }
  update.dispose=()=>{for(const tile of all){scene.remove(tile.mesh);tile.g.dispose();}mat.dispose();};
  update({x:512,y:8,z:512},0);
  return update;
}
