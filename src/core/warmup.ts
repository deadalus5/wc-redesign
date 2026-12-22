import type { Effects } from '../fx/effects';
import type { Physics } from '../fx/physics';
import type { Cast } from '../pieces/cast';
import type { Markers } from '../render/markers';
import type { Pipeline } from '../render/pipeline';
import type { Stage } from '../sequence/moves';

export interface WarmUpDeps {
  pipeline: Pipeline;
  cast: Cast;
  fx: Effects;
  markers: Markers;
  stage: Stage;
  physics: Physics;
}

export function warmUp({ pipeline }: WarmUpDeps): Record<string, number> {
  pipeline.render(0);
  return {};
}
