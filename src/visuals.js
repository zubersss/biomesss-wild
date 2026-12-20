// One premultiplied atlas and one streamed triangle batch. The same sprites
// run on the WebGPU and WebGL2 backends. Long ribbons, shock fronts and
// orbiting rings are world-space strips, so depth can occlude each segment.
const TAU=2*Math.PI, {sin,cos,abs,min,max,sqrt,exp}=Math;
const clamp=(x,a=0,b=1)=>max(a,min(b,x));
const hash=i=>{const x=sin(i*78.23+2.5)*46317.13;return x-Math.floor(x);};
const GLOW=0,STAR=1,SUN=2,RUNE=3,FIRE=4,BUBBLE=5,TORN=6,MIST=7,
  SHARD=8,BEAM=9,HALO=10,SEED=11,SCORCH=12,SPRAY=13,GLASS=14,CURL=15;
const N=128,BUDGET=2048;
function atlas(T){
  const bytes=new Uint8Array(4*N*4*N*4),n=64,grid=new Float32Array(n*n);
  for(let i=0;i<grid.length;i++)grid[i]=hash(i);
  function noise(x,y){
    const u=Math.floor(x),v=Math.floor(y),a=x-u,b=y-v;
    const i=(v&63)*n,j=((v+1)&63)*n,l=u&63,h=(u+1)&63;
    return (1-b)*((1-a)*grid[i+l]+a*grid[i+h])+b*((1-a)*grid[j+l]+a*grid[j+h]);
  }
  function line(x,w){const d=clamp(1-abs(x)/w);return d*d;}
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const x=(i+.5-N/2)/(N/2-3),y=(j+.5-N/2)/(N/2-3);
    const r=sqrt(x*x+y*y),a=Math.atan2(y,x);
    const s=noise(3*x+4,3*y+11),e=noise(9*x+2*s,9*y-s);
    const q=noise(24*x+e,24*y+e),f=.57*s+.29*e+.14*q;
    function put(id,b,alpha,cr=1,cg=1,cb=1){
      const k=4*((j+(id>>2)*N)*4*N+i+(id%4)*N);
      bytes[k]=255*clamp(b*cr);bytes[k+1]=255*clamp(b*cg);
      bytes[k+2]=255*clamp(b*cb);bytes[k+3]=255*clamp(alpha);
    }
    const v=clamp(.5+.5*y);
    const tongue=x+.55*(s-.5)+.27*(e-.5);
    const billow=noise(6*tongue+e,1.9*y);
    const heat=clamp((.83-abs(tongue)-v*.95+.49*(billow-.48)+.33*(f-.53))*4)
      *clamp(6*v)*clamp((1-v)*12)*clamp(6*(1-abs(x)));
    put(FIRE,heat,.84*heat,1,.16+.75*heat*(1-v),.018+.43*line(v-.28,.55));
    const core=line(x,.18),beam=core+.42*line(x,.96);
    put(BEAM,beam,.7*core+.06*beam);
    const cut=1.-abs(x+.16*y)-abs(y);
    if(cut>0){
      const light=clamp(.24+.22*y+(x>y*.25?.34:0)+.47*line(x+.17*y,.1)+.6*line(cut,.16));
      put(SHARD,light,.83,.37+light*.6,.83,1);
    }
    if(r>=1)continue;
    const fade=clamp((1-r)*9);
    const glow=exp(-5*r*r)*fade;
    put(GLOW,glow,.16*glow);
    const rays=(line(x,.054)+line(y,.034)+.45*line(x-y,.034)+.45*line(x+y,.034))*(1-r);
    put(STAR,1.7*glow+rays,.56*glow+.14*rays);
    const limb=r-.78+.11*(f-.47);
    const inside=clamp(.5-limb*33);
    const vein=line(f-.54,.064);
    const plasma=clamp((.51+f+vein)*inside+line(limb,.28)*e*1.9);
    const hot=clamp(1.84*(f-.19)+.4*vein+.75*line(limb,.04));
    put(SUN,plasma,inside+.22*plasma,1,.07+.72*hot,.006+.27*hot**4);
    const edge=line(r-.89,.043),ticks=line(sin(26*a),.32)*line(r-.71,.16);
    const triangle=line(r*cos(Math.acos(cos(3*a))/3)-.34,.026);
    const flower=line(r-.49-.115*cos(6*a),.03);
    const ink=1.6*edge+line(r-.772,.025)+line(r-.183,.021)+ticks+triangle+flower;
    put(RUNE,ink+.09*glow,.24*ink);
    // Hexagons compress towards the occluding rim of the glass shield.
    const k=4.35/(.64+.48*sqrt(1-r*r));
    const ax=x*k,ay=y*k;
    const cell=(a,b)=>max(abs(a),.5*abs(a)+.866025*abs(b));
    const hex=min(cell(ax-Math.round(ax),ay-Math.round(ay/1.732)*1.732),
      cell(ax-.5-Math.floor(ax),ay-.866-Math.floor(ay/1.732)*1.732));
    const gridline=line(hex-.485,.064);
    const rim=line(r-.941,.075);
    const glass=(.025+.23*r**3+1.26*rim+(.24+.64*r*r)*gridline)*fade;
    put(BUBBLE,glass,.43*glass);
    const torn=max(abs(x)*.91+abs(y)*.33,abs(y)*.99+abs(x)*.23)-.79+.145*(f-.5);
    const lip=line(torn,.036),frost=line(torn+.07*(e-.36),.02);
    const portal=clamp(.5-torn*40);
    put(TORN,fade*(lip+frost+.49*line(torn,.2)+.034*portal),.09*portal+.56*lip,.58,.94,1);
    const vapor=glow*clamp(2*f-.23);
    put(MIST,vapor,.67*vapor);
    const arc=clamp((.8+.48*cos(5*a))*line(r-.82,.067)+.28*line(r-.79,.24));
    put(HALO,arc,.39*arc);
    const seed=clamp(4*(.8-r));
    put(SEED,seed,.75*seed);
    const soot=clamp(4*(.79-r+.32*(f-.5)));
    put(SCORCH,soot*.13,.66*soot,1,.45,.23);
    const spray=clamp(line(1.8*x-.28*y,.42)*line(y,.94)*2);
    put(SPRAY,spray,.69*spray);
    const turf=clamp(15*(.38+abs(y+.20*x)-.81+.06*e+.25*noise(39*x,.7*y)));
    put(GLASS,portal,.86*portal,.17+.24*f-.22*turf,.32+.31*f,.59+.31*f-.68*turf);
    const spline=.32+.52*(a/TAU+.5);
    const curl=(line(r-spline,.036)+.45*line(r-spline-.089,.02))*(.5+.5*cos(a));
    put(CURL,curl,.21*curl);
  }
  const tex=new T.DataTexture(bytes,4*N,4*N);
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
}
const life={sun:.78,fireball:.48,explosion:1.04,wave:.85,guard:1.5,lance:.51,bolt:.54,
  shear:.59,heal:1.39,mist:2.65,ice:1.12,splash:.94,rift:.68,fault:.66};
const WHITE=[1,.95,.84],GOLD=[1,.68,.29],FLAME=[1,.34,.072],CYAN=[.53,.74,.85],
  DARK=[.21,.23,.27],GREEN=[.49,.73,.42],DUSK=[.43,.46,.86],SEA=[.32,.8,.84];
// Small movements at the fingertips use the existing atlas. Elements
// share a motion family but differ in the way they gather or disperse.
const style={
  whirl:'air',push:'air',slip:'air',fire:'ember',sun:'ember',fireball:'ember',wave:'ember',vent:'ember',
  out:'water',rain:'water',mist:'water',spring:'water',ice:'frost',frost:'frost',reef:'frost',
  storm:'charge',orb:'charge',bolt:'charge',
  gather:'draw',lift:'draw',crush:'draw',hole:'draw',fields:'draw',
  bloom:'life',grow:'life',heal:'life',giant:'life',vine:'life',swarm:'life',
  slow:'clock',rewind:'clock',space:'clock',door:'clock',loop:'clock',bridge:'clock',
  light:'lamp',day:'lamp',localday:'lamp',localnight:'lamp',clear:'lamp',lanterns:'lamp',aurora:'lamp',
  slash:'blade',shear:'blade',dash:'blade',split:'blade',guard:'blade',lance:'blade',bore:'blade',
  keep:'stone',fault:'stone'
};
export function createVisuals(T,scene){
  const texture=atlas(T),geometry=new T.BufferGeometry();
  const xyz=new Float32Array(BUDGET*12),uv=new Float32Array(BUDGET*8);
  const rgba=new Float32Array(BUDGET*16),indices=new Uint16Array(BUDGET*6);
  for(let i=0;i<BUDGET;i++){
    const j=i*6,p=i*4;
    indices[j]=p;indices[j+1]=p+1;indices[j+2]=p+2;
    indices[j+3]=p+2;indices[j+4]=p+3;indices[j+5]=p;
  }
  const attrs=[new T.BufferAttribute(xyz,3),new T.BufferAttribute(uv,2),new T.BufferAttribute(rgba,4)];
  for(const a of attrs)a.setUsage(T.DynamicDrawUsage);
  geometry.setIndex(new T.BufferAttribute(indices,1));
  geometry.setAttribute('position',attrs[0]);geometry.setAttribute('uv',attrs[1]);geometry.setAttribute('color',attrs[2]);
  geometry.setDrawRange(0,0);
  const material=new T.MeshBasicMaterial({map:texture,vertexColors:true,transparent:true,
    depthWrite:false,fog:false,side:T.DoubleSide,toneMapped:false,blending:T.CustomBlending,
    blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor});
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Wild magic';mesh.renderOrder=12;mesh.frustumCulled=false;mesh.visible=false;
  scene.add(mesh);
  const pool=Array.from({length:16},()=>({age:0,life:0,color:[1,1,1]})),tint=new T.Color();
  let count=0,serial=0,portalA=null,portalB=null,horizontal=false;
  let rx=1,rz=0,ux=0,uy=1,uz=0,now=0,exposure=1;
  const palm=new T.Vector3(),ink=[1,1,1];
  const spark=scene.getObjectByName('Casting palm');
  let held='',charge=0,spin=0,onBurst=null;
  function quad(id,col,gain,x0,y0,z0,x1,y1,z1,x2,y2,z2,x3,y3,z3){
    if(count>=BUDGET||gain<=.002)return;
    let k=count*12;
    xyz[k++]=x0;xyz[k++]=y0;xyz[k++]=z0;xyz[k++]=x1;xyz[k++]=y1;xyz[k++]=z1;
    xyz[k++]=x2;xyz[k++]=y2;xyz[k++]=z2;xyz[k++]=x3;xyz[k++]=y3;xyz[k]=z3;
    const u=(id%4)*.25+.75/N,v=(id>>2)*.25+.75/N,w=.25-1.5/N;
    k=count*8;
    uv[k++]=u;uv[k++]=v;uv[k++]=u+w;uv[k++]=v;uv[k++]=u+w;uv[k++]=v+w;uv[k++]=u;uv[k]=v+w;
    k=count*16;
    // The atlas is premultiplied. Scale RGB together, preserving the
    // original coverage so overlapping strips don't turn pure white.
    const peak=max(col[0],col[1],col[2])*gain*exposure;
    const shoulder=peak>.62?(.62+.38*(peak-.62)/(peak-.24))/peak:1;
    const light=gain*shoulder*exposure;
    for(let j=0;j<4;j++){
      rgba[k++]=col[0]*light;rgba[k++]=col[1]*light;rgba[k++]=col[2]*light;rgba[k++]=min(1,gain);
    }
    count++;
  }
  // 0 faces the camera, 1 lies on the ground, 2 is an upright doorway.
  function card(id,col,gain,x,y,z,w,h=w,angle=0,plane=0,yaw=0){
    const c=cos(angle),s=sin(angle);
    const ax=plane?cos(yaw):rx,az=plane?sin(yaw):rz;
    const bx=plane?0:ux,by=plane===1?0:plane===2?1:uy,bz=plane===1?1:plane===2?0:uz;
    const dx=(ax*c+bx*s)*w,dy=by*s*w,dz=(az*c+bz*s)*w;
    const ex=(bx*c-ax*s)*h,ey=by*c*h,ez=(bz*c-az*s)*h;
    quad(id,col,gain,x-dx-ex,y-dy-ey,z-dz-ez,x+dx-ex,y+dy-ey,z+dz-ez,
      x+dx+ex,y+dy+ey,z+dz+ez,x-dx+ex,y-dy+ey,z-dz+ez);
  }
  function line(col,gain,x,y,z,X,Y,Z,width,end=width){
    const a=(X-x)*rx+(Z-z)*rz,b=(X-x)*ux+(Y-y)*uy+(Z-z)*uz;
    const inv=1/sqrt(a*a+b*b+.00001);
    const dx=(rx*b-ux*a)*inv,dy=-uy*a*inv,dz=(rz*b-uz*a)*inv;
    quad(BEAM,col,gain,x-dx*width,y-dy*width,z-dz*width,x+dx*width,y+dy*width,z+dz*width,
      X+dx*end,Y+dy*end,Z+dz*end,X-dx*end,Y-dy*end,Z-dz*end);
  }
  function orbit(col,gain,x,y,z,r,phase,rise,w,tilt=0){
    let X=x+r*cos(phase),Y=y+tilt*sin(phase),Z=z+r*sin(phase);
    for(let i=1;i<=20;i++){
      const t=i/20,a=phase+TAU*t;
      const aX=x+r*cos(a),aY=y+rise*t+tilt*sin(a),aZ=z+r*sin(a);
      line(col,gain,X,Y,Z,aX,aY,aZ,w*(1-.91*t),w*(.95-.91*t));
      X=aX;Y=aY;Z=aZ;
    }
  }
  function burst(type,from,to,radius=3,color,body=null){
    if(!life[type]||!to)return;
    let e=pool[0];
    for(const p of pool){
      if(p.age>=p.life){e=p;break;}
      if(p.life-p.age<e.life-e.age)e=p;
    }
    from=from||to;
    onBurst?.(type,from,to,radius);
    e.type=type;e.age=0;e.life=body?Infinity:life[type];e.seed=++serial*51;
    e.body=body;e.shot=body?.serial;
    e.x=from.x;e.y=from.y;e.z=from.z;e.X=to.x;e.Y=to.y;e.Z=to.z;
    e.r=clamp(radius,.3,52);
    tint.set(color||'#b3ced4');
    const luminance=.2126*tint.r+.7152*tint.g+.0722*tint.b;
    tint.multiplyScalar(.76).addScalar(.24*luminance).toArray(e.color);
  }
  function portals(a,b,loop){
    portalA=a;portalB=b;horizontal=loop;
  }
  function gate(g,sign){
    if(!g)return;
    const {x,y,z}=g,r=horizontal?4.55:3.58,k=horizontal?1:2;
    const a=now*.32*sign,yaw=horizontal?0:(g.facing||0);
    card(GLASS,WHITE,.91,x,y,z,r,r,0,k,yaw);
    card(TORN,CYAN,1.72+.33*sin(3*now),x,y,z,r,r,0,k,yaw);
    card(CURL,CYAN,.52,x,y,z,r*1.22,r*1.22,a,k,yaw);
    for(let j=0;j<17;j++){
      const q=TAU*j/17+a,m=r*(.86+.11*sin(5*q));
      card(STAR,CYAN,.87+.64*sin(j*31+now*4),x+cos(q)*m*cos(yaw),
        y+(horizontal?.11*sin(q*2):m*sin(q)),z+(horizontal?m*sin(q):m*cos(q)*sin(yaw)),.08+.19*hash(j));
    }
  }
  function show(e,p){
    const body=e.body;
    if(body){
      if(!body.live||body.serial!==e.shot){e.life=0;e.body=null;return;}
      // Resolve the same moving core used for collisions. A short wake
      // follows its velocity, never a line back to the original glove.
      e.x=body.x;e.y=body.y;e.z=body.z;
      e.X=e.x+body.vx;e.Y=e.y+body.vy;e.Z=e.z+body.vz;
    }
    const {type,x,y,z,X,Y,Z,r,color:c,seed}=e;
    const t=body?body.age:clamp(e.age/e.life),fade=1-t,dx=X-x,dy=Y-y,dz=Z-z;
    const d=sqrt(dx*dx+dz*dz),ax=d>.01?-dz/d:rx,az=d>.01?dx/d:rz;
    if(type==='sun'||type==='fireball'){
      const sun=type==='sun',q=body?0:t*(sun?.44+.56*t:1);
      // A fist-sized core clears the hand before swelling into the shot.
      // The hot wake is a short cloud of detached, cooling embers.
      const distance=sqrt(dx*dx+dy*dy+dz*dz);
      const size=sun?clamp(r*.39,1.5,6.8):clamp(r*.19,.38,1.46);
      const s=body?min(.13+t*3,body.size*body.heat):.13+min((size-.13)*clamp(t*4.5),q*distance*.31);
      const a=x+q*dx,b=y+q*dy,h=z+q*dz,l=min(body?min(t,.1):q,3.4*s/max(.1,distance));
      const wake=body?t:q;
      card(GLOW,FLAME,.67,a,b,h,s*1.85);
      card(SUN,WHITE,1.17,a,b,h,s,s,now*.62);
      card(CURL,GOLD,.73,a,b,h,1.19*s,1.19*s,-now*2.7);
      for(let j=0;j<22&&wake>0;j++){
        const u=(hash(j+seed)+t*2.1)%1,angle=j*2.4+t*4;
        const sway=s*(.42+.67*hash(j+8))*(1-.4*u);
        const k=a-dx*l*u+ax*cos(angle)*sway,v=h-dz*l*u+az*cos(angle)*sway;
        const m=b-dy*l*u+sin(angle)*sway+.52*s*u*u;
        const d=s*(.08+.31*(1-u));
        card(j%3?FIRE:STAR,j%2?GOLD:FLAME,clamp(wake*16)*sin(u*Math.PI),k,m,v,d,d*1.25,angle);
      }
      return;
    }
    if(type==='fault'){
      const size=r*(1-fade*fade);
      card(SCORCH,DARK,fade,X,Y+.12,Z,r,r,seed,1);
      card(HALO,c,1.3*fade,X,Y+.25,Z,size,size,t*.31,1);
      for(let i=0;i<14;i++){
        const angle=i*2.39996+seed,u=hash(seed+i),d=size*(.29+.71*u);
        const k=X+cos(angle)*d,h=Y+.13+r*4*t*fade*(.22+.49*hash(i+17)),l=Z+sin(angle)*d;
        card(SHARD,c,fade*1.8,k,h,l,.05*r,.144*r,angle+t*2);
        if(i%3===0)card(MIST,c,fade*.43,k,h*.35+Y*.65,l,r*.6,r*.48,angle);
      }
      return;
    }
    if(type==='explosion'){
      const size=r*(1-fade*fade),s=max(.5,size);
      card(SCORCH,DARK,fade,X,Y+.09,Z,r,r,seed,1);
      card(HALO,GOLD,2*fade,X,Y+.22,Z,s*1.42,s*1.42,t,1);
      card(BUBBLE,FLAME,.68*fade*fade,X,Y,Z,s*1.05);
      for(let j=0;j<24;j++){
        const u=hash(seed+j),a=j*2.399,rad=s*(.22+.79*u);
        const k=X+rad*cos(a),v=Z+rad*sin(a),rise=4*t*fade*r*(.09+.64*hash(j+70));
        if(j%2){
          card(MIST,DARK,.73*fade,k,Y+rise+.19*r,v,.44*r,.52*r,a+t);
          card(FIRE,GOLD,1.6*fade,k,Y+rise,v,.28*r*fade,.52*r*fade,-.19*cos(a));
        }else{
          line(GOLD,1.91*fade,X+.7*rad*cos(a),Y+.64*rise,Z+.7*rad*sin(a),
            k,Y+rise,v,.012*r,.043*r);
          card(STAR,WHITE,1.38*fade,k,Y+rise,v,.092*r);
        }
      }
      card(STAR,GOLD,2.43*fade**7,X,Y+.16*r,Z,1.28*r);
      card(STAR,WHITE,3.14*fade**9,X,Y+.16*r,Z,.72*r);
      return;
    }
    if(type==='wave'){
      const a=x+dx*t,b=y+dy*t,h=z+dz*t;
      const bloom=clamp(t*5),w=.13+(r*(.4+.6*t)-.13)*bloom;
      const full=clamp(fade*5),step=2*w/16,height=clamp(3.5+step,2.55,7)*bloom;
      if(bloom<1)card(FIRE,GOLD,1-bloom,a,b,h,.15,.2);
      if(!bloom)return;
      line(GOLD,full*1.6*bloom,a-w*ax,b+.17,h-w*az,a+w*ax,b+.17,h+w*az,height*.36);
      for(let j=0;j<=16;j++){
        const u=j/8-1,m=height*(1-.35*u*u)*(.75+.24*sin(2.4*j-now*20)+.32*hash(j));
        const kick=.45*sin(j*4+now*11);
        const k=a+w*u*ax+az*kick,v=h+w*u*az-ax*kick;
        card(MIST,DARK,.74*full,k,b+m*.65,v,step*2,.79*m,j+t);
        card(FIRE,WHITE,1.31*full,k,b+m*.51,v,step*2.4+.31,.60*m,kick*.83);
        card(FIRE,GOLD,1.19*full,k,b+m*.27,v,step*1.8+.20,.31*m,kick*.29);
        card(SEED,GOLD,1.5*full,k,b+m*(1.21+.34*hash(j)),v,.041,.156,kick);
      }
      return;
    }
    if(type==='bolt'){
      const pulse=fade*(.32+1.26*abs(cos(t*11))),span=sqrt(dx*dx+dy*dy+dz*dz);
        // A cloud discharge retains the same branching path on return
        // strokes, then dims. Keep a thinner channel than short hand arcs.
        const sky=span>65&&dy<0;
        const width=sky?clamp(.024*r,.065,.21):clamp(.071*r,.17,.82),salt=sky?seed:seed+Math.floor(4*t)*137;
      let a=x,b=y,h=z;
      for(let j=1;j<=23;j++){
        const u=j/23,wiggle=sin(Math.PI*u)*min(12,.139*span);
        const k=x+dx*u+wiggle*(hash(j+salt)-.5);
        const v=y+dy*u+wiggle*(hash(j+salt+99)-.5);
        const l=z+dz*u+wiggle*(hash(j+salt+55)-.5);
        line(c,pulse*1.86,a,b,h,k,v,l,width*4.2);
        line(WHITE,pulse*3.12,a,b,h,k,v,l,width*1.25);
        if(j%4===2){
          const q=k+wiggle*(hash(j)-.5),ripple=v-wiggle*.63;
          line(CYAN,pulse*2,k,v,l,q,ripple,l+.22*wiggle,width*.61,width*.37);
          line(CYAN,pulse*1.36,q,ripple,l+.22*wiggle,q+.22*wiggle,v-1.29*wiggle,l,width*.45,.02);
        }
        a=k;b=v;h=l;
      }
      card(STAR,CYAN,pulse*2.25,X,Y,Z,max(1.75,r*.64));
      card(HALO,c,pulse,X,Y+.19,Z,r,r,seed,1);
      return;
    }
    if(type==='lance'){
      const w=clamp(.12*r,.17,.75);
      line(c,1.84*fade,x,y,z,X,Y,Z,3.3*w);
      line(WHITE,3.5*fade,x,y,z,X,Y,Z,w);
      for(let side=0;side<2;side++){
        let a=x,b=y,h=z;
        for(let j=1;j<=24;j++){
          const u=j/24,s=TAU*(u*2.5-t*1.3+.5*side);
          const m=w*2.37*sin(u*Math.PI),k=x+u*dx+ax*m*cos(s);
          const v=y+u*dy+m*sin(s),l=z+u*dz+az*m*cos(s);
          line(c,fade*1.93,a,b,h,k,v,l,w*.43);
          a=k;b=v;h=l;
        }
      }
      card(RUNE,c,fade,x,y,z,3*w,3*w,now*2);
      card(STAR,c,fade*2,X,Y,Z,10*w);
      return;
    }
    if(type==='shear'){
      const w=clamp(r*1.25,3,24),travel=clamp(t*4),rise=sin(t*Math.PI)*w*.15;
      let a=X-w*ax,b=Y-.12*w,h=Z-w*az;
      for(let j=1;j<=21;j++){
        const u=j/21*travel,across=(u*2-1)*w,bow=sin(u*Math.PI);
        const k=X+ax*across+az*bow*rise,v=Y+.12*across+.64*bow*rise,l=Z+az*across-ax*bow*rise;
        line(c,1.42*fade,a,b,h,k,v,l,w*(.014+.13*bow)*fade);
        line(WHITE,2.4*fade,a,b,h,k,v,l,w*(.004+.022*bow));
        if(j%2===0)card(SPRAY,c,fade,k,v+rise*(hash(j)-.5)*4,l,.06*w,(.12+.16*hash(j))*w,.74+.33*hash(j));
        a=k;b=v;h=l;
      }
      card(STAR,WHITE,fade*2,a,b,h,w*.36,w*.12,.15);
      return;
    }
    if(type==='guard'){
      const s=1.78*clamp(.61+t*5),gain=clamp(6*fade);
      card(BUBBLE,c,1.04*gain,p.x,p.y+1,p.z,s,s,.17*t);
      orbit(c,1.49*gain,p.x,p.y+1,p.z,s*.89,now*4,0,.14,.55);
      orbit(WHITE,.74*gain,p.x,p.y+1,p.z,s*.84,-now*3,0,.059,-.72);
      card(RUNE,c,.92*gain,p.x,p.y+.08,p.z,s,s,t*1.7,1);
      return;
    }
    if(type==='heal'||type==='rift'){
      const s=clamp(r,1.6,5),gain=clamp(fade*3);
      card(RUNE,c,1.7*gain,X,Y+.13,Z,s,s,now,1);
      orbit(c,1.47*gain,X,Y,Z,s*.61,t*7,s,.14);
      card(STAR,type==='heal'?GREEN:CYAN,gain,X,Y+t*s,Z,s*.63);
      return;
    }
    if(type==='ice'||type==='splash'){
      const icy=type==='ice',w=r*(1-fade*fade);
      card(HALO,CYAN,1.73*fade,X,Y+.17,Z,w,w,t,1);
      for(let j=0;j<19;j++){
        const u=hash(seed+j),a=j*2.4;
        const rad=(icy?r:w)*(.21+.74*u),m=r*(.13+.27*hash(j+13));
        const s=icy?clamp((t-u*.21)*8)*clamp(fade*3):fade;
        const k=X+rad*cos(a),l=Z+rad*sin(a),h=Y+(icy?m*s*.81:4*t*fade*m*1.41);
        card(icy?SHARD:SPRAY,c,1.6*s,k,h,l,m*s*(icy?.37:.29),m*s,-cos(a)*(.09+.61*t));
        if(j%3===0)card(STAR,CYAN,1.13*fade,k,h+.68*m*s,l,.21*m);
      }
      return;
    }
    for(let j=0;j<15;j++){
      const a=j*2.4,rad=r*(.14+.73*hash(j))*clamp(t*3);
      card(MIST,c,.53*fade,X+cos(a)*rad,Y+r*(.07+.22*(t+hash(seed+j))),Z+sin(a)*rad,
        r*.69,r*.38,a+t*.36);
    }
  }
  function windup(dt,p,field,key){
    if(key!==held){held=key;charge=spin=0;}
    if(!key)return;
    charge=min(1,charge+dt/1.55);
    // Integrate phase. Multiplying a long-running world clock by the
    // changing charge rate makes the particles spin wildly on repeat casts.
    spin+=dt*(1.72+charge);
    if(spark){
      spark.getWorldPosition(palm);
      spark.material.color.toArray(ink);
    }else{
      palm.set(p.x+.43*rx+.69*rz,p.y+1.38,p.z+.43*rz-.69*rx);
    }
    const {x,y,z}=palm,kind=style[key];
    const fire=kind==='ember',volt=kind==='charge',frost=kind==='frost',life=kind==='life';
    const liquid=kind==='water',lamp=kind==='lamp',dark=key==='localnight'||key==='hole';
    const clock=kind==='clock',draw=kind==='draw',air=kind==='air',blade=kind==='blade';
    const c=dark?DUSK:fire||lamp?GOLD:liquid?SEA:frost||volt?CYAN:life?GREEN:ink;
    const s=.115+.112*charge,gain=.38+.62*clamp(6*charge);
    card(GLOW,c,gain*.53,x,y,z,s*1.66);
    if(fire)card(key==='fire'||key==='vent'?FIRE:SUN,WHITE,gain*.87,x,y,z,s,s*1.13,.17*sin(spin*3));
    else if(air||draw)card(CURL,c,.82*gain,x,y,z,1.33*s,1.33*s,spin*(air?1.9:-1.3));
    else if(volt||key==='guard')card(BUBBLE,c,gain*.89,x,y,z,s,s,-spin);
    else if(clock||life)card(RUNE,c,gain*.69,x,y,z,s*1.19,s*1.19,key==='rewind'?-spin:spin);
    else if(!liquid)card(STAR,c,gain*.49,x,y,z,s,s,spin);

    // Project a short distance toward the affected patch. Aiming at
    // the horizon cannot stretch the fingertip effect into a line.
    let dx=field?.x-x,dy=field?.y-y,dz=field?.z-z;
    const distance=sqrt(dx*dx+dy*dy+dz*dz);
    if(distance>.001){
      const n=min(.6,(.64+.61*charge)/distance);
      dx*=n;dy*=n;dz*=n;
    }else{dx=rz*.74;dy=0;dz=-rx*.74;}
    const fall=key==='crush'?-1:key==='lift'?1:0;
    for(let j=0;j<12;j++){
      const u=(j/12+spin*.31)%1,a=j*2.39996+spin*.86,b=sin(Math.PI*u);
      let f=u,m=s*(.28+.91*u),up=0,angle=a,w=.024+.033*charge,h=w;
      let sprite=SEED,shade=j%3?c:WHITE;
      if(air){
        angle+=5*u;
        if(key==='whirl'){up=.53*u;f*=.45;m*=1.34;}
        h*=1.29;
      }else if(draw){
        angle-=u*6;m=s*(1.55-1.42*u);f=.17+.33*b;
        up=fall*(u-.45)*.57;
        if(key==='hole')shade=j%3?DUSK:DARK;
      }else if(fire){
        up=.41*u*u;f*=key==='fire'?.68:.39;
        sprite=j%3?SEED:FIRE;shade=j%2?FLAME:GOLD;h*=1.55;
      }else if(liquid){
        up=.26*b-.22*u*u;
        if(key==='mist'){sprite=MIST;w=h=s*1.04;f*=.77;up+=.43*u;}
        else{sprite=j%3?SEED:SPRAY;h*=1.52;}
      }else if(frost||blade||kind==='stone'){
        sprite=SHARD;h*=frost?1.9:1.52;angle=j*Math.PI/3+spin*.5;
        if(blade){f*=.66;angle=a*.48;up=(u-.5)*.37;}
        if(kind==='stone'){up=.45*u;shade=GOLD;f*=.28;}
      }else if(volt){
        sprite=STAR;w*=1.5;h=w;f*=.43;up=.14*sin(2*a+3*spin);
      }else if(life){
        angle+=u*3;up=.54*u;f*=.53;h*=1.44;
        shade=j%3?GREEN:GOLD;sprite=key==='swarm'?STAR:SEED;
      }else if(clock){
        f=.23+.12*cos(a);m=s*(1.11+.25*sin(a*2));
        angle=j*TAU/12+(key==='rewind'?-spin:spin);
      }else{
        sprite=STAR;f*=.41;up=.56*u+.064*sin(3*a);w=h=.054+.032*charge;
        shade=dark?DUSK:j%2?GOLD:WHITE;
      }
      const side=m*cos(angle),rise=m*sin(angle);
      card(sprite,shade,gain*b*(sprite===MIST?.27:.88),
        x+dx*f+rx*side+ux*rise,y+dy*f+uy*rise+up,z+dz*f+rz*side+uz*rise,w,h,angle);
    }
    if((key==='sun'||volt)&&distance>.01&&field.radius>0){
      const r=clamp(field.radius*.37,1.8,9)*(.48+.52*charge);
      card(RUNE,c,gain*.79,field.x,field.y+.27,field.z,r,r,-spin*.32,1);
      card(HALO,c,gain*.7,field.x,field.y+.22,field.z,r*1.18,r*1.18,spin*.35,1);
    }
  }
  // Sparse cross sections show which way distance is being bent.
  // Never cover the camera with a transparent field-sized sprite.
  let lanePhase=0,zonePhase=0;
  function distort(dt,spaceTime){
    const lane=spaceTime.lane,zone=spaceTime.zone;
    if(lane?.on>0&&lane.length>.1){
      const fold=lane.k>=1,c=fold?CYAN:DUSK;
      const w=lane.width,gain=clamp(lane.on)*(lane.held?.87:.63);
      const s=clamp(w*.024,.11,.55);
      lanePhase=(lanePhase+dt*(fold?.33:-.18)+1)%1;
      for(let j=0;j<4;j++){
        const t=(lanePhase+j/4)%1,b=sin(Math.PI*t);
        const width=w*(fold?1-.39*b:.62+.38*b);
        const x=lane.ax+(lane.bx-lane.ax)*t;
        const y=lane.ay+(lane.by-lane.ay)*t,z=lane.az+(lane.bz-lane.az)*t;
        for(let i=0;i<14;i++){
          const a=TAU*i/14+now*.32;
          const side=width*cos(a);
          card(i%3?SEED:STAR,c,gain*b,x-lane.uz*side,y+width*sin(a),z+lane.ux*side,s,s,a);
        }
      }
    }
    if(zone?.on>0&&zone.radius>0){
      const large=zone.radius>80,r=large?min(6,zone.radius*.034):zone.radius,s=clamp(.022*r,.104,.59);
      const reverse=zone.mode==='rewind',still=zone.mode==='freeze';
      const c=reverse?DUSK:zone.mode==='rush'?GOLD:CYAN;
      const gain=clamp(zone.on)*(zone.held?.92:.69);
      zonePhase=(zonePhase+dt*(reverse?-1.35:still?.012:clamp(zone.scale,.08,2))+TAU)%TAU;
      // A valley-wide clock has no visible boundary. Mark its source
      // with a compact dial while the hand still shows the casting cue.
      if(large)card(RUNE,c,.7*gain,zone.x,zone.y+.2,zone.z,r,r,zonePhase,1);
      for(let i=0;i<32;i++){
        const a=TAU*i/32+zonePhase,y=zone.y+r*.18*sin(2*a)+.28;
        const d=r*(1-.066*abs(sin(2*a))),x=zone.x+d*cos(a),z=zone.z+d*sin(a);
        card(i%4===0?STAR:still?SHARD:SEED,c,gain,x,y,z,s,s*1.29,a);
        if(i%4===0)card(GLOW,c,gain*.28,x,y,z,s*3.1);
      }
    }
  }
  function step(dt,time,p,field,key=''){
    now=time;count=0;
    exposure=.63+.37*clamp(scene.userData.daylight??1);
    rx=cos(p.yaw||0);rz=sin(p.yaw||0);
    const pitch=p.pitch||0;
    ux=-rz*sin(pitch);uy=cos(pitch);uz=rx*sin(pitch);
    windup(dt,p,field,key);
    gate(portalA,1);gate(portalB,-1);
    if(scene.userData.spaceTime)distort(dt,scene.userData.spaceTime);
    if(field?.strength>0){
      const {mode,x,y,z,radius:r,strength:s}=field;
      if(mode==='gather'){
        const w=clamp(.09*r,.68,2.25);
        orbit(CYAN,.57*s,x,y,z,w*1.2,now*4,0,.084*w,.59*w);
        card(CURL,CYAN,.61*s,x,y,z,1.57*w,1.57*w,-now*2.3);
      }else if(mode==='whirl'){
        orbit(WHITE,.26*s,x,y+.09*r,z,r*.31,time*3,r*.55,.018*r);
      }else if(mode==='push'||mode==='lift'||mode==='crush'){
        card(HALO,CYAN,.64*s,x,y+.14,z,r,r,time,1);
      }
    }
    for(const e of pool)if(e.age<e.life){
      show(e,p);
      e.age+=dt;
    }
    mesh.visible=count>0;
    geometry.setDrawRange(0,count*6);
    if(count)for(const a of attrs){
      a.clearUpdateRanges();a.addUpdateRange(0,count*4*a.itemSize);a.needsUpdate=true;
    }
  }
  function dispose(){onBurst=null;scene.remove(mesh);material.dispose();texture.dispose();geometry.dispose();}
  return {step,burst,portals,dispose,onBurst(fn){onBurst=fn}};
}
