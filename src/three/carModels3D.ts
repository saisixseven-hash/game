import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { sanitizeCarId } from '../shared/racing.ts';
import type { CarId } from '../shared/racing.ts';

export interface GlbCarConfig {
  file: string;
  defaultYaw: number;
  targetLength: number;
  exhaustBoostOffsets: [number, number];
  paintMatNames?: string[];
  brakeMatNames?: string[];
  steerNodePatterns?: RegExp[];
  spinNodePatterns?: RegExp[];
}

export const GLB_CAR_REGISTRY: Partial<Record<CarId, GlbCarConfig>> = {
  lamborghini_sv: {
    file: '/assets/aistudio/lamborghini_aventador_lp750-4_sv.glb',
    defaultYaw: -Math.PI / 2,
    targetLength: 4.5,
    exhaustBoostOffsets: [-0.22, 0.22],
    paintMatNames: [
      'Body_Colour',
      'Body_Colour_sv_colour.png',
      'Interior_Body_Colour',
      'Body_Colour_sv_interior.png',
    ],
    brakeMatNames: ['Brake_Light', 'Taillights'],
    steerNodePatterns: [/Front_.*_Brake_Caliper/i],
    spinNodePatterns: [/Wheel_wheels/i],
  },
  tesla_roadster: {
    file: '/assets/aistudio/roadster.glb',
    defaultYaw: 0,
    targetLength: 4.45,
    exhaustBoostOffsets: [-0.48, 0.48],
    paintMatNames: ['Base'],
    brakeMatNames: ['LightR'],
    steerNodePatterns: [/LF_DISC/i, /RF_DISC/i],
    spinNodePatterns: [/wheel/i],
  },
  street_gt: {
    file: '/assets/aistudio/free_porsche_911_carrera_4s.glb',
    defaultYaw: Math.PI / 2,
    targetLength: 4.4,
    exhaustBoostOffsets: [-0.46, 0.46],
    paintMatNames: ['paint', 'coat'],
    brakeMatNames: ['lights', 'Material.001'],
    steerNodePatterns: [/caliper.*front/i],
    spinNodePatterns: [/wheel/i],
  },
  nissan_nismo_rc: {
    file: '/assets/aistudio/2018_nissan_leaf_nismo_rc_concept.glb',
    defaultYaw: Math.PI / 2,
    targetLength: 4.35,
    exhaustBoostOffsets: [-0.42, 0.42],
    paintMatNames: ['car_Paint'],
    brakeMatNames: ['car_nissan_leaf_nismoDefault1'],
    steerNodePatterns: [/caliper.*FR/i, /caliper.*FL/i],
    spinNodePatterns: [/wheel(FR|FL|BR|BL).*(tire|rim)/i],
  },
  mercedes_eqe: {
    file: '/assets/aistudio/mercedes-benz_eqe.glb',
    defaultYaw: Math.PI,
    targetLength: 4.5,
    exhaustBoostOffsets: [-0.45, 0.45],
    paintMatNames: [
      'Material-Matte_Orchid_Anodized_Aluminum',
      'Material-Matte_Orchid_Anodized_Aluminum_0',
      'Material-Matte_Orchid_Anodized_Aluminum_1',
      'Material-Matte_Orchid_Anodized_Aluminum_2',
      'Material-Matte_Orchid_Anodized_Aluminum_3',
      'Material-Matte_Orchid_Anodized_Aluminum_4',
    ],
    brakeMatNames: ['Material-Maroon_Transparent_Plastic', '_8_Red_Light_0'],
    steerNodePatterns: [/caliper/i],
    spinNodePatterns: [/wheel/i, /brake/i],
  },
};

const templatePromises = new Map<string, Promise<THREE.Group>>();

function loadGlbTemplate(url: string): Promise<THREE.Group> {
  let p = templatePromises.get(url);
  if (!p) {
    const resolvedUrl =
      typeof window !== 'undefined'
        ? url
        : url.startsWith('http')
        ? url
        : `http://localhost:3000${url}`;
    const loader = new GLTFLoader();
    p = new Promise<THREE.Group>((resolve, reject) => {
      loader.load(
        resolvedUrl,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          templatePromises.delete(url);
          reject(err);
        }
      );
    });
    templatePromises.set(url, p);
  }
  return p;
}

export function preloadCarModels(): void {
  if (typeof window === 'undefined') return;
  for (const cfg of Object.values(GLB_CAR_REGISTRY)) {
    if (cfg?.file) {
      loadGlbTemplate(cfg.file).catch(() => {});
    }
  }
}

export interface Car3DInstance {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  paintMat: THREE.MeshPhysicalMaterial;
  wheelSpinners: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  brakeLights: THREE.MeshStandardMaterial[];
  headlightGlow: THREE.MeshStandardMaterial[];
  boostMeshes: THREE.Object3D[];
  spinAngle: number;
  setBraking: (braking: boolean) => void;
  setBoosting: (boosting: boolean, timeSec: number) => void;
  setSteer: (steer: number) => void;
  setPaintColor: (hex: string) => void;
  setElevationAndPitch: (zUnits: number, vzUnits: number) => void;
  advanceWheels: (fwdSpeedUnitsPerSec: number, dt: number) => void;
  dispose: () => void;
}

let sharedShadowTexture: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (sharedShadowTexture) return sharedShadowTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 56);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.78)');
    grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.34)');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedShadowTexture = tex;
  return tex;
}

function createExtrudedProfile(
  pts: [number, number][],
  width: number,
  bevelSize = 0.06,
  bevelThickness = 0.08
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
  });
  // Center extrusion along Z so local Z spans [-width/2, +width/2]
  geom.translate(0, 0, -width / 2);
  geom.computeVertexNormals();
  return geom;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true
): THREE.Mesh {
  const geom = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addWheel(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  isFront: boolean,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  hubMat: THREE.Material,
  frontWheelPivots: THREE.Object3D[],
  wheelSpinners: THREE.Object3D[]
): void {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  if (isFront) {
    frontWheelPivots.push(pivot);
  }

  const spinner = new THREE.Group();
  wheelSpinners.push(spinner);

  // Cylinder along Y rotated around X by PI/2 so axle lies along Z
  const tireGeom = new THREE.CylinderGeometry(radius, radius, width, 18);
  tireGeom.rotateX(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeom, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spinner.add(tire);

  const rimGeom = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 12);
  rimGeom.rotateX(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeom, rimMat);
  spinner.add(rim);

  // Crossed spokes so wheel rotation is visibly crisp
  const spokeGeom = new THREE.BoxGeometry(radius * 1.12, radius * 0.14, width + 0.03);
  const spokeA = new THREE.Mesh(spokeGeom, hubMat);
  const spokeB = new THREE.Mesh(spokeGeom, hubMat);
  spokeB.rotation.z = Math.PI / 2;
  spinner.add(spokeA, spokeB);

  pivot.add(spinner);
  parent.add(pivot);
}

export function createCar3DModel(
  carId: CarId,
  colorHex: string,
  realShadowsEnabled = true
): Car3DInstance {
  const id = sanitizeCarId(carId);
  const rootGroup = new THREE.Group();
  const group = new THREE.Group(); // bodyPivot lifted on jumps while contact shadow stays grounded
  rootGroup.add(group);

  const wheelSpinners: THREE.Object3D[] = [];
  const wheelSpinnersX: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const brakeLights: THREE.MeshStandardMaterial[] = [];
  const headlightGlow: THREE.MeshStandardMaterial[] = [];
  const boostMeshes: THREE.Object3D[] = [];
  const glbOwnedMaterials: THREE.Material[] = [];
  const glbPaintMaterials: THREE.MeshStandardMaterial[] = [];
  const glbBrakeMaterials: THREE.MeshStandardMaterial[] = [];
  let isDisposed = false;
  let glbLoaded = false;
  let activePaintHex = colorHex;
  let activeBraking = false;
  let activeSteer = 0;
  let wheelRadius = id === 'formula_x' ? 0.42 : 0.39;

  const isTesla = id === 'tesla_roadster';
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: isTesla ? 0.88 : id === 'hyper_ev' ? 0.68 : 0.46,
    roughness: isTesla ? 0.2 : 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.35,
    roughness: 0.48,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.45,
    roughness: 0.4,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.92,
    roughness: 0.16,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#070a10',
    metalness: 0.18,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const stripeMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    metalness: 0.15,
    roughness: 0.35,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#09090b',
    metalness: 0.08,
    roughness: 0.86,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: isTesla ? '#18181b' : '#475569',
    metalness: 0.78,
    roughness: 0.28,
  });

  const hubMat = new THREE.MeshStandardMaterial({
    color: id === 'rally_rs' ? '#eab308' : '#cbd5e1',
    metalness: 0.85,
    roughness: 0.24,
  });

  const headMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#e0f2fe',
    emissiveIntensity: 1.8,
    roughness: 0.15,
  });
  headlightGlow.push(headMat);

  const brakeMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    emissive: '#991b1b',
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  brakeLights.push(brakeMat);

  const flameMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.9,
  });

  // Subtle ambient contact shadow under chassis (kept above road groove y=0.046 & below skids y=0.065)
  const baseShadowOpacity = realShadowsEnabled ? 0.3 : 0.85;
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: baseShadowOpacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(realShadowsEnabled ? 4.5 : 5.1, realShadowsEnabled ? 2.5 : 3.0),
    shadowMat
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.052;
  rootGroup.add(shadowPlane);

  const glbCfg = GLB_CAR_REGISTRY[id];
  if (glbCfg) {
    // Low-profile temporary placeholder until cached GLB resolves (~instant after preload)
    const fallbackGroup = new THREE.Group();
    addBox(fallbackGroup, glbCfg.targetLength * 0.98, 0.14, 2.16, 0, 0.24, 0, carbonMat);
    addBox(fallbackGroup, glbCfg.targetLength * 0.94, 0.46, 2.02, 0, 0.56, 0, paintMat);
    addBox(fallbackGroup, 1.8, 0.38, 1.48, -0.05, 0.94, 0, glassMat);
    addBox(fallbackGroup, 0.32, 0.08, 1.98, -2.02, 1.12, 0, carbonMat);
    group.add(fallbackGroup);

    // Dual rear exhaust boost cones positioned per model width
    for (const zOff of glbCfg.exhaustBoostOffsets) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.92, 10), flameMat);
      cone.rotation.z = Math.PI / 2;
      cone.position.set(-2.52, 0.38, zOff);
      cone.visible = false;
      group.add(cone);
      boostMeshes.push(cone);
    }

    loadGlbTemplate(glbCfg.file)
      .then((template) => {
        if (isDisposed) return;

        const rawClone = template.clone(true);
        const matCloneCache = new Map<THREE.Material, THREE.Material>();

        const cloneInstanceMat = (orig: THREE.Material): THREE.Material => {
          const existing = matCloneCache.get(orig);
          if (existing) return existing;
          const cloned = orig.clone();
          matCloneCache.set(orig, cloned);
          glbOwnedMaterials.push(cloned);

          if (cloned instanceof THREE.MeshStandardMaterial) {
            const matName = cloned.name || '';
            const isPaint = glbCfg.paintMatNames?.some((pn) => matName === pn || matName.startsWith(pn));
            const isBrake = glbCfg.brakeMatNames?.some((bn) => matName === bn || matName.startsWith(bn));

            if (isPaint) {
              cloned.color.set(activePaintHex);
              if (cloned instanceof THREE.MeshPhysicalMaterial) {
                cloned.clearcoat = 1.0;
                cloned.clearcoatRoughness = 0.08;
                cloned.metalness = 0.35;
                cloned.roughness = 0.22;
              }
              glbPaintMaterials.push(cloned);
            } else if (isBrake) {
              cloned.emissive.set(activeBraking ? '#ff2424' : '#b91c1c');
              cloned.emissiveIntensity = activeBraking ? 3.8 : 0.85;
              glbBrakeMaterials.push(cloned);
            }
          }
          return cloned;
        };

        rawClone.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            if (Array.isArray(obj.material)) {
              obj.material = obj.material.map(cloneInstanceMat);
            } else if (obj.material) {
              obj.material = cloneInstanceMat(obj.material);
            }
          }
        });

        const orientPivot = new THREE.Group();
        orientPivot.add(rawClone);
        orientPivot.rotation.y = glbCfg.defaultYaw;
        orientPivot.updateMatrixWorld(true);

        // Auto-scale uniformly to match target length (~4.35 - 4.50 units)
        const orientedBox = new THREE.Box3().setFromObject(orientPivot);
        const orientedSize = new THREE.Vector3();
        orientedBox.getSize(orientedSize);
        const autoScale = glbCfg.targetLength / Math.max(0.001, orientedSize.x);
        orientPivot.scale.setScalar(autoScale);
        orientPivot.updateMatrixWorld(true);

        // Center horizontally and align tire treads flush to the road surface (y = 0)
        const scaledBox = new THREE.Box3().setFromObject(orientPivot);
        const tireBox = new THREE.Box3();
        const boxTmp = new THREE.Box3();
        rawClone.traverse((obj) => {
          if (obj instanceof THREE.Mesh && /tire|tyre|wheel|rubber/i.test(obj.name || '')) {
            boxTmp.setFromObject(obj);
            tireBox.union(boxTmp);
          }
        });
        const groundY = !tireBox.isEmpty() ? tireBox.min.y : scaledBox.min.y;
        orientPivot.position.set(
          -(scaledBox.min.x + scaledBox.max.x) * 0.5,
          -groundY,
          -(scaledBox.min.z + scaledBox.max.z) * 0.5
        );
        orientPivot.updateMatrixWorld(true);

        // Estimate tire radius for rolling spin speed & bind wheel steer/spin nodes
        if (!tireBox.isEmpty()) {
          const tireSize = new THREE.Vector3();
          tireBox.getSize(tireSize);
          if (tireSize.y > 0.1) {
            wheelRadius = tireSize.y * 0.5;
          }
        }

        rawClone.traverse((obj) => {
          const n = obj.name || '';
          if (glbCfg.steerNodePatterns?.some((p) => p.test(n))) {
            obj.rotation.y = -activeSteer;
            frontWheelPivots.push(obj);
          } else if (glbCfg.spinNodePatterns?.some((p) => p.test(n))) {
            wheelSpinnersX.push(obj);
          }
        });

        // Completely remove old temporary fallback meshes so they never overlap
        group.remove(fallbackGroup);
        fallbackGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
          }
        });

        group.add(orientPivot);
        glbLoaded = true;
      })
      .catch(() => {
        // Keep low-profile placeholder if network fetch fails
      });
  } else if (id === 'formula_x') {
    // Open-wheel single-seater
    // Floor plank & suspension wishbones
    addBox(group, 3.8, 0.1, 0.9, -0.1, 0.22, 0, carbonMat);
    addBox(group, 0.14, 0.08, 2.38, 1.24, 0.42, 0, trimMat);
    addBox(group, 0.16, 0.08, 2.38, -1.42, 0.42, 0, trimMat);

    // Tapered central monocoque nose + sidepods
    const monoGeom = createExtrudedProfile(
      [
        [-1.9, 0.26],
        [2.18, 0.24],
        [2.24, 0.44],
        [0.8, 0.72],
        [-1.65, 0.78],
      ],
      0.72,
      0.04,
      0.06
    );
    const mono = new THREE.Mesh(monoGeom, paintMat);
    mono.castShadow = true;
    mono.receiveShadow = true;
    group.add(mono);

    // Twin aerodynamic sidepods
    addBox(group, 1.9, 0.42, 1.54, -0.32, 0.42, 0, paintMat);
    // Airbox intake & driver helmet
    addBox(group, 0.85, 0.46, 0.46, -0.58, 0.88, 0, paintMat);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), stripeMat);
    helmet.position.set(0.08, 0.86, 0);
    helmet.castShadow = true;
    group.add(helmet);
    const visor = addBox(group, 0.18, 0.1, 0.36, 0.24, 0.88, 0, glassMat, false);
    visor.castShadow = false;

    // Wide multi-plane front wing
    addBox(group, 0.46, 0.1, 2.52, 2.15, 0.22, 0, carbonMat);
    addBox(group, 0.24, 0.26, 0.08, 2.1, 0.3, -1.24, paintMat);
    addBox(group, 0.24, 0.26, 0.08, 2.1, 0.3, 1.24, paintMat);

    // High rear F1 wing + endplates
    addBox(group, 0.14, 0.68, 0.12, -1.98, 0.68, 0, carbonMat);
    addBox(group, 0.48, 0.1, 2.18, -2.05, 1.04, 0, paintMat);
    addBox(group, 0.56, 0.52, 0.08, -2.04, 0.86, -1.08, carbonMat);
    addBox(group, 0.56, 0.52, 0.08, -2.04, 0.86, 1.08, carbonMat);

    // Rear FIA rain light
    addBox(group, 0.1, 0.18, 0.18, -2.02, 0.38, 0, brakeMat, false);

    // Boost flame
    const f1Cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.95, 10), flameMat);
    f1Cone.rotation.z = Math.PI / 2;
    f1Cone.position.set(-2.48, 0.42, 0);
    f1Cone.visible = false;
    group.add(f1Cone);
    boostMeshes.push(f1Cone);

    addWheel(group, 1.26, wheelRadius, -1.16, wheelRadius, 0.4, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, 1.26, wheelRadius, 1.16, wheelRadius, 0.4, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.42, wheelRadius + 0.03, -1.18, wheelRadius + 0.03, 0.48, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.42, wheelRadius + 0.03, 1.18, wheelRadius + 0.03, 0.48, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
  } else if (id === 'hyper_ev') {
    // Low prototype hypercar
    addBox(group, 4.5, 0.14, 2.26, 0, 0.22, 0, carbonMat);
    const bodyGeom = createExtrudedProfile(
      [
        [-2.18, 0.28],
        [2.26, 0.24],
        [2.32, 0.42],
        [1.15, 0.72],
        [-0.4, 0.78],
        [-2.05, 0.84],
        [-2.2, 0.62],
      ],
      2.04,
      0.06,
      0.08
    );
    const hyperBody = new THREE.Mesh(bodyGeom, paintMat);
    hyperBody.castShadow = true;
    hyperBody.receiveShadow = true;
    group.add(hyperBody);

    const canopyGeom = createExtrudedProfile(
      [
        [-1.2, 0.76],
        [1.05, 0.68],
        [0.35, 1.14],
        [-0.55, 1.14],
      ],
      1.26,
      0.06,
      0.07
    );
    const hyperCanopy = new THREE.Mesh(canopyGeom, glassMat);
    hyperCanopy.castShadow = true;
    hyperCanopy.receiveShadow = true;
    group.add(hyperCanopy);

    // Dorsal energy spine + split rear carbon wings
    const spineMat = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#38bdf8',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    headlightGlow.push(spineMat);
    addBox(group, 1.2, 0.24, 0.12, -1.35, 0.96, 0, spineMat, false);
    addBox(group, 0.42, 0.08, 0.84, -2.1, 1.02, -0.68, carbonMat);
    addBox(group, 0.42, 0.08, 0.84, -2.1, 1.02, 0.68, carbonMat);
    addBox(group, 0.12, 0.26, 0.08, -2.05, 0.88, -0.95, carbonMat);
    addBox(group, 0.12, 0.26, 0.08, -2.05, 0.88, 0.95, carbonMat);

    // Blade headlights & rear light bar
    addBox(group, 0.1, 0.1, 0.46, 2.28, 0.42, -0.72, headMat, false);
    addBox(group, 0.1, 0.1, 0.46, 2.28, 0.42, 0.72, headMat, false);
    addBox(group, 0.08, 0.09, 1.82, -2.2, 0.68, 0, brakeMat, false);

    for (const zOff of [-0.5, 0.5]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 10), flameMat);
      cone.rotation.z = Math.PI / 2;
      cone.position.set(-2.55, 0.36, zOff);
      cone.visible = false;
      group.add(cone);
      boostMeshes.push(cone);
    }

    addWheel(group, 1.34, wheelRadius, -1.06, wheelRadius, 0.34, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, 1.34, wheelRadius, 1.06, wheelRadius, 0.34, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.36, wheelRadius, -1.08, wheelRadius, 0.4, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.36, wheelRadius, 1.08, wheelRadius, 0.4, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
  } else if (id === 'muscle_v8') {
    // Widebody Muscle Coupe with hood blower & twin stripes
    addBox(group, 4.35, 0.16, 2.18, 0, 0.26, 0, carbonMat);
    const bodyGeom = createExtrudedProfile(
      [
        [-2.14, 0.34],
        [2.16, 0.34],
        [2.2, 0.76],
        [0.72, 0.86],
        [-0.78, 0.88],
        [-2.12, 0.86],
      ],
      2.02,
      0.05,
      0.06
    );
    const muscleBody = new THREE.Mesh(bodyGeom, paintMat);
    muscleBody.castShadow = true;
    muscleBody.receiveShadow = true;
    group.add(muscleBody);

    // Twin racing stripes
    addBox(group, 4.28, 0.04, 0.28, 0.02, 0.89, -0.34, stripeMat, false);
    addBox(group, 4.28, 0.04, 0.28, 0.02, 0.89, 0.34, stripeMat, false);

    // Cabin + body-colored roof
    const cabGeom = createExtrudedProfile(
      [
        [-1.02, 0.86],
        [0.62, 0.84],
        [0.24, 1.34],
        [-0.64, 1.34],
      ],
      1.56,
      0.04,
      0.05
    );
    const muscleCab = new THREE.Mesh(cabGeom, glassMat);
    muscleCab.castShadow = true;
    muscleCab.receiveShadow = true;
    group.add(muscleCab);
    addBox(group, 0.92, 0.08, 1.42, -0.2, 1.36, 0, paintMat);

    // Supercharger hood blower scoop
    addBox(group, 0.75, 0.24, 0.56, 1.24, 0.96, 0, trimMat);
    addBox(group, 0.22, 0.18, 0.44, 1.56, 0.98, 0, chromeMat);

    // Black ducktail spoiler
    addBox(group, 0.28, 0.24, 2.04, -2.08, 0.98, 0, carbonMat);

    // Headlights & wide tail lamps
    addBox(group, 0.08, 0.16, 0.44, 2.2, 0.62, -0.68, headMat, false);
    addBox(group, 0.08, 0.16, 0.44, 2.2, 0.62, 0.68, headMat, false);
    addBox(group, 0.08, 0.18, 0.54, -2.14, 0.68, -0.66, brakeMat, false);
    addBox(group, 0.08, 0.18, 0.54, -2.14, 0.68, 0.66, brakeMat, false);

    for (const zOff of [-0.56, 0.56]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.85, 10), flameMat);
      cone.rotation.z = Math.PI / 2;
      cone.position.set(-2.5, 0.32, zOff);
      cone.visible = false;
      group.add(cone);
      boostMeshes.push(cone);
    }

    addWheel(group, 1.32, wheelRadius, -1.04, wheelRadius, 0.34, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, 1.32, wheelRadius, 1.04, wheelRadius, 0.34, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.32, wheelRadius + 0.02, -1.06, wheelRadius + 0.02, 0.4, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.32, wheelRadius + 0.02, 1.06, wheelRadius + 0.02, 0.4, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
  } else if (id === 'rally_rs') {
    // Compact AWD Rally Hatch with roof scoop, quad fog-light pod & rear wing
    addBox(group, 3.9, 0.16, 2.04, 0, 0.28, 0, carbonMat);
    const bodyGeom = createExtrudedProfile(
      [
        [-1.92, 0.34],
        [1.92, 0.34],
        [1.96, 0.78],
        [0.85, 0.88],
        [-1.82, 0.92],
      ],
      1.9,
      0.05,
      0.06
    );
    const rallyBody = new THREE.Mesh(bodyGeom, paintMat);
    rallyBody.castShadow = true;
    rallyBody.receiveShadow = true;
    group.add(rallyBody);

    // Hatchback cabin + roof scoop
    const cabGeom = createExtrudedProfile(
      [
        [-1.62, 0.9],
        [0.72, 0.86],
        [0.24, 1.4],
        [-1.36, 1.38],
      ],
      1.54,
      0.05,
      0.05
    );
    const rallyCab = new THREE.Mesh(cabGeom, glassMat);
    rallyCab.castShadow = true;
    rallyCab.receiveShadow = true;
    group.add(rallyCab);
    addBox(group, 1.46, 0.09, 1.42, -0.58, 1.4, 0, paintMat);
    addBox(group, 0.46, 0.14, 0.4, -0.18, 1.49, 0, stripeMat);

    // Tall rear rally wing
    addBox(group, 0.36, 0.09, 1.94, -1.84, 1.48, 0, carbonMat);
    addBox(group, 0.32, 0.32, 0.08, -1.8, 1.28, -0.82, carbonMat);
    addBox(group, 0.32, 0.32, 0.08, -1.8, 1.28, 0.82, carbonMat);

    // Headlights + quad rally hood fog-light pod
    addBox(group, 0.08, 0.15, 0.4, 1.96, 0.64, -0.64, headMat, false);
    addBox(group, 0.08, 0.15, 0.4, 1.96, 0.64, 0.64, headMat, false);
    addBox(group, 0.18, 0.16, 0.82, 1.38, 0.92, 0, trimMat);
    for (const zOff of [-0.28, -0.09, 0.09, 0.28]) {
      addBox(group, 0.08, 0.12, 0.12, 1.48, 0.92, zOff, headMat, false);
    }
    addBox(group, 0.08, 0.2, 0.42, -1.92, 0.72, -0.66, brakeMat, false);
    addBox(group, 0.08, 0.2, 0.42, -1.92, 0.72, 0.66, brakeMat, false);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.8, 10), flameMat);
    cone.rotation.z = Math.PI / 2;
    cone.position.set(-2.26, 0.34, 0.48);
    cone.visible = false;
    group.add(cone);
    boostMeshes.push(cone);

    addWheel(group, 1.16, wheelRadius, -0.98, wheelRadius, 0.34, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, 1.16, wheelRadius, 0.98, wheelRadius, 0.34, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.18, wheelRadius, -0.98, wheelRadius, 0.36, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.18, wheelRadius, 0.98, wheelRadius, 0.36, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
  } else {
    // Default: 'street_gt' Sport Coupe
    addBox(group, 4.15, 0.15, 2.08, 0, 0.25, 0, carbonMat);
    const bodyGeom = createExtrudedProfile(
      [
        [-2.04, 0.32],
        [2.05, 0.32],
        [2.12, 0.68],
        [0.82, 0.82],
        [-0.78, 0.86],
        [-2.02, 0.84],
      ],
      1.92,
      0.06,
      0.07
    );
    const gtBody = new THREE.Mesh(bodyGeom, paintMat);
    gtBody.castShadow = true;
    gtBody.receiveShadow = true;
    group.add(gtBody);

    // Center white racing stripe
    addBox(group, 4.05, 0.04, 0.34, 0.02, 0.87, 0, stripeMat, false);

    // Cabin + painted roof
    const cabGeom = createExtrudedProfile(
      [
        [-1.08, 0.82],
        [0.68, 0.78],
        [0.24, 1.28],
        [-0.68, 1.28],
      ],
      1.48,
      0.05,
      0.06
    );
    const gtCab = new THREE.Mesh(cabGeom, glassMat);
    gtCab.castShadow = true;
    gtCab.receiveShadow = true;
    group.add(gtCab);
    addBox(group, 0.94, 0.08, 1.36, -0.22, 1.3, 0, paintMat);

    // Subtle sport wing
    addBox(group, 0.28, 0.07, 1.88, -1.9, 1.0, 0, carbonMat);
    addBox(group, 0.12, 0.16, 0.08, -1.88, 0.9, -0.62, carbonMat);
    addBox(group, 0.12, 0.16, 0.08, -1.88, 0.9, 0.62, carbonMat);

    // Headlights & brake lights
    addBox(group, 0.08, 0.14, 0.42, 2.1, 0.56, -0.64, headMat, false);
    addBox(group, 0.08, 0.14, 0.42, 2.1, 0.56, 0.64, headMat, false);
    addBox(group, 0.08, 0.15, 0.48, -2.04, 0.68, -0.62, brakeMat, false);
    addBox(group, 0.08, 0.15, 0.48, -2.04, 0.68, 0.62, brakeMat, false);

    for (const zOff of [-0.46, 0.46]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.8, 10), flameMat);
      cone.rotation.z = Math.PI / 2;
      cone.position.set(-2.38, 0.34, zOff);
      cone.visible = false;
      group.add(cone);
      boostMeshes.push(cone);
    }

    addWheel(group, 1.26, wheelRadius, -0.98, wheelRadius, 0.32, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, 1.26, wheelRadius, 0.98, wheelRadius, 0.32, true, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.26, wheelRadius, -1.0, wheelRadius, 0.36, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
    addWheel(group, -1.26, wheelRadius, 1.0, wheelRadius, 0.36, false, tireMat, rimMat, hubMat, frontWheelPivots, wheelSpinners);
  }

  let spinAngle = 0;

  return {
    group: rootGroup,
    bodyPivot: group,
    paintMat,
    wheelSpinners,
    frontWheelPivots,
    brakeLights,
    headlightGlow,
    boostMeshes,
    spinAngle,
    setBraking(braking: boolean) {
      activeBraking = braking;
      const intensity = braking ? 3.6 : 0.75;
      for (const m of brakeLights) {
        if (m.emissiveIntensity !== intensity) {
          m.emissiveIntensity = intensity;
          m.emissive.set(braking ? '#ff2424' : '#991b1b');
        }
      }
      const glbIntensity = braking ? 3.8 : 0.85;
      for (const m of glbBrakeMaterials) {
        if (m.emissiveIntensity !== glbIntensity) {
          m.emissiveIntensity = glbIntensity;
          m.emissive.set(braking ? '#ff2424' : '#b91c1c');
        }
      }
    },
    setBoosting(boosting: boolean, timeSec: number) {
      const pulse = 0.85 + Math.sin(timeSec * 42) * 0.22;
      for (const m of boostMeshes) {
        m.visible = boosting;
        if (boosting) {
          m.scale.set(1, pulse, 1);
        }
      }
    },
    setSteer(steer: number) {
      activeSteer = steer;
      const targetRotY = -steer;
      for (const p of frontWheelPivots) {
        p.rotation.y = targetRotY;
      }
    },
    setPaintColor(hex: string) {
      activePaintHex = hex;
      paintMat.color.set(hex);
      for (const m of glbPaintMaterials) {
        m.color.set(hex);
      }
    },
    setElevationAndPitch(zUnits: number, vzUnits: number) {
      group.position.y = Math.max(0, zUnits);
      group.rotation.z = zUnits > 0.05 ? THREE.MathUtils.clamp(vzUnits * 0.018, -0.32, 0.32) : 0;
      const elev = Math.max(0, zUnits);
      const airScale = 1 + Math.min(0.4, elev * 0.07);
      shadowPlane.scale.set(airScale, airScale, 1);
      // Fade out contact plane when riding elevated ramps or airborne so real shadow takes over cleanly
      if (realShadowsEnabled && elev > 0.14) {
        shadowMat.opacity = Math.max(0, baseShadowOpacity * (1 - (elev - 0.14) * 1.4));
      } else {
        shadowMat.opacity = Math.max(0.24, baseShadowOpacity * (1 - elev * 0.14));
      }
    },
    advanceWheels(fwdSpeedUnitsPerSec: number, dt: number) {
      spinAngle -= (fwdSpeedUnitsPerSec * dt) / wheelRadius;
      for (const s of wheelSpinners) {
        s.rotation.z = spinAngle;
      }
      for (const s of wheelSpinnersX) {
        s.rotation.x = spinAngle;
      }
    },
    dispose() {
      isDisposed = true;
      if (GLB_CAR_REGISTRY[id]) {
        shadowPlane.geometry.dispose();
        shadowMat.dispose();
        for (const bm of boostMeshes) {
          if (bm instanceof THREE.Mesh) {
            bm.geometry.dispose();
          }
        }
        if (!glbLoaded) {
          group.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
            }
          });
        }
        for (const mat of glbOwnedMaterials) {
          mat.dispose();
        }
        paintMat.dispose();
        carbonMat.dispose();
        trimMat.dispose();
        chromeMat.dispose();
        glassMat.dispose();
        stripeMat.dispose();
        tireMat.dispose();
        rimMat.dispose();
        hubMat.dispose();
        headMat.dispose();
        brakeMat.dispose();
        flameMat.dispose();
        return;
      }
      const disposedMats = new Set<THREE.Material>();
      rootGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (mat && !disposedMats.has(mat)) {
              disposedMats.add(mat);
              mat.dispose();
            }
          }
        }
      });
    },
  };
}
