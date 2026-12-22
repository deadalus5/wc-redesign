import { beforeAll, describe, expect, it } from 'vitest';
import { squareCentre } from '../src/game/squares';
import { planQuietMove } from '../src/sequence/moves';
import { openHall, type Hall } from './support/hall';
import { playMove } from './support/rehearse';

let hall: Hall;
beforeAll(async () => void (hall = await openHall()));

describe('quiet moves', () => {
  const moves: [string, string, string][] = [
    ['a pawn, two squares', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e4'],
    ['a pawn, black', '4k3/4p3/8/8/8/8/8/4K3 b - - 0 1', 'e7e6'],
    ['a rook, the length of the board', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a7'],
    ['a rook, backwards', '4k3/8/3r4/8/8/8/8/4K3 b - - 0 1', 'd6d8'],
    ['a bishop, corner to corner', '4k3/8/8/8/8/8/8/B3K3 w - - 0 1', 'a1h8'],
    ['a queen, sideways', '4k3/8/8/8/Q7/8/8/4K3 w - - 0 1', 'a4h4'],
    ['a king', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1d2'],
    ['a knight, over a crowd', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3'],
    ['a knight, over nobody', '4k3/8/8/3n4/8/8/8/4K3 b - - 0 1', 'd5b4'],
  ];
  for (const [name, fen, uci] of moves) {
    it(name, async () => {
      const { seconds, strain } = await playMove(hall, fen, uci);
      expect(seconds).toBeGreaterThan(1);
      expect(seconds).toBeLessThan(6);
      expect(strain).toBeLessThan(0.08);
    });
  }

  it('a knight clears the heads of those it jumps over', () => {
    hall.setUp('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    const { cast, director } = hall;
    const knight = cast.at('b1')!;
    const plan = planQuietMove(director.stage, { from: 'b1', to: 'c3', piece: 'n', color: 'w' } as Parameters<typeof planQuietMove>[1]);
    let least = Infinity;
    for (let t = 0; t < plan.end; t += 1 / 120) {
      plan.mover.play(t);
      const p = knight.root.position;
      for (const other of cast.living()) {
        if (other === knight) continue;
        const d = Math.hypot(p.x - other.root.position.x, p.z - other.root.position.z);
        if (d < knight.radius + other.radius - 0.05) least = Math.min(least, p.y - other.height);
      }
    }
    expect(least).toBeGreaterThan(-0.05);
    expect(least).toBeLessThan(1);
    knight.placeOn('b1');
  });
});

describe('moves that come once in a game', () => {
  it('castling, both ways, both armies: king and tower pass without touching', async () => {
    const fens = { w: 'r3k2r/pppq1ppp/8/8/8/8/PPPQ1PPP/R3K2R w KQkq - 0 1', b: 'r3k2r/pppq1ppp/8/8/8/8/PPPQ1PPP/R3K2R b KQkq - 0 1' };
    for (const [fen, uci] of [[fens.w, 'e1g1'], [fens.w, 'e1c1'], [fens.b, 'e8g8'], [fens.b, 'e8c8']]) {
      const { cast } = hall;
      hall.setUp(fen);
      const rank = uci[1];
      const king = cast.at(`e${rank}`)!;
      const rook = cast.at(`${uci[2] === 'g' ? 'h' : 'a'}${rank}`)!;
      let least = Infinity;
      const { pass } = hall;
      hall.pass = (s, each) =>
        pass(s, () => {
          each?.();
          least = Math.min(least, king.root.position.distanceTo(rook.root.position) - king.radius - rook.radius);
        });
      try {
        const { seconds } = await playMove(hall, fen, uci);
        expect(seconds).toBeLessThan(7);
      } finally {
        hall.pass = pass;
      }
      expect(least, uci).toBeGreaterThan(0);
      expect(cast.at(`${uci[2]}${rank}`)).toBe(king);
      expect(cast.at(`${uci[2] === 'g' ? 'f' : 'd'}${rank}`)).toBe(rook);
    }
  });

  it('en passant takes the pawn that stands beside, not on, the square', async () => {
    const { event } = await playMove(hall, '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6');
    expect(event.capturedSquare).toBe('d5');
    expect(hall.cast.at('d6')?.type).toBe('p');
    expect(hall.cast.at('d5')).toBeUndefined();
  });

  it('a pawn becomes whatever it is asked to, by marching or by taking', async () => {
    for (const [fen, uci] of [
      ['7k/3P4/8/8/8/8/8/4K3 w - - 0 1', 'd7d8q'],
      ['7k/3P4/8/8/8/8/8/4K3 w - - 0 1', 'd7d8n'],
      ['4k3/8/8/8/8/8/1p6/R3K3 b - - 0 1', 'b2a1r'],
      ['4k3/8/8/8/8/8/1p6/4K3 b - - 0 1', 'b2b1b'],
    ]) {
      await playMove(hall, fen, uci);
      const risen = hall.cast.at(uci.slice(2, 4))!;
      expect(risen.type).toBe(uci[4]);
      expect(risen.root.position.distanceTo(squareCentre(uci.slice(2, 4)))).toBeLessThan(0.01);
    }
  });

  it('a mated king falls and lies in pieces, but still counts as standing on his square', async () => {
    for (const [fen, uci] of [
      ['6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8'],
      ['3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8'],
      // Smothered: hemmed in on every side, he has no room to fall flat.
      ['6rk/6pp/7N/8/8/8/8/6K1 w - - 0 1', 'h6f7'],
    ]) {
      const { event } = await playMove(hall, fen, uci);
      expect(event.checkmate).toBe(true);
      const king = hall.cast.actors.find((a) => a.type === 'k' && !a.alive);
      expect(king, 'he has fallen').toBeDefined();
      // His rubble stays until the board is set up again.
      hall.pass(8);
      expect(hall.shatter.active).toBe(true);
      hall.setUp('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
      expect(hall.shatter.active).toBe(false);
      expect(hall.cast.living()).toHaveLength(2);
    }
  });

  it('after an ordinary capture the rubble crumbles away and the figure can be used again', async () => {
    await playMove(hall, '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4d5');
    hall.pass(8);
    expect(hall.shatter.active).toBe(false);
    const { cast } = hall;
    const count = cast.actors.length;
    const spare = cast.actors.find((a) => a.type === 'p' && a.side === 'b' && !a.alive)!;
    expect(spare.breaking).toBe(false);
    hall.setUp('4k3/3p4/8/8/8/8/8/4K3 w - - 0 1');
    expect(cast.actors.length).toBe(count);
  });
});
