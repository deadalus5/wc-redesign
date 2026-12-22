import * as THREE from 'three';
import type { MoveEvent } from '../chess/game';
import type { Cinema } from '../cinema/cinema';
import type { Effects } from '../fx/effects';
import type { ShatterSystem } from '../fx/shatter';
import { squareCentre } from '../game/squares';
import type { Cast } from '../pieces/cast';
import { SpeedProfile } from './pacing';
import { Timeline } from './timeline';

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

export function planQuietMove(stage: Stage, event: MoveEvent): Timeline {
  const tl = new Timeline();
  const actor = stage.cast.at(event.from)!;
  const a = squareCentre(event.from);
  const b = squareCentre(event.to);
  const p = new SpeedProfile(a.distanceTo(b), 2, 0.4);
  tl.span(0, p.duration, (t) => actor.root.position.lerpVectors(a, b, p.at(t) / p.distance));
  tl.at(p.duration, () => stage.cast.relocate(actor, event.to));
  return tl;
}
