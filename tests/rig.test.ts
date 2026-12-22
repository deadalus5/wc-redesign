import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HEIGHTS, frontAt } from '../src/sequence/figures';
import { PIECE_TYPES } from '../src/pieces/kit';
import { Rig } from '../src/pieces/rig';
import { template } from './support/hall';

const armed = ['p', 'b', 'q', 'k'] as const;
const off = (m: THREE.Matrix4): number => Math.max(...m.elements.map((e, i) => Math.abs(e - (i % 5 === 0 ? 1 : 0))));

describe('Rig', () => {
  it('leaves every stone where it was carved until told otherwise', () => {
    for (const type of PIECE_TYPES) {
      const rig = new Rig(template(type));
      for (let i = 0; i < rig.matrix.length; i++) expect(off(rig.of(i))).toBeLessThan(1e-12);
    }
  });

  it('turns a part on its own joint and takes along what hangs from it', () => {
    const t = template('k');
    const rig = new Rig(t);
    const torso = rig.part('torso');
    const { pivot } = t.parts[torso];
    rig.turn[torso].setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
    expect(rig.carry(torso, pivot, new THREE.Vector3()).distanceTo(pivot)).toBeLessThan(1e-9);
    // The crown goes round with it; the skirts do not.
    const tip = pivot.clone().add(new THREE.Vector3(0.3, 1, 0));
    const want = tip.clone().sub(pivot).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.7).add(pivot);
    expect(rig.carry(rig.part('head'), tip, new THREE.Vector3()).distanceTo(want)).toBeLessThan(1e-6);
    expect(off(rig.of(0))).toBeLessThan(1e-12);
  });

  it('brings a hand exactly where it is wanted, without stretching the arm', () => {
    for (const type of armed) {
      const t = template(type);
      const rig = new Rig(t);
      for (const h of ['l', 'r'] as const) {
        if (!rig.has(`${h}Hand`)) continue;
        const wrist = t.marks[`${h}Wrist`];
        const shoulder = t.marks[`${h}Shoulder`];
        const elbow = t.marks[`${h}Elbow`];
        const arm = wrist.distanceTo(elbow) + elbow.distanceTo(shoulder);
        for (const [x, y, z] of [[0.3, 0.2, 0.9], [0.8, -0.5, 0.3], [0.1, 0.95, 0.3], [-0.2, -0.3, 0.9]]) {
          rig.reset();
          const goal = shoulder.clone().addScaledVector(new THREE.Vector3(h === 'l' ? x : -x, y, z).normalize(), arm * 0.8);
          const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, -0.8, 0.2));
          const m = new THREE.Matrix4().makeRotationFromQuaternion(turn);
          m.setPosition(goal.clone().sub(wrist.clone().applyQuaternion(turn)));
          rig.reach(h, m, new THREE.Vector3(h === 'l' ? 0.6 : -0.6, -0.7, -0.3));
          expect(rig.strain[h]).toBe(0);
          // The hand is on the goal, and the three stones of the arm still meet at its joints.
          expect(rig.mark(`${h}Wrist`, `${h}Hand`, new THREE.Vector3()).distanceTo(goal)).toBeLessThan(1e-5);
          expect(rig.mark(`${h}Wrist`, `${h}Fore`, new THREE.Vector3()).distanceTo(goal)).toBeLessThan(1e-5);
          expect(rig.mark(`${h}Shoulder`, `${h}Upper`, new THREE.Vector3()).distanceTo(shoulder)).toBeLessThan(1e-5);
          expect(rig.mark(`${h}Elbow`, `${h}Upper`, new THREE.Vector3()).distanceTo(rig.mark(`${h}Elbow`, `${h}Fore`, new THREE.Vector3()))).toBeLessThan(1e-5);
        }
      }
    }
  });

  it('says how far short an arm falls, and keeps the hand on the end of it', () => {
    const t = template('q');
    const rig = new Rig(t);
    const goal = new THREE.Matrix4().makeTranslation(0, 0, 3);
    rig.reach('l', goal, new THREE.Vector3(0.6, -0.7, -0.3));
    const wrist = rig.mark('lWrist', 'lHand', new THREE.Vector3());
    expect(rig.strain.l).toBeGreaterThan(1);
    expect(wrist.distanceTo(rig.mark('lWrist', 'lFore', new THREE.Vector3()))).toBeLessThan(1e-5);
    expect(wrist.distanceTo(t.marks.lWrist.clone().add(new THREE.Vector3(0, 0, 3)))).toBeCloseTo(rig.strain.l, 2);
  });

  it('closes both fists inwards', () => {
    const t = template('k');
    const rig = new Rig(t);
    const tips = (['l', 'r'] as const).map((h) => {
      const far = rig.part(`${h}Far`);
      const palm = t.marks[`${h}PalmOut`];
      const from = t.parts[far].pivot.clone().addScaledVector(t.marks[`${h}Fingers`], 0.05);
      rig.reset().curl(h, 0.6, 0.6);
      return rig.carry(far, from, new THREE.Vector3()).sub(from).dot(palm);
    });
    for (const d of tips) expect(d).toBeGreaterThan(0.01);
    expect(tips[0]).toBeCloseTo(tips[1], 2);
  });
});

describe('where blows are aimed', () => {
  it('is on the figure', () => {
    for (const type of PIECE_TYPES) {
      const t = template(type);
      const h = HEIGHTS[type];
      expect(h.crown).toBeLessThan(t.height);
      expect([h.skirt, h.waist, h.chest, h.neck, h.head, h.crown]).toEqual([h.skirt, h.waist, h.chest, h.neck, h.head, h.crown].sort((a, b) => a - b));
      for (const y of Object.values(h)) {
        expect(frontAt(t, y), `${type} at ${y}`).toBeGreaterThan(0.03);
        expect(frontAt(t, y), `${type} at ${y}`).toBeLessThan(0.75);
      }
    }
  });
});
