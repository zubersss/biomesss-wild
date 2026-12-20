import {World} from '../src/world.js'
import {watershed,runoff} from '../src/watershed.js'
import * as T from 'three/webgpu'
// Paired hydraulic replay of the nine-second tap at the benchmark spawn.
// Record submitted runoff geometry independent of clocks or rendering backend.
// The legacy case reproduces 0.084 m per 100 ms times the .9 storm strength.
for(const biome of ['prairie','dunes']){
 const w=new World(biome),p={x:514,z:498,y:w.height(514,498)+2,radius:50,mode:'rain',strength:.9}
 for(const modern of [false,true]){
  const scene=new T.Scene();const h=w.water=watershed(w)
  const update=runoff(T,scene,w,new T.MeshBasicMaterial()),m=scene.children[0]
  let tris=0,maximum=0,depth=0
  for(let j=0;j<90;j++){
   const storm={x:p.x,z:p.z,radius:p.radius,strength:Math.min(1,.022*(89-j))}
   p.downpour=modern
   h.step(.1,p,null,null,modern?storm:null)
   update()
   const n=m.visible?m.geometry.drawRange.count/3:0
   tris+=n;maximum=Math.max(maximum,n)
   depth=Math.max(depth,h.level(p.x,p.z)-w.height(p.x,p.z))
  }
  console.log(biome,modern?'storm':'legacy','mean rendered runoff tris',Math.round(tris/90),'max',maximum,'max depth at origin (m)',depth.toFixed(4))
 }
}
