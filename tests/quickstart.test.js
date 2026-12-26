import { expect, test } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

test('quick start: no kickoff, your ball, 1st and 10 at your 25', () => {
  const teams = generateLeagueRosters(defaultTeams(), 2027);
  const s = new GameSession({ teams: [teams[0], teams[1]], settings: { openAt: 25, quarterMinutes: 2 }, humanTeam: 0, seed: 3 });
  const m = s.match;
  expect([m.phase, m.possession, m.down, m.toGo, m.yardLine, m.secondHalfReceiver]).toEqual(['scrimmage', 0, 1, 10, 25, 1]);
});
