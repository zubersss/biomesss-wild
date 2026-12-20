import {attribute,varying,texture,cameraPosition,mix,smoothstep,sin,vec2,vec3} from 'three/tsl';
import {mesh,center,count} from './sunflower-model.js';
import {thinLeaves} from './leaf-light.js';

// Decode the compact Blender mesh once. Linear colours join the same
// daylight, shadows, fog and exposure as the rest of the meadow.
export function sunflowerMesh(T){
  const raw=Uint8Array.from(atob(mesh),s=>s.charCodeAt(0)),view=new DataView(raw.buffer);
  const p=new Float32Array(count*3),n=new Float32Array(p.length),c=new Float32Array(p.length);
  const ray=new Float32Array(count),col=new T.Color();
  const indices=new Uint16Array((raw.length-count*13)/2);
  for(let i=0;i<count;i++){
    const j=i*13;
    for(let k=0;k<3;k++){
      p[i*3+k]=view.getInt16(j+k*2,true)/8192;
      n[i*3+k]=view.getInt8(j+6+k)/127;
    }
    col.setRGB(raw[j+9]/255,raw[j+10]/255,raw[j+11]/255,T.SRGBColorSpace).toArray(c,i*3);
    ray[i]=raw[j+12];
  }
  for(let i=0;i<indices.length;i++)indices[i]=view.getUint16(count*13+2*i,true);
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(p,3));
  g.setAttribute('normal',new T.BufferAttribute(n,3));
  g.setAttribute('color',new T.BufferAttribute(c,3));
  g.setAttribute('rayWeight',new T.BufferAttribute(ray,1));
  g.setIndex(new T.BufferAttribute(indices,1));
  return g;
}

// Two asymmetric banks leave an opening along the path to the tower.
const sites=[
  [509.1,508.9,1.04,.43],[508.5,508.2,.85,.12],[509.5,507.6,1.23,-.22],
  [510.2,506.6,.93,.39],[508.4,506.8,1.14,.03],[507,505.4,.84,.26],
  [514.4,507.4,1.12,-.27],[515.1,507.8,.87,.05],[515.7,506.1,1.19,-.15],
  [516.9,506.6,.96,-.65],[514,505.6,.92,-.33],[515,504.3,1.1,.32]
];

export function sunflowers(T,scene,w,time,roots){
  const g=sunflowerMesh(T);
  const locations=new T.InstancedBufferAttribute(new Float32Array(4*sites.length),4);
  const poses=new T.InstancedBufferAttribute(new Float32Array(2*sites.length),2);
  g.setAttribute('sunflowerRoot',locations);g.setAttribute('sunflowerAxis',poses);
  const m=new T.MeshLambertNodeMaterial({side:T.DoubleSide});
  const root=attribute('sunflowerRoot','vec4'),angle=attribute('sunflowerAxis','vec2');
  const effect=texture(roots.map,root.xz.div(1024)).level(0);
  // Translucent rays catch the diffuse sky even with the sun behind
  // them. Use reflected light so the flowers darken at night.
  const ray=attribute('rayWeight','float');
  const cold=root.w.negate().mul(32).clamp(0,1);
  const pigment=attribute('color','vec3').mul(vec3(1.02,.976,.92));
  const rays=mix(pigment,pigment.mul(.76).add(vec3(.14,.077,.032)),ray);
  const ice=vec3(.44,.68,.83).mul(ray.mul(.39).add(.49));
  m.colorNode=varying(mix(rays,ice,cold.mul(.74)).mul(roots.weather.mul(-.13).add(1)));
  thinLeaves(T,m,ray.mul(cold.oneMinus()));
  // Released rays retract into the disk. Seeds, stem and leaves stay
  // attached under wind and come away with a strong gravity pull.
  const p=mix(attribute('position','vec3'),vec3(...center),ray.mul(effect.w.oneMinus()));
  const xz=vec2(p.x.mul(angle.x).add(p.z.mul(angle.y)),p.z.mul(angle.x).sub(p.x.mul(angle.y)));
  const wave=sin(root.x.mul(.26).add(root.z.mul(.146)).sub(time.mul(1.48))
    .add(sin(root.z.mul(.35).add(root.x.mul(.12)).sub(time.mul(.64)))));
  const offset=root.xz.sub(roots.wave.xy),range=offset.length();
  const age=time.sub(roots.wave.z).max(0);
  const pulse=smoothstep(0,2.85,range.sub(age.mul(8.6)).abs()).oneMinus()
    .mul(smoothstep(0,2.5,age).oneMinus()).mul(roots.wave.w);
  const lean=effect.xy.mul(255).sub(128).div(126).add(offset.div(range.max(1)).mul(pulse).mul(.38));
  const gust=wave.mul(.14).add(.17).mul(roots.weather.mul(.64).add(1));
  const lateral=xz.add(lean.add(vec2(gust,gust.mul(.47))).mul(p.y.mul(p.y)).mul(.38).mul(cold.mul(-.88).add(1)));
  const height=p.y.mul(lean.dot(lean).mul(.67).oneMinus().max(.2));
  const fade=smoothstep(38,65,root.xyz.sub(cameraPosition).length()).oneMinus()
    .mul(smoothstep(.57,1.62,root.xz.sub(cameraPosition.xz).length()));
  m.positionNode=root.xyz.add(vec3(lateral.x,height,lateral.y).mul(root.w.abs().mul(fade).mul(effect.z)));
  const model=new T.Mesh(g,m);
  model.name='Sunflowers · east and west banks';
  model.receiveShadow=true;
  scene.add(model);
  let revision=-1,snowVersion=-1;
  function step(p){
    if(w.version!==revision||roots.snowVersion!==snowVersion){
      revision=w.version;snowVersion=roots.snowVersion;
      let j=0;
      for(const [x,z,k,a] of sites){
        const y=w.height(x,z);
        if(y<.25||w.clearAt(x,z))continue;
        locations.setXYZW(j,x,y,z,roots.frozenAt(x,z)?-k:k);poses.setXY(j++,Math.cos(a),Math.sin(a));
      }
      g.instanceCount=j;
      locations.needsUpdate=poses.needsUpdate=true;
      g.boundingSphere=new T.Sphere(new T.Vector3(512,w.height(512,507),507),30);
    }
    const d=g.boundingSphere.center;
    model.visible=(p.x-d.x)**2+(p.y-d.y)**2+(p.z-d.z)**2<90*90;
  }
  return {step,dispose(){scene.remove(model);g.dispose();m.dispose();}};
}
