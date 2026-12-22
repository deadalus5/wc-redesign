import type { MoveEvent } from '../chess/game';
import { planQuietMove, type Stage } from './moves';
import type { Timeline } from './timeline';

export const captureTuning = { variant: null as number | null };
export const lastCapture = { attack: '' };

export function planCapture(stage: Stage, event: MoveEvent): Timeline {
  const victim = stage.cast.at(event.capturedSquare!)!;
  stage.cast.remove(victim);
  return planQuietMove(stage, event);
}
