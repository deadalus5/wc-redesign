// The game without a browser: the real pieces, rigs, choreography and physics, with nobody
// there to see or hear them.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { Chess } from 'chess.js';
import type { Effects } from '../../src/fx/effects';
import { Physics } from '../../src/fx/physics';
import { ShatterSystem } from '../../src/fx/shatter';
import { Cast, type BoardArray } from '../../src/pieces/cast';
import { PIECE_FILE, PIECE_TYPES, unpack, type PieceKit, type PieceTemplate, type PieceType } from '../../src/pieces/kit';
import type { Cinema } from '../../src/cinema/cinema';
import { Director } from '../../src/sequence/director';

const ASSETS = new URL('../../public/assets/', import.meta.url);
export const asset = (path: string): Buffer => readFileSync(new URL(path, ASSETS));

const templates = new Map<PieceType, PieceTemplate>();

export function template(type: PieceType): PieceTemplate {
  let t = templates.get(type);
  if (!t) {
    const raw = gunzipSync(asset(`pieces/${PIECE_FILE[type]}.wcr`));
    const blank = new THREE.Texture();
    t = unpack(type, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, { normal: blank, shade: blank, mask: blank });
    templates.set(type, t);
  }
  return t;
}

export function makeCast(): Cast {
  const kit = {
    templates: Object.fromEntries(PIECE_TYPES.map((t) => [t, template(t)])),
    shared: { tNoise: { value: null }, uTime: { value: 0 } },
  } as unknown as PieceKit;
  return new Cast(kit);
}

/** Something that answers every call with nothing, and remembers how often each was made. */
export function dumb<T>(calls: Record<string, number> = {}): T {
  return new Proxy({} as Record<string, unknown>, {
    get: (_t, name) => {
      if (typeof name !== 'string' || name === 'then' || name === 'audio') return undefined;
      return () => void (calls[name] = (calls[name] ?? 0) + 1);
    },
  }) as T;
}

export interface Hall {
  cast: Cast;
  director: Director;
  shatter: ShatterSystem;
  physics: Physics;
  /** How often each effect was asked for. */
  effects: Record<string, number>;
  setUp(fen: string): void;
  /** Let time pass for everything in the hall. */
  pass(seconds: number, each?: () => void): void;
}

/** An empty hall with a floor, ready for a position. */
export async function openHall(): Promise<Hall> {
  // (The director listens for the space bar.)
  (globalThis as { addEventListener?: unknown }).addEventListener ??= () => undefined;
  const cast = makeCast();
  const physics = await Physics.create();
  physics.addSlab(5.6, 5.6, 0);
  const effects: Record<string, number> = {};
  const fx = dumb<Effects>(effects);
  const shatter = new ShatterSystem(physics, cast, fx);
  const shot = { pose: { position: new THREE.Vector3(5, 1.5, 5), target: new THREE.Vector3(), fov: 30 } };
  const cinema = Object.assign(Object.create(dumb<object>()) as object, { scenery: [], twoShot: () => shot }) as unknown as Cinema;
  const director = new Director({ cast, fx, shatter, cinema, viewerPosition: () => new THREE.Vector3(0, 9, 12) });
  director.slowMotionEnabled = false;
  return {
    cast,
    director,
    shatter,
    physics,
    effects,
    setUp(fen) {
      director.reset();
      cast.setPosition(new Chess(fen).board() as BoardArray);
    },
    pass(seconds, each) {
      const dt = 1 / 60;
      for (let i = Math.round(seconds / dt); i > 0; i--) {
        // In the order of the frame in main.ts.
        const game = director.update(dt);
        cast.update(dt, game);
        if (shatter.active) physics.update(game);
        shatter.update(game);
        each?.();
      }
    },
  };
}
