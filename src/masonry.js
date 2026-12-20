// One filtered sample on the village box batch. Grain, mortar and roof
// courses stay in local UV space as a detached part tumbles. RG stores
// tangent normals, B diffuse modulation and A microsurface roughness.
import {attribute,normalMap,texture,uv,varying,vec2,vec3} from 'three/tsl'
const size=128,pad=5,width=4*size,inner=size-2*pad
const clamp=x=>Math.max(0,Math.min(1,x))
function noise(x,y,s){
 const a=x|0,b=y|0
 function hash(i,j){
  let v=Math.imul(i+119*s,1597334677)^Math.imul(j+3,3812015801)
  v=Math.imul(v^(v>>>16),2246822519)
  return ((v^(v>>>13))>>>0)/4294967296
 }
 const u=(x-a)**2*(3-2*(x-a)),v=(y-b)**2*(3-2*(y-b))
 return (1-v)*((1-u)*hash(a,b)+u*hash(a+1,b))+v*((1-u)*hash(a,b+1)+u*hash(a+1,b+1))-.5
}
function atlas(T){
 const data=new Uint8Array(width*size*2*4),heights=new Float32Array(size*size)
 for(let tile=0;tile<8;tile++){
  const x0=(tile%4)*size,y0=(tile>>2)*size
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const k=4*((y0+y)*width+x+x0)
   const u=clamp((x-pad)/(inner-1)),v=clamp((y-pad)/(inner-1))
   const large=noise(7*u,5*v,tile+1),f=noise(31*u,27*v,tile+11),dust=noise(x,y,tile+6)
   let h=0,c=.86,r=.82
   if(tile<3){
    // Chamfer the lip of each cut block. Break its silhouette in the
    // height field to avoid identical, ruled mortar lines on every wall.
    const bevel=clamp((Math.min(u,v,1-u,1-v)+.021*f+.008*dust)*21)
    const chip=clamp(5*(f-.28)+large)
    h=2.6*bevel+.7*large+.41*f+.12*dust-.48*chip
    c=(.835+.15*large+.11*f+.066*dust-.11*chip)*(.47+.53*bevel)
    r=.8+.17*f
   }else if(tile===3){
    h=large*.18+f*.13+dust*.064;c=.88+.12*large+.048*f+.056*dust
   }else if(tile<6){
    const along=tile===4?u:v,across=tile===4?v:u
    const rings=Math.sin(160*across+5*noise(along*2,across*13,5)+.38*Math.sin(11*along))
    const grain=noise(along*6,across*62,18)
    h=.16*rings+.28*grain+.12*dust;c=.83+.123*rings+.28*grain+.06*f;r=.74+.15*grain
   }else if(tile===6){
    // Two staggered rows of split shingles on each existing roof panel.
    const row=Math.min(1,Math.floor(v*2)),t=2*v-row
    const q=13*u+.5*row,j=Math.floor(q),side=q-j
    const seam=clamp(9*Math.min(side,1-side))*clamp(7*Math.min(t,1-t))
    h=1.8*seam+1.34*t+.36*large+.22*dust
    c=(.75+.2*noise(j,row,71)+.11*f+.1*t)*(.46+.54*seam)
    r=.75+.1*large
   }
   heights[y*size+x]=h
   data[k+2]=Math.round(clamp(c)*255)
   data[k+3]=Math.round(clamp(r)*255)
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const k=4*((y0+y)*width+x+x0),i=y*size+x
   data[k]=Math.round(255*clamp(.5+.21*(heights[x?i-1:i]-heights[x<size-1?i+1:i])))
   data[k+1]=Math.round(255*clamp(.5+.21*(heights[i-(y?size:0)]-heights[i+(y<size-1?size:0)])))
  }
 }
 const map=new T.DataTexture(data,width,size*2)
 map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
 map.generateMipmaps=true;map.needsUpdate=true
 return map
}
export function masonry(T,g,n){
 const map=atlas(T),finish=new T.InstancedBufferAttribute(new Float32Array(n*2),2)
 g.setAttribute('craftTile',finish)
 const origin=attribute('craftTile','vec2')
 const st=varying(uv().mul(vec2((inner-1)/width,(inner-1)/(2*size))).add(origin))
 const ink=texture(map,st)
 const material=new T.MeshStandardNodeMaterial()
 material.colorNode=vec3(ink.b.mul(1.13))
 material.roughnessNode=ink.a
 material.normalNode=normalMap(vec3(ink.rg,1))
 return {material,map,finish,set(i,tile){
  finish.setXY(i,((tile%4)*size+pad+.5)/width,((tile>>2)*size+pad+.5)/(2*size))
 }}
}
