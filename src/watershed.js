// Water depth in metres on the editable 2 m lattice. A node represents
// 4 m². Below zero the lake is an open reservoir. Inland exchanges use
// paired debits and credits, applied simultaneously at the end of a pass.
const LIMIT=6400, FRONT=LIMIT-128, FILM=.005, HOT=95
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
export function watershed(w){
 const n=w.cols,h=w.heights,wet=new Map(),fire=new Map(),offset=[1,-1,n,-n]
 const px=k=>k%n*2,pz=k=>Math.floor(k/n)*2
 const valid=k=>k>n&&k<h.length-n&&k%n!==0&&k%n!==n-1
 const key=(x,z)=>x>=0&&z>=0&&x<=w.size&&z<=w.depth?Math.round(x*.5)+Math.round(z*.5)*n:-1
 let clock=0,revision=0,impulses=0,tick=0
 const gusts=[],touched=new Set()
 function cell(k,limit=LIMIT){
   let a=wet.get(k)
   if(!a&&wet.size<limit&&valid(k)){
     // Only a shoreline change needs a sparse map lookup. Link neighbours
     // both ways so interior faces can be evaluated directly every tick.
     a={k,depth:0,ice:0,vx:0,vz:0,delta:0,mx:0,mz:0,near:[null,null,null,null],edge:0}
     for(let i=0;i<4;i++){
       const j=k+offset[i]
       if(!valid(j)){a.edge|=1<<i;continue}
       const b=wet.get(j)
       if(b){a.near[i]=b;b.near[i^1]=a}
     }
     wet.set(k,a)
   }
   return a
 }
 function remove(k,a){
   for(let i=0;i<4;i++){
     const b=a.near[i]
     if(b)b.near[i^1]=null
   }
   wet.delete(k)
 }
 function disk(x,z,r,fn){
   if(!(r>0)||!Number.isFinite(x+z+r))return
   r=clamp(r,2,50)
   for(let j=Math.max(1,Math.ceil((z-r)/2));j<=Math.min(w.rows-2,(z+r)/2);j++)
    for(let i=Math.max(1,Math.ceil((x-r)/2));i<=Math.min(n-2,(x+r)/2);i++){
      const dx=i*2-x,dz=j*2-z,q=1-(dx*dx+dz*dz)/(r*r)
      if(q>0)fn(j*n+i,q,dx,dz)
    }
 }
 function rain(x,z,r,d){
   if(!(d>0&&Number.isFinite(d)))return
   let added=0
   disk(x,z,r,(k,q)=>{
     fire.delete(k)
     if(h[k]<0)return
     const a=cell(k)
     if(a){a.depth+=d*q;added+=d*q}
   })
   if(added)revision++
   return added*4
 }
 function freeze(x,z,r,seconds=18){
   if(!(seconds>0&&Number.isFinite(seconds)))return
   let changed=false
   disk(x,z,r,(k,q)=>{
     fire.delete(k)
     if(h[k]>=0&&!(wet.get(k)?.depth>FILM))return
     const a=cell(k)
     if(!a)return
     if(!a.ice)changed=true
     a.ice=Math.max(a.ice,seconds*(.45+.55*q))
     a.vx=a.vz=0
   })
   if(changed)revision++
 }
 // Ice strength is stored as remaining seconds of cold. Heating spends
 // that energy first. A gentle thaw never boils water or ignites grass.
 function thaw(x,z,r,amount=1){
   if(!(amount>0&&Number.isFinite(amount)))return 0
   let count=0
   disk(x,z,r,(k,q)=>{
     const a=wet.get(k)
     if(!a?.ice)return
     a.ice=Math.max(0,a.ice-40*amount*q)
     if(!a.ice&&a.depth===0)remove(k,a)
     count++
   })
   if(count)revision++
   return count
 }
 const combustible=k=>valid(k)&&h[k]>.2&&!wet.has(k)&&!w.clearAt?.(px(k),pz(k))
 function heat(x,z,r,power){
   if(!(power>0&&Number.isFinite(power)))return 0
   let steam=0
   disk(x,z,r,(k,q)=>{
     const a=wet.get(k),energy=power*q
     if(h[k]<0||a?.depth>0||a?.ice){
       if(a){
         const boiling=Math.max(0,energy-a.ice/40)
         a.ice=Math.max(0,a.ice-40*energy)
         a.depth=Math.max(0,a.depth-boiling*.32)
         if(!a.ice&&!a.depth)remove(k,a)
       }
       steam++
     }else if(q>.33&&fire.size<HOT&&combustible(k))fire.set(k,4+q*2)
   })
   if(steam)revision++
   return steam
 }
 // Gravity transfers m³. A lake intake can supply any unmet share.
 function take(x,z,r,volume){
   if(!(volume>0&&Number.isFinite(volume)))return 0
   const bowl=[]
   let available=0,reservoir=false
   disk(x,z,r,(k,q)=>{
     const a=wet.get(k)
     if(a?.ice)return
     if(h[k]<0){reservoir=true;return}
     if(!a?.depth)return
     const d=a.depth*q*4
     bowl.push([k,a,d]);available+=d
   })
   const fraction=Math.min(1,volume/(available||1))
   for(const [k,a,d] of bowl){
     a.depth=Math.max(0,a.depth-d*fraction*.25)
     if(!a.depth)remove(k,a)
   }
   if(available)revision++
   return reservoir?volume:available*fraction
 }
 function pour(x,z,r,volume){
   if(!(volume>0&&Number.isFinite(volume)))return false
   let total=0
   const bowl=[]
   // Explicit transfers can use the last 128 slots, which are reserved
   // from flow at the front. Reject a full destination without a debit.
   disk(x,z,r,(k,q)=>{
     if(wet.get(k)?.ice)return
     if(h[k]<0||cell(k)){bowl.push([k,q]);total+=q}
   })
   if(!total)return false
   for(const [k,q] of bowl){
     fire.delete(k)
     if(h[k]>=0)wet.get(k).depth+=volume*.25*q/total
   }
   revision++
   return true
 }

 // Take a fixed slice of the free surface in the direction of a gust.
 // An impulse may climb a low lip but cannot jump through a levee or ice.
 function exchange(a,k,j,d,impulse=false,i=j-k===1?0:j-k===-1?1:j-k===n?2:3){
   if(!(d>0)||a.edge&1<<i||a.near[i]?.ice)return
   const dest=h[j]>=0?a.near[i]||cell(j,FRONT):null
   if(!dest&&h[j]>=0)return
   if(impulse){touched.add(k);if(dest)touched.add(j)}
   const x=j-k===1?d:j-k===-1?-d:0,z=j-k===n?d:j-k===-n?-d:0
   a.delta-=d;a.mx+=x;a.mz+=z
   if(dest){dest.delta+=d;dest.mx+=x;dest.mz+=z}
 }
 function shove(k,a,u,v,mass,rise){
   const sum=Math.abs(u)+Math.abs(v)
   if(!sum||!(mass>0))return
   const x=k+Math.sign(u),z=k+n*Math.sign(v)
   if(h[x]-h[k]<=rise)exchange(a,k,x,mass*Math.abs(u)/sum,true)
   if(h[z]-h[k]<=rise)exchange(a,k,z,mass*Math.abs(v)/sum,true)
 }
 // Average incoming and outgoing face speeds. Limit the response
 // to isolated droplets so floating timber doesn't receive huge impulses.
 function integrateCell(k,a,dt,gain){
   const scale=1/(Math.max(.06,a.depth+.5*a.delta)*dt)
   a.vx+=(clamp(a.mx*scale,-5,5)-a.vx)*gain
   a.vz+=(clamp(a.mz*scale,-5,5)-a.vz)*gain
   if(a.delta){
     a.depth=Math.max(0,a.depth+a.delta)
     if(fire.size&&a.depth>.003)fire.delete(k)
   }
   a.delta=a.mx=a.mz=0
   if(!a.ice&&!a.depth)remove(k,a)
 }
 function commitImpulse(){
   // Kicking a puddle must not damp currents in a distant river.
   if(!touched.size)return
   for(const k of touched)integrateCell(k,wet.get(k),.1,.45)
   touched.clear()
   revision++
 }
 function breeze(x,z,r,u,v,kind,strength){
   // A gust can wake floating timber without changing the lake geometry.
   impulses++
   if(gusts.length===10)gusts.shift()
   gusts.push({x,z,r,u,v,kind,strength,life:1})
 }
 function advect(f){
   const whirl=f.mode==='whirl',s=clamp(f.strength,0,1)
   if(!s)return
   breeze(f.x,f.z,f.radius,f.dx||0,f.dz||0,whirl?'spin':'push',s)
   for(const a of wet.values()){
     const k=a.k
     if(!a.depth||a.ice)continue
     const dx=px(k)-f.x,dz=pz(k)-f.z,r=Math.hypot(dx,dz)
     if(r>=f.radius)continue
     shove(k,a,whirl?-dz:f.dx,whirl?dx:f.dz,a.depth*.56*s*(1-r/f.radius),s*2.5)
   }
   commitImpulse()
 }
 function splash(x,z,r,strength,forwardX=0,forwardZ=0){
   if(!(r>0&&strength>0&&Number.isFinite(x+z+r+strength)))return
   breeze(x,z,r,0,0,'splash',strength)
   // An oblique impact transfers some horizontal momentum. Keep the
   // radial component, even for a fast delivery into shallow water.
   const speed=Math.hypot(forwardX,forwardZ)
   const bias=Number.isFinite(speed)?Math.min(.72,speed*.07):0
   const ux=bias?forwardX/speed:0,uz=bias?forwardZ/speed:0
   if(bias&&h[key(x,z)]<0)breeze(x,z,r,ux,uz,'push',bias*strength*4)
   let changed=false
   // The impact breaks local ice first. Weak impacts chip the perimeter.
   disk(x,z,r,(k,q)=>{
     const a=wet.get(k)
     if(!a?.ice)return
     const impulse=strength*Math.sqrt(q)
     a.ice=impulse>.45?0:Math.max(0,a.ice-impulse*9)
     if(!a.ice){
       changed=true
       if(!a.depth)remove(k,a)
     }
   })
   disk(x,z,r,(k,q,dx,dz)=>{
     const a=wet.get(k)
     if(!a?.depth||a.ice)return
     const total=a.depth*Math.min(.8,strength*q),rise=2.5*strength
     const mass=total*(1-bias)
     if(bias)shove(k,a,ux,uz,total*bias,rise)
     if(dx||dz)shove(k,a,dx,dz,mass,rise)
     else for(const off of offset)if(h[k+off]-h[k]<=rise)exchange(a,k,k+off,mass*.25,true)
   })
   commitImpulse()
   if(changed)revision++
 }
 const heads=new Float64Array(4)
 function integrate(dt){
   for(const a of wet.values()){
     const k=a.k
     if(a.ice){
       a.ice=Math.max(0,a.ice-dt)
       if(!a.ice)revision++
       continue
     }
     if(h[k]<0){a.delta=-a.depth;continue}
     if(!a.depth)continue
     const surface=h[k]+a.depth,depth=Math.min(3,a.depth),drag=.45*depth/(depth+.035)
     let sum=0
     for(let i=0;i<4;i++){
       const j=k+offset[i],b=a.near[i]
       if(a.edge&1<<i||b?.ice){heads[i]=0;continue}
       const head=surface-Math.max(0,h[j])-(b?.depth||0)
       // Average the previous currents on this face before committing
       // any new velocity. A river coasts over flat ground. Its maximum
       // uphill reach follows the kinetic head v² / (2 g).
       const face=(i<2?a.vx+(b?.vx||0):a.vz+(b?.vz||0))*(i&1?-.5:.5)
       if(head<0&&(face<=0||-19.62*head>=face*face)){heads[i]=0;continue}
       const carried=face*depth*drag
       // The reciprocal two metre spacing is folded into the transport
       // factor. A little more drag at the wetting edge settles thin film.
       const rate=1.35*head+carried
       heads[i]=rate>.00012?rate:0
       sum+=heads[i]
     }
     // Bound outflow by the available volume and the explicit stability
     // limit. New cells are empty until commit, so order is immaterial.
     if(!sum)continue
     const fraction=Math.min(dt,a.depth*.76/sum)
     for(let i=0;i<4;i++)if(heads[i])exchange(a,k,k+offset[i],heads[i]*fraction,false,i)
   }
   let moved=false
   const gain=1-Math.exp(-dt*6)
   for(const a of wet.values()){
     const k=a.k
     if(a.delta||Math.abs(a.vx)+Math.abs(a.vz)>.002)moved=true
     integrateCell(k,a,dt,gain)
     // The thinnest films soak into soil. Keep an explicit budget
     // for this sink, separate from exchange with the open lake.
     if(a.depth>0&&a.depth<.0005&&!a.ice){
       soaked+=4*a.depth;remove(k,a)
     }
   }
   if(moved)revision++
 }
 let soaked=0
 function flow(dt){
   if(!(dt>0&&Number.isFinite(dt)))return
   while(dt>1e-8&&wet.size){
     const part=Math.min(.1,dt)
     integrate(part);dt-=part
   }
 }

 function current(x,z,out={}){
   const k=key(x,z),a=wet.get(k)
   out.x=out.z=0
   if(k<0||a?.ice)return out
   if(h[k]>=0){
     // Interpolate over the same triangle as the runoff shader. Avoid
     // a full-cell jump in speed as a swimmer or lily crosses a seam.
     const i=Math.min(n-2,x>>1),j=Math.min(w.rows-2,z>>1)
     const u=x*.5-i,v=z*.5-j,m=j*n+i
     const near=u+v<=1
     const p=wet.get(near?m:m+n+1),b=wet.get(m+1),c=wet.get(m+n)
     const wa=p&&!p.ice?Math.abs(1-u-v):0
     const wb=b&&!b.ice?(near?u:1-v):0
     const wc=c&&!c.ice?(near?v:1-u):0
     if((p?.depth||0)*wa+(b?.depth||0)*wb+(c?.depth||0)*wc>FILM){
       out.x=(p?.vx||0)*wa+(b?.vx||0)*wb+(c?.vx||0)*wc
       out.z=(p?.vz||0)*wa+(b?.vz||0)*wb+(c?.vz||0)*wc
     }
     return out
   }
   // The lake has no inland nodes. Surface waves contribute a short
   // local drift instead of displacing the whole reservoir.
   for(const b of gusts){
     const dx=x-b.x,dz=z-b.z,r=Math.hypot(dx,dz)
     if(r>=b.r)continue
     const s=(1-r/b.r)*b.life*b.strength*(b.kind==='splash'?4:.68)
     if(b.kind==='push'){out.x+=b.u*s;out.z+=b.v*s}
     else if(r>.001){
       out.x+=(b.kind==='spin'?-dz:dx)*s/r
       out.z+=(b.kind==='spin'?dx:dz)*s/r
     }
   }
   return out
 }

 // Charge travels only along cardinal wet edges. A diagonal pair of
 // puddles or an ice plug cannot short-circuit the flood fill.
 const conducting=k=>valid(k)&&!wet.get(k)?.ice&&(h[k]<0||wet.get(k)?.depth>FILM)
 const liquid=(x,z)=>conducting(key(x,z))
 function conduct(x,z,r,callback){
   if(!(r>0&&Number.isFinite(r)))return 0
   const start=key(x,z)
   if(!conducting(start))return 0
   const queue=[start],seen=new Set(queue),best=new Array(8),dist=new Float64Array(8)
   const limit=Math.min(64,r)**2
   for(let i=0;i<queue.length;i++){
     const k=queue[i]
     for(const off of offset){
       const j=k+off
       if(seen.has(j)||!conducting(j))continue
       const dx=px(j)-x,dz=pz(j)-z,d=dx*dx+dz*dz
       if(d>limit)continue
       seen.add(j);queue.push(j)
       const sector=Math.round(Math.atan2(dz,dx)*4/Math.PI+8)%8
       if(d>dist[sector]){dist[sector]=d;best[sector]=j}
     }
   }
   let count=0
   for(const k of best)if(k!==undefined){
     callback?.(px(k),Math.max(0,h[k]+(wet.get(k)?.depth||0)),pz(k))
     count++
   }
   return count
 }
 function burn(f,emit,scorch){
   let count=0
   const born=[]
   for(const [k,s] of fire){
     const x=px(k),z=pz(k)
     if(s<=.1||h[k]<0||wet.get(k)?.depth>.003){fire.delete(k);continue}
     fire.set(k,s-.1)
     const dx=x-(f?.x||0),dz=z-(f?.z||0)
     const driven=(f?.mode==='push'||f?.mode==='whirl')&&Math.hypot(dx,dz)<f.radius&&f.strength>.22
     const u=driven?(f.mode==='whirl'?-dz:f.dx||0):0,v=driven?(f.mode==='whirl'?dx:f.dz||0):0
     const norm=Math.hypot(u,v)||1
     if((k+tick)%5===0&&count++<5)emit?.(x+.62*u/norm,h[k]+.15,z+.62*v/norm,'fire',36,3)
     if(s>3&&tick%5===0)scorch?.(x,h[k],z,2.3,.36)
     if(s<3||fire.size+born.length>=HOT||tick%(driven?3:10))continue
     // Wind favours the downwind neighbour, while a fire in still air
     // creeps uphill. A finite burn time prevents a feedback chain.
     let target=-1,score=driven?.25:.16
     for(let i=0;i<4;i++){
       const j=k+offset[i],rise=h[j]-h[k]
       if(fire.has(j)||Math.abs(rise)>1.7||!combustible(j))continue
       const alignment=[u,-u,v,-v][i]/norm
       const chance=(driven?alignment:0)+rise*.25+.19*(.5+.5*Math.sin(j*1.7+tick))
       if(chance>score){score=chance;target=j}
     }
     if(target>=0)born.push([target,s-.77])
   }
   for(const [k,s] of born)if(!fire.has(k))fire.set(k,s)
 }
 function step(dt,f,emit,scorch,shower){
   if(!(dt>0&&Number.isFinite(dt)))return
   clock+=dt
   while(clock+1e-9>=.1){
     clock-=.1;tick++
     for(let i=gusts.length-1;i>=0;i--)if((gusts[i].life-=.11)<=0)gusts.splice(i,1)
     const field=f&&Math.abs(f.y-Math.max(0,w.height(f.x,f.z)))<f.radius+6?f:null
     // A nine-second spell delivers about 10 cm at the centre before
     // drainage. The directed Water jet keeps its much larger discharge.
     if(shower?.strength>0)rain(shower.x,shower.z,shower.radius,.0016*shower.strength)
     if(field){
       if(f.mode==='push'||f.mode==='whirl')advect(f)
       if(f.mode==='rain'&&!f.downpour)rain(f.x,f.z,f.radius,.084*f.strength)
       if(f.mode==='ice')freeze(f.x,f.z,f.radius)
       if(f.mode==='fire')heat(f.x,f.z,Math.min(9,f.radius*.5),.19)
     }
     flow(.1)
     if(fire.size)burn(field,emit,scorch)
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
   return height>FILM?Math.max(0,w.height(x,z)+height):0
 }
 const frozen=(x,z)=>!!wet.get(key(x,z))?.ice
 function restore(record){
   wet.clear();fire.clear();touched.clear();gusts.length=0;clock=tick=soaked=0;revision++
   if(!Array.isArray(record))return
   for(const row of record.slice(0,LIMIT)){
     if(!Array.isArray(row))continue
     const [k,d,t,vx=0,vz=0]=row
     if(Number.isInteger(k)&&valid(k)&&d>=0&&t>=0&&Number.isFinite(t+d)&&(d||t)){
       const a=cell(k);a.depth=d;a.ice=t
       a.vx=!t&&Number.isFinite(vx)?clamp(vx,-5,5):0
       a.vz=!t&&Number.isFinite(vz)?clamp(vz,-5,5):0
     }
   }
 }
 // Share the lake's short-lived impulses with the particle compute shader.
 // Each record is two vec4s. The caller owns and reuses this memory.
 function writeSurges(dst,start){
   let i=start
   for(const b of gusts){
     dst[i++]=b.x;dst[i++]=b.z;dst[i++]=b.r
     dst[i++]=b.life*b.strength*(b.kind==='splash'?4:.68)
     dst[i++]=b.u;dst[i++]=b.v
     dst[i++]=b.kind==='push'?0:b.kind==='spin'?2:1
     i++
   }
   return gusts.length
 }
 return {wet,fire,flow,step,rain,freeze,heat,thaw,take,pour,splash,level,current,frozen,liquid,conduct,restore,writeSurges,
   save:()=>Array.from(wet,([k,a])=>a.vx||a.vz?[k,a.depth,a.ice,a.vx,a.vz]:[k,a.depth,a.ice]),
   get revision(){return revision+impulses},get surfaceRevision(){return revision},get soaked(){return soaked}}
}

// Share the terrain diagonal and one vertex per sample, including the
// dry border. A fully disconnected set needs at most nine per wet node.
export function runoff(T,scene,w,water){
 const hyd=w.water,g=new T.BufferGeometry(),points=new T.BufferAttribute(new Float32Array(LIMIT*9*3),3)
 const film=new T.BufferAttribute(new Float32Array(LIMIT*9),1),frost=new T.BufferAttribute(new Float32Array(LIMIT*9),1)
 const flow=new T.BufferAttribute(new Int16Array(LIMIT*9*2),2,true)
 const index=new T.BufferAttribute(new Uint16Array(LIMIT*4*6),1)
 // Explicit update ranges below. DynamicDrawUsage forces an extra upload
 // even on the many render frames between simulation ticks.
 g.setAttribute('currentXZ',flow)
 g.setAttribute('film',film);g.setAttribute('frost',frost);g.setAttribute('position',points);g.setIndex(index)
 const m=new T.Mesh(g,water);m.frustumCulled=false;m.visible=false;m.name='Runoff and ice';scene.add(m)
 m.userData.noMirror=true
 let rev=-1,land=-1
 // A compact lookup for the active patch, independent of world size.
 // The largest disconnected footprint has 9*6400 = 57600 vertices.
 const n=w.cols,slots=new Uint16Array(65536),keys=new Uint32Array(LIMIT*9)
 const flags=new Uint8Array(keys.length),tris=index.array
 let vertices=0,count=0,surface=0
 function vertex(k){
   let slot=Math.imul(k,0x9e3779b1)>>>16
   while(slots[slot]){
     const i=slots[slot]-1
     if(keys[i]===k)return i
     slot=(slot+1)&65535
   }
   const i=vertices++
   keys[i]=k;slots[slot]=i+1;flags[i]=0
   return i
 }
 function tile(k){
   const a=vertex(k)
   if(flags[a]&1)return a
   flags[a]|=1
   const b=vertex(k+1),c=vertex(k+n),d=vertex(k+n+1)
   tris[count++]=a;tris[count++]=c;tris[count++]=b
   tris[count++]=b;tris[count++]=c;tris[count++]=d
   return a
 }
 function covered(k){
   let slot=Math.imul(k,0x9e3779b1)>>>16
   while(slots[slot]){
     const i=slots[slot]-1
     if(keys[i]===k)return flags[i]&2
     slot=(slot+1)&65535
   }
   return false
 }
 function publish(a,count){
   a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true
 }
 let primed=false
 return (prime=false)=>{
   // Let the regular water pipeline encounter one invisible degenerate
   // triangle behind the loading curtain, even in a dry initial valley.
   // Never add a wet cell or replace an existing saved pool.
   if(primed){m.visible=false;g.setDrawRange(0,0);primed=false}
   if(prime&&!hyd.wet.size&&rev<0){
     m.visible=primed=true;g.setDrawRange(0,3)
     return
   }
   const version=hyd.surfaceRevision??hyd.revision
   if(version===rev&&w.version===land)return
   rev=version;land=w.version
   // Depth shifts much more often than the shoreline moves. Keep the
   // topology and GPU index buffer intact when the wet footprint agrees.
   let live=0,changed=false
   for(const a of hyd.wet.values())if(a.depth>FILM||a.ice){
     if(!covered(a.k)){changed=true;break}
     live++
   }
   if(changed||live!==surface){
     slots.fill(0);vertices=count=surface=0
     for(const a of hyd.wet.values())if(a.depth>FILM||a.ice){
       const k=a.k
       flags[tile(k)]|=2
       tile(k-1);tile(k-n);tile(k-n-1);surface++
     }
     m.visible=!!count
     g.setDrawRange(0,count)
     if(count)publish(index,count)
   }
   if(!m.visible)return
   for(let i=0;i<vertices;i++){
     const k=keys[i]
     const a=hyd.wet.get(k),bed=w.heights[k]
     const y=a?.ice?Math.max(0,bed+a.depth)+.075:a?bed+a.depth+.006:Math.max(-.04,bed-.043)
     film.setX(i,a?.ice?1:Math.min(1,a?.depth||0));frost.setX(i,a?.ice?1:0)
     flow.setXY(i,a&&!a.ice?a.vx*.2:0,a&&!a.ice?a.vz*.2:0)
     points.setXYZ(i,2*(k%n),y,2*Math.floor(k/n))
   }
   publish(film,vertices);publish(frost,vertices);publish(flow,vertices);publish(points,vertices)
 }
}
