import { describe, it, expect } from 'vitest';
import { separate } from '../src/render/presentation.js';

describe('walkers between plays', () => {
  it('keep off the whole length of a man lying after a dive or a smother', () => {
    for (const anim of ['tackle_dive', 'smother']) {
      const ds = [{ id: 0, anim, x: 0, z: 0 }, { id: 1, anim: 'walk', x: 0.8, z: 0.2, vx: 0, vz: 0 }]; // by his head, clear of his spot
      for (let k = 0; k < 30; k++) separate(ds, null, [{ lie: [0, 0], along: [1, 0] }]);
      expect(Math.abs(ds[1].z)).toBeGreaterThan(0.5);
    }
  });

  it('right after the whistle only upright men move, and only off bodies', () => {
    const ds = [{ id: 0, anim: 'down', x: 0, z: 0 }, { id: 1, anim: 'idle', x: 0.8, z: 0.2 }, { id: 2, anim: 'idle', x: 5, z: 0 }, { id: 3, anim: 'idle', x: 5.2, z: 0 }];
    for (let k = 0; k < 30; k++) separate(ds, null, [{ lie: [0.3, 0], along: [1, 0] }], true);
    expect(ds[0].x).toBe(0);
    expect(Math.abs(ds[1].z)).toBeGreaterThan(0.5);
    expect(ds[3].x - ds[2].x).toBeCloseTo(0.2); // two standing men are left as they are
  });
});
