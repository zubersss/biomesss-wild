// Offline ray transport through 0.15 m, 1 m and 4 m of water. Each row
// starts with sin(solar elevation), followed by three RGB fluxes per
// 100,000 incident photons. The bottom and medium vary across biomes.
// Input colours are estimates. Surface reflections are evaluated separately.
const beds={
 prairie:[
  [0.08,5502,5216,3341,2164,3970,2754,231,1767,1582],
  [0.16,8769,8307,5319,3482,6351,4401,369,2822,2518],
  [0.4,12779,12052,7713,5231,9269,6391,538,4167,3652],
  [0.75,13992,13073,8358,6126,10218,6985,617,4721,3984],
  [1.0,14172,13158,8404,6491,10394,7064,676,4935,4057]
 ],
 jungle:[
  [0.08,2262,2008,1274,913,1561,1106,424,1169,1009],
  [0.16,3608,3201,2031,1463,2487,1758,674,1855,1601],
  [0.4,5263,4641,2936,2129,3533,2459,897,2521,2158],
  [0.75,5737,5002,3152,2357,3715,2504,813,2365,1982],
  [1.0,5812,5027,3159,2449,3703,2447,682,2076,1695]
 ],
 dunes:[
  [0.08,11611,10354,6083,4288,7277,4771,275,2553,2227],
  [0.16,18515,16497,9687,6878,11620,7612,446,4099,3566],
  [0.4,26978,23938,14052,10373,17054,11131,710,6220,5324],
  [0.75,29487,25946,15210,12177,18926,12255,964,7412,6142],
  [1.0,29918,26175,15338,12958,19386,12491,1163,7969,6461]
 ],
 snow:[
  [0.08,7839,10398,10898,3131,8537,9928,216,4641,7329],
  [0.16,12526,16600,17395,5028,13638,15850,349,7436,11716],
  [0.4,18233,24047,25185,7567,19876,23010,561,11054,17153],
  [0.75,19930,26030,27230,8845,21775,25009,770,12622,18985],
  [1.0,20203,26211,27398,9367,22072,25216,921,13155,19376]
 ]
}

export function columnFlux(biome,mu,out){
 const rows=beds[biome]||beds.prairie
 let i=1
 while(i<rows.length-1&&rows[i][0]<mu)i++
 const a=rows[i-1],b=rows[i],t=Math.max(0,Math.min(1,(mu-a[0])/(b[0]-a[0])))
 for(let j=0;j<9;j++)out[j]=(a[j+1]+t*(b[j+1]-a[j+1]))*.00001
 return out
}

export function waterColumn(T,uniform,biome){
 const near=uniform(new T.Vector3()),mid=uniform(new T.Vector3()),deep=uniform(new T.Vector3())
 const levels=[near.value,mid.value,deep.value]
 const base=new Float32Array(9),silt=new Float32Array(9)
 return {near,mid,deep,update(mu,weather,sun,night){
  columnFlux(biome,mu,base)
  columnFlux('jungle',mu,silt)
  // Diffuse skylight still reaches a shadowed riverbed. A storm lifts
  // sediment and softens the blue/green contrast of the deeper water.
  const solids=weather*(biome==='snow'?.16:.38)
  const key=.44*(1-weather)*(1-night)
  const gain=biome==='dunes'?1.17:biome==='snow'?1.19:1.78
  for(let i=0;i<3;i++){
   const c=levels[i],k=i*3
   c.set(base[k]+(silt[k]-base[k])*solids,base[k+1]+(silt[k+1]-base[k+1])*solids,
    base[k+2]+(silt[k+2]-base[k+2])*solids)
   c.x*=gain*(1+key*(sun.r-1)-.32*night)
   c.y*=gain*(1+key*(sun.g-1)-.1*night)
   c.z*=gain*(1+key*(sun.b-1)+.18*night)
  }
 }}
}
