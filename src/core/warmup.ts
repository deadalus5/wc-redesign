import * as THREE from 'three';
import type { CameraRig } from '../cinema/cameraRig';
import type { Physics } from '../fx/physics';
import type { Actor } from '../pieces/actor';
import { PIECE_TYPES } from '../pieces/kit';
import type { Markers } from '../render/markers';
import type { Pipeline } from '../render/pipeline';
import type { Stage } from '../sequence/moves';

export interface WarmUpDeps {
  pipeline: Pipeline;
  markers: Markers;
  physics: Physics;
  rig: CameraRig;
  stage: Stage;
}

const STEP = 1 / 60;

/**
 * Do, behind the loading screen, everything that would otherwise be done for the first time at
 * the moment it is first needed, which is always the worst moment. One piece of every design is
 * smashed where it stands, so that its broken stone is on the graphics card and how it hangs
 * together is known; the physics engine, slow on its first heap of stones, gets a heap; and one
 * frame is drawn with everything in it a capture draws: dust, sparks, chips, cracks, the blur
 * of the lens and the marks on the squares. Then it is all put back.
 */
export function warmUp({ pipeline, markers, physics, rig, stage }: WarmUpDeps): Record<string, number> {
  const { cast, fx, shatter, cinema } = stage;
  const start = performance.now();
  const point = new THREE.Vector3();
  const direction = new THREE.Vector3(0.2, 0.1, 1);
  const smashed = PIECE_TYPES.map((type) => cast.living().find((a) => a.type === type)).filter((a): a is Actor => a !== undefined);

  const smash = (actor: Actor): void => {
    point.copy(actor.root.position).setY(actor.height * 0.6);
    actor.crack(point, actor.template.parts[0].name, 0.4);
    shatter.drop(actor, { parts: [actor.template.parts[actor.template.parts.length - 1].name], motion: (_at, out) => out.set(0, 1, 0) });
    shatter.shatter(actor, { point, direction, power: 3, coarse: 0.6 });
    fx.impact(point, direction, 1, actor.side, 'sword');
    fx.crack(point, 1, actor.side);
  };
  // One after another, for the physics engine: six heaps side by side are far more work than any capture.
  for (const actor of smashed) {
    smash(actor);
    shatter.setPusher(actor);
    for (let i = 0; i < 12; i++) {
      physics.update(STEP);
      shatter.update(STEP);
    }
    shatter.reset();
  }
  // And all together, for the picture.
  for (const actor of smashed) smash(actor);
  const [a, b] = smashed;
  fx.collapse(point, 1.8, direction, 'w');
  fx.slam(point.setY(0), 0.4, 1);
  fx.grind(point, 0.4, 2, 0, 1, 0.1);
  fx.knock(point, 0.4, 1, 1);
  fx.rubble(point, 1, 1, 'b');
  fx.crumble(point, 'b');
  fx.update(STEP);
  if (a && b) for (const angle of ['wide', 'hero', 'kill', 'after'] as const) cinema.twoShot(a.root.position, b.root.position, stage.viewerPosition(), a.height, b.height, 2, [], angle);
  const smashedMs = Math.round(performance.now() - start);

  markers.add('move', 'a1', 0xffffff);
  markers.update(STEP);
  pipeline.setDepthOfField(4, 3.6);
  pipeline.overlayPass.enabled = true;
  pipeline.render(0);
  pipeline.render(0);

  shatter.reset();
  fx.clear();
  rig.trauma = 0;
  markers.clear();
  markers.update(1);
  pipeline.setDepthOfField(0);
  pipeline.overlayPass.enabled = false;
  return { smashedMs };
}
