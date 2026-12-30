// The contact lab's fixed hits (tools/contactlab.mjs measures them, tools/shots/contact-film.mjs films them).
// Runs in Node and, through the dev server, in the browser.
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { integrate, moveDir, resolveCollisions } from '../src/sim/movement.js';
import { updateTackles, startMove, updateMoves } from '../src/sim/tackling.js';
import { updateAnimations } from '../src/sim/anim.js';

const teams = generateLeagueRosters(defaultTeams(), 7);
const offPlay = listOffPlays().find((p) => p.type === 'run'), defPlay = listDefPlays()[0];

// Tacklers: `at` = degrees around the runner (0 = dead ahead), `speed` yd/s, `dist` = how far off he starts.
const T = (at, speed = 5, more = {}) => ({ at, speed, dist: 2, bulk: 0.35, ...more });
export const SCENARIOS = {
  'head-on': { tacklers: [T(0)] },
  'head-on fast': { tacklers: [T(0, 8)] },
  'head-on set': { tacklers: [T(0, 1)] },
  side: { tacklers: [T(70, 8)] },
  behind: { tacklers: [T(180, 9, { dist: 1.3 })] },
  low: { tacklers: [T(0, 6, { move: 'hitstick', low: true })] },
  'hit stick': { tacklers: [T(0, 7, { move: 'hitstick' })] },
  'big hit': { tacklers: [T(30, 8, { move: 'hitstick', bulk: 0.95 })] },
  'big on small': { bulk: 0.05, tacklers: [T(0, 6, { bulk: 0.95 })] },
  'small on big': { bulk: 0.95, tacklers: [T(0, 6, { bulk: 0.05 })] },
  'two, front and side': { tacklers: [T(0), T(90, 6, { dist: 3 })] },
  'two, both sides': { tacklers: [T(75, 6), T(-75, 6)] },
  'two, front and behind': { tacklers: [T(0), T(180, 9)] },
};

/** A runner meeting a man on the turf, or a tackler who misses and goes to the ground in front of him (`whiff`: his aim is way off). `lying` = the way his head points. */
export const DOWN_MEN = {
  'missed hit stick': { whiff: true, tacklers: [T(14, 6, { dist: 3, move: 'hitstick' })] },
  'missed dive': { whiff: true, tacklers: [T(20, 7, { dist: 3, move: 'tackle_dive' })] },
  'over his legs': { tacklers: [T(0, 0, { dist: 4.5, lying: 90 })] },
  'into his trunk': { tacklers: [T(-9, 0, { dist: 4.5, lying: 90 })] },
};

/** A passer standing still in the pocket (a sack must show contact, the owner, Dec 23). */
export const SACKS = {
  'sack, dive': { still: true, tacklers: [T(20, 5, { dist: 3, move: 'tackle_dive', moveAt: 2.2 })] },
  'sack, dive from behind': { still: true, tacklers: [T(160, 6, { dist: 3, move: 'tackle_dive', moveAt: 2.2 })] },
  'sack, on his feet': { still: true, tacklers: [T(0, 5, { dist: 3 })] },
  'sack, from the side': { still: true, tacklers: [T(90, 6, { dist: 3 })] },
  'sack, hit stick': { still: true, tacklers: [T(150, 7, { dist: 3, move: 'hitstick' })] },
};

const neutral = (p, bulk) => {
  for (const k of Object.keys(p.r)) p.r[k] = 75;
  Object.assign(p, { bulk, height: 2.03, traits: [], maxSpeed: 8.9, accel: 11.25, agil: 1.15, fatigue: 0, energy: 1 });
};

// How much a tackler leads the runner: not at all from dead ahead (he comes to him: a full lead had him running away from the hit).
const lead = (t) => 1 - Math.max(0, Math.cos((t.at * Math.PI) / 180));
/** A scene: {sim, c (the runner), ds (tacklers), step()}. One step = one sim tick. */
export function makeScene(sc, seed) {
  sc = { ...sc, tacklers: sc.tacklers.map((t) => ({ ...t })) };
  const sim = new PlaySim({ rng: new RNG(seed), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay, defPlay, humanTeam: null });
  sim.snap();
  for (const p of sim.players) Object.assign(p, { state: 'down', downT: 1e9, x: -40, z: (p.id - 11) * 2, vx: 0, vz: 0, task: null, engagement: null });
  const c = sim.players.find((p) => p.team === 0 && p.slot === 'RB') || sim.offense()[0];
  c.r = { ...c.r }; neutral(c, sc.bulk ?? 0.35);
  Object.assign(c, { state: 'active', x: 0, z: 0, vx: 7, vz: 0, facing: 0 });
  Object.assign(sim.ball, { state: 'held', carrier: c.id });
  sim.ballLiveRun = !sc.still;
  if (sc.still) Object.assign(c, { vx: 0, task: { type: 'qb_pass' } });
  const ds = sc.tacklers.map((t, i) => {
    const d = sim.defense()[i];
    d.r = { ...d.r }; neutral(d, t.bulk);
    const a = (t.at * Math.PI) / 180, x = Math.cos(a) * t.dist, z = Math.sin(a) * t.dist;
    // Lead the runner a little so a man from the side or behind meets him.
    const hx = (sc.still ? 0 : 7) * lead(t) * (t.dist / Math.max(t.speed, 6)) - x, hz = -z, l = Math.hypot(hx, hz) || 1;
    Object.assign(d, { state: 'active', x, z, vx: (hx / l) * t.speed, vz: (hz / l) * t.speed, facing: Math.atan2(hz, hx), spec: t });
    if (t.lying != null) { const l = (t.lying * Math.PI) / 180; Object.assign(d, { state: 'down', downT: 1e9, anim: 'down', vx: Math.cos(l) * 2, vz: Math.sin(l) * 2, facing: l }); }
    return d;
  });

  if (sc.whiff) sim.rng.gauss = () => 3;

  const step = () => {
    for (const p of sim.players) { p.px = p.x; p.pz = p.z; p.pfacing = p.facing; }
    if (sim.state !== 'live') { sim.t += STEP; sim.events.length = 0; for (const p of sim.players) p.animT += STEP; updateAnimations(sim, STEP); return; }
    sim.t += STEP; sim.events.length = 0;
    for (const p of sim.players) {
      p.animT += STEP; if (p.tackleCd > 0) p.tackleCd -= STEP;
      if (p.state === 'stumble' && (p.stumbleT -= STEP) <= 0) { p.state = 'active'; p.speedCap = 1; }
    }
    if (c.wrap) { const w = c.wrap, k = w.grips ? w.speed : w.speed * (1 - 0.5 * Math.min(1, w.t / w.dur)); c.desired.x = w.dx * k; c.desired.z = w.dz * k; }
    else if (c.trip) moveDir(c, c.trip.dx, c.trip.dz, 0.4);
    else moveDir(c, 1, 0, sc.still ? 0 : 0.8);
    if (c.state === 'active' || c.state === 'stumble') { integrate(c, STEP); sim.bodyTrip(c, true); }
    for (const d of ds) {
      if (d.state === 'down' || d.state === 'tackled') { if (d.wrapOn == null) { d.vx *= 0.85; d.vz *= 0.85; d.x += d.vx * STEP; d.z += d.vz * STEP; } continue; }
      if (d.spec.move && !d.spec.started && Math.hypot(d.x - c.x, d.z - c.z) < (d.spec.moveAt || 1.6)) {
        d.spec.started = startMove(sim, d, d.spec.move);
        if (d.move) d.move.low = !!d.spec.low;
      }
      const eta = Math.min(0.6, Math.hypot(c.x - d.x, c.z - d.z) / (d.spec.speed + 4)); // lead him, like a pursuit angle
      moveDir(d, c.x + c.vx * eta * lead(d.spec) - d.x, c.z + c.vz * eta * lead(d.spec) - d.z, d.spec.speed / 8.9);
      integrate(d, STEP);
    }
    for (const d of ds) if (d.spec.started) d.spec.started = 'done';
    updateMoves(sim, STEP);
    resolveCollisions([c, ...ds]);
    updateTackles(sim, STEP);
    sim.updateTackledCarrier(STEP);
    updateAnimations(sim, STEP);
  };
  return { sim, c, ds, step };
}
