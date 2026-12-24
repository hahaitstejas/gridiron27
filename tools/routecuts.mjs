#!/usr/bin/env node
// How sharp are the breaks in the routes? Every receiver's break of 40+ degrees that nobody bumped, by size of the turn:
//   node tools/routecuts.mjs [--plays 400]
// past = how far he drifts past the corner before going the new way (yd), turn = seconds from starting to turn until he's within 12 degrees
// of the new leg, slowest = his speed in the turn / before it, back = seconds from the corner until he runs 85% of his old speed again;
// sep = yards to the nearest defender 0.5 s after the corner, man / zone.
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';

const pi = process.argv.indexOf('--plays'), N = pi > 0 ? +process.argv[pi + 1] : 400;
const teams = generateLeagueRosters(defaultTeams(), 2027), ops = listOffPlays().filter((p) => p.type === 'pass' && !p.screen), defs = listDefPlays();
const rows = { '40-70': [], '70-110': [], '110-180': [] }, sep = { man: [], zone: [] };
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
for (let i = 0; i < N; i++) {
  const dp = defs[(i * 37) % defs.length];
  const sim = new PlaySim({ rng: new RNG(i), teams: [teams[i % 32], teams[(i + 3) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0, offPlay: ops[(i * 101) % ops.length], defPlay: dp, humanTeam: 0 });
  sim.snap();
  const f = emptyFrame(), log = new Map();
  for (let k = 0; k < 270 && !sim.finished; k++) {
    sim.tick(STEP, f);
    for (const r of sim.players) {
      if (r.team !== 0 || r.task?.type !== 'route' || !r.task.pts) continue;
      const L = log.get(r) || log.set(r, []).get(r);
      let md = 99; for (const d of sim.players) if (d.team === 1 && d.state !== 'down') md = Math.min(md, Math.hypot(d.x - r.x, d.z - r.z));
      L.push({ x: r.x, z: r.z, vx: r.vx, vz: r.vz, md, idx: r.task.idx, pts: r.task.pts, done: r.task.done || r.task.settled || r.task.drill });
    }
  }
  for (const L of log.values()) for (let k = 1; k < L.length; k++) {
    const j = L[k].idx;
    if (j !== L[k - 1].idx + 1 || L[k].done || j >= L[k].pts.length || j < 1) continue;
    const pts = L[k].pts, c = pts[j - 1], a = L[Math.max(0, k - 30)], n = pts[j];
    let ux = c.x - (j > 1 ? pts[j - 2].x : L[0].x), uz = c.z - (j > 1 ? pts[j - 2].z : L[0].z), wx = n.x - c.x, wz = n.z - c.z;
    const ul = Math.hypot(ux, uz), wl = Math.hypot(wx, wz); if (ul < 3 || wl < 2.5) continue;
    ux /= ul; uz /= ul; wx /= wl; wz /= wl;
    const deg = Math.acos(Math.max(-1, Math.min(1, ux * wx + uz * wz))) * 57.3; if (deg < 40) continue;
    const W = L.slice(Math.max(0, k - 20), k + 50); if (W.length < 60 || W.some((q) => q.md < 1.05 || q.done)) continue;
    const v0 = Math.hypot(a.vx, a.vz); if (v0 < 4) continue;
    const dir = (q) => Math.acos(Math.max(-1, Math.min(1, (q.vx * wx + q.vz * wz) / (Math.hypot(q.vx, q.vz) || 1)))) * 57.3;
    const st = W.findIndex((q) => dir(q) < deg - 10), en = W.findIndex((q) => dir(q) < 12), back = W.slice(20).findIndex((q) => q.vx * wx + q.vz * wz > 0.85 * v0);
    if (st < 0 || en < 0) continue;
    rows[deg < 70 ? '40-70' : deg < 110 ? '70-110' : '110-180'].push([Math.max(...W.map((q) => (q.x - c.x) * ux + (q.z - c.z) * uz - Math.max(0, ((q.x - c.x) * wx + (q.z - c.z) * wz) * (ux * wx + uz * wz)))), (en - st) * STEP, Math.min(...W.map((q) => Math.hypot(q.vx, q.vz))) / v0, (back < 0 ? 50 : back) * STEP]);
    if (L[k + 30]) sep[dp.coverage === 'man' ? 'man' : 'zone'].push(L[k + 30].md);
  }
}
for (const [k, r] of Object.entries(rows)) console.log(`${k.padEnd(8)} n ${String(r.length).padStart(3)}  past ${mean(r.map((q) => q[0])).toFixed(2)}  turn ${mean(r.map((q) => q[1])).toFixed(2)} s  slowest ${(100 * mean(r.map((q) => q[2]))).toFixed(0)}%  back ${mean(r.map((q) => q[3])).toFixed(2)} s`);
console.log(`sep 0.5 s after: man ${mean(sep.man).toFixed(2)} (${sep.man.length})  zone ${mean(sep.zone).toFixed(2)} (${sep.zone.length})`);
