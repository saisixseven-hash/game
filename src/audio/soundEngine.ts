export interface DriveAudioParams {
  speedKmh: number;
  throttle: number;
  boosting: boolean;
  driftAmt: number; // 0..1
  airborne: boolean;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private boostFilter: BiquadFilterNode | null = null;
  private boostGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private lastImpactAt = 0;

  public muted = false;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.85;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Shared procedural white-noise buffer for tire screech, boost whoosh, and impacts
    const bufLen = Math.floor(ctx.sampleRate * 1.5);
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = noiseBuf;

    // 1. Dynamic multi-oscillator engine synth
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 60;

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.value = 30;

    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 280;
    engFilter.Q.value = 1.6;

    const engGain = ctx.createGain();
    engGain.gain.value = 0;

    osc.connect(engFilter);
    sub.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);

    osc.start();
    sub.start();

    this.engineOsc = osc;
    this.subOsc = sub;
    this.engineFilter = engFilter;
    this.engineGain = engGain;

    // 2. Tire screech synth (bandpass-filtered looped noise)
    const screechSrc = ctx.createBufferSource();
    screechSrc.buffer = noiseBuf;
    screechSrc.loop = true;

    const screechFilt = ctx.createBiquadFilter();
    screechFilt.type = 'bandpass';
    screechFilt.frequency.value = 1220;
    screechFilt.Q.value = 4.2;

    const screechG = ctx.createGain();
    screechG.gain.value = 0;

    screechSrc.connect(screechFilt);
    screechFilt.connect(screechG);
    screechG.connect(master);
    screechSrc.start();

    this.screechFilter = screechFilt;
    this.screechGain = screechG;

    // 3. Nitro turbine whoosh synth
    const boostSrc = ctx.createBufferSource();
    boostSrc.buffer = noiseBuf;
    boostSrc.loop = true;

    const boostFilt = ctx.createBiquadFilter();
    boostFilt.type = 'bandpass';
    boostFilt.frequency.value = 540;
    boostFilt.Q.value = 1.2;

    const boostG = ctx.createGain();
    boostG.gain.value = 0;

    boostSrc.connect(boostFilt);
    boostFilt.connect(boostG);
    boostG.connect(master);
    boostSrc.start();

    this.boostFilter = boostFilt;
    this.boostGain = boostG;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.04);
    }
  }

  public setEngine(speedRatio: number, active: boolean): void {
    if (!active) {
      this.silenceDrive();
      return;
    }
    this.setDriveAudio({
      speedKmh: Math.abs(speedRatio) * 195,
      throttle: speedRatio > 0.05 ? 1 : 0,
      boosting: false,
      driftAmt: 0,
      airborne: false,
    });
  }

  public silenceDrive(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, t, 0.05);
    this.screechGain?.gain.setTargetAtTime(0, t, 0.04);
    this.boostGain?.gain.setTargetAtTime(0, t, 0.05);
  }

  public setDriveAudio(params: DriveAudioParams): void {
    if (!this.ctx || !this.engineOsc || !this.subOsc || !this.engineFilter || !this.engineGain) {
      return;
    }
    const t = this.ctx.currentTime;
    if (this.muted) {
      this.silenceDrive();
      return;
    }

    const spd = Math.max(0, params.speedKmh);
    // 6-speed gearbox curve for crisp RPM sweeps & gear shifts
    const gearThresholds = [0, 48, 92, 136, 178, 222, 320];
    let gear = 1;
    for (let g = 1; g <= 6; g++) {
      if (spd >= gearThresholds[g - 1]) gear = g;
    }
    const gMin = gearThresholds[gear - 1];
    const gMax = gearThresholds[gear];
    let rpm = 0.22 + ((spd - gMin) / Math.max(1, gMax - gMin)) * 0.72;
    if (params.throttle > 0.1) rpm += 0.08;
    if (params.airborne) rpm = Math.min(1.08, rpm + 0.16);
    if (params.boosting) rpm = Math.min(1.12, rpm + 0.14);
    rpm = Math.max(0.18, Math.min(1.12, rpm));

    const freq = 52 + rpm * 142;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.045);
    this.subOsc.frequency.setTargetAtTime(freq * 0.5, t, 0.045);
    this.engineFilter.frequency.setTargetAtTime(240 + rpm * 1380, t, 0.05);

    const engVol = 0.032 + rpm * 0.038 + (params.throttle > 0 ? 0.015 : 0);
    this.engineGain.gain.setTargetAtTime(engVol, t, 0.05);

    if (this.screechGain && this.screechFilter) {
      const screech = params.airborne ? 0 : Math.max(0, Math.min(1, params.driftAmt));
      this.screechFilter.frequency.setTargetAtTime(1020 + screech * 460, t, 0.05);
      this.screechGain.gain.setTargetAtTime(screech * 0.085, t, 0.04);
    }

    if (this.boostGain && this.boostFilter) {
      this.boostFilter.frequency.setTargetAtTime(params.boosting ? 760 : 420, t, 0.06);
      this.boostGain.gain.setTargetAtTime(params.boosting ? 0.095 : 0, t, 0.05);
    }
  }

  public playBoostStart(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(680, t + 0.22);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playImpact(intensity = 0.65): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = performance.now();
    if (now - this.lastImpactAt < 95) return;
    this.lastImpactAt = now;

    const clamped = Math.max(0.15, Math.min(1, intensity));
    const t = this.ctx.currentTime;

    const thud = this.ctx.createOscillator();
    const thudG = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(115 + clamped * 40, t);
    thud.frequency.exponentialRampToValueAtTime(34, t + 0.14);
    thudG.gain.setValueAtTime(0.16 * clamped, t);
    thudG.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    thud.connect(thudG);
    thudG.connect(this.masterGain);
    thud.start(t);
    thud.stop(t + 0.16);

    if (this.noiseBuffer) {
      const crunch = this.ctx.createBufferSource();
      crunch.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 950;
      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(0.12 * clamped, t);
      cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      crunch.connect(filt);
      filt.connect(cGain);
      cGain.connect(this.masterGain);
      crunch.start(t);
      crunch.stop(t + 0.12);
    }
  }

  public playLand(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(86, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.16);
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  public beep(freq = 520, dur = 0.14, type: OscillatorType = 'sine', vol = 0.12): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }
}

export const soundEngine = new SoundEngine();
