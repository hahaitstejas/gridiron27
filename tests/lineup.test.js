import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);

describe('players on the field before the first call', () => {
  it('has all 22 to draw, and does not touch the game', () => {
    const s = new GameSession({ teams: [teams[0], teams[1]], settings: { quarterMinutes: 5 }, humanTeam: 0, seed: 7 });
    expect(s.sim).toBeNull();
    const shown = s.lineup();
    expect(shown.players).toHaveLength(22);
    expect(shown.players.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))).toBe(true);
    expect(s.lineup()).toBe(shown);
    expect(s.sim).toBeNull();
  });
});
