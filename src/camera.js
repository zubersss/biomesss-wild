import {Ray,Sphere,Vector3} from 'three/webgpu'

// Both rays share an eye point. Obstructions behind it only pull the camera
// forward, and can never become targets when the player is facing away.
export function createProjection(g,dir,hero){
 const {world,strata,p,camera,guardian,aim}=g
 const eye=new Vector3(),back=new Vector3(),ray=new Ray(),sphere=new Sphere(),contact=new Vector3()
 let arm=Infinity,last=g.time

 function blocked(v,d,pad){
  const x=eye.x+v.x*d,y=eye.y+v.y*d,z=eye.z+v.z*d
  if(y-pad<=Math.max(world.water.level(x,z),strata.floor(x,z,y)))return true
  const roof=strata.ceiling(x,z)
  return y<=roof&&y+pad>=roof
 }
 function trace(v,limit,pad){
  if(v.x)limit=Math.min(limit,((v.x>0?world.size-1:1)-eye.x)/v.x)
  if(v.z)limit=Math.min(limit,((v.z>0?world.depth-1:1)-eye.z)/v.z)
  if(limit<=0)return 0
  let d=0
  const maxStep=strata.count ? .5 : 2
  while(d<limit){
   const step=pad ? .2 : Math.min(maxStep,.36+d*.003)
   let end=Math.min(limit,d+step)
   if(blocked(v,end,pad)){
    for(let j=0;j<8;j++){
     const mid=(d+end)*.5
     if(blocked(v,mid,pad))end=mid
     else d=mid
    }
    return pad?Math.max(0,d-pad):end
   }
   d=end
  }
  return limit
 }
 return function project(){
  camera.rotation.set(p.pitch,-p.yaw,0,'YXZ')
  camera.getWorldDirection(dir)
  back.copy(dir).negate()
  const pad=Math.max(.24,camera.near*Math.hypot(1,Math.tan(camera.fov*Math.PI/360)*camera.aspect))
  const shake=g.shake>.002?Math.sin(g.time*85)*g.shake:0
  const roof=strata.ceiling(p.x,p.z)
  const y=Math.max(p.y+2.2+shake,world.water.level(p.x,p.z)+pad+.01)
  eye.set(p.x,p.y<=roof?Math.min(y,roof-pad-.01):y,p.z)
  const reach=p.flying?6.8:4.72
  const wall=world.hit(eye,back,reach,pad)
  const safe=trace(back,wall?.distance??reach,pad)
  // Retract immediately, then ease back to full length after clearing a wall.
  const dt=Math.max(0,g.time-last)
  last=g.time
  arm=safe<arm?safe:safe-(safe-arm)*Math.exp(-12*dt)
  camera.position.copy(eye).addScaledVector(back,arm)
  hero.mesh.visible=arm>1

  let d=world.hit(eye,dir,270)?.distance??670
  if(guardian.active){
   sphere.center.copy(guardian.position);sphere.radius=4
   if(ray.set(eye,dir).intersectSphere(sphere,contact))d=Math.min(d,contact.distanceTo(eye))
  }
  d=trace(dir,d,0)
  g.aimMiss=d===670
  aim.copy(eye).addScaledVector(dir,g.aimMiss?45:d)
  aim.x=Math.max(1,Math.min(world.size-1,aim.x))
  aim.z=Math.max(1,Math.min(world.depth-1,aim.z))
 }
}
