// How statues get about. None of them has legs to walk on (and the horse only ever jumps), so
// each way of moving is one a heavy standing stone really could move: rocked along from edge
// to edge, dragged, slid, heaved, or thrown through the air.
import type { Score, Spot } from './score';
import { EDGE } from './tip';
import { out, Rocking, soft } from './track';

/** From where the piece has got to so far: how far to a place, and in which direction (0 ahead, positive to its left). */
export function journey(s: Score, to: Spot): { distance: number; bearing: number } {
  const da = to[0] - s.here[0];
  const dl = to[1] - s.here[1];
  return { distance: Math.hypot(da, dl), bearing: Math.atan2(dl, da) };
}

/** The spin nearest to `from` that faces the same way as `spin`. */
export function near(spin: number, from: number): number {
  const d = spin - from;
  return from + Math.atan2(Math.sin(d), Math.cos(d));
}

/**
 * Rocked along from one edge of the base to the other, as anyone moves a heavy statue: it
 * tips to the left, swings its right side forward about the edge it stands on, comes down,
 * tips to the right. The edge it stands on never slips. Returns when it arrives.
 */
export function march(s: Score, at: number, to: Spot, o: { swing?: number; lean?: number; beat?: number } = {}): number {
  const { distance, bearing } = journey(s, to);
  s.here = to;
  if (distance < 1e-4) return at;
  const { swing = 0.5, lean = 0.1, beat = 0.27 } = o;
  const r = s.actor.radius * EDGE;
  const count = Math.max(1, Math.round(distance / (2 * r * Math.sin(swing))));
  const turn = Math.asin(Math.min(0.98, distance / (2 * r * count)));
  // The turn of the base at every set-down: none, left, right, left ... none.
  const turns = [0];
  const times = [0];
  for (let i = 1; i <= count + 1; i++) {
    turns.push(i > count ? 0 : i % 2 ? turn : -turn);
    times.push(times[i - 1] + beat * (i === 1 || i > count ? 0.68 : 1));
  }
  // Where the middle of the base is at every set-down.
  const spots: [number, number][] = [[0, 0]];
  const place = (i: number, yaw: number): [number, number] => {
    const side = turns[i + 1] > turns[i] ? 1 : -1;
    return [spots[i][0] + side * r * (Math.sin(yaw) - Math.sin(turns[i])), spots[i][1] - side * r * (Math.cos(yaw) - Math.cos(turns[i]))];
  };
  for (let i = 0; i <= count; i++) spots.push(place(i, turns[i + 1]));
  const drift = spots[count + 1][1];
  const cb = Math.cos(bearing);
  const sb = Math.sin(bearing);
  const duration = times[count + 1];
  const state = { yaw: 0, tilt: 0 };
  const find = (t: number): number => {
    let i = 0;
    while (i < count && t >= times[i + 1]) i++;
    return i;
  };
  s.moves.push((t, g) => {
    const u = t - at;
    state.yaw = state.tilt = 0;
    if (u <= 0) return;
    let along = distance;
    let side = 0;
    if (u < duration) {
      const i = find(u);
      const k = (u - times[i]) / (times[i + 1] - times[i]);
      const yaw = turns[i] + (turns[i + 1] - turns[i]) * soft(k);
      [along, side] = place(i, yaw);
      side -= drift * (u / duration);
      state.yaw = yaw;
      const reach = i === 0 || i === count ? 0.7 : 1;
      state.tilt = lean * reach * Math.sin(Math.PI * k) * (turns[i + 1] > turns[i] ? 1 : -1);
      g.spin += yaw;
      g.tiltLeft += state.tilt;
    }
    g.ahead += along * cb - side * sb;
    g.left += along * sb + side * cb;
  });
  // The head stays where it is looking while the rest swings under it.
  s.sway.push((t, waist, neck) => {
    const u = t - at;
    if (u <= 0 || u >= duration) return;
    const i = find(u);
    const k = (u - times[i]) / (times[i + 1] - times[i]);
    const yaw = turns[i] + (turns[i + 1] - turns[i]) * soft(k);
    waist[0] -= yaw * 0.3;
    neck[0] -= yaw * 0.62;
    waist[2] -= lean * 0.4 * Math.sin(Math.PI * k) * (turns[i + 1] > turns[i] ? 1 : -1);
  });
  return at + duration;
}

export interface Slide {
  /** Top speed, metres per second. */
  speed: number;
  /** Seconds to reach it, and to stop from it. */
  up: number;
  down: number;
  /** How far it leans back as it sets off, and forward as it stops, radians. */
  lean?: number;
  /** Smooth changes of speed (something that glides) rather than sudden ones (something dragged). */
  smooth?: boolean;
  /** Metres out to the left of the straight line, half-way. */
  bulge?: number;
}

/** Slid over the board. Returns when it arrives. */
export function slide(s: Score, at: number, to: Spot, o: Slide): number {
  const { distance, bearing } = journey(s, to);
  s.here = to;
  if (distance < 1e-4) return at;
  let { speed, up, down } = o;
  if (distance < (speed * (up + down)) / 2) {
    // Too short to get up to speed.
    const top = Math.sqrt((2 * distance * speed) / (up + down));
    up *= top / speed;
    down *= top / speed;
    speed = top;
  }
  const duration = distance / speed + (up + down) / 2;
  // Distance covered `x` of the way through a change of speed that takes one second at top speed 1.
  const ramp = o.smooth ? (x: number) => x * x * x * (1 - 0.5 * x) : (x: number) => 0.5 * x * x;
  const lean = o.lean ?? 0;
  const bulge = o.bulge ?? 0;
  const cb = Math.cos(bearing);
  const sb = Math.sin(bearing);
  s.moves.push((t, g) => {
    const u = t - at;
    if (u <= 0) return;
    let along = distance;
    let side = 0;
    let tilt = 0;
    if (u < duration) {
      const left = duration - u;
      if (u < up) along = speed * up * ramp(u / up);
      else if (left < down) along = distance - speed * down * ramp(left / down);
      else along = speed * (u - up / 2);
      if (bulge) side = bulge * Math.sin((Math.PI * along) / distance) ** 1.3;
      if (lean) {
        if (u < up * 1.4) tilt -= lean * Math.sin((Math.PI * u) / (up * 1.4)) ** 2;
        if (left < down * 1.4) tilt += lean * Math.sin((Math.PI * left) / (down * 1.4)) ** 2;
      }
    }
    g.ahead += along * cb - side * sb;
    g.left += along * sb + side * cb;
    if (tilt) {
      const rel = bearing - g.spin;
      g.tiltFront += tilt * Math.cos(rel);
      g.tiltLeft += tilt * Math.sin(rel);
    }
  });
  return at + duration;
}

/**
 * Thrown off balance: it tips `amount` radians towards `way` (0 its front, positive to its
 * left), falls back, knocks, and rocks itself to rest. Returns when it is still.
 */
export function rock(s: Score, at: number, amount: number, way = 0, o: { knocks?: number; keep?: number; quick?: number } = {}): number {
  const { knocks = 3, keep = 0.42, quick = 0.07 } = o;
  // A tall narrow stone falls back slowly from the edge of its base.
  const { height, template } = s.actor;
  const r = template.radius * EDGE;
  const turning = (9.8 * r) / ((height * height) / 3 + r * r);
  const r0 = new Rocking(amount, Math.sqrt((2 * amount) / turning) * 0.82, keep, knocks);
  const rise = quick + amount * 0.45;
  const lift = out(2.2);
  s.still = Math.max(s.still, at + rise + r0.duration);
  s.moves.push((t, g) => {
    const u = t - at;
    if (u <= 0 || u >= rise + r0.duration) return;
    const a = u < rise ? amount * lift(u / rise) : r0.at(u - rise);
    g.tiltFront += a * Math.cos(way);
    g.tiltLeft += a * Math.sin(way);
  });
  return at + rise + r0.duration;
}

/** Up, over and down again, highest in the middle; most of the way is covered up there. Returns when it lands. */
export function leap(s: Score, at: number, to: Spot, apex: number, over = 0.88): number {
  const { distance, bearing } = journey(s, to);
  s.here = to;
  const duration = 2 * Math.sqrt((2 * apex) / 12.5);
  const cb = Math.cos(bearing);
  const sb = Math.sin(bearing);
  s.moves.push((t, g) => {
    const u = (t - at) / duration;
    if (u <= 0) return;
    const k = Math.min(1, u);
    const along = distance * (k - (over * Math.sin(2 * Math.PI * k)) / (2 * Math.PI));
    g.ahead += along * cb;
    g.left += along * sb;
    if (u < 1) g.up += 4 * apex * k * (1 - k);
  });
  return at + duration;
}
