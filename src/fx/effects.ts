import * as THREE from 'three';
import type { GameAudio, Metal } from '../audio/audio';
import type { CameraRig } from '../cinema/cameraRig';
import { Rng } from '../core/math';
import type { Side } from '../game/squares';
import type { StoneLook } from '../render/stoneMaterial';
import type { OverlayUniforms } from '../render/pipeline';
import { Dust, Motes, Shards, Sparks, type DustLight, type GroundFn } from './particles';

export interface EffectsOptions {
  /** The key light, for lighting dust. */
  light: DustLight;
  fog: THREE.FogExp2 | null;
  ground: GroundFn;
  /** Each army's stone, for the colour of its dust and chips. */
  looks: Record<Side, StoneLook>;
  /** Scene depth, which the particle layer tests itself against. */
  depth: OverlayUniforms;
  audio?: GameAudio;
}

interface Palette {
  /** Ground stone hanging in the air. */
  dust: THREE.Color;
  /** Bits of the old skin and of the raw stone inside. */
  chips: THREE.Color[];
}

interface Pending {
  at: number;
  run: () => void;
}

/** Dust ground off the board itself. */
const FLOOR_DUST = new THREE.Color(0.5, 0.485, 0.46);
/** Iron on stone. */
const SPARK = new THREE.Color(1.0, 0.62, 0.26);

/**
 * What stone does to stone: dust ground out from under a moving base, chips and dust from a
 * blow, sparks where iron strikes, rubble meeting the floor, and the shake and the sound that
 * go with each. Everything runs on game time, so it slows with the action.
 */
export class Effects {
  /** Lit, solid things that belong in the scene itself: chips and the flash light. */
  readonly group = new THREE.Group();
  /** Dust and sparks, which are drawn in the particle layer over the finished scene. */
  readonly overlay = new THREE.Group();
  readonly dust: Dust;
  readonly sparks: Sparks;
  readonly shards: Shards;
  /** A light that pulses where iron strikes. It always exists; only its intensity changes. */
  readonly flash: THREE.PointLight;
  /** Dust hanging in the air of the hall. */
  readonly motes: Motes;
  private flashLevel = 0;
  readonly audio: GameAudio | undefined;
  private readonly palettes: Record<Side, Palette>;
  private readonly rng = new Rng(2024);
  private readonly pending: Pending[] = [];
  private clock = 0;
  private owed = 0;

  constructor(
    private readonly rig: CameraRig,
    options: EffectsOptions,
  ) {
    this.group.name = 'effects';
    this.audio = options.audio;
    this.dust = new Dust(options.light, options.fog, options.ground, options.depth);
    this.sparks = new Sparks(options.ground, options.depth);
    this.shards = new Shards(options.ground);
    this.flash = new THREE.PointLight(0xffffff, 0, 5.5, 2);
    this.flash.name = 'impact-flash';
    this.flash.color.copy(SPARK);
    this.group.add(this.shards.mesh, this.flash);
    this.motes = new Motes(340, new THREE.Vector3(-7.5, 0.25, -7.5), new THREE.Vector3(7.5, 5.2, 7.5), options.light, options.depth);
    this.overlay.name = 'effects-overlay';
    this.overlay.add(this.motes.points, this.dust.mesh, this.sparks.mesh);

    const palette = (look: StoneLook): Palette => {
      const inside = new THREE.Color(look.inside);
      const base = new THREE.Color(look.base);
      return { dust: new THREE.Color(look.dust), chips: [base, inside, inside.clone().multiplyScalar(0.7), base.clone().lerp(inside, 0.5)] };
    };
    this.palettes = { w: palette(options.looks.w), b: palette(options.looks.b) };
  }

  shake(amount: number): void {
    this.rig.addTrauma(amount);
  }

  // ---------------------------------------------------------------- moving stone

  /**
   * A base dragged over the board: call every frame while it moves. `speed` in metres per
   * second, `heading` the way it is going (radians about the upright).
   */
  grind(position: THREE.Vector3, radius: number, speed: number, heading: number, heft: number, dt: number): void {
    if (speed < 0.02) return;
    this.audio?.grind(position, Math.min(1, speed / 2.6), heft);
    this.rig.addTrauma(dt * 1.6 * Math.min(1, speed / 2) * (0.12 + 0.22 * heft));
    const rng = this.rng;
    this.owed += dt * Math.min(speed, 4) * (10 + 26 * heft);
    while (this.owed >= 1) {
      this.owed -= 1;
      // Thrown up along the sides and trailing behind.
      const a = heading + Math.PI + rng.range(-1.9, 1.9);
      const s = Math.sin(a);
      const c = Math.cos(a);
      const out = rng.range(0.15, 0.5);
      this.dust.emit(position.x + s * radius, 0.03, position.z + c * radius, s * out, rng.range(0.04, 0.22), c * out, {
        size: rng.range(0.04, 0.07),
        grow: rng.range(0.16, 0.34) * (0.7 + 0.5 * heft),
        life: rng.range(0.9, 1.8),
        alpha: rng.range(0.07, 0.17) * (0.6 + 0.6 * heft),
        color: FLOOR_DUST,
        drag: 2.6,
        rise: 0.04,
      });
      if (rng.next() < 0.1 + 0.14 * heft) this.shards.emit(position.x + s * radius, 0.03, position.z + c * radius, s * rng.range(0.4, 1.4), rng.range(0.4, 1.3), c * rng.range(0.4, 1.4), rng.range(0.006, 0.014), rng.range(1.2, 2.4), FLOOR_DUST);
    }
  }

  /** The edge of a base knocking on the board. `force` 0..1. */
  knock(position: THREE.Vector3, radius: number, heft: number, force: number): void {
    if (force < 0.03) return;
    this.rig.addTrauma((0.03 + 0.13 * heft) * force);
    this.audio?.knock(position, heft, force);
    const rng = this.rng;
    const n = Math.round((3 + 9 * heft) * force);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, Math.PI * 2);
      const speed = rng.range(0.4, 1.1) * (0.4 + 0.6 * force);
      this.dust.emit(position.x + Math.cos(a) * radius, 0.03, position.z + Math.sin(a) * radius, Math.cos(a) * speed, rng.range(0.03, 0.18), Math.sin(a) * speed, {
        size: 0.055,
        grow: rng.range(0.14, 0.26),
        life: rng.range(0.8, 1.4),
        alpha: (0.06 + 0.12 * heft) * (0.5 + 0.5 * force),
        color: FLOOR_DUST,
        drag: 3.2,
        rise: 0.05,
      });
    }
  }

  /** A great weight coming down: a ring of dust along the floor. `force` 0..1. */
  slam(position: THREE.Vector3, radius: number, force: number): void {
    this.rig.addTrauma(0.18 + 0.5 * force);
    this.audio?.slam(position, force);
    const rng = this.rng;
    const n = Math.round(12 + 26 * force);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const speed = rng.range(1.2, 3.4) * (0.5 + 0.6 * force);
      this.dust.emit(position.x + Math.cos(a) * radius, 0.04, position.z + Math.sin(a) * radius, Math.cos(a) * speed, rng.range(0.05, 0.5), Math.sin(a) * speed, {
        size: 0.09,
        grow: rng.range(0.32, 0.62) * (0.6 + 0.5 * force),
        life: rng.range(1.1, 2.1),
        alpha: 0.16 + 0.16 * force,
        color: FLOOR_DUST,
        drag: 3.1,
        rise: 0.07,
      });
      if (i % 2 === 0) this.shards.emit(position.x + Math.cos(a) * radius, 0.05, position.z + Math.sin(a) * radius, Math.cos(a) * speed * 0.8, rng.range(0.8, 2.8) * (0.5 + 0.5 * force), Math.sin(a) * speed * 0.8, rng.range(0.008, 0.024), rng.range(1.8, 3.4), FLOOR_DUST);
    }
  }

  /** Stone that has stood for a long time beginning to move: grit runs out of its joints. */
  stir(position: THREE.Vector3, height: number, radius: number, side: Side, amount = 1): void {
    this.audio?.groan(position, amount);
    const rng = this.rng;
    const { dust, chips } = this.palettes[side];
    const n = Math.round(12 * amount);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = radius * rng.range(0.35, 0.62);
      const y = height * rng.range(0.42, 0.86);
      this.dust.emit(position.x + Math.cos(a) * r, y, position.z + Math.sin(a) * r, Math.cos(a) * 0.12, rng.range(-0.5, -0.1), Math.sin(a) * 0.12, {
        size: rng.range(0.018, 0.035),
        grow: rng.range(0.07, 0.15),
        life: rng.range(0.8, 1.6),
        alpha: rng.range(0.1, 0.22) * amount,
        color: dust,
        drag: 0.8,
        rise: -0.9,
      });
      if (i % 2 === 0) this.shards.emit(position.x + Math.cos(a) * r, y, position.z + Math.sin(a) * r, Math.cos(a) * rng.range(0.1, 0.5), rng.range(-0.2, 0.4), Math.sin(a) * rng.range(0.1, 0.5), rng.range(0.004, 0.011), rng.range(1.4, 2.6), rng.pick(chips));
    }
  }

  /** Something heavy cutting the air. */
  swing(position: THREE.Vector3, intensity: number): void {
    this.audio?.whoosh(position, intensity);
  }

  // ---------------------------------------------------------------- blows

  /**
   * A blow landing on a figure of `side`. `strength` 1 is a blow that breaks it. `metal` is
   * what struck, if it was not stone.
   */
  impact(point: THREE.Vector3, direction: THREE.Vector3, strength: number, side: Side, metal?: Metal): void {
    const rng = this.rng;
    const { dust, chips } = this.palettes[side];
    const dir = _d.copy(direction);
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
    dir.normalize();
    this.rig.addTrauma(0.22 + 0.5 * strength);
    this.audio?.impact(point, strength, metal);

    if (metal) {
      this.flash.position.copy(point).addScaledVector(dir, -0.25);
      this.flash.position.y += 0.2;
      this.flashLevel = Math.max(this.flashLevel, 0.45 + 1.05 * strength);
      const sparks = Math.round(6 + 16 * strength);
      for (let i = 0; i < sparks; i++) {
        randomUnit(rng, _r);
        const v = _r.multiplyScalar(rng.range(0.8, 5.5)).addScaledVector(dir, -rng.range(0.5, 3));
        v.y += rng.range(0.3, 2.2);
        this.sparks.emit(point.x, point.y, point.z, v.x, v.y, v.z, rng.range(0.0022, 0.0048), rng.range(0.16, 0.55), SPARK, rng.range(1.4, 3.6), 0.9, 1.4);
      }
    }

    // Stone thrown back off the surface and out along the blow.
    const bits = Math.round(14 + 54 * strength);
    for (let i = 0; i < bits; i++) {
      randomUnit(rng, _r);
      const back = rng.next() < 0.4 ? -rng.range(0.5, 2.4) : rng.range(0.8, 3 + 4 * strength);
      const v = _r.multiplyScalar(rng.range(0.5, 2.6)).addScaledVector(dir, back);
      v.y += rng.range(0.3, 2.6);
      this.shards.emit(point.x + rng.range(-0.07, 0.07), point.y + rng.range(-0.1, 0.1), point.z + rng.range(-0.07, 0.07), v.x, v.y, v.z, rng.range(0.007, 0.03) * (0.7 + 0.5 * strength), rng.range(2.4, 4.8), rng.pick(chips));
    }
    const puffs = Math.round(6 + 14 * strength);
    for (let i = 0; i < puffs; i++) {
      randomUnit(rng, _r);
      const v = _r.multiplyScalar(rng.range(0.3, 1.6)).addScaledVector(dir, rng.range(-0.7, 2.8));
      this.dust.emit(point.x, point.y, point.z, v.x, v.y + 0.3, v.z, {
        size: rng.range(0.04, 0.09),
        grow: rng.range(0.18, 0.42) * (0.7 + 0.5 * strength),
        life: rng.range(0.9, 2.0),
        alpha: rng.range(0.2, 0.42),
        color: dust,
        drag: 2.6,
        rise: -0.3,
      });
    }
  }

  /** A crack running through a figure. */
  crack(point: THREE.Vector3, strength: number, side: Side): void {
    this.audio?.crack(point, strength);
    this.rig.addTrauma(0.05 + 0.1 * strength);
    const rng = this.rng;
    const { dust, chips } = this.palettes[side];
    const n = Math.round(5 + 12 * strength);
    for (let i = 0; i < n; i++) {
      randomUnit(rng, _r);
      const r = rng.range(0.05, 0.28);
      const x = point.x + _r.x * r;
      const y = point.y + _r.y * r * 1.4;
      const z = point.z + _r.z * r;
      this.dust.emit(x, y, z, _r.x * 0.5, _r.y * 0.3 - 0.1, _r.z * 0.5, { size: 0.02, grow: rng.range(0.07, 0.17), life: rng.range(0.6, 1.3), alpha: rng.range(0.16, 0.34), color: dust, drag: 2, rise: -0.6 });
      this.shards.emit(x, y, z, _r.x * rng.range(0.4, 1.6), rng.range(0, 1.2), _r.z * rng.range(0.4, 1.6), rng.range(0.005, 0.015), rng.range(1.6, 3.2), rng.pick(chips));
    }
  }

  /**
   * A figure of `side` standing at `position`, `height` tall, coming apart: dust shaken out of
   * the whole of it. (The rubble makes its own as it lands.)
   */
  collapse(position: THREE.Vector3, height: number, direction: THREE.Vector3, side: Side): void {
    const rng = this.rng;
    const { dust, chips } = this.palettes[side];
    this.audio?.shatter(position);
    const dir = _d.copy(direction).setY(0);
    if (dir.lengthSq() > 1e-8) dir.normalize();
    const { x, z } = position;
    for (let i = 0; i < 34; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0, 0.3);
      const out = rng.range(0.3, 1.7);
      this.dust.emit(x + Math.cos(a) * r, rng.range(0.1, 0.95) * height, z + Math.sin(a) * r, Math.cos(a) * out + dir.x * 1.0, rng.range(-0.5, 0.5), Math.sin(a) * out + dir.z * 1.0, {
        size: rng.range(0.06, 0.13),
        grow: rng.range(0.28, 0.6),
        life: rng.range(1.4, 3.0),
        alpha: rng.range(0.16, 0.32),
        color: dust,
        drag: 2.0,
        rise: -0.4,
      });
    }
    for (let i = 0; i < 60; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.05, 0.3);
      randomUnit(rng, _r);
      const v = _r.multiplyScalar(rng.range(0.4, 2.4)).addScaledVector(dir, rng.range(0, 2.2));
      this.shards.emit(x + Math.cos(a) * r, rng.range(0.2, 1) * height, z + Math.sin(a) * r, v.x, v.y + rng.range(0, 1.6), v.z, rng.range(0.01, 0.036), rng.range(2.8, 6), rng.pick(chips));
    }
    this.after(0.5, () => this.rig.addTrauma(0.14));
  }

  /** A lump of a broken figure hitting something. `force` and `size` 0..1. */
  rubble(position: THREE.Vector3, force: number, size: number, side: Side): void {
    this.audio?.rubble(position, force, size);
    this.rig.addTrauma(0.16 * force * size);
    const rng = this.rng;
    const { dust, chips } = this.palettes[side];
    const n = Math.round(1 + 6 * force * (0.4 + size));
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, Math.PI * 2);
      const speed = rng.range(0.3, 1.5) * (0.4 + force);
      this.dust.emit(position.x, Math.max(0.03, position.y - 0.05), position.z, Math.cos(a) * speed, rng.range(0.05, 0.4), Math.sin(a) * speed, {
        size: rng.range(0.04, 0.08),
        grow: rng.range(0.16, 0.36) * (0.6 + size),
        life: rng.range(1.0, 2.2),
        alpha: rng.range(0.12, 0.26) * (0.5 + 0.5 * force),
        color: dust,
        drag: 2.8,
        rise: -0.02,
      });
      if (rng.next() < 0.6) this.shards.emit(position.x, position.y + 0.02, position.z, Math.cos(a) * speed, rng.range(0.5, 2) * force, Math.sin(a) * speed, rng.range(0.006, 0.018), rng.range(1.8, 3.6), rng.pick(chips));
    }
  }

  /** Rubble falling to dust. */
  crumble(position: THREE.Vector3, side: Side): void {
    this.audio?.crumble(position);
    const rng = this.rng;
    const { dust } = this.palettes[side];
    for (let i = 0; i < 4; i++) {
      const a = rng.range(0, Math.PI * 2);
      this.dust.emit(position.x + Math.cos(a) * 0.08, position.y + 0.03, position.z + Math.sin(a) * 0.08, Math.cos(a) * 0.25, rng.range(0.02, 0.2), Math.sin(a) * 0.25, {
        size: 0.05,
        grow: rng.range(0.18, 0.34),
        life: rng.range(1.2, 2.4),
        alpha: rng.range(0.1, 0.2),
        color: dust,
        drag: 2,
        rise: 0.03,
      });
    }
  }

  after(seconds: number, run: () => void): void {
    this.pending.push({ at: this.clock + seconds, run });
  }

  update(dt: number): void {
    this.clock += dt;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i].at <= this.clock) this.pending.splice(i, 1)[0].run();
    }
    this.flashLevel *= Math.exp(-dt * 18);
    if (this.flashLevel < 0.02) this.flashLevel = 0;
    this.flash.intensity = this.flashLevel;
    this.dust.update(dt);
    this.sparks.update(dt);
    this.shards.update(dt);
  }

  /** Whether there is any dust or spark to draw this frame. */
  get overlayActive(): boolean {
    return this.motes.visible || this.dust.alive + this.sparks.alive > 0;
  }

  /** Drop everything in flight (new game, undo). */
  clear(): void {
    this.pending.length = 0;
    this.owed = 0;
    this.flashLevel = 0;
    this.flash.intensity = 0;
    this.dust.clear();
    this.sparks.clear();
    this.shards.clear();
  }
}

const _d = new THREE.Vector3();
const _r = new THREE.Vector3();

/** A uniformly random direction. */
function randomUnit(rng: Rng, out: THREE.Vector3): THREE.Vector3 {
  const y = rng.range(-1, 1);
  const a = rng.range(0, Math.PI * 2);
  const r = Math.sqrt(1 - y * y);
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}
