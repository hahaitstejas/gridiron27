import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';

const teams = generateLeagueRosters(defaultTeams(), 7);

describe('run blockers take the man at their elbow', () => {
  it('a lineman after a far man switches to a free one beside him', () => {
    const sim = new PlaySim({ rng: new RNG(3), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: listOffPlays().find((p) => p.type === 'run' && p.run.scheme === 'zone'), defPlay: listDefPlays()[0], humanTeam: null });
    sim.snap();
    while (sim.t < 0.6) sim.tick(STEP, null);
    const lg = sim.bySlot(0, 'LG'), defs = sim.players.filter((q) => q.team === 1);
    for (const e of [...sim.engagements]) sim.breakEngagement(e);
    const [near, far] = defs;
    for (const [i, q] of defs.entries()) { q.state = 'active'; q.x = 30; q.z = i * 2 - 10; q.vx = q.vz = 0; }
    near.x = lg.x + 1.8; near.z = lg.z; far.x = lg.x + 9; far.z = lg.z;
    lg.state = 'active'; lg.task = { type: 'run_block', target: far.id };
    sim.tick(STEP, null);
    expect(lg.task.target).toBe(near.id);
  });
});
