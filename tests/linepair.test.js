import { describe, it, expect } from 'vitest';
import { linePair, beaten } from '../src/render/linePair.js';

const man = () => ({ crouch: 0, lean: 0, head: 0, twist: 0, arms: [{ pitch: 0, out: 0, elbow: 0 }, { pitch: 0, out: 0, elbow: 0 }], legs: [{ out: 0 }, { out: 0 }] });
const pose = (mode, who, bal, moveVis) => {
  const eg = { b: { id: 1 }, d: { id: 2, moveVis }, mode, t: 1, bal, spin: 0 }, o = man();
  linePair(o, who === 'd' ? eg.d : eg.b, eg, { t: 1 }, 0, 1);
  return o;
};

describe('paired block pose', () => {
  it('stays finite and off its knees through every case', () => {
    for (const mode of ['pass', 'run']) for (const who of ['b', 'd']) for (const bal of [-20, 0, 20]) for (const kind of [null, 'bull', 'swim']) {
      const o = pose(mode, who, bal, kind && { kind, t: 0.7, side: 1 });
      expect(o.crouch).toBeGreaterThanOrEqual(-0.4);
      for (const v of [o.lean, o.head, ...o.stag, ...o.arms.flatMap((a) => [a.pitch, a.elbow, a.out])]) expect(Number.isFinite(v)).toBe(true);
    }
  });
  it('a losing pass blocker is bent back, and a bull rush bends him further', () => {
    const even = pose('pass', 'b', 0).lean, losing = pose('pass', 'b', 9).lean;
    expect(losing).toBeLessThan(even);
    expect(pose('pass', 'b', 9, { kind: 'bull', t: 0.6, side: 1 }).lean).toBeLessThan(losing);
  });
});

describe('beaten blocker', () => {
  it('reaches after the man who just shed him, and only then', () => {
    const b = { state: 'stumble', stumbleT: 0.25, anim: 'passset', team: 0, x: 0, z: 0, facing: 0 };
    const d = { team: 1, x: -1, z: 0.5, moveVis: { t: 1 } };
    const q = { ...man(), rootYaw: 0, rootPitch: 0 };
    beaten(q, b, { t: 1.2, players: [b, d] });
    expect(q.lean).toBeGreaterThan(0.3);
    expect(Math.abs(q.rootYaw)).toBeGreaterThan(0.5);
    const still = { ...man(), rootYaw: 0, rootPitch: 0 };
    beaten(still, { ...b, state: 'active' }, { t: 1.2, players: [b, d] });
    expect(still.lean).toBe(0);
  });
});
