// Diffuse skylight through branch clusters. The offline canopy study
// selected these ellipsoid profiles and extinction rates per metre.
const profiles={
  prairie:[.10,.70,1.15],jungle:[.10,.70,1.5],snow:[.16,.62,1.74],dunes:[-.05,.39,1.2]
};
const samples=16;

// Transform the rays and points into a frame where the crowns are
// spheres. Do not normalize the stretched rays: t still measures metres.
export function crownExposure(biome,crowns,positions){
  const [shift,height,density]=profiles[biome]||profiles.prairie;
  const rays=new Float64Array(samples*4),path=new Float64Array(samples);
  const exposure=new Float32Array(positions.length/3);
  for(let i=0;i<samples;i++){
    const y=Math.sqrt((i+.5)/samples),phi=i*2.39996323;
    const r=Math.sqrt(1-y*y),x=r*Math.cos(phi),z=r*Math.sin(phi),v=y/height;
    rays[4*i]=x;rays[4*i+1]=v;rays[4*i+2]=z;rays[4*i+3]=x*x+v*v+z*z;
  }
  for(let i=0;i<exposure.length;i++){
    const x=positions[3*i],y=positions[3*i+1],z=positions[3*i+2];
    path.fill(0);
    for(const c of crowns){
      const px=x-c.x,py=(y-c.y-shift*c.r)/height,pz=z-c.z;
      // The ray interval solves a*t² + 2*b*t + q = 0. If the point
      // starts inside the crown only the distance to the exit counts.
      const q=px*px+py*py+pz*pz-c.r*c.r;
      for(let k=0,j=0;k<samples;k++,j+=4){
        const b=px*rays[j]+py*rays[j+1]+pz*rays[j+2];
        if(q>=0&&b>=0)continue;
        const a=rays[j+3],delta=b*b-a*q;
        if(delta<=0)continue;
        const half=Math.sqrt(delta);
        path[k]+=(q<0?half-b:2*half)/a;
      }
    }
    let sum=0;
    for(let k=0;k<samples;k++)sum+=Math.exp(-.71*density*path[k]);
    exposure[i]=sum/samples;
  }
  return exposure;
}

// Center each channel by its integrated energy over the triangles.
// Different tessellations and lower detail levels keep their original
// overall palette. Warm light reaches the tips, cooler light the gaps.
export function shadeCrown(geometry,biome,crowns){
  const pos=geometry.attributes.position.array,rgb=geometry.attributes.color.array;
  const exposure=crownExposure(biome,crowns,pos),index=geometry.index.array;
  const weight=new Float64Array(exposure.length);
  for(let i=0;i<index.length;i+=3){
    const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3;
    const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2];
    const u=pos[c]-pos[a],v=pos[c+1]-pos[a+1],w=pos[c+2]-pos[a+2];
    const area=Math.sqrt((y*w-z*v)**2+(z*u-x*w)**2+(x*v-y*u)**2);
    weight[index[i]]+=area;weight[index[i+1]]+=area;weight[index[i+2]]+=area;
  }
  const strength=[.41,.33,.22];
  for(let ch=0;ch<3;ch++){
    let total=0,lit=0;
    for(let i=0;i<weight.length;i++){
      const flux=weight[i]*rgb[3*i+ch];
      total+=flux;lit+=flux*exposure[i];
    }
    if(!total)continue;
    const mean=lit/total;
    for(let i=0;i<weight.length;i++)rgb[3*i+ch]*=1+strength[ch]*(exposure[i]-mean);
  }
}
