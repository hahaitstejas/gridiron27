import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays } from '../src/data/playbook.js';
import { GameSession } from '../src/game/session.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const run = listOffPlays().find((p) => p.type === 'run');
const defenseAfter = (calls, difficulty) => {
  const s = new GameSession({ teams: [teams[0], teams[1]], settings: { difficulty }, humanTeam: 0, seed: 4, fast: true });
  Object.assign(s.match, { phase: 'scrimmage', possession: 0, down: 1, toGo: 10, yardLine: 40 });
  s.called = { 0: calls };
  s.enterPlaycall();
  return s.defAdj;
};

describe('CPU defense against a habit', () => {
  it('plays for a run called three times, on Pro only, and not for two', () => {
    expect(defenseAfter([run, run, run], 'pro')).toMatchObject({ keyed: run.name, front: 'pinch' });
    expect(defenseAfter([run, run, run], 'rookie')?.keyed).toBeUndefined();
    expect(defenseAfter([run, run], 'pro')?.keyed).toBeUndefined();
  });
});
