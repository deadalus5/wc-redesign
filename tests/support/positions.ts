// Positions in which one kind of piece can take another: for the tests and scripts/rehearse.mjs
// (which Node runs as it stands, so only types that can be stripped).
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

/** From and to, for each design: near and far, straight and slanting, and with its back to the victim. */
export const WAYS: Record<PieceSymbol, string[]> = {
  k: ['e4d5', 'e4e5', 'e4f3'],
  q: ['d1d4', 'd1h5', 'e5e4'],
  b: ['c1g5', 'e4d5', 'g5e3'],
  n: ['e4f6', 'e4c3', 'e4g5'],
  r: ['e4h4', 'e4e5', 'e6e3'],
  p: ['e4d5', 'e4f5'],
};
const CORNERS = ['a1', 'h8', 'a8', 'h1', 'a5', 'h2', 'a3', 'b8', 'g1', 'c8', 'h6', 'b2'] as Square[];
const flip = (sq: string): string => sq[0] + (9 - Number(sq[1]));

/** A legal capture that does not end the game, with a few pawns standing about if they fit. */
export function position(attacker: PieceSymbol, victim: PieceSymbol, way: string, me: Color = 'w', company = true): { fen: string; uci: string } | null {
  const [from, to] = [way.slice(0, 2), way.slice(2)].map((s) => (me === 'b' ? flip(s) : s)) as [Square, Square];
  const you: Color = me === 'b' ? 'w' : 'b';
  for (const mine of attacker === 'k' ? [from] : CORNERS) {
    for (const theirs of CORNERS) {
      if (new Set([mine, theirs, from, to]).size !== (attacker === 'k' ? 3 : 4)) continue;
      const c = new Chess();
      c.clear();
      c.put({ type: 'k', color: me }, mine);
      c.put({ type: 'k', color: you }, theirs);
      if (attacker !== 'k') c.put({ type: attacker, color: me }, from);
      c.put({ type: victim, color: you }, to);
      // Some company, to be shaken by it.
      if (company) {
        for (const sq of ['c6', 'f2', 'd7', 'b4'] as Square[]) {
          const near = Math.abs(sq.charCodeAt(0) - to.charCodeAt(0)) + Math.abs(Number(sq[1]) - Number(to[1])) <= 1;
          if (!c.get(sq) && !near) c.put({ type: 'p', color: Number(sq[1]) > 4 ? 'b' : 'w' }, sq);
        }
      }
      const fen = c.fen().replace(/ [wb] .*/, ` ${me} - - 0 1`);
      try {
        const t = new Chess(fen);
        t.move({ from, to });
        if (!t.isCheckmate()) return { fen, uci: from + to };
      } catch {
        // Not a legal move from there: try other corners.
      }
    }
  }
  return company ? position(attacker, victim, way, me, false) : null;
}
