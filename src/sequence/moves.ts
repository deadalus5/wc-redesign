import * as THREE from 'three';
import type { Score } from '../anim/score';
import type { MoveEvent } from '../chess/game';
import type { Cinema } from '../cinema/cinema';
import type { Effects } from '../fx/effects';
import type { ShatterSystem } from '../fx/shatter';
import { restYaw, squareCentre } from '../game/squares';
import type { Actor } from '../pieces/actor';
import type { Cast } from '../pieces/cast';
import { Scene } from './scene';
import { inTheWay, walk } from './walks';

/** Everything the choreography can use. */
export interface Stage {
  cast: Cast;
  fx: Effects;
  shatter: ShatterSystem;
  cinema: Cinema;
  /** Slow time around a killing blow. */
  slowMotion(grand?: boolean): void;
  /** Where the player is looking from (for choosing camera sides). */
  viewerPosition(): THREE.Vector3;
}

/** A move as it is being written: the scene so far, who moved, and when everything stands still again. */
export interface Plan {
  scene: Scene;
  mover: Score;
  end: number;
}

/** The spin a piece must come to rest with on a square, counted from its score's own direction. */
export const homeSpin = (actor: Actor, square: string, bearing: number): number => restYaw(actor.side, actor.type, square) - bearing;

export function planQuietMove(stage: Stage, event: MoveEvent): Plan {
  const actor = stage.cast.at(event.from);
  if (!actor) throw new Error(`nothing stands on ${event.from}`);
  const scene = new Scene(stage);
  const s = scene.cast(actor);
  const from = squareCentre(event.from);
  const to = squareCentre(event.to);
  const over = actor.type === 'n' ? inTheWay(stage.cast.living(), actor, from, to) : 0;
  const end = walk(scene, s, 0, s.spot(to), homeSpin(actor, event.to, s.bearing), over);
  scene.at(end, () => stage.cast.relocate(actor, event.to));
  return { scene, mover: s, end };
}
