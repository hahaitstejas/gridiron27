#!/usr/bin/env node
// A few gameplay measurements in headless CPU games (plan rows GB8 / GC2 / GD7 / GD10):
// back-shoulder throws, fumbles by ball arm vs the hit, zone runs with / without a combo block, sacks by the line's pass blocking.
// node tools/rowcheck.mjs [--games 12] [--quarter 15] [--seed 1]
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const G = arg('--games', 12), Q = arg('--quarter', 15), SEED = arg('--seed', 1);
const teams = generateLeagueRosters(defaultTeams(), 7);
const bs = { n: 0, cmp: 0, int: 0 }, fum = { inside: 0, outside: 0 }, zone = { combo: [0, 0], none: [0, 0] }, line = [];
for (let g = 0; g < G; g++) {
  const tm = [teams[(g * 3) % 32], teams[(g * 3 + 7) % 32]];
  const s = new GameSession({ teams: tm, settings: { quarterMinutes: Q }, humanTeam: null, seed: SEED * 1000 + g, fast: true });
  const sacks = [0, 0], drops = [0, 0];
  let last = null, ticks = 0, combo = false;
  const done = (sim) => {
    const r = sim.result; if (!r || sim.isKick) return;
    if (sim.backShoulder != null && r.passAttempt) { bs.n++; if (r.complete) bs.cmp++; if (r.interception) bs.int++; }
    if (sim.offPlay?.type === 'pass') { drops[sim.offIdx]++; if (r.sack) sacks[sim.offIdx]++; }
    if (sim.offPlay?.run?.scheme === 'zone' && !r.passAttempt) { const z = combo ? zone.combo : zone.none; z[0]++; z[1] += r.yards; }
  };
  while (s.state !== 'over' && ticks < 4e6) {
    s.tick(1 / 60, null); ticks++;
    const sim = s.sim;
    if (sim !== last) { if (last) done(last); last = sim; combo = false; }
    if (sim && !combo && sim.players.some((p) => p.task?.combo)) combo = true;
    for (const e of s.events) {
      if (e.type !== 'fumble' || e.by == null || !sim) continue;
      const c = sim.players[e.player], d = sim.players[e.by];
      if (!c || !d) continue;
      const right = Math.sin(c.facing) * (d.x - c.x) - Math.cos(c.facing) * (d.z - c.z) < 0; // the hit comes from his right
      fum[(c.ballArm || 1) === (right ? 1 : -1) ? 'inside' : 'outside']++; // 'inside' = the ball on the side of the hit
    }
  }
  if (last) done(last);
  for (const t of [0, 1]) {
    const ol = ['LT', 'LG', 'C', 'RG', 'RT'].map((k) => tm[t].roster.find((p) => p.id === tm[t].depth[k]?.[0])).filter(Boolean);
    const pbk = ol.length ? ol.reduce((a, p) => a + (p.ratings?.passBlock || 0), 0) / ol.length : 0;
    line.push({ pbk, rate: sacks[t] / Math.max(1, drops[t]) });
  }
}
console.log(`back-shoulder throws ${bs.n}: cmp ${Math.round(100 * bs.cmp / Math.max(1, bs.n))}%, int ${bs.int}`);
console.log(`fumbles forced: ball on the side of the hit ${fum.inside}, away from it ${fum.outside}`);
console.log(`zone runs: with a combo ${zone.combo[0]} at ${(zone.combo[1] / Math.max(1, zone.combo[0])).toFixed(2)} ypc, without ${zone.none[0]} at ${(zone.none[1] / Math.max(1, zone.none[0])).toFixed(2)}`);
line.sort((a, b) => a.pbk - b.pbk);
const half = (a) => (100 * a.reduce((x, l) => x + l.rate, 0) / Math.max(1, a.length)).toFixed(1);
const h = line.length >> 1;
console.log(`sack rate: weaker pass-blocking lines (avg PBK ${(line.slice(0, h).reduce((a, l) => a + l.pbk, 0) / h).toFixed(0)}) ${half(line.slice(0, h))}%, stronger (${(line.slice(h).reduce((a, l) => a + l.pbk, 0) / (line.length - h)).toFixed(0)}) ${half(line.slice(h))}%`);
