#!/usr/bin/env node
// Y12: logs every CPU fourth-down decision in full headless games (go / punt / FG) next to what the win-prob table
// (playcaller.js fourthDecision) recommends for that spot, by distance and field position. No game change.
//   node tools/fourthlog.mjs [--games 12] [--quarter 15] [--seed 1] [--verbose]
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession } from '../src/game/session.js';
import { Match } from '../src/game/match.js';
import { fourthDecision } from '../src/ai/playcaller.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg('games', 12), quarter = +arg('quarter', 15), seed0 = +arg('seed', 1), verbose = process.argv.includes('--verbose');
const teams = generateLeagueRosters(defaultTeams(), 2027);
const rows = [];
const orig = Match.prototype.applyResult;
Match.prototype.applyResult = function (r, ...rest) {
  if (this.phase === 'scrimmage' && this.down === 4) {
    const team = this.possession, toGo = Math.round(this.toGo), yl = this.yardLine;
    const rec = fourthDecision(this, team, this.teams?.[team]?.coach?.aggr ?? 0).choice;
    const did = r.kickType === 'punt' ? 'punt' : r.kickType === 'fg' ? 'fg' : 'go';
    const diff = this.score[team] - this.score[1 - team], clock = this.clock; // before the play
    const out = orig.call(this, r, ...rest);
    const made = did === 'go' ? (this.possession === team && this.down === 1) || (this.score[team] > 0 && r.touchdown) : did === 'fg' ? !!(r.fgGood ?? r.made) : null;
    rows.push({ q: this.quarter, toGo, yl, did, rec, made, diff, clock });
    return out;
  }
  return orig.call(this, r, ...rest);
};
for (let g = 0; g < N; g++) {
  const s = new GameSession({ teams: [teams[(g * 5) % 32], teams[(g * 11 + 7) % 32]], settings: { quarterMinutes: quarter, accelClock: 20 }, humanTeam: null, seed: seed0 + g * 977, fast: true });
  for (let t = 0; s.state !== 'over' && t < 60 * 60 * 120; t++) s.tick(STEP, null);
}
const pct = (a, b) => (b ? `${(100 * a / b).toFixed(0)}%` : '-');
const n = rows.length;
console.log(`${N} games, ${(n / N / 2).toFixed(1)} fourth downs per team per game`);
for (const k of ['go', 'punt', 'fg']) console.log(`  ${k}: ${pct(rows.filter((x) => x.did === k).length, n)} (table says ${pct(rows.filter((x) => x.rec === k).length, n)})`);
const go = rows.filter((x) => x.did === 'go');
console.log(`  go-for-it conversion ${pct(go.filter((x) => x.made).length, go.length)} of ${go.length}`);
console.log(`  agrees with the table: ${pct(rows.filter((x) => x.did === x.rec).length, n)}`);
const bands = [['1-2', 1, 2], ['3-5', 3, 5], ['6+', 6, 99]], zones = [['own half', 0, 50], ['50-70', 50, 70], ['red zone 80+', 80, 100]];
for (const [bn, lo, hi] of bands) for (const [zn, a, b] of zones) {
  const r = rows.filter((x) => x.toGo >= lo && x.toGo <= hi && x.yl >= a && x.yl < b);
  if (r.length) console.log(`  4th & ${bn} ${zn}: n=${r.length} go ${pct(r.filter((x) => x.did === 'go').length, r.length)} punt ${pct(r.filter((x) => x.did === 'punt').length, r.length)} fg ${pct(r.filter((x) => x.did === 'fg').length, r.length)}`);
}
// AI10: trailing in the 4th quarter (and under 5:00 of it).
for (const [nm, f] of [['trailing Q4', (x) => x.q >= 4 && x.diff < 0], ['trailing Q4 < 5:00', (x) => x.q >= 4 && x.diff < 0 && x.clock < 300]]) {
  const r = rows.filter(f);
  if (r.length) console.log(`  ${nm}: n=${r.length} go ${pct(r.filter((x) => x.did === 'go').length, r.length)} (table ${pct(r.filter((x) => x.rec === 'go').length, r.length)}) punt ${pct(r.filter((x) => x.did === 'punt').length, r.length)} fg ${pct(r.filter((x) => x.did === 'fg').length, r.length)}`);
}
if (verbose) for (const x of rows) console.log(JSON.stringify(x));
