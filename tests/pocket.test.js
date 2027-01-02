import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';

describe('line spacing', () => {
  it('blocks stand apart instead of piling up', () => {
    const teams = generateLeagueRosters(defaultTeams(), 2027), rng = new RNG(5), offs = listOffPlays().filter((p) => p.type === 'pass');
    let n = 0, crowded = 0;
    for (let i = 0; i < 100; i++) {
      const sim = new PlaySim({ rng, teams: [teams[i % 32], teams[(i * 7 + 3) % 32]], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay: rng.pick(offs), defPlay: rng.pick(listDefPlays()), humanTeam: null });
      sim.snap();
      while (!sim.finished && sim.t < 1.6) sim.tick(STEP, null);
      const mid = sim.engagements.map((e) => ({ x: (e.b.x + e.d.x) / 2, z: (e.b.z + e.d.z) / 2 }));
      for (const p of mid) { n++; if (mid.some((q) => q !== p && Math.hypot(p.x - q.x, p.z - q.z) < 1.4)) crowded++; }
    }
    expect(crowded / n).toBeLessThan(0.18); // 26% before the blocks kept their lanes
  });
});
