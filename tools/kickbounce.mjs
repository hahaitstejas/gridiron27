#!/usr/bin/env node
// Kick bounces (plan CK1): headless CPU games; for every kick that hits the turf, how far it went along and across the
// field from its first bounce until someone touched it or it died. node tools/kickbounce.mjs [--games 8] [--seed 1] [--squib 1]
// (--squib 1 turns every deep kickoff into a squib.)
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const G = arg('--games', 8), SEED = arg('--seed', 1), SQUIB = arg('--squib', 0);
const teams = generateLeagueRosters(defaultTeams(), 7);
const by = {};
for (let g = 0; g < G; g++) {
  const s = new GameSession({ teams: [teams[(g * 3) % 32], teams[(g * 3 + 7) % 32]], settings: { quarterMinutes: 15 }, humanTeam: null, seed: SEED * 1000 + g, fast: true });
  let cur = null, ticks = 0;
  const done = () => { if (cur?.land) (by[cur.style] ||= []).push(cur); cur = null; };
  while (s.state !== 'over' && ticks < 4e6) {
    s.tick(1 / 60, null); ticks++;
    const sim = s.sim, b = sim?.ball, k = sim?.kick;
    if (SQUIB && sim?.offPlay?.type === 'kickoff' && sim.offPlay.kick !== 'onside' && sim.offPlay.kick !== 'squib' && !k?.launched) sim.offPlay = { ...sim.offPlay, kick: 'squib' };
    // DC10: loose balls (fumbles, muffs) too: from where it came loose to where someone fell on it.
    if (b?.state === 'loose' && !k && sim.stats.fumbleBy !== undefined) {
      if (!cur || cur.sim !== sim || cur.style !== 'loose') { done(); cur = { sim, style: 'loose', land: { x: b.x, z: b.z, line: Math.atan2(b.vz, b.vx) } }; }
      cur.end = { x: b.x, z: b.z }; continue;
    }
    if (!k || !b || b.state !== 'kick') { if (cur) done(); continue; }
    if (!cur || cur.sim !== sim) { done(); cur = { sim, style: b.pooch ? 'pooch' : k.style || k.type }; }
    if (b.bounces > 0 && !cur.land) cur.land = { x: b.x, z: b.z, line: cur.line };
    if (!b.bounces) cur.line = Math.atan2(b.vz, b.vx);
    if (cur.land) cur.end = { x: b.x, z: b.z };
  }
  done();
}
console.log('style    n    along  across  worst-across  (yds after the first bounce)');
for (const [st, a] of Object.entries(by)) {
  const r = a.map((c) => { const dx = c.end.x - c.land.x, dz = c.end.z - c.land.z, u = Math.cos(c.land.line), v = Math.sin(c.land.line);
    return { al: dx * u + dz * v, ac: Math.abs(-dx * v + dz * u) }; });
  const m = (f) => (r.reduce((t, q) => t + f(q), 0) / r.length).toFixed(1);
  console.log(st.padEnd(8), String(r.length).padStart(3), m((q) => q.al).padStart(7), m((q) => q.ac).padStart(7), Math.max(...r.map((q) => q.ac)).toFixed(1).padStart(10));
}
