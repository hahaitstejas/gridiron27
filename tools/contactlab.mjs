#!/usr/bin/env node
// Contact lab: the same fixed hits with no game around them, so tackle rules can be compared before and after.
//   node tools/contactlab.mjs [--n 400] [--only <regex>]
// Every rating is 75 and both men are the same size unless the scenario says so. Columns: down = % he goes down,
// first = % down from the first contact alone (no wrap), wrap = % wrapped up, broke = % he gets away, kept = share of
// his speed 0.2 s after contact, yac = mean yards gained after contact (goal direction; negative = driven back).
// shortcut: no planted foot yet (the sim has none); add that scenario with the balance work.
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { integrate, moveDir, resolveCollisions } from '../src/sim/movement.js';
import { updateTackles, startMove, updateMoves } from '../src/sim/tackling.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg('--n', 400), ONLY = arg('--only', '');
const teams = generateLeagueRosters(defaultTeams(), 7);
const offPlay = listOffPlays().find((p) => p.type === 'run'), defPlay = listDefPlays()[0];

// Tacklers: `at` = degrees around the runner (0 = dead ahead), `speed` yd/s, `dist` = how far off he starts.
const T = (at, speed = 5, more = {}) => ({ at, speed, dist: 2, bulk: 0.35, ...more });
const SCENARIOS = {
  'head-on': { tacklers: [T(0)] },
  'head-on fast': { tacklers: [T(0, 8)] },
  'head-on set': { tacklers: [T(0, 1)] },
  side: { tacklers: [T(70, 8)] },
  behind: { tacklers: [T(180, 9, { dist: 1.3 })] },
  low: { tacklers: [T(0, 6, { move: 'hitstick', low: true })] },
  'hit stick': { tacklers: [T(0, 7, { move: 'hitstick' })] },
  'big on small': { bulk: 0.05, tacklers: [T(0, 6, { bulk: 0.95 })] },
  'small on big': { bulk: 0.95, tacklers: [T(0, 6, { bulk: 0.05 })] },
  'two, front and side': { tacklers: [T(0), T(90, 6, { dist: 3 })] },
  'two, both sides': { tacklers: [T(75, 6), T(-75, 6)] },
  'two, front and behind': { tacklers: [T(0), T(180, 9)] },
};

const neutral = (p, bulk) => {
  for (const k of Object.keys(p.r)) p.r[k] = 75;
  Object.assign(p, { bulk, height: 2.03, traits: [], maxSpeed: 8.9, accel: 11.25, agil: 1.15, fatigue: 0, energy: 1 });
};

function run(sc, seed) {
  const sim = new PlaySim({ rng: new RNG(seed), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay, defPlay, humanTeam: null });
  sim.snap();
  for (const p of sim.players) Object.assign(p, { state: 'down', downT: 1e9, x: -40, z: (p.id - 11) * 2, vx: 0, vz: 0, task: null, engagement: null });
  const c = sim.players.find((p) => p.team === 0 && p.slot === 'RB') || sim.offense()[0];
  c.r = { ...c.r }; neutral(c, sc.bulk ?? 0.35);
  Object.assign(c, { state: 'active', x: 0, z: 0, vx: 7, vz: 0, facing: 0 });
  Object.assign(sim.ball, { state: 'held', carrier: c.id });
  sim.ballLiveRun = true;
  const ds = sc.tacklers.map((t, i) => {
    const d = sim.defense()[i];
    d.r = { ...d.r }; neutral(d, t.bulk);
    const a = (t.at * Math.PI) / 180, x = Math.cos(a) * t.dist, z = Math.sin(a) * t.dist;
    // Lead the runner a little so a man from the side or behind meets him.
    const hx = 7 * (t.dist / Math.max(t.speed, 6)) - x, hz = -z, l = Math.hypot(hx, hz) || 1;
    Object.assign(d, { state: 'active', x, z, vx: (hx / l) * t.speed, vz: (hz / l) * t.speed, facing: Math.atan2(hz, hx), spec: t });
    return d;
  });

  let contact = null, kept = null, wrapped = false, broke = false, first = false, x = 0;
  for (let i = 0; i < 240 && sim.state === 'live'; i++) {
    sim.t += STEP; sim.events.length = 0;
    for (const p of sim.players) {
      p.animT += STEP; if (p.tackleCd > 0) p.tackleCd -= STEP;
      if (p.state === 'stumble' && (p.stumbleT -= STEP) <= 0) { p.state = 'active'; p.speedCap = 1; }
    }
    if (c.wrap) { const w = c.wrap, k = w.speed * (1 - 0.5 * Math.min(1, w.t / w.dur)); c.desired.x = w.dx * k; c.desired.z = w.dz * k; }
    else if (c.trip) moveDir(c, c.trip.dx, c.trip.dz, 0.4);
    else moveDir(c, 1, 0, 0.8);
    if (c.state === 'active') integrate(c, STEP);
    for (const d of ds) {
      if (d.state === 'down' || d.state === 'tackled') { if (d.wrapOn == null) { d.vx *= 0.85; d.vz *= 0.85; d.x += d.vx * STEP; d.z += d.vz * STEP; } continue; }
      if (d.spec.move && !d.spec.started && Math.hypot(d.x - c.x, d.z - c.z) < 1.6) {
        d.spec.started = startMove(sim, d, d.spec.move);
        if (d.move) d.move.low = !!d.spec.low;
      }
      const eta = Math.min(0.6, Math.hypot(c.x - d.x, c.z - d.z) / (d.spec.speed + 4)); // lead him, like a pursuit angle
      moveDir(d, c.x + c.vx * eta - d.x, c.z + c.vz * eta - d.z, d.spec.speed / 8.9);
      integrate(d, STEP);
    }
    for (const d of ds) if (d.spec.started) d.spec.started = 'done';
    updateMoves(sim, STEP);
    resolveCollisions([c, ...ds]);
    updateTackles(sim, STEP);
    sim.updateTackledCarrier(STEP);
    for (const e of sim.events) {
      if (e.type === 'wrap') wrapped = true;
      if (e.type === 'brokenTackle') broke = true;
    }
    if (!contact && ds.some((d) => d.tackleCd > 0)) {
      contact = { t: sim.t, x: c.x, v: 7 };
      first = !wrapped && c.state === 'tackled';
    }
    if (contact && kept === null && sim.t - contact.t >= 0.2) kept = Math.hypot(c.vx, c.vz) / contact.v;
    x = c.x;
    if (contact && !c.wrap && !c.trip && c.state === 'active' && sim.t - contact.t > 1) break; // he got away
  }
  for (const d of ds) delete d.spec;
  const down = c.state === 'down' || c.state === 'tackled' || sim.state !== 'live';
  return { hit: !!contact, down, first, wrapped, broke: broke || (contact && !down), kept: kept ?? 0, yac: contact && down ? x - contact.x : null };
}

const same = (a) => JSON.stringify(run(SCENARIOS[a], 1));
if (same('head-on') !== same('head-on')) throw new Error('same seed gave a different result');

console.log(`${N} tries each`);
console.log('scenario                 down  first  wrap  broke  kept    yac   no-contact');
for (const [name, sc] of Object.entries(SCENARIOS)) {
  if (ONLY && !new RegExp(ONLY).test(name)) continue;
  const all = [];
  for (let i = 0; i < N; i++) all.push(run({ ...sc, tacklers: sc.tacklers.map((t) => ({ ...t })) }, 1000 + i));
  const rs = all.filter((r) => r.hit), n = rs.length || 1;
  const pct = (f) => `${Math.round((100 * rs.filter(f).length) / n)}%`.padStart(5);
  const yac = rs.filter((r) => r.yac != null);
  console.log(`${name.padEnd(23)}${pct((r) => r.down)}  ${pct((r) => r.first)} ${pct((r) => r.wrapped)}  ${pct((r) => r.broke)}  ${(rs.reduce((a, r) => a + r.kept, 0) / n).toFixed(2)}  ${(yac.reduce((a, r) => a + r.yac, 0) / (yac.length || 1)).toFixed(2).padStart(5)}   ${all.length - rs.length}`);
}
