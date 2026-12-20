import {WIDTH,DEPTH} from './grid.js'
import {grassTint} from './meadow.js'

// Each strip fans out at 45 degrees at both ends. Adjacent strips
// therefore share every corner sample, even when their lengths differ.
// Keep the depth close to the width of each row's cells in the exposed
// 150–900 m band. Thin out the geometry again well into the haze.
const rings=[0,7,19,36,58,86,118,154,194,236,282,332,390,457,535,623,721,826,950,1110,1320,1570,1880,2240]
const strides=[1,4,4,8,8,16,16,16,16,16,16,16,32,32,32,32,32,32,64,64,64,64,64,64]
function ease(x){
  x=Math.min(1,Math.max(0,x))
  return x*x*(3-2*x)
}

// Continue the immutable landscape at the edge. Distant land has its
// own drainage divides, rather than reflecting the valley (or edits)
// back into view. Vary the crest along the range and let smaller spurs
// branch off it. Each octave retires as the grid spacing approaches it.
function relief(world,x,z){
  const d=Math.max(0,-x,-z,x-WIDTH,z-DEPTH)
  const a=Math.sin(.0051*x+.0036*z+.78*Math.cos(.007*z))
  const b=Math.sin(.0034*z-.0058*x+.56*a)
  const lift=world.biome==='dunes'?86:world.biome==='snow'?233:166
  // The last rows have up to 268 m between samples. Even the main
  // divide doubles in frequency when folded. There, keep only broad,
  // overlapping swells so a summit spans several vertices.
  const distant=ease((d-370)/602)
  let skyline=0
  if(distant){
    const swell=Math.sin(.00265*x-.00186*z+.54*Math.cos(.0028*z))
    const saddle=Math.sin(.00144*x+.00351*z-.39*swell)
    skyline=35+lift*(.37+.21*swell+.147*saddle)+5*a+4*b
    if(distant===1)return skyline
  }
  // Feather spurs into their mean contribution and round the crease
  // before it becomes narrower than one cell. Preserve the crags at
  // the playable rim, where there is enough geometry to resolve them.
  const coarse=ease((d-204)/460)
  const spine=Math.sin(.0073*x-.0091*z+.92*a+.36*b)
  const spur=Math.sin(.016*x+.0103*z+1.13*b-.4*spine)
  const grain=(1-ease((d-225)/340))*Math.sin(.029*z-.017*x+1.4*spur)
  const seam=spine+.33*spur*(1-coarse)+.138*grain
  const round=.32*coarse
  const ridge=1-.56*(Math.sqrt(seam*seam+round*round)-.62*round)
  const rib=1-.73*Math.abs(spur+.24*grain)
  const spurs=.41*(rib*rib*(1-coarse)+.34*coarse)
  const mountain=Math.max(3,35+20*a+19*b+lift*((.71+.32*b)*ridge**3+spurs+.078*grain))
  if(d>=260)return mountain+distant*(skyline-mountain)
  const fold=ease(d/260)
  const u=Math.abs(x)-2*Math.max(0,x-WIDTH),v=Math.abs(z)-2*Math.max(0,z-DEPTH)
  const h=world.seedHeight(WIDTH-Math.abs(WIDTH-Math.abs(u+fold*52*b)),
    DEPTH-Math.abs(DEPTH-Math.abs(v+fold*45*a)))
  const edge=h+ease(d/32)*Math.max(0,3-h)
  return edge+fold*(mountain-edge)
}

// Stitch adjacent rows of unequal density with no hanging vertices.
// Every coarse point has a corresponding fine point below it.
function strip(T,scene,w,mat,side,light){
  const steps=(side%2?DEPTH:WIDTH)/2
  const count=strides.reduce((n,s)=>n+steps/s+1,0)
  const g=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array(3*count),3)
  const normal=new T.BufferAttribute(new Float32Array(3*count),3)
  const earth=new T.BufferAttribute(new Float32Array(3*count),3)
  const horizon=new T.BufferAttribute(new Uint8Array(4*count),4,true)
  const ridges=new T.BufferAttribute(new Uint8Array(2*count),2,true)
  const index=new Uint16Array(3*(2*(count-rings.length)-steps-steps/strides.at(-1)))
  const xyz=position.array,norm=normal.array,soil=earth.array
  let cursor=0
  function tri(a,b,c){
    index[cursor++]=a;index[cursor++]=b;index[cursor++]=c
    // Accumulate area-weighted face normals and unsigned steepness.
    // Opposite slopes can cancel under a peak without making it turf.
    a*=3;b*=3;c*=3
    const u=xyz[b]-xyz[a],v=xyz[b+1]-xyz[a+1],w=xyz[b+2]-xyz[a+2]
    const p=xyz[c]-xyz[a],q=xyz[c+1]-xyz[a+1],r=xyz[c+2]-xyz[a+2]
    const x=v*r-w*q,y=w*p-u*r,z=u*q-v*p,steep=Math.sqrt(x*x+z*z)
    for(let i=0;i<3;i++){
      const t=i===0?a:i===1?b:c
      norm[t]+=x;norm[t+1]+=y;norm[t+2]+=z;soil[t+1]+=steep
    }
  }
  let k=0
  for(let row=0;row<rings.length;row++){
    const d=rings[row],n=steps/strides[row]
    const start=k
    for(let i=0;i<=n;i++,k++){
      const t=i*(steps*2+2*d)/n-d
      const x=side===0?t:side===1?WIDTH+d:side===2?WIDTH-t:-d
      const z=side===0?-d:side===1?t:side===2?DEPTH+d:DEPTH-t
      // Use the base rim when computing the static outer normals. Only
      // join() reads the live edge so blasts can't change the backdrop.
      position.setXYZ(k,x,row?relief(w,x,z):w.base[(x+z*w.cols)/2],z)
      earth.setX(k,grassTint(x,z))
      horizon.array[4*k+3]=255
    }
    if(!row)continue
    const ratio=strides[row]/strides[row-1],previous=start-1-ratio*n
    const skew=4*(d-rings[row-1])*(2*steps+d+rings[row-1])/(n*n)
    for(let i=0;i<n;i++){
      const j=previous+i*ratio,b=start+i,mid=ratio>>1
      if(ratio===1){
        // The strip opens sideways as it recedes. Choose the shorter
        // 3D diagonal to avoid long streaks and preserve sharp crests.
        const forward=position.getY(j)-position.getY(b+1)
        const back=position.getY(j+1)-position.getY(b)
        if(forward*forward+skew*(2*i+1-n)>back*back){
          tri(j,j+1,b);tri(j+1,b+1,b);continue
        }
      }
      for(let s=0;s<ratio;s++)tri(j+s,j+s+1,s<mid?b:b+1)
      tri(j+mid,b+1,b)
    }
  }
  g.setIndex(new T.BufferAttribute(index,1))
  g.setAttribute('position',position);g.setAttribute('normal',normal)
  g.setAttribute('earth',earth);g.setAttribute('horizon',horizon);g.setAttribute('ridges',ridges)
  // Adjacent strips do not share vertices. Use identical central
  // differences at their common corners, actual incident faces inside.
  k=steps+1
  for(let row=1;row<rings.length;row++){
    const n=steps/strides[row]
    for(let i=0;i<=n;i++,k++){
      if(i===0||i===n){
        const x=position.getX(k),z=position.getZ(k),span=Math.min(56,2+rings[row]*.085)
        const dx=(relief(w,x+span,z)-relief(w,x-span,z))/(2*span)
        const dz=(relief(w,x,z+span)-relief(w,x,z-span))/(2*span)
        const inv=1/Math.sqrt(1+dx*dx+dz*dz)
        normal.setXYZ(k,-dx*inv,inv,-dz*inv)
        earth.setY(k,Math.sqrt(dx*dx+dz*dz))
      }else{
        const m=k*3,x=norm[m],y=norm[m+1],z=norm[m+2]
        const inv=1/Math.sqrt(x*x+y*y+z*z)
        normal.setXYZ(k,x*inv,y*inv,z*inv)
        earth.setY(k,(.56*Math.sqrt(x*x+z*z)+.44*soil[m+1])/y)
      }
    }
  }
  const mesh=new T.Mesh(g,mat)
  mesh.name='Foothills '+side
  mesh.userData.noMirror=true
  scene.add(mesh)

  function join(){
    const {heights:h,cols:n,rows,base}=w
    for(let i=0;i<=steps;i++){
      const u=position.getX(i)/2,v=position.getZ(i)/2,j=v*n+u
      const dx=(h[j+(u<n-1?1:0)]-h[j-(u>0?1:0)])*(u===0||u===n-1?.5:.25)
      const dz=(h[j+(v<rows-1?n:0)]-h[j-(v>0?n:0)])*(v===0||v===rows-1?.5:.25)
      const inv=1/Math.sqrt(1+dx*dx+dz*dz)
      position.setY(i,h[j]);normal.setXYZ(i,-dx*inv,inv,-dz*inv)
      earth.setY(i,Math.sqrt(dx*dx+dz*dz));earth.setZ(i,Math.min(1,Math.abs(h[j]-base[j])*.91))
      if(light){
        light.probe(w,n,rows,u,v,dx,dz,horizon.array,i*4)
        ridges.setXY(i,light.ridgeSlope(h,n,rows,u,v,-1,-2),light.moonRidge(h,n,u,v))
      }
    }
    position.needsUpdate=normal.needsUpdate=earth.needsUpdate=true
    if(light)horizon.needsUpdate=ridges.needsUpdate=true
    g.computeBoundingSphere()
  }
  return {mesh,join,dirty:true}
}

function distance(side,x,z){
  return side===0?z:side===1?WIDTH-x:side===2?DEPTH-z:x
}

export function createFoothills(T,scene,world,mat,light){
  if(world.size!==WIDTH||world.depth!==DEPTH||world.cell!==2||!world.seedHeight)
    return {update(){},dispose(){}}
  const strips=[]
  let version=-1,rebuild=-1
  function update(p){
    const reach=900+Math.max(0,p.y)*1.17
    const edit=world.lastTerrainEdit
    const reset=rebuild!==world.rebuild
    for(let side=0;side<4;side++){
      const visible=distance(side,p.x,p.z)<reach
      let s=strips[side]
      if(!s){
        if(!visible)continue
        s=strips[side]=strip(T,scene,world,mat,side,light)
      }
      // Include the lighting halo of sixteen cells and defer hidden work.
      if(reset||version!==world.version&&(!edit||edit.revision!==version||
        distance(side,edit.x,edit.z)<=edit.r+32))s.dirty=true
      s.mesh.visible=visible
      if(visible&&s.dirty){s.join();s.dirty=false}
    }
    version=world.version;rebuild=world.rebuild
  }
  function dispose(){
    for(const s of strips)if(s){scene.remove(s.mesh);s.mesh.geometry.dispose()}
  }
  return {update,dispose}
}
