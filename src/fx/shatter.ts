import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { Rng } from '../core/math';
import type { Actor } from '../pieces/actor';
import type { Cast } from '../pieces/cast';
import { GroupField } from '../pieces/groupField';
import type { ChunkInfo, PieceTemplate } from '../pieces/kit';
import type { Effects } from './effects';
import { GROUP, Physics } from './physics';

/** Speed of a point that belongs to a moving figure, m/s. */
export type Motion = (at: THREE.Vector3, out: THREE.Vector3) => void;

/** A blow that breaks a figure to rubble. */
export interface Blow {
  /** Where it lands, world space. */
  point: THREE.Vector3;
  /** The way it is travelling, world space (need not be unit length). */
  direction: THREE.Vector3;
  /** Speed given to the nearest stones, metres per second. */
  power: number;
  /** Share of the power that throws stones outward from the line of the blow rather than along it. */
  burst?: number;
  /** Seconds for the break to run a metre through the stone. */
  wave?: number;
  /** 0: rubble. 1: big lumps that break again when they hit the floor. */
  coarse?: number;
  /** Speed the figure already had (swung, dropped, falling). */
  motion?: Motion;
  /** The rubble is to stay where it falls until the board is set up again. */
  keep?: boolean;
}

/** Parts of a figure let go as one lump, to fall or fly as they were left. */
export interface Drop {
  /** Names of the parts (and all that hangs from them); none: everything that still stands. */
  parts?: string[];
  /** Split what is let go in two along a plane (world space): each half is a lump of its own. */
  split?: { point: THREE.Vector3; normal: THREE.Vector3; apart: number };
  motion: Motion;
  /** Turning speed, radians per second, world axes. */
  spin?: THREE.Vector3;
  /** Change of speed at which a lump breaks further, metres per second. */
  tough?: number;
}

interface Lump {
  chunks: number[];
  body: RAPIER.RigidBody;
  /** For each chunk: from where it was carved to the frame of the body. */
  local: THREE.Matrix4[];
  prevPos: THREE.Vector3;
  prevRot: THREE.Quaternion;
  pos: THREE.Vector3;
  rot: THREE.Quaternion;
  speed: THREE.Vector3;
  tough: number;
  volume: number;
  age: number;
  mingled: boolean;
  /** Metres per second it was stopped by in the last step, if that was enough to matter. */
  jolt: number;
  quiet: number;
}

interface Pending {
  chunks: number[];
  at: number;
  launch: (centre: THREE.Vector3, speed: THREE.Vector3, spin: THREE.Vector3) => void;
  tough: number;
}

interface Break {
  actor: Actor;
  field: GroupField;
  /** Chunks still held in the figure's pose. */
  held: Uint8Array;
  heldCount: number;
  lumps: Lump[];
  pending: Pending[];
  bystanders: RAPIER.RigidBody[];
  age: number;
  /** Seconds since the last stone was let go. */
  still: number;
  crumble: number;
  puffs: number;
  keep: boolean;
}

/** How the chunks of a design hang together, across broken faces and across joints. */
interface Web {
  links: number[][];
  /** Chunks of each part. */
  parts: number[][];
}

const GRAVITY = 9.81;
/** Fragments are a little smaller to the solver than to the eye, so neighbours start apart. */
const SHRINK = 0.93;
/** Most colliders given to one lump. */
const HULLS = 42;

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * Breaks pieces. Every design is already divided into closed lumps of stone. While a figure
 * stands, all of them are held in the pose of the part they belong to; breaking it means
 * letting them go, a few at a time, as rigid bodies. So a head can be struck off while the
 * body goes on standing, a figure can be cloven in two, and a figure that is tipped over falls
 * as one stone until it meets the floor.
 */
export class ShatterSystem {
  /** Seconds the rubble lies before it crumbles, and how long that takes. */
  readonly tuning = { settle: 3.6, crumble: 1.7, most: 150 };
  private readonly breaks: Break[] = [];
  private readonly rng = new Rng(1234);
  private readonly webs = new Map<PieceTemplate, Web>();
  private pusher: { body: RAPIER.RigidBody; actor: Actor; gentle: boolean } | null = null;

  constructor(
    private readonly physics: Physics,
    private readonly cast: Cast,
    private readonly fx: Effects,
  ) {
    physics.beforeStep.push(() => {
      for (const b of this.breaks) {
        for (const l of b.lumps) {
          l.prevPos.copy(l.pos);
          l.prevRot.copy(l.rot);
        }
      }
      if (this.pusher) {
        const { position: p, quaternion: q } = this.pusher.actor.root;
        this.pusher.body.setNextKinematicTranslation({ x: p.x, y: p.y, z: p.z });
        this.pusher.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      }
    });
    physics.afterStep.push(() => {
      if (this.pusher?.gentle) this.calm(this.pusher.actor.root.position);
      for (const b of this.breaks) for (const l of b.lumps) this.follow(l);
    });
  }

  /** Rubble shouldered aside is shoved, not thrown. */
  private calm(at: THREE.Vector3): void {
    for (const b of this.breaks) {
      for (const l of b.lumps) {
        if (l.body.isSleeping() || Math.hypot(l.pos.x - at.x, l.pos.z - at.z) > 1.1) continue;
        const v = l.body.linvel();
        const flat = Math.min(1, 1.9 / Math.max(1e-6, Math.hypot(v.x, v.z)));
        if (flat < 1 || v.y > 0.7) l.body.setLinvel({ x: v.x * flat, y: Math.min(0.7, v.y), z: v.z * flat }, true);
      }
    }
  }

  /** Take over a lump's place after a step, and notice if something stopped it hard. */
  private follow(l: Lump): void {
    if (l.body.isSleeping()) return;
    const t = l.body.translation();
    const r = l.body.rotation();
    const v = l.body.linvel();
    l.pos.set(t.x, t.y, t.z);
    l.rot.set(r.x, r.y, r.z, r.w);
    const jolt = Math.hypot(v.x - l.speed.x, v.y - l.speed.y + GRAVITY * Physics.STEP, v.z - l.speed.z);
    if (jolt > l.jolt) l.jolt = jolt;
    l.speed.set(v.x, v.y, v.z);
  }

  get active(): boolean {
    return this.breaks.length > 0;
  }

  /** Whether a figure has begun to come apart. */
  broken(actor: Actor): boolean {
    return this.breaks.some((b) => b.actor === actor);
  }

  private web(t: PieceTemplate): Web {
    let w = this.webs.get(t);
    if (w) return w;
    const links = t.chunks.map((c) => [...c.near]);
    const parts: number[][] = t.parts.map(() => []);
    for (const c of t.chunks) parts[c.part].push(c.id);
    // Parts meet at their joints: tie the nearest stones on either side together.
    t.parts.forEach((p, i) => {
      if (p.parent < 0 || !parts[i].length || !parts[p.parent].length) return;
      const nearest = (list: number[]): number => {
        let best = list[0];
        let bd = Infinity;
        for (const id of list) {
          const d = t.chunks[id].centre.distanceToSquared(p.pivot);
          if (d < bd) {
            bd = d;
            best = id;
          }
        }
        return best;
      };
      const a = nearest(parts[i]);
      const b = nearest(parts[p.parent]);
      links[a].push(b);
      links[b].push(a);
    });
    w = { links, parts };
    this.webs.set(t, w);
    return w;
  }

  /** The record of a figure that is coming apart; made on the first blow. */
  private open(actor: Actor): Break {
    let b = this.breaks.find((x) => x.actor === actor);
    if (b) return b;
    const n = actor.template.chunks.length;
    const field = new GroupField(n);
    b = { actor, field, held: new Uint8Array(n).fill(1), heldCount: n, lumps: [], pending: [], bystanders: [], age: 0, still: 0, crumble: 0, puffs: 0, keep: false };
    this.breaks.push(b);
    actor.breaking = true;
    actor.root.updateMatrixWorld(true);
    this.hold(b);
    field.commit();
    actor.showBroken(field);
    this.surround(b);
    return b;
  }

  /** The pieces standing nearby are obstacles for the rubble. */
  private surround(b: Break): void {
    const { R, world } = this.physics;
    for (const other of this.cast.living()) {
      if (other === b.actor || other === this.pusher?.actor) continue;
      const o = other.root.position;
      if (Math.hypot(o.x - b.actor.root.position.x, o.z - b.actor.root.position.z) > 4) continue;
      const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(o.x, 0, o.z));
      this.standIn(body, other);
      b.bystanders.push(body);
    }
  }

  /** The rough shape of a standing piece: a drum for its base and a column above it. */
  private standIn(body: RAPIER.RigidBody, actor: Actor): void {
    const { R, world } = this.physics;
    const h = actor.height;
    world.createCollider(R.ColliderDesc.cylinder(0.13, actor.radius * 0.98).setTranslation(0, 0.13, 0).setCollisionGroups(GROUP.SOLID).setFriction(0.5).setRestitution(0.1), body);
    world.createCollider(R.ColliderDesc.cylinder((h - 0.2) / 2, actor.radius * 0.64).setTranslation(0, 0.2 + (h - 0.2) / 2, 0).setCollisionGroups(GROUP.SOLID).setFriction(0.4).setRestitution(0.1), body);
  }

  /**
   * Let a piece shoulder through the rubble (the attacker taking the square). Null to stop.
   * `gentle` keeps what it shoves aside from flying.
   */
  setPusher(actor: Actor | null, gentle = false): void {
    const { R, world } = this.physics;
    if (this.pusher) {
      world.removeRigidBody(this.pusher.body);
      this.pusher = null;
    }
    if (!actor) return;
    const p = actor.root.position;
    const q = actor.root.quaternion;
    const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }));
    this.standIn(body, actor);
    this.pusher = { body, actor, gentle };
  }

  // ---------------------------------------------------------------- letting go

  /** Let parts of a figure (or all of it) go in one piece, or in two halves. */
  drop(actor: Actor, o: Drop): void {
    const b = this.open(actor);
    const t = actor.template;
    let list: number[] = [];
    if (o.parts) {
      const wanted = new Set<number>();
      t.parts.forEach((p, i) => {
        if (o.parts!.includes(p.name) || (p.parent >= 0 && wanted.has(p.parent))) wanted.add(i);
      });
      for (const c of t.chunks) if (b.held[c.id] && wanted.has(c.part)) list.push(c.id);
    } else for (const c of t.chunks) if (b.held[c.id]) list.push(c.id);
    if (!list.length) return;
    const groups: number[][] = [];
    if (o.split) {
      const { point, normal } = o.split;
      const a: number[] = [];
      const z: number[] = [];
      for (const id of list) {
        this.where(b, t.chunks[id], _v);
        (_v.sub(point).dot(normal) >= 0 ? a : z).push(id);
      }
      groups.push(a, z);
    } else groups.push(list);
    list = [];
    groups.forEach((g, i) => {
      if (!g.length) return;
      const lin = new THREE.Vector3();
      const ang = o.spin?.clone() ?? new THREE.Vector3();
      this.release(b, g, o.tough ?? 2.4, (centre, speed, spin) => {
        o.motion(centre, lin);
        speed.copy(lin);
        spin.copy(ang);
        if (o.split) {
          // The halves part: pushed off each other and rolling outward.
          const s = i === 0 ? 1 : -1;
          speed.addScaledVector(o.split.normal, s * o.split.apart);
          spin.add(_d.set(0, 1, 0).cross(o.split.normal).multiplyScalar(s * o.split.apart * 1.1));
        }
      });
    });
    this.update(0);
  }

  /** Break whatever still stands of a figure to rubble. */
  shatter(actor: Actor, blow: Blow): void {
    const b = this.open(actor);
    b.keep ||= blow.keep ?? false;
    const t = actor.template;
    const { links } = this.web(t);
    const rng = this.rng;
    const coarse = blow.coarse ?? 0.35;
    const wave = blow.wave ?? 0.05;

    // How far through the stone each lump is from the blow.
    const at = t.chunks.map((c) => this.where(b, c, new THREE.Vector3()));
    const far = new Float32Array(t.chunks.length).fill(Infinity);
    let struck = -1;
    let best = Infinity;
    for (const c of t.chunks) {
      if (!b.held[c.id]) continue;
      const d = at[c.id].distanceTo(blow.point);
      if (d < best) {
        best = d;
        struck = c.id;
      }
    }
    if (struck < 0) return;
    far[struck] = 0;
    const open = new Set<number>([struck]);
    while (open.size) {
      let id = -1;
      let d = Infinity;
      for (const i of open) if (far[i] < d) (d = far[i]), (id = i);
      open.delete(id);
      for (const n of links[id]) {
        if (!b.held[n]) continue;
        const e = d + at[n].distanceTo(at[id]);
        if (e < far[n]) {
          far[n] = e;
          open.add(n);
        }
      }
    }
    for (const c of t.chunks) if (b.held[c.id] && far[c.id] === Infinity) far[c.id] = at[c.id].distanceTo(blow.point) + 0.1;

    // Close to the blow every stone flies by itself; farther off they hold together in lumps.
    const order = t.chunks.filter((c) => b.held[c.id]).sort((x, y) => far[x.id] - far[y.id]);
    const taken = new Uint8Array(t.chunks.length);
    const dir = blow.direction.clone();
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
    dir.normalize();
    const burst = blow.burst ?? 0.55;
    for (const c of order) {
      if (taken[c.id]) continue;
      const group = [c.id];
      taken[c.id] = 1;
      const size = Math.round(1 + (coarse * 13 + 2.4) * Math.max(0, far[c.id] - 0.22) * rng.range(0.5, 1.4));
      const reach = 0.16 + 0.3 * coarse;
      for (let i = 0; i < group.length && group.length < size; i++) {
        for (const n of links[group[i]]) {
          if (group.length >= size) break;
          if (taken[n] || !b.held[n] || at[n].distanceTo(at[c.id]) > reach) continue;
          taken[n] = 1;
          group.push(n);
        }
      }
      const away = far[c.id];
      const share = 1 / (1 + away * 2.6);
      const kick = rng.range(0.7, 1.15);
      const side = rng.range(0.6, 1.25);
      const jx = rng.range(-1, 1);
      const jy = rng.range(-1, 1);
      const jz = rng.range(-1, 1);
      this.wait(b, group, away * wave + rng.range(0, 0.008), 2.2 + 2.2 * coarse, (centre, speed, spin) => {
        if (blow.motion) blow.motion(centre, speed);
        else speed.set(0, 0, 0);
        speed.addScaledVector(dir, blow.power * share * kick);
        // Outward: sideways from the line of the blow.
        _d.subVectors(centre, blow.point);
        _d.addScaledVector(dir, -_d.dot(dir) * 0.7);
        if (_d.lengthSq() < 1e-4) _d.set(jx, jy, jz);
        _d.normalize();
        speed.addScaledVector(_d, blow.power * burst * share * side);
        speed.x += jx * 0.3;
        speed.y += jy * 0.25 + 0.35 * share;
        speed.z += jz * 0.3;
        spin.set(jz, jx, jy).multiplyScalar(5.5 * share + 0.8);
      });
    }
    this.update(0);
  }

  /** Hit what already lies about: lumps near the point break up and are thrown away from it. */
  strike(point: THREE.Vector3, radius: number, power: number): void {
    for (const b of this.breaks) {
      for (const l of [...b.lumps]) {
        let near = Infinity;
        for (let k = 0; k < l.chunks.length; k++) {
          _v.copy(b.actor.template.chunks[l.chunks[k]].centre).applyMatrix4(l.local[k]).applyQuaternion(l.rot).add(l.pos);
          near = Math.min(near, _v.distanceTo(point));
        }
        if (near > radius) continue;
        if (l.chunks.length > 1) this.split(b, l, power);
        else this.shove(l, point, power);
      }
      b.still = 0;
    }
  }

  private shove(l: Lump, point: THREE.Vector3, power: number): void {
    _d.subVectors(l.pos, point);
    const d = _d.length();
    _d.y = Math.abs(_d.y) + 0.25;
    _d.normalize().multiplyScalar(power / (1 + 4 * d));
    this.throw(l, _v.copy(l.speed).add(_d), _w.set(this.rng.range(-6, 6), this.rng.range(-6, 6), this.rng.range(-6, 6)));
  }

  private wait(b: Break, chunks: number[], after: number, tough: number, launch: Pending['launch']): void {
    b.pending.push({ chunks, at: b.age + after, launch, tough: chunks.length > 1 ? tough : Infinity });
  }

  /** Let go now, unless some of it has gone already. */
  private release(b: Break, chunks: number[], tough: number, launch: Pending['launch']): void {
    const left = chunks.filter((id) => b.held[id]);
    if (!left.length) return;
    b.actor.root.updateMatrixWorld();
    const lump = this.spawn(b, left, (c, m) => m.multiplyMatrices(b.actor.root.matrixWorld, b.actor.rig.of(b.actor.template.chunks[c].part)), tough);
    launch(lump.pos, _v.set(0, 0, 0), _w.set(0, 0, 0));
    this.throw(lump, _v, _w);
    for (const id of left) b.held[id] = 0;
    b.heldCount -= left.length;
    b.still = 0;
  }

  private throw(l: Lump, speed: THREE.Vector3, spin: THREE.Vector3): void {
    l.body.setLinvel({ x: speed.x, y: speed.y, z: speed.z }, true);
    l.body.setAngvel({ x: spin.x, y: spin.y, z: spin.z }, true);
    l.speed.copy(speed);
  }

  /** Where the middle of a chunk is now, in the world. */
  private where(b: Break, c: ChunkInfo, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(c.centre).applyMatrix4(b.actor.rig.of(c.part)).applyMatrix4(b.actor.root.matrixWorld);
  }

  /** Make a rigid body of some chunks, each where `world` says it is. */
  private spawn(b: Break, chunks: number[], world: (chunk: number, out: THREE.Matrix4) => THREE.Matrix4, tough: number): Lump {
    const { R, world: sim } = this.physics;
    const { template } = b.actor;
    const centre = new THREE.Vector3();
    let volume = 0;
    const placed = chunks.map((id) => world(id, new THREE.Matrix4()));
    chunks.forEach((id, i) => {
      const c = template.chunks[id];
      centre.addScaledVector(_p.copy(c.centre).applyMatrix4(placed[i]), c.volume);
      volume += c.volume;
    });
    centre.divideScalar(volume);
    const body = sim.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(centre.x, centre.y, centre.z).setLinearDamping(0.05).setAngularDamping(0.3));
    // A lump of very many stones is given only the larger ones to feel with, and its far ends.
    let feel = chunks.map((_, i) => i);
    if (feel.length > HULLS) {
      feel.sort((x, y) => template.chunks[chunks[y]].volume - template.chunks[chunks[x]].volume);
      feel = feel.slice(0, HULLS);
      for (const axis of ['x', 'y', 'z'] as const) {
        for (const s of [1, -1]) {
          let far = 0;
          let fd = -Infinity;
          placed.forEach((m, i) => {
            const d = _p.copy(template.chunks[chunks[i]].centre).applyMatrix4(m)[axis] * s;
            if (d > fd) (fd = d), (far = i);
          });
          if (!feel.includes(far)) feel.push(far);
        }
      }
    }
    for (const i of feel) {
      const c = template.chunks[chunks[i]];
      placed[i].decompose(_p, _q, _s);
      _p.copy(c.centre).applyMatrix4(placed[i]).sub(centre);
      const points = new Float32Array(c.hull.length);
      for (let k = 0; k < points.length; k++) points[k] = c.hull[k] * SHRINK;
      const desc = R.ColliderDesc.convexHull(points) ?? R.ColliderDesc.ball(Math.cbrt(c.volume) * 0.5);
      sim.createCollider(desc.setTranslation(_p.x, _p.y, _p.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }).setDensity(2.4).setFriction(0.8).setRestitution(0.08).setCollisionGroups(GROUP.FRAGMENT_FRESH), body);
    }
    _m.makeTranslation(-centre.x, -centre.y, -centre.z);
    const lump: Lump = {
      chunks,
      body,
      local: placed.map((m) => m.premultiply(_m)),
      prevPos: centre.clone(),
      prevRot: new THREE.Quaternion(),
      pos: centre.clone(),
      rot: new THREE.Quaternion(),
      speed: new THREE.Vector3(),
      tough,
      volume,
      age: 0,
      mingled: false,
      jolt: 0,
      quiet: 0,
    };
    b.lumps.push(lump);
    return lump;
  }

  /** A lump has hit something hard: it comes apart into smaller ones. */
  private split(b: Break, l: Lump, jolt: number): void {
    const { links } = this.web(b.actor.template);
    const rng = this.rng;
    const inside = new Set(l.chunks);
    const place = new Map(l.chunks.map((id, i) => [id, i]));
    const pose = new THREE.Matrix4().compose(l.pos, l.rot, ONE);
    const spun = l.body.angvel();
    const spin = new THREE.Vector3(spun.x, spun.y, spun.z);
    const room = this.tuning.most - this.count;
    // Harder blows leave smaller stones; so does having few to begin with.
    const size = Math.max(1, Math.round(Math.max(l.chunks.length / Math.max(2, 4 + jolt * 3), l.chunks.length / Math.max(2, room))));
    const order = [...l.chunks].sort(() => rng.next() - 0.5);
    this.physics.world.removeRigidBody(l.body);
    b.lumps.splice(b.lumps.indexOf(l), 1);
    for (const seed of order) {
      if (!inside.has(seed)) continue;
      inside.delete(seed);
      const group = [seed];
      const want = Math.max(1, Math.round(size * rng.range(0.4, 1.7)));
      for (let i = 0; i < group.length && group.length < want; i++) {
        for (const n of links[group[i]]) {
          if (group.length >= want) break;
          if (!inside.has(n)) continue;
          inside.delete(n);
          group.push(n);
        }
      }
      const bit = this.spawn(b, group, (c, m) => m.multiplyMatrices(pose, l.local[place.get(c)!]), group.length > 1 ? 2.6 : Infinity);
      const r = _d.subVectors(bit.pos, l.pos);
      const speed = new THREE.Vector3().copy(spin).cross(r).add(l.speed);
      r.y = Math.abs(r.y) * 0.4;
      if (r.lengthSq() > 1e-6) r.normalize();
      speed.addScaledVector(r, jolt * rng.range(0.12, 0.42));
      speed.y += jolt * rng.range(0.02, 0.2);
      this.throw(bit, speed, _w.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).multiplyScalar(1 + jolt).addScaledVector(spin, 0.6));
    }
  }

  private get count(): number {
    let n = 0;
    for (const b of this.breaks) n += b.lumps.length;
    return n;
  }

  // ---------------------------------------------------------------- each frame

  /** Every chunk still held goes with the part of the figure it belongs to. */
  private hold(b: Break): void {
    const { rig, template } = b.actor;
    for (const c of template.chunks) if (b.held[c.id]) b.field.set(c.id, rig.of(c.part));
  }

  /** Advance on game time. Physics itself is stepped by the caller before this. */
  update(dt: number): void {
    const alpha = this.physics.alpha;
    const side = _side;
    for (let i = this.breaks.length - 1; i >= 0; i--) {
      const b = this.breaks[i];
      b.age += dt;
      b.still += dt;
      if (b.pending.length) {
        const due = b.pending.filter((p) => p.at <= b.age);
        if (due.length) {
          b.pending = b.pending.filter((p) => p.at > b.age);
          for (const p of due) this.release(b, p.chunks, p.tough, p.launch);
        }
      }
      // Hard landings: dust, a knock, and lumps that break again.
      let loud = 3;
      for (const l of [...b.lumps]) {
        l.age += dt;
        l.quiet -= dt;
        if (!l.mingled && l.age > 0.22) {
          l.mingled = true;
          for (let c = 0; c < l.body.numColliders(); c++) l.body.collider(c).setCollisionGroups(GROUP.FRAGMENT);
        }
        const jolt = l.jolt;
        l.jolt = 0;
        if (jolt < 0.9) continue;
        if (l.quiet <= 0 && loud > 0) {
          loud--;
          l.quiet = 0.12;
          side.at.copy(l.pos);
          this.fx.rubble(side.at, Math.min(1, jolt / 5), Math.min(1, l.volume / 0.02), b.actor.side);
        }
        if (jolt > l.tough && l.chunks.length > 1) this.split(b, l, jolt);
      }

      b.actor.root.updateMatrixWorld();
      _inv.copy(b.actor.root.matrixWorld).invert();
      if (b.heldCount > 0) this.hold(b);
      for (const l of b.lumps) {
        _p.lerpVectors(l.prevPos, l.pos, alpha);
        _q.slerpQuaternions(l.prevRot, l.rot, alpha);
        _m.compose(_p, _q, ONE).premultiply(_inv);
        for (let k = 0; k < l.chunks.length; k++) b.field.set(l.chunks[k], _m2.multiplyMatrices(_m, l.local[k]));
      }
      b.field.commit();

      // The ember goes out; in time the rubble crumbles to dust.
      const life = b.actor.uniforms.uLife.value;
      if (b.heldCount === 0) life.x *= Math.exp(-dt * 6);
      if (b.keep || b.heldCount > 0 || b.pending.length || b.still < this.tuning.settle) continue;
      b.crumble += dt;
      life.y = Math.min(1, b.crumble / this.tuning.crumble);
      if (life.y > 0.5) b.actor.mesh.castShadow = false;
      const due = Math.floor(life.y * 14);
      while (b.puffs < due && b.lumps.length) {
        b.puffs++;
        this.fx.crumble(this.rng.pick(b.lumps).pos, b.actor.side);
      }
      if (b.crumble > this.tuning.crumble) {
        this.finish(b);
        this.breaks.splice(i, 1);
      }
    }
  }

  private finish(b: Break): void {
    const { world } = this.physics;
    for (const l of b.lumps) world.removeRigidBody(l.body);
    for (const s of b.bystanders) world.removeRigidBody(s);
    b.actor.setVisible(b.actor.alive);
    b.actor.restoreAfterShatter();
    b.field.dispose();
  }

  /** Clear everything at once (new game, undo). */
  reset(): void {
    for (const b of this.breaks) this.finish(b);
    this.breaks.length = 0;
    this.setPusher(null);
  }
}

const _side = { at: new THREE.Vector3() };
