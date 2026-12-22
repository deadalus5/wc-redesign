import * as THREE from 'three';
import { Score } from '../anim/score';
import { EDGE } from '../anim/tip';
import type { Metal } from '../audio/audio';
import type { Angle } from '../cinema/cinema';
import type { Actor } from '../pieces/actor';
import type { Stage } from './moves';
import { Timeline } from './timeline';

/** What a piece was doing a frame ago, to notice what it is touching. */
interface Acting {
  score: Score;
  /** It takes part from the start until this moment (then it is rubble, or somebody else's). */
  until: number;
  x: number;
  z: number;
  yaw: number;
  up: number;
  fall: number;
  tiltLeft: number;
  tiltFront: number;
  fresh: boolean;
  /** Carried things, watched for how fast they go. */
  tips: { part: string; mark: string; last: THREE.Vector3; fast: boolean }[];
}

/** What a shot must hold: two places (one figure at each, or one figure and where it will fall). */
export interface Frame {
  a: THREE.Vector3;
  b: THREE.Vector3;
  /** Heights of what stands there, metres. */
  tall: [a: number, b: number];
  /** The highest thing to keep in the picture. */
  top: number;
  /** Seen from about here (by default from where the last shot was taken, or the player sits). */
  viewer?: THREE.Vector3;
  /** A side to see it from, in degrees (see `Cinema.twoShot`). */
  from?: number;
  bokeh?: number;
  /** Pieces that belong in the picture and so cannot be in its way. */
  with: Actor[];
}

/** Ends of the things that are swung. */
const TIPS: Record<string, [part: string, mark: string][]> = {
  p: [['mace', 'maceHead']],
  b: [['staff', 'staffHead'], ['staff', 'staffFoot']],
  k: [['sword', 'swordTip']],
  q: [['rHand', 'rGrip'], ['lHand', 'lGrip']],
  n: [],
  r: [],
};

const _p = new THREE.Vector3();

/**
 * A move being played out: the scores of the pieces that take part, and what follows from
 * them. The choreography says only how the stones move. What that sounds like, and the dust it
 * raises, is worked out here from the motion itself: a base that slides grinds, an edge that
 * comes down knocks, a figure that lands slams, and the pieces standing near it shake.
 */
export class Scene {
  readonly tl = new Timeline();
  private readonly acting: Acting[] = [];
  private readonly busy = new Set<Actor>();
  private readonly running: { from: number; to: number; fn: (u: number) => void }[] = [];
  /** Seconds into the scene. */
  time = 0;
  private readonly settled = new Set<Score>();
  /** Where the last shot was taken from: the next is taken from the same side of things. */
  private eye: THREE.Vector3 | null = null;

  constructor(readonly stage: Stage) {
    this.tl.frame = (t, dt) => this.play(t, dt);
  }

  /** Give a piece a part in the scene; it stands as it was carved until `from`. */
  cast(actor: Actor, heading = actor.heading, from = 0): Score {
    actor.steady();
    const score = new Score(actor).stand(actor.root.position, heading).facing(angle(actor.heading - heading));
    score.away.go(from, 0.35, [1]);
    const tips = TIPS[actor.type].map(([part, mark]) => ({ part, mark, last: new THREE.Vector3(), fast: false }));
    this.acting.push({ score, until: Infinity, x: 0, z: 0, yaw: 0, up: 0, fall: 0, tiltLeft: 0, tiltFront: 0, fresh: true, tips });
    actor.featured = true;
    this.busy.add(actor);
    return score;
  }

  /** From `time` on, a piece no longer follows its score. */
  dismiss(score: Score, time: number): void {
    const a = this.acting.find((x) => x.score === score);
    if (a) a.until = Math.min(a.until, time);
  }

  at(time: number, fn: () => void): this {
    this.tl.at(time, fn);
    return this;
  }

  during(from: number, to: number, fn: (local: number, dt: number) => void): this {
    this.tl.span(from, to - from, fn);
    return this;
  }

  /** Something that starts while the scene plays: called with 0..1 as time goes from one moment to another. */
  later(from: number, to: number, fn: (u: number) => void): void {
    this.running.push({ from, to, fn });
  }

  /** A great weight has come down at a point: the pieces standing near it rock on their bases. */
  shake(at: THREE.Vector3, force: number): void {
    this.stage.cast.shake(at, force, this.busy);
  }

  private play(t: number, dt: number): void {
    this.time = t;
    for (const a of this.acting) {
      if (t > a.until) continue;
      a.score.play(t);
      this.feel(a, dt);
    }
    this.squeeze();
    for (let i = this.running.length - 1; i >= 0; i--) {
      const r = this.running[i];
      const u = Math.min(1, (t - r.from) / (r.to - r.from));
      r.fn(u);
      if (u >= 1) this.running.splice(i, 1);
    }
  }

  /** A piece grinding between two others shoulders them: they tip away from it and fall back. */
  private squeeze(): void {
    for (const { score, until } of this.acting) {
      const { actor, ground } = score;
      if (this.time > until || ground.up > 0.1 || !actor.alive) continue;
      const p = actor.root.position;
      for (const other of this.stage.cast.living()) {
        const dx = other.root.position.x - p.x;
        const dz = other.root.position.z - p.z;
        const room = actor.radius + other.radius - 0.004;
        if (dx * dx + dz * dz > room * room || this.busy.has(other) || other.jolted) continue;
        other.jolt(dx, dz, 0.07);
        _p.set((p.x + other.root.position.x) / 2, 0.08, (p.z + other.root.position.z) / 2);
        this.stage.fx.knock(_p, 0.05, 0.6, 0.6);
      }
    }
  }

  /** What a piece is touching, and how hard. */
  private feel(a: Acting, dt: number): void {
    const { score } = a;
    const { actor, ground: g } = score;
    const { fx } = this.stage;
    const { x, z } = actor.root.position;
    const p = _p.set(x, 0, z);
    // Where the base is without the tilt (tipping moves the root about its edge).
    const radius = actor.radius * EDGE;
    const pace = score.pace(Math.max(dt, 1e-6));
    if (!a.fresh && dt > 1e-6) {
      const tilt = Math.hypot(g.tiltLeft, g.tiltFront);
      const s = Math.sin(score.yaw);
      const c = Math.cos(score.yaw);
      if (g.up > 0.004) {
        a.fall = Math.max(0, (a.up - g.up) / dt);
      } else {
        if (a.up > 0.004) {
          // Down out of the air.
          const force = Math.min(1, Math.max(a.fall, (a.up - g.up) / dt) / 6.5);
          if (force > 0.12) {
            fx.slam(p, radius, force * (0.55 + 0.45 * actor.heft));
            this.shake(p, force * (0.5 + 0.5 * actor.heft));
          } else fx.knock(p, radius, actor.heft, force * 4);
          a.fall = 0;
        }
        // Slip at the edge it stands on (or at the middle of the rim, standing flat).
        const turn = angle(score.yaw - a.yaw) / dt;
        let vx = pace.ahead;
        let vl = pace.left;
        let slip: number;
        if (tilt > 0.02) {
          const el = (g.tiltLeft / tilt) * radius;
          const ef = (g.tiltFront / tilt) * radius;
          // Velocity of the edge: that of the middle plus the turn about it (left is +90 degrees).
          vx -= turn * el;
          vl += turn * ef;
          slip = Math.hypot(vx, vl);
        } else slip = Math.hypot(vx, vl, turn * radius * 0.6);
        if (slip > 0.03) fx.grind(p, radius, slip, Math.atan2(s * vx + c * vl, c * vx - s * vl), actor.heft, dt);
        // An edge coming down: the tilt passes through level.
        const was = Math.hypot(a.tiltLeft, a.tiltFront);
        if (was > 0.004 && a.tiltLeft * g.tiltLeft + a.tiltFront * g.tiltFront <= 0.15 * was * Math.max(tilt, 0.002)) {
          const speed = (Math.hypot(g.tiltLeft - a.tiltLeft, g.tiltFront - a.tiltFront) / dt) * radius;
          const force = Math.min(1, speed / 1.1);
          _p.set(x - s * Math.sign(a.tiltFront) * radius * 0.5, 0, z - c * Math.sign(a.tiltFront) * radius * 0.5);
          fx.knock(_p, radius * 0.8, actor.heft, force);
          if (force > 0.75 && actor.heft > 0.6) this.shake(p, force * 0.35);
        }
      }
      for (const tip of a.tips) {
        actor.point(tip.mark, tip.part, _p);
        const speed = _p.distanceTo(tip.last) / dt;
        if (!tip.fast && speed > 5) {
          tip.fast = true;
          fx.swing(_p, Math.min(1, speed / 14));
        } else if (tip.fast && speed < 2) tip.fast = false;
        tip.last.copy(_p);
      }
    } else for (const tip of a.tips) actor.point(tip.mark, tip.part, tip.last);
    a.x = x;
    a.z = z;
    a.yaw = score.yaw;
    a.up = g.up;
    a.tiltLeft = g.tiltLeft;
    a.tiltFront = g.tiltFront;
    a.fresh = false;
  }

  /** The foot of a staff or a sword set down on the stone of its base. */
  tap(score: Score, part: string, mark: string, force: number): void {
    const { actor } = score;
    actor.point(mark, part, _p);
    this.stage.fx.knock(_p, 0.06, 0.35, force);
    this.stage.fx.audio?.ring(_p, part as Metal, force * 0.5);
  }

  /** Stone that has stood still for an age begins to move: its eyes kindle and grit runs from its joints. */
  wake(score: Score, at: number, amount = 1): void {
    const { actor } = score;
    this.at(at, () => {
      actor.wake(0.35 + 0.65 * amount);
      this.stage.fx.stir(actor.root.position, actor.height, actor.radius, actor.side, amount);
    });
  }

  /** Cut to an angle on something, framed when the moment comes. */
  film(at: number, angle: Angle, frame: () => Frame): void {
    this.at(at, () => {
      const { stage } = this;
      const f = frame();
      const others = stage.cast
        .living()
        .filter((x) => !f.with.includes(x))
        .map((x) => ({ x: x.root.position.x, z: x.root.position.z, radius: x.radius, height: x.height }));
      const shot = stage.cinema.twoShot(f.a, f.b, f.viewer ?? this.eye ?? stage.viewerPosition(), f.tall[0], f.tall[1], f.top, others, angle, f.from);
      this.eye = shot.pose.position.clone();
      stage.cinema.cut(shot, f.bokeh ?? (angle === 'wide' ? 4.2 : 3.6));
    });
  }

  /** A piece has done its part: at `time` it is plain stone again, in its carved pose. */
  settle(score: Score, time: number): void {
    if (this.settled.has(score)) return;
    this.settled.add(score);
    score.away.go(time - 0.4, 0.4, [0]);
    this.at(Math.max(0, time - 0.5), () => score.actor.wake(0));
  }

  /** The scene is written: it ends at `time`, with every piece that still stands settled. */
  close(time: number): Timeline {
    this.tl.extend(time);
    for (const a of this.acting) if (a.until >= time) this.settle(a.score, time);
    return this.tl;
  }
}

const angle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
