import { describe, it, expect } from 'vitest';
import { inOrder } from '../src/ai/offense.js';
import { hold } from '../tools/pockettime.mjs';
import { listDefPlays } from '../src/data/playbook.js';
import { pressureOf } from '../src/data/pressure.js';

describe('time in the pocket', () => {
  it('linemen take their men in order, never crossed, and nobody who fits is left out', () => {
    const cost = (b, d) => Math.abs(b - d), line = [-2.6, -1.3, 0, 1.3, 2.6];
    expect(inOrder(line, [-6.5, -2.6, 2.6, 6.5], cost)).toEqual([[-2.6, -6.5], [-1.3, -2.6], [1.3, 2.6], [2.6, 6.5]]);
    expect(inOrder(line, [], cost)).toEqual([]);
  });
  it('a 4-man rush needs two seconds on every difficulty, and gets there sooner on the hard ones (it was there early a third of the time)', () => {
    const plays = listDefPlays().filter((p) => pressureOf(p).rushers === 4);
    const run = (diff) => { const t = []; let early = 0; for (let k = 0; k < 120; k++) { const h = hold(diff, plays[(k * 37) % plays.length], 900 + k); if (h.there < 2 && h.there !== null) early++; t.push(h.there ?? 9); } return { early, med: t.sort((a, b) => a - b)[60] }; };
    const easy = run('rookie'), hard = run('legend');
    expect(easy.early).toBeLessThan(12); expect(hard.early).toBeLessThan(18);
    expect(hard.med).toBeGreaterThan(2.3); expect(easy.med).toBeGreaterThan(hard.med + 0.4);
  }, 60000);
});
