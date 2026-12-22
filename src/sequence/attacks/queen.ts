// The queen carries nothing. Her hands are enough.
import * as THREE from 'three';
import { rock } from '../../anim/gaits';
import { palm, REST, type Goal, type Score } from '../../anim/score';
import { heave, into, out, soft, type Vec } from '../../anim/track';
import { frontAt } from '../figures';
import type { Fight } from '../fight';

const both = (s: Score, at: number, seconds: number, right: [at: Vec, fingers: Vec, palm: Vec], ease = soft): void => {
  const m = (v: Vec): Vec => [-v[0], v[1], v[2]];
  s.bring('r', at, seconds, palm(...right), ease);
  s.bring('l', at, seconds, palm(m(right[0]), m(right[1]), m(right[2])), ease);
};
const grasp = (s: Score, at: number, seconds: number, k: number): void => {
  s.fingers.r.go(at, seconds, [k]);
  s.fingers.l.go(at, seconds, [k]);
};
const OPEN: [Vec, Vec, Vec] = [[-0.5, 1.26, 0.2], [-0.35, -0.6, 0.7], [0.2, 0.5, 0.8]];

/** Hands folded again, head level. Returns when she is still. */
function compose(f: Fight, at: number): number {
  const s = f.a;
  s.bring('r', at, 0.55, REST).bring('l', at, 0.6, REST);
  grasp(s, at + 0.1, 0.45, 1);
  s.waist.go(at, 0.55, [0, 0, 0]);
  s.neck.go(at, 0.55, [0, 0, 0]);
  s.lean.go(at, 0.3, [0, 0]);
  return at + 0.62;
}

/** Takes it by the throat, lifts it off the board, lets it feel its own weight, and drives it down into the floor. */
export function throat(f: Fight): number {
  const { a, v, aim, scene, stage, victim } = f;
  const y = aim.neck;
  const thick = frontAt(victim.template, y);
  f.standFor(0.66, y, 0);
  const D = f.gap;
  const reach = D - thick - 0.035;
  const set = f.begin(4.2);
  f.notice(0.25);
  both(a, set - 0.1, 0.45, OPEN);
  grasp(a, set - 0.1, 0.4, 0.5);
  const there = f.approach(set);
  f.shoot(Math.max(0.5, there - 1.0), 'wide', { top: 2.75 });
  f.brace(there - 0.3);

  // The hand goes back, and is at its throat.
  const w = there + 0.15;
  const low = Math.max(0, 1.62 - y);
  a.waist.go(w, 0.36, [-0.4, -0.06, 0], heave(0.4, 2));
  a.neck.go(w, 0.36, [0.36, 0.02, 0]);
  a.bring('r', w, 0.36, palm([-0.5, Math.max(1.25, y - 0.1), -0.02], [-0.2, 0.2, 1], [0.9, 0.3, 0.2]), heave(0.4, 2));
  const h = w + 0.36 + 0.13;
  a.waist.go(h - 0.13, 0.13, [0.42, 0.16 + low * 0.62, 0], into(2));
  a.neck.go(h - 0.13, 0.2, [-0.38, -0.1 - low * 0.4, 0]);
  a.lean.go(h - 0.13, 0.13, [0, 0.05 + Math.max(0, reach - 0.68) * 0.5], into(2));
  const seize: Goal = palm([0.0, y, reach], [0.32, 0.04, 1], [1, 0.02, -0.35]);
  a.bring('r', h - 0.13, 0.13, seize, into(1.8));
  a.fingers.r.go(h - 0.1, 0.12, [0.35]).go(h + 0.02, 0.12, [1.5], out(2));
  f.blow(h, { with: ['rGrip', 'rHand'], dir: [0.1, 0, 1], strength: 0.4, crack: 0.34, body: true });
  f.stagger(h, { push: 0, lean: 0.1, twist: 0.1, bow: 0.16 });
  f.strain(h + 0.42, y - 0.05, 'torso', 0.5, 0.55);
  f.choke(h, h + 1.97);

  // Up it goes.
  const up = h + 0.55;
  const top = Math.min(2.04, y + 0.62);
  const rise = top - y;
  const lift: Goal = palm([-0.03, top, Math.min(reach, 0.52)], [0.3, 0.3, 1], [1, 0, -0.3]);
  a.bring('r', up, 0.8, lift, heave(0.42, 1.9));
  a.waist.go(up, 0.8, [0.16, -0.16, 0], heave(0.42, 1.9));
  a.neck.go(up, 0.8, [-0.12, -0.2, 0]);
  a.lean.go(up, 0.8, [0, -0.045], heave(0.42, 1.9));
  scene.at(up + 0.1, () => stage.fx.stir(victim.root.position, victim.height * 0.5, victim.radius * 1.4, victim.side, 0.9));
  f.strain(up + 0.62, aim.chest, 'torso', 0.7, 0.7, 0.5);
  f.strain(up + 1.02, aim.waist, 'root', 0.8, 0.85, -0.6);
  v.nod(up, 0.5, [0.1, -0.24, 0.12]);
  const h2 = up + 1.42;
  // It hangs from her hand: wherever the hand goes, the throat goes too.
  const hung = new THREE.Vector3(0, y, thick + 0.02);
  const hook = new THREE.Vector3();
  const mine = new THREE.Vector3();
  const swing = new THREE.Quaternion();
  const across = new THREE.Vector3(1, 0, 0);
  const neckOf = victim.rig.has('torso') ? victim.rig.part('torso') : victim.rig.part('neck');
  v.after.push((t) => {
    if (t < up || t > h2 + 0.7) return;
    const { root } = victim;
    const k = soft(Math.min(1, (t - up) / 0.3));
    // It swings a little, feet towards her, and comes straight before the end.
    const sway = 0.16 * k * Math.cos((t - up) * 4.6) * Math.exp(-(t - up) * 0.9) + 0.07 * k;
    root.quaternion.multiply(swing.setFromAxisAngle(across, sway * (t < h2 - 0.16 ? 1 : 0)));
    root.updateMatrixWorld();
    victim.rig.carry(neckOf, hung, mine).applyMatrix4(root.matrixWorld);
    f.attacker.point('rGrip', 'rHand', hook);
    root.position.addScaledVector(hook.sub(mine), k);
    v.ground.up = Math.max(0, root.position.y);
  });

  // Down, all of it, base first; and her hand after it to the floor.
  f.shoot(up + 0.12, 'hero', { top: Math.max(2.75, victim.height + rise + 0.2) });
  f.shoot(h2 - 0.5, 'kill', { top: Math.max(2.6, victim.height + rise + 0.3), from: -14 });
  a.bring('r', h2 - 0.3, 0.16, palm([-0.04, Math.min(2.08, top + 0.07), Math.min(reach, 0.5)], [0.3, 0.32, 1], [1, 0, -0.3]), soft);
  a.bring('r', h2 - 0.14, 0.14, seize, into(1.9));
  a.waist.go(h2 - 0.14, 0.14, [0.34, 0.2 + low * 0.55, 0], into(1.9));
  a.lean.go(h2 - 0.14, 0.14, [0, 0.05], into(1.9));
  a.bring('r', h2, 0.3, palm([0.06, 0.98, 0.8], [0.3, -0.55, 0.75], [1, 0.1, -0.3]), out(1.3));
  a.waist.go(h2, 0.3, [0.36, 0.78, 0.08], out(1.4));
  a.neck.go(h2 - 0.14, 0.4, [-0.3, -0.42, 0]);
  a.bring('l', h2 - 0.14, 0.4, palm([0.52, 1.2, -0.12], [0.6, -0.4, -0.5], [0, 0.4, 0.9]), out(2));
  f.kill(
    h2,
    null,
    () => {
      const p = f.middle(0.04);
      stage.fx.impact(f.middle(0.12), new THREE.Vector3(0, -1, 0), 1, victim.side);
      stage.fx.slam(p, victim.radius, 1);
      scene.shake(p, 1);
      stage.shatter.shatter(victim, { point: p, direction: new THREE.Vector3(0, 0.35, 0), power: 4.6, burst: 1.15, wave: 0.17, coarse: 0.3, motion: (_p, o) => o.set(0, -1.1, 0) });
    },
    { collapse: [0, 0, 0.2] },
  );
  a.fingers.r.go(h2 + 0.3, 0.2, [2]);
  rock(a, h2 + 0.12, 0.05, 0, { knocks: 2 });

  const on = h2 + 1.0;
  a.bring('r', on - 0.4, 0.5, palm([-0.44, 1.12, 0.26], [-0.2, -0.9, 0.35], [0.4, 0.3, 0.85]));
  a.waist.go(on - 0.4, 0.5, [0, -0.04, 0]);
  a.neck.go(on - 0.4, 0.5, [0, 0.04, 0]);
  a.lean.go(on - 0.4, 0.4, [0, 0]);
  f.shoot(on + 0.05, 'after', { top: 2.65, lead: 0.5 });
  return compose(f, f.claim(on) + 0.05);
}

/** Spins it round with the back of her hand, and breaks it with both fists. */
export function crush(f: Fight): number {
  const { a, v, aim, scene, stage, victim } = f;
  f.standFor(0.74, Math.min(aim.head, 1.9), 0.04);
  const D = f.gap;
  const set = f.begin(4.2);
  f.notice(0.25);
  both(a, set - 0.1, 0.45, OPEN);
  grasp(a, set - 0.1, 0.4, 0.5);
  const there = f.approach(set);
  f.shoot(Math.max(0.5, there - 1.0), 'wide', { top: 2.75 });
  f.brace(there - 0.3);

  // The back of the hand, from her left.
  const w1 = there + 0.18;
  const y1 = Math.min(1.9, aim.head);
  const low = Math.max(0, 1.62 - y1);
  a.waist.go(w1, 0.5, [0.72, 0.03, 0], heave(0.45, 2));
  a.neck.go(w1, 0.5, [-0.6, 0, 0]);
  a.bring('r', w1, 0.5, palm([0.34, Math.max(1.45, y1), 0.3], [0.75, 0.3, -0.2], [-0.2, 0, -1]), heave(0.45, 2));
  a.fingers.r.go(w1, 0.4, [0.3]);
  const h1 = w1 + 0.5 + 0.1 + 0.12;
  a.waist.go(h1 - 0.12, 0.12, [-0.1, 0.1 + low * 0.6, 0], into(2));
  a.neck.go(h1 - 0.12, 0.16, [0.1, -low * 0.3, 0]);
  a.lean.go(h1 - 0.12, 0.12, [0, 0.06], into(2));
  a.bring('r', h1 - 0.12, 0.12, palm([0.07, y1, Math.min(0.74, D - 0.1)], [-0.1, 0.05, 1], [1, 0, 0.1]), into(1.7));
  a.bring('r', h1, 0.16, palm([-0.46, y1 + 0.06, 0.46], [-0.75, 0.1, 0.62], [0.65, 0, 0.75]), out(1.8));
  a.waist.go(h1, 0.18, [-0.5, 0.08 + low * 0.4, 0], out(1.8));
  a.neck.go(h1 + 0.04, 0.22, [0.42, 0, 0]);
  f.blow(h1, { with: ['rGrip', 'rHand'], dir: [-1, 0.1, 0.35], strength: 0.62, crack: 0.62, body: true });
  // Round it goes, all but over.
  const still = f.stagger(h1, { push: 0.1, lean: 0.2, side: 1.2, twist: 0.35, bow: 0, tilt: -0.24 });
  v.spin.go(h1, 0.62, [v.spin.last[0] + 1.5], out(2.6));
  f.disarm(h1 + 0.03, [-2.2, 1.5, 1.1]);
  f.strain(h1 + 0.46, aim.chest, 'torso', 0.6, 0.6);

  // Both fists up, and a pause that is worse than the blow.
  const w2 = Math.min(still, h1 + 0.75);
  const crown = Math.min(aim.crown + 0.05, 2.0);
  both(a, w2, 0.5, [[-0.2, 1.62, 0.48], [0.1, 0.7, 0.6], [0.7, 0.2, 0.5]]);
  grasp(a, w2 + 0.1, 0.4, 2);
  both(a, w2 + 0.5, 0.42, [[-0.055, 2.1, 0.2], [0.1, 0.9, -0.35], [0.6, 0.1, 0.6]], out(1.8));
  a.waist.go(w2, 0.92, [0, -0.24, 0], heave(0.5, 2));
  a.neck.go(w2, 0.92, [0, 0.12, 0]);
  a.lean.go(w2, 0.92, [0, -0.06], heave(0.5, 2));
  const h2 = w2 + 0.92 + 0.34 + 0.14;
  f.shoot(w2 + 0.1, 'hero', { top: 2.75 });
  f.shoot(h2 - 0.42, 'kill', { top: Math.max(2.55, victim.height + 0.25), from: -20 });
  // (A horse carries its head well back.)
  const far = f.on === 'n' ? 0.75 : 0.62;
  both(a, h2 - 0.14, 0.14, [[-0.05, crown + 0.06, far], [0, 0.35, 1], [1, -0.1, 0]], into(1.9));
  a.waist.go(h2 - 0.14, 0.14, [0, 0.12, 0], into(1.9));
  a.lean.go(h2 - 0.14, 0.14, [0, 0.09 + (far - 0.62) * 0.5], into(1.9));
  a.neck.go(h2 - 0.14, 0.2, [0, -0.1, 0]);
  both(a, h2, 0.2, [[-0.05, 1.02, 0.7], [0, -0.45, 1], [1, -0.2, 0]], out(1.4));
  a.waist.go(h2, 0.22, [0, 0.72, 0], out(1.5));
  a.neck.go(h2 + 0.06, 0.2, [0, -0.36, 0]);
  f.kill(
    h2,
    () => f.attacker.point('rGrip', 'rHand').add(f.attacker.point('lGrip', 'lHand')).multiplyScalar(0.5),
    () => {
      const p = f.middle(crown);
      stage.fx.impact(p, new THREE.Vector3(0, -1, 0), 1, victim.side);
      stage.shatter.shatter(victim, { point: p, direction: f.world([0, -1, 0.35]), power: 5, burst: 0.75, wave: 0.075, coarse: 0.42 });
    },
    { collapse: [0, 0, 0.5] },
  );
  scene.at(h2 + 0.2, () => {
    stage.fx.slam(f.middle(0), 0.3, 0.6);
    scene.shake(f.middle(0), 0.7);
  });
  rock(a, h2 + 0.14, 0.05, 0, { knocks: 2 });

  const on = h2 + 1.05;
  both(a, on - 0.45, 0.5, [[-0.44, 1.14, 0.26], [-0.2, -0.9, 0.35], [0.4, 0.3, 0.85]]);
  grasp(a, on - 0.4, 0.4, 0.6);
  a.waist.go(on - 0.45, 0.5, [0, -0.04, 0]);
  a.neck.go(on - 0.45, 0.5, [0, 0.03, 0]);
  a.lean.go(on - 0.45, 0.4, [0, 0]);
  f.shoot(on + 0.05, 'after', { top: 2.65, lead: 0.5 });
  return compose(f, f.claim(on) + 0.05);
}
