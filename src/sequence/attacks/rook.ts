// The rook: a tower with a ram behind its gate, and a great deal of weight above it.
import * as THREE from 'three';
import { rock, slide } from '../../anim/gaits';
import { grind, heave, into, linear, out, soft } from '../../anim/track';
import type { Fight } from '../fight';

const UP = 0.42;
const OUT = 0.42;
/** How far ahead of the tower's axis the ram's head is at rest. */
const RAM = 0.225;

function gate(f: Fight, at: number, open: boolean): number {
  const s = f.a;
  f.scene.at(at, () => f.stage.fx.audio?.gate(f.attacker.root.position, open));
  if (open) s.shift('gate', at, 0.5, [0, UP, 0], grind(8, 0.9));
  else s.shift('gate', at, 0.24, [0, 0, 0], into(2));
  return at + (open ? 0.5 : 0.24);
}

/** The gate goes up and the ram comes out: once to stop it, once more to go through it. */
export function ram(f: Fight): number {
  const { a, aim, scene, stage, victim } = f;
  const y = 0.5;
  f.standFor(RAM + OUT + 0.16, y, 0.04);
  const D = f.gap;
  const set = f.begin(2.8);
  f.notice(0.3);
  // It stops short, and shows what it has.
  const stand = Math.min(f.distance, D + 0.42);
  const there = f.approach(set, stand);
  f.shoot(Math.max(0.5, there - 1.0), 'wide', { top: 2.45, lead: -0.2 });
  f.brace(there - 0.2);
  const open = gate(f, there + 0.1, true);
  a.turn('eyes', there + 0.1, 0.4, [0, 0, 0]);

  // One.
  const at1 = f.distance - D;
  const h1 = open + 0.24 + 0.2;
  a.lean.go(open - 0.05, 0.28, [0, -0.05]);
  slide(a, h1 - 0.2, [at1, 0], { speed: 3.4, up: 0.17, down: 0.03 });
  a.shift('ram', h1 - 0.1, 0.1, [0, 0, OUT], into(2));
  a.lean.go(h1 - 0.12, 0.12, [0, 0.05], into(2)).go(h1 + 0.02, 0.24, [0, 0], out(2));
  f.blow(h1, { with: ['ram', 'ram'], dir: [0, 0.05, 1], strength: 0.72, metal: 'ram', crack: 0.75, body: true });
  f.stagger(h1, { push: 0.24, lean: 0.2, bow: -0.16 });
  f.disarm(h1 + 0.02, [1.3, 1.5, 2.2]);
  rock(a, h1 + 0.05, 0.04, Math.PI, { knocks: 2 });
  f.strain(h1 + 0.36, aim.waist, 'torso', 0.65, 0.6);
  a.shift('ram', h1 + 0.2, 0.4, [0, 0, 0.06], soft);

  // Two: right back, for a run at it.
  const back = Math.max(-0.12, at1 - 0.72);
  const w2 = h1 + 0.5;
  const away = slide(a, w2, [back, 0], { speed: 1.5, up: 0.2, down: 0.2, lean: 0.02 });
  a.lean.go(away - 0.12, 0.62, [0, -0.1], heave(0.4, 2));
  a.turn('eyes', away - 0.1, 0.24, [0.14, 0, 0], grind(2, 0.6)).turn('eyes', away + 0.2, 0.2, [0, 0, 0], grind(2, 0.6));
  const gone = away + 0.62;
  // The victim stands a push farther off than before.
  const reach = f.distance + 0.24 - (RAM + OUT) - 0.22;
  const run = reach - back;
  const h2 = gone + 0.3;
  f.shoot(w2 + 0.12, 'hero', { top: Math.max(2.15, victim.height + 0.15) });
  f.shoot(h2 - 0.5, 'kill', { top: Math.max(2.2, victim.height + 0.15), from: -12 });
  slide(a, gone, [reach, 0], { speed: (run / 0.3) * 1.45, up: 0.2, down: 0.02 });
  a.lean.go(gone, 0.28, [0, 0.07], into(2));
  a.shift('ram', h2 - 0.12, 0.12, [0, 0, OUT + 0.05], into(2));
  f.kill(
    h2,
    ['ram', 'ram'],
    () => {
      const p = f.attacker.point('ram', 'ram');
      stage.fx.impact(p, f.world([0, 0.05, 1]), 1, victim.side, 'ram');
      // The foot of it is knocked out from under the rest.
      stage.shatter.shatter(victim, { point: p, direction: f.world([0, 0.12, 1]), power: 8.5, burst: 0.42, wave: 0.085, coarse: 0.62 });
    },
    { collapse: [0, 0, 1] },
  );
  slide(a, h2 + 0.01, [reach + 0.16, 0], { speed: 2.4, up: 0.01, down: 0.18 });
  a.lean.go(h2 + 0.02, 0.4, [0, 0]);
  scene.at(h2, () => scene.shake(f.middle(0), 0.9));
  scene.at(h2 + 0.02, () => stage.shatter.setPusher(f.attacker));
  rock(a, h2 + 0.12, 0.06, 0, { knocks: 3 });

  a.shift('ram', h2 + 0.7, 0.45, [0, 0, 0], soft);
  gate(f, h2 + 1.2, false);
  const on = h2 + 0.95;
  f.shoot(on + 0.05, 'after', { top: 2.1, lead: 0.4 });
  const end = f.claim(on);
  return Math.max(end + 0.2, h2 + 1.5);
}

/** Rears its whole height back, and falls on it. */
export function topple(f: Fight): number {
  const { a, v, aim, scene, stage, victim } = f;
  f.gap = Math.min(f.distance, f.least + 0.1);
  const D = f.gap;
  const set = f.begin(2.8);
  f.notice(0.3);
  // It does not stop until it has run into it.
  const there = f.approach(set, D);
  f.shoot(Math.max(0.5, there - 1.0), 'wide', { top: 2.5 });
  const [x] = a.here;
  const bump = slide(a, there + 0.02, [x + D - f.least + 0.05, 0], { speed: 1.4, up: 0.12, down: 0.03 });
  scene.at(bump, () => {
    const p = f.middle(0.14).addScaledVector(f.world([0, 0, -1]), victim.radius);
    stage.fx.impact(p, f.world([0, 0, 1]), 0.4, victim.side);
    f.touch(() => f.attacker.root.position.clone().addScaledVector(f.world([0, 0, 1]), f.attacker.radius).setY(0.14));
  });
  f.stagger(bump, { push: 0.14, lean: 0.14, bow: -0.14 });
  f.strain(bump + 0.12, 0.35, 'root', 0.5, 0.5);
  rock(a, bump, 0.04, Math.PI, { knocks: 1 });

  // Back, and back, on the heel of its base.
  const w = bump + 0.55;
  a.lean.go(w, 1.05, [0, -0.36], heave(0.55, 1.8)).go(w + 1.08, 0.3, [0, -0.385], linear);
  a.turn('crown', w + 0.2, 0.5, [0.1, 0, 0], grind(3, 0.7)).turn('crown', w + 0.8, 0.4, [0, 0, 0], grind(2, 0.7));
  scene.at(w + 0.1, () => stage.fx.stir(f.attacker.root.position, f.attacker.height, f.attacker.radius, f.attacker.side, 1));
  f.shoot(w + 0.05, 'hero', { top: Math.max(2.35, victim.height + 0.2) });
  v.nod(w + 0.3, 0.5, [0, -0.32, 0]).bend(w + 0.3, 0.6, [0, -0.12, 0]);
  // Where its front face meets the top of the victim, tipping about the front edge of its base.
  const r = f.attacker.radius * 0.97;
  const gapNow = D - (D - f.least + 0.05) + 0.14;
  const crown = Math.min(aim.crown, 1.62);
  const hitAt = Math.atan2(gapNow - r - 0.05, crown) + 0.06;
  const go = w + 1.4;
  const h = go + 0.4;
  a.lean.go(go, 0.4, [0, hitAt], (u) => u * u * (0.35 + 0.65 * u));
  f.shoot(go - 0.05, 'kill', { top: Math.max(2.35, victim.height + 0.15), from: -20 });
  f.kill(
    h,
    // The front of its battlements.
    () => f.attacker.root.localToWorld(new THREE.Vector3(0, 1.5, 0.42)),
    () => {
      const p = f.middle(crown);
      stage.fx.impact(p, f.world([0, -0.8, 0.6]), 1, victim.side);
      stage.shatter.shatter(victim, { point: p, direction: f.world([0, -0.9, 0.5]), power: 4.8, burst: 0.9, wave: 0.055, coarse: 0.42 });
      stage.shatter.setPusher(f.attacker);
    },
    { collapse: [0, 0, 0.8], grand: true },
  );
  const down = h + 0.26;
  a.lean.go(h, 0.26, [0, 1.12], linear);
  scene.at(down, () => {
    const p = f.attacker.root.position.clone().addScaledVector(f.world([0, 0, 1]), 1.1).setY(0.05);
    stage.fx.slam(p, 0.4, 1);
    stage.shatter.strike(p.setY(0.2), 0.7, 5);
    scene.shake(p, 1);
  });
  // It lies on what is left a moment, then levers itself up again.
  a.lean.go(down, 0.16, [0, 1.06], out(2)).go(down + 0.18, 0.16, [0, 1.1], into(2));
  const rise = down + 0.95;
  a.lean.go(rise, 1.15, [0, 0], heave(0.62, 1.9));
  scene.at(rise + 0.05, () => stage.fx.stir(f.attacker.root.position, 0.8, 0.5, f.attacker.side, 1));
  f.shoot(rise - 0.1, 'after', { top: 2.2, lead: 0.3 });
  rock(a, rise + 1.15, 0.05, Math.PI, { knocks: 2, quick: 0.05 });
  return f.claim(rise + 1.3) + 0.25;
}
