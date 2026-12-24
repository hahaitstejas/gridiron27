// Simulates franchise seasons headless and prints how the league drifts: `node tools/seasons.mjs [--years 15] [--seed 1]`.
// Every team is run by the CPU. Look for ratings, payroll, age or roster sizes that only go one way.
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { createOnlineLeague, advanceOnline } from '../src/franchise/onlineLeague.js';
import { payroll } from '../src/franchise/contracts.js';
import { teamRatings } from '../src/data/positions.js';

import { overall } from '../src/data/positions.js';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? +process.argv[i + 1] : d; };
const teams = generateLeagueRosters(defaultTeams(), 2027), f = createOnlineLeague(teams, { seed: arg('seed', 1) });
const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length), top = (a, n) => mean([...a].sort((x, y) => y - x).slice(0, n));
const champs = [];
function row() {
  const all = teams.flatMap((t) => t.roster), o = all.map((p) => p.ovr ?? overall(p)), tr = teams.map((t) => teamRatings(t).ovr), pay = teams.map((t) => payroll(t));
  const qb = all.filter((p) => p.pos === 'QB').map((p) => p.ovr ?? overall(p));
  console.log([f.year, `ovr ${mean(o).toFixed(1)}`, `90+ ${o.filter((v) => v >= 90).length}`, `99 ${o.filter((v) => v >= 99).length}`, `top22/team ${mean(teams.map((t) => top(t.roster.map((p) => p.ovr ?? overall(p)), 22))).toFixed(1)}`,
    `QB32 ${top(qb, 32).toFixed(1)}`, `team ${Math.min(...tr)}-${Math.max(...tr)}`, `age ${mean(all.map((p) => p.age)).toFixed(1)}`, `30+ ${(100 * all.filter((p) => p.age >= 30).length / all.length).toFixed(0)}%`,
    `roster ${Math.min(...teams.map((t) => t.roster.length))}-${Math.max(...teams.map((t) => t.roster.length))}`, `pay ${mean(pay).toFixed(0)} max ${Math.max(...pay).toFixed(0)} cap ${f.cap?.toFixed?.(0) ?? f.cap}`,
    `top pay ${Math.max(...all.map((p) => p.salary || 0)).toFixed(0)}`, `FA ${f.freeAgents?.length ?? 0}`].join('  '));
}
row();
for (let y = 0; y < arg('years', 15); y++) {
  const was = f.year;
  for (let k = 0; k < 40 && f.year === was; k++) advanceOnline(f, teams);
  if (f.year === was) { console.log('stuck in', f.phase, f.week); process.exit(1); }
  champs.push(f.history?.at(-1)?.champion);
  row();
}
console.log('champions', champs.join(' '), '·', new Set(champs).size, 'different; save', (JSON.stringify(f).length / 1e6).toFixed(1), 'MB');
