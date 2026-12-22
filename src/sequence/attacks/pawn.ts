// The pawn: the smallest of them, with a mace and a shield and nothing to lose.
import { march, rock, slide } from '../../anim/gaits';
import { hold, REST, tool, type Goal, type Score } from '../../anim/score';
import { heave, into, out, type Vec } from '../../anim/track';
import { HEAD } from '../figures';
import type { Fight } from '../fight';

/** Metres from the grip to the middle of the mace's head. */
const HEADED = 0.3;
const COVER = tool([0.03, 0.93, 0.34], [0, -1, 0.06], [0, 0.05, 1]);
const COCKED = tool([-0.32, 0.9, 0.18], [-0.15, 0.9, -0.25], [0, 0.3, 0.9]);

/** The mace laid from a grip towards a point. */
const at = (grip: Vec, point: Vec, face: Vec): Goal => tool(grip, [point[0] - grip[0], point[1] - grip[1], point[2] - grip[2]], face);

/** Shield up, and the mace, which hangs head down, swung up over the fist. */
function arm(s: Score, t: number): number {
  s.bring('shield', t, 0.4, COVER, heave(0.4, 2));
  s.bring('mace', t, 0.24, tool([-0.36, 0.78, 0.16], [-0.75, -0.2, 0.55], [0.4, 0.4, 0.8]), into(1.5));
  s.bring('mace', t + 0.24, 0.22, COCKED, out(2));
  s.bring('r', t + 0.08, 0.26, hold('mace', 0)).fingers.r.go(t + 0.08, 0.26, [2]);
  s.waist.go(t, 0.4, [0, 0.05, 0]);
  return t + 0.46;
}

/** Mace down, shield down. Returns when it stands as it was carved. */
function rest(f: Fight, t: number): number {
  const s = f.a;
  s.bring('mace', t, 0.24, tool([-0.38, 0.8, 0.16], [-0.8, 0.1, 0.5], [0.4, 0.4, 0.8]));
  s.bring('mace', t + 0.24, 0.3, REST);
  s.bring('r', t + 0.22, 0.24, s.first('r')).fingers.r.go(t + 0.22, 0.26, [1]);
  s.bring('shield', t, 0.5, REST);
  s.waist.go(t, 0.5, [0, 0, 0]);
  s.neck.go(t, 0.5, [0, 0, 0]);
  s.lean.go(t, 0.3, [0, 0]);
  return t + 0.56;
}

/** The shield first, to rock it off its balance, and then the mace, from as high as a pawn can reach. */
export function bash(f: Fight): number {
  const { a, aim, scene, stage, victim } = f;
  const y1 = Math.min(1.0, aim.chest);
  f.standFor(0.58, y1, 0.03);
  const set = f.begin(4.5);
  f.notice(0.25);
  const armed = arm(a, set - 0.05);
  const there = Math.max(f.approach(set), armed);
  f.shoot(Math.max(0.5, there - 1.2), 'wide', { top: Math.max(2.0, victim.height + 0.3) });
  f.brace(there - 0.3);

  const w1 = there + 0.14;
  a.waist.go(w1, 0.36, [0.4, -0.1, 0], heave(0.45, 2));
  a.neck.go(w1, 0.36, [-0.36, 0.02, 0]);
  a.bring('shield', w1, 0.36, tool([0.12, 0.92, 0.22], [0, -1, 0.1], [0.1, 0.1, 1]), heave(0.45, 2));
  a.lean.go(w1, 0.36, [0, -0.07]);
  const h1 = w1 + 0.36 + 0.08 + 0.12;
  const short = Math.max(0, f.surface(y1) - 0.58);
  a.waist.go(h1 - 0.12, 0.12, [-0.5, 0.24, 0], into(2));
  a.neck.go(h1 - 0.12, 0.14, [0.42, -0.1, 0]);
  a.bring('shield', h1 - 0.12, 0.12, tool([0.05, y1 + 0.02, 0.5], [0, -1, -0.15], [-0.05, -0.05, 1]), into(1.8));
  a.bring('mace', h1 - 0.12, 0.12, tool([-0.36, 0.86, -0.08], [-0.2, 0.8, -0.5], [0, 0.4, 0.9]), into(1.8));
  a.lean.go(h1 - 0.12, 0.12, [0, 0.08 + short * 0.6], into(2)).go(h1 + 0.06, 0.3, [0, 0]);
  f.blow(h1, { with: ['shield', 'shield'], dir: [0, 0.1, 1], strength: 0.58, crack: 0.6 });
  f.stagger(h1, { push: 0.15, lean: 0.2, bow: 0.26 });
  f.strain(h1 + 0.42, aim.waist, 'torso', 0.55, 0.55);

  // After it, and up on the front of its base for the reach.
  const [x] = a.here;
  const near = march(a, h1 + 0.34, [x + 0.15, 0], { beat: 0.24, lean: 0.07 });
  const w2 = near - 0.18;
  a.waist.go(w2, 0.66, [-0.5, -0.2, 0], heave(0.5, 2));
  a.neck.go(w2, 0.66, [0.45, 0.1, 0]);
  a.bring('shield', w2, 0.6, tool([0.16, 0.82, 0.28], [0.15, -1, 0.1], [0.3, 0.05, 1]));
  a.bring('mace', w2, 0.66, tool([-0.28, 1.28, 0.02], [-0.08, 0.72, -0.62], [0, 0.6, 0.75]), heave(0.5, 2));
  a.lean.go(w2 + 0.1, 0.56, [0, -0.1]);
  const h2 = w2 + 0.66 + 0.34 + 0.13;
  f.shoot(h1 + 0.5, 'hero', { top: Math.max(1.95, victim.height + 0.15) });
  f.shoot(h2 - 0.4, 'kill', { top: Math.max(1.85, victim.height + 0.12), from: -16 });
  const y2 = Math.min(1.2, aim.head);
  const reach = f.surface(y2);
  const need = Math.max(0, reach - 0.72);
  a.lean.go(h2 - 0.13, 0.13, [0, 0.1 + need * 0.45], into(2));
  a.waist.go(h2 - 0.13, 0.13, [0.3, 0.22, 0], into(2));
  a.neck.go(h2 - 0.13, 0.13, [-0.2, 0, 0]);
  a.bring('mace', h2 - 0.13, 0.13, at([-0.06, Math.min(1.12, y2 + 0.02), 0.44], [0, y2, 0.44 + HEADED], [0, -1, 0.1]), into(1.8));
  a.bring('mace', h2, 0.16, at([0.06, 0.78, 0.4], [0.14, 0.62, 0.68], [0, -1, 0.1]), out(1.6));
  a.waist.go(h2, 0.18, [0.55, 0.42, 0], out(1.8));
  a.neck.go(h2, 0.2, [-0.4, -0.2, 0]);
  a.bring('shield', h2 - 0.1, 0.24, tool([0.27, 0.78, 0.14], [0.3, -1, 0.1], [0.7, 0.05, 0.7]));
  f.kill(
    h2,
    () => {
      const p = f.attacker.point('maceHead', 'mace');
      stage.fx.impact(p, f.world([0.15, -0.5, 1]), 1, victim.side, 'mace');
      stage.shatter.shatter(victim, { point: p, direction: f.world([0.2, -0.35, 1]), power: 5.6, burst: 0.55, wave: 0.085, coarse: 0.48 });
    },
    { collapse: [0.1, 0, 0.8] },
  );
  f.contacts.push({ time: +h2.toFixed(2), gap: 0, height: y2 });
  scene.at(h2 + 0.1, () => scene.shake(f.middle(0), 0.5));
  a.lean.go(h2 + 0.3, 0.3, [0, 0]);

  const on = h2 + 0.95;
  a.bring('mace', on - 0.35, 0.4, COCKED).bring('shield', on - 0.35, 0.4, COVER);
  a.waist.go(on - 0.35, 0.4, [0, 0.04, 0]);
  a.neck.go(on - 0.35, 0.4, [0, 0, 0]);
  f.shoot(on + 0.05, 'after', { top: 1.8, lead: 0.4 });
  return rest(f, f.claim(on) + 0.02);
}

/** Low, at the foot of it; and as it tips forward, up into its face. */
export function uppercut(f: Fight): number {
  const { a, v, aim, scene, stage, victim } = f;
  f.gap = Math.min(f.distance, f.least + 0.05);
  const D = f.gap;
  const set = f.begin(4.5);
  f.notice(0.25);
  const armed = arm(a, set - 0.05);
  const there = Math.max(f.approach(set), armed);
  f.shoot(Math.max(0.5, there - 1.2), 'wide', { top: Math.max(2.0, victim.height + 0.3) });
  f.brace(there - 0.3);

  // Round and low, into the side of its skirts.
  const w1 = there + 0.14;
  a.waist.go(w1, 0.46, [-0.85, 0.1, 0], heave(0.45, 2));
  a.neck.go(w1, 0.46, [0.8, 0, 0]);
  a.bring('mace', w1, 0.46, tool([-0.44, 0.86, -0.1], [-0.6, 0.3, -0.72], [0, 0, 1]), heave(0.45, 2));
  const h1 = w1 + 0.46 + 0.08 + 0.13;
  const y1 = 0.52;
  a.waist.go(h1 - 0.13, 0.13, [-0.05, 0.5, 0], into(2));
  a.neck.go(h1 - 0.13, 0.13, [0.1, -0.3, 0]);
  a.lean.go(h1 - 0.13, 0.13, [0, 0.12], into(2));
  a.bring('mace', h1 - 0.13, 0.13, at([-0.2, 0.62, 0.4], [-0.16, y1, D - 0.24], [1, 0, 0]), into(1.8));
  a.bring('mace', h1, 0.18, at([0.02, 0.62, 0.42], [0.22, 0.56, 0.62], [1, 0, 0]), out(1.8));
  a.waist.go(h1, 0.2, [0.4, 0.42, 0], out(1.8));
  a.bring('shield', h1 - 0.1, 0.3, tool([0.24, 0.8, 0.16], [0.25, -1, 0.1], [0.6, 0.05, 0.8]));
  f.blow(h1, { with: ['maceHead', 'mace'], dir: [0.8, 0, 0.5], strength: 0.62, metal: 'mace', crack: 0.62, body: true });
  // It lurches over the side it was hit on, and forward, and hangs there.
  v.lean.go(h1, 0.1, [0.06, -0.05], out(2)).go(h1 + 0.12, 0.42, [-0.1, 0.24], heave(0.5, 2));
  v.bend(h1, 0.1, [-0.2, -0.08, 0.1], out(2)).bend(h1 + 0.14, 0.45, [0.05, 0.2, -0.06]);
  v.nod(h1, 0.1, [0.1, 0.2, 0], out(2)).nod(h1 + 0.14, 0.45, [0, 0.1, 0]);
  const [vx] = v.here;
  slide(v, h1, [vx - 0.06, 0.04], { speed: 1.4, up: 0.03, down: 0.14 });
  f.strain(h1 + 0.4, aim.skirt + 0.1, 'root', 0.55, 0.6);

  // From behind the knee, all the way up.
  const w2 = h1 + 0.4;
  a.bring('mace', w2, 0.5, tool([-0.36, 0.6, -0.16], [-0.25, -0.6, -0.75], [0, -0.6, 0.6]), heave(0.5, 2));
  a.waist.go(w2, 0.5, [-0.7, 0.24, -0.1], heave(0.5, 2));
  a.neck.go(w2, 0.5, [0.62, -0.3, 0]);
  a.lean.go(w2, 0.5, [0, -0.02]);
  const h2 = w2 + 0.5 + 0.34 + 0.13;
  f.shoot(w2 + 0.1, 'hero', { top: Math.max(1.95, victim.height + 0.15) });
  f.shoot(h2 - 0.4, 'kill', { top: Math.max(1.95, victim.height + 0.3), from: -18 });
  const y2 = Math.min(1.24, aim.head - 0.12);
  a.bring('mace', h2 - 0.13, 0.13, at([-0.08, y2 - 0.12, 0.42], [0, y2, 0.42 + HEADED * 0.92], [0, 0.6, -0.6]), into(1.8));
  a.waist.go(h2 - 0.13, 0.13, [0.25, -0.02, 0], into(2));
  a.neck.go(h2 - 0.13, 0.13, [-0.2, -0.1, 0]);
  a.lean.go(h2 - 0.13, 0.13, [0, 0.1], into(2));
  a.bring('mace', h2, 0.18, at([0.06, 1.24, 0.26], [0.16, 1.52, 0.2], [0, 0.2, -1]), out(1.6));
  a.waist.go(h2, 0.2, [0.45, -0.24, 0], out(1.8));
  a.neck.go(h2, 0.2, [-0.3, -0.2, 0]);
  f.kill(
    h2,
    () => {
      const p = f.attacker.point('maceHead', 'mace');
      stage.fx.impact(p, f.world([0.05, 1, 0.6]), 1, victim.side, 'mace');
      stage.shatter.drop(victim, { parts: [HEAD[f.on]], motion: (_q, o) => f.world([0.3, 3.4, 1.5], o), spin: f.world([3.6, 0.8, 1.5]), tough: 9 });
      stage.shatter.shatter(victim, { point: p, direction: f.world([0, 0.7, 1]), power: 4.6, burst: 0.4, wave: 0.12, coarse: 0.6 });
    },
    { collapse: [0, 0, 0.8] },
  );
  f.contacts.push({ time: +h2.toFixed(2), gap: 0, height: y2 });
  scene.at(h2 + 0.1, () => scene.shake(f.middle(0), 0.4));
  rock(a, h2 + 0.16, 0.05, Math.PI, { knocks: 2 });
  a.lean.go(h2 + 0.02, 0.2, [0, 0]);

  const on = h2 + 0.95;
  a.bring('mace', on - 0.35, 0.4, COCKED).bring('shield', on - 0.35, 0.4, COVER);
  a.waist.go(on - 0.35, 0.4, [0, 0.04, 0]);
  a.neck.go(on - 0.35, 0.4, [0, 0, 0]);
  f.shoot(on + 0.05, 'after', { top: 1.8, lead: 0.4 });
  return rest(f, f.claim(on) + 0.02);
}
