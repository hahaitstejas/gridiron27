import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';

// The owner's exploit (Dec 12): walk a nickel back up to the edge, blitz, free sack. The QB now reads him (readCreep).
describe('pre-snap creep read', () => {
  it('a defender walked up to the edge is read and rarely sacks the QB himself', () => {
    const teams = generateLeagueRosters(defaultTeams(), 2027);
    const ops = listOffPlays().filter((p) => p.type === 'pass'), dps = listDefPlays();
    let read = 0, his = 0;
    const N = 60;
    for (let i = 0; i < N; i++) {
      const sim = new PlaySim({ rng: new RNG(900 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
        offPlay: ops[i % ops.length], defPlay: dps[i % dps.length], humanTeam: 1, camDir: 1 });
      const me = sim.defense().find((p) => p.slot === 'NB') || sim.defense().find((p) => p.pos === 'CB');
      sim.controlledId = me.id;
      const w = sim.toWorld(1, (me.z >= 0 ? 1 : -1) * 5);
      me.x = me.px = w.x; me.z = me.pz = w.z; me.userMoved = true;
      sim.snap();
      if (sim.creepRead === me.id) read++;
      const f = emptyFrame();
      for (let k = 0; k < 3000 && !sim.finished; k++) {
        const qb = sim.bySlot(0, 'QB'), p = sim.players[me.id];
        const dx = qb.x - p.x, dz = qb.z - p.z, l = Math.hypot(dx, dz) || 1;
        f.ly = -dx / l; f.lx = dz / l; f.rt = 1;
        sim.tick(STEP, f);
      }
      if (sim.result.sack && sim.stats.tackler === me.id) his++;
    }
    expect(read).toBeGreaterThan(N * 0.8);
    expect(his / N).toBeLessThan(0.08); // was ~13% before the read
  }, 180000);
});
