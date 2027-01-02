import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);

describe('kickoff return blocking', () => {
  it('each blocker up front takes his own man and turns him away from the lane', () => {
    const sim = new PlaySim({ rng: new RNG(1), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -15, ballZ: 0,
      offPlay: getOffPlay('st_kickoff'), defPlay: getDefPlay('st_kick_return'), humanTeam: null });
    sim.snap();
    for (let i = 0; i < 600 && !sim.kick.launched; i++) sim.tick(STEP, null);
    const blockers = sim.players.filter((p) => p.task?.type === 'kr_block');
    expect(new Set(blockers.map((p) => p.task.man)).size).toBe(blockers.length);
    for (const p of blockers) expect(Math.sign(p.task.drive.z)).toBe(sim.players[p.task.man].z >= 0 ? 1 : -1);
  });
});
