import * as THREE from 'three';
import type { Glassware, GlassPattern } from '../registry/types';

// Three renders transmissive glass before all transparent objects. Keep the
// refractive body, but composite the exterior on either side of the drink.
export function addGlassFinish(glass: THREE.Mesh, spec: Glassware, frost: { value: number }) {
  const profile = glass.geometry as THREE.LatheGeometry;
  const { points, segments } = profile.parameters;
  const rim = points.findIndex(p => p.y >= spec.rimY - .0001);
  const first = points.findIndex(p => p.y >= spec.liquidBottomY - .1);
  const shell = new THREE.LatheGeometry(points.slice(first, rim+1), segments);
  const cut = { value: 0 };
  const map = { value: null as THREE.Texture | null };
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
    uniform sampler2D relief;
    void main() {
      float h = (vPoint.y-bowl.x)/bowl.y;
      float body = smoothstep(-.04,.06,h)*(1.-smoothstep(.87,.996,h));
      vec3 n = normalize(vN);
      vec3 eye = normalize(vEye);
      float edge = pow(1.-abs(dot(n,eye)),3.);
      vec3 t = normalize(vT);
      vec3 b = normalize(cross(n,t));
      vec2 slope = vec2(0.);
      if (cut > 0.) {
        slope = texture2D(relief, vec2(vAngle,1.-h)).xy*2.-1.;
        n = normalize(n + body*cut*(t*slope.x + b*slope.y));
      }

      // Reflections of the vertical warm and cool bar lights, in world space.
      vec3 ray = inverseTransformDirection(reflect(-eye,n),viewMatrix);
      vec2 az = ray.xz / max(.01,length(ray.xz));
      float key = max(0.,dot(az,vec2(-.8,.6)));
      float rim = max(0.,dot(az,vec2(.96,.28)));
      float soft = pow(key,12.)*.14 + pow(rim,15.)*.11;
      float strip = pow(key,155.)*.47 + pow(rim,210.)*.42;
      float facet = length(slope)*cut*body;
      float shine = (.035 + .42*edge + soft + strip + .17*facet)
        * (1.-.62*rear);
      vec3 tint = mix(vec3(1.,.9,.72),vec3(.72,.9,1.),smoothstep(-.3,.4,az.x));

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
        fog = frost * body * (1.-smoothstep(front-.24,front+.14,h))
          * (.30+.18*grain) * (1.-.26*rear);
      }
      shine *= 1.-fog*.68;
      float alpha = shine + fog*(1.-shine);
      vec3 color = tint*shine + vec3(.78,.89,.97)*fog*(1.-shine);
      gl_FragColor = vec4(color/max(alpha,.001),alpha);
    }
  `;
  for (const rear of [true,false]) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        frost, cut, relief: map, rear:{value:rear ? 1 : 0},
        bowl:{value:new THREE.Vector2(spec.liquidBottomY,spec.rimY-spec.liquidBottomY)}
      },
      vertexShader, fragmentShader: '#include <common>\n' + fragmentShader,
      transparent:true, depthWrite:false, side:rear ? THREE.BackSide : THREE.FrontSide
    });
    const wall = new THREE.Mesh(shell,material);
    wall.renderOrder = rear ? 1 : 6;
    glass.add(wall);
  }
  return (pattern: GlassPattern, normalMap?: THREE.Texture) => {
    map.value = normalMap ?? null;
    cut.value = pattern === 'smooth' ? 0 : pattern === 'diamond-cut' ? .82 : .96;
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
