// The king: a two-handed sword as long as a pawn is tall, swung by the whole weight of him.
import { rock, slide } from '../../anim/gaits';
import { hold, tool, type Goal, type Score } from '../../anim/score';
import { heave, into, linear, out, soft, type Vec } from '../../anim/track';
import { HEAD, LEFT_LIMB } from '../figures';
import type { Fight } from '../fight';

/** The sword's grip here, its blade laid through a point; `edge` is the way it cuts. */
const through = (at: Vec, point: Vec, edge: Vec): Goal => tool(at, [point[0] - at[0], point[1] - at[1], point[2] - at[2]], edge);

const READY = tool([0, 1.42, 0.5], [0, 0.9, 0.35], [0, -0.35, 0.9]);

/** Off its rest, up in front of him, and round into both fists. Returns when he stands ready. */
function draw(s: Score, at: number): number {
  s.bring('sword', at, 0.3, tool([-0.04, 1.34, 0.46], [-0.16, -0.95, 0.2], [1, 0, 0.1]), out(2));
  s.bring('sword', at + 0.3, 0.28, tool([-0.24, 1.38, 0.5], [-0.75, -0.1, 0.62], [0.1, -0.75, 0.5]), into(1.4));
  s.bring('sword', at + 0.58, 0.3, READY, out(2.2));
  s.bring('r', at + 0.24, 0.24, hold('sword', 0.06)).fingers.r.go(at + 0.2, 0.3, [2]);
  s.bring('l', at + 0.42, 0.34, hold('sword', -0.09)).fingers.l.go(at + 0.42, 0.3, [2]);
  s.waist.go(at + 0.2, 0.34, [-0.16, 0, 0]).go(at + 0.56, 0.3, [0, -0.02, 0]);
  return at + 0.88;
}

/** The point goes back down on its base, both hands over it. Returns when it stands there. */
function sheathe(f: Fight, at: number): number {
  const s = f.a;
  s.bring('sword', at, 0.5, tool([-0.16, 1.4, 0.5], [-0.6, 0.1, 0.62], [0.1, -0.75, 0.5]), soft);
  s.bring('sword', at + 0.5, 0.34, tool([0, 1.36, 0.42], [0, -1, 0.12], [1, 0, 0]), soft);
  s.bring('sword', at + 0.86, 0.2, s.first('sword'), into(2.2));
  s.bring('l', at + 0.3, 0.45, s.first('l')).fingers.l.go(at + 0.3, 0.4, [1]);
  s.bring('r', at + 0.45, 0.36, s.first('r')).fingers.r.go(at + 0.45, 0.36, [1]);
  s.waist.go(at + 0.1, 0.8, [0, 0, 0]);
  s.neck.go(at + 0.1, 0.8, [0, 0, 0]);
  f.scene.at(at + 1.06, () => f.scene.tap(s, 'sword', 'swordTip', 0.8));
  return at + 1.1;
}

/** Hacks an arm off, then cleaves the victim from the crown down, and the halves fall apart. */
export function cleave(f: Fight): number {
  const { a, v, aim, scene, stage } = f;
  f.standFor(1.16, aim.head, 0.16);
  const D = f.gap;
  const set = f.begin();
  f.notice(0.3);
  draw(a, set - 0.15);
  const there = Math.max(f.approach(set + 0.1), set + 0.75);
  f.shoot(Math.max(0.5, there - 1.5), 'wide', { top: 2.9 });
  f.brace(there - 0.35);

  // One: from over his right shoulder, down through whatever it holds on that side.
  const w1 = there + 0.25;
  a.waist.go(w1, 0.5, [-0.55, -0.1, 0], heave(0.45, 2));
  a.neck.go(w1, 0.5, [0.5, 0.06, 0]);
  a.bring('sword', w1, 0.5, tool([-0.42, 1.72, 0.16], [-0.4, 0.82, -0.42], [0.35, 0.35, 0.87]), heave(0.45, 2));
  const h1 = w1 + 0.5 + 0.16 + 0.13;
  const shoulder = aim.chest + (f.on === 'p' ? 0.02 : 0.1);
  a.waist.go(h1 - 0.13, 0.13, [0.15, 0.16, 0], into(2));
  a.neck.go(h1 - 0.13, 0.2, [-0.12, 0.08, 0]);
  a.bring('sword', h1 - 0.13, 0.13, through([-0.02, Math.min(1.5, shoulder + 0.22), 0.6], [-0.24, shoulder, D - 0.06], [0.45, -0.88, 0.1]), into(1.7));
  a.bring('sword', h1, 0.13, through([0.1, 1.14, 0.58], [0.06, Math.max(0.5, shoulder - 0.62), D - 0.1], [0.5, -0.86, 0.1]), out(2));
  a.waist.go(h1, 0.16, [0.42, 0.3, 0.04], out(2));
  const limb = LEFT_LIMB[f.on];
  f.blow(h1, {
    with: () => a.world([D - 0.06, -0.24], shoulder),
    dir: [0.35, -0.8, 0.45],
    strength: 0.62,
    metal: 'sword',
    crack: 0.7,
    then: () => {
      if (limb.length) stage.shatter.drop(f.victim, { parts: limb, motion: (_p, o) => f.world([-1.1, -0.4, 0.5], o), spin: f.world([0.5, 0, 4]), tough: 2 });
    },
  });
  f.stagger(h1, { push: 0.07, lean: 0.12, side: -0.35, twist: 0.4, bow: 0.12, tilt: 0.16 });
  f.strain(h1 + 0.34, aim.waist + 0.1, 'torso', 0.55, 0.45);

  // Two: right back over his head, a breath, and down through the middle.
  const w2 = h1 + 0.62;
  a.waist.go(w2, 0.85, [0, -0.24, 0], heave(0.5, 2));
  a.neck.go(w2, 0.85, [0, 0.16, 0]);
  a.lean.go(w2 + 0.1, 0.8, [0, -0.07], heave(0.5, 2));
  a.bring('sword', w2, 0.4, tool([-0.1, 1.5, 0.52], [-0.1, 0.95, 0.2], [0, -0.2, 0.95]), soft);
  a.bring('sword', w2 + 0.4, 0.5, tool([0, 1.98, 0.1], [0, 0.5, -0.86], [0, 0.86, 0.5]), out(1.8));
  a.bring('sword', w2 + 0.9, 0.34, tool([0, 2.0, 0.05], [0, 0.4, -0.92], [0, 0.92, 0.4]), linear);
  const h2 = w2 + 1.24 + 0.15;
  const crown = aim.crown;
  f.shoot(w2 + 0.12, 'hero', { top: 2.95 });
  f.shoot(h2 - 0.42, 'kill', { top: Math.max(2.6, f.victim.height + 0.25), from: -62 });
  a.waist.go(h2 - 0.15, 0.15, [0, 0.12, 0], into(2));
  a.lean.go(h2 - 0.15, 0.15, [0, 0.06], into(2));
  a.bring('sword', h2 - 0.15, 0.15, through([0, Math.min(1.92, crown + 0.16), 0.56], [0, crown, D], [0, -1, 0.1]), into(1.8));
  a.bring('sword', h2, 0.16, through([0, 1.02, 0.6], [0, 0.42, D + 0.02], [0, -1, 0.1]), out(1.5));
  a.waist.go(h2, 0.16, [0, 0.46, 0], out(2));
  a.neck.go(h2, 0.18, [0, -0.26, 0], out(2));
  f.kill(
    h2,
    () => {
      const at = f.middle(crown);
      stage.fx.impact(at, f.world([0, -1, 0.25]), 1, f.victim.side, 'sword');
      stage.shatter.drop(f.victim, { split: { point: f.middle(0), normal: f.world([1, 0, 0]), apart: 1.55 }, motion: (p, o) => f.world([0, 0, 0.1 + p.y * 0.12], o), tough: 2.6 });
    },
    { collapse: [0, 0, 0.3] },
  );
  scene.at(h2 + 0.17, () => {
    const p = f.middle(0.05);
    stage.fx.slam(p, 0.3, 0.75);
    scene.shake(p, 0.8);
  });
  rock(a, h2 + 0.1, 0.05, 0, { knocks: 2 });
  v.waist.go(h2, 0.1, v.waist.last, linear);

  // He stands over it, then takes the square.
  const on = h2 + 1.05;
  a.lean.go(on - 0.4, 0.4, [0, 0]);
  a.bring('sword', on - 0.35, 0.5, tool([-0.05, 1.3, 0.52], [-0.45, 0.35, 0.8], [0, -0.8, 0.5]));
  a.waist.go(on - 0.35, 0.4, [0, 0.02, 0]);
  a.neck.go(on - 0.35, 0.4, [0, 0.1, 0]);
  f.shoot(on + 0.05, 'after', { top: 2.85, lead: 0.5 });
  const there2 = f.claim(on);
  return sheathe(f, there2 + 0.05);
}

/** Turns the victim half round with the flat of a cut, takes its head off with the next, and pushes over what is left. */
export function behead(f: Fight): number {
  const { a, v, aim, scene, stage } = f;
  f.standFor(1.2, aim.neck, 0.2);
  const D = f.gap;
  const set = f.begin();
  f.notice(0.3);
  draw(a, set - 0.15);
  const there = Math.max(f.approach(set + 0.1), set + 0.75);
  f.shoot(Math.max(0.5, there - 1.5), 'wide', { top: 2.9 });
  f.brace(there - 0.35);

  // One: a flat cut into its side, from his left.
  const w1 = there + 0.22;
  const y1 = Math.min(1.36, aim.waist + 0.16);
  a.waist.go(w1, 0.52, [0.72, 0.02, 0], heave(0.45, 2));
  a.neck.go(w1, 0.5, [-0.6, 0.02, 0]);
  a.bring('sword', w1, 0.52, tool([0.42, 1.42, 0.24], [0.8, 0.22, -0.52], [-0.5, 0, -0.85]), heave(0.45, 2));
  const h1 = w1 + 0.52 + 0.14 + 0.13;
  a.waist.go(h1 - 0.13, 0.13, [-0.05, 0.12, 0], into(2));
  a.neck.go(h1 - 0.13, 0.2, [0, 0.05, 0]);
  a.bring('sword', h1 - 0.13, 0.13, through([0.12, Math.max(1.06, y1 + 0.06), 0.6], [0.2, y1, D], [-1, 0, 0]), into(1.7));
  a.bring('sword', h1 + 0.02, 0.2, through([0.2, Math.max(1.06, y1 + 0.1), 0.54], [0.36, y1 + 0.08, D - 0.1], [-1, 0, 0]), out(2));
  a.waist.go(h1 + 0.02, 0.2, [0.12, 0.06, 0], out(2));
  f.blow(h1, { with: () => a.world([D, 0.2], y1), dir: [-1, 0.1, 0.2], strength: 0.6, metal: 'sword', crack: 0.8, body: true });
  f.stagger(h1, { push: 0.1, lean: 0.17, side: 1.25, twist: 0.5, bow: -0.1, tilt: -0.22 });
  f.strain(h1 + 0.4, aim.neck, HEAD[f.on], 0.4, 0.5);

  // Two: wound up behind his right shoulder; the head goes, and the rest does not know it yet.
  const w2 = h1 + 0.55;
  const y2 = aim.neck;
  const g2 = Math.min(1.68, Math.max(1.12, y2 + 0.02));
  a.bring('sword', w2, 0.34, tool([0, 1.42, 0.55], [0.1, 0.85, 0.5], [-0.4, -0.3, 0.8]), soft);
  a.bring('sword', w2 + 0.34, 0.62, tool([-0.52, g2, 0.1], [-0.72, 0.06, -0.68], [-0.6, 0, 0.8]), heave(0.45, 2));
  a.waist.go(w2 + 0.1, 0.86, [-0.82, 0.02, 0], heave(0.5, 2));
  a.neck.go(w2 + 0.1, 0.86, [0.72, 0.04, 0]);
  a.bring('sword', w2 + 0.96, 0.32, tool([-0.54, g2, 0.06], [-0.68, 0.06, -0.73], [-0.6, 0, 0.8]), linear);
  const h2 = w2 + 1.28 + 0.13;
  f.shoot(w2 + 0.12, 'hero', { top: 2.75 });
  f.shoot(h2 - 0.4, 'kill', { top: Math.max(2.6, f.victim.height + 0.35) });
  a.waist.go(h2 - 0.13, 0.13, [0.02, 0.08, 0], into(1.8));
  a.neck.go(h2 - 0.13, 0.13, [0, 0, 0], into(1.8));
  a.bring('sword', h2 - 0.13, 0.13, through([-0.06, g2, 0.6], [0, y2, D], [1, 0, 0]), into(1.8));
  a.bring('sword', h2, 0.18, tool([0.42, g2 + 0.02, 0.38], [0.92, 0.04, 0.3], [0.2, 0, -1]), out(1.7));
  a.waist.go(h2, 0.2, [0.62, 0.06, 0], out(2));
  a.neck.go(h2, 0.24, [-0.45, 0, 0], out(2));
  f.kill(
    h2,
    () => {
      stage.fx.impact(f.middle(y2), f.world([1, 0.12, 0.1]), 0.9, f.victim.side, 'sword');
      stage.fx.crack(f.middle(y2), 1, f.victim.side);
      stage.shatter.drop(f.victim, { parts: [HEAD[f.on]], motion: (_p, o) => f.world([2.7, 1.7, 0.5], o), spin: f.world([0.6, 3.2, -4.5]), tough: 9 });
    },
    { collapse: null, grand: true },
  );
  // What is left sways, and stands.
  rock(v, h2 + 0.01, 0.06, -1.3, { knocks: 3 });
  v.waist.go(h2, 0.1, [-0.1, 0.02, 0.05], out(2)).go(h2 + 0.12, 0.6, [0, 0.12, 0]);

  // He lowers the sword and walks through it: base against base, and over it goes.
  const on = h2 + 1.0;
  a.bring('sword', on - 0.5, 0.5, tool([-0.05, 1.32, 0.52], [-0.5, 0.4, 0.75], [0, -0.8, 0.5]));
  a.waist.go(on - 0.5, 0.5, [0, 0.04, 0]);
  a.neck.go(on - 0.5, 0.5, [0, 0.1, 0]);
  const touch = D - f.least + 0.03;
  const push = slide(a, on, [a.here[0] + touch, 0], { speed: 1.6, up: 0.3, down: 0.05, lean: 0.03 });
  scene.at(push, () => {
    const foot = f.world([0, 0, 1]);
    stage.fx.knock(f.middle(0).addScaledVector(foot, -0.35), 0.1, 1, 1);
    stage.shatter.drop(f.victim, { motion: (p, o) => f.world([0, 0, 0.35 + p.y * 1.25], o), spin: f.world([1.15, 0, 0]), tough: 2.2 });
  });
  scene.dismiss(v, push + 0.5);
  f.shoot(on + 0.1, 'after', { top: 2.85, lead: 0.4 });
  a.waist.go(push - 0.1, 0.12, [0, 0.14, 0], out(2)).go(push + 0.1, 0.4, [0, 0, 0]);
  const there2 = f.claim(push + 0.6);
  return sheathe(f, there2 + 0.05);
}
