import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Link2,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine.ts';
import {
  renderCarPreview,
  renderCityMinimap,
  renderCityPreview,
  renderMinimap,
  renderTrackPreview,
} from './canvas/trackRenderer.ts';
import type {
  Particle,
  SkidMark,
} from './canvas/trackRenderer.ts';
import { RaceScene3D } from './three/raceScene3D.ts';
import type { CameraViewMode } from './three/raceScene3D.ts';
import {
  buildTrack,
  CAR_CATALOG,
  CAR_COLORS,
  computeAIInput,
  computeCityAIInput,
  DEFAULT_CAR_ID,
  DEFAULT_UPGRADES,
  getBotCarId,
  getCarSpec,
  getCityMap,
  getHorizonBiomeName,
  getPointsForPlace,
  getUpgradeCost,
  HORIZON_BIOME_SPAWNS,
  HORIZON_TRACK_INDEX,
  isInsideCityPark,
  isOnCityRoad,
  lerp,
  lerpAngle,
  makeRacerObj,
  MAX_RACERS,
  MAX_UPGRADE_LEVEL,
  placeRacerOnTrackPoint,
  placeRacersOnCity,
  placeRacersOnGrid,
  placeSingleRacerInCity,
  resetCarToNearestRoad,
  resetCarToTrack,
  resolveCarCollisions,
  sanitizeCarId,
  sanitizeUpgrades,
  stepCarPhysics,
  stepCityPhysics,
  TRACK_DEFS,
  UPGRADE_COSTS,
} from './shared/racing.ts';
import type {
  BotDifficulty,
  CarId,
  CarInput,
  CarSnapshot,
  CarUpgrades,
  ClientMessage,
  DestructibleProp,
  FreeRoamWorld,
  GamePhase,
  HandlingPreset,
  PhysicsStepResult,
  RacerState,
  RoomMode,
  ServerMessage,
  TrackData,
  UpgradeKey,
} from './shared/racing.ts';

const LOCAL_P1_ID = 'local-p1';
const LOCAL_P2_ID = 'local-p2';

const DIFFICULTY_LABELS: Record<BotDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

const DIFFICULTY_OPTIONS: BotDifficulty[] = ['easy', 'medium', 'hard'];

const PROFILE_STORAGE_KEY = 'apexroom_profile_v1';

interface DriverProfile {
  points: number;
  upgrades: CarUpgrades;
  ownedCars: CarId[];
  selectedCar: CarId;
}

function loadDriverProfile(): DriverProfile {
  const freeCarIds = CAR_CATALOG.filter((c) => c.price === 0).map((c) => c.id);
  const baseOwned = freeCarIds.length > 0 ? freeCarIds : [DEFAULT_CAR_ID];
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      return {
        points: 0,
        upgrades: { ...DEFAULT_UPGRADES },
        ownedCars: baseOwned,
        selectedCar: DEFAULT_CAR_ID,
      };
    }
    const parsed = JSON.parse(raw) as {
      points?: unknown;
      upgrades?: unknown;
      ownedCars?: unknown;
      selectedCar?: unknown;
    };
    const pts =
      typeof parsed.points === 'number' && Number.isFinite(parsed.points)
        ? Math.max(0, Math.floor(parsed.points))
        : 0;
    const ownedSet = new Set<CarId>(baseOwned);
    if (Array.isArray(parsed.ownedCars)) {
      for (const entry of parsed.ownedCars) {
        const id = sanitizeCarId(entry);
        if (id === 'lamborghini_sv' && pts < 420) {
          continue; // requires purchasing as requested
        }
        ownedSet.add(id);
      }
    }
    const ownedCars = Array.from(ownedSet);
    const candCar = sanitizeCarId(parsed.selectedCar);
    const selectedCar = ownedSet.has(candCar) ? candCar : DEFAULT_CAR_ID;

    return {
      points: pts,
      upgrades: sanitizeUpgrades(parsed.upgrades),
      ownedCars,
      selectedCar,
    };
  } catch {
    return {
      points: 0,
      upgrades: { ...DEFAULT_UPGRADES },
      ownedCars: baseOwned,
      selectedCar: DEFAULT_CAR_ID,
    };
  }
}

function getSpentPoints(upgrades: CarUpgrades): number {
  let total = 0;
  for (const key of ['engine', 'handling', 'nitro'] as UpgradeKey[]) {
    for (let i = 0; i < upgrades[key]; i++) {
      total += UPGRADE_COSTS[i] || 0;
    }
  }
  return total;
}

const UPGRADE_CATALOG: {
  key: UpgradeKey;
  title: string;
  effect: string;
}[] = [
  {
    key: 'engine',
    title: 'Engine & Gearbox',
    effect: '+5% acceleration and +4% top speed per level',
  },
  {
    key: 'handling',
    title: 'Tires & Suspension',
    effect: '+4.5% steering response and sharper cornering grip per level',
  },
  {
    key: 'nitro',
    title: 'Nitro System',
    effect: '+15% faster recharge, longer boost duration, and higher boost speed',
  },
];

function CarPreviewCanvas({ carId, color }: { carId: CarId; color: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderCarPreview(ctx, canvas.width, canvas.height, carId, color);
  }, [carId, color]);

  return (
    <canvas
      ref={ref}
      width={112}
      height={68}
      className="h-[68px] w-[112px] shrink-0 rounded-lg border border-white/10"
    />
  );
}

type ScreenMode = 'menu' | 'local_lobby' | GamePhase;

interface RemoteTarget {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
}

interface SkillHudState {
  activeScore: number;
  multiplier: number;
  tags: string[];
  bankedTotal: number;
  driftZoneName: string | null;
}

const SPEED_TO_MPH = 0.224;
const SPEED_TO_KMH = 0.36;

function computeGearAndRpm(
  speedKmh: number,
  throttle: number,
  boosting: boolean,
  airborne: boolean,
  reversing: boolean
): { gear: string; rpmNorm: number } {
  if (reversing && speedKmh > 3) {
    return { gear: 'R', rpmNorm: Math.min(0.85, 0.25 + speedKmh / 95) };
  }
  if (speedKmh < 2 && Math.abs(throttle) < 0.05) {
    return { gear: 'N', rpmNorm: 0.14 };
  }
  const thresholds = [0, 48, 92, 136, 178, 222, 320];
  let g = 1;
  for (let i = 1; i <= 6; i++) {
    if (speedKmh >= thresholds[i - 1]) g = i;
  }
  const gMin = thresholds[g - 1];
  const gMax = thresholds[g];
  let rpm = 0.24 + ((speedKmh - gMin) / Math.max(1, gMax - gMin)) * 0.68;
  if (throttle > 0.1) rpm += 0.07;
  if (airborne) rpm += 0.15;
  if (boosting) rpm += 0.12;
  return { gear: String(g), rpmNorm: Math.max(0.16, Math.min(1, rpm)) };
}

function getOffRoadDustColor(track: TrackData, x: number, y: number): string {
  const theme = track.style.theme;
  if (theme === 'horizon') {
    const biome = getHorizonBiomeName(x, y);
    if (biome === 'Red-Rock Canyon') return 'rgba(217, 119, 87, 0.72)';
    if (biome === 'Golden Coast') return 'rgba(252, 211, 77, 0.72)';
    return 'rgba(132, 204, 22, 0.64)';
  }
  if (theme === 'desert') return 'rgba(217, 119, 87, 0.72)';
  if (theme === 'snow') return 'rgba(226, 232, 240, 0.76)';
  if (theme === 'coastal') return 'rgba(252, 211, 77, 0.72)';
  return 'rgba(132, 204, 22, 0.6)';
}

function formatTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--.-';
  const clamped = Math.max(0, ms);
  const totalSec = clamped / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((clamped % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const scene3DRef = useRef<RaceScene3D | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const minimap2Ref = useRef<HTMLCanvasElement | null>(null);
  const trackPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const localTrackPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const bgMusicRef = useRef<HTMLAudioElement | null>(null);

  // React UI state
  const [isLoading, setIsLoading] = useState(true);
  const [screen, setScreen] = useState<ScreenMode>('menu');
  const [playerName, setPlayerName] = useState('SpeedRacer');
  const [p2Name, setP2Name] = useState('Player 2');
  const [p2CarId, setP2CarId] = useState<CarId>('rally_rs');
  const [isLocalMulti, setIsLocalMulti] = useState(false);
  const [localBotCount, setLocalBotCount] = useState(2);
  const [roomCodeInput, setRoomCodeInput] = useState(() => {
    const param = new URLSearchParams(window.location.search).get('room');
    return param ? param.trim().toUpperCase().slice(0, 6) : '';
  });
  const [errorMsg, setErrorMsg] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [myId, setMyId] = useState('');
  const [hostId, setHostId] = useState('');
  const [isSolo, setIsSolo] = useState(false);
  const [mode, setMode] = useState<RoomMode>('race');
  const [freeRoamWorld, setFreeRoamWorld] = useState<FreeRoamWorld>('horizon');
  const [trackIndex, setTrackIndex] = useState(0);
  const [totalLaps, setTotalLaps] = useState(3);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('medium');
  const [racersUI, setRacersUI] = useState<RacerState[]>([]);
  const [muted, setMuted] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  // Points, Cars & Upgrades state
  const [initialProfile] = useState<DriverProfile>(() => loadDriverProfile());
  const [points, setPoints] = useState<number>(initialProfile.points);
  const [upgrades, setUpgrades] = useState<CarUpgrades>(initialProfile.upgrades);
  const [ownedCars, setOwnedCars] = useState<CarId[]>(initialProfile.ownedCars);
  const [selectedCar, setSelectedCar] = useState<CarId>(initialProfile.selectedCar);
  const [p1LocalCarId, setP1LocalCarId] = useState<CarId>(initialProfile.selectedCar);
  const [customPaintColor, setCustomPaintColor] = useState<string>(
    () => getCarSpec(initialProfile.selectedCar).defaultColor
  );
  const [handlingPreset, setHandlingPreset] = useState<HandlingPreset>('grip');
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [garageTab, setGarageTab] = useState<'cars' | 'upgrades'>('cars');
  const [transferNotice, setTransferNotice] = useState('');
  const [lastEarnedPoints, setLastEarnedPoints] = useState<number | null>(null);
  const [lastEarnedPlace, setLastEarnedPlace] = useState<number | null>(null);

  const [cityDistrict, setCityDistrict] = useState(0);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('chase');

  // Live Skill Score HUD state
  const [skillHud, setSkillHud] = useState<SkillHudState>({
    activeScore: 0,
    multiplier: 1,
    tags: [],
    bankedTotal: 0,
    driftZoneName: null,
  });

  // Live HUD state (updated smoothly at ~20Hz from animation loop)
  const [hudData, setHudData] = useState<{
    pos: number;
    total: number;
    lap: number;
    bestLapTime: number | null;
    finished: boolean;
    speedMph: number;
    speedKmh: number;
    gear: string;
    rpmNorm: number;
    drifting: boolean;
    boosting: boolean;
    airborne: boolean;
    nitro: number;
    elapsed: number;
    countdownText: string;
    cityZone: string;
    standings: { id: string; name: string; color: string }[];
  }>({
    pos: 1,
    total: 1,
    lap: 1,
    bestLapTime: null,
    finished: false,
    speedMph: 0,
    speedKmh: 0,
    gear: 'N',
    rpmNorm: 0.14,
    drifting: false,
    boosting: false,
    airborne: false,
    nitro: 100,
    elapsed: 0,
    countdownText: '',
    cityZone: 'City Streets',
    standings: [],
  });

  const [hud2Data, setHud2Data] = useState<{
    pos: number;
    total: number;
    lap: number;
    finished: boolean;
    speedMph: number;
    speedKmh: number;
    nitro: number;
    cityZone: string;
  }>({
    pos: 2,
    total: 2,
    lap: 1,
    finished: false,
    speedMph: 0,
    speedKmh: 0,
    nitro: 100,
    cityZone: 'City Streets',
  });

  // Mutable refs for 60fps loop
  const screenRef = useRef<ScreenMode>('menu');
  const roomCodeRef = useRef('');
  const myIdRef = useRef('');
  const pendingWSMessageRef = useRef<ClientMessage | null>(null);
  const reconnectNowRef = useRef<(() => void) | null>(null);
  const isLocalMultiRef = useRef(false);
  const modeRef = useRef<RoomMode>('race');
  const freeRoamWorldRef = useRef<FreeRoamWorld>('horizon');
  const trackIndexRef = useRef(0);
  const totalLapsRef = useRef(3);
  const handlingPresetRef = useRef<HandlingPreset>('grip');
  const customPaintRef = useRef<string>(getCarSpec(initialProfile.selectedCar).defaultColor);
  const racersMapRef = useRef<Map<string, RacerState>>(new Map());
  const remoteTargetsRef = useRef<Map<string, RemoteTarget>>(new Map());
  const countdownRef = useRef(0);
  const raceElapsedRef = useRef(0);
  const lastBeepRef = useRef(-1);
  const localAccumulatorRef = useRef(0);
  const localFinishTimerRef = useRef<number | null>(null);
  const cameraModeRef = useRef<CameraViewMode>('chase');
  const skidMarksRef = useRef<SkidMark[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const shakeImpulseRef = useRef(0);
  const prevBoostRef = useRef(false);
  const prevSpeedRef = useRef(0);
  const skillRef = useRef<{
    activeScore: number;
    multiplier: number;
    tags: Set<string>;
    idleTimer: number;
    bankedTotal: number;
    driftZoneName: string | null;
  }>({
    activeScore: 0,
    multiplier: 1,
    tags: new Set<string>(),
    idleTimer: 0,
    bankedTotal: 0,
    driftZoneName: null,
  });
  const keysRef = useRef({
    ArrowUp: false,
    ArrowDown: false,
    ArrowLeft: false,
    ArrowRight: false,
    KeyW: false,
    KeyS: false,
    KeyA: false,
    KeyD: false,
    Space: false,
    ShiftLeft: false,
    ShiftRight: false,
    KeyE: false,
    Slash: false,
    Enter: false,
    Backspace: false,
    Period: false,
  });
  const lastSentInputRef = useRef<CarInput>({
    throttle: 0,
    steer: 0,
    boost: false,
    handbrake: false,
    preset: 'grip',
  });
  const raceRewardClaimedRef = useRef(false);
  const pointsRef = useRef<number>(points);
  const upgradesRef = useRef<CarUpgrades>(upgrades);
  const ownedCarsRef = useRef<CarId[]>(ownedCars);
  const selectedCarRef = useRef<CarId>(selectedCar);

  const persistProfile = useCallback((next: DriverProfile) => {
    pointsRef.current = next.points;
    upgradesRef.current = next.upgrades;
    ownedCarsRef.current = next.ownedCars;
    selectedCarRef.current = next.selectedCar;
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  useEffect(() => {
    persistProfile({ points, upgrades, ownedCars, selectedCar });
  }, [points, upgrades, ownedCars, selectedCar, persistProfile]);

  useEffect(() => {
    isLocalMultiRef.current = isLocalMulti;
  }, [isLocalMulti]);

  useEffect(() => {
    handlingPresetRef.current = handlingPreset;
  }, [handlingPreset]);

  useEffect(() => {
    screenRef.current = screen;
    if (screen !== 'countdown' && screen !== 'racing') {
      soundEngine.silenceDrive();
      setQuickMenuOpen(false);
    }
  }, [screen]);

  useEffect(() => {
    if (screen !== 'lobby' && screen !== 'local_lobby') return;
    const previewCanvas =
      screen === 'local_lobby' ? localTrackPreviewRef.current : trackPreviewRef.current;
    if (!previewCanvas) return;
    const pCtx = previewCanvas.getContext('2d');
    if (!pCtx) return;
    if (mode === 'free_roam') {
      if (freeRoamWorld === 'horizon') {
        renderTrackPreview(
          pCtx,
          previewCanvas.width,
          previewCanvas.height,
          buildTrack(HORIZON_TRACK_INDEX)
        );
      } else {
        renderCityPreview(
          pCtx,
          previewCanvas.width,
          previewCanvas.height,
          getCityMap()
        );
      }
    } else {
      renderTrackPreview(
        pCtx,
        previewCanvas.width,
        previewCanvas.height,
        buildTrack(trackIndex)
      );
    }
  }, [screen, trackIndex, mode, freeRoamWorld]);

  const sendWS = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const syncRacersToRefs = useCallback((list: RacerState[]) => {
    const map = new Map<string, RacerState>();
    const targets = new Map<string, RemoteTarget>();
    for (const r of list) {
      map.set(r.id, { ...r });
      targets.set(r.id, {
        x: r.x,
        y: r.y,
        z: r.z || 0,
        vx: r.vx,
        vy: r.vy,
        vz: r.vz || 0,
        angle: r.angle,
      });
    }
    racersMapRef.current = map;
    remoteTargetsRef.current = targets;
    setRacersUI(list);
  }, []);

  // WebSocket connection + auto-reconnect
  useEffect(() => {
    let active = true;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      const existing = wsRef.current;
      if (
        existing &&
        (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setErrorMsg('');
        const queued = pendingWSMessageRef.current;
        if (queued) {
          pendingWSMessageRef.current = null;
          ws.send(JSON.stringify(queued));
        }
      };

      ws.onerror = () => {
        // Handled cleanly on subsequent close event
      };

      ws.onmessage = (event) => {
        if (!active) return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data as string) as ServerMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'error': {
            setErrorMsg(msg.message);
            break;
          }
          case 'room_joined': {
            setErrorMsg('');
            roomCodeRef.current = msg.roomCode;
            setRoomCode(msg.roomCode);
            myIdRef.current = msg.playerId;
            setMyId(msg.playerId);
            setHostId(msg.hostId);
            setIsSolo(msg.isSolo);
            setMode(msg.mode);
            modeRef.current = msg.mode;
            setFreeRoamWorld(msg.freeRoamWorld);
            freeRoamWorldRef.current = msg.freeRoamWorld;
            setTrackIndex(msg.trackIndex);
            trackIndexRef.current = msg.trackIndex;
            setTotalLaps(msg.totalLaps);
            totalLapsRef.current = msg.totalLaps;
            setBotDifficulty(msg.botDifficulty);
            setCityDistrict(0);
            countdownRef.current = msg.countdownTimer;
            raceElapsedRef.current = msg.raceElapsed;
            lastBeepRef.current = msg.mode === 'free_roam' ? 0 : -1;
            skidMarksRef.current = [];
            particlesRef.current = [];
            shakeImpulseRef.current = 0;
            prevBoostRef.current = false;
            prevSpeedRef.current = 0;
            skillRef.current = {
              activeScore: 0,
              multiplier: 1,
              tags: new Set<string>(),
              idleTimer: 0,
              bankedTotal: 0,
              driftZoneName: null,
            };
            syncRacersToRefs(msg.racers);
            const meJoined = msg.racers.find((r) => r.id === msg.playerId);
            if (meJoined) {
              customPaintRef.current = meJoined.color;
              setCustomPaintColor(meJoined.color);
            }
            screenRef.current = msg.phase;
            setScreen(msg.phase);
            break;
          }
          case 'lobby_state': {
            if (!roomCodeRef.current || !myIdRef.current) break;
            setHostId(msg.hostId);
            setMode(msg.mode);
            modeRef.current = msg.mode;
            setFreeRoamWorld(msg.freeRoamWorld);
            freeRoamWorldRef.current = msg.freeRoamWorld;
            setTrackIndex(msg.trackIndex);
            trackIndexRef.current = msg.trackIndex;
            setTotalLaps(msg.totalLaps);
            totalLapsRef.current = msg.totalLaps;
            setBotDifficulty(msg.botDifficulty);

            if (msg.phase === 'racing' || msg.phase === 'countdown') {
              // Merge active racers without snapping smoothly interpolated cars
              const map = racersMapRef.current;
              const targets = remoteTargetsRef.current;
              const activeIds = new Set(msg.racers.map((r) => r.id));
              for (const existingId of Array.from(map.keys())) {
                if (!activeIds.has(existingId)) {
                  map.delete(existingId);
                  targets.delete(existingId);
                }
              }
              for (const r of msg.racers) {
                const cur = map.get(r.id);
                if (cur) {
                  cur.slot = r.slot;
                  cur.carId = r.carId;
                  cur.color = r.color;
                  cur.upgrades = r.upgrades;
                  cur.name = r.name;
                  cur.botDifficulty = r.botDifficulty;
                } else {
                  map.set(r.id, { ...r });
                  targets.set(r.id, {
                    x: r.x,
                    y: r.y,
                    z: r.z || 0,
                    vx: r.vx,
                    vy: r.vy,
                    vz: r.vz || 0,
                    angle: r.angle,
                  });
                }
              }
              setRacersUI(Array.from(map.values()).sort((a, b) => a.slot - b.slot));
            } else {
              syncRacersToRefs(msg.racers);
            }

            screenRef.current = msg.phase;
            setScreen(msg.phase);
            break;
          }
          case 'race_started': {
            if (!roomCodeRef.current || !myIdRef.current) break;
            setMode(msg.mode);
            modeRef.current = msg.mode;
            setFreeRoamWorld(msg.freeRoamWorld);
            freeRoamWorldRef.current = msg.freeRoamWorld;
            setTrackIndex(msg.trackIndex);
            trackIndexRef.current = msg.trackIndex;
            setTotalLaps(msg.totalLaps);
            totalLapsRef.current = msg.totalLaps;
            setCityDistrict(0);
            countdownRef.current = msg.countdownTimer;
            raceElapsedRef.current = 0;
            lastBeepRef.current = msg.mode === 'free_roam' ? 0 : -1;
            raceRewardClaimedRef.current = false;
            setLastEarnedPoints(null);
            setLastEarnedPlace(null);
            setGarageOpen(false);
            skidMarksRef.current = [];
            particlesRef.current = [];
            shakeImpulseRef.current = 0;
            prevBoostRef.current = false;
            prevSpeedRef.current = 0;
            skillRef.current = {
              activeScore: 0,
              multiplier: 1,
              tags: new Set<string>(),
              idleTimer: 0,
              bankedTotal: 0,
              driftZoneName: null,
            };
            syncRacersToRefs(msg.racers);
            const nextPhase: ScreenMode = msg.countdownTimer > 0 ? 'countdown' : 'racing';
            screenRef.current = nextPhase;
            setScreen(nextPhase);
            break;
          }
          case 'world_state': {
            if (!roomCodeRef.current || !myIdRef.current) break;
            countdownRef.current = msg.countdownTimer;
            raceElapsedRef.current = msg.raceElapsed;

            const map = racersMapRef.current;
            const targets = remoteTargetsRef.current;
            for (const snap of msg.cars as CarSnapshot[]) {
              const r = map.get(snap.id);
              if (!r) continue;

              if (snap.id === myIdRef.current) {
                const prevLap = r.lap;
                const distErr = Math.hypot(snap.x - r.x, snap.y - r.y);
                if (distErr > 120) {
                  r.x = snap.x;
                  r.y = snap.y;
                  r.z = snap.z;
                  r.vx = snap.vx;
                  r.vy = snap.vy;
                  r.vz = snap.vz;
                  r.angle = snap.angle;
                } else {
                  r.x = lerp(r.x, snap.x, 0.28);
                  r.y = lerp(r.y, snap.y, 0.28);
                  r.z = lerp(r.z, snap.z, 0.35);
                  r.vx = lerp(r.vx, snap.vx, 0.28);
                  r.vy = lerp(r.vy, snap.vy, 0.28);
                  r.vz = lerp(r.vz, snap.vz, 0.35);
                  r.angle = lerpAngle(r.angle, snap.angle, 0.28);
                }
                r.nitro = snap.nitro;
                r.lap = snap.lap;
                r.nextCheckpoint = snap.nextCheckpoint;
                r.segIdx = snap.segIdx;
                r.progress = snap.progress;
                r.finished = snap.finished;
                r.finishTime = snap.finishTime;
                r.bestLapTime = snap.bestLapTime;
                if (
                  snap.lap > prevLap &&
                  (modeRef.current === 'free_roam' || snap.lap <= totalLapsRef.current)
                ) {
                  soundEngine.beep(740, 0.14, 'sine', 0.14);
                }
              } else {
                targets.set(snap.id, {
                  x: snap.x,
                  y: snap.y,
                  z: snap.z || 0,
                  vx: snap.vx,
                  vy: snap.vy,
                  vz: snap.vz || 0,
                  angle: snap.angle,
                });
                r.steerVisual = snap.steerVisual;
                r.braking = snap.braking;
                r.drifting = snap.drifting;
                r.nitro = snap.nitro;
                r.boosting = snap.boosting;
                r.lap = snap.lap;
                r.nextCheckpoint = snap.nextCheckpoint;
                r.segIdx = snap.segIdx;
                r.progress = snap.progress;
                r.finished = snap.finished;
                r.finishTime = snap.finishTime;
                r.bestLapTime = snap.bestLapTime;
              }
            }

            if (msg.phase !== screenRef.current) {
              if (msg.phase === 'results') {
                soundEngine.beep(660, 0.14, 'triangle', 0.14);
                window.setTimeout(() => soundEngine.beep(880, 0.25, 'triangle', 0.15), 140);
                const list = Array.from(map.values()).map((r) => ({ ...r }));
                setRacersUI(list);

                if (!raceRewardClaimedRef.current) {
                  raceRewardClaimedRef.current = true;
                  const sorted = [...list].sort((a, b) => {
                    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
                    if (a.finished) return -1;
                    if (b.finished) return 1;
                    return b.progress - a.progress;
                  });
                  const myPlaceIdx = sorted.findIndex((r) => r.id === myIdRef.current);
                  if (myPlaceIdx >= 0) {
                    const earned = getPointsForPlace(myPlaceIdx);
                    setLastEarnedPlace(myPlaceIdx + 1);
                    setLastEarnedPoints(earned);
                    const nextPts = pointsRef.current + earned;
                    persistProfile({
                      points: nextPts,
                      upgrades: upgradesRef.current,
                      ownedCars: ownedCarsRef.current,
                      selectedCar: selectedCarRef.current,
                    });
                    setPoints(nextPts);
                  }
                }
              }
              screenRef.current = msg.phase;
              setScreen(msg.phase);
            } else if (msg.phase === 'results') {
              setRacersUI(Array.from(map.values()).map((r) => ({ ...r })));
            }
            break;
          }
        }
      };

      ws.onclose = () => {
        if (!active) return;
        if (roomCodeRef.current && screenRef.current !== 'menu' && !isLocalMultiRef.current) {
          setErrorMsg('Connection lost. Reconnecting to server...');
          roomCodeRef.current = '';
          setRoomCode('');
          myIdRef.current = '';
          setMyId('');
          screenRef.current = 'menu';
          setScreen('menu');
        }
        reconnectTimer = window.setTimeout(connect, 1000);
      };
    };

    reconnectNowRef.current = connect;
    connect();

    return () => {
      active = false;
      reconnectNowRef.current = null;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [syncRacersToRefs, persistProfile]);

  // Helper to compute and emit current CarInput
  const computeLocalInput = useCallback((): CarInput => {
    const k = keysRef.current;
    const up = k.ArrowUp || k.KeyW;
    const down = k.ArrowDown || k.KeyS;
    const left = k.ArrowLeft || k.KeyA;
    const right = k.ArrowRight || k.KeyD;
    return {
      throttle: (up ? 1 : 0) - (down ? 1 : 0),
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      boost: k.ShiftLeft || k.ShiftRight,
      handbrake: k.Space,
      preset: handlingPresetRef.current,
    };
  }, []);

  const computeP1Input = useCallback((): CarInput => {
    const k = keysRef.current;
    return {
      throttle: (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0),
      steer: (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0),
      boost: k.ShiftLeft || k.KeyE,
      handbrake: k.Space,
      preset: handlingPresetRef.current,
    };
  }, []);

  const computeP2Input = useCallback((): CarInput => {
    const k = keysRef.current;
    return {
      throttle: (k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0),
      steer: (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0),
      boost: k.ShiftRight || k.Enter,
      handbrake: k.Slash || k.Period,
      preset: handlingPresetRef.current,
    };
  }, []);

  const pushInputIfChanged = useCallback(
    (force = false) => {
      if (isLocalMultiRef.current) return;
      if (screenRef.current !== 'racing' && screenRef.current !== 'countdown') return;
      const next = computeLocalInput();
      const prev = lastSentInputRef.current;
      if (
        force ||
        next.throttle !== prev.throttle ||
        next.steer !== prev.steer ||
        next.boost !== prev.boost ||
        next.handbrake !== prev.handbrake ||
        next.preset !== prev.preset
      ) {
        lastSentInputRef.current = next;
        sendWS({ type: 'input', input: next });
      }
    },
    [computeLocalInput, sendWS]
  );

  const lastResetAtRef = useRef(0);
  const lastResetP2AtRef = useRef(0);

  const handleResetCar = useCallback(
    (targetPlayer: 1 | 2 = 1) => {
      if (screenRef.current !== 'racing') return;
      const now = performance.now();
      const useCity = modeRef.current === 'free_roam' && freeRoamWorldRef.current === 'city';
      const activeTrackIdx =
        modeRef.current === 'free_roam' && freeRoamWorldRef.current === 'horizon'
          ? HORIZON_TRACK_INDEX
          : trackIndexRef.current;

      if (targetPlayer === 2) {
        if (!isLocalMultiRef.current || now - lastResetP2AtRef.current < 300) return;
        lastResetP2AtRef.current = now;
        const p2 = racersMapRef.current.get(LOCAL_P2_ID);
        if (p2 && !p2.finished) {
          if (useCity) {
            resetCarToNearestRoad(p2, getCityMap());
          } else {
            resetCarToTrack(p2, buildTrack(activeTrackIdx));
          }
        }
        soundEngine.init();
        soundEngine.beep(560, 0.08, 'triangle', 0.1);
        return;
      }

      if (now - lastResetAtRef.current < 300) return;
      lastResetAtRef.current = now;

      const meId = isLocalMultiRef.current ? LOCAL_P1_ID : myIdRef.current;
      const me = racersMapRef.current.get(meId);
      if (me && !me.finished) {
        if (useCity) {
          resetCarToNearestRoad(me, getCityMap());
        } else {
          resetCarToTrack(me, buildTrack(activeTrackIdx));
        }
      }
      soundEngine.init();
      soundEngine.beep(520, 0.08, 'triangle', 0.1);
      if (!isLocalMultiRef.current) {
        sendWS({ type: 'reset_car' });
      }
    },
    [sendWS]
  );

  const cycleCameraMode = useCallback(() => {
    const order: CameraViewMode[] = ['chase', 'far', 'hood'];
    const idx = order.indexOf(cameraModeRef.current);
    const next = order[(idx + 1) % order.length];
    cameraModeRef.current = next;
    setCameraMode(next);
  }, []);

  // Keyboard listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      soundEngine.init();

      if (e.code === 'KeyR' && !e.repeat && screenRef.current === 'racing') {
        e.preventDefault();
        handleResetCar(1);
        return;
      }

      if (
        e.code === 'KeyC' &&
        !e.repeat &&
        (screenRef.current === 'racing' || screenRef.current === 'countdown')
      ) {
        e.preventDefault();
        cycleCameraMode();
        return;
      }

      if (
        e.code === 'Backspace' &&
        !e.repeat &&
        screenRef.current === 'racing' &&
        isLocalMultiRef.current
      ) {
        e.preventDefault();
        handleResetCar(2);
        return;
      }

      if (e.code in keysRef.current) {
        e.preventDefault();
        const k = keysRef.current as Record<string, boolean>;
        if (!k[e.code]) {
          k[e.code] = true;
          pushInputIfChanged();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code in keysRef.current) {
        const k = keysRef.current as Record<string, boolean>;
        if (k[e.code]) {
          k[e.code] = false;
          pushInputIfChanged();
        }
      }
    };

    const onBlur = () => {
      keysRef.current = {
        ArrowUp: false,
        ArrowDown: false,
        ArrowLeft: false,
        ArrowRight: false,
        KeyW: false,
        KeyS: false,
        KeyA: false,
        KeyD: false,
        Space: false,
        ShiftLeft: false,
        ShiftRight: false,
        KeyE: false,
        Slash: false,
        Enter: false,
        Backspace: false,
        Period: false,
      };
      pushInputIfChanged(true);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    const keepAlive = window.setInterval(() => {
      if (screenRef.current === 'racing' && !isLocalMultiRef.current) {
        pushInputIfChanged(true);
      }
    }, 100);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      clearInterval(keepAlive);
    };
  }, [pushInputIfChanged, handleResetCar, cycleCameraMode]);

  // 3D WebGL Scene, Local Prediction & Local 2-Player Split-Screen Loop
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const scene3D = new RaceScene3D(mountEl);
    scene3DRef.current = scene3D;

    const handleResize = () => {
      scene3D.resize(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(mountEl);
    window.addEventListener('resize', handleResize);

    let alive = true;
    let lastTime = performance.now();
    let hudTimer = 0;

    const onSmashProp = (_racerId: string, _kind: DestructibleProp['kind']) => {
      const targetId = isLocalMultiRef.current ? LOCAL_P1_ID : myIdRef.current;
      if (_racerId === targetId) {
        soundEngine.playImpact(0.72);
        shakeImpulseRef.current = Math.min(1, shakeImpulseRef.current + 0.35);
        const sk = skillRef.current;
        sk.activeScore += 150;
        sk.tags.add('WRECKAGE');
        sk.idleTimer = 2.1;
        sk.multiplier =
          sk.activeScore >= 3000
            ? 5
            : sk.activeScore >= 1800
            ? 4
            : sk.activeScore >= 900
            ? 3
            : sk.activeScore >= 350
            ? 2
            : 1;
      }
    };

    const tick = (now: number) => {
      if (!alive) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const isFreeRoam = modeRef.current === 'free_roam';
      const activeTrackIdx =
        isFreeRoam && freeRoamWorldRef.current === 'horizon'
          ? HORIZON_TRACK_INDEX
          : trackIndexRef.current;
      const track = buildTrack(activeTrackIdx);
      const racers = Array.from(racersMapRef.current.values());
      const phase = screenRef.current;

      // Update fading skid marks & particles
      const skids = skidMarksRef.current;
      for (let i = skids.length - 1; i >= 0; i--) {
        skids[i].life -= dt * 0.15;
        if (skids[i].life <= 0) skids.splice(i, 1);
      }
      const parts = particlesRef.current;
      for (let i = parts.length - 1; i >= 0; i--) {
        parts[i].x += parts[i].vx * dt;
        parts[i].y += parts[i].vy * dt;
        parts[i].life -= dt;
        if (parts[i].life <= 0) parts.splice(i, 1);
      }
      shakeImpulseRef.current = Math.max(0, shakeImpulseRef.current - dt * 2.8);

      const isCityActive =
        isFreeRoam &&
        freeRoamWorldRef.current === 'city' &&
        (phase === 'racing' || phase === 'countdown');
      const city = isCityActive ? getCityMap() : null;
      const localMulti = isLocalMultiRef.current;

      let p1OffRoad = false;
      let p2OffRoad = false;
      let p1LastStepRes: PhysicsStepResult | null = null;
      let p1ThrottleAmt = 0;

      const spawnTireAndBoostFX = (
        r: RacerState | undefined,
        res: PhysicsStepResult | null
      ) => {
        if (!r) return;
        const spd = Math.hypot(r.vx, r.vy);
        if (res && !res.airborne) {
          if (res.drifting && !res.onGrass && spd > 105 && Math.random() < 0.85) {
            skids.push({ x: r.x, y: r.y, a: r.angle, life: 1 });
            if (skids.length > 360) skids.shift();
            // White tire smoke on asphalt drifts
            const cos = Math.cos(r.angle);
            const sin = Math.sin(r.angle);
            const side = Math.random() > 0.5 ? 9 : -9;
            parts.push({
              x: r.x - cos * 15 - sin * side,
              y: r.y - sin * 15 + cos * side,
              vx: -cos * 25 + (Math.random() - 0.5) * 42,
              vy: -sin * 25 + (Math.random() - 0.5) * 42,
              r: 5 + Math.random() * 4.5,
              color: 'rgba(248, 250, 252, 0.72)',
              life: 0.42,
            });
          }
          if (res.onGrass && spd > 65 && Math.random() < 0.65) {
            const cos = Math.cos(r.angle);
            const sin = Math.sin(r.angle);
            parts.push({
              x: r.x - cos * 16 + (Math.random() - 0.5) * 14,
              y: r.y - sin * 16 + (Math.random() - 0.5) * 14,
              vx: -cos * 20 + (Math.random() - 0.5) * 46,
              vy: -sin * 20 + (Math.random() - 0.5) * 46,
              r: 4.5 + Math.random() * 4.5,
              color: getOffRoadDustColor(track, r.x, r.y),
              life: 0.48,
            });
          }
        }
        if (r.boosting) {
          const cos = Math.cos(r.angle);
          const sin = Math.sin(r.angle);
          parts.push({
            x: r.x - cos * 20 + (Math.random() - 0.5) * 4,
            y: r.y - sin * 20 + (Math.random() - 0.5) * 4,
            vx: -cos * 115 + (Math.random() - 0.5) * 24,
            vy: -sin * 115 + (Math.random() - 0.5) * 24,
            r: 4.8 + Math.random() * 3.2,
            color:
              Math.random() > 0.35
                ? 'rgba(56, 189, 248, 0.92)'
                : 'rgba(96, 165, 250, 0.9)',
            life: 0.22,
          });
        }
      };

      if (phase === 'countdown') {
        countdownRef.current = Math.max(0, countdownRef.current - dt);
        const sec = Math.ceil(countdownRef.current);
        if (sec >= 1 && sec <= 3 && lastBeepRef.current !== sec) {
          lastBeepRef.current = sec;
          soundEngine.beep(440, 0.12, 'sine', 0.14);
        }
        if (localMulti && countdownRef.current <= 0) {
          countdownRef.current = 0;
          raceElapsedRef.current = 0;
          lastBeepRef.current = -1;
          setScreen('racing');
        }
      } else if (phase === 'racing') {
        raceElapsedRef.current += dt * 1000;
        if (!isFreeRoam && raceElapsedRef.current < 1100 && lastBeepRef.current !== 0) {
          lastBeepRef.current = 0;
          soundEngine.beep(880, 0.25, 'triangle', 0.18);
        }

        if (localMulti) {
          // Fixed 60Hz local physics simulation for P1 (WASD), P2 (Arrows), and AI bots
          const FIXED_DT = 1 / 60;
          localAccumulatorRef.current = Math.min(0.1, localAccumulatorRef.current + dt);
          const p1Input = computeP1Input();
          const p2Input = computeP2Input();
          p1ThrottleAmt = p1Input.throttle;

          let p1StepRes: PhysicsStepResult | null = null;
          let p2StepRes: PhysicsStepResult | null = null;

          while (localAccumulatorRef.current >= FIXED_DT) {
            localAccumulatorRef.current -= FIXED_DT;
            for (const r of racers) {
              let inp: CarInput;
              if (r.id === LOCAL_P1_ID) {
                inp = r.finished ? computeAIInput(r, track) : p1Input;
              } else if (r.id === LOCAL_P2_ID) {
                inp = r.finished ? computeAIInput(r, track) : p2Input;
              } else {
                inp = city ? computeCityAIInput(r, city) : computeAIInput(r, track);
              }
              const stepRes = city
                ? stepCityPhysics(r, inp, city, FIXED_DT)
                : stepCarPhysics(
                    r,
                    inp,
                    track,
                    totalLapsRef.current,
                    raceElapsedRef.current,
                    FIXED_DT,
                    isFreeRoam
                  );

              if (r.id === LOCAL_P1_ID) p1StepRes = stepRes;
              if (r.id === LOCAL_P2_ID) p2StepRes = stepRes;

              if (!isFreeRoam && (r.id === LOCAL_P1_ID || r.id === LOCAL_P2_ID)) {
                if (stepRes.justCompletedLap && r.lap <= totalLapsRef.current) {
                  soundEngine.beep(740, 0.14, 'sine', 0.14);
                }
                if (stepRes.justFinished) {
                  soundEngine.beep(660, 0.14, 'triangle', 0.14);
                }
              }
            }
            resolveCarCollisions(racers);
          }

          const p1 = racersMapRef.current.get(LOCAL_P1_ID);
          const p2 = racersMapRef.current.get(LOCAL_P2_ID);
          p1LastStepRes = p1StepRes;
          p1OffRoad = Boolean(p1StepRes?.onGrass);
          p2OffRoad = Boolean(p2StepRes?.onGrass);

          spawnTireAndBoostFX(p1, p1StepRes);
          spawnTireAndBoostFX(p2, p2StepRes);
          for (const r of racers) {
            if (r.id !== LOCAL_P1_ID && r.id !== LOCAL_P2_ID) {
              spawnTireAndBoostFX(r, null);
            }
          }

          const p1SpdKmh = p1 && !p1.finished ? Math.hypot(p1.vx, p1.vy) * SPEED_TO_KMH : 0;
          const p2SpdKmh = p2 && !p2.finished ? Math.hypot(p2.vx, p2.vy) * SPEED_TO_KMH : 0;
          const activeSpdKmh = Math.max(p1SpdKmh, p2SpdKmh);
          if ((p1 && !p1.finished) || (p2 && !p2.finished)) {
            const p1Lat = p1StepRes ? Math.abs(p1StepRes.latSpeed) : 0;
            const p2Lat = p2StepRes ? Math.abs(p2StepRes.latSpeed) : 0;
            const driftAmt = p1StepRes?.drifting || p2StepRes?.drifting
              ? Math.min(1, Math.max(p1Lat, p2Lat) / 170)
              : 0;
            soundEngine.setDriveAudio({
              speedKmh: activeSpdKmh,
              throttle: Math.max(Math.abs(p1Input.throttle), Math.abs(p2Input.throttle)),
              boosting: Boolean(p1?.boosting || p2?.boosting),
              driftAmt,
              airborne: Boolean(p1StepRes?.airborne && p2StepRes?.airborne),
            });
          } else {
            soundEngine.silenceDrive();
          }

          if (p1StepRes?.justLanded || p2StepRes?.justLanded) {
            soundEngine.playLand();
            shakeImpulseRef.current = Math.min(1, shakeImpulseRef.current + 0.45);
          }

          // Finish local race once both human players cross the finish line
          if (
            !isFreeRoam &&
            p1?.finished &&
            p2?.finished &&
            localFinishTimerRef.current === null
          ) {
            for (const r of racers) {
              if (!r.finished) {
                r.finished = true;
                r.finishTime =
                  raceElapsedRef.current +
                  Math.max(800, (totalLapsRef.current + 1 - r.progress) * 14000);
              }
            }
            soundEngine.beep(660, 0.14, 'triangle', 0.14);
            window.setTimeout(() => soundEngine.beep(880, 0.25, 'triangle', 0.15), 140);
            localFinishTimerRef.current = window.setTimeout(() => {
              localFinishTimerRef.current = null;
              if (!isLocalMultiRef.current || screenRef.current !== 'racing') return;
              const finalList = Array.from(racersMapRef.current.values()).map((r) => ({ ...r }));
              setRacersUI(finalList);
              if (!raceRewardClaimedRef.current) {
                raceRewardClaimedRef.current = true;
                const sorted = [...finalList].sort((a, b) => {
                  if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
                  if (a.finished) return -1;
                  if (b.finished) return 1;
                  return b.progress - a.progress;
                });
                const p1RankIdx = sorted.findIndex((r) => r.id === LOCAL_P1_ID);
                if (p1RankIdx >= 0) {
                  const earned = getPointsForPlace(p1RankIdx);
                  setLastEarnedPlace(p1RankIdx + 1);
                  setLastEarnedPoints(earned);
                  const nextPts = pointsRef.current + earned;
                  persistProfile({
                    points: nextPts,
                    upgrades: upgradesRef.current,
                    ownedCars: ownedCarsRef.current,
                    selectedCar: selectedCarRef.current,
                  });
                  setPoints(nextPts);
                }
              }
              setScreen('results');
            }, 1100);
          }
        } else {
          const me = racersMapRef.current.get(myIdRef.current);
          if (me) {
            if (!me.finished) {
              const input = computeLocalInput();
              p1ThrottleAmt = input.throttle;
              const res = city
                ? stepCityPhysics(me, input, city, dt)
                : stepCarPhysics(
                    me,
                    input,
                    track,
                    totalLapsRef.current,
                    raceElapsedRef.current,
                    dt,
                    isFreeRoam
                  );
              p1LastStepRes = res;
              p1OffRoad = res.onGrass;
              const spd = Math.hypot(me.vx, me.vy);
              const spdKmh = spd * SPEED_TO_KMH;

              if (me.boosting && !prevBoostRef.current) {
                soundEngine.playBoostStart();
              }
              prevBoostRef.current = me.boosting;

              if (res.justLanded) {
                soundEngine.playLand();
                shakeImpulseRef.current = Math.min(1, shakeImpulseRef.current + 0.45);
              }

              // Collision / hard impact detection
              const prevSpd = prevSpeedRef.current;
              const drop = prevSpd - spd;
              prevSpeedRef.current = spd;
              if (drop > 95 && !res.justLanded) {
                const intensity = Math.min(1, drop / 280);
                soundEngine.playImpact(intensity);
                shakeImpulseRef.current = Math.min(1, shakeImpulseRef.current + intensity * 0.7);
                if (drop > 200 && skillRef.current.activeScore > 0) {
                  skillRef.current.activeScore = 0;
                  skillRef.current.multiplier = 1;
                  skillRef.current.tags.clear();
                  skillRef.current.idleTimer = 0;
                }
              }

              const driftAmt = res.drifting
                ? Math.min(1, Math.max(0.28, Math.abs(res.latSpeed) / 160))
                : 0;
              soundEngine.setDriveAudio({
                speedKmh: spdKmh,
                throttle: input.throttle,
                boosting: me.boosting,
                driftAmt,
                airborne: res.airborne,
              });

              spawnTireAndBoostFX(me, res);

              // Skill chain accumulation (Drift, Drift Zone, Airtime)
              const sk = skillRef.current;
              sk.driftZoneName = res.inDriftZone;
              let earnedStep = false;
              if (res.drifting && spd > 95) {
                const rate = res.inDriftZone ? 320 : 190;
                sk.activeScore += rate * dt;
                sk.tags.add(res.inDriftZone ? 'DRIFT ZONE' : 'DRIFT');
                earnedStep = true;
              }
              if (res.airborne && me.z > 3) {
                sk.activeScore += 270 * dt;
                sk.tags.add('AIRTIME');
                earnedStep = true;
              }
              if (earnedStep) {
                sk.idleTimer = 2.1;
                sk.multiplier =
                  sk.activeScore >= 3000
                    ? 5
                    : sk.activeScore >= 1800
                    ? 4
                    : sk.activeScore >= 900
                    ? 3
                    : sk.activeScore >= 350
                    ? 2
                    : 1;
              } else if (sk.activeScore > 0) {
                sk.idleTimer -= dt;
                if (sk.idleTimer <= 0) {
                  sk.bankedTotal += Math.round(sk.activeScore) * sk.multiplier;
                  sk.activeScore = 0;
                  sk.multiplier = 1;
                  sk.tags.clear();
                }
              }
            } else {
              soundEngine.silenceDrive();
            }
          }

          // Smoothly interpolate remote cars & spawn boost/skid particles
          for (const r of racers) {
            if (r.id !== myIdRef.current) {
              const tgt = remoteTargetsRef.current.get(r.id);
              if (tgt) {
                r.x = lerp(r.x, tgt.x + tgt.vx * 0.02, Math.min(1, dt * 16));
                r.y = lerp(r.y, tgt.y + tgt.vy * 0.02, Math.min(1, dt * 16));
                r.z = lerp(r.z, tgt.z, Math.min(1, dt * 16));
                r.angle = lerpAngle(r.angle, tgt.angle, Math.min(1, dt * 16));
                r.vx = tgt.vx;
                r.vy = tgt.vy;
                r.vz = tgt.vz;
              }
              spawnTireAndBoostFX(r, null);
            }
          }
        }
      }

      scene3D.render({
        phase,
        track,
        isCityActive: Boolean(city),
        isLocalMulti: localMulti,
        racers,
        p1Id: localMulti ? LOCAL_P1_ID : myIdRef.current,
        p2Id: LOCAL_P2_ID,
        p1OffRoad,
        p2OffRoad,
        shakeImpulse: shakeImpulseRef.current,
        onSmashProp,
        skidMarks: skids,
        particles: parts,
        cameraMode: cameraModeRef.current,
        dt,
        nowMs: now,
      });

      // Minimap(s)
      const mini = minimapRef.current;
      if (mini && (phase === 'countdown' || phase === 'racing')) {
        const mCtx = mini.getContext('2d');
        if (mCtx) {
          if (city) {
            renderCityMinimap(
              mCtx,
              mini.width,
              mini.height,
              city,
              racers,
              localMulti ? LOCAL_P1_ID : myIdRef.current
            );
          } else {
            renderMinimap(
              mCtx,
              mini.width,
              mini.height,
              track,
              racers,
              localMulti ? LOCAL_P1_ID : myIdRef.current
            );
          }
        }
      }
      const mini2 = minimap2Ref.current;
      if (localMulti && city && mini2 && (phase === 'countdown' || phase === 'racing')) {
        const m2Ctx = mini2.getContext('2d');
        if (m2Ctx) {
          renderCityMinimap(m2Ctx, mini2.width, mini2.height, city, racers, LOCAL_P2_ID);
        }
      }

      // Update HUD state at ~20Hz
      hudTimer += dt;
      if ((phase === 'countdown' || phase === 'racing') && hudTimer >= 0.05) {
        hudTimer = 0;
        const ranked = [...racers].sort((a, b) => {
          if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
          if (a.finished) return -1;
          if (b.finished) return 1;
          return b.progress - a.progress;
        });
        const p1Id = localMulti ? LOCAL_P1_ID : myIdRef.current;
        const myRank = Math.max(1, ranked.findIndex((r) => r.id === p1Id) + 1);
        const me = racersMapRef.current.get(p1Id);

        let banner = '';
        if (phase === 'countdown') {
          const sec = Math.ceil(countdownRef.current);
          if (sec >= 1 && sec <= 3) banner = String(sec);
        } else if (!isFreeRoam && raceElapsedRef.current < 1100) {
          banner = 'GO!';
        }

        const getZone = (r: RacerState | undefined) => {
          if (!r) return 'City Streets';
          if (city) {
            if (isOnCityRoad(city, r.x, r.y)) return 'City Streets';
            if (isInsideCityPark(city, r.x, r.y)) return 'Central Park';
            return 'Sidewalk';
          }
          if (track.style.theme === 'horizon') {
            return getHorizonBiomeName(r.x, r.y);
          }
          return track.name;
        };

        const rawSpd = me ? Math.hypot(me.vx, me.vy) : 0;
        const spdKmh = Math.round(rawSpd * SPEED_TO_KMH);
        const spdMph = Math.round(rawSpd * SPEED_TO_MPH);
        const reversing =
          me && p1LastStepRes ? p1LastStepRes.fwdSpeed < -8 : false;
        const { gear, rpmNorm } = computeGearAndRpm(
          spdKmh,
          p1ThrottleAmt,
          Boolean(me?.boosting),
          Boolean(p1LastStepRes?.airborne),
          reversing
        );

        setHudData({
          pos: myRank,
          total: ranked.length,
          lap: isFreeRoam
            ? 1
            : Math.min(totalLapsRef.current, Math.max(1, me?.lap || 1)),
          bestLapTime: me?.bestLapTime ?? null,
          finished: Boolean(me?.finished),
          speedMph: spdMph,
          speedKmh: spdKmh,
          gear,
          rpmNorm,
          drifting: Boolean(p1LastStepRes?.drifting),
          boosting: Boolean(me?.boosting),
          airborne: Boolean(p1LastStepRes?.airborne),
          nitro: me ? me.nitro : 100,
          elapsed: raceElapsedRef.current,
          countdownText: banner,
          cityZone: getZone(me),
          standings: ranked.slice(0, 5).map((r) => ({
            id: r.id,
            name: r.name,
            color: r.color,
          })),
        });

        const sk = skillRef.current;
        setSkillHud({
          activeScore: Math.round(sk.activeScore),
          multiplier: sk.multiplier,
          tags: Array.from(sk.tags),
          bankedTotal: sk.bankedTotal,
          driftZoneName: sk.driftZoneName,
        });

        if (localMulti) {
          const p2 = racersMapRef.current.get(LOCAL_P2_ID);
          const p2Rank = Math.max(1, ranked.findIndex((r) => r.id === LOCAL_P2_ID) + 1);
          const p2Spd = p2 ? Math.hypot(p2.vx, p2.vy) : 0;
          setHud2Data({
            pos: p2Rank,
            total: ranked.length,
            lap: isFreeRoam
              ? 1
              : Math.min(totalLapsRef.current, Math.max(1, p2?.lap || 1)),
            finished: Boolean(p2?.finished),
            speedMph: Math.round(p2Spd * SPEED_TO_MPH),
            speedKmh: Math.round(p2Spd * SPEED_TO_KMH),
            nitro: p2 ? p2.nitro : 100,
            cityZone: getZone(p2),
          });
        }
      }
      scene3D.afterDraw(tick);
    };

    requestAnimationFrame(tick);
    return () => {
      alive = false;
      ro.disconnect();
      window.removeEventListener('resize', handleResize);
      scene3D.dispose();
      scene3DRef.current = null;
    };
  }, [computeLocalInput, computeP1Input, computeP2Input, persistProfile]);

  // Actions
  const handleOpenLocalLobby = () => {
    soundEngine.init();
    setErrorMsg('');
    setIsLocalMulti(true);
    isLocalMultiRef.current = true;
    setRoomCode('');
    setMyId(LOCAL_P1_ID);
    myIdRef.current = LOCAL_P1_ID;
    setHostId(LOCAL_P1_ID);
    setP1LocalCarId(selectedCarRef.current);
    setScreen('local_lobby');
  };

  const handleStartLocalMatch = () => {
    soundEngine.init();
    if (localFinishTimerRef.current !== null) {
      clearTimeout(localFinishTimerRef.current);
      localFinishTimerRef.current = null;
    }

    const p1Clean = playerName.trim() || 'Player 1';
    const p2Clean = p2Name.trim() || 'Player 2';
    const p1Car = sanitizeCarId(p1LocalCarId);
    const p2Car = sanitizeCarId(p2CarId);

    const p1 = makeRacerObj(
      LOCAL_P1_ID,
      p1Clean,
      0,
      false,
      0,
      'medium',
      upgradesRef.current,
      p1Car
    );
    const p2 = makeRacerObj(
      LOCAL_P2_ID,
      p2Clean,
      1,
      false,
      1,
      'medium',
      DEFAULT_UPGRADES,
      p2Car
    );
    if (p2.color === p1.color) {
      p2.color = p1.color === '#38bdf8' ? '#f59e0b' : '#38bdf8';
    }

    const list: RacerState[] = [p1, p2];
    const botNames = ['Apex AI', 'DriftBot', 'Nitro AI', 'Viper AI'];
    for (let i = 0; i < localBotCount; i++) {
      const botId = `local-bot-${i}`;
      const botCar = getBotCarId(botDifficulty, i + 2);
      list.push(
        makeRacerObj(
          botId,
          botNames[i % botNames.length],
          i + 2,
          true,
          i + 2,
          botDifficulty,
          DEFAULT_UPGRADES,
          botCar
        )
      );
    }

    const isFreeRoam = mode === 'free_roam';
    const useHorizon = isFreeRoam && freeRoamWorld === 'horizon';
    if (isFreeRoam) {
      if (useHorizon) {
        const hTrack = buildTrack(HORIZON_TRACK_INDEX);
        placeRacersOnGrid(list, hTrack);
        for (const r of list) r.lap = 1;
      } else {
        placeRacersOnCity(list, getCityMap(), 0);
      }
    } else {
      placeRacersOnGrid(list, buildTrack(trackIndex));
    }

    modeRef.current = mode;
    freeRoamWorldRef.current = freeRoamWorld;
    trackIndexRef.current = useHorizon ? HORIZON_TRACK_INDEX : trackIndex;
    totalLapsRef.current = totalLaps;
    setIsLocalMulti(true);
    isLocalMultiRef.current = true;
    setMyId(LOCAL_P1_ID);
    myIdRef.current = LOCAL_P1_ID;
    setHostId(LOCAL_P1_ID);
    setCityDistrict(0);
    countdownRef.current = isFreeRoam ? 0 : 3.2;
    raceElapsedRef.current = 0;
    lastBeepRef.current = isFreeRoam ? 0 : -1;
    localAccumulatorRef.current = 0;
    raceRewardClaimedRef.current = false;
    setLastEarnedPoints(null);
    setLastEarnedPlace(null);
    setGarageOpen(false);
    skidMarksRef.current = [];
    particlesRef.current = [];
    shakeImpulseRef.current = 0;
    prevBoostRef.current = false;
    prevSpeedRef.current = 0;
    skillRef.current = {
      activeScore: 0,
      multiplier: 1,
      tags: new Set<string>(),
      idleTimer: 0,
      bankedTotal: 0,
      driftZoneName: null,
    };

    syncRacersToRefs(list);
    setScreen(isFreeRoam ? 'racing' : 'countdown');
  };

  const sendOrQueueWS = (msg: ClientMessage) => {
    if (!sendWS(msg)) {
      pendingWSMessageRef.current = msg;
      reconnectNowRef.current?.();
    }
  };

  const handleCreateRoom = (solo: boolean) => {
    soundEngine.init();
    setErrorMsg('');
    setIsLocalMulti(false);
    isLocalMultiRef.current = false;
    const cleanName = playerName.trim() || `Racer${Math.floor(10 + Math.random() * 89)}`;
    setPlayerName(cleanName);
    sendOrQueueWS({
      type: 'create_room',
      name: cleanName,
      solo,
      mode: 'race',
      freeRoamWorld: 'horizon',
      botDifficulty,
      carId: selectedCarRef.current,
      upgrades: upgradesRef.current,
      color: customPaintRef.current,
    });
  };

  const handleCreateFreeRoam = (world: FreeRoamWorld) => {
    soundEngine.init();
    setErrorMsg('');
    setIsLocalMulti(false);
    isLocalMultiRef.current = false;
    setFreeRoamWorld(world);
    freeRoamWorldRef.current = world;
    const cleanName = playerName.trim() || `Racer${Math.floor(10 + Math.random() * 89)}`;
    setPlayerName(cleanName);
    sendOrQueueWS({
      type: 'create_room',
      name: cleanName,
      solo: true,
      mode: 'free_roam',
      freeRoamWorld: world,
      trackIndex: world === 'horizon' ? HORIZON_TRACK_INDEX : trackIndex,
      carId: selectedCarRef.current,
      upgrades: upgradesRef.current,
      color: customPaintRef.current,
    });
  };

  const handleJoinRoom = () => {
    soundEngine.init();
    setErrorMsg('');
    setIsLocalMulti(false);
    isLocalMultiRef.current = false;
    const code = roomCodeInput.trim().toUpperCase();
    if (code.length < 4) {
      setErrorMsg('Enter the 5-character room code shared by the host.');
      return;
    }
    const cleanName = playerName.trim() || `Racer${Math.floor(10 + Math.random() * 89)}`;
    setPlayerName(cleanName);
    sendOrQueueWS({
      type: 'join_room',
      code,
      name: cleanName,
      carId: selectedCarRef.current,
      upgrades: upgradesRef.current,
      color: customPaintRef.current,
    });
  };

  const handleLiveColorChange = (hex: string) => {
    customPaintRef.current = hex;
    setCustomPaintColor(hex);
    const activeId = isLocalMultiRef.current ? LOCAL_P1_ID : myIdRef.current;
    const me = racersMapRef.current.get(activeId);
    if (me) {
      me.color = hex;
      setRacersUI(Array.from(racersMapRef.current.values()).map((r) => ({ ...r })));
    }
    if (roomCodeRef.current && !isLocalMultiRef.current) {
      sendWS({ type: 'set_color', color: hex });
    }
  };

  const handleBuyOrSelectCar = (carId: CarId) => {
    const spec = getCarSpec(carId);
    const activeUpgrades = upgradesRef.current;
    const upgTotal = activeUpgrades.engine + activeUpgrades.handling + activeUpgrades.nitro;
    const isOwned = ownedCarsRef.current.includes(carId);

    if (isOwned) {
      persistProfile({
        points: pointsRef.current,
        upgrades: activeUpgrades,
        ownedCars: ownedCarsRef.current,
        selectedCar: carId,
      });
      setSelectedCar(carId);
      setP1LocalCarId(carId);
      customPaintRef.current = spec.defaultColor;
      setCustomPaintColor(spec.defaultColor);
      setTransferNotice(
        upgTotal > 0 ? `Lv.${upgTotal} upgrades transferred to ${spec.name}.` : ''
      );
      const me = racersMapRef.current.get(myIdRef.current);
      if (me) {
        me.carId = carId;
        me.color = spec.defaultColor;
        me.upgrades = { ...activeUpgrades };
        setRacersUI(Array.from(racersMapRef.current.values()).map((r) => ({ ...r })));
      }
      soundEngine.init();
      soundEngine.beep(580, 0.08, 'triangle', 0.1);
      if (roomCodeRef.current && !isLocalMultiRef.current) {
        sendWS({ type: 'select_car', carId, upgrades: activeUpgrades });
      }
      return;
    }

    if (pointsRef.current < spec.price) return;
    const nextPoints = pointsRef.current - spec.price;
    const nextOwned = ownedCarsRef.current.includes(carId)
      ? ownedCarsRef.current
      : [...ownedCarsRef.current, carId];

    persistProfile({
      points: nextPoints,
      upgrades: activeUpgrades,
      ownedCars: nextOwned,
      selectedCar: carId,
    });
    setPoints(nextPoints);
    setOwnedCars(nextOwned);
    setSelectedCar(carId);
    setP1LocalCarId(carId);
    customPaintRef.current = spec.defaultColor;
    setCustomPaintColor(spec.defaultColor);
    setTransferNotice(
      upgTotal > 0
        ? `Purchased ${spec.name} · Lv.${upgTotal} upgrades transferred automatically.`
        : `Purchased and equipped ${spec.name}.`
    );

    const me = racersMapRef.current.get(myIdRef.current);
    if (me) {
      me.carId = carId;
      me.color = spec.defaultColor;
      me.upgrades = { ...activeUpgrades };
      setRacersUI(Array.from(racersMapRef.current.values()).map((r) => ({ ...r })));
    }

    soundEngine.init();
    soundEngine.beep(660, 0.1, 'triangle', 0.14);
    window.setTimeout(() => soundEngine.beep(880, 0.14, 'triangle', 0.12), 90);
    if (roomCodeRef.current && !isLocalMultiRef.current) {
      sendWS({ type: 'select_car', carId, upgrades: activeUpgrades });
    }
  };

  const handleBuyUpgrade = (key: UpgradeKey) => {
    const activeUpgrades = upgradesRef.current;
    const currentLv = activeUpgrades[key];
    const cost = getUpgradeCost(currentLv);
    if (cost === null || pointsRef.current < cost) return;

    const nextUpgrades: CarUpgrades = {
      ...activeUpgrades,
      [key]: currentLv + 1,
    };
    const nextPoints = pointsRef.current - cost;

    persistProfile({
      points: nextPoints,
      upgrades: nextUpgrades,
      ownedCars: ownedCarsRef.current,
      selectedCar: selectedCarRef.current,
    });
    setPoints(nextPoints);
    setUpgrades(nextUpgrades);

    const me = racersMapRef.current.get(myIdRef.current);
    if (me) {
      me.upgrades = { ...nextUpgrades };
      setRacersUI(Array.from(racersMapRef.current.values()).map((r) => ({ ...r })));
    }

    soundEngine.init();
    soundEngine.beep(660, 0.1, 'triangle', 0.12);

    if (roomCodeRef.current && !isLocalMultiRef.current) {
      sendWS({ type: 'update_upgrades', upgrades: nextUpgrades });
    }
  };

  const handleResetUpgrades = () => {
    const activeUpgrades = upgradesRef.current;
    const hasAny =
      activeUpgrades.engine > 0 ||
      activeUpgrades.handling > 0 ||
      activeUpgrades.nitro > 0;
    const refund = getSpentPoints(activeUpgrades);
    if (!hasAny && refund <= 0) return;

    const reset: CarUpgrades = { ...DEFAULT_UPGRADES };
    const nextPoints = pointsRef.current + refund;

    persistProfile({
      points: nextPoints,
      upgrades: reset,
      ownedCars: ownedCarsRef.current,
      selectedCar: selectedCarRef.current,
    });
    setPoints(nextPoints);
    setUpgrades(reset);
    setTransferNotice(
      refund > 0 ? `Upgrades reset · +${refund} pts refunded.` : 'Upgrades reset to Lv.0.'
    );

    const me = racersMapRef.current.get(myIdRef.current);
    if (me) {
      me.upgrades = { ...reset };
      setRacersUI(Array.from(racersMapRef.current.values()).map((r) => ({ ...r })));
    }

    soundEngine.init();
    soundEngine.beep(480, 0.08, 'triangle', 0.1);

    if (roomCodeRef.current && !isLocalMultiRef.current) {
      sendWS({ type: 'update_upgrades', upgrades: reset });
    }
  };

  const handleLeave = () => {
    pendingWSMessageRef.current = null;
    if (localFinishTimerRef.current !== null) {
      clearTimeout(localFinishTimerRef.current);
      localFinishTimerRef.current = null;
    }
    const wasLocal = isLocalMultiRef.current;
    const hadRoom = Boolean(roomCodeRef.current);
    screenRef.current = 'menu';
    roomCodeRef.current = '';
    myIdRef.current = '';
    isLocalMultiRef.current = false;
    lastSentInputRef.current = {
      throttle: 0,
      steer: 0,
      boost: false,
      handbrake: false,
      preset: handlingPresetRef.current,
    };
    soundEngine.silenceDrive();
    setQuickMenuOpen(false);

    if (!wasLocal && hadRoom) {
      sendWS({ type: 'leave_room' });
    }
    racersMapRef.current.clear();
    remoteTargetsRef.current.clear();
    setIsLocalMulti(false);
    setRacersUI([]);
    setRoomCode('');
    setMyId('');
    setHostId('');
    setErrorMsg('');
    setScreen('menu');
  };

  const handleCopy = (kind: 'code' | 'link') => {
    const text =
      kind === 'code'
        ? roomCode
        : `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopiedType(kind);
        window.setTimeout(() => setCopiedType(null), 1600);
      })
      .catch(() => {});
  };

  const toggleMute = () => {
    const nextMuted = !soundEngine.muted;
    soundEngine.setMuted(nextMuted);
    setMuted(nextMuted);
  };

  const setTouchKey = (key: keyof typeof keysRef.current, pressed: boolean) => {
    soundEngine.init();
    keysRef.current[key] = pressed;
    pushInputIfChanged();
  };

  const isHost = myId !== '' && myId === hostId;
  const rankedResults = [...racersUI].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 text-slate-50 select-none">
      {/* Loading Screen Overlay matching AAA Forza Horizon cinematic style */}
      {isLoading && (
        <div className="fixed inset-0 z-50 flex flex-col justify-between bg-slate-950 p-6 sm:p-12 text-white select-none overflow-y-auto">
          <div className="absolute inset-0 z-0 overflow-hidden">
            <img
              src="/assets/aistudio/updated-title-screen-in-release-version-v0-shj1w44altyg1_837d23c5.webp"
              alt="Forza Horizon 6 Title Screen"
              className="h-full w-full object-cover filter brightness-95 contrast-110 scale-105 animate-pulse duration-10000"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-slate-950/30 backdrop-blur-[2px]" />
          </div>

          <audio
            ref={bgMusicRef}
            src="/assets/aistudio/Forza_Horizon_6_Main_Menu_Theme_Song__Full_Version_OST__fa5f4fb3.mp3"
            loop
            preload="auto"
          />

          <div className="relative z-10 w-full max-w-7xl mx-auto flex items-center justify-between pt-2">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 font-display font-black text-slate-950 shadow-lg">
                FH
              </div>
              <div>
                <div className="text-xs font-black tracking-widest text-amber-400 uppercase">
                  Forza Horizon 6
                </div>
                <div className="text-[10px] font-semibold text-slate-400">
                  Apex Release Edition · Open World
                </div>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-white/10 bg-slate-900/80 px-4 py-2 backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-xs font-bold text-slate-200">OST Soundtrack Ready</span>
            </div>
          </div>

          <div className="relative z-10 w-full max-w-5xl mx-auto flex flex-col items-center text-center my-auto py-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs font-bold text-amber-300 uppercase tracking-widest mb-4 shadow-lg backdrop-blur">
              <span>Ultimate Racing Experience</span>
            </div>

            <h1 className="font-display text-5xl sm:text-7xl lg:text-8xl font-black tracking-tight text-white drop-shadow-[0_10px_30px_rgba(0,0,0,0.9)]">
              FORZA <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500">HORIZON 6</span>
            </h1>

            <p className="mt-4 max-w-2xl text-sm sm:text-base text-slate-300 drop-shadow">
              Burn rubber across Horizon Valley canyons, drift through bustling city streets, trigger high-speed skill combos, and race local friends in split-screen or online multiplayer.
            </p>

            <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 w-full max-w-3xl text-left">
              <div className="rounded-xl border border-white/10 bg-slate-900/80 p-3 backdrop-blur">
                <div className="text-xs font-bold text-amber-400">Skill Chains</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Drifts, Speed &amp; Multipliers</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-900/80 p-3 backdrop-blur">
                <div className="text-xs font-bold text-sky-400">Local 2-Player</div>
                <div className="text-[11px] text-slate-400 mt-0.5">WASD vs Arrow Keys</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-900/80 p-3 backdrop-blur">
                <div className="text-xs font-bold text-emerald-400">City AI &amp; Traffic</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Walking pedestrians &amp; cars</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-900/80 p-3 backdrop-blur">
                <div className="text-xs font-bold text-rose-400">Supercars &amp; Tuning</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Lamborghini, GT-R &amp; more</div>
              </div>
            </div>

            <div className="mt-10">
              <button
                type="button"
                onClick={() => {
                  setIsLoading(false);
                  soundEngine.init();
                  const audio = bgMusicRef.current;
                  if (audio) {
                    audio.volume = 0.65;
                    audio.play().catch(() => {});
                  }
                }}
                className="group relative inline-flex items-center gap-4 overflow-hidden rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 px-12 py-5 text-xl font-black tracking-widest text-slate-950 shadow-[0_0_50px_rgba(245,158,11,0.5)] transition-all hover:scale-105 hover:shadow-[0_0_70px_rgba(245,158,11,0.7)] active:scale-95"
              >
                <span className="relative z-10">PRESS START / PLAY NOW</span>
                <span className="relative z-10 text-xs font-extrabold uppercase tracking-widest bg-slate-950/25 px-2.5 py-1.5 rounded-xl">
                  Enter
                </span>
              </button>
            </div>
          </div>

          <div className="relative z-10 w-full max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 pb-2 gap-2">
            <span>Powered by Three.js &amp; WebGL 3D Physics Engine</span>
            <span>Turn up your volume for the Forza Horizon theme song OST</span>
          </div>
        </div>
      )}

      {/* Live 3D WebGL Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {/* Split-Screen Divider */}
      {isLocalMulti && (screen === 'countdown' || screen === 'racing') && (
        <>
          <div className="pointer-events-none fixed inset-y-0 left-1/2 z-[5] hidden w-1 -translate-x-1/2 border-x border-white/15 bg-slate-950 min-[760px]:block" />
          <div className="pointer-events-none fixed inset-x-0 top-1/2 z-[5] block h-1 -translate-y-1/2 border-y border-white/15 bg-slate-950 min-[760px]:hidden" />
        </>
      )}

      {/* In-Game HUD */}
      {(screen === 'countdown' || screen === 'racing') && (
        <div className="pointer-events-none fixed inset-0 z-10">
          {isLocalMulti ? (
            <>
              {/* Top-Center Split-Screen Action Bar */}
              <div className="pointer-events-auto fixed top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/92 px-2.5 py-1.5">
                {mode === 'free_roam' && (
                  <select
                    aria-label="Warp to location"
                    value={cityDistrict}
                    onChange={(e) => {
                      const nextIdx = Number(e.target.value);
                      setCityDistrict(nextIdx);
                      const p1 = racersMapRef.current.get(LOCAL_P1_ID);
                      const p2 = racersMapRef.current.get(LOCAL_P2_ID);
                      if (freeRoamWorld === 'horizon') {
                        const hTrack = buildTrack(HORIZON_TRACK_INDEX);
                        const spawn = HORIZON_BIOME_SPAWNS[nextIdx] || HORIZON_BIOME_SPAWNS[0];
                        if (p1) placeRacerOnTrackPoint(p1, hTrack, spawn.segFrac, 0);
                        if (p2) placeRacerOnTrackPoint(p2, hTrack, spawn.segFrac, 1);
                      } else {
                        const city = getCityMap();
                        if (p1) placeSingleRacerInCity(p1, city, nextIdx, 0);
                        if (p2) placeSingleRacerInCity(p2, city, nextIdx, 1);
                      }
                      e.currentTarget.blur();
                    }}
                    className="rounded-lg border border-white/10 bg-slate-800 px-2 py-1.5 text-xs font-semibold text-slate-100 outline-none focus:border-sky-400"
                  >
                    {(freeRoamWorld === 'horizon'
                      ? HORIZON_BIOME_SPAWNS
                      : getCityMap().spawns
                    ).map((sp, idx) => (
                      <option key={sp.name} value={idx}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                )}
                {screen === 'racing' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleResetCar(1)}
                      title="Recover Player 1 car (R)"
                      className="flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-sky-300 transition-colors hover:bg-slate-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>P1</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResetCar(2)}
                      title="Recover Player 2 car (Backspace)"
                      className="flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-amber-300 transition-colors hover:bg-slate-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>P2</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={cycleCameraMode}
                  title="Switch 3D camera angle (C)"
                  className="flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                >
                  <Camera className="h-3.5 w-3.5 text-sky-400" />
                  <span className="capitalize">{cameraMode}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 transition-colors hover:bg-slate-700"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleLeave}
                  className="whitespace-nowrap shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-500"
                >
                  Exit
                </button>
              </div>

              {/* Player 1 HUD (Left on desktop, Top on narrow screens) */}
              <div className="absolute top-3 left-3 min-w-[176px] rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2.5">
                <div className="text-xs font-semibold text-sky-300">
                  {playerName.trim() || 'Player 1'} · WASD
                </div>
                {mode === 'free_roam' ? (
                  <div className="mt-1 text-xs font-semibold text-slate-100">
                    {hudData.cityZone} · {getCarSpec(p1LocalCarId).name}
                  </div>
                ) : (
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <span className="font-display font-mono-tabular text-2xl font-extrabold leading-none text-sky-400">
                      {ordinal(hudData.pos)}
                      <span className="text-xs font-semibold text-slate-400">
                        /{hudData.total}
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-slate-200">
                      {hudData.finished
                        ? 'Finished'
                        : `Lap ${hudData.lap}/${totalLaps}`}
                    </span>
                    <span className="font-mono-tabular text-xs text-slate-400">
                      {formatTime(hudData.elapsed)}
                    </span>
                  </div>
                )}
              </div>

              <div className="absolute bottom-[calc(50%+12px)] left-3 md:bottom-4 md:left-4 min-w-[162px] rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2.5">
                <div className="font-mono-tabular text-2xl font-bold leading-none text-white">
                  {hudData.speedMph}{' '}
                  <span className="text-xs font-medium text-slate-400">MPH</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-sky-400 to-rose-500 transition-[width] duration-75"
                    style={{ width: `${Math.max(0, Math.min(100, hudData.nitro))}%` }}
                  />
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-400">
                  L-Shift Nitro · Space Drift · R Reset
                </div>
              </div>

              {mode === 'free_roam' && freeRoamWorld === 'city' && (
                <canvas
                  ref={minimapRef}
                  width={132}
                  height={132}
                  className="hidden md:block absolute bottom-4 right-[calc(50%+16px)] rounded-full border-2 border-white/20 bg-slate-900/90"
                />
              )}

              {/* Player 2 HUD (Right on desktop, Bottom on narrow screens) */}
              <div className="absolute top-[calc(50%+12px)] left-3 md:top-3 md:left-auto md:right-3 min-w-[176px] rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2.5 md:text-right">
                <div className="text-xs font-semibold text-amber-300">
                  {p2Name.trim() || 'Player 2'} · Arrows
                </div>
                {mode === 'free_roam' ? (
                  <div className="mt-1 text-xs font-semibold text-slate-100">
                    {hud2Data.cityZone} · {getCarSpec(p2CarId).name}
                  </div>
                ) : (
                  <div className="mt-1 flex items-baseline gap-2.5 md:justify-end">
                    <span className="font-display font-mono-tabular text-2xl font-extrabold leading-none text-amber-400">
                      {ordinal(hud2Data.pos)}
                      <span className="text-xs font-semibold text-slate-400">
                        /{hud2Data.total}
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-slate-200">
                      {hud2Data.finished
                        ? 'Finished'
                        : `Lap ${hud2Data.lap}/${totalLaps}`}
                    </span>
                  </div>
                )}
              </div>

              <div className="absolute bottom-3 right-3 md:bottom-4 md:right-4 min-w-[162px] rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2.5 text-right">
                <div className="font-mono-tabular text-2xl font-bold leading-none text-white">
                  {hud2Data.speedMph}{' '}
                  <span className="text-xs font-medium text-slate-400">MPH</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-rose-500 transition-[width] duration-75"
                    style={{ width: `${Math.max(0, Math.min(100, hud2Data.nitro))}%` }}
                  />
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-400">
                  R-Shift Nitro · / Drift · ⌫ Reset
                </div>
              </div>

              {mode === 'free_roam' && freeRoamWorld === 'city' ? (
                <canvas
                  ref={minimap2Ref}
                  width={132}
                  height={132}
                  className="hidden md:block absolute bottom-4 left-[calc(50%+16px)] rounded-full border-2 border-white/20 bg-slate-900/90"
                />
              ) : (
                <canvas
                  ref={minimapRef}
                  width={136}
                  height={136}
                  className="hidden md:block absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border-2 border-white/20 bg-slate-900/90"
                />
              )}
            </>
          ) : (
            <>
              {/* Top-Left: Circular Forza Minimap + Race / Biome Status & Standings */}
              <div className="absolute top-4 left-4 flex items-start gap-3">
                <canvas
                  ref={minimapRef}
                  width={132}
                  height={132}
                  className="hidden sm:block h-[132px] w-[132px] shrink-0 rounded-full border-2 border-white/25 bg-slate-900/92 shadow-xl"
                />
                <div className="flex flex-col gap-2.5">
                  <div className="min-w-[194px] rounded-xl border border-white/10 bg-slate-900/90 px-4 py-3">
                    {mode === 'free_roam' ? (
                      <>
                        <div className="font-display text-xl font-extrabold leading-none text-amber-400">
                          {freeRoamWorld === 'horizon' ? 'Horizon Open World' : 'City Free Roam'}
                        </div>
                        <div className="mt-1.5 text-sm font-semibold text-slate-100">
                          {hudData.cityZone}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-400">
                          {getCarSpec(selectedCar).name} ·{' '}
                          <span className="uppercase text-sky-300">{handlingPreset}</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-display font-mono-tabular text-3xl font-extrabold leading-none text-sky-400">
                          {ordinal(hudData.pos)}{' '}
                          <span className="text-base font-semibold text-slate-400">
                            / {hudData.total}
                          </span>
                        </div>
                        <div className="mt-1.5 text-sm font-semibold text-slate-100">
                          {hudData.finished
                            ? 'Finished'
                            : `Lap ${hudData.lap} of ${totalLaps}`}
                        </div>
                        <div className="font-mono-tabular mt-0.5 text-xs text-slate-400">
                          {formatTime(hudData.elapsed)}
                        </div>
                      </>
                    )}
                  </div>

                  {mode !== 'free_roam' && hudData.standings.length > 1 && (
                    <div className="min-w-[184px] rounded-xl border border-white/10 bg-slate-900/88 px-3.5 py-2">
                      <div className="flex flex-col gap-1 text-xs">
                        {hudData.standings.map((r, idx) => {
                          const isMe = r.id === myId;
                          return (
                            <div
                              key={r.id}
                              className={`flex items-center gap-2 ${
                                isMe ? 'font-bold text-sky-300' : 'text-slate-300'
                              }`}
                            >
                              <span className="font-mono-tabular w-4 text-slate-500">
                                {idx + 1}.
                              </span>
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: r.color }}
                              />
                              <span className="truncate">{r.name}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Top-Center: Live Forza Skill Score & Drift Zone Banner */}
              {(skillHud.activeScore > 0 || skillHud.driftZoneName || skillHud.bankedTotal > 0) && (
                <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
                  {skillHud.driftZoneName && (
                    <div className="rounded-lg border border-amber-400/40 bg-slate-900/92 px-3 py-1 text-[11px] font-extrabold tracking-wider text-amber-300 uppercase">
                      {skillHud.driftZoneName} · 2x Points
                    </div>
                  )}
                  {skillHud.activeScore > 0 ? (
                    <div className="rounded-xl border border-amber-400/50 bg-slate-900/95 px-4 py-2 text-center shadow-lg">
                      <div className="flex items-baseline justify-center gap-2">
                        <span className="font-display font-mono-tabular text-2xl font-black text-amber-400">
                          +{skillHud.activeScore.toLocaleString()}
                        </span>
                        {skillHud.multiplier > 1 && (
                          <span className="font-display text-sm font-black text-rose-400">
                            x{skillHud.multiplier}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-bold tracking-widest text-slate-200 uppercase">
                        {skillHud.tags.join(' · ')}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-white/10 bg-slate-900/88 px-3 py-1 text-xs font-semibold text-slate-300">
                      Skill Score{' '}
                      <span className="font-mono-tabular font-bold text-amber-300">
                        {skillHud.bankedTotal.toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Top-Right: Actions + Collapsible Paint & Grip/Drift Quick-Menu */}
              <div className="pointer-events-auto absolute top-4 right-4 flex flex-col items-end gap-2">
                <div className="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-white/10 bg-slate-900/92 px-2.5 py-2">
                  {mode === 'free_roam' ? (
                    <>
                      {!isSolo && (
                        <span className="font-mono-tabular px-1.5 text-xs font-medium text-slate-400">
                          Room {roomCode}
                        </span>
                      )}
                      <select
                        aria-label="Warp to location"
                        value={cityDistrict}
                        onChange={(e) => {
                          const nextIdx = Number(e.target.value);
                          setCityDistrict(nextIdx);
                          sendWS({
                            type: 'warp_city',
                            districtIndex: nextIdx,
                          });
                          e.currentTarget.blur();
                        }}
                        className="rounded-lg border border-white/10 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-100 outline-none focus:border-sky-400"
                      >
                        {(freeRoamWorld === 'horizon'
                          ? HORIZON_BIOME_SPAWNS
                          : getCityMap().spawns
                        ).map((sp, idx) => (
                          <option key={sp.name} value={idx}>
                            {sp.name}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <span className="font-mono-tabular px-1.5 text-xs font-medium text-slate-400">
                      {isSolo ? 'Solo' : `Room ${roomCode}`}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setQuickMenuOpen((v) => !v)}
                    title="Paint color & Grip/Drift tune"
                    className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                      quickMenuOpen
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Tune / Paint</span>
                  </button>
                  {screen === 'racing' && (
                    <button
                      type="button"
                      onClick={() => handleResetCar(1)}
                      title="Reset car to road (R)"
                      className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={cycleCameraMode}
                    title="Switch 3D camera angle (C)"
                    className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-slate-800 px-2.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    <Camera className="h-3.5 w-3.5 text-sky-400" />
                    <span className="capitalize">{cameraMode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleLeave}
                    className="whitespace-nowrap shrink-0 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500"
                  >
                    Leave
                  </button>
                </div>

                {quickMenuOpen && (
                  <div className="w-64 rounded-xl border border-white/15 bg-slate-900/95 p-3.5 shadow-2xl">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                      <span className="flex items-center gap-1.5">
                        <Palette className="h-3.5 w-3.5 text-amber-400" />
                        Live Car Paint
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuickMenuOpen(false)}
                        aria-label="Close quick tune menu"
                        className="rounded p-0.5 text-slate-400 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {Array.from(
                        new Set([getCarSpec(selectedCar).defaultColor, ...CAR_COLORS])
                      ).map((hex) => {
                        const active = customPaintColor.toLowerCase() === hex.toLowerCase();
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => handleLiveColorChange(hex)}
                            aria-label={`Paint car ${hex}`}
                            className={`h-6 w-6 rounded-full border-2 transition-transform ${
                              active
                                ? 'scale-110 border-white ring-2 ring-amber-400/70'
                                : 'border-white/25 hover:scale-105'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        );
                      })}
                    </div>

                    <div className="mt-3.5 border-t border-white/10 pt-3">
                      <div className="text-xs font-bold text-slate-200">
                        Handling Preset
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg border border-white/10 bg-slate-800/90 p-1">
                        {(['grip', 'drift'] as HandlingPreset[]).map((preset) => {
                          const active = handlingPreset === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setHandlingPreset(preset);
                                handlingPresetRef.current = preset;
                                pushInputIfChanged(true);
                              }}
                              className={`rounded-md py-1.5 text-xs font-bold uppercase transition-colors ${
                                active
                                  ? 'bg-sky-500 text-slate-950'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {preset}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom-Right: Forza Circular Speedometer (MPH), Tachometer Arc & Gear */}
              <div className="absolute bottom-4 right-4 flex flex-col items-center rounded-2xl border border-white/15 bg-slate-900/92 px-3.5 pt-2.5 pb-3 shadow-2xl">
                <div className="relative h-36 w-36 sm:h-40 sm:w-40">
                  <svg viewBox="0 0 160 160" className="h-full w-full">
                    <circle
                      cx="80"
                      cy="80"
                      r="64"
                      fill="none"
                      stroke="rgba(148, 163, 184, 0.18)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray="280 410"
                      transform="rotate(145 80 80)"
                    />
                    <circle
                      cx="80"
                      cy="80"
                      r="64"
                      fill="none"
                      stroke={
                        hudData.rpmNorm > 0.84
                          ? '#f43f5e'
                          : hudData.rpmNorm > 0.65
                          ? '#f59e0b'
                          : '#38bdf8'
                      }
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${Math.round(hudData.rpmNorm * 280)} 410`}
                      transform="rotate(145 80 80)"
                      className="transition-[stroke-dasharray,stroke] duration-75"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                    <div className="font-mono-tabular text-4xl font-black leading-none tracking-tight text-white">
                      {hudData.speedMph}
                    </div>
                    <div className="mt-0.5 text-[10px] font-bold tracking-widest text-slate-400">
                      MPH
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md border border-white/20 bg-slate-800 text-xs font-extrabold text-amber-300">
                        {hudData.gear}
                      </span>
                      {hudData.drifting && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300">
                          DRIFT
                        </span>
                      )}
                      {hudData.boosting && (
                        <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-300">
                          NITRO
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-0.5 w-full">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-sky-400 to-rose-500 transition-[width] duration-75"
                      style={{ width: `${Math.max(0, Math.min(100, hudData.nitro))}%` }}
                    />
                  </div>
                  <div className="mt-1.5 text-center text-[10px] font-medium text-slate-400">
                    Shift Nitro · Space Drift · R Reset
                  </div>
                </div>
              </div>

              {/* Mobile Touch Controls (shown only on small touch screens) */}
              <div className="pointer-events-auto fixed bottom-24 left-4 right-4 flex items-end justify-between md:hidden">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onPointerDown={() => setTouchKey('ArrowLeft', true)}
                    onPointerUp={() => setTouchKey('ArrowLeft', false)}
                    onPointerLeave={() => setTouchKey('ArrowLeft', false)}
                    className="h-12 w-12 rounded-xl border border-white/15 bg-slate-900/80 text-lg font-bold active:bg-slate-700"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => setTouchKey('ArrowRight', true)}
                    onPointerUp={() => setTouchKey('ArrowRight', false)}
                    onPointerLeave={() => setTouchKey('ArrowRight', false)}
                    className="h-12 w-12 rounded-xl border border-white/15 bg-slate-900/80 text-lg font-bold active:bg-slate-700"
                  >
                    →
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onPointerDown={() => setTouchKey('Space', true)}
                    onPointerUp={() => setTouchKey('Space', false)}
                    onPointerLeave={() => setTouchKey('Space', false)}
                    className="h-12 px-3 rounded-xl border border-amber-400/30 bg-amber-600/80 text-xs font-bold active:bg-amber-500"
                  >
                    Drift
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => setTouchKey('ShiftLeft', true)}
                    onPointerUp={() => setTouchKey('ShiftLeft', false)}
                    onPointerLeave={() => setTouchKey('ShiftLeft', false)}
                    className="h-12 px-3 rounded-xl border border-sky-400/30 bg-sky-600/80 text-xs font-bold active:bg-sky-500"
                  >
                    Nitro
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => setTouchKey('ArrowDown', true)}
                    onPointerUp={() => setTouchKey('ArrowDown', false)}
                    onPointerLeave={() => setTouchKey('ArrowDown', false)}
                    className="h-12 w-12 rounded-xl border border-white/15 bg-slate-900/80 text-lg font-bold active:bg-slate-700"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => setTouchKey('ArrowUp', true)}
                    onPointerUp={() => setTouchKey('ArrowUp', false)}
                    onPointerLeave={() => setTouchKey('ArrowUp', false)}
                    className="h-12 w-12 rounded-xl border border-white/15 bg-emerald-600/80 text-lg font-bold active:bg-emerald-500"
                  >
                    ↑
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Center Countdown / GO! */}
          {hudData.countdownText && (
            <div
              className={`font-display fixed top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 text-7xl font-extrabold tracking-tight drop-shadow-[0_8px_24px_rgba(0,0,0,0.85)] ${
                hudData.countdownText === 'GO!'
                  ? 'text-emerald-400'
                  : hudData.countdownText === '1'
                  ? 'text-amber-400'
                  : 'text-white'
              }`}
            >
              {hudData.countdownText}
            </div>
          )}
        </div>
      )}

      {/* Main Menu Overlay */}
      {screen === 'menu' && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-slate-900/95 p-8 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">
                  Need for Speed
                </h1>
                <p className="mt-1.5 text-sm text-slate-400">
                  Horizon Open World biomes, 7 circuits, local split-screen, and online multiplayer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGarageOpen(true)}
                className="flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700"
              >
                <Wrench className="h-3.5 w-3.5 text-amber-400" />
                <span>{getCarSpec(selectedCar).name}</span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-mono-tabular text-amber-400">
                  {points} pts
                </span>
              </button>
            </div>

            <div className="mt-7 space-y-5">
              <div>
                <label
                  htmlFor="racer-name"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Driver Name
                </label>
                <input
                  id="racer-name"
                  type="text"
                  maxLength={14}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full rounded-xl border border-white/10 bg-slate-800/90 px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-sky-400"
                />
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => handleCreateFreeRoam('horizon')}
                    className="whitespace-nowrap shrink-0 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
                  >
                    Horizon Open World
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCreateRoom(false)}
                    className="whitespace-nowrap shrink-0 rounded-xl bg-sky-500 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400"
                  >
                    Create Online Room
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => handleCreateRoom(true)}
                    className="whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-3.5 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-700"
                  >
                    Solo vs Bots
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenLocalLobby}
                    className="whitespace-nowrap shrink-0 rounded-xl border border-amber-400/25 bg-amber-500/15 px-3.5 py-2.5 text-sm font-semibold text-amber-300 transition-colors hover:bg-amber-500/25"
                  >
                    Local 2-Player
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCreateFreeRoam('city')}
                    className="whitespace-nowrap shrink-0 rounded-xl border border-emerald-400/25 bg-emerald-500/15 px-3.5 py-2.5 text-sm font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                  >
                    City Free Roam
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="h-px flex-1 bg-white/10" />
                <span>Or join a friend&apos;s room</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>

              <div>
                <label
                  htmlFor="room-code"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Room Code
                </label>
                <div className="flex gap-3">
                  <input
                    id="room-code"
                    type="text"
                    maxLength={6}
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleJoinRoom();
                    }}
                    placeholder="e.g. K7M9P"
                    className="font-mono-tabular flex-1 rounded-xl border border-white/10 bg-slate-800/90 px-4 py-2.5 text-base font-bold tracking-widest text-white uppercase placeholder-slate-500 outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={handleJoinRoom}
                    className="whitespace-nowrap shrink-0 rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                  >
                    Join Room
                  </button>
                </div>
              </div>

              {errorMsg && (
                <p className="text-sm font-medium text-rose-400">{errorMsg}</p>
              )}

              <div className="border-t border-white/10 pt-4 text-xs text-slate-400">
                Solo / Online: WASD or Arrows · Space Drift · Shift Nitro · R Reset
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Local 2-Player Setup Overlay */}
      {screen === 'local_lobby' && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-slate-900/95 p-7 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-2xl font-extrabold text-white">
                  Local 2-Player
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Split-screen racing or city cruising on one keyboard.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGarageOpen(true)}
                className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
              >
                <Wrench className="h-3.5 w-3.5 text-amber-400" />
                <span>P1 Garage</span>
                <span className="font-mono-tabular text-amber-400">
                  {points} pts
                </span>
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-slate-800/45 p-3.5">
                <div className="text-xs font-bold text-sky-300">
                  Player 1 · WASD
                </div>
                <input
                  type="text"
                  maxLength={14}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Player 1"
                  aria-label="Player 1 Name"
                  className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
                />
                <select
                  aria-label="Player 1 Car"
                  value={p1LocalCarId}
                  onChange={(e) => setP1LocalCarId(e.target.value as CarId)}
                  className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-100 outline-none focus:border-sky-400"
                >
                  {CAR_CATALOG.map((car) => (
                    <option key={car.id} value={car.id}>
                      {car.name} · {car.category}
                    </option>
                  ))}
                </select>
                <div className="mt-2 text-[11px] text-slate-400">
                  L-Shift Nitro · Space Drift · R Reset
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-800/45 p-3.5">
                <div className="text-xs font-bold text-amber-300">
                  Player 2 · Arrow Keys
                </div>
                <input
                  type="text"
                  maxLength={14}
                  value={p2Name}
                  onChange={(e) => setP2Name(e.target.value)}
                  placeholder="Player 2"
                  aria-label="Player 2 Name"
                  className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
                />
                <select
                  aria-label="Player 2 Car"
                  value={p2CarId}
                  onChange={(e) => setP2CarId(e.target.value as CarId)}
                  className="mt-2 w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-100 outline-none focus:border-amber-400"
                >
                  {CAR_CATALOG.map((car) => (
                    <option key={car.id} value={car.id}>
                      {car.name} · {car.category}
                    </option>
                  ))}
                </select>
                <div className="mt-2 text-[11px] text-slate-400">
                  R-Shift / Enter Nitro · / Drift · ⌫ Reset
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-slate-800/40 p-3">
                <canvas
                  ref={localTrackPreviewRef}
                  width={152}
                  height={96}
                  className="h-24 w-[152px] shrink-0 rounded-lg border border-white/10"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-white">
                    {mode === 'free_roam'
                      ? freeRoamWorld === 'horizon'
                        ? 'Horizon Valley Open World'
                        : 'Metro City Open Map'
                      : TRACK_DEFS[trackIndex]?.name}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {mode === 'free_roam'
                      ? freeRoamWorld === 'horizon'
                        ? 'Red-Rock Canyon, Jungle Ruins, Coastal Ocean, jump ramps & drift zones.'
                        : 'Infinite procedural city streets, skyscrapers, and parks for 2-player cruising.'
                      : TRACK_DEFS[trackIndex]?.subtitle}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="local-track-select"
                    className="mb-1.5 block text-xs font-semibold text-slate-300"
                  >
                    {mode === 'free_roam' ? 'Open Map' : 'Circuit'}
                  </label>
                  <select
                    id="local-track-select"
                    disabled={mode === 'free_roam'}
                    value={trackIndex}
                    onChange={(e) => setTrackIndex(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-slate-800 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-400 disabled:opacity-60"
                  >
                    {mode === 'free_roam' ? (
                      <option value={trackIndex}>
                        {freeRoamWorld === 'horizon'
                          ? 'Horizon Valley Open World'
                          : 'Metro City Open Map'}
                      </option>
                    ) : (
                      TRACK_DEFS.map((t, idx) => (
                        <option key={t.name} value={idx}>
                          {t.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="local-mode-select"
                    className="mb-1.5 block text-xs font-semibold text-slate-300"
                  >
                    Mode / Distance
                  </label>
                  <select
                    id="local-mode-select"
                    value={
                      mode === 'free_roam'
                        ? freeRoamWorld === 'horizon'
                          ? 'free_horizon'
                          : 'free_city'
                        : String(totalLaps)
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'free_horizon') {
                        setMode('free_roam');
                        setFreeRoamWorld('horizon');
                      } else if (val === 'free_city') {
                        setMode('free_roam');
                        setFreeRoamWorld('city');
                      } else {
                        setMode('race');
                        setTotalLaps(Number(val));
                      }
                    }}
                    className="w-full rounded-xl border border-white/10 bg-slate-800 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-400"
                  >
                    <option value="2">2 Laps</option>
                    <option value="3">3 Laps</option>
                    <option value="5">5 Laps</option>
                    <option value="free_horizon">Horizon Open World</option>
                    <option value="free_city">City Free Roam</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-semibold text-slate-300">AI Bots</span>
                  <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-800/80 p-1">
                    {[0, 2, 4].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setLocalBotCount(count)}
                        className={`font-mono-tabular whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                          localBotCount === count
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>

                {localBotCount > 0 && (
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-semibold text-slate-300">Difficulty</span>
                    <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-800/80 p-1">
                      {DIFFICULTY_OPTIONS.map((level) => (
                        <button
                          key={level}
                          type="button"
                          onClick={() => setBotDifficulty(level)}
                          className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                            botDifficulty === level
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {DIFFICULTY_LABELS[level]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={handleLeave}
                className="whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700"
              >
                Back to Menu
              </button>
              <button
                type="button"
                onClick={handleStartLocalMatch}
                className="whitespace-nowrap shrink-0 rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                {mode === 'free_roam' ? 'Start 2P Free Roam' : 'Start 2P Race'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lobby Overlay */}
      {screen === 'lobby' && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-slate-900/95 p-7 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <div className="text-xs font-medium text-slate-400">
                  {isSolo ? 'Practice Session' : 'Share Room Code'}
                </div>
                <div className="font-display font-mono-tabular mt-0.5 text-3xl font-extrabold tracking-widest text-sky-400">
                  {roomCode}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGarageOpen(true)}
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                >
                  <Wrench className="h-3.5 w-3.5 text-amber-400" />
                  <span>Garage</span>
                  <span className="font-mono-tabular text-amber-400">
                    {points} pts
                  </span>
                </button>
                {!isSolo && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCopy('code')}
                      className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                    >
                      {copiedType === 'code' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Code
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy('link')}
                      className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                    >
                      {copiedType === 'link' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Link Copied
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5" />
                          Invite Link
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Track, Distance & Bot Level Configuration */}
            <div className="mt-5 space-y-4">
              <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-slate-800/40 p-3">
                <canvas
                  ref={trackPreviewRef}
                  width={152}
                  height={96}
                  className="h-24 w-[152px] shrink-0 rounded-lg border border-white/10"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-white truncate">
                    {mode === 'free_roam'
                      ? freeRoamWorld === 'horizon'
                        ? 'Horizon Valley Open World'
                        : 'Metro City Open Map'
                      : TRACK_DEFS[trackIndex]?.name}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {mode === 'free_roam'
                      ? freeRoamWorld === 'horizon'
                        ? 'Red-Rock Canyon, Jungle Ruins, Coastal Ocean, jump ramps & drift zones.'
                        : 'Multi-lane avenues, skyscraper alleys, Central Park, and Drift Plaza.'
                      : TRACK_DEFS[trackIndex]?.subtitle}
                  </p>
                  {!isHost && (
                    <div className="mt-2 text-xs font-medium text-slate-300">
                      {mode === 'free_roam'
                        ? freeRoamWorld === 'horizon'
                          ? 'Horizon Open World'
                          : 'City Free Roam · Open Map'
                        : `${totalLaps} Laps`}
                    </div>
                  )}
                </div>
              </div>

              {isHost && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="track-select"
                        className="mb-1.5 block text-xs font-semibold text-slate-300"
                      >
                        {mode === 'free_roam' ? 'Open Map' : 'Circuit'}
                      </label>
                      <select
                        id="track-select"
                        disabled={mode === 'free_roam'}
                        value={trackIndex}
                        onChange={(e) =>
                          sendWS({
                            type: 'update_settings',
                            trackIndex: Number(e.target.value),
                          })
                        }
                        className="w-full rounded-xl border border-white/10 bg-slate-800 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-400 disabled:opacity-60"
                      >
                        {mode === 'free_roam' ? (
                          <option value={trackIndex}>
                            {freeRoamWorld === 'horizon'
                              ? 'Horizon Valley Open World'
                              : 'Metro City Open Map'}
                          </option>
                        ) : (
                          TRACK_DEFS.map((t, idx) => (
                            <option key={t.name} value={idx}>
                              {t.name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="laps-select"
                        className="mb-1.5 block text-xs font-semibold text-slate-300"
                      >
                        Mode / Distance
                      </label>
                      <select
                        id="laps-select"
                        value={
                          mode === 'free_roam'
                            ? freeRoamWorld === 'horizon'
                              ? 'free_horizon'
                              : 'free_city'
                            : String(totalLaps)
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'free_horizon') {
                            sendWS({
                              type: 'update_settings',
                              mode: 'free_roam',
                              freeRoamWorld: 'horizon',
                            });
                          } else if (val === 'free_city') {
                            sendWS({
                              type: 'update_settings',
                              mode: 'free_roam',
                              freeRoamWorld: 'city',
                            });
                          } else {
                            sendWS({
                              type: 'update_settings',
                              mode: 'race',
                              totalLaps: Number(val),
                            });
                          }
                        }}
                        className="w-full rounded-xl border border-white/10 bg-slate-800 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-400"
                      >
                        <option value="2">2 Laps</option>
                        <option value="3">3 Laps</option>
                        <option value="5">5 Laps</option>
                        <option value="free_horizon">Horizon Open World</option>
                        <option value="free_city">City Free Roam</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-slate-300">
                      AI Bot Difficulty
                    </span>
                    <div
                      role="group"
                      aria-label="AI Bot Difficulty"
                      className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-800/80 p-1"
                    >
                      {DIFFICULTY_OPTIONS.map((level) => {
                        const active = botDifficulty === level;
                        return (
                          <button
                            key={level}
                            type="button"
                            onClick={() =>
                              sendWS({
                                type: 'update_settings',
                                botDifficulty: level,
                              })
                            }
                            className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-sky-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {DIFFICULTY_LABELS[level]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Starting Grid List */}
            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>Starting Grid</span>
                <span className="font-mono-tabular">
                  {racersUI.length} / {MAX_RACERS} Racers
                </span>
              </div>

              <div className="max-h-56 divide-y divide-white/5 overflow-y-auto rounded-xl border border-white/10 bg-slate-800/50">
                {racersUI.map((r, idx) => {
                  const carLv =
                    (r.upgrades?.engine || 0) +
                    (r.upgrades?.handling || 0) +
                    (r.upgrades?.nitro || 0);
                  const roles: string[] = [`Grid #${idx + 1}`, getCarSpec(r.carId).name];
                  if (r.id === myId) roles.push('You');
                  if (r.id === hostId) roles.push('Host');
                  if (!r.isBot && carLv > 0) roles.push(`Lv.${carLv}`);
                  if (r.isBot) {
                    roles.push('AI');
                    if (!isHost) {
                      roles.push(DIFFICULTY_LABELS[r.botDifficulty || 'medium']);
                    }
                  }

                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between px-4 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: r.color }}
                        />
                        <span className="truncate font-semibold text-slate-100">
                          {r.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs text-slate-400">
                          {roles.join(' · ')}
                        </span>
                        {isHost && r.isBot && (
                          <>
                            <select
                              aria-label={`Difficulty for ${r.name}`}
                              value={r.botDifficulty || 'medium'}
                              onChange={(e) =>
                                sendWS({
                                  type: 'set_bot_difficulty',
                                  botId: r.id,
                                  difficulty: e.target.value as BotDifficulty,
                                })
                              }
                              className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-200 outline-none focus:border-sky-400"
                            >
                              {DIFFICULTY_OPTIONS.map((level) => (
                                <option key={level} value={level}>
                                  {DIFFICULTY_LABELS[level]}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => sendWS({ type: 'remove_bot', botId: r.id })}
                              aria-label={`Remove ${r.name}`}
                              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-700 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Lobby Footer Actions */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleLeave}
                className="whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700"
              >
                Leave Room
              </button>

              <div className="flex items-center gap-3">
                {isHost && (
                  <>
                    <button
                      type="button"
                      disabled={racersUI.length >= MAX_RACERS}
                      onClick={() => sendWS({ type: 'add_bot', difficulty: botDifficulty })}
                      className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                      Add AI Bot
                    </button>
                    <button
                      type="button"
                      onClick={() => sendWS({ type: 'start_race' })}
                      className="whitespace-nowrap shrink-0 rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                    >
                      {mode === 'free_roam' ? 'Start Free Roam' : 'Start Race'}
                    </button>
                  </>
                )}
                {!isHost && (
                  <span className="text-sm text-slate-400">
                    Waiting for host to start...
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Results Overlay */}
      {screen === 'results' && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-slate-900/95 p-8 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <Trophy className="h-7 w-7 text-amber-400" />
                <div>
                  <h2 className="font-display text-2xl font-extrabold text-white">
                    {isLocalMulti
                      ? `${rankedResults[0]?.name || 'Race'} Wins!`
                      : 'Race Results'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {TRACK_DEFS[trackIndex]?.name} · {totalLaps} Laps
                  </p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">
                  {isLocalMulti ? 'P1 Balance' : 'Your Balance'}
                </div>
                <div className="font-mono-tabular text-base font-bold text-amber-400">
                  {points} pts
                </div>
              </div>
            </div>

            {lastEarnedPoints !== null && lastEarnedPlace !== null && (
              <div className="mt-4 flex items-center justify-between border-y border-white/10 py-2.5 text-sm">
                <span className="text-slate-300">
                  {isLocalMulti ? 'Player 1 finished' : 'Finished'}{' '}
                  <strong className="text-white">{ordinal(lastEarnedPlace)}</strong>
                </span>
                <span className="font-mono-tabular font-bold text-emerald-400">
                  +{lastEarnedPoints} pts earned
                </span>
              </div>
            )}

            <div className="mt-4 max-h-64 divide-y divide-white/5 overflow-y-auto rounded-xl border border-white/10 bg-slate-800/50">
              {rankedResults.map((r, idx) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between px-4 py-3 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono-tabular w-9 font-bold ${
                        idx === 0 ? 'text-amber-400' : 'text-slate-400'
                      }`}
                    >
                      {ordinal(idx + 1)}
                    </span>
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    <span className="truncate font-semibold text-white">
                      {r.name}
                    </span>
                    {isLocalMulti ? (
                      <>
                        {r.id === LOCAL_P1_ID && (
                          <span className="text-xs text-sky-400">· P1</span>
                        )}
                        {r.id === LOCAL_P2_ID && (
                          <span className="text-xs text-amber-400">· P2</span>
                        )}
                      </>
                    ) : (
                      r.id === myId && (
                        <span className="text-xs text-sky-400">· You</span>
                      )
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono-tabular text-xs font-medium text-amber-400">
                      +{getPointsForPlace(idx)} pts
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-sky-300">
                      {r.finished ? formatTime(r.finishTime) : 'DNF'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLeave}
                  className="whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                >
                  {isLocalMulti ? 'Main Menu' : 'Leave Room'}
                </button>
                <button
                  type="button"
                  onClick={() => setGarageOpen(true)}
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-amber-300 transition-colors hover:bg-slate-700"
                >
                  <Wrench className="h-4 w-4" />
                  Garage &amp; Cars
                </button>
              </div>

              {isLocalMulti ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScreen('local_lobby')}
                    className="whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                  >
                    Setup
                  </button>
                  <button
                    type="button"
                    onClick={handleStartLocalMatch}
                    className="whitespace-nowrap shrink-0 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400"
                  >
                    Rematch
                  </button>
                </div>
              ) : isHost ? (
                <button
                  type="button"
                  onClick={() => sendWS({ type: 'back_to_lobby' })}
                  className="whitespace-nowrap shrink-0 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400"
                >
                  Back to Lobby
                </button>
              ) : (
                <span className="text-xs text-slate-400">
                  Host can start the next race
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Garage: Cars & Upgrades Modal */}
      {garageOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-slate-900 p-7 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-2xl font-extrabold text-white">
                  Car Garage
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Buy new cars and tune performance upgrades. Upgrades transfer automatically across cars.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono-tabular text-base font-bold text-amber-400">
                  {points} pts
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTransferNotice('');
                    setGarageOpen(false);
                  }}
                  aria-label="Close garage"
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Garage Section Tabs */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Garage sections"
                className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-800/80 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={garageTab === 'cars'}
                  onClick={() => setGarageTab('cars')}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                    garageTab === 'cars'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Cars ({ownedCars.length}/{CAR_CATALOG.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={garageTab === 'upgrades'}
                  onClick={() => setGarageTab('upgrades')}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                    garageTab === 'upgrades'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Upgrades (Lv.{upgrades.engine + upgrades.handling + upgrades.nitro})
                </button>
              </div>

              <span className="text-xs text-slate-400">
                Equipped · <strong className="text-slate-200">{getCarSpec(selectedCar).name}</strong>
              </span>
            </div>

            {garageTab === 'cars' ? (
              <div className="mt-4 max-h-[55vh] divide-y divide-white/10 overflow-y-auto pr-1">
                {CAR_CATALOG.map((car) => {
                  const isOwned = ownedCars.includes(car.id);
                  const isEquipped = selectedCar === car.id;
                  const canAfford = points >= car.price;
                  const statRows: { label: string; base: number; upg: number }[] = [
                    { label: 'Speed', base: car.stats.speed, upg: upgrades.engine },
                    { label: 'Accel', base: car.stats.accel, upg: upgrades.engine },
                    { label: 'Grip', base: car.stats.handling, upg: upgrades.handling },
                    { label: 'Nitro', base: car.stats.nitro, upg: upgrades.nitro },
                  ];

                  return (
                    <div
                      key={car.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-1 last:pb-1"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-4">
                        <CarPreviewCanvas carId={car.id} color={car.defaultColor} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-sm font-bold text-white">
                              {car.name}
                            </span>
                            <span className="text-xs text-slate-400">
                              {car.category} ·{' '}
                              {isEquipped
                                ? 'Equipped'
                                : isOwned
                                ? 'Owned'
                                : `${car.price} pts`}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {car.description}
                          </p>
                          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                            {statRows.map((st) => {
                              const basePct = st.base * 8.5;
                              const upgPct = Math.min(100 - basePct, st.upg * 3);
                              return (
                                <div key={st.label} className="flex items-center gap-1.5">
                                  <span className="w-9 text-[11px] text-slate-400">
                                    {st.label}
                                  </span>
                                  <div className="flex h-1.5 flex-1 overflow-hidden rounded-sm bg-slate-800">
                                    <div
                                      className="h-full bg-sky-400"
                                      style={{ width: `${basePct}%` }}
                                    />
                                    {upgPct > 0 && (
                                      <div
                                        className="h-full bg-emerald-400"
                                        style={{ width: `${upgPct}%` }}
                                      />
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isEquipped || (!isOwned && !canAfford)}
                        onClick={() => handleBuyOrSelectCar(car.id)}
                        className={`font-mono-tabular whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                          isEquipped
                            ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                            : isOwned
                            ? 'border border-white/10 bg-slate-800 text-slate-100 hover:bg-slate-700'
                            : 'bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500'
                        }`}
                      >
                        {isEquipped
                          ? 'Equipped'
                          : isOwned
                          ? 'Select'
                          : `Buy · ${car.price} pts`}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-4">
                <div className="mb-3 flex items-center gap-3.5 border-b border-white/10 pb-3.5">
                  <CarPreviewCanvas
                    carId={selectedCar}
                    color={getCarSpec(selectedCar).defaultColor}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-white">
                      {getCarSpec(selectedCar).name}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Tuning upgrades apply to this car now and transfer automatically whenever you buy or equip another car.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-white/10">
                  {UPGRADE_CATALOG.map((item) => {
                    const level = upgrades[item.key];
                    const cost = getUpgradeCost(level);
                    const canAfford = cost !== null && points >= cost;

                    return (
                      <div
                        key={item.key}
                        className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-1 last:pb-1"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2.5">
                            <span className="text-sm font-bold text-white">
                              {item.title}
                            </span>
                            <span className="font-mono-tabular text-xs text-slate-400">
                              Lv.{level}/{MAX_UPGRADE_LEVEL}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {item.effect}
                          </p>
                          <div className="mt-2.5 flex gap-1.5">
                            {Array.from({ length: MAX_UPGRADE_LEVEL }).map((_, idx) => (
                              <span
                                key={idx}
                                className={`h-1.5 flex-1 rounded-sm ${
                                  idx < level ? 'bg-sky-400' : 'bg-slate-800'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => handleBuyUpgrade(item.key)}
                          className="font-mono-tabular whitespace-nowrap shrink-0 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500"
                        >
                          {cost === null ? 'Maxed' : `Upgrade · ${cost} pts`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
              {garageTab === 'upgrades' ? (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={
                      getSpentPoints(upgrades) === 0 &&
                      upgrades.engine === 0 &&
                      upgrades.handling === 0 &&
                      upgrades.nitro === 0
                    }
                    onClick={handleResetUpgrades}
                    className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-white/10 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-700 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset &amp; Refund
                  </button>
                  {transferNotice && (
                    <span className="text-xs font-medium text-emerald-400">
                      {transferNotice}
                    </span>
                  )}
                </div>
              ) : transferNotice ? (
                <span className="text-xs font-medium text-emerald-400">
                  {transferNotice}
                </span>
              ) : (
                <span className="text-xs text-slate-400">
                  {upgrades.engine + upgrades.handling + upgrades.nitro > 0
                    ? `Your Lv.${upgrades.engine + upgrades.handling + upgrades.nitro} tuning upgrades transfer to any car you buy.`
                    : 'Earn points by finishing races to unlock faster cars.'}
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  setTransferNotice('');
                  setGarageOpen(false);
                }}
                className="whitespace-nowrap shrink-0 rounded-xl bg-emerald-500 px-5 py-2 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
