#!/usr/bin/env node
// Punt cover men who overrun the returner: within 5 yds in front of him, then by him still running downfield (5+ yds/s), up and not just off a block.
// node tools/gunners.mjs [--n 120] [--los -15]   A person fields the punt and stands still, runs upfield, runs across or cuts.
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';

const N = +(process.argv[process.argv.indexOf('--n') + 1] || 0) || 120;
const los = process.argv.includes('--los') ? +process.argv[process.argv.indexOf('--los') + 1] : -15;
const teams = generateLeagueRosters(defaultTeams(), 2027);
// stick up = upfield (camDir faces the coverage)
const STICK = { still: () => [0, 0], up: () => [0, -1], across: () => [1, -0.2], cut: (t) => [Math.floor(t / 0.7) % 2 ? 0.8 : -0.8, -0.7] };
export function gunnerRun(how, i, losX = -15) {
  const sim = new PlaySim({ rng: new RNG(9100 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX, ballZ: 0,
    offPlay: getOffPlay('st_punt'), defPlay: getDefPlay('st_punt_return'), humanTeam: 1, camDir: -1 });
  sim.snap();
  const f = emptyFrame(), near = new Map(), past = new Set();
  let c = null, t0 = 0, x0 = 0, behind = 0;
  for (let k = 0; k < 3000 && !sim.finished; k++) {
    if (c) [f.lx, f.ly] = STICK[how](sim.t - t0);
    sim.tick(STEP, f);
    if (!c && sim.ball.state === 'held' && sim.kick?.launched) { c = sim.players[sim.ball.carrier]; if (c?.team !== 1) return null; t0 = sim.t; x0 = c.x; behind = sim.players.filter((p) => p.team === 0 && p.x > c.x && Math.hypot(p.x - c.x, p.z - c.z) < 15).length; }
    if (!c || sim.state !== 'live' || c.state !== 'active') { if (c) break; continue; }
    for (const p of sim.players) {
      if (p.team !== 0 || p.state !== 'active' || p.engagement) continue;
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d < 5 && p.x < c.x) near.set(p.id, d);
      if (near.has(p.id) && p.x > c.x && !past.has(p.id) && d < 4 && !(p.noEngageT > 0.1) && p.vx > 5) past.add(p.id);
    }
  }
  return c && { yds: x0 - c.x, t: sim.t - t0, near: near.size, past: past.size, behind, sim };
}
if (process.argv[1]?.endsWith('gunners.mjs')) for (const how of Object.keys(STICK)) {
  const r = []; for (let i = 0; i < N; i++) { const q = gunnerRun(how, i, los); if (q) r.push(q); }
  const avg = (k) => (r.reduce((s, q) => s + q[k], 0) / r.length).toFixed(2);
  console.log(how.padEnd(7), `returns ${r.length}  yds ${avg('yds')}  secs ${avg('t')}  cover men near ${avg('near')}, ran past ${avg('past')}, already behind him at the catch ${avg('behind')}  returns with 2+ past ${r.filter((q) => q.past > 1).length}  with a man behind at the catch ${r.filter((q) => q.behind).length}  20+ yds ${r.filter((q) => q.yds >= 20).length}`);
}
