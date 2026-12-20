// Detached, folded petals have their own angular velocity. Unlike the
// grain bank, these keep the pigment of the plant that released them.
export function createPetals(T,scene,w){
 const limit=384,items=[],current={},g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute([0,0,-1,-.57,.11,-.12,.61,.07,0,0,-.19,.02,-.38,.31,.8,.41,.28,.94],3))
 g.setIndex([0,1,3,3,2,0,3,1,4,3,4,5,3,5,2]);g.computeVertexNormals()
 const m=new T.MeshLambertMaterial({side:T.DoubleSide,emissive:0x431907,emissiveIntensity:.33})
 const mesh=new T.InstancedMesh(g,m,limit),o=new T.Object3D(),ink=new T.Color()
 mesh.frustumCulled=false;mesh.count=0;mesh.name='Drifting petals';scene.add(mesh)
 let seed=271,fall=0
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
 function emit(x,y,z,color,n,vx=0,vz=0){
  for(let i=0;i<n&&items.length<limit;i++){
   const a=random()*6.28,r=random()*1.3,c=Math.cos(a),s=Math.sin(a)
   items.push({x:x+c*r,y:y+random()*.45,z:z+s*r,vx:c*2.3+vx*.21,vy:1.45+random()*3,
    vz:s*2.3+vz*.21,a,scale:.037+random()*.063,age:2.1+random()*3.4,color})
  }
 }
 w.drift=emit
 return {emit,clear(){items.length=0;mesh.count=0},step(dt,t,p,f){
  // A loose flurry shares the petal batch and force field. Flakes are
  // atmospheric detail, separate from the movable snow on the ground.
  if(w.biome==='snow'){
   fall+=dt*37
   let n=items.length?Math.floor(fall):160
   fall%=1
   while(n-->0&&items.length<230){
    const x=p.x+random()*27-15,z=p.z+random()*26-13
    items.push({x,z,y:p.y+(items.length<160?random()*10:9+random()),vx:1,vy:-1.5,vz:.37,a:random()*6.28,
     scale:.013+random()*.035,age:7.2,color:0xf1fdff})
   }
  }
  let j=0
  for(let i=items.length-1;i>=0;i--){
   const b=items[i],dx=b.x-f.x,dz=b.z-f.z,dist=Math.hypot(dx,dz,b.y-f.y)
   const u=f.strength>0&&dist<f.radius?(1-dist/f.radius)*f.strength*dt:0
   const flutter=Math.sin(b.a+t*5+b.z*.41)
   b.vx+=(1.9+1.7*flutter-b.vx)*dt*1.55;b.vz+=(.62+Math.cos(t*3.4+b.x)-b.vz)*dt
   b.vy+=(-1.25+flutter*.96-b.vy)*dt*1.49
   if(f.mode==='whirl'){b.vx-=dz*u*6;b.vz+=dx*u*6;b.vy+=u*16}
   if(f.mode==='push'||f.mode==='throw'){b.vx+=f.dx*u*52;b.vz+=f.dz*u*52;b.vy+=u*11}
   if(f.mode==='gather'){b.vx-=dx*u*7;b.vz-=dz*u*7;b.vy+=(f.y-b.y)*u*7}
   if(f.mode==='lift')b.vy+=u*21
   if(f.mode==='rain')b.vy-=u*9
   if(f.mode==='fire')b.age-=u*12
   b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;b.age-=dt
   const ground=w.height(b.x,b.z),surface=w.water.level(b.x,b.z),bed=Math.max(ground,surface)
   const resting=b.y<=bed+.048&&b.vy<=0
   if(resting){
    // Water carries the petal until it beaches, freezes or is lifted.
    b.y=bed+.036;b.vy=0
    if(surface>ground+.015&&!w.water.frozen?.(b.x,b.z)){
     const flow=w.water.current?.(b.x,b.z,current)
     const q=Math.min(1,dt*10)
     b.vx+=((flow?.x||0)+.14-b.vx)*q;b.vz+=((flow?.z||0)-b.vz)*q
    }else{b.age=Math.min(.5,b.age);b.vx=b.vz=0}
   }else if(b.y<bed+.036)b.y=bed+.036
   if(b.age<=0||Math.abs(p.x-b.x)>100||Math.abs(p.z-b.z)>100){items.splice(i,1);continue}
   o.position.set(b.x,b.y,b.z);o.scale.setScalar(b.scale*Math.min(1,b.age*2.5))
   if(resting)o.rotation.set(.07*flutter,t*.36+b.a,0)
   else o.rotation.set(1.8*flutter,t*2.6+b.a,b.a+2*flutter)
   o.updateMatrix()
   mesh.setMatrixAt(j,o.matrix);mesh.setColorAt(j++,ink.setHex(b.color).multiplyScalar(1.35))
  }
  mesh.count=j;mesh.visible=j>0
  if(j)for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,j*attr.itemSize);attr.needsUpdate=true
  }
 }}
}
