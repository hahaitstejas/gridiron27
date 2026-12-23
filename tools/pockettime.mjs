#!/usr/bin/env node
// How long a person has in the pocket, by difficulty and number of rushers: he drops back, then holds the ball and stands there.
// "there" = the first defender within 2 yd of him; "early" = there before 2.0 s.   node tools/pockettime.mjs [--n 400]
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { pressureOf } from '../src/data/pressure.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';
import { DIFFICULTY_KEYS, difficultyConfig } from '../src/ai/difficulty.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const ops = listOffPlays().filter((p) => p.type === 'pass' && !p.trick && !p.screen);
const byRush = { '3-4': [], 5: [], '6+': [] };
for (const p of listDefPlays()) { const r = pressureOf(p).rushers; (r <= 4 ? byRush['3-4'] : r === 5 ? byRush[5] : byRush['6+']).push(p); }
const pick = (a, f) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(2) : '-');

/** One dropback; { there, sack } in seconds (null = never). */
export function hold(diff, defPlay, seed) {
  const sim = new PlaySim({ rng: new RNG(seed), teams: [teams[seed % 32], teams[(seed + 7) % 32]], offIdx: 0, dir: 1, losX: -20, ballZ: 0,
    offPlay: ops[(seed * 131) % ops.length], defPlay, humanTeam: 0, ...difficultyConfig(diff, 0) });
  sim.snap();
  const f = emptyFrame(), qb = sim.bySlot(0, 'QB');
  let there = null, who = null;
  for (let k = 0; k < 720 && !sim.finished; k++) {
    if (sim.passThrown || sim.ball.carrier !== qb.id && k > 40) break;
    f.ly = sim.losX - qb.x < 6.5 && sim.t < 1.6 ? 1 : 0;
    sim.tick(STEP, f);
    if (there === null) for (const d of sim.players) if (d.team !== 0 && d.state === 'active' && Math.hypot(d.x - qb.x, d.z - qb.z) < 2) { there = sim.t; who = d; }
  }
  return { there, who, sack: sim.result?.sack ? sim.result.duration ?? sim.t : null };
}

if (process.argv[1]?.endsWith('pockettime.mjs')) {
  const i = process.argv.indexOf('--n'), n = i > 0 ? +process.argv[i + 1] : 400;
  console.log('difficulty rushers |  first man there: 10% / median / 90%   early (<2.0 s) | sack: 10% / median');
  for (const diff of DIFFICULTY_KEYS) for (const [r, plays] of Object.entries(byRush)) {
    const t = [], s = []; let early = 0;
    for (let k = 0; k < n; k++) { const h = hold(diff, plays[(k * 37) % plays.length], 500 + k); if (h.there !== null) { t.push(h.there); if (h.there < 2) early++; } if (h.sack !== null) s.push(h.sack); }
    t.sort((a, b) => a - b); s.sort((a, b) => a - b);
    console.log(`${diff.padEnd(10)} ${r.padEnd(7)} |  ${pick(t, 0.1)} / ${pick(t, 0.5)} / ${pick(t, 0.9)}   ${String(Math.round((100 * early) / n)).padStart(3)}%  | ${pick(s, 0.1)} / ${pick(s, 0.5)}`);
  }
}
