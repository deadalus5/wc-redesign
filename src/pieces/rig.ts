import * as THREE from 'three';
import type { GroupField } from './groupField';
import type { PieceTemplate } from './kit';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

export type Hand = 'l' | 'r';

/** What an arm needs to know about its bones at rest (piece space). */
interface ArmInfo {
  upper: number;
  fore: number;
  hand: number;
  near: number;
  far: number;
  thumb: number;
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  wrist: THREE.Vector3;
  lengthUpper: number;
  lengthFore: number;
  /** Frames of the two bones at rest: along the bone, and square to the plane of the bent arm. */
  frameUpper: THREE.Quaternion;
  frameFore: THREE.Quaternion;
}

/** Turn whose +y runs along `along` and whose +x is `normal` (made square to it). */
function frame(along: THREE.Vector3, normal: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _y.copy(along).normalize();
  _x.copy(normal).addScaledVector(_y, -normal.dot(_y)).normalize();
  _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}

/** A rigid motion in piece space: turn about the origin, then shift. */
export interface Motion {
  turn: THREE.Quaternion;
  shift: THREE.Vector3;
}

/**
 * The pose of one piece. Every part is a rigid stone modelled in place, so its matrix is the
 * motion that carries it from where it was carved to where it is now, in piece space. A part
 * either turns on its joint and follows its parent, or is placed outright (a weapon in
 * flight, an arm reaching for it).
 */
export class Rig {
  /** Turn of each part about its joint, in its parent's frame. Identity at rest. */
  readonly turn: THREE.Quaternion[];
  /** Shift of each part's joint, in its parent's frame. */
  readonly shift: THREE.Vector3[];
  readonly matrix: THREE.Matrix4[];
  private readonly placed: boolean[];
  private readonly done: boolean[];
  private readonly arms: Partial<Record<Hand, ArmInfo>> = {};
  /** How far short of its goal the last reach of each arm fell, metres (for checking a pose). */
  readonly strain: Record<Hand, number> = { l: 0, r: 0 };

  constructor(readonly template: PieceTemplate) {
    const n = template.parts.length;
    this.turn = Array.from({ length: n }, () => new THREE.Quaternion());
    this.shift = Array.from({ length: n }, () => new THREE.Vector3());
    this.matrix = Array.from({ length: n }, () => new THREE.Matrix4());
    this.placed = new Array<boolean>(n).fill(false);
    this.done = new Array<boolean>(n).fill(false);
    const { marks, index } = template;
    for (const h of ['l', 'r'] as const) {
      const upper = index.get(`${h}Upper`);
      const fore = index.get(`${h}Fore`);
      const shoulder = marks[`${h}Shoulder`];
      const elbow = marks[`${h}Elbow`];
      const wrist = marks[`${h}Wrist`];
      if (upper === undefined || fore === undefined || !shoulder || !elbow || !wrist) continue;
      const u = elbow.clone().sub(shoulder);
      const f = wrist.clone().sub(elbow);
      const normal = u.clone().cross(f);
      this.arms[h] = {
        upper,
        fore,
        hand: index.get(`${h}Hand`) ?? -1,
        near: index.get(`${h}Near`) ?? -1,
        far: index.get(`${h}Far`) ?? -1,
        thumb: index.get(`${h}Thumb`) ?? -1,
        shoulder,
        elbow,
        wrist,
        lengthUpper: u.length(),
        lengthFore: f.length(),
        frameUpper: frame(u, normal, new THREE.Quaternion()),
        frameFore: frame(f, normal, new THREE.Quaternion()),
      };
    }
  }

  part(name: string): number {
    const i = this.template.index.get(name);
    if (i === undefined) throw new Error(`no part ${name}`);
    return i;
  }

  has(name: string): boolean {
    return this.template.index.has(name);
  }

  /** Back to the pose it was carved in. */
  reset(): this {
    for (let i = 0; i < this.turn.length; i++) {
      this.turn[i].identity();
      this.shift[i].set(0, 0, 0);
      this.placed[i] = false;
      this.done[i] = false;
    }
    return this;
  }

  /** Forget worked-out matrices (after changing turns), keeping the turns. */
  begin(): void {
    this.placed.fill(false);
    this.done.fill(false);
  }

  /** The motion that carries a part from its carved place to its place now. */
  of(i: number): THREE.Matrix4 {
    const m = this.matrix[i];
    if (this.done[i]) return m;
    const p = this.template.parts[i];
    // T(pivot + shift) * R(turn) * T(-pivot)
    m.makeRotationFromQuaternion(this.turn[i]);
    _a.copy(p.pivot).applyQuaternion(this.turn[i]);
    m.setPosition(p.pivot.x + this.shift[i].x - _a.x, p.pivot.y + this.shift[i].y - _a.y, p.pivot.z + this.shift[i].z - _a.z);
    if (p.parent >= 0) m.premultiply(this.of(p.parent));
    this.done[i] = true;
    return m;
  }

  /** Put a part somewhere outright, whatever its parent does. */
  place(i: number, m: THREE.Matrix4): void {
    this.matrix[i].copy(m);
    this.placed[i] = this.done[i] = true;
  }

  /** Where a point that was carved at `rest` is now, if it belongs to part `i`. */
  carry(i: number, rest: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const m = this.of(i);
    return out.copy(rest).applyMatrix4(m);
  }

  /** Where a named point is now, carried by the named part. */
  mark(name: string, part: string, out: THREE.Vector3): THREE.Vector3 {
    const rest = this.template.marks[name];
    if (!rest) throw new Error(`no mark ${name}`);
    return this.carry(this.part(part), rest, out);
  }

  /**
   * How far beyond a hand's reach a goal is, metres: nothing to speak of while the arm is well
   * bent, and more as it runs out. `shoulder` is where the shoulder is, and `shift` the way it
   * would have to move for the hand to get there.
   */
  beyond(h: Hand, goal: THREE.Matrix4, shoulder: THREE.Vector3, shift: THREE.Vector3): number {
    const arm = this.arms[h];
    if (!arm) return 0;
    const torso = this.of(this.template.parts[arm.upper].parent);
    shoulder.copy(arm.shoulder).applyMatrix4(torso);
    shift.copy(arm.wrist).applyMatrix4(goal).sub(shoulder);
    const d = shift.length();
    const over = d - (arm.lengthUpper + arm.lengthFore) * 0.98;
    const by = (over + Math.sqrt(over * over + 6e-4)) / 2;
    shift.multiplyScalar(by / Math.max(d, 1e-6));
    return by;
  }

  /**
   * Bring a hand to a place: `goal` is the motion that carries the hand from where it was
   * carved to where it should be. The upper arm and forearm follow from the shoulder; `pole`
   * is the way the elbow should point (piece space).
   */
  reach(h: Hand, goal: THREE.Matrix4, pole: THREE.Vector3): void {
    const arm = this.arms[h];
    if (!arm) return;
    // (Worked out first: it uses the same scratch vectors.)
    const torso = this.of(this.template.parts[arm.upper].parent);
    const S = _a.copy(arm.shoulder).applyMatrix4(torso);
    const W = _b.copy(arm.wrist).applyMatrix4(goal);
    const a = arm.lengthUpper;
    const b = arm.lengthFore;
    const to = _c.subVectors(W, S);
    let d = to.length();
    const most = (a + b) * 0.9995;
    const least = Math.abs(a - b) * 1.0005 + 1e-4;
    this.strain[h] = Math.max(0, d - most);
    if (d < 1e-6) to.set(0, -1, 0);
    else to.multiplyScalar(1 / d);
    d = Math.min(Math.max(d, least), most);
    const cos = (a * a + d * d - b * b) / (2 * a * d);
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    // The elbow leaves the straight line on the side of the pole.
    const side = _p.copy(pole).addScaledVector(to, -pole.dot(to));
    if (side.lengthSq() < 1e-8) side.set(to.y, -to.x, 0.01);
    side.normalize();
    const E = _e.copy(S).addScaledVector(to, a * cos).addScaledVector(side, a * sin);
    const end = _w.copy(S).addScaledVector(to, d);
    const u = _u.subVectors(E, S);
    const f = _f.subVectors(end, E);
    const normal = _n.crossVectors(u, f);
    if (normal.lengthSq() < 1e-10) normal.crossVectors(side, to).negate();

    const place = (part: number, along: THREE.Vector3, rest: THREE.Quaternion, from: THREE.Vector3, at: THREE.Vector3): void => {
      frame(along, normal, _q);
      _q2.copy(rest).invert();
      _q.multiply(_q2);
      const m = this.matrix[part].makeRotationFromQuaternion(_q);
      _v.copy(from).applyQuaternion(_q);
      m.setPosition(at.x - _v.x, at.y - _v.y, at.z - _v.z);
      this.placed[part] = this.done[part] = true;
    };
    place(arm.upper, u, arm.frameUpper, arm.shoulder, S);
    place(arm.fore, f, arm.frameFore, arm.elbow, E);
    if (arm.hand >= 0) {
      // The hand keeps the turn it was asked for, on the end of the arm wherever that got to.
      const m = this.matrix[arm.hand].copy(goal);
      _v.copy(arm.wrist).applyMatrix4(goal);
      m.elements[12] += end.x - _v.x;
      m.elements[13] += end.y - _v.y;
      m.elements[14] += end.z - _v.z;
      this.placed[arm.hand] = this.done[arm.hand] = true;
    }
  }

  /**
   * Close or open the fingers by an angle at the knuckles and at the middle joint, on top of
   * how they were carved (positive closes the fist). `thumb` likewise.
   */
  curl(h: Hand, knuckle: number, middle: number, thumb = 0): void {
    const arm = this.arms[h];
    if (!arm || arm.near < 0) return;
    // The right hand is the left one mirrored, so its hinge runs the other way.
    const s = h === 'l' ? 1 : -1;
    const set = (i: number, angle: number): void => {
      if (i >= 0) this.turn[i].setFromAxisAngle(this.template.parts[i].axis, s * angle);
    };
    set(arm.near, knuckle);
    set(arm.far, middle);
    set(arm.thumb, thumb);
  }

  /** Work out whatever is left and hand every part's place to the shader. */
  commit(field: GroupField): void {
    for (let i = 0; i < this.matrix.length; i++) field.set(i, this.of(i));
    field.commit();
  }
}

const _p = new THREE.Vector3();
const _e = new THREE.Vector3();
const _w = new THREE.Vector3();
const _u = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const _v = new THREE.Vector3();
const _q2 = new THREE.Quaternion();
