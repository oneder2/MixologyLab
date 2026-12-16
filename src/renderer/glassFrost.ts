import * as THREE from 'three';
import type { Glassware } from '../registry/types';

// Only condensation belongs in the transparent passes on either side of the
// drink. The physical glass already supplies the reflections and refraction.
export function createGlassFrost(profile: THREE.LatheGeometry, spec: Glassware, frost: THREE.IUniform<number>) {
  const { points, segments } = profile.parameters;
  const first = points.findIndex(p => p.y >= spec.liquidBottomY - .1);
  const rim = points.findIndex(p => p.y >= spec.rimY - .0001);
  // Share the live cut surface, filtering the lathe indices to the exterior
  // of the bowl. No second copy of the vertices or normal recomputation.
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', profile.attributes.position);
  shell.setAttribute('normal', profile.attributes.normal);
  const indices: number[] = [];
  const stride = (points.length - 1) * 6;
  const source = profile.index!.array;
  for (let i = 0; i < segments; i++) {
    const offset = i * stride;
    for (let j = first * 6; j < rim * 6; j++) indices.push(source[offset + j]);
  }
  shell.setIndex(indices);

  const vertexShader = `
    varying vec3 vPoint, vEye, vN;
    void main() {
      vPoint = position;
      vN = normalMatrix * normal;
      vec4 mv = modelViewMatrix * vec4(position,1.);
      vEye = -mv.xyz;
      gl_Position = projectionMatrix * mv;
    }
  `;
  const fragmentShader = `
    varying vec3 vPoint, vEye, vN;
    uniform vec2 bowl;
    uniform float frost, rear;
    void main() {
      float h = (vPoint.y-bowl.x)/bowl.y;
      float body = smoothstep(-.04,.06,h)*(1.-smoothstep(.87,.996,h));
      float grazing = 1.-clamp(abs(dot(normalize(vN),normalize(vEye))),0.,1.);
      vec3 p = vPoint;
      float drift = sin(p.x*9.+p.y*3.)*cos(p.z*7.-p.y*4.);
      vec3 cell = fract(floor(p*135.) * vec3(.1031,.11369,.13787));
      cell += dot(cell, cell.yzx + 19.19);
      float grain = fract((cell.x+cell.y)*cell.z);
      float front = .22 + frost*.58 + .055*drift + .065*(grain-.5);
      // Short optical path through the front of the bowl, longer at its edges.
      float veil = mix(.074,.185,smoothstep(.18,.88,grazing));
      float fog = frost * body * (1.-smoothstep(front-.24,front+.14,h))
        * veil * (.72+.42*grain) * (1.-.48*rear);
      gl_FragColor = vec4(.76,.84,.88,fog);
    }
  `;
  const walls = new THREE.Group();
  const bowl = new THREE.Vector2(spec.liquidBottomY, spec.rimY - spec.liquidBottomY);
  for (const rear of [true, false]) {
    const material = new THREE.ShaderMaterial({
      uniforms: { frost, rear: { value: rear ? 1 : 0 }, bowl: { value: bowl } },
      vertexShader, fragmentShader,
      transparent: true, depthWrite: false, side: rear ? THREE.BackSide : THREE.FrontSide
    });
    const wall = new THREE.Mesh(shell, material);
    wall.renderOrder = rear ? 1 : 6;
    walls.add(wall);
  }
  return walls;
}
