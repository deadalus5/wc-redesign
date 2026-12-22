import * as THREE from 'three';
import { Synth, type Metal } from './synth';

export type { Metal };

const LEVEL = 0.7;

/**
 * The game's sound: a synth on a live audio context, with each event placed in the stereo
 * field by where it is on screen and made quieter with distance from the camera.
 *
 * Browsers only let sound start from a user gesture, so nothing plays until `unlock` has
 * been called from one (the click that dismisses the title).
 */
export class GameAudio {
  private synth: Synth | null = null;
  private ambience: { stop(): void } | null = null;
  private drag: ReturnType<Synth['grind']> | null = null;
  private enabled: boolean;
  private readonly last = new Map<string, number>();
  private readonly right = new THREE.Vector3();
  private readonly toward = new THREE.Vector3();

  constructor(
    private readonly camera: THREE.Camera,
    /** Where the braziers stand, for their crackle. */
    private readonly fires: THREE.Vector3[],
  ) {
    this.enabled = localStorage.getItem('wcr.sound') !== '0';
  }

  get on(): boolean {
    return this.enabled;
  }

  /** Start the audio engine. Must be called from a user gesture; safe to call again. */
  unlock(): void {
    if (this.synth) {
      void (this.synth.ctx as AudioContext).resume();
      return;
    }
    const Ctx: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.synth = new Synth(ctx);
    this.synth.master.gain.value = this.enabled ? LEVEL : 0;
    this.ambience = this.synth.ambience(ctx.currentTime + 0.05);
    window.setInterval(() => this.crackles(), 260);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    localStorage.setItem('wcr.sound', on ? '1' : '0');
    const s = this.synth;
    if (s) s.master.gain.setTargetAtTime(on ? LEVEL : 0, s.ctx.currentTime, 0.08);
  }

  /** The synth, if sound may play now and this kind of sound has not just played. */
  private ready(kind: string, gap: number): Synth | null {
    const s = this.synth;
    if (!s || !this.enabled || s.ctx.state !== 'running') return null;
    const now = s.ctx.currentTime;
    if ((this.last.get(kind) ?? -10) + gap > now) return null;
    this.last.set(kind, now);
    return s;
  }

  /** Pan and level for something happening at a point in the world. */
  private place(position?: THREE.Vector3): { pan: number; level: number } {
    if (!position) return { pan: 0, level: 1 };
    this.right.setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.toward.subVectors(position, this.camera.position);
    const d = this.toward.length();
    const pan = d > 1e-3 ? Math.max(-0.75, Math.min(0.75, (this.toward.dot(this.right) / d) * 1.8)) : 0;
    // A blow seen from a close cinematic shot is louder than the same blow from the player's seat.
    return { pan, level: 0.45 + 0.55 * Math.min(1, 8 / Math.max(d, 8)) };
  }

  /** A few brazier crackles over the next stretch of time. */
  private crackles(): void {
    const s = this.synth;
    if (!s || !this.enabled || s.ctx.state !== 'running') return;
    for (const fire of this.fires) {
      if (Math.random() > 0.55) continue;
      const p = this.place(fire);
      s.crackle(s.ctx.currentTime + Math.random() * 0.25, p.pan);
    }
  }

  /**
   * A base being dragged: call every frame while it moves. `speed` 0..1 sets how loud and how
   * bright; when the calls stop, so does the sound.
   */
  grind(position: THREE.Vector3, speed: number, heft: number): void {
    const s = this.synth;
    if (!s || !this.enabled || s.ctx.state !== 'running') return;
    if (!this.drag) this.drag = s.grind();
    const now = s.ctx.currentTime;
    const p = this.place(position);
    const { gain, pan, source, tone } = this.drag;
    const level = (0.12 + 0.88 * speed) * (0.34 + 0.36 * heft) * p.level;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(level, now, 0.035);
    gain.gain.setTargetAtTime(0, now + 0.09, 0.05);
    pan.pan.setTargetAtTime(p.pan, now, 0.05);
    source.playbackRate.setTargetAtTime(1.12 - 0.42 * heft + 0.3 * speed, now, 0.06);
    tone.frequency.setTargetAtTime(1100 + 3600 * speed, now, 0.06);
  }

  knock(position: THREE.Vector3, heft: number, force: number): void {
    const s = this.ready('knock', 0.045);
    if (!s) return;
    const p = this.place(position);
    s.knock(s.ctx.currentTime, heft, force, p.pan, p.level);
  }

  slam(position: THREE.Vector3, force: number): void {
    const s = this.ready('slam', 0.08);
    if (!s) return;
    const p = this.place(position);
    s.slam(s.ctx.currentTime, force, p.pan, p.level);
  }

  groan(position: THREE.Vector3, amount: number): void {
    const s = this.ready('groan', 0.3);
    if (!s) return;
    const p = this.place(position);
    s.groan(s.ctx.currentTime, amount, p.pan, p.level);
  }

  crack(position: THREE.Vector3, strength: number): void {
    const s = this.ready('crack', 0.05);
    if (!s) return;
    const p = this.place(position);
    s.crack(s.ctx.currentTime, strength, p.pan, p.level);
  }

  whoosh(position: THREE.Vector3, intensity: number): void {
    const s = this.ready('whoosh', 0.12);
    if (!s) return;
    const p = this.place(position);
    s.whoosh(s.ctx.currentTime, intensity, p.pan, p.level);
  }

  impact(position: THREE.Vector3, strength: number, metal?: Metal): void {
    const s = this.ready('impact', 0.05);
    if (!s) return;
    const p = this.place(position);
    s.impact(s.ctx.currentTime, strength, p.pan, p.level);
    if (metal) s.metal(s.ctx.currentTime, metal, strength, p.pan, p.level);
  }

  /** Iron ringing by itself (a sword let fall, a staff set down). */
  ring(position: THREE.Vector3, metal: Metal, strength: number): void {
    const s = this.ready(`ring-${metal}`, 0.06);
    if (!s) return;
    const p = this.place(position);
    s.metal(s.ctx.currentTime, metal, strength, p.pan, p.level);
  }

  gate(position: THREE.Vector3, up: boolean): void {
    const s = this.ready('gate', 0.2);
    if (!s) return;
    const p = this.place(position);
    s.gate(s.ctx.currentTime, up, p.pan, p.level);
  }

  shatter(position: THREE.Vector3): void {
    const s = this.ready('shatter', 0.25);
    if (!s) return;
    const p = this.place(position);
    s.shatter(s.ctx.currentTime, p.pan, p.level);
  }

  rubble(position: THREE.Vector3, force: number, size: number): void {
    const s = this.ready('rubble', 0.028);
    if (!s) return;
    const p = this.place(position);
    s.rubble(s.ctx.currentTime, force, size, p.pan, p.level);
  }

  crumble(position: THREE.Vector3): void {
    const s = this.ready('crumble', 0.35);
    if (!s) return;
    const p = this.place(position);
    s.crumble(s.ctx.currentTime, p.pan, p.level);
  }

  rising(position: THREE.Vector3, seconds: number): void {
    const s = this.ready('rising', 0.5);
    if (s) s.rising(s.ctx.currentTime, seconds, this.place(position).pan);
  }

  select(position?: THREE.Vector3): void {
    const s = this.ready('select', 0.08);
    if (s) s.select(s.ctx.currentTime, this.place(position).pan);
  }

  check(): void {
    const s = this.ready('bell', 0.5);
    if (s) s.bell(s.ctx.currentTime + 0.05);
  }

  finale(): void {
    const s = this.ready('finale', 1);
    if (s) s.finale(s.ctx.currentTime);
  }

  stop(): void {
    this.ambience?.stop();
    this.ambience = null;
  }
}
