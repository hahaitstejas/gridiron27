#!/usr/bin/env node
// Speed check on long runs (HANDOFF step 4): do fast ball carriers pull away from the men chasing them?
// Runs headless plays; whenever the ball carrier gets 12+ yds past the line in the open, it follows him and his nearest chaser
// (not while he is wrapped up or still securing a catch; a defender behind him, within 8 yds) for up to 2.5 s and records the gap change, both men's real speeds and their ratings.
// Usage: node tools/breakaway.mjs [--plays 4000] [--seed 3]
import { cpuCoverageCall } from '../src/game/audibles.js';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim, MAX_PLAY_TIME } from '../src/sim/play.js';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => a.startsWith('--') ? [a.slice(2), arr[i + 1]] : null).filter(Boolean));
const N = Number(args.plays || 4000), rng = new RNG(Number(args.seed || 3));
const teams = generateLeagueRosters(defaultTeams(), 2027);
const chases = [];
let dp;
const WHY = {};
for (let i = 0; i < N; i++) {
  const sim = new PlaySim({
    rng, teams: [teams[i % 32], teams[(i * 7 + 3) % 32]], offIdx: rng.int(0, 1), dir: rng.chance(0.5) ? 1 : -1, losX: rng.range(-40, 0),
    ballZ: rng.range(-3, 3), offPlay: rng.pick(listOffPlays()), defPlay: (dp = rng.pick(listDefPlays())), humanTeam: null, defAdj: cpuCoverageCall(dp, rng),
  });
  sim.snap();
  let ch = null;
  for (let t = 0; !sim.finished && t < (MAX_PLAY_TIME + 5) / STEP; t++) {
    sim.tick(STEP, null);
    const b = sim.ball;
    if (sim.state !== 'live' || b.state !== 'held' || b.carrier < 0) { if (ch) { ch.end = true; } continue; }
    const c = sim.players[b.carrier], dir = sim.dir, past = (c.x - sim.losX) * dir;
    if (!ch && past > 12 && c.state === 'active' && !c.wrap && c.speedCap === 1) {
      // nearest defender behind him (chasing), within 8 yds; nobody in front within 6 (an open-field breakaway)
      let best = null, bd = 8, front = false;
      for (const d of sim.players) {
        if (d.team === c.team || d.state !== 'active') continue;
        const ahead = (d.x - c.x) * dir, dist = Math.hypot(d.x - c.x, d.z - c.z);
        if (ahead > 0 && dist < 6) front = true;
        const along = (d.vx * c.vx + d.vz * c.vz) / (Math.hypot(c.vx, c.vz) || 1); // his speed in the runner's direction
        const behind = ((c.x - d.x) * c.vx + (c.z - d.z) * c.vz) / (dist * Math.hypot(c.vx, c.vz) || 1); // 1 = right behind him; a man coming from the side closes by his angle, not his speed
        if (behind > 0.7 && dist < bd && along > 4 && !d.move) { bd = dist; best = d; }
      }
      if (best && !front) ch = { c, d: best, gap0: bd, t0: sim.t, sc: 0, sd: 0, n: 0 };
    }
    if (ch && !ch.done) {
      if (b.carrier !== sim.players.indexOf(ch.c) || ch.c.state !== 'active' || ch.c.wrap || ch.c.trip) { ch.done = true; continue; }
      ch.sc += Math.hypot(ch.c.vx, ch.c.vz); ch.sd += Math.hypot(ch.d.vx, ch.d.vz); ch.n++;
      const why = ch.d.state !== 'active' ? ch.d.state : ch.d.move ? ch.d.move.type : ch.d.task?.type || '-';
      ch.why = ch.why || {}; ch.why[why] = (ch.why[why] || 0) + 1;
      if (sim.t - ch.t0 >= 1.5) { ch.lc = (ch.lc || 0) + Math.hypot(ch.c.vx, ch.c.vz) / ch.c.maxSpeed; ch.ln = (ch.ln || 0) + 1; }
      if (sim.t - ch.t0 >= 2.5) ch.done = true;
      ch.gap = Math.hypot(ch.d.x - ch.c.x, ch.d.z - ch.c.z); ch.dt = sim.t - ch.t0;
    }
  }
  if (ch && ch.dt > 1) for (const [k, v] of Object.entries(ch.why)) WHY[k] = (WHY[k] || 0) + v;
  if (ch && ch.dt > 1) chases.push({ dSpd: ch.c.r.speed - ch.d.r.speed, gapRate: (ch.gap - ch.gap0) / ch.dt, vc: ch.sc / ch.n, vd: ch.sd / ch.n, mc: ch.c.maxSpeed, md: ch.d.maxSpeed, late: ch.ln ? ch.lc / ch.ln : null, cpos: ch.c.pos, dpos: ch.d.pos });
}
const f = (x) => x.toFixed(2);
console.log(`${chases.length} open-field chases (carrier 12+ yds past the line, chaser behind within 8 yds), from ${N} plays`);
const bins = [[-99, -5], [-5, 0], [0, 5], [5, 10], [10, 20], [20, 99]];
for (const [lo, hi] of bins) {
  const g = chases.filter((c) => c.dSpd >= lo && c.dSpd < hi);
  if (!g.length) continue;
  const avg = (k) => g.reduce((s, c) => s + c[k], 0) / g.length;
  console.log(`speed rating gap ${String(lo).padStart(3)}..${String(hi).padEnd(3)}: n ${String(g.length).padStart(3)}  gap grows ${f(avg('gapRate'))} yd/s  carrier ${f(avg('vc'))} of ${f(avg('mc'))} top  chaser ${f(avg('vd'))} of ${f(avg('md'))} top`);
}
const all = (k) => chases.reduce((s, c) => s + c[k], 0) / (chases.length || 1);
console.log(`all: carrier runs at ${f(100 * all('vc') / all('mc'))}% of his top speed, chaser ${f(100 * all('vd') / all('md'))}%`);
const lt = chases.filter((c) => c.late !== null);
console.log(`after 1.5 s of the chase the carrier runs at ${f(100 * lt.reduce((s, c) => s + c.late, 0) / (lt.length || 1))}% of his top speed (n ${lt.length})`);
console.log('what the chaser is doing (ticks):', WHY);
