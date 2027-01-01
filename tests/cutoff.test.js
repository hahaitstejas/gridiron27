import { describe, it, expect } from 'vitest';
import { hold } from '../tools/pockettime.mjs';
import { listDefPlays } from '../src/data/playbook.js';
import { pressureOf } from '../src/data/pressure.js';

// Linemen aim at the rusher's path to the passer, not his chest: a five-man rush seldom gets a free man home early.
describe('pass blockers cut the rusher off', () => {
  it('five rushers: a defender reaches a standing passer before 2 s on under 15% of snaps', () => {
    const five = listDefPlays().filter((p) => pressureOf(p).rushers === 5);
    let early = 0;
    const n = 120;
    for (let k = 0; k < n; k++) { const h = hold('pro', five[(k * 37) % five.length], 500 + k); if (h.there !== null && h.there < 2) early++; }
    expect(early / n).toBeLessThan(0.15);
  }, 60000);
});
