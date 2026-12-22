// The knight: a horse the size of a horse, cut from one block, that can jump.
import * as THREE from 'three';
import { leap, rock } from '../../anim/gaits';
import type { Score } from '../../anim/score';
import { heave, into, out, soft } from '../../anim/track';
import { squareCentre } from '../../game/squares';
import type { Fight } from '../fight';
import { fly, inTheWay, rear } from '../walks';

/** How high it has to go to clear whatever stands between, metres. */
function height(f: Fight, clear = 0): number {
  const from = squareCentre(f.event.from);
  const to = squareCentre(f.event.to);
  return Math.max(0.85, clear, inTheWay(f.stage.cast.living(), f.attacker, from, to, f.victim) / 0.86 + 0.12);
}

function settle(s: Score, at: number): number {
  s.lean.go(at, 0.3, [0, 0]);
  for (const p of ['neck', 'head', 'jaw', 'lLeg', 'rLeg', 'lHoof', 'rHoof']) s.turn(p, at, 0.45, [0, 0, 0]);
  return at + 0.5;
}

/** Up on the back of its base, forelegs drawn up. */
function up(s: Score, at: number, seconds: number, high: number): number {
  const e = heave(0.45, 2);
  s.lean.go(at, seconds, [0, -0.36 * high], e);
  s.turn('neck', at, seconds, [0, -0.13 * high, 0], e).turn('head', at, seconds, [0, -0.22 * high, 0], e).turn('jaw', at, seconds * 0.8, [0, 0.18, 0]);
  s.turn('lLeg', at, seconds, [0, -1.75 * high, 0], e).turn('lHoof', at, seconds, [0, 1.2, 0], e);
  s.turn('rLeg', at + 0.04, seconds - 0.04, [0, -1.45 * high, 0], e).turn('rHoof', at + 0.04, seconds - 0.04, [0, 1.45, 0], e);
  return at + seconds;
}

/** Both forefeet out and down, `seconds` to the blow; `deep` is how far they carry through. */
function down(s: Score, hit: number, seconds: number, deep: number, reach = 0): void {
  s.lean.go(hit - seconds, seconds, [0, 0.14 + reach], into(2.2));
  s.turn('neck', hit - seconds, seconds, [0, 0.26, 0], into(2)).turn('head', hit - seconds, seconds, [0, 0.12, 0], into(2));
  s.turn('lLeg', hit - seconds, seconds, [0, -1.34, 0], into(1.8)).turn('lHoof', hit - seconds, seconds, [0, 0.12, 0], into(1.8));
  s.turn('rLeg', hit - seconds, seconds, [0, -1.22, 0], into(1.8)).turn('rHoof', hit - seconds, seconds, [0, 0.08, 0], into(1.8));
  s.lean.go(hit, 0.16, [0, 0.14 + reach + 0.1 * deep], out(2));
  s.turn('lLeg', hit, 0.16, [0, -1.34 + 0.75 * deep, 0], out(1.7)).turn('rLeg', hit, 0.16, [0, -1.22 + 0.7 * deep, 0], out(1.7));
  s.turn('neck', hit, 0.18, [0, 0.36, 0], out(2)).turn('head', hit, 0.18, [0, 0.26, 0], out(2));
}

/** Comes down in front of it, rears, and beats it to pieces with its feet. */
export function trample(f: Fight): number {
  const { a, aim, scene, stage, victim } = f;
  const y = Math.min(1.05, aim.chest);
  f.standFor(0.86, y, 0.05);
  const reach = Math.min(0.14, f.short(0.86, y, 0.05) * 0.9);
  const set = f.begin(4.5);
  f.notice(0.2);
  // It lands before it, and the board jumps.
  const t0 = rear(a, set - 0.05, 0.34);
  const near = f.distance - f.gap;
  const land = leap(a, t0, [near, 0], height(f));
  fly(a, t0, land);
  f.shoot(Math.max(0.55, land - 0.85), 'wide', { top: 2.75 });
  scene.at(land, () => f.victim.root && stage.fx.knock(f.middle(0), victim.radius, victim.heft, 0.6));
  rock(f.v, land + 0.02, 0.055, Math.PI, { knocks: 3 });
  rock(a, land, 0.07, 0, { knocks: 2, quick: 0.05 });
  f.brace(land + 0.25);

  const top1 = up(a, land + 0.5, 0.55, 0.92);
  const h1 = top1 + 0.12 + 0.15;
  down(a, h1, 0.15, 0.55, reach);
  const feet = (): THREE.Vector3 => f.attacker.point('lFoot', 'lHoof').add(f.attacker.point('rFoot', 'rHoof')).multiplyScalar(0.5);
  f.blow(h1, { with: feet, dir: [0, -0.5, 1], strength: 0.68, crack: 0.75, body: true });
  f.stagger(h1, { push: 0.14, lean: 0.17, bow: 0.3 });
  f.disarm(h1 + 0.02, [1.2, 0.6, 1.9]);
  f.strain(h1 + 0.4, aim.waist, 'root', 0.7, 0.6);

  // Again, higher, and this time with all its weight behind the feet.
  const top2 = up(a, h1 + 0.42, 0.8, 1.16);
  const h2 = top2 + 0.36 + 0.17;
  a.lean.go(top2 + 0.02, 0.34, [0, -0.45]);
  f.shoot(h1 + 0.62, 'hero', { top: 2.7 });
  f.shoot(h2 - 0.42, 'kill', { top: Math.max(2.5, victim.height + 0.2), from: -16 });
  const [x] = a.here;
  a.moves.push((t, g) => {
    // The whole horse goes forward and up with the blow, and drops into it.
    const u = (t - (h2 - 0.3)) / 0.46;
    if (u <= 0) return;
    g.ahead += 0.2 * soft(Math.min(1, u * 1.4));
    if (u < 1) g.up += 0.34 * 4 * u * (1 - u);
  });
  a.here = [x + 0.2, 0];
  down(a, h2, 0.17, 1, reach);
  f.kill(
    h2,
    feet,
    () => {
      const p = feet();
      stage.fx.impact(p, f.world([0, -0.6, 1]), 1, victim.side);
      stage.shatter.shatter(victim, { point: p, direction: f.world([0, -0.45, 1]), power: 6.2, burst: 0.5, wave: 0.06, coarse: 0.4 });
    },
    { collapse: [0, 0, 0.8] },
  );
  scene.at(h2 + 0.16, () => scene.shake(f.middle(0), 0.9));
  settle(a, h2 + 0.75);

  const on = h2 + 1.1;
  f.shoot(on + 0.02, 'after', { top: 2.35, lead: 0.5 });
  const end = f.claim(on);
  // A toss of the head.
  a.turn('neck', end - 0.1, 0.22, [0, -0.1, 0]).turn('head', end - 0.1, 0.22, [0, -0.24, 0]).turn('head', end + 0.14, 0.2, [0, 0.12, 0]);
  return settle(a, end + 0.34);
}

/** Leaves the board altogether, and comes down on top of it. */
export function descend(f: Fight): number {
  const { a, aim, scene, stage, victim, v } = f;
  f.gap = Math.min(f.distance, f.least + 0.25);
  const set = f.begin(4.5);
  f.notice(0.15);
  // It stamps, once and again, and the whole board feels it.
  let t = set;
  for (const high of [0.45, 0.62]) {
    const top = up(a, t, 0.34, high);
    down(a, top + 0.17, 0.12, 0.3);
    const hit = top + 0.17;
    a.lean.go(hit - 0.12, 0.12, [0, 0], into(2));
    scene.at(hit, () => {
      const p = f.attacker.root.position.clone();
      stage.fx.slam(p, f.attacker.radius, 0.35 + 0.3 * high);
      scene.shake(p, 0.4 + high * 0.3);
    });
    t = hit + 0.12;
  }
  // It gathers itself.
  const t0 = up(a, t, 0.62, 1.0);
  f.shoot(Math.max(0.5, set - 0.05), 'wide', { top: 3.2, lead: -Math.min(1.2, f.distance - f.gap) });
  const go = t0 + 0.24;
  const apex = height(f, victim.height + 0.8);
  const to = a.spot(squareCentre(f.event.to));
  const land = leap(a, go, to, apex, 0.96);
  fly(a, go, land);
  // It lets go of the floor with a stamp.
  scene.at(go, () => {
    stage.fx.slam(f.attacker.root.position.clone().setY(0), f.attacker.radius, 0.45);
  });
  // The other one follows it up with its eyes.
  v.nod(go + 0.15, 0.4, [0, -0.38, 0]).bend(go + 0.15, 0.45, [0, -0.14, 0]);
  const half = (land - go) / 2;
  // On the way down its base meets the crown: up = 4 a k (1 - k).
  const k = 0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - (aim.crown + 0.02) / apex));
  const h = go + 2 * half * k;
  scene.during(go, land, (t) => {
    const u = t / (land - go);
    stage.cinema.lift(4 * apex * u * (1 - u) * 0.5);
  });
  scene.at(land, () => stage.cinema.lift(0));
  f.shoot(h - 0.4, 'kill', { top: Math.max(3.1, victim.height + 1.0), from: -18, lead: 0.4 });
  f.kill(
    h,
    // The part of its base that is nearest over the victim.
    () => {
      const p = f.attacker.root.position.clone();
      return p.add(f.middle(p.y).sub(p).clampLength(0, f.attacker.radius));
    },
    () => {
      const p = f.middle(aim.crown);
      stage.fx.impact(p, new THREE.Vector3(0, -1, 0), 1, victim.side);
      stage.shatter.shatter(victim, { point: p, direction: new THREE.Vector3(0, -1, 0), power: 4.4, burst: 1.25, wave: 0.1, coarse: 0.34 });
    },
    { collapse: [0, 0, 0] },
  );
  scene.at(land, () => {
    stage.shatter.strike(f.middle(0.1), 0.55, 4.2);
  });
  scene.at(h, () => stage.shatter.setPusher(f.attacker));
  scene.at(land + 0.5, () => stage.shatter.setPusher(null));
  scene.tl.onAbort(() => stage.shatter.setPusher(null));
  const still = rock(a, land, 0.12, 0, { knocks: 3, quick: 0.05 });
  // It stands in the dust and shakes its head.
  a.turn('neck', land + 0.5, 0.3, [0.12, -0.08, 0]).turn('head', land + 0.5, 0.26, [0.2, -0.2, 0.1]).turn('jaw', land + 0.5, 0.2, [0, 0.16, 0]);
  a.turn('head', land + 0.8, 0.26, [-0.2, 0.1, -0.08]).turn('neck', land + 0.82, 0.3, [-0.1, 0.05, 0]);
  f.shoot(land + 0.75, 'after', { top: 2.35, lead: f.gap });
  return Math.max(still, settle(a, land + 1.3));
}
