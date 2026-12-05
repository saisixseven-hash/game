import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CITY_CELL_H,
  CITY_CELL_W,
  getCityCell,
  getCityHStreet,
  getCityVStreet,
  getHorizonBiomeName,
  lerpAngle,
  TRACK_HALF_WIDTH,
} from '../shared/racing.ts';
import type {
  CarId,
  CityCell,
  DestructibleProp,
  RacerState,
  TrackData,
  TrackTheme,
} from '../shared/racing.ts';
import type { Particle, SkidMark } from '../canvas/trackRenderer.ts';
import { createCar3DModel, preloadCarModels } from './carModels3D.ts';
import type { Car3DInstance } from './carModels3D.ts';

export const WORLD_SCALE = 0.1; // 10 physics px = 1 Three.js unit (~car length 4.4 units)

export type CameraViewMode = 'chase' | 'far' | 'hood';

export interface RenderScene3DParams {
  phase: 'menu' | 'local_lobby' | 'lobby' | 'countdown' | 'racing' | 'results';
  track: TrackData;
  isCityActive: boolean;
  isLocalMulti: boolean;
  racers: RacerState[];
  p1Id: string;
  p2Id: string;
  p1OffRoad?: boolean;
  p2OffRoad?: boolean;
  shakeImpulse?: number;
  onSmashProp?: (racerId: string, kind: DestructibleProp['kind']) => void;
  skidMarks: SkidMark[];
  particles: Particle[];
  cameraMode: CameraViewMode;
  dt: number;
  nowMs: number;
}

interface RacerVisualEntry {
  carId: CarId;
  color: string;
  name: string;
  isMe: boolean;
  car: Car3DInstance;
  label: THREE.Sprite | null;
}

interface CamFollowState {
  yaw: number;
  initialized: boolean;
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface DestructibleEntry {
  prop: DestructibleProp;
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  hit: boolean;
  respawnTimer: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
}

const MAX_SKID_INSTANCES = 420;
const MAX_PARTICLE_INSTANCES = 260;

const _tmpMatrix = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _shakeVec = new THREE.Vector3();
const _sunUpWorld = new THREE.Vector3(0, 1, 0);
const _sunDir = new THREE.Vector3();
const _sunRight = new THREE.Vector3();
const _sunUp = new THREE.Vector3();
const _snappedTarget = new THREE.Vector3();

function finalizeInstancedMesh(mesh: THREE.InstancedMesh): void {
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const str = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(str);
  } catch {
    return true;
  }
}

function disposeObjectTree(root: THREE.Object3D, skipTextures?: Set<THREE.Texture>): void {
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      obj.geometry.dispose();
      const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mList) {
        if (m && !mats.has(m)) mats.add(m);
      }
    } else if (obj instanceof THREE.Sprite) {
      if (obj.material instanceof THREE.SpriteMaterial) {
        if (obj.material.map && (!skipTextures || !skipTextures.has(obj.material.map))) {
          obj.material.map.dispose();
        }
        obj.material.dispose();
      }
    }
  });
  for (const m of mats) {
    m.dispose();
  }
}

function createAsphaltTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 256, 256);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4800; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const v = Math.floor(180 + rand() * 75);
      ctx.fillStyle = `rgba(${v},${v},${v},0.06)`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createKerbTexture(colorA: string, colorB: string, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 64, 32);
    ctx.fillStyle = colorB;
    ctx.fillRect(64, 0, 64, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createDashedLineTexture(colorHex: string, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 16);
    ctx.fillStyle = colorHex;
    ctx.fillRect(0, 2, 62, 12);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createCheckerTexture(cols: number, rows: number, maxAniso: number): THREE.CanvasTexture {
  const cellPx = 32;
  const c = document.createElement('canvas');
  c.width = cols * cellPx;
  c.height = rows * cellPx;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(col * cellPx, r * cellPx, cellPx, cellPx);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createBuildingFacadeTexture(
  kind: 'tower' | 'brick' | 'warehouse',
  maxAniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    if (kind === 'warehouse') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += 16) {
        ctx.fillStyle = x % 32 === 0 ? 'rgba(15,23,42,0.28)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(x, 0, 8, 256);
      }
    } else {
      ctx.fillStyle = kind === 'brick' ? '#473632' : '#1e293b';
      ctx.fillRect(0, 0, 256, 256);
      let seed = kind === 'brick' ? 7717 : 4999;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      const cols = 8;
      const rows = 10;
      const cw = 256 / cols;
      const rh = 256 / rows;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const litRoll = rand();
          if (litRoll > 0.45) {
            ctx.fillStyle =
              kind === 'brick'
                ? litRoll > 0.72
                  ? '#fde68a'
                  : '#f59e0b'
                : litRoll > 0.78
                ? '#e0f2fe'
                : '#bae6fd';
          } else {
            ctx.fillStyle = '#0b1120';
          }
          ctx.fillRect(col * cw + 5, r * rh + 4, cw - 10, rh - 9);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createRampChevronTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, 256, 14);
    ctx.fillRect(0, 114, 256, 14);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 10;
    for (let x = 24; x < 240; x += 52) {
      ctx.beginPath();
      ctx.moveTo(x, 26);
      ctx.lineTo(x + 26, 64);
      ctx.lineTo(x, 102);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createNameLabelSprite(name: string, accent: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
    const textW = Math.min(220, ctx.measureText(name).width + 28);
    const rx = (256 - textW) / 2;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.beginPath();
    ctx.roundRect(rx, 10, textW, 40, 12);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(name, 128, 30, 200);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.2, 1.05, 1);
  sprite.position.set(0, 2.35, 0);
  return sprite;
}

function buildClosedRibbonGeometry(
  track: TrackData,
  innerOffsetUnits: number,
  outerOffsetUnits: number,
  yHeight: number,
  uvRepeatLength = 8
): THREE.BufferGeometry {
  const segs = track.segments;
  const N = track.N;
  const positions = new Float32Array((N + 1) * 2 * 3);
  const normals = new Float32Array((N + 1) * 2 * 3);
  const uvs = new Float32Array((N + 1) * 2 * 2);
  const indices: number[] = [];

  let cumU = 0;
  for (let i = 0; i <= N; i++) {
    const s = segs[i % N];
    if (i > 0) {
      const prev = segs[(i - 1) % N];
      cumU += Math.hypot((s.x - prev.x) * WORLD_SCALE, (s.y - prev.y) * WORLD_SCALE);
    }

    const cx = s.x * WORLD_SCALE;
    const cz = s.y * WORLD_SCALE;
    const ix = cx + s.nx * innerOffsetUnits;
    const iz = cz + s.ny * innerOffsetUnits;
    const ox = cx + s.nx * outerOffsetUnits;
    const oz = cz + s.ny * outerOffsetUnits;

    const vBase = i * 2;
    positions[vBase * 3] = ix;
    positions[vBase * 3 + 1] = yHeight;
    positions[vBase * 3 + 2] = iz;
    normals[vBase * 3] = 0;
    normals[vBase * 3 + 1] = 1;
    normals[vBase * 3 + 2] = 0;
    uvs[vBase * 2] = cumU / uvRepeatLength;
    uvs[vBase * 2 + 1] = 0;

    positions[(vBase + 1) * 3] = ox;
    positions[(vBase + 1) * 3 + 1] = yHeight;
    positions[(vBase + 1) * 3 + 2] = oz;
    normals[(vBase + 1) * 3] = 0;
    normals[(vBase + 1) * 3 + 1] = 1;
    normals[(vBase + 1) * 3 + 2] = 0;
    uvs[(vBase + 1) * 2] = cumU / uvRepeatLength;
    uvs[(vBase + 1) * 2 + 1] = 1;

    if (i < N) {
      const a = vBase;
      const b = vBase + 1;
      const c = vBase + 2;
      const d = vBase + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

function buildClosedBarrierWall(
  track: TrackData,
  offsetUnits: number,
  height: number,
  thickness: number
): THREE.BufferGeometry {
  const segs = track.segments;
  const N = track.N;
  const halfT = thickness * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= N; i++) {
    const s = segs[i % N];
    const cx = s.x * WORLD_SCALE + s.nx * offsetUnits;
    const cz = s.y * WORLD_SCALE + s.ny * offsetUnits;
    const ix = cx - s.nx * halfT;
    const iz = cz - s.ny * halfT;
    const ox = cx + s.nx * halfT;
    const oz = cz + s.ny * halfT;

    // 4 vertices per ring: inner-bot(0), inner-top(1), outer-top(2), outer-bot(3)
    positions.push(ix, 0, iz, ix, height, iz, ox, height, oz, ox, 0, oz);
    if (i < N) {
      const r0 = i * 4;
      const r1 = (i + 1) * 4;
      // Inner face
      indices.push(r0 + 0, r1 + 0, r1 + 1, r0 + 0, r1 + 1, r0 + 1);
      // Top cap
      indices.push(r0 + 1, r1 + 1, r1 + 2, r0 + 1, r1 + 2, r0 + 2);
      // Outer face
      indices.push(r0 + 2, r1 + 2, r1 + 3, r0 + 2, r1 + 3, r0 + 3);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function hashCityCell(col: number, row: number, extra = 0): number {
  let h = Math.imul(col + extra * 17, 374761393) + Math.imul(row - extra * 31, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export class RaceScene3D {
  readonly isSoftwareGl: boolean;
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera1: THREE.PerspectiveCamera;
  private camera2: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private sunOffset = new THREE.Vector3(56, 72, 62);
  private readonly shadowFrustumHalf = 62;

  private cam1State: CamFollowState = {
    yaw: 0,
    initialized: false,
    pos: new THREE.Vector3(0, 8, 12),
    look: new THREE.Vector3(),
    fov: 56,
  };
  private cam2State: CamFollowState = {
    yaw: 0,
    initialized: false,
    pos: new THREE.Vector3(0, 8, 12),
    look: new THREE.Vector3(),
    fov: 56,
  };

  private skyDome: THREE.Mesh;
  private skyUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uMidSkyColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunGlow: { value: number };
  };
  private waterUniforms = { uWaterTime: { value: 0 } };

  private envTexture: THREE.Texture | null = null;
  private sharedTextures = new Set<THREE.Texture>();
  private asphaltTex: THREE.CanvasTexture;
  private towerTex: THREE.CanvasTexture;
  private brickTex: THREE.CanvasTexture;
  private warehouseTex: THREE.CanvasTexture;

  private trackRoot = new THREE.Group();
  private currentTrackId = -1;
  private destructibles: DestructibleEntry[] = [];

  private cityRoot = new THREE.Group();
  private cityGround: THREE.Mesh;
  private cityChunks = new Map<string, { col: number; row: number; group: THREE.Group }>();

  private racersRoot = new THREE.Group();
  private racerVisuals = new Map<string, RacerVisualEntry>();

  private skidMesh: THREE.InstancedMesh;
  private particleMesh: THREE.InstancedMesh;

  private currentAtmosphereKey = '';
  private width = 1;
  private height = 1;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.asphaltTex = createAsphaltTexture(maxAniso);
    this.towerTex = createBuildingFacadeTexture('tower', maxAniso);
    this.brickTex = createBuildingFacadeTexture('brick', maxAniso);
    this.warehouseTex = createBuildingFacadeTexture('warehouse', maxAniso);
    this.sharedTextures.add(this.asphaltTex);
    this.sharedTextures.add(this.towerTex);
    this.sharedTextures.add(this.brickTex);
    this.sharedTextures.add(this.warehouseTex);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b1326');
    this.scene.fog = new THREE.FogExp2('#0b1326', 0.0028);

    // Studio IBL environment so high-metalness finishes & glass reflect naturally
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight('#bae6fd', '#1e293b', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff7ed', 2.2);
    this.sunLight.position.copy(this.sunOffset);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 240;
    this.sunLight.shadow.camera.left = -this.shadowFrustumHalf;
    this.sunLight.shadow.camera.right = this.shadowFrustumHalf;
    this.sunLight.shadow.camera.top = this.shadowFrustumHalf;
    this.sunLight.shadow.camera.bottom = -this.shadowFrustumHalf;
    this.sunLight.shadow.bias = -0.00015;
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.shadow.radius = 2;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.camera1 = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 650);
    this.camera2 = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 650);

    // City infinite asphalt base plane (follows snapped grid center)
    this.cityGround = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshStandardMaterial({
        color: '#1f2836',
        map: this.asphaltTex,
        roughness: 0.9,
        metalness: 0.06,
      })
    );
    this.asphaltTex.repeat.set(60, 60);
    this.cityGround.rotation.x = -Math.PI / 2;
    this.cityGround.position.y = 0;
    this.cityGround.receiveShadow = true;
    this.cityRoot.add(this.cityGround);
    this.cityRoot.visible = false;

    // Procedural Golden-Hour & Biome Sky Dome Shader
    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0.55, 0.24, 0.79).normalize() },
      uZenithColor: { value: new THREE.Color('#1e4b7a') },
      uMidSkyColor: { value: new THREE.Color('#c26e4f') },
      uHorizonColor: { value: new THREE.Color('#fbbf6a') },
      uSunColor: { value: new THREE.Color('#fff5cc') },
      uSunGlow: { value: 1.0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform float uSunGlow;
        varying vec3 vLocalDir;
        void main() {
          vec3 dir = normalize(vLocalDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.28, h));
          sky = mix(sky, uZenithColor, smoothstep(0.22, 0.88, h));

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float hazeGlow = pow(sunDot, 5.0) * 0.45 * uSunGlow;
          float halo = pow(sunDot, 48.0) * 0.75 * uSunGlow;
          float disc = smoothstep(0.9965, 0.9992, sunDot) * 1.45 * uSunGlow;
          sky += uSunColor * (hazeGlow + halo + disc);

          // Warm horizon mist band
          float horizonMist = exp(-abs(dir.y) * 11.0);
          sky = mix(sky, uHorizonColor * 1.08, horizonMist * 0.38);

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 24, 16), skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    this.scene.add(this.trackRoot);
    this.scene.add(this.cityRoot);
    this.scene.add(this.racersRoot);

    // Pooled instanced skid marks
    const skidGeom = new THREE.PlaneGeometry(1.1, 1.9);
    skidGeom.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: '#090d16',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeom, skidMat, MAX_SKID_INSTANCES);
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.count = 0;
    this.scene.add(this.skidMesh);

    // Pooled instanced particles
    const partGeom = new THREE.SphereGeometry(0.42, 8, 6);
    const partMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.82,
    });
    this.particleMesh = new THREE.InstancedMesh(partGeom, partMat, MAX_PARTICLE_INSTANCES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);

    this.resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    preloadCarModels();
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
  }

  afterDraw(callback: FrameRequestCallback): void {
    if (this.disposed) return;
    if (!this.isSoftwareGl) {
      requestAnimationFrame(callback);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status === gl.WAIT_FAILED || status === gl.CONDITION_SATISFIED || status === gl.ALREADY_SIGNALED) {
            gl.deleteSync(sync);
            window.setTimeout(() => {
              if (!this.disposed) requestAnimationFrame(callback);
            }, 80);
          } else {
            window.setTimeout(poll, 16);
          }
        };
        window.setTimeout(poll, 0);
        return;
      }
    }
    window.setTimeout(() => {
      if (!this.disposed) requestAnimationFrame(callback);
    }, 80);
  }

  private applyAtmosphere(modeKey: string, theme?: TrackTheme): void {
    if (this.currentAtmosphereKey === modeKey) return;
    this.currentAtmosphereKey = modeKey;

    let skyHex = '#1c3252';
    let fogDensity = 0.0022;
    let hemiSky = '#bae6fd';
    let hemiGround = '#1e293b';
    let hemiInt = 0.9;
    let sunColor = '#fff7ed';
    let sunInt = 2.2;

    if (modeKey === 'city') {
      skyHex = '#0c182e';
      fogDensity = 0.0032;
      hemiSky = '#7dd3fc';
      hemiGround = '#1e293b';
      hemiInt = 0.85;
      sunColor = '#e2e8f0';
      sunInt = 1.65;
      this.skyUniforms.uZenithColor.value.set('#050a18');
      this.skyUniforms.uMidSkyColor.value.set('#0d1b35');
      this.skyUniforms.uHorizonColor.value.set('#1a2b4c');
      this.skyUniforms.uSunColor.value.set('#bae6fd');
      this.skyUniforms.uSunGlow.value = 0.45;
      this.skyUniforms.uSunDir.value.set(0.45, 0.35, -0.75).normalize();
    } else if (theme === 'horizon') {
      skyHex = '#e69f68';
      fogDensity = 0.00145;
      hemiSky = '#fde68a';
      hemiGround = '#7c2d12';
      hemiInt = 1.1;
      sunColor = '#ffe4b5';
      sunInt = 2.95;
      this.skyUniforms.uZenithColor.value.set('#1f5185');
      this.skyUniforms.uMidSkyColor.value.set('#cf724d');
      this.skyUniforms.uHorizonColor.value.set('#fbd089');
      this.skyUniforms.uSunColor.value.set('#fff4cc');
      this.skyUniforms.uSunGlow.value = 1.15;
      this.skyUniforms.uSunDir.value.set(0.55, 0.21, 0.81).normalize();
    } else if (theme === 'desert') {
      skyHex = '#b5673d';
      fogDensity = 0.0019;
      hemiSky = '#fed7aa';
      hemiGround = '#7c2d12';
      hemiInt = 0.95;
      sunColor = '#ffedd5';
      sunInt = 2.55;
      this.skyUniforms.uZenithColor.value.set('#284b73');
      this.skyUniforms.uMidSkyColor.value.set('#b85d37');
      this.skyUniforms.uHorizonColor.value.set('#f6b475');
      this.skyUniforms.uSunColor.value.set('#fff3c4');
      this.skyUniforms.uSunGlow.value = 1.0;
      this.skyUniforms.uSunDir.value.set(0.58, 0.25, 0.77).normalize();
    } else if (theme === 'night') {
      skyHex = '#070e20';
      fogDensity = 0.003;
      hemiSky = '#38bdf8';
      hemiGround = '#0f172a';
      hemiInt = 0.82;
      sunColor = '#bae6fd';
      sunInt = 1.5;
      this.skyUniforms.uZenithColor.value.set('#020612');
      this.skyUniforms.uMidSkyColor.value.set('#0a1530');
      this.skyUniforms.uHorizonColor.value.set('#112447');
      this.skyUniforms.uSunColor.value.set('#7dd3fc');
      this.skyUniforms.uSunGlow.value = 0.4;
      this.skyUniforms.uSunDir.value.set(-0.4, 0.35, -0.8).normalize();
    } else if (theme === 'snow') {
      skyHex = '#59748f';
      fogDensity = 0.0023;
      hemiSky = '#e0f2fe';
      hemiGround = '#475569';
      hemiInt = 1.05;
      sunColor = '#f8fafc';
      sunInt = 2.2;
      this.skyUniforms.uZenithColor.value.set('#2b4a6f');
      this.skyUniforms.uMidSkyColor.value.set('#6381a1');
      this.skyUniforms.uHorizonColor.value.set('#cbd5e1');
      this.skyUniforms.uSunColor.value.set('#ffffff');
      this.skyUniforms.uSunGlow.value = 0.85;
      this.skyUniforms.uSunDir.value.set(0.5, 0.32, 0.78).normalize();
    } else if (theme === 'coastal') {
      skyHex = '#4fa1c7';
      fogDensity = 0.0017;
      hemiSky = '#e0f2fe';
      hemiGround = '#0c4a6e';
      hemiInt = 1.02;
      sunColor = '#fef9c3';
      sunInt = 2.65;
      this.skyUniforms.uZenithColor.value.set('#0f4d87');
      this.skyUniforms.uMidSkyColor.value.set('#4492bd');
      this.skyUniforms.uHorizonColor.value.set('#fde0a8');
      this.skyUniforms.uSunColor.value.set('#fffbeb');
      this.skyUniforms.uSunGlow.value = 1.0;
      this.skyUniforms.uSunDir.value.set(0.52, 0.27, 0.8).normalize();
    } else if (theme === 'championship') {
      skyHex = '#23183d';
      fogDensity = 0.0024;
      hemiSky = '#c4b5fd';
      hemiGround = '#1e1b4b';
      hemiInt = 0.92;
      sunColor = '#fde68a';
      sunInt = 1.95;
      this.skyUniforms.uZenithColor.value.set('#0e0a24');
      this.skyUniforms.uMidSkyColor.value.set('#301b52');
      this.skyUniforms.uHorizonColor.value.set('#a84d69');
      this.skyUniforms.uSunColor.value.set('#fde68a');
      this.skyUniforms.uSunGlow.value = 0.85;
      this.skyUniforms.uSunDir.value.set(0.5, 0.2, 0.84).normalize();
    } else {
      // parkland
      skyHex = '#598bb5';
      fogDensity = 0.0017;
      hemiSky = '#bae6fd';
      hemiGround = '#14532d';
      hemiInt = 0.98;
      sunColor = '#fffbeb';
      sunInt = 2.45;
      this.skyUniforms.uZenithColor.value.set('#1d4f82');
      this.skyUniforms.uMidSkyColor.value.set('#5e8ab0');
      this.skyUniforms.uHorizonColor.value.set('#f5c98e');
      this.skyUniforms.uSunColor.value.set('#fff8d6');
      this.skyUniforms.uSunGlow.value = 0.95;
      this.skyUniforms.uSunDir.value.set(0.54, 0.26, 0.8).normalize();
    }

    this.scene.background = new THREE.Color(skyHex);
    this.scene.fog = new THREE.FogExp2(skyHex, fogDensity);
    this.hemiLight.color.set(hemiSky);
    this.hemiLight.groundColor.set(hemiGround);
    this.hemiLight.intensity = hemiInt;
    this.sunLight.color.set(sunColor);
    this.sunLight.intensity = sunInt;

    // Align directional shadow azimuth with sky sun direction while maintaining crisp shadow elevation
    const sd = this.skyUniforms.uSunDir.value;
    const horizLen = Math.hypot(sd.x, sd.z) || 1;
    const horizSpan = 76;
    this.sunOffset.set((sd.x / horizLen) * horizSpan, 72, (sd.z / horizLen) * horizSpan);
  }

  private updateSunLightForTarget(tx: number, tz: number): void {
    _sunDir.copy(this.sunOffset).normalize();
    _sunRight.crossVectors(_sunUpWorld, _sunDir).normalize();
    _sunUp.crossVectors(_sunDir, _sunRight).normalize();

    const texelSize = (this.shadowFrustumHalf * 2) / 2048;
    _tmpPos.set(tx, 0, tz);
    const u = Math.round(_tmpPos.dot(_sunRight) / texelSize) * texelSize;
    const v = Math.round(_tmpPos.dot(_sunUp) / texelSize) * texelSize;
    const d = _tmpPos.dot(_sunDir);

    _snappedTarget
      .set(0, 0, 0)
      .addScaledVector(_sunRight, u)
      .addScaledVector(_sunUp, v)
      .addScaledVector(_sunDir, d);

    this.sunLight.target.position.copy(_snappedTarget);
    this.sunLight.position.copy(_snappedTarget).add(this.sunOffset);
    this.sunLight.target.updateMatrixWorld();
  }

  private ensureTrackBuilt(track: TrackData): void {
    if (this.currentTrackId === track.id) return;
    this.currentTrackId = track.id;

    // Dispose old track meshes & destructible state
    this.destructibles = [];
    while (this.trackRoot.children.length > 0) {
      const child = this.trackRoot.children[0];
      this.trackRoot.remove(child);
      disposeObjectTree(child, this.sharedTextures);
    }

    const style = track.style;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const cx = ((track.bounds.minX + track.bounds.maxX) * 0.5) * WORLD_SCALE;
    const cz = ((track.bounds.minY + track.bounds.maxY) * 0.5) * WORLD_SCALE;

    if (style.theme === 'horizon') {
      this.buildHorizonTerrainAndOcean(cx, cz);
    } else {
      // Vast biome ground plane
      const groundMat = new THREE.MeshStandardMaterial({
        color: style.turfColor,
        roughness: style.theme === 'coastal' ? 0.25 : 0.92,
        metalness: style.theme === 'coastal' ? 0.35 : 0.04,
      });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(920, 920), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(cx, 0, cz);
      ground.receiveShadow = true;
      this.trackRoot.add(ground);
    }

    const hw = TRACK_HALF_WIDTH * WORLD_SCALE;

    // Optional biome outer deck
    if (style.theme === 'coastal') {
      const sandRibbon = new THREE.Mesh(
        buildClosedRibbonGeometry(track, -(hw + 6.4), hw + 6.4, 0.015),
        new THREE.MeshStandardMaterial({ color: '#c29553', roughness: 0.9 })
      );
      sandRibbon.receiveShadow = true;
      this.trackRoot.add(sandRibbon);
    } else if (style.theme === 'snow') {
      const snowRibbon = new THREE.Mesh(
        buildClosedRibbonGeometry(track, -(hw + 4.4), hw + 4.4, 0.015),
        new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85 })
      );
      snowRibbon.receiveShadow = true;
      this.trackRoot.add(snowRibbon);
    }

    // Runoff shoulder
    const shoulderMesh = new THREE.Mesh(
      buildClosedRibbonGeometry(track, -(hw + 2.3), hw + 2.3, 0.025),
      new THREE.MeshStandardMaterial({ color: style.shoulderColor, roughness: 0.88 })
    );
    shoulderMesh.receiveShadow = true;
    this.trackRoot.add(shoulderMesh);

    // Alternating left & right kerbs
    const kerbTex = createKerbTexture(style.kerbA, style.kerbB, maxAniso);
    const kerbMat = new THREE.MeshStandardMaterial({
      map: kerbTex,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const leftKerb = new THREE.Mesh(
      buildClosedRibbonGeometry(track, -(hw + 1.05), -hw, 0.036, 4.5),
      kerbMat
    );
    const rightKerb = new THREE.Mesh(
      buildClosedRibbonGeometry(track, hw, hw + 1.05, 0.036, 4.5),
      kerbMat
    );
    leftKerb.receiveShadow = true;
    rightKerb.receiveShadow = true;
    this.trackRoot.add(leftKerb, rightKerb);

    // Main asphalt tarmac
    const trackAsphaltTex = this.asphaltTex.clone();
    trackAsphaltTex.needsUpdate = true;
    trackAsphaltTex.repeat.set(1, 3);
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: style.asphaltColor,
      map: trackAsphaltTex,
      roughness: 0.84,
      metalness: 0.06,
    });
    const roadMesh = new THREE.Mesh(
      buildClosedRibbonGeometry(track, -hw, hw, 0.04, 16),
      asphaltMat
    );
    roadMesh.receiveShadow = true;
    this.trackRoot.add(roadMesh);

    // Darker racing groove
    const grooveMesh = new THREE.Mesh(
      buildClosedRibbonGeometry(track, -hw * 0.68, hw * 0.68, 0.046),
      new THREE.MeshStandardMaterial({
        color: style.grooveColor,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        roughness: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    grooveMesh.receiveShadow = true;
    this.trackRoot.add(grooveMesh);

    // Dashed center line
    const dashTex = createDashedLineTexture('#f8fafc', maxAniso);
    const centerLineMat = new THREE.MeshBasicMaterial({
      map: dashTex,
      transparent: true,
      depthWrite: false,
      opacity: style.theme === 'desert' || style.theme === 'championship' ? 0.55 : 0.4,
      color: style.theme === 'desert' || style.theme === 'championship' ? '#fbbf24' : '#ffffff',
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const centerLine = new THREE.Mesh(
      buildClosedRibbonGeometry(track, -0.18, 0.18, 0.055, 6),
      centerLineMat
    );
    this.trackRoot.add(centerLine);

    // Low trackside guardrail walls on night / championship / alpine circuits
    if (style.theme === 'night' || style.theme === 'championship' || style.theme === 'snow') {
      const wallColor =
        style.theme === 'night' ? '#0ea5e9' : style.theme === 'championship' ? '#e11d48' : '#64748b';
      const wallMat = new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.5,
        metalness: 0.55,
      });
      const outerWall = new THREE.Mesh(
        buildClosedBarrierWall(track, hw + 2.5, 0.72, 0.42),
        wallMat
      );
      outerWall.castShadow = true;
      outerWall.receiveShadow = true;
      this.trackRoot.add(outerWall);

      const accentStrip = new THREE.Mesh(
        buildClosedRibbonGeometry(track, hw + 2.28, hw + 2.72, 0.73),
        new THREE.MeshStandardMaterial({
          color: wallColor,
          emissive: wallColor,
          emissiveIntensity: style.theme === 'night' ? 0.7 : 0.35,
        })
      );
      this.trackRoot.add(accentStrip);
    }

    // Start / Finish Checkered Strip + 3D Overhead Gantry
    const s0 = track.segments[0];
    const startGroup = new THREE.Group();
    startGroup.position.set(s0.x * WORLD_SCALE, 0, s0.y * WORLD_SCALE);
    startGroup.rotation.y = -Math.atan2(s0.ty, s0.tx);

    const checkTex = createCheckerTexture(12, 2, maxAniso);
    const checkStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, hw * 2),
      new THREE.MeshStandardMaterial({
        map: checkTex,
        roughness: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    checkStrip.rotation.x = -Math.PI / 2;
    checkStrip.position.y = 0.06;
    startGroup.add(checkStrip);

    // Gantry pillars + banner
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.7,
      roughness: 0.35,
    });
    const pillarGeom = new THREE.BoxGeometry(0.65, 6.2, 0.65);
    const leftPillar = new THREE.Mesh(pillarGeom, steelMat);
    leftPillar.position.set(0, 3.1, -(hw + 1.3));
    leftPillar.castShadow = true;
    leftPillar.receiveShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeom, steelMat);
    rightPillar.position.set(0, 3.1, hw + 1.3);
    rightPillar.castShadow = true;
    rightPillar.receiveShadow = true;

    const bannerMat = new THREE.MeshStandardMaterial({
      map: createCheckerTexture(18, 2, maxAniso),
      emissive: '#ffffff',
      emissiveIntensity: 0.14,
      roughness: 0.35,
    });
    const crossBeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 1.35, hw * 2 + 3.2),
      bannerMat
    );
    crossBeam.position.set(0, 5.7, 0);
    crossBeam.castShadow = true;
    crossBeam.receiveShadow = true;
    startGroup.add(leftPillar, rightPillar, crossBeam);
    this.trackRoot.add(startGroup);

    // Instanced 3D Biome Props, Jump Ramps, Drift Zone Arches, and Destructibles
    this.buildTrackBiomeProps(track);
    this.buildRampsAndDriftZones(track, maxAniso);
    this.buildDestructibles(track);
  }

  private buildHorizonTerrainAndOcean(cx: number, cz: number): void {
    const geom = new THREE.PlaneGeometry(960, 960, 68, 68);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const cDesert = new THREE.Color('#a84d27');
    const cJungle = new THREE.Color('#1d5e2c');
    const cCoast = new THREE.Color('#d6ae6c');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      const px = wx / WORLD_SCALE;
      const py = wz / WORLD_SCALE;

      // Smooth biome transitions across Red-Rock Canyon (NW), Lush Jungle (NE), Golden Coast (South)
      const tJungle = THREE.MathUtils.smoothstep(px, 1280, 1760);
      const tCoast = THREE.MathUtils.smoothstep(py, 1060, 1380);
      cTmp.copy(cDesert).lerp(cJungle, tJungle).lerp(cCoast, tCoast);

      const grain = ((Math.sin(wx * 0.09) + Math.cos(wz * 0.09)) * 0.5) * 0.035;
      colors[i * 3] = Math.max(0, Math.min(1, cTmp.r + grain));
      colors[i * 3 + 1] = Math.max(0, Math.min(1, cTmp.g + grain * 0.8));
      colors[i * 3 + 2] = Math.max(0, Math.min(1, cTmp.b + grain * 0.6));
    }
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.04,
    });
    const terrain = new THREE.Mesh(geom, terrainMat);
    terrain.position.set(cx, 0, cz);
    terrain.receiveShadow = true;
    this.trackRoot.add(terrain);

    // Reflective Southern Ocean Water with subtle animated sunlight ripples
    const waterGeom = new THREE.PlaneGeometry(960, 340, 40, 16);
    waterGeom.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#0369a1',
      metalness: 0.48,
      roughness: 0.09,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.94,
    });
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = this.waterUniforms.uWaterTime;
      shader.vertexShader = `uniform float uWaterTime;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed.y += sin(transformed.x * 0.14 + uWaterTime * 2.1) * 0.14 + cos(transformed.z * 0.18 + uWaterTime * 1.6) * 0.1;`
      );
    };
    const ocean = new THREE.Mesh(waterGeom, waterMat);
    ocean.position.set(cx, 0.02, 362);
    ocean.receiveShadow = true;
    this.trackRoot.add(ocean);

    // Shoreline foam strip along the coast
    const foam = new THREE.Mesh(
      new THREE.PlaneGeometry(960, 4.2),
      new THREE.MeshBasicMaterial({
        color: '#e0f2fe',
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(cx, 0.03, 192);
    this.trackRoot.add(foam);
  }

  private buildRampsAndDriftZones(track: TrackData, maxAniso: number): void {
    const rampTex = createRampChevronTexture(maxAniso);
    const deckMat = new THREE.MeshStandardMaterial({
      map: rampTex,
      roughness: 0.45,
      metalness: 0.35,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.65,
      roughness: 0.38,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });

    for (const ramp of track.ramps) {
      const rLen = ramp.length * WORLD_SCALE;
      const rWidth = ramp.halfWidth * 2 * WORLD_SCALE;
      const rHeight = ramp.height * WORLD_SCALE;

      const rampGroup = new THREE.Group();
      rampGroup.position.set(ramp.x * WORLD_SCALE, 0.04, ramp.y * WORLD_SCALE);
      rampGroup.rotation.y = -Math.atan2(ramp.ty, ramp.tx);

      // Wedge structural base
      const shape = new THREE.Shape();
      shape.moveTo(-rLen * 0.5, 0);
      shape.lineTo(rLen * 0.5, 0);
      shape.lineTo(rLen * 0.5, rHeight);
      shape.closePath();
      const wedgeGeom = new THREE.ExtrudeGeometry(shape, {
        depth: rWidth,
        bevelEnabled: false,
      });
      wedgeGeom.translate(0, 0, -rWidth * 0.5);
      const wedge = new THREE.Mesh(wedgeGeom, frameMat);
      wedge.castShadow = true;
      wedge.receiveShadow = true;
      rampGroup.add(wedge);

      // Chevron deck surface sloped accurately along top face
      const slopeLen = Math.hypot(rLen, rHeight);
      const slopeAng = Math.atan2(rHeight, rLen);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.14, rWidth - 0.3), deckMat);
      deck.position.set(0, rHeight * 0.5 + 0.04, 0);
      deck.rotation.z = slopeAng;
      deck.castShadow = true;
      deck.receiveShadow = true;
      rampGroup.add(deck);

      // Glowing amber side guide rails
      for (const zSide of [-rWidth * 0.48, rWidth * 0.48]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.22, 0.22), railMat);
        rail.position.set(0, rHeight * 0.5 + 0.16, zSide);
        rail.rotation.z = slopeAng;
        rail.castShadow = true;
        rampGroup.add(rail);
      }

      this.trackRoot.add(rampGroup);
    }

    // Drift Zone roadside pylons & overhead gate markers
    const pylonSteelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7, roughness: 0.35 });
    const startGlowMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const endGlowMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const hw = TRACK_HALF_WIDTH * WORLD_SCALE + 1.4;

    for (const dz of track.driftZones) {
      const gates = [
        { seg: track.segments[dz.startSeg], mat: startGlowMat },
        { seg: track.segments[dz.endSeg], mat: endGlowMat },
      ];
      for (const gate of gates) {
        if (!gate.seg) continue;
        const gGroup = new THREE.Group();
        gGroup.position.set(gate.seg.x * WORLD_SCALE, 0, gate.seg.y * WORLD_SCALE);
        gGroup.rotation.y = -Math.atan2(gate.seg.ty, gate.seg.tx);

        for (const zOff of [-hw, hw]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.4, 0.45), pylonSteelMat);
          post.position.set(0, 2.2, zOff);
          post.castShadow = true;
          post.receiveShadow = true;
          const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 0.55), gate.mat);
          beacon.position.set(0, 3.8, zOff);
          beacon.castShadow = true;
          gGroup.add(post, beacon);
        }
        const archBar = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.32, hw * 2 + 0.6), gate.mat);
        archBar.position.set(0, 4.45, 0);
        archBar.castShadow = true;
        gGroup.add(archBar);
        this.trackRoot.add(gGroup);
      }
    }
  }

  private buildDestructibles(track: TrackData): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.88 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.85 });
    const cactusMat = new THREE.MeshStandardMaterial({ color: '#4d7c0f', roughness: 0.82 });
    const crateMat = new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.78 });
    const strapMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.4 });

    for (const prop of track.destructibles) {
      const g = new THREE.Group();
      const bx = prop.x * WORLD_SCALE;
      const bz = prop.y * WORLD_SCALE;
      g.position.set(bx, 0, bz);
      g.rotation.y = -prop.rot;

      if (prop.kind === 'fence') {
        const postL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), woodMat);
        postL.position.set(-0.95, 0.72, 0);
        postL.castShadow = true;
        const postR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), woodMat);
        postR.position.set(0.95, 0.72, 0);
        postR.castShadow = true;
        const railTop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.12), railMat);
        railTop.position.set(0, 1.15, 0);
        railTop.castShadow = true;
        const railBot = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.12), railMat);
        railBot.position.set(0, 0.62, 0);
        railBot.castShadow = true;
        g.add(postL, postR, railTop, railBot);
      } else if (prop.kind === 'cactus') {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 2.5, 8), cactusMat);
        stem.position.set(0, 1.25, 0);
        stem.castShadow = true;
        const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 1.05, 7), cactusMat);
        armL.position.set(-0.42, 1.45, 0);
        armL.rotation.z = 0.55;
        armL.castShadow = true;
        const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.95, 7), cactusMat);
        armR.position.set(0.42, 1.25, 0);
        armR.rotation.z = -0.52;
        armR.castShadow = true;
        g.add(stem, armL, armR);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), crateMat);
        box.position.set(0, 0.75, 0);
        box.castShadow = true;
        const bandA = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.18, 1.56), strapMat);
        bandA.position.set(0, 1.22, 0);
        const bandB = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.18, 1.56), strapMat);
        bandB.position.set(0, 0.32, 0);
        g.add(box, bandA, bandB);
      }

      this.trackRoot.add(g);
      this.destructibles.push({
        prop,
        group: g,
        baseX: bx,
        baseZ: bz,
        hit: false,
        respawnTimer: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: -prop.rot,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
      });
    }
  }

  private updateDestructibles(
    racers: RacerState[],
    inRace: boolean,
    dt: number,
    onSmashProp?: (racerId: string, kind: DestructibleProp['kind']) => void
  ): void {
    if (this.destructibles.length === 0) return;

    for (const d of this.destructibles) {
      if (!d.hit) {
        if (!inRace) continue;
        for (const r of racers) {
          if (r.z > 18) continue;
          const dx = d.baseX - r.x * WORLD_SCALE;
          const dz = d.baseZ - r.y * WORLD_SCALE;
          if (dx * dx + dz * dz < 4.6) {
            d.hit = true;
            d.respawnTimer = 16;
            const spd = Math.hypot(r.vx, r.vy) * WORLD_SCALE;
            const len = Math.max(0.1, Math.hypot(dx, dz));
            d.vx = r.vx * WORLD_SCALE * 1.15 + (dx / len) * (4 + spd * 0.25);
            d.vz = r.vy * WORLD_SCALE * 1.15 + (dz / len) * (4 + spd * 0.25);
            d.vy = 6.5 + Math.min(12, spd * 0.28);
            d.vrx = (Math.random() - 0.5) * 14;
            d.vry = (Math.random() - 0.5) * 14;
            d.vrz = (Math.random() - 0.5) * 14;
            onSmashProp?.(r.id, d.prop.kind);
            break;
          }
        }
      } else {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) {
          d.hit = false;
          d.group.visible = true;
          d.group.position.set(d.baseX, 0, d.baseZ);
          d.group.rotation.set(0, -d.prop.rot, 0);
          continue;
        }
        d.vy -= 26 * dt;
        d.group.position.x += d.vx * dt;
        d.group.position.y += d.vy * dt;
        d.group.position.z += d.vz * dt;
        if (d.group.position.y < 0) {
          d.group.position.y = 0;
          d.vy = Math.abs(d.vy) * 0.35;
          d.vx *= 0.72;
          d.vz *= 0.72;
        }
        d.group.rotation.x += d.vrx * dt;
        d.group.rotation.y += d.vry * dt;
        d.group.rotation.z += d.vrz * dt;
        if (d.respawnTimer < 1.2) {
          d.group.visible = Math.floor(d.respawnTimer * 10) % 2 === 0;
        }
      }
    }
  }

  private buildTrackBiomeProps(track: TrackData): void {
    const primaryTrees = track.trees.filter((t) => t.kind === 'primary');
    const secondaryTrees = track.trees.filter((t) => t.kind === 'secondary');
    const theme = track.style.theme;

    const makeMat = (color: string, roughness = 0.8, metalness = 0.08, emissive?: string) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        emissive: emissive || '#000000',
        emissiveIntensity: emissive ? 1.1 : 0,
      });

    if (theme === 'horizon') {
      const canyonTrees = track.trees.filter((t) => getHorizonBiomeName(t.x, t.y) === 'Red-Rock Canyon');
      const jungleTrees = track.trees.filter((t) => getHorizonBiomeName(t.x, t.y) === 'Lush Jungle');
      const coastTrees = track.trees.filter((t) => getHorizonBiomeName(t.x, t.y) === 'Golden Coast');

      // 1. Red-Rock Canyon: Saguaro cacti + Tiered flat-top mesas
      const canyonCacti = canyonTrees.filter((t) => t.kind === 'primary');
      const canyonMesas = canyonTrees.filter((t) => t.kind === 'secondary');
      if (canyonCacti.length > 0) {
        const cactusMat = makeMat('#4d7c0f', 0.84);
        const trunkG = new THREE.CylinderGeometry(0.32, 0.38, 3.8, 8);
        const armG = new THREE.CylinderGeometry(0.22, 0.24, 1.6, 7);
        const trunks = new THREE.InstancedMesh(trunkG, cactusMat, canyonCacti.length);
        const arms = new THREE.InstancedMesh(armG, cactusMat, canyonCacti.length);
        trunks.castShadow = true;
        trunks.receiveShadow = true;
        arms.castShadow = true;
        arms.receiveShadow = true;
        canyonCacti.forEach((t, i) => {
          const s = t.r / 24;
          _tmpPos.set(t.x * WORLD_SCALE, 1.9 * s, t.y * WORLD_SCALE);
          _tmpEuler.set(0, (i * 1.7) % (Math.PI * 2), 0);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s, s, s);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          trunks.setMatrixAt(i, _tmpMatrix);

          _tmpPos.set(t.x * WORLD_SCALE + Math.cos(i) * 0.56 * s, 2.3 * s, t.y * WORLD_SCALE + Math.sin(i) * 0.56 * s);
          _tmpEuler.set(0, (i * 1.7) % (Math.PI * 2), 0.48);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          arms.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(trunks);
        finalizeInstancedMesh(arms);
        this.trackRoot.add(trunks, arms);
      }
      if (canyonMesas.length > 0) {
        const rockBaseG = new THREE.CylinderGeometry(2.6, 3.8, 3.4, 7);
        const rockCapG = new THREE.CylinderGeometry(1.7, 2.5, 2.2, 7);
        const bases = new THREE.InstancedMesh(rockBaseG, makeMat('#9a3412', 0.92), canyonMesas.length);
        const caps = new THREE.InstancedMesh(rockCapG, makeMat('#c2410c', 0.9), canyonMesas.length);
        bases.castShadow = true;
        bases.receiveShadow = true;
        caps.castShadow = true;
        caps.receiveShadow = true;
        canyonMesas.forEach((t, i) => {
          const s = (t.r / 22) * 1.35;
          _tmpPos.set(t.x * WORLD_SCALE, 1.7 * s, t.y * WORLD_SCALE);
          _tmpEuler.set(0, i * 0.9, 0);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s, s, s);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          bases.setMatrixAt(i, _tmpMatrix);

          _tmpPos.set(t.x * WORLD_SCALE, 4.3 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          caps.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(bases);
        finalizeInstancedMesh(caps);
        this.trackRoot.add(bases, caps);
      }

      // 2. Lush Jungle: Palms + Ancient Mayan Stone Temple Ruins (synced 1:1 with track.obstacles)
      const junglePalms = jungleTrees.filter((t) => t.kind === 'primary');
      if (junglePalms.length > 0) {
        const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.34, 4.8, 7), makeMat('#78350f'), junglePalms.length);
        const crowns = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.8, 0), makeMat('#15803d', 0.85), junglePalms.length);
        trunks.castShadow = true;
        trunks.receiveShadow = true;
        crowns.castShadow = true;
        crowns.receiveShadow = true;
        junglePalms.forEach((t, i) => {
          const s = t.r / 22;
          _tmpEuler.set(0.06, i * 1.3, 0.05);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s, s, s);
          _tmpPos.set(t.x * WORLD_SCALE, 2.4 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          trunks.setMatrixAt(i, _tmpMatrix);

          _tmpScale.set(s * 1.35, s * 0.52, s * 1.35);
          _tmpPos.set(t.x * WORLD_SCALE, 4.7 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          crowns.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(trunks);
        finalizeInstancedMesh(crowns);
        this.trackRoot.add(trunks, crowns);
      }
      // Composite Stepped Mayan Stone Temple Ruins built directly from shared track.obstacles
      const stoneMat = makeMat('#78716c', 0.92);
      const mossMat = makeMat('#3f6212', 0.9);
      for (const obs of track.obstacles) {
        if (obs.kind !== 'temple') continue;
        const w1 = obs.halfW * 2 * WORLD_SCALE;
        const ruin = new THREE.Group();
        ruin.position.set(obs.x * WORLD_SCALE, 0, obs.y * WORLD_SCALE);
        const tier1 = new THREE.Mesh(new THREE.BoxGeometry(w1, 2.4, w1), stoneMat);
        tier1.position.y = 1.2;
        tier1.castShadow = true;
        tier1.receiveShadow = true;
        const tier2 = new THREE.Mesh(new THREE.BoxGeometry(w1 * 0.72, 2.4, w1 * 0.72), stoneMat);
        tier2.position.y = 3.6;
        tier2.castShadow = true;
        tier2.receiveShadow = true;
        const tier3 = new THREE.Mesh(new THREE.BoxGeometry(w1 * 0.45, 2.2, w1 * 0.45), stoneMat);
        tier3.position.y = 5.9;
        tier3.castShadow = true;
        tier3.receiveShadow = true;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w1 * 0.48, 0.35, w1 * 0.48), mossMat);
        cap.position.y = 7.15;
        cap.castShadow = true;
        cap.receiveShadow = true;
        ruin.add(tier1, tier2, tier3, cap);
        for (const px of [-2.4, 2.4]) {
          for (const pz of [-2.4, 2.4]) {
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 2.2, 8), stoneMat);
            col.position.set(px, 8.2, pz);
            col.castShadow = true;
            col.receiveShadow = true;
            ruin.add(col);
          }
        }
        this.trackRoot.add(ruin);
      }

      // 3. Golden Coast: Coastal palms & colorful beach umbrellas with stone table bases
      const coastPalms = coastTrees.filter((t) => t.kind === 'primary');
      const coastUmbrellas = coastTrees.filter((t) => t.kind === 'secondary');
      if (coastPalms.length > 0) {
        const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.3, 4.4, 7), makeMat('#78350f'), coastPalms.length);
        const crowns = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.55, 0), makeMat('#16a34a'), coastPalms.length);
        trunks.castShadow = true;
        trunks.receiveShadow = true;
        crowns.castShadow = true;
        crowns.receiveShadow = true;
        coastPalms.forEach((t, i) => {
          const s = t.r / 24;
          _tmpEuler.set(0.08, i * 1.4, 0.05);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s, s, s);
          _tmpPos.set(t.x * WORLD_SCALE, 2.2 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          trunks.setMatrixAt(i, _tmpMatrix);
          _tmpScale.set(s * 1.25, s * 0.55, s * 1.25);
          _tmpPos.set(t.x * WORLD_SCALE, 4.3 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          crowns.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(trunks);
        finalizeInstancedMesh(crowns);
        this.trackRoot.add(trunks, crowns);
      }
      if (coastUmbrellas.length > 0) {
        const bases = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.56, 0.65, 8), makeMat('#d6d3d1', 0.78), coastUmbrellas.length);
        const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 6), makeMat('#e2e8f0', 0.4, 0.5), coastUmbrellas.length);
        const tops = new THREE.InstancedMesh(new THREE.ConeGeometry(1.7, 0.9, 8), makeMat('#ffffff', 0.6), coastUmbrellas.length);
        bases.castShadow = true;
        bases.receiveShadow = true;
        poles.castShadow = true;
        poles.receiveShadow = true;
        tops.castShadow = true;
        tops.receiveShadow = true;
        coastUmbrellas.forEach((t, i) => {
          _tmpQuat.identity();
          _tmpScale.set(1, 1, 1);
          _tmpPos.set(t.x * WORLD_SCALE, 0.32, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          bases.setMatrixAt(i, _tmpMatrix);
          _tmpPos.set(t.x * WORLD_SCALE, 1.3, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          poles.setMatrixAt(i, _tmpMatrix);
          _tmpPos.set(t.x * WORLD_SCALE, 2.65, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          tops.setMatrixAt(i, _tmpMatrix);
          tops.setColorAt(i, _tmpColor.set(i % 2 === 0 ? '#f97316' : '#06b6d4'));
        });
        finalizeInstancedMesh(bases);
        finalizeInstancedMesh(poles);
        finalizeInstancedMesh(tops);
        this.trackRoot.add(bases, poles, tops);
      }
      return;
    }

    if (theme === 'desert') {
      if (primaryTrees.length > 0) {
        const cactusMat = makeMat('#4d7c0f', 0.85);
        const trunkGeom = new THREE.CylinderGeometry(0.32, 0.38, 3.6, 8);
        const armGeom = new THREE.CylinderGeometry(0.22, 0.24, 1.5, 7);
        const trunks = new THREE.InstancedMesh(trunkGeom, cactusMat, primaryTrees.length);
        const arms = new THREE.InstancedMesh(armGeom, cactusMat, primaryTrees.length);
        trunks.castShadow = true;
        trunks.receiveShadow = true;
        arms.castShadow = true;
        arms.receiveShadow = true;

        primaryTrees.forEach((t, i) => {
          const s = t.r / 24;
          _tmpPos.set(t.x * WORLD_SCALE, 1.8 * s, t.y * WORLD_SCALE);
          _tmpEuler.set(0, (i * 1.7) % (Math.PI * 2), 0);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s, s, s);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          trunks.setMatrixAt(i, _tmpMatrix);

          _tmpPos.set(t.x * WORLD_SCALE + Math.cos(i) * 0.55 * s, 2.2 * s, t.y * WORLD_SCALE + Math.sin(i) * 0.55 * s);
          _tmpEuler.set(0, (i * 1.7) % (Math.PI * 2), 0.45);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          arms.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(trunks);
        finalizeInstancedMesh(arms);
        this.trackRoot.add(trunks, arms);
      }

      if (secondaryTrees.length > 0) {
        const rockMat = makeMat('#9a3412', 0.92);
        const rockGeom = new THREE.DodecahedronGeometry(1.7, 0);
        const rocks = new THREE.InstancedMesh(rockGeom, rockMat, secondaryTrees.length);
        rocks.castShadow = true;
        rocks.receiveShadow = true;
        secondaryTrees.forEach((t, i) => {
          const s = (t.r / 22) * 1.15;
          _tmpPos.set(t.x * WORLD_SCALE, 0.7 * s, t.y * WORLD_SCALE);
          _tmpEuler.set((i * 0.3) % 1, i * 0.9, 0);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s * 1.3, s * 0.75, s);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          rocks.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(rocks);
        this.trackRoot.add(rocks);
      }
      return;
    }

    if (theme === 'snow') {
      if (primaryTrees.length > 0) {
        const trunkGeom = new THREE.CylinderGeometry(0.24, 0.34, 1.8, 7);
        const pineGeom = new THREE.ConeGeometry(1.45, 3.8, 8);
        const capGeom = new THREE.ConeGeometry(0.95, 1.9, 8);
        const trunks = new THREE.InstancedMesh(trunkGeom, makeMat('#5c4033'), primaryTrees.length);
        const pines = new THREE.InstancedMesh(pineGeom, makeMat('#1e3a5f'), primaryTrees.length);
        const caps = new THREE.InstancedMesh(capGeom, makeMat('#e2e8f0', 0.6), primaryTrees.length);
        trunks.castShadow = true;
        pines.castShadow = true;
        pines.receiveShadow = true;
        caps.castShadow = true;
        caps.receiveShadow = true;

        primaryTrees.forEach((t, i) => {
          const s = t.r / 22;
          _tmpQuat.identity();
          _tmpScale.set(s, s, s);
          _tmpPos.set(t.x * WORLD_SCALE, 0.9 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          trunks.setMatrixAt(i, _tmpMatrix);

          _tmpPos.set(t.x * WORLD_SCALE, 3.0 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          pines.setMatrixAt(i, _tmpMatrix);

          _tmpPos.set(t.x * WORLD_SCALE, 4.3 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          caps.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(trunks);
        finalizeInstancedMesh(pines);
        finalizeInstancedMesh(caps);
        this.trackRoot.add(trunks, pines, caps);
      }
      if (secondaryTrees.length > 0) {
        const bankGeom = new THREE.DodecahedronGeometry(1.6, 1);
        const banks = new THREE.InstancedMesh(bankGeom, makeMat('#cbd5e1', 0.75), secondaryTrees.length);
        banks.castShadow = true;
        banks.receiveShadow = true;
        secondaryTrees.forEach((t, i) => {
          const s = t.r / 22;
          _tmpPos.set(t.x * WORLD_SCALE, 0.45 * s, t.y * WORLD_SCALE);
          _tmpEuler.set(0, i * 0.8, 0);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s * 1.4, s * 0.55, s);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          banks.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(banks);
        this.trackRoot.add(banks);
      }
      return;
    }

    if (theme === 'night') {
      if (primaryTrees.length > 0) {
        const poleGeom = new THREE.CylinderGeometry(0.18, 0.28, 8.2, 8);
        const headGeom = new THREE.BoxGeometry(1.9, 0.7, 0.65);
        const poles = new THREE.InstancedMesh(poleGeom, makeMat('#334155', 0.4, 0.6), primaryTrees.length);
        const heads = new THREE.InstancedMesh(headGeom, makeMat('#e0f2fe', 0.2, 0.1, '#7dd3fc'), primaryTrees.length);
        poles.castShadow = true;
        poles.receiveShadow = true;
        heads.castShadow = true;

        primaryTrees.forEach((t, i) => {
          _tmpEuler.set(0, (i * 0.7) % (Math.PI * 2), 0);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(1, 1, 1);
          _tmpPos.set(t.x * WORLD_SCALE, 4.1, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          poles.setMatrixAt(i, _tmpMatrix);

          _tmpPos.set(t.x * WORLD_SCALE, 8.2, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          heads.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(poles);
        finalizeInstancedMesh(heads);
        this.trackRoot.add(poles, heads);
      }
      if (secondaryTrees.length > 0) {
        const pylonGeom = new THREE.CylinderGeometry(0.45, 0.65, 1.5, 10);
        const pylons = new THREE.InstancedMesh(pylonGeom, makeMat('#06b6d4', 0.3, 0.4, '#0891b2'), secondaryTrees.length);
        pylons.castShadow = true;
        pylons.receiveShadow = true;
        secondaryTrees.forEach((t, i) => {
          _tmpPos.set(t.x * WORLD_SCALE, 0.75, t.y * WORLD_SCALE);
          _tmpQuat.identity();
          _tmpScale.set(1, 1, 1);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          pylons.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(pylons);
        this.trackRoot.add(pylons);
      }
      return;
    }

    if (theme === 'championship') {
      if (primaryTrees.length > 0) {
        const standGeom = new THREE.BoxGeometry(4.2, 2.2, 2.4);
        const roofGeom = new THREE.BoxGeometry(4.4, 0.25, 2.6);
        const stands = new THREE.InstancedMesh(standGeom, makeMat('#312e81', 0.6, 0.3), primaryTrees.length);
        const roofs = new THREE.InstancedMesh(roofGeom, makeMat('#e11d48', 0.4, 0.4), primaryTrees.length);
        stands.castShadow = true;
        stands.receiveShadow = true;
        roofs.castShadow = true;
        roofs.receiveShadow = true;
        primaryTrees.forEach((t, i) => {
          const s = Math.max(0.8, t.r / 26);
          _tmpEuler.set(0, (i * 1.1) % (Math.PI * 2), 0);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s, s, s);
          _tmpPos.set(t.x * WORLD_SCALE, 1.1 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          stands.setMatrixAt(i, _tmpMatrix);

          _tmpPos.set(t.x * WORLD_SCALE, 2.35 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          roofs.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(stands);
        finalizeInstancedMesh(roofs);
        this.trackRoot.add(stands, roofs);
      }
      if (secondaryTrees.length > 0) {
        const pylonGeom = new THREE.CylinderGeometry(0.32, 0.48, 3.6, 8);
        const pylons = new THREE.InstancedMesh(pylonGeom, makeMat('#f43f5e', 0.35, 0.3, '#e11d48'), secondaryTrees.length);
        pylons.castShadow = true;
        secondaryTrees.forEach((t, i) => {
          _tmpPos.set(t.x * WORLD_SCALE, 1.8, t.y * WORLD_SCALE);
          _tmpQuat.identity();
          _tmpScale.set(1, 1, 1);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          pylons.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(pylons);
        this.trackRoot.add(pylons);
      }
      return;
    }

    if (theme === 'coastal') {
      if (primaryTrees.length > 0) {
        const trunkGeom = new THREE.CylinderGeometry(0.18, 0.3, 4.4, 7);
        const crownGeom = new THREE.DodecahedronGeometry(1.55, 0);
        const trunks = new THREE.InstancedMesh(trunkGeom, makeMat('#78350f'), primaryTrees.length);
        const crowns = new THREE.InstancedMesh(crownGeom, makeMat('#15803d'), primaryTrees.length);
        trunks.castShadow = true;
        trunks.receiveShadow = true;
        crowns.castShadow = true;
        crowns.receiveShadow = true;
        primaryTrees.forEach((t, i) => {
          const s = t.r / 24;
          _tmpEuler.set(0.08, i * 1.4, 0.05);
          _tmpQuat.setFromEuler(_tmpEuler);
          _tmpScale.set(s, s, s);
          _tmpPos.set(t.x * WORLD_SCALE, 2.2 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          trunks.setMatrixAt(i, _tmpMatrix);

          _tmpScale.set(s * 1.25, s * 0.55, s * 1.25);
          _tmpPos.set(t.x * WORLD_SCALE, 4.3 * s, t.y * WORLD_SCALE);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          crowns.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(trunks);
        finalizeInstancedMesh(crowns);
        this.trackRoot.add(trunks, crowns);
      }
      if (secondaryTrees.length > 0) {
        const buoyGeom = new THREE.ConeGeometry(0.55, 1.4, 8);
        const buoys = new THREE.InstancedMesh(buoyGeom, makeMat('#f97316', 0.4), secondaryTrees.length);
        buoys.castShadow = true;
        buoys.receiveShadow = true;
        secondaryTrees.forEach((t, i) => {
          _tmpPos.set(t.x * WORLD_SCALE, 0.6, t.y * WORLD_SCALE);
          _tmpQuat.identity();
          _tmpScale.set(1, 1, 1);
          _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
          buoys.setMatrixAt(i, _tmpMatrix);
        });
        finalizeInstancedMesh(buoys);
        this.trackRoot.add(buoys);
      }
      return;
    }

    // Default: Parkland deciduous trees
    const allTrees = track.trees;
    if (allTrees.length > 0) {
      const trunkGeom = new THREE.CylinderGeometry(0.24, 0.34, 2.0, 7);
      const canopyGeom = new THREE.DodecahedronGeometry(1.65, 1);
      const trunks = new THREE.InstancedMesh(trunkGeom, makeMat('#5c4033'), allTrees.length);
      const canopies = new THREE.InstancedMesh(canopyGeom, makeMat('#166534', 0.88), allTrees.length);
      trunks.castShadow = true;
      trunks.receiveShadow = true;
      canopies.castShadow = true;
      canopies.receiveShadow = true;

      allTrees.forEach((t, i) => {
        const s = t.r / 22;
        _tmpEuler.set(0, i * 0.85, 0);
        _tmpQuat.setFromEuler(_tmpEuler);
        _tmpScale.set(s, s, s);
        _tmpPos.set(t.x * WORLD_SCALE, 1.0 * s, t.y * WORLD_SCALE);
        _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
        trunks.setMatrixAt(i, _tmpMatrix);

        _tmpPos.set(t.x * WORLD_SCALE, 3.0 * s, t.y * WORLD_SCALE);
        _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
        canopies.setMatrixAt(i, _tmpMatrix);
        canopies.setColorAt(i, _tmpColor.set(t.shade));
      });
      finalizeInstancedMesh(trunks);
      finalizeInstancedMesh(canopies);
      this.trackRoot.add(trunks, canopies);
    }
  }

  private buildCityChunk(col: number, row: number): THREE.Group {
    const cell: CityCell = getCityCell(col, row);
    const blk = cell.block;
    const chunkGroup = new THREE.Group();

    const bx = blk.x * WORLD_SCALE;
    const bz = blk.y * WORLD_SCALE;
    const bw = blk.w * WORLD_SCALE;
    const bh = blk.h * WORLD_SCALE;
    const bcx = bx + bw * 0.5;
    const bcz = bz + bh * 0.5;

    // Street lane markings on vStreet(col) & hStreet(row) bordering this cell
    const vSt = getCityVStreet(col);
    const hSt = getCityHStreet(row);
    const hNext = getCityHStreet(row + 1);
    const vNext = getCityVStreet(col + 1);

    const yellowLineMat = new THREE.MeshBasicMaterial({
      color: '#eab308',
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const whiteLineMat = new THREE.MeshBasicMaterial({
      color: '#e2e8f0',
      transparent: true,
      opacity: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const addRoadRect = (wx: number, wz: number, ww: number, wd: number, mat: THREE.Material) => {
      if (ww <= 0.05 || wd <= 0.05) return;
      const g = new THREE.PlaneGeometry(ww, wd);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.position.set(wx, 0.025, wz);
      chunkGroup.add(m);
    };

    // Vertical street segment south of intersection (col, row)
    const vyStart = (hSt.pos + hSt.halfW + 24) * WORLD_SCALE;
    const vyEnd = (hNext.pos - hNext.halfW - 24) * WORLD_SCALE;
    const vyLen = vyEnd - vyStart;
    if (vyLen > 1) {
      const vx = vSt.pos * WORLD_SCALE;
      const vMidZ = (vyStart + vyEnd) * 0.5;
      if (vSt.lanes === 4) {
        addRoadRect(vx - 0.25, vMidZ, 0.2, vyLen, yellowLineMat);
        addRoadRect(vx + 0.25, vMidZ, 0.2, vyLen, yellowLineMat);
      } else {
        for (let z = vyStart + 1.5; z < vyEnd - 1.5; z += 4.2) {
          addRoadRect(vx, z, 0.2, 2.0, yellowLineMat);
        }
      }
    }

    // Horizontal street segment east of intersection (col, row)
    const hxStart = (vSt.pos + vSt.halfW + 24) * WORLD_SCALE;
    const hxEnd = (vNext.pos - vNext.halfW - 24) * WORLD_SCALE;
    const hxLen = hxEnd - hxStart;
    if (hxLen > 1) {
      const hz = hSt.pos * WORLD_SCALE;
      const hMidX = (hxStart + hxEnd) * 0.5;
      if (hSt.lanes === 4) {
        addRoadRect(hMidX, hz - 0.25, hxLen, 0.2, yellowLineMat);
        addRoadRect(hMidX, hz + 0.25, hxLen, 0.2, yellowLineMat);
      } else {
        for (let x = hxStart + 1.5; x < hxEnd - 1.5; x += 4.2) {
          addRoadRect(x, hz, 2.0, 0.2, yellowLineMat);
        }
      }
    }

    // Zebra crosswalks at intersection (col, row)
    const ix = vSt.pos * WORLD_SCALE;
    const iz = hSt.pos * WORLD_SCALE;
    const vHalf = vSt.halfW * WORLD_SCALE;
    const hHalf = hSt.halfW * WORLD_SCALE;
    for (let x = ix - vHalf + 1.2; x <= ix + vHalf - 1.2; x += 1.5) {
      addRoadRect(x, iz - hHalf - 1.0, 0.65, 1.3, whiteLineMat);
      addRoadRect(x, iz + hHalf + 1.0, 0.65, 1.3, whiteLineMat);
    }
    for (let z = iz - hHalf + 1.2; z <= iz + hHalf - 1.2; z += 1.5) {
      addRoadRect(ix - vHalf - 1.0, z, 1.3, 0.65, whiteLineMat);
      addRoadRect(ix + vHalf + 1.0, z, 1.3, 0.65, whiteLineMat);
    }

    // Sidewalk Curb Base Pad
    const padGeom = new THREE.BoxGeometry(bw, 0.24, bh);
    const padColor = blk.kind === 'marina' ? '#4b433b' : '#3a4454';
    const padMesh = new THREE.Mesh(
      padGeom,
      new THREE.MeshStandardMaterial({ color: padColor, roughness: 0.9 })
    );
    padMesh.position.set(bcx, 0.12, bcz);
    padMesh.receiveShadow = true;
    chunkGroup.add(padMesh);

    if (blk.kind === 'park') {
      const grassMesh = new THREE.Mesh(
        new THREE.BoxGeometry(bw - 5.2, 0.08, bh - 5.2),
        new THREE.MeshStandardMaterial({ color: '#1b5e36', roughness: 0.92 })
      );
      grassMesh.position.set(bcx, 0.26, bcz);
      grassMesh.receiveShadow = true;
      chunkGroup.add(grassMesh);

      // Stone center fountain plaza
      const plaza = new THREE.Mesh(
        new THREE.CylinderGeometry(7.2, 7.4, 0.1, 20),
        new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 })
      );
      plaza.position.set(bcx, 0.3, bcz);
      plaza.receiveShadow = true;
      chunkGroup.add(plaza);
    } else if (blk.kind === 'drift_plaza') {
      const lot = new THREE.Mesh(
        new THREE.BoxGeometry(bw - 4.4, 0.05, bh - 4.4),
        new THREE.MeshStandardMaterial({ color: '#222a36', roughness: 0.85 })
      );
      lot.position.set(bcx, 0.24, bcz);
      lot.receiveShadow = true;
      chunkGroup.add(lot);

      // Drift circle ring
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(10.8, 11.4, 36),
        whiteLineMat
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(bcx, 0.28, bcz);
      chunkGroup.add(ring);
    } else if (blk.kind === 'marina') {
      // Harbor water basin + wooden pier
      const water = new THREE.Mesh(
        new THREE.PlaneGeometry(bw - 7.2, bh - 7.2),
        new THREE.MeshStandardMaterial({
          color: '#0c3b62',
          roughness: 0.18,
          metalness: 0.45,
        })
      );
      water.rotation.x = -Math.PI / 2;
      water.position.set(bcx, 0.16, bcz);
      chunkGroup.add(water);

      const pier = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 0.26, bh - 11),
        new THREE.MeshStandardMaterial({ color: '#6b4938', roughness: 0.88 })
      );
      pier.position.set(bcx, 0.26, bcz - 2.0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      chunkGroup.add(pier);
    } else if (blk.kind === 'industrial') {
      const yard = new THREE.Mesh(
        new THREE.BoxGeometry(bw - 4.8, 0.05, bh - 4.8),
        new THREE.MeshStandardMaterial({ color: '#2a3038', roughness: 0.9 })
      );
      yard.position.set(bcx, 0.24, bcz);
      yard.receiveShadow = true;
      chunkGroup.add(yard);
    }

    // 3D Buildings
    cell.buildings.forEach((b, idx) => {
      const bWidth = b.w * WORLD_SCALE;
      const bDepth = b.h * WORLD_SCALE;
      const bCx = (b.x + b.w * 0.5) * WORLD_SCALE;
      const bCz = (b.y + b.h * 0.5) * WORLD_SCALE;
      const hHash = hashCityCell(col, row, idx + 11);

      if (b.kind === 'gas_canopy') {
        const pillarMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.6, roughness: 0.35 });
        for (const px of [-bWidth * 0.36, bWidth * 0.36]) {
          for (const pz of [-bDepth * 0.25, bDepth * 0.25]) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.6, 0.45), pillarMat);
            p.position.set(bCx + px, 2.0, bCz + pz);
            p.castShadow = true;
            chunkGroup.add(p);
          }
        }
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(bWidth, 0.65, bDepth),
          new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 })
        );
        roof.position.set(bCx, 3.9, bCz);
        roof.castShadow = true;
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(bWidth + 0.12, 0.28, bDepth + 0.12),
          new THREE.MeshStandardMaterial({ color: '#e11d48', emissive: '#e11d48', emissiveIntensity: 0.35 })
        );
        stripe.position.set(bCx, 4.05, bCz);
        chunkGroup.add(roof, stripe);
        return;
      }

      const bHeight =
        b.kind === 'warehouse'
          ? 7.5 + (hHash % 4)
          : b.heightTier === 1
          ? 8 + (hHash % 5)
          : b.heightTier === 2
          ? 16 + (hHash % 9)
          : 26 + (hHash % 18);

      const facadeBase =
        b.kind === 'warehouse'
          ? this.warehouseTex
          : b.kind === 'brick'
          ? this.brickTex
          : this.towerTex;
      const facadeTex = facadeBase.clone();
      facadeTex.needsUpdate = true;
      facadeTex.repeat.set(
        Math.max(1, Math.round(bWidth / 6)),
        Math.max(1, Math.round(bHeight / 7))
      );

      const wallMat = new THREE.MeshStandardMaterial({
        color: b.kind === 'tower' ? '#cbd5e1' : b.color,
        map: facadeTex,
        roughness: b.kind === 'tower' ? 0.35 : 0.72,
        metalness: b.kind === 'tower' ? 0.55 : 0.12,
        emissive: b.kind === 'warehouse' ? '#000000' : '#0f172a',
        emissiveMap: b.kind === 'warehouse' ? null : facadeTex,
        emissiveIntensity: b.kind === 'tower' ? 0.7 : 0.35,
      });

      const roofMat = new THREE.MeshStandardMaterial({
        color: b.color,
        roughness: 0.82,
      });

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(bWidth, bHeight, bDepth),
        [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]
      );
      body.position.set(bCx, 0.24 + bHeight * 0.5, bCz);
      body.castShadow = true;
      body.receiveShadow = true;
      chunkGroup.add(body);

      // Rooftop parapet trim
      const parapet = new THREE.Mesh(
        new THREE.BoxGeometry(bWidth + 0.25, 0.45, bDepth + 0.25),
        new THREE.MeshStandardMaterial({ color: b.parapetColor, roughness: 0.6 })
      );
      parapet.position.set(bCx, 0.24 + bHeight + 0.15, bCz);
      chunkGroup.add(parapet);

      // Rooftop architectural feature
      if (b.style === 'helipad' && bHeight > 18) {
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(3.2, 3.2, 0.18, 20),
          new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 })
        );
        pad.position.set(bCx, 0.24 + bHeight + 0.4, bCz);
        chunkGroup.add(pad);
      } else if (b.style === 'skylight') {
        const sky = new THREE.Mesh(
          new THREE.BoxGeometry(Math.min(5, bWidth * 0.45), 1.1, Math.min(4, bDepth * 0.45)),
          new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.1, metalness: 0.2, clearcoat: 1 })
        );
        sky.position.set(bCx, 0.24 + bHeight + 0.65, bCz);
        chunkGroup.add(sky);
      }
    });

    // City Props (lamps, trees, fountains, containers, parked cars, boats)
    const lampPostGeom = new THREE.CylinderGeometry(0.11, 0.16, 4.6, 6);
    const lampBulbGeom = new THREE.SphereGeometry(0.32, 8, 6);
    const lampPostMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6, roughness: 0.4 });
    const lampBulbMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });

    const treeTrunkGeom = new THREE.CylinderGeometry(0.22, 0.32, 1.8, 7);
    const treeCrownGeom = new THREE.DodecahedronGeometry(1.55, 1);
    const treeTrunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.9 });
    const treeCrownMat = new THREE.MeshStandardMaterial({ color: '#166534', roughness: 0.88 });

    for (const prop of cell.props) {
      const px = prop.x * WORLD_SCALE;
      const pz = prop.y * WORLD_SCALE;

      if (prop.kind === 'lamp') {
        const post = new THREE.Mesh(lampPostGeom, lampPostMat);
        post.position.set(px, 2.4, pz);
        const bulb = new THREE.Mesh(lampBulbGeom, lampBulbMat);
        bulb.position.set(px, 4.8, pz);
        chunkGroup.add(post, bulb);
      } else if (prop.kind === 'tree') {
        const s = prop.r / 16;
        const trunk = new THREE.Mesh(treeTrunkGeom, treeTrunkMat);
        trunk.scale.set(s, s, s);
        trunk.position.set(px, 0.24 + 0.9 * s, pz);
        trunk.castShadow = true;
        const crown = new THREE.Mesh(treeCrownGeom, treeCrownMat);
        crown.scale.set(s, s, s);
        crown.position.set(px, 0.24 + 2.7 * s, pz);
        crown.castShadow = true;
        chunkGroup.add(trunk, crown);
      } else if (prop.kind === 'fountain') {
        const rim = new THREE.Mesh(
          new THREE.CylinderGeometry(prop.r * WORLD_SCALE, prop.r * WORLD_SCALE + 0.3, 0.8, 22),
          new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 0.8 })
        );
        rim.position.set(px, 0.7, pz);
        rim.castShadow = true;
        const basin = new THREE.Mesh(
          new THREE.CylinderGeometry(prop.r * WORLD_SCALE - 0.35, prop.r * WORLD_SCALE - 0.35, 0.85, 22),
          new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.15, metalness: 0.3 })
        );
        basin.position.set(px, 0.72, pz);
        const spout = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.85, 2.2, 12),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5 })
        );
        spout.position.set(px, 1.4, pz);
        chunkGroup.add(rim, basin, spout);
      } else if (prop.kind === 'container') {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 2.7, 8.8),
          new THREE.MeshStandardMaterial({
            color: prop.color || '#b91c1c',
            map: this.warehouseTex,
            roughness: 0.65,
            metalness: 0.25,
          })
        );
        box.position.set(px, 1.6, pz);
        box.castShadow = true;
        box.receiveShadow = true;
        chunkGroup.add(box);
      } else if (prop.kind === 'parked_car') {
        const parked = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 1.05, 4.0),
          new THREE.MeshStandardMaterial({
            color: prop.color || '#94a3b8',
            roughness: 0.32,
            metalness: 0.5,
          })
        );
        parked.position.set(px, 0.76, pz);
        parked.castShadow = true;
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(1.7, 0.55, 1.9),
          new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15 })
        );
        roof.position.set(px, 1.45, pz);
        chunkGroup.add(parked, roof);
      } else if (prop.kind === 'boat') {
        const hull = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 1.1, 8.4),
          new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.3 })
        );
        hull.position.set(px, 0.65, pz);
        hull.castShadow = true;
        const deck = new THREE.Mesh(
          new THREE.BoxGeometry(2.1, 0.7, 3.8),
          new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15 })
        );
        deck.position.set(px, 1.4, pz - 0.6);
        chunkGroup.add(hull, deck);
      }
    }

    return chunkGroup;
  }

  private updateCityChunks(focusPoints: { x: number; z: number }[]): void {
    const neededKeys = new Set<string>();
    const radius = 2;

    for (const pt of focusPoints) {
      const centerCol = Math.floor(pt.x / (CITY_CELL_W * WORLD_SCALE));
      const centerRow = Math.floor(pt.z / (CITY_CELL_H * WORLD_SCALE));
      for (let r = centerRow - radius; r <= centerRow + radius; r++) {
        for (let c = centerCol - radius; c <= centerCol + radius; c++) {
          const key = `${c},${r}`;
          neededKeys.add(key);
          if (!this.cityChunks.has(key)) {
            const group = this.buildCityChunk(c, r);
            this.cityRoot.add(group);
            this.cityChunks.set(key, { col: c, row: r, group });
          }
        }
      }
    }

    // Cull distant chunks cleanly to keep infinite driving fast
    if (this.cityChunks.size > 48) {
      for (const [key, entry] of this.cityChunks.entries()) {
        if (!neededKeys.has(key)) {
          let minDist = Infinity;
          for (const pt of focusPoints) {
            const cc = Math.floor(pt.x / (CITY_CELL_W * WORLD_SCALE));
            const cr = Math.floor(pt.z / (CITY_CELL_H * WORLD_SCALE));
            minDist = Math.min(minDist, Math.max(Math.abs(entry.col - cc), Math.abs(entry.row - cr)));
          }
          if (minDist > 3) {
            this.cityRoot.remove(entry.group);
            disposeObjectTree(entry.group, this.sharedTextures);
            this.cityChunks.delete(key);
          }
        }
      }
    }

    // Snap infinite asphalt ground plane under primary focus
    if (focusPoints.length > 0) {
      const p0 = focusPoints[0];
      const cellWUnits = CITY_CELL_W * WORLD_SCALE;
      const cellHUnits = CITY_CELL_H * WORLD_SCALE;
      this.cityGround.position.set(
        Math.round(p0.x / cellWUnits) * cellWUnits,
        0,
        Math.round(p0.z / cellHUnits) * cellHUnits
      );
    }
  }

  private syncRacers(
    racers: RacerState[],
    isLocalMulti: boolean,
    p1Id: string,
    p2Id: string,
    dt: number,
    nowSec: number
  ): void {
    const activeIds = new Set<string>();

    for (const r of racers) {
      activeIds.add(r.id);
      const isMe = r.id === p1Id || (isLocalMulti && r.id === p2Id);
      const existing = this.racerVisuals.get(r.id);

      if (
        !existing ||
        existing.carId !== r.carId ||
        existing.name !== r.name ||
        existing.isMe !== isMe
      ) {
        if (existing) {
          this.racersRoot.remove(existing.car.group);
          existing.car.dispose();
          if (existing.label && existing.label.material instanceof THREE.SpriteMaterial) {
            existing.label.material.map?.dispose();
            existing.label.material.dispose();
          }
        }

        const car = createCar3DModel(r.carId, r.color, !this.isSoftwareGl);
        let label: THREE.Sprite | null = null;
        if (!isMe) {
          label = createNameLabelSprite(r.name, r.color);
          car.group.add(label);
        }
        this.racersRoot.add(car.group);
        this.racerVisuals.set(r.id, {
          carId: r.carId,
          color: r.color,
          name: r.name,
          isMe,
          car,
          label,
        });
      } else if (existing.color !== r.color) {
        existing.color = r.color;
        existing.car.setPaintColor(r.color);
      }

      const entry = this.racerVisuals.get(r.id)!;
      const g = entry.car.group;
      g.position.set(r.x * WORLD_SCALE, 0, r.y * WORLD_SCALE);
      g.rotation.y = -r.angle;

      const fwdSpeed =
        (r.vx * Math.cos(r.angle) + r.vy * Math.sin(r.angle)) * WORLD_SCALE;
      entry.car.setSteer(r.steerVisual);
      entry.car.setElevationAndPitch((r.z || 0) * WORLD_SCALE, (r.vz || 0) * WORLD_SCALE);
      entry.car.advanceWheels(fwdSpeed, dt);
      entry.car.setBraking(r.braking);
      entry.car.setBoosting(r.boosting, nowSec);
    }

    for (const [id, entry] of this.racerVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.racersRoot.remove(entry.car.group);
        entry.car.dispose();
        if (entry.label && entry.label.material instanceof THREE.SpriteMaterial) {
          entry.label.material.map?.dispose();
          entry.label.material.dispose();
        }
        this.racerVisuals.delete(id);
      }
    }
  }

  private syncSkidsAndParticles(skidMarks: SkidMark[], particles: Particle[]): void {
    const skidCount = Math.min(skidMarks.length, MAX_SKID_INSTANCES);
    this.skidMesh.count = skidCount;
    for (let i = 0; i < skidCount; i++) {
      const s = skidMarks[skidMarks.length - 1 - i];
      _tmpPos.set(s.x * WORLD_SCALE, 0.065, s.y * WORLD_SCALE);
      _tmpEuler.set(0, -s.a, 0);
      _tmpQuat.setFromEuler(_tmpEuler);
      const wScale = Math.max(0.15, s.life);
      _tmpScale.set(1, 1, wScale);
      _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
      this.skidMesh.setMatrixAt(i, _tmpMatrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;

    const partCount = Math.min(particles.length, MAX_PARTICLE_INSTANCES);
    this.particleMesh.count = partCount;
    for (let i = 0; i < partCount; i++) {
      const pt = particles[particles.length - 1 - i];
      const rad = Math.max(0.12, pt.r * WORLD_SCALE * Math.min(1.15, pt.life * 2.4));
      _tmpPos.set(pt.x * WORLD_SCALE, 0.32 + (1 - pt.life) * 0.9, pt.y * WORLD_SCALE);
      _tmpQuat.identity();
      _tmpScale.set(rad, rad, rad);
      _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
      this.particleMesh.setMatrixAt(i, _tmpMatrix);

      if (pt.color.startsWith('#')) {
        _tmpColor.set(pt.color);
      } else if (pt.color.includes('248, 250') || pt.color.includes('255, 255')) {
        _tmpColor.set('#f8fafc');
      } else if (pt.color.includes('217, 119') || pt.color.includes('234, 88')) {
        _tmpColor.set('#d97757');
      } else if (pt.color.includes('252, 211')) {
        _tmpColor.set('#fcd34d');
      } else if (pt.color.includes('132, 204')) {
        _tmpColor.set('#84cc16');
      } else if (pt.color.includes('56, 189')) {
        _tmpColor.set('#38bdf8');
      } else {
        _tmpColor.set('#fb7185');
      }
      this.particleMesh.setColorAt(i, _tmpColor);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateChaseCamera(
    cam: THREE.PerspectiveCamera,
    state: CamFollowState,
    racer: RacerState | undefined,
    cameraMode: CameraViewMode,
    dt: number,
    aspect: number,
    nowSec: number,
    offRoad = false,
    shakeImpulse = 0
  ): void {
    if (!racer) return;

    const rx = racer.x * WORLD_SCALE;
    const ry = (racer.z || 0) * WORLD_SCALE;
    const rz = racer.y * WORLD_SCALE;

    if (!state.initialized) {
      state.initialized = true;
      state.yaw = racer.angle;
    } else {
      state.yaw = lerpAngle(state.yaw, racer.angle, Math.min(1, dt * 8.5));
    }

    const dirX = Math.cos(state.yaw);
    const dirZ = Math.sin(state.yaw);
    const speedUnits = Math.hypot(racer.vx, racer.vy) * WORLD_SCALE;
    const speedNorm = Math.min(1.25, speedUnits / 58);

    let distBack = 9.2 + speedNorm * 2.4;
    let camHeight = 4.05 + ry * 0.7;
    let lookAhead = 7.8;
    let lookHeight = 1.05 + ry * 0.85;
    let baseFov = 56;

    if (cameraMode === 'far') {
      distBack = 14.0 + speedNorm * 2.8;
      camHeight = 6.9 + ry * 0.7;
      lookAhead = 9.4;
      lookHeight = 0.9 + ry * 0.85;
      baseFov = 54;
    } else if (cameraMode === 'hood') {
      distBack = -1.15;
      camHeight = 1.52 + ry;
      lookAhead = 18.0;
      lookHeight = 1.1 + ry;
      baseFov = 64;
    }

    _desiredPos.set(rx - dirX * distBack, camHeight, rz - dirZ * distBack);
    _desiredLook.set(rx + dirX * lookAhead, lookHeight, rz + dirZ * lookAhead);

    if (cameraMode === 'hood') {
      state.pos.copy(_desiredPos);
      state.look.copy(_desiredLook);
    } else {
      const posLambda = 11.5;
      const lookLambda = 16;
      state.pos.x = THREE.MathUtils.damp(state.pos.x, _desiredPos.x, posLambda, dt);
      state.pos.y = THREE.MathUtils.damp(state.pos.y, _desiredPos.y, posLambda, dt);
      state.pos.z = THREE.MathUtils.damp(state.pos.z, _desiredPos.z, posLambda, dt);

      state.look.x = THREE.MathUtils.damp(state.look.x, _desiredLook.x, lookLambda, dt);
      state.look.y = THREE.MathUtils.damp(state.look.y, _desiredLook.y, lookLambda, dt);
      state.look.z = THREE.MathUtils.damp(state.look.z, _desiredLook.z, lookLambda, dt);
    }

    const targetFov = baseFov + speedNorm * 6.0 + (racer.boosting ? 7.5 : 0);
    state.fov = THREE.MathUtils.damp(state.fov, targetFov, 7, dt);

    // Subtle dynamic camera shake during boost, off-road gravel driving, or impacts
    let shakeMag = shakeImpulse;
    if (racer.boosting) shakeMag += 0.095;
    if (offRoad && speedUnits > 10 && ry < 0.2) shakeMag += 0.075 * Math.min(1, speedUnits / 30);
    if (shakeMag > 0.002) {
      _shakeVec.set(
        Math.sin(nowSec * 57) * shakeMag,
        Math.cos(nowSec * 71) * shakeMag * 0.7,
        Math.sin(nowSec * 43 + 1.3) * shakeMag
      );
    } else {
      _shakeVec.set(0, 0, 0);
    }

    cam.aspect = aspect;
    cam.fov = state.fov;
    cam.updateProjectionMatrix();
    cam.position.copy(state.pos).add(_shakeVec);
    cam.lookAt(state.look);
  }

  private updateMenuFlyoverCamera(track: TrackData, nowMs: number, dt: number): void {
    const N = track.N;
    const t = ((nowMs * 0.0018) % N + N) % N;
    const i0 = Math.floor(t) % N;
    const i1 = (i0 + 1) % N;
    const frac = t - Math.floor(t);
    const s0 = track.segments[i0];
    const s1 = track.segments[i1];

    const px = THREE.MathUtils.lerp(s0.x, s1.x, frac) * WORLD_SCALE;
    const pz = THREE.MathUtils.lerp(s0.y, s1.y, frac) * WORLD_SCALE;
    const tx = THREE.MathUtils.lerp(s0.tx, s1.tx, frac);
    const tz = THREE.MathUtils.lerp(s0.ty, s1.ty, frac);

    _desiredPos.set(px - tx * 16 + s0.nx * 7, 13.5, pz - tz * 16 + s0.ny * 7);
    _desiredLook.set(px + tx * 22, 1.2, pz + tz * 22);

    if (!this.cam1State.initialized) {
      this.cam1State.initialized = true;
      this.cam1State.pos.copy(_desiredPos);
      this.cam1State.look.copy(_desiredLook);
    } else {
      this.cam1State.pos.lerp(_desiredPos, Math.min(1, dt * 3));
      this.cam1State.look.lerp(_desiredLook, Math.min(1, dt * 4));
    }

    this.camera1.aspect = this.width / Math.max(1, this.height);
    this.camera1.fov = 54;
    this.camera1.updateProjectionMatrix();
    this.camera1.position.copy(this.cam1State.pos);
    this.camera1.lookAt(this.cam1State.look);
  }

  render(params: RenderScene3DParams): void {
    if (this.disposed) return;

    const {
      phase,
      track,
      isCityActive,
      isLocalMulti,
      racers,
      p1Id,
      p2Id,
      p1OffRoad = false,
      p2OffRoad = false,
      shakeImpulse = 0,
      onSmashProp,
      skidMarks,
      particles,
      cameraMode,
      dt,
      nowMs,
    } = params;

    const nowSec = nowMs * 0.001;
    this.waterUniforms.uWaterTime.value = nowSec;
    const inRace = phase === 'countdown' || phase === 'racing';

    if (isCityActive && inRace) {
      this.trackRoot.visible = false;
      this.cityRoot.visible = true;
      this.applyAtmosphere('city');

      const focusPts: { x: number; z: number }[] = [];
      const p1 = racers.find((r) => r.id === p1Id) || racers[0];
      if (p1) focusPts.push({ x: p1.x * WORLD_SCALE, z: p1.y * WORLD_SCALE });
      if (isLocalMulti) {
        const p2 = racers.find((r) => r.id === p2Id);
        if (p2) focusPts.push({ x: p2.x * WORLD_SCALE, z: p2.y * WORLD_SCALE });
      }
      if (focusPts.length === 0) focusPts.push({ x: 0, z: 0 });
      this.updateCityChunks(focusPts);
    } else {
      this.cityRoot.visible = false;
      this.trackRoot.visible = true;
      this.applyAtmosphere(`track_${track.style.theme}`, track.style.theme);
      this.ensureTrackBuilt(track);
      this.updateDestructibles(racers, inRace, dt, onSmashProp);
    }

    if (inRace) {
      this.racersRoot.visible = true;
      this.skidMesh.visible = true;
      this.particleMesh.visible = true;
      this.syncRacers(racers, isLocalMulti, p1Id, p2Id, dt, nowSec);
      this.syncSkidsAndParticles(skidMarks, particles);
    } else {
      this.racersRoot.visible = false;
      this.skidMesh.visible = false;
      this.particleMesh.visible = false;
      this.cam1State.initialized = false;
      this.cam2State.initialized = false;
    }

    if (!inRace) {
      this.updateMenuFlyoverCamera(track, nowMs, dt);
      this.skyDome.position.copy(this.camera1.position);
      this.updateSunLightForTarget(this.cam1State.look.x, this.cam1State.look.z);

      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.width, this.height);
      this.renderer.render(this.scene, this.camera1);
      return;
    }

    const r1 = racers.find((r) => r.id === p1Id) || racers[0];

    if (isLocalMulti) {
      const r2 = racers.find((r) => r.id === p2Id) || racers[1] || r1;
      const sideBySide = this.width >= 760;

      this.renderer.setScissorTest(true);

      if (sideBySide) {
        const w1 = Math.floor(this.width / 2);
        const w2 = this.width - w1;
        this.updateChaseCamera(
          this.camera1,
          this.cam1State,
          r1,
          cameraMode,
          dt,
          w1 / Math.max(1, this.height),
          nowSec,
          p1OffRoad,
          shakeImpulse
        );
        this.skyDome.position.copy(this.camera1.position);
        this.updateSunLightForTarget(this.cam1State.look.x, this.cam1State.look.z);

        this.renderer.setViewport(0, 0, w1, this.height);
        this.renderer.setScissor(0, 0, w1, this.height);
        this.renderer.render(this.scene, this.camera1);

        this.updateChaseCamera(
          this.camera2,
          this.cam2State,
          r2,
          cameraMode,
          dt,
          w2 / Math.max(1, this.height),
          nowSec,
          p2OffRoad,
          shakeImpulse
        );
        this.skyDome.position.copy(this.camera2.position);
        this.updateSunLightForTarget(this.cam2State.look.x, this.cam2State.look.z);

        this.renderer.setViewport(w1, 0, w2, this.height);
        this.renderer.setScissor(w1, 0, w2, this.height);
        this.renderer.render(this.scene, this.camera2);
      } else {
        const h1 = Math.floor(this.height / 2);
        const h2 = this.height - h1;
        this.updateChaseCamera(
          this.camera1,
          this.cam1State,
          r1,
          cameraMode,
          dt,
          this.width / Math.max(1, h1),
          nowSec,
          p1OffRoad,
          shakeImpulse
        );
        this.skyDome.position.copy(this.camera1.position);
        this.updateSunLightForTarget(this.cam1State.look.x, this.cam1State.look.z);

        this.renderer.setViewport(0, h2, this.width, h1);
        this.renderer.setScissor(0, h2, this.width, h1);
        this.renderer.render(this.scene, this.camera1);

        this.updateChaseCamera(
          this.camera2,
          this.cam2State,
          r2,
          cameraMode,
          dt,
          this.width / Math.max(1, h2),
          nowSec,
          p2OffRoad,
          shakeImpulse
        );
        this.skyDome.position.copy(this.camera2.position);
        this.updateSunLightForTarget(this.cam2State.look.x, this.cam2State.look.z);

        this.renderer.setViewport(0, 0, this.width, h2);
        this.renderer.setScissor(0, 0, this.width, h2);
        this.renderer.render(this.scene, this.camera2);
      }

      this.renderer.setScissorTest(false);
    } else {
      this.updateChaseCamera(
        this.camera1,
        this.cam1State,
        r1,
        cameraMode,
        dt,
        this.width / Math.max(1, this.height),
        nowSec,
        p1OffRoad,
        shakeImpulse
      );
      this.skyDome.position.copy(this.camera1.position);
      this.updateSunLightForTarget(this.cam1State.look.x, this.cam1State.look.z);

      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.width, this.height);
      this.renderer.render(this.scene, this.camera1);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const entry of this.racerVisuals.values()) {
      entry.car.dispose();
      if (entry.label && entry.label.material instanceof THREE.SpriteMaterial) {
        entry.label.material.map?.dispose();
        entry.label.material.dispose();
      }
    }
    this.racerVisuals.clear();

    for (const entry of this.cityChunks.values()) {
      disposeObjectTree(entry.group, this.sharedTextures);
    }
    this.cityChunks.clear();
    this.destructibles = [];

    disposeObjectTree(this.trackRoot, this.sharedTextures);
    disposeObjectTree(this.cityGround, this.sharedTextures);
    this.skyDome.geometry.dispose();
    if (this.skyDome.material instanceof THREE.Material) this.skyDome.material.dispose();
    this.skidMesh.geometry.dispose();
    if (this.skidMesh.material instanceof THREE.Material) this.skidMesh.material.dispose();
    this.particleMesh.geometry.dispose();
    if (this.particleMesh.material instanceof THREE.Material) this.particleMesh.material.dispose();

    for (const tex of this.sharedTextures) {
      tex.dispose();
    }
    this.sharedTextures.clear();

    if (this.envTexture) {
      this.envTexture.dispose();
      this.envTexture = null;
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
