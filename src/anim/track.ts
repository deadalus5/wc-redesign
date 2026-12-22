// Keyframed motion for things that do not bend. A track holds a value for every key and an
// ease that says how to arrive at it, so that weight can be put where it belongs: a slow haul
// into the wind-up, a blow that accelerates all the way into its key and stops there dead.

export type Vec = readonly [number, number, number];
export type Ease = (u: number) => number;

export const soft: Ease = (u) => u * u * u * (u * (u * 6 - 15) + 10);
export const linear: Ease = (u) => u;
/** Speeds up all the way into the key. */
export const into =
  (power = 2.4): Ease =>
  (u) =>
    Math.pow(u, power);
/** Leaves at speed and dies away. */
export const out =
  (power = 2.4): Ease =>
  (u) =>
    1 - Math.pow(1 - u, power);
/** Slow to start, quick through the middle, slow to stop: `bias` > 0.5 puts the quick part late. */
export const heave =
  (bias = 0.62, power = 2.6): Ease =>
  (u) => {
    if (u <= bias) return bias * Math.pow(u / bias, power);
    return 1 - (1 - bias) * Math.pow((1 - u) / (1 - bias), power);
  };
/** Goes a little past the key and comes back. */
export const past =
  (amount = 1.2): Ease =>
  (u) => {
    const c = amount + 1;
    return 1 + c * Math.pow(u - 1, 3) + amount * Math.pow(u - 1, 2);
  };
/** Stone dragged over stone: moves in jerks, sticking between them. */
export const grind =
  (jerks = 5, stick = 0.75): Ease =>
  (u) => {
    const s = u * jerks;
    const i = Math.floor(s);
    const f = s - i;
    const jerk = (i + f * f * (3 - 2 * f)) / jerks;
    return u + (Math.min(1, jerk) - u) * stick;
  };

export interface Key<T> {
  at: number;
  value: T;
  ease: Ease;
}

/** Find the pair of keys around `t` and how far between them it is (eased). */
export function between<T>(keys: readonly Key<T>[], t: number): { a: Key<T>; b: Key<T>; u: number } {
  const first = keys[0];
  if (t <= first.at) return { a: first, b: first, u: 0 };
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    if (t < b.at) {
      const a = keys[i - 1];
      return { a, b, u: b.ease((t - a.at) / (b.at - a.at)) };
    }
  }
  const last = keys[keys.length - 1];
  return { a: last, b: last, u: 0 };
}

/** A few numbers that change together. */
export class Track {
  readonly keys: Key<readonly number[]>[] = [];

  constructor(readonly rest: readonly number[]) {
    this.keys.push({ at: 0, value: rest, ease: linear });
  }

  /** Be at `value` at time `at` (just after its last key, if that is later), getting there by `ease` from the key before. */
  to(at: number, value: readonly number[], ease: Ease = soft): this {
    const last = this.keys[this.keys.length - 1];
    if (at < last.at) at = last.at + 0.02;
    if (at === last.at) this.keys.pop();
    this.keys.push({ at, value, ease });
    return this;
  }

  /** Stay as it is until `at`. */
  hold(at: number): this {
    return this.to(at, this.keys[this.keys.length - 1].value, linear);
  }

  /** From `at` on (or from its last key, if that is later) go to `value`, and be there `seconds` after `at`. */
  go(at: number, seconds: number, value: readonly number[], ease: Ease = soft): this {
    const from = Math.max(at, this.end);
    if (from > this.end) this.hold(from);
    return this.to(Math.max(from + 0.02, at + seconds), value, ease);
  }

  get end(): number {
    return this.keys[this.keys.length - 1].at;
  }

  get last(): readonly number[] {
    return this.keys[this.keys.length - 1].value;
  }

  sample(t: number, into: number[]): number[] {
    const { a, b, u } = between(this.keys, t);
    for (let i = 0; i < a.value.length; i++) into[i] = a.value[i] + (b.value[i] - a.value[i]) * u;
    return into;
  }
}

/**
 * A heavy thing let go while it leans: it falls back, knocks, tips the other way, less each
 * time. The value is the lean, starting from `amount` at time 0 and passing through 0 at every
 * knock.
 */
export class Rocking {
  /** When it knocks against the floor, seconds from the start, and how hard (0..1 of the first). */
  readonly knocks: { at: number; force: number }[] = [];
  readonly duration: number;

  constructor(
    readonly amount: number,
    /** Seconds to fall back from the first lean. */
    readonly period = 0.16,
    /** Share of the lean left after each knock. */
    readonly keep = 0.42,
    knocks = 4,
  ) {
    let t = period;
    let force = 1;
    for (let i = 0; i < knocks; i++) {
      this.knocks.push({ at: t, force });
      force *= keep;
      // Up and down again: twice a quarter swing, quicker as it gets smaller.
      t += 2 * period * Math.sqrt(force);
    }
    this.duration = t;
  }

  at(t: number): number {
    if (t <= 0) return this.amount;
    if (t >= this.duration) return 0;
    const first = this.knocks[0].at;
    if (t < first) return this.amount * (1 - (t / first) * (t / first));
    let sign = -1;
    for (let i = 0; i < this.knocks.length; i++) {
      const from = this.knocks[i].at;
      const to = i + 1 < this.knocks.length ? this.knocks[i + 1].at : this.duration;
      if (t < to) {
        const u = (t - from) / (to - from);
        return sign * this.amount * this.keep ** (i + 1) * 4 * u * (1 - u);
      }
      sign = -sign;
    }
    return 0;
  }
}
