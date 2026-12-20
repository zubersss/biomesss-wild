import {attribute,cameraPosition,clamp,color,float,mix,positionWorld,sin,smoothstep,texture,uniform,varying,vec2,vec3,vec4} from 'three/tsl';
import {grassTint} from './meadow.js';
import {canopy,ribbon} from './canopy.js';
import {terrainBeam} from './ground-light.js';
import {reflectRain} from './rain-film.js';
import {createFoothills} from './foothills.js';

const L=64,S=L+1;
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
function fieldLight(biome,lean){
  const [cover,bounce]=canopy[biome],angles=[.08,.16,.25,.34,.46,.60,.75,.90,1];
  const up=cameraPosition.sub(positionWorld).normalize().y;
  if(lean){
    // Interpolate in the vertex shader. The pixel only chooses the
    // bend state, preserving a continuous wave beyond the last tuft.
    const integrate=k=>{
      const row=(r,c)=>vec3(...[0,1,2].map(i=>(r[k+i]-(c?c[k+i]:0))/1e5))
      let total=row(ribbon[0])
      for(let i=1;i<angles.length;i++){
        const t=up.sub(angles[i-1]).div(angles[i]-angles[i-1]).clamp()
        total=total.add(row(ribbon[i],ribbon[i-1]).mul(t))
      }
      const v=varying(total)
      return mix(mix(v.x,v.y,lean.div(.48).clamp()),v.z,lean.sub(.48).div(.4).clamp())
    }
    return vec2(integrate(0),integrate(3))
  }
  let field=vec2(cover[0]/1000,bounce[0]/1000);
  for(let i=1;i<angles.length;i++){
    const f=clamp(up.sub(angles[i-1]).div(angles[i]-angles[i-1]),0,1);
    const delta=vec2((cover[i]-cover[i-1])/1000,(bounce[i]-bounce[i-1])/1000);
    field=field.add(delta.mul(f));
  }
  return varying(field);
}

// The world grid is shared across LODs. Sample eight terrain horizons
// at 1, 2, 4, 8 and 16 cells. Skip the rays entirely on unchanged tiles.
const radius=16;
// Pairs at d and d+2 traverse the compass. Odd pairs are diagonals.
const axes=[1,1,0,-1,-1,-1,0,1,1,1];
const rock=[.17,.15,.14],soilBounce=[.24,.115,.05],water=[.04,.13,.18],snowcap=[.51,.57,.63];
const reflectance={prairie:[.15,.26,.086],jungle:[.067,.19,.084],dunes:[.43,.275,.13],snow:snowcap};

function probe(w,n,rows,x,z,sx,sz,bytes,i){
  const h=w.heights,k=z*n+x,y=h[k]+.04,vegetation=reflectance[w.biome];
  const norm=.13125/Math.sqrt(1+sx*sx+sz*sz);
  let shade=0,r=0,g=0,b=0;
  for(let d=0;d<8;d++){
    const u=axes[d],v=axes[d+2],offset=v*n+u;
    const inv=d&1?Math.SQRT1_2:1;
    const reach=Math.min(radius,u>0?n-1-x:u<0?x:radius,v>0?rows-1-z:v<0?z:radius);
    // Compare elevation to the tangent, not horizontal. A continuous
    // planar slope cannot shadow itself, even where it meets a seam.
    const tangent=(sx*u+sz*v)*inv;
    let slope=tangent,step=0;
    for(let j=1;j<=reach;j*=2){
      const angle=(h[k+j*offset]-y)*.5*inv/j;
      if(angle>slope){slope=angle;step=j;}
    }
    if(!step)continue;
    // Integrate cosine over the actual tilted hemisphere. The atan2
    // difference stays continuous past a right angle on a steep bank.
    const delta=slope-tangent;
    const angle=Math.atan2(delta,1+slope*tangent);
    const weight=Math.max(0,delta*slope/(1+slope*slope)-tangent*angle)*norm;
    const q=k+step*offset;
    const rgb=h[q]<0?water:Math.abs(h[q]-w.base[q])>.38?soilBounce:
      h[q]>110?snowcap:slope>1.18?rock:vegetation;
    shade+=weight;r+=weight*rgb[0];g+=weight*rgb[1];b+=weight*rgb[2];
  }
  // The RGB channels hold reflected skylight. Alpha is the unobstructed
  // sky. The sum never exceeds one, so a dark scene stays dark.
  bytes[i]=Math.round(r*255);bytes[i+1]=Math.round(g*255);bytes[i+2]=Math.round(b*255);
  bytes[i+3]=Math.round(Math.max(0,1-shade)*255);
}

// The near probes stay dense at an excavation. Longer taps follow
// the same azimuth across the valley, up to 512 m north. The latter
// have their own sparse edit mask, independent of the local sky probes.
const longSteps=[32,64,128,256]
export function ridgeSlope(h,n,rows,x,z,dx,dz,far=true){
  const base=h[z*n+x]+.07,inv=.5/Math.sqrt(dx*dx+dz*dz)
  let rise=0
  const end=far?256:radius
  for(let j=1;j*Math.max(Math.abs(dx),Math.abs(dz))<=end;j*=2){
    const u=x+dx*j,v=z+dz*j
    if(u<0||u>=n||v<0||v>=rows)break
    rise=Math.max(rise,(h[v*n+u]-base)*inv/j)
  }
  return Math.min(1,rise)
}

// The moon moves across 0.32/0.91 of an X cell per northward cell.
// Integer strides missed small neighbouring walls and the near lip.
const moonSteps=[1,3,6,12,16],moonDir=.32/.91,moonInv=.5/Math.hypot(1,moonDir);
export function moonRidge(h,n,x,z,far=true){
  const y=h[z*n+x]+.07;
  let rise=0;
  const count=moonSteps.length+(far?longSteps.length:0)
  for(let i=0;i<count;i++){
    const d=i<moonSteps.length?moonSteps[i]:longSteps[i-moonSteps.length],u=x+moonDir*d;
    if(d>z||u>n-1)break;
    const a=Math.floor(u),k=(z-d)*n+a;
    const level=h[k]+(u-a)*(h[k+1]-h[k]);
    rise=Math.max(rise,(level-y)*moonInv/d);
  }
  return Math.min(1,rise)
}

function surface(T,biome,noise,clock,sunSlope,sunMask,rough,film,wind,extended){
  const m=new T.MeshLambertNodeMaterial();
  const shaft=sunMask?varying(sunMask):float(1)
  // Filter indirect diffuse only. Sun, moon, fire and spell lights
  // still reach surfaces in deep cuts from their actual directions.
  class HorizonLight extends T.PhongLightingModel{
    direct(input,builder){
      if(!input.lightNode?.light?.isDirectionalLight)return super.direct(input,builder)
      const horizons=attribute('ridges','vec2')
      const edge=mix(horizons.x,horizons.y,sunSlope.y)
      const penumbra=extended?.115:.075
      const shadow=smoothstep(-penumbra,penumbra,edge.sub(sunSlope.x))
      const light=input.lightColor.mul(shadow.mul(-.81).add(1)).mul(shaft)
      super.direct({...input,lightColor:rough?light.mul(terrainBeam(input.lightDirection,loose,cliff)):light},builder)
    }
    indirect(builder){
      super.indirect(builder);
      const sky=attribute('horizon','vec4');
      builder.context.reflectedLight.indirectDiffuse.mulAssign(sky.rgb.add(sky.w));
      if(film){
        // The existing geology masks follow the exposed surface after a cut.
        // Grass catches much less rain than bare soil. Keep the high snow dry.
        const catchment=grassy?shore.mul(.68).oneMinus().max(cuts).max(cliff).mul(snowcap.oneMinus()):float(1)
        const retention=catchment.mul(smoothstep(.02,.38,y)).mul(cliff.mul(-.39).add(1))
          .mul(patches.g.mul(-.48).add(1.16).clamp(.6,1))
        const absorption=mix(float(.34).add(loose.mul(.11)),.26,cliff)
        reflectRain(builder.context.reflectedLight,film,sky.w,loose,cliff,absorption,retention)
      }
    }
  }
  m.setupLightingModel=()=>new HorizonLight(false);
  // Noise follows metres in world space. Each successive scale warps
  // the next. Automatic mips retire the small ridges during flight.
  const p=positionWorld.xz,y=positionWorld.y,soil=attribute('earth','vec3');
  const field=biome==='prairie'&&wind?null:fieldLight(biome);
  const hills=texture(noise,p.mul(1/327).add(vec2(.096,.214)));
  // Skew the two detail domains in different directions with elevation
  // to keep the stone grain visible even on vertical cuts. No new taps.
  const ledge=rough?y:float(0)
  const patches=texture(noise,p.add(vec2(.56,-.39).mul(ledge)).mul(1/47).add(hills.rg.mul(.14)));
  const grit=texture(noise,p.add(vec2(-.52,.74).mul(ledge)).mul(vec2(.27,.41)).add(patches.rg.mul(.11)));
  // Far beyond the flight boundary a lattice of repeated meadow colours
  // aliases on the coarser foothills. Keep only broad moisture there.
  const backdrop=smoothstep(0,190,p.x.negate().max(p.y.negate()).max(p.x.sub(4096)).max(p.y.sub(3840)))
  const dry=clamp(mix(soil.x,hills.r.mul(.7),backdrop).add(patches.r.sub(.5).mul(.27)),0,1);
  const ridge=patches.g.sub(.5).mul(.21).add(grit.g.sub(.5).mul(.19));
  const pores=grit.b.sub(.5).mul(.19);
  const crest=hills.r.sub(.5).mul(.17).add(hills.g.sub(.5).mul(.21));
  const cuts=smoothstep(.22,.74,soil.z.add(ridge.mul(.32)));
  const grassy=biome==='prairie'||biome==='jungle';
  const cliff=smoothstep(grassy?.69:.41,grassy?1.59:.89,soil.y.add(patches.r.sub(.5).mul(.44)).add(crest));
  // Keep the grain of outcrops tied to elevation, including newly cut
  // walls. Retire the narrow ledges just before they become subpixel.
  const distance=positionWorld.sub(cameraPosition).length()
  const relief=smoothstep(55,198,distance).oneMinus()
  const bedding=y.mul(.52).add(hills.r.mul(8)).add(hills.g.mul(3.5)).add(patches.r.mul(2.6)).add(grit.g.mul(.27))
  const seam=sin(bedding.mul(3.3)).mul(.5).add(.5)
  const strata=sin(bedding).mul(.046).add(smoothstep(.05,.24,seam).sub(.8).mul(.086).mul(relief))
  const layers=rough?sin(bedding.mul(.34).add(patches.g.mul(.94))).mul(.135):float(0)
  const mineral=patches.r.add(strata).add(layers).add(hills.r.sub(.5).mul(.22)).clamp(0,1)
  const distant=smoothstep(46,220,distance)
  // Broad seams, escarpments and snow shelves stay legible on high
  // approach. The two-metre contact grid is unchanged underneath.
  const band=sin(y.mul(.29).add(hills.r.mul(11)).add(patches.r.mul(1.64)))
  const ledges=band.mul(.052).add(ridge.mul(.52)).mul(distant)
  const stone=mix(color(0x404342),color(0xb6aa90),mineral.add(ledges).clamp());
  const sand=mix(color(0xb58450),color(0xf5dca2),patches.r.mul(.34).add(hills.r.mul(.66)));
  let ground,snowcap;
  if(biome==='dunes'){
    const dune=sin(p.x.mul(.51).add(p.y.mul(.29)).add(patches.g.mul(2)))
    const ripples=sin(p.x.mul(5.3).add(p.y.mul(12.7)).add(dune.mul(4)).add(patches.r.mul(8)))
    const near=smoothstep(8,34,positionWorld.sub(cameraPosition).length()).oneMinus()
    const beds=sin(y.mul(1.75).add(hills.r.mul(9))).mul(.115).add(.85).add(ripples.mul(near).mul(.14));
    const sandstone=rough?mix(color(0x673c30),color(0xcf8555),mineral):color(0xaa5531)
    ground=mix(sand.mul(beds).mul(mix(color(0xffaf82),color(0xffebce),hills.g)),sandstone,cliff);
    ground=ground.mul(field.x.mul(.085).add(field.y).add(.94));
  }else if(biome==='snow'){
    const snow=mix(color(0xbcd0df),color(0xfffaf3),hills.r);
    ground=mix(snow,stone.mul(.65),cliff);
    ground=ground.mul(field.x.mul(-.11).add(field.y).add(.98));
  }else{
    const jungle=biome==='jungle';
    const greens=mix(color(jungle?0x305937:0x4d712f),color(jungle?0x78963f:0xa89545),dry);
    const light=mix(color(jungle?0x639c3a:0x94aa52),color(jungle?0xbab343:0xdec579),dry);
    // Match the phases that physically bend the near grasses. Long
    // shoulders keep moving beyond the last ring of separate blades.
    const wave=sin(p.x.mul(.26).add(p.y.mul(.146)).sub(clock.mul(1.48))
      .add(sin(p.y.mul(.35).add(p.x.mul(.12)).sub(clock.mul(.64)))));
    const opening=wave.mul(.24).add(.29).mul(patches.r.add(.47));
    const lean=wave.mul(.16).add(.175).add(smoothstep(.31,1,wave.mul(1.042)).mul(.206))
    const bed=field||fieldLight(biome,lean.mul(wind.mul(.68).add(1)))
    const cover=field?bed.x.mul(.76).add(bed.y):bed.x.mul(.60).add(bed.y.mul(.56))
    const folds=sin(p.x.mul(.81).add(p.y.mul(1.49)).add(patches.g.mul(3.6)).add(wave))
    const comb=folds.mul(.086).add(grit.g.sub(.5).mul(.32)).mul(relief)
    // The visible tips transition to a carpet of sun and wind furrows
    // over several blade lengths. Broader banks survive the last LOD.
    const ridgeWind=sin(p.x.mul(.092).add(p.y.mul(.041)).add(hills.g.mul(8.9)).sub(clock.mul(.86)))
    const gleam=wave.mul(.5).add(.5).mul(ridgeWind.mul(.16).add(.23)).mul(field?1:bed.x.mul(.66).add(.45))
    const swath=patches.g.sub(.5).mul(.62).add(hills.g.sub(.5).mul(.81)).add(gleam)
    const aerial=swath.mul(smoothstep(26,150,distance)).mul(jungle?.36:.92)
    // In a steep overhead view, bending exposes brighter blade faces.
    // Lower views see the shadowed bases under that same front.
    const glint=field?opening.mul(cover):opening.mul(cover).add(lean.mul(bed.x.sub(bed.y).mul(.44).sub(.09)))
    const grass=mix(greens,light,mix(glint.add(comb).add(aerial),hills.g.mul(.46),backdrop).clamp(0,1));
    // Aerial colour wash stays registered with pollen() as petal meshes retire.
    const hollow=sin(p.x.mul(.098).add(p.y.mul(.106))).add(sin(p.x.mul(.272).sub(p.y.mul(.126))).mul(.54));
    const ribbons=sin(p.x.mul(.185).add(p.y.mul(.25)).add(hollow.mul(1.44)).add(1.571)).mul(.53).add(hollow.mul(.25));
    const pigment=mix(color(0xe8614e),color(0xffeb97),smoothstep(-.72,.58,sin(p.x.mul(.104).add(p.y.mul(.143))).add(sin(p.x.mul(.18).sub(p.y.mul(.061)).add(1.571)))));
    const clumps=patches.g.sub(.5).mul(.84).add(grit.r.sub(.5).mul(.36))
    const petals=smoothstep(.34,.91,ribbons.add(clumps)).mul(jungle?.115:.33)
      .mul(patches.g.mul(1.36).add(.27)).mul(smoothstep(12,51,distance));
    const turf=mix(mix(grass,pigment,petals.mul(backdrop.oneMinus())),stone,cliff);
    snowcap=smoothstep(91,121,y.add(hills.g.mul(21)).add(patches.g.mul(11))).mul(cliff.mul(-.91).add(1));
    ground=mix(turf,color(0xdae4e1),snowcap);
  }
  const shore=smoothstep(.34,2.8,y.add(patches.g.mul(.55)));
  // Sand and snow stay at the fine end. Keep low vegetation softer
  // than fresh earth or talus. Reuse the colour masks as cut faces move.
  const loose=grassy?shore.mul(.52).max(cuts):cuts
  const beach=mix(color(0x9b7953),sand,smoothstep(-.55,.8,y));
  const dirt=mix(mix(color(0x533626),color(0x996537),grit.r),stone,cliff.mul(.84));
  const albedo=mix(mix(beach,ground,shore),dirt,cuts);
  m.colorNode=albedo.mul(float(.98).add(crest).add(ridge).add(pores));
  return m;
}

export function createTerrain(T,scene,world,noiseMap,heights,sunMask,wind,veil){
  const {indices,ranges}=terrainIndices()
  // Compact the far tiles without dropping their 2 m seam vertices.
  const far=ranges[2][0],ids=[...new Set(indices.slice(far))],remap=new Uint16Array(S*S)
  ids.forEach((v,i)=>remap[v]=i)
  const buffers=[new T.BufferAttribute(indices,1),new T.BufferAttribute(indices.slice(far).map(i=>remap[i]),1)]
  const film=world.biome!=='snow'&&scene.userData.wetground!==false?{water:uniform(0),sky:uniform(new T.Color())}:null
  const extended=scene.userData.ridgeLight!==false
  const clock=uniform(0),sunSlope=uniform(new T.Vector2(.4,0)),mat=surface(T,world.biome,noiseMap,clock,sunSlope,sunMask,scene.userData.relief!==false,film,wind,extended)
  if(veil){
    // The last few tiles merge with the aerial haze before leaving the
    // streamed circle, including the edges of a wide landscape display.
    const reach=cameraPosition.y.max(0).mul(1.17).add(900)
    const d=positionWorld.xz.sub(cameraPosition.xz).length()
    const range=d.div(reach)
    const cutoff=smoothstep(.70,.976,range)
    // Outside the simulation the mountain strips continue past the
    // streaming limit. Keep depth and shading on their crests instead
    // of blending all those ranges into one opaque band of fog.
    const size=world.size||1024,depth=world.depth||1024
    const edge=(p)=>p.x.sub(size*.5).abs().sub(size*.5).max(p.z.sub(depth*.5).abs().sub(depth*.5))
    const beyond=smoothstep(0,210,edge(positionWorld))
    const open=smoothstep(.04,.37,edge(cameraPosition).div(reach).add(1))
    const contribution=extended?beyond.mul(open).mul(smoothstep(1.18,2.1,range).oneMinus()):float(0)
    const fade=varying(cutoff.mul(contribution.oneMinus()))
    const summit=extended?varying(contribution.mul(smoothstep(32,205,positionWorld.y)).mul(.14).mul(wind?wind.oneMinus():1)):null
    const sceneFog=mat.setupFog.bind(mat)
    mat.setupFog=(builder,output)=>{
      const fogged=sceneFog(builder,output)
      const land=mix(fogged.rgb,veil,fade)
      return vec4(summit?mix(land,output.rgb,summit):land,fogged.a)
    }
  }
  const N=world.cols||513,rows=world.rows||513,h=world.heights,packed=heights.image.data
  const foothills=createFoothills(T,scene,world,mat,{probe,ridgeSlope,moonRidge,extended})
  const tiles=(N-1)/L,deep=(rows-1)/L,all=new Map(),pool=[[],[]],stride=heights.image.width
  world.groundStep=(x,z)=>{
    if(x<0||z<0||x>=world.size||z>=world.depth)return 0
    const tile=all.get(Math.floor(z/128)*tiles+Math.floor(x/128))
    return tile ? 2<<tile.lod : 0
  }
  const last=world.changed?null:h.slice(),origin=uniform(new T.Vector2(-1,-1))
  // A second consumer (the airborne grain solver) runs after land has
  // cleared the dirty set. Retain exact spans for this revision only.
  const edits=world.terrainRows={low:new Uint16Array(rows),high:new Uint16Array(rows)}
  // Adjacent craters can leave most of the rectangle between them
  // untouched. Keep one bit per changed cell, padded for the longest
  // ray and the neighbouring word on either side of a 32-cell span.
  const pitch=Math.ceil(N/32)+2,changed=new Uint32Array((rows+2*radius)*pitch)
  function affected(k,halo){
    let bits=changed[k]|changed[k-pitch]|changed[k+pitch]|
      changed[k]<<1|changed[k]>>>1|changed[k-1]>>>31|changed[k+1]<<31
    if(halo===1)return bits
    bits|=changed[k-3*pitch]|changed[k+3*pitch]|changed[k]<<3|changed[k]>>>3|
      changed[k-1]>>>29|changed[k+1]<<29
    if(halo===3)return bits
    for(let d=1;d<=radius;d*=2){
      const dz=d*pitch,up=k-dz,down=k+dz
      // All eight probe directions, including diagonals that start
      // across a word boundary. This also covers the normal stencil.
      const row=changed[k]|changed[up]|changed[down]
      bits|=row|row<<d|row>>>d|
        (changed[k-1]|changed[up-1]|changed[down-1])>>>(32-d)|
        (changed[k+1]|changed[up+1]|changed[down+1])<<(32-d)
      // The direct sun ray reads (-d,-2d).
      if(2*d<=radius)bits|=changed[k-2*dz]<<d|changed[k-2*dz-1]>>>(32-d)
    }
    // Each fractional moon tap reads two adjacent heights, sometimes
    // straddling bit 31. Propagate either bit across the word boundary.
    for(let i=0;i<moonSteps.length;i++){
      const d=moonSteps[i],q=k-d*pitch,x=Math.floor(d*moonDir)
      const row=changed[q]|changed[q]>>>1|changed[q+1]<<31
      bits|=row>>>x
      if(x)bits|=(changed[q+1]|changed[q+1]>>>1)<<(32-x)
    }
    return bits
  }
  let ox=-1,oz=-1,version=-1,rebuild=-1
  function encode(x,z,init){
    const i=z*N+x,k=4*((z-oz)*stride+x-ox),height=Math.min(65535,Math.max(0,Math.round((h[i]+64)*128)))
    packed[k]=height>>>8;packed[k+1]=height&255
    if(init){packed[k+2]=Math.round(grassTint(x*2,z*2)*255);packed[k+3]=255}
  }
  function eachSample(tile,halo,visit){
    const {x,z,coarse,patch}=tile
    if(!patch){
      const count=coarse?ids.length:S*S
      for(let b=0;b<count;b++)visit(b,coarse?ids[b]:b)
      return true
    }
    const left=Math.max(0,patch.left-x-halo),right=Math.min(L,patch.right-x+halo)
    const top=Math.max(0,patch.top-z-halo),bottom=Math.min(L,patch.bottom-z+halo)
    let touched=false
    for(let j=top;j<=bottom;j++){
      const start=(z+j+radius)*pitch+1+(x>>5)
      for(let q=left>>5;q<=right>>5;q++){
        let bits=affected(start+q,halo)
        // The third word contains just our shared right-hand edge.
        if(q===2)bits&=1
        for(;bits;bits&=bits-1){
          const id=j*S+32*q+31-Math.clz32(bits&-bits),b=coarse?remap[id]:id
          if(!coarse||ids[b]===id){visit(b,id);touched=true}
        }
      }
    }
    return touched
  }
  function fill(tile){
    const {g,x,z}=tile,{position,normal,earth}=g.attributes
    const touched=eachSample(tile,tile.coarse?3:1,(b,id)=>{
      const u=x+id%S,v=z+Math.floor(id/S),k=v*N+u
      const dx=(h[k+(u<N-1?1:0)]-h[k-(u>0?1:0)]) * (u===0||u===N-1 ? .5 : .25)
      const dz=(h[k+(v<rows-1?N:0)]-h[k-(v>0?N:0)]) * (v===0||v===rows-1 ? .5 : .25)
      // At 8 m spacing the 2 m normal alone aliases sharply in motion.
      // Blend 25% of the near slope with 75% of a six-metre stencil
      // (summit study 55). Border and collision samples stay identical.
      // The seam triangles also have fan centres only two samples
      // from a border. Keep their stencil inside the same tile.
      const wide=tile.coarse&&u%L>=3&&v%L>=3&&u%L<=L-3&&v%L<=L-3
      const sx=wide?dx*.25+(h[k+3]-h[k-3])*.0625:dx
      const sz=wide?dz*.25+(h[k+3*N]-h[k-3*N])*.0625:dz
      const inv=1/Math.sqrt(sx*sx+sz*sz+1)
      position.setXYZ(b,u*2,h[k],v*2);normal.setXYZ(b,-sx*inv,inv,-sz*inv)
      earth.setXYZ(b,tile.patch?earth.getX(b):grassTint(u*2,v*2),Math.sqrt(dx*dx+dz*dz),sat(Math.abs(h[k]-world.base[k])*.91))
    })
    tile.dirty=false
    if(!touched)return
    // Recalculate exact bounds even when the edit removes an old summit.
    let lo=Infinity,hi=-Infinity
    const xyz=position.array
    for(let k=1;k<xyz.length;k+=3){lo=Math.min(lo,xyz[k]);hi=Math.max(hi,xyz[k])}
    position.needsUpdate=normal.needsUpdate=earth.needsUpdate=true
    g.boundingSphere.center.set(2*x+64,(lo+hi)*.5,2*z+64)
    g.boundingSphere.radius=Math.sqrt(8192+(hi-lo)**2*.25)
  }
  function relight(tile){
    const {g,x,z}=tile,{horizon,normal,ridges}=g.attributes
    const data=horizon.array,normals=normal.array
    const touched=eachSample(tile,radius,(b,id)=>{
      const inv=-1/normals[b*3+1]
      const u=x+id%S,v=z+Math.floor(id/S)
      probe(world,N,rows,u,v,normals[b*3]*inv,normals[b*3+2]*inv,data,4*b)
      ridges.setXY(b,ridgeSlope(h,N,rows,u,v,-1,-2,extended),moonRidge(h,N,u,v,extended))
    })
    if(touched)ridges.needsUpdate=horizon.needsUpdate=true
    tile.patch=null
  }
  // Project only changed height bits onto remote receivers. The two
  // moon samples overlap, so merge them before visiting any vertex.
  // No texture writes, normal rebuilds or full-radius walks on a hit.
  function word(row,x){
    if(x<=-32||x>=N)return 0
    const k=row+(x>>5),s=x&31
    return s?changed[k]>>>s|changed[k+1]<<(32-s):changed[k]
  }
  function updateDistantShade(t){
    const {x,z,coarse}=t,ridges=t.g.attributes.ridges
    let touched=false
    for(let a=0;a<longSteps.length;a++){
      const d=longSteps[a],moon=Math.floor(moonDir*d)
      const low=Math.max(z,edits.first+d),high=Math.min(z+L,edits.last+d)
      for(let v=low;v<=high;v++){
        const j=v-d
        if(edits.low[j]>x+L+moon+1||edits.high[j]<x-d/2)continue
        const row=(j+radius)*pitch+1
        for(let q=0;q<=L;q+=32){
          const u=x+q
          let bits=word(row,u-d/2)|word(row,u+moon)|word(row,u+moon+1)
          if(q===L)bits&=1
          for(;bits;bits&=bits-1){
            const i=q+31-Math.clz32(bits&-bits),id=(v-z)*S+i,b=coarse?remap[id]:id
            if(coarse&&ids[b]!==id)continue
            const sun=ridgeSlope(h,N,rows,x+i,v,-1,-2),night=moonRidge(h,N,x+i,v)
            if(ridges.array[b*2]===Math.round(sun*255)&&ridges.array[b*2+1]===Math.round(night*255))continue
            ridges.setXY(b,sun,night);touched=true
          }
        }
      }
    }
    if(touched)ridges.needsUpdate=true
  }
  function acquire(coarse){
    if(pool[coarse].length)return pool[coarse].pop()
    const g=new T.BufferGeometry()
    for(const key of ['position','normal','earth'])
      g.setAttribute(key,new T.BufferAttribute(new Float32Array((coarse?ids.length:S*S)*3),3))
    const light=new T.BufferAttribute(new Uint8Array(g.attributes.position.count*4),4,true)
    // Versioned uploads only. DynamicDrawUsage forces WebGPU uploads
    // every frame, even while the landscape and its light stay still.
    g.setAttribute('horizon',light)
    g.setAttribute('ridges',new T.BufferAttribute(new Uint8Array(g.attributes.position.count*2),2,true))
    g.setIndex(buffers[coarse]);g.boundingSphere=new T.Sphere()
    const mesh=new T.Mesh(g,mat)
    mesh.receiveShadow=true
    return {mesh,g,coarse}
  }
  function update(p,time=performance.now()*.001){
    clock.value=time
    // A sliding reflection window keeps a small texture upload even when
    // a crater opens. Grains consume the same change list before this step.
    const x=Math.max(0,Math.min(N-stride,Math.round((p.x-512)/128)*64))
    const z=Math.max(0,Math.min(rows-stride,Math.round((p.z-512)/128)*64))
    const reset=world.rebuild!==rebuild
    if(x!==ox||z!==oz||reset){
      ox=x;oz=z;origin.value.set(x*2,z*2)
      for(let j=z;j<z+stride;j++)for(let i=x;i<x+stride;i++)encode(i,j,true)
      heights.needsUpdate=true
      if(reset)for(const tile of all.values()){tile.dirty=true;tile.patch=null}
      rebuild=world.rebuild
    }
    const remote=extended&&!reset&&version!==world.version
    if(version!==world.version){
      if(edits.first<=edits.last)changed.fill(0,(edits.first+radius)*pitch,(edits.last+radius+1)*pitch)
      edits.low.fill(N);edits.high.fill(0);edits.revision=version;edits.version=world.version
      let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
      function dirty(k){
        const u=k%N,v=Math.floor(k/N)
        edits.low[v]=Math.min(edits.low[v],u);edits.high[v]=Math.max(edits.high[v],u)
        left=Math.min(left,u);top=Math.min(top,v);right=Math.max(right,u);bottom=Math.max(bottom,v)
        if(u>=ox&&u<ox+stride&&v>=oz&&v<oz+stride){encode(u,v,false);heights.needsUpdate=true}
        if(reset)return
        changed[(v+radius)*pitch+1+(u>>5)]|=1<<(u&31)
        // A changed height affects positions/normals one sample away.
        // A horizon can cross a tile edge up to sixteen samples away.
        for(let j=Math.max(0,(v-radius-1)>>6);j<=Math.min(deep-1,(v+radius)>>6);j++)
          for(let i=Math.max(0,(u-radius-1)>>6);i<=Math.min(tiles-1,(u+radius)>>6);i++){
            const t=all.get(j*tiles+i)
            if(!t)continue
            if(u>=t.x-1&&u<=t.x+L+1&&v>=t.z-1&&v<=t.z+L+1)t.dirty=true
            const box=t.patch??={left:u,top:v,right:u,bottom:v}
            box.left=Math.min(box.left,u);box.right=Math.max(box.right,u)
            box.top=Math.min(box.top,v);box.bottom=Math.max(box.bottom,v)
          }
      }
      if(last){for(let k=0;k<h.length;k++)if(h[k]!==last[k]){last[k]=h[k];dirty(k)}}
      else{world.changed.forEach(dirty);world.changed.clear();world.renderedVersion=world.version}
      edits.first=top;edits.last=bottom
      // land() consumes changed before the meadow resamples its roots.
      world.lastTerrainEdit=!reset&&left<=right?{x:left+right,z:top+bottom,r:3+Math.max(right-left,bottom-top),
        revision:version,version:world.version}:null
      version=world.version
    }
    const altitude=Math.max(0,p.y-(world.height?.(p.x,p.z)??0))
    const reach=900+Math.max(0,p.y)*1.17
    for(let j=0;j<deep;j++)for(let i=0;i<tiles;i++){
      const k=j*tiles+i,dx=Math.max(0,Math.abs(p.x-128*i-64)-64),dz=Math.max(0,Math.abs(p.z-128*j-64)-64)
      const d2=dx*dx+dz*dz,visible=d2<reach*reach||!!last
      let t=all.get(k)
      const dist=d2+Math.max(0,altitude-130)**2
      const lod=dist<(t?.lod===0?92:78)**2?0:dist<(t?.lod===1?237:211)**2?1:2
      const coarse=+(lod===2&&!last)
      if(t&&(!visible||t.coarse!==coarse)){scene.remove(t.mesh);pool[t.coarse].push(t);all.delete(k);t=null}
      if(!visible)continue
      if(!t){
        t=acquire(coarse);t.x=i*L;t.z=j*L;t.mesh.name='Hills '+i+' '+j;t.dirty=true;t.patch=null;t.lod=-1
        scene.add(t.mesh);all.set(k,t)
      }
      if(remote&&(!t.dirty||t.patch)&&edits.first<=edits.last)updateDistantShade(t)
      if(t.dirty||t.patch){if(t.dirty)fill(t);relight(t)}
      if(t.lod!==lod){t.g.setDrawRange(coarse?0:ranges[lod][0],ranges[lod][1]);t.lod=lod}
    }
    foothills.update(p)
  }
  update.origin=origin
  update.sunSlope=sunSlope.value
  update.film=film
  update.dispose=()=>{foothills.dispose();for(const tile of [...all.values(),...pool.flat()]){scene.remove(tile.mesh);tile.g.dispose()}mat.dispose()}
  update({x:512,y:8,z:512},0)
  return update
}
