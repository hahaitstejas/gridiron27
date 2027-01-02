import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

describe('first game', () => {
  it('a new player does not wait as long for the computer to snap', () => {
    const at = (noDelay) => {
      const s = new GameSession({ teams: generateLeagueRosters(defaultTeams(), 7).slice(0, 2), settings: { noDelay }, humanTeam: 0, seed: 3 });
      s.match.possession = 1; s.match.phase = 'scrimmage'; s.match.clock = 500; s.enterPlaycall();
      return s.cpuSnapAt;
    };
    expect(at(true)).toBe(3.5);
    expect(at(false)).toBeGreaterThanOrEqual(5);
  });
});
