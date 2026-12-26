import { describe, it, test, expect } from 'vitest';
import { ownerState, goalProgress, judgeSeason, jobOffers, takeJob, HOT_SEAT } from '../src/franchise/owner.js';
import { createFranchise, currentGames, simGame, advance } from '../src/franchise/franchise.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

describe('owner goals', () => {
  it('sets three goals, judges the season once it is over and keeps the meter in range', () => {
    const teams = generateLeagueRosters(defaultTeams(), 7);
    const f = createFranchise(teams, { userTeam: 0, seed: 3 });
    expect(ownerState(f, teams).goals).toHaveLength(3);
    for (let i = 0; i < 40 && f.phase !== 'offseason'; i++) { for (const g of currentGames(f)) if (!g.score) simGame(f, teams, g); advance(f, teams); }
    expect(f.phase).toBe('offseason');
    expect(goalProgress(f, teams)).toHaveLength(3);
    expect(f.owner.security).not.toBe(60);
    for (let i = 0; i < 9; i++) judgeSeason(f, teams, null);
    expect(f.owner.security).toBeGreaterThanOrEqual(0);
    if (f.owner.security > 0 && f.owner.security <= HOT_SEAT) expect(f.news[0].text).toContain('on the line');
  });
});

test('fired at 0 unless switched off, then a weaker team takes you', () => {
  const teams = generateLeagueRosters(defaultTeams(), 7);
  const make = (noFire) => {
    const f = createFranchise(teams, { userTeam: 0, weeks: 6, seed: 3, noFire });
    ownerState(f, teams).security = 5; // a lost season takes 30
    judgeSeason(f, teams, 1);
    return f;
  };
  expect(make(true).owner.fired).toBeUndefined();
  const f = make(false);
  expect(f.owner.fired).toBe(true);
  const [offer] = jobOffers(f, teams);
  takeJob(f, teams, offer.ti);
  expect([f.userTeam, f.owner.security, f.owner.fired]).toEqual([offer.ti, 60, undefined]);
});
