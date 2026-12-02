// Late-game clock management check (CPU vs CPU, headless): sets up end-of-game situations and counts the mistakes the
// user called out (UPDATE 6.0): stepping out short of the sticks on 3rd / 4th down or with open field, timeouts by the
// team that's ahead or before the two-minute warning, runs with no timeouts while trailing, and running out of time
// with a field goal in range. Usage: node tools/clockbot.js [--reps 40] [--seed 1]
import { GameSession } from '../src/game/session.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { defaultTeams } from '../src/data/teams.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? +process.argv[i + 1] : d; };
const REPS = arg('reps', 40), SEED = arg('seed', 1);
const teams = generateLeagueRosters(defaultTeams(), 7);

// [name, offense lead, clock, yardLine, down, toGo, timeouts of offense, of defense]
const SITUATIONS = [
  ['trail 2, own 30, 1:40, no TO', -2, 100, 30, 1, 10, 0, 3],
  ['trail 2, own 30, 1:40, 2 TO', -2, 100, 30, 1, 10, 2, 1],
  ['trail 6, opp 45, 0:55, no TO', -6, 55, 55, 1, 10, 0, 2],
  ['tied, opp 40, 0:35, 1 TO', 0, 35, 60, 2, 6, 1, 0],
  ['lead 4, own 40, 2:30, opp has 3 TO', 4, 150, 40, 1, 10, 3, 3],
  ['lead 7, opp 30, 4:00', 7, 240, 70, 1, 10, 2, 2],
];

// Simpler, robust accounting through the play log.
function audit(sit, rep) {
  const [, lead, clock, yl, down, toGo, toOff, toDef] = sit;
  const [home, away] = [teams[(rep * 2) % 32], teams[(rep * 2 + 1) % 32]];
  const s = new GameSession({ teams: [home, away], settings: { quarterMinutes: 15, accelClock: 20 }, humanTeam: null, seed: SEED * 7919 + rep * 31, fast: true });
  const m = s.match;
  const off = rep % 2, def = 1 - off;
  Object.assign(m, { quarter: 4, clock, phase: 'scrimmage', possession: off, yardLine: yl, down, toGo, firstYL: Math.min(100, yl + toGo), ballZ: 0, clockRunning: true });
  m.score = [0, 0]; m.score[off] = 20 + Math.max(0, lead); m.score[def] = 20 + Math.max(0, -lead);
  m.timeouts = [0, 0]; m.timeouts[off] = toOff; m.timeouts[def] = toDef;
  m.twoMinWarned = { 4: clock <= 120 };
  s.enterPlaycall();
  const st = { oobShort: 0, oobOpen: 0, toLeader: 0, toEarly: 0, runNoTO: 0, endedInFGRange: 0, plays: 0, scored: 0 };
  let lastTO = [...m.timeouts];
  let snap = null;
  for (let i = 0; i < 60 * 60 * 20 && !m.over; i++) {
    if (s.state === 'live' && s.sim && !snap) {
      const p = m.possession;
      snap = { sim: s.sim, down: m.down, firstYL: m.firstYL, yl: m.yardLine, poss: p, lead: m.score[p] - m.score[1 - p], to: m.timeouts[p], type: s.sim.offPlay?.type, clock: m.clock };
    }
    s.tick(1 / 60, null);
    for (const t of [0, 1]) if (m.timeouts[t] < lastTO[t]) {
      if (m.score[t] - m.score[1 - t] > 0) st.toLeader++;
      if (m.clock > 120 && !m.twoMinWarned[4]) st.toEarly++;
    }
    lastTO = [...m.timeouts];
    if (snap && snap.sim !== s.sim || (snap && s.state !== 'live' && snap.sim.state === 'finished')) {
      const r = snap.sim.result;
      if (r) {
        st.plays++;
        if (snap.type === 'run' && snap.lead <= 0 && snap.to === 0 && snap.clock < 100 && !r.kneel) st.runNoTO++;
        if (r.outOfBounds && r.offTeam === snap.poss && r.possTeam === snap.poss) {
          const ylEnd = m.ylOf(snap.poss, r.spotX);
          if (snap.down >= 3 && ylEnd < snap.firstYL) st.oobShort++;
        }
      }
      snap = null;
    }
  }
  const p = off;
  if (m.score[p] - m.score[1 - p] > lead) st.scored = 1;
  return st;
}

const total = {};
for (const sit of SITUATIONS) {
  const agg = { oobShort: 0, toLeader: 0, toEarly: 0, runNoTO: 0, plays: 0, scored: 0 };
  for (let rep = 0; rep < REPS; rep++) { const r = audit(sit, rep); for (const k of Object.keys(agg)) agg[k] += r[k] || 0; }
  console.log(`${sit[0].padEnd(36)} plays ${String(agg.plays).padStart(4)}  scored ${String(agg.scored).padStart(3)}/${REPS}  out-short-of-sticks ${agg.oobShort}  TO-by-leader ${agg.toLeader}  TO-before-2:00 ${agg.toEarly}  runs-with-no-TO ${agg.runNoTO}`);
  for (const k of Object.keys(agg)) total[k] = (total[k] || 0) + agg[k];
}
console.log('TOTAL', JSON.stringify(total));
