#!/usr/bin/env node
// node tools/expect-adj.mjs [plays] [scramble|screen|short|house]: the CPU offense against each defAdj.expect call.
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
const teams = generateLeagueRosters(defaultTeams(), 2027);
const N = +(process.argv[2] || 900);
const only = process.argv[3];
const all = listOffPlays().filter((p) => !p.trick), dps = listDefPlays();
const sets = { all, screen: all.filter((p) => p.screen), qbrun: all.filter((p) => p.type === 'run' && (p.rpo || ['read', 'speed_option'].includes(p.run?.style) || /QB/.test(p.concept))) };
const adjs = [['base', null], ['scramble', { expect: 'scramble', spy: true }], ['screen', { expect: 'screen' }], ['short', { expect: 'short', depth: 'under', aggr: 'aggressive' }], ['house', { expect: 'house' }]].filter(([n]) => !only || n === only || n === 'base');
for (const [setName, ops] of Object.entries(sets)) {
  const n = setName === 'all' ? N : Math.round(N / 3);
  for (const [name, adj] of adjs) {
    let yds = 0, sacks = 0, big = 0, att = 0, cmp = 0;
    for (let i = 0; i < n; i++) {
      const sim = new PlaySim({ rng: new RNG(9000 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
        offPlay: ops[i % ops.length], defPlay: dps[(i * 7) % dps.length], humanTeam: null, defAdj: adj });
      sim.snap(); let k = 0;
      while (!sim.finished && k < 3000) { sim.tick(STEP, null); k++; }
      const r = sim.result; yds += r.yards; if (r.sack) sacks++; if (r.yards >= 20) big++; if (r.passAttempt) { att++; if (r.complete) cmp++; }
    }
    console.log(`${setName.padEnd(7)} ${name.padEnd(9)} yds/play ${(yds / n).toFixed(2)}  sack ${(100 * sacks / n).toFixed(1)}%  20+ ${(100 * big / n).toFixed(1)}%  cmp ${att ? (100 * cmp / att).toFixed(1) : '-'}%`);
  }
}
