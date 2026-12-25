// The owner (Dec 25): the starting back doesn't play special teams.
import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

describe('special teams', () => {
  it('no starting back on a kick or return unit, and no starter returning kicks', () => {
    const teams = generateLeagueRosters(defaultTeams(), 7);
    for (const t of teams) for (const id of [t.depth.KR[0], t.depth.PR[0]]) expect([t.depth.HB[0], t.depth.WR[0], t.depth.CB[0]]).not.toContain(id);
    const s = new GameSession({ teams: [teams[2], teams[11]], settings: { quarterMinutes: 3 }, humanTeam: null, seed: 9, fast: true });
    let kicks = 0, last = null;
    for (let t = 0; t < 2e6 && s.state !== 'over'; t++) {
      s.tick(1 / 60, null);
      const sim = s.sim;
      if (!sim || sim === last || !['kickoff', 'punt', 'fg'].includes(sim.offPlay.type) || sim.offPlay.fake) continue;
      last = sim; kicks++;
      for (const p of sim.players) expect([sim.offPlay.id, p.slot, p.rid === s.match.teams[p.team].depth.HB[0]]).toEqual([sim.offPlay.id, p.slot, false]);
    }
    expect(kicks).toBeGreaterThan(5);
  }, 600000);
});
