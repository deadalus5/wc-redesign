// The bishop: six feet of iron staff, a hook at one end and a spike at the other.
import * as THREE from 'three';
import { rock, slide } from '../../anim/gaits';
import { hold, tool, type Goal, type Score } from '../../anim/score';
import { heave, into, out, soft, type Vec } from '../../anim/track';
import { frontAt, UPPER } from '../figures';
import type { Fight } from '../fight';

/** Metres from the grip to the middle of the crook, and to the spike. */
const CROOK = 0.7;
const SPIKE = 0.94;
const GUARD = tool([-0.16, 1.22, 0.4], [-0.42, 0.86, 0.25], [0, 0, 1]);

const towards = (at: Vec, point: Vec, face: Vec): Goal => tool(at, [point[0] - at[0], point[1] - at[1], point[2] - at[2]], face);

/** Staff across his body, both fists on it. */
function arm(s: Score, at: number): number {
  s.bring('staff', at, 0.36, tool([-0.28, 1.3, 0.38], [-0.12, 1, 0.15], [0, 0, 1]), out(2)).bring('staff', at + 0.36, 0.3, GUARD);
  s.bring('l', at + 0.16, 0.44, hold('staff', -0.3)).fingers.l.go(at + 0.16, 0.44, [2]);
  s.waist.go(at + 0.2, 0.44, [-0.18, 0, 0]);
  return at + 0.66;
}

/** The staff stands on its base again and the free hand is back on his breast. Returns when he is still. */
function rest(f: Fight, at: number): number {
  const s = f.a;
  s.bring('staff', at, 0.46, tool([-0.3, 1.27, 0.35], [-0.02, 1, 0.08], [0, 0, 1]));
  s.bring('staff', at + 0.48, 0.18, s.first('staff'), into(2.4));
  s.bring('r', at, 0.3, s.first('r')).bring('l', at, 0.55, s.first('l'));
  s.fingers.l.go(at, 0.5, [1]);
  s.fingers.r.go(at, 0.4, [1]);
  s.waist.go(at, 0.5, [0, 0, 0]);
  s.neck.go(at, 0.5, [0, 0, 0]);
  s.lean.go(at, 0.3, [0, 0]);
  f.scene.at(at + 0.66, () => f.scene.tap(s, 'staff', 'staffFoot', 0.5));
  return at + 0.72;
}

/** Hooks it round the neck, hauls until it breaks in two, and puts the spike through what lies there. */
export function crook(f: Fight): number {
  const { a, v, aim, scene, stage, victim } = f;
  const y = Math.min(aim.neck, 1.72);
  const thick = frontAt(victim.template, y);
  // The hook has to go past the neck and come back.
  f.gap = Math.min(f.distance, Math.max(f.least, 1.16));
  const D = f.gap;
  const set = f.begin(3.4);
  f.notice(0.25);
  const armed = arm(a, set - 0.1);
  const there = Math.max(f.approach(set), armed - 0.1);
  f.shoot(Math.max(0.5, there - 1.1), 'wide', { top: 2.75 });
  f.brace(there - 0.3);

  // Out over its shoulder, and round.
  const w1 = there + 0.2;
  const gy = Math.min(1.5, Math.max(1.12, y - 0.12));
  a.bring('staff', w1, 0.42, tool([-0.34, gy + 0.1, 0.08], [-0.05, 0.45, 0.9], [-1, 0.1, 0]), heave(0.45, 2));
  a.waist.go(w1, 0.42, [-0.42, -0.08, 0], heave(0.45, 2));
  a.neck.go(w1, 0.42, [0.38, 0.02, 0]);
  const over: Vec = [0.17, y + 0.14, D + thick + 0.02];
  const round: Vec = [0.14, y + 0.02, D + thick + 0.02];
  const gz = D + thick - CROOK + 0.02;
  const t1 = w1 + 0.42 + 0.1;
  a.bring('staff', t1, 0.18, towards([-0.1, gy + 0.08, gz], over, [-1, 0, 0]), into(1.6));
  a.bring('staff', t1 + 0.18, 0.14, towards([-0.1, gy, gz], round, [-1, 0, 0]), out(2));
  a.waist.go(t1, 0.24, [0.16, 0.16, 0], out(1.6));
  a.neck.go(t1, 0.24, [-0.12, 0, 0]);
  const h1 = t1 + 0.34;
  f.blow(h1, { with: ['staffHead', 'staff'], dir: [-0.4, 0, -0.6], strength: 0.34, metal: 'staff', crack: 0.3, body: true });
  v.bend(h1, 0.1, [0.1, 0.06, 0.05], out(2)).nod(h1, 0.1, [-0.1, 0.1, 0], out(2));

  // He leans back on it. It holds. It holds. It does not.
  const p1 = h1 + 0.16;
  const drag = 0.16;
  a.bring('staff', p1, 0.42, towards([-0.16, gy - 0.05, gz - drag], [round[0], y - 0.05, D + thick - drag], [-1, 0, 0]), heave(0.4, 1.8));
  a.waist.go(p1, 0.42, [-0.1, -0.16, 0], heave(0.4, 1.8));
  a.lean.go(p1, 0.42, [0, -0.09], heave(0.4, 1.8));
  v.bend(p1, 0.42, [0.05, 0.2, 0], heave(0.4, 1.8)).nod(p1, 0.42, [0, 0.12, 0]);
  v.lean.go(p1, 0.42, [0, 0.1], heave(0.4, 1.8));
  const joint = UPPER[f.on];
  const waist = victim.template.parts[victim.rig.part(joint)].pivot.y;
  f.strain(p1 + 0.3, waist + 0.04, joint, 0.42, 0.6);
  f.strain(p1 + 0.62, waist - 0.05, 'root', 0.5, 0.8, 0.7);
  const h2 = p1 + 0.95;
  // Everything he has. He goes back with it.
  const pull = 0.42;
  a.bring('staff', h2 - 0.12, 0.12, towards([-0.2, gy - 0.1, gz - drag - 0.06], [round[0], y - 0.12, D + thick - drag - 0.05], [-1, 0, 0]), into(1.6));
  a.bring('staff', h2, 0.22, tool([-0.34, gy - 0.06, 0.12], [0.05, 0.25, 1], [-1, 0, 0]), out(1.8));
  a.waist.go(h2 - 0.12, 0.34, [-0.55, -0.2, 0], out(1.6));
  a.neck.go(h2, 0.3, [0.45, 0.12, 0]);
  a.lean.go(h2 - 0.12, 0.3, [0, -0.05]);
  v.bend(h2 - 0.12, 0.12, [0.02, 0.36, 0], into(1.6));
  v.lean.go(h2 - 0.12, 0.12, [0, 0.16], into(1.6));
  const [x] = a.here;
  slide(a, h2 - 0.05, [x - pull, 0], { speed: 2.2, up: 0.06, down: 0.25 });
  scene.at(h2, () => {
    const p = f.middle(waist);
    stage.fx.crack(p, 1, victim.side);
    stage.fx.impact(p, f.world([0, 0.2, -1]), 0.55, victim.side);
    stage.fx.shake(0.25);
    stage.cast.detach(victim);
    // The upper half comes away towards him, turning over as it falls.
    stage.shatter.drop(victim, { parts: [joint], motion: (q, o) => f.world([0.05, 0.5, -1.5 - (q.y - waist) * 1.5], o), spin: f.world([-2.6, 0, 0]), tough: 7 });
    // And the stump goes over after it.
    stage.shatter.drop(victim, { motion: (q, o) => f.world([0.15, 0, -q.y * 0.8], o), spin: f.world([-0.9, 0.4, 0]), tough: 2.6 });
  });
  scene.dismiss(v, h2 + 0.02);
  f.contacts.push({ time: +h2.toFixed(2), gap: 0, height: waist });

  // Up, both hands, and the spike comes down.
  const w3 = h2 + 0.5;
  a.bring('staff', w3, 0.5, tool([-0.18, 1.62, 0.36], [0.02, 0.96, -0.26], [0, 0, 1]), heave(0.45, 2));
  a.bring('l', w3 - 0.1, 0.45, hold('staff', 0.26));
  a.waist.go(w3, 0.5, [-0.16, -0.18, 0], heave(0.45, 2));
  a.neck.go(w3, 0.5, [0.1, 0.24, 0]);
  a.lean.go(w3, 0.5, [0, -0.07]);
  const h3 = w3 + 0.5 + 0.3 + 0.13;
  f.shoot(h2 + 0.32, 'hero', { top: 2.7, lead: -pull });
  f.shoot(h3 - 0.4, 'kill', { top: 2.5, from: -30, lead: -pull });
  const stab: Vec = [-0.06, 1.1, 0.56];
  const spot: Vec = [-0.02, 0.17, 0.72];
  a.bring('staff', h3 - 0.13, 0.13, tool(stab, [stab[0] - spot[0], stab[1] - spot[1], stab[2] - spot[2]], [0, 0, 1]), into(1.8));
  a.waist.go(h3 - 0.13, 0.13, [0.1, 0.4, 0], into(1.8));
  a.neck.go(h3 - 0.13, 0.2, [-0.06, 0.06, 0]);
  a.lean.go(h3 - 0.13, 0.13, [0, 0.05], into(1.8));
  a.bring('staff', h3, 0.12, tool([stab[0], stab[1] - 0.08, stab[2] + 0.02], [stab[0] - spot[0], stab[1] - spot[1], stab[2] - spot[2]], [0, 0, 1]), out(2));
  scene.tl.marks.hit = h3;
  scene.at(h3, () => {
    const p = f.attacker.point('staffFoot', 'staff');
    p.y = 0.12;
    stage.fx.impact(p, new THREE.Vector3(0, -1, 0), 1, victim.side, 'staff');
    stage.fx.collapse(p.clone().setY(0), 0.7, f.world([0, 0, 0.4]), victim.side);
    stage.fx.slam(p, 0.2, 0.6);
    stage.shatter.strike(p, 0.75, 5.5);
    stage.slowMotion();
    scene.shake(p, 0.8);
  });
  rock(a, h3 + 0.08, 0.04, 0, { knocks: 2 });

  const on = h3 + 0.95;
  a.bring('staff', on - 0.35, 0.45, tool([-0.3, 1.3, 0.36], [-0.03, 1, 0.12], [0, 0, 1]));
  a.bring('l', on - 0.35, 0.4, hold('staff', -0.28));
  a.waist.go(on - 0.35, 0.45, [0, 0, 0]);
  a.neck.go(on - 0.35, 0.45, [0, 0.06, 0]);
  a.lean.go(on - 0.35, 0.35, [0, 0]);
  f.shoot(on + 0.05, 'after', { top: 2.5, lead: 0.2 });
  return rest(f, f.claim(on) + 0.02);
}

/** A thrust to stop it, then he turns full circle on his base and the crook comes round with all of that behind it. */
export function whirl(f: Fight): number {
  const { a, aim, scene, stage, victim } = f;
  const y2 = Math.min(aim.head, 1.8);
  f.gap = Math.min(f.distance, Math.max(f.least + 0.02, 1.12));
  const D = f.gap;
  const set = f.begin(3.4);
  f.notice(0.25);
  const armed = arm(a, set - 0.1);
  const there = Math.max(f.approach(set), armed - 0.1);
  f.shoot(Math.max(0.5, there - 1.1), 'wide', { top: 2.75 });
  f.brace(there - 0.3);

  // The butt of the staff into its middle.
  const w1 = there + 0.18;
  const y1 = Math.min(1.12, aim.chest);
  const front = f.surface(y1);
  a.bring('staff', w1, 0.45, tool([-0.26, 1.2, -0.06], [-0.05, 0.12, -1], [0, 1, 0]), heave(0.45, 2));
  a.bring('r', w1, 0.3, hold('staff', 0.1, 0, true)).fingers.r.go(w1, 0.3, [2]);
  a.bring('l', w1, 0.4, hold('staff', -0.36, 0, true));
  a.waist.go(w1, 0.45, [-0.5, -0.04, 0], heave(0.45, 2));
  a.neck.go(w1, 0.45, [0.46, 0.02, 0]);
  const h1 = w1 + 0.45 + 0.1 + 0.12;
  a.bring('staff', h1 - 0.12, 0.12, tool([-0.08, y1 + 0.04, front - SPIKE], [-0.04, 0.05, -1], [0, 1, 0]), into(1.8));
  a.waist.go(h1 - 0.12, 0.12, [0.12, 0.12, 0], into(1.8));
  a.neck.go(h1 - 0.12, 0.16, [-0.1, 0, 0]);
  a.lean.go(h1 - 0.12, 0.12, [0, 0.07], into(1.8)).go(h1 + 0.1, 0.3, [0, 0]);
  f.blow(h1, { with: ['staffFoot', 'staff'], dir: [0, 0, 1], strength: 0.6, metal: 'staff', crack: 0.7, body: true });
  f.stagger(h1, { push: 0.1, lean: 0.17, bow: -0.2 });
  f.strain(h1 + 0.4, aim.neck, 'torso', 0.5, 0.55);

  // Staff up, close, and round he goes, slowly and then not.
  const w2 = h1 + 0.38;
  a.bring('staff', w2, 0.42, tool([-0.14, 1.46, 0.36], [0, 1, 0.06], [-1, 0, 0]), soft);
  a.bring('r', w2, 0.36, hold('staff', 0)).bring('l', w2, 0.4, hold('staff', -0.3));
  a.waist.go(w2, 0.42, [-0.35, -0.06, 0]);
  a.neck.go(w2, 0.42, [0.3, 0, 0]);
  const spin = 0.98;
  const h2 = w2 + 0.4 + spin;
  const from = a.spin.last[0];
  a.spin.go(h2 - spin, spin, [from + Math.PI * 2], (u) => 0.12 * u + 0.88 * u ** 2.7);
  a.moves.push((t, g) => {
    // Turning that fast it leans into the turn.
    const u = (t - (h2 - spin)) / spin;
    if (u > 0 && u < 1) g.tiltLeft += 0.06 * Math.sin(Math.PI * u) ** 2;
  });
  f.shoot(w2 + 0.1, 'hero', { top: 2.6 });
  f.shoot(h2 - 0.42, 'kill', { top: Math.max(2.5, victim.height + 0.25), from: -14 });
  const g2: Vec = [-0.1, Math.min(1.5, Math.max(1.15, y2 - 0.02)), D - CROOK - 0.02];
  a.bring('staff', h2 - 0.26, 0.26, towards(g2, [0.02, y2, D], [1, 0, 0]), into(1.5));
  a.waist.go(h2 - 0.3, 0.3, [0.05, 0.08, 0], into(1.6));
  a.neck.go(h2 - 0.3, 0.3, [0, 0, 0]);
  a.bring('staff', h2, 0.22, tool([0.24, g2[1], 0.42], [0.95, 0.02, 0.35], [0, 0, -1]), out(1.6));
  a.waist.go(h2, 0.24, [0.62, 0.06, 0], out(1.8));
  a.neck.go(h2, 0.26, [-0.5, 0, 0], out(1.8));
  a.spin.go(h2, 0.3, [from + Math.PI * 2 + 0.35], out(2)).go(h2 + 0.6, 0.5, [from + Math.PI * 2]);
  f.kill(
    h2,
    () => {
      const p = f.attacker.point('staffHead', 'staff');
      p.lerp(f.middle(y2), 0.5);
      stage.fx.impact(p, f.world([1, 0.1, 0.15]), 1, victim.side, 'staff');
      stage.shatter.shatter(victim, { point: p, direction: f.world([1, 0.12, 0.25]), power: 7.5, burst: 0.4, wave: 0.11, coarse: 0.5 });
    },
    { collapse: [0.8, 0, 0.2] },
  );
  f.contacts.push({ time: +h2.toFixed(2), gap: 0, height: y2 });
  scene.at(h2, () => scene.shake(f.middle(0), 0.6));
  rock(a, h2 + 0.2, 0.05, Math.PI / 2, { knocks: 2 });

  const on = h2 + 1.1;
  a.bring('staff', on - 0.45, 0.5, tool([-0.3, 1.3, 0.36], [-0.03, 1, 0.12], [0, 0, 1]));
  a.waist.go(on - 0.45, 0.5, [0, 0, 0]);
  a.neck.go(on - 0.45, 0.5, [0, 0.05, 0]);
  f.shoot(on + 0.05, 'after', { top: 2.5, lead: 0.5 });
  return rest(f, f.claim(on) + 0.02);
}
