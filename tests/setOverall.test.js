import { describe, it, expect } from 'vitest';
import { overall, setOverall } from '../src/data/positions.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

describe('setOverall', () => {
  it('scales every rating by one factor until the overall hits the target', () => {
    const teams = generateLeagueRosters(defaultTeams(), 7);
    for (const p of teams[0].roster.slice(0, 25)) {
      for (const target of [45, p.ovr, 70, 88, 95]) {
        const q = JSON.parse(JSON.stringify(p));
        setOverall(q, target);
        expect(Math.abs(overall(q) - target)).toBeLessThanOrEqual(1);
        // same shape: the strongest rating stays the strongest (ties aside)
        const keys = Object.keys(p.ratings);
        const top = keys.reduce((a, k) => (p.ratings[k] > p.ratings[a] ? k : a), keys[0]);
        expect(q.ratings[top]).toBeGreaterThanOrEqual(Math.max(...keys.map((k) => q.ratings[k])) - 1);
        for (const k of keys) { expect(q.ratings[k]).toBeGreaterThanOrEqual(0); expect(q.ratings[k]).toBeLessThanOrEqual(99); }
      }
    }
  });
});
