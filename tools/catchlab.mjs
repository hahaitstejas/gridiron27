#!/usr/bin/env node
// Catches in traffic, one receiver and one defender (all ratings 75): how often he holds on, by what the defender is doing.
//   node tools/catchlab.mjs [reps]
import { RNG } from '../src/core/rng.js';
import { STEP, GRAVITY } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { sees } from '../src/sim/passing.js';

const teams = generateLeagueRosters(defaultTeams(), 7);
const offPlay = listOffPlays().find((p) => p.type === 'pass' && !p.screen), defPlay = listDefPlays()[0];
const T = 0.8;

/**
 * The ball reaches a man standing 0.4 yd behind its spot (0, 0) from a passer 12 yards back at -x. spec.def = null (alone) or { at: degrees around him (180 = the
 * ball's side), speed: yd/s, time: s after the ball that he gets there, blind: back to the ball, r: ratings, bulk, height }; spec.high = a high ball; spec.mash = the user taps Y over and over.
 */
export function rep(spec, seed) {
  const sim = new PlaySim({ rng: new RNG(seed), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -10, ballZ: 0, offPlay, defPlay, humanTeam: null, penaltyRate: spec.flags ?? 0 });
  sim.snap();
  const wr = sim.offense().find((p) => p.task?.type === 'route');
  for (const p of sim.players) Object.assign(p, { state: 'down', downT: 1e9, x: -45, z: (p.id - 11) * 2, vx: 0, vz: 0, task: null, engagement: null });
  const man = (p, o) => { p.r = { ...p.r }; for (const k in p.r) p.r[k] = 75; Object.assign(p.r, o.r); return Object.assign(p, { state: 'active', bulk: 0.3, height: 2.03, traits: [], maxSpeed: 9, energy: 1, fatigue: 0, ...o, r: p.r }); };
  const r = man(wr, { x: 0.4, z: 0, vx: 0, vz: 0, facing: Math.PI, task: { type: 'catch' }, ...spec.rec });
  const qb = sim.bySlot(0, 'QB'), s = spec.def;
  qb.x = -12; qb.z = 0;
  let d = null;
  if (s) {
    const a = (s.at * Math.PI) / 180, l = 0.95 + (s.speed || 0) * (T + (s.time || 0));
    const { at, speed, time, blind, ...o } = s;
    d = man(sim.defense()[0], { x: 0.4 + Math.cos(a) * l, z: Math.sin(a) * l, vx: -Math.cos(a) * (speed || 0), vz: -Math.sin(a) * (speed || 0), ...o });
    d.facing = blind ? 0 : Math.PI;
    d.face = { x: blind ? 50 : -50, z: d.z };
    d.desired.x = d.vx; d.desired.z = d.vz;
  }
  const y = 1.35 + (spec.high ? 0.7 : 0);
  Object.assign(sim.ball, { state: 'air', kind: 'bullet', x: -12, z: 0, y: 2, t: 0, T, vx: 12 / T, vz: 0, vy: (y - 2 + 0.5 * GRAVITY * T * T) / T, target: { x: 0, z: 0 },
    intended: r.id, thrower: qb.id, carrier: -1, resolved: false, tipped: false, place: null, catchType: null, off: 0, tried: new Set(), swatT: new Map(), pickT: new Map(), eyes: new Map(), hits: new Map() });
  sim.passThrown = true; sim.releaseT = sim.t;
  const out = { events: [], force: 0, saw: false };
  while (sim.t - sim.releaseT < T + 1.2 && sim.state === 'live') {
    if (spec.mash && Math.round(sim.t / STEP) % 8 === 0) sim.ball.pickT.set(d.id, sim.t);
    sim.tick(STEP, null);
    if (d && sim.ball.state === 'air' && !sim.ball.tipped) out.saw = sees(sim, d);
    for (const e of sim.events) { out.events.push(e.type); if (e.type === 'contact') out.force ||= e.force; }
  }
  const has = (t) => out.events.includes(t);
  return Object.assign(out, { caught: has('catch') && !has('jarred'), int: has('interception'), drop: has('drop'), jarred: has('jarred'), dpi: !!sim.fouls?.some((f) => f.type === 'dpi'), x: r.x });
}

export const share = (spec, n = 400, what = 'caught') => { let k = 0; for (let i = 0; i < n; i++) if (rep(spec, 1000 + i)[what]) k++; return k / n; };

if (process.argv[1]?.endsWith('catchlab.mjs')) {
  const n = +process.argv[2] || 1000, hit = (speed, time, more) => ({ def: { at: 0, speed, time, blind: true, ...more } });
  const rows = {
    alone: {},
    'beside him, sees the ball': { def: { at: 90 } }, 'beside him, back to it': { def: { at: 90, blind: true } },
    'in front of him, sees it': { def: { at: 180 } }, 'behind him, sees it': { def: { at: 0 } },
    'high ball, 4 in taller': { high: true, def: { at: 90, height: 2.14 } }, 'high ball, 4 in shorter': { high: true, def: { at: 90, height: 1.92 } },
    'stronger (95 / 55)': { rec: { r: { strength: 55 } }, def: { at: 90, r: { strength: 95 } } }, 'weaker (55 / 95)': { rec: { r: { strength: 95 } }, def: { at: 90, r: { strength: 55 } } },
    'light hit as it arrives (3 yd/s)': hit(3, 0), 'same hard hit, eyes on the ball': hit(9, 0, { blind: false }), 'big hit as it arrives (9)': hit(9, 0), 'big heavy hit (9, 250 lb)': hit(9, 0, { bulk: 0.5, r: { hitPower: 95 } }),
    'big hit 0.1 s after': hit(9, 0.1), 'big hit 0.2 s after': hit(9, 0.2), 'big hit 0.4 s after': hit(9, 0.4), 'big hit 0.25 s before': hit(9, -0.25),
  };
  for (const [k, spec] of Object.entries(rows)) {
    const a = Array.from({ length: n }, (_, i) => rep(spec, 1000 + i)), pc = (f) => `${(100 * a.filter((q) => q[f]).length / n).toFixed(0)}%`.padStart(4);
    console.log(k.padEnd(36), 'caught', pc('caught'), ' picked', pc('int'), ' knocked loose', pc('jarred'), ' dropped', pc('drop'), ' force', (a.reduce((t, q) => t + q.force, 0) / n).toFixed(2));
  }
}
