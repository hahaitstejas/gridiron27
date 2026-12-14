#!/usr/bin/env node
// Tackle mix (plan A0 / A13): headless CPU games; every tackle's style (sim/tackleStyle.js) with its share, yards after
// contact and approach angle. node tools/tacklemix.mjs [--games 6] [--quarter 15] [--seed 1]
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const G = arg('--games', 6), Q = arg('--quarter', 15), SEED = arg('--seed', 1);
const teams = generateLeagueRosters(defaultTeams(), 7);
const log = [];
const EV = { bigHit: 0, pushOut: 0, gangPush: 0, whiff: 0, fallForward: 0, hipDrag: 0, scrum: 0, brokenTackle: 0, deadLeg: 0, stumbleDown: 0, strip: 0, wrap: 0, truck: 0, hurdle: 0, safetyWrestle: 0, stiffWin: 0, stiffLose: 0, pancake: 0, blockerDown: 0, ballKicked: 0, puntCheck: 0, fgDoink: 0, fieldGoal: 0, fgMiss: 0, lateThrow: 0, interception: 0, trip: 0, tripSave: 0 };
for (let g = 0; g < G; g++) {
  const s = new GameSession({ teams: [teams[(g * 3) % 32], teams[(g * 3 + 7) % 32]], settings: { quarterMinutes: Q }, humanTeam: null, seed: SEED * 1000 + g, fast: true });
  let last = null, ticks = 0;
  while (s.state !== 'over' && ticks < 4e6) {
    s.tick(1 / 60, null); ticks++;
    for (const e of s.events) {
      if (e.type in EV) EV[e.type]++;
    }
    if (s.sim !== last) { if (last?.tackleLog) log.push(...last.tackleLog); last = s.sim; }
  }
  if (last?.tackleLog) log.push(...last.tackleLog);
}
const by = {};
for (const e of log) {
  const b = (by[e.style] ||= { n: 0, yac: 0, closed: 0, ang: {}, all: [] });
  b.n++; if (e.yac != null) { b.yac += e.yac; b.closed++; b.all.push(e.yac); b.post = (b.post || 0) + e.post; }
  b.ang[e.angle || '?'] = (b.ang[e.angle || '?'] || 0) + 1;
}
console.log(`${log.length} tackles in ${G} games (${(log.length / G).toFixed(1)} a game)`);
console.log('style      share   yac   median  post  angles   (post = yards from this tackle starting to the spot)');
const med = (a) => { const q = [...a].sort((x, y) => x - y); return q.length ? q[q.length >> 1] : 0; };
for (const [k, b] of Object.entries(by).sort((a, c) => c[1].n - a[1].n)) {
  const ang = Object.entries(b.ang).map(([a, n]) => `${a} ${Math.round((n / b.n) * 100)}%`).join(' ');
  console.log(`${k.padEnd(9)} ${((b.n / log.length) * 100).toFixed(1).padStart(5)}%  ${(b.closed ? b.yac / b.closed : 0).toFixed(2).padStart(5)}  ${med(b.all).toFixed(2).padStart(5)}  ${(b.closed ? b.post / b.closed : 0).toFixed(2).padStart(5)}  ${ang}`);
}
const all = log.filter((e) => e.yac != null);
for (const [k, b] of Object.entries(by)) { const g = log.filter((e) => e.style === k).map((e) => e.gap).sort((a, c) => a - c); console.log(`gap ${k.padEnd(9)} median ${g[g.length >> 1].toFixed(2)} p90 ${g[Math.floor(g.length * 0.9)].toFixed(2)}`); }
console.log(`all yac ${(all.reduce((a, e) => a + e.yac, 0) / (all.length || 1)).toFixed(2)} yd`);
// EA10: yards after contact by the runner's build.
for (const [lo, hi, nm] of [[0, 0.25, 'slim'], [0.25, 0.5, 'mid'], [0.5, 2, 'big']]) { const g = all.filter((e) => e.bulk >= lo && e.bulk < hi); console.log(`yac ${nm.padEnd(4)} ${(g.reduce((a, e) => a + e.yac, 0) / (g.length || 1)).toFixed(2)} yd (${g.length})`); }
console.log(`finished by a second man (wraps / trips): ${log.filter((e) => e.fin != null).length} (${(log.filter((e) => e.fin != null).length / G).toFixed(1)} a game)`); // EA8
const open = log.filter((e) => e.yac == null).length;
const perCarrier = new Map(); for (const e of log) { const k = e.x0 + ':' + e.carrier; perCarrier.set(k, (perCarrier.get(k) || 0) + 1); }
console.log('per game: ' + Object.entries(EV).map(([k, n]) => `${k} ${(n / G).toFixed(1)}`).join(', '));
console.log(`open entries ${open}, repeats ${[...perCarrier.values()].filter((n) => n > 1).length}`);
