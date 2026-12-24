import { describe, it, expect } from 'vitest';
import { Presentation } from '../src/render/presentation.js';

describe('between plays', () => {
  it('each man lines up from his own place when the next play lists him elsewhere; a new man takes the place of the one who left', () => {
    const pr = new Presentation(), man = (rid, x, team = 0) => ({ rid, team, x, z: 0, facing: 0 });
    pr.spots = new Map([[1, 0], [2, 10], [3, 20]].map(([rid, x], k) => [`0:${k}`, { rid, x, z: 0, f: 0 }]));
    pr.disp = [1, 2, 3].map((id, k) => man(id, k * 10));
    const sim = { players: [man(3, 21), man(9, 9), man(1, 1)] };
    pr.ownSpots(sim);
    expect([0, 1, 2].map((k) => pr.spots.get(`0:${k}`).x)).toEqual([20, 10, 0]);
    expect(pr.disp.map((d) => [d.rid, d.x])).toEqual([[3, 20], [9, 10], [1, 0]]);
  });
});
