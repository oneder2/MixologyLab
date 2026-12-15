import type { MeshPhysicalMaterial } from 'three';
import type { Glassware } from '../registry/types';

// Keep the cut normal map. Condensation changes scattering only on the bowl,
// growing up from the chilled base without frosting the rim or the stem.
export function attachFrost(material: MeshPhysicalMaterial, glass: Glassware, level: { value: number }) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uFrost = level;
    shader.uniforms.uBowl = { value: [glass.liquidBottomY, glass.rimY - glass.liquidBottomY] };
    shader.vertexShader = 'varying vec3 vGlassPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvGlassPoint = position;'
    );
    shader.fragmentShader = `
      varying vec3 vGlassPoint;
      uniform float uFrost;
      uniform vec2 uBowl;
    ` + shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      float frost = 0.;
      if (uFrost > .001) {
        float h = (vGlassPoint.y-uBowl.x)/uBowl.y;
        vec3 p = vGlassPoint;
        float fog = sin(p.x*9. + p.y*3.)*cos(p.z*7. - p.y*4.);
        vec3 cell = fract(floor(p*135.) * vec3(.1031,.11369,.13787));
        cell += dot(cell, cell.yzx + 19.19);
        float grain = fract((cell.x+cell.y)*cell.z);
        float front = .22 + uFrost*.58 + .055*fog + .065*(grain-.5);
        frost = uFrost * smoothstep(-.045,.065,h)
          * (1.-smoothstep(front-.24,front+.14,h)) * (.72+.28*grain);
        roughnessFactor = mix(roughnessFactor, .56, frost);
      }
    `).replace('#include <opaque_fragment>', `
      outgoingLight = mix(outgoingLight, vec3(.64,.81,.94), frost*.43);
      diffuseColor.a = mix(diffuseColor.a,.65,frost);
      #include <opaque_fragment>
    `);
  };
}
