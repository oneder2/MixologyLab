const BEAT_SECONDS = .81;
const BEATS = 48;

// Render once off the live audio graph. The final lead note sustains past
// beat 48, so fold its release over the downbeat before enabling looping.
export async function renderBluesLoop(sampleRate: number): Promise<AudioBuffer> {
  const frames = Math.round(BEATS * BEAT_SECONDS * sampleRate);
  const ctx = new OfflineAudioContext(1, frames + sampleRate, sampleRate);
  const brush = ctx.createBuffer(1, Math.ceil(sampleRate*.2), sampleRate);
  const noise = brush.getChannelData(0);
  for (let i=0; i<noise.length; i++) noise[i] = Math.random()*2-1;

  function playMusicNote(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    cutoff: number,
    startTime: number
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, startTime);

    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(startTime);
    gain.gain.linearRampToValueAtTime(0, startTime + duration + .015);
    osc.stop(startTime + duration + .02);
  }

  function playBrushHit(startTime: number, level=.016): void {
    const src = ctx.createBufferSource();
    src.buffer = brush;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = .85;
    filter.frequency.setValueAtTime(3150, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(level, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.16);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(startTime);
    gain.gain.linearRampToValueAtTime(0, startTime + .175);
    src.stop(startTime + .18);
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

  for (let step = 0; step < walkingBass.length; step++) {
    const now = step * BEAT_SECONDS;
    const bar = Math.floor(step / 4);
    const beatInBar = step % 4;
    playMusicNote(walkingBass[step], .76, 'triangle', .21, 490, now);
    // The octave keeps the walking bass audible on small speakers.
    playMusicNote(walkingBass[step]*2, .44, 'sine', .088, 750, now);
    playBrushHit(now+.54, beatInBar%2 ? .008 : .014);
    const phrase = [4,6,5,4,2,1,0,2,4,5,3,2];
    if (beatInBar===3) {
      const lead = bluesScale[phrase[bar]];
      playMusicNote(lead,.58,'triangle',.071,1380,now+.54);
      playMusicNote(lead*2,.21,'sine',.024,1850,now+.54);
    }

    if (beatInBar === 0) {
      chords[bar].forEach((freq, i) => {
        playMusicNote(freq, 1.5, 'sine', 0.072, 920, now + i * 0.025);
      });
    } else if (beatInBar === 2) {
      chords[bar].slice(0, 4).forEach((freq, i) => {
        playMusicNote(freq, 0.9, 'sine', 0.045, 780, now + 0.16 + i * 0.02);
      });
    }

    if (beatInBar === 1 || beatInBar === 3) {
      playBrushHit(now);
    }

    if (beatInBar === 1 && bar % 2 === 0) {
      const note = bluesScale[(bar * 3 + step) % bluesScale.length];
      playMusicNote(note, 0.95, 'sine', 0.055, 1150, now + 0.28);
    } else if (beatInBar === 3 && bar % 3 === 1) {
      const note = bluesScale[(bar * 2 + 2) % bluesScale.length];
      playMusicNote(note, 0.65, 'sine', 0.048, 1080, now + 0.12);
    }

  }

  const audio = (await ctx.startRendering()).getChannelData(0);
  const loop = ctx.createBuffer(1,frames,sampleRate);
  const samples = loop.getChannelData(0);
  samples.set(audio.subarray(0,frames));
  for (let i=frames; i<audio.length; i++) samples[i-frames] += audio[i];
  return loop;
}
