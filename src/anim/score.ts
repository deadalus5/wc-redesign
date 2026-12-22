import * as THREE from 'three';
import type { Actor } from '../pieces/actor';
import type { Hand } from '../pieces/rig';
import type { PieceType } from '../pieces/kit';
import { EDGE, tip } from './tip';
import { between, linear, soft, Track, type Ease, type Key, type Vec } from './track';

/** A place and a turn in piece space. For things in the hand, the place is where their grip is. */
export interface Placing {
  at: THREE.Vector3;
  turn: THREE.Quaternion;
}

/**
 * Where a thing should be. Goals are worked out afresh every frame, because what they are
 * relative to may itself be moving.
 */
export type Goal =
  /** As it was carved, but carried along by the torso (or, with `still`, left where it stood). */
  | { kind: 'rest'; still?: boolean }
  /**
   * A tool: its grip here, its business end pointing along `aim`, the flat or crook turned to
   * `face`. In piece space, or in the torso's.
   */
  | { kind: 'tool'; at: Vec; aim: Vec; face: Vec; torso?: boolean }
  /** A free hand: the middle of the palm here, the fingers pointing one way and the palm facing another. */
  | { kind: 'hand'; at: Vec; fingers: Vec; palm: Vec; torso?: boolean }
  /**
   * A hand closed round a tool, `along` metres from its grip towards the business end, thumb
   * towards that end and the palms on either side of the edge, as anyone holds a sword.
   * `round` turns the hand about the shaft, `over` puts it on the other way up.
   */
  | { kind: 'hold'; tool: string; along: number; round: number; over?: boolean }
  /** A hand that keeps the hold it was carved with, slid along the shaft. */
  | { kind: 'grip'; tool: string; along?: number };

export const REST: Goal = { kind: 'rest' };
export const STILL: Goal = { kind: 'rest', still: true };

export const tool = (at: Vec, aim: Vec, face: Vec, torso = false): Goal => ({ kind: 'tool', at, aim, face, torso });
export const palm = (at: Vec, fingers: Vec, facing: Vec, torso = false): Goal => ({ kind: 'hand', at, fingers, palm: facing, torso });
export const hold = (name: string, along: number, round = 0, over = false): Goal => ({ kind: 'hold', tool: name, along, round, over });
export const grip = (name: string, along = 0): Goal => ({ kind: 'grip', tool: name, along });

/** The axes of a carried thing as it was carved: which way it points and which way its flat (or crook) faces. */
interface ToolInfo {
  grip: string;
  tip: string;
  face: Vec;
  /** At rest it stands on the base by itself rather than being carried by the torso. */
  stands: boolean;
}

const TOOLS: Partial<Record<PieceType, Record<string, ToolInfo>>> = {
  p: { mace: { grip: 'maceGrip', tip: 'maceHead', face: [0, 0, 1], stands: false }, shield: { grip: 'shield', tip: 'shieldFoot', face: [0, 0, 1], stands: false } },
  b: { staff: { grip: 'staffGrip', tip: 'staffHead', face: [0, 0, 1], stands: true } },
  k: { sword: { grip: 'swordGrip', tip: 'swordTip', face: [1, 0, 0], stands: true } },
};

/** How far the fingers were carved closed: knuckle and middle joint, radians. */
const CARVED: Partial<Record<PieceType, Record<Hand, [number, number]>>> = {
  p: { l: [0, 0], r: [1.05, 1.45] },
  b: { l: [0.1, 0.22], r: [1.1, 1.45] },
  q: { l: [0.3, 0.4], r: [0.3, 0.4] },
  k: { l: [0.62, 0.8], r: [0.62, 0.8] },
};
const FIST: [number, number] = [1.12, 1.42];
const FLAT: [number, number] = [0.02, 0.06];
/** The farthest a figure leans after its hands, radians. */
const MOST_LEAN = 0.5;
/** The farthest a hand slides along a staff, metres. */
const SLIP = 0.34;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _p: Placing = { at: new THREE.Vector3(), turn: new THREE.Quaternion() };
const ONE = new THREE.Vector3(1, 1, 1);

/** The turn whose first axis is `main` and whose second is `side` made square to it. */
function basis(main: THREE.Vector3, side: THREE.Vector3, into: THREE.Quaternion): THREE.Quaternion {
  _y.copy(main).normalize();
  _z.copy(side).addScaledVector(_y, -side.dot(_y));
  if (_z.lengthSq() < 1e-8) _z.set(_y.y, _y.z, _y.x).addScaledVector(_y, -(_y.y * _y.x + _y.z * _y.y + _y.x * _y.z));
  _z.normalize();
  _x.crossVectors(_y, _z);
  return into.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/** One carried or carrying thing: its goals over time and the axes it was carved with. */
class Mover {
  readonly keys: Key<Goal>[];
  /** What is being placed, at rest: the point that `at` refers to and the frame that turns refer to. */
  readonly origin: THREE.Vector3;
  readonly inverse = new THREE.Quaternion();
  readonly now: Placing = { at: new THREE.Vector3(), turn: new THREE.Quaternion() };
  readonly motion = new THREE.Matrix4();

  constructor(
    origin: THREE.Vector3,
    readonly main: THREE.Vector3,
    readonly side: THREE.Vector3,
    first: Goal,
    /** 1 for a right hand, -1 for a left one (tools: 1). */
    readonly sign = 1,
  ) {
    this.origin = origin;
    basis(main, side, this.inverse).invert();
    this.keys = [{ at: 0, value: first, ease: linear }];
  }

  to(at: number, goal: Goal, ease: Ease): void {
    const last = this.keys[this.keys.length - 1];
    if (at < last.at) throw new Error(`keys out of order: ${at} after ${last.at}`);
    if (at === last.at) this.keys.pop();
    this.keys.push({ at, value: goal, ease });
  }

  /** From `at` on (or from its last key, if that is later) go to a goal, and be there `seconds` after `at`. */
  go(at: number, seconds: number, goal: Goal, ease: Ease): void {
    const last = this.keys[this.keys.length - 1];
    const from = Math.max(at, last.at);
    if (from > last.at) this.keys.push({ at: from, value: last.value, ease: linear });
    this.keys.push({ at: Math.max(from + 0.02, at + seconds), value: goal, ease });
  }

  get end(): number {
    return this.keys[this.keys.length - 1].at;
  }
}

/** How a piece stands: metres gone along its heading and to its left, off the floor; turned; tipped towards its left and its front. */
export interface Ground {
  ahead: number;
  left: number;
  up: number;
  spin: number;
  tiltLeft: number;
  tiltFront: number;
}

/** A place in a scene: metres ahead of where the piece started, and to its left. */
export type Spot = readonly [ahead: number, left: number];

/** Everything one piece does in a scene, laid out in seconds from the scene's start. */
export class Score {
  /** While writing: where the gaits laid down so far have brought it, and when it has stopped rocking after them. */
  here: Spot = [0, 0];
  still = 0;
  /** How far it is from its carved pose, 0..1: the shade baked for that pose gives way as it moves. */
  readonly away = new Track([0]);
  /** Metres gone along its heading and to its left. */
  readonly step = new Track([0, 0]);
  /** Metres off the floor. */
  readonly rise = new Track([0]);
  /** Turned on the spot, to its left, radians. */
  readonly spin = new Track([0]);
  /** Tips on the edge of its base: lean towards its left and forwards, radians. */
  readonly lean = new Track([0, 0]);
  /** Torso on the waist: turn to its left, bow forwards, tilt to its left. */
  readonly waist = new Track([0, 0, 0]);
  /** Head on the neck, likewise. */
  readonly neck = new Track([0, 0, 0]);
  /** 0 open flat, 1 as carved, 2 a closed fist. */
  readonly fingers: Record<Hand, Track> = { l: new Track([1]), r: new Track([1]) };
  /** Which way each elbow points. */
  readonly elbow: Record<Hand, Track> = { l: new Track([0.62, -0.72, -0.32]), r: new Track([-0.62, -0.72, -0.32]) };
  /** Turns and shifts of single parts (a tower's drums, gate and ram; a horse's neck, jaw and legs). */
  private readonly joints = new Map<string, { turn: Track; shift: Track }>();
  private readonly tools = new Map<string, Mover>();
  private readonly hands: Partial<Record<Hand, Mover>> = {};
  /** The middle of the shoulders at rest: carried things swing about it. */
  private readonly chest = new THREE.Vector3();
  /** Which way the elbows point in the carved pose. */
  private readonly folded: Record<Hand, THREE.Vector3> = { l: new THREE.Vector3(), r: new THREE.Vector3() };
  private readonly numbers: number[] = [0, 0, 0];
  private readonly bent = { waist: [0, 0, 0], neck: [0, 0, 0] };
  private readonly torso: number;
  private readonly origin = new THREE.Vector3();
  private heading = 0;
  /** Added on top of the tracks above: a gait, a leap, the rocking after a stop. */
  readonly moves: ((t: number, ground: Ground) => void)[] = [];
  /** How it stands now, and which way it faces (radians about the upright). */
  readonly ground: Ground = { ahead: 0, left: 0, up: 0, spin: 0, tiltLeft: 0, tiltFront: 0 };
  yaw = 0;
  /** Added on top of the waist and the neck (a head that stays level while the base rocks). */
  readonly sway: ((t: number, waist: number[], neck: number[]) => void)[] = [];
  /** Last touches, once everything else is in place (a figure hanging from another's hand). */
  readonly after: ((t: number) => void)[] = [];

  constructor(readonly actor: Actor) {
    const { template, type } = actor;
    const { marks } = template;
    this.torso = template.index.get('torso') ?? 0;
    if (marks.lShoulder && marks.rShoulder) this.chest.addVectors(marks.lShoulder, marks.rShoulder).multiplyScalar(0.5);
    for (const [name, info] of Object.entries(TOOLS[type] ?? {})) {
      const from = marks[info.grip];
      const tip = marks[info.tip] ?? _v.copy(from).add(_w.set(0, -1, 0));
      this.tools.set(name, new Mover(from, new THREE.Vector3().subVectors(tip, from).normalize(), new THREE.Vector3(...info.face), info.stands ? STILL : REST));
    }
    for (const h of ['l', 'r'] as const) {
      const [shoulder, elbow, wrist] = [marks[`${h}Shoulder`], marks[`${h}Elbow`], marks[`${h}Wrist`]];
      if (shoulder && elbow && wrist) {
        const along = _v.subVectors(wrist, shoulder).normalize();
        const out = this.folded[h].subVectors(elbow, shoulder);
        out.addScaledVector(along, -out.dot(along)).normalize();
      }
      const at = marks[`${h}Grip`];
      if (at) this.hands[h] = new Mover(at, marks[`${h}Fingers`], marks[`${h}PalmOut`], REST, h === 'l' ? -1 : 1);
    }
    // Hands that were carved round a shaft stay on it.
    if (type === 'p') this.hands.r?.to(0, grip('mace'), linear);
    if (type === 'b') this.hands.r?.to(0, grip('staff'), linear);
    if (type === 'k') for (const h of ['l', 'r'] as const) this.hands[h]?.to(0, grip('sword'), linear);
    this.stand();
  }

  /** Take the piece's present place and heading as where the scene starts. */
  stand(position = this.actor.root.position, heading = this.actor.heading): this {
    this.origin.copy(position);
    this.heading = heading;
    return this;
  }

  /** The way the scene is laid out for this piece (radians about the upright); `spin` counts from it. */
  get bearing(): number {
    return this.heading;
  }

  /** A place on the board as this score counts it. */
  spot(at: THREE.Vector3): Spot {
    const x = at.x - this.origin.x;
    const z = at.z - this.origin.z;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    return [x * s + z * c, x * c - z * s];
  }

  /** Where in the world a spot is. */
  world([ahead, left]: Spot, height = 0, out = new THREE.Vector3()): THREE.Vector3 {
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    return out.set(this.origin.x + s * ahead + c * left, this.origin.y + height, this.origin.z + c * ahead - s * left);
  }

  /** The way it is turned when the scene starts, counted from the scene's own direction. */
  facing(spin: number): this {
    this.spin.keys[0] = { at: 0, value: [spin], ease: linear };
    return this;
  }

  carry(name: string, at: number, goal: Goal, ease: Ease = soft): this {
    const t = this.tools.get(name);
    if (!t) throw new Error(`${this.actor.type} carries no ${name}`);
    t.to(at, goal, ease);
    return this;
  }

  hand(h: Hand, at: number, goal: Goal, ease: Ease = soft): this {
    const m = this.hands[h];
    if (!m) throw new Error(`${this.actor.type} has no hand ${h}`);
    m.to(at, goal, ease);
    return this;
  }

  /** Where a hand is headed, or a tool: its last key. */
  goal(name: string): Goal {
    const m = name === 'l' || name === 'r' ? this.hands[name] : this.tools.get(name);
    if (!m) throw new Error(`${this.actor.type} has no ${name}`);
    return m.keys[m.keys.length - 1].value;
  }

  /** Turn a part on its joint: to its left, forwards (the top of it), and tilting to its left, radians. */
  joint(part: string, at: number, turn: Vec, ease: Ease = soft): this {
    this.jointOf(part).turn.to(at, turn, ease);
    return this;
  }

  /** Shift a part from where it was carved, metres. */
  slide(part: string, at: number, shift: Vec, ease: Ease = soft): this {
    this.jointOf(part).shift.to(at, shift, ease);
    return this;
  }

  /** The goal a hand or a tool was carved with. */
  first(name: string): Goal {
    const m = name === 'l' || name === 'r' ? this.hands[name] : this.tools.get(name);
    if (!m) throw new Error(`${this.actor.type} has no ${name}`);
    return m.keys[0].value;
  }

  /** Bring a hand (`l`, `r`) or a carried thing from wherever it is at `at` to a goal, in `seconds`. */
  bring(name: string, at: number, seconds: number, goal: Goal, ease: Ease = soft): this {
    const m = name === 'l' || name === 'r' ? this.hands[name] : this.tools.get(name);
    if (!m) throw new Error(`${this.actor.type} has no ${name}`);
    m.go(at, seconds, goal, ease);
    return this;
  }

  /** Turn a part from however it is at `at`, in `seconds`: to its left, forwards, tilting to its left. */
  turn(part: string, at: number, seconds: number, turn: Vec, ease: Ease = soft): this {
    this.jointOf(part).turn.go(at, seconds, turn, ease);
    return this;
  }

  /** Shift a part from wherever it is at `at`, in `seconds`. */
  shift(part: string, at: number, seconds: number, shift: Vec, ease: Ease = soft): this {
    this.jointOf(part).shift.go(at, seconds, shift, ease);
    return this;
  }

  /** The upper body, whatever this design has for one: turn to its left, bow, tilt to its left. */
  bend(at: number, seconds: number, turn: Vec, ease: Ease = soft): this {
    const { type } = this.actor;
    if (type === 'n') return this.turn('neck', at, seconds, turn, ease);
    // A tower can only be twisted, and its top shaken loose a little.
    if (type === 'r') return this.turn('eyes', at, seconds, [turn[0], turn[1] * 0.16, turn[2] * 0.16], ease);
    this.waist.go(at, seconds, turn, ease);
    return this;
  }

  /** The head, likewise. */
  nod(at: number, seconds: number, turn: Vec, ease: Ease = soft): this {
    const { type } = this.actor;
    if (type === 'n') return this.turn('head', at, seconds, turn, ease);
    if (type === 'r') return this.turn('crown', at, seconds, [turn[0], turn[1] * 0.12, turn[2] * 0.12], ease);
    this.neck.go(at, seconds, turn, ease);
    return this;
  }

  /** Everything back as it was carved, from `at`, in `seconds`; returns when it is. */
  recover(at: number, seconds: number): number {
    this.waist.go(at, seconds, this.waist.rest);
    this.neck.go(at, seconds, this.neck.rest);
    this.lean.go(at, seconds, this.lean.rest);
    this.rise.go(at, seconds, this.rise.rest);
    for (const h of ['l', 'r'] as const) {
      this.fingers[h].go(at, seconds, this.fingers[h].rest);
      this.elbow[h].go(at, seconds, this.elbow[h].rest);
      const m = this.hands[h];
      if (m) m.go(at, seconds, m.keys[0].value, soft);
    }
    for (const t of this.tools.values()) t.go(at, seconds, t.keys[0].value, soft);
    for (const j of this.joints.values()) {
      j.turn.go(at, seconds, j.turn.rest);
      j.shift.go(at, seconds, j.shift.rest);
    }
    return at + seconds;
  }

  private jointOf(part: string): { turn: Track; shift: Track } {
    let j = this.joints.get(part);
    if (!j) {
      j = { turn: new Track([0, 0, 0]), shift: new Track([0, 0, 0]) };
      this.joints.set(part, j);
    }
    return j;
  }

  /** When the last key of anything falls. */
  get end(): number {
    let t = Math.max(this.step.end, this.rise.end, this.spin.end, this.lean.end, this.waist.end, this.neck.end);
    for (const m of [...this.tools.values(), this.hands.l, this.hands.r]) if (m) t = Math.max(t, m.end);
    for (const h of ['l', 'r'] as const) t = Math.max(t, this.fingers[h].end);
    for (const j of this.joints.values()) t = Math.max(t, j.turn.end, j.shift.end);
    return t;
  }

  /** Work a goal out in piece space, as things stand now. */
  private resolve(goal: Goal, mover: Mover, out: Placing): Placing {
    const rig = this.actor.rig;
    switch (goal.kind) {
      case 'rest': {
        out.at.copy(mover.origin);
        out.turn.identity();
        if (!goal.still) {
          const m = rig.of(this.torso);
          out.at.applyMatrix4(m);
          out.turn.setFromRotationMatrix(m);
        }
        return out;
      }
      case 'tool':
      case 'hand': {
        out.at.set(...goal.at);
        const main = goal.kind === 'tool' ? goal.aim : goal.fingers;
        const side = goal.kind === 'tool' ? goal.face : goal.palm;
        basis(_v.set(...main), _w.set(...side), out.turn).multiply(mover.inverse);
        if (goal.torso) {
          const m = rig.of(this.torso);
          out.at.applyMatrix4(m);
          out.turn.premultiply(_q.setFromRotationMatrix(m));
        }
        return out;
      }
      case 'grip': {
        // Moves rigidly with the tool, slid along its shaft.
        const t = this.tools.get(goal.tool)!;
        out.at.copy(mover.origin).addScaledVector(t.main, goal.along ?? 0).applyMatrix4(t.motion);
        out.turn.copy(t.now.turn);
        return out;
      }
      case 'hold': {
        // Round the shaft: the line of the knuckles lies along it.
        const t = this.tools.get(goal.tool)!;
        out.at.copy(t.origin).addScaledVector(t.main, goal.along).applyMatrix4(t.motion);
        const shaft = _v.copy(t.main).applyQuaternion(t.now.turn);
        // The flat of the tool, turned about the shaft, is the way the palm faces.
        const facing = _w.copy(t.side).applyQuaternion(t.now.turn);
        facing.addScaledVector(shaft, -facing.dot(shaft)).normalize().applyAxisAngle(shaft, mover.sign * (Math.PI / 2 + goal.round));
        // fingers = palm x knuckles, and the knuckles run up or down the shaft.
        const knuckles = _k.copy(shaft).multiplyScalar(mover.sign * (goal.over ? -1 : 1));
        const fingers = _f.crossVectors(facing, knuckles);
        basis(fingers, facing, out.turn).multiply(mover.inverse);
        return out;
      }
    }
  }

  /** Where a mover is at `t`: between its two goals, swinging about the chest rather than cutting through it. */
  private settle(mover: Mover, t: number): void {
    const { a, b, u } = between(mover.keys, t);
    this.resolve(a.value, mover, mover.now);
    if (b !== a && u !== 0) {
      this.resolve(b.value, mover, _p);
      const c = _c.copy(this.chest).applyMatrix4(this.actor.rig.of(this.torso));
      swing(mover.now.at, _p.at, u, c, mover.now.at);
      if (mover.now.turn.dot(_p.turn) < 0) _p.turn.set(-_p.turn.x, -_p.turn.y, -_p.turn.z, -_p.turn.w);
      // (slerp, but let an ease that goes past the key do so)
      if (u >= 0 && u <= 1) mover.now.turn.slerp(_p.turn, u);
      else mover.now.turn.slerp(_p.turn, Math.min(1, Math.max(0, u)));
    }
    // The motion that carries the thing from where it was carved: its origin goes to `at`.
    _w.copy(mover.origin).applyQuaternion(mover.now.turn);
    mover.motion.compose(_v.subVectors(mover.now.at, _w), mover.now.turn, ONE);
  }

  /** Work out where everything carried is at `t`, and where the hands want to be. */
  private aim(t: number): void {
    const { rig } = this.actor;
    for (const [name, m] of this.tools) {
      this.settle(m, t);
      rig.place(rig.part(name), m.motion);
    }
    for (const h of ['l', 'r'] as const) {
      const m = this.hands[h];
      if (m) this.settle(m, t);
    }
  }

  /** What an arm is to be brought to. (The pawn's shield arm has no hand: its forearm is strapped to the shield.) */
  private held(h: Hand): Mover | undefined {
    return this.hands[h] ?? (h === 'l' ? this.tools.get('shield') : undefined);
  }

  /** When a hand cannot reach what it is after, the figure turns and leans after it, as anyone would. */
  private stretch(t: number, away: number): void {
    if (away <= 0 || !this.held('r')) return;
    const { rig, template } = this.actor;
    const turn = rig.turn[this.torso];
    const { pivot } = template.parts[this.torso];
    const stand = _t0.copy(turn);
    const lean = _s2.set(0, 0, 0);
    for (let pass = 0; pass < 4; pass++) {
      let n = 0;
      let most = 0;
      _s3.set(0, 0, 0);
      for (const h of ['l', 'r'] as const) {
        const m = this.held(h);
        if (!m) continue;
        const by = rig.beyond(h, m.motion, _s0, _s1);
        most = Math.max(most, by);
        // The smallest turn about the waist that takes the shoulder that way.
        _s0.sub(pivot);
        _s3.addScaledVector(_v.crossVectors(_s0, _s1), 1 / _s0.lengthSq());
        n++;
      }
      if (most < 0.002) break;
      lean.addScaledVector(_s3, away / n);
      const angle = lean.length();
      if (angle > MOST_LEAN) lean.multiplyScalar(MOST_LEAN / angle);
      turn.setFromAxisAngle(_v.copy(lean).normalize(), Math.min(angle, MOST_LEAN)).multiply(stand);
      rig.begin();
      this.aim(t);
    }
    for (const h of ['l', 'r'] as const) this.slip(h, t);
  }

  /** A hand on a staff that is still too far off slides along it, towards the one who holds it. */
  private slip(h: Hand, t: number): void {
    const m = this.hands[h];
    const staff = this.tools.get('staff');
    if (!m || !staff) return;
    const { a, b } = between(m.keys, t);
    if ((a.value.kind !== 'hold' && a.value.kind !== 'grip') || (b.value.kind !== 'hold' && b.value.kind !== 'grip')) return;
    const by = this.actor.rig.beyond(h, m.motion, _s0, _s1);
    if (by < 0.002) return;
    // From the shoulder to the hand, and how far that has to come in.
    const way = _s3.copy(m.origin).applyMatrix4(m.motion).sub(_s0);
    const shaft = _s2.copy(staff.main).applyQuaternion(staff.now.turn);
    const along = way.dot(shaft);
    const far = _s1.length() > 0 ? _s1.normalize().dot(shaft) : 0;
    // Straight along the arm it would come in by all of `by`; at an angle it has farther to go.
    const go = -Math.sign(along) * Math.min(SLIP, by / Math.max(0.25, Math.abs(far)), Math.abs(along));
    m.motion.elements[12] += shaft.x * go;
    m.motion.elements[13] += shaft.y * go;
    m.motion.elements[14] += shaft.z * go;
  }

  /** Pose the piece as it is `t` seconds into the scene. */
  play(t: number): void {
    const { actor } = this;
    const { rig, template, root } = actor;
    const n = this.numbers;
    const away = this.away.sample(t, n)[0];
    rig.begin();
    const { waist, neck } = this.bent;
    this.waist.sample(t, waist);
    this.neck.sample(t, neck);
    for (const f of this.sway) f(t, waist, neck);
    for (const [name, v] of [
      ['torso', waist],
      ['head', neck],
    ] as const) {
      const i = template.index.get(name);
      if (i !== undefined && !this.joints.has(name)) rig.turn[i].setFromEuler(_e.set(v[1], v[0], -v[2], 'YXZ'));
    }
    for (const [name, j] of this.joints) {
      const i = rig.part(name);
      j.turn.sample(t, n);
      rig.turn[i].setFromEuler(_e.set(n[1], n[0], -n[2], 'YXZ'));
      j.shift.sample(t, n);
      rig.shift[i].set(n[0], n[1], n[2]);
    }
    this.aim(t);
    this.stretch(t, away);
    const carved = CARVED[actor.type];
    for (const h of ['l', 'r'] as const) {
      const m = this.hands[h];
      if (!m) continue;
      this.elbow[h].sample(t, n);
      rig.reach(h, m.motion, this.pole(h, away, _w.set(n[0], n[1], n[2])).applyQuaternion(_q.setFromRotationMatrix(rig.of(this.torso))));
      const k = this.fingers[h].sample(t, n)[0];
      if (carved) {
        const [c0, c1] = carved[h];
        const goal = k > 1 ? FIST : FLAT;
        const w = Math.abs(k - 1);
        rig.curl(h, (goal[0] - c0) * w, (goal[1] - c1) * w, k > 1 ? 0.35 * w : -0.12 * w);
      }
    }
    // The pawn's shield arm has no hand: its forearm is strapped to the shield.
    if (actor.type === 'p') rig.reach('l', this.tools.get('shield')!.motion, this.pole('l', away, _w.set(0.8, -0.5, -0.3)));

    // The whole figure: steps, turns, and tips on the edge of its base.
    const g = this.ground;
    this.step.sample(t, n);
    g.ahead = n[0];
    g.left = n[1];
    g.up = this.rise.sample(t, n)[0];
    g.spin = this.spin.sample(t, n)[0];
    this.lean.sample(t, n);
    g.tiltLeft = n[0];
    g.tiltFront = n[1];
    for (const f of this.moves) f(t, g);
    this.yaw = this.heading + g.spin;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    root.position.copy(this.origin);
    root.position.x += s * g.ahead + c * g.left;
    root.position.z += c * g.ahead - s * g.left;
    root.position.y += g.up;
    root.quaternion.setFromAxisAngle(UP, this.yaw);
    tip(root, g.tiltLeft, g.tiltFront, template.radius * EDGE);
    for (const f of this.after) f(t);
    actor.pose(away);
  }

  /** Which way an elbow points: as it was carved while the figure is at rest, and as asked once it has left that pose. */
  private pole(h: Hand, away: number, asked: THREE.Vector3): THREE.Vector3 {
    return asked.normalize().lerp(this.folded[h], 1 - Math.min(1, Math.max(0, away)));
  }

  private wasAhead = 0;
  private wasLeft = 0;

  /**
   * How fast the middle of its base is going over the board, along the way it faces and to its
   * left, since this was last asked `dt` seconds ago.
   */
  pace(dt: number): { ahead: number; left: number } {
    const { ahead, left, spin } = this.ground;
    const da = (ahead - this.wasAhead) / dt;
    const dl = (left - this.wasLeft) / dt;
    this.wasAhead = ahead;
    this.wasLeft = left;
    const s = Math.sin(spin);
    const c = Math.cos(spin);
    return { ahead: da * c + dl * s, left: dl * c - da * s };
  }

  /** How far beyond its arms this scene asks a piece to reach at `t` (for checking choreography). */
  strainAt(t: number): number {
    this.play(t);
    const { l, r } = this.actor.rig.strain;
    return Math.max(this.hands.l || this.actor.type === 'p' ? l : 0, this.hands.r ? r : 0);
  }
}

/** From `a` to `b` round a centre: the direction turns and the distance changes, each evenly. */
function swing(a: THREE.Vector3, b: THREE.Vector3, u: number, centre: THREE.Vector3, into: THREE.Vector3): void {
  const da = _s0.subVectors(a, centre);
  const db = _s1.subVectors(b, centre);
  const la = da.length();
  const lb = db.length();
  if (la < 0.05 || lb < 0.05) {
    into.lerpVectors(a, b, u);
    return;
  }
  da.multiplyScalar(1 / la);
  db.multiplyScalar(1 / lb);
  const cos = Math.min(1, Math.max(-1, da.dot(db)));
  const angle = Math.acos(cos);
  if (angle < 1e-3 || angle > 3.0) {
    into.lerpVectors(a, b, u);
    return;
  }
  const s = Math.sin(angle);
  const k0 = Math.sin((1 - u) * angle) / s;
  const k1 = Math.sin(u * angle) / s;
  const r = la + (lb - la) * u;
  into.copy(centre).addScaledVector(da, k0 * r).addScaledVector(db, k1 * r);
}

const UP = new THREE.Vector3(0, 1, 0);
const _e = new THREE.Euler();
const _c = new THREE.Vector3();
const _k = new THREE.Vector3();
const _f = new THREE.Vector3();
const _s0 = new THREE.Vector3();
const _s1 = new THREE.Vector3();
const _s2 = new THREE.Vector3();
const _s3 = new THREE.Vector3();
const _t0 = new THREE.Quaternion();
