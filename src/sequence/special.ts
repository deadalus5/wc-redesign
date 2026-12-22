import type { Side } from '../game/squares';
import type { Stage } from './moves';
import type { Timeline } from './timeline';

export function planCheckmate(_tl: Timeline, _stage: Stage, _loser: Side, t0: number): number {
  return t0;
}
