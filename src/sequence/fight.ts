import * as THREE from 'three';
import { journey, march, near, rock, slide } from '../anim/gaits';
import { hold, palm, tool, type Score, type Spot } from '../anim/score';
import { grind, heave, out, soft, type Vec } from '../anim/track';
import type { Metal } from '../audio/audio';
import type { MoveEvent } from '../chess/game';
import type { Angle } from '../cinema/cinema';
import { squareCentre, yawTowards } from '../game/squares';
import type { Actor } from '../pieces/actor';
import type { PieceType } from '../pieces/kit';
import { frontAt, HEIGHTS, HELD, LOST, nearest, type Heights, type Touch } from './figures';
import type { Stage } from './moves';
import { Scene } from './scene';
import { turnTo } from './walks';

/** What a weapon touched when it landed: kept so that the choreography can be checked by numbers. */
export interface Contact {
  time: number;
  /** Metres between the weapon and the stone it was meant to hit. */
  gap: number;
  height: number;
}

/** What lands: a mark carried by a part, an edge between two marks of a part, or any point. */
export type Weapon = [mark: string, part: string] | [from: string, to: string, part: string] | (() => THREE.Vector3);

export interface Blow {
  with: Weapon;
  /** Which way it is going, from the attacker's side of things: to its left, up, ahead. */
  dir: Vec;
  /** 1 is a blow that breaks a figure. */
  strength: number;
  metal?: Metal;
  /** How far the crack it opens runs, metres. */
  crack?: number;
  /** Only the body counts, not an arm or a shield that happens to be nearer. */
  body?: boolean;
  then?: (touch: Touch) => void;
}

/**
 * Two pieces face to face. The scene is laid out along the line between their squares: the
 * attacker's `ahead` runs towards its victim and the victim's runs back towards the attacker,
 * so an attack is written once and works from any direction. The victim always turns to face
 * what is coming for it.
 */
export class Fight {
  readonly scene: Scene;
  /** The attacker's part and the victim's. */
  readonly a: Score;
  readonly v: Score;
  readonly by: PieceType;
  readonly on: PieceType;
  readonly attacker: Actor;
  readonly victim: Actor;
  /** Heights on the victim. */
  readonly aim: Heights;
  /** Metres between the two squares. */
  readonly distance: number;
  /** The nearest their bases can stand, centre to centre. */
  readonly least: number;
  /** How far apart they stand to fight, centre to centre. */
  gap: number;
  readonly contacts: Contact[] = [];

  constructor(
    readonly stage: Stage,
    readonly event: MoveEvent,
  ) {
    const attacker = stage.cast.at(event.from);
    const victim = stage.cast.at(event.capturedSquare!);
    if (!attacker || !victim) throw new Error(`nobody to fight on ${event.from} or ${event.capturedSquare}`);
    this.attacker = attacker;
    this.victim = victim;
    this.by = attacker.type;
    this.on = victim.type;
    this.aim = HEIGHTS[victim.type];
    const from = squareCentre(event.from);
    const to = squareCentre(event.capturedSquare!);
    const heading = yawTowards(from, to);
    this.scene = new Scene(stage);
    this.a = this.scene.cast(attacker, heading);
    this.v = this.scene.cast(victim, near(heading + Math.PI, 0));
    this.distance = from.distanceTo(to);
    this.least = attacker.radius + victim.radius + 0.03;
    this.gap = Math.min(this.distance, this.least + 0.12);
  }

  /** The victim's axis, as a place in the attacker's scene. */
  get post(): Spot {
    return [this.distance, 0];
  }

  /** How far in front of the attacker the victim's surface is at a height, once they stand `gap` apart. */
  surface(height: number): number {
    return this.gap - frontAt(this.victim.template, height);
  }

  /**
   * Stand so that a weapon that reaches `reach` metres ahead at `height` bites `bite` metres
   * into the victim. Never nearer than the bases allow, nor farther than the squares are.
   */
  standFor(reach: number, height: number, bite = 0.05): number {
    const want = reach + frontAt(this.victim.template, height) - bite;
    this.gap = Math.min(this.distance, Math.max(this.least, want));
    return this.gap;
  }

  /** What is left to make up by leaning in, metres, once `standFor` has done what it can. */
  short(reach: number, height: number, bite = 0.05): number {
    return Math.max(0, this.gap - (reach + frontAt(this.victim.template, height) - bite));
  }

  // ---------------------------------------------------------------- before

  /** Turn the head (or whatever a design looks with) by an angle from straight ahead. */
  look(s: Score, at: number, angle: number, seconds = 0.34, bow = 0): void {
    const a = Math.max(-1.15, Math.min(1.15, angle));
    if (s.actor.type === 'r') s.turn('eyes', at, seconds + 0.1, [angle, 0, 0], grind(4, 0.5));
    else if (s.actor.type === 'n') s.turn('neck', at, seconds, [a * 0.35, bow * 0.5, 0]).turn('head', at, seconds, [a * 0.45, bow, 0]);
    else s.neck.go(at, seconds, [a, bow, 0], heave(0.45, 2));
  }

  /** The attacker wakes, finds its victim and turns to it. Returns when it is ready to set off. */
  begin(rate = 3.4): number {
    const { a, scene } = this;
    scene.wake(a, 0, 1);
    const spin = a.spin.last[0];
    if (Math.abs(spin) < 0.05) {
      this.look(a, 0.12, 0, 0.3, 0.06);
      return 0.42;
    }
    this.look(a, 0.08, -spin, 0.3);
    const t = turnTo(a, 0.3, 0, rate);
    this.look(a, Math.max(0.42, t - 0.4), 0, 0.4);
    return t;
  }

  /** The victim wakes, looks round, and turns to face what is coming. Returns when it does. */
  notice(at: number, rate = 3.0): number {
    const { v, scene } = this;
    scene.wake(v, at, 0.8);
    const spin = v.spin.last[0];
    if (Math.abs(spin) < 0.05) {
      this.look(v, at + 0.12, 0, 0.3, 0.05);
      return at + 0.45;
    }
    this.look(v, at + 0.08, -spin, 0.34);
    const t = turnTo(v, at + 0.34, 0, rate);
    this.look(v, Math.max(at + 0.45, t - 0.4), 0, 0.4);
    return t;
  }

  /** The attacker closes in to `gap`, each design in its own way. Returns when it is there. */
  approach(at: number, gap = this.gap): number {
    const { a } = this;
    const to: Spot = [this.distance - gap, 0];
    const { distance } = journey(a, to);
    if (distance < 0.03) {
      a.here = to;
      if (distance > 0) a.moves.push((t, g) => void (g.ahead += (this.distance - gap) * soft(Math.min(1, Math.max(0, (t - at) / 0.3)))));
      return at + 0.05;
    }
    return this.go(at, to);
  }

  /** The attacker crosses to a place by its own way of moving, without ceremony. Returns when it is there. */
  go(at: number, to: Spot, hurry = 1): number {
    const { a } = this;
    const { distance } = journey(a, to);
    if (distance < 0.02) return at;
    switch (this.by) {
      case 'p':
        return march(a, at, to, { beat: 0.25 / hurry });
      case 'k': {
        // In heaves, no longer than a square each.
        const n = Math.max(1, Math.round(distance / 0.8));
        const [x, y] = a.here;
        let t = at;
        for (let i = 1; i <= n; i++) {
          a.waist.go(t, 0.14, [0.08, -0.05, 0]);
          t = slide(a, t + 0.08, [x + ((to[0] - x) * i) / n, y + ((to[1] - y) * i) / n], { speed: 2.5 * hurry, up: 0.28, down: 0.1, lean: 0.04 });
          a.waist.go(t - 0.2, 0.2, [-0.06, 0.1, 0], heave(0.6));
        }
        rock(a, t - 0.05, 0.04, 0, { knocks: 2 });
        a.waist.go(t + 0.02, 0.25, [0, 0, 0]);
        return t;
      }
      case 'b':
        return slide(a, at, to, { speed: 3.6 * hurry, up: 0.5, down: 0.45, lean: 0.035, smooth: true });
      case 'q': {
        const t = slide(a, at, to, { speed: 5 * hurry, up: 0.55, down: 0.2, lean: 0.045 });
        rock(a, t - 0.05, 0.035, 0, { knocks: 2 });
        return t;
      }
      default: {
        const t = slide(a, at, to, { speed: 3.8 * hurry, up: 0.6, down: 0.12, lean: 0.03 });
        rock(a, t - 0.05, 0.04, 0, { knocks: 2 });
        return t;
      }
    }
  }

  /** The victim braces itself, each design in its own way. */
  brace(at: number): void {
    const { v } = this;
    switch (this.on) {
      case 'p':
        v.bring('shield', at, 0.32, tool([0.03, 0.93, 0.34], [0, -1, 0.06], [0, 0.05, 1]), heave(0.4, 2));
        v.waist.go(at, 0.32, [0, 0.08, 0]);
        v.neck.go(at, 0.32, [0, 0.06, 0]);
        break;
      case 'b':
        // (Across its body and upright, or the crook hangs in the attacker's face.)
        v.bring('staff', at, 0.42, tool([-0.15, 1.2, 0.37], [-0.66, 0.74, -0.1], [0, 0, 1]));
        v.bring('l', at, 0.42, hold('staff', -0.3)).fingers.l.go(at, 0.42, [2]);
        v.waist.go(at, 0.4, [-0.18, -0.03, 0]);
        break;
      case 'q':
        for (const [h, x] of [['r', -1], ['l', 1]] as const) {
          v.bring(h, at, 0.4, palm([x * 0.24, 1.52, 0.44], [x * 0.1, 0.96, 0.2], [x * 0.08, -0.15, 1]));
          v.fingers[h].go(at, 0.4, [0.5]);
        }
        v.waist.go(at, 0.4, [0, -0.09, 0]);
        break;
      case 'n':
        v.turn('neck', at, 0.4, [0, -0.12, 0]).turn('head', at, 0.4, [0, -0.2, 0]).turn('jaw', at, 0.3, [0, 0.16, 0]);
        break;
      default:
        // A tower draws itself together.
        v.turn('eyes', at, 0.3, [0.1, 0, 0], grind(2, 0.5)).turn('eyes', at + 0.32, 0.3, [0, 0, 0], grind(2, 0.5));
    }
  }

  // ---------------------------------------------------------------- blows

  /** A direction given from the attacker's side (to its left, up, ahead), in the world. */
  world([left, up, ahead]: Vec, into = new THREE.Vector3()): THREE.Vector3 {
    const s = Math.sin(this.a.bearing);
    const c = Math.cos(this.a.bearing);
    return into.set(s * ahead + c * left, up, c * ahead - s * left);
  }

  /** The victim's centre line at a height, as it stands now. */
  middle(height: number): THREE.Vector3 {
    return this.victim.root.position.clone().setY(height);
  }

  /** Where a weapon and the victim are nearest to each other at this moment; it is noted as a contact. */
  touch(weapon: Weapon, body = false): Touch {
    const { attacker, victim, scene } = this;
    let touch: Touch;
    if (typeof weapon === 'function') touch = nearest(victim, weapon(), body);
    else if (weapon.length === 2) touch = nearest(victim, attacker.point(weapon[0], weapon[1]), body);
    else {
      const a = attacker.point(weapon[0], weapon[2]);
      const b = attacker.point(weapon[1], weapon[2]);
      touch = nearest(victim, a, body);
      for (let i = 1; i <= 16; i++) {
        const t = nearest(victim, a.clone().lerp(b, i / 16), body);
        if (t.gap < touch.gap) touch = t;
      }
    }
    this.contacts.push({ time: +scene.time.toFixed(2), gap: +touch.gap.toFixed(3), height: +touch.at.y.toFixed(2) });
    return touch;
  }

  /** A weapon lands on the victim: chips, sparks, sound, and a crack that runs from the place. */
  blow(at: number, b: Blow): void {
    const { scene, stage, victim } = this;
    scene.at(at, () => {
      const touch = this.touch(b.with, b.body);
      stage.fx.impact(touch.at, this.world(b.dir), b.strength, victim.side, b.metal);
      if (b.crack) this.crack(touch, b.crack);
      b.then?.(touch);
    });
  }

  /** Open a crack at a touched place, running outward for a moment. */
  crack(touch: Touch, reach: number, seconds = 0.3): void {
    const { scene, victim } = this;
    const c = victim.crack(touch.at, touch.part, 0.02);
    const from = scene.time;
    scene.later(from, from + seconds, (u) => {
      c.w = reach * (0.35 + 0.65 * out(2)(u));
    });
  }

  /** Cracks running through the victim from a height on its body, with their noise. */
  strain(at: number, height: number, part: string, reach: number, strength = 0.6, side = 0): void {
    const { scene, stage, victim } = this;
    scene.at(at, () => {
      const s = Math.sin(victim.heading + side);
      const c = Math.cos(victim.heading + side);
      const p = this.middle(height).add(new THREE.Vector3(s * 0.2, 0, c * 0.2));
      const touch = nearest(victim, p, true);
      this.crack({ ...touch, part: victim.rig.has(part) ? part : touch.part }, reach);
      stage.fx.crack(touch.at, strength, victim.side);
    });
  }

  /**
   * The victim is driven back by a blow: it slides, rocks on its base, and its upper body is
   * thrown the way the blow went. `side` is where to (0 straight back, positive to its own left).
   */
  stagger(at: number, o: { push?: number; lean?: number; side?: number; twist?: number; bow?: number; tilt?: number } = {}): number {
    const { v } = this;
    const { push = 0.12, lean = 0.13, side = 0, twist = 0, bow = 0.22, tilt = 0 } = o;
    if (push > 0) {
      const [x, y] = v.here;
      slide(v, at, [x - push * Math.cos(side), y + push * Math.sin(side)], { speed: 1.9, up: 0.03, down: 0.16 });
    }
    const still = rock(v, at, lean, Math.PI - side, { knocks: 3, quick: 0.05 });
    v.bend(at, 0.08, [twist, -bow, tilt], out(2.4)).bend(at + 0.12, 0.5, [twist * 0.45, -bow * 0.1, tilt * 0.3]);
    // The head is left behind for a moment, then follows.
    v.nod(at, 0.07, [-twist * 0.5, bow * 1.3, -tilt], out(2)).nod(at + 0.09, 0.4, [twist * 0.3, 0.05, tilt * 0.4]);
    return still;
  }

  /**
   * A hard blow costs the victim something: it flies off at `dir` (to the attacker's left, up,
   * ahead, metres per second), turning over as it goes. By default whatever this design loses first.
   */
  disarm(at: number, dir: Vec, ...lost: string[][]): void {
    const { scene, stage, v, victim } = this;
    const things = (lost.length ? lost : [LOST[this.on]]).filter((parts) => parts.length > 0);
    if (!things.length) return;
    scene.at(at, () => {
      things.forEach((parts, i) => {
        const k = 1 - 0.3 * i;
        stage.shatter.drop(victim, { parts, motion: (_p, o) => this.world([dir[0] * k, dir[1], dir[2] * k], o), spin: this.world([dir[2] * 1.8, 0.8 - 2 * i, -dir[0] * 1.8]), tough: 6 });
      });
    });
    if (!things.flat().some((part) => HELD[this.on].includes(part)) || this.on === 'p') return;
    // Its hands are empty: the one that was struck goes wide, and both come up against the next.
    const { x, y } = victim.template.marks.lShoulder;
    v.bring('r', at, 0.16, palm([-x - 0.3, y - 0.14, 0.18], [-0.75, 0.3, 0.55], [0.3, -0.3, 0.9]), out(2));
    v.bring('r', at + 0.34, 0.42, palm([-x - 0.1, y + 0.03, 0.38], [-0.18, 0.95, 0.2], [0.05, -0.15, 1]));
    v.bring('l', at + 0.05, 0.36, palm([x + 0.02, y + 0.09, 0.36], [0.1, 0.96, 0.2], [0, -0.15, 1]));
    v.fingers.r.go(at, 0.14, [0.1]).go(at + 0.4, 0.3, [0.45]);
    v.fingers.l.go(at, 0.3, [0.4]);
  }

  /** A hand has it by the throat: what it held falls to the floor, and its own go to the arm that holds it. */
  choke(at: number, until: number): void {
    const { scene, stage, v, victim, on, aim } = this;
    if (HELD[on].length) scene.at(at + 0.16, () => stage.shatter.drop(victim, { parts: HELD[on], motion: (_p, o) => this.world([0.5, 0.2, -0.1], o), spin: this.world([0.3, 0.4, -1.1]), tough: 8 }));
    if (on === 'r') return;
    if (on === 'n') {
      // A horse kicks.
      for (let t = at + 0.3, i = 0; t < until - 0.3; t += 0.19, i++) {
        v.turn(i % 2 ? 'lLeg' : 'rLeg', t, 0.17, [0, -0.95, 0]).turn(i % 2 ? 'rLeg' : 'lLeg', t, 0.19, [0, -0.2, 0]);
      }
      return;
    }
    const front = frontAt(victim.template, aim.neck);
    for (const [h, x] of [['r', -1], ['l', 1]] as const) {
      if (on === 'p' && h === 'l') continue;
      v.bring(h, at + 0.12, 0.26, palm([x * 0.075, aim.neck - 0.05, front + 0.17], [-x * 0.1, 0.75, 0.6], [-x, 0.1, 0.1]), out(2));
      v.fingers[h].go(at + 0.12, 0.2, [0.3]).go(at + 0.34, 0.12, [1.6]);
    }
    // It struggles, and less and less.
    for (let t = at + 0.75, i = 1; t < until - 0.35; t += 0.3, i++) v.waist.go(t, 0.27, [(i % 2 ? 0.24 : -0.24) / i ** 0.4, 0.1, (i % 2 ? -0.09 : 0.09) / i ** 0.4]);
  }

  /** The blow that ends it: `weapon` is what lands (none, if it is the floor that breaks it). */
  kill(at: number, weapon: Weapon | null, how: () => void, o: { grand?: boolean; collapse?: Vec | null } = {}): void {
    const { scene, stage, victim, v } = this;
    scene.tl.marks.hit = at;
    scene.at(at, () => {
      if (weapon) this.touch(weapon);
      stage.cast.detach(victim);
      how();
      if (o.collapse !== null) stage.fx.collapse(victim.root.position, victim.height, this.world(o.collapse ?? [0, 0, 1]), victim.side);
      stage.slowMotion(o.grand);
    });
    scene.dismiss(v, at + 2.5);
  }

  // ---------------------------------------------------------------- after

  /** The attacker shoulders through what is left and stands where the move ends. Returns when it is there. */
  claim(at: number, hurry = 0.85): number {
    const { scene, stage, a, attacker } = this;
    const to = a.spot(squareCentre(this.event.to));
    scene.at(at, () => stage.shatter.setPusher(attacker, true));
    const there = this.go(at, to, hurry);
    scene.at(there, () => stage.shatter.setPusher(null));
    scene.tl.onAbort(() => stage.shatter.setPusher(null));
    return there;
  }

  // ---------------------------------------------------------------- filming

  /**
   * Cut to an angle on the pair as they stand to fight. `top` is the highest thing to keep in
   * the picture; `from` asks for a side of the pair to see it from, in degrees (positive is
   * over the attacker's shoulder, negative over the victim's).
   */
  shoot(at: number, angle: Angle, o: { top?: number; bokeh?: number; lead?: number; from?: number } = {}): void {
    const { scene, a, v, attacker, victim } = this;
    scene.film(at, angle, () => ({
      a: a.world([this.distance - this.gap + (o.lead ?? 0), 0]),
      b: v.world([0, 0]),
      tall: [attacker.height, victim.height],
      top: o.top ?? Math.max(attacker.height, victim.height) + 0.35,
      from: o.from,
      bokeh: o.bokeh,
      with: [attacker, victim],
    }));
  }
}
