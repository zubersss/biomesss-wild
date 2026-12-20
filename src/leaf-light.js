import {diffuseColor,normalView,positionViewDirection,vec3,varying} from 'three/tsl'

// The directional light arrives here with its shadow already applied.
// Thin tissue scatters more of a grazing ray toward the eye. Keep the
// pigment in the calculation, so a backlit poppy is still red at dusk.
// No emissive term, new shadow sampling, or extra passes are needed.
export function thinLeaves(T,material,thin,transmission=null){
  const tissue=varying(thin);
  const pigment=transmission||vec3(.143,.116,.068)
  class LeafLight extends T.PhongLightingModel{
    direct(input,builder){
      super.direct(input,builder);
      if(!input.lightNode?.light?.isDirectionalLight)return;
      const {lightDirection,lightColor,reflectedLight}=input;
      const back=positionViewDirection.dot(lightDirection).negate().clamp();
      const edge=normalView.dot(lightDirection).clamp().oneMinus();
      const scatter=back.mul(back).mul(.84).add(.16).mul(edge).mul(tissue);
      reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb)
        .mul(pigment).mul(scatter));
    }
  }
  material.setupLightingModel=()=>new LeafLight(false);
}
