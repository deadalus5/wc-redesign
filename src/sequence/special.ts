// The moves that come once in a game, if at all: a king taking shelter behind a tower, a pawn
// that becomes something greater, and the fall of a king.
import * as THREE from 'three';
import { journey, rock, slide } from '../anim/gaits';
import { palm, tool, type Goal, type Score, type Spot } from '../anim/score';
import { grind, heave, into, out, soft } from '../anim/track';
import type { MoveEvent } from '../chess/game';
import { squareCentre, type Side } from '../game/squares';
import type { Actor } from '../pieces/actor';
import type { PieceType } from '../pieces/kit';
import type { Plan, Stage } from './moves';
import { Scene } from './scene';
import { turnTo } from './walks';

/** How far the tower stands forward, and the king swings back, to pass each other, metres. */
const FORWARD = 0.3;
const BACK = 0.72;

/** The king strikes the board: a tower comes to him, and he goes round behind it. */
export function planCastle(stage: Stage, event: MoveEvent): Plan {
  const king = stage.cast.at(event.from);
  const rook = stage.cast.at(event.castle!.rookFrom);
  if (!king || !rook) throw new Error(`nobody to castle on ${event.from} and ${event.castle!.rookFrom}`);
  const scene = new Scene(stage);
  const k = scene.cast(king);
  const r = scene.cast(rook, rook.heading, 0.5);
  const kTo = k.spot(squareCentre(event.to));
  const rTo = r.spot(squareCentre(event.castle!.rookTo));
  const kWay = Math.sign(journey(k, kTo).bearing);
  const rWay = journey(r, rTo).bearing;
  const lifted = tool([0, 1.34, 0.45], [0, -1, 0.1], [1, 0, 0]);

  // An order.
  scene.wake(k, 0, 0.9);
  k.neck.go(0.05, 0.36, [kWay * 0.62, 0.05, 0]);
  k.waist.go(0.05, 0.36, [kWay * 0.12, -0.05, 0]).go(0.5, 0.14, [kWay * 0.1, 0.06, 0], into(2)).go(0.7, 0.4, [0, 0, 0]);
  k.bring('sword', 0.08, 0.38, lifted, heave(0.45, 2)).bring('sword', 0.52, 0.12, k.first('sword'), into(2.4));
  scene.at(0.64, () => {
    scene.tap(k, 'sword', 'swordTip', 1);
    scene.shake(king.root.position, 0.3);
  });

  // The tower looks round, breaks loose of the floor, and comes.
  scene.wake(r, 0.72, 0.9);
  r.turn('eyes', 0.8, 0.5, [rWay, 0, 0], grind(4, 0.5));
  const [a0, l0] = r.here;
  const inch = (d: number): Spot => [a0 + d * Math.cos(rWay), l0 + d * Math.sin(rWay)];
  slide(r, 1.2, inch(0.05), { speed: 0.9, up: 0.08, down: 0.05, lean: 0.012 });
  slide(r, 1.38, inch(0.13), { speed: 1.1, up: 0.1, down: 0.05, lean: 0.016 });
  const here = slide(r, 1.58, [rTo[0] + FORWARD, rTo[1]], { speed: 4.2, up: 0.6, down: 0.14, lean: 0.03 });
  rock(r, here - 0.05, 0.07, rWay, { knocks: 3 });
  r.turn('eyes', here + 0.15, 0.5, [0, 0, 0], grind(4, 0.5));

  // He goes round behind it, near the edge of the board.
  k.bring('sword', here - 0.5, 0.3, lifted);
  const t0 = turnTo(k, here - 0.35, kWay * 1.15, 3.4);
  k.neck.go(here - 0.1, 0.4, [0, 0.02, 0]);
  const there = slide(k, t0 - 0.12, kTo, { speed: 3.1, up: 0.5, down: 0.4, lean: 0.04, bulge: kWay * BACK });
  const still = rock(k, there - 0.05, 0.04, 0, { knocks: 2 });
  k.bring('sword', there + 0.2, 0.2, k.first('sword'), into(2.4));
  scene.at(there + 0.4, () => scene.tap(k, 'sword', 'swordTip', 0.8));
  const turned = turnTo(k, there - 0.15, 0, 3);
  k.neck.go(there, 0.4, [0, 0, 0]);

  // And it closes the gap in front of him.
  const shut = slide(r, there - 0.2, rTo, { speed: 0.9, up: 0.12, down: 0.05 });
  const shutStill = rock(r, shut - 0.03, 0.045, Math.PI, { knocks: 3 });
  const end = Math.max(still, turned, there + 0.5, shutStill);
  scene.at(end, () => {
    stage.cast.relocate(king, event.to);
    stage.cast.relocate(rook, event.castle!.rookTo);
  });
  return { scene, mover: k, end };
}

/** Cracks climbing a figure from its foot to its crown, on the side it is seen from. */
function climb(scene: Scene, stage: Stage, actor: Actor, at: number, seconds: number, steps: [height: number, part: string, reach: number][], side: THREE.Vector3): void {
  steps.forEach(([height, part, reach], i) => {
    scene.at(at + (seconds * i) / steps.length, () => {
      const turn = i % 2 ? 0.5 : -0.4;
      const way = side.clone().applyAxisAngle(UP, turn);
      const p = actor.root.position.clone().addScaledVector(way, actor.radius * 0.7).setY(height);
      const c = actor.crack(p, part, 0.02);
      const from = scene.time;
      scene.later(from, from + 0.4, (u) => {
        c.w = reach * out(2)(u);
      });
      stage.fx.crack(p, 0.45 + (0.45 * i) / steps.length, actor.side);
    });
  });
}
const UP = new THREE.Vector3(0, 1, 0);

/** The pawn has crossed the whole board. It breaks, and what comes up through the floor is not a pawn. */
export function promote(plan: Plan, stage: Stage, event: MoveEvent): void {
  const { scene, mover: s } = plan;
  const pawn = s.actor;
  const type = event.promotion as PieceType;
  const height = stage.cast.kit.templates[type].height;
  const at = squareCentre(event.to);
  const yaw = event.color === 'w' ? Math.PI : 0;
  const front = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const across = new THREE.Vector3(front.z, 0, -front.x);
  const t = plan.end + 0.1;

  // Seen from before it, with the whole board behind.
  scene.film(t, 'hero', () => ({
    a: at.clone().addScaledVector(across, 0.4),
    b: at.clone().addScaledVector(across, -0.4),
    tall: [pawn.height, height],
    top: height + 0.25,
    viewer: at.clone().addScaledVector(front, 6).setY(1),
    from: -20,
    with: [pawn],
  }));
  scene.wake(s, t, 1);

  // It strikes the stone at its feet.
  const up = t + 0.3;
  s.bring('mace', up, 0.26, tool([-0.36, 0.86, 0.14], [-0.8, 0.1, 0.5], [0.4, 0.4, 0.8]));
  s.bring('mace', up + 0.26, 0.34, tool([-0.24, 1.26, 0.12], [-0.05, 0.85, -0.45], [0, 0.6, 0.75]), out(2));
  s.waist.go(up, 0.6, [-0.3, -0.16, 0], heave(0.5, 2));
  s.neck.go(up, 0.6, [0.2, -0.05, 0]);
  const hit = up + 0.6 + 0.22 + 0.13;
  const struck: Goal = tool([-0.1, 0.47, 0.5], [0.12, -0.96, 0.05], [0, 0, 1]);
  s.bring('mace', hit - 0.13, 0.13, struck, into(1.8));
  s.waist.go(hit - 0.13, 0.13, [0.12, 0.72, 0], into(1.8));
  s.neck.go(hit - 0.13, 0.13, [0, -0.2, 0]);
  scene.at(hit, () => {
    const p = pawn.point('maceHead', 'mace');
    p.y = Math.max(0.04, p.y - 0.06);
    stage.fx.impact(p, UP, 0.5, event.color, 'mace');
    stage.fx.slam(p.setY(0), 0.2, 0.5);
    stage.fx.audio?.rising(at, 2.6);
    scene.shake(at, 0.4);
  });
  // And stands up, and looks up, while it cracks from the floor to the crown.
  s.bring('mace', hit + 0.24, 0.5, tool([-0.44, 0.7, 0.12], [-0.3, -0.9, 0.2], [0, 0, 1]));
  s.waist.go(hit + 0.24, 0.55, [0, -0.1, 0]);
  s.neck.go(hit + 0.24, 0.6, [0, -0.34, 0]);
  climb(scene, stage, pawn, hit + 0.12, 0.95, [[0.1, 'root', 0.4], [0.34, 'root', 0.45], [0.6, 'root', 0.5], [0.85, 'torso', 0.5], [1.25, 'head', 0.5]], front);
  const burst = hit + 1.2;
  s.moves.push((time, g) => {
    // It trembles, more and more.
    const u = (time - hit - 0.2) / (burst - hit - 0.2);
    if (u <= 0 || u > 1.4) return;
    g.tiltLeft += 0.02 * u * u * Math.sin(time * 71);
    g.tiltFront += 0.02 * u * u * Math.sin(time * 58 + 1);
  });

  const seconds = 1.25;
  const land = burst + 0.1 + seconds + 0.16;
  const end = land + 1.25;
  scene.at(burst, () => {
    stage.cast.detach(pawn);
    stage.shatter.shatter(pawn, { point: at.clone().setY(0.02), direction: UP, power: 2.7, burst: 0.9, wave: 0.2, coarse: 0.4 });
    stage.fx.impact(at.clone().setY(0.3), UP, 0.9, event.color);
    stage.fx.collapse(at, pawn.height, front.clone().multiplyScalar(0.2), event.color);
    stage.slowMotion();
    const risen = stage.cast.spawn(type, event.color as Side, event.to);
    const n = scene.cast(risen, risen.heading, scene.time);
    n.moves.push((time, g) => {
      const u = (time - burst - 0.1) / seconds;
      if (u < 1) g.up -= (height + 0.05) * (1 - heave(0.42, 1.8)(Math.max(0, u)));
      // A hand's breadth too far, and down on to the board.
      else if (time < land) g.up += 0.09 * Math.sin((Math.PI * (time - burst - 0.1 - seconds)) / 0.16);
    });
    risen.wake(1);
    stage.shatter.setPusher(risen, true);
    // It wakes: a look to one side, and the other.
    n.nod(land + 0.12, 0.3, [0.35, -0.05, 0]).nod(land + 0.55, 0.36, [-0.3, 0.02, 0]).nod(land + 0.95, 0.25, [0, 0, 0]);
    rock(n, land, 0.05, 0, { knocks: 3 });
    scene.settle(n, end);
  });
  scene.dismiss(s, burst + 2);
  scene.during(burst + 0.1, burst + 0.1 + seconds, (_t, dt) => stage.fx.grind(at, 0.44, 1.5, 0, 1, dt));
  scene.at(land + 0.02, () => {
    stage.fx.slam(at, 0.46, 0.85);
    scene.shake(at, 0.9);
  });
  scene.at(land + 0.4, () => stage.shatter.setPusher(null));
  scene.tl.onAbort(() => stage.shatter.setPusher(null));
  scene.tl.marks.promoted = burst;
  plan.end = end;
}

/** How far a falling king can go in a direction before something stops it, and what that is. */
interface Fall {
  x: number;
  z: number;
  /** How far over it goes, radians. */
  angle: number;
}

/** Find it room to fall: straight ahead if it may, else wherever the board is emptiest. */
function roomToFall(stage: Stage, king: Actor, event: MoveEvent): Fall {
  const at = king.root.position;
  const moved = squareCentre(event.to);
  const things: { x: number; z: number; radius: number; height: number }[] = stage.cinema.scenery.map((o) => ({ ...o }));
  for (const a of stage.cast.living()) {
    if (a === king || a.square === event.capturedSquare) continue;
    const p = a.square === event.from ? moved : a.root.position;
    things.push({ x: p.x, z: p.z, radius: a.radius, height: a.height });
  }
  const heading = king.heading;
  let best: Fall = { x: Math.sin(heading), z: Math.cos(heading), angle: 1.62 };
  let least = Infinity;
  for (let i = 0; i < 24; i++) {
    const turn = (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 12);
    const x = Math.sin(heading + turn);
    const z = Math.cos(heading + turn);
    let angle = 1.62;
    for (const o of things) {
      const along = (o.x - at.x) * x + (o.z - at.z) * z;
      const off = Math.abs((o.x - at.x) * z - (o.z - at.z) * x);
      if (along < 0 || off > o.radius + 0.42 || along - o.radius > king.height + king.radius) continue;
      // It comes to rest against the top of that.
      const near = Math.max(0.05, along - o.radius * 0.6 - king.radius);
      angle = Math.min(angle, Math.max(0.5, Math.atan2(near, o.height) + 0.12));
    }
    const cost = (1.62 - angle) * 3 + Math.abs(turn) * 0.16;
    if (cost < least) {
      least = cost;
      best = { x, z, angle };
    }
  }
  return best;
}

/** A tall stone going over: its lean from moment to moment, from the point of balance to `stop`. */
function topple(from: number, stop: number, height: number): { seconds: number; at: (t: number) => number } {
  const k = (3 * 9.81) / (2 * height);
  const step = 1 / 240;
  const leans = [from];
  let lean = from;
  let speed = 0.25;
  while (lean < stop && leans.length < 1200) {
    speed += k * Math.sin(lean) * step;
    lean += speed * step;
    leans.push(lean);
  }
  return {
    seconds: (leans.length - 1) * step,
    at: (t) => {
      const i = Math.min(leans.length - 1, Math.max(0, t / step));
      const a = Math.floor(i);
      const b = Math.min(leans.length - 1, a + 1);
      return leans[a] + (leans[b] - leans[a]) * (i - a);
    },
  };
}

/** The king is mated. He lets go of his sword, cracks from the floor up, and goes over like any other king. */
export function mate(plan: Plan, stage: Stage, event: MoveEvent): void {
  const { scene } = plan;
  const loser: Side = event.color === 'w' ? 'b' : 'w';
  const king = stage.cast.living().find((a) => a.type === 'k' && a.side === loser);
  if (!king) throw new Error('no king to mate');
  const T = plan.end + 0.2;
  const s: Score = scene.cast(king, king.heading, T);
  scene.settle(plan.mover, T);
  const at = king.root.position.clone();
  const fall = roomToFall(stage, king, event);
  const way = new THREE.Vector3(fall.x, 0, fall.z);
  const front = new THREE.Vector3(Math.sin(king.heading), 0, Math.cos(king.heading));
  /** The way he falls, counted from his front to his left. */
  const turn = Math.atan2(way.x * front.z - way.z * front.x, way.dot(front));

  scene.film(T, 'hero', () => ({
    a: at.clone().addScaledVector(front, -0.35),
    b: at.clone().addScaledVector(front, 0.35),
    tall: [king.height, king.height],
    top: king.height + 0.2,
    viewer: at.clone().addScaledVector(front, 5).add(new THREE.Vector3(front.z, 0, -front.x).multiplyScalar(4)),
    from: -40,
    with: [king],
  }));

  // He looks for a way out, to one side and to the other.
  scene.wake(s, T, 1);
  s.neck.go(T + 0.25, 0.42, [0.75, 0, 0], heave(0.45, 2)).go(T + 0.95, 0.6, [-0.75, 0, 0], heave(0.45, 2)).go(T + 1.85, 0.5, [0, 0.36, 0], soft);
  s.waist.go(T + 0.25, 0.42, [0.12, 0, 0]).go(T + 0.95, 0.6, [-0.12, 0, 0]).go(T + 1.85, 0.5, [0, 0.08, 0]);

  // His hands open.
  const drop = T + 2.2;
  s.fingers.l.go(drop - 0.25, 0.3, [0.2]);
  s.fingers.r.go(drop - 0.25, 0.3, [0.2]);
  scene.at(drop, () => {
    stage.shatter.drop(king, {
      parts: ['sword'],
      motion: (_p, o) => o.copy(front).multiplyScalar(0.55),
      spin: new THREE.Vector3(front.z, 0, -front.x).multiplyScalar(0.9),
      tough: Infinity,
    });
  });
  const ringing = drop + 0.62;
  scene.at(ringing, () => stage.fx.audio?.ring(at.clone().addScaledVector(front, 0.8), 'sword', 1));
  scene.at(ringing + 0.24, () => stage.fx.audio?.ring(at.clone().addScaledVector(front, 0.8), 'sword', 0.5));
  for (const [h, x] of [['r', -1], ['l', 1]] as const) s.bring(h, drop + 0.02, 0.9, palm([x * 0.47, 1.06, 0.2], [x * 0.12, -0.95, 0.28], [x * -0.5, 0.25, 0.8]));
  s.neck.go(drop + 0.3, 0.7, [0, -0.2, 0]);
  s.waist.go(drop + 0.3, 0.8, [0, -0.06, 0]);

  // It begins at the floor.
  const crack = drop + 0.75;
  climb(scene, stage, king, crack, 1.25, [[0.12, 'root', 0.5], [0.45, 'root', 0.55], [0.85, 'root', 0.6], [1.25, 'torso', 0.55], [1.6, 'torso', 0.55], [2.05, 'head', 0.5]], front);

  // He sways, and does not come back.
  const r = king.radius * 0.97;
  const balance = Math.atan2(r, king.height * 0.42);
  const over = crack + 1.35;
  const { seconds, at: lean } = topple(balance, fall.angle, king.height);
  const hit = over + 0.75 + seconds;
  rock(s, crack + 0.5, 0.05, turn + Math.PI, { knocks: 2 });
  s.moves.push((t, g) => {
    if (t < over) return;
    const u = (t - over) / 0.75;
    const a = u < 1 ? balance * into(1.7)(u) * (0.55 + 0.45 * u) : lean(t - over - 0.75);
    g.tiltFront += a * Math.cos(turn);
    g.tiltLeft += a * Math.sin(turn);
  });
  const lying = at.clone().addScaledVector(way, king.height * 0.95);
  scene.film(over + 0.1, 'wide', () => ({
    a: at,
    b: lying,
    tall: [king.height, 0.6],
    top: king.height + 0.25,
    with: [king],
  }));

  scene.tl.marks.hit = hit;
  scene.at(hit, () => {
    stage.cast.fell(king);
    const head = king.point('neck', 'head');
    const body = at.clone().lerp(head, 0.6).setY(0.06);
    const roll = new THREE.Vector3(way.z, 0, -way.x);
    stage.fx.slam(body, 0.7, 1);
    stage.fx.slam(at, king.radius, 0.7);
    stage.fx.impact(head.clone().setY(0.1), UP, 1, loser);
    stage.fx.collapse(body, 1.2, way, loser);
    scene.shake(body, 1);
    // His head breaks off and goes on alone.
    stage.shatter.drop(king, { parts: ['head'], motion: (_p, o) => o.copy(way).multiplyScalar(2.3).setY(1.1), spin: roll.clone().multiplyScalar(7), tough: Infinity });
    stage.shatter.shatter(king, {
      point: body,
      direction: way.clone().multiplyScalar(0.7).setY(0.5),
      power: 3.4,
      burst: 1.1,
      wave: 0.06,
      coarse: 0.5,
      keep: true,
      motion: (p, o) => o.copy(way).multiplyScalar(0.5 * p.y),
    });
    stage.slowMotion(true);
  });
  scene.dismiss(s, hit + 3);

  // The other army strikes the board: once, and once more.
  const winners = stage.cast.actors;
  for (const [i, when] of [hit + 1.7, hit + 2.35].entries()) {
    for (const [j, late] of [0, 0.03, 0.06].entries()) {
      scene.at(when + late, () => {
        const army = winners.filter((a) => a.alive && a.side === event.color);
        army.forEach((a, n) => {
          if (n % 3 !== j) return;
          if (i === 0) a.wake(1);
          a.jolt(at.x - a.root.position.x, at.z - a.root.position.z, 0.075);
        });
      });
    }
    scene.at(when + 0.27, () => {
      const army = winners.filter((a) => a.alive && a.side === event.color);
      for (const a of army.slice(0, 6)) stage.fx.knock(a.root.position, a.radius, 1, 1);
      stage.fx.shake(0.35);
    });
  }
  scene.at(hit + 3.1, () => {
    for (const a of winners) if (a.alive && a.side === event.color) a.wake(0);
  });
  plan.end = hit + 3.5;
}

