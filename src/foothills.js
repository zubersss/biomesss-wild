import {WIDTH,DEPTH} from './grid.js'
import {grassTint} from './meadow.js'

// Each strip fans out at 45 degrees at both ends. Adjacent strips
// therefore share every corner sample, even when their lengths differ.
// Columns coarsen much faster than rows to keep the distant skyline cheap.
const rings=[0,7,19,38,68,106,155,220,305,410,555,750,1030,1430,1870,2240]
const strides=[1,4,4,8,8,16,16,16,32,32,32,64,64,64,64,64]
function ease(x){
  x=Math.min(1,Math.max(0,x))
  return x*x*(3-2*x)
}

// Warp the undeformed landscape back into its own geological province.
// Bend both coordinates, to avoid a mirror plane or repeated valleys.
// Only the actual join reads live heights. Craters never duplicate outside.
function relief(world,x,z){
  const d=Math.max(0,-x,-z,x-WIDTH,z-DEPTH)
  const fold=ease(d/240)
  const u=Math.abs(x)-2*Math.max(0,x-WIDTH)
  const v=Math.abs(z)-2*Math.max(0,z-DEPTH)
  const lift=world.biome==='dunes'?38:world.biome==='snow'?105:70
  const a=Math.sin(.009*x+.004*z+1.25*Math.cos(.008*z))
  const b=Math.sin(.007*z-.006*x+.47*Math.sin(.019*x+.015*z))
  const h=world.seedHeight(Math.abs(u+fold*61*b),Math.abs(v+fold*69*a))
  return h+fold*lift*(.68+.41*a+.32*b)+ease(d/32)*Math.max(0,3-h)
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
  const index=[]
  let k=0
  for(let row=0;row<rings.length;row++){
    const d=rings[row],n=steps/strides[row]
    if(row){
      const ratio=strides[row]/strides[row-1],start=k-1-ratio*n
      for(let i=0;i<n;i++){
        const j=start+i*ratio,b=k+i,mid=ratio>>1
        for(let s=0;s<ratio;s++)index.push(j+s,j+s+1,s<mid?b:b+1)
        index.push(j+mid,b+1,b)
      }
    }
    for(let i=0;i<=n;i++,k++){
      const t=i*(steps*2+2*d)/n-d
      const x=side===0?t:side===1?WIDTH+d:side===2?WIDTH-t:-d
      const z=side===0?-d:side===1?t:side===2?DEPTH+d:DEPTH-t
      position.setXYZ(k,x,row?relief(w,x,z):0,z)
      earth.setX(k,grassTint(x,z))
      horizon.array[4*k+3]=255
      if(!row)continue
      // Identical stencils on either side of a diagonal corner.
      const span=Math.min(46,2+d*.085)
      const dx=(relief(w,x+span,z)-relief(w,x-span,z))/(2*span)
      const dz=(relief(w,x,z+span)-relief(w,x,z-span))/(2*span)
      const inv=1/Math.sqrt(1+dx*dx+dz*dz)
      normal.setXYZ(k,-dx*inv,inv,-dz*inv)
      earth.setY(k,Math.sqrt(dx*dx+dz*dz))
    }
  }
  g.setIndex(index)
  g.setAttribute('position',position);g.setAttribute('normal',normal)
  g.setAttribute('earth',earth);g.setAttribute('horizon',horizon);g.setAttribute('ridges',ridges)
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
