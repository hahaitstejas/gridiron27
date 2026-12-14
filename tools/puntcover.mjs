#!/usr/bin/env node
// Punt coverage at the catch: how many cover men are near the returner when the ball comes down, the hang time and
// distance. node tools/puntcover.mjs [--n 300] [--human] [--wind 5]  (wind yd/s along the punt: + tail, - head)
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const N = arg('--n', 300), human = process.argv.includes('--human'), wind = arg('--wind', 0);
const teams = generateLeagueRosters(defaultTeams(), 2027);
let big = 0, tds = 0, n = 0, near3 = 0, near5 = 0, near10 = 0, hang = 0, dist = 0, ret = 0, retN = 0, fair = 0, launchT = 0;
for (let i = 0; i < N; i++) {
  const sim = new PlaySim({ rng: new RNG(9100 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -15, ballZ: 0,
    offPlay: getOffPlay('st_punt'), defPlay: getDefPlay('st_punt_return'), humanTeam: human ? 1 : null, camDir: -1, weather: wind ? { type: 'clear', wind: { x: wind, z: 0 }, time: 'day' } : undefined });
  sim.snap();
  const f = emptyFrame();
  let k = 0, caught = false, startX = 0, endX = null;
  while (!sim.finished && k < 3000) {
    sim.tick(STEP, human ? f : null); k++;
    const b = sim.ball;
    if (sim.kick?.launched && !launchT) {}
    if (!caught && b.state === 'held' && sim.kick?.launched) {
      const c = sim.players[b.carrier];
      if (!c || c.team !== 1) break;
      caught = true; n++;
      hang += b.t || 0; dist += c.x - (-15);
      let a = 0, bb = 0, cc = 0;
      for (const p of sim.players) if (p.team === 0 && p.state === 'active') { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < 3) a++; if (d < 5) bb++; if (d < 10) cc++; }
      near3 += a; near5 += bb; near10 += cc; startX = c.x;
    }
    if (caught && b.state === 'held' && sim.players[b.carrier]?.team === 1) endX = sim.players[b.carrier].x;
  }
  const fc = sim.players.some((p) => p.fairCatch); if (caught && !fc && endX != null) { const y = startX - endX; ret += y; retN++; if (y >= 20) big++; if (y >= 60) tds++; }
  if (sim.players.some((p) => p.fairCatch)) fair++;
}
const r = (x) => (x / Math.max(1, n)).toFixed(2);
console.log(`catches ${n}/${N}  hang ${r(hang)} s  punt ${r(dist)} yds  cover men within 3 yds ${r(near3)}, 5 yds ${r(near5)}, 10 yds ${r(near10)}  fair ${fair}  returns ${retN} avg ${(ret / Math.max(1, retN)).toFixed(1)} yds, 20+ ${big}, 60+ ${tds}`);
