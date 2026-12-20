import {attribute,normalViewGeometry,positionLocal,sin,uniform,vec3} from 'three/tsl';
import {groveShade} from './grove-shade.js';
import {thinLeaves} from './leaf-light.js';
import {shadeCrown} from './crown-exposure.js';

const tau=Math.PI*2;
function random(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

// One mipmapped spray per grove. Each branch starts at the base of
// its card. Leaves grow alternately along the rachis and side shoots.
function sprayMap(T){
  const pixels=new Uint8Array(256*256*4),rand=random(546);
  for(let i=0;i<pixels.length;i+=4){
    // Bleed the average leaf value into transparent texels. Otherwise
    // the mip chain attracts a white halo as a fine shoot recedes.
    const bark=i%1024<128&&i<32768;
    pixels[i]=pixels[i+1]=pixels[i+2]=bark?255:188;
    if(bark)pixels[i+3]=255;
  }
  function leaf(x,y,dx,dy,w,lum,stem=false){
    const length=Math.hypot(dx,dy),c=dx/length,s=dy/length;
    const x0=Math.max(36,Math.floor(Math.min(x,x+dx)-w)),x1=Math.min(255,Math.max(x,x+dx)+w);
    const y0=Math.max(0,Math.floor(Math.min(y,y+dy)-w)),y1=Math.min(255,Math.max(y,y+dy)+w);
    for(let v=y0;v<=y1;v++)for(let u=x0;u<=x1;u++){
      const t=((u-x)*c+(v-y)*s)/length,d=(v-y)*c-(u-x)*s;
      if(t<0||t>1||Math.abs(d)>w*(stem?1-.58*t:4*t*(1-t)))continue;
      const i=(u+256*v)*4;
      const vein=Math.abs(d)<.54;
      const a=Math.min(251,lum+23*t+(vein?16:d>0?-10:9));
      pixels[i]=a+(vein?4:0);pixels[i+1]=a;pixels[i+2]=a*(stem?.95:.87);pixels[i+3]=255;
    }
  }
  leaf(146,0,1,237,3,104,true);
  for(let j=0;j<10;j++){
    const sign=j%2?1:-1,dy=44+rand()*22,dx=(76+22*rand())*(1-.047*j)*sign,y=12+16*j;
    leaf(146,y,dx,dy,1.8,126,true);
    for(let k=0;k<8;k++){
      const t=.16+.119*k,angle=Math.atan2(dy,dx)+(k===7?0:(k%2?-1:1)*(.58+.61*rand()));
      const len=25+rand()*18;
      leaf(146+t*dx,y+t*dy,Math.cos(angle)*len,Math.sin(angle)*len,6+rand()*4,128+rand()*94);
    }
  }
  leaf(146,205,-6,48,12,217);
  const map=new T.DataTexture(pixels,256,256);
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

// Compact sprays for the intermediate view. A dense interior holds
// through the mip chain. Light and dark clusters overlap at the ends,
// leaving irregular gaps along the silhouette. Bark uses a solid corner.
function clusterMap(T){
  const n=128,rng=random(4962),pixels=new Uint8Array(n*n*4);
  function tuft(x,y,r,shade){
    const a=Math.max(0,Math.floor(x-r)),b=Math.min(n-1,x+r);
    const c=Math.max(0,Math.floor(y-r)),d=Math.min(n-1,y+r);
    for(let j=c;j<=d;j++)for(let i=a;i<=b;i++){
      const u=(i-x)/r,v=(j-y)/r;
      if(u*u+v*v>1)continue;
      const k=(j*n+i)*4,lit=Math.min(255,shade*(.96+.09*v-.08*u));
      pixels[k]=pixels[k+1]=pixels[k+2]=lit;pixels[k+3]=255;
    }
  }
  for(let i=0;i<pixels.length;i+=4)pixels[i]=pixels[i+1]=pixels[i+2]=178;
  tuft(64,64,40,188);
  for(let i=0;i<65;i++){
    const a=i*2.4,r=Math.sqrt(rng())*51,x=64+r*Math.cos(a),y=64+r*Math.sin(a);
    const shade=139+110*rng(),size=7+8*rng();
    tuft(x,y,size*.68,shade*.8);
    for(let j=0;j<14;j++){
      const t=j*2.4,d=size*Math.sqrt(rng());
      tuft(x+d*Math.cos(t),y+d*Math.sin(t),2+3.6*rng(),shade*(.87+.23*rng()));
    }
  }
  for(let j=0;j<13;j++)pixels.fill(255,n*j*4,(n*j+13)*4);
  const map=new T.DataTexture(pixels,n,n);
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

// At a few pixels a crown still needs volume when looking straight down.
// The five outside tips span the branch clusters. A darker lower fan
// and two narrow crossed trunk triangles keep it rooted from the side.
function skyline(T,biome,branchCrown){
  const pine=biome==='snow',palm=biome==='dunes',jungle=biome==='jungle';
  const radius=pine?2.52:palm?2.45:jungle?5.16:4.33;
  const height=pine?10.9:palm?7.44:jungle?12.5:8.86;
  const center=pine?.30:palm?.89:.55;
  const high=new T.Color(pine?0xc4d5db:palm?0x9b9f56:jungle?0x7d9b51:0x9aad5e);
  const low=new T.Color(pine?0x30454a:jungle?0x213c2d:0x3a502f);
  const points=[],colors=[],flex=[],faces=[],normals=[];
  function point(x,y,z,v){
    points.push(x,y,z);
    const rgb=low.clone().lerp(high,v).multiplyScalar(.52+.39*v);
    colors.push(rgb.r,rgb.g,rgb.b);
    const len=Math.hypot(x,z,radius*1.24);
    normals.push(x/len,radius*1.24/len,z/len);
    flex.push(v);
  }
  if(branchCrown&&!pine){
    // Ten facets with raised branch ends and lower saddles. The
    // crossing trunk faces still reach the ridge in an overhead view.
    point(.48,height*.96,-.31,1);
    for(let j=0;j<10;j++){
      const a=j*tau/10+.08*Math.sin(4*j);
      const r=radius*(j%2?(palm?.38:.72):1.09)*(.99+.11*Math.cos(5.3*j));
      const h=palm?(j%2?.92:.77):.58+.147*Math.sin(4.51*j+.32);
      point(.31+r*Math.cos(a),height*h,r*Math.sin(a),palm?.44:(h-.31)*1.66);
      faces.push(0,(j+1)%10+1,j+1);
    }
    point(-.32,-.18,0,0);point(.32,-.18,0,0);point(0,-.18,-.32,0);point(0,-.18,.32,0);
    faces.push(11,12,0,13,14,0);
  }else{
  point(.52,height,-.27,1);
  point(0,pine?.55:palm?5.86:1.86,0,0);
  for(let j=0;j<5;j++){
    const a=j*tau/5+.12*Math.sin(4*j),r=radius*(1.06+.12*Math.cos(j*3.7));
    const level=Math.sin(9.1*j+.42);
    point(.27+r*Math.cos(a),height*(center+(palm?.045:.115)*level),r*Math.sin(a),
      (pine?.59:.38)+.17*level);
    const k=j+2,next=j===4?2:k+1;
    faces.push(0,next,k,1,k,next);
  }
  point(-.39,-.18,0,0);point(.39,-.18,0,0);point(0,-.18,-.39,0);point(0,-.18,.39,0);
  faces.push(7,8,0,9,10,0);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('twig',new T.Float32BufferAttribute(flex,1));
  g.setIndex(faces);
  return g;
}

// All tiers share branch and crown centres. The most distant silhouette
// is still three-dimensional when viewed straight down from a flight.
function grow(T,biome,lod,crownLight,branchCrown){
  const pine=biome==='snow',palm=biome==='dunes',jung=biome==='jungle';
  const vertices=[],colors=[],flex=[],indices=[],uv=[],g=new T.BufferGeometry();
  const rand=random(45639),leafRand=random(875);
  const bark=new T.Color(palm?0x9c7956:0x795e48);
  const high=new T.Color(pine?0xc4d5db:palm?0x9b9f56:jung?0x7d9b51:0x9aad5e);
  const low=new T.Color(pine?0x30454a:jung?0x213c2d:0x3a502f);
  const mid=low.clone().lerp(high,pine?.58:.46),rim=low.clone().lerp(high,.74);
  function pt(x,y,z,col,light=1,bend=.1,u=.0625,v=.0625){
    vertices.push(x,y,z);flex.push(bend);uv.push(u,v);
    colors.push(col.r*light,col.g*light,col.b*light);
    return flex.length-1;
  }
  function limb(a,b,r0,r1){
    const n=lod||r0<.06?3:6;
    const dir=b.clone().sub(a).normalize(),u=new T.Vector3(0,0,1).cross(dir).normalize();
    const v=dir.clone().cross(u);
    const at=flex.length;
    for(let i=0;i<n;i++){
      const c=Math.cos(i*tau/n),s=Math.sin(i*tau/n);
      const x=c*u.x+s*v.x,y=c*u.y+s*v.y,z=c*u.z+s*v.z;
      const grain=.94+.12*Math.sin(i*14.3+r0*9.7);
      pt(a.x+x*r0,a.y+y*r0,a.z+z*r0,bark,.84*grain,0);
      pt(b.x+x*r1,b.y+y*r1,b.z+z*r1,bark,1.08*grain,.06);
      const j=at+2*i,k=at+2*((i+1)%n);
      indices.push(j,k,j+1,j+1,k,k+1);
    }
  }
  function crown(x,y,z,r,a,p){
    if(lod<2&&!pine&&!palm){
      // Tilted shoots, each rooted at its branch tip. The first six
      // are identical at both levels, with finer offshoots near us.
      const rng=random(719+Math.floor(a*146)),count=lod?6:13;
      for(let j=0;j<count;j++){
        const t=j*2.4+a,c=Math.cos(t),s=Math.sin(t),rise=.07+.58*Math.sin(j*2.21+a);
        const len=r*(.93+.37*rng()),w=r*(.57+.17*rng()),roll=2.93*rng()-1.465;
        const side=w*Math.cos(roll),tilt=w*Math.sin(roll);
        const base=flex.length,rows=lod?1:2;
        const shade=.84+.27*rise+.21*rng();
        for(let k=0;k<=rows;k++){
          const v=k/rows,l=v*len;
          for(let h=-1;h<=1;h+=2){
            pt(x+c*l-h*s*side,y+l*rise+.16*len*Math.sin(v*Math.PI)+h*tilt,z+s*l+h*c*side,
              k?high:low,shade*(.78+.26*v),.13+.72*v,h<0?.145:1,v);
          }
          const i=base+2*k;
          if(k)indices.push(i-2,i-1,i,i,i-1,i+1);
        }
      }
      return;
    }
    // A bough runs from the fork to the shadowed underside of its
    // spray. Use a folded shelf so it reads in profile and from above.
    if(branchCrown&&lod===2&&!pine){
      const dx=Math.cos(a),dz=Math.sin(a);
      if(palm){
        // Long arched blades spread from a common point over the stem.
        const root=pt(x,y,z,mid,.78,.1);
        const base=pt(p.x,p.y-.14,p.z,bark,.91,0);
        pt(p.x,p.y+.14,p.z,bark,1.05,0);
        indices.push(base,base+1,root);
        for(let j=0;j<4;j++){
          const t=a+1.15*(j-1.5),c=Math.cos(t),s=Math.sin(t);
          const reach=r*(1.17+.49*leafRand()),bend=.17+.39*leafRand();
          const k=pt(x+.51*c*reach-.25*s*r,y+bend*r,z+.51*s*reach+.25*c*r,high,.91,.76);
          pt(x+.5*c*reach+.24*s*r,y+.5*bend*r,z+.5*s*reach-.24*c*r,mid,.94,.52);
          pt(x+reach*c,y-r*(.21+.42*leafRand()),z+reach*s,rim,.64,.89);
          indices.push(root,k,k+1,k,k+2,k+1);
        }
        return;
      }
      const k=pt(x+.06*dx*r,y+.75*r,z+.06*dz*r,high,1.06,.7,.5,.5);
      for(let j=0;j<6;j++){
        const t=a+j*tau/6+.31*(leafRand()-.5);
        const d=r*(1.07+.26*leafRand()),h=(j%2?.18:-.31)+.46*(leafRand()-.5);
        const u=t-a+.44;
        pt(x+d*Math.cos(t),y+h*r,z+d*Math.sin(t),j%2?rim:mid,.84+.31*h,.62,
          .5+.49*Math.cos(u),.5+.49*Math.sin(u));
        indices.push(k,k+1+(j+1)%6,k+1+j);
      }
      const foot=pt(x-.19*dx*r,y-.52*r,z-.19*dz*r,low,.74,.13,.5,.5);
      indices.push(foot,k+1,k+2,foot,k+5,k+6);
      // Separate the bark endpoint from the leaf UV: interpolation
      // through transparent texels would cut a hole in the branch.
      const base=pt(p.x,p.y-.14,p.z,bark,.91,0);
      pt(p.x,p.y+.14,p.z,bark,1.05,0);
      pt(x-.19*dx*r,y-.52*r,z-.19*dz*r,bark,.84,.13);
      indices.push(base,base+1,base+2);
      return;
    }
    if(lod===2&&!pine){
      // Irregular overlapping lobes shade their neighbours at the edges.
      // Stagger the summit and lean each lobe into its branch direction.
      const n=palm?7:6,ry=r*(palm?.28:.82),dx=Math.cos(a),dz=Math.sin(a);
      const foot=pt(x,y-.85*ry,z,low,.62);
      const top=pt(x+.16*r*dx,y+ry,z+.16*r*dz,high,.78+.19*leafRand(),.57);
      for(let i=0;i<n;i++){
        const angle=a+i*tau/n+.29*(leafRand()-.5);
        const radius=r*(.89+.34*leafRand()),u=Math.cos(angle),v=Math.sin(angle);
        const out=u*dx+v*dz,edge=leafRand();
        const k=pt(x+radius*u,y+ry*(.58*edge-.36),z+radius*v,
          edge>.65?rim:mid,.59+.15*out+.22*edge,.51);
        const next=i===n-1?top+1:k+1;
        indices.push(foot,k,next,top,next,k);
      }
      return;
    }
    if(pine){
      // Drooping fir boughs have a separate snow shelf and a dark skirt.
      const n=lod===2?6:lod?9:16
      const tip=pt(x,y+r*1.14,z,high,1.12,.54)
      for(let j=0;j<n;j++){
        const t=tau*j/n+a,rad=r*(.78+.2*leafRand()),dx=Math.cos(t)*rad,dz=Math.sin(t)*rad
        const h=y-r*(.18+.18*leafRand())
        const k=pt(x+dx*.83,h+.31*r,z+dz*.83,high,.74+.35*leafRand(),.78)
        pt(x+dx,h,z+dz,low,1.1,.97)
        pt(x+dx*.37,h+.07*r,z+dz*.37,low,.54,.3)
        const l=j===n-1?tip+1:k+3
        indices.push(tip,l,k,k,l,k+1,k+1,l,l+1,k+1,l+1,k+2,k+2,l+1,l+2)
      }
      return
    }
    const n=lod?6:9,ry=r*(palm?.24:.71);
    const bottom=pt(x,y-.76*ry,z,low,.78),top=pt(x,y+ry,z,high,1.09,.68);
    const rings=lod?2:3;
    for(let b=0;b<rings;b++){
      for(let j=0;j<n;j++){
        const t=j*tau/n+a+.22*b,d=r*(.80+.39*leafRand())*(rings===3&&b!==1?.76:1);
        const dx=Math.cos(t)*d,dz=Math.sin(t)*d;
        const edge=pt(x+dx,y+ry*((b-.5*(rings-1))*.53+(leafRand()-.54)*.40),z+dz,
          b===rings-1||(j%5===0&&b)?high:low,.69+.44*leafRand(),.71);
        const next=j===n-1?edge-n+1:edge+1;
        if(!b)indices.push(bottom,edge,next);
        else indices.push(edge-n,edge,next-n,next-n,edge,next);
        if(b===rings-1)indices.push(top,next,edge);
      }
    }
    if(lod)return;
    // Each twig carries alternating pairs of leaves. Long tapered
    // fronds on palms share a rib and droop below the crown.
    for(let j=0;j<8;j++){
      const t=j*2.4+a,dx=Math.cos(t)*r,dz=Math.sin(t)*r;
      const rise=(j%2?.25+.37*leafRand():-.28-.15*leafRand())*ry;
      const end=new T.Vector3(x+dx,y+rise,z+dz);
      limb(new T.Vector3(x,y,z),end,.048,.012);
      for(let k=0;k<6;k++){
        const q=.41+.12*k,side=k%2?1:-1;
        const l=(palm?.82:.45)*(.78+.46*leafRand());
        const bx=x+q*dx,bz=z+q*dz,by=y+q*rise;
        const u=(dx*.82-side*.58*dz)*l,v=(dz*.82+side*.58*dx)*l;
        const c=k>3?high:low,dy=(palm?-.51:leafRand()*.44-.26)*r;
        const root=pt(bx,by,bz,c,.83,.13);
        pt(bx+.46*u-.32*v,by+.45*dy+.06,bz+.46*v+.32*u,c,1.16,.72);
        pt(bx+.46*u+.32*v,by+.44*dy+.11,bz+.46*v-.32*u,c,.93,.72);
        pt(bx+u,by+dy,bz+v,c,1.24,1);
        indices.push(root,root+1,root+2,root+1,root+3,root+2);
      }
    }
  }
  const V=T.Vector3;
  const foot=new V(0,-.24,0),fork=new V(.12,palm?4.1:2.23,.09);
  const tip=new V(.57,pine?8.7:palm?6.7:jung?11:6.3,-.08);
  limb(foot,fork,.44,.24);
  limb(fork,tip,.26,.068);
  if(!lod)for(let j=0;j<5;j++){
    const a=tau*j/5;
    limb(new V(0,.67,0),new V(.76*Math.cos(a),-.06,.76*Math.sin(a)),.17,.06);
  }
  const groups=pine?6:palm?5:9,endpoints=[],crowns=crownLight?[]:null;
  for(let j=0;j<groups;j++){
    const t=j/groups,a=j*2.4;
    const p=fork.clone().lerp(tip,palm?.91:.04+.87*t);
    const d=(palm?1.45:pine?.32:jung?3.82:2.98)*(1-.68*t)*(.79+.4*rand());
    const end=p.clone().add(new V(Math.cos(a)*d,pine?.4:palm?.16:1.3+.91*rand(),Math.sin(a)*d));
    if(lod===0){
      const bend=p.clone().lerp(end,.52);
      bend.x-=.35*Math.sin(a);bend.y-=.33*Math.cos(a*1.5);bend.z+=.35*Math.cos(a);
      limb(p,bend,.127,.078);limb(bend,end,.081,.025);
    }else if(lod===1)limb(p,end,.143,.036);
    const r=pine?2.38-1.64*t:palm?1.22:(1.65+.41*rand())*(1-.18*t);
    // All levels see the same occluders, even when the coarse outline
    // spans several lobes with a single enlarged branch cluster.
    if(crowns)crowns.push({x:end.x,y:end.y,z:end.z,r});
    if(lod===2&&(pine||palm?j%2:branchCrown?j===5||j===7:j!==0&&j!==1&&j!==2&&j!==6&&j!==8))continue;
    crown(end.x,end.y,end.z,r*(lod===2?(pine||palm?1.14:branchCrown?1.225:1.26):1),a,p);
    if(jung&&!lod)endpoints.push(end);
  }
  if(jung&&!lod){
    // Hooked vines hang from the canopy. Free tips carry the most wind.
    for(let j=0;j<endpoints.length;j++){
      const {x,y,z}=endpoints[j];
      const n=Math.min(4+j%5,Math.floor((y-.7)/.64));
      let k
      for(let i=0;i<=n;i++){
        const u=x+.16*(Math.sin(i*.83+j)-Math.sin(j))
        k=pt(u-.037,y-i*.64,z,low,1.15,i/n)
        pt(u+.037,y-i*.64,z,low,1.24,i/n)
        if(i)indices.push(k-2,k-1,k,k,k-1,k+1)
      }
      const q=pt(vertices[3*k]+.037,y-n*.64,z,low,1,1)
      pt(x-.24,y-n*.64-.36,z+.1,high,.85,1);pt(x+.026,y-n*.64-.57,z+.31,high,.8,1)
      indices.push(q,q+1,q+2)
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('twig',new T.Float32BufferAttribute(flex,1));
  g.setIndex(indices);g.computeVertexNormals();
  if(crowns)shadeCrown(g,biome,crowns);
  if(!pine&&!palm){
    if(lod<2||branchCrown)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    // Light a leaf spray as a volume. Its two sides share the same
    // soft normal so that swaying across the view never flips it black.
    const normal=g.attributes.normal;
    for(let i=0;i<flex.length;i++)if(flex[i]>.1){
      const x=.18*vertices[i*3],z=.18*vertices[i*3+2],y=.66+.5*flex[i];
      const len=Math.hypot(x,y,z);normal.setXYZ(i,x/len,y/len,z/len);
    }
  }
  return g;
}

export function createTrees(T,scene,w,time,emit,weather=uniform(0)){
  const rand=random(948512),trees=[],jungle=w.biome==='jungle',dunes=w.biome==='dunes';
  const count=jungle?2850:dunes?390:1480;
  const seedHeight=(w.seedHeight||w.height).bind(w);
  function plant(x,z){
    const y=seedHeight(x,z);
    if(y<.36||y>113||w.clearAt(x,z)||Math.abs(seedHeight(x+1,z)-y)>.94)return;
    if(Math.abs(x-512)<5&&z>473&&z<520)return;
    const k=.76+rand()*.87;
    const color=new T.Color(.8+.37*Math.sin(x*.047+z*.061)**2,.88+.16*rand(),.82+.29*rand());
    if(w.biome==='prairie'&&rand()<.10)color.setRGB(1.24,.78,.69);
    trees.push({x,y:w.height(x,z),z,k,color,yaw:rand()*tau,fall:0,dir:0,hp:1,
      id:0,version:w.version,fade:1,offset:0,batch:null,index:0,generation:-1,
      width:0,breadth:0,xx:0,xz:0,zx:0,zz:0});
  }
  for(let i=0;i<count;i++){
    const x=4+rand()*1016,z=4+rand()*1016;
    if(dunes&&seedHeight(x,z)>5)continue;
    if(!jungle&&Math.sin(.05*x+.017*z)+Math.sin(.047*z-.03*x)<-.63)continue;
    plant(x,z);
    if(rand()<.37)plant(x+rand()*11-5,z+rand()*11-5);
  }
  if(!dunes)for(const [x,z] of [[501,503],[524,496],[531,499],[493,483],[517,476]])plant(x,z);
  const legacyNatural=trees.length
  // Independent stream after the legacy grove. Its saved indices stay valid.
  for(let i=0;i<count*15;i++){
    const x=6+rand()*(w.size-12),z=6+rand()*(w.depth-12)
    if(x<1024&&z<1024)continue
    if(Math.abs(seedHeight(x,z+2)-seedHeight(x,z-2))>2.3)continue
    if(dunes&&seedHeight(x,z)>9)continue
    if(!jungle&&Math.sin(x*.043+z*.016)+Math.sin(z*.052-x*.03)<-.24)continue
    plant(x,z)
    if(rand()<.35)plant(x+rand()*9-4,z+rand()*9-4)
  }
  const batches=[],natural=trees.length,maxGiants=24;
  // Keep save IDs in generation order. Spatial bins accelerate local fire,
  // storms and healing, which formerly traversed the whole biome per cell.
  const unit=128,cols=Math.ceil(w.size/unit),rows=Math.ceil(w.depth/unit);
  const bins=Array.from({length:rows*cols},()=>{
    const list=[];
    list.low=Infinity;list.high=-Infinity;list.size=0;list.version=w.version;
    return list;
  });
  const touched=new Set(),bending=new Set(),falling=new Set(),thermal=new Set(),moving=new Set();
  const bucket=(x,n)=>Math.min(n-1,Math.max(0,Math.floor(x/unit)));
  const bin=tr=>bins[bucket(tr.z,rows)*cols+bucket(tr.x,cols)];
  function indexTree(tr,i){
    const list=bin(tr);
    tr.id=i;list.push(tr);
    list.low=Math.min(list.low,tr.y);list.high=Math.max(list.high,tr.y);
    list.size=Math.max(list.size,tr.k);
    // Keep the resting transform for each tree. Only a live hinge or
    // a gust needs to compose a new rotation when repacking the view.
    const c=Math.cos(tr.yaw),s=Math.sin(tr.yaw);
    tr.width=tr.k*(.94+.18*Math.sin(3*tr.yaw));
    tr.breadth=tr.k*(.98+.16*Math.sin(.073*tr.x+.112*tr.z));
    tr.xx=c*tr.width;tr.xz=s*tr.breadth;tr.zx=-s*tr.width;tr.zz=c*tr.breadth;
    tr.offset=(i*673%997)/997;
  }
  trees.forEach(indexTree);
  function visit(x,z,r,fn){
    const left=Math.max(0,Math.floor((x-r)/unit)),right=Math.min(cols-1,Math.floor((x+r)/unit));
    const top=Math.max(0,Math.floor((z-r)/unit)),bottom=Math.min(rows-1,Math.floor((z+r)/unit));
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const list=bins[j*cols+i];
      for(let k=0;k<list.length;k++)fn(list[k]);
    }
  }
  // The largest neighbourhood bounds every batch even if all giants
  // are planted in one place. Avoid three copies of the whole forest.
  function capacity(radius){
    const d=Math.ceil(radius/unit);
    let peak=0;
    for(let z=0;z<rows;z++)for(let x=0;x<cols;x++){
      let n=0;
      for(let j=Math.max(0,z-d);j<=Math.min(rows-1,z+d);j++)
        for(let i=Math.max(0,x-d);i<=Math.min(cols-1,x+d);i++)n+=bins[j*cols+i].length;
      peak=Math.max(n,peak);
    }
    return peak+maxGiants;
  }
  const sprays=!dunes&&w.biome!=='snow'?sprayMap(T):null;
  const branchCrown=scene.userData.branchCrown!==false;
  const clusters=branchCrown&&sprays?clusterMap(T):null;
  // Thicker air over jungle and snow already hides fine silhouettes
  // sooner. Keep those batches within their natural visibility range.
  const extent=jungle?974:w.biome==='snow'?1080:1240;
  for(let i=0;i<4;i++){
    const mat=new T.MeshLambertNodeMaterial({side:T.DoubleSide,vertexColors:true});
    // The sign encodes fire or frost. The two coatings are mutually
    // exclusive. Cool sky light reaches exposed leaf tips before bark.
    const state=attribute('coating','float'),tip=attribute('twig','float');
    mat.emissiveNode=vec3(.086,.145,.183).mul(state.max(0)).mul(tip.add(.34))
      .add(vec3(.74,.178,.039).mul(state.negate().max(0)).mul(tip.add(.26)));
    if(sprays||i===3)mat.normalNode=normalViewGeometry;
    if(i<2){
      if(sprays){
        mat.map=sprays;mat.alphaTest=i?.26:.4;
        thinLeaves(T,mat,tip.mul(tip),scene.userData.leaf?.crown);
      }
      const phase=positionLocal.x.mul(.26).add(positionLocal.z.mul(.146));
      const gust=sin(phase.sub(time.mul(1.48)));
      // A second smaller flutter travels out along the flexible twigs.
      const flick=sin(phase.mul(3.9).sub(time.mul(3.12)).add(positionLocal.y.mul(.93)));
      const motion=gust.add(flick.mul(tip).mul(.19)).mul(tip).mul(weather.mul(.105).add(.115)).mul(state.max(0).mul(-.8).add(1));
      mat.positionNode=positionLocal.add(vec3(motion,motion.mul(.36),motion.mul(.52)));
    }
    if(i===2&&clusters){
      mat.map=clusters;mat.alphaTest=.46;
    }
    const prototype=i===3?skyline(T,w.biome,branchCrown):grow(T,w.biome,i,scene.userData.crownLight!==false,branchCrown);
    const m=new T.InstancedMesh(prototype,mat,capacity([51,189,575,extent][i]));
    const coating=new T.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count),1);
    // upload() marks each changed range. DynamicDrawUsage would resend
    // the entire allocation on idle frames once the ranges are consumed.
    m.geometry.setAttribute('coating',coating);
    m.name=['Groves · branch tips','Groves · crowns','Groves · distant','Groves · skyline'][i];
    m.castShadow=m.receiveShadow=i===0;
    m.count=0;
    m.boundingSphere=new T.Sphere(new T.Vector3(w.size/2,128,w.depth/2),Math.hypot(w.size,w.depth)*.53);
    (i===3?batches[2]:scene).add(m);batches.push(m);
  }
  let lx=Infinity,ly=0,lz=0,revision=-1,dirty=true;
  const obj=new T.Object3D(),paint=new T.Color();
  const snow=w.biome==='snow',height=jungle?11:snow?8.7:dunes?6.7:6.3;
  const shade=groveShade(T,batches[2],scene,w,height);
  // Use the hinge as the centre so the same bound encloses a bending
  // or falling tree. Width and breadth reach at most 1.14 times scale.
  const far=batches[2].geometry;
  far.computeBoundingSphere();
  const reach=1.14*(far.boundingSphere.center.length()+far.boundingSphere.radius);
  const oldView=new T.Frustum(),oldEye=new T.Vector3();
  let clipped=false,planes=null,travel=4;
  let mirrorX,mirrorZ,terrainRev,wetRev,ceiling;
  function aerial(view,p){
    const eye=view?.eye;
    if(scene.userData.treeCull===false||!eye||!view.frustum||
      eye.y<150||eye.y-w.height(p.x,p.z)<150)return false;
    // A mirror can see behind the main camera. Include raised water
    // anywhere in its 25 m search, with room for eye drift and all
    // interpolation corners. Dry ground above sea level has no mirror.
    const water=w.water,wet=water?.wet;
    if(!wet||!w.heights)return !(water?.level?.(eye.x,eye.z)>eye.y-130);
    if(!wet.size)return true;
    const x=Math.round(eye.x*.5),z=Math.round(eye.z*.5);
    if(water.surfaceRevision!==undefined&&wetRev===water.surfaceRevision&&
      terrainRev===w.version&&x===mirrorX&&z===mirrorZ)return eye.y>ceiling;
    mirrorX=x;mirrorZ=z;wetRev=water.surfaceRevision;terrainRev=w.version;
    ceiling=130;
    const a=Math.max(0,x-15),b=Math.min(w.cols-1,x+15);
    for(let j=Math.max(0,z-15);j<=Math.min(w.rows-1,z+15);j++){
      for(let k=j*w.cols+a;k<=j*w.cols+b;k++){
        ceiling=Math.max(ceiling,130+w.heights[k]+(wet.get(k)?.depth||0));
      }
    }
    return eye.y>ceiling;
  }
  function shifted(view){
    if(oldEye.distanceToSquared(view.eye)>travel*travel)return true;
    for(let i=0;i<6;i++)if(oldView.planes[i].normal.dot(planes[i].normal)<.999999)return true;
    return false;
  }
  function outside(tr,d){
    // The shared frustum tolerates a 0.08 radian turn. Enlarge with
    // range, plus camera translation between stand repacks.
    const pad=reach*tr.k+.084*Math.sqrt(d)+travel+2;
    for(let i=0;i<6;i++){
      const plane=planes[i],n=plane.normal;
      if(n.x*tr.x+n.y*tr.y+n.z*tr.z+plane.constant < -pad)return true;
    }
    return false;
  }
  let emissions=0;
  function scatter(tr,y,kind,n,speed){
    // Leave room in the emitter queue for the original cast and its impact.
    if(emissions>=5)return;
    emissions++;
    w.treeParticles?.(tr.x,y,tr.z,kind,Math.round(n*tr.k),speed);
  }
  function ground(tr){
    if(tr.version!==w.version){
      tr.y=w.height(tr.x,tr.z);tr.version=w.version;
    }
  }
  // Swifts query the same local bins as wind and damage. The outside
  // lobes taper, allowing a bird to bank beside a crown without popping up.
  function canopyAt(x,z){
    let top=-Infinity;
    const l=bucket(x-18,cols),r=bucket(x+18,cols),a=bucket(z-18,rows),b=bucket(z+18,rows);
    for(let j=a;j<=b;j++)for(let i=l;i<=r;i++){
      const list=bins[j*cols+i];
      for(let q=0;q<list.length;q++){
        const tr=list[q],dx=tr.x-x,dz=tr.z-z;
        const width=(jungle?4.1:dunes?2.5:3.4)*tr.k+1.3;
        const d2=dx*dx+dz*dz;
        if(tr.fall||d2>width*width)continue;
        ground(tr);
        if(tr.y>0)top=Math.max(top,tr.y+(height+1.86-2.1*d2/(width*width))*tr.k);
      }
    }
    return top;
  }
  w.canopyAt=canopyAt;
  function fell(tr,dir,kind,force){
    const ice=tr.ice>0,charred=kind==='fire';
    tr.hp=0;tr.dir=dir;tr.fall=.001;tr.charred=charred;
    tr.ice=tr.heat=0;tr.charge=force;
    thermal.delete(tr);falling.add(tr);touched.add(tr.id);
    tr.shatter=ice||kind==='blast'||kind==='impact'&&force>.75;
    const crown=tr.y+height*.75*tr.k;
    emit?.(tr.x,crown,tr.z,ice?0xb5ecff:charred?0x684137:0xaec45b,24);
    scatter(tr,crown,ice?'ice':charred?'ash':'leaf',ice?550:420,tr.shatter?11:4);
    scatter(tr,tr.y+1.14*tr.k,'wood',tr.shatter?450:120,tr.shatter?9:3);
    if(tr.shatter){breakTrunk(tr);tr.fall=4;falling.delete(tr);dirty=true;}
    moving.add(tr);
  }
  function breakTrunk(tr){
    const c=Math.cos(tr.dir),s=Math.sin(tr.dir),h=height*tr.k;
    const reach=tr.shatter?0:h*.56;
    const x=tr.x+reach*c,z=tr.z+reach*s;
    const y=Math.max(w.height(x,z),w.water?.level(x,z)||0);
    const speed=tr.shatter?4+7*tr.charge:Math.sqrt(4.9*h)*.32;
    const length=Math.min(4,h*.47);
    // Spawn the logs at centre of mass when the crown touches down.
    // Blasts instead eject them immediately from the still-upright trunk.
    for(const end of [-1,1]){
      const d=tr.shatter?0:end*length*.51;
      const bx=x+c*d,bz=z+s*d;
      const by=tr.shatter?tr.y+h*(.44+end*.21):Math.max(w.height(bx,bz),y)+.33*tr.k;
      const side=end*speed*(tr.shatter?.47:.12);
      w.breakWood?.(bx,by,bz,speed*c-side*s,speed*(tr.shatter?.68+.24*end:.11),
        speed*s+side*c,length,(end===1?.14:.23)*tr.k,tr.charred,tr.dir);
    }
    if(!tr.shatter){
      if(w.water?.level(x,z)>w.height(x,z))w.ripple?.(x,z,.37,length);
      else w.dust?.(x,y,z,.24);
      w.disturb?.(x,z,.8*h+3,.39);
      emit?.(x,y+.81,z,tr.charred?0x7e6843:0x8ab847,12);
    }
  }
  function warm(tr,u){
    if(tr.ice>0){
      const melt=Math.min(u,tr.ice/25);
      tr.ice=Math.max(0,tr.ice-25*melt);u-=melt;
      moving.add(tr);
    }
    if(u<=.00001)return;
    thermal.add(tr);moving.add(tr);
    tr.heat=Math.min(3.6,(tr.heat||0)+u*4);
  }
  function damage(x,y,z,r,force=1,kind='impact',dxAim=0,dzAim=0){
    visit(x,z,r+4,tr=>{
      if(tr.fall)return;
      ground(tr);
      const dx=tr.x-x,dz=tr.z-z,dy=Math.max(0,tr.y-y,y-tr.y-height*tr.k);
      const d=dx*dx+dz*dz+dy*dy,reach=r+tr.k;
      if(d>reach*reach)return;
      const u=force*(1.41-.77*d/(reach*reach));
      if(kind==='fire'){warm(tr,u);return;}
      const cut=kind==='cut';
      tr.hp-=cut?force:u*(tr.ice>0?2.25:1);
      touched.add(tr.id);moving.add(tr);
      if(tr.hp<=0){
        const dir=cut&&(dxAim||dzAim)?Math.atan2(dzAim,dxAim):dx||dz?Math.atan2(dz,dx):tr.yaw;
        fell(tr,dir,kind,force);
      }else if(kind==='blast'){
        warm(tr,u*.76);
      }
    });
  }
  function nourish(x,z,r){
    if(!thermal.size&&!touched.size)return;
    visit(x,z,r,tr=>{
      if(tr.fall||(tr.x-x)**2+(tr.z-z)**2>r*r)return;
      if(tr.heat>0){tr.heat=0;moving.add(tr);}
      if(tr.hp<1&&!(tr.ice>0)){
        tr.hp=Math.min(1,tr.hp+.033);moving.add(tr);
        if(tr.hp===1)touched.delete(tr.id);
      }
    });
  }
  function temperature(dt,f){
    if(f?.strength>0&&(f.mode==='ice'||f.mode==='fire')){
      const fire=f.mode==='fire';
      visit(f.x,f.z,f.radius+4,tr=>{
        if(tr.fall)return;
        ground(tr);
        const d=Math.hypot(tr.x-f.x,tr.z-f.z,Math.max(0,tr.y-f.y,f.y-tr.y-height*tr.k));
        const u=1-d/(f.radius+tr.k);
        if(u<=0)return;
        if(fire){warm(tr,dt*u*f.strength*2.7);return;}
        if(!dt)return;
        tr.heat=0;
        const cold=Math.max(tr.ice||0,18*(.45+.55*u)*Math.min(1,f.strength*2.4));
        if(!tr.ice)scatter(tr,tr.y+height*.73*tr.k,'ice',62,2);
        tr.ice=cold;thermal.add(tr);moving.add(tr);
      });
    }
    for(const tr of thermal){
      if(tr.ice>0){
        tr.ice=Math.max(0,tr.ice-dt);
        if(tr.ice<3)moving.add(tr);
      }
      if(tr.heat>0){
        ground(tr);
        if(w.water?.level(tr.x,tr.z)>tr.y+.14||f?.mode==='rain'&&Math.hypot(f.x-tr.x,f.z-tr.z)<f.radius){
          tr.heat=0;
        }else{
          tr.hp-=Math.min(dt,tr.heat)*.46;tr.heat=Math.max(0,tr.heat-dt);
          touched.add(tr.id);
          if(tr.hp<=0){fell(tr,tr.yaw,'fire',.32);continue;}
          tr.embers=(tr.embers||0)-dt;
          if(tr.embers<=0){
            tr.embers=.16+.018*(tr.id%7);
            scatter(tr,tr.y+tr.k*height*(.18+.57*(1-tr.hp)),'fire',47,3.8);
          }
        }
        moving.add(tr);
      }
      if(!tr.heat&&!tr.ice)thermal.delete(tr);
    }
  }
  // Gusts bend trunks in the direction of the force. A vortex drives
  // tangentially and a larger, heavier specimen deflects less.
  function bend(dt,f){
    if(f&&(f.mode==='push'||f.mode==='whirl'||f.mode==='throw')&&f.strength>0)
      visit(f.x,f.z,f.radius+5,tr=>{
        ground(tr);
        const x=tr.x-f.x,z=tr.z-f.z,alt=Math.max(0,tr.y-f.y,f.y-tr.y-8*tr.k);
        const d=Math.hypot(x,z,alt),strength=1-d/(f.radius+tr.k);
        if(strength<=0||tr.fall||d<.01)return;
        const whirl=f.mode==='whirl';
        const force=strength*f.strength*dt*(tr.ice>0?3:12)/Math.max(1,tr.k);
        if(!bending.has(tr)){
          tr.vx=tr.vz=tr.bx=tr.bz=0;bending.add(tr);
        }
        tr.vx+=force*(whirl?-z/d:f.dx||0);tr.vz+=force*(whirl?x/d:f.dz||0);
      });
    const drag=Math.exp(-dt*4.9);
    for(const tr of bending){
      moving.add(tr);
      tr.vx=(tr.vx-42*tr.bx*dt)*drag;tr.vz=(tr.vz-42*tr.bz*dt)*drag;
      tr.bx=Math.max(-.34,Math.min(.34,tr.bx+tr.vx*dt));
      tr.bz=Math.max(-.34,Math.min(.34,tr.bz+tr.vz*dt));
      if(tr.fall||Math.abs(tr.bx)+Math.abs(tr.bz)+Math.abs(tr.vx)+Math.abs(tr.vz)<.002){
        tr.bx=tr.bz=0;bending.delete(tr);
      }
    }
  }
  function giantTree(x,z,k){
    if(trees.length>=natural+maxGiants||!(x>0&&x<w.size&&z>0&&z<w.depth&&k>0&&k<=4))return;
    const y=w.height(x,z);
    if(y<=.3||w.clearAt(x,z))return;
    const tr={x,y,z,k,color:new T.Color(0xdbffca),yaw:x+z,fall:0,dir:0,hp:1,id:trees.length};
    trees.push(tr);indexTree(tr,tr.id);
    dirty=true;
  }
  function bloom(x,z,r,giant,clip){
    let nearby=false;
    visit(x,z,Math.max(r,4),tr=>{
      const d=(tr.x-x)**2+(tr.z-z)**2;
      if(d<=r*r&&(!clip||(tr.x-clip.x)**2+(tr.z-clip.z)**2<=clip.r*clip.r)&&
        (tr.hp!==1||tr.fall||tr.ice||tr.heat||tr.charred||tr.shatter)){
        tr.hp=1;tr.fall=tr.ice=tr.heat=0;tr.charred=tr.shatter=false;
        touched.delete(tr.id);thermal.delete(tr);falling.delete(tr);dirty=true;
      }
      if(d<16)nearby=true;
    });
    if(giant&&!nearby)giantTree(x,z,Math.min(4,2.8+.08*r));
  }
  function save(){
    const damage=[],giants=[],state=[];
    for(const i of [...touched].sort((a,b)=>a-b))damage.push(i,Math.max(0,trees[i].hp));
    for(let i=natural;i<trees.length;i++){
      const {x,z,k}=trees[i];giants.push([x,z,k]);
    }
    for(const tr of thermal)if(tr.heat||tr.ice)state.push([tr.id,tr.ice||0,tr.heat||0]);
    const data={natural,damage,giants};
    if(state.length)data.state=state;
    if(falling.size)data.falling=Array.from(falling,tr=>[tr.id,tr.fall,tr.dir,!!tr.charred]);
    return data;
  }
  function restore(saved){
    for(const tr of bending){tr.bx=tr.bz=0;}
    for(const tr of thermal)tr.heat=tr.ice=tr.embers=0;
    for(const id of touched){
      const tr=trees[id];tr.hp=1;tr.fall=tr.heat=tr.ice=tr.embers=0;
      tr.charred=tr.shatter=false;
    }
    bending.clear();falling.clear();touched.clear();moving.clear();thermal.clear();emissions=0;
    while(trees.length>natural)bin(trees.pop()).pop();
    dirty=true;
    if(Array.isArray(saved?.giants))for(const a of saved.giants)if(Array.isArray(a))giantTree(a[0],a[1],a[2]);
    const damage=saved?.damage||[];
    for(let j=0;j<damage.length;j+=2){
      const id=damage[j],old=saved.natural??legacyNatural;
      const tr=trees[id<old?id:natural+id-old],hp=damage[j+1];
      if(tr&&Number.isInteger(damage[j])&&Number.isFinite(hp)&&hp>=0&&hp<=1){tr.hp=hp;tr.fall=hp?0:4;if(hp<1)touched.add(tr.id);}
    }
    if(Array.isArray(saved?.state))for(const row of saved.state){
      if(!Array.isArray(row))continue;
      const [id,cold,heat]=row,tr=trees[id];
      if(!tr||tr.fall||!Number.isInteger(id)||!Number.isFinite(cold+heat)||cold<0||heat<0)continue;
      tr.ice=Math.min(18,cold);tr.heat=tr.ice?0:Math.min(3.6,heat);thermal.add(tr);
    }
    if(Array.isArray(saved?.falling))for(const row of saved.falling){
      if(!Array.isArray(row))continue;
      const [id,age,dir,charred]=row,tr=trees[id];
      if(!tr||!Number.isInteger(id)||tr.hp!==0||!Number.isFinite(age+dir)||age<0||age>=4)continue;
      tr.fall=age;tr.dir=dir;tr.charred=!!charred;falling.add(tr);
    }
  }
  let generation=0,radius=0,reuse=false;
  function write(tr,m,i){
    const age=tr.fall;
    const k=tr.fade;
    if(!age&&!tr.bx&&!tr.bz){
      // The ordinary upright case is a scaled yaw. Write directly to
      // the column-major instance buffer, including zeros left by a hinge.
      const a=m.instanceMatrix.array,j=i*16;
      a[j]=tr.xx*k;a[j+1]=0;a[j+2]=tr.zx*k;a[j+3]=0;
      a[j+4]=0;a[j+5]=tr.k*k;a[j+6]=0;a[j+7]=0;
      a[j+8]=tr.xz*k;a[j+9]=0;a[j+10]=tr.zz*k;a[j+11]=0;
      a[j+12]=tr.x;a[j+13]=tr.y;a[j+14]=tr.z;a[j+15]=1;
    }else{
      obj.position.set(tr.x,tr.y,tr.z);
      // Yaw the hinge first so diagonal cuts lean outward without corkscrewing.
      if(age){
        const angle=Math.min(1.6,age*age*1.9/Math.max(1,tr.k));
        obj.rotation.set(angle,Math.PI*.5-tr.dir,0,'YXZ');
        obj.rotateY(tr.yaw-Math.PI*.5+tr.dir);
      }else obj.rotation.set(tr.bz||0,tr.yaw,-(tr.bx||0),'ZXY');
      obj.scale.set(tr.width*k,tr.k*k,tr.breadth*k);obj.updateMatrix();
      m.setMatrixAt(i,obj.matrix);
    }
    const frost=Math.min(1,(tr.ice||0)/3);
    const heat=Math.min(1,(tr.heat||0)*1.8);
    const light=tr.charred?.09:.42+.58*Math.max(0,tr.hp);
    paint.copy(tr.color).multiplyScalar(light*(1-.28*frost));
    m.setColorAt(i,paint);
    m.geometry.attributes.coating.setX(i,frost-heat);
    m.lo=Math.min(m.lo,i);m.hi=Math.max(m.hi,i);
  }
  function upload(){
    for(const m of batches){
      if(m.hi<m.lo)continue;
      for(const attr of [m.instanceMatrix,m.instanceColor,m.geometry.attributes.coating]){
        attr.clearUpdateRanges();attr.addUpdateRange(m.lo*attr.itemSize,(m.hi+1-m.lo)*attr.itemSize);attr.needsUpdate=true;
      }
    }
    moving.clear();
  }
  function pack(tr,check){
    const dx=tr.x-lx,dz=tr.z-lz,horizontal=dx*dx+dz*dz;
    if(tr.fall>3.5||horizontal>radius*radius)return;
    const dy=tr.y-ly,d=horizontal+dy*dy;
    const end=radius-92*tr.offset;
    if(d>=end*end||tr.y<0)return;
    // Ground contact has its own projected footprint and culling.
    if(d>34*34&&d<565*565)shade.trees.push(tr);
    if(check&&d>189*189&&(check===2||outside(tr,d)))return;
    // Spread detail changes across a stand. The last tier tapers in
    // the haze rather than shedding an entire ring of trees at once.
    const outer=425+150*tr.offset,middle=161+28*tr.offset;
    const m=batches[d<51*51?0:d<middle*middle?1:d<outer*outer?2:3];
    const fade=d>(end-198)**2?(end-Math.sqrt(d))/198:1;
    if(fade<.04)return;
    const scale=fade*fade*(3-2*fade),i=m.count++;
    // A camera-only change can leave whole runs in exactly the same
    // slots. A tree cannot reuse its slot after even one absent pack.
    if(reuse&&tr.generation===generation-1&&tr.batch===m&&tr.index===i&&
       tr.fade===scale&&(!moving.size||!moving.has(tr))){
      tr.generation=generation;
      return;
    }
    tr.fade=scale;
    tr.batch=m;tr.index=i;tr.generation=generation;
    write(tr,m,tr.index);
  }
  // The high-altitude circle spans hundreds of bins. Reject whole
  // columns before touching individual tree objects. Keep the original
  // traversal order so the receiver and instance slots remain stable.
  function gather(){
    const left=bucket(lx-radius,cols),right=bucket(lx+radius,cols);
    const top=bucket(lz-radius,rows),bottom=bucket(lz+radius,rows);
    const half=unit*.5,limit=radius*radius,edits=w.lastTerrainEdit;
    for(let j=top;j<=bottom;j++){
      const z=j*unit+half,dz=Math.max(0,Math.abs(z-lz)-half);
      for(let i=left;i<=right;i++){
        const list=bins[j*cols+i];
        if(!list.length)continue;
        const x=i*unit+half,dx=Math.max(0,Math.abs(x-lx)-half);
        const horizontal=dx*dx+dz*dz;
        if(horizontal>limit)continue;
        if(list.version!==w.version){
          // A missing edit revision (teleport, reset or a skipped bin)
          // requires a full resample. Bounds can shrink after a crater.
          if(!edits||edits.version!==w.version||edits.revision!==list.version||
             (Math.abs(x-edits.x)<=half+edits.r&&Math.abs(z-edits.z)<=half+edits.r)){
            let low=Infinity,high=-Infinity;
            for(let k=0;k<list.length;k++){
              const tr=list[k];ground(tr);
              low=Math.min(low,tr.y);high=Math.max(high,tr.y);
            }
            list.low=low;list.high=high;
          }
          list.version=w.version;
        }
        const dy=Math.max(0,ly-list.high,list.low-ly);
        const minDistance=horizontal+dy*dy;
        if(minDistance>limit||list.high<0)continue;
        let check=0;
        if(planes){
          const y=(list.high+list.low)*.5,h=(list.high-list.low)*.5;
          const pad=reach*list.size+.084*radius+travel+2;
          for(let q=0;q<6;q++){
            const plane=planes[q],n=plane.normal;
            const center=n.x*x+n.y*y+n.z*z+plane.constant;
            const edge=half*(Math.abs(n.x)+Math.abs(n.z))+h*Math.abs(n.y);
            if(center+edge < -pad){check=2;break;}
            if(center<edge)check=1;
          }
          // Offscreen roots still cast their ground contact within 565 m.
          if(check===2&&minDistance>565*565)continue;
        }
        for(let k=0;k<list.length;k++)pack(list[k],check);
      }
    }
  }
  function step(dt,t,p,f,view){
    temperature(dt,f);
    if(f&&(f.mode==='crush'||f.mode==='lift')&&f.strength>.5)
      damage(f.x,f.y,f.z,f.radius,dt*f.strength*.69);
    bend(Math.min(.08,dt),f);
    for(const tr of falling){
      tr.fall+=dt;moving.add(tr);
      const reach=.56*height*tr.k;
      const rise=w.height(tr.x+Math.cos(tr.dir)*reach,tr.z+Math.sin(tr.dir)*reach)-tr.y;
      const contact=Math.min(1.6,Math.max(.59,1.45-Math.atan2(rise,reach)));
      if(tr.fall*tr.fall*1.9>=contact*Math.max(1,tr.k)){
        breakTrunk(tr);
        tr.fall=4;falling.delete(tr);dirty=true;
      }
    }
    emissions=0;
    const changed=w.version!==revision;
    for(const m of batches){m.lo=Infinity;m.hi=-1;}
    planes=aerial(view,p)?view.frustum.planes:null;
    if(!dirty&&!changed&&clipped===!!planes&&(!planes||!shifted(view))&&
        Math.abs(p.x-lx)+Math.abs(p.y-ly)+Math.abs(p.z-lz)<travel+1){
      if(moving.size){
        // A lone fire, gust or thaw only touches its own instance range.
        for(const tr of moving)if(tr.generation===generation)write(tr,tr.batch,tr.index);
        upload();
      }
      shade.draw(p,view,false);
      return;
    }
    reuse=!dirty&&!changed;
    generation++;dirty=false;revision=w.version;lx=p.x;ly=p.y;lz=p.z;
    clipped=!!planes;
    // At altitude the outer fade spans nearly 200 m. Reuse the pack
    // over a longer translation, keeping the frustum padded throughout.
    travel=clipped&&p.y>348?13:4;
    if(clipped){oldView.copy(view.frustum);oldEye.copy(view.eye);}
    for(const m of batches)m.count=0;
    shade.trees.length=0;
    const flight=Math.min(1,Math.max(0,(p.y-w.height(p.x,p.z))/300));
    radius=820+(extent-820)*flight;
    gather();
    upload();
    shade.draw(p,view,true);
  }
  return {step,damage,save,restore,bloom,nourish,scorch(x,y,z,r,force){damage(x,y,z,r,force,'fire');},
    get count(){return trees.length;},dispose(){
    if(w.canopyAt===canopyAt)delete w.canopyAt;
    sprays?.dispose();clusters?.dispose();shade.dispose();
    for(const m of batches){m.removeFromParent();m.geometry.dispose();m.material.dispose();m.dispose();}
  }};
}
