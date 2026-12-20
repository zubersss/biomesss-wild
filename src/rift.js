// A vertical portal's centre, collision disk and visible plane all use the
// angle at placement. Transform momentum in the local frame, even when the
// player enters sideways or backs through a gate.
const {sin,cos,abs,hypot,PI,min,max}=Math
function distance(p,gate){
 return (p.x-gate.x)*sin(gate.facing)-(p.z-gate.z)*cos(gate.facing)
}
export function clearGate(p,gate){
 const x=p.x-gate.x,z=p.z-gate.z
 return abs(distance(p,gate))>1.24||hypot(x*cos(gate.facing)+z*sin(gate.facing),p.y+1-gate.y)>3.16
}
export function traverse(p,last,gate,other,w,strata){
 const end=distance(p,gate),start=distance(last,gate)
 const crossed=start*end<=0&&start!==end&&hypot(p.x-last.x,p.y-last.y,p.z-last.z)<9
 if(!crossed&&abs(end)>.65)return false
 const u=crossed?start/(start-end):1
 const x=last.x+(p.x-last.x)*u-gate.x,z=last.z+(p.z-last.z)*u-gate.z
 const y=last.y+(p.y-last.y)*u+1-gate.y
 const width=x*cos(gate.facing)+z*sin(gate.facing)
 if(width*width+y*y>9)return false
 const sx=sin(other.facing),cz=cos(other.facing)
 const along=(start>0||end>0&&!crossed?1:-1)*(1.4+(crossed?abs(end):0))
 p.x=max(1,min(w.size-1,other.x-width*cz+along*sx))
 p.z=max(1,min(w.depth-1,other.z-width*sx-along*cz))
 p.y+=other.y-gate.y
 const turn=other.facing-gate.facing+PI,c=cos(turn),s=sin(turn)
 const vx=p.vx,vz=p.vz
 p.yaw+=turn
 p.vx=vx*c-vz*s;p.vz=vx*s+vz*c
 w.pushOut(p)
 const bed=strata.floor(p.x,p.z,p.y)
 p.y=max(p.y,bed,p.flying||w.water.frozen(p.x,p.z)?w.water.level(p.x,p.z):bed)
 return true
}
