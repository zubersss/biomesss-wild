// Sparse finite volumes at the same nodes as the editable ground. Heights
// are metres of water, each node covers 4 m². The lake is an open reservoir
// at datum. All other transfers pair a debit and credit before integration.
const LIMIT=6400
export function watershed(w){
 const n=w.cols,h=w.heights,wet=new Map(),fire=new Map(),offset=[1,-1,n,-n]
 const valid=k=>k>n&&k<h.length-n&&k%n!==0&&k%n!==n-1
 const key=(x,z)=>x<0||z<0||x>w.size||z>w.depth?-1:Math.round(x*.5)+Math.round(z*.5)*n
 let clock=0,revision=0,tick=0
 const cell=k=>{
   let a=wet.get(k)
   if(!a&&wet.size<LIMIT&&valid(k))wet.set(k,a={depth:0,ice:0})
   return a
 }
 function disk(x,z,r,fn){
   r=Math.min(50,Math.max(2,r))
   for(let j=Math.max(1,Math.ceil((z-r)/2));j<=Math.min(w.rows-2,(z+r)/2);j++)
    for(let i=Math.max(1,Math.ceil((x-r)/2));i<=Math.min(n-2,(x+r)/2);i++){
      const q=1-((2*i-x)**2+(2*j-z)**2)/(r*r)
      if(q>0)fn(j*n+i,q,i*2-x,j*2-z)
    }
 }
 function add(k,d){
   if(h[k]<0)return
   const a=cell(k)
   if(a)a.depth+=d
 }
 function rain(x,z,r,d){
   disk(x,z,r,(k,q)=>{fire.delete(k);add(k,d*q)})
   revision++
 }
 function freeze(x,z,r,seconds=18){
   disk(x,z,r,(k,q)=>{
     if(h[k]>=0&&!wet.has(k))return
     const a=cell(k);if(a)a.ice=Math.max(a.ice,seconds*(.45+.55*q))
     fire.delete(k)
   })
   revision++
 }
 function heat(x,z,r,power){
   let steam=0
   disk(x,z,r,(k,q)=>{
     const a=wet.get(k)
     if(h[k]<0||a?.depth>.003||a?.ice){
       if(a){a.ice=Math.max(0,a.ice-40*power*q);a.depth=Math.max(0,a.depth-power*q*.32)}
       steam++
     }else if(q>.33&&fire.size<95&&!w.clearAt?.(k%n*2,Math.floor(k/n)*2))fire.set(k,4+q*2)
   })
   revision++
   return steam
 }
 // Gravity moves a measured parcel. An intake over open lake water can
 // draw from the reservoir. The same quantity poured on land is finite.
 function take(x,z,r,volume){
   let total=0
   const bowl=[]
   disk(x,z,r,(k,q)=>{
     const a=wet.get(k)
     if(a?.ice)return
     const supply=h[k]<0?volume:(a?.depth||0)*4
     if(supply>0){const amount=supply*q;total+=amount;bowl.push([a,amount])}
   })
   const fraction=Math.min(1,volume/(total||1))
   for(const [a,d] of bowl)if(a)a.depth=Math.max(0,a.depth-d*fraction*.25)
   if(total)revision++
   return total*fraction
 }
 function pour(x,z,r,volume){
   let total=0
   const bowl=[]
   disk(x,z,r,(k,q)=>{
     if(h[k]<0||cell(k)){bowl.push([k,q]);total+=q}
   })
   if(!total)return false
   for(const [k,q] of bowl){fire.delete(k);add(k,volume*.25*q/total)}
   revision++;return true
 }
 function advect(f){
   const delta=new Map()
   for(const [k,a] of wet){
     if(!a.depth||a.ice)continue
     const dx=(k%n)*2-f.x,dz=2*Math.floor(k/n)-f.z,r=Math.hypot(dx,dz)
     if(r>=f.radius)continue
     const u=f.mode==='whirl'?-dz:f.dx,v=f.mode==='whirl'?dx:f.dz
     const sum=Math.abs(u)+Math.abs(v)
     if(!sum)continue
     const push=a.depth*.56*f.strength*(1-r/f.radius)/sum
     for(const [j,d] of [[k+Math.sign(u),Math.abs(u)*push],[k+n*Math.sign(v),Math.abs(v)*push]]){
       if(!d||!valid(j)||wet.get(j)?.ice||h[j]-h[k]>f.strength*2.5)continue
       if(h[j]>=0&&!cell(j))continue
       delta.set(k,(delta.get(k)||0)-d)
       if(h[j]>=0)delta.set(j,(delta.get(j)||0)+d)
     }
   }
   for(const [k,d] of delta)wet.get(k).depth+=d
 }
 function splash(x,z,r,strength){
   const moves=[]
   disk(x,z,r,(k,q,dx,dz)=>{
     const a=wet.get(k)
     if(!a)return
     if(strength>.45)a.ice=0
     if(!a.depth||a.ice)return
     const d=a.depth*Math.min(.8,strength*q),l=Math.max(1,Math.hypot(dx,dz))
     const dest=key(x+r*dx/l,z+r*dz/l)
     if(valid(dest)&&(h[dest]<0||cell(dest))){a.depth-=d;moves.push([dest,d])}
   })
   for(const [k,d] of moves)add(k,d)
   revision++
 }
 function flow(dt){
   const delta=new Map(),directions=[],active=[...wet]
   for(const [k,a] of active){
     if(a.ice>0){a.ice=Math.max(0,a.ice-dt);continue}
     if(h[k]<0){a.depth=0;continue}
     if(a.depth<=.00001)continue
     let sum=0
     directions.length=0
     for(const off of offset){
       const j=k+off
       if(!valid(j)||wet.get(j)?.ice>0)continue
       const head=h[k]+a.depth-Math.max(0,h[j])-(wet.get(j)?.depth||0)
       if(head>.0001){directions.push(j,head);sum+=head}
     }
     // No flow beyond the wet front or uphill. Bound outflow by the
     // donor's available water and the four-neighbour stability limit.
     const fraction=Math.min(dt*1.65,a.depth*.76/(sum||1))
     for(let i=0;i<directions.length;i+=2){
       const j=directions[i],vol=directions[i+1]*fraction
       if(h[j]>=0&&!cell(j))continue
       delta.set(k,(delta.get(k)||0)-vol)
       if(h[j]>=0)delta.set(j,(delta.get(j)||0)+vol)
     }
   }
   for(const [k,d] of delta)wet.get(k).depth+=d
   for(const [k,a] of wet){
     if(a.depth>.003)fire.delete(k)
     // A sub-millimetre film soaks into dry soil.
     if(a.depth<.0005&&!a.ice)wet.delete(k)
   }
   if(active.length)revision++
 }
 function step(dt,f,emit,scorch){
   clock+=dt
   while(clock>=.1){
     clock-=.1;tick++
     if(f&&Math.abs(f.y-w.height(f.x,f.z))<f.radius+6){
       if(f.mode==='push'||f.mode==='whirl')advect(f)
       if(f.mode==='rain')rain(f.x,f.z,f.radius,.084*f.strength)
       if(f.mode==='ice')freeze(f.x,f.z,f.radius)
       if(f.mode==='fire')heat(f.x,f.z,Math.min(9,f.radius*.5),.19)
     }
     flow(.1)
     let count=0
     for(const [k,s] of [...fire]){
       const x=k%n*2,z=Math.floor(k/n)*2
       if(s<.11||h[k]<0){fire.delete(k);continue}
       fire.set(k,s-.1)
       if((k+tick)%5===0&&count++<5)emit?.(x,h[k]+.15,z,'fire',36,3)
       if(s>3&&tick%5===0){
         scorch?.(x,h[k],z,2.3,.36)
         if((k+tick)%13===0&&fire.size<95){
           const j=k+1
           if(valid(j)&&h[j]>.2&&!wet.has(j)&&!fire.has(j)&&!w.clearAt?.(x+2,z))fire.set(j,3.9)
         }
       }
     }
   }
 }
 function level(x,z){
   if(!wet.size||x<0||z<0||x>w.size||z>w.depth)return 0
   const i=Math.min(n-2,x>>1),j=Math.min(w.rows-2,z>>1),k=j*n+i
   const u=x*.5-i,v=z*.5-j
   const a=wet.get(k),b=wet.get(k+1),c=wet.get(k+n),d=wet.get(k+n+1)
   if(!a&&!b&&!c&&!d)return 0
   const height=u+v<1?(a?.depth||0)*(1-u-v)+(b?.depth||0)*u+(c?.depth||0)*v:
    (d?.depth||0)*(u+v-1)+(b?.depth||0)*(1-v)+(c?.depth||0)*(1-u)
   return height>.005?Math.max(0,w.height(x,z)+height):0
 }
 const frozen=(x,z)=>!!wet.get(key(x,z))?.ice
 function restore(record){
   wet.clear();fire.clear();clock=tick=0;revision++
   if(!Array.isArray(record))return
   for(const row of record.slice(0,LIMIT)){
     if(!Array.isArray(row))continue
     const [k,d,t]=row
     if(Number.isInteger(k)&&valid(k)&&d>=0&&t>=0&&Number.isFinite(t+d))wet.set(k,{depth:d,ice:t})
   }
 }
 return {wet,fire,flow,step,rain,freeze,heat,take,pour,splash,level,frozen,restore,
   save:()=>Array.from(wet,([k,a])=>[k,a.depth,a.ice]),get revision(){return revision}}
}

// Share the terrain diagonal. Adjacent tiles read the same wet vertices.
// Dry banks taper just below the actual surface.
export function runoff(T,scene,w,water){
 const hyd=w.water,film=new T.BufferAttribute(new Float32Array(LIMIT*4*4),1),frost=new T.BufferAttribute(new Float32Array(LIMIT*4*4),1)
 const g=new T.BufferGeometry(),points=new T.BufferAttribute(new Float32Array(LIMIT*4*4*3),3)
 const index=new Uint32Array(LIMIT*4*6)
 for(let i=0;i<index.length/6;i++){const k=i*4;index.set([k,k+2,k+1,k+1,k+2,k+3],i*6)}
 g.setAttribute('film',film);g.setAttribute('frost',frost);g.setAttribute('position',points);g.setIndex(new T.BufferAttribute(index,1))
 const m=new T.Mesh(g,water);m.frustumCulled=false;m.name='Runoff and ice';scene.add(m)
 let rev=-1,land=-1
 const n=w.cols,offsets=[0,1,n,n+1]
 return ()=>{
   if(hyd.revision===rev&&w.version===land)return
   rev=hyd.revision;land=w.version
   const tiles=new Set()
   for(const [k,a] of hyd.wet)if(a.depth>.005||a.ice)for(const d of offsets)tiles.add(k-d)
   let i=0
   for(const k of tiles)for(const d of offsets){
     const j=k+d,a=hyd.wet.get(j),bed=w.heights[j]
     const y=a?.ice?Math.max(0,bed+a.depth)+.075:a?bed+a.depth+.006:Math.max(-.04,bed-.043)
     film.setX(i,a?.ice?1:Math.min(1,a?.depth||0));frost.setX(i,a?.ice?1:0)
     points.setXYZ(i++,2*(j%n),y,2*Math.floor(j/n))
   }
   m.visible=!!i
   if(i){film.clearUpdateRanges();film.addUpdateRange(0,i);film.needsUpdate=true;frost.clearUpdateRanges();frost.addUpdateRange(0,i);frost.needsUpdate=true;g.setDrawRange(0,i*1.5);points.clearUpdateRanges();points.addUpdateRange(0,i*3);points.needsUpdate=true}
 }
}
