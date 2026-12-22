// What a blow can land on: the heights that matter on each design and where its surface is.
import * as THREE from 'three';
import type { Actor } from '../pieces/actor';
import type { PieceTemplate, PieceType } from '../pieces/kit';

export interface Heights {
  /** Just under the top of it. */
  crown: number;
  head: number;
  /** Where a head comes off. */
  neck: number;
  chest: number;
  waist: number;
  skirt: number;
}

/** Heights to aim at on a figure standing at rest, metres. */
export const HEIGHTS: Record<PieceType, Heights> = {
  p: { crown: 1.42, head: 1.26, neck: 1.05, chest: 0.9, waist: 0.7, skirt: 0.42 },
  r: { crown: 1.62, head: 1.45, neck: 1.12, chest: 0.98, waist: 0.7, skirt: 0.42 },
  n: { crown: 1.9, head: 1.66, neck: 1.42, chest: 1.0, waist: 0.8, skirt: 0.48 },
  b: { crown: 2.02, head: 1.68, neck: 1.5, chest: 1.28, waist: 1.0, skirt: 0.55 },
  q: { crown: 2.2, head: 1.92, neck: 1.71, chest: 1.48, waist: 1.26, skirt: 0.6 },
  k: { crown: 2.4, head: 1.97, neck: 1.77, chest: 1.5, waist: 1.17, skirt: 0.6 },
};

/** The part a head-high cut takes off, and the one that snaps when it is hauled over. */
export const HEAD: Record<PieceType, string> = { p: 'head', r: 'crown', n: 'head', b: 'head', q: 'head', k: 'head' };
export const UPPER: Record<PieceType, string> = { p: 'torso', r: 'eyes', n: 'neck', b: 'torso', q: 'torso', k: 'torso' };
/** What a blow to its left side knocks off it (seen by whoever faces it: on their right). */
export const LEFT_LIMB: Record<PieceType, string[]> = { p: ['lUpper', 'shield'], r: [], n: ['lLeg'], b: ['lUpper'], q: ['lUpper'], k: ['lUpper'] };
/** What each design holds in its hands. */
export const HELD: Record<PieceType, string[]> = { p: ['mace'], r: [], n: [], b: ['staff'], q: [], k: ['sword'] };
/** What the first hard blow costs it: a weapon, a shield and the arm behind it, a forearm, a foreleg. A tower has nothing to lose. */
export const LOST: Record<PieceType, string[]> = { p: ['lUpper', 'shield'], r: [], n: ['lLeg'], b: ['staff'], q: ['lFore'], k: ['sword'] };

/** Limbs and things carried: in the way of a blow, but not what it is aimed at. */
const LOOSE = /^[lr](Upper|Fore|Hand|Near|Far|Thumb|Leg|Hoof)$|^(mace|shield|staff|sword|ram)$/;

const STEP = 0.05;
const fronts = new Map<PieceTemplate, Float32Array>();

/** How far in front of its axis the body of a figure at rest reaches, at a height (limbs and things carried apart). */
export function frontAt(t: PieceTemplate, y: number): number {
  let table = fronts.get(t);
  if (!table) {
    table = new Float32Array(Math.ceil(t.height / STEP) + 2);
    const loose = t.parts.map((p) => LOOSE.test(p.name));
    each(t, (i, part, position) => {
      if (loose[part] || Math.abs(position.getX(i)) > 0.14) return;
      const k = Math.round(position.getY(i) / STEP);
      if (k >= 0 && k < table!.length) table![k] = Math.max(table![k], position.getZ(i));
    });
    // A slice without a vertex takes its neighbour's.
    for (let k = 1; k < table.length; k++) if (table[k] === 0) table[k] = table[k - 1];
    fronts.set(t, table);
  }
  const k = Math.min(table.length - 1, Math.max(0, y / STEP));
  const i = Math.floor(k);
  const a = table[i];
  return a + (table[Math.min(i + 1, table.length - 1)] - a) * (k - i);
}

const skins = new Map<PieceTemplate, Uint32Array>();

/** Every vertex of the lightest version of a design. */
function each(t: PieceTemplate, fn: (i: number, part: number, position: THREE.BufferAttribute) => void): void {
  const position = t.whole.getAttribute('position') as THREE.BufferAttribute;
  const group = t.whole.getAttribute('aGroup') as THREE.BufferAttribute;
  let skin = skins.get(t);
  if (!skin) {
    const [start, count] = t.levels.far;
    skin = Uint32Array.from(new Set(t.whole.index!.array.subarray(start, start + count) as Uint32Array));
    skins.set(t, skin);
  }
  for (const i of skin) fn(i, group.getX(i), position);
}

export interface Touch {
  /** On the surface of the figure, world space. */
  at: THREE.Vector3;
  part: string;
  /** Metres from where the weapon is. */
  gap: number;
}

const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _inv = new THREE.Matrix4();

/** The bit of a figure nearest to a point, as it stands now. */
export function nearest(actor: Actor, point: THREE.Vector3, body = false): Touch {
  const t = actor.template;
  actor.root.updateMatrixWorld();
  _p.copy(point).applyMatrix4(_inv.copy(actor.root.matrixWorld).invert());
  const at = new THREE.Vector3();
  let best = Infinity;
  let part = 0;
  const skip = t.parts.map((p) => body && LOOSE.test(p.name));
  each(t, (i, g, position) => {
    if (skip[g]) return;
    _v.fromBufferAttribute(position, i).applyMatrix4(actor.rig.of(g));
    const d = _v.distanceToSquared(_p);
    if (d < best) {
      best = d;
      part = g;
      at.copy(_v);
    }
  });
  at.applyMatrix4(actor.root.matrixWorld);
  return { at, part: t.parts[part].name, gap: Math.sqrt(best) };
}
