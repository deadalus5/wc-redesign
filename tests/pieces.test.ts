import { existsSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SQUARE } from '../src/game/squares';
import { KIND, PIECE_FILE, PIECE_TYPES, undelta16, undelta8, undeltaIndex } from '../src/pieces/kit';
import { template } from './support/hall';

const file = (path: string): URL => new URL(`../public/assets/${path}`, import.meta.url);

describe('unpacking', () => {
  it('undoes the differences the packer took', () => {
    // Two columns of three 16-bit numbers: low bytes of both columns, then high bytes.
    const want = [5, 65535, 300, 2, 299, 40000];
    const low: number[] = [];
    const high: number[] = [];
    for (let c = 0; c < 2; c++) {
      let last = 0;
      for (let i = 0; i < 3; i++) {
        const d = (want[i * 2 + c] - last) & 0xffff;
        last = want[i * 2 + c];
        low.push(d & 255);
        high.push(d >> 8);
      }
    }
    expect([...undelta16(Uint8Array.from([...low, ...high]), 3, 2)]).toEqual(want);
    expect([...undelta8(Uint8Array.from([250, 10, 0]), 3, 1)]).toEqual([250, 4, 4]);
  });

  it('undoes signed differences between triangle indices', () => {
    const want = [0, 70000, 1, 2, 65536, 3];
    const planes: number[][] = [[], [], []];
    let last = 0;
    for (const v of want) {
      const d = v - last;
      last = v;
      const z = d < 0 ? -2 * d - 1 : 2 * d;
      planes.forEach((p, i) => p.push((z >> (8 * i)) & 255));
    }
    expect([...undeltaIndex(Uint8Array.from(planes.flat()), want.length)]).toEqual(want);
  });
});

describe('the six designs', () => {
  it('rank by height, as a chess set does, and fit their squares', () => {
    const heights = (['p', 'r', 'n', 'b', 'q', 'k'] as const).map((t) => template(t).height);
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeGreaterThan(heights[i - 1] * 1.05);
    for (const t of PIECE_TYPES) expect(template(t).radius * 2, t).toBeLessThan(SQUARE * 0.8);
  });

  for (const type of PIECE_TYPES) {
    describe(PIECE_FILE[type], () => {
      const t = template(type);

      it('has parts that hang together', () => {
        expect(t.parts[0].parent).toBe(-1);
        t.parts.forEach((p, i) => {
          if (i) expect(p.parent).toBeGreaterThanOrEqual(0);
          expect(p.parent).toBeLessThan(i);
          expect(p.axis.length()).toBeCloseTo(1, 5);
        });
        expect(new Set(t.parts.map((p) => p.name)).size).toBe(t.parts.length);
      });

      it('looks out of its own face', () => {
        // (The shader lights this eye and its mirror image.)
        expect(t.eye.x).toBeGreaterThan(0.03);
        expect(Math.abs(t.eye.y - t.marks.eyes.y)).toBeLessThan(0.03);
        expect(t.eye.z).toBeGreaterThan(0.1);
        expect(t.eye.w).toBeGreaterThan(0.003);
        expect(t.eye.w).toBeLessThan(0.06);
      });

      it('has sound triangles in every level of detail', () => {
        const total = t.whole.getAttribute('position').count;
        const index = t.whole.index!.array;
        const group = t.whole.getAttribute('aGroup');
        const { full, mid, far } = t.levels;
        expect(far[0] + far[1]).toBe(index.length);
        expect(full[1]).toBeGreaterThan(mid[1] * 2);
        expect(mid[1]).toBeGreaterThan(far[1] * 2);
        for (const [start, count] of [full, mid, far]) expect((start + count) % 3).toBe(0);
        let worst = 0;
        let mixed = 0;
        for (let i = 0; i < index.length; i += 3) {
          worst = Math.max(worst, index[i], index[i + 1], index[i + 2]);
          // A triangle that belonged to two stones would stretch when they part.
          if (group.getX(index[i]) !== group.getX(index[i + 1]) || group.getX(index[i]) !== group.getX(index[i + 2])) mixed++;
        }
        expect(worst).toBeLessThan(total);
        expect(mixed).toBe(0);
        for (let i = 0; i < total; i++) if (group.getX(i) >= t.parts.length) throw new Error(`vertex ${i} belongs to no part`);
        expect(group.getY(0)).toBe(KIND.textured);
        expect(group.getY(total - 1)).toBe(KIND.far);
      });

      it('stands on the board, upright, inside its own bounds', () => {
        const box = new THREE.Box3().setFromBufferAttribute(t.whole.getAttribute('position') as THREE.BufferAttribute);
        expect(Math.abs(box.min.y)).toBeLessThan(0.004);
        expect(box.max.y).toBeCloseTo(t.height, 1);
        expect(t.whole.boundingBox!.clone().expandByScalar(0.001).containsBox(box)).toBe(true);
      });

      it('breaks into closed lumps that make up the whole of it', () => {
        const { chunks, broken } = t;
        expect(chunks.length).toBeGreaterThan(40);
        const covered = new Set(chunks.map((c) => c.part));
        expect(covered.size, 'every part has stone in it').toBe(t.parts.length);
        for (const c of chunks) {
          expect(c.volume).toBeGreaterThan(0);
          expect(c.hull.length).toBeGreaterThanOrEqual(12);
          for (const n of c.near) expect(chunks[n].near, `${c.id} and ${n}`).toContain(c.id);
        }
        // The volume under the triangles of each lump, by the divergence theorem.
        const p = broken.getAttribute('position');
        const owner = broken.getAttribute('aGroup');
        const index = broken.index!.array;
        const volume = new Float64Array(chunks.length);
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        for (let i = 0; i < index.length; i += 3) {
          a.fromBufferAttribute(p, index[i]);
          b.fromBufferAttribute(p, index[i + 1]);
          c.fromBufferAttribute(p, index[i + 2]);
          volume[owner.getX(index[i])] += a.dot(b.cross(c)) / 6;
        }
        const sum = volume.reduce((s, v) => s + v, 0);
        const said = chunks.reduce((s, x) => s + x.volume, 0);
        expect(Math.abs(sum / said - 1)).toBeLessThan(0.02);
        chunks.forEach((x, i) => expect(volume[i] / x.volume, `lump ${i}`).toBeGreaterThan(0.6));
      });

      it('has all its textures, full size and half size, within the size budget', () => {
        for (const kind of ['normal', 'shade', 'mask']) for (const at of ['pieces', 'lite/pieces']) expect(existsSync(file(`${at}/${PIECE_FILE[type]}_${kind}.webp`))).toBe(true);
        expect(statSync(file(`pieces/${PIECE_FILE[type]}.wcr`)).size).toBeLessThan(2.2e6);
      });
    });
  }
});
