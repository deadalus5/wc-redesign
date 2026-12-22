import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { leap, march, near, rock, slide } from '../src/anim/gaits';
import { Score, type Spot } from '../src/anim/score';
import { EDGE, tip } from '../src/anim/tip';
import { SQUARE } from '../src/game/squares';
import type { Actor } from '../src/pieces/actor';
import type { PieceType } from '../src/pieces/kit';
import { makeCast } from './support/hall';

const cast = makeCast();
const piece = (type: PieceType): Actor => cast.spawn(type, 'w', 'd4');
const HZ = 240;

/** Play a score from start to end, looking at the piece at every step. */
function watch(s: Score, end: number, look: (t: number) => void): void {
  for (let i = 0; i <= Math.ceil(end * HZ); i++) {
    s.play(i / HZ);
    s.actor.root.updateMatrixWorld();
    look(i / HZ);
  }
}

/** The lowest point of the rim of the base. */
function lowest(actor: Actor, out = new THREE.Vector3()): THREE.Vector3 {
  const r = actor.radius * EDGE;
  const p = new THREE.Vector3();
  out.set(0, Infinity, 0);
  for (let i = 0; i < 180; i++) {
    p.set(Math.sin((i * Math.PI) / 90) * r, 0, Math.cos((i * Math.PI) / 90) * r).applyMatrix4(actor.root.matrixWorld);
    if (p.y < out.y) out.copy(p);
  }
  return out;
}

const places: [string, Spot][] = [
  ['one square ahead', [SQUARE, 0]],
  ['two squares ahead', [2 * SQUARE, 0]],
  ['a diagonal', [SQUARE, SQUARE]],
  ['back and to the right', [-3 * SQUARE, -2 * SQUARE]],
  ['a hand’s breadth', [0.1, 0.02]],
];

describe('tip', () => {
  it('turns a figure on the edge of its base: that edge stays on the floor and nothing goes through it', () => {
    const actor = piece('k');
    for (const [l, f] of [[0.2, 0], [0, 0.3], [-0.1, 0.15], [0.05, -0.4]]) {
      actor.placeOn('d4');
      actor.root.rotation.y = 0.9;
      tip(actor.root, l, f, actor.radius * EDGE);
      actor.root.updateMatrixWorld();
      expect(lowest(actor).y).toBeCloseTo(0, 4);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(actor.root.quaternion);
      expect(Math.acos(up.y)).toBeCloseTo(Math.hypot(l, f), 5);
      // It leans the way it was asked to: towards its left and its front.
      const local = up.applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.9);
      expect(Math.atan2(local.x, local.z)).toBeCloseTo(Math.atan2(l, f), 5);
    }
  });
});

describe('gaits', () => {
  const ways: [string, PieceType, (s: Score, to: Spot) => number][] = [
    ['march', 'p', (s, to) => march(s, 0.2, to)],
    ['slide', 'r', (s, to) => slide(s, 0.2, to, { speed: 3.9, up: 0.6, down: 0.13, lean: 0.03 })],
    ['glide', 'b', (s, to) => slide(s, 0.2, to, { speed: 3.5, up: 0.6, down: 0.55, lean: 0.035, smooth: true })],
    ['leap', 'n', (s, to) => leap(s, 0.2, to, 1.2)],
  ];

  for (const [name, type, go] of ways) {
    it(`${name}: arrives where it was sent, standing straight, and never through the floor`, () => {
      const actor = piece(type);
      for (const [where, to] of places) {
        actor.placeOn('d4');
        const s = new Score(actor);
        const goal = s.world(to);
        const start = actor.root.position.clone();
        const end = go(s, to);
        let deepest = 0;
        let last = start.clone();
        let fastest = 0;
        watch(s, end + 0.05, (t) => {
          deepest = Math.min(deepest, lowest(actor).y);
          fastest = Math.max(fastest, actor.root.position.distanceTo(last) * HZ);
          last = actor.root.position.clone();
          if (t <= 0.2) expect(actor.root.position.distanceTo(start), where).toBeLessThan(1e-9);
        });
        expect(actor.root.position.distanceTo(goal), where).toBeLessThan(1e-4);
        expect(actor.root.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw)), where).toBeLessThan(1e-4);
        expect(deepest, where).toBeGreaterThan(-1e-4);
        expect(s.here, where).toEqual(to);
        // Heavy things: nothing jumps from one place to another between two frames.
        expect(fastest, where).toBeLessThan(name === 'leap' ? 13 : 7);
      }
    });
  }

  it('a rocked statue never slips on the edge it stands on', () => {
    const actor = piece('p');
    actor.placeOn('d4');
    const s = new Score(actor);
    const end = march(s, 0, [2 * SQUARE, 0]);
    const foot = new THREE.Vector3();
    const was = new THREE.Vector3();
    let slip = 0;
    let time = 0;
    watch(s, end, () => {
      const tilt = Math.hypot(s.ground.tiltLeft, s.ground.tiltFront);
      lowest(actor, foot);
      // While it is well over on one edge, that edge is where it was a moment ago.
      if (tilt > 0.03) {
        const moved = Math.hypot(foot.x - was.x, foot.z - was.z);
        if (moved < 0.05) {
          slip += moved;
          time += 1 / HZ;
        }
      }
      was.copy(foot);
    });
    expect(time).toBeGreaterThan(end * 0.4);
    // (It rolls round the rim as it turns, so the lowest point creeps a little.)
    expect(slip / time).toBeLessThan(1.4);
  });

  it('something knocked off balance comes back to where it stood', () => {
    const actor = piece('q');
    actor.placeOn('d4');
    const s = new Score(actor);
    const end = rock(s, 0.1, 0.14, 2.2);
    let most = 0;
    watch(s, end + 0.02, () => (most = Math.max(most, Math.hypot(s.ground.tiltLeft, s.ground.tiltFront))));
    expect(most).toBeCloseTo(0.14, 2);
    expect(s.ground.tiltLeft).toBe(0);
    expect(s.ground.tiltFront).toBe(0);
  });

  it('turns the short way round', () => {
    expect(near(3, -3)).toBeCloseTo(3 - 2 * Math.PI);
    expect(near(0.5, 0.2)).toBeCloseTo(0.5);
    expect(near(0, 4 * Math.PI)).toBeCloseTo(4 * Math.PI);
  });
});
