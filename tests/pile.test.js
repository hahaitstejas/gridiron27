import { describe, it, expect } from 'vitest';
import { pileOnBall } from '../src/sim/tackling.js';

describe('pile on a loose ball', () => {
  it('both sides dive on; the person, the blocked and the far stay put', () => {
    const man = (id, team, x, extra) => ({ id, team, x, z: 0, vx: 0, vz: 0, state: 'active', ...extra });
    const c = man(0, 0, 0), mate = man(1, 0, 1), foe = man(2, 1, -2), far = man(3, 1, 6), mine = man(4, 1, 1), held = man(5, 1, 1, { engagement: {} });
    pileOnBall({ players: [c, mate, foe, far, mine, held], isHumanControlled: (p) => p === mine }, c);
    expect([c, mate, foe, far, mine, held].map((p) => p.state)).toEqual(['active', 'down', 'down', 'active', 'active', 'active']);
    expect(foe.vx).toBeGreaterThan(0); // toward the ball
  });
});
