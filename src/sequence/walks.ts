// The way each piece crosses the board when nobody is in its way.
import * as THREE from 'three';
import { leap, journey, march, near, rock, slide } from '../anim/gaits';
import { palm, REST, STILL, tool, type Score, type Spot } from '../anim/score';
import { grind, heave, into, linear, out, past, soft } from '../anim/track';
import type { Actor } from '../pieces/actor';
import type { PieceType } from '../pieces/kit';
import type { Scene } from './scene';

/** Facing the way it goes, unless backing away is the shorter turn. */
const along = (bearing: number): number => (Math.abs(bearing) > 1.9 ? bearing - Math.sign(bearing) * Math.PI : bearing);

/** Turn on the spot, stone grinding on stone. Returns when it faces that way. */
export function turnTo(s: Score, at: number, spin: number, rate = 2.6, ease = heave(0.5, 2)): number {
  const from = s.spin.last[0];
  const to = near(spin, from);
  const seconds = Math.abs(to - from) < 0.01 ? 0 : 0.22 + Math.abs(to - from) / rate;
  if (seconds > 0) s.spin.hold(Math.max(at, s.spin.end)).to(at + seconds, [to], ease);
  return at + seconds;
}

/** A pawn is rocked along on its base; the shield comes up and the mace swings with the step. */
function pawn(scene: Scene, s: Score, at: number, to: Spot, spin: number): number {
  scene.wake(s, at, 0.45);
  const { bearing } = journey(s, to);
  const t0 = turnTo(s, at + 0.12, along(bearing), 4);
  s.waist.to(at + 0.1, [0, 0, 0]).to(t0 + 0.2, [0, 0.07, 0]);
  s.neck.to(at + 0.05, [0, 0, 0]).to(at + 0.3, [0, -0.1, 0]);
  const t1 = march(s, t0 + 0.1, to);
  s.waist.hold(t1 - 0.12).to(t1 + 0.28, [0, 0, 0], past(1.4));
  s.neck.hold(t1).to(t1 + 0.35, [0, 0, 0]);
  return Math.max(t1 + 0.42, turnTo(s, t1 + 0.08, spin, 4));
}

/** A rook turns its slits the way it is going, breaks loose of the floor in jerks, runs, and stops dead. */
function rook(scene: Scene, s: Score, at: number, to: Spot, spin: number): number {
  scene.wake(s, at, 0.7);
  const { distance, bearing } = journey(s, to);
  const look = Math.abs(bearing) < 0.02 ? 0 : 0.18 + Math.abs(bearing) * 0.3;
  if (look) s.joint('eyes', at + 0.1, [0, 0, 0]).joint('eyes', at + 0.1 + look, [bearing, 0, 0], grind(4, 0.5));
  // Two heaves that hardly move it, then it goes.
  const [a0, l0] = s.here;
  const t = at + 0.12 + look;
  const inch = (d: number): Spot => [a0 + d * Math.cos(bearing), l0 + d * Math.sin(bearing)];
  slide(s, t, inch(0.05), { speed: 0.9, up: 0.08, down: 0.05, lean: 0.012 });
  slide(s, t + 0.2, inch(0.13), { speed: 1.1, up: 0.1, down: 0.05, lean: 0.016 });
  const t1 = slide(s, t + 0.42, to, { speed: 3.9, up: 0.75, down: 0.13, lean: 0.03 });
  const t2 = rock(s, t1 - 0.05, Math.min(0.085, 0.03 + distance * 0.015), bearing - s.spin.last[0], { knocks: 3 });
  if (look) s.joint('eyes', t1 + 0.12, [bearing, 0, 0], linear).joint('eyes', t1 + 0.12 + look, [0, 0, 0], grind(4, 0.5));
  return Math.max(t2, t1 + 0.12 + look, turnTo(s, t1 + 0.1, spin));
}

/** A bishop turns down its diagonal and glides, staff lifted clear, and sets the staff down when it is there. */
function bishop(scene: Scene, s: Score, at: number, to: Spot, spin: number): number {
  scene.wake(s, at, 0.4);
  const { bearing } = journey(s, to);
  const facing = along(bearing);
  const back = Math.abs(facing - bearing) > 1 ? -1 : 1;
  s.neck.to(at + 0.05, [0, 0, 0]).to(at + 0.32, [facing * 0.3, 0.04, 0]);
  s.carry('staff', at + 0.05, STILL, linear).carry('staff', at + 0.36, tool([-0.3, 1.25, 0.34], [-0.02, 1, 0.1], [0, 0, 1]));
  const t0 = turnTo(s, at + 0.16, facing, 3.4, soft);
  s.neck.hold(Math.max(at + 0.33, t0 - 0.2)).to(t0 + 0.1, [0, -0.03, 0]);
  s.waist.to(t0 - 0.05, [0, 0, 0]).to(t0 + 0.35, [0, 0.09 * back, 0]);
  const t1 = slide(s, t0 - 0.06, to, { speed: 3.5, up: 0.6, down: 0.55, lean: 0.035, smooth: true });
  s.waist.hold(t1 - 0.45).to(t1 + 0.1, [0, -0.02, 0]).to(t1 + 0.4, [0, 0, 0]);
  s.carry('staff', t1 + 0.02, tool([-0.3, 1.27, 0.34], [-0.02, 1, 0.08], [0, 0, 1])).carry('staff', t1 + 0.24, STILL, into(2.6));
  scene.at(t1 + 0.24, () => scene.tap(s, 'staff', 'staffFoot', 0.35));
  s.neck.to(t1 + 0.45, [0, 0, 0]);
  return Math.max(t1 + 0.5, turnTo(s, t1 + 0.12, spin, 3, soft));
}

/** A queen opens her hands and sweeps away at speed, and is still again at once. */
function queen(scene: Scene, s: Score, at: number, to: Spot, spin: number): number {
  scene.wake(s, at, 0.5);
  const { distance, bearing } = journey(s, to);
  const facing = along(bearing);
  s.neck.to(at + 0.05, [0, 0, 0]).to(at + 0.26, [facing * 0.45, -0.05, 0]);
  const t0 = turnTo(s, at + 0.12, facing, 4.2, soft);
  s.neck.hold(Math.max(at + 0.27, t0 - 0.15)).to(t0 + 0.1, [0, -0.08, 0]);
  const open = 0.36;
  for (const [h, x] of [['r', -1], ['l', 1]] as const) {
    s.hand(h, at + 0.1, REST, linear).hand(h, at + 0.1 + open, palm([x * 0.47, 1.12, 0.12], [x * 0.35, -0.85, 0.3], [x * -0.1, 0.45, 0.9]));
    s.fingers[h].to(at + 0.1, [1]).to(at + 0.1 + open, [0.55]);
  }
  s.waist.to(at + 0.1, [0, 0, 0]).to(t0 + 0.2, [0, -0.05, 0]);
  const t1 = slide(s, t0 - 0.04, to, { speed: 5.2, up: 0.62, down: 0.2, lean: 0.045 });
  const t2 = rock(s, t1 - 0.05, Math.min(0.07, 0.03 + distance * 0.008), bearing - facing, { knocks: 2 });
  s.waist.hold(t1 - 0.12).to(t1 + 0.06, [0, 0.07, 0], out(2)).to(t1 + 0.5, [0, 0, 0]);
  s.neck.hold(t1 - 0.1).to(t1 + 0.35, [0, 0, 0]);
  for (const h of ['r', 'l'] as const) {
    s.hand(h, t1 + 0.02, s.goal(h), linear).hand(h, t1 + 0.52, REST);
    s.fingers[h].hold(t1 + 0.1).to(t1 + 0.52, [1]);
  }
  return Math.max(t2, t1 + 0.54, turnTo(s, t1 + 0.1, spin, 3.2, soft));
}

/** A king takes his sword off its rest, heaves himself forward by the shoulders, twice, and sets it down again. */
function king(scene: Scene, s: Score, at: number, to: Spot, spin: number): number {
  scene.wake(s, at, 0.6);
  const { bearing } = journey(s, to);
  const facing = along(bearing);
  const back = Math.abs(facing - bearing) > 1 ? -1 : 1;
  s.neck.to(at + 0.05, [0, 0, 0]).to(at + 0.34, [facing * 0.4, 0.05, 0]);
  s.carry('sword', at + 0.1, STILL, linear).carry('sword', at + 0.42, tool([0, 1.31, 0.45], [0, -1, 0.1], [1, 0, 0]));
  const t0 = turnTo(s, at + 0.2, facing, 3.0);
  s.neck.hold(Math.max(at + 0.35, t0 - 0.1)).to(t0 + 0.15, [0, 0.02, 0]);
  const [a0, l0] = s.here;
  const mid: Spot = [(a0 + to[0]) / 2, (l0 + to[1]) / 2];
  s.waist.to(t0 + 0.02, [0, 0, 0]).to(t0 + 0.2, [0.1, -0.05 * back, 0]);
  const t1 = slide(s, t0 + 0.14, mid, { speed: 2.4, up: 0.32, down: 0.12, lean: 0.04 });
  s.waist.to(t1 - 0.02, [-0.1, 0.1 * back, 0], heave(0.6)).to(t1 + 0.16, [-0.1, -0.04 * back, 0]);
  rock(s, t1 - 0.06, 0.04, back < 0 ? Math.PI : 0, { knocks: 1 });
  const t2 = slide(s, t1 + 0.14, to, { speed: 2.4, up: 0.32, down: 0.12, lean: 0.04 });
  s.waist.to(t2 - 0.02, [0, 0.1 * back, 0], heave(0.6)).to(t2 + 0.34, [0, 0, 0]);
  const t3 = rock(s, t2 - 0.06, 0.05, back < 0 ? Math.PI : 0, { knocks: 3 });
  s.carry('sword', t2 + 0.16, tool([0, 1.33, 0.42], [0, -1, 0.08], [1, 0, 0])).carry('sword', t2 + 0.36, STILL, into(2.4));
  scene.at(t2 + 0.36, () => scene.tap(s, 'sword', 'swordTip', 0.7));
  s.neck.hold(t2).to(t2 + 0.35, [0, 0, 0]);
  return Math.max(t3, t2 + 0.5, turnTo(s, t2 + 0.1, spin, 3));
}

/** A knight rears, leaps over whatever is in between, and comes down with its whole weight. */
function knight(scene: Scene, s: Score, at: number, to: Spot, spin: number, over = 0): number {
  scene.wake(s, at, 0.7);
  const { bearing } = journey(s, to);
  const t0 = Math.max(turnTo(s, at + 0.1, bearing, 5, soft), at + 0.3);
  const t1 = rear(s, t0 - 0.12, 0.34);
  const land = leap(s, t1, to, Math.max(0.85, over / 0.86 + 0.12));
  fly(s, t1, land);
  const t2 = rock(s, land, 0.1, 0, { knocks: 3, quick: 0.05 });
  s.joint('neck', land + 0.4, [0, 0, 0]).joint('head', land + 0.42, [0, 0, 0]).joint('jaw', land + 0.3, [0, 0, 0]);
  return Math.max(t2, turnTo(s, land + 0.16, spin, 4, soft));
}

/** A horse gathers itself on the back of its base, forelegs up. Returns when it is about to go. */
export function rear(s: Score, at: number, seconds: number, high = 1): number {
  const e = heave(0.4, 2.2);
  s.lean.go(at, seconds, [0, -0.3 * high], e);
  s.turn('neck', at, seconds, [0, -0.14 * high, 0], e).turn('head', at, seconds, [0, -0.22 * high, 0], e).turn('jaw', at, seconds, [0, 0.16, 0]);
  s.turn('lLeg', at, seconds, [0, -1.15 * high, 0], e).turn('lHoof', at, seconds, [0, 1.2 * high, 0], e);
  s.turn('rLeg', at + 0.05, seconds - 0.05, [0, -0.8 * high, 0], e).turn('rHoof', at + 0.05, seconds - 0.05, [0, 1.35 * high, 0], e);
  return at + seconds;
}

/** Forelegs, neck and lean from a rear, through the air, to the landing at `land`. */
export function fly(s: Score, from: number, land: number): void {
  const half = (land - from) / 2;
  const mid = from + half;
  s.lean.go(from + 0.02, half - 0.02, [0, 0.1]).go(mid, half, [0, 0], into(2));
  s.turn('neck', from, half, [0, 0.12, 0]).turn('neck', mid, half, [0, 0.02, 0]).turn('neck', land, 0.1, [0, 0.3, 0], out(2));
  s.turn('head', from, half, [0, 0.05, 0]).turn('head', mid, half, [0, -0.1, 0]).turn('head', land, 0.12, [0, 0.16, 0], out(2));
  for (const [leg, reach] of [['l', -1.25], ['r', -1.1]] as const) {
    s.turn(`${leg}Leg`, from, half, [0, reach, 0]).turn(`${leg}Leg`, mid, half, [0, 0, 0], into(2.2));
    s.turn(`${leg}Hoof`, from, half, [0, 1.5, 0]).turn(`${leg}Hoof`, mid, half, [0, 0, 0], into(2.2));
  }
}

/** Cross from where it is to `to` and end up turned to `spin`. Returns when it stands there at rest. */
export function walk(scene: Scene, s: Score, at: number, to: Spot, spin: number, over = 0): number {
  const type: PieceType = s.actor.type;
  switch (type) {
    case 'p':
      return pawn(scene, s, at, to, spin);
    case 'r':
      return rook(scene, s, at, to, spin);
    case 'b':
      return bishop(scene, s, at, to, spin);
    case 'q':
      return queen(scene, s, at, to, spin);
    case 'k':
      return king(scene, s, at, to, spin);
    case 'n':
      return knight(scene, s, at, to, spin, over);
  }
}

/** Height of the tallest piece that stands in the way of `actor` between two places (0 if the way is clear). */
export function inTheWay(actors: readonly Actor[], actor: Actor, a: THREE.Vector3, b: THREE.Vector3, except?: Actor): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz || 1;
  let high = 0;
  for (const o of actors) {
    if (o === actor || o === except) continue;
    const u = Math.min(1, Math.max(0, ((o.root.position.x - a.x) * dx + (o.root.position.z - a.z) * dz) / len2));
    const d = Math.hypot(a.x + dx * u - o.root.position.x, a.z + dz * u - o.root.position.z);
    if (d < o.radius + actor.radius - 0.01) high = Math.max(high, o.height);
  }
  return high;
}

