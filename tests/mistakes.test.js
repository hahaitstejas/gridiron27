import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { startMove } from '../src/sim/tackling.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const snap = () => {
  const sim = new PlaySim({ rng: new RNG(3), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay: listOffPlays().find((p) => p.type === 'pass'), defPlay: listDefPlays()[0], humanTeam: null });
  sim.snap();
  for (let i = 0; i < 60; i++) sim.tick(STEP, null);
  return sim;
};

describe('mistakes and turnovers', () => {
  it('a hit stick that touches nobody leaves him stumbling', () => {
    const sim = snap(), d = sim.players.filter((p) => p.team === 1 && p.state === 'active' && !p.engagement).at(-1);
    startMove(sim, d, 'hitstick');
    for (let i = 0; i < 40 && d.move; i++) sim.tick(STEP, null);
    expect(d.state).toBe('stumble');
  });
  it('every block lets go when the ball changes teams', () => {
    const sim = snap();
    expect(sim.engagements.length).toBeGreaterThan(0);
    sim.setRunner(sim.players.find((p) => p.team === 1), 'interception');
    expect(sim.engagements.length).toBe(0);
  });
});
