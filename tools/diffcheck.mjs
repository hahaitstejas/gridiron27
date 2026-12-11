#!/usr/bin/env node
// node tools/diffcheck.mjs [plays] [rookie,pro,...]: per difficulty, the CPU offense vs the human side and the human offense
// (every player AI-driven, the difficulty bonuses applied as in a human game): completion, yards, sacks, fumbles.
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { difficultyConfig, DIFFICULTY } from '../src/ai/difficulty.js';
const teams = generateLeagueRosters(defaultTeams(), 2027);
const N = +(process.argv[2] || 600);
const diffs = process.argv[3] ? process.argv[3].split(',') : Object.keys(DIFFICULTY);
const ops = listOffPlays(), dps = listDefPlays();
for (const key of diffs) {
  for (const human of [1, 0]) { // 1 = human on defense (CPU offense), 0 = human on offense
    const D = difficultyConfig(key, human);
    let att = 0, cmp = 0, pyds = 0, ints = 0, sacks = 0, car = 0, ryds = 0, fum = 0, touches = 0, yds = 0;
    for (let i = 0; i < N; i++) {
      const sim = new PlaySim({ rng: new RNG(5000 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
        offPlay: ops[i % ops.length], defPlay: dps[(i * 7) % dps.length], humanTeam: human, ...D });
      sim.controlledId = -1;
      sim.snap();
      let k = 0;
      while (!sim.finished && k < 3000) { sim.tick(STEP, null); k++; if (sim.controlledId !== -1) sim.controlledId = -1; }
      const r = sim.result;
      yds += r.yards;
      if (r.passAttempt) { att++; if (r.complete) { cmp++; pyds += r.yards; } if (r.interception) ints++; }
      if (r.sack) sacks++;
      if (!r.passAttempt && !r.sack) { car++; ryds += r.yards; }
      if (r.passAttempt && r.complete || !r.passAttempt && !r.sack) touches++;
      if (sim.stats.fumbleBy !== undefined) fum++;
    }
    console.log(`${key.padEnd(7)} ${human ? 'CPU off' : 'HUM off'}  cmp ${(100 * cmp / att).toFixed(1)}%  y/att ${(pyds / att).toFixed(1)}  int ${(100 * ints / att).toFixed(1)}%  sack ${(100 * sacks / N).toFixed(1)}%  ypc ${(ryds / car).toFixed(1)}  fumbles/100 touches ${(100 * fum / touches).toFixed(2)}  yds/play ${(yds / N).toFixed(1)}`);
  }
}
