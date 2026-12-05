import {
  CITY_CELL_H,
  CITY_CELL_W,
  getCityCell,
  getCityHStreet,
  getCityVStreet,
  sanitizeCarId,
  TRACK_HALF_WIDTH,
} from '../shared/racing.ts';
import type {
  CarId,
  CityCell,
  CityMapData,
  RacerState,
  TrackData,
  TrackTree,
} from '../shared/racing.ts';

export interface SkidMark {
  x: number;
  y: number;
  a: number;
  life: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
}

export interface CameraState {
  x: number;
  y: number;
}

export interface RenderViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function renderRaceFrame(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  dpr: number,
  camera: CameraState,
  track: TrackData,
  racers: RacerState[],
  myId: string,
  skidMarks: SkidMark[],
  particles: Particle[],
  viewport?: RenderViewport
): void {
  const vx = viewport ? viewport.x : 0;
  const vy = viewport ? viewport.y : 0;
  const vw = viewport ? viewport.width : canvasWidth / dpr;
  const vh = viewport ? viewport.height : canvasHeight / dpr;
  const style = track.style;

  ctx.save();
  ctx.scale(dpr, dpr);
  if (viewport) {
    ctx.beginPath();
    ctx.rect(vx, vy, vw, vh);
    ctx.clip();
    ctx.translate(vx, vy);
  }

  // Biome base ground
  ctx.fillStyle = style.turfColor;
  ctx.fillRect(0, 0, vw, vh);

  ctx.translate(vw / 2 - camera.x, vh / 2 - camera.y);

  drawBiomeGroundPattern(ctx, camera, vw, vh, track);
  drawTrack(ctx, track);
  drawSkidMarks(ctx, skidMarks);
  drawParticles(ctx, particles);
  drawCars(ctx, racers, myId);
  drawBiomeProps(ctx, track);

  ctx.restore();
}

function drawBiomeGroundPattern(
  ctx: CanvasRenderingContext2D,
  camera: CameraState,
  vw: number,
  vh: number,
  track: TrackData
): void {
  const style = track.style;
  const left = camera.x - vw / 2;
  const right = camera.x + vw / 2;
  const top = camera.y - vh / 2;
  const bottom = camera.y + vh / 2;

  if (style.theme === 'coastal') {
    // Ocean wave ripples across the bay
    const waveGap = 110;
    const startY = Math.floor(top / waveGap) * waveGap;
    const startX = Math.floor(left / 220) * 220;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.12)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let y = startY; y <= bottom + waveGap; y += waveGap) {
      for (let x = startX; x <= right + 220; x += 220) {
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 55, y - 14, x + 110, y);
        ctx.quadraticCurveTo(x + 165, y + 14, x + 220, y);
      }
    }
    ctx.stroke();
    return;
  }

  if (style.theme === 'desert') {
    // Canyon contour bands
    const bandGap = 160;
    const startY = Math.floor(top / bandGap) * bandGap;
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.08)';
    ctx.lineWidth = 18;
    ctx.beginPath();
    for (let y = startY; y <= bottom + bandGap; y += bandGap) {
      ctx.moveTo(left - 60, y);
      ctx.lineTo(right + 60, y + 70);
    }
    ctx.stroke();
    return;
  }

  if (style.theme === 'snow') {
    // Diagonal wind-blown snowdrift streaks
    const driftGap = 170;
    const startY = Math.floor(top / driftGap) * driftGap;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.09)';
    ctx.lineWidth = 24;
    ctx.beginPath();
    for (let y = startY; y <= bottom + driftGap; y += driftGap) {
      ctx.moveTo(left - 80, y + 50);
      ctx.lineTo(right + 80, y - 50);
    }
    ctx.stroke();
    return;
  }

  if (style.theme === 'parkland' || style.theme === 'championship') {
    // Alternating mown turf stripes
    const stripeW = 140;
    const startX = Math.floor(left / (stripeW * 2)) * (stripeW * 2);
    ctx.fillStyle = style.theme === 'championship'
      ? 'rgba(139, 92, 246, 0.04)'
      : 'rgba(134, 239, 172, 0.035)';
    for (let x = startX; x <= right + stripeW; x += stripeW * 2) {
      ctx.fillRect(x, top - 40, stripeW, vh + 80);
    }
    return;
  }

  // Night stadium precision grid
  const gridSize = 180;
  const startX = Math.floor(left / gridSize) * gridSize;
  const startY = Math.floor(top / gridSize) * gridSize;
  ctx.strokeStyle = style.gridColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let gx = startX; gx <= right + gridSize; gx += gridSize) {
    ctx.moveTo(gx, top);
    ctx.lineTo(gx, bottom);
  }
  for (let gy = startY; gy <= bottom + gridSize; gy += gridSize) {
    ctx.moveTo(left, gy);
    ctx.lineTo(right, gy);
  }
  ctx.stroke();
}

function drawTrack(ctx: CanvasRenderingContext2D, track: TrackData): void {
  const segs = track.segments;
  const N = track.N;
  const style = track.style;

  const traceCenter = () => {
    ctx.beginPath();
    ctx.moveTo(segs[0].x, segs[0].y);
    for (let i = 1; i < N; i++) {
      ctx.lineTo(segs[i].x, segs[i].y);
    }
    ctx.closePath();
  };

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Coastal wide sandy island / boardwalk edge
  if (style.theme === 'coastal') {
    traceCenter();
    ctx.strokeStyle = '#b08446';
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 125;
    ctx.stroke();
  }

  // Snow icy drift halo
  if (style.theme === 'snow') {
    traceCenter();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 82;
    ctx.stroke();
  }

  // Night / Championship subtle barrier outer rail
  if (style.theme === 'night' || style.theme === 'championship') {
    traceCenter();
    ctx.strokeStyle = style.theme === 'night' ? 'rgba(6, 182, 212, 0.25)' : 'rgba(225, 29, 72, 0.28)';
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 58;
    ctx.stroke();
  }

  // Runoff border
  traceCenter();
  ctx.strokeStyle = style.shoulderColor;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 44;
  ctx.stroke();

  // Alternating kerbs
  traceCenter();
  ctx.strokeStyle = style.kerbA;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 20;
  ctx.stroke();

  traceCenter();
  ctx.setLineDash([28, 28]);
  ctx.strokeStyle = style.kerbB;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 20;
  ctx.stroke();
  ctx.setLineDash([]);

  // Main tarmac
  traceCenter();
  ctx.strokeStyle = style.asphaltColor;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();

  // Darker racing groove
  traceCenter();
  ctx.strokeStyle = style.grooveColor;
  ctx.lineWidth = TRACK_HALF_WIDTH * 1.4;
  ctx.stroke();

  // Center dashed line
  traceCenter();
  ctx.setLineDash([22, 26]);
  ctx.strokeStyle = style.centerLineColor;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  // Start / Finish checkered strip
  const s0 = segs[0];
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(Math.atan2(s0.ty, s0.tx));
  const rows = 2;
  const cols = 12;
  const cellW = 10;
  const cellH = (TRACK_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0f172a';
      ctx.fillRect(-cellW + r * cellW, -TRACK_HALF_WIDTH + c * cellH, cellW, cellH);
    }
  }
  ctx.restore();
}

function drawSkidMarks(ctx: CanvasRenderingContext2D, skidMarks: SkidMark[]): void {
  for (const s of skidMarks) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    ctx.fillStyle = `rgba(15, 23, 42, ${s.life * 0.45})`;
    ctx.fillRect(-10, -9, 10, 4);
    ctx.fillRect(-10, 5, 10, 4);
    ctx.restore();
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life * 2);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCarChassis(
  ctx: CanvasRenderingContext2D,
  carId: CarId,
  color: string,
  steerVisual: number,
  braking: boolean,
  boosting: boolean
): void {
  const id = sanitizeCarId(carId);

  if (id === 'formula_x') {
    // Open-wheel single-seater silhouette
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(1, 2, 24, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Suspension wishbones
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(11, -13);
    ctx.lineTo(11, 13);
    ctx.moveTo(-14, -13);
    ctx.lineTo(-14, 13);
    ctx.stroke();

    // Wide rear slicks
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-19, -16, 11, 5);
    ctx.fillRect(-19, 11, 11, 5);

    // Front turning slicks
    ctx.save();
    ctx.translate(11, -14);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2.5, 10, 5);
    ctx.restore();

    ctx.save();
    ctx.translate(11, 14);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2.5, 10, 5);
    ctx.restore();

    // Rear F1 wing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-23, -12, 5, 24);
    ctx.fillStyle = color;
    ctx.fillRect(-22, -11, 3, 22);

    // Front aero wing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(18, -13, 5, 26);
    ctx.fillStyle = color;
    ctx.fillRect(19, -12, 3, 24);

    // Tapered central monocoque + sidepods
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(21, -2.5);
    ctx.lineTo(21, 2.5);
    ctx.lineTo(7, 6);
    ctx.lineTo(-4, 9);
    ctx.lineTo(-18, 6);
    ctx.lineTo(-18, -6);
    ctx.lineTo(-4, -9);
    ctx.lineTo(7, -6);
    ctx.closePath();
    ctx.fill();

    // Open cockpit & driver helmet
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(-2, 0, 7, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(-3, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Rain light at rear diffuser
    ctx.fillStyle = braking ? '#ff1e1e' : '#991b1b';
    ctx.fillRect(-20, -1.5, 2.5, 3);
    return;
  }

  if (id === 'hyper_ev') {
    // Low wedge hypercar silhouette
    ctx.fillStyle = 'rgba(0,0,0,0.44)';
    ctx.beginPath();
    ctx.roundRect(-22, -12, 46, 26, 8);
    ctx.fill();

    // Wheels
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-16, -14, 11, 4);
    ctx.fillRect(-16, 10, 11, 4);
    ctx.save();
    ctx.translate(12, -12);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();
    ctx.save();
    ctx.translate(12, 12);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();

    // Sculpted wedge body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(22, -7);
    ctx.lineTo(24, 0);
    ctx.lineTo(22, 7);
    ctx.lineTo(10, 11.5);
    ctx.lineTo(-18, 12);
    ctx.lineTo(-22, 7);
    ctx.lineTo(-22, -7);
    ctx.lineTo(-18, -12);
    ctx.lineTo(10, -11.5);
    ctx.closePath();
    ctx.fill();

    // Teardrop glass canopy
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Aero energy spine
    ctx.fillStyle = boosting ? '#38bdf8' : 'rgba(224, 242, 254, 0.8)';
    ctx.fillRect(-18, -1.5, 11, 3);

    // Split rear carbon wing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-22, -11, 3.5, 9);
    ctx.fillRect(-22, 2, 3.5, 9);

    // Blade headlights & rear light bar
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(19, -9, 3, 4);
    ctx.fillRect(19, 5, 3, 4);
    ctx.fillStyle = braking ? '#ff1e1e' : '#be123c';
    ctx.fillRect(-22, -8, 2, 16);
    return;
  }

  if (id === 'tesla_roadster') {
    // 2029 Tesla Roadster: sharp faceted wedge, full-width front LED bar, seamless dark glass dome
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.beginPath();
    ctx.roundRect(-22, -12, 46, 26, 5);
    ctx.fill();

    // Performance wheels
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-15, -14, 10, 4);
    ctx.fillRect(-15, 10, 10, 4);
    ctx.save();
    ctx.translate(11, -12);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();
    ctx.save();
    ctx.translate(11, 12);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();

    // Dark lower aero splitter & rocker skirts
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.moveTo(22.5, -8.5);
    ctx.lineTo(22.5, 8.5);
    ctx.lineTo(13, 12.2);
    ctx.lineTo(-19, 12.2);
    ctx.lineTo(-22, 9);
    ctx.lineTo(-22, -9);
    ctx.lineTo(-19, -12.2);
    ctx.lineTo(13, -12.2);
    ctx.closePath();
    ctx.fill();

    // Faceted brushed-metallic wedge body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(21, -8.5);
    ctx.lineTo(21.5, 0);
    ctx.lineTo(21, 8.5);
    ctx.lineTo(10, 11.4);
    ctx.lineTo(-17, 11.2);
    ctx.lineTo(-20.5, 8);
    ctx.lineTo(-20.5, -8);
    ctx.lineTo(-17, -11.2);
    ctx.lineTo(10, -11.4);
    ctx.closePath();
    ctx.fill();

    // Angular chamfered side bevels / body crease shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.moveTo(18, -9);
    ctx.lineTo(-16, -11.2);
    ctx.lineTo(-15, -8.5);
    ctx.lineTo(15, -7.2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(18, 9);
    ctx.lineTo(-16, 11.2);
    ctx.lineTo(-15, 8.5);
    ctx.lineTo(15, 7.2);
    ctx.closePath();
    ctx.fill();

    // Subtle hood highlight plane
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(20, -6.5);
    ctx.lineTo(20, 6.5);
    ctx.lineTo(10, 7.2);
    ctx.lineTo(10, -7.2);
    ctx.closePath();
    ctx.fill();

    // Seamless dark smoked-glass teardrop fastback dome
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.moveTo(11, -7.2);
    ctx.quadraticCurveTo(13.5, 0, 11, 7.2);
    ctx.lineTo(-3, 7.6);
    ctx.quadraticCurveTo(-15, 6.2, -17.5, 0);
    ctx.quadraticCurveTo(-15, -6.2, -3, -7.6);
    ctx.closePath();
    ctx.fill();

    // Glass dome specular sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.ellipse(2, -1.5, 6.5, 3.2, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Signature full-width continuous front LED light bar
    ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.fillRect(19.5, -10, 3, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(20.2, -9.2, 1.8, 18.4);

    // Rear diffuser / electric boost vent & full-width red LED tail blade
    ctx.fillStyle = boosting ? '#38bdf8' : '#0f172a';
    ctx.fillRect(-21.5, -7, 2, 14);
    ctx.fillStyle = braking ? '#ff1e1e' : '#dc2626';
    ctx.fillRect(-20.8, -8.5, 1.8, 17);
    return;
  }

  if (id === 'lamborghini_sv') {
    // Aventador LP750-4 SV: Aggressive V-nose carbon splitter, hex rear grille & tall SV carbon rear wing
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.roundRect(-24, -12.5, 48, 27, 4);
    ctx.fill();

    // Wide Pirelli P Zero tires
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-16, -15, 11, 4.5);
    ctx.fillRect(-16, 10.5, 11, 4.5);
    ctx.save();
    ctx.translate(12, -12.5);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();
    ctx.save();
    ctx.translate(12, 12.5);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();

    // Carbon aero splitter & side skirts
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(23.5, -6.5);
    ctx.lineTo(24.5, 0);
    ctx.lineTo(23.5, 6.5);
    ctx.lineTo(14, 12.4);
    ctx.lineTo(-20, 12.4);
    ctx.lineTo(-22, 9.5);
    ctx.lineTo(-22, -9.5);
    ctx.lineTo(-20, -12.4);
    ctx.lineTo(14, -12.4);
    ctx.closePath();
    ctx.fill();

    // Sharp wedge body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(22.5, -6.5);
    ctx.lineTo(23.5, 0);
    ctx.lineTo(22.5, 6.5);
    ctx.lineTo(11, 11.6);
    ctx.lineTo(-19, 11.5);
    ctx.lineTo(-21, 8.2);
    ctx.lineTo(-21, -8.2);
    ctx.lineTo(-19, -11.5);
    ctx.lineTo(11, -11.6);
    ctx.closePath();
    ctx.fill();

    // Side air intakes (SV scoops)
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.moveTo(-2, -11.4);
    ctx.lineTo(-10, -11.4);
    ctx.lineTo(-8.5, -8.2);
    ctx.lineTo(-2, -9);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2, 11.4);
    ctx.lineTo(-10, 11.4);
    ctx.lineTo(-8.5, 8.2);
    ctx.lineTo(-2, 9);
    ctx.closePath();
    ctx.fill();

    // Sloped glass cockpit + V12 rear engine louvers
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.moveTo(11, -6.8);
    ctx.lineTo(-3, -7.2);
    ctx.lineTo(-15, -5.2);
    ctx.lineTo(-15, 5.2);
    ctx.lineTo(-3, 7.2);
    ctx.lineTo(11, 6.8);
    ctx.closePath();
    ctx.fill();

    // SV high carbon rear wing
    ctx.fillStyle = '#111827';
    ctx.fillRect(-23.2, -12, 3.6, 24);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-23.2, -12, 1.2, 24);

    // Y-signature headlights & crimson taillights
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(19, -9.2, 3.4, 3.2);
    ctx.fillRect(19, 6, 3.4, 3.2);
    ctx.fillStyle = braking ? '#ff1e1e' : '#b91c1c';
    ctx.fillRect(-21, -9.5, 2.4, 5.5);
    ctx.fillRect(-21, 4, 2.4, 5.5);
    if (boosting) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-23.8, -2.5, 2.5, 5);
    }
    return;
  }

  if (id === 'nissan_nismo_rc') {
    // Nissan Leaf Nismo RC Concept: Carbon GT prototype, massive rear wing & red Nismo accents
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.beginPath();
    ctx.roundRect(-23, -12, 46, 26, 4);
    ctx.fill();

    // Racing slicks
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-15, -14.5, 10, 4.5);
    ctx.fillRect(-15, 10, 10, 4.5);
    ctx.save();
    ctx.translate(11, -12.5);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();
    ctx.save();
    ctx.translate(11, 12.5);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();

    // Carbon aero chassis with red Nismo edge
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(22, -8.5);
    ctx.lineTo(23, 0);
    ctx.lineTo(22, 8.5);
    ctx.lineTo(12, 11.8);
    ctx.lineTo(-19, 11.8);
    ctx.lineTo(-21.5, 8.5);
    ctx.lineTo(-21.5, -8.5);
    ctx.lineTo(-19, -11.8);
    ctx.lineTo(12, -11.8);
    ctx.closePath();
    ctx.fill();

    // Red Nismo perimeter pinstripe
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-18, -11.2);
    ctx.lineTo(14, -11.2);
    ctx.moveTo(-18, 11.2);
    ctx.lineTo(14, 11.2);
    ctx.stroke();

    // Carbon cockpit dome & roof
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-8, -7.5, 18, 15, 4);
    ctx.fill();

    // High downforce GT rear wing on dual swan-neck mounts
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-22.5, -13, 4, 26);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-22.5, -13, 4, 2);
    ctx.fillRect(-22.5, 11, 4, 2);

    // Angular V-motion headlights
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(18.5, -8.5, 3, 3);
    ctx.fillRect(18.5, 5.5, 3, 3);

    // Rear diffuser brake LED
    ctx.fillStyle = braking ? '#ff1e1e' : '#991b1b';
    ctx.fillRect(-21, -7, 2, 14);
    if (boosting) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-23, -2, 3, 4);
    }
    return;
  }

  if (id === 'mercedes_eqe') {
    // Mercedes-Benz EQE: Smooth one-bow aerodynamic fastback silhouette
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.roundRect(-22, -11.5, 45, 25, 6);
    ctx.fill();

    // Aero wheels
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-15, -14, 10, 4);
    ctx.fillRect(-15, 10, 10, 4);
    ctx.save();
    ctx.translate(11, -12);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();
    ctx.save();
    ctx.translate(11, 12);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();

    // Streamlined one-bow body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-21, -11, 43, 22, 7);
    ctx.fill();

    // Gloss black panoramic roof & windshield
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-10, -7.5, 21, 15, 5);
    ctx.fill();

    // Front black panel star grille + digital headlights
    ctx.fillStyle = '#09090b';
    ctx.fillRect(18, -8, 3, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(18.5, -8.5, 2.5, 3.5);
    ctx.fillRect(18.5, 5, 2.5, 3.5);

    // Full-width 3D helix taillight light bar
    ctx.fillStyle = braking ? '#ff1e1e' : '#dc2626';
    ctx.fillRect(-20.5, -8.5, 2, 17);
    if (boosting) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-22, -2, 2.5, 4);
    }
    return;
  }

  if (id === 'muscle_v8') {
    // Widebody muscle coupe with twin stripes & supercharger
    ctx.fillStyle = 'rgba(0,0,0,0.44)';
    ctx.beginPath();
    ctx.roundRect(-22, -12, 46, 26, 4);
    ctx.fill();

    // Wide rear tires & front tires
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-16, -15, 11, 5);
    ctx.fillRect(-16, 10, 11, 5);
    ctx.save();
    ctx.translate(12, -13);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();
    ctx.save();
    ctx.translate(12, 13);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2, 10, 4);
    ctx.restore();

    // Muscular squared body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-21, -12, 43, 24, 4);
    ctx.fill();

    // Twin racing stripes
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-21, -5, 43, 3);
    ctx.fillRect(-21, 2, 43, 3);

    // Exposed hood blower scoop
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(8, -3.5, 8, 7);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(14, -2.5, 2.5, 5);

    // Cabin
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-10, -8.5, 16, 17, 3);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(-8, -6.5, 9, 13);

    // Ducktail spoiler
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-22, -11, 3, 22);

    // Headlights & wide tail lamps
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(19, -10, 3, 4);
    ctx.fillRect(19, 6, 3, 4);
    ctx.fillStyle = braking ? '#ff1e1e' : '#7f1d1d';
    ctx.fillRect(-21, -10, 3, 6);
    ctx.fillRect(-21, 4, 3, 6);
    return;
  }

  if (id === 'rally_rs') {
    // Compact AWD Rally Hatch with light pod & rear rally wing
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.roundRect(-19, -11.5, 41, 25, 5);
    ctx.fill();

    // Chunky rally tires
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-15, -14.5, 10, 4.5);
    ctx.fillRect(-15, 10, 10, 4.5);
    ctx.save();
    ctx.translate(10, -12.5);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2.2, 10, 4.4);
    ctx.restore();
    ctx.save();
    ctx.translate(10, 12.5);
    ctx.rotate(steerVisual);
    ctx.fillRect(-5, -2.2, 10, 4.4);
    ctx.restore();

    // Compact rally body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-19, -11.5, 38, 23, 5);
    ctx.fill();

    // Side livery flash
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(-14, -11, 18, 2.5);
    ctx.fillRect(-14, 8.5, 18, 2.5);

    // Cabin & roof scoop
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-10, -8.5, 19, 17, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(-8, -6.5, 11, 13);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-1, -2.5, 5, 5);

    // Wide rear rally wing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-20, -11.5, 4, 23);

    // Quad rally fog-light pod on hood + headlights
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(16, -9, 3, 4);
    ctx.fillRect(16, 5, 3, 4);
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(14, -4, 3, 2.5);
    ctx.fillRect(14, 1.5, 3, 2.5);

    // Brake lights
    ctx.fillStyle = braking ? '#ff1e1e' : '#7f1d1d';
    ctx.fillRect(-19, -9, 3, 5);
    ctx.fillRect(-19, 4, 3, 5);
    return;
  }

  // Default: 'street_gt' coupe
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.roundRect(-21, -11, 44, 24, 6);
  ctx.fill();

  // Rear wheels
  ctx.fillStyle = '#09090b';
  ctx.fillRect(-15, -14, 10, 4);
  ctx.fillRect(-15, 10, 10, 4);

  // Front turning wheels
  ctx.save();
  ctx.translate(11, -12);
  ctx.rotate(steerVisual);
  ctx.fillRect(-5, -2, 10, 4);
  ctx.restore();

  ctx.save();
  ctx.translate(11, 12);
  ctx.rotate(steerVisual);
  ctx.fillRect(-5, -2, 10, 4);
  ctx.restore();

  // Chassis
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-20, -11, 40, 22, 6);
  ctx.fill();

  // Center racing stripe
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillRect(-20, -2, 40, 4);

  // Cockpit windshield & roof
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-7, -8, 18, 16, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-5, -6, 9, 12);

  // Headlights
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(17, -9, 3, 4);
  ctx.fillRect(17, 5, 3, 4);

  // Brake lights
  ctx.fillStyle = braking ? '#ff1e1e' : '#7f1d1d';
  ctx.fillRect(-20, -9, 3, 5);
  ctx.fillRect(-20, 4, 3, 5);
}

function drawCars(ctx: CanvasRenderingContext2D, racers: RacerState[], myId: string): void {
  for (const p of racers) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    drawCarChassis(ctx, p.carId, p.color, p.steerVisual, p.braking, p.boosting);
    ctx.restore();

    // Driver name label
    ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillText(p.name, p.x + 1, p.y - 24);
    ctx.fillStyle = p.id === myId ? '#38bdf8' : '#f8fafc';
    ctx.fillText(p.name, p.x, p.y - 25);
  }
}

export function renderCarPreview(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  carId: CarId,
  color: string
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  // Subtle asphalt lane lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(8, height / 2);
  ctx.lineTo(width - 8, height / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  const scale = Math.min(width / 64, height / 44);
  ctx.scale(scale, scale);
  drawCarChassis(ctx, carId, color, 0.15, false, false);
  ctx.restore();
}

function drawBiomeProps(ctx: CanvasRenderingContext2D, track: TrackData): void {
  const theme = track.style.theme;
  for (const obs of track.obstacles) {
    if (obs.kind !== 'temple') continue;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(obs.x - obs.halfW + 8, obs.y - obs.halfH + 10, obs.halfW * 2, obs.halfH * 2);
    ctx.fillStyle = '#78716c';
    ctx.fillRect(obs.x - obs.halfW, obs.y - obs.halfH, obs.halfW * 2, obs.halfH * 2);
    ctx.fillStyle = '#57534e';
    ctx.fillRect(obs.x - obs.halfW * 0.72, obs.y - obs.halfH * 0.72, obs.halfW * 1.44, obs.halfH * 1.44);
    ctx.fillStyle = '#3f6212';
    ctx.fillRect(obs.x - obs.halfW * 0.45, obs.y - obs.halfH * 0.45, obs.halfW * 0.9, obs.halfH * 0.9);
  }
  for (const t of track.trees) {
    if (theme === 'horizon') {
      if (t.y > 1220) {
        drawCoastalProp(ctx, t);
      } else if (t.x > 1520) {
        drawParklandProp(ctx, t);
      } else {
        drawDesertProp(ctx, t);
      }
    } else if (theme === 'desert') {
      drawDesertProp(ctx, t);
    } else if (theme === 'snow') {
      drawSnowProp(ctx, t);
    } else if (theme === 'coastal') {
      drawCoastalProp(ctx, t);
    } else if (theme === 'night') {
      drawNightProp(ctx, t);
    } else if (theme === 'championship') {
      drawChampionshipProp(ctx, t);
    } else {
      drawParklandProp(ctx, t);
    }
  }
}

function drawParklandProp(ctx: CanvasRenderingContext2D, t: TrackTree): void {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.arc(t.x + 5, t.y + 6, t.r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = t.shade;
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
  ctx.beginPath();
  ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawDesertProp(ctx: CanvasRenderingContext2D, t: TrackTree): void {
  if (t.kind === 'primary') {
    // Top-down cactus with arms
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(t.x + 4, t.y + 5, t.r * 0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4d7c0f';
    ctx.beginPath();
    ctx.roundRect(t.x - t.r * 0.65, t.y - 4, t.r * 1.3, 8, 4);
    ctx.fill();
    ctx.fillStyle = '#65a30d';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.38, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sandstone boulder
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(t.x + 4, t.y + 5, t.r * 0.9, t.r * 0.68, 0.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#9a3412';
    ctx.beginPath();
    ctx.ellipse(t.x, t.y, t.r * 0.85, t.r * 0.64, 0.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#c2410c';
    ctx.beginPath();
    ctx.ellipse(t.x - 3, t.y - 3, t.r * 0.48, t.r * 0.35, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSnowProp(ctx: CanvasRenderingContext2D, t: TrackTree): void {
  if (t.kind === 'primary') {
    // Frosted evergreen pine (star/layered triangle top-down)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
    ctx.beginPath();
    ctx.arc(t.x + 4, t.y + 5, t.r * 0.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e3a5f';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.88, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(t.x - 2, t.y - 2, t.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Snowbank / glacier rock
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.ellipse(t.x, t.y, t.r * 0.9, t.r * 0.65, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.ellipse(t.x - 2, t.y - 2, t.r * 0.6, t.r * 0.4, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCoastalProp(ctx: CanvasRenderingContext2D, t: TrackTree): void {
  if (t.kind === 'primary') {
    // Buoy / small sea rock in the bay
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#15803d';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(
        t.x + Math.cos(a) * t.r * 0.45,
        t.y + Math.sin(a) * t.r * 0.45,
        t.r * 0.45,
        t.r * 0.18,
        a,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Bright ocean coral / sandbar buoy
    ctx.fillStyle = 'rgba(224, 242, 254, 0.14)';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawNightProp(ctx: CanvasRenderingContext2D, t: TrackTree): void {
  if (t.kind === 'primary') {
    // Stadium floodlight tower with soft light halo
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.fillRect(t.x - 8, t.y - 8, 16, 16);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(t.x - 5, t.y - 5, 10, 4);
    ctx.fillRect(t.x - 5, t.y + 1, 10, 4);
  } else {
    // Tire / tech barrier cluster
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawChampionshipProp(ctx: CanvasRenderingContext2D, t: TrackTree): void {
  if (t.kind === 'primary') {
    // Grandstand seating block
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(t.x - t.r + 3, t.y - t.r * 0.45 + 4, t.r * 2, t.r * 0.9);
    ctx.fillStyle = '#312e81';
    ctx.fillRect(t.x - t.r, t.y - t.r * 0.45, t.r * 2, t.r * 0.9);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(t.x - t.r, t.y - t.r * 0.45, t.r * 2, 4);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(t.x - t.r, t.y + t.r * 0.45 - 4, t.r * 2, 4);
  } else {
    // Illuminated GP pylon
    ctx.fillStyle = 'rgba(225, 29, 72, 0.14)';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function renderMinimap(
  miniCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  track: TrackData,
  racers: RacerState[],
  myId: string
): void {
  miniCtx.clearRect(0, 0, width, height);

  if (track.style.theme === 'horizon') {
    // 3-biome Horizon backdrop inside minimap
    miniCtx.fillStyle = '#5c2d16';
    miniCtx.fillRect(0, 0, width * 0.5, height * 0.68);
    miniCtx.fillStyle = '#154726';
    miniCtx.fillRect(width * 0.5, 0, width * 0.5, height * 0.68);
    miniCtx.fillStyle = '#0c4a6e';
    miniCtx.fillRect(0, height * 0.68, width, height * 0.32);
  }

  const b = track.bounds;
  const spanX = b.maxX - b.minX;
  const spanY = b.maxY - b.minY;
  const scale = Math.min((width - 26) / spanX, (height - 26) / spanY);
  const ox = (width - spanX * scale) / 2 - b.minX * scale;
  const oy = (height - spanY * scale) / 2 - b.minY * scale;

  const segs = track.segments;
  miniCtx.beginPath();
  miniCtx.moveTo(segs[0].x * scale + ox, segs[0].y * scale + oy);
  for (let i = 1; i < segs.length; i++) {
    miniCtx.lineTo(segs[i].x * scale + ox, segs[i].y * scale + oy);
  }
  miniCtx.closePath();
  miniCtx.strokeStyle =
    track.style.theme === 'horizon' ? 'rgba(226, 232, 240, 0.72)' : 'rgba(148, 163, 184, 0.65)';
  miniCtx.lineWidth = 5.5;
  miniCtx.stroke();

  // Ramp markers
  if (track.ramps && track.ramps.length > 0) {
    miniCtx.fillStyle = '#facc15';
    for (const ramp of track.ramps) {
      const rx = ramp.x * scale + ox;
      const ry = ramp.y * scale + oy;
      miniCtx.fillRect(rx - 2, ry - 2, 4, 4);
    }
  }

  for (const p of racers) {
    const px = p.x * scale + ox;
    const py = p.y * scale + oy;
    if (p.id === myId) {
      miniCtx.save();
      miniCtx.translate(px, py);
      miniCtx.rotate(p.angle);
      miniCtx.fillStyle = p.color;
      miniCtx.strokeStyle = '#ffffff';
      miniCtx.lineWidth = 1.6;
      miniCtx.beginPath();
      miniCtx.moveTo(7, 0);
      miniCtx.lineTo(-5, -4.5);
      miniCtx.lineTo(-3, 0);
      miniCtx.lineTo(-5, 4.5);
      miniCtx.closePath();
      miniCtx.fill();
      miniCtx.stroke();
      miniCtx.restore();
    } else {
      miniCtx.fillStyle = p.color;
      miniCtx.beginPath();
      miniCtx.arc(px, py, 3, 0, Math.PI * 2);
      miniCtx.fill();
    }
  }
}

export function renderTrackPreview(
  previewCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  track: TrackData
): void {
  const style = track.style;
  if (style.theme === 'horizon') {
    previewCtx.fillStyle = '#8b4120';
    previewCtx.fillRect(0, 0, width * 0.5, height * 0.66);
    previewCtx.fillStyle = '#1b542b';
    previewCtx.fillRect(width * 0.5, 0, width * 0.5, height * 0.66);
    previewCtx.fillStyle = '#0e5a82';
    previewCtx.fillRect(0, height * 0.66, width, height * 0.34);
  } else {
    previewCtx.fillStyle = style.turfColor;
    previewCtx.fillRect(0, 0, width, height);
  }

  const b = track.bounds;
  const spanX = b.maxX - b.minX;
  const spanY = b.maxY - b.minY;
  const scale = Math.min((width - 28) / spanX, (height - 24) / spanY);
  const ox = (width - spanX * scale) / 2 - b.minX * scale;
  const oy = (height - spanY * scale) / 2 - b.minY * scale;

  const segs = track.segments;
  const trace = () => {
    previewCtx.beginPath();
    previewCtx.moveTo(segs[0].x * scale + ox, segs[0].y * scale + oy);
    for (let i = 1; i < segs.length; i++) {
      previewCtx.lineTo(segs[i].x * scale + ox, segs[i].y * scale + oy);
    }
    previewCtx.closePath();
  };

  previewCtx.lineJoin = 'round';
  previewCtx.lineCap = 'round';

  // Shoulder / kerb accent
  trace();
  previewCtx.strokeStyle = style.kerbA;
  previewCtx.lineWidth = 11;
  previewCtx.stroke();

  // Tarmac
  trace();
  previewCtx.strokeStyle = style.asphaltColor;
  previewCtx.lineWidth = 8;
  previewCtx.stroke();

  // Center line
  trace();
  previewCtx.strokeStyle = style.centerLineColor;
  previewCtx.lineWidth = 1.5;
  previewCtx.stroke();

  // Ramp markers
  if (track.ramps && track.ramps.length > 0) {
    previewCtx.fillStyle = '#facc15';
    for (const ramp of track.ramps) {
      previewCtx.fillRect(ramp.x * scale + ox - 2, ramp.y * scale + oy - 2, 4, 4);
    }
  }

  // Start marker
  const s0 = segs[0];
  previewCtx.fillStyle = '#ffffff';
  previewCtx.beginPath();
  previewCtx.arc(s0.x * scale + ox, s0.y * scale + oy, 3.5, 0, Math.PI * 2);
  previewCtx.fill();
}

export function renderCityFrame(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  dpr: number,
  camera: CameraState,
  _city: CityMapData,
  racers: RacerState[],
  myId: string,
  skidMarks: SkidMark[],
  particles: Particle[],
  viewport?: RenderViewport
): void {
  const vx = viewport ? viewport.x : 0;
  const vy = viewport ? viewport.y : 0;
  const vw = viewport ? viewport.width : canvasWidth / dpr;
  const vh = viewport ? viewport.height : canvasHeight / dpr;

  const left = camera.x - vw / 2;
  const top = camera.y - vh / 2;
  const right = camera.x + vw / 2;
  const bottom = camera.y + vh / 2;

  const minCol = Math.floor((left - 120) / CITY_CELL_W);
  const maxCol = Math.floor((right + 120) / CITY_CELL_W);
  const minRow = Math.floor((top - 120) / CITY_CELL_H);
  const maxRow = Math.floor((bottom + 120) / CITY_CELL_H);

  const visibleCells: CityCell[] = [];
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      visibleCells.push(getCityCell(col, row));
    }
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  if (viewport) {
    ctx.beginPath();
    ctx.rect(vx, vy, vw, vh);
    ctx.clip();
    ctx.translate(vx, vy);
  }

  // Continuous infinite asphalt street deck across the viewport
  ctx.fillStyle = '#1d2430';
  ctx.fillRect(0, 0, vw, vh);

  ctx.translate(vw / 2 - camera.x, vh / 2 - camera.y);

  // City blocks: sidewalks, parks, drift plazas, industrial cargo yards, and marina harbors
  for (const cell of visibleCells) {
    const blk = cell.block;
    if (blk.kind === 'park') {
      ctx.fillStyle = '#38414f';
      ctx.fillRect(blk.x, blk.y, blk.w, blk.h);
      ctx.fillStyle = '#1b5e36';
      ctx.fillRect(blk.x + 26, blk.y + 26, blk.w - 52, blk.h - 52);
      ctx.fillStyle = 'rgba(134, 239, 172, 0.04)';
      for (let lx = blk.x + 26; lx < blk.x + blk.w - 52; lx += 64) {
        ctx.fillRect(lx, blk.y + 26, 32, blk.h - 52);
      }
      ctx.strokeStyle = '#57534e';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(blk.x + 26, blk.y + 26);
      ctx.lineTo(blk.x + blk.w - 26, blk.y + blk.h - 26);
      ctx.moveTo(blk.x + blk.w - 26, blk.y + 26);
      ctx.lineTo(blk.x + 26, blk.y + blk.h - 26);
      ctx.stroke();
      ctx.fillStyle = '#0e4a6f';
      ctx.beginPath();
      ctx.ellipse(blk.x + 128, blk.y + blk.h / 2, 46, 68, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#57534e';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#57534e';
      ctx.beginPath();
      ctx.arc(blk.x + blk.w / 2, blk.y + blk.h / 2, 70, 0, Math.PI * 2);
      ctx.fill();
    } else if (blk.kind === 'drift_plaza') {
      ctx.fillStyle = '#38414f';
      ctx.fillRect(blk.x, blk.y, blk.w, blk.h);
      ctx.fillStyle = '#222a36';
      ctx.fillRect(blk.x + 22, blk.y + 22, blk.w - 44, blk.h - 44);
      const cx = blk.x + blk.w / 2;
      const cy = blk.y + blk.h / 2;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.18)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 14]);
      ctx.beginPath();
      ctx.arc(cx, cy, 114, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 2;
      for (let px = blk.x + 178; px < blk.x + blk.w - 130; px += 46) {
        ctx.beginPath();
        ctx.moveTo(px, blk.y + 30);
        ctx.lineTo(px, blk.y + 74);
        ctx.moveTo(px, blk.y + blk.h - 30);
        ctx.lineTo(px, blk.y + blk.h - 74);
        ctx.stroke();
      }
    } else if (blk.kind === 'industrial') {
      ctx.fillStyle = '#38414f';
      ctx.fillRect(blk.x, blk.y, blk.w, blk.h);
      ctx.fillStyle = '#2a3038';
      ctx.fillRect(blk.x + 24, blk.y + 24, blk.w - 48, blk.h - 48);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 12]);
      ctx.strokeRect(blk.x + 30, blk.y + 30, blk.w - 60, blk.h - 60);
      ctx.setLineDash([]);
    } else if (blk.kind === 'marina') {
      // Waterfront boardwalk & solid seawall around harbor basin
      ctx.fillStyle = '#3c3834';
      ctx.fillRect(blk.x, blk.y, blk.w, blk.h);
      ctx.fillStyle = '#0c2c4a';
      ctx.fillRect(blk.x + 36, blk.y + 36, blk.w - 72, blk.h - 72);
      // Harbor water ripples
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let wy = blk.y + 68; wy < blk.y + blk.h - 56; wy += 52) {
        ctx.moveTo(blk.x + 56, wy);
        ctx.quadraticCurveTo(blk.x + blk.w * 0.35, wy - 8, blk.x + blk.w * 0.5, wy);
        ctx.quadraticCurveTo(blk.x + blk.w * 0.65, wy + 8, blk.x + blk.w - 56, wy);
      }
      ctx.stroke();
      // Timber pier walkway into basin
      const pcx = blk.x + blk.w / 2;
      ctx.fillStyle = '#5c4033';
      ctx.fillRect(pcx - 14, blk.y + 36, 28, blk.h - 110);
      ctx.strokeStyle = '#3f2a20';
      ctx.lineWidth = 2;
      for (let py = blk.y + 46; py < blk.y + blk.h - 80; py += 14) {
        ctx.beginPath();
        ctx.moveTo(pcx - 14, py);
        ctx.lineTo(pcx + 14, py);
        ctx.stroke();
      }
      // Seawall coping curb
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 4;
      ctx.strokeRect(blk.x + 36, blk.y + 36, blk.w - 72, blk.h - 72);
    } else {
      ctx.fillStyle = '#3b4454';
      ctx.fillRect(blk.x, blk.y, blk.w, blk.h);
      ctx.strokeStyle = '#525e70';
      ctx.lineWidth = 3;
      ctx.strokeRect(blk.x + 1.5, blk.y + 1.5, blk.w - 3, blk.h - 3);
      ctx.fillStyle = '#202834';
      ctx.fillRect(blk.x + 34, blk.y + 34, blk.w - 68, blk.h - 68);
    }
  }

  // Visible vertical & horizontal street lane markings (clear of intersections)
  ctx.lineCap = 'butt';
  const vStreets = [];
  for (let col = minCol; col <= maxCol + 1; col++) {
    vStreets.push(getCityVStreet(col));
  }
  const hStreets = [];
  for (let row = minRow; row <= maxRow + 1; row++) {
    hStreets.push(getCityHStreet(row));
  }

  const lineTop = hStreets[0].pos - hStreets[0].halfW;
  const lineBottom = hStreets[hStreets.length - 1].pos + hStreets[hStreets.length - 1].halfW;
  const lineLeft = vStreets[0].pos - vStreets[0].halfW;
  const lineRight = vStreets[vStreets.length - 1].pos + vStreets[vStreets.length - 1].halfW;

  for (const v of vStreets) {
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(v.pos - v.halfW + 6, lineTop);
    ctx.lineTo(v.pos - v.halfW + 6, lineBottom);
    ctx.moveTo(v.pos + v.halfW - 6, lineTop);
    ctx.lineTo(v.pos + v.halfW - 6, lineBottom);
    ctx.stroke();

    for (let r = 0; r < hStreets.length - 1; r++) {
      const yStart = hStreets[r].pos + hStreets[r].halfW + 28;
      const yEnd = hStreets[r + 1].pos - hStreets[r + 1].halfW - 28;
      if (yEnd <= yStart) continue;

      if (v.lanes === 4) {
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(v.pos - 3, yStart);
        ctx.lineTo(v.pos - 3, yEnd);
        ctx.moveTo(v.pos + 3, yStart);
        ctx.lineTo(v.pos + 3, yEnd);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([18, 22]);
        ctx.beginPath();
        ctx.moveTo(v.pos - v.halfW * 0.5, yStart);
        ctx.lineTo(v.pos - v.halfW * 0.5, yEnd);
        ctx.moveTo(v.pos + v.halfW * 0.5, yStart);
        ctx.lineTo(v.pos + v.halfW * 0.5, yEnd);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([20, 24]);
        ctx.beginPath();
        ctx.moveTo(v.pos, yStart);
        ctx.lineTo(v.pos, yEnd);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  for (const h of hStreets) {
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lineLeft, h.pos - h.halfW + 6);
    ctx.lineTo(lineRight, h.pos - h.halfW + 6);
    ctx.moveTo(lineLeft, h.pos + h.halfW - 6);
    ctx.lineTo(lineRight, h.pos + h.halfW - 6);
    ctx.stroke();

    for (let c = 0; c < vStreets.length - 1; c++) {
      const xStart = vStreets[c].pos + vStreets[c].halfW + 28;
      const xEnd = vStreets[c + 1].pos - vStreets[c + 1].halfW - 28;
      if (xEnd <= xStart) continue;

      if (h.lanes === 4) {
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(xStart, h.pos - 3);
        ctx.lineTo(xEnd, h.pos - 3);
        ctx.moveTo(xStart, h.pos + 3);
        ctx.lineTo(xEnd, h.pos + 3);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([18, 22]);
        ctx.beginPath();
        ctx.moveTo(xStart, h.pos - h.halfW * 0.5);
        ctx.lineTo(xEnd, h.pos - h.halfW * 0.5);
        ctx.moveTo(xStart, h.pos + h.halfW * 0.5);
        ctx.lineTo(xEnd, h.pos + h.halfW * 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([20, 24]);
        ctx.beginPath();
        ctx.moveTo(xStart, h.pos);
        ctx.lineTo(xEnd, h.pos);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // Zebra crosswalks & white intersection stop bars
  for (const v of vStreets) {
    for (const h of hStreets) {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.56)';
      for (let x = v.pos - v.halfW + 12; x <= v.pos + v.halfW - 18; x += 14) {
        ctx.fillRect(x, h.pos - h.halfW - 15, 7, 12);
        ctx.fillRect(x, h.pos + h.halfW + 3, 7, 12);
      }
      for (let y = h.pos - h.halfW + 12; y <= h.pos + h.halfW - 18; y += 14) {
        ctx.fillRect(v.pos - v.halfW - 15, y, 12, 7);
        ctx.fillRect(v.pos + v.halfW + 3, y, 12, 7);
      }
      ctx.fillStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.fillRect(v.pos + 4, h.pos + h.halfW + 18, v.halfW - 12, 4);
      ctx.fillRect(v.pos - v.halfW + 8, h.pos - h.halfW - 22, v.halfW - 12, 4);
      ctx.fillRect(v.pos - v.halfW - 22, h.pos + 4, 4, h.halfW - 12);
      ctx.fillRect(v.pos + v.halfW + 18, h.pos - h.halfW + 8, 4, h.halfW - 12);
    }
  }

  // Docked boats, park fountains, shipping containers, parked cars
  for (const cell of visibleCells) {
    for (const prop of cell.props) {
      if (prop.kind === 'boat') {
        ctx.save();
        ctx.translate(prop.x, prop.y);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(3, 5, 20, 50, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f1f5f9';
        ctx.beginPath();
        ctx.moveTo(0, -50);
        ctx.quadraticCurveTo(20, -18, 16, 40);
        ctx.lineTo(-16, 40);
        ctx.quadraticCurveTo(-20, -18, 0, -50);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#92400e';
        ctx.fillRect(-9, 6, 18, 28);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-10, -16, 20, 14);
        ctx.restore();
      } else if (prop.kind === 'fountain') {
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(prop.x, prop.y, prop.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#d6d3d1';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(prop.x, prop.y, 10, 0, Math.PI * 2);
        ctx.fill();
      } else if (prop.kind === 'container') {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(prop.x - 12, prop.y - 39, 32, 88);
        ctx.fillStyle = prop.color || '#b91c1c';
        ctx.fillRect(prop.x - 16, prop.y - 44, 32, 88);
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 1.5;
        for (let sy = prop.y - 38; sy <= prop.y + 38; sy += 8) {
          ctx.beginPath();
          ctx.moveTo(prop.x - 15, sy);
          ctx.lineTo(prop.x + 15, sy);
          ctx.stroke();
        }
      } else if (prop.kind === 'parked_car') {
        ctx.save();
        ctx.translate(prop.x, prop.y);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.roundRect(-10, -18, 24, 40, 4);
        ctx.fill();
        ctx.fillStyle = prop.color || '#94a3b8';
        ctx.beginPath();
        ctx.roundRect(-12, -20, 24, 40, 5);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(-9, -8, 18, 17, 3);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  drawSkidMarks(ctx, skidMarks);
  drawParticles(ctx, particles);
  drawCars(ctx, racers, myId);

  // Park & boulevard trees (drawn canopy-style above sidewalks)
  for (const cell of visibleCells) {
    for (const prop of cell.props) {
      if (prop.kind !== 'tree') continue;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(prop.x + 4, prop.y + 5, prop.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#166534';
      ctx.beginPath();
      ctx.arc(prop.x, prop.y, prop.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(134, 239, 172, 0.22)';
      ctx.beginPath();
      ctx.arc(prop.x - prop.r * 0.25, prop.y - prop.r * 0.25, prop.r * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Solid architectural buildings with stepped roofs, concrete parapets & realistic details
  for (const cell of visibleCells) {
    for (const b of cell.buildings) {
      const shadowOff = 7 + b.heightTier * 5;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fillRect(b.x + shadowOff, b.y + shadowOff + 2, b.w, b.h);

      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, b.y, b.w, b.h);

      ctx.strokeStyle = b.parapetColor;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(b.x + 1.25, b.y + 1.25, b.w - 2.5, b.h - 2.5);

      if (b.kind === 'gas_canopy') {
        ctx.fillStyle = '#e11d48';
        ctx.fillRect(b.x, b.y, b.w, 8);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(b.x, b.y + 8, b.w, 4);
        continue;
      }

      if (b.kind === 'warehouse' || b.style === 'ribbed') {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 2;
        for (let rx = b.x + 16; rx < b.x + b.w - 10; rx += 16) {
          ctx.beginPath();
          ctx.moveTo(rx, b.y + 6);
          ctx.lineTo(rx, b.y + b.h - 6);
          ctx.stroke();
        }
        ctx.fillStyle = '#475569';
        ctx.fillRect(b.x + b.w * 0.5 - 12, b.y + 24, 24, 24);
        continue;
      }

      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.fillRect(b.x + 12, b.y + 12, Math.max(8, b.w - 24), Math.max(8, b.h - 24));

      const rcx = b.x + b.w / 2;
      const rcy = b.y + b.h / 2;

      if (b.style === 'helipad' && b.w >= 120 && b.h >= 120) {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(rcx, rcy, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.7)';
        ctx.fillRect(rcx - 10, rcy - 12, 4, 24);
        ctx.fillRect(rcx + 6, rcy - 12, 4, 24);
        ctx.fillRect(rcx - 10, rcy - 2, 20, 4);
      } else if (b.style === 'skylight' && b.w >= 110 && b.h >= 110) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
        ctx.fillRect(rcx - 30, rcy - 22, 60, 44);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rcx - 30, rcy - 22, 60, 44);
        ctx.beginPath();
        ctx.moveTo(rcx, rcy - 22);
        ctx.lineTo(rcx, rcy + 22);
        ctx.moveTo(rcx - 30, rcy);
        ctx.lineTo(rcx + 30, rcy);
        ctx.stroke();
      } else if (b.style === 'terrace' && b.w >= 95 && b.h >= 95) {
        ctx.fillStyle = '#57534e';
        ctx.fillRect(b.x + 18, b.y + 18, 44, 34);
        ctx.fillStyle = '#15803d';
        ctx.beginPath();
        ctx.arc(b.x + 28, b.y + 66, 7, 0, Math.PI * 2);
        ctx.arc(b.x + 48, b.y + 66, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.style === 'solar' && b.w >= 90 && b.h >= 70) {
        ctx.fillStyle = 'rgba(30, 58, 138, 0.55)';
        ctx.fillRect(b.x + 18, b.y + 18, Math.min(48, b.w - 36), Math.min(28, b.h - 36));
      } else {
        ctx.fillStyle = '#475569';
        ctx.fillRect(b.x + 18, b.y + 18, 22, 16);
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(b.x + 29, b.y + 26, 5, 0, Math.PI * 2);
        ctx.fill();
        if (b.w > 105) {
          ctx.fillStyle = '#475569';
          ctx.fillRect(b.x + 48, b.y + 18, 22, 16);
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.arc(b.x + 59, b.y + 26, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Warm streetlamps
  for (const cell of visibleCells) {
    for (const prop of cell.props) {
      if (prop.kind !== 'lamp') continue;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.1)';
      ctx.beginPath();
      ctx.arc(prop.x, prop.y, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(prop.x, prop.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function renderCityMinimap(
  miniCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  _city: CityMapData,
  racers: RacerState[],
  myId: string
): void {
  miniCtx.clearRect(0, 0, width, height);
  miniCtx.fillStyle = '#141c26';
  miniCtx.fillRect(0, 0, width, height);

  const me = racers.find((r) => r.id === myId) || racers[0];
  const cx = me ? me.x : 0;
  const cy = me ? me.y : 0;

  // Player-centered local radar spanning ~2700 x 2025 world units
  const rangeX = 1350;
  const scale = width / (rangeX * 2);
  const rangeY = height / (2 * scale);

  const minCol = Math.floor((cx - rangeX - 100) / CITY_CELL_W);
  const maxCol = Math.floor((cx + rangeX + 100) / CITY_CELL_W);
  const minRow = Math.floor((cy - rangeY - 100) / CITY_CELL_H);
  const maxRow = Math.floor((cy + rangeY + 100) / CITY_CELL_H);

  const toMapX = (wx: number) => width / 2 + (wx - cx) * scale;
  const toMapY = (wy: number) => height / 2 + (wy - cy) * scale;

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const cell = getCityCell(col, row);
      const blk = cell.block;
      miniCtx.fillStyle =
        blk.kind === 'park'
          ? '#15803d'
          : blk.kind === 'marina'
          ? '#0c3a5c'
          : blk.kind === 'drift_plaza'
          ? '#334155'
          : blk.kind === 'industrial'
          ? '#292e36'
          : '#273140';
      miniCtx.fillRect(toMapX(blk.x), toMapY(blk.y), blk.w * scale, blk.h * scale);

      miniCtx.fillStyle = '#475569';
      for (const b of cell.buildings) {
        miniCtx.fillRect(toMapX(b.x), toMapY(b.y), b.w * scale, b.h * scale);
      }
    }
  }

  for (const p of racers) {
    const rawX = toMapX(p.x);
    const rawY = toMapY(p.y);
    const mx = Math.max(8, Math.min(width - 8, rawX));
    const my = Math.max(8, Math.min(height - 8, rawY));
    if (p.id === myId) {
      miniCtx.save();
      miniCtx.translate(mx, my);
      miniCtx.rotate(p.angle);
      miniCtx.fillStyle = p.color;
      miniCtx.strokeStyle = '#ffffff';
      miniCtx.lineWidth = 1.6;
      miniCtx.beginPath();
      miniCtx.moveTo(7, 0);
      miniCtx.lineTo(-5, -4.5);
      miniCtx.lineTo(-3, 0);
      miniCtx.lineTo(-5, 4.5);
      miniCtx.closePath();
      miniCtx.fill();
      miniCtx.stroke();
      miniCtx.restore();
    } else {
      miniCtx.fillStyle = p.color;
      miniCtx.beginPath();
      miniCtx.arc(mx, my, 3, 0, Math.PI * 2);
      miniCtx.fill();
    }
  }
}

export function renderCityPreview(
  previewCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  _city: CityMapData
): void {
  previewCtx.fillStyle = '#1d2430';
  previewCtx.fillRect(0, 0, width, height);

  const spanX = CITY_CELL_W * 3;
  const spanY = CITY_CELL_H * 3;
  const minX = -CITY_CELL_W;
  const minY = -CITY_CELL_H;

  const pad = 8;
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const ox = (width - spanX * scale) / 2 - minX * scale;
  const oy = (height - spanY * scale) / 2 - minY * scale;

  for (let row = -1; row <= 1; row++) {
    for (let col = -1; col <= 1; col++) {
      const cell = getCityCell(col, row);
      const blk = cell.block;
      previewCtx.fillStyle =
        blk.kind === 'park'
          ? '#15803d'
          : blk.kind === 'marina'
          ? '#0c3a5c'
          : '#26303d';
      previewCtx.fillRect(ox + blk.x * scale, oy + blk.y * scale, blk.w * scale, blk.h * scale);

      previewCtx.fillStyle = '#475569';
      for (const b of cell.buildings) {
        previewCtx.fillRect(ox + b.x * scale, oy + b.y * scale, b.w * scale, b.h * scale);
      }
    }
  }
}
