import type { IceType } from '../registry/types';

export class MixologySoundFX {
  private context?: AudioContext;
  private noiseBuffer?: AudioBuffer;
  private musicMaster?: GainNode;
  private sfxEnabled = true;
  private musicEnabled = true;
  private musicRunning = false;
  private readonly musicLevel = .38;
  private musicTimer?: number;
  private beatStep = 0;

  get isEnabled(): boolean { return this.sfxEnabled; }
  get isMusicEnabled(): boolean { return this.musicEnabled; }

  toggle(): boolean {
    this.sfxEnabled = !this.sfxEnabled;
    return this.sfxEnabled;
  }

  toggleMusic(): boolean {
    this.musicEnabled = !this.musicEnabled;
    if (this.musicEnabled) {
      this.startBluesLoop();
    } else {
      this.stopBluesLoop();
    }
    return this.musicEnabled;
  }

  unlockAudio(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (this.musicEnabled && !this.musicRunning) {
      this.startBluesLoop();
    }
  }

  playGlassSlide(): void {
    if (!this.sfxEnabled) return;
    this.filteredNoise(0.24, 420, 1.4, 0.032, 0);
    this.tone(760, 0.14, 'sine', 0.022, 0.16, 0.94);
    this.tone(1140, 0.1, 'sine', 0.012, 0.18, 0.96);
  }

  playIceClink(): void {
    this.playIceImpact('cubes', false);
  }

  /**
   * Authentic crystal-glass + ice impact sound synchronized to the landing moment.
   * Differentiates heavy carved block/sphere thud-clink, lively ice-cube clinks,
   * and crisp crushed-ice shower, plus subtle liquid plop if drink is already in glass.
   */
  playIceImpact(iceType: IceType | string = 'cubes', hasLiquid = false): void {
    if (!this.sfxEnabled || iceType === 'none') return;

    if (iceType === 'block' || iceType === 'sphere') {
      // Heavy crystal ice landing solidly in thick glass bottom
      const pitch = iceType === 'block' ? 0.92 : 1.0;
      this.tone(240 * pitch, 0.09, 'triangle', 0.048, 0, 0.65);
      this.tone(1480 * pitch, 0.19, 'sine', 0.038, 0.004, 0.97);
      this.tone(2740 * pitch, 0.14, 'sine', 0.024, 0.008, 0.96);
      this.tone(4380 * pitch, 0.09, 'sine', 0.014, 0.01, 0.94);
      this.filteredNoise(0.055, 4800, 2.2, 0.032, 0);
      // Secondary settling micro-clink
      this.tone(1620 * pitch, 0.11, 'sine', 0.016, 0.12, 0.96);
    } else if (iceType === 'crushed') {
      // Crisp crystalline pebble-ice cascade
      const jitter = 0.92 + Math.random() * 0.22;
      this.filteredNoise(0.08, 5600 * jitter, 1.8, 0.036, 0, 3400);
      this.tone(2450 * jitter, 0.06, 'sine', 0.02, 0.005, 0.93);
      this.tone(3920 * jitter, 0.05, 'triangle', 0.012, 0.012, 0.91);
    } else {
      // Standard ice cubes clinking against glass wall & each other
      const jitter = 0.9 + Math.random() * 0.24;
      this.tone(1760 * jitter, 0.15, 'sine', 0.036, 0, 0.96);
      this.tone(3080 * jitter, 0.11, 'sine', 0.022, 0.006, 0.95);
      this.tone(4920 * jitter, 0.075, 'sine', 0.012, 0.008, 0.93);
      this.filteredNoise(0.04, 5400, 2.6, 0.026, 0);
    }

    if (hasLiquid) {
      // Liquid splash/plop chirp
      this.tone(310, 0.095, 'sine', 0.03, 0.01, 2.05);
      this.filteredNoise(0.11, 1450, 1.6, 0.022, 0.015, 780);
    }
  }

  playIceDrop(count = 3): void {
    if (!this.sfxEnabled) return;
    const hits = Math.min(5, Math.max(1, count));
    for (let i = 0; i < hits; i++) {
      window.setTimeout(() => this.playIceImpact('cubes', false), i * 80);
    }
  }

  playFanWhoosh(): void {
    if (!this.sfxEnabled) return;
    this.filteredNoise(0.32, 680, 1.8, 0.045, 0, 260);
    this.tone(1820, 0.12, 'sine', 0.008, 0.14, 0.95);
  }

  playPour(sparkle = false, ml = 30): void {
    if (!this.sfxEnabled) return;
    const pulses = ml >= 45 ? 4 : ml >= 25 ? 3 : 2;
    for (let i = 0; i < pulses; i++) {
      const delay = i * 0.075;
      this.tone(210 + i * 32, 0.085, 'sine', 0.03, delay, 1.24);
      this.filteredNoise(0.09, 950 + i * 180, 2.4, 0.018, delay);
    }
    if (sparkle) {
      this.filteredNoise(0.36, 4200, 1.2, 0.02, 0.06);
      this.tone(1320, 0.05, 'sine', 0.01, 0.14);
    }
  }

  playStir(): void {
    if (!this.sfxEnabled) return;
    for (let i = 0; i < 4; i++) {
      const delay = i * 0.14;
      this.tone(1040 + (i % 2) * 180, 0.08, 'sine', 0.018, delay, 0.96);
    }
  }

  playShake(): void {
    if (!this.sfxEnabled) return;
    for (let i = 0; i < 4; i++) {
      this.playShakeTick(i * 0.13);
    }
  }

  playShakeTick(delay = 0): void {
    if (!this.sfxEnabled) return;
    this.filteredNoise(0.095, 2200, 1.5, 0.045, delay, 1400);
    this.tone(150, 0.07, 'triangle', 0.025, delay, 0.72);
    this.tone(1680, 0.045, 'sine', 0.014, delay + 0.015, 0.9);
  }

  playStrainPour(): void {
    if (!this.sfxEnabled) return;
    for (let i = 0; i < 6; i++) {
      const delay = i * 0.085;
      this.tone(240 + i * 26, 0.09, 'sine', 0.026, delay, 1.18);
      this.filteredNoise(0.11, 1300 + i * 160, 2.0, 0.02, delay);
    }
  }

  playGarnish(): void {
    if (!this.sfxEnabled) return;
    this.tone(620, 0.07, 'sine', 0.018, 0, 1.15);
    this.tone(930, 0.1, 'sine', 0.016, 0.05, 0.96);
  }

  playServe(): void {
    this.playGrandReveal();
  }

  playGrandReveal(): void {
    if (!this.sfxEnabled) return;
    const notes = [261.63, 329.63, 392.0, 493.88, 587.33, 783.99];
    notes.forEach((freq, idx) => {
      this.tone(freq, 0.65, 'sine', 0.026, idx * 0.085, 0.995);
      this.tone(freq * 2, 0.35, 'triangle', 0.008, idx * 0.085 + 0.02, 0.99);
    });
    this.tone(1567.98, 0.32, 'sine', 0.018, 0.56, 0.97);
    this.filteredNoise(0.45, 3600, 1.4, 0.016, 0.25, 1800);
  }

  private ensureContext(): AudioContext | undefined {
    const AudioContextClass = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return undefined;
    if (!this.context) {
      this.context = new AudioContextClass();
      this.musicMaster = this.context.createGain();
      this.musicMaster.gain.value = .0001;
      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -15;
      compressor.ratio.value = 3;
      compressor.attack.value = .009;
      compressor.release.value = .22;
      this.musicMaster.connect(compressor).connect(this.context.destination);
      const echo = this.context.createDelay(1);
      const wet = this.context.createGain();
      echo.delayTime.value = .27;
      wet.gain.value = .09;
      this.musicMaster.connect(echo).connect(wet).connect(compressor);
    }
    return this.context;
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  playCameraShutter(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Two-stage mechanical rangefinder shutter click
    [0, 0.046].forEach((delay, idx) => {
      const len = Math.floor(ctx.sampleRate * 0.028);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.005));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(idx === 0 ? 3200 : 2100, now + delay);
      bp.Q.value = 1.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(idx === 0 ? 0.2 : 0.12, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.028);
      src.connect(bp).connect(gain).connect(ctx.destination);
      src.start(now + delay);
    });
  }

  private startBluesLoop(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.musicRunning) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.musicRunning = true;
    if (this.musicMaster) {
      const now = ctx.currentTime;
      this.musicMaster.gain.cancelScheduledValues(now);
      this.musicMaster.gain.setTargetAtTime(this.musicLevel, now, 0.25);
    }

    const chords: readonly number[][] = [
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [174.61, 207.65, 261.63, 311.13, 392.0],
      [174.61, 207.65, 261.63, 311.13, 392.0],
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [196.0, 246.94, 293.66, 349.23, 466.16],
      [174.61, 207.65, 261.63, 311.13, 392.0],
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [196.0, 246.94, 293.66, 349.23]
    ];

    const walkingBass: readonly number[] = [
      65.41, 77.78, 87.31, 98.0,
      65.41, 77.78, 92.5, 98.0,
      65.41, 98.0, 116.54, 98.0,
      65.41, 77.78, 82.41, 87.31,
      87.31, 103.83, 116.54, 130.81,
      87.31, 103.83, 98.0, 87.31,
      65.41, 77.78, 98.0, 116.54,
      65.41, 77.78, 87.31, 92.5,
      98.0, 116.54, 123.47, 98.0,
      87.31, 103.83, 98.0, 87.31,
      65.41, 77.78, 98.0, 116.54,
      98.0, 87.31, 77.78, 73.42
    ];

    const bluesScale = [261.63, 311.13, 349.23, 369.99, 392.0, 466.16, 523.25];

    const scheduleBeat = (now:number) => {

      const step = this.beatStep % 48;
      const bar = Math.floor(step / 4);
      const beatInBar = step % 4;
      this.playMusicNote(walkingBass[step], .76, 'triangle', .21, 490, now);
      // The octave keeps the walking bass audible on small speakers.
      this.playMusicNote(walkingBass[step]*2, .44, 'sine', .088, 750, now);
      this.playBrushHit(now+.54, beatInBar%2 ? .008 : .014);
      const phrase = [4,6,5,4,2,1,0,2,4,5,3,2];
      if (beatInBar===3) {
        const lead = bluesScale[phrase[bar]];
        this.playMusicNote(lead,.58,'triangle',.071,1380,now+.54);
        this.playMusicNote(lead*2,.21,'sine',.024,1850,now+.54);
      }

      if (beatInBar === 0) {
        chords[bar].forEach((freq, i) => {
          this.playMusicNote(freq, 1.5, 'sine', 0.072, 920, now + i * 0.025);
        });
      } else if (beatInBar === 2) {
        chords[bar].slice(0, 4).forEach((freq, i) => {
          this.playMusicNote(freq, 0.9, 'sine', 0.045, 780, now + 0.16 + i * 0.02);
        });
      }

      if (beatInBar === 1 || beatInBar === 3) {
        this.playBrushHit(now);
      }

      if (beatInBar === 1 && bar % 2 === 0) {
        const note = bluesScale[(bar * 3 + step) % bluesScale.length];
        this.playMusicNote(note, 0.95, 'sine', 0.055, 1150, now + 0.28);
      } else if (beatInBar === 3 && bar % 3 === 1) {
        const note = bluesScale[(bar * 2 + 2) % bluesScale.length];
        this.playMusicNote(note, 0.65, 'sine', 0.048, 1080, now + 0.12);
      }

      this.beatStep++;
    };

    let next = ctx.currentTime+.04;
    const tick = () => {
      if (ctx.state !== 'running' || !this.musicRunning || document.hidden) return;
      next = Math.max(next, ctx.currentTime+.015);
      while (next < ctx.currentTime+.3) {
        scheduleBeat(next);
        next += .81;
      }
    };
    tick();
    this.musicTimer = window.setInterval(tick, 90);
  }

  private stopBluesLoop(): void {
    this.musicRunning = false;
    if (this.musicTimer) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = undefined;
    }
    if (this.context && this.musicMaster) {
      const now = this.context.currentTime;
      this.musicMaster.gain.cancelScheduledValues(now);
      this.musicMaster.gain.setTargetAtTime(0.0001, now, 0.12);
    }
  }

  private playMusicNote(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    cutoff: number,
    startTime: number
  ): void {
    if (!this.context || !this.musicMaster) return;
    const osc = this.context.createOscillator();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter).connect(gain).connect(this.musicMaster);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  private playBrushHit(startTime: number, level=.025): void {
    if (!this.context || !this.musicMaster) return;
    const src = this.context.createBufferSource();
    src.buffer = this.ensureNoiseBuffer(this.context);
    const filter = this.context.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(4200, startTime);
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(level, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.16);
    src.connect(filter).connect(gain).connect(this.musicMaster);
    src.start(startTime);
    src.stop(startTime + 0.18);
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    gainValue: number,
    delay = 0,
    endMultiplier = 0.78
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, frequency * endMultiplier), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private filteredNoise(
    duration: number,
    freq: number,
    q: number,
    gainValue: number,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    if (endFreq) filter.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    filter.Q.setValueAtTime(q, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainValue, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.03);
  }
}
