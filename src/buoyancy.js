// Vertical projection of a uniform solid. Depth is the height of the water
// above the centre, in metres. Extents are projected HALF dimensions.
const unit=x=>Math.max(0,Math.min(1,x));
const invPi=1/Math.PI;
const cube=x=>x>0?x*x*x:0;

// Fraction below a chord across a unit disc, integrated once along the
// shaft. For t outside the disc the integral is either zero or t.
function sliceIntegral(t){
  if(t<=-1)return 0;
  if(t>=1)return t;
  const k=Math.sqrt(1-t*t);
  return (t*Math.acos(-t)+(2+t*t)*k/3)*invPi;
}

export function cylinderImmersion(depth,axial,radial){
  if(depth>=axial+radial)return 1;
  if(depth<=-axial-radial)return 0;
  // Both end faces clear the waterline. A vertical log is linear here.
  if(axial>=Math.abs(depth)+radial)return .5*(1+depth/axial);
  // A horizontal log displaces a circular segment. Use the limiting
  // form near horizontal to avoid subtracting almost equal integrals.
  if(axial<=radial*1e-6){
    const t=Math.max(-1,Math.min(1,depth/radial));
    return (Math.acos(-t)+t*Math.sqrt(1-t*t))*invPi;
  }
  const high=(depth+axial)/radial,low=(depth-axial)/radial;
  return unit((sliceIntegral(high)-sliceIntegral(low))*radial/(2*axial));
}

// Projection of a rotated box is the sum of three uniform intervals.
// Integrate the smaller cap, reducing to a plane or a line when an axis
// lies flat. No clipping polygons or sampling the mesh on the CPU.
export function boxImmersion(depth,a,b,c){
  if(depth>=a+b+c)return 1;
  if(depth<=-a-b-c)return 0;
  let k;
  if(b>a){k=b;b=a;a=k;}
  if(c>a){k=c;c=a;a=k;}
  if(c>b){k=c;c=b;b=k;}
  const d=Math.abs(depth);
  if(a>=b+c+d)return .5*(1+depth/a);
  let volume;
  if(c<=b*1e-6){
    const h=a+b-d;
    volume=h>=2*b?.5*(1-d/a):h*h/(8*a*b);
  }else{
    const h=a+b+c-d;
    volume=(h*h*h-cube(h-2*a)-cube(h-2*b)-cube(h-2*c))/(48*a*b*c);
  }
  return unit(depth>0?1-volume:volume);
}

export function immersed(p,depth,reach){
  if(depth>=reach)return 1;
  if(depth<=-reach)return 0;
  if(p.wood){
    const axial=p.ry*Math.abs(1-2*(p.qx*p.qx+p.qz*p.qz));
    return cylinderImmersion(depth,axial,Math.max(0,reach-axial));
  }
  if(p.w&&p.h&&p.d){
    const a=p.w*Math.abs(p.qx*p.qy+p.qz*p.qw);
    const b=.5*p.h*Math.abs(1-2*(p.qx*p.qx+p.qz*p.qz));
    const c=p.d*Math.abs(p.qy*p.qz-p.qx*p.qw);
    return boxImmersion(depth,a,b,c);
  }
  // Rough slabs use the cap volume of an ellipsoid matching the current
  // support radius. At a grazing contact the displaced mass starts at zero.
  const t=depth/reach;
  return .5+t*(.75-.25*t*t);
}

// Density relative to water, matching the rigid pools before mass clamps.
export const logDensity=.57,beamDensity=.56;
export function driftWake(p,water,level,bed,reach,flow){
  if(level<=bed)return !!p.buoyant;
  const density=p.wood?logDensity:beamDensity;
  const draft=immersed(p,level-p.y,reach);
  if(draft>density+.065)return true;
  if(!p.buoyant)return false;
  if(draft<density-.065)return true;
  flow.x=flow.z=0;
  water.current?.(p.x,p.z,flow);
  return flow.x*flow.x+flow.z*flow.z>.14*.14;
}
