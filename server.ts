import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  buildTrack,
  computeAIInput,
  computeCityAIInput,
  DEFAULT_UPGRADES,
  getBotCarId,
  getCarSpec,
  getCityMap,
  HORIZON_BIOME_SPAWNS,
  HORIZON_TRACK_INDEX,
  makeRacerObj,
  MAX_RACERS,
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
  toCarSnapshot,
  TRACK_DEFS,
} from './src/shared/racing.ts';
import type {
  BotDifficulty,
  CarInput,
  ClientMessage,
  FreeRoamWorld,
  GamePhase,
  RacerState,
  RoomMode,
  ServerMessage,
} from './src/shared/racing.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ClientSession {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  input: CarInput;
  isAlive: boolean;
}

interface Room {
  code: string;
  hostId: string;
  isSolo: boolean;
  mode: RoomMode;
  freeRoamWorld: FreeRoamWorld;
  phase: GamePhase;
  trackIndex: number;
  totalLaps: number;
  botDifficulty: BotDifficulty;
  racers: Map<string, RacerState>;
  clients: Map<string, ClientSession>;
  countdownTimer: number;
  raceStartTime: number;
  raceElapsed: number;
  finishScheduled: boolean;
  tickCount: number;
}

const rooms = new Map<string, Room>();
const sessions = new Map<WebSocket, ClientSession>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 7).toUpperCase();
}

function generateId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Racer';
  const cleaned = raw.trim().slice(0, 14);
  return cleaned || 'Racer';
}

function sanitizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizeInput(raw: unknown): CarInput {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const t = typeof obj.throttle === 'number' ? Math.max(-1, Math.min(1, obj.throttle)) : 0;
  const s = typeof obj.steer === 'number' ? Math.max(-1, Math.min(1, obj.steer)) : 0;
  const b = Boolean(obj.boost);
  const hb = Boolean(obj.handbrake);
  const preset = obj.preset === 'drift' ? 'drift' : 'grip';
  return { throttle: t, steer: s, boost: b, handbrake: hb, preset };
}

function sanitizeDifficulty(raw: unknown, fallback: BotDifficulty = 'medium'): BotDifficulty {
  if (raw === 'easy' || raw === 'medium' || raw === 'hard') return raw;
  return fallback;
}

function sanitizeMode(raw: unknown, fallback: RoomMode = 'race'): RoomMode {
  if (raw === 'free_roam' || raw === 'race') return raw;
  return fallback;
}

function sanitizeFreeRoamWorld(raw: unknown, fallback: FreeRoamWorld = 'city'): FreeRoamWorld {
  if (raw === 'horizon' || raw === 'city') return raw;
  return fallback;
}

function sanitizeColorHex(raw: unknown): string | null {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return null;
}

function sanitizeTrackIndex(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(TRACK_DEFS.length - 1, Math.floor(raw)));
  }
  return fallback;
}

function sendMsg(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoom(room: Room, msg: ServerMessage): void {
  const payload = JSON.stringify(msg);
  for (const client of room.clients.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function getOrderedRacers(room: Room): RacerState[] {
  return Array.from(room.racers.values()).sort((a, b) => a.slot - b.slot);
}

function reassignSlots(room: Room): void {
  const ordered = getOrderedRacers(room);
  ordered.forEach((r, idx) => {
    r.slot = idx;
  });
}

function pickUnusedColor(room: Room): number {
  const used = new Set(Array.from(room.racers.values()).map((r) => r.colorIdx));
  for (let i = 0; i < MAX_RACERS; i++) {
    if (!used.has(i)) return i;
  }
  return room.racers.size % MAX_RACERS;
}

function removeClientFromRoom(session: ClientSession): void {
  if (!session.roomCode) return;
  const room = rooms.get(session.roomCode);
  session.roomCode = null;
  if (!room) return;

  room.clients.delete(session.id);
  room.racers.delete(session.id);
  reassignSlots(room);

  // If no human players remain, remove room
  if (room.clients.size === 0) {
    rooms.delete(room.code);
    return;
  }

  // Reassign host if host left
  if (room.hostId === session.id) {
    const nextHuman = room.clients.keys().next().value;
    if (nextHuman) {
      room.hostId = nextHuman;
    }
  }

  broadcastRoom(room, {
    type: 'lobby_state',
    hostId: room.hostId,
    mode: room.mode,
    freeRoamWorld: room.freeRoamWorld,
    phase: room.phase,
    trackIndex: room.trackIndex,
    totalLaps: room.totalLaps,
    botDifficulty: room.botDifficulty,
    racers: getOrderedRacers(room),
  });
}

function handleMessage(session: ClientSession, msg: ClientMessage): void {
  switch (msg.type) {
    case 'create_room': {
      removeClientFromRoom(session);
      const name = sanitizeName(msg.name);
      const solo = Boolean(msg.solo);
      const mode = sanitizeMode(msg.mode, 'race');
      const freeRoamWorld = sanitizeFreeRoamWorld(msg.freeRoamWorld, 'city');
      const trackIndex =
        mode === 'free_roam' && freeRoamWorld === 'horizon'
          ? HORIZON_TRACK_INDEX
          : sanitizeTrackIndex(msg.trackIndex, 0);
      const botDifficulty = sanitizeDifficulty(msg.botDifficulty, 'medium');
      const code = solo ? `S${generateRoomCode().slice(0, 4)}` : generateRoomCode();
      const instantFreeRoam = solo && mode === 'free_roam';

      const room: Room = {
        code,
        hostId: session.id,
        isSolo: solo,
        mode,
        freeRoamWorld,
        phase: instantFreeRoam ? 'racing' : 'lobby',
        trackIndex,
        totalLaps: 3,
        botDifficulty,
        racers: new Map(),
        clients: new Map(),
        countdownTimer: 0,
        raceStartTime: instantFreeRoam ? Date.now() : 0,
        raceElapsed: 0,
        finishScheduled: false,
        tickCount: 0,
      };

      const playerUpgrades = sanitizeUpgrades(msg.upgrades);
      const playerCarId = sanitizeCarId(msg.carId);
      const player = makeRacerObj(session.id, name, 0, false, 0, 'medium', playerUpgrades, playerCarId);
      const customColor = sanitizeColorHex(msg.color);
      if (customColor) player.color = customColor;
      room.racers.set(session.id, player);
      room.clients.set(session.id, session);
      session.roomCode = code;
      session.input = { throttle: 0, steer: 0, boost: false, handbrake: false, preset: 'grip' };

      if (solo && mode !== 'free_roam') {
        const botNames = ['Apex AI', 'DriftBot', 'Nitro AI'];
        botNames.forEach((bName, i) => {
          const botId = generateId('bot');
          room.racers.set(
            botId,
            makeRacerObj(
              botId,
              bName,
              i + 1,
              true,
              i + 1,
              botDifficulty,
              DEFAULT_UPGRADES,
              getBotCarId(botDifficulty, i + 1)
            )
          );
        });
      }

      if (instantFreeRoam) {
        if (freeRoamWorld === 'horizon') {
          const hTrack = buildTrack(HORIZON_TRACK_INDEX);
          placeRacersOnGrid(getOrderedRacers(room), hTrack);
          for (const r of room.racers.values()) {
            r.lap = 1;
          }
        } else {
          const city = getCityMap();
          placeRacersOnCity(getOrderedRacers(room), city, 0);
        }
      }

      rooms.set(code, room);

      sendMsg(session.ws, {
        type: 'room_joined',
        roomCode: code,
        playerId: session.id,
        hostId: room.hostId,
        isSolo: room.isSolo,
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        phase: room.phase,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        botDifficulty: room.botDifficulty,
        racers: getOrderedRacers(room),
        countdownTimer: room.countdownTimer,
        raceElapsed: room.raceElapsed,
      });
      break;
    }

    case 'join_room': {
      const code = sanitizeCode(msg.code);
      const room = rooms.get(code);
      if (!room || room.isSolo) {
        sendMsg(session.ws, {
          type: 'error',
          message: `Room "${code || '-----'}" was not found. Double-check the code with the host.`,
        });
        return;
      }
      if (room.racers.size >= MAX_RACERS) {
        sendMsg(session.ws, {
          type: 'error',
          message: `Room ${code} is full (maximum ${MAX_RACERS} racers).`,
        });
        return;
      }

      removeClientFromRoom(session);
      const name = sanitizeName(msg.name);
      const colorIdx = pickUnusedColor(room);
      const playerUpgrades = sanitizeUpgrades(msg.upgrades);
      const playerCarId = sanitizeCarId(msg.carId);
      const player = makeRacerObj(
        session.id,
        name,
        colorIdx,
        false,
        room.racers.size,
        'medium',
        playerUpgrades,
        playerCarId
      );
      const customColor = sanitizeColorHex(msg.color);
      if (customColor) player.color = customColor;

      if (room.phase === 'countdown' || room.phase === 'racing') {
        if (room.mode === 'free_roam') {
          if (room.freeRoamWorld === 'horizon') {
            placeRacerOnTrackPoint(
              player,
              buildTrack(HORIZON_TRACK_INDEX),
              HORIZON_BIOME_SPAWNS[0].segFrac,
              room.racers.size
            );
            player.lap = 1;
          } else {
            placeSingleRacerInCity(player, getCityMap(), 0, room.racers.size);
          }
        } else {
          const track = buildTrack(room.trackIndex);
          const startSeg = track.segments[Math.max(0, track.N - 3)];
          player.x = startSeg.x;
          player.y = startSeg.y;
          player.angle = Math.atan2(startSeg.ty, startSeg.tx);
          player.segIdx = Math.max(0, track.N - 3);
        }
      }

      room.racers.set(session.id, player);
      room.clients.set(session.id, session);
      session.roomCode = code;
      session.input = { throttle: 0, steer: 0, boost: false, handbrake: false, preset: 'grip' };

      sendMsg(session.ws, {
        type: 'room_joined',
        roomCode: code,
        playerId: session.id,
        hostId: room.hostId,
        isSolo: room.isSolo,
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        phase: room.phase,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        botDifficulty: room.botDifficulty,
        racers: getOrderedRacers(room),
        countdownTimer: room.countdownTimer,
        raceElapsed: room.raceElapsed,
      });

      broadcastRoom(room, {
        type: 'lobby_state',
        hostId: room.hostId,
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        phase: room.phase,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        botDifficulty: room.botDifficulty,
        racers: getOrderedRacers(room),
      });
      break;
    }

    case 'update_settings': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.hostId !== session.id || room.phase !== 'lobby') return;

      if (typeof msg.trackIndex === 'number' && Number.isFinite(msg.trackIndex)) {
        room.trackIndex = sanitizeTrackIndex(msg.trackIndex, room.trackIndex);
      }
      if (typeof msg.totalLaps === 'number' && Number.isFinite(msg.totalLaps)) {
        room.totalLaps = Math.max(1, Math.min(10, Math.floor(msg.totalLaps)));
      }
      if (msg.mode !== undefined) {
        room.mode = sanitizeMode(msg.mode, room.mode);
      }
      if (msg.freeRoamWorld !== undefined) {
        room.freeRoamWorld = sanitizeFreeRoamWorld(msg.freeRoamWorld, room.freeRoamWorld);
      }
      if (msg.botDifficulty !== undefined) {
        const nextDiff = sanitizeDifficulty(msg.botDifficulty, room.botDifficulty);
        room.botDifficulty = nextDiff;
        for (const r of room.racers.values()) {
          if (r.isBot) {
            r.botDifficulty = nextDiff;
            r.carId = getBotCarId(nextDiff, r.slot);
            r.color = getCarSpec(r.carId).defaultColor;
          }
        }
      }

      broadcastRoom(room, {
        type: 'lobby_state',
        hostId: room.hostId,
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        phase: room.phase,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        botDifficulty: room.botDifficulty,
        racers: getOrderedRacers(room),
      });
      break;
    }

    case 'switch_track': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.hostId !== session.id || room.mode !== 'free_roam') return;

      room.trackIndex = sanitizeTrackIndex(msg.trackIndex, room.trackIndex);
      const track = buildTrack(room.trackIndex);
      const ordered = getOrderedRacers(room);
      placeRacersOnGrid(ordered, track);

      for (const client of room.clients.values()) {
        client.input = { throttle: 0, steer: 0, boost: false, handbrake: false, preset: 'grip' };
      }

      room.phase = 'racing';
      room.countdownTimer = 0;
      room.raceStartTime = Date.now();
      room.raceElapsed = 0;
      room.finishScheduled = false;
      room.tickCount = 0;

      broadcastRoom(room, {
        type: 'race_started',
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        racers: ordered,
        countdownTimer: 0,
      });
      break;
    }

    case 'warp_city': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.mode !== 'free_roam' || room.phase !== 'racing') return;
      const racer = room.racers.get(session.id);
      if (!racer) return;

      const rawIdx =
        typeof msg.districtIndex === 'number' && Number.isFinite(msg.districtIndex)
          ? Math.floor(msg.districtIndex)
          : 0;
      if (room.freeRoamWorld === 'horizon') {
        const clampedIdx = Math.max(0, Math.min(HORIZON_BIOME_SPAWNS.length - 1, rawIdx));
        placeRacerOnTrackPoint(
          racer,
          buildTrack(HORIZON_TRACK_INDEX),
          HORIZON_BIOME_SPAWNS[clampedIdx].segFrac,
          0
        );
        racer.lap = 1;
      } else {
        const city = getCityMap();
        const clampedIdx = Math.max(0, Math.min(city.spawns.length - 1, rawIdx));
        placeSingleRacerInCity(racer, city, clampedIdx, 0);
      }
      session.input = { throttle: 0, steer: 0, boost: false, handbrake: false, preset: 'grip' };

      broadcastRoom(room, {
        type: 'world_state',
        phase: room.phase,
        countdownTimer: 0,
        raceElapsed: room.raceElapsed,
        cars: getOrderedRacers(room).map(toCarSnapshot),
      });
      break;
    }

    case 'reset_car': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.phase !== 'racing') return;
      const racer = room.racers.get(session.id);
      if (!racer || racer.finished) return;

      if (room.mode === 'free_roam') {
        if (room.freeRoamWorld === 'horizon') {
          resetCarToTrack(racer, buildTrack(HORIZON_TRACK_INDEX));
        } else {
          resetCarToNearestRoad(racer, getCityMap());
        }
      } else {
        resetCarToTrack(racer, buildTrack(room.trackIndex));
      }
      session.input = { throttle: 0, steer: 0, boost: false, handbrake: false, preset: 'grip' };

      broadcastRoom(room, {
        type: 'world_state',
        phase: room.phase,
        countdownTimer: 0,
        raceElapsed: room.raceElapsed,
        cars: getOrderedRacers(room).map(toCarSnapshot),
      });
      break;
    }

    case 'select_car': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room) return;
      if (room.phase !== 'lobby' && room.phase !== 'results' && room.mode !== 'free_roam') return;
      const racer = room.racers.get(session.id);
      if (!racer) return;
      racer.carId = sanitizeCarId(msg.carId);
      racer.color = getCarSpec(racer.carId).defaultColor;
      if (msg.upgrades !== undefined) {
        racer.upgrades = sanitizeUpgrades(msg.upgrades);
      }
      if (room.phase === 'lobby' || room.phase === 'results' || room.mode === 'free_roam') {
        broadcastRoom(room, {
          type: 'lobby_state',
          hostId: room.hostId,
          mode: room.mode,
          freeRoamWorld: room.freeRoamWorld,
          phase: room.phase,
          trackIndex: room.trackIndex,
          totalLaps: room.totalLaps,
          botDifficulty: room.botDifficulty,
          racers: getOrderedRacers(room),
        });
      }
      break;
    }

    case 'set_color': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room) return;
      const racer = room.racers.get(session.id);
      const validColor = sanitizeColorHex(msg.color);
      if (!racer || !validColor) return;
      racer.color = validColor;
      broadcastRoom(room, {
        type: 'lobby_state',
        hostId: room.hostId,
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        phase: room.phase,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        botDifficulty: room.botDifficulty,
        racers: getOrderedRacers(room),
      });
      break;
    }

    case 'update_upgrades': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room) return;
      if (room.phase !== 'lobby' && room.phase !== 'results' && room.mode !== 'free_roam') return;
      const racer = room.racers.get(session.id);
      if (!racer) return;
      racer.upgrades = sanitizeUpgrades(msg.upgrades);
      if (room.phase === 'lobby' || room.phase === 'results') {
        broadcastRoom(room, {
          type: 'lobby_state',
          hostId: room.hostId,
          mode: room.mode,
          freeRoamWorld: room.freeRoamWorld,
          phase: room.phase,
          trackIndex: room.trackIndex,
          totalLaps: room.totalLaps,
          botDifficulty: room.botDifficulty,
          racers: getOrderedRacers(room),
        });
      }
      break;
    }

    case 'add_bot': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.hostId !== session.id || room.phase !== 'lobby') return;
      if (room.racers.size >= MAX_RACERS) return;

      const diff = sanitizeDifficulty(msg.difficulty, room.botDifficulty);
      const botNames = ['Viper AI', 'TurboBot', 'DriftKing', 'Bolt AI', 'Phantom', 'Nova AI', 'Blaze'];
      const botId = generateId('bot');
      const botName = botNames[room.racers.size % botNames.length];
      const bot = makeRacerObj(
        botId,
        botName,
        pickUnusedColor(room),
        true,
        room.racers.size,
        diff,
        DEFAULT_UPGRADES,
        getBotCarId(diff, room.racers.size)
      );
      room.racers.set(botId, bot);

      broadcastRoom(room, {
        type: 'lobby_state',
        hostId: room.hostId,
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        phase: room.phase,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        botDifficulty: room.botDifficulty,
        racers: getOrderedRacers(room),
      });
      break;
    }

    case 'set_bot_difficulty': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.hostId !== session.id || room.phase !== 'lobby') return;

      const target = room.racers.get(msg.botId);
      if (target && target.isBot) {
        target.botDifficulty = sanitizeDifficulty(msg.difficulty, room.botDifficulty);
        target.carId = getBotCarId(target.botDifficulty, target.slot);
        target.color = getCarSpec(target.carId).defaultColor;
        broadcastRoom(room, {
          type: 'lobby_state',
          hostId: room.hostId,
          mode: room.mode,
          freeRoamWorld: room.freeRoamWorld,
          phase: room.phase,
          trackIndex: room.trackIndex,
          totalLaps: room.totalLaps,
          botDifficulty: room.botDifficulty,
          racers: getOrderedRacers(room),
        });
      }
      break;
    }

    case 'remove_bot': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.hostId !== session.id || room.phase !== 'lobby') return;

      const target = room.racers.get(msg.botId);
      if (target && target.isBot) {
        room.racers.delete(msg.botId);
        reassignSlots(room);
        broadcastRoom(room, {
          type: 'lobby_state',
          hostId: room.hostId,
          mode: room.mode,
          freeRoamWorld: room.freeRoamWorld,
          phase: room.phase,
          trackIndex: room.trackIndex,
          totalLaps: room.totalLaps,
          botDifficulty: room.botDifficulty,
          racers: getOrderedRacers(room),
        });
      }
      break;
    }

    case 'start_race': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.hostId !== session.id) return;

      const ordered = getOrderedRacers(room);
      const isFreeRoam = room.mode === 'free_roam';
      if (isFreeRoam) {
        if (room.freeRoamWorld === 'horizon') {
          room.trackIndex = HORIZON_TRACK_INDEX;
          placeRacersOnGrid(ordered, buildTrack(HORIZON_TRACK_INDEX));
          for (const r of ordered) {
            r.lap = 1;
          }
        } else {
          placeRacersOnCity(ordered, getCityMap(), 0);
        }
      } else {
        const track = buildTrack(room.trackIndex);
        placeRacersOnGrid(ordered, track);
      }

      for (const client of room.clients.values()) {
        client.input = { throttle: 0, steer: 0, boost: false, handbrake: false, preset: 'grip' };
      }

      room.phase = isFreeRoam ? 'racing' : 'countdown';
      room.countdownTimer = isFreeRoam ? 0 : 3.2;
      room.raceStartTime = isFreeRoam ? Date.now() : 0;
      room.raceElapsed = 0;
      room.finishScheduled = false;
      room.tickCount = 0;

      broadcastRoom(room, {
        type: 'race_started',
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        racers: ordered,
        countdownTimer: room.countdownTimer,
      });
      break;
    }

    case 'back_to_lobby': {
      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room || room.hostId !== session.id) return;

      room.phase = 'lobby';
      room.finishScheduled = false;
      room.countdownTimer = 0;
      room.raceElapsed = 0;
      for (const r of room.racers.values()) {
        r.z = 0;
        r.vx = 0;
        r.vy = 0;
        r.vz = 0;
        r.steerVisual = 0;
        r.braking = false;
        r.drifting = false;
        r.nitro = 100;
        r.boosting = false;
        r.lap = 1;
        r.nextCheckpoint = 0;
        r.progress = 0;
        r.finished = false;
        r.finishTime = null;
        r.lapStartTime = 0;
        r.bestLapTime = null;
      }
      broadcastRoom(room, {
        type: 'lobby_state',
        hostId: room.hostId,
        mode: room.mode,
        freeRoamWorld: room.freeRoamWorld,
        phase: room.phase,
        trackIndex: room.trackIndex,
        totalLaps: room.totalLaps,
        botDifficulty: room.botDifficulty,
        racers: getOrderedRacers(room),
      });
      break;
    }

    case 'leave_room': {
      removeClientFromRoom(session);
      break;
    }

    case 'input': {
      session.input = sanitizeInput(msg.input);
      break;
    }
  }
}

// Authoritative 60Hz Server Simulation Loop
const TICK_DT = 1 / 60;
setInterval(() => {
  const now = Date.now();

  for (const room of rooms.values()) {
    if (room.phase !== 'countdown' && room.phase !== 'racing') continue;

    room.tickCount++;

    if (room.phase === 'countdown') {
      room.countdownTimer -= TICK_DT;
      if (room.countdownTimer <= 0) {
        room.countdownTimer = 0;
        room.phase = 'racing';
        room.raceStartTime = now;
        room.raceElapsed = 0;
      }
      if (room.tickCount % 3 === 0) {
        broadcastRoom(room, {
          type: 'world_state',
          phase: room.phase,
          countdownTimer: room.countdownTimer,
          raceElapsed: room.raceElapsed,
          cars: Array.from(room.racers.values()).map(toCarSnapshot),
        });
      }
      continue;
    }

    // Racing phase
    room.raceElapsed = now - room.raceStartTime;
    const racers = Array.from(room.racers.values());
    const isFreeRoam = room.mode === 'free_roam';

    if (isFreeRoam) {
      if (room.freeRoamWorld === 'horizon') {
        const hTrack = buildTrack(HORIZON_TRACK_INDEX);
        for (const r of racers) {
          let input: CarInput;
          if (r.isBot) {
            input = computeAIInput(r, hTrack);
          } else {
            const client = room.clients.get(r.id);
            input = client ? client.input : { throttle: 0, steer: 0, boost: false };
          }
          stepCarPhysics(r, input, hTrack, 999, room.raceElapsed, TICK_DT, true);
        }
      } else {
        const city = getCityMap();
        for (const r of racers) {
          let input: CarInput;
          if (r.isBot) {
            input = computeCityAIInput(r, city);
          } else {
            const client = room.clients.get(r.id);
            input = client ? client.input : { throttle: 0, steer: 0, boost: false };
          }
          stepCityPhysics(r, input, city, TICK_DT);
        }
      }
    } else {
      const track = buildTrack(room.trackIndex);
      for (const r of racers) {
        let input: CarInput;
        if (r.isBot || r.finished) {
          input = computeAIInput(r, track);
        } else {
          const client = room.clients.get(r.id);
          input = client ? client.input : { throttle: 0, steer: 0, boost: false };
        }
        stepCarPhysics(r, input, track, room.totalLaps, room.raceElapsed, TICK_DT, false);
      }
    }

    resolveCarCollisions(racers);

    // Check if all human racers have finished (race mode only)
    if (!isFreeRoam && !room.finishScheduled) {
      const humans = racers.filter((r) => !r.isBot);
      if (humans.length > 0 && humans.every((h) => h.finished)) {
        room.finishScheduled = true;
        for (const r of racers) {
          if (!r.finished) {
            r.finished = true;
            r.finishTime = room.raceElapsed + Math.max(800, (room.totalLaps + 1 - r.progress) * 14000);
          }
        }
        setTimeout(() => {
          if (room.phase === 'racing') {
            room.phase = 'results';
            broadcastRoom(room, {
              type: 'world_state',
              phase: room.phase,
              countdownTimer: 0,
              raceElapsed: room.raceElapsed,
              cars: Array.from(room.racers.values()).map(toCarSnapshot),
            });
          }
        }, 1200);
      }
    }

    // Broadcast snapshots at 30Hz
    if (room.tickCount % 2 === 0) {
      broadcastRoom(room, {
        type: 'world_state',
        phase: room.phase,
        countdownTimer: 0,
        raceElapsed: room.raceElapsed,
        cars: racers.map(toCarSnapshot),
      });
    }
  }
}, 1000 / 60);

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('error', (err) => {
    console.error('WebSocket server error:', err.message);
  });

  const heartbeatInterval = setInterval(() => {
    for (const [ws, session] of sessions.entries()) {
      if (!session.isAlive) {
        ws.terminate();
        continue;
      }
      session.isAlive = false;
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, 20000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (ws) => {
    const session: ClientSession = {
      id: generateId('p'),
      ws,
      roomCode: null,
      input: { throttle: 0, steer: 0, boost: false },
      isAlive: true,
    };
    sessions.set(ws, session);

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', (raw) => {
      session.isAlive = true;
      try {
        const parsed = JSON.parse(raw.toString()) as ClientMessage;
        if (parsed && typeof parsed.type === 'string') {
          handleMessage(session, parsed);
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('error', () => {
      removeClientFromRoom(session);
      sessions.delete(ws);
    });

    ws.on('close', () => {
      removeClientFromRoom(session);
      sessions.delete(ws);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Need for Speed server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
