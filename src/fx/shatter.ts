import type * as THREE from 'three';
import type { Actor } from '../pieces/actor';
import type { Cast } from '../pieces/cast';
import type { Effects } from './effects';
import type { Physics } from './physics';

export interface Blow {
  point: THREE.Vector3;
  direction: THREE.Vector3;
  power: number;
}

export class ShatterSystem {
  active = false;
  constructor(_physics: Physics, private readonly cast: Cast, _scene: THREE.Scene, _fx: Effects) {}
  setPusher(_actor: Actor | null): void {}
  shatter(actor: Actor, _blow: Blow): void {
    this.cast.remove(actor);
  }
  update(_dt: number): void {}
  reset(): void {}
}
