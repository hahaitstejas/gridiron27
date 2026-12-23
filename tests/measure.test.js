import { describe, it, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession, MEASURE_T, MEASURE_YDS } from '../src/game/session.js';

function play(fast, seed) {
  const teams = generateLeagueRosters(defaultTeams(), seed);
  const s = new GameSession({ teams: [teams[2], teams[7]], settings: { quarterMinutes: 6 }, humanTeam: null, seed, fast });
  const seen = [];
  for (let i = 0; i < 400000 && s.state !== 'over'; i++) {
    s.tick(STEP, null);
    for (const e of s.events) if (e.type === 'measure') seen.push({ ...e, wait: s.wait, state: s.state });
  }
  return seen;
}

describe('measurements', () => {
  it('a spot very close to the line to gain brings the chains out and holds the play call', () => {
    // Close spots are rare (~1-2 a game): play seeded games until some turn up (any change to the sim's random stream moves them).
    const all = [];
    for (let seed = 5; seed < 14 && all.length < 2; seed++) all.push(...play(false, seed));
    expect(all.length).toBeGreaterThan(0);
    for (const e of all) {
      expect(Math.abs(e.spot - e.x)).toBeLessThan(MEASURE_YDS);
      expect(e.state).toBe('post');
      expect(e.wait).toBe(MEASURE_T);
      // made = the spot is at or past the line to gain, going the offense's way
      expect(e.made).toBe((e.spot - e.x) * e.dir >= -1e-9);
    }
  }, 600000);
  it('never in fast (headless) games', () => {
    expect(play(true, 5).length).toBe(0);
  }, 180000);
});
