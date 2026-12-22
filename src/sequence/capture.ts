import type { MoveEvent } from '../chess/game';
import type { PieceType } from '../pieces/kit';
import { crook, whirl } from './attacks/bishop';
import { behead, cleave } from './attacks/king';
import { descend, trample } from './attacks/knight';
import { bash, uppercut } from './attacks/pawn';
import { crush, throat } from './attacks/queen';
import { ram, topple } from './attacks/rook';
import { Fight, type Contact } from './fight';
import { homeSpin, type Plan, type Stage } from './moves';
import { turnTo } from './walks';

/** One way of taking a piece: writes the whole fight and returns when the victor stands on its square, armed as it was. */
export type Attack = (f: Fight) => number;

interface Choice {
  name: string;
  attack: Attack;
  /** Victims it does not suit. */
  not?: PieceType[];
}

const ATTACKS: Record<PieceType, Choice[]> = {
  k: [
    { name: 'cleave', attack: cleave },
    { name: 'behead', attack: behead },
  ],
  q: [
    // (A tower has no throat.)
    { name: 'throat', attack: throat, not: ['r'] },
    { name: 'crush', attack: crush },
  ],
  b: [
    { name: 'crook', attack: crook },
    { name: 'whirl', attack: whirl },
  ],
  n: [
    { name: 'trample', attack: trample },
    { name: 'descend', attack: descend },
  ],
  r: [
    { name: 'ram', attack: ram },
    { name: 'topple', attack: topple },
  ],
  p: [
    { name: 'bash', attack: bash },
    { name: 'uppercut', attack: uppercut },
  ],
};

/** For tests and look-dev: make every capture use one of the attacker's attacks. */
export const captureTuning = { variant: null as number | null };
/** What the capture planned last chose, and what its blows touched. */
export const lastCapture: { attack: string; choices: string[]; contacts: Contact[] } = { attack: '', choices: [], contacts: [] };

/** The same move always plays the same way, for both players of an online game too. */
function pick(event: MoveEvent, n: number): number {
  let h = 2166136261;
  for (const c of `${event.fenBefore}${event.san}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  return (Math.imul(h, 2246822519) >>> 8) % n;
}

export function planCapture(stage: Stage, event: MoveEvent): Plan {
  const f = new Fight(stage, event);
  const choices = ATTACKS[f.by].filter((c) => !c.not?.includes(f.on));
  const choice = choices[captureTuning.variant === null ? pick(event, choices.length) : captureTuning.variant % choices.length];
  lastCapture.attack = choice.name;
  lastCapture.choices = choices.map((c) => c.name);
  lastCapture.contacts = f.contacts;
  const armed = choice.attack(f);
  // Home it turns, and is stone again.
  const spin = homeSpin(f.attacker, event.to, f.a.bearing);
  const end = Math.max(armed, f.a.still, turnTo(f.a, armed - 0.7, spin, 3));
  f.scene.at(end, () => stage.cast.relocate(f.attacker, event.to));
  return { scene: f.scene, mover: f.a, end };
}
