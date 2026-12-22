/**
 * Every sound in the game is synthesised: filtered noise and a few sine partials through a
 * generated hall reverb. No samples to download or license, and each sound can be shaped to
 * the event that causes it (a heavier statue makes a lower, longer footfall).
 *
 * The synth works on any BaseAudioContext, so the same code can be rendered offline and
 * measured (the build machine has no ears; see the audio report in the debug API).
 */

interface NoiseOptions {
  type: BiquadFilterType;
  freq: number;
  /** Sweep the filter to this frequency over the sound. */
  freqEnd?: number;
  q?: number;
  attack?: number;
  decay: number;
  gain: number;
}

interface ToneOptions {
  freq: number;
  freqEnd?: number;
  attack?: number;
  decay: number;
  gain: number;
  type?: OscillatorType;
}

/** What strikes: a sword's blade, a mace, a crozier, a ram's iron head. */
export type Metal = 'sword' | 'mace' | 'staff' | 'ram';

/** Partials (frequency, share), how long they ring, how loud. */
const METALS: Record<Metal, [partials: [number, number][], decay: number, gain: number]> = {
  sword: [[[1180, 0.7], [2130, 1], [3290, 0.8], [4610, 0.55], [6350, 0.35]], 1.1, 0.07],
  mace: [[[610, 1], [1370, 0.7], [2240, 0.4]], 0.32, 0.12],
  staff: [[[820, 0.9], [1910, 1], [3050, 0.5]], 0.6, 0.08],
  ram: [[[188, 1], [431, 0.8], [760, 0.6], [1340, 0.3]], 0.75, 0.2],
};

const SILENT = 0.0001;
const rand = (lo: number, hi: number): number => lo + (hi - lo) * Math.random();

export class Synth {
  /** Everything goes through here; fade it to mute. */
  readonly master: GainNode;
  private readonly dry: GainNode;
  private readonly send: GainNode;
  private readonly noise: AudioBuffer;
  private readonly grit: AudioBuffer;

  constructor(readonly ctx: BaseAudioContext) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.22;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(limiter);

    this.dry = ctx.createGain();
    this.dry.connect(this.master);
    const reverb = ctx.createConvolver();
    reverb.buffer = this.hallImpulse(3.4);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.send = ctx.createGain();
    // Keep the lowest octaves out of the hall, or every footfall leaves a boom behind it.
    const clear = ctx.createBiquadFilter();
    clear.type = 'highpass';
    clear.frequency.value = 170;
    this.send.connect(clear);
    clear.connect(reverb);
    reverb.connect(wet);
    wet.connect(this.master);

    // Two seconds of white noise, shared by every noise voice (each starts at a random offset).
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.grit = this.grinding(3);
  }

  /**
   * Stone dragged over stone, as a seamless loop: thousands of tiny catches and slips, some
   * hard enough to hear one by one, over a low rumble that comes and goes with them.
   */
  private grinding(seconds: number): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const n = Math.floor(rate * seconds);
    const buffer = this.ctx.createBuffer(1, n, rate);
    const d = buffer.getChannelData(0);
    const grains = Math.floor(seconds * 420);
    for (let g = 0; g < grains; g++) {
      const at = Math.floor(Math.random() * n);
      // Few loud, many faint.
      const loud = 0.05 + 0.55 * Math.pow(Math.random(), 5);
      const length = Math.floor(rate * rand(0.002, 0.004 + 0.016 * loud));
      const ring = rand(420, 2600);
      const phase = Math.random() * 6.28;
      let low = 0;
      const soft = rand(0.15, 0.6);
      for (let i = 0; i < length; i++) {
        low += soft * (Math.random() * 2 - 1 - low);
        const e = Math.exp((-5 * i) / length) * Math.min(1, i / 12);
        d[(at + i) % n] += loud * e * (0.75 * low + 0.35 * Math.sin(phase + (6.283 * ring * i) / rate));
      }
    }
    // The rumble: noise kept below a couple of hundred hertz, swelling a few times a second.
    let a = 0;
    let b = 0;
    const cycles = [3, 7, 11, 19].map((k) => ({ k, p: Math.random() * 6.28, g: rand(0.15, 0.35) }));
    const rumble = new Float32Array(n);
    for (let i = 0; i < n + rate / 2; i++) {
      a += 0.022 * (Math.random() * 2 - 1 - a);
      b += 0.03 * (a - b);
      let swell = 0.55;
      for (const c of cycles) swell += c.g * Math.sin(c.p + (6.283 * c.k * i) / n);
      if (i >= rate / 2) rumble[i - rate / 2] = b * Math.max(0.1, swell);
    }
    // Close the loop by fading the last tenth of a second into the start.
    const fade = Math.floor(rate * 0.1);
    for (let i = 0; i < fade; i++) rumble[n - fade + i] = rumble[n - fade + i] * (1 - i / fade) + rumble[i] * (i / fade);
    for (let i = 0; i < n; i++) d[i] += 5.5 * rumble[i];
    return buffer;
  }

  /** A large stone hall: a few early reflections, then a long tail that darkens as it decays. */
  private hallImpulse(seconds: number): AudioBuffer {
    const { ctx } = this;
    const length = Math.floor(ctx.sampleRate * seconds);
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let low = 0;
      for (let i = 0; i < length; i++) {
        const t = i / ctx.sampleRate;
        // The tail loses its top end over time, as air and stone absorb it.
        const cutoff = 0.5 * Math.exp(-t * 1.5) + 0.035;
        low += cutoff * (Math.random() * 2 - 1 - low);
        d[i] = low * Math.exp(-t / 0.82) * Math.min(1, t / 0.012);
      }
      for (const [at, gain] of [
        [0.019, 0.5],
        [0.033, -0.38],
        [0.047, 0.3],
        [0.071, -0.22],
      ]) {
        const i = Math.floor((at + c * 0.004) * ctx.sampleRate);
        if (i < length) d[i] += gain;
      }
    }
    return ir;
  }

  /** A place in the mix for one event: pan, level with distance, and how much hall it gets. */
  private voice(pan: number, level: number, hall: number): GainNode {
    const { ctx } = this;
    const out = ctx.createGain();
    out.gain.value = level;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(panner);
    panner.connect(this.dry);
    const toHall = ctx.createGain();
    toHall.gain.value = hall;
    panner.connect(toHall);
    toHall.connect(this.send);
    return out;
  }

  private burst(dest: AudioNode, when: number, o: NoiseOptions): void {
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = o.type;
    filter.Q.value = o.q ?? 0.8;
    filter.frequency.setValueAtTime(o.freq, when);
    const attack = o.attack ?? 0.002;
    if (o.freqEnd) filter.frequency.exponentialRampToValueAtTime(o.freqEnd, when + attack + o.decay);
    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENT, when);
    env.gain.exponentialRampToValueAtTime(o.gain, when + attack);
    env.gain.exponentialRampToValueAtTime(SILENT, when + attack + o.decay);
    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.start(when, Math.random() * 1.5);
    src.stop(when + attack + o.decay + 0.05);
  }

  private tone(dest: AudioNode, when: number, o: ToneOptions): void {
    const { ctx } = this;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, when);
    const attack = o.attack ?? 0.003;
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, when + attack + o.decay);
    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENT, when);
    env.gain.exponentialRampToValueAtTime(o.gain, when + attack);
    env.gain.exponentialRampToValueAtTime(SILENT, when + attack + o.decay);
    osc.connect(env);
    env.connect(dest);
    osc.start(when);
    osc.stop(when + attack + o.decay + 0.05);
  }

  /** The edge of a stone base knocking on the board. `heft` and `force` 0..1. */
  knock(when: number, heft: number, force: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level * (0.35 + 0.65 * force) * (0.6 + 0.4 * heft), 0.34);
    const base = 128 - 62 * heft;
    this.tone(v, when, { freq: base, freqEnd: base * 0.52, decay: 0.09 + 0.12 * heft, gain: 0.5 });
    // The knock above the thump is what says "stone", and what small speakers can reproduce.
    this.tone(v, when, { freq: rand(300, 400) - 110 * heft, freqEnd: 170, decay: 0.045, gain: 0.26 });
    this.tone(v, when, { freq: rand(780, 1020) - 260 * heft, decay: 0.022, gain: 0.1 });
    this.burst(v, when, { type: 'bandpass', freq: rand(1300, 2000), q: 1.2, decay: 0.028, gain: 0.3 });
    this.burst(v, when, { type: 'lowpass', freq: 620, decay: 0.1, gain: 0.2 });
    this.scatter(v, when + 0.02, 0.12, Math.round(3 + 4 * force), 0.05);
  }

  /** Tons of stone coming down flat. */
  slam(when: number, force: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level * (0.6 + 0.5 * force), 0.6);
    this.tone(v, when, { freq: 78, freqEnd: 27, decay: 0.42 + 0.25 * force, gain: 0.95 });
    this.tone(v, when, { freq: 156, freqEnd: 58, decay: 0.16, gain: 0.45 });
    this.burst(v, when, { type: 'lowpass', freq: 420, freqEnd: 120, decay: 0.4, gain: 0.6 });
    this.burst(v, when, { type: 'bandpass', freq: 1500, q: 0.8, decay: 0.06, gain: 0.4 });
    this.scatter(v, when + 0.03, 0.5, Math.round(8 + 12 * force), 0.1);
  }

  /** Small stones pattering down over `seconds`. */
  private scatter(v: AudioNode, when: number, seconds: number, count: number, gain: number): void {
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      this.burst(v, when + seconds * u * u, { type: 'bandpass', freq: rand(1100, 5200), q: rand(3, 9), decay: rand(0.008, 0.03), gain: gain * rand(0.3, 1) * (1 - 0.6 * u) });
    }
  }

  /** Stone splitting: a hard report, then smaller ones running away from it. */
  crack(when: number, strength: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level * (0.45 + 0.55 * strength), 0.55);
    this.burst(v, when, { type: 'highpass', freq: 1700, decay: 0.022, gain: 0.8 });
    this.burst(v, when, { type: 'bandpass', freq: 900, q: 1.4, decay: 0.05, gain: 0.5 });
    this.tone(v, when, { freq: 240, freqEnd: 95, decay: 0.09, gain: 0.35 });
    let t = when;
    const n = Math.round(4 + 7 * strength);
    for (let i = 0; i < n; i++) {
      t += rand(0.012, 0.055) * (1 + i * 0.12);
      const g = 0.5 * Math.pow(0.8, i) * rand(0.5, 1);
      this.burst(v, t, { type: 'bandpass', freq: rand(1200, 4200), q: rand(1.5, 4), decay: rand(0.006, 0.022), gain: g });
      if (i % 3 === 0) this.tone(v, t, { freq: rand(300, 620), freqEnd: 180, decay: 0.03, gain: g * 0.4 });
    }
  }

  /** Old stone taking the strain: a low creak that catches and lets go. */
  groan(when: number, amount: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level * amount, 0.5);
    let t = when;
    let gap = rand(0.05, 0.075);
    for (let i = 0; i < 15; i++) {
      const g = Math.sin(((i + 0.5) / 15) * Math.PI);
      this.burst(v, t, { type: 'bandpass', freq: rand(240, 420) + 260 * (i / 15), q: 5, decay: 0.035, gain: 0.4 * g });
      this.tone(v, t, { freq: 96 + i * 3.2, freqEnd: 70 + i * 2, decay: 0.05, gain: 0.17 * g, type: 'triangle' });
      t += gap;
      gap *= rand(0.8, 0.98);
    }
    this.burst(v, when, { type: 'lowpass', freq: 170, attack: 0.25, decay: 0.6, gain: 0.3 });
    this.scatter(v, when + 0.2, 0.7, 9, 0.035);
  }

  /** The loop of stone dragged over stone. Its level and pitch are set as it plays. */
  grind(): { gain: GainNode; pan: StereoPannerNode; source: AudioBufferSourceNode; tone: BiquadFilterNode } {
    const { ctx } = this;
    const source = ctx.createBufferSource();
    source.buffer = this.grit;
    source.loop = true;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2600;
    tone.Q.value = 0.4;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    source.connect(tone);
    tone.connect(gain);
    gain.connect(pan);
    pan.connect(this.dry);
    const hall = ctx.createGain();
    hall.gain.value = 0.35;
    pan.connect(hall);
    hall.connect(this.send);
    source.start(ctx.currentTime, Math.random() * 2);
    return { gain, pan, source, tone };
  }

  /** Iron: what a struck thing rings like. */
  metal(when: number, kind: Metal, strength: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level * (0.4 + 0.6 * strength), 0.6);
    const [partials, decay, gain] = METALS[kind];
    for (const [f, g] of partials) this.tone(v, when, { freq: f * rand(0.985, 1.015), attack: 0.002, decay: decay * rand(0.6, 1.1) * (0.4 + 0.6 * g), gain: gain * g });
    this.burst(v, when, { type: 'highpass', freq: 3200, decay: 0.03, gain: 0.3 * gain * 4 });
  }

  /** A portcullis running in its slot. */
  gate(when: number, up: boolean, pan = 0, level = 1): void {
    const v = this.voice(pan, level, 0.45);
    const n = up ? 9 : 5;
    let t = when;
    for (let i = 0; i < n; i++) {
      this.tone(v, t, { freq: rand(520, 640), decay: 0.05, gain: 0.1, type: 'triangle' });
      this.tone(v, t, { freq: rand(1500, 1900), decay: 0.035, gain: 0.05 });
      this.burst(v, t, { type: 'bandpass', freq: rand(2200, 3400), q: 3, decay: 0.02, gain: 0.2 });
      t += up ? rand(0.045, 0.06) : 0.03 + 0.01 * i;
    }
    this.tone(v, t, { freq: 150, freqEnd: 90, decay: 0.12, gain: 0.35 });
    this.metal(t, 'ram', 0.35, pan, level * 0.7);
  }

  /** One lump of a broken figure meeting the floor. `size` 0 is a pebble, 1 a head or a base. */
  rubble(when: number, force: number, size: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level * (0.25 + 0.75 * force) * (0.45 + 0.55 * size), 0.4);
    const f = 330 - 220 * size;
    this.tone(v, when, { freq: f, freqEnd: f * 0.5, decay: 0.05 + 0.12 * size, gain: 0.5 });
    this.burst(v, when, { type: 'bandpass', freq: 2600 - 1500 * size, q: 1.6, decay: 0.03 + 0.03 * size, gain: 0.36 });
    if (size > 0.35) this.burst(v, when, { type: 'lowpass', freq: 420, decay: 0.13, gain: 0.26 });
  }

  /** Rubble running to sand. */
  crumble(when: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level, 0.4);
    this.burst(v, when, { type: 'bandpass', freq: 3600, freqEnd: 2200, q: 0.6, attack: 0.15, decay: 0.8, gain: 0.045 });
    this.scatter(v, when, 0.8, 7, 0.04);
  }

  /** A weapon cutting the air; ends at the blow. */
  whoosh(when: number, intensity: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level, 0.25);
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(280, when);
    filter.frequency.exponentialRampToValueAtTime(1500, when + 0.17);
    filter.frequency.exponentialRampToValueAtTime(420, when + 0.34);
    const env = ctx.createGain();
    env.gain.setValueAtTime(SILENT, when);
    env.gain.exponentialRampToValueAtTime(0.42 * intensity, when + 0.16);
    env.gain.exponentialRampToValueAtTime(SILENT, when + 0.36);
    src.connect(filter);
    filter.connect(env);
    env.connect(v);
    src.start(when, Math.random());
    src.stop(when + 0.42);
  }

  /** A blow landing on stone. `strength` 1 is one that breaks a figure. */
  impact(when: number, strength: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level * (0.5 + 0.6 * strength), 0.6);
    this.tone(v, when, { freq: 82, freqEnd: 30, decay: 0.3 + 0.3 * strength, gain: 0.85 });
    this.tone(v, when, { freq: 210, freqEnd: 84, decay: 0.13, gain: 0.5 });
    this.burst(v, when, { type: 'highpass', freq: 1500, decay: 0.045, gain: 0.6 });
    this.burst(v, when, { type: 'bandpass', freq: 640, freqEnd: 300, q: 0.8, decay: 0.2, gain: 0.5 });
    this.scatter(v, when + 0.02, 0.4, Math.round(6 + 10 * strength), 0.12);
  }

  /** A figure coming apart. (Its rubble makes its own noise as it lands.) */
  shatter(when: number, pan = 0, level = 1): void {
    const v = this.voice(pan, level * 1.5, 0.6);
    this.burst(v, when, { type: 'lowpass', freq: 210, attack: 0.015, decay: 1.3, gain: 0.6 });
    this.burst(v, when, { type: 'bandpass', freq: 1100, freqEnd: 320, q: 0.6, attack: 0.008, decay: 0.6, gain: 0.34 });
    // The stone giving way: many cracks at once, thinning out.
    for (let i = 0; i < 30; i++) {
      const u = Math.random();
      const at = when + 0.005 + 0.7 * u * u;
      const fade = 1 - 0.7 * u;
      this.burst(v, at, { type: 'bandpass', freq: rand(480, 3600), q: rand(1.5, 6), decay: rand(0.012, 0.05), gain: rand(0.08, 0.3) * fade });
      if (i % 3 === 0) this.tone(v, at, { freq: rand(130, 380), freqEnd: rand(70, 130), decay: rand(0.04, 0.1), gain: 0.2 * fade });
    }
  }

  /** A piece stirring as it is chosen: a tap, and a breath of the stone under it. */
  select(when: number, pan = 0): void {
    const v = this.voice(pan, 1, 0.5);
    this.tone(v, when, { freq: 210, freqEnd: 150, decay: 0.07, gain: 0.2 });
    this.burst(v, when, { type: 'bandpass', freq: 1500, q: 2, decay: 0.03, gain: 0.12 });
    this.tone(v, when, { freq: 98, attack: 0.05, decay: 0.45, gain: 0.09 });
    this.scatter(v, when + 0.05, 0.25, 4, 0.03);
  }

  /** A bell for check: inharmonic partials, as struck bronze has. */
  bell(when: number, pitch = 1, level = 1, seconds = 2.4): void {
    const v = this.voice(0, level, 0.75);
    const partials: [number, number][] = [
      [220, 1],
      [331, 0.6],
      [467, 0.45],
      [587, 0.3],
      [830, 0.2],
      [1109, 0.1],
    ];
    for (const [f, g] of partials) this.tone(v, when, { freq: f * pitch, attack: 0.004, decay: seconds * (0.5 + 0.5 * g), gain: 0.085 * g });
    this.burst(v, when, { type: 'bandpass', freq: 1800 * pitch, q: 1.5, decay: 0.03, gain: 0.05 });
  }

  /** The end of the game: a deep bell over a falling boom. */
  finale(when: number): void {
    this.bell(when, 0.5, 1.5, 4.5);
    const v = this.voice(0, 1, 0.7);
    this.tone(v, when, { freq: 55, freqEnd: 27, decay: 1.6, gain: 0.5 });
  }

  /** Something rising out of the board: a long low swell with stone moving in it. */
  rising(when: number, seconds: number, pan = 0): void {
    const v = this.voice(pan, 1, 0.7);
    this.tone(v, when, { freq: 38, freqEnd: 72, attack: seconds * 0.8, decay: 0.7, gain: 0.5 });
    this.tone(v, when, { freq: 57, freqEnd: 108, attack: seconds * 0.85, decay: 0.6, gain: 0.22 });
    this.burst(v, when, { type: 'lowpass', freq: 140, freqEnd: 380, attack: seconds * 0.8, decay: 0.5, gain: 0.4 });
  }

  /** One crackle of a brazier. */
  crackle(when: number, pan: number): void {
    const v = this.voice(pan, 1, 0.3);
    this.burst(v, when, { type: 'bandpass', freq: rand(1800, 5200), q: rand(2, 5), decay: rand(0.006, 0.03), gain: rand(0.005, 0.018) });
  }

  /**
   * The hall itself: a very low drone and moving air. Runs until `stop` is called on what it
   * returns (or for `seconds` when rendering offline).
   */
  ambience(when: number, seconds?: number): { stop(): void } {
    const { ctx } = this;
    const out = ctx.createGain();
    out.gain.setValueAtTime(SILENT, when);
    out.gain.exponentialRampToValueAtTime(1, when + 3);
    out.connect(this.dry);
    const toHall = ctx.createGain();
    toHall.gain.value = 0.4;
    out.connect(toHall);
    toHall.connect(this.send);
    const stops: AudioScheduledSourceNode[] = [];
    for (const [f, g] of [
      [55, 0.02],
      [82.4, 0.014],
      [110.3, 0.008],
    ]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = f;
      const gain = ctx.createGain();
      gain.gain.value = g;
      // A slow swell, each partial at its own pace, so the drone breathes.
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rand(0.05, 0.13);
      const depth = ctx.createGain();
      depth.gain.value = g * 0.5;
      lfo.connect(depth);
      depth.connect(gain.gain);
      osc.connect(gain);
      gain.connect(out);
      osc.start(when);
      lfo.start(when);
      stops.push(osc, lfo);
    }
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.034;
    air.connect(lp);
    lp.connect(airGain);
    airGain.connect(out);
    air.start(when);
    stops.push(air);
    if (seconds !== undefined) for (const s of stops) s.stop(when + seconds);
    return {
      stop: () => {
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t);
        out.gain.setTargetAtTime(SILENT, t, 0.3);
        for (const s of stops) s.stop(t + 2);
      },
    };
  }
}
