import * as THREE from 'three';

/** Where the edge of a base meets the board, as a share of its radius. */
export const EDGE = 0.97;

/** Tip a figure that stands at `root` on the edge of its base: `lx` towards its left, `lz` forwards (radians). */
export function tip(root: THREE.Object3D, lx: number, lz: number, radius: number): void {
  const angle = Math.hypot(lx, lz);
  if (angle < 1e-5) return;
  const dx = lx / angle;
  const dz = lz / angle;
  // Turning about up x direction moves the top that way; the edge on that side stays put.
  _q.setFromAxisAngle(_v.set(dz, 0, -dx), angle);
  _v.set(dx * radius, 0, dz * radius);
  _w.copy(_v).applyQuaternion(_q);
  _v.sub(_w).applyQuaternion(root.quaternion);
  root.position.add(_v);
  root.quaternion.multiply(_q);
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
