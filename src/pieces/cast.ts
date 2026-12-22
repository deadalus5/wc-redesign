import * as THREE from 'three';
import type { Side } from '../game/squares';
import { IVORY, OBSIDIAN, type StoneLook } from '../render/stoneMaterial';
import { Actor } from './actor';
import type { PieceKit, PieceType } from './kit';

/** A chess.js board: rank 8 first, each cell a piece or null. */
export type BoardArray = ({ square: string; type: PieceType; color: Side } | null)[][];

/** All the pieces: stamps out actors for a position and keeps the square -> actor map. */
export class Cast {
  readonly actors: Actor[] = [];
  readonly looks: Record<Side, StoneLook> = { w: { ...IVORY }, b: { ...OBSIDIAN } };
  /** Scene group the pieces live in. */
  readonly group = new THREE.Group();
  private readonly bySquare = new Map<string, Actor>();
  private seed = 1;

  constructor(readonly kit: PieceKit) {
    this.group.name = 'cast';
  }

  at(square: string): Actor | undefined {
    return this.bySquare.get(square);
  }

  /** Create a piece (or revive a hidden one of the same kind) on a square. */
  spawn(type: PieceType, side: Side, square: string): Actor {
    let actor = this.actors.find((a) => !a.alive && !a.breaking && a.type === type && a.side === side);
    if (!actor) {
      this.seed++;
      actor = new Actor(type, side, this.kit.templates[type], this.kit.shared, this.looks[side], new THREE.Vector3(this.seed * 1.37, this.seed * 2.11, this.seed * 0.73));
      this.group.add(actor.root);
      this.actors.push(actor);
    }
    actor.alive = true;
    actor.restoreAfterShatter();
    actor.setVisible(true);
    actor.setLife(0);
    actor.placeOn(square);
    this.bySquare.set(square, actor);
    return actor;
  }

  /** Take a piece off the board (it is hidden and kept for reuse). */
  remove(actor: Actor): void {
    if (this.bySquare.get(actor.square) === actor) this.bySquare.delete(actor.square);
    actor.alive = false;
    actor.setVisible(false);
  }

  /**
   * Take a piece out of the game but leave it standing: it is about to be broken, and the
   * shatter system hides it when the rubble has gone.
   */
  detach(actor: Actor): void {
    if (this.bySquare.get(actor.square) === actor) this.bySquare.delete(actor.square);
    actor.alive = false;
    actor.breaking = true;
  }

  /** Record that a piece now stands on another square (does not move it visually). */
  relocate(actor: Actor, square: string): void {
    if (this.bySquare.get(actor.square) === actor) this.bySquare.delete(actor.square);
    actor.square = square;
    this.bySquare.set(square, actor);
  }

  /**
   * Make the pieces match a position exactly. Pieces already on the right square stay; others
   * are moved, revived or hidden. Used for new games, undo and after every move as a safety net.
   */
  setPosition(board: BoardArray): void {
    const wanted = new Map<string, { type: PieceType; side: Side }>();
    for (const row of board) for (const cell of row) if (cell) wanted.set(cell.square, { type: cell.type, side: cell.color });

    // Keep pieces that are already correct.
    const settled = new Set<Actor>();
    for (const [square, want] of wanted) {
      const a = this.bySquare.get(square);
      if (a && a.alive && a.type === want.type && a.side === want.side) {
        settled.add(a);
        // Whatever a move left it doing, it stands on its square again as plain stone.
        a.restoreAfterShatter();
        a.setVisible(true);
        a.setLife(0);
        a.placeOn(square);
        wanted.delete(square);
      }
    }
    // Everything else comes off, then the remaining squares are filled.
    for (const a of this.actors) if (a.alive && !settled.has(a)) this.remove(a);
    this.bySquare.clear();
    for (const a of settled) this.bySquare.set(a.square, a);
    for (const [square, want] of wanted) this.spawn(want.type, want.side, square);
  }

  /** True if the pieces agree with the position (used to verify that moves end consistent). */
  matches(board: BoardArray): boolean {
    let count = 0;
    for (const row of board) {
      for (const cell of row) {
        if (!cell) continue;
        count++;
        const a = this.bySquare.get(cell.square);
        if (!a || !a.alive || a.type !== cell.type || a.side !== cell.color) return false;
      }
    }
    return count === this.actors.filter((a) => a.alive).length;
  }

  living(): Actor[] {
    return this.actors.filter((a) => a.alive);
  }
}
