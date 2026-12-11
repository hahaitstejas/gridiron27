#!/usr/bin/env node
// node tools/coverage-adj.mjs [plays] [under]: the CPU offense against each global coverage adjustment (defAdj.depth / aggr).
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
const teams = generateLeagueRosters(defaultTeams(), 2027);
const N = +(process.argv[2] || 600);
const ops = listOffPlays().filter((p) => !p.trick), dps = listDefPlays();
for (const [name, adj] of (process.argv[3] === 'under' ? [['under', { depth: 'under' }]] : [['base', null], ['over', { depth: 'over' }], ['under', { depth: 'under' }], ['aggressive', { aggr: 'aggressive' }], ['conservative', { aggr: 'conservative' }]])) {
  let att = 0, cmp = 0, pyds = 0, ints = 0, deep = 0, shortC = 0, car = 0, ryds = 0, yds = 0, pa = 0, paY = 0;
  for (let i = 0; i < N; i++) {
    const sim = new PlaySim({ rng: new RNG(7000 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
      offPlay: ops[i % ops.length], defPlay: dps[(i * 7) % dps.length], humanTeam: null, defAdj: adj });
    sim.snap(); let k = 0;
    while (!sim.finished && k < 3000) { sim.tick(STEP, null); k++; }
    const r = sim.result; yds += r.yards;
    if (ops[i % ops.length].pa) { pa++; paY += r.yards; }
    if (r.passAttempt) { att++; if (r.complete) { cmp++; pyds += r.yards; if (r.catchX - r.losX >= 15) deep++; else shortC++; } if (r.interception) ints++; }
    else if (!r.sack) { car++; ryds += r.yards; }
  }
  console.log(`${name.padEnd(12)} yds/play ${(yds / N).toFixed(2)}  cmp ${(100 * cmp / att).toFixed(1)}%  y/att ${(pyds / att).toFixed(1)}  deep cmp ${(100 * deep / att).toFixed(1)}%  short cmp ${(100 * shortC / att).toFixed(1)}%  int ${(100 * ints / att).toFixed(1)}%  ypc ${(ryds / car).toFixed(2)}  PA ${(paY / pa).toFixed(1)}`);
}
