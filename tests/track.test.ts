import { describe, expect, it } from 'vitest';
import { grind, heave, into, linear, out, past, Rocking, soft, Track, type Ease } from '../src/anim/track';

describe('eases', () => {
  const eases: [string, Ease][] = [
    ['soft', soft],
    ['linear', linear],
    ['into', into()],
    ['out', out()],
    ['heave', heave()],
    ['heave late', heave(0.9, 3)],
    ['past', past()],
    ['grind', grind()],
  ];

  it('start where they are and end on the key', () => {
    for (const [name, e] of eases) {
      expect(e(0), name).toBeCloseTo(0, 9);
      expect(e(1), name).toBeCloseTo(1, 9);
    }
  });

  it('never turn back, except the one that is meant to', () => {
    for (const [name, e] of eases) {
      let most = 0;
      let back = 0;
      for (let i = 1; i <= 400; i++) {
        const v = e(i / 400);
        back = Math.max(back, most - v);
        most = Math.max(most, v);
      }
      if (name === 'past') expect(most).toBeGreaterThan(1.02);
      else expect(back, name).toBeLessThan(1e-9);
    }
  });

  it('a blow is fastest as it lands', () => {
    const e = into(2.4);
    const speed = (u: number): number => (e(u) - e(u - 0.01)) / 0.01;
    expect(speed(1)).toBeGreaterThan(speed(0.8));
    expect(speed(0.8)).toBeGreaterThan(speed(0.3));
  });

  it('stone dragged over stone sticks and jumps', () => {
    const e = grind(5, 0.75);
    const steps = Array.from({ length: 100 }, (_, i) => e((i + 1) / 100) - e(i / 100));
    expect(Math.max(...steps)).toBeGreaterThan(3 * Math.min(...steps));
  });
});

describe('Track', () => {
  const at = (t: Track, time: number): number => t.sample(time, [0])[0];

  it('stays at rest before its first key and at its last after the end', () => {
    const t = new Track([0.5]).to(1, [2], linear);
    expect(at(t, -3)).toBe(0.5);
    expect(at(t, 0.5)).toBeCloseTo(1.25);
    expect(at(t, 9)).toBe(2);
    expect(t.end).toBe(1);
  });

  it('go() waits until its moment, then takes its time', () => {
    const t = new Track([0]).go(2, 0.5, [1], linear);
    expect(at(t, 1.99)).toBe(0);
    expect(at(t, 2.25)).toBeCloseTo(0.5);
    expect(at(t, 2.5)).toBe(1);
  });

  it('a key asked for too early follows the last one instead of cutting in', () => {
    const t = new Track([0]).to(1, [1]).to(0.4, [2]);
    expect(t.keys.map((k) => k.at)).toEqual([0, 1, 1.02]);
    t.go(0.2, 0.3, [3]);
    expect(t.keys.every((k, i) => i === 0 || k.at > t.keys[i - 1].at)).toBe(true);
    expect(t.last).toEqual([3]);
  });

  it('a second key at the same moment replaces the first', () => {
    const t = new Track([0]).to(1, [1]).to(1, [5]);
    expect(t.keys).toHaveLength(2);
    expect(at(t, 1)).toBe(5);
  });
});

describe('Rocking', () => {
  const r = new Rocking(0.1, 0.16, 0.42, 4);

  it('starts at the full lean, passes level at each knock and ends still', () => {
    expect(r.at(0)).toBe(0.1);
    for (const k of r.knocks) expect(r.at(k.at)).toBeCloseTo(0, 6);
    expect(r.at(r.duration)).toBe(0);
    expect(r.at(r.duration + 1)).toBe(0);
  });

  it('tips the other way after each knock, less every time', () => {
    const peaks = r.knocks.map((k, i) => {
      const to = i + 1 < r.knocks.length ? r.knocks[i + 1].at : r.duration;
      return r.at((k.at + to) / 2);
    });
    for (let i = 0; i < peaks.length; i++) {
      expect(Math.sign(peaks[i])).toBe(i % 2 ? 1 : -1);
      if (i) expect(Math.abs(peaks[i])).toBeLessThan(Math.abs(peaks[i - 1]) * 0.5);
    }
    expect(r.knocks.map((k) => k.force)).toEqual([...r.knocks.map((k) => k.force)].sort((a, b) => b - a));
  });
});
