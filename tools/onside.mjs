#!/usr/bin/env node
// Kickoff check: onside recovery rate (CPU kicker, hands team waiting) and normal-kickoff return stats.
// node tools/onside.mjs [--n 300]
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const N = arg('--n', 300);
const teams = generateLeagueRosters(defaultTeams(), 2027);
function run(kind) {
  let rec = 0, td = 0, ret = 0, retN = 0, tb = 0, sum = 0;
  for (let i = 0; i < N; i++) {
    const on = kind === 'onside';
    const sim = new PlaySim({ rng: new RNG(7000 + i), teams: [teams[i % 32], teams[(i + 5) % 32]], offIdx: 0, dir: 1, losX: -15, ballZ: 0,
      offPlay: getOffPlay(on ? 'st_onside' : 'st_kickoff'), defPlay: getDefPlay(on ? 'st_onside_return' : 'st_kick_return'), humanTeam: null, camDir: -1 });
    sim.snap();
    let k = 0, got = false, startX = 0;
    while (!sim.finished && k < 4000) {
      sim.tick(STEP, null); k++;
      if (sim.events.some((e) => e.type === 'onsideRecovered')) got = true;
    }
    if (got) rec++;
    const r = sim.result || {};
    if (r.touchdown) td++;
    if (r.touchback) tb++;
    if (!on && r.spotX != null && !r.touchdown) { sum += 50 - r.spotX; retN++; } // start yard line from the receiving goal (+x)
  }
  console.log(kind, `n=${N} onsideRecovered=${rec} (${(100 * rec / N).toFixed(1)}%) td=${td} (${(100 * td / N).toFixed(1)}%) touchbacks=${tb} avgStart=${(sum / Math.max(1, retN)).toFixed(1)}`);
}
run('onside'); run('kickoff');
