import { renderBluesLoop } from './blues';
import type { IceType } from '../registry/types';

export class MixologySoundFX {
  private context?: AudioContext;
  private pourSample?: AudioBuffer;
  private pourLoad?: Promise<void>;
  private playingPour?: { sources: AudioBufferSourceNode[]; gain: GainNode };
  private noiseBuffer?: AudioBuffer;
  private musicMaster?: GainNode;
  private sfxEnabled = true;
  private musicEnabled = true;
  private musicRunning = false;
  private readonly musicLevel = .38;
  private musicSource?: AudioBufferSourceNode;
  private preparing?: Promise<void>;

  get isEnabled(): boolean { return this.sfxEnabled; }
  get isMusicEnabled(): boolean { return this.musicEnabled; }

  toggle(): boolean {
    this.sfxEnabled = !this.sfxEnabled;
    if (!this.sfxEnabled) this.stopPour();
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
    if (this.sfxEnabled && !this.pourSample) {
      this.pourLoad ??= fetch('./pour.mp3?v=2')
        .then(r => r.arrayBuffer()).then(bytes => ctx.decodeAudioData(bytes))
        .then(sample => { this.pourSample = sample; })
        .catch(() => { this.pourLoad = undefined; });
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
    this.filteredNoise(.31, 1100, .85, .04, .15, 340);
    this.filteredNoise(.33, 890, .8, .036, .61, 280);
  }

  stopPour(): void {
    if (!this.playingPour || !this.context) return;
    const { gain, sources } = this.playingPour;
    const now = this.context.currentTime;
    gain.gain.setTargetAtTime(0, now, .004);
    for (const source of sources) source.stop(now + .024);
    this.playingPour = undefined;
  }

  // A single voice follows the visible jet. On slower GPUs, the animation
  // clock can advance more slowly than the audio clock.
  playPour(sparkle: boolean, ml: number): void {
    if (!this.sfxEnabled || this.playingPour || document.hidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    const sources: AudioBufferSourceNode[] = [];
    // The loop measures -25.5 LUFS at unity. Keep the pour about 2 LU
    // above the music bed, with a lighter touch for a dash of bitters.
    gain.gain.setValueAtTime(0, now);
    gain.gain.setTargetAtTime(ml <= 2 ? .19 : .37, now, .006);
    gain.connect(ctx.destination);
    if (this.pourSample) {
      const source = ctx.createBufferSource();
      source.buffer = this.pourSample;
      source.loop = true;
      source.playbackRate.value = (ml <= 2 ? 1.25 : sparkle ? 1.04 : .98) + Math.random()*.04;
      source.connect(gain);
      source.start(now, .06 + Math.random()*.09);
      sources.push(source);
    }
    if (sparkle || !this.pourSample) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.ensureNoiseBuffer(ctx);
      noise.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = this.pourSample ? 5200 : 1250;
      const level = ctx.createGain();
      level.gain.value = this.pourSample ? .023 : .21;
      noise.connect(filter).connect(level).connect(gain);
      noise.start(now);
      sources.push(noise);
    }
    this.playingPour = { sources, gain };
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
      this.musicMaster.gain.value = 0;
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
    this.musicRunning = true;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    if (this.musicSource) {
      this.updateMusicLevel();
      return;
    }
    if (this.preparing) return;
    this.preparing = renderBluesLoop(ctx.sampleRate).then(buffer => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(this.musicMaster!);
      source.start();
      this.musicSource = source;
      document.addEventListener('visibilitychange', this.updateMusicLevel);
      this.updateMusicLevel();
    }).catch(error => {
      this.musicRunning = false;
      console.warn('Unable to render background music',error);
    }).finally(() => { this.preparing = undefined; });
  }

  private updateMusicLevel = (): void => {
    if (!this.context || !this.musicMaster) return;
    const now = this.context.currentTime;
    const gain = this.musicMaster.gain;
    const audible = this.musicRunning && !document.hidden;
    gain.setTargetAtTime(audible ? this.musicLevel : 0, now, audible ? .085 : .035);
  };

  private stopBluesLoop(): void {
    this.musicRunning = false;
    this.updateMusicLevel();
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
