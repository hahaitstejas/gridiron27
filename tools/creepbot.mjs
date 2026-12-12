#!/usr/bin/env node
// Exploit check (the owner, Dec 12): the human walks a nickel back / OLB / safety up to the line before the snap, then
// blitzes straight at the QB. Counts sacks, pressures and how often nobody blocked him.
//   node tools/creepbot.mjs [--plays 200]
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';
import { difficultyConfig } from '../src/ai/difficulty.js';

const pi = process.argv.indexOf('--plays');
const N = pi > 0 ? +process.argv[pi + 1] : 200;
const DIFF = difficultyConfig('pro', 0);
const teams = generateLeagueRosters(defaultTeams(), 2027);
const ops = listOffPlays().filter((p) => p.type === 'pass'), dps = listDefPlays();

// spot: 'edge' = outside the tackle, 'gap' = B gap, 'none' = stays where he lined up (baseline blitz).
function run(pos, spot) {
  let sacks = 0, pres = 0, n = 0, unblocked = 0, mine = 0, tt = 0;
  for (let i = 0; i < N; i++) {
    const sim = new PlaySim({ rng: new RNG(7000 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
      offPlay: ops[i % ops.length], defPlay: dps[i % dps.length], humanTeam: 1, camDir: 1, ...DIFF });
    const me0 = sim.defense().find((p) => p.pos === pos || (pos === 'NB' && p.slot === 'NB')) || sim.defense().find((p) => p.pos === 'CB');
    sim.controlledId = me0.id;
    const side = me0.z >= 0 ? 1 : -1;
    if (spot !== 'none') {
      const lat = spot === 'edge' ? 5 : 2.2;
      const w = sim.toWorld(1.0, side * lat);
      // Walk him there through the real pre-snap path so every pre-snap reaction sees it.
      const f = emptyFrame();
      for (let k = 0; k < 600; k++) {
        const dx = w.x - me0.x, dz = w.z - me0.z, l = Math.hypot(dx, dz);
        if (l < 0.3) break;
        f.ly = -dx / l; f.lx = dz / l; f.rt = 1;
        sim.presnapMove(f, STEP);
      }
      sim.presnapMove(emptyFrame(), STEP);
    }
    sim.snap();
    const f = emptyFrame();
    let k = 0, pressured = false, touched = false;
    while (!sim.finished && k < 3000) {
      const me = sim.players[sim.controlledId];
      const qb = sim.bySlot(0, 'QB');
      const dx = qb.x - me.x, dz = qb.z - me.z, l = Math.hypot(dx, dz) || 1;
      f.ly = -dx / l; f.lx = dz / l; f.rt = 1;
      sim.tick(STEP, f); k++;
      if (me.engagement) touched = true;
      if (!sim.passThrown && Math.hypot(qb.x - me.x, qb.z - me.z) < 2.5) pressured = true;
    }
    n++; if (sim.result.sack) { sacks++; tt += sim.result.duration; if (sim.stats.tackler === me0.id) mine++; } if (pressured) pres++; if (!touched) unblocked++;
  }
  console.log(`${pos} ${spot}`.padEnd(12) + `pressure ${(100 * pres / n).toFixed(0)}%  sacks ${(100 * sacks / n).toFixed(0)}%  never blocked ${(100 * unblocked / n).toFixed(0)}%  his sacks ${(100 * mine / n).toFixed(0)}%  sack t ${(tt / Math.max(1, sacks)).toFixed(1)}s`);
}
for (const pos of ['NB', 'OLB', 'SS']) for (const spot of ['none', 'edge', 'gap']) run(pos, spot);
