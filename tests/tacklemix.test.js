// DB10: the tackle style mix stays football-like (seeded CPU games; tools/tacklemix.mjs is the full report).
import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

describe('tackle mix', () => {
  it('style shares and yards after contact stay in range', () => {
    const teams = generateLeagueRosters(defaultTeams(), 7);
    const log = [], ev = {};
    for (let g = 0; g < 3; g++) {
      const s = new GameSession({ teams: [teams[g * 3], teams[g * 3 + 7]], settings: { quarterMinutes: 6 }, humanTeam: null, seed: 900 + g, fast: true });
      let last = null;
      for (let t = 0; t < 3e6 && s.state !== 'over'; t++) {
        s.tick(1 / 60, null);
        for (const e of s.sim?.events || []) if (e.type === 'wrapPush' || e.slip) ev[e.slip ? 'slip' : e.type] = (ev[e.slip ? 'slip' : e.type] || 0) + 1;
        if (s.sim !== last) { if (last?.tackleLog) log.push(...last.tackleLog); last = s.sim; }
      }
      if (last?.tackleLog) log.push(...last.tackleLog);
    }
    const share = (k) => log.filter((e) => e.style === k).length / log.length;
    expect(log.length).toBeGreaterThan(150);
    expect(share('wrap')).toBeGreaterThan(0.35); expect(share('wrap')).toBeLessThan(0.7); // a hold is the normal tackle (sim/contact.js)
    expect(share('shoulder')).toBeGreaterThan(0.04); expect(share('shoulder')).toBeLessThan(0.3);
    for (const k of ['form', 'drag', 'dive', 'trip']) expect(share(k)).toBeGreaterThan(0.02);
    // Dec 22 contact physics: teammates push wrapped runners, one-arm grips slip, set hitters lift him.
    expect(ev.wrapPush || 0).toBeGreaterThan(0);
    expect(share('lift')).toBeGreaterThan(0.005);
    const yac = log.filter((e) => e.yac != null).map((e) => e.yac);
    const mean = yac.reduce((a, b) => a + b, 0) / yac.length;
    expect(mean).toBeGreaterThan(0.3); expect(mean).toBeLessThan(2.5);
  }, 600000);
});
