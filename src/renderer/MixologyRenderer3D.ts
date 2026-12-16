import { GarnishDrag, positionGarnish, type Mount } from './garnishPlacement';
import { movable, unpackPlacement } from '../engine/garnishLayout';
import type { ServingView } from '../registry/types';
import { FoldingFan } from './FoldingFan';
import { DEFAULT_GLASS_PATTERN } from '../registry/types';
import { createGlassFrost } from './glassFrost';
import { pourPath, strainPose } from './pourPath';
import { OrbitFraming, studioDistance } from './OrbitFraming';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildFluidColumn, deliveredFraction, FLUID_BINS, mixOpticalFluid, type FluidBin, type FluidTransitionMeta } from './fluidColumn';
import { opticalProfile, interfaceMotion } from './fluidOptics';
import { liquidHeight, displacedVolume, submergedFraction } from './liquidHeight';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { EngineSnapshot, GarnishKind, GlassPattern, Glassware, Ingredient, Pour, VesselMode } from '../registry/types';
import { MixologyRegistry } from '../registry/MixologyRegistry';

interface ActivePour {
  mesh: THREE.Mesh;
  color: THREE.Color;
  sparkle: boolean;
  target: VesselMode;
  age: number;
  duration: number;
  ml: number;
  strain?: boolean;
  impulsedIce: boolean;
  rippled: boolean;
}

interface Ripple {
  mesh: THREE.Mesh;
  age: number;
  life: number;
}

interface BubbleParticle {
  angle: number;
  radius: number;
  yOffset: number;
  speed: number;
}

interface IceBody {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  angVel: THREE.Vector3;
  radius: number;
  halfHeight: number;
  density: number;
  uprightLock: boolean;
  delay: number;
  elapsed: number;
  landed: boolean;
  entered: boolean;
}

interface GarnishAnimNode extends Mount {
  group: THREE.Group;
  targetScale: number;
  progress: number;
  removing: boolean;
}

const DRINK_RIG_SCALE = 0.54;

const POUR_RINGS = 28;
const POUR_RADIAL = 12;

function createReusablePourGeometry(): THREE.BufferGeometry {
  const vertCount = (POUR_RINGS + 1) * (POUR_RADIAL + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < POUR_RINGS; i++) {
    for (let j = 0; j < POUR_RADIAL; j++) {
      const a = i * (POUR_RADIAL + 1) + j;
      const b = (i + 1) * (POUR_RADIAL + 1) + j;
      const c = (i + 1) * (POUR_RADIAL + 1) + (j + 1);
      const d = i * (POUR_RADIAL + 1) + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

const _pourP = new THREE.Vector3();
const _pourPrev = new THREE.Vector3();
const _pourNext = new THREE.Vector3();
const _pourTan = new THREE.Vector3();
const _pourSide = new THREE.Vector3();
const _pourBinorm = new THREE.Vector3();
const _pourUp = new THREE.Vector3(0, 0, 1);

function updateReusablePourGeometry(
  geo: THREE.BufferGeometry,
  curve: THREE.Curve<THREE.Vector3>,
  tailT: number,
  headT: number,
  radius: number,
  age: number
): void {
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute;
  const posArr = posAttr.array as Float32Array;
  const normArr = normAttr.array as Float32Array;

  let vIdx = 0;
  for (let i = 0; i <= POUR_RINGS; i++) {
    const frac = i / POUR_RINGS;
    const u = tailT + (headT - tailT) * frac;
    curve.getPoint(u, _pourP);
    curve.getPoint(Math.max(0, u - 0.02), _pourPrev);
    curve.getPoint(Math.min(1, u + 0.02), _pourNext);
    _pourTan.subVectors(_pourNext, _pourPrev);
    if (_pourTan.lengthSq() < 1e-6) _pourTan.set(0, -1, 0);
    else _pourTan.normalize();

    _pourSide.crossVectors(_pourTan, _pourUp);
    if (_pourSide.lengthSq() < 1e-4) _pourSide.set(1, 0, 0);
    else _pourSide.normalize();
    _pourBinorm.crossVectors(_pourTan, _pourSide).normalize();

    // Faster falling sections narrow. Small moving necks and a rounded leading
    // drop break the uniform silhouette without a texture or particle emitter.
    const speed = Math.sqrt(1+7*u*u);
    const pulse = 1+.095*Math.sin(21*u-32*age)+.036*Math.cos(47*u-58*age);
    const tip = headT<1 ? 1+.52*Math.exp(-((frac-.95)**2)*300) : 1;
    const taper = (tailT>0 ? Math.min(1,frac*14) : 1)*(headT<1 ? Math.min(1,(1-frac)*24) : 1);
    const r = radius*1.18*pulse*tip*taper/Math.sqrt(speed);
    for (let j = 0; j <= POUR_RADIAL; j++) {
      const ang = (j / POUR_RADIAL) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const nx = _pourSide.x * ca + _pourBinorm.x * sa;
      const ny = _pourSide.y * ca + _pourBinorm.y * sa;
      const nz = _pourSide.z * ca + _pourBinorm.z * sa;
      posArr[vIdx] = _pourP.x + nx * r;
      posArr[vIdx + 1] = _pourP.y + ny * r;
      posArr[vIdx + 2] = _pourP.z + nz * r;
      normArr[vIdx] = nx;
      normArr[vIdx + 1] = ny;
      normArr[vIdx + 2] = nz;
      vIdx += 3;
    }
  }
  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  geo.computeBoundingSphere();
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((mat) => mat.dispose());
      } else {
        obj.material?.dispose();
      }
    }
  });
}

function createSpeakeasyReflectionScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x06070c);

  const addPanel = (
    w: number,
    h: number,
    colorHex: number,
    intensity: number,
    pos: [number, number, number],
    rot: [number, number, number]
  ) => {
    const c = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })
    );
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    envScene.add(mesh);
  };

  // Warm golden vertical key strips + cool sapphire rim + overhead bar ceiling glow
  addPanel(2.6, 10, 0xffc870, 5.2, [6.5, 2.5, 4.5], [0, -Math.PI * 0.65, 0]);
  addPanel(2.0, 9.0, 0xffa03b, 4.6, [-6.0, 2.2, -3.5], [0, Math.PI * 0.35, 0]);
  addPanel(2.2, 7.8, 0x38bdf8, 3.4, [-6.8, 3.8, 3.2], [0, Math.PI * 0.62, 0]);
  addPanel(7.5, 3.6, 0xffe6ba, 3.8, [0, 8.2, 0.5], [Math.PI / 2, 0, 0]);

  const bulbPositions: [number, number, number][] = [
    [-3.2, 5.5, -4.5],
    [0, 6.0, -4.8],
    [3.2, 5.5, -4.5],
    [4.5, 4.2, 5.2],
    [-4.2, 4.5, 5.0]
  ];
  bulbPositions.forEach(([x, y, z]) => {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff4d2).multiplyScalar(9.5) })
    );
    bulb.position.set(x, y, z);
    envScene.add(bulb);
  });

  return envScene;
}

function createRadialTexture(innerColor: string, midColor: string, outerColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.5, midColor);
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function createGlassPatternTextures(pattern: GlassPattern): {
  normalMap?: THREE.CanvasTexture;
} {
  if (pattern === 'smooth') return {};

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let h = 0;
      if (pattern === 'vertical-ribs') {
        const flute = Math.abs(Math.cos(u * Math.PI * 28));
        const bodyMask = Math.min(1, Math.sin(Math.min(0.96, Math.max(0.04, v)) * Math.PI) * 1.8);
        h = Math.pow(flute, 0.68) * bodyMask;
      } else if (pattern === 'diamond-cut') {
        const diagA = Math.abs(((u * 14 + v * 9) % 1) - 0.5) * 2;
        const diagB = Math.abs(((u * 14 - v * 9 + 14) % 1) - 0.5) * 2;
        const pyramid = 1.0 - Math.max(diagA, diagB);
        const crossGroove = Math.min(diagA, diagB) < 0.08 ? -0.35 : 0;
        const girdle = Math.abs(v - 0.72) < 0.03 ? 0.85 : 1.0;
        const lipFade = v > 0.86 ? Math.max(0, 1 - (v - 0.86) / 0.1) : 1.0;
        h = (pyramid * 1.15 + crossGroove) * girdle * lipFade;
      } else if (pattern === 'hammered') {
        const cols = 14;
        const rows = 10;
        const row = Math.floor(v * rows);
        const stagger = (row % 2) * 0.5;
        const fx = ((u * cols + stagger) % 1) - 0.5;
        const fy = ((v * rows) % 1) - 0.5;
        const dist = Math.sqrt(fx * fx + fy * fy) * 1.95;
        h = Math.max(0, 1 - dist * dist);
      }
      height[y * size + x] = h;
    }
  }

  const normalImg = ctx.createImageData(size, size);
  const strength = pattern === 'diamond-cut' ? 5.4 : pattern === 'vertical-ribs' ? 4.6 : 3.8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = height[y * size + ((x - 1 + size) % size)];
      const r = height[y * size + ((x + 1) % size)];
      const u = height[((y - 1 + size) % size) * size + x];
      const d = height[((y + 1) % size) * size + x];
      const nx = (l - r) * strength;
      const ny = (u - d) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * size + x) * 4;
      normalImg.data[idx] = Math.floor((nx * invLen * 0.5 + 0.5) * 255);
      normalImg.data[idx + 1] = Math.floor((ny * invLen * 0.5 + 0.5) * 255);
      normalImg.data[idx + 2] = Math.floor((nz * invLen * 0.5 + 0.5) * 255);
      normalImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(normalImg, 0, 0);
  const normalMap = new THREE.CanvasTexture(canvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(2, 1.25);
  return { normalMap };
}

interface FluidAnimState {
  kind: FluidTransitionMeta['kind'];
  age: number;
  delay: number;
  duration: number;
  injectFluid?: FluidBin;
  settleBin: number;
  newCount: number;
  blendedTarget: THREE.Color;
  fillRatio: number;
}

function writePremultipliedFluidBins(bins: readonly FluidBin[], targetData: Uint8Array): void {
  if (!bins.length) {
    targetData.fill(0);
    return;
  }
  for (let i = 0; i < FLUID_BINS; i++) {
    const b = bins[Math.min(i, bins.length - 1)];
    const idx = i * 8;
    const alpha = Math.min(1, Math.max(0.05, b.a));
    targetData[idx] = Math.round(Math.min(1, Math.max(0, b.r * alpha)) * 255);
    targetData[idx + 1] = Math.round(Math.min(1, Math.max(0, b.g * alpha)) * 255);
    targetData[idx + 2] = Math.round(Math.min(1, Math.max(0, b.b * alpha)) * 255);
    targetData[idx + 3] = Math.round(alpha * 255);
    // Second texel stores local mobility and scattering. Updated only on edits.
    const motion = interfaceMotion(bins, i);
    targetData[idx + 4] = Math.round(motion.travel * 255);
    targetData[idx + 5] = Math.round(motion.cloud * 255);
  }
}

function computeOpticalBlendColor(items: readonly (Pour & { ing: Ingredient })[], totalVol: number, shaken: boolean): THREE.Color {
  if (!items.length || totalVol <= 0) return new THREE.Color(0xffbe3b);
  let r = 0;
  let g = 0;
  let b = 0;
  let weightedSat = 0;
  const hsl = { h: 0, s: 0, l: 0 };

  items.forEach((item) => {
    const c = new THREE.Color(item.ing.color);
    c.getHSL(hsl);
    const chromaWeight = (item.ml / totalVol) * (0.55 + item.ing.opacity * 0.75);
    r += c.r * chromaWeight;
    g += c.g * chromaWeight;
    b += c.b * chromaWeight;
    weightedSat += hsl.s * (item.ml / totalVol);
  });

  const weightSum = items.reduce((acc, item) => acc + (item.ml / totalVol) * (0.55 + item.ing.opacity * 0.75), 0) || 1;
  const blended = new THREE.Color(r / weightSum, g / weightSum, b / weightSum);
  blended.getHSL(hsl);
  const preservedSat = Math.min(0.95, Math.max(hsl.s, weightedSat * 0.84));
  const targetL = Math.min(0.76, Math.max(0.18, hsl.l * 1.06 + (shaken ? 0.05 : 0)));
  blended.setHSL(hsl.h, preservedSat, targetL);
  if (shaken) {
    blended.lerp(new THREE.Color(0xfff9ee), 0.11);
  }
  return blended;
}

export class MixologyRenderer3D {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;

  private readonly envGroup = new THREE.Group();
  private barFrame?: THREE.WebGLRenderTarget;
  private readonly barView = new THREE.Matrix4();
  private readonly barProjection = new THREE.Matrix4();
  private barStillFrames = 0;
  private barReady = false;
  private readonly fallbackCounterGroup = new THREE.Group();
  private readonly fallbackBackbarGroup = new THREE.Group();
  private readonly stageRig = new THREE.Group();
  private readonly cocktailGroup = new THREE.Group();
  private readonly shakerGroup = new THREE.Group();
  private readonly fanGroup = new FoldingFan();
  private readonly jiggerGroup = new THREE.Group();
  private readonly barspoonGroup = new THREE.Group();
  private readonly effects = new THREE.Group();

  private activeGlassSpec: Glassware;
  private activeGlassPattern: GlassPattern = DEFAULT_GLASS_PATTERN;
  private readonly frost = { value: 0 };
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  private glassMesh?: THREE.Mesh;
  private frostWalls?: THREE.Group;

  private setFrost(level: number): void {
    this.frost.value = level;
    if (this.frostWalls) this.frostWalls.visible = level > .001;
  }
  private crystalBaseMesh?: THREE.Mesh;
  private causticDisc?: THREE.Mesh;
  private liquidMesh?: THREE.Mesh;
  private liquidSurfaceMesh?: THREE.Mesh;
  private foamMesh?: THREE.Mesh;
  private iceGroup = new THREE.Group();
  private garnishGroup = new THREE.Group();
  private bubbleSystem?: THREE.Points;
  private revealSparkles?: THREE.Points;
  private revealLight?: THREE.SpotLight;
  private liquidBacklight?: THREE.PointLight;
  private shakerLiquidMesh?: THREE.Mesh;
  private shakerLevel = .08;
  private shakerMl = 0;
  private readonly stopper = new THREE.Group();
  private shakeWeight = 0;
  private shakerCapMesh?: THREE.Mesh;

  private readonly bubbleData: BubbleParticle[] = [];
  private readonly revealParticleData: { angle: number; radius: number; y: number; speed: number }[] = [];
  private readonly patternTextures = new Map<GlassPattern, { normalMap?: THREE.CanvasTexture }>();
  private readonly garnishNodes = new Map<GarnishKind, GarnishAnimNode>();

  private readonly fluidStartData = new Uint8Array(FLUID_BINS * 8);
  private readonly fluidStartTex: THREE.DataTexture;
  private readonly fluidProfileData = new Uint8Array(FLUID_BINS * 8);
  private readonly fluidProfileTex: THREE.DataTexture;
  private currentFluidBins: FluidBin[] = [];
  private startFluidBins: FluidBin[] = [];
  private targetFluidBins: FluidBin[] = [];
  private lastActionsSignature = '';
  private lastActionsCount = 0;
  private lastTotalVol = 0;
  private fluidAnim?: FluidAnimState;
  private readonly startTopColor = new THREE.Color(0xffbe3b);
  private readonly targetTopColor = new THREE.Color(0xffbe3b);
  private readonly startBottomColor = new THREE.Color(0xffbe3b);
  private readonly targetBottomColor = new THREE.Color(0xffbe3b);
  private readonly scratchTopColor = new THREE.Color();
  private readonly scratchBottomColor = new THREE.Color();
  private readonly scratchWhite = new THREE.Color(0xffffff);
  private readonly scratchWarmGold = new THREE.Color(0xffd27d);

  private readonly iceUniforms: {
    uLiquidTint: { value: THREE.Color };
    uHasLiquid: { value: number };
    uSurfaceY: { value: number };
    uTemper: { value: number };
    uTime: { value: number };
  };

  private readonly liquidUniforms: {
    uFluidStart: { value: THREE.DataTexture };
    uFluidProfile: { value: THREE.DataTexture };
    uFluidProgress: { value: number };
    uFluidMode: { value: number };
    uInjectPremul: { value: THREE.Vector4 };
    uSettleNorm: { value: number };
    uNewFrac: { value: number };
    uBlendedColor: { value: THREE.Color };
    uBlendedAlpha: { value: number };
    uMixFactor: { value: number };
    uSwirlEnergy: { value: number };
    uPropagation: { value: number };
    uAeration: { value: number };
    uSloshX: { value: number };
    uTime: { value: number };
    uFillRatio: { value: number };
    uBottomRadius: { value: number };
    uTopRadius: { value: number };
    uMaxHeight: { value: number };
  };

  private sharedPreview = false;
  private drinkVisible = false;
  private closeUpZoom = false;
  private readonly framing: OrbitFraming;
  private readonly motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  private wideDistance?: number;
  private studioRadius?: number;
  private liftAge = 1;
  private lastDragTime = 0;
  private readonly pointers = new Set<number>();
  private vesselMode: VesselMode = 'glass';
  private glassTargetX = 0;
  private glassCurrentX = 5.5;
  private glassVelocityX = 0;
  private shakerTargetX = 6.2;
  private shakerCurrentX = 6.2;

  // Physical glass drag-spin state
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private draggingGlass = false;
  private editingGarnishes = false;
  private garnishDrag?: GarnishDrag;
  private layout: EngineSnapshot['garnishLayout'] = new Map();
  private servingView?: ServingView;
  onGarnishMove?: (kind: GarnishKind, placement: number) => void;
  private lastDragClientX = 0;
  private glassSpinVel = 0;
  private glassSpinClinkCooldown = 0;

  private targetFillRatio = 0;
  private currentFillRatio = 0;
  private targetMixFactor = 0;
  private currentMixFactor = 0;
  private swirlEnergy = 0;
  private targetFoamLevel = 0;
  private currentFoamLevel = 0;
  private hasSparkle = false;
  private activeIceType = 'cubes';
  private iceTempered = 0;
  private activeGarnishes: ReadonlySet<GarnishKind> = new Set();

  private iceBodies: IceBody[] = [];
  private immersion = 0;
  private chips?: THREE.InstancedMesh;
  private iceWave?: { x: number; z: number; age: number; strength: number };
  private activePours: ActivePour[] = [];
  private ripples: Ripple[] = [];

  private jiggerAnim?: { age: number; duration: number; color: string; sparkle: boolean; target: VesselMode };
  private shakerPourBackAnim?: { age: number; duration: number; color: string; ml: number; pouredStream: boolean };
  private shakingActive = false;
  private shakeIntensity = 1;
  private revealMode = false;
  private onEnvLoadedCallback?: () => void;
  onPourContact?: (sparkle: boolean, ml: number) => void;
  onPourEnd?: () => void;
  private onIceLandCallback?: (iceType: string, hasLiquid: boolean) => void;
  private lastIceSoundTime = 0;

  private lastTime = 0;
  private elapsed = 0;
  private rafId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;

  constructor(private readonly mount: HTMLElement, private readonly registry: MixologyRegistry) {
    this.activeGlassSpec = this.registry.getGlassware('rocks');

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    mount.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.framing = new OrbitFraming(this.camera.position, this.controls.target);
    this.controls.enableDamping = !this.motionPreference.matches;
    this.controls.addEventListener('start', () => this.framing.takeControl());
    this.controls.addEventListener('change', () => this.updateCameraViewOffset());
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 3.8;
    this.controls.maxDistance = 12.8;
    this.controls.minPolarAngle = Math.PI * 0.22;
    this.controls.maxPolarAngle = Math.PI * 0.54;
    this.controls.minAzimuthAngle = -Math.PI * 0.4;
    this.controls.maxAzimuthAngle = Math.PI * 0.4;
    this.controls.autoRotateSpeed = 0.85;

    this.fluidStartTex = new THREE.DataTexture(this.fluidStartData, 2, FLUID_BINS, THREE.RGBAFormat);
    this.fluidStartTex.minFilter = THREE.LinearFilter;
    this.fluidStartTex.magFilter = THREE.LinearFilter;
    this.fluidStartTex.wrapS = THREE.ClampToEdgeWrapping;
    this.fluidStartTex.wrapT = THREE.ClampToEdgeWrapping;
    this.fluidStartTex.needsUpdate = true;

    this.fluidProfileTex = new THREE.DataTexture(this.fluidProfileData, 2, FLUID_BINS, THREE.RGBAFormat);
    this.fluidProfileTex.minFilter = THREE.LinearFilter;
    this.fluidProfileTex.magFilter = THREE.LinearFilter;
    this.fluidProfileTex.wrapS = THREE.ClampToEdgeWrapping;
    this.fluidProfileTex.wrapT = THREE.ClampToEdgeWrapping;
    this.fluidProfileTex.needsUpdate = true;

    this.iceUniforms = {
      uLiquidTint: { value: new THREE.Color(0xffd27d) },
      uHasLiquid: { value: 0 },
      uSurfaceY: { value: 0 },
      uTemper: { value: 0 },
      uTime: { value: 0 }
    };

    this.liquidUniforms = {
      uFluidStart: { value: this.fluidStartTex },
      uFluidProfile: { value: this.fluidProfileTex },
      uFluidProgress: { value: 1 },
      uFluidMode: { value: 0 },
      uInjectPremul: { value: new THREE.Vector4(0, 0, 0, 0) },
      uSettleNorm: { value: 0 },
      uNewFrac: { value: 0.3 },
      uBlendedColor: { value: new THREE.Color(0xffbe3b) },
      uBlendedAlpha: { value: 0.78 },
      uMixFactor: { value: 0 },
      uSwirlEnergy: { value: 0 },
      uPropagation: { value: 0 },
      uAeration: { value: 0 },
      uSloshX: { value: 0 },
      uTime: { value: 0 },
      uFillRatio: { value: 0.001 },
      uBottomRadius: { value: this.activeGlassSpec.bottomRadius },
      uTopRadius: { value: this.activeGlassSpec.topRadius },
      uMaxHeight: { value: this.activeGlassSpec.liquidMaxHeight }
    };

    this.stageRig.scale.setScalar(DRINK_RIG_SCALE);
    this.stageRig.add(
      this.cocktailGroup,
      this.shakerGroup,
      this.fanGroup,
      this.jiggerGroup,
      this.barspoonGroup,
      this.effects
    );

    this.scene.add(this.envGroup, this.stageRig, this.initRevealSparklesNode());

    this.setupLighting();
    this.initBarEnvironment();
    this.initShaker();
    this.initJigger();
    this.initBarspoon();
    this.initBubbles();

    this.cocktailGroup.add(this.garnishGroup);
    this.rebuildGlass('rocks', false);
    this.rebuildIce('cubes', false);
    this.rebuildGarnishes(new Set());

    this.setDrinkVisible(false);
    this.shakerGroup.visible = false;
    this.fanGroup.visible = false;
    this.jiggerGroup.visible = false;
    this.barspoonGroup.visible = false;

    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = (e) => this.handlePointerUp(e);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound, true);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(mount);
    this.resize();
    this.resetCamera();

    void this.loadTripoBarModels();
    this.rafId = requestAnimationFrame(time=>this.animate(time));
  }

  onEnvironmentReady(cb: () => void): void {
    this.onEnvLoadedCallback = cb;
  }

  onIceLand(cb: (iceType: string, hasLiquid: boolean) => void): void {
    this.onIceLandCallback = cb;
  }

  dispose(): void {
    this.disposed = true;
    this.onPourEnd?.();
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound, true);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.controls.dispose();
    this.patternTextures.forEach((tex) => {
      tex.normalMap?.dispose();
    });
    disposeObject3D(this.scene);
    this.barFrame?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }

  toggleCloseUpZoom(): boolean {
    const distance = this.framing.destinationDistance;
    if (!this.closeUpZoom) this.wideDistance = distance;
    this.closeUpZoom = !this.closeUpZoom;
    this.frameDrink(this.closeUpZoom ? Math.max(3.2, distance*.68) : this.wideDistance);
    return this.closeUpZoom;
  }

  get isCloseUpZoom(): boolean {
    return this.closeUpZoom;
  }

  private getGlassBodyCenterY(): number {
    const spec = this.activeGlassSpec;
    if (spec.id === 'martini') {
      return (spec.liquidBottomY + spec.liquidMaxHeight * 0.48) * DRINK_RIG_SCALE;
    }
    return (spec.liquidBottomY + spec.liquidMaxHeight * 0.5) * DRINK_RIG_SCALE;
  }

  private updateCameraViewOffset(): void {
    const width = Math.max(1, this.mount.clientWidth);
    const height = Math.max(1, this.mount.clientHeight);
    // Near the rim, leave room for the top toolbar without changing the user's zoom.
    const near = 1-THREE.MathUtils.smoothstep(this.controls.getDistance(),3.8,6.1);
    const shift = this.framing.shift*(width/height < .85 ? 1-.62*near : 1);
    if (this.sharedPreview && width/height >= 1.05) {
      this.camera.setViewOffset(width,height,-width*.166,0,width,height);
    } else if (shift > .0001) {
      this.camera.setViewOffset(width,height,0,height*shift,width,height);
    } else {
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
    }
  }

  private frameDrink(distance?: number, seconds = .38): void {
    const portrait = this.camera.aspect < .85;
    const shift = this.sharedPreview ? (this.camera.aspect < 1.05 ? .205 : 0)
      : this.revealMode ? (portrait ? .068 : .025)
      : portrait ? (this.closeUpZoom ? .115 : .135) : .055;
    const y = this.vesselMode === 'shaker' ? 1.55*DRINK_RIG_SCALE : this.getGlassBodyCenterY();
    this.framing.move({ y, z:0, shift, distance }, this.motionPreference.matches ? 0 : seconds);
    this.updateCameraViewOffset();
  }

  setSharedPreview(enabled:boolean) {
    if (this.sharedPreview === enabled) return;
    this.sharedPreview = enabled;
    if (this.drinkVisible) this.frameDrink(this.framing.destinationDistance);
  }

  // Imported and preset drinks are completed servings. Settle before the first
  // draw, without playing any of the live preparation gestures or impact sounds.
  presentServing(snapshot: EngineSnapshot) {
    this.cancelPourEffects(snapshot.vesselMode);
    this.syncFromSnapshot(snapshot);
    this.endFan();
    this.setFrost(this.iceTempered);
    this.currentFillRatio = this.targetFillRatio;
    this.currentFoamLevel = this.targetFoamLevel;
    this.fluidAnim = undefined;
    this.liquidUniforms.uFluidProgress.value = 1;
    this.liquidUniforms.uFluidMode.value = 0;
    this.liquidUniforms.uPropagation.value = this.swirlEnergy = 0;
    this.liftAge = 1;
    this.currentFluidBins = this.targetFluidBins;
    this.captureEndpointColors(this.targetFluidBins,this.targetFluidBins);
    this.applyFluidVisualTints(1,this.liquidUniforms.uBlendedColor.value,snapshot.fillRatio,snapshot.foamColor);
    this.repositionActiveGarnishes();
    this.rebuildIce(snapshot.iceType,false);
    const cb = this.onIceLandCallback;
    this.onIceLandCallback = undefined;
    for(let i=0;i<150;i++) this.stepIcePhysics(1/60);
    this.onIceLandCallback = cb;
    this.updateDynamicParts(0);
  }

  setDrinkVisible(visible: boolean, slideIn = false): void {
    const entering = visible && !this.drinkVisible;
    this.drinkVisible = visible;
    if (!visible) {
      this.onPourEnd?.();
      this.cocktailGroup.visible = false;
      this.shakerGroup.visible = false;
      this.glassCurrentX = 6.2;
      this.glassTargetX = 6.2;
      this.updateCameraViewOffset();
      return;
    }
    this.cocktailGroup.visible = true;
    if (entering || slideIn) {
      this.controls.maxDistance = 12.8;
      this.closeUpZoom = false;
      this.wideDistance = this.studioRadius = undefined;
      this.glassSpinVel = 0;
      this.cocktailGroup.rotation.y = 0;
      this.frameDrink(studioDistance(this.camera.aspect < .85, this.activeGlassSpec.id === 'rocks'), .5);
    }
    if (slideIn && !this.motionPreference.matches) {
      this.glassCurrentX = 2.4;
      this.glassTargetX = 0;
    } else {
      this.glassCurrentX = this.vesselMode === 'glass' ? 0 : -6.2;
      this.glassTargetX = this.glassCurrentX;
    }
    this.cocktailGroup.position.x = this.glassCurrentX;
    this.updateCameraViewOffset();
  }

  setVesselMode(mode: VesselMode): void {
    const changed = this.vesselMode !== mode;
    this.vesselMode = mode;
    if (!this.drinkVisible) return;
    if (changed) {
      this.shakingActive = false;
      this.shakeWeight = 0;
      this.frameDrink(this.framing.destinationDistance);
      this.endStreams();
      if (mode==='shaker') this.shakerPourBackAnim = undefined;
    }
    if (mode === 'shaker') {
      this.glassTargetX = -6.2;
      this.shakerGroup.visible = true;
      if (this.shakerCurrentX > 6.0) this.shakerCurrentX = 5.8;
      this.shakerTargetX = 0;
    } else {
      this.cocktailGroup.visible = true;
      this.glassTargetX = 0;
      this.shakerTargetX = 6.5;
    }
  }

  setShakingActive(active: boolean, intensity = 1): void {
    if (active && !this.shakingActive) this.endStreams();
    this.shakingActive = active;
    this.shakeIntensity = Math.max(0.4, Math.min(2.2, intensity));
  }

  triggerShakerPourBack(color: string, ml: number): void {
    this.shakingActive = false;
    this.setVesselMode('glass');
    this.cocktailGroup.visible = true;
    this.glassTargetX = 0;
    this.shakerGroup.visible = true;
    this.currentMixFactor = 1;
    this.targetMixFactor = 1;
    this.swirlEnergy = 0.85;
    this.glassCurrentX = -6.2;
    this.shakerGroup.rotation.set(0,0,0);
    this.shakeWeight = 0;
    this.shakerPourBackAnim = {
      age: 0,
      duration: 1.85,
      color,
      ml, pouredStream: false
    };
  }

  setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled;
  }

  setRevealMode(enabled: boolean, autoRotate = true): void {
    this.setAutoRotate(enabled && autoRotate);
    if (this.revealMode === enabled) return;
    this.revealMode = enabled;
    if (this.revealSparkles) this.revealSparkles.visible = enabled && !this.motionPreference.matches;
    if (this.revealLight) this.revealLight.intensity = enabled ? 6.5 : 0;
    this.controls.autoRotateSpeed = enabled ? 1.05 : .85;
    this.controls.minDistance = enabled ? 2.6 : Math.min(3.2,this.controls.getDistance());
    this.controls.maxDistance = 12.8;
    // An angle chosen behind the glass in the viewfinder must remain reachable on return.
    const outside = Math.abs(this.controls.getAzimuthalAngle()) > Math.PI*.4;
    this.controls.maxAzimuthAngle = enabled || outside ? Infinity : Math.PI*.4;
    this.controls.minAzimuthAngle = -this.controls.maxAzimuthAngle;
    if (enabled) {
      this.studioRadius = this.framing.destinationDistance;
      this.frameDrink(Math.max(3.2, this.studioRadius*.88), .48);
    } else if (this.drinkVisible) {
      this.frameDrink(this.studioRadius);
    }
  }

  getServingView(): ServingView {
    const yaw = this.controls.getAzimuthalAngle() - this.cocktailGroup.rotation.y;
    return [Math.round(Math.atan2(Math.sin(yaw),Math.cos(yaw))*1000),
      Math.round(this.controls.getPolarAngle()*1000), Math.round(this.controls.getDistance()*100)];
  }

  resetCamera(initial = false): void {
    const portrait = this.camera.aspect < .85;
    if (!this.drinkVisible) {
      this.controls.maxDistance = 12.8;
      this.controls.minDistance = 3.2;
      this.controls.maxAzimuthAngle = Math.PI*.4;
      this.controls.minAzimuthAngle = -Math.PI*.4;
      this.controls.target.set(0,portrait ? 1.65 : 1.82,-2.1);
      this.camera.position.set(0,portrait ? 2.15 : 2.05,portrait ? 8.2 : 6.6);
      this.framing.move({y:this.controls.target.y,z:-2.1,shift:0},0);
    } else if (initial) {
      const view = this.sharedPreview && this.servingView;
      if (view) {
        // Keep the bar behind the drink, rotating the vessel relative to it.
        this.cocktailGroup.rotation.y = -view[0]/1000;
        this.camera.position.setFromSphericalCoords(1,view[1]/1000,0).add(this.controls.target);
      }
      const distance = studioDistance(portrait,this.activeGlassSpec.id === 'rocks');
      this.frameDrink(view ? Math.max(distance*.86,view[2]/100) : distance,0);
    }
    this.updateCameraViewOffset();
    this.controls.update();
  }

  private endStreams() {
    this.onPourEnd?.();
    for (const effect of [...this.activePours, ...this.ripples]) {
      this.effects.remove(effect.mesh);
      disposeObject3D(effect.mesh);
    }
    this.activePours = [];
    this.ripples = [];
    this.jiggerAnim = undefined;
    this.jiggerGroup.visible = this.barspoonGroup.visible = false;
  }

  cancelPourEffects(mode: VesselMode): void {
    this.endStreams();
    this.shakerPourBackAnim = undefined;
    this.shakerGroup.visible = this.jiggerGroup.visible = this.barspoonGroup.visible = false;
    this.shakingActive = false;
    this.setVesselMode(mode);
  }

  syncFromSnapshot(snapshot: EngineSnapshot): void {
    const glassChanged = snapshot.glassType !== this.activeGlassSpec.id;
    if (glassChanged) {
      this.rebuildGlass(snapshot.glassType, true);
    }
    if (snapshot.glassPattern !== this.activeGlassPattern) {
      this.applyGlassPattern(snapshot.glassPattern);
    }
    const iceChanged = snapshot.iceType !== this.activeIceType;
    if (iceChanged) {
      this.rebuildIce(snapshot.iceType, true);
    }
    this.iceTempered = snapshot.iceType === 'none' ? 0 : snapshot.iceTempered;
    if (snapshot.craftStep !== 'ice') this.endFan();
    if (!this.iceTempered || this.motionPreference.matches) {
      this.setFrost(this.iceTempered);
      this.endFan();
    }
    this.applyIceTemperingVisual();
    this.editingGarnishes = snapshot.craftStep === 'garnish';
    this.servingView = snapshot.view;
    if (glassChanged || !this.editingGarnishes) this.finishGarnishDrag(false);
    const changed = glassChanged || snapshot.garnishes.size !== this.activeGarnishes.size ||
      [...snapshot.garnishes].some(id => !this.activeGarnishes.has(id) ||
        this.layout.get(id) !== snapshot.garnishLayout.get(id));
    this.layout = snapshot.garnishLayout;
    if (changed) this.rebuildGarnishes(snapshot.garnishes);
    this.updateShakerLiquid(snapshot);

    if (!snapshot.totalVol) {
      this.immersion = this.currentFillRatio = 0;
      this.iceWave = undefined;
    }
    const previousFill = this.targetFillRatio;
    this.targetFillRatio = snapshot.fillRatio;
    this.hasSparkle = snapshot.hasSparkle;
    this.targetFoamLevel = snapshot.foam;

    if (!this.liquidMesh) return;
    if (!snapshot.items.length || snapshot.totalVol <= 0) {
      this.liquidMesh.visible = false;
      if (this.liquidSurfaceMesh) this.liquidSurfaceMesh.visible = false;
      if (this.foamMesh) this.foamMesh.visible = false;
      if (this.bubbleSystem) this.bubbleSystem.visible = false;
      if (this.causticDisc) this.causticDisc.visible = false;
      this.iceUniforms.uHasLiquid.value = 0;
      this.targetMixFactor = 0;
      this.currentMixFactor = 0;
      this.currentFoamLevel = 0;
      this.currentFluidBins = [];
      this.startFluidBins = [];
      this.targetFluidBins = [];
      this.fluidAnim = undefined;
      this.lastActionsSignature = '';
      this.lastActionsCount = 0;
      this.lastTotalVol = 0;
      this.liquidUniforms.uPropagation.value = 0;
      this.liquidUniforms.uFluidProgress.value = 1;
      this.liquidUniforms.uFluidMode.value = 0;
      return;
    }

    this.liquidMesh.visible = true;
    const shaken = snapshot.aeration > 0.25;
    const blended = computeOpticalBlendColor(snapshot.items, snapshot.totalVol, shaken);
    const avgOpacity = snapshot.items.reduce((s, x) => s + x.ing.opacity * (x.ml / snapshot.totalVol), 0);

    // uFluidProfile directly encodes the exact chronological action state (pre-stir blends, post-stir floats, shaken batches)!
    this.liquidUniforms.uBlendedColor.value.copy(blended);
    this.liquidUniforms.uBlendedAlpha.value = Math.min(0.9, Math.max(0.32, avgOpacity * 0.85 + 0.1));
    this.liquidUniforms.uAeration.value = snapshot.aeration;
    this.targetMixFactor = 0;
    this.currentMixFactor = 0;

    const actionsSig = JSON.stringify(snapshot.actions);
    if (actionsSig !== this.lastActionsSignature) {
      const { bins: nextTargetBins, lastTransition } = buildFluidColumn(snapshot.actions, this.registry);
      const actionAdded = snapshot.actions.length > this.lastActionsCount;
      const hadFluidBefore = this.currentFluidBins.length === FLUID_BINS && this.lastTotalVol > 0;

      if (!hadFluidBefore || !nextTargetBins.length) {
        // First pour into empty glass: upload static start & target textures once (zero per-frame uploads!)
        this.currentFluidBins = nextTargetBins.map((b) => ({ ...b }));
        this.startFluidBins = nextTargetBins.map((b) => ({ ...b }));
        this.targetFluidBins = nextTargetBins.map((b) => ({ ...b }));
        this.fluidAnim = undefined;

        this.liquidUniforms.uFluidProgress.value = 1;
        this.liquidUniforms.uFluidMode.value = 0;
        this.liquidUniforms.uPropagation.value = 0;
        this.captureEndpointColors(this.targetFluidBins, this.targetFluidBins);
        this.applyFluidVisualTints(1, blended, snapshot.fillRatio, snapshot.foamColor);
      } else {
        // If interrupting a previous in-flight propagation, bake its current smooth blend ONCE on CPU
        const baseSnapshot =
          this.fluidAnim && this.startFluidBins.length === FLUID_BINS && this.targetFluidBins.length === FLUID_BINS
            ? this.startFluidBins.map((sb, i) =>
                mixOpticalFluid(sb, this.targetFluidBins[i], Math.min(1, Math.max(0, this.liquidUniforms.uFluidProgress.value)))
              )
            : this.targetFluidBins.length === FLUID_BINS
              ? this.targetFluidBins
              : this.currentFluidBins;

        // The shader remaps this profile as the actual stream lands.
        this.startFluidBins = baseSnapshot.slice();
        this.targetFluidBins = nextTargetBins.map((b) => ({ ...b }));
        this.currentFluidBins = this.targetFluidBins;

        this.captureEndpointColors(this.startFluidBins, this.targetFluidBins);

        const kind: FluidTransitionMeta['kind'] = actionAdded ? lastTransition.kind : 'instant';
        const modeCode =
          kind === 'pour-heavy'
            ? 1
            : kind === 'pour-light'
              ? 2
              : kind === 'pour-mix'
                ? 3
                : kind === 'stir'
                  ? 4
                  : 0;
        const stream = [...this.activePours].reverse().find(p => p.target === 'glass');
        const delay = kind === 'stir' ? .06 : !actionAdded ? 0
          : this.shakerPourBackAnim ? .85 : (stream?.duration ?? 0)*.18;
        const duration =
          kind === 'pour-heavy'
            ? 2.45
            : kind === 'pour-mix'
              ? 1.95
              : kind === 'stir'
                ? 1.75
                : kind === 'pour-light'
                  ? 1.45
                  : kind === 'shake'
                    ? 1.35
                    : 0.42;

        const inj = lastTransition.injectFluid;
        if (inj) {
          const ia = Math.min(1, Math.max(0.08, inj.a));
          this.liquidUniforms.uInjectPremul.value.set(inj.r * ia, inj.g * ia, inj.b * ia, ia);
        } else {
          this.liquidUniforms.uInjectPremul.value.set(0, 0, 0, 0);
        }
        this.liquidUniforms.uFluidMode.value = modeCode;
        this.liquidUniforms.uFluidProgress.value = 0;
        this.liquidUniforms.uSettleNorm.value = lastTransition.settleBin / FLUID_BINS;
        this.liquidUniforms.uNewFrac.value = lastTransition.newCount / FLUID_BINS;

        this.fluidAnim = {
          kind,
          age: 0,
          delay,
          duration,
          injectFluid: inj ? { ...inj } : undefined,
          settleBin: lastTransition.settleBin,
          newCount: lastTransition.newCount,
          blendedTarget: blended.clone(),
          fillRatio: snapshot.fillRatio
        };
        this.applyFluidVisualTints(0, blended, snapshot.fillRatio, snapshot.foamColor);
      }

      this.uploadProfiles(previousFill || snapshot.fillRatio, snapshot.fillRatio);
      this.lastActionsSignature = actionsSig;
      this.lastActionsCount = snapshot.actions.length;
      this.lastTotalVol = snapshot.totalVol;
    } else {
      if (glassChanged || iceChanged) this.uploadProfiles(this.currentFillRatio, snapshot.fillRatio);
      this.applyFluidVisualTints(
        this.liquidUniforms.uFluidProgress.value,
        blended,
        snapshot.fillRatio,
        snapshot.foamColor
      );
    }
  }

  private uploadProfiles(startFill: number, targetFill: number) {
    const { bottomRadius, topRadius } = this.activeGlassSpec;
    const bake = (bins: FluidBin[], fill: number) => {
      const h = this.fillHeight(fill, 1);
      return opticalProfile(bins, bottomRadius, THREE.MathUtils.lerp(bottomRadius,topRadius,h));
    };
    writePremultipliedFluidBins(bake(this.startFluidBins,startFill), this.fluidStartData);
    writePremultipliedFluidBins(bake(this.targetFluidBins,targetFill), this.fluidProfileData);
    this.fluidStartTex.needsUpdate = true;
    this.fluidProfileTex.needsUpdate = true;
  }

  private captureEndpointColors(startBins: readonly FluidBin[], targetBins: readonly FluidBin[]): void {
    if (!startBins.length || !targetBins.length) return;
    const sTop = startBins[startBins.length - 1];
    const sBot = startBins[0];
    const tTop = targetBins[targetBins.length - 1];
    const tBot = targetBins[0];
    this.startTopColor.setRGB(sTop.r, sTop.g, sTop.b);
    this.startBottomColor.setRGB(sBot.r, sBot.g, sBot.b);
    this.targetTopColor.setRGB(tTop.r, tTop.g, tTop.b);
    this.targetBottomColor.setRGB(tBot.r, tBot.g, tBot.b);
  }

  private applyFluidVisualTints(
    progress: number,
    blended: THREE.Color,
    fillRatio: number,
    foamColorHex?: string
  ): void {
    const t = Math.min(1, Math.max(0, progress));
    this.scratchTopColor.copy(this.startTopColor).lerp(this.targetTopColor, t);
    this.scratchBottomColor.copy(this.startBottomColor).lerp(this.targetBottomColor, t);

    this.iceUniforms.uHasLiquid.value = fillRatio > 0 ? 1 : 0;
    this.iceUniforms.uLiquidTint.value.copy(this.scratchTopColor).lerp(blended, 0.45);

    if (this.liquidSurfaceMesh) {
      const surfMat = this.liquidSurfaceMesh.material as THREE.MeshPhysicalMaterial;
      surfMat.color.copy(this.scratchTopColor).lerp(this.scratchWhite, 0.24);
    }

    if (this.foamMesh && foamColorHex !== undefined) {
      const foamMat = this.foamMesh.material as THREE.MeshPhysicalMaterial;
      foamMat.color.set(foamColorHex || '#fff9f0').lerp(this.scratchTopColor, 0.08);
    }

    if (this.causticDisc) {
      this.causticDisc.visible = true;
      const causticMat = this.causticDisc.material as THREE.MeshBasicMaterial;
      causticMat.color.copy(this.scratchBottomColor).lerp(this.scratchWarmGold, 0.22);
      causticMat.opacity = 0.22 + fillRatio * 0.2;
    }

    if (this.liquidBacklight) {
      const tint = this.liquidBacklight.color;
      const previous = tint.getHex(THREE.LinearSRGBColorSpace);
      tint.copy(blended).lerp(this.scratchWarmGold, 0.52);
      if (previous !== tint.getHex(THREE.LinearSRGBColorSpace)) this.barStillFrames = 0;
    }
  }

  // Move the transition with scalar uniforms only.
  private stepFluidPropagation(dt: number): void {
    const anim = this.fluidAnim;
    if (!anim) {
      this.liquidUniforms.uPropagation.value = Math.max(0, this.liquidUniforms.uPropagation.value - dt * 2.6);
      return;
    }

    anim.age += dt;
    if (anim.age < anim.delay) {
      this.liquidUniforms.uFluidProgress.value = 0;
      this.liquidUniforms.uPropagation.value = 0;
      return;
    }

    const rawP = Math.min(1, (anim.age - anim.delay) / Math.max(0.05, anim.duration));
    this.liquidUniforms.uFluidProgress.value = rawP;
    const propAmp =
      anim.kind === 'pour-heavy'
        ? 1.0
        : anim.kind === 'stir'
          ? 0.95
          : anim.kind === 'pour-mix'
            ? 0.85
            : anim.kind === 'pour-light'
              ? 0.42
              : 0.32;
    const pouring = anim.kind.startsWith('pour-');
    const strength = pouring ? Math.min(1, 6*anim.newCount/FLUID_BINS) : 1;
    const decay = pouring ? (1 - rawP) ** 2 * 6.75 * rawP : Math.sin(rawP * Math.PI);
    this.liquidUniforms.uPropagation.value = strength * decay * propAmp;

    this.applyFluidVisualTints(rawP, anim.blendedTarget, anim.fillRatio);

    if (rawP >= 1) {
      this.liquidUniforms.uFluidProgress.value = 1;
      this.liquidUniforms.uFluidMode.value = 0;
      this.liquidUniforms.uPropagation.value = 0;
      this.fluidAnim = undefined;
    }
  }

  rebuildGlass(id: string, animateSlide = true): void {
    const spec = this.registry.getGlassware(id);
    this.activeGlassSpec = spec;

    for (const mesh of [this.glassMesh, this.crystalBaseMesh, this.liquidMesh, this.liquidSurfaceMesh, this.foamMesh]) {
      if (mesh) {
        this.cocktailGroup.remove(mesh);
        disposeObject3D(mesh);
      }
    }
    this.glassMesh = undefined;
    this.crystalBaseMesh = undefined;
    this.liquidSurfaceMesh = undefined;

    const densePts: THREE.Vector2[] = [];
    for (let i = 0; i < spec.outerPoints.length - 1; i++) {
      const [r0, y0] = spec.outerPoints[i];
      const [r1, y1] = spec.outerPoints[i + 1];
      const distSeg = Math.hypot(r1 - r0, y1 - y0);
      const steps = Math.max(1, Math.ceil(distSeg * 14));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        densePts.push(new THREE.Vector2(r0 + (r1 - r0) * t, y0 + (y1 - y0) * t));
      }
    }
    const lastPt = spec.outerPoints[spec.outerPoints.length - 1];
    densePts.push(new THREE.Vector2(lastPt[0], lastPt[1]));

    // Keep the full meridian UV. The same cut catches light across the foot,
    // stem, bowl and return surface, independent of the liquid height.
    const glassGeo = new THREE.LatheGeometry(densePts, 96);
    glassGeo.userData.basePositions = (glassGeo.attributes.position.array as Float32Array).slice();

    // Ultra-glossy optical lead crystal material (zero milky haze on smooth!)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.02,
      roughness: 0.0,
      transmission: 0.98,
      transparent: true,
      opacity: 0.18,
      ior: 1.54,
      dispersion: 0.68,
      iridescence: 0.24,
      iridescenceIOR: 1.38,
      thickness: 0.45,
      attenuationColor: new THREE.Color(0xf4faff),
      attenuationDistance: 3.5,
      reflectivity: 1.0,
      specularIntensity: 2.5,
      specularColor: new THREE.Color(0xfffaf0),
      clearcoat: 1.0,
      clearcoatRoughness: 0.0,
      envMapIntensity: 2.9,
      side: THREE.FrontSide,
      depthWrite: false
    });
    this.glassMesh = new THREE.Mesh(glassGeo, glassMat);
    this.frostWalls = createGlassFrost(glassGeo, spec, this.frost);
    this.glassMesh.add(this.frostWalls);
    this.setFrost(this.frost.value);
    this.glassMesh.renderOrder = 6;
    this.cocktailGroup.add(this.glassMesh);
    // A narrow highlight keeps the lip readable against the bottle shelf.
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(spec.rimRadius,.012,6,80),
      new THREE.MeshStandardMaterial({color:0xfff7ea, metalness:.32, roughness:.18,
        transparent:true, opacity:.46, depthWrite:false})
    );
    lip.rotation.x = Math.PI/2;
    lip.position.y = spec.rimY;
    lip.renderOrder = 7;
    this.glassMesh.add(lip);

    if (spec.id !== 'martini' && spec.liquidBottomY > 0.2) {
      const shamGeo = new THREE.CylinderGeometry(spec.bottomRadius * 0.98, spec.bottomRadius * 0.95, spec.liquidBottomY * 0.72, 48);
      const shamMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.0,
        transmission: 0.96,
        transparent: true,
        opacity: 0.18,
        ior: 1.58,
        dispersion: 1.05,
        iridescence: 0.26,
        thickness: 0.65,
        envMapIntensity: 2.8,
        depthWrite: false
      });
      this.crystalBaseMesh = new THREE.Mesh(shamGeo, shamMat);
      this.crystalBaseMesh.position.y = spec.liquidBottomY * 0.44;
      this.crystalBaseMesh.renderOrder = 1;
      this.cocktailGroup.add(this.crystalBaseMesh);
    }

    this.applyGlassPattern(this.activeGlassPattern);

    this.liquidUniforms.uBottomRadius.value = spec.bottomRadius * 0.962;
    this.liquidUniforms.uTopRadius.value = spec.topRadius * 0.962;
    this.liquidUniforms.uMaxHeight.value = spec.liquidMaxHeight;

    const liquidGeo = new THREE.CylinderGeometry(1, 1, 1, 64, 32, false);
    liquidGeo.translate(0, 0.5, 0);

    const liquidMat = new THREE.ShaderMaterial({
      uniforms: this.liquidUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      vertexShader: `
        uniform float uTime;
        uniform float uFillRatio;
        uniform float uBottomRadius;
        uniform float uTopRadius;
        uniform float uMaxHeight;
        uniform float uSwirlEnergy;
        uniform float uSloshX;
        varying float vHeight;
        varying float vRadial;
        varying vec3 vLocalPos;
        varying vec3 vNormal;
        varying vec3 vViewPosition;

        void main() {
          float hNorm = clamp(position.y, 0.0, 1.0);

          float rad = length(position.xz);
          vRadial = rad;

          float fill = max(0.0001, uFillRatio);
          float rAtY = mix(uBottomRadius, uTopRadius, hNorm * fill);
          // The density profile is indexed by cumulative volume, not height.
          float low = uBottomRadius;
          float high = mix(low, uTopRadius, fill);
          vHeight = hNorm * (low * low + low * rAtY + rAtY * rAtY)
                          / (low * low + low * high + high * high);
          vec3 pos = vec3(position.x * rAtY, hNorm * uMaxHeight * fill, position.z * rAtY);

          if (hNorm > 0.96) {
            float meniscus = pow(clamp(rad, 0.0, 1.0), 3.0) * 0.032;
            float wave = (sin(pos.x * 5.0 + uTime * 3.0) + cos(pos.z * 4.6 + uTime * 2.5)) * (0.008 + uSwirlEnergy * 0.022);
            float vortexDip = -uSwirlEnergy * 0.052 * (1.0 - rad * rad);
            float slosh = pos.x * uSloshX * 0.095;
            pos.y += (meniscus + wave + vortexDip + slosh) * min(1., fill*8.);
          }

          vLocalPos = pos;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          vViewPosition = -mvPosition.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uFluidStart;
        uniform sampler2D uFluidProfile;
        uniform float uFluidProgress;
        uniform float uFluidMode;
        uniform vec4 uInjectPremul;
        uniform float uSettleNorm;
        uniform float uNewFrac;
        uniform vec3 uBlendedColor;
        uniform float uBlendedAlpha;
        uniform float uMixFactor;
        uniform float uSwirlEnergy;
        uniform float uPropagation;
        uniform float uAeration;
        uniform float uTime;

        varying float vHeight;
        varying float vRadial;
        varying vec3 vLocalPos;
        varying vec3 vNormal;
        varying vec3 vViewPosition;

        // Lightweight GPU-native 3D domain-warped fluid curl noise (genuine liquid tendrils & mushroom plumes!)
        float fluidFbm(vec3 q, float t) {
          vec3 p1 = q * 2.5 + vec3(
            sin(q.y * 3.1 - t * 1.15),
            cos(q.z * 2.7 + t * 0.85),
            sin(q.x * 2.9 - t * 0.95)
          ) * 0.44;
          float n1 = sin(p1.x + cos(p1.y * 1.4 - t * 0.72)) * cos(p1.z - sin(p1.y * 1.2 + t * 0.62));
          vec3 p2 = p1 * 2.05 + vec3(0.7, -t * 1.35, 1.3);
          float n2 = sin(p2.x - p2.z + cos(p2.y * 1.5)) * 0.48;
          vec3 p3 = p2 * 1.95 + vec3(-t * 0.95, 1.9, t * 1.05);
          float n3 = cos(p3.x + p3.y - p3.z) * 0.24;
          return (n1 + n2 + n3) * 0.58;
        }

        void main() {
          vec3 fCoord = vec3(vLocalPos.x * 1.45, vHeight * 2.6, vLocalPos.z * 1.45);
          // The phase must be continuous even when a new pour interrupts a previous one.
          float fbm = fluidFbm(fCoord, uTime * .36);
          // Smooth radial mask so top-surface center has zero polar pinching
          float wallMask = smoothstep(0.12, 0.72, vRadial);

          float flow = uPropagation;
          if (uFluidMode > .5 && uFluidMode < 3.5) {
            float front = mix(1., uSettleNorm, smoothstep(0., .6, uFluidProgress));
            flow *= smoothstep(front - .16, front + .04, vHeight);
          }
          // Pin both endpoints. A small float cannot shake the bottom of the glass.
          float envelope = smoothstep(0., .12, min(vHeight, 1.-vHeight));
          vec2 motion = texture2D(uFluidProfile, vec2(.75,vHeight)).rg;
          float plume = fbm * (.022 * motion.r + flow * .045) * envelope;
          // Stretched wisps at cloudy interfaces. Avoid moving a homogeneous
          // batch, including stirred cream, or bleeding through a thin float.
          if (motion.g > .001) {
            vec3 q = vLocalPos * vec3(3.6, 1.35, 3.6);
            q.y += .12*uTime + fbm*.48;
            float curl = fluidFbm(q, uTime*.19);
            plume += motion.g * (.044*curl + .026*fbm) * envelope;
          }
          float phase = vHeight * 10.5 - uTime * 8.5;
          float swirlWave = (vLocalPos.x * cos(phase) + vLocalPos.z * sin(phase))
                          * (.13 * uSwirlEnergy + .032 * flow) * envelope;
          float h = clamp(vHeight + plume + swirlWave, 0.005, 0.995);

          vec4 pTarget = texture2D(uFluidProfile, vec2(.25,h));
          vec4 premul = pTarget;

          // Animate between volume profiles using local surface coordinates.
          if (uFluidProgress < 0.999) {
            float p = clamp(uFluidProgress, 0.0, 1.0);
            float pEase = p * p * (3.0 - 2.0 * p);
            float injected = smoothstep(0.0, .45, p);
            float stretch = uFluidMode > 0.5 && uFluidMode < 3.5
              ? 1.0 + injected * uNewFrac / max(.001, 1.0-uNewFrac) : 1.0;
            vec4 pStart = texture2D(uFluidStart, vec2(.25,h*stretch));
            float jet = smoothstep(0.0,.15,p) * min(1.,uNewFrac*12.);

            if (uFluidMode > 0.5 && uFluidMode < 1.5) {
              // MODE 1: Heavy liquid plunging into lighter liquid
              // Singularity-free 3D Cartesian curling plumes + center pour ring + bottom mushroom bloom!
              vec3 pCoord = vec3(vLocalPos.x * 2.2, vHeight * 3.0 + p * 2.1, vLocalPos.z * 2.2);
              float finger = fluidFbm(pCoord, uTime * 1.35);
              float fineCurl = fluidFbm(pCoord * 1.85 + vec3(1.7, -p * 2.4, -1.1), uTime * 1.8) * 0.14;
              float diveT = smoothstep(0.0, 0.66, p);
              float baseFront = mix(1.06, uSettleNorm - 0.05, diveT);
              // Sinuous 3D dripping tendrils along the liquid body, smooth concentric entry ring on top cap
              float localFront = baseFront + (finger * 0.24 + fineCurl) * wallMask + (1.0 - smoothstep(0.45, 0.88, p)) * vRadial * 0.14;

              // Descending plume region (1 above sinking tendrils, 0 ahead of tendrils)
              float plumeMask = smoothstep(localFront - 0.14, localFront + 0.11, vHeight);
              // Vivid curling liquid tendrils along the plunging front
              float distHead = abs(vHeight - (localFront + 0.04));
              float tendrilCore = exp(-(distHead * distHead) / 0.024) * smoothstep(-0.32, 0.42, -finger + fineCurl * 2.2);
              // Smooth concentric ink-entry pool at the center of the top surface (no radial spokes!)
              float topRing = smoothstep(0.92, 0.99, vHeight) * exp(-(vRadial * vRadial) / (0.14 + p * 0.75)) * (1.0 - smoothstep(0.28, 0.72, p)) * 0.65;
              float settleRelax = smoothstep(0.56, 1.0, p);
              float headInject = max(tendrilCore * wallMask * 0.90, topRing) * (1.0 - settleRelax);

              // Bottom impact radial mushroom spread across the glass floor
              float bottomZone = 1.0 - smoothstep(uSettleNorm + uNewFrac * 0.85, uSettleNorm + uNewFrac + 0.30, vHeight + finger * 0.10);
              float floorBloom = smoothstep(0.36, 0.92, p) * bottomZone;

              float mixW = clamp(max(plumeMask * 0.68, max(floorBloom * 0.95, settleRelax)), 0.0, 1.0);
              premul = mix(pStart, pTarget, mixW);
              if (uInjectPremul.a > 0.01) {
                float ribbonW = jet * clamp(headInject + floorBloom * (1.0 - settleRelax) * 0.38, 0.0, 0.92);
                premul = mix(premul, uInjectPremul, ribbonW);
              }
            } else if (uFluidMode >= 1.5 && uFluidMode < 2.5) {
              // MODE 2: Lighter liquid gently floating & spreading radially across upper meniscus
              float ripple = fbm * 0.08 + sin(vRadial * 8.0 - uTime * 4.0) * 0.025;
              float front = mix(1.06, max(0.0, uSettleNorm - 0.05), pEase) + ripple;
              float spread = smoothstep(front - 0.10, front + 0.08, vHeight);
              float mixW = max(spread, smoothstep(0.76, 1.0, p));
              premul = mix(pStart, pTarget, mixW);
            } else if (uFluidMode >= 2.5 && uFluidMode < 3.5) {
              // MODE 3: Similar-density ink-in-water 3D billowing Cartesian cloud diffusion
              float cloudWarp = fluidFbm(vec3(vLocalPos.x * 2.0, vHeight * 2.6 + p * 1.5, vLocalPos.z * 2.0), uTime * 1.25);
              float front = mix(1.08, max(0.0, uSettleNorm - 0.08), pEase) + cloudWarp * 0.24 * wallMask + vRadial * 0.08 * (1.0 - pEase);
              float relax = smoothstep(0.58, 1.0, p);
              float reached = smoothstep(front - 0.16, front + 0.14, vHeight);
              float distCloud = abs(vHeight - front);
              float dyeWisp = exp(-(distCloud * distCloud) / 0.032) * (1.0 - relax) * 0.64 * smoothstep(uSettleNorm - 0.12, uSettleNorm + 0.08, vHeight);
              premul = mix(pStart, pTarget, clamp(max(reached * 0.82, relax), 0.0, 1.0));
              if (uInjectPremul.a > 0.01) {
                premul = mix(premul, uInjectPremul, jet*dyeWisp);
              }
            } else if (uFluidMode >= 3.5 && uFluidMode < 4.5) {
              // MODE 4: Barspoon 3D helical vortex ribbons (smoothly damped near r=0 to avoid center pinch)
              float ang = atan(vLocalPos.z, vLocalPos.x);
              float spiralPhase = ang * 2.0 + vHeight * 9.0 - uTime * 9.0 + fbm * 2.5;
              float ribbonArm = mix(0.5, 0.5 + 0.5 * sin(spiralPhase), wallMask);
              float twistShift = sin(spiralPhase) * 0.18 * wallMask * (1.0 - pEase) * sin(p * 3.14159);
              vec4 pTwistedStart = texture2D(uFluidStart, vec2(.25,h + twistShift));
              float midDist = abs(vHeight - 0.52);
              float vortexT = smoothstep(midDist * 0.35 + (1.0 - ribbonArm) * 0.22, 0.58 + midDist * 0.40, p);
              premul = mix(pTwistedStart, pTarget, clamp(max(vortexT, smoothstep(0.84, 1.0, p)), 0.0, 1.0));
            } else {
              // MODE 0: Smooth fluid crossfade (shake pour / undo)
              premul = mix(pStart, pTarget, pEase);
            }
          }

          float baseAlpha = clamp(premul.a, 0.08, 0.94);
          vec3 baseCol = clamp(premul.rgb / max(premul.a, 0.02), 0.0, 1.0);

          // Estimate optical depth from the local chord through the tapered body.
          vec3 normal = normalize(vNormal);
          vec3 viewDir = normalize(vViewPosition);
          float facing = abs(dot(normal, viewDir));
          float fresnel = pow(1.0 - facing, 2.6);

          vec3 saturatedCore = mix(baseCol, baseCol * baseCol * 1.15, 0.34);
          vec3 litBody = mix(baseCol * 1.08, saturatedCore, pow(facing, 0.68) * 0.48);
          vec3 warmEdgeTransmit = baseCol * (0.45 + fresnel * 0.72) + vec3(0.14, 0.10, 0.05) * fresnel;

          vec3 refl = reflect(-viewDir, normal);
          float specKey = pow(max(0.0, dot(refl, normalize(vec3(0.48, 0.62, 0.62)))), 60.0);
          float specCool = pow(max(0.0, dot(refl, normalize(vec3(-0.65, 0.45, 0.55)))), 42.0);
          vec3 wetSpecular = vec3(1.0, 0.95, 0.85) * specKey * 0.54 + vec3(0.5, 0.82, 1.0) * specCool * 0.24;

          vec3 col = mix(litBody, warmEdgeTransmit, fresnel * 0.52) + wetSpecular;

          // Distinct optical signature for Shaken aeration (velvety suspended micro-bubbles) vs Stirred clarity
          if (uAeration > 0.02) {
            float microScatter = (0.06 + smoothstep(0.35, 1.0, vHeight) * 0.18) * uAeration;
            col = mix(col, mix(baseCol, vec3(1.0, 0.97, 0.92), 0.65), microScatter);
          }

          if (vHeight > 0.97) {
            float rimRing = smoothstep(0.74, 0.99, vRadial);
            col += mix(vec3(.08), vec3(.28, .24, .18), rimRing) * smoothstep(.97, 1., vHeight);
          }

          float radius = length(vLocalPos.xz);
          float path = mix(1., clamp(.66 + .5 * radius * facing, .68, 1.35), wallMask);
          float attenuation = 1. - pow(1. - baseAlpha, path);
          float finalAlpha = clamp(attenuation + fresnel * .14 + specKey * .2, .24, .94);
          gl_FragColor = vec4(col, finalAlpha);
        }
      `
    });

    this.liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
    this.liquidMesh.position.y = spec.liquidBottomY;
    this.liquidMesh.visible = this.targetFillRatio > 0;
    this.liquidMesh.renderOrder = 2;
    this.cocktailGroup.add(this.liquidMesh);

    // Dedicated mirror-reflective liquid surface cap (reflects bar ceiling lights, filaments & bottles!)
    const surfaceGeo = new THREE.RingGeometry(0, 1, 56, 12);
    surfaceGeo.rotateX(-Math.PI / 2);
    const surfaceMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.02,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      ior: 1.36,
      reflectivity: 1.0,
      specularIntensity: 2.2,
      envMapIntensity: 3.4,
      transparent: true,
      opacity: 0.48,
      depthWrite: false
    });
    this.liquidSurfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
    this.liquidSurfaceMesh.visible = false;
    this.liquidSurfaceMesh.renderOrder = 4;
    this.cocktailGroup.add(this.liquidSurfaceMesh);

    const foamGeo = new THREE.CylinderGeometry(1, 0.985, 0.16, 48);
    const foamMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff9f0,
      roughness: 0.65,
      metalness: 0.0,
      clearcoat: 0.28,
      transparent: true,
      opacity: 0.94
    });
    this.foamMesh = new THREE.Mesh(foamGeo, foamMat);
    this.foamMesh.visible = false;
    this.foamMesh.renderOrder = 4;
    this.cocktailGroup.add(this.foamMesh);

    if (this.drinkVisible) {
      if (animateSlide && !this.motionPreference.matches) this.liftAge = 0;
      this.frameDrink(this.framing.destinationDistance);
    }
    this.rebuildIce(this.activeIceType, false);
    this.repositionActiveGarnishes();
  }

  applyGlassPattern(pattern: GlassPattern): void {
    this.activeGlassPattern = pattern;
    if (!this.glassMesh) return;

    const geo = this.glassMesh.geometry;
    const basePos = geo.userData.basePositions as Float32Array | undefined;
    if (basePos) {
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const spec = this.activeGlassSpec;
      const minCutY = spec.liquidBottomY * 0.75;
      const maxCutY = spec.rimY - 0.14;

      for (let i = 0; i < basePos.length; i += 3) {
        const bx = basePos[i];
        const by = basePos[i + 1];
        const bz = basePos[i + 2];
        const r = Math.hypot(bx, bz);
        const expectedOuterR = THREE.MathUtils.lerp(
          spec.bottomRadius,
          spec.topRadius,
          Math.max(0, Math.min(1, (by - spec.liquidBottomY) / Math.max(0.2, spec.liquidMaxHeight)))
        );
        if (pattern !== 'smooth' && by > minCutY && by < maxCutY && r > expectedOuterR * 0.98) {
          const ang = Math.atan2(bz, bx);
          const v = (by - minCutY) / Math.max(0.2, maxCutY - minCutY);
          const env = Math.sin(Math.min(1, Math.max(0, v)) * Math.PI);
          let deltaR = 0;
          if (pattern === 'vertical-ribs') {
            deltaR = Math.cos(ang * 24) * 0.026 * env;
          } else if (pattern === 'diamond-cut') {
            const d1 = Math.abs((((ang / (Math.PI * 2)) * 16 + v * 7) % 1 + 1) % 1 - 0.5) * 2;
            const d2 = Math.abs((((ang / (Math.PI * 2)) * 16 - v * 7) % 1 + 1) % 1 - 0.5) * 2;
            deltaR = (0.5 - Math.max(d1, d2)) * 0.042 * env;
          } else if (pattern === 'hammered') {
            deltaR = (Math.sin(ang * 14 + Math.floor(v * 9) * 1.6) * Math.cos(v * Math.PI * 9)) * 0.022 * env;
          }
          const scaleR = (r + deltaR) / Math.max(0.001, r);
          arr[i] = bx * scaleR;
          arr[i + 1] = by;
          arr[i + 2] = bz * scaleR;
        } else {
          arr[i] = bx;
          arr[i + 1] = by;
          arr[i + 2] = bz;
        }
      }
      posAttr.needsUpdate = true;
      geo.computeVertexNormals();
    }

    const mat = this.glassMesh.material as THREE.MeshPhysicalMaterial;
    let cached = this.patternTextures.get(pattern);
    if (!cached) {
      cached = createGlassPatternTextures(pattern);
      this.patternTextures.set(pattern, cached);
    }

    const scaleVal = pattern === 'diamond-cut'
      ? 1.15
      : pattern === 'vertical-ribs'
        ? 0.95
        : pattern === 'hammered'
          ? 0.82
          : 0;

    mat.normalMap = cached.normalMap ?? null;
    mat.normalScale.setScalar(scaleVal);
    mat.clearcoatNormalMap = mat.normalMap;
    mat.clearcoatNormalScale.setScalar(scaleVal * .9);

    if (pattern === 'smooth') {
      // Completely glossy mirror-clear crystal (zero matte haze!)
      mat.roughness = 0.0;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.0;
      mat.metalness = 0.02;
      mat.transmission = 0.98;
      mat.opacity = 0.16;
      mat.dispersion = 0.55;
      mat.iridescence = 0.2;
      mat.envMapIntensity = 3.1;
      mat.side = THREE.FrontSide;
    } else {
      mat.roughness = 0.02;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.02;
      mat.metalness = 0.08;
      mat.transmission = 0.92;
      mat.opacity = 0.42;
      mat.dispersion = pattern === 'diamond-cut' ? 1.1 : 0.85;
      mat.iridescence = pattern === 'diamond-cut' ? 0.42 : 0.32;
      mat.envMapIntensity = 2.65;
      mat.side = THREE.DoubleSide;
    }
    mat.needsUpdate = true;
  }

  rebuildIce(type: string, animateDrop = true): void {
    animateDrop = animateDrop && !this.motionPreference.matches;
    this.activeIceType = type;
    this.cocktailGroup.remove(this.iceGroup);
    disposeObject3D(this.iceGroup);
    this.iceGroup = new THREE.Group();
    this.cocktailGroup.add(this.iceGroup);
    this.iceBodies = [];
    this.iceWave = undefined;
    this.immersion = 0;
    this.chips = undefined;

    if (type === 'none') return;

    const spec = this.activeGlassSpec;
    const isMartini = spec.id === 'martini';
    const isHighball = spec.id === 'highball';

    const iceMat = new THREE.ShaderMaterial({
      uniforms: this.iceUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        varying vec3 vLocalPos;
        varying float vWorldY;
        void main() {
          vec4 point = vec4(position,1.);
          vec3 n = normal;
          vLocalPos = position;
          #ifdef USE_INSTANCING
            point = instanceMatrix * point;
            n = mat3(instanceMatrix) * n;
            vLocalPos *= length(instanceMatrix[0].xyz);
          #endif
          vWorldY = (modelMatrix*point).y;
          vec4 mvPosition = modelViewMatrix * point;
          vViewPosition = -mvPosition.xyz;
          vNormal = normalize(normalMatrix * n);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uLiquidTint;
        uniform float uHasLiquid;
        uniform float uSurfaceY;
        uniform float uTemper;
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        varying vec3 vLocalPos;
        varying float vWorldY;

        void main() {
          vec3 normal = normalize(vNormal);
          vec3 viewDir = normalize(vViewPosition);
          float facing = abs(dot(normal, viewDir));
          float fresnel = pow(1.0 - facing, 2.4);

          // Smooth natural internal crystal cloud core (eliminates repeating diagonal polka-dot/oval grid artifacts!)
          float distFromCenter = length(vLocalPos);
          float coreMist = (1.-smoothstep(.08,.75,distFromCenter)) * (1.0 - uTemper * 0.68) * 0.18;
          float microFracture = pow(max(0.0, sin(vLocalPos.x * 3.1 + vLocalPos.y * 2.3 + vLocalPos.z * 2.7)), 4.0) * (1.0 - uTemper * 0.7) * 0.07;
          float frost = coreMist + microFracture;

          vec3 iceCore = mix(vec3(0.84, 0.94, 1.0), vec3(0.96, 0.98, 1.0), uTemper * 0.55);
          vec3 warmTransmit = vec3(1.0, 0.90, 0.72) * pow(1.0 - facing, 1.35) * 0.28;
          float wet = (1.-smoothstep(-.012,.012,vWorldY-uSurfaceY))*uHasLiquid;
          vec3 liquidGlow = uLiquidTint*wet*.42;

          vec3 refl = reflect(-viewDir, normal);
          float specWarm = pow(max(0.0, dot(refl, normalize(vec3(0.45, 0.72, 0.52)))), 56.0);
          float specCool = pow(max(0.0, dot(refl, normalize(vec3(-0.68, 0.42, 0.6)))), 36.0);
          vec3 spec = vec3(1.0, 0.96, 0.86) * specWarm * 0.95 + vec3(0.58, 0.88, 1.0) * specCool * 0.45;

          vec3 col = iceCore * (.67 - .29*wet) + warmTransmit + liquidGlow + vec3(frost) + vec3(0.92, 0.97, 1.0) * fresnel * 0.62 + spec;
          float alpha = clamp(0.15 + fresnel * 0.48 + frost * 0.45 + specWarm * 0.44, 0.14, 0.86);
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    const spawnBody = (
      mesh: THREE.Object3D,
      x: number,
      restY: number,
      z: number,
      radius: number,
      halfHeight: number,
      rot: [number, number, number],
      index: number,
      uprightLock = false
    ) => {
      mesh.renderOrder = 3;
      const startY = animateDrop ? spec.rimY + 1.35 + index * 0.26 : restY;
      mesh.position.set(x, startY, z);
      mesh.rotation.set(rot[0], rot[1], rot[2]);
      if (!this.chips) this.iceGroup.add(mesh);

      this.iceBodies.push({
        mesh,
        pos: new THREE.Vector3(x, startY, z),
        vel: new THREE.Vector3(0, animateDrop ? -0.8 : 0, 0),
        rot: new THREE.Vector3(rot[0], rot[1], rot[2]),
        angVel: new THREE.Vector3(
          animateDrop && !uprightLock ? (Math.random() - 0.5) * 1.1 : 0,
          animateDrop ? (Math.random() - 0.5) * 1.1 : 0,
          animateDrop && !uprightLock ? (Math.random() - 0.5) * 1.1 : 0
        ),
        radius,
        halfHeight,
        density: type === 'block' || type === 'sphere' ? 0.94 : 0.917,
        uprightLock,
        delay: animateDrop ? index * 0.08 : 0,
        elapsed: 0,
        entered: !animateDrop,
        landed: !animateDrop
      });
    };

    if (type === 'block') {
      // Hand-carved snug crystal block: wall-to-wall inscribed square (corner = w * SQRT1_2 < innerR)
      // Highball uses a tall Collins spear that fills the glass snugly from bottom to near-top!
      const w = isMartini ? 0.92 : isHighball ? 1.16 : 1.40;
      const h = isMartini ? 0.56 : isHighball ? spec.liquidMaxHeight * 0.90 : spec.liquidMaxHeight * 0.84;
      const block = new THREE.Mesh(new RoundedBoxGeometry(w,h,w,2,.055), iceMat);
      const restY = isMartini ? spec.liquidBottomY + 0.82 : spec.liquidBottomY + h * 0.5 + 0.02;
      spawnBody(block, 0, restY, 0, w * Math.SQRT1_2, h * 0.5, [0, Math.PI * 0.14, 0], 0, true);
    } else if (type === 'sphere') {
      // Snug hand-carved crystal sphere sized cleanly to each glass's inner bore
      const radius = isMartini ? 0.54 : isHighball ? 0.79 : 0.96;
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 36, 28), iceMat);
      const restY = isMartini ? spec.liquidBottomY + 0.86 : spec.liquidBottomY + radius + 0.02;
      spawnBody(sphere, 0, restY, 0, radius, radius, [0, 0, 0], 0, false);
    } else if (type === 'crushed') {
      const count = isMartini ? 12 : isHighball ? 20 : 16;
      this.chips = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),iceMat,count);
      this.chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.chips.frustumCulled = false;
      this.chips.renderOrder = 3;
      this.iceGroup.add(this.chips);
      for (let i = 0; i < count; i++) {
        const hFrac = i / count;
        const size = (isMartini ? 0.10 : 0.14) + ((i * 29) % 5) * 0.009;
        const chip = new THREE.Object3D();
        chip.userData.size = size;
        const angle = i * 2.39996;
        const innerR = THREE.MathUtils.lerp(spec.bottomRadius, spec.topRadius, Math.min(1, hFrac * 0.65 + (isMartini ? 0.35 : 0))) - 0.04;
        const maxR = Math.max(0.05, innerR - size * 1.05);
        const rad = Math.sqrt(((i % 6) + 0.5) / 6) * maxR;
        const restY = spec.liquidBottomY + (isMartini ? 0.52 : 0.18) + hFrac * (isMartini ? 0.42 : spec.liquidMaxHeight * 0.48);
        spawnBody(chip, Math.cos(angle) * rad, restY, Math.sin(angle) * rad, size * 1.02, size * 0.95, [i * 0.7, i * 1.1, i * 0.5], Math.min(i, 6), false);
      }
    } else {
      const count = isHighball ? 5 : isMartini ? 3 : 4;
      const size = isMartini ? 0.28 : isHighball ? 0.38 : 0.44;
      // True 3D rotating cube circumscribed radius = size * 0.866 -> use 0.84 to prevent ANY corner clipping!
      const boundR = size * 0.84;
      const halfH = size * 0.76;
      for (let i = 0; i < count; i++) {
        const cube = new THREE.Mesh(new RoundedBoxGeometry(size,size,size,2,size*.105), iceMat);
        const angle = (i / count) * Math.PI * 2 + 0.35;
        const restY = spec.liquidBottomY + (isMartini ? 0.64 : halfH + 0.04) + i * (size * 0.68);
        const innerR = this.getGlassInnerRadiusAtY(restY - halfH * 0.7);
        const spread = Math.max(0, Math.min(innerR - boundR, innerR * 0.45));
        spawnBody(cube, Math.cos(angle) * spread, restY, Math.sin(angle) * spread, boundR, halfH, [0.22 + i * 0.3, i * 0.85, 0.15 * i], i, false);
      }
    }

    this.applyIceTemperingVisual();
  }

  private endFan() {
    this.fanGroup.visible = false;
  }

  triggerFanTemper(): void {
    if (!this.motionPreference.matches) this.fanGroup.start();
  }

  rebuildGarnishes(garnishes: ReadonlySet<GarnishKind>): void {
    this.activeGarnishes = new Set(garnishes);

    // Mark removed garnishes for smooth lift-out animation
    this.garnishNodes.forEach((node, kind) => {
      if (!garnishes.has(kind)) {
        node.removing = true;
      } else if (node.removing) {
        node.removing = false;
      }
    });

    for (const [kind,node] of this.garnishNodes) {
      if (node.removing || this.garnishDrag?.node === node) continue;
      positionGarnish(node, this.activeGlassSpec, this.layout.get(kind));
      if (node.progress === 1) {
        node.group.position.copy(node.targetPos);
        node.group.rotation.copy(node.targetRot);
      }
    }

    // Spawn newly added garnishes with smooth drop-in clip animation
    garnishes.forEach((kind) => {
      if (this.garnishNodes.has(kind)) return;
      const node = this.createGarnishNode(kind);
      node.group.position.copy(node.targetPos).add(new THREE.Vector3(0, 0.85, 0));
      node.group.scale.setScalar(0.12);
      this.garnishGroup.add(node.group);
      this.garnishNodes.set(kind, node);
    });
  }

  private repositionActiveGarnishes(): void {
    const activeKinds = [...this.activeGarnishes];
    this.garnishNodes.forEach((node) => {
      this.garnishGroup.remove(node.group);
      disposeObject3D(node.group);
    });
    this.garnishNodes.clear();
    activeKinds.forEach((kind) => {
      const node = this.createGarnishNode(kind);
      node.progress = 1;
      node.group.position.copy(node.targetPos);
      node.group.rotation.copy(node.targetRot);
      node.group.scale.setScalar(node.targetScale);
      this.garnishGroup.add(node.group);
      this.garnishNodes.set(kind, node);
    });
  }

  private createGarnishNode(kind: GarnishKind): GarnishAnimNode {
    const spec = this.activeGlassSpec;
    const { rimY, rimRadius, id } = spec;
    const isMartini = id === 'martini';
    const isHighball = id === 'highball';
    const group = new THREE.Group();
    const targetPos = new THREE.Vector3();
    const targetRot = new THREE.Euler();
    let targetScale = 1;

    if (kind === 'lime') {
      const rindMat = new THREE.MeshPhysicalMaterial({ color: 0x166534, roughness: 0.3, clearcoat: 0.65, clearcoatRoughness: 0.22 });
      const pithMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.68 });
      const pulpMat = new THREE.MeshPhysicalMaterial({
        color: 0x84cc16,
        roughness: 0.1,
        clearcoat: 0.95,
        transmission: 0.44,
        transparent: true,
        opacity: 0.94,
        ior: 1.38
      });
      const rind = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 32, 1, false, 0, Math.PI), rindMat);
      const pith = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.124, 32, 1, false, 0, Math.PI), pithMat);
      const pulp = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.128, 32, 1, false, 0, Math.PI), pulpMat);
      const centerPith = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.132, 12), pithMat);
      group.add(rind, pith, pulp, centerPith);

      for (let i = 1; i <= 5; i++) {
        const ang = (i / 6) * Math.PI;
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.132, 0.012), pithMat);
        rib.position.set(Math.sin(ang) * 0.19, 0, Math.cos(ang) * 0.19);
        rib.rotation.y = ang;
        group.add(rib);
      }

      if (isMartini) {
        targetScale = 0.88;
        targetRot.set(Math.PI / 2, 0.25, -0.58);
        targetPos.set(rimRadius * 0.94, rimY + 0.02, 0.1);
      } else if (isHighball) {
        targetRot.set(Math.PI / 2, 0.1, -0.25);
        targetPos.set(rimRadius * 0.98, rimY + 0.04, 0.05);
      } else {
        targetRot.set(Math.PI / 2, 0, -0.34);
        targetPos.set(rimRadius * 0.97, rimY + 0.05, 0);
      }
    } else if (kind === 'orange-peel') {
      // Sculpted curled citrus zest ribbon (bright orange oil exterior + pale cream pith interior)
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.22, -0.18, 0.08),
        new THREE.Vector3(-0.12, 0.06, 0.02),
        new THREE.Vector3(0.06, 0.18, -0.06),
        new THREE.Vector3(0.18, 0.08, -0.14),
        new THREE.Vector3(0.12, -0.06, -0.18),
        new THREE.Vector3(-0.02, -0.02, -0.1)
      ]);
      const outerMat = new THREE.MeshPhysicalMaterial({ color: 0xea580c, roughness: 0.28, clearcoat: 0.72, clearcoatRoughness: 0.18 });
      const innerMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 });
      const zestGeo = new THREE.TubeGeometry(curve, 36, 0.055, 10, false);
      zestGeo.scale(1.25, 0.55, 1.0);
      const zest = new THREE.Mesh(zestGeo, outerMat);
      const pithGeo = new THREE.TubeGeometry(curve, 36, 0.042, 8, false);
      pithGeo.scale(1.05, 0.35, 0.92);
      const pith = new THREE.Mesh(pithGeo, innerMat);
      pith.position.y = -0.012;
      group.add(zest, pith);

      if (isMartini) {
        targetScale = 0.92;
        targetPos.set(rimRadius * 0.88, rimY + 0.02, -rimRadius * 0.32);
        targetRot.set(0.18, 0.65, -0.22);
      } else {
        targetPos.set(rimRadius * 0.9, rimY + 0.03, -rimRadius * 0.28);
        targetRot.set(0.14, 0.5, -0.18);
      }
    } else if (kind === 'blood-orange') {
      // Translucent dehydrated blood-orange wheel with dark caramelized rind & jewel segments
      const rindMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.55 });
      const pithMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.72 });
      const jewelMat = new THREE.MeshPhysicalMaterial({
        color: 0xb91c1c,
        emissive: 0x9a3412,
        emissiveIntensity: 0.28,
        roughness: 0.24,
        clearcoat: 0.72,
        transmission: 0.42,
        transparent: true,
        opacity: 0.92
      });
      const rind = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.042, 36), rindMat);
      const pith = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.045, 36), pithMat);
      const pulp = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.048, 36), jewelMat);
      group.add(rind, pith, pulp);

      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.052, 0.01), pithMat);
        spoke.position.set(Math.cos(ang) * 0.19, 0, Math.sin(ang) * 0.19);
        spoke.rotation.y = -ang;
        group.add(spoke);
      }

      if (isMartini) {
        targetScale = 0.86;
        targetRot.set(Math.PI / 2 - 0.15, 0.22, 0.42);
        targetPos.set(-rimRadius * 0.72, rimY + 0.06, -rimRadius * 0.44);
      } else {
        targetRot.set(Math.PI / 2 - 0.12, 0.18, 0.36);
        targetPos.set(-rimRadius * 0.76, rimY + 0.08, -rimRadius * 0.42);
      }
    } else if (kind === 'mint') {
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.62 });
      const leafMat = new THREE.MeshPhysicalMaterial({ color: 0x10b981, roughness: 0.36, clearcoat: 0.24, side: THREE.DoubleSide });
      const veinMat = new THREE.MeshStandardMaterial({ color: 0x6ee7b7, roughness: 0.55 });
      const stemCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.42, 0),
        new THREE.Vector3(0.03, -0.15, 0.02),
        new THREE.Vector3(-0.02, 0.16, 0.04),
        new THREE.Vector3(0.01, 0.3, 0.02)
      ]);
      const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 14, 0.017, 7, false), stemMat);
      group.add(stem);

      for (let i = 0; i < 8; i++) {
        const tier = Math.floor(i / 2);
        const leafGroup = new THREE.Group();
        const leafScale = 1 - tier * 0.14;
        const leafGeo = new THREE.SphereGeometry(0.19 * leafScale, 16, 12);
        leafGeo.scale(1.55, 0.07, 0.74);
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        const midrib = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.38 * leafScale, 5), veinMat);
        midrib.rotation.z = Math.PI / 2;
        midrib.position.y = 0.008;
        leafGroup.add(leaf, midrib);

        const ang = (i % 2) * Math.PI + tier * 1.15;
        leafGroup.rotation.set(0.32, ang, 0.34 - tier * 0.04);
        leafGroup.position.set(Math.cos(ang) * 0.13 * leafScale, -0.04 + tier * 0.11, Math.sin(ang) * 0.13 * leafScale);
        group.add(leafGroup);
      }

      if (isMartini) {
        targetScale = 0.84;
        targetPos.set(-rimRadius * 0.34, rimY - 0.1, rimRadius * 0.26);
        targetRot.set(0.25, 0.4, 0.25);
      } else if (isHighball) {
        targetPos.set(-rimRadius * 0.44, rimY + 0.02, rimRadius * 0.32);
        targetRot.set(0.18, 0.2, 0.22);
      } else {
        targetPos.set(-rimRadius * 0.45, rimY - 0.04, rimRadius * 0.34);
        targetRot.set(0.22, 0.3, 0.18);
      }
    } else if (kind === 'rosemary') {
      // Sculpted woody rosemary sprig with angled pine-green needles
      const twigMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.78 });
      const needleMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.46 });
      const sprigLen = isHighball ? 1.45 : 1.15;
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.022, sprigLen, 8), twigMat);
      group.add(twig);

      const needleGeo = new THREE.ConeGeometry(0.015, 0.22, 5);
      for (let i = 0; i < 36; i++) {
        const t = i / 36;
        const y = -sprigLen * 0.32 + t * sprigLen * 0.8;
        const ang = i * 2.39996;
        const needle = new THREE.Mesh(needleGeo, needleMat);
        needle.position.set(Math.cos(ang) * 0.045, y, Math.sin(ang) * 0.045);
        needle.rotation.set(0.55, -ang, 0.55);
        group.add(needle);
      }

      if (isMartini) {
        targetScale = 0.85;
        targetPos.set(rimRadius * 0.28, rimY + 0.08, rimRadius * 0.34);
        targetRot.set(0.18, 0.3, -0.52);
      } else {
        targetPos.set(-rimRadius * .89, rimY - .15, -rimRadius * .19);
        targetRot.set(-.04, .04, .38);
      }
    } else if (kind === 'cinnamon') {
      // Double-rolled charred cinnamon bark stick leaning against rim
      const barkMat = new THREE.MeshStandardMaterial({ color: 0x7c3a16, roughness: 0.78 });
      const innerBarkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.88 });
      const emberMat = new THREE.MeshStandardMaterial({ color: 0x29150b, emissive: 0x9a3412, emissiveIntensity: 0.25, roughness: 0.85 });
      const stickLen = isHighball ? 1.6 : 1.32;

      const rollA = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, stickLen, 16, 1, true, 0, Math.PI * 1.7), barkMat);
      rollA.position.x = -0.028;
      const rollB = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.064, stickLen * 0.99, 16, 1, true, Math.PI * 0.3, Math.PI * 1.6), innerBarkMat);
      rollB.position.x = 0.028;
      const charTip = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.14, 14), emberMat);
      charTip.position.y = stickLen * 0.48;
      group.add(rollA, rollB, charTip);

      if (isMartini) {
        targetScale = 0.82;
        targetPos.set(-rimRadius * 0.5, rimY + 0.12, rimRadius * 0.38);
        targetRot.set(0.14, 0.2, 0.52);
      } else {
        targetPos.set(rimRadius * 0.44, rimY + 0.14, rimRadius * 0.46);
        targetRot.set(0.16, -0.35, -0.34);
      }
    } else if (kind === 'cherry') {
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.9, roughness: 0.16 });
      const pickLen = isMartini ? rimRadius * 1.95 : 1.48;
      const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, pickLen, 10), brassMat);
      const finialRing = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.013, 10, 20), brassMat);
      finialRing.position.y = pickLen / 2 + 0.03;
      const berryGeo = new THREE.SphereGeometry(0.18, 28, 20);
      berryGeo.scale(1.06, 0.94, 1.02);
      const berry = new THREE.Mesh(
        berryGeo,
        new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, sheen: 0.3 })
      );
      berry.position.y = isMartini ? 0 : -0.2;
      group.add(pick, finialRing, berry);

      if (isMartini) {
        targetRot.set(0.06, 0.35, Math.PI / 2 - 0.12);
        targetPos.set(0.08, rimY + 0.04, -rimRadius * 0.12);
      } else if (isHighball) {
        targetRot.set(0.15, 0.2, -0.44);
        targetPos.set(-rimRadius * 0.46, rimY + 0.12, -rimRadius * 0.32);
      } else {
        targetRot.set(0.12, 0.15, -0.56);
        targetPos.set(-rimRadius * 0.35, rimY + 0.08, -rimRadius * 0.25);
      }
    } else if (kind === 'olive-pick') {
      // Classic Martini twin Castelvetrano olives with red pimento centers on brass sword pick
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.9, roughness: 0.18 });
      const oliveMat = new THREE.MeshPhysicalMaterial({ color: 0x65a30d, roughness: 0.18, clearcoat: 0.85, clearcoatRoughness: 0.1 });
      const pimentoMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
      const pickLen = isMartini ? rimRadius * 2.0 : 1.56;
      const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, pickLen, 10), brassMat);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.03), brassMat);
      guard.position.y = pickLen * 0.42;
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), brassMat);
      pommel.position.y = pickLen * 0.5;
      group.add(pick, guard, pommel);

      [-0.18, 0.14].forEach((oy) => {
        const oliveGeo = new THREE.SphereGeometry(0.145, 22, 16);
        oliveGeo.scale(0.92, 1.28, 0.92);
        const olive = new THREE.Mesh(oliveGeo, oliveMat);
        olive.position.y = oy;
        const pimento = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.03, 14), pimentoMat);
        pimento.position.set(0, oy + 0.17, 0);
        group.add(olive, pimento);
      });

      if (isMartini) {
        targetRot.set(0.08, -0.32, Math.PI / 2 - 0.16);
        targetPos.set(-0.04, rimY + 0.03, rimRadius * 0.14);
      } else {
        targetRot.set(0.12, -0.25, Math.PI / 2 - 0.24);
        targetPos.set(0.06, rimY + 0.04, rimRadius * 0.16);
      }
    } else if (kind === 'edible-flower') {
      // Delicate floating pansy blossom with layered translucent violet/ivory petals & golden center
      const petalMatA = new THREE.MeshPhysicalMaterial({ color: 0xa855f7, roughness: 0.32, transmission: 0.28, transparent: true, opacity: 0.94, side: THREE.DoubleSide });
      const petalMatB = new THREE.MeshPhysicalMaterial({ color: 0xfef08a, roughness: 0.34, transmission: 0.22, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
      const centerMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });

      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const pGeo = new THREE.SphereGeometry(0.14, 16, 12);
        pGeo.scale(1.18, 0.08, 0.92);
        const petal = new THREE.Mesh(pGeo, i % 2 === 0 ? petalMatA : petalMatB);
        petal.position.set(Math.cos(ang) * 0.14, 0.015 * (i % 2), Math.sin(ang) * 0.14);
        petal.rotation.set(0.12, -ang, 0.16);
        group.add(petal);
      }
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), centerMat);
      center.scale.y = 0.45;
      center.position.y = 0.028;
      group.add(center);

      const effFill = Math.max(0.12, this.getEffectiveFillRatio());
      const floatY = spec.liquidBottomY + spec.liquidMaxHeight * effFill + 0.025;
      targetPos.set(0.16, Math.min(rimY - 0.06, floatY), 0.12);
      targetRot.set(0.04, 0.45, 0.03);
    } else if (kind === 'umbrella') {
      const bambooMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.55 });
      const canopyMat = new THREE.MeshPhysicalMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, roughness: 0.42, clearcoat: 0.15 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfff1f2, side: THREE.DoubleSide, roughness: 0.5 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.4 });

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.18, 8), bambooMat);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.06, 10), accentMat);
      collar.position.y = 0.43;
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.25, 16, 1, true), canopyMat);
      canopy.position.y = 0.56;
      const innerFringe = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.22, 16, 1, true), stripeMat);
      innerFringe.position.y = 0.545;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), accentMat);
      cap.position.y = 0.7;
      group.add(shaft, collar, canopy, innerFringe, cap);

      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.56, 5), bambooMat);
        rib.position.set(Math.cos(ang) * 0.23, 0.48, Math.sin(ang) * 0.23);
        rib.rotation.z = Math.PI / 2 - 0.38;
        rib.rotation.y = -ang;
        group.add(rib);
      }

      if (isMartini) {
        targetScale = 0.86;
        targetRot.set(0.12, 0.25, -0.45);
        targetPos.set(rimRadius * 0.54, rimY + 0.34, -rimRadius * 0.42);
      } else if (isHighball) {
        targetRot.set(0.1, 0.2, -0.34);
        targetPos.set(rimRadius * 0.56, rimY + 0.42, -rimRadius * 0.42);
      } else {
        targetRot.set(0.1, 0.2, -0.38);
        targetPos.set(rimRadius * 0.54, rimY + 0.38, -rimRadius * 0.42);
      }
    } else {
      // Upgraded crystalline salt / sugar rim: 180 individual faceted crystal grains via InstancedMesh!
      const isSugar = kind === 'rim-sugar';
      const rimColor = isSugar ? 0xfde68a : 0xf8fafc;
      const baseRing = new THREE.Mesh(
        new THREE.TorusGeometry(rimRadius, 0.024, 12, 64),
        new THREE.MeshPhysicalMaterial({
          color: rimColor,
          roughness: 0.42,
          clearcoat: 0.65,
          transparent: true,
          opacity: 0.72
        })
      );
      baseRing.rotation.x = Math.PI / 2;
      group.add(baseRing);

      const grainCount = 180;
      const grainGeo = new THREE.OctahedronGeometry(isSugar ? 0.024 : 0.028, 0);
      const grainMat = new THREE.MeshPhysicalMaterial({
        color: rimColor,
        roughness: 0.14,
        metalness: 0.05,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.92
      });
      const grains = new THREE.InstancedMesh(grainGeo, grainMat, grainCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < grainCount; i++) {
        const ang = (i / grainCount) * Math.PI * 2 + Math.sin(i * 4.3) * 0.035;
        const rOff = (Math.sin(i * 7.1) * 0.5 + 0.5) * 0.055;
        const r = rimRadius + (i % 3 === 0 ? rOff : (Math.cos(i * 5.7) * 0.028));
        const y = 0.015 - Math.abs(Math.sin(i * 6.9)) * 0.14;
        dummy.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
        dummy.rotation.set(i * 0.9, i * 1.4, i * 0.7);
        dummy.scale.setScalar(0.65 + ((i * 19) % 10) * 0.07);
        dummy.updateMatrix();
        grains.setMatrixAt(i, dummy.matrix);
      }
      grains.instanceMatrix.needsUpdate = true;
      group.add(grains);
      targetPos.set(0, rimY + 0.004, 0);
    }

    const node = {
      kind,
      group,
      anchor: targetPos.clone(),
      tilt: new THREE.Quaternion().setFromEuler(targetRot),
      targetPos,
      targetRot,
      targetScale,
      progress: 0,
      removing: false
    };
    positionGarnish(node, spec, this.layout.get(kind));
    return node;
  }

  /**
   * Realistic dynamic parabolic pour stream from tilted jigger lip into liquid surface.
   * Sparkling mixers enter off-centre for a gentler pour.
   */
  triggerPourEffect(color: string, ml = 30, target: VesselMode = 'glass', sparkle = false): void {
    const duration = ml <= 2 ? .36 : ml >= 45 ? 1.05 : ml >= 25 ? 0.88 : 0.72;
    if (this.targetMixFactor > 0.05) {
      this.swirlEnergy = Math.max(this.swirlEnergy, 0.35);
    }

    // A single measure cannot feed two streams at once. A new tap settles the
    // previous dose and retires its geometry before taking over the measure.
    if (this.activePours.length || this.shakerPourBackAnim) this.cancelPourEffects(target);
    if (this.shakingActive) this.shakingActive = false;
    if (target==='shaker') this.shakeWeight = 0;
    this.jiggerGroup.visible = true;
    this.jiggerAnim = {
      age: 0,
      duration,
      color,
      sparkle: sparkle && target === 'glass',
      target
    };



    const streamMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color),
      roughness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: .86,
      envMapIntensity: 2.4,
      specularIntensity: 1.4,
      depthWrite: false
    });
    const streamMesh = new THREE.Mesh(createReusablePourGeometry(), streamMat);
    streamMesh.visible = false;
    streamMesh.renderOrder = 4;
    this.effects.add(streamMesh);

    this.activePours.push({
      mesh: streamMesh,
      color: new THREE.Color(color),
      sparkle: sparkle && target === 'glass',
      target,
      age: 0,
      duration,
      ml,
      impulsedIce: false,
      rippled: false
    });
  }

  triggerMixAnimation(mode: 'stir' | 'shake'): void {
    this.cocktailGroup.userData.anim = { mode, age: 0 };
    this.swirlEnergy = 1.0;
    this.targetMixFactor = 1.0;
    if (mode === 'stir') {
      this.barspoonGroup.visible = true;
    }
  }

  captureSnapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png', 1);
  }

  captureStudioSnapshot(width = 900, height = 1600): string {
    const prevPos = this.camera.position.clone();
    const prevTarget = this.controls.target.clone();
    const prevAspect = this.camera.aspect;
    const prevFov = this.camera.fov;
    const prevRot = this.cocktailGroup.rotation.clone();
    const prevGroupPos = this.cocktailGroup.position.clone();
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);

    const prevFill = this.currentFillRatio;
    const prevEffects = this.effects.visible;
    const prevLiquid = this.liquidMesh?.visible;
    this.effects.visible = false;
    if (this.liquidMesh) this.liquidMesh.visible = this.targetFillRatio > 0;
    const prevMix = this.currentMixFactor;
    const prevFoam = this.currentFoamLevel;
    const prevSwirl = this.swirlEnergy;
    const prevFrost = this.frost.value;
    this.setFrost(this.iceTempered);
    const prevVisible = this.cocktailGroup.visible;
    const prevShakerVisible = this.shakerGroup.visible;
    const prevFanVisible = this.fanGroup.visible;
    const prevJiggerVisible = this.jiggerGroup.visible;
    const prevSpoonVisible = this.barspoonGroup.visible;
    const prevProp = this.liquidUniforms.uPropagation.value;
    const prevFluidProgress = this.liquidUniforms.uFluidProgress.value;
    const prevFluidMode = this.liquidUniforms.uFluidMode.value;
    const prevFluidAnim = this.fluidAnim;

    this.cocktailGroup.visible = true;
    this.shakerGroup.visible = false;
    this.fanGroup.visible = false;
    this.jiggerGroup.visible = false;
    this.barspoonGroup.visible = false;
    this.currentFillRatio = this.targetFillRatio;
    this.currentMixFactor = this.targetMixFactor;
    this.currentFoamLevel = this.targetFoamLevel;
    this.swirlEnergy = 0;
    this.fluidAnim = undefined;
    this.liquidUniforms.uFluidProgress.value = 1;
    this.liquidUniforms.uFluidMode.value = 0;
    this.liquidUniforms.uPropagation.value = 0;
    this.updateDynamicParts(0);
    // The photo can be requested before a garnish finishes falling.
    const poses = [...this.garnishNodes.values()].map(node => {
      const group = node.group;
      const saved = {group,visible:group.visible,position:group.position.clone(),
        rotation:group.rotation.clone(),scale:group.scale.clone()};
      group.visible = !node.removing;
      group.position.copy(node.targetPos);
      group.rotation.copy(node.targetRot);
      group.scale.setScalar(node.targetScale);
      return saved;
    });
    const spec = this.activeGlassSpec;
    const centerY = spec.rimY * DRINK_RIG_SCALE * 0.56;
    // Frame glass prominently in upper-middle of 9:16 cinema frame, leaving dark walnut foreground below for editorial typography
    const dist = spec.id === 'rocks' ? 5.3 : 6.1;

    this.cocktailGroup.position.set(0, 0, 0);
    this.cocktailGroup.rotation.set(0, 0.24, 0);
    this.camera.clearViewOffset();
    this.camera.fov = 34;
    this.camera.aspect = width / height;
    this.camera.position.set(dist * 0.22, centerY + 0.92, dist * 0.97);
    if (this.servingView) {
      const [yaw,polar,distance] = this.servingView;
      this.cocktailGroup.rotation.y = -yaw/1000;
      this.camera.fov = prevFov;
      this.camera.position.setFromSphericalCoords(distance/100, polar/1000,0);
      this.camera.position.y += this.getGlassBodyCenterY();
      this.camera.lookAt(0,this.getGlassBodyCenterY(),0);
    } else this.camera.lookAt(0, centerY - 0.34, 0);
    this.camera.updateProjectionMatrix();

    this.renderer.setDrawingBufferSize(width, height, 1);
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png', 1);

    for (const pose of poses) {
      pose.group.visible = pose.visible;
      pose.group.position.copy(pose.position);
      pose.group.rotation.copy(pose.rotation);
      pose.group.scale.copy(pose.scale);
    }
    this.effects.visible = prevEffects;
    if (this.liquidMesh) this.liquidMesh.visible = prevLiquid ?? false;
    this.currentFillRatio = prevFill;
    this.currentMixFactor = prevMix;
    this.currentFoamLevel = prevFoam;
    this.swirlEnergy = prevSwirl;
    this.setFrost(prevFrost);
    this.fluidAnim = prevFluidAnim;
    this.liquidUniforms.uFluidProgress.value = prevFluidProgress;
    this.liquidUniforms.uFluidMode.value = prevFluidMode;
    this.liquidUniforms.uPropagation.value = prevProp;
    this.cocktailGroup.visible = prevVisible;
    this.shakerGroup.visible = prevShakerVisible;
    this.fanGroup.visible = prevFanVisible;
    this.jiggerGroup.visible = prevJiggerVisible;
    this.barspoonGroup.visible = prevSpoonVisible;
    this.cocktailGroup.rotation.copy(prevRot);
    this.cocktailGroup.position.copy(prevGroupPos);
    this.camera.fov = prevFov;
    this.camera.aspect = prevAspect;
    this.camera.position.copy(prevPos);
    this.camera.lookAt(prevTarget);
    this.updateCameraViewOffset();
    this.renderer.setDrawingBufferSize(prevSize.x, prevSize.y, prevPixelRatio);
    this.renderer.render(this.scene, this.camera);

    return dataUrl;
  }

  /**
   * Captures the visitor's EXACT live camera viewpoint, zoom, and glass rotation
   * for custom photo-shoot framing on the exported poster.
   */
  captureLiveSnapshot(width = 900, height = 1600): string {
    const prevAspect = this.camera.aspect;
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);

    const prevShakerVisible = this.shakerGroup.visible;
    const prevFanVisible = this.fanGroup.visible;
    const prevJiggerVisible = this.jiggerGroup.visible;
    const prevSpoonVisible = this.barspoonGroup.visible;

    this.shakerGroup.visible = false;
    this.fanGroup.visible = false;
    this.jiggerGroup.visible = false;
    this.barspoonGroup.visible = false;

    this.camera.aspect = width / height;
    const liveShift = this.camera.view?.enabled ? this.camera.view.offsetY / this.camera.view.fullHeight : 0;
    this.camera.setViewOffset(width,height,0,height*liveShift,width,height);
    this.camera.updateProjectionMatrix();

    this.renderer.setDrawingBufferSize(width, height, 1);
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png', 1);

    this.shakerGroup.visible = prevShakerVisible;
    this.fanGroup.visible = prevFanVisible;
    this.jiggerGroup.visible = prevJiggerVisible;
    this.barspoonGroup.visible = prevSpoonVisible;
    this.camera.aspect = prevAspect;
    this.updateCameraViewOffset();
    this.renderer.setDrawingBufferSize(prevSize.x, prevSize.y, prevPixelRatio);
    this.renderer.render(this.scene, this.camera);

    return dataUrl;
  }

  private pickGarnish(event: PointerEvent, rect: DOMRect) {
    let picked: GarnishAnimNode | undefined;
    let nearest = Infinity;
    let pixels = event.pointerType === 'touch' ? 27 : 12;
    for (const node of this.garnishNodes.values()) {
      if (node.removing || !movable(node.kind)) continue;
      const hit = this.raycaster.intersectObject(node.group,true)[0];
      if (hit && hit.distance < nearest) {
        nearest = hit.distance;
        picked = node;
      } else if (nearest === Infinity) {
        const projected = node.group.getWorldPosition(new THREE.Vector3()).project(this.camera);
        const distance = Math.hypot((projected.x-this.pointerNdc.x)*rect.width/2,
          (projected.y-this.pointerNdc.y)*rect.height/2);
        if (distance < pixels) { picked = node; pixels = distance; }
      }
    }
    return picked;
  }

  private finishGarnishDrag(commit: boolean) {
    const drag = this.garnishDrag;
    if (!drag) return;
    this.garnishDrag = undefined;
    const { node, placement } = drag;
    if (commit && placement !== undefined) this.onGarnishMove?.(node.kind, placement);
    else {
      positionGarnish(node,this.activeGlassSpec,this.layout.get(node.kind));
      const group = this.garnishNodes.get(node.kind)?.group;
      group?.position.copy(node.targetPos);
      group?.rotation.copy(node.targetRot);
    }
    this.controls.enableRotate = true;
    this.renderer.domElement.style.cursor = 'grab';
  }

  private handlePointerDown(event: PointerEvent): void {
    this.finishGarnishDrag(false);
    this.pointers.add(event.pointerId);
    this.framing.takeControl();
    this.glassSpinVel = 0;
    this.draggingGlass = false;
    this.controls.enableRotate = true;
    if (this.pointers.size !== 1 || event.button !== 0 || !this.drinkVisible ||
        this.vesselMode !== 'glass' || !this.glassMesh) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.pointerNdc.set(2*(event.clientX-rect.left)/rect.width-1, 1-2*(event.clientY-rect.top)/rect.height);
    this.raycaster.setFromCamera(this.pointerNdc,this.camera);
    if (this.editingGarnishes && !this.sharedPreview && !this.revealMode) {
      const picked = this.pickGarnish(event,rect);
      if (picked) {
        picked.progress = 1;
        picked.group.position.copy(picked.targetPos);
        picked.group.rotation.copy(picked.targetRot);
        picked.group.scale.setScalar(picked.targetScale);
        this.garnishDrag = new GarnishDrag(picked,event,this.camera,this.garnishGroup,rect.height,this.activeGlassSpec);
        this.controls.enableRotate = false;
        this.renderer.domElement.style.cursor = 'grabbing';
        return;
      }
    }
    if (!this.raycaster.intersectObject(this.glassMesh,false).length) return;
    this.draggingGlass = true;
    this.lastDragClientX = event.clientX;
    this.lastDragTime = event.timeStamp;
    // Keep OrbitControls tracking touch positions so adding a second finger can pinch.
    this.controls.enableRotate = false;
    this.renderer.domElement.style.cursor = 'ew-resize';
  }

  private handlePointerMove(event: PointerEvent): void {
    if (this.garnishDrag?.pointer.pointerId === event.pointerId) {
      this.garnishDrag.move(event);
      return;
    }
    if (!this.draggingGlass || !this.pointers.has(event.pointerId)) return;
    const torque = (event.clientX - this.lastDragClientX)*.012;
    const dt = Math.max(.008,(event.timeStamp-this.lastDragTime)/1000);
    this.lastDragClientX = event.clientX;
    this.lastDragTime = event.timeStamp;
    this.cocktailGroup.rotation.y += torque;
    this.glassSpinVel = THREE.MathUtils.clamp(torque/dt*.52,-6,6);
    this.swirlEnergy = Math.min(1,this.swirlEnergy+Math.abs(torque)*.45);
  }

  private handlePointerUp(event: PointerEvent): void {
    if (!this.pointers.delete(event.pointerId)) return;
    if (this.garnishDrag?.pointer.pointerId === event.pointerId) {
      if (event.type === 'pointerup') this.garnishDrag.move(event);
      this.finishGarnishDrag(event.type === 'pointerup');
    }
    this.draggingGlass = false;
    if (event.type === 'pointercancel' || event.timeStamp-this.lastDragTime > 85 || this.motionPreference.matches) {
      this.glassSpinVel = 0;
    }
    this.controls.enableRotate = true;
    this.renderer.domElement.style.cursor = 'grab';
  }

  private setupLighting(): void {
    this.scene.background = new THREE.Color(0x07080f);
    this.scene.fog = new THREE.FogExp2(0x07080f, 0.03);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const reflectionRoom = createSpeakeasyReflectionScene();
    this.scene.environment = pmrem.fromScene(reflectionRoom, 0.02).texture;
    disposeObject3D(reflectionRoom);
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xffe0b2, 0x10182b, 0.58);
    this.scene.add(hemi);

    const barSpot = new THREE.SpotLight(0xffd996, 36, 22, Math.PI * 0.28, 0.72, 1.35);
    barSpot.position.set(1.6, 6.8, 3.2);
    barSpot.target.position.set(0, 0.6, -0.4);
    this.scene.add(barSpot, barSpot.target);

    this.liquidBacklight = new THREE.PointLight(0xffcf78, 3.4, 7.5, 1.4);
    this.liquidBacklight.position.set(0, 1.15, -1.45);
    this.scene.add(this.liquidBacklight);

    const coolRim = new THREE.PointLight(0x38bdf8, 4.2, 14, 1.3);
    coolRim.position.set(-4.2, 2.8, 1.2);
    this.scene.add(coolRim);

    const warmRim = new THREE.PointLight(0xffae34, 3.6, 14, 1.3);
    warmRim.position.set(4.0, 2.4, 1.6);
    this.scene.add(warmRim);

    const shelfGlowCenter = new THREE.PointLight(0xffa938, 14, 14, 1.25);
    shelfGlowCenter.position.set(0, 3.4, -3.4);
    const shelfGlowLeft = new THREE.PointLight(0xff9429, 8, 11, 1.3);
    shelfGlowLeft.position.set(-3.4, 2.8, -3.5);
    const shelfGlowRight = new THREE.PointLight(0xff9429, 8, 11, 1.3);
    shelfGlowRight.position.set(3.4, 2.8, -3.5);
    this.scene.add(shelfGlowCenter, shelfGlowLeft, shelfGlowRight);

    this.revealLight = new THREE.SpotLight(0xffdc8a, 0, 18, Math.PI / 5, 0.68);
    this.revealLight.position.set(0, 6.8, 2.4);
    this.revealLight.target.position.set(0, 1.1, 0);
    this.scene.add(this.revealLight, this.revealLight.target);
  }

  private initBarEnvironment(): void {
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a74a, metalness: 0.88, roughness: 0.2 });

    const backRoomWall = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 20),
      new THREE.MeshStandardMaterial({ color: 0x0c0b12, roughness: 0.9 })
    );
    backRoomWall.position.set(0, 5.5, -7.2);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 20),
      new THREE.MeshStandardMaterial({ color: 0x0b090d, roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -3.8, -2);
    this.envGroup.add(backRoomWall, floor);

    const standinCounter = new THREE.Mesh(
      new THREE.BoxGeometry(11.6, 3.8, 3.6),
      new THREE.MeshStandardMaterial({ color: 0x24150e, roughness: 0.34, metalness: 0.08 })
    );
    standinCounter.position.set(0, -1.91, -0.2);
    this.fallbackCounterGroup.add(standinCounter);

    const standinShelf = new THREE.Mesh(
      new THREE.BoxGeometry(10.8, 6.8, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x1c120d, roughness: 0.6 })
    );
    standinShelf.position.set(0, 2.6, -5.2);
    this.fallbackBackbarGroup.add(standinShelf);
    this.envGroup.add(this.fallbackCounterGroup, this.fallbackBackbarGroup);

    // Leather & brushed-brass coaster sized realistically to fit the glass base with generous bar margin
    const coaster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.82, 0.036, 64),
      new THREE.MeshStandardMaterial({ color: 0x151110, roughness: 0.42, metalness: 0.25 })
    );
    coaster.position.y = -0.015;
    const coasterRing = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.012, 14, 64), brassMat);
    coasterRing.rotation.x = Math.PI / 2;
    coasterRing.position.y = 0.005;

    // Soft grounded contact shadow right beneath the glass base
    const shadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1.32, 1.32),
      new THREE.MeshBasicMaterial({
        map: createRadialTexture('rgba(0,0,0,0.58)', 'rgba(0,0,0,0.22)', 'rgba(0,0,0,0)'),
        transparent: true,
        depthWrite: false
      })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.008;
    this.envGroup.add(coaster, coasterRing, shadowDisc);

    this.causticDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 1.65),
      new THREE.MeshBasicMaterial({
        map: createRadialTexture('rgba(255,255,255,0.85)', 'rgba(255,255,255,0.32)', 'rgba(255,255,255,0)'),
        color: 0xffbe3b,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.causticDisc.rotation.x = -Math.PI / 2;
    this.causticDisc.position.y = 0.011;
    this.causticDisc.visible = false;
    this.scene.add(this.causticDisc);

    [-3.1, 3.1].forEach((px) => {
      const pendant = new THREE.Group();
      const cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 3.4, 8),
        new THREE.MeshStandardMaterial({ color: 0x111111 })
      );
      cord.position.y = 1.7;
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.4, 24, 1, true), brassMat);
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 14, 12),
        new THREE.MeshBasicMaterial({ color: 0xffe6a8 })
      );
      bulb.position.y = -0.11;
      pendant.add(cord, shade, bulb);
      pendant.position.set(px, 5.4, -1.5);
      this.envGroup.add(pendant);
    });
  }

  private async loadTripoBarModels(): Promise<void> {
    try {
      await MeshoptDecoder.ready;
      if (this.disposed) return;

      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);

      const loadOne = (url: string) => new Promise<THREE.Group>((resolve, reject) => {
        loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
      });

      const tuneMaterials = (root: THREE.Object3D, envIntensity: number) => {
        root.traverse((node) => {
          if (node instanceof THREE.Mesh && node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((m) => {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.envMapIntensity = envIntensity;
                m.roughness = Math.max(0.18, Math.min(0.82, m.roughness));
                m.needsUpdate = true;
              }
            });
          }
        });
      };

      // 1) Bar Counter Cabinet: rotate +Math.PI/2 so the SOLID carved front + brass footrail face the customer (+Z),
      // and place the flat front countertop slab squarely beneath the coaster (front lip well ahead of z = +1.15)!
      const counterPromise = loadOne('./models/bar_counter.glb')
        .then((counterScene) => {
          if (this.disposed) return;
          counterScene.rotation.y = Math.PI / 2;
          counterScene.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(counterScene);
          const size = box.getSize(new THREE.Vector3());

          const targetWidth = 11.4;
          const scale = targetWidth / Math.max(0.1, size.x);
          // Stretch counter depth slightly so the walnut tabletop generously frames the coaster front & back
          counterScene.scale.set(scale, scale, scale * 1.48);
          counterScene.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3().setFromObject(counterScene);
          const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
          // Shift forward so the center walnut tabletop front lip sits well past z = +1.35 (zero coaster overhang!)
          counterScene.position.set(
            -scaledCenter.x,
            -scaledBox.max.y - 0.012,
            2.15 - scaledBox.max.z
          );
          tuneMaterials(counterScene, 1.38);
          this.envGroup.add(counterScene);
          this.fallbackCounterGroup.visible = false;
        })
        .catch(() => {});

      // 2) Back-Bar Liquor Display Wall
      const backbarPromise = loadOne('./models/backbar_wall.glb')
        .then((wallScene) => {
          if (this.disposed) return;
          wallScene.rotation.y = -Math.PI / 2;
          wallScene.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(wallScene);
          const size = box.getSize(new THREE.Vector3());

          const targetWidth = 9.4;
          const scale = targetWidth / Math.max(0.1, size.x);
          wallScene.scale.setScalar(scale);
          wallScene.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3().setFromObject(wallScene);
          const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
          wallScene.position.set(
            -scaledCenter.x,
            -scaledBox.min.y - 0.45,
            -scaledCenter.z - 4.85
          );
          tuneMaterials(wallScene, 1.55);
          this.envGroup.add(wallScene);
          this.fallbackBackbarGroup.visible = false;
        })
        .catch(() => {});

      await Promise.all([counterPromise, backbarPromise]);
      this.barReady = this.touch && this.renderer.extensions.has('EXT_color_buffer_float');
      this.onEnvLoadedCallback?.();
    } catch {
      this.onEnvLoadedCallback?.();
    }
  }

  private initShaker(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3ee,
      metalness: 0.92,
      roughness: 0.14,
      envMapIntensity: 1.75
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe6b450, metalness: 0.9, roughness: 0.18 });

    const profile = [[0,0],[.65,0],[.68,.03],[.95,2.35],[.9,2.35],[.63,.08],[0,.08]];
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),48),steelMat);
    this.shakerGroup.add(body);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.032, 12, 48), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.34;
    this.shakerGroup.add(ring);

    const windowMat = new THREE.MeshPhysicalMaterial({
      color: 0xffbe3b,
      transparent: true,
      opacity: 0.9,
      roughness: 0.14,
      emissive: 0x221500,
      emissiveIntensity: 0.38
    });
    this.shakerLiquidMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1,1,.035,40),
      windowMat
    );
    this.shakerLiquidMesh.position.y = 1.15;
    this.shakerLiquidMesh.scale.y = 0.01;
    this.shakerLiquidMesh.visible = false;
    this.shakerGroup.add(this.shakerLiquidMesh);

    const capGroup = new THREE.Group();
    const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.95, 0.52, 48), steelMat);
    shoulder.position.y = 2.6;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.44, 36), brassMat);
    cap.position.y = 3.04;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.19,.33,.14,32,1,true),brassMat);
    neck.position.y=2.91;
    this.stopper.add(cap);
    capGroup.add(shoulder,neck,this.stopper);
    this.shakerCapMesh = new THREE.Mesh();
    this.shakerCapMesh.add(capGroup);
    this.shakerGroup.add(this.shakerCapMesh);
    this.shakerCapMesh.visible = false;

    this.shakerGroup.position.x = this.shakerCurrentX;
  }

  private initJigger(): void {
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe6b450, metalness: 0.9, roughness: 0.16 });
    const topCone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.54, 24, 1, true), brassMat);
    topCone.rotation.x = Math.PI;
    topCone.position.y = 0.27;
    const bottomCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.4, 24, 1, true), brassMat);
    bottomCone.position.y = -0.2;
    const waist = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 10, 20), brassMat);
    this.jiggerGroup.add(topCone, bottomCone, waist);
  }

  private initBarspoon(): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.12 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 3.4, 12), steelMat);
    rod.position.y = 1.7;
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), steelMat);
    bowl.scale.set(0.85, 0.34, 1.25);
    const finial = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08, 0),
      new THREE.MeshStandardMaterial({ color: 0xffbe3b, metalness: 0.9, roughness: 0.18 })
    );
    finial.position.y = 3.42;
    this.barspoonGroup.add(rod, bowl, finial);
  }

  private initBubbles(): void {
    const count = 90;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.bubbleData.push({
        angle: Math.random() * Math.PI * 2,
        radius: 0.15 + Math.random() * 0.72,
        yOffset: Math.random(),
        speed: 0.24 + Math.random() * 0.44
      });
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const bubbleTex = createRadialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0.45)', 'rgba(255,255,255,0)');
    const material = new THREE.PointsMaterial({
      color: 0xffffff,
      map: bubbleTex,
      size: 0.064,
      transparent: true,
      opacity: 0.84,
      alphaTest: 0.02,
      depthWrite: false
    });
    this.bubbleSystem = new THREE.Points(geometry, material);
    this.bubbleSystem.visible = false;
    this.bubbleSystem.renderOrder = 3;
    this.cocktailGroup.add(this.bubbleSystem);
  }

  private initRevealSparklesNode(): THREE.Points {
    const count = 72;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.revealParticleData.push({
        angle: Math.random() * Math.PI * 2,
        radius: 1.1 + Math.random() * 1.6,
        y: Math.random() * 3.6,
        speed: 0.32 + Math.random() * 0.5
      });
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const bokehTex = createRadialTexture('rgba(255,235,170,0.95)', 'rgba(255,210,115,0.38)', 'rgba(255,190,80,0)');
    const material = new THREE.PointsMaterial({
      color: 0xffd166,
      map: bokehTex,
      size: 0.11,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.revealSparkles = new THREE.Points(geometry, material);
    this.revealSparkles.visible = false;
    return this.revealSparkles;
  }

  private get iceScale() { return 1 - .02 * this.iceTempered; }

  private applyIceTemperingVisual(): void {
    const t = this.iceTempered;
    this.iceUniforms.uTemper.value = t;
    this.iceBodies.forEach((body) => {
      const shrink = this.iceScale;
      body.mesh.scale.setScalar(shrink * (body.mesh.userData.size ?? 1));
    });
  }

  private updateShakerLiquid(snapshot: EngineSnapshot): void {
    if (!this.shakerLiquidMesh) return;
    this.shakerMl = snapshot.shakerVol;
    if (!snapshot.shakerItems.length || !snapshot.shakerVol) {
      this.shakerLiquidMesh.visible = false;
      this.shakerLevel = .08;
      return;
    }
    this.shakerLiquidMesh.visible = true;
    const blended = computeOpticalBlendColor(snapshot.shakerItems, snapshot.shakerVol, true);
    const mat = this.shakerLiquidMesh.material as THREE.MeshPhysicalMaterial;
    mat.color.copy(blended);
    mat.emissive.copy(blended).multiplyScalar(0.18);
  }

  private getEffectiveFillRatio(): number {
    return this.fillHeight(this.currentFillRatio, this.immersion);
  }

  private fillHeight(fill: number, immersion: number): number {
    const volume = displacedVolume(fill,this.activeIceType,immersion,this.iceScale);
    return liquidHeight(volume, this.activeGlassSpec.bottomRadius, this.activeGlassSpec.topRadius);
  }

  private getGlassInnerRadiusAtY(y: number): number {
    const spec = this.activeGlassSpec;
    const hFrac = THREE.MathUtils.clamp((y - spec.liquidBottomY) / Math.max(0.2, spec.liquidMaxHeight), 0, 1);
    return THREE.MathUtils.lerp(spec.bottomRadius, spec.topRadius, hFrac) - 0.032;
  }

  private constrainIceBodyInsideGlass(body: IceBody, hasLiquid: boolean): void {
    const spec = this.activeGlassSpec;
    const isMartini = spec.id === 'martini';

    // 1) Floor & Martini V-cone tangent constraint
    let minY = spec.liquidBottomY + body.halfHeight + 0.015;
    if (isMartini) {
      const coneSlope = (spec.topRadius - spec.bottomRadius) / Math.max(0.2, spec.liquidMaxHeight);
      const curR = Math.hypot(body.pos.x, body.pos.z);
      const rEdge = curR + body.radius + 0.032;
      const coneWallY = spec.liquidBottomY + Math.max(0, (rEdge - spec.bottomRadius) / Math.max(0.1, coneSlope));
      minY = Math.max(minY, coneWallY + body.halfHeight * 0.72);
    }

    if (body.pos.y < minY) {
      const impactSpeed = -body.vel.y;
      body.pos.y = minY;
      if (body.vel.y < 0) body.vel.y = Math.abs(body.vel.y) * 0.18;
      body.vel.x *= 0.82;
      body.vel.z *= 0.82;
      body.angVel.multiplyScalar(0.8);
      if (!body.landed || impactSpeed > 1.8) {
        body.landed = true;
        this.emitIceSound(hasLiquid);
      }
    }

    // 2) Ceiling cap so buoyant ice stays cleanly inside the rim
    const maxIceY = spec.rimY - body.halfHeight - 0.04;
    // Only constrain an upward rebound. A tall spear may already touch
    // the water while most of it is still above the rim.
    if (body.pos.y > maxIceY && body.landed && body.vel.y > 0) {
      body.pos.y = maxIceY;
      if (body.vel.y > 0) body.vel.y *= -0.12;
    }

    // 3) Exact tapered inner-wall containment checked at the NARROWEST bottom edge of the ice body!
    const yCheck = Math.max(spec.liquidBottomY, body.pos.y - body.halfHeight * 0.85);
    const innerR = this.getGlassInnerRadiusAtY(yCheck);
    const maxCenterR = Math.max(0, innerR - body.radius);
    const curR = Math.hypot(body.pos.x, body.pos.z);
    if (curR > maxCenterR && curR > 0.0001) {
      const nx = body.pos.x / curR;
      const nz = body.pos.z / curR;
      body.pos.x = nx * maxCenterR;
      body.pos.z = nz * maxCenterR;
      const vn = body.vel.x * nx + body.vel.z * nz;
      if (vn > 0) {
        body.vel.x -= 1.2 * vn * nx;
        body.vel.z -= 1.2 * vn * nz;
      }
    }
  }

  private stepIcePhysics(dt: number): void {
    if (!this.iceBodies.length || !dt) return;
    const spec = this.activeGlassSpec;
    const hasLiquid = this.currentFillRatio > .0001;
    const scale = this.iceScale;
    const upper = this.targetFluidBins.at(-1);
    const liquidDensity = upper?.density ?? 1;
    const subSteps = Math.max(1,Math.ceil(dt*90));
    const sdt = dt / subSteps;

    const isStirring = (this.cocktailGroup.userData.anim as { mode?: string } | undefined)?.mode === 'stir';
    const swirlOmega = (isStirring ? 3.8 : 0) + this.glassSpinVel * 0.45;

    for (let step = 0; step < subSteps; step++) {
      const surfaceY = spec.liquidBottomY + spec.liquidMaxHeight*this.getEffectiveFillRatio();
      let displaced = 0;
      for (const body of this.iceBodies) {
        body.elapsed += sdt;
        if (body.elapsed < body.delay) continue;

        // Gravity
        body.vel.y -= 13.5 * sdt;

        // Archimedes Buoyancy & Hydrodynamic Drag when submerged
        if (hasLiquid) {
          const half = body.halfHeight*scale;
          const submerged = submergedFraction(surfaceY-body.pos.y+half,2*half,this.activeIceType);
          displaced += submerged;
          if (submerged > 0) {
            if (!body.entered) {
              body.entered = body.landed = true;
              if (body.vel.y < -1.5 && !this.motionPreference.matches) {
                this.emitIceSound(true);
                const strength = Math.min(1.3, -body.vel.y * Math.sqrt(body.radius) * .23);
                if (!this.iceWave || this.iceWave.age > .1) {
                  this.iceWave = { x:body.pos.x, z:body.pos.z, strength, age:0 };
                }
              }
            }
            const buoyAccel = (13.5 * liquidDensity / body.density) * submerged;
            body.vel.y += buoyAccel * sdt;

            const drag = Math.exp(-(3.6 * submerged + 0.45) * sdt);
            body.vel.multiplyScalar(drag);
            body.angVel.multiplyScalar(Math.exp(-(3.2 * submerged + 0.35) * sdt));

            if (Math.abs(swirlOmega) > 0.05) {
              const tx = -body.pos.z * swirlOmega * 0.55;
              const tz = body.pos.x * swirlOmega * 0.55;
              body.vel.x += (tx - body.vel.x) * Math.min(1, 2.5 * sdt);
              body.vel.z += (tz - body.vel.z) * Math.min(1, 2.5 * sdt);
              body.angVel.y += (swirlOmega * 0.38 - body.angVel.y) * Math.min(1, 2.0 * sdt);
            }

            if (!body.uprightLock && submerged > 0.15 && submerged < 0.98) {
              body.angVel.x += Math.sin(this.elapsed * 2.2 + body.pos.x * 4) * 0.12 * sdt;
              body.angVel.z += Math.cos(this.elapsed * 1.9 + body.pos.z * 4) * 0.12 * sdt;
            }
          }
        } else {
          body.vel.x *= Math.exp(-0.8 * sdt);
          body.vel.z *= Math.exp(-0.8 * sdt);
        }

        body.pos.addScaledVector(body.vel, sdt);
        body.rot.addScaledVector(body.angVel, sdt);

        // Upright lock for snug wall-to-wall square blocks so corners never tilt into glass walls
        if (body.uprightLock) {
          body.rot.x = THREE.MathUtils.clamp(body.rot.x * Math.exp(-10 * sdt), -0.02, 0.02);
          body.rot.z = THREE.MathUtils.clamp(body.rot.z * Math.exp(-10 * sdt), -0.02, 0.02);
          body.angVel.x *= 0.4;
          body.angVel.z *= 0.4;
        }
      }

      // Follow the displaced volume at the physics rate, independent of display FPS.
      const target = displaced / this.iceBodies.length;
      this.immersion = this.motionPreference.matches ? target : THREE.MathUtils.damp(this.immersion,target,22,sdt);

      // Pairwise ice-to-ice separation runs BEFORE wall containment so colliding cubes NEVER get pushed through the glass!
      for (let i = 0; i < this.iceBodies.length; i++) {
        for (let j = i + 1; j < this.iceBodies.length; j++) {
          const a = this.iceBodies[i];
          const b = this.iceBodies[j];
          if (a.elapsed < a.delay || b.elapsed < b.delay) continue;
          const dx = b.pos.x - a.pos.x;
          const dy = b.pos.y - a.pos.y;
          const dz = b.pos.z - a.pos.z;
          const d2 = dx*dx + dy*dy + dz*dz;
          const minDist = (a.radius + b.radius) * 0.82;
          if (d2 < minDist*minDist && d2 > 1e-8) {
            const dist = Math.sqrt(d2);
            const overlap = (minDist - dist) * 0.46;
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            a.pos.x -= nx * overlap;
            a.pos.y -= ny * overlap;
            a.pos.z -= nz * overlap;
            b.pos.x += nx * overlap;
            b.pos.y += ny * overlap;
            b.pos.z += nz * overlap;
          }
        }
      }

      // Hard glass boundary containment AFTER separation (zero clipping guaranteed!)
      for (const body of this.iceBodies) {
        if (body.elapsed < body.delay) continue;
        this.constrainIceBodyInsideGlass(body, hasLiquid);
      }
    }

    // Apply simulated transforms directly to meshes
    for (let i=0; i<this.iceBodies.length; i++) {
      const body = this.iceBodies[i];
      body.mesh.position.copy(body.pos);
      body.mesh.rotation.set(body.rot.x, body.rot.y, body.rot.z);
      if (this.chips) {
        body.mesh.updateMatrix();
        this.chips.setMatrixAt(i,body.mesh.matrix);
      }
    }
    if (this.chips) this.chips.instanceMatrix.needsUpdate = true;
  }

  private applyPourImpulseToIce(ml: number, sparkle: boolean): void {
    const strength = (sparkle ? 0.55 : 1.35) * Math.min(1.5, ml / 30);
    for (const body of this.iceBodies) {
      const dist = Math.hypot(body.pos.x, body.pos.z);
      const proximity = Math.max(0.25, 1 - dist / 1.2);
      body.vel.y -= strength * proximity * (body.uprightLock ? 0.7 : 1.35);
      if (!body.uprightLock) {
        const pushX = dist > 0.05 ? body.pos.x / dist : Math.cos(Math.random() * 6.28);
        const pushZ = dist > 0.05 ? body.pos.z / dist : Math.sin(Math.random() * 6.28);
        body.vel.x += pushX * strength * 0.55;
        body.vel.z += pushZ * strength * 0.55;
        body.angVel.x += (Math.random() - 0.5) * strength * 2.0;
        body.angVel.z += (Math.random() - 0.5) * strength * 2.0;
      } else {
        body.angVel.y += (Math.random() - 0.5) * strength * 0.6;
      }
    }
  }

  private emitIceSound(hasLiquid: boolean): void {
    const now = performance.now();
    if (now - this.lastIceSoundTime > 60) {
      this.lastIceSoundTime = now;
      this.onIceLandCallback?.(this.activeIceType, hasLiquid);
    }
  }

  private updateDynamicParts(dt = 0.016): void {
    if (this.iceWave) {
      this.iceWave.age += dt;
      if (this.iceWave.age > .85) this.iceWave = undefined;
    }
    this.stepIcePhysics(dt);
    this.stepFluidPropagation(dt);
    const spec = this.activeGlassSpec;
    const effectiveFill = this.getEffectiveFillRatio();
    this.liquidUniforms.uFillRatio.value = Math.max(0.0001, effectiveFill);
    this.liquidUniforms.uMixFactor.value = this.currentMixFactor;
    this.liquidUniforms.uSwirlEnergy.value = this.swirlEnergy;

    const curH = spec.liquidMaxHeight * effectiveFill;
    const topY = spec.liquidBottomY + curH;
    this.iceUniforms.uSurfaceY.value = (topY + this.cocktailGroup.position.y)*DRINK_RIG_SCALE;

    // Reflective top liquid surface cap
    if (this.liquidSurfaceMesh) {
      const showSurface = effectiveFill > 0.025;
      this.liquidSurfaceMesh.visible = showSurface;
      if (showSurface) {
        const r = THREE.MathUtils.lerp(spec.bottomRadius, spec.topRadius, effectiveFill) * 0.955;
        this.liquidSurfaceMesh.scale.set(r, 1, r);
        this.liquidSurfaceMesh.position.y = topY + 0.008;
        this.liquidSurfaceMesh.rotation.z = this.liquidUniforms.uSloshX.value * 0.095;
        this.updateSurfaceWaves(r,curH);
        const surfMat = this.liquidSurfaceMesh.material as THREE.MeshPhysicalMaterial;
        surfMat.opacity = Math.max(0.06, 0.35 * (1 - this.currentFoamLevel * 0.85));
      }
    }
    this.updateFoamAndIce(dt, effectiveFill, topY, curH);
  }

  private surfaceWasMoving = false;
  private updateSurfaceWaves(r: number, curH: number) {
    if (!this.liquidSurfaceMesh) return;
    const impact = this.iceWave;
    const moving = this.swirlEnergy > .001 || this.ripples.length > 0 || !!impact;
    if (!moving && !this.surfaceWasMoving) return;
    this.surfaceWasMoving = moving;
    const vertices = this.liquidSurfaceMesh.geometry.attributes.position;
    const pulse = this.ripples.at(-1);
    const depth = Math.min(1,curH/.12);
    for (let i=0; i<vertices.count; i++) {
      const x = vertices.getX(i), z = vertices.getZ(i);
      const radial = x*x+z*z;
      let wave = 0;
      if (pulse) {
        const distance = Math.hypot(x*r-pulse.mesh.position.x,z*r-pulse.mesh.position.z);
        const front = distance-pulse.age*1.6;
        wave = .048*pulse.mesh.userData.strength*Math.cos(front*24)*Math.exp(-front*front*14-pulse.age*3);
      }
      if (impact) {
        const dx = x*r-impact.x, dz = z*r-impact.z;
        const front = Math.sqrt(dx*dx+dz*dz) - impact.age*2.35;
        wave += .085*impact.strength*Math.sin(front*16)*Math.exp(-front*front*9-impact.age*3.8);
      }
      vertices.setY(i, depth*(wave + .09*this.swirlEnergy*(radial-.5) + .018*radial**5));
    }
    vertices.needsUpdate = true;
    this.liquidSurfaceMesh.geometry.computeVertexNormals();
  }

  private updateFoamAndIce(dt: number, effectiveFill: number, topY: number, curH: number) {
    const spec = this.activeGlassSpec;
    if (this.foamMesh) {
      const showFoam = this.currentFoamLevel > 0.045 && effectiveFill > 0.03;
      this.foamMesh.visible = showFoam;
      if (showFoam) {
        const r = THREE.MathUtils.lerp(spec.bottomRadius, spec.topRadius, effectiveFill) * 0.955;
        const thickness = Math.min(.22+this.currentFoamLevel*1.1, curH*2.6, (spec.rimY-topY)/.16);
        this.foamMesh.scale.set(r, thickness, r);
        this.foamMesh.position.y = topY + 0.06 * thickness;
        this.foamMesh.rotation.z = this.liquidUniforms.uSloshX.value * .095;
        (this.foamMesh.material as THREE.MeshPhysicalMaterial).opacity = Math.min(0.95, 0.46 + this.currentFoamLevel * 0.48);
      }
    }


    // Animate garnish add / remove smoothly
    const toDelete: GarnishKind[] = [];
    this.garnishNodes.forEach((node, kind) => {
      if (this.garnishDrag?.node === node && this.garnishDrag.placement !== undefined) {
        node.group.position.copy(node.targetPos);
        node.group.rotation.copy(node.targetRot);
      }
      if (node.removing) {
        node.progress = Math.max(0, node.progress - dt * 4.2);
        const eased = node.progress * node.progress;
        node.group.position.set(
          node.targetPos.x,
          node.targetPos.y + (1 - eased) * 0.72,
          node.targetPos.z
        );
        node.group.scale.setScalar(Math.max(0.01, node.targetScale * eased));
        if (node.progress <= 0) {
          this.garnishGroup.remove(node.group);
          disposeObject3D(node.group);
          toDelete.push(kind);
        }
      } else if (node.progress < 1) {
        node.progress = Math.min(1, node.progress + dt * 2.8);
        // Smooth elastic ease-out landing on the glass rim
        const t = node.progress;
        const ease = 1 - Math.pow(1 - t, 3);
        const overshoot = Math.sin(t * Math.PI) * 0.06;
        node.group.position.set(
          node.targetPos.x,
          node.targetPos.y + (1 - ease) * 0.82,
          node.targetPos.z
        );
        node.group.rotation.set(
          node.targetRot.x,
          node.targetRot.y + (1 - ease) * 0.4,
          node.targetRot.z
        );
        node.group.scale.setScalar(node.targetScale * (0.15 + 0.85 * ease + overshoot));
      } else if (kind === 'edible-flower') {
        const floatY = Math.min(spec.rimY - 0.06, spec.liquidBottomY + curH + 0.025 + Math.sin(this.elapsed * 2.1) * 0.008);
        node.targetPos.y = floatY;
        node.group.position.y += (floatY - node.group.position.y) * Math.min(1, dt * 6);
        const placement = this.garnishDrag?.node === node
          ? this.garnishDrag.placement : this.layout.get(kind);
        const radius = this.getGlassInnerRadiusAtY(floatY);
        const polar = placement === undefined ? undefined : unpackPlacement(placement);
        const r = Math.min(Math.max(.01,radius-.27), polar ? polar.radius * spec.rimRadius : .2);
        const angle = polar?.angle ?? Math.atan2(node.anchor.z,node.anchor.x);
        node.group.position.x = node.targetPos.x = r*Math.cos(angle);
        node.group.position.z = node.targetPos.z = r*Math.sin(angle);
        node.group.rotation.y = node.targetRot.y + Math.sin(this.elapsed*.7)*.05;
      }
    });
    toDelete.forEach((kind) => this.garnishNodes.delete(kind));

    if (this.bubbleSystem) {
      const showBubbles = this.hasSparkle && effectiveFill > 0.04;
      this.bubbleSystem.visible = showBubbles;
      if (showBubbles) {
        const posAttr = this.bubbleSystem.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < this.bubbleData.length; i++) {
          const b = this.bubbleData[i];
          b.yOffset += b.speed * dt;
          if (b.yOffset > 1) b.yOffset -= 1;
          const y = spec.liquidBottomY + b.yOffset * curH;
          const maxR = THREE.MathUtils.lerp(spec.bottomRadius, spec.topRadius, b.yOffset * effectiveFill) * 0.82;
          const r = b.radius * maxR;
          posAttr.setXYZ(i, Math.cos(b.angle + this.elapsed * 0.9) * r, y, Math.sin(b.angle + this.elapsed * 0.9) * r);
        }
        posAttr.needsUpdate = true;
      }
    }
  }

  private posterOpen = false;

  setPosterOpen(open: boolean): void {
    this.posterOpen = open;
    if (open) {
      this.glassSpinVel = 0;
      this.onPourEnd?.();
    }
  }

  private resize(): void {
    const width = Math.max(1, this.mount.clientWidth);
    const height = Math.max(1, this.mount.clientHeight);
    const rotated = (this.camera.aspect < .85) !== (width / height < .85);
    this.camera.aspect = width / height;
    if (rotated && this.drinkVisible) {
      const factor = width/height < .85 ? 1.24/1.04 : 1.04/1.24;
      const scaled = (r: number) => THREE.MathUtils.clamp(r*factor,3.2,9.5);
      if (this.wideDistance) this.wideDistance = scaled(this.wideDistance);
      if (this.studioRadius) this.studioRadius = scaled(this.studioRadius);
      this.frameDrink(scaled(this.framing.destinationDistance));
    }
    this.updateCameraViewOffset();
    // Lock the original full-quality live scale. Slow frames should never
    // change the crystal's sampling density or invalidate the room cache.
    const ratio = Math.min(window.devicePixelRatio || 1, this.touch ? 1.5 : 2);
    this.renderer.setDrawingBufferSize(width, height, ratio);
  }

  // Cache only the stationary room on touch devices. Store linear HDR so the
  // glass transmission pass and the final display both sample the same light.
  private drawLiveFrame() {
    const { renderer, camera, scene } = this;
    if (!this.barReady || this.revealMode || camera.position.y < .15) {
      this.barStillFrames = 0;
      renderer.render(scene,camera);
      return;
    }
    camera.updateMatrixWorld();
    const {width,height} = renderer.domElement;
    if (!this.barView.equals(camera.matrixWorld) || !this.barProjection.equals(camera.projectionMatrix)
        || (this.barFrame && (this.barFrame.width !== width || this.barFrame.height !== height))) {
      this.barView.copy(camera.matrixWorld);
      this.barProjection.copy(camera.projectionMatrix);
      this.barFrame?.setSize(width,height);
      this.barStillFrames = 0;
    }
    if (++this.barStillFrames < 4) {
      renderer.render(scene,camera);
      return;
    }
    if (this.barStillFrames === 4) {
      this.barFrame ??= new THREE.WebGLRenderTarget(width,height,{type:THREE.HalfFloatType});
      const visible = this.causticDisc?.visible;
      this.stageRig.visible = false;
      if (this.causticDisc) this.causticDisc.visible = false;
      try {
        renderer.setRenderTarget(this.barFrame);
        renderer.render(scene,camera);
      } finally {
        renderer.setRenderTarget(null);
        this.stageRig.visible = true;
        if (this.causticDisc) this.causticDisc.visible = !!visible;
      }
    }
    const background = scene.background;
    this.envGroup.visible = false;
    scene.background = this.barFrame!.texture;
    try {
      renderer.render(scene,camera);
    } finally {
      scene.background = background;
      this.envGroup.visible = true;
    }
  }

  private animate(time: number): void {
    if (this.disposed) return;
    if (document.hidden || this.posterOpen) {
      this.lastTime = time;
      this.rafId = requestAnimationFrame((next) => this.animate(next));
      return;
    }

    const frameSeconds = Math.max(.001,Math.min(.12,(time-this.lastTime)/1000));
    const dt = Math.min(.045,frameSeconds);
    this.lastTime = time;
    this.elapsed += dt;
    this.liquidUniforms.uTime.value = this.elapsed;
    this.iceUniforms.uTime.value = this.elapsed;

    // Smooth horizontal vessel sliding + physical glass drag-spin coasting
    if (this.drinkVisible) {
      const prevX = this.glassCurrentX;
      const holdGlass = this.shakerPourBackAnim && this.shakerPourBackAnim.age < .34;
      if(!holdGlass) this.glassCurrentX += (this.glassTargetX - this.glassCurrentX) * (this.motionPreference.matches ? 1 : 1-Math.exp(-10*dt));
      this.cocktailGroup.position.x = this.glassCurrentX;
      const instantVel = (this.glassCurrentX - prevX) / Math.max(0.008, dt);

      if (!this.draggingGlass && Math.abs(this.glassSpinVel) > 0.01) {
        this.cocktailGroup.rotation.y += this.glassSpinVel * dt;
        this.glassSpinVel *= Math.exp(-5 * dt);
        this.swirlEnergy = Math.max(this.swirlEnergy, Math.min(0.85, Math.abs(this.glassSpinVel) * 0.08));
        this.glassSpinClinkCooldown -= dt;
        if (Math.abs(this.glassSpinVel) > 4.5 && this.iceBodies.length > 0 && this.glassSpinClinkCooldown <= 0) {
          this.glassSpinClinkCooldown = 0.28;
          this.emitIceSound(this.currentFillRatio > 0.03);
        }
      }

      const sloshTarget = Math.max(-1.6, Math.min(1.6, instantVel * 0.16 + this.glassSpinVel * 0.08));
      this.glassVelocityX += (sloshTarget - this.glassVelocityX) * Math.min(1, dt * 10);
      this.liquidUniforms.uSloshX.value = this.glassVelocityX;

      if (!this.shakerPourBackAnim) {
        this.shakerCurrentX += (this.shakerTargetX - this.shakerCurrentX) * (this.motionPreference.matches ? 1 : 1-Math.exp(-10*dt));
        this.shakerGroup.position.x = this.shakerCurrentX;
        if (this.vesselMode === 'glass' && Math.abs(this.shakerCurrentX - 6.5) < 0.14) {
          this.shakerGroup.visible = false;
        }
      }
    }

    const back = this.shakerPourBackAnim;
    const lidOn = !!back || this.shakingActive || this.shakeWeight>.05;
    if (this.shakerCapMesh) this.shakerCapMesh.visible = lidOn;
    this.stopper.visible = !back || back.age < .32;
    if (this.shakerGroup.visible && !back) {
      this.shakeWeight += ((this.shakingActive ? 1 : 0)-this.shakeWeight)*(1-Math.exp(-16*dt));
      const t = this.elapsed*22;
      const amp = this.shakeWeight*Math.min(1.4,this.shakeIntensity)*(this.motionPreference.matches ? .25 : 1);
      this.shakerGroup.position.y = amp*(.54+.19*Math.sin(t));
      this.shakerGroup.rotation.set(amp*.08*Math.sin(t),0,amp*(.26+.13*Math.cos(t)));
      const pending = this.activePours.reduce((v,p)=>p.target==='shaker' ? v+p.ml*(1-deliveredFraction(p.age/p.duration)) : v,0);
      this.shakerLevel = .09+1.98*Math.max(0,this.shakerMl-pending)/300;
      const radius = .61+.118*this.shakerLevel;
      this.shakerLiquidMesh!.position.y = this.shakerLevel;
      this.shakerLiquidMesh!.scale.set(radius,1,radius);
    }

    if (back) {
      const anim = back;
      anim.age += dt;
      const p = Math.min(1,anim.age/anim.duration);
      const pose = strainPose(p,this.activeGlassSpec.rimY,this.activeGlassSpec.rimRadius);
      this.shakerGroup.position.set(pose.x,pose.y,0);
      this.shakerGroup.rotation.set(0,0,pose.angle);
      if (p>=.39 && p<.8) {
        if (!anim.pouredStream) {
          anim.pouredStream = true;

          const streamMat = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(anim.color),
            roughness: 0.08,
            transparent: true,
            opacity: 0.9,
            depthWrite: false
          });
          const streamMesh = new THREE.Mesh(createReusablePourGeometry(), streamMat);
          streamMesh.visible = false;
          this.effects.add(streamMesh);
          this.activePours.push({
            mesh: streamMesh,
            color: new THREE.Color(anim.color),
            sparkle: false,
            target: 'glass',
            age: 0,
            duration: .72, strain:true,
            ml: anim.ml,
            impulsedIce: false,
            rippled: false
          });
        }
      }
      if (p >= 1) {
        this.shakerPourBackAnim = undefined;
        this.shakerCurrentX = 6.5;
        this.shakerTargetX = 6.5;
        this.shakerGroup.visible = false;
        this.shakerGroup.position.set(6.5, 0, 0);
        this.shakerGroup.rotation.set(0, 0, 0);
      }
    }

    this.setFrost(THREE.MathUtils.damp(this.frost.value, this.iceTempered, 4, dt));
    if (this.fanGroup.visible) this.fanGroup.step(frameSeconds, this.activeGlassSpec, this.controls.getAzimuthalAngle());

    // Jigger & Barspoon sparkling guide positioning (strictly outside rim — zero clipping!)
    const spec = this.activeGlassSpec;
    if (this.jiggerAnim) {
      const j = this.jiggerAnim;
      j.age += dt;
      const p = Math.min(1, j.age / j.duration);
      const tin = j.target === 'shaker';
      const rimY = tin ? 2.35 : spec.rimY;
      const rimR = tin ? .9 : spec.rimRadius;
      const center = tin ? this.shakerGroup.position.x : this.glassCurrentX;
      const enter = THREE.MathUtils.smoothstep(p,0,.12);
      const exit = THREE.MathUtils.smoothstep(p,.79,1);
      const tilt = enter*(1-exit)*1.62;
      const lift = (1-enter+exit)*.5;
      // Pivot the measure on its leading rim, local (-.32,.54,0).
      this.jiggerGroup.position.set(center+rimR*.53+.32*Math.cos(tilt)+.54*Math.sin(tilt),
        rimY+.82+lift+.32*Math.sin(tilt)-.54*Math.cos(tilt),0);
      this.jiggerGroup.rotation.set(0,0,tilt);
      if (j.sparkle && !this.cocktailGroup.userData.anim) this.barspoonGroup.visible = false;

      if (p >= 1) {
        const wasSparkle = j.sparkle;
        this.jiggerAnim = undefined;
        this.jiggerGroup.visible = false;
        if (wasSparkle && !(this.cocktailGroup.userData.anim)) {
          this.barspoonGroup.visible = false;
        }
      }
    }

    // Update live parabolic pour streams (head grows downward -> steady flow -> tail drops cleanly into surface!)
    const effectiveFill = this.getEffectiveFillRatio();
    const liveSurfaceY = spec.liquidBottomY + spec.liquidMaxHeight * effectiveFill;

    let contact: ActivePour | undefined;
    this.activePours = this.activePours.filter((pour) => {
      pour.age += dt;
      const p = pour.age / pour.duration;
      if (p >= 1) {
        this.effects.remove(pour.mesh);
        disposeObject3D(pour.mesh);
        return false;
      }

      const tin = pour.target === 'shaker';
      const center = tin ? this.shakerGroup.position.x : this.glassCurrentX;
      const targetY = tin ? this.shakerLevel : liveSurfaceY;
      const outlet = pour.strain ? this.shakerGroup : this.jiggerGroup;
      const lipPos = (pour.strain ? new THREE.Vector3(0,2.98,0) : new THREE.Vector3(-.32,.54,0))
        .applyQuaternion(outlet.quaternion).add(outlet.position);
      // After detachment the tail follows its launch trajectory, not the withdrawing measure.
      if (!pour.strain && p>.79) {
        lipPos.set(center+(tin ? .9 : spec.rimRadius)*.53,(tin ? 2.35 : spec.rimY)+.82,0);
      }
      const offset = pour.sparkle ? .48*THREE.MathUtils.lerp(spec.bottomRadius,spec.topRadius,effectiveFill) : 0;
      const fullCurve = pourPath(lipPos,center,targetY,offset);
      let end = 1;
      // Terminate the jet on the first exposed ice surface.
      if (!tin && this.iceBodies.length) {
        const point = new THREE.Vector3();
        for(let i=1;i<=40;i++){
          fullCurve.getPoint(i/40,point);
          point.x -= center;
          point.applyAxisAngle(THREE.Object3D.DEFAULT_UP,-this.cocktailGroup.rotation.y);
          if(this.iceBodies.some(body=>body.landed && point.distanceToSquared(body.pos)<(body.radius*(body.uprightLock ? .76 : .88))**2)){
            end=i/40;
            break;
          }
        }
      }
      const headT = Math.min(end,Math.max(0,(p-.09)/.09));
      const tailT = p>.78 ? (p-.78)/.22 : 0;

      if (headT >= end*.99 && !pour.impulsedIce) {
        pour.impulsedIce = true;
        if (pour.target === 'glass') this.applyPourImpulseToIce(pour.ml, pour.sparkle);
      }
      if (headT >= end*.99 && !pour.rippled && pour.target === 'glass') {
        pour.rippled = true;
        const rippleMesh = new THREE.Mesh(
          new THREE.RingGeometry(0.08, 0.16, 32),
          new THREE.MeshBasicMaterial({ color: pour.color, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
        );
        rippleMesh.rotation.x = -Math.PI / 2;
        rippleMesh.position.set(center+offset,targetY+.02,0);
        this.effects.add(rippleMesh);
        rippleMesh.userData.strength = Math.min(1, Math.sqrt(pour.ml/30));
        this.ripples.push({ mesh: rippleMesh, age: 0, life: 0.78 });
      }

      if (headT - tailT > 0.04) {
        const radius = Math.min(.052, .009 + .005*Math.sqrt(pour.ml)) * (pour.sparkle ? 0.82 : 1.0);
        updateReusablePourGeometry(pour.mesh.geometry, fullCurve, tailT, headT, radius, pour.age);
        pour.mesh.visible = true;
        if (pour.impulsedIce) contact = pour;
      } else {
        pour.mesh.visible = false;
      }

      return true;
    });

    if (contact && this.drinkVisible) this.onPourContact?.(contact.sparkle, contact.ml);
    else this.onPourEnd?.();

    // Progressive optical mixing, swirl decay, smooth fill & foam rise
    let pendingMl = this.shakerPourBackAnim && !this.shakerPourBackAnim.pouredStream ? this.shakerPourBackAnim.ml : 0;
    for (const stream of this.activePours) {
      if (stream.target === 'glass') pendingMl += stream.ml * (1-deliveredFraction(stream.age/stream.duration));
    }
    const landed = Math.max(0, this.targetFillRatio - pendingMl / 300);
    this.currentFillRatio += (landed - this.currentFillRatio) * (1-Math.exp(-dt*22));
    if (this.liquidMesh) this.liquidMesh.visible = this.currentFillRatio > .0001;
    this.currentMixFactor += (this.targetMixFactor - this.currentMixFactor) * Math.min(1, dt * 2.4);
    this.currentFoamLevel += (this.targetFoamLevel - this.currentFoamLevel) * Math.min(1, dt * 3.2);
    this.swirlEnergy = Math.max(0, this.swirlEnergy - dt * 1.05);
    this.updateDynamicParts(dt);

    const animation = this.cocktailGroup.userData.anim as { mode: 'stir' | 'shake'; age: number } | undefined;
    if (animation) {
      animation.age += dt;
      const duration = animation.mode === 'shake' ? 1.05 : 1.55;
      const power = Math.max(0, 1 - animation.age / duration);
      if (animation.mode === 'shake') {
        this.cocktailGroup.position.y = Math.abs(Math.sin(animation.age * 24)) * 0.2 * power;
        this.cocktailGroup.rotation.z = Math.sin(animation.age * 28) * 0.11 * power;
      } else {
        // Laminar circular barspoon orbit strictly along inner glass wall
        const r = THREE.MathUtils.lerp(spec.bottomRadius, spec.topRadius, 0.55) * 0.62;
        const ang = animation.age * 9.5;
        const lift = power < 0.2 ? (1 - power / 0.2) * 1.4 : 0;
        this.barspoonGroup.position.set(Math.cos(ang) * r, spec.liquidBottomY + 0.16 + lift, Math.sin(ang) * r);
        this.barspoonGroup.rotation.set(Math.sin(ang) * 0.1, 0, -Math.cos(ang) * 0.1);
      }
      if (power <= 0) {
        this.cocktailGroup.position.y = 0;
        this.cocktailGroup.rotation.z = 0;
        this.barspoonGroup.visible = false;
        delete this.cocktailGroup.userData.anim;
      }
    } else {
      this.liftAge = Math.min(1,this.liftAge+dt/.3);
      this.cocktailGroup.position.y = .065*Math.sin(this.liftAge*Math.PI)**2;
      this.cocktailGroup.rotation.z += (0 - this.cocktailGroup.rotation.z) * 0.16;
    }

    this.ripples = this.ripples.filter((ripple) => {
      ripple.age += dt;
      const progress = ripple.age / ripple.life;
      if (progress >= 1) {
        this.effects.remove(ripple.mesh);
        disposeObject3D(ripple.mesh);
        return false;
      }
      const fill = this.getEffectiveFillRatio();
      const radius = THREE.MathUtils.lerp(spec.bottomRadius,spec.topRadius,fill);
      ripple.mesh.position.y = spec.liquidBottomY + spec.liquidMaxHeight * fill + .024;
      const freeRadius = radius*.94 - Math.hypot(ripple.mesh.position.x,ripple.mesh.position.z);
      ripple.mesh.scale.setScalar(Math.min(1 + progress * 2.4, Math.max(0,freeRadius)/.16));
      (ripple.mesh.material as THREE.MeshBasicMaterial).opacity = 0.65 * (1 - progress);
      return true;
    });

    if (this.revealMode && this.revealSparkles) {
      const posAttr = this.revealSparkles.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.revealParticleData.length; i++) {
        const sp = this.revealParticleData[i];
        sp.y += sp.speed * dt;
        if (sp.y > 3.6) sp.y = 0.1;
        const ang = sp.angle + this.elapsed * 0.45;
        posAttr.setXYZ(i, Math.cos(ang) * sp.radius, sp.y, Math.sin(ang) * sp.radius);
      }
      posAttr.needsUpdate = true;
    }

    if (this.framing.step(frameSeconds)) this.updateCameraViewOffset();
    this.controls.dampingFactor = 1-Math.exp(-10*frameSeconds);
    this.controls.update(frameSeconds);
    if (!this.revealMode && this.drinkVisible && this.controls.getDistance() >= 3.2) {
      this.controls.minDistance = 3.2;
      this.controls.maxDistance = Math.max(9.5,this.controls.getDistance());
    }
    this.drawLiveFrame();
    this.rafId = requestAnimationFrame((next) => this.animate(next));
  }
}
