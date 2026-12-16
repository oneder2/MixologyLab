import * as THREE from 'three';
import type { Glassware } from '../registry/types';

// All folds share a brass pivot. The paper, ribs and gilt bands deform together.
export class FoldingFan extends THREE.Group {
  private age = 0;
  private until = 0;
  private readonly panels = 24;
  private readonly vertices: THREE.BufferAttribute;
  private readonly paper = new THREE.BufferGeometry();
  private readonly breeze = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5,.65),
    new THREE.ShaderMaterial({
      uniforms: { age: { value: 0 }, open: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float age, open;
        void main() {
          float x = 1.-vUv.x;
          float phase = age * 2. - x;
          float y = vUv.y - .33 - .23*x - .09*sin(9.*x-4.*age);
          float mist = exp(-y*y*14.)*(.52+.48*cos(phase*6.283));
          float falloff = smoothstep(0.,.2,x)*(1.-smoothstep(.6,1.,x));
          gl_FragColor = vec4(.83,.93,1.,mist*open*falloff*.20);
        }`
    })
  );
  private readonly rest = new THREE.Quaternion();
  private readonly inverse = new THREE.Quaternion();
  private spread = 0;
  private readonly ribs: THREE.InstancedMesh;
  private readonly bone = new THREE.Object3D();

  constructor() {
    super();
    const leafAxis = new THREE.Vector3(-.78,0,.626).normalize();
    const hinge = new THREE.Vector3(.626,-1.45,.78).normalize();
    const face = new THREE.Vector3().crossVectors(hinge,leafAxis);
    this.rest.setFromRotationMatrix(new THREE.Matrix4().makeBasis(hinge,leafAxis,face));
    this.visible = false;
    const paper = this.paper;
    const colors: number[] = [];
    const bands = [0xd69944,0x193e40,0xf4c977,0x276159,0xeab458,0x173d40,0xffcd78];
    const indices: number[] = [];
    for (let i = 0; i < this.panels; i++) {
      for (const band of bands) {
        const c = new THREE.Color(band).multiplyScalar(i % 2 ? .68 : 1);
        const n = colors.length / 3;
        for (let k = 0; k < 4; k++) colors.push(c.r,c.g,c.b);
        indices.push(n,n+1,n+2,n+2,n+1,n+3);
      }
    }
    this.vertices = new THREE.Float32BufferAttribute(new Float32Array(colors.length),3);
    paper.setAttribute('position',this.vertices);
    paper.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    paper.setIndex(indices);
    const leaf = new THREE.Mesh(paper,new THREE.MeshStandardMaterial({
      vertexColors:true,side:THREE.DoubleSide,roughness:.54,metalness:.12
    }));
    leaf.frustumCulled = false;
    this.ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(.028,1,.025),
      new THREE.MeshStandardMaterial({ color:0x93491f,roughness:.42 }),this.panels/2+1);
    this.ribs.frustumCulled = false;
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,.1,20),
      new THREE.MeshStandardMaterial({color:0xf6b458,metalness:.76,roughness:.24}));
    pivot.rotation.x = Math.PI/2;
    this.add(leaf,this.ribs,pivot,this.breeze);
    this.breeze.renderOrder = 7;
  }

  start() {
    if (!this.visible) this.age = 0;
    this.until = this.age + 1.32;
    this.visible = true;
  }

  step(dt: number, glass: Glassware, azimuth: number) {
    if (!this.visible) return;
    this.age += dt;
    const remaining = this.until - this.age;
    if (remaining <= 0) { this.visible = false; return; }
    const open = THREE.MathUtils.smoothstep(Math.min(this.age,remaining),0,.28);
    // The pin sits above the right lip. Sweep the leaf toward the centre
    // on the downstroke, easing back a little more slowly on recovery.
    const phase = ((this.age + .34) % .5) / .5;
    const stroke = phase < .42 ? THREE.MathUtils.smoothstep(phase,0,.42)
      : 1 - THREE.MathUtils.smoothstep(phase,.42,1);
    const reach = glass.rimRadius*.8 + .27 + (1-open)*.28 - stroke*.32;
    const depth = .44 - .16*stroke;
    const lift = 1.01 - .15*stroke;
    this.position.set(reach,glass.rimY+lift,depth).applyAxisAngle(THREE.Object3D.DEFAULT_UP,azimuth);
    // Local +Y runs from the pivot to the leaf, +Z is the face driving air.
    // Bank it towards the ice before applying the wrist pitch about the hinge.
    this.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,azimuth)
      .multiply(this.rest);
    this.rotateX(-.09 + .44*stroke);
    this.scale.setScalar(.72*THREE.MathUtils.smoothstep(Math.min(this.age,remaining),0,.14));

    this.breeze.material.uniforms.open.value = open;
    this.breeze.material.uniforms.age.value = this.age;
    this.inverse.copy(this.quaternion).invert();
    this.breeze.position.set(-reach, .05-lift, .21-depth).applyAxisAngle(THREE.Object3D.DEFAULT_UP,azimuth)
      .applyQuaternion(this.inverse).divideScalar(this.scale.x);
    this.breeze.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,azimuth)
      .premultiply(this.inverse);

    const spread = .07+open*.91;
    if (spread === this.spread) return;
    this.spread = spread;
    const radii = [.43,.46,.55,.567,1.1,1.125,1.24,1.28];
    let k = 0;
    for (let i=0;i<=this.panels;i++) {
      const angle = (2*i/this.panels-1)*spread;
      const x = Math.sin(angle), y = Math.cos(angle);
      if (!(i%2)) {
        const guard = i===0 || i===this.panels;
        const len = guard ? 1.29 : .62;
        this.bone.position.set(x*len/2,y*len/2,.018);
        this.bone.rotation.z = -angle;
        this.bone.scale.set(guard?1.6:1,len,1);
        this.bone.updateMatrix();
        this.ribs.setMatrixAt(i/2,this.bone.matrix);
      }
      if (i===this.panels) break;
      const next = angle+2*spread/this.panels;
      const z = (i%2 ? -1 : 1)*.026;
      for (let j=0;j<radii.length-1;j++) {
        for(let n=j;n<=j+1;n++) {
          const r=radii[n];
          this.vertices.setXYZ(k++,r*x,r*y,r*z);
          this.vertices.setXYZ(k++,r*Math.sin(next),r*Math.cos(next),-r*z);
        }
      }
    }
    this.ribs.instanceMatrix.needsUpdate = true;
    this.vertices.needsUpdate = true;
    this.paper.computeVertexNormals();
  }
}
