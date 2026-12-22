// Every attack a piece has, against every piece it can take, played out with real physics.
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PieceSymbol } from 'chess.js';
import { ChessGame, type MoveEvent } from '../../src/chess/game';
import { restYaw, squareCentre } from '../../src/game/squares';
import type { BoardArray } from '../../src/pieces/cast';
import { PIECE_FILE, type PieceType } from '../../src/pieces/kit';
import { captureTuning, lastCapture } from '../../src/sequence/capture';
import { openHall, type Hall } from './hall';
import { position, WAYS } from './positions';

/** The farthest a blow may land from the stone it was meant for, metres (measured to the corners of its simplest mesh). */
export const MISS = 0.22;

export interface Played {
  event: MoveEvent;
  seconds: number;
  /** The farthest any hand or weapon arm was asked beyond its length, metres. */
  strain: number;
}

/** Play one move from a position to its end, checking that the pieces end as the rules say. */
export async function playMove(hall: Hall, fen: string, uci: string): Promise<Played> {
  const { cast, director } = hall;
  hall.setUp(fen);
  const game = new ChessGame();
  game.load(fen);
  const event = game.play(uci.slice(0, 2), uci.slice(2, 4), (uci[4] as PieceSymbol | undefined) || undefined);
  const all = [...cast.actors];
  const done = director.present(event);
  // (Looked at below; until then a failure is nobody's.)
  done.catch(() => undefined);
  const seconds = director.remaining;
  let strain = 0;
  for (let i = 0; director.playing; i++) {
    if (i > 60 * 40) throw new Error(`${uci}: never ended`);
    hall.pass(1 / 60, () => {
      for (const a of cast.actors) {
        if (!a.alive) continue;
        strain = Math.max(strain, a.rig.strain.l, a.rig.strain.r);
        const { x, y, z } = a.root.position;
        if (!Number.isFinite(x + y + z)) throw new Error(`${uci}: ${a.type} has gone nowhere`);
      }
    });
  }
  await done;
  expect(cast.matches(game.board() as unknown as BoardArray), `${uci}: the pieces stand as chess.js says`).toBe(true);
  // What moved stands square on its square, in the pose it was carved in.
  for (const a of cast.living()) {
    if (a.jolted) continue;
    const home = squareCentre(a.square);
    expect(Math.hypot(a.root.position.x - home.x, a.root.position.z - home.z), `${uci}: ${a.type} on ${a.square}`).toBeLessThan(0.01);
    expect(Math.abs(a.root.position.y), `${uci}: ${a.type} on ${a.square} stands flat`).toBeLessThan(0.002);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), restYaw(a.side, a.type, a.square));
    expect(a.root.quaternion.angleTo(turn), `${uci}: ${a.type} on ${a.square} faces the enemy`).toBeLessThan(0.02);
    if (!all.includes(a)) continue;
    for (let p = 0; p < a.template.parts.length; p++) {
      const m = a.rig.of(p).elements;
      const off = Math.max(...m.map((e, i) => Math.abs(e - (i % 5 === 0 ? 1 : 0))));
      expect(off, `${uci}: ${a.type}'s ${a.template.parts[p].name} is back in its place`).toBeLessThan(0.02);
    }
  }
  return { event, seconds, strain };
}

/** Tests for everything one kind of piece can do to another. */
export function rehearse(by: PieceType): void {
  describe(`the ${PIECE_FILE[by]}`, () => {
    let hall: Hall;
    beforeAll(async () => void (hall = await openHall()));

    for (const on of ['q', 'b', 'n', 'r', 'p'] as const) {
      it(`takes a ${PIECE_FILE[on]} with every attack it has`, async () => {
        let ways = 0;
        // One way as white, the next as black.
        for (const [i, way] of WAYS[by].entries()) {
          const c = position(by, on, way, i % 2 ? 'b' : 'w');
          if (!c) continue;
          ways++;
          for (let v = 0, n = 1; v < n; v++) {
            captureTuning.variant = v;
            const { seconds, strain } = await playMove(hall, c.fen, c.uci);
            const { attack, choices, contacts } = lastCapture;
            n = choices.length;
            const what = `${attack} on a ${PIECE_FILE[on]}, ${c.uci}`;
            expect(contacts.length, `${what}: something lands`).toBeGreaterThan(0);
            for (const x of contacts) expect(x.gap, `${what}: the blow at ${x.time} s`).toBeLessThan(MISS);
            expect(seconds, what).toBeGreaterThan(4.5);
            expect(seconds, what).toBeLessThan(11);
            expect(strain, `${what}: hands hold what they hold`).toBeLessThan(0.08);
          }
        }
        captureTuning.variant = null;
        expect(ways).toBeGreaterThan(1);
      });
    }
  });
}
