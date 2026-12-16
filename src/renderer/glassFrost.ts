import * as THREE from 'three';
import type { Glassware, GlassPattern } from '../registry/types';

// Three renders transmissive glass before all transparent objects. Keep the
// refractive body, but composite the exterior on either side of the drink.
export function addGlassFinish(glass: THREE.Mesh, spec: Glassware, environment: THREE.Texture, frost: { value: number }) {
  const profile = glass.geometry as THREE.LatheGeometry;
  const { points, segments } = profile.parameters;
  const rim = points.findIndex(p => p.y >= spec.rimY - .0001);
  const first = points.findIndex(p => p.y >= spec.liquidBottomY - .1);
  const shell = new THREE.LatheGeometry(points.slice(first, rim+1), segments);
  const cut = { value: 0 };
  const map = { value: null as THREE.Texture | null };
  const { width, height } = environment.image;
  const vertexShader = `
    varying vec3 vPoint, vEye, vN, vT;
    varying float vAngle;
    void main() {
      vAngle = uv.x;
      vPoint = position;
      vN = normalMatrix * normal;
      vT = normalMatrix * normalize(vec3(position.z,0.,-position.x));
      vec4 mv = modelViewMatrix * vec4(position,1.);
      vEye = -mv.xyz;
      gl_Position = projectionMatrix * mv;
    }
  `;
  const fragmentShader = `
    varying vec3 vPoint, vEye, vN, vT;
    varying float vAngle;
    uniform vec2 bowl;
    uniform float frost, cut, rear;
    uniform sampler2D relief, room;
    void main() {
      float h = (vPoint.y-bowl.x)/bowl.y;
      float body = smoothstep(-.04,.06,h)*(1.-smoothstep(.87,.996,h));
      vec3 n = normalize(vN);
      vec3 eye = normalize(vEye);
      float grazing = 1.-clamp(abs(dot(n,eye)),0.,1.);
      vec3 t = normalize(vT);
      vec3 b = normalize(cross(n,t));
      vec2 slope = vec2(0.);
      if (cut > 0.) {
        slope = texture2D(relief, vec2(vAngle,h)).xy*2.-1.;
        n = normalize(n + body*cut*(t*slope.x + b*slope.y));
      }

      // Use object coordinates so the ice crystals stay fixed on the bowl
      // through camera moves. The back wall shows through transparent drinks.
      float fog = 0.;
      if (frost > .001) {
        vec3 p = vPoint;
        float drift = sin(p.x*9.+p.y*3.)*cos(p.z*7.-p.y*4.);
        vec3 cell = fract(floor(p*135.) * vec3(.1031,.11369,.13787));
        cell += dot(cell, cell.yzx + 19.19);
        float grain = fract((cell.x+cell.y)*cell.z);
        float front = .22 + frost*.58 + .055*drift + .065*(grain-.5);
        // Short optical path through the front of the bowl, longer at its edges.
        float veil = mix(.074,.185,smoothstep(.18,.88,grazing));
        fog = frost * body * (1.-smoothstep(front-.24,front+.14,h))
          * veil * (.72+.42*grain) * (1.-.48*rear);
      }
      // Use the same prefiltered bar lighting as the underlying crystal.
      // A face away from the lights should transmit the colour of the drink.
      vec3 ray = inverseTransformDirection(reflect(-eye,n),viewMatrix);
      vec3 reflected = textureCubeUV(room,ray,.105+.21*fog).rgb;
      float energy = dot(reflected,vec3(.2126,.7152,.0722));
      float fresnel = .04+.96*pow(grazing,5.);
      float weight = (.36+.64*grazing)*(1.-.65*rear);
      float specular = min(.6,energy*(.09+fresnel)*weight);
      // Soft bounce from the bar below the tapered bowl.
      float bevel = length(slope)*cut*body;
      specular += (.02+.09*bevel+.11*grazing*grazing)*(1.-rear*.5);
      vec3 tint = mix(vec3(1.,.965,.9),reflected/max(.001,energy),.28);
      float shade = weight*(.015+.085*grazing+.39*bevel);
      float alpha = specular + (1.-specular)*(fog+shade*(1.-fog));
      vec3 color = tint*specular + vec3(.76,.84,.88)*fog*(1.-specular);
      gl_FragColor = vec4(color/max(alpha,.001),alpha);
    }
  `;
  for (const rear of [true,false]) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        frost, cut, room:{value:environment}, relief: map, rear:{value:rear ? 1 : 0},
        bowl:{value:new THREE.Vector2(spec.liquidBottomY,spec.rimY-spec.liquidBottomY)}
      },
      defines: {
        ENVMAP_TYPE_CUBE_UV: 1,
        CUBEUV_TEXEL_WIDTH: 1/width,
        CUBEUV_TEXEL_HEIGHT: 1/height,
        CUBEUV_MAX_MIP: Math.log2(height/4).toFixed(1)
      },
      vertexShader, fragmentShader: '#include <common>\n#include <cube_uv_reflection_fragment>\n' + fragmentShader,
      transparent:true, depthWrite:false, side:rear ? THREE.BackSide : THREE.FrontSide
    });
    const wall = new THREE.Mesh(shell,material);
    wall.renderOrder = rear ? 1 : 6;
    glass.add(wall);
  }
  return (pattern: GlassPattern, normalMap?: THREE.Texture) => {
    map.value = normalMap ?? null;
    cut.value = pattern === 'smooth' ? 0 : pattern === 'diamond-cut' ? .68 : .62;
    // Copy only the outer meridian, omitting the return path down the inside.
    const dst = shell.attributes.position;
    const src = profile.attributes.position;
    const rows = rim-first+1;
    for (let i=0; i<=segments; i++) {
      for (let j=0; j<rows; j++) {
        const k = i*points.length+first+j;
        dst.setXYZ(i*rows+j,src.getX(k),src.getY(k),src.getZ(k));
      }
    }
    dst.needsUpdate = true;
    shell.computeVertexNormals();
  };
}
