import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession } from '../src/game/session.js';
import { goalProgress, traitsOf } from '../src/data/traits.js';
import { STEP } from '../src/core/constants.js';

describe('ability goals', () => {
  it('counts progress from a game line', () => {
    expect(goalProgress('sureHands', undefined)).toMatchObject({ have: 0, n: 2, done: false });
    expect(goalProgress('sureHands', { rec: 3 })).toMatchObject({ have: 2, done: true });
    expect(goalProgress('lockdown', { pd: 1, tackles: 0 }).done).toBe(true);
  });

  it('keeps stars\' traits off until they meet their goal, then turns them on', () => {
    const teams = generateLeagueRosters(defaultTeams(), 2027);
    const s = new GameSession({ teams: [teams[0], teams[1]], settings: { quarterMinutes: 4 }, humanTeam: null, seed: 3, fast: true });
    expect(s.stars.length).toBeGreaterThan(0);
    let early = null;
    const on = [];
    for (let i = 0; i < 200000 && !s.match.over; i++) {
      s.tick(STEP, null);
      for (const e of s.events.splice(0)) if (e.type === 'abilityOn') on.push(e);
      if (!early && s.sim && s.plays === 0) early = s.sim.players.filter((p) => p.traits.length).length;
    }
    expect(early).toBe(0);
    expect(on.length).toBeGreaterThan(0);
    for (const e of on) expect(s.goalFor(e.team, e.rid, e.trait).done).toBe(true);
  }, 180000);

  it('is off when the setting is off', () => {
    const teams = generateLeagueRosters(defaultTeams(), 2027);
    const s = new GameSession({ teams: [teams[0], teams[1]], settings: { quarterMinutes: 4, abilityGoals: false }, humanTeam: null, seed: 3, fast: true });
    for (let i = 0; i < 400 && !s.sim; i++) s.tick(STEP, null);
    const want = s.sim.players.filter((p) => traitsOf(s.teams[p.team].roster.find((q) => q.id === p.rid)).length).length;
    expect(s.sim.players.filter((p) => p.traits.length).length).toBe(want);
  }, 180000);
});
