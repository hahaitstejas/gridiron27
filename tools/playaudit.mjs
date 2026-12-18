#!/usr/bin/env node
// Runs every offensive play N times against random defenses (CPU vs CPU) and ranks them.
//   node tools/playaudit.mjs [--n 60] [--only <regex>] [--type run|pass] [--csv out.csv]
// Columns: n, yds/play, median, loss% (< 0), stuff% (<= 0 on runs), success% (>= 4 yds), big% (>= 15), int%, sack%, fumble lost%.
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { cpuCoverageCall } from '../src/game/audibles.js';
import { PlaySim, MAX_PLAY_TIME } from '../src/sim/play.js';
import { writeFileSync } from 'fs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => a.startsWith('--') ? [a.slice(2), arr[i + 1] ?? true] : null).filter(Boolean));
const N = +(args.n || 60);
const teams = generateLeagueRosters(defaultTeams(), 2027);
const defs = listDefPlays();
const plays = listOffPlays().filter((p) => (!args.only || new RegExp(args.only).test(p.id)) && (!args.type || p.type === args.type));
const rows = [];
for (const [pi, op] of plays.entries()) {
  const rng = new RNG(1000 + pi);
  const ys = []; let int = 0, sack = 0, fum = 0;
  for (let i = 0; i < N; i++) {
    const dp = rng.pick(defs);
    const sim = new PlaySim({ rng, teams: [teams[(i * 5) % 32], teams[(i * 11 + 3) % 32]], offIdx: 0, dir: i % 2 ? 1 : -1, losX: rng.range(-30, 20) * (i % 2 ? 1 : -1),
      ballZ: rng.range(-3, 3), offPlay: op, defPlay: dp, humanTeam: null, defAdj: cpuCoverageCall(dp, rng) });
    const mo = op.motion, mp = mo && sim.offense().find((q) => q.slot === mo.slot);
    if (mp) { // run the play's own pre-snap motion like the session does (snap as he reaches his spot)
      sim.startMotion(mp.id, mo.across !== false, { depth: mo.depth ?? null, speed: mo.speed ?? null, to: mo.to ?? null });
      for (let t = 0; sim.motion && t < 7 / STEP; t++) {
        const lat = sim.toLocal(mp.x, mp.z).lat - (mo.to ?? op.run?.mesh?.[1] ?? 0);
        if ((Math.abs(lat) < 1.3 && sim.motionEarly()) || sim.motion.done || t * STEP > Math.max(2.6, sim.motion.cap || 0)) break;
        sim.tick(STEP, null);
      }
    }
    sim.snap();
    for (let t = 0; !sim.finished && t < (MAX_PLAY_TIME + 5) / STEP; t++) sim.tick(STEP, null);
    const r = sim.result; if (!r) continue;
    ys.push(r.turnover ? -10 : r.yards);
    if (r.interception) int++; if (r.sack) sack++; if (r.fumbleLost || (r.turnover && !r.interception)) fum++;
  }
  ys.sort((a, b) => a - b);
  const n = ys.length, pct = (k) => Math.round((100 * k) / n);
  rows.push({ id: op.id, name: op.name, form: op.formation, type: op.type, n, ypp: +(ys.reduce((a, b) => a + b, 0) / n).toFixed(2), med: ys[n >> 1],
    loss: pct(ys.filter((y) => y < 0).length), stuff: pct(ys.filter((y) => y <= 0).length), succ: pct(ys.filter((y) => y >= 4).length), big: pct(ys.filter((y) => y >= 15).length),
    int: pct(int), sack: pct(sack), fum: pct(fum) });
  if (pi % 20 === 0) process.stderr.write(`${pi}/${plays.length}\n`);
}
rows.sort((a, b) => a.ypp - b.ypp);
const cols = Object.keys(rows[0]);
const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(','))].join('\n');
if (args.csv) writeFileSync(args.csv, csv);
for (const r of rows) console.log(cols.map((c) => String(r[c]).padEnd(c === 'id' || c === 'name' ? 24 : 6)).join(' '));
