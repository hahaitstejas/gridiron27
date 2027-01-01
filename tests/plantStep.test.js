import { describe, it, expect } from 'vitest';
import { Gait } from '../src/render/gait.js';

const pose = () => ({ crouch: 0, rootY: 0, lean: 0, rootRoll: 0, rootPitch: 0, twist: 0, head: 0, legs: [{ hip: 0, knee: 0 }, { hip: 0, knee: 0 }], arms: [{}, {}] });

describe('plant step', () => {
  // A man running +x at 7 yd/s for a second, then heading swings to +z (or not); returns which feet planted.
  function run(turn) {
    const g = new Gait(), p = { vx: 7, vz: 0, anim: 'run', state: 'active', stride: 0, speed: 7 }, planted = new Set();
    let x = 0, z = 0, dip = 0;
    for (let t = 0; t < 1.6; t += 1 / 60) {
      const h = turn * Math.max(0, Math.min(1, (t - 1) / 0.2));
      p.vx = 7 * Math.cos(h); p.vz = 7 * Math.sin(h); x += p.vx / 60; z += p.vz / 60;
      g.apply(p, 0, pose(), x, z, h, 1, 1, 1 / 60, null);
      const s = g.state(0);
      if (s.plant) planted.add(s.plant.s);
      dip = Math.max(dip, s.dip);
    }
    return { planted: [...planted], dip };
  }

  it('plants the outside foot on a hard cut, and nothing on a straight run', () => {
    expect(run(0).planted).toEqual([]);
    const right = run(1.2); // toward +z = his right: the left foot (1) takes it
    expect(right.planted[0]).toBe(1);
    expect(right.dip).toBeGreaterThan(0.5);
    expect(run(-1.2).planted[0]).toBe(0);
  });
});
