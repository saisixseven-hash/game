export type GamePhase = 'lobby' | 'countdown' | 'racing' | 'results';

export type RoomMode = 'race' | 'free_roam';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

export type UpgradeKey = 'engine' | 'handling' | 'nitro';

export type CarId =
  | 'street_gt'
  | 'rally_rs'
  | 'nissan_nismo_rc'
  | 'muscle_v8'
  | 'tesla_roadster'
  | 'mercedes_eqe'
  | 'lamborghini_sv'
  | 'formula_x'
  | 'hyper_ev';

export interface CarSpec {
  id: CarId;
  name: string;
  category: string;
  price: number;
  description: string;
  defaultColor: string;
  accelMult: number;
  speedMult: number;
  handlingMult: number;
  nitroMult: number;
  offRoadRetention: number;
  stats: {
    speed: number;
    accel: number;
    handling: number;
    nitro: number;
  };
}

export const DEFAULT_CAR_ID: CarId = 'street_gt';

export const CAR_CATALOG: CarSpec[] = [
  {
    id: 'street_gt',
    name: 'Porsche 911 Carrera 4S',
    category: 'AWD Sports Car',
    price: 0,
    description: 'Rear-engine precision icon with widebody stance, active aero, and balanced grip.',
    defaultColor: '#cbd5e1',
    accelMult: 1.05,
    speedMult: 1.04,
    handlingMult: 1.08,
    nitroMult: 1.02,
    offRoadRetention: 1.0,
    stats: { speed: 7, accel: 7, handling: 8, nitro: 6 },
  },
  {
    id: 'rally_rs',
    name: 'Rally RS',
    category: 'AWD Rally',
    price: 120,
    description: 'Agile AWD hatch with rapid corner exit and extra off-road traction.',
    defaultColor: '#38bdf8',
    accelMult: 1.07,
    speedMult: 0.99,
    handlingMult: 1.13,
    nitroMult: 1.05,
    offRoadRetention: 1.24,
    stats: { speed: 6, accel: 8, handling: 9, nitro: 7 },
  },
  {
    id: 'nissan_nismo_rc',
    name: 'Nissan Leaf Nismo RC',
    category: 'Electric GT Prototype',
    price: 180,
    description: 'Carbon monocoque electric silhouette racer with massive rear wing and razor apex bite.',
    defaultColor: '#e2e8f0',
    accelMult: 1.14,
    speedMult: 1.09,
    handlingMult: 1.16,
    nitroMult: 1.1,
    offRoadRetention: 1.02,
    stats: { speed: 8, accel: 9, handling: 9, nitro: 8 },
  },
  {
    id: 'muscle_v8',
    name: 'Muscle V8',
    category: 'V8 Coupe',
    price: 240,
    description: 'Raw straight-line acceleration and top-end speed built for long straights.',
    defaultColor: '#f59e0b',
    accelMult: 1.12,
    speedMult: 1.1,
    handlingMult: 0.94,
    nitroMult: 1.12,
    offRoadRetention: 0.96,
    stats: { speed: 9, accel: 9, handling: 5, nitro: 8 },
  },
  {
    id: 'tesla_roadster',
    name: 'Tesla Roadster',
    category: 'Electric Supercar',
    price: 290,
    description: 'Sleek brushed-silver electric hyper-coupe with dark glass dome and instant launch.',
    defaultColor: '#f1f5f9',
    accelMult: 1.19,
    speedMult: 1.13,
    handlingMult: 1.11,
    nitroMult: 1.14,
    offRoadRetention: 1.02,
    stats: { speed: 9, accel: 10, handling: 8, nitro: 9 },
  },
  {
    id: 'mercedes_eqe',
    name: 'Mercedes-Benz EQE',
    category: 'Electric Luxury GT',
    price: 360,
    description: 'Aerodynamic executive electric tourer with whisper-quiet cruising and dual-motor AWD.',
    defaultColor: '#94a3b8',
    accelMult: 1.15,
    speedMult: 1.14,
    handlingMult: 1.12,
    nitroMult: 1.12,
    offRoadRetention: 1.02,
    stats: { speed: 9, accel: 9, handling: 8, nitro: 8 },
  },
  {
    id: 'lamborghini_sv',
    name: 'Aventador LP750-4 SV',
    category: 'V12 Supercar',
    price: 420,
    description: 'Naturally aspirated V12 flagship with fixed carbon wing, aggressive splitter, and thunderous launch.',
    defaultColor: '#dc2626',
    accelMult: 1.17,
    speedMult: 1.16,
    handlingMult: 1.15,
    nitroMult: 1.14,
    offRoadRetention: 0.98,
    stats: { speed: 10, accel: 10, handling: 9, nitro: 9 },
  },
  {
    id: 'formula_x',
    name: 'Formula X',
    category: 'Open-Wheel',
    price: 490,
    description: 'High-downforce circuit racer with razor-sharp apex bite and speed.',
    defaultColor: '#22c55e',
    accelMult: 1.1,
    speedMult: 1.12,
    handlingMult: 1.21,
    nitroMult: 1.08,
    offRoadRetention: 0.92,
    stats: { speed: 9, accel: 8, handling: 10, nitro: 7 },
  },
  {
    id: 'hyper_ev',
    name: 'Hyper EV',
    category: 'Prototype Hypercar',
    price: 560,
    description: 'Instant electric torque, extreme velocity, and extended nitro reserves.',
    defaultColor: '#a855f7',
    accelMult: 1.17,
    speedMult: 1.17,
    handlingMult: 1.13,
    nitroMult: 1.2,
    offRoadRetention: 1.04,
    stats: { speed: 10, accel: 10, handling: 9, nitro: 10 },
  },
];

const CAR_MAP = new Map<CarId, CarSpec>(CAR_CATALOG.map((c) => [c.id, c]));

export function sanitizeCarId(raw: unknown): CarId {
  if (typeof raw === 'string' && CAR_MAP.has(raw as CarId)) {
    return raw as CarId;
  }
  return DEFAULT_CAR_ID;
}

export function getCarSpec(carId: unknown): CarSpec {
  return CAR_MAP.get(sanitizeCarId(carId)) || CAR_CATALOG[0];
}

export function getBotCarId(difficulty: BotDifficulty, slot: number): CarId {
  if (difficulty === 'easy') {
    const easyCars: CarId[] = ['street_gt', 'rally_rs', 'nissan_nismo_rc'];
    return easyCars[slot % easyCars.length];
  }
  if (difficulty === 'hard') {
    const hardCars: CarId[] = [
      'lamborghini_sv',
      'mercedes_eqe',
      'tesla_roadster',
      'formula_x',
      'hyper_ev',
    ];
    return hardCars[slot % hardCars.length];
  }
  const med: CarId[] = [
    'rally_rs',
    'nissan_nismo_rc',
    'muscle_v8',
    'mercedes_eqe',
    'tesla_roadster',
    'street_gt',
  ];
  return med[slot % med.length];
}

export interface CarUpgrades {
  engine: number;   // 0..5: acceleration & top speed
  handling: number; // 0..5: steering & cornering grip
  nitro: number;    // 0..5: nitro recharge & boost strength
}

export const DEFAULT_UPGRADES: CarUpgrades = {
  engine: 0,
  handling: 0,
  nitro: 0,
};

export const MAX_UPGRADE_LEVEL = 5;

export const UPGRADE_COSTS = [60, 110, 175, 250, 350];

export const PLACEMENT_POINTS = [100, 70, 50, 35, 25, 15, 10, 5];

export function getPointsForPlace(placeIndexZeroBased: number): number {
  return PLACEMENT_POINTS[placeIndexZeroBased] ?? 5;
}

export function getUpgradeCost(currentLevel: number): number | null {
  if (currentLevel < 0 || currentLevel >= MAX_UPGRADE_LEVEL) return null;
  return UPGRADE_COSTS[currentLevel];
}

export function sanitizeUpgrades(raw: unknown): CarUpgrades {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const clamp = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v)
      ? Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(v)))
      : 0;
  return {
    engine: clamp(obj.engine),
    handling: clamp(obj.handling),
    nitro: clamp(obj.nitro),
  };
}

export type FreeRoamWorld = 'city' | 'horizon';

export type HandlingPreset = 'grip' | 'drift';

export interface CarInput {
  throttle: number; // -1 to 1
  steer: number;    // -1 to 1
  boost: boolean;
  handbrake?: boolean;
  preset?: HandlingPreset;
}

export interface TrackSegment {
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
}

export type TrackTheme =
  | 'parkland'
  | 'desert'
  | 'night'
  | 'snow'
  | 'coastal'
  | 'championship'
  | 'horizon';

export interface TrackStyle {
  theme: TrackTheme;
  turfColor: string;
  gridColor: string;
  shoulderColor: string;
  asphaltColor: string;
  grooveColor: string;
  kerbA: string;
  kerbB: string;
  centerLineColor: string;
}

export interface TrackTree {
  x: number;
  y: number;
  r: number;
  kind: 'primary' | 'secondary';
  shade: string;
}

export interface TrackObstacle {
  id: number;
  kind: 'temple' | 'gantry_pillar' | 'drift_pylon';
  shape: 'circle' | 'obb';
  x: number;
  y: number;
  r: number;
  halfW: number;
  halfH: number;
  rot: number;
  height: number;
}

export interface TrackRamp {
  id: number;
  segIdx: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  halfWidth: number;
  length: number;
  height: number;
}

export interface TrackDriftZone {
  id: number;
  name: string;
  startSeg: number;
  endSeg: number;
  x: number;
  y: number;
}

export interface DestructibleProp {
  id: number;
  x: number;
  y: number;
  r: number;
  rot: number;
  kind: 'fence' | 'cactus' | 'crate';
}

export interface TrackData {
  id: number;
  name: string;
  subtitle: string;
  style: TrackStyle;
  segments: TrackSegment[];
  N: number;
  trees: TrackTree[];
  obstacles: TrackObstacle[];
  ramps: TrackRamp[];
  driftZones: TrackDriftZone[];
  destructibles: DestructibleProp[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  };
}

export interface RacerState {
  id: string;
  name: string;
  colorIdx: number;
  color: string;
  isBot: boolean;
  slot: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  steerVisual: number;
  braking: boolean;
  drifting: boolean;
  nitro: number;
  boosting: boolean;
  lap: number;
  nextCheckpoint: number;
  segIdx: number;
  progress: number;
  finished: boolean;
  finishTime: number | null;
  botLaneOffset: number;
  botDifficulty?: BotDifficulty;
  carId: CarId;
  upgrades: CarUpgrades;
  lapStartTime: number;
  bestLapTime: number | null;
}

export interface CarSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  steerVisual: number;
  braking: boolean;
  drifting: boolean;
  nitro: number;
  boosting: boolean;
  lap: number;
  nextCheckpoint: number;
  segIdx: number;
  progress: number;
  finished: boolean;
  finishTime: number | null;
  bestLapTime: number | null;
}

export type ClientMessage =
  | { type: 'create_room'; name: string; solo?: boolean; mode?: RoomMode; freeRoamWorld?: FreeRoamWorld; trackIndex?: number; botDifficulty?: BotDifficulty; carId?: CarId; upgrades?: CarUpgrades; color?: string }
  | { type: 'join_room'; code: string; name: string; carId?: CarId; upgrades?: CarUpgrades; color?: string }
  | { type: 'update_settings'; trackIndex?: number; totalLaps?: number; botDifficulty?: BotDifficulty; mode?: RoomMode; freeRoamWorld?: FreeRoamWorld }
  | { type: 'switch_track'; trackIndex: number }
  | { type: 'warp_city'; districtIndex: number }
  | { type: 'reset_car' }
  | { type: 'select_car'; carId: CarId; upgrades?: CarUpgrades }
  | { type: 'set_color'; color: string }
  | { type: 'update_upgrades'; upgrades: CarUpgrades }
  | { type: 'add_bot'; difficulty?: BotDifficulty }
  | { type: 'set_bot_difficulty'; botId: string; difficulty: BotDifficulty }
  | { type: 'remove_bot'; botId: string }
  | { type: 'start_race' }
  | { type: 'back_to_lobby' }
  | { type: 'leave_room' }
  | { type: 'input'; input: CarInput };

export type ServerMessage =
  | {
      type: 'room_joined';
      roomCode: string;
      playerId: string;
      hostId: string;
      isSolo: boolean;
      mode: RoomMode;
      freeRoamWorld: FreeRoamWorld;
      phase: GamePhase;
      trackIndex: number;
      totalLaps: number;
      botDifficulty: BotDifficulty;
      racers: RacerState[];
      countdownTimer: number;
      raceElapsed: number;
    }
  | {
      type: 'lobby_state';
      hostId: string;
      mode: RoomMode;
      freeRoamWorld: FreeRoamWorld;
      phase: GamePhase;
      trackIndex: number;
      totalLaps: number;
      botDifficulty: BotDifficulty;
      racers: RacerState[];
    }
  | {
      type: 'race_started';
      mode: RoomMode;
      freeRoamWorld: FreeRoamWorld;
      trackIndex: number;
      totalLaps: number;
      racers: RacerState[];
      countdownTimer: number;
    }
  | {
      type: 'world_state';
      phase: GamePhase;
      countdownTimer: number;
      raceElapsed: number;
      cars: CarSnapshot[];
    }
  | { type: 'error'; message: string };

export const CAR_COLORS = [
  '#ef4444', // Crimson Red
  '#38bdf8', // Racing Sky
  '#22c55e', // Emerald
  '#f59e0b', // Amber Gold
  '#a855f7', // Violet
  '#f97316', // Sunset Orange
  '#14b8a6', // Teal
  '#ec4899', // Magenta
];

export const TRACK_HALF_WIDTH = 105;
export const NUM_CHECKPOINTS = 8;
export const MAX_RACERS = 8;

export interface TrackDefinition {
  name: string;
  subtitle: string;
  style: TrackStyle;
  points: [number, number][];
}

export const TRACK_DEFS: TrackDefinition[] = [
  {
    name: 'Level 1 · Sunset Grand Prix',
    subtitle: 'Parkland circuit with sweeping turns & classic hairpin',
    style: {
      theme: 'parkland',
      turfColor: '#19351d',
      gridColor: 'rgba(255, 255, 255, 0.035)',
      shoulderColor: '#3f6212',
      asphaltColor: '#334155',
      grooveColor: '#1e293b',
      kerbA: '#dc2626',
      kerbB: '#f8fafc',
      centerLineColor: 'rgba(255, 255, 255, 0.24)',
    },
    points: [
      [500, 350], [1150, 320], [1750, 360], [2200, 580],
      [2180, 1020], [1760, 1180], [1400, 960], [1050, 1260],
      [620, 1320], [340, 1060], [320, 620],
    ],
  },
  {
    name: 'Level 2 · Serpent Canyon',
    subtitle: 'Red-rock desert snake with deep winding switchbacks',
    style: {
      theme: 'desert',
      turfColor: '#5c2d16',
      gridColor: 'rgba(253, 186, 116, 0.05)',
      shoulderColor: '#9a5425',
      asphaltColor: '#2d2826',
      grooveColor: '#1f1b1a',
      kerbA: '#f59e0b',
      kerbB: '#fef3c7',
      centerLineColor: 'rgba(251, 191, 36, 0.34)',
    },
    points: [
      [420, 340], [1050, 260], [1300, 660], [1680, 260],
      [2340, 340], [2420, 760], [1920, 860], [2340, 1240],
      [1740, 1340], [1380, 1000], [1020, 1340], [420, 1240],
      [660, 820], [280, 620],
    ],
  },
  {
    name: 'Level 3 · Midnight Speedway',
    subtitle: 'Floodlit night super-oval built for top-speed drafting',
    style: {
      theme: 'night',
      turfColor: '#090f1e',
      gridColor: 'rgba(56, 189, 248, 0.055)',
      shoulderColor: '#1e293b',
      asphaltColor: '#1f2937',
      grooveColor: '#111827',
      kerbA: '#06b6d4',
      kerbB: '#e2e8f0',
      centerLineColor: 'rgba(56, 189, 248, 0.35)',
    },
    points: [
      [680, 380], [1320, 350], [1960, 380], [2360, 780],
      [1960, 1180], [1320, 1210], [680, 1180], [280, 780],
    ],
  },
  {
    name: 'Level 4 · Alpine Hairpins',
    subtitle: 'Snow-dusted mountain pass with sharp technical hairpins',
    style: {
      theme: 'snow',
      turfColor: '#243547',
      gridColor: 'rgba(224, 242, 254, 0.055)',
      shoulderColor: '#94a3b8',
      asphaltColor: '#25303d',
      grooveColor: '#17202b',
      kerbA: '#2563eb',
      kerbB: '#f8fafc',
      centerLineColor: 'rgba(186, 230, 253, 0.34)',
    },
    points: [
      [360, 320], [920, 260], [1080, 660], [1460, 260],
      [2020, 260], [2440, 500], [2060, 760], [2440, 1080],
      [1960, 1340], [1440, 1060], [1080, 1360], [540, 1280],
      [260, 940], [560, 680], [260, 480],
    ],
  },
  {
    name: 'Level 5 · Coastal Bay',
    subtitle: 'Ocean causeway & sandy twin-peninsula harbor bends',
    style: {
      theme: 'coastal',
      turfColor: '#0c4a6e',
      gridColor: 'rgba(186, 230, 253, 0.06)',
      shoulderColor: '#d4a359',
      asphaltColor: '#3f4956',
      grooveColor: '#28313d',
      kerbA: '#f97316',
      kerbB: '#fff7ed',
      centerLineColor: 'rgba(255, 255, 255, 0.30)',
    },
    points: [
      [360, 320], [1360, 300], [2360, 320], [2520, 620],
      [2320, 960], [1880, 860], [1660, 1260], [1220, 1260],
      [1020, 840], [640, 1240], [300, 1080], [280, 640],
    ],
  },
  {
    name: 'Level 6 · Apex Championship',
    subtitle: 'Twilight Grand Prix loop with bus-stop chicane & carousel',
    style: {
      theme: 'championship',
      turfColor: '#17152b',
      gridColor: 'rgba(192, 132, 252, 0.05)',
      shoulderColor: '#4c1d95',
      asphaltColor: '#1f1f26',
      grooveColor: '#121217',
      kerbA: '#e11d48',
      kerbB: '#fbbf24',
      centerLineColor: 'rgba(251, 191, 36, 0.30)',
    },
    points: [
      [480, 300], [1280, 280], [2080, 300], [2480, 560],
      [2280, 900], [2460, 1220], [1900, 1340], [1540, 960],
      [1160, 960], [920, 1320], [420, 1260], [240, 880],
      [540, 660], [280, 460],
    ],
  },
  {
    name: 'Level 7 · Horizon Valley',
    subtitle: 'Sun-drenched open highway linking Desert Canyon, Jungle Ruins & Coastal Ocean',
    style: {
      theme: 'horizon',
      turfColor: '#9c4e28',
      gridColor: 'rgba(253, 186, 116, 0.05)',
      shoulderColor: '#c77c3e',
      asphaltColor: '#2d333b',
      grooveColor: '#1f242b',
      kerbA: '#ff4d2e',
      kerbB: '#fef3c7',
      centerLineColor: 'rgba(251, 191, 36, 0.42)',
    },
    points: [
      [340, 360], [980, 220], [1620, 380], [2280, 240],
      [2880, 460], [3080, 980], [2720, 1460], [2180, 1680],
      [1520, 1520], [920, 1740], [360, 1500], [140, 1020],
      [420, 740], [140, 520],
    ],
  },
];

export const HORIZON_TRACK_INDEX = TRACK_DEFS.length - 1;

export interface HorizonSpawn {
  name: string;
  segFrac: number;
}

export const HORIZON_BIOME_SPAWNS: HorizonSpawn[] = [
  { name: 'Red-Rock Canyon', segFrac: 0.04 },
  { name: 'Jungle Temple Ruins', segFrac: 0.28 },
  { name: 'Golden Coast Highway', segFrac: 0.62 },
];

export function getHorizonBiomeName(x: number, y: number): string {
  if (y > 1220) return 'Golden Coast';
  if (x > 1520) return 'Lush Jungle';
  return 'Red-Rock Canyon';
}

function catmullRom(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number
): [number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (
      2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
    ),
    0.5 * (
      2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
    ),
  ];
}

const trackCache = new Map<number, TrackData>();

export function buildTrack(trackIndex: number): TrackData {
  const idx = Math.max(0, Math.min(TRACK_DEFS.length - 1, trackIndex));
  const cached = trackCache.get(idx);
  if (cached) return cached;

  const def = TRACK_DEFS[idx];
  const pts = def.points;
  const M = pts.length;

  const dense: [number, number][] = [];
  const stepsPerSeg = 32;
  for (let i = 0; i < M; i++) {
    const p0 = pts[(i - 1 + M) % M];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % M];
    const p3 = pts[(i + 2) % M];
    for (let s = 0; s < stepsPerSeg; s++) {
      dense.push(catmullRom(p0, p1, p2, p3, s / stepsPerSeg));
    }
  }

  const cumLen = [0];
  let totalLen = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i % dense.length];
    totalLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cumLen.push(totalLen);
  }

  const N = Math.round(totalLen / 32);
  const segments: TrackSegment[] = [];
  let dIdx = 0;
  for (let i = 0; i < N; i++) {
    const target = (i / N) * totalLen;
    while (dIdx < dense.length - 1 && cumLen[dIdx + 1] < target) dIdx++;
    const l0 = cumLen[dIdx];
    const l1 = cumLen[dIdx + 1];
    const frac = l1 > l0 ? (target - l0) / (l1 - l0) : 0;
    const a = dense[dIdx];
    const b = dense[(dIdx + 1) % dense.length];
    segments.push({
      x: a[0] + (b[0] - a[0]) * frac,
      y: a[1] + (b[1] - a[1]) * frac,
      tx: 1,
      ty: 0,
      nx: 0,
      ny: 1,
    });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < N; i++) {
    const prev = segments[(i - 1 + N) % N];
    const next = segments[(i + 1) % N];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    segments[i].tx = dx / len;
    segments[i].ty = dy / len;
    segments[i].nx = -dy / len;
    segments[i].ny = dx / len;
    minX = Math.min(minX, segments[i].x);
    minY = Math.min(minY, segments[i].y);
    maxX = Math.max(maxX, segments[i].x);
    maxY = Math.max(maxY, segments[i].y);
  }

  // Jump ramps placed along straighter road sections (generated before obstacles/trees for clean spacing)
  const ramps: TrackRamp[] = [];
  const rampFracs = def.style.theme === 'horizon' ? [0.14, 0.44, 0.72, 0.90] : [0.22, 0.68];
  rampFracs.forEach((frac, rIdx) => {
    const sIdx = Math.floor(N * frac) % N;
    const s = segments[sIdx];
    ramps.push({
      id: rIdx,
      segIdx: sIdx,
      x: s.x,
      y: s.y,
      tx: s.tx,
      ty: s.ty,
      nx: s.nx,
      ny: s.ny,
      halfWidth: 52,
      length: 92,
      height: def.style.theme === 'horizon' ? 28 : 22,
    });
  });

  // Drift Zones on curved sections
  const driftZones: TrackDriftZone[] = [];
  const driftSpecs =
    def.style.theme === 'horizon'
      ? [
          { name: 'Canyon Switchback', f0: 0.05, f1: 0.12 },
          { name: 'Temple Bend', f0: 0.30, f1: 0.39 },
          { name: 'Coastal Sweeper', f0: 0.54, f1: 0.64 },
        ]
      : [{ name: 'Apex Drift Zone', f0: 0.42, f1: 0.52 }];
  driftSpecs.forEach((dz, dIdx) => {
    const startSeg = Math.floor(N * dz.f0) % N;
    const endSeg = Math.floor(N * dz.f1) % N;
    const midSeg = segments[Math.floor((startSeg + endSeg) * 0.5) % N];
    driftZones.push({
      id: dIdx,
      name: dz.name,
      startSeg,
      endSeg,
      x: midSeg.x,
      y: midSeg.y,
    });
  });

  // Solid architectural & trackside obstacles (temples, gantry pillars, drift zone pylons)
  const obstacles: TrackObstacle[] = [];
  let obsId = 0;

  // Start/Finish Gantry steel pillars
  const s0 = segments[0];
  const s0Angle = Math.atan2(s0.ty, s0.tx);
  const gantryOff = TRACK_HALF_WIDTH + 13;
  for (const side of [-1, 1]) {
    obstacles.push({
      id: obsId++,
      kind: 'gantry_pillar',
      shape: 'obb',
      x: s0.x + s0.nx * (side * gantryOff),
      y: s0.y + s0.ny * (side * gantryOff),
      r: 5,
      halfW: 3.5,
      halfH: 3.5,
      rot: s0Angle,
      height: 62,
    });
  }

  // Drift Zone gate pylons
  const pylonOff = TRACK_HALF_WIDTH + 14;
  for (const dz of driftZones) {
    for (const segIdx of [dz.startSeg, dz.endSeg]) {
      const seg = segments[segIdx];
      if (!seg) continue;
      for (const side of [-1, 1]) {
        obstacles.push({
          id: obsId++,
          kind: 'drift_pylon',
          shape: 'circle',
          x: seg.x + seg.nx * (side * pylonOff),
          y: seg.y + seg.ny * (side * pylonOff),
          r: 4,
          halfW: 4,
          halfH: 4,
          rot: 0,
          height: 44,
        });
      }
    }
  }

  // Horizon Valley Mayan Stone Temple Ruins (guaranteed clear of asphalt road & shoulders)
  if (def.style.theme === 'horizon') {
    const templeCandidates = [
      { x: 2450, y: 720, half: 70 },
      { x: 1850, y: 620, half: 70 },
      { x: 2820, y: 1080, half: 70 },
    ];
    for (const cand of templeCandidates) {
      let tx = cand.x;
      let ty = cand.y;
      // Ensure at least TRACK_HALF_WIDTH + 95 clearance from every road segment
      for (let pass = 0; pass < 4; pass++) {
        let closestSeg = segments[0];
        let minDist = Infinity;
        for (let i = 0; i < N; i++) {
          const d = Math.hypot(tx - segments[i].x, ty - segments[i].y);
          if (d < minDist) {
            minDist = d;
            closestSeg = segments[i];
          }
        }
        const needed = TRACK_HALF_WIDTH + cand.half + 42;
        if (minDist < needed && minDist > 0.01) {
          const push = needed - minDist + 10;
          tx += ((tx - closestSeg.x) / minDist) * push;
          ty += ((ty - closestSeg.y) / minDist) * push;
        } else {
          break;
        }
      }
      obstacles.push({
        id: obsId++,
        kind: 'temple',
        shape: 'obb',
        x: tx,
        y: ty,
        r: cand.half * 1.42,
        halfW: cand.half,
        halfH: cand.half,
        rot: 0,
        height: 95,
      });
    }
  }

  const trees: TrackTree[] = [];
  let seed = (idx + 1) * 9187;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let t = 0; t < (def.style.theme === 'horizon' ? 460 : 340); t++) {
    const tx = minX - 800 + rand() * (maxX - minX + 1600);
    const ty = minY - 800 + rand() * (maxY - minY + 1600);
    // Keep Golden Coast biome props north of the ocean shoreline
    if (def.style.theme === 'horizon' && ty > 1835) continue;

    const rVal = 18 + rand() * 20;
    const isPrimary = rand() > 0.35;
    const candidateKind: TrackTree['kind'] = isPrimary ? 'primary' : 'secondary';
    const colInfo = getTrackTreeCollider(def.style.theme, {
      x: tx,
      y: ty,
      r: rVal,
      kind: candidateKind,
      shade: '',
    });

    let minDist = Infinity;
    for (let i = 0; i < N; i += 2) {
      const d = Math.hypot(tx - segments[i].x, ty - segments[i].y);
      if (d < minDist) minDist = d;
    }
    let hitsObstacle = false;
    for (const obs of obstacles) {
      if (Math.hypot(tx - obs.x, ty - obs.y) < obs.r + colInfo.r + 24) {
        hitsObstacle = true;
        break;
      }
    }
    if (!hitsObstacle && minDist > TRACK_HALF_WIDTH + 38 + colInfo.r) {
      let shade = '#14532d';
      if (def.style.theme === 'horizon') {
        const biome = getHorizonBiomeName(tx, ty);
        if (biome === 'Red-Rock Canyon') {
          shade = isPrimary ? '#4d7c0f' : '#b4532a';
        } else if (biome === 'Lush Jungle') {
          shade = isPrimary ? '#15803d' : '#78716c';
        } else {
          shade = isPrimary ? '#16a34a' : '#eab308';
        }
      } else if (def.style.theme === 'desert') {
        shade = isPrimary ? '#3f6212' : '#9a3412';
      } else if (def.style.theme === 'snow') {
        shade = isPrimary ? '#1e3a5f' : '#cbd5e1';
      } else if (def.style.theme === 'coastal') {
        shade = isPrimary ? '#15803d' : '#eab308';
      } else if (def.style.theme === 'night') {
        shade = isPrimary ? '#334155' : '#0ea5e9';
      } else if (def.style.theme === 'championship') {
        shade = isPrimary ? '#312e81' : '#e11d48';
      } else {
        shade = rand() > 0.5 ? '#14532d' : '#166534';
      }
      trees.push({
        x: tx,
        y: ty,
        r: rVal,
        kind: candidateKind,
        shade,
      });
    }
  }

  // Destructible roadside props (wooden fences, cactus clusters, rally crates)
  const destructibles: DestructibleProp[] = [];
  const propStep = def.style.theme === 'horizon' ? 5 : 9;
  let propId = 0;
  for (let i = 4; i < N; i += propStep) {
    const seg = segments[i];
    const side = (i / propStep) % 2 === 0 ? 1 : -1;
    const offset = side * (TRACK_HALF_WIDTH + 26 + rand() * 14);
    const px = seg.x + seg.nx * offset;
    const py = seg.y + seg.ny * offset;

    // Avoid spawning right inside overlapping road segments or solid obstacles
    let nearRoad = false;
    for (let j = 0; j < N; j += 2) {
      const dist = Math.hypot(px - segments[j].x, py - segments[j].y);
      if (dist < TRACK_HALF_WIDTH + 10) {
        nearRoad = true;
        break;
      }
    }
    if (nearRoad) continue;
    let hitsObstacle = false;
    for (const obs of obstacles) {
      if (Math.hypot(px - obs.x, py - obs.y) < obs.r + 16) {
        hitsObstacle = true;
        break;
      }
    }
    if (hitsObstacle) continue;

    let kind: DestructibleProp['kind'] = 'fence';
    if (def.style.theme === 'desert' || (def.style.theme === 'horizon' && getHorizonBiomeName(px, py) === 'Red-Rock Canyon')) {
      kind = rand() > 0.4 ? 'cactus' : 'fence';
    } else if (rand() > 0.65) {
      kind = 'crate';
    }
    destructibles.push({
      id: propId++,
      x: px,
      y: py,
      r: 14,
      rot: Math.atan2(seg.ty, seg.tx),
      kind,
    });
  }

  const built: TrackData = {
    id: idx,
    name: def.name,
    subtitle: def.subtitle,
    style: def.style,
    segments,
    N,
    trees,
    obstacles,
    ramps,
    driftZones,
    destructibles,
    bounds: {
      minX: minX - 240,
      minY: minY - 240,
      maxX: maxX + 240,
      maxY: maxY + 240,
    },
  };
  trackCache.set(idx, built);
  return built;
}

export function getTrackTreeCollider(
  theme: TrackTheme,
  t: TrackTree
): { r: number; height: number } {
  if (theme === 'horizon') {
    const biome = getHorizonBiomeName(t.x, t.y);
    if (biome === 'Red-Rock Canyon') {
      if (t.kind === 'primary') {
        const s = t.r / 24;
        return { r: Math.max(5.5, 5.8 * s), height: 38 * s };
      }
      const s = (t.r / 22) * 1.35;
      return { r: 36 * s, height: 56 * s };
    }
    if (biome === 'Lush Jungle') {
      const s = t.r / 22;
      return { r: Math.max(5, 4.6 * s), height: 48 * s };
    }
    // Golden Coast
    if (t.kind === 'primary') {
      const s = t.r / 24;
      return { r: Math.max(5, 4.2 * s), height: 44 * s };
    }
    return { r: 6.5, height: 28 };
  }
  if (theme === 'desert') {
    if (t.kind === 'primary') {
      const s = t.r / 24;
      return { r: Math.max(5.5, 5.5 * s), height: 36 * s };
    }
    const s = (t.r / 22) * 1.15;
    return { r: 17 * s, height: 22 * s };
  }
  if (theme === 'snow') {
    const s = t.r / 22;
    return t.kind === 'primary'
      ? { r: Math.max(5, 5.2 * s), height: 48 * s }
      : { r: 15 * s, height: 18 * s };
  }
  if (theme === 'night') {
    return t.kind === 'primary' ? { r: 4.5, height: 82 } : { r: 6.5, height: 18 };
  }
  if (theme === 'championship') {
    const s = Math.max(0.8, t.r / 26);
    return t.kind === 'primary' ? { r: 22 * s, height: 26 * s } : { r: 5.5, height: 36 };
  }
  if (theme === 'coastal') {
    const s = t.r / 24;
    return t.kind === 'primary' ? { r: Math.max(5, 4.2 * s), height: 44 * s } : { r: 6, height: 14 };
  }
  const s = t.r / 22;
  return { r: Math.max(5, 5.2 * s), height: 38 * s };
}

export function findClosestSegment(track: TrackData, x: number, y: number): { idx: number; dist: number } {
  let bestIdx = 0;
  let bestDistSq = Infinity;
  const segs = track.segments;
  for (let i = 0; i < segs.length; i++) {
    const dx = x - segs[i].x;
    const dy = y - segs[i].y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  return { idx: bestIdx, dist: Math.sqrt(bestDistSq) };
}

export function makeRacerObj(
  id: string,
  name: string,
  colorIdx: number,
  isBot: boolean,
  slot: number,
  botDifficulty: BotDifficulty = 'medium',
  upgrades: CarUpgrades = DEFAULT_UPGRADES,
  carId: CarId = DEFAULT_CAR_ID
): RacerState {
  const cleanCarId = sanitizeCarId(carId);
  return {
    id,
    name: name || 'Racer',
    colorIdx,
    color: getCarSpec(cleanCarId).defaultColor,
    isBot,
    slot,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    angle: 0,
    steerVisual: 0,
    braking: false,
    drifting: false,
    nitro: 100,
    boosting: false,
    lap: 0,
    nextCheckpoint: 0,
    segIdx: 0,
    progress: -0.02 * (slot + 1),
    finished: false,
    finishTime: null,
    botLaneOffset: ((slot % 3) - 1) * 28,
    botDifficulty: isBot ? botDifficulty : undefined,
    carId: cleanCarId,
    upgrades: sanitizeUpgrades(upgrades),
    lapStartTime: 0,
    bestLapTime: null,
  };
}

export function placeRacersOnGrid(racers: RacerState[], track: TrackData): void {
  const N = track.N;
  const sorted = [...racers].sort((a, b) => a.slot - b.slot);
  sorted.forEach((p, slot) => {
    p.slot = slot;
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -1 : 1;
    const segIdx = (N - 3 - row * 2 + N) % N;
    const seg = track.segments[segIdx];
    const lateral = col * 36;

    p.x = seg.x + seg.nx * lateral;
    p.y = seg.y + seg.ny * lateral;
    p.z = 0;
    p.angle = Math.atan2(seg.ty, seg.tx);
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.steerVisual = 0;
    p.braking = false;
    p.drifting = false;
    p.nitro = 100;
    p.boosting = false;
    p.lap = 0;
    p.nextCheckpoint = 0;
    p.segIdx = segIdx;
    p.progress = -0.02 * (slot + 1);
    p.finished = false;
    p.finishTime = null;
    p.lapStartTime = 0;
    p.bestLapTime = null;
  });
}

export function placeRacerOnTrackPoint(
  p: RacerState,
  track: TrackData,
  segFrac: number,
  slotOffset = 0
): void {
  const idx = Math.floor(track.N * segFrac) % track.N;
  const seg = track.segments[idx];
  const lateral = ((slotOffset % 2 === 0 ? -1 : 1) * 26);
  p.x = seg.x + seg.nx * lateral - seg.tx * Math.floor(slotOffset / 2) * 44;
  p.y = seg.y + seg.ny * lateral - seg.ty * Math.floor(slotOffset / 2) * 44;
  p.z = 0;
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.angle = Math.atan2(seg.ty, seg.tx);
  p.steerVisual = 0;
  p.braking = false;
  p.drifting = false;
  p.boosting = false;
  p.segIdx = idx;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export interface PhysicsStepResult {
  onGrass: boolean;
  latSpeed: number;
  fwdSpeed: number;
  drifting: boolean;
  airborne: boolean;
  justLanded: boolean;
  inDriftZone: string | null;
  justCompletedLap: boolean;
  justFinished: boolean;
}

export function stepCarPhysics(
  p: RacerState,
  input: CarInput,
  track: TrackData,
  totalLaps: number,
  raceElapsed: number,
  dt: number,
  freeRoam = false
): PhysicsStepResult {
  const fScale = dt * 60;
  const cos = Math.cos(p.angle);
  const sin = Math.sin(p.angle);
  const rx = -sin;
  const ry = cos;

  let fwd = p.vx * cos + p.vy * sin;
  const rawLat = p.vx * rx + p.vy * ry;
  let lat = rawLat;

  const closest = findClosestSegment(track, p.x, p.y);
  const onGrass = closest.dist > TRACK_HALF_WIDTH + 18;
  const isAirborne = p.z > 2;
  const handbrake = Boolean(input.handbrake) && !isAirborne;
  const preset: HandlingPreset = input.preset === 'drift' ? 'drift' : 'grip';

  const spec = getCarSpec(p.carId);
  const upg = p.upgrades || DEFAULT_UPGRADES;
  const engineBonus = (1 + upg.engine * 0.05) * spec.accelMult;
  const topSpeedBonus = (1 + upg.engine * 0.04) * spec.speedMult;
  const handlingBonus = (1 + upg.handling * 0.045) * spec.handlingMult;
  const nitroDrainMult = Math.max(0.45, (1 - upg.nitro * 0.07) / spec.nitroMult);
  const nitroChargeMult = (1 + upg.nitro * 0.15) * spec.nitroMult;
  const nitroPowerBonus = upg.nitro * 0.025 + (spec.nitroMult - 1) * 0.15;

  // Nitro
  p.boosting = false;
  let accelBoost = 1;
  let maxSpeedMult = 1;
  if (input.boost && p.nitro > 2 && (input.throttle > 0 || isAirborne)) {
    p.boosting = true;
    p.nitro = Math.max(0, p.nitro - 38 * nitroDrainMult * dt);
    accelBoost = 1.58 + upg.nitro * 0.05;
    maxSpeedMult = 1.26 + nitroPowerBonus;
  } else {
    const driftCharge = Math.abs(lat) > 65 || handbrake ? 18 : 6;
    p.nitro = Math.min(100, p.nitro + driftCharge * nitroChargeMult * dt);
  }

  // Acceleration / Braking
  const offRoadAccel = (freeRoam ? 430 : 295) * spec.offRoadRetention;
  const baseAccel = (onGrass ? offRoadAccel : 500) * engineBonus;
  p.braking = false;
  if (!isAirborne) {
    if (input.throttle > 0 && !handbrake) {
      const throttleAmt = Math.min(1, input.throttle);
      fwd += baseAccel * throttleAmt * accelBoost * dt;
    } else if (input.throttle < 0) {
      const brakeAmt = Math.min(1, Math.abs(input.throttle));
      if (fwd > 25) {
        fwd -= 700 * brakeAmt * dt;
        p.braking = true;
      } else {
        fwd -= 260 * brakeAmt * dt;
      }
    }
  }

  const dragFactor = isAirborne
    ? 0.996
    : handbrake
    ? 0.981
    : onGrass
    ? freeRoam
      ? 0.978
      : 0.954
    : 0.987;
  fwd *= Math.pow(dragFactor, fScale);
  const offRoadTop = (freeRoam ? 425 + upg.handling * 12 : 275 + upg.handling * 10) * spec.offRoadRetention;
  const maxFwd = (onGrass ? offRoadTop : 555 * topSpeedBonus) * maxSpeedMult;
  const maxRev = -180;
  fwd = Math.max(maxRev, Math.min(maxFwd, fwd));

  // Steering
  const speedNorm = Math.min(1, Math.abs(fwd) / 135);
  const dirSign = fwd >= -5 ? 1 : -1;
  const presetTurnMult = preset === 'drift' ? 1.12 : 1.04;
  const handbrakeTurnMult = handbrake ? 1.24 : 1.0;
  const airTurnMult = isAirborne ? 0.18 : 1.0;
  const turnRate = 3.05 * handlingBonus * presetTurnMult * handbrakeTurnMult * airTurnMult;
  p.angle += input.steer * turnRate * speedNorm * dirSign * dt;
  p.steerVisual = lerp(p.steerVisual, input.steer * 0.45, Math.min(1, dt * 14));

  // Lateral tire grip (lower gripFactor = tighter lateral scrub; higher = wider slide)
  const baseGrip = onGrass ? (freeRoam ? 0.85 : 0.88) : 0.8;
  const presetOffset = preset === 'drift' ? 0.065 : -0.025;
  let gripFactor = Math.max(
    0.66,
    baseGrip + presetOffset - upg.handling * 0.012 - (spec.handlingMult - 1) * 0.13
  );
  if (handbrake) {
    gripFactor = Math.min(0.955, gripFactor + 0.14);
  }
  if (isAirborne) {
    gripFactor = 0.99;
  }
  lat *= Math.pow(gripFactor, fScale);

  const newCos = Math.cos(p.angle);
  const newSin = Math.sin(p.angle);
  p.vx = newCos * fwd + -newSin * lat;
  p.vy = newSin * fwd + newCos * lat;

  p.x += p.vx * dt;
  p.y += p.vy * dt;

  // Jump ramps & vertical airtime physics
  let justLanded = false;
  let onRampSurface = false;
  for (const ramp of track.ramps) {
    const dx = p.x - ramp.x;
    const dy = p.y - ramp.y;
    const along = dx * ramp.tx + dy * ramp.ty;
    const across = Math.abs(dx * ramp.nx + dy * ramp.ny);
    if (across <= ramp.halfWidth && along >= -ramp.length * 0.5 && along <= ramp.length * 0.55) {
      const u = Math.max(0, Math.min(1, (along + ramp.length * 0.5) / ramp.length));
      const rampElev = u * ramp.height;
      if (p.z <= rampElev + 4) {
        p.z = rampElev;
        onRampSurface = true;
        if (u > 0.72 && fwd > 125) {
          p.vz = Math.max(p.vz, fwd * 0.36);
        }
      }
    }
  }

  if (p.z > 0 || p.vz > 0) {
    if (!onRampSurface || p.vz > 20) {
      p.vz -= 290 * dt;
      p.z += p.vz * dt;
      if (p.z <= 0) {
        if (p.vz < -45) justLanded = true;
        p.z = 0;
        p.vz = 0;
      }
    }
  }

  // Solid world object collisions (Mayan temples, mesas, trees, cacti, palms, umbrellas, gantry pillars, drift pylons)
  const carRadius = 15;
  for (const obs of track.obstacles) {
    if (p.z > obs.height) continue;
    const dx = p.x - obs.x;
    const dy = p.y - obs.y;
    const maxCheck = obs.r + carRadius + 4;
    if (dx * dx + dy * dy > maxCheck * maxCheck) continue;
    if (obs.shape === 'circle') {
      resolveCircleCircle(p, obs.x, obs.y, obs.r, carRadius);
    } else {
      resolveCircleOBB(p, obs.x, obs.y, obs.halfW, obs.halfH, obs.rot, carRadius);
    }
  }
  for (const t of track.trees) {
    const col = getTrackTreeCollider(track.style.theme, t);
    if (p.z > col.height) continue;
    const dx = p.x - t.x;
    const dy = p.y - t.y;
    const minDist = col.r + carRadius;
    if (dx * dx + dy * dy >= minDist * minDist) continue;
    resolveCircleCircle(p, t.x, t.y, col.r, carRadius);
  }

  // Arena bounds: wide open world in Free Roam (stopped cleanly at coastal shoreline), track barrier bounce in Race
  if (freeRoam) {
    const isHorizon = track.style.theme === 'horizon';
    const pad = isHorizon ? 920 : 480;
    const minBX = track.bounds.minX - pad;
    const maxBX = track.bounds.maxX + pad;
    const minBY = track.bounds.minY - pad;
    const maxBY = isHorizon ? 1915 : track.bounds.maxY + pad;
    if (p.x < minBX) {
      p.x = minBX;
      p.vx = Math.abs(p.vx) * 0.4;
    } else if (p.x > maxBX) {
      p.x = maxBX;
      p.vx = -Math.abs(p.vx) * 0.4;
    }
    if (p.y < minBY) {
      p.y = minBY;
      p.vy = Math.abs(p.vy) * 0.4;
    } else if (p.y > maxBY) {
      p.y = maxBY;
      p.vy = -Math.abs(p.vy) * 0.4;
    }
  } else {
    const postCheck = findClosestSegment(track, p.x, p.y);
    const maxOffTrack = TRACK_HALF_WIDTH + 135;
    if (postCheck.dist > maxOffTrack) {
      const seg = track.segments[postCheck.idx];
      const dx = p.x - seg.x;
      const dy = p.y - seg.y;
      const nx = dx / postCheck.dist;
      const ny = dy / postCheck.dist;
      p.x = seg.x + nx * maxOffTrack;
      p.y = seg.y + ny * maxOffTrack;
      const dot = p.vx * nx + p.vy * ny;
      if (dot > 0) {
        p.vx -= 1.4 * dot * nx;
        p.vy -= 1.4 * dot * ny;
        p.vx *= 0.7;
        p.vy *= 0.7;
      }
    }
  }

  // Checkpoints & Laps
  const post = findClosestSegment(track, p.x, p.y);
  p.segIdx = post.idx;
  const N = track.N;
  const cp = Math.floor((post.idx / N) * NUM_CHECKPOINTS);

  let justCompletedLap = false;
  let justFinished = false;

  if (cp === p.nextCheckpoint && !p.finished) {
    if (cp === 0) {
      if (p.lap >= 1) {
        const lapDuration = raceElapsed - p.lapStartTime;
        if (lapDuration > 1500 && (p.bestLapTime === null || lapDuration < p.bestLapTime)) {
          p.bestLapTime = lapDuration;
        }
      }
      p.lapStartTime = raceElapsed;
      p.lap++;
      if (p.lap > 1 && (freeRoam || p.lap <= totalLaps)) {
        justCompletedLap = true;
      }
      if (!freeRoam && p.lap > totalLaps) {
        p.finished = true;
        p.finishTime = raceElapsed;
        justFinished = true;
      }
    }
    p.nextCheckpoint = (p.nextCheckpoint + 1) % NUM_CHECKPOINTS;
  }

  if (p.lap === 0) {
    p.progress = (post.idx - N) / N;
  } else if (p.finished) {
    p.progress = totalLaps + 2 + 1 / Math.max(1, p.finishTime || 1);
  } else {
    let frac = post.idx / N;
    if (p.nextCheckpoint === 1 && post.idx > N * 0.75) frac -= 1;
    p.progress = p.lap + frac;
  }

  const speedTotal = Math.hypot(p.vx, p.vy);
  const drifting = p.z <= 2 && speedTotal > 90 && (Math.abs(rawLat) > 64 || (handbrake && Math.abs(rawLat) > 25));
  p.drifting = drifting;

  let inDriftZone: string | null = null;
  if (!onGrass) {
    for (const dz of track.driftZones) {
      if (
        (dz.startSeg <= dz.endSeg && post.idx >= dz.startSeg && post.idx <= dz.endSeg) ||
        (dz.startSeg > dz.endSeg && (post.idx >= dz.startSeg || post.idx <= dz.endSeg))
      ) {
        inDriftZone = dz.name;
        break;
      }
    }
  }

  return {
    onGrass,
    latSpeed: rawLat,
    fwdSpeed: fwd,
    drifting,
    airborne: p.z > 2,
    justLanded,
    inDriftZone,
    justCompletedLap,
    justFinished,
  };
}

export function computeAIInput(p: RacerState, track: TrackData): CarInput {
  const difficulty: BotDifficulty = p.botDifficulty || 'medium';
  const N = track.N;

  const lookAhead = difficulty === 'hard' ? 7 : difficulty === 'easy' ? 5 : 6;
  const laneScale = difficulty === 'hard' ? 0.5 : difficulty === 'easy' ? 1.2 : 1.0;

  const lookIdx = (p.segIdx + lookAhead) % N;
  const seg = track.segments[lookIdx];
  const targetX = seg.x + seg.nx * (p.botLaneOffset * laneScale);
  const targetY = seg.y + seg.ny * (p.botLaneOffset * laneScale);

  const desiredAngle = Math.atan2(targetY - p.y, targetX - p.x);
  let diff = ((desiredAngle - p.angle + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;

  const speed = Math.hypot(p.vx, p.vy);

  if (difficulty === 'easy') {
    const steer = Math.max(-0.85, Math.min(0.85, diff * 1.9));
    const sharpTurn = Math.abs(diff) > 0.35;
    const throttle = sharpTurn && speed > 240 ? 0 : 0.74;
    return { throttle, steer, boost: false };
  }

  if (difficulty === 'hard') {
    const steer = Math.max(-1, Math.min(1, diff * 3.0));
    const sharpTurn = Math.abs(diff) > 0.65;
    const throttle = sharpTurn && speed > 420 ? -0.35 : 1.0;
    const boost = !sharpTurn && p.nitro > 35 && Math.abs(diff) < 0.14 && !p.finished;
    return { throttle, steer, boost };
  }

  // Medium (balanced)
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const sharpTurn = Math.abs(diff) > 0.5;
  const throttle = sharpTurn && speed > 330 ? 0 : 0.92;
  const boost = !sharpTurn && p.nitro > 72 && Math.abs(diff) < 0.09 && !p.finished;
  return { throttle, steer, boost };
}

export function resolveCarCollisions(racers: RacerState[]): void {
  const radius = 17;
  const minDist = radius * 2;
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i];
      const b = racers[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < minDist) {
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (minDist - d) * 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const impulse = -0.65 * velAlongNormal;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;
        }
      }
    }
  }
}

export function toCarSnapshot(p: RacerState): CarSnapshot {
  return {
    id: p.id,
    x: p.x,
    y: p.y,
    z: p.z,
    vx: p.vx,
    vy: p.vy,
    vz: p.vz,
    angle: p.angle,
    steerVisual: p.steerVisual,
    braking: p.braking,
    drifting: p.drifting,
    nitro: p.nitro,
    boosting: p.boosting,
    lap: p.lap,
    nextCheckpoint: p.nextCheckpoint,
    segIdx: p.segIdx,
    progress: p.progress,
    finished: p.finished,
    finishTime: p.finishTime,
    bestLapTime: p.bestLapTime,
  };
}

// ============================================================
// Infinite Procedural City Map & Physics for Free Roam
// ============================================================

export const CITY_CELL_W = 680;
export const CITY_CELL_H = 640;

export interface CityStreet {
  pos: number;
  halfW: number;
  lanes: 2 | 4;
}

export type CityBuildingKind = 'tower' | 'brick' | 'warehouse' | 'gas_canopy';

export interface CityBuilding {
  x: number;
  y: number;
  w: number;
  h: number;
  heightTier: 1 | 2 | 3;
  kind: CityBuildingKind;
  color: string;
  parapetColor: string;
  style: 'helipad' | 'hvac' | 'skylight' | 'solar' | 'ribbed' | 'terrace';
}

export interface CityBlockPad {
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'concrete' | 'park' | 'drift_plaza' | 'industrial' | 'marina';
}

export interface CityProp {
  x: number;
  y: number;
  r: number;
  color?: string;
  kind: 'tree' | 'lamp' | 'fountain' | 'parked_car' | 'container' | 'boat';
}

export interface CityCell {
  block: CityBlockPad;
  buildings: CityBuilding[];
  props: CityProp[];
}

export interface CitySpawn {
  name: string;
  x: number;
  y: number;
  angle: number;
}

export interface CityMapData {
  cellW: number;
  cellH: number;
  spawns: CitySpawn[];
}

const TOWER_PALETTE: { color: string; parapetColor: string }[] = [
  { color: '#27303f', parapetColor: '#64748b' },
  { color: '#2f3644', parapetColor: '#6b7280' },
  { color: '#222b38', parapetColor: '#475569' },
  { color: '#333b48', parapetColor: '#71717a' },
];

const BRICK_PALETTE: { color: string; parapetColor: string }[] = [
  { color: '#453531', parapetColor: '#78716c' },
  { color: '#3d3330', parapetColor: '#856d63' },
  { color: '#4a3a35', parapetColor: '#a8a29e' },
];

const WAREHOUSE_PALETTE: { color: string; parapetColor: string }[] = [
  { color: '#333d47', parapetColor: '#64748b' },
  { color: '#3b4248', parapetColor: '#71717a' },
];

function posMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function hash2D(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export function getCityVStreet(col: number): CityStreet {
  const isBoulevard = posMod(col, 3) === 0;
  return {
    pos: col * CITY_CELL_W,
    halfW: isBoulevard ? 74 : 54,
    lanes: isBoulevard ? 4 : 2,
  };
}

export function getCityHStreet(row: number): CityStreet {
  const isBoulevard = posMod(row, 3) === 0;
  return {
    pos: row * CITY_CELL_H,
    halfW: isBoulevard ? 74 : 54,
    lanes: isBoulevard ? 4 : 2,
  };
}

const CITY_SPAWNS: CitySpawn[] = [
  { name: 'Downtown Blvd', x: 0, y: 320, angle: -Math.PI / 2 },
  { name: 'Central Park', x: 340, y: 0, angle: 0 },
  { name: 'Drift Plaza', x: -340, y: 320, angle: -Math.PI / 2 },
  { name: 'Marina Bay', x: 1700, y: 1280, angle: 0 },
];

const INFINITE_CITY_MAP: CityMapData = {
  cellW: CITY_CELL_W,
  cellH: CITY_CELL_H,
  spawns: CITY_SPAWNS,
};

export function getCityMap(): CityMapData {
  return INFINITE_CITY_MAP;
}

const cellCache = new Map<string, CityCell>();
const MAX_CACHED_CELLS = 512;

export function getCityCell(col: number, row: number): CityCell {
  const key = `${col},${row}`;
  const existing = cellCache.get(key);
  if (existing) return existing;

  if (cellCache.size >= MAX_CACHED_CELLS) {
    const oldestKey = cellCache.keys().next().value;
    if (oldestKey !== undefined) cellCache.delete(oldestKey);
  }

  const vL = getCityVStreet(col);
  const vR = getCityVStreet(col + 1);
  const hT = getCityHStreet(row);
  const hB = getCityHStreet(row + 1);

  const bx = vL.pos + vL.halfW;
  const by = hT.pos + hT.halfW;
  const bw = vR.pos - vR.halfW - bx;
  const bh = hB.pos - hB.halfW - by;

  const seed = hash2D(col, row);
  const zoneCol = Math.floor(col / 3);
  const zoneRow = Math.floor(row / 3);
  const zoneHash = hash2D(zoneCol, zoneRow);

  // Pin iconic landmarks near origin (0,0) + procedurally distribute across infinite grid
  let blockKind: CityBlockPad['kind'] = 'concrete';
  let isOldTown = false;

  if (col === 0 && row === 0) {
    blockKind = 'park';
  } else if (col === -1 && row === 0) {
    blockKind = 'drift_plaza';
  } else if (col === 2 && row === 2) {
    blockKind = 'marina';
  } else {
    const roll = seed % 100;
    const zoneFlavor = zoneHash % 5;
    if (roll < 7) {
      blockKind = 'park';
    } else if (roll < 13) {
      blockKind = 'drift_plaza';
    } else if (roll < 18) {
      blockKind = 'marina';
    } else if (zoneFlavor === 4 || roll < 28) {
      blockKind = 'industrial';
    } else {
      blockKind = 'concrete';
      isOldTown = zoneFlavor === 1 || zoneFlavor === 3;
    }
  }

  const block: CityBlockPad = {
    col,
    row,
    x: bx,
    y: by,
    w: bw,
    h: bh,
    kind: blockKind,
  };

  const buildings: CityBuilding[] = [];
  const props: CityProp[] = [];
  const sidewalkPad = 40;
  const towerStyles: CityBuilding['style'][] = ['helipad', 'hvac', 'skylight', 'solar'];

  // Corner streetlamps on every block
  const lampInset = 18;
  props.push(
    { x: bx + lampInset, y: by + lampInset, r: 5, kind: 'lamp' },
    { x: bx + bw - lampInset, y: by + lampInset, r: 5, kind: 'lamp' },
    { x: bx + lampInset, y: by + bh - lampInset, r: 5, kind: 'lamp' },
    { x: bx + bw - lampInset, y: by + bh - lampInset, r: 5, kind: 'lamp' }
  );

  // Boulevard sidewalk trees along 4-lane streets
  if (vL.lanes === 4 && blockKind !== 'industrial') {
    props.push(
      { x: bx + 18, y: by + bh * 0.34, r: 12, kind: 'tree' },
      { x: bx + 18, y: by + bh * 0.66, r: 12, kind: 'tree' }
    );
  }
  if (hT.lanes === 4 && blockKind !== 'industrial' && blockKind !== 'park') {
    props.push(
      { x: bx + bw * 0.34, y: by + 18, r: 12, kind: 'tree' },
      { x: bx + bw * 0.66, y: by + 18, r: 12, kind: 'tree' }
    );
  }

  if (blockKind === 'park') {
    const cx = bx + bw / 2;
    const cy = by + bh / 2;
    props.push({ x: cx, y: cy, r: 34, kind: 'fountain' });
    const treeOffsets = [
      [-165, -135],
      [-70, -155],
      [70, -155],
      [165, -135],
      [-180, 0],
      [180, 0],
      [-165, 135],
      [-70, 155],
      [70, 155],
      [165, 135],
    ];
    for (const [ox, oy] of treeOffsets) {
      props.push({ x: cx + ox, y: cy + oy, r: 21, kind: 'tree' });
    }
  } else if (blockKind === 'marina') {
    // Waterfront harbor basin inside boardwalk with moored yachts
    const cx = bx + bw / 2;
    const cy = by + bh / 2;
    props.push(
      { x: cx - 105, y: cy + 12, r: 22, kind: 'boat' },
      { x: cx + 95, y: cy + 12, r: 22, kind: 'boat' }
    );
  } else if (blockKind === 'drift_plaza') {
    buildings.push({
      x: bx + sidewalkPad,
      y: by + sidewalkPad,
      w: 112,
      h: 68,
      heightTier: 1,
      kind: 'gas_canopy',
      color: '#334155',
      parapetColor: '#e11d48',
      style: 'solar',
    });
    buildings.push({
      x: bx + bw - sidewalkPad - 90,
      y: by + bh - sidewalkPad - 64,
      w: 90,
      h: 64,
      heightTier: 1,
      kind: 'brick',
      color: '#3f3632',
      parapetColor: '#78716c',
      style: 'hvac',
    });

    const parkedColors = ['#cbd5e1', '#64748b', '#38bdf8', '#94a3b8'];
    for (let i = 0; i < 4; i++) {
      props.push({
        x: bx + 204 + i * 46,
        y: by + 52,
        r: 14,
        color: parkedColors[(seed + i) % parkedColors.length],
        kind: 'parked_car',
      });
    }
  } else if (blockKind === 'industrial') {
    const ix = bx + sidewalkPad;
    const iy = by + sidewalkPad;
    const iw = bw - sidewalkPad * 2;
    const ih = bh - sidewalkPad * 2;
    const alley = 64;
    const wWare = Math.floor((iw - alley) * 0.56);
    const pal = WAREHOUSE_PALETTE[seed % WAREHOUSE_PALETTE.length];

    buildings.push({
      x: ix,
      y: iy,
      w: wWare,
      h: ih,
      heightTier: 1,
      kind: 'warehouse',
      color: pal.color,
      parapetColor: pal.parapetColor,
      style: 'ribbed',
    });

    const yardX = ix + wWare + alley + 28;
    const containerColors = ['#b91c1c', '#1d4ed8', '#0f766e', '#b45309'];
    for (let c = 0; c < 4; c++) {
      props.push({
        x: yardX + (c % 2) * 56,
        y: iy + 36 + Math.floor(c / 2) * 145,
        r: 22,
        color: containerColors[(seed + c) % containerColors.length],
        kind: 'container',
      });
    }
  } else {
    const ix = bx + sidewalkPad;
    const iy = by + sidewalkPad;
    const iw = bw - sidewalkPad * 2;
    const ih = bh - sidewalkPad * 2;
    const alley = 64;
    const palSet = isOldTown ? BRICK_PALETTE : TOWER_PALETTE;
    const bKind: CityBuildingKind = isOldTown ? 'brick' : 'tower';
    const layout = seed % 3;

    if (layout === 0) {
      const wLeft = Math.floor((iw - alley) * 0.48);
      const wRight = iw - alley - wLeft;
      const palA = palSet[(seed + 1) % palSet.length];
      const palB = palSet[(seed + 2) % palSet.length];
      buildings.push({
        x: ix,
        y: iy,
        w: wLeft,
        h: ih,
        heightTier: isOldTown ? 1 : (((seed % 2) + 2) as 2 | 3),
        kind: bKind,
        color: palA.color,
        parapetColor: palA.parapetColor,
        style: isOldTown ? 'terrace' : towerStyles[seed % towerStyles.length],
      });
      buildings.push({
        x: ix + wLeft + alley,
        y: iy,
        w: wRight,
        h: ih,
        heightTier: isOldTown ? 2 : (((seed + 1) % 2) + 2 as 2 | 3),
        kind: bKind,
        color: palB.color,
        parapetColor: palB.parapetColor,
        style: isOldTown ? 'hvac' : towerStyles[(seed + 1) % towerStyles.length],
      });
    } else if (layout === 1) {
      const hTop = Math.floor((ih - alley) * 0.48);
      const hBot = ih - alley - hTop;
      const palA = palSet[(seed + 2) % palSet.length];
      const palB = palSet[(seed + 1) % palSet.length];
      buildings.push({
        x: ix,
        y: iy,
        w: iw,
        h: hTop,
        heightTier: isOldTown ? 1 : 2,
        kind: bKind,
        color: palA.color,
        parapetColor: palA.parapetColor,
        style: isOldTown ? 'terrace' : towerStyles[(seed + 2) % towerStyles.length],
      });
      buildings.push({
        x: ix,
        y: iy + hTop + alley,
        w: iw,
        h: hBot,
        heightTier: isOldTown ? 2 : 3,
        kind: bKind,
        color: palB.color,
        parapetColor: palB.parapetColor,
        style: isOldTown ? 'skylight' : towerStyles[seed % towerStyles.length],
      });
    } else {
      const w1 = Math.floor((iw - alley) * 0.52);
      const w2 = iw - alley - w1;
      const h1 = Math.floor((ih - alley) * 0.5);
      const h2 = ih - alley - h1;
      const palA = palSet[seed % palSet.length];
      const palB = palSet[(seed + 1) % palSet.length];
      const palC = palSet[(seed + 2) % palSet.length];
      buildings.push({
        x: ix,
        y: iy,
        w: w1,
        h: ih,
        heightTier: isOldTown ? 2 : 3,
        kind: bKind,
        color: palA.color,
        parapetColor: palA.parapetColor,
        style: isOldTown ? 'terrace' : 'helipad',
      });
      buildings.push({
        x: ix + w1 + alley,
        y: iy,
        w: w2,
        h: h1,
        heightTier: 2,
        kind: bKind,
        color: palB.color,
        parapetColor: palB.parapetColor,
        style: 'skylight',
      });
      buildings.push({
        x: ix + w1 + alley,
        y: iy + h1 + alley,
        w: w2,
        h: h2,
        heightTier: 1,
        kind: bKind,
        color: palC.color,
        parapetColor: palC.parapetColor,
        style: 'hvac',
      });
    }
  }

  const cell: CityCell = { block, buildings, props };
  cellCache.set(key, cell);
  return cell;
}

export function isOnCityRoad(_city: CityMapData, x: number, y: number): boolean {
  const nearCol = Math.round(x / CITY_CELL_W);
  const v = getCityVStreet(nearCol);
  if (Math.abs(x - v.pos) <= v.halfW) return true;

  const nearRow = Math.round(y / CITY_CELL_H);
  const h = getCityHStreet(nearRow);
  if (Math.abs(y - h.pos) <= h.halfW) return true;

  const bCol = Math.floor(x / CITY_CELL_W);
  const bRow = Math.floor(y / CITY_CELL_H);
  const cell = getCityCell(bCol, bRow);
  const blk = cell.block;
  if (
    blk.kind === 'drift_plaza' &&
    x >= blk.x + 28 &&
    x <= blk.x + blk.w - 28 &&
    y >= blk.y + 28 &&
    y <= blk.y + blk.h - 28
  ) {
    return true;
  }
  return false;
}

export function isInsideCityPark(_city: CityMapData, x: number, y: number): boolean {
  const bCol = Math.floor(x / CITY_CELL_W);
  const bRow = Math.floor(y / CITY_CELL_H);
  const cell = getCityCell(bCol, bRow);
  const blk = cell.block;
  return (
    blk.kind === 'park' &&
    x >= blk.x + 28 &&
    x <= blk.x + blk.w - 28 &&
    y >= blk.y + 28 &&
    y <= blk.y + blk.h - 28
  );
}

export function placeSingleRacerInCity(
  p: RacerState,
  city: CityMapData,
  spawnIdx = 0,
  slotOffset = 0
): void {
  const sp = city.spawns[Math.max(0, Math.min(city.spawns.length - 1, spawnIdx))] || city.spawns[0];
  const fwdX = Math.cos(sp.angle);
  const fwdY = Math.sin(sp.angle);
  const rightX = -fwdY;
  const rightY = fwdX;
  const row = Math.floor(slotOffset / 2);
  const col = slotOffset % 2 === 0 ? -1 : 1;

  p.x = sp.x - fwdX * (row * 56) + rightX * (col * 28);
  p.y = sp.y - fwdY * (row * 56) + rightY * (col * 28);
  p.angle = sp.angle;
  p.vx = 0;
  p.vy = 0;
  p.steerVisual = 0;
  p.braking = false;
  p.nitro = 100;
  p.boosting = false;
  p.lap = 1;
  p.nextCheckpoint = 0;
  p.segIdx = 0;
  p.progress = 0;
  p.finished = false;
  p.finishTime = null;
  p.lapStartTime = 0;
  p.bestLapTime = null;
}

export function placeRacersOnCity(
  racers: RacerState[],
  city: CityMapData,
  spawnIdx = 0
): void {
  const sorted = [...racers].sort((a, b) => a.slot - b.slot);
  sorted.forEach((p, slot) => {
    p.slot = slot;
    if (p.isBot) {
      const botSpots = [
        { x: 0, y: -CITY_CELL_H, angle: 0, dir: 0 },
        { x: CITY_CELL_W * 2, y: 0, angle: Math.PI / 2, dir: 1 },
        { x: 0, y: CITY_CELL_H * 2, angle: Math.PI, dir: 2 },
        { x: -CITY_CELL_W * 2, y: 0, angle: -Math.PI / 2, dir: 3 },
      ];
      const spot = botSpots[slot % botSpots.length];
      p.x = spot.x;
      p.y = spot.y;
      p.angle = spot.angle;
      p.vx = 0;
      p.vy = 0;
      p.steerVisual = 0;
      p.braking = false;
      p.nitro = 100;
      p.boosting = false;
      p.lap = 1;
      p.nextCheckpoint = 0;
      p.segIdx = spot.dir;
      p.progress = 0;
      p.finished = false;
      p.finishTime = null;
      p.lapStartTime = 0;
      p.bestLapTime = null;
    } else {
      placeSingleRacerInCity(p, city, spawnIdx, slot);
    }
  });
}

function resolveCircleCircle(
  p: RacerState,
  cx: number,
  cy: number,
  obsRadius: number,
  carRadius: number
): void {
  const dx = p.x - cx;
  const dy = p.y - cy;
  const minDist = obsRadius + carRadius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) return;

  let nx = 1;
  let ny = 0;
  let dist = 0;
  if (distSq > 0.0001) {
    dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
  }
  p.x = cx + nx * minDist;
  p.y = cy + ny * minDist;

  const vn = p.vx * nx + p.vy * ny;
  if (vn < 0) {
    p.vx -= 1.35 * vn * nx;
    p.vy -= 1.35 * vn * ny;
    p.vx *= 0.82;
    p.vy *= 0.82;
  }
}

function resolveCircleOBB(
  p: RacerState,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  rot: number,
  radius: number
): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const relX = p.x - cx;
  const relY = p.y - cy;
  // Local coords aligned with OBB axes
  const lx = relX * c + relY * s;
  const ly = -relX * s + relY * c;

  const clampedX = Math.max(-halfW, Math.min(lx, halfW));
  const clampedY = Math.max(-halfH, Math.min(ly, halfH));
  const dx = lx - clampedX;
  const dy = ly - clampedY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radius * radius) return;

  let lnx = 0;
  let lny = 0;
  let pen = 0;
  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    lnx = dx / dist;
    lny = dy / dist;
    pen = radius - dist;
  } else {
    const leftPen = lx + halfW;
    const rightPen = halfW - lx;
    const topPen = ly + halfH;
    const botPen = halfH - ly;
    const minPen = Math.min(leftPen, rightPen, topPen, botPen);
    if (minPen === leftPen) {
      lnx = -1;
      pen = leftPen + radius;
    } else if (minPen === rightPen) {
      lnx = 1;
      pen = rightPen + radius;
    } else if (minPen === topPen) {
      lny = -1;
      pen = topPen + radius;
    } else {
      lny = 1;
      pen = botPen + radius;
    }
  }

  // Transform normal back to world space
  const nx = lnx * c - lny * s;
  const ny = lnx * s + lny * c;
  p.x += nx * pen;
  p.y += ny * pen;

  const vn = p.vx * nx + p.vy * ny;
  if (vn < 0) {
    p.vx -= 1.35 * vn * nx;
    p.vy -= 1.35 * vn * ny;
    p.vx *= 0.82;
    p.vy *= 0.82;
  }
}

function resolveCircleAABB(
  p: RacerState,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  radius: number
): void {
  const closestX = Math.max(rx, Math.min(p.x, rx + rw));
  const closestY = Math.max(ry, Math.min(p.y, ry + rh));
  const dx = p.x - closestX;
  const dy = p.y - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radius * radius) return;

  let nx = 0;
  let ny = 0;
  let pen = 0;

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
    pen = radius - dist;
  } else {
    const leftPen = p.x - rx;
    const rightPen = rx + rw - p.x;
    const topPen = p.y - ry;
    const botPen = ry + rh - p.y;
    const minPen = Math.min(leftPen, rightPen, topPen, botPen);
    if (minPen === leftPen) {
      nx = -1;
      pen = leftPen + radius;
    } else if (minPen === rightPen) {
      nx = 1;
      pen = rightPen + radius;
    } else if (minPen === topPen) {
      ny = -1;
      pen = topPen + radius;
    } else {
      ny = 1;
      pen = botPen + radius;
    }
  }

  p.x += nx * pen;
  p.y += ny * pen;

  const vn = p.vx * nx + p.vy * ny;
  if (vn < 0) {
    p.vx -= 1.35 * vn * nx;
    p.vy -= 1.35 * vn * ny;
    p.vx *= 0.84;
    p.vy *= 0.84;
  }
}

export function stepCityPhysics(
  p: RacerState,
  input: CarInput,
  city: CityMapData,
  dt: number
): PhysicsStepResult {
  const fScale = dt * 60;
  const cos = Math.cos(p.angle);
  const sin = Math.sin(p.angle);
  const rx = -sin;
  const ry = cos;

  let fwd = p.vx * cos + p.vy * sin;
  const rawLat = p.vx * rx + p.vy * ry;
  let lat = rawLat;

  const onRoad = isOnCityRoad(city, p.x, p.y);
  const onPark = !onRoad && isInsideCityPark(city, p.x, p.y);

  const spec = getCarSpec(p.carId);
  const upg = p.upgrades || DEFAULT_UPGRADES;
  const engineBonus = (1 + upg.engine * 0.05) * spec.accelMult;
  const topSpeedBonus = (1 + upg.engine * 0.04) * spec.speedMult;
  const handlingBonus = (1 + upg.handling * 0.045) * spec.handlingMult;
  const nitroDrainMult = Math.max(0.45, (1 - upg.nitro * 0.07) / spec.nitroMult);
  const nitroChargeMult = (1 + upg.nitro * 0.15) * spec.nitroMult;
  const nitroPowerBonus = upg.nitro * 0.025 + (spec.nitroMult - 1) * 0.15;

  // Nitro
  p.boosting = false;
  let accelBoost = 1;
  let maxSpeedMult = 1;
  if (input.boost && p.nitro > 2 && input.throttle > 0) {
    p.boosting = true;
    p.nitro = Math.max(0, p.nitro - 38 * nitroDrainMult * dt);
    accelBoost = 1.55 + upg.nitro * 0.05;
    maxSpeedMult = 1.24 + nitroPowerBonus;
  } else {
    const driftCharge = Math.abs(lat) > 75 ? 16 : 6;
    p.nitro = Math.min(100, p.nitro + driftCharge * nitroChargeMult * dt);
  }

  const handbrake = Boolean(input.handbrake);
  const preset: HandlingPreset = input.preset === 'drift' ? 'drift' : 'grip';

  // Acceleration / Braking
  const parkAccel = 400 * spec.offRoadRetention;
  const streetAccel = onRoad ? 500 : 465;
  const baseAccel = (onPark ? parkAccel : streetAccel) * engineBonus;
  p.braking = false;
  if (input.throttle > 0 && !handbrake) {
    const throttleAmt = Math.min(1, input.throttle);
    fwd += baseAccel * throttleAmt * accelBoost * dt;
  } else if (input.throttle < 0) {
    const brakeAmt = Math.min(1, Math.abs(input.throttle));
    if (fwd > 25) {
      fwd -= 700 * brakeAmt * dt;
      p.braking = true;
    } else {
      fwd -= 260 * brakeAmt * dt;
    }
  }

  const dragFactor = handbrake ? 0.98 : onPark ? 0.974 : 0.986;
  fwd *= Math.pow(dragFactor, fScale);
  const maxFwd = onPark
    ? (395 + upg.handling * 12) * spec.offRoadRetention * maxSpeedMult
    : (onRoad ? 560 : 500) * topSpeedBonus * maxSpeedMult;
  const maxRev = -190;
  fwd = Math.max(maxRev, Math.min(maxFwd, fwd));

  // Steering
  const speedNorm = Math.min(1, Math.abs(fwd) / 140);
  const dirSign = fwd >= -5 ? 1 : -1;
  const presetTurnMult = preset === 'drift' ? 1.12 : 1.04;
  const turnRate = 3.1 * handlingBonus * presetTurnMult * (handbrake ? 1.24 : 1);
  p.angle += input.steer * turnRate * speedNorm * dirSign * dt;
  p.steerVisual = lerp(p.steerVisual, input.steer * 0.45, Math.min(1, dt * 14));

  // Lateral tire grip
  const baseGrip = onPark ? 0.85 : 0.8;
  const presetOffset = preset === 'drift' ? 0.06 : -0.025;
  let gripFactor = Math.max(
    0.66,
    baseGrip + presetOffset - upg.handling * 0.012 - (spec.handlingMult - 1) * 0.14
  );
  if (handbrake) gripFactor = Math.min(0.955, gripFactor + 0.14);
  lat *= Math.pow(gripFactor, fScale);

  const newCos = Math.cos(p.angle);
  const newSin = Math.sin(p.angle);
  p.vx = newCos * fwd + -newSin * lat;
  p.vy = newSin * fwd + newCos * lat;

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.z = 0;
  p.vz = 0;

  // O(1) collision check against the local 3x3 infinite grid neighborhood (no world bounds!)
  const carRadius = 15;
  const bCol = Math.floor(p.x / CITY_CELL_W);
  const bRow = Math.floor(p.y / CITY_CELL_H);

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const cell = getCityCell(bCol + dc, bRow + dr);
      for (const b of cell.buildings) {
        resolveCircleAABB(p, b.x, b.y, b.w, b.h, carRadius);
      }

      if (cell.block.kind === 'marina') {
        const blk = cell.block;
        resolveCircleAABB(p, blk.x + 36, blk.y + 36, blk.w - 72, blk.h - 72, carRadius);
      }

      for (const prop of cell.props) {
        if (prop.kind === 'container') {
          resolveCircleAABB(p, prop.x - 16, prop.y - 44, 32, 88, carRadius);
          continue;
        }
        if (prop.kind === 'parked_car') {
          resolveCircleAABB(p, prop.x - 12, prop.y - 20, 24, 40, carRadius);
          continue;
        }
        if (prop.kind !== 'fountain') continue;
        const dx = p.x - prop.x;
        const dy = p.y - prop.y;
        const minDist = prop.r + carRadius;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < minDist) {
          const nx = dx / d;
          const ny = dy / d;
          p.x = prop.x + nx * minDist;
          p.y = prop.y + ny * minDist;
          const vn = p.vx * nx + p.vy * ny;
          if (vn < 0) {
            p.vx -= 1.35 * vn * nx;
            p.vy -= 1.35 * vn * ny;
            p.vx *= 0.8;
            p.vy *= 0.8;
          }
        }
      }
    }
  }

  p.lap = 1;
  p.finished = false;
  p.progress = Math.hypot(p.vx, p.vy);

  const speedTotal = Math.hypot(p.vx, p.vy);
  const drifting = speedTotal > 90 && (Math.abs(rawLat) > 64 || (handbrake && Math.abs(rawLat) > 25));
  p.drifting = drifting;

  return {
    onGrass: onPark,
    latSpeed: rawLat,
    fwdSpeed: fwd,
    drifting,
    airborne: false,
    justLanded: false,
    inDriftZone: null,
    justCompletedLap: false,
    justFinished: false,
  };
}

export function computeCityAIInput(p: RacerState, _city: CityMapData): CarInput {
  const dir = posMod(p.segIdx, 4); // 0: E, 1: S, 2: W, 3: N
  const col = Math.round(p.x / CITY_CELL_W);
  const row = Math.round(p.y / CITY_CELL_H);
  const ix = col * CITY_CELL_W;
  const iy = row * CITY_CELL_H;

  // Deterministic turn when entering an intersection
  if (Math.hypot(p.x - ix, p.y - iy) < 42) {
    const turnRoll = hash2D(col + p.slot, row) % 4;
    if (turnRoll === 1) {
      p.segIdx = (dir + 1) % 4;
    } else if (turnRoll === 2) {
      p.segIdx = (dir + 3) % 4;
    }
  }

  const activeDir = posMod(p.segIdx, 4);
  let targetX = ix;
  let targetY = iy;
  if (activeDir === 0) {
    targetX = p.x + 180;
    targetY = iy;
  } else if (activeDir === 1) {
    targetX = ix;
    targetY = p.y + 180;
  } else if (activeDir === 2) {
    targetX = p.x - 180;
    targetY = iy;
  } else {
    targetX = ix;
    targetY = p.y - 180;
  }

  const desiredAngle = Math.atan2(targetY - p.y, targetX - p.x);
  let diff = ((desiredAngle - p.angle + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;

  const speed = Math.hypot(p.vx, p.vy);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const sharpTurn = Math.abs(diff) > 0.5;
  const throttle = sharpTurn && speed > 260 ? 0.1 : 0.72;
  return { throttle, steer, boost: false };
}

export function resetCarToNearestRoad(p: RacerState, _city: CityMapData): void {
  const nearCol = Math.round(p.x / CITY_CELL_W);
  const nearRow = Math.round(p.y / CITY_CELL_H);
  const vx = nearCol * CITY_CELL_W;
  const hy = nearRow * CITY_CELL_H;

  const distV = Math.abs(p.x - vx);
  const distH = Math.abs(p.y - hy);
  const vertical = distV <= distH;

  if (vertical) {
    p.x = vx;
    p.angle = Math.sin(p.angle) >= 0 ? Math.PI / 2 : -Math.PI / 2;
  } else {
    p.y = hy;
    p.angle = Math.cos(p.angle) >= 0 ? 0 : Math.PI;
  }

  p.vx = 0;
  p.vy = 0;
  p.steerVisual = 0;
  p.braking = false;
  p.boosting = false;
}

export function resetCarToTrack(p: RacerState, track: TrackData): void {
  const closest = findClosestSegment(track, p.x, p.y);
  const seg = track.segments[closest.idx];
  p.x = seg.x;
  p.y = seg.y;
  p.angle = Math.atan2(seg.ty, seg.tx);
  p.vx = 0;
  p.vy = 0;
  p.steerVisual = 0;
  p.braking = false;
  p.boosting = false;
  p.segIdx = closest.idx;
}
