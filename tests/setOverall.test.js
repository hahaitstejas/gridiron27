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

import { setTeamOverall, teamRatings } from '../src/data/positions.js';
describe('setTeamOverall', () => {
  it('moves every player by the same points until the team overall hits the target', () => {
    const teams = generateLeagueRosters(defaultTeams(), 7);
    const t = teams[3];
    const before = t.roster.map((p) => p.ovr);
    for (const target of [65, 80, 92]) {
      const got = setTeamOverall(t, target);
      expect(Math.abs(got - target)).toBeLessThanOrEqual(1);
      expect(teamRatings(t).ovr).toBe(got);
    }
    setTeamOverall(t, teamRatings(t).ovr); // a no-op target stays put
    // the best player is still among the best
    const iBest = before.indexOf(Math.max(...before));
    const now = t.roster.map((p) => p.ovr);
    expect(now[iBest]).toBeGreaterThanOrEqual(Math.max(...now) - 6);
  });
});
