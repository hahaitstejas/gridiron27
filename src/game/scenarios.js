// Scenarios / comeback challenges (pure logic): a real game dropped into a late, tight situation with a goal. The
// human is team 0 (home). `applyScenario()` sets the match up; `scenarioCheck()` after every play decides when the
// goal is met or lost (the game ends there); otherwise the game plays out and `scenarioFinal()` judges the result.

import { RNG } from '../core/rng.js';

// score: [you, them]; yardLine from the possessing team's own goal; side: who has the ball ('you' | 'them').
export const SCENARIOS = [
  { id: 'two_minute', name: 'Two-Minute Drill', goal: 'win', quarter: 4, clock: 120, score: [17, 21], side: 'you', yardLine: 25, timeouts: [2, 3],
    desc: 'Down four with two minutes left and two timeouts. Go 75 yards and win it.' },
  { id: 'hail_mary', name: 'Last Gasp', goal: 'td', quarter: 4, clock: 9, score: [20, 24], side: 'you', yardLine: 60, timeouts: [0, 1],
    desc: 'Nine seconds, no timeouts, 40 yards to go. Only a touchdown wins it.' },
  { id: 'goal_line', name: 'Goal-Line Stand', goal: 'stop', quarter: 4, clock: 55, score: [24, 20], side: 'them', yardLine: 92, timeouts: [1, 2],
    desc: 'Up four. They have first and goal at your 8. Keep them out of the end zone.' },
  { id: 'goal_line_inch', name: 'Goal-Line Stand: Inches', goal: 'stop', quarter: 4, clock: 40, score: [24, 20], side: 'them', yardLine: 99, timeouts: [1, 1],
    desc: 'Up four, 0:40 left. They have first and goal at your 1. Hold the line.' },
  { id: 'goal_line_4th', name: 'Fourth and Goal', goal: 'stop', quarter: 4, clock: 90, score: [20, 17], side: 'them', yardLine: 97, down: 4, toGo: 3, timeouts: [2, 1],
    desc: 'Up three. They are going for it: 4th and goal at your 3 with 1:30 left. One more stop.' },
  { id: 'protect', name: 'Protect the Lead', goal: 'win', quarter: 4, clock: 270, score: [23, 20], side: 'you', yardLine: 20, timeouts: [1, 2],
    desc: 'Up three, 4:30 left, ball at your 20. Move the chains and run out the clock.' },
  { id: 'fourth_long', name: 'Fourth and Long', goal: 'win', quarter: 4, clock: 70, score: [27, 30], side: 'you', yardLine: 58, down: 4, toGo: 12, timeouts: [1, 0],
    desc: 'Down three, 4th and 12 at their 42 with 1:10 left. Convert, kick it or go for the win.' },
  { id: 'comeback', name: 'Seventeen Down', goal: 'win', quarter: 4, clock: 600, score: [10, 27], side: 'you', yardLine: 25, timeouts: [3, 3],
    desc: 'Ten minutes left, down seventeen. It takes three scores. Find them.' },
  { id: 'overtime', name: 'Sudden Pressure', goal: 'win', quarter: 4, clock: 35, score: [21, 21], side: 'them', yardLine: 30, timeouts: [2, 0],
    desc: 'Tied with 35 seconds left and they have the ball at their 30. Get a stop and win it in overtime or better.' },
];

export const scenarioById = (id) => (id.startsWith('daily-') ? dailyScenario(id.slice(6)) : SCENARIOS.find((s) => s.id === id));

/** The date as YYYY-MM-DD on the player's own clock: a new daily at their midnight. */
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daySeed = (date) => +date.replaceAll('-', '');

/** The stored daily record after one try: best and tries for the day, days in a row played, and every day's best. */
export function recordDaily(prev, date, pts, won) {
  const day = (k) => Date.parse(k) / 864e5, same = prev?.date === date;
  const d = { date, best: same ? Math.max(prev.best, pts) : pts, tries: same ? prev.tries + 1 : 1, won: won || (same && !!prev.won),
    streak: same ? prev.streak || 1 : prev && day(date) - day(prev.date) === 1 ? (prev.streak || 1) + 1 : 1 };
  d.bests = Object.fromEntries(Object.entries({ ...prev?.bests, ...(prev?.date ? { [prev.date]: prev.best } : {}), [date]: d.best }).slice(-60));
  return d;
}

/** The daily challenge: one late situation built from the date alone, so everyone gets the same one. Always your ball. */
export function dailyScenario(date) {
  const rng = new RNG(daySeed(date));
  const td = rng.chance(0.3); // a last-seconds "touchdown or nothing" now and then
  const down = td ? rng.int(4, 7) : rng.pick([1, 2, 3, 4, 6, 7]);
  const clock = td ? rng.int(8, 25) : rng.int(45, 150);
  const yardLine = td ? rng.int(55, 72) : rng.int(15, 45);
  const to = rng.int(td ? 0 : 1, td ? 1 : 3);
  const them = rng.pick([17, 20, 23, 24, 27]);
  const time = `${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`;
  return { id: `daily-${date}`, name: `Daily Challenge · ${date}`, goal: td ? 'td' : 'win', quarter: 4, clock, score: [them - down, them], side: 'you', yardLine, timeouts: [to, rng.int(0, 2)],
    desc: `Down ${down}, ${time} left, ${to} timeout${to === 1 ? '' : 's'}, ball ${yardLine > 50 ? `on their ${100 - yardLine}` : yardLine === 50 ? 'at midfield' : `on your ${yardLine}`}. ${td ? 'Only a touchdown wins it.' : 'Win it.'}` };
}

/** Put the match in the scenario's situation (call before the first play call). Human = team 0. */
export function applyScenario(m, sc) {
  const off = sc.side === 'you' ? 0 : 1;
  m.quarter = sc.quarter;
  m.clock = Math.min(sc.clock, m.periodLength());
  m.score = [...sc.score];
  m.timeouts = [...sc.timeouts];
  m.newPossession(off, sc.yardLine, 0);
  if (sc.down) m.down = sc.down;
  if (sc.toGo) { m.toGo = Math.min(sc.toGo, 100 - sc.yardLine); m.firstYL = Math.min(100, sc.yardLine + sc.toGo); }
  // Past the two-minute warning already if the clock says so (no warning stoppage right away).
  if (m.clock <= 120) m.twoMinWarned[m.quarter] = true;
  m.clockRunning = false;
  m.takeMessages();
  m.say(`${sc.name}: ${sc.desc}`, 'info');
  return { id: sc.id, startPoss: off, drives: 0 };
}

/**
 * After each play. Returns { done, success, text } once the goal is decided early, else null.
 * td: a touchdown by you (fail when the ball changes hands or time runs out); stop: no points on their drive.
 */
export function scenarioCheck(m, state, r) {
  const sc = scenarioById(state.id);
  if (sc.goal === 'td') {
    if (r.touchdown === 0) return { done: true, success: true, text: 'Touchdown! You pulled it off.' };
    if (m.possession !== 0 || m.over || m.phase !== 'scrimmage') return { done: true, success: false, text: 'Time ran out short of the end zone.' };
  }
  if (sc.goal === 'stop') {
    const theyScored = m.score[1] > sc.score[1];
    if (theyScored) return { done: true, success: false, text: 'They scored. The stand fell short.' };
    if (m.possession === 0 || m.over) return { done: true, success: true, text: 'Stopped them! The lead holds.' };
  }
  return null;
}

/** The game ended without an early verdict ('win' goals). */
export function scenarioFinal(m) {
  if (m.winner === 0) return { success: true, text: `You won ${m.score[0]}–${m.score[1]}.` };
  if (m.winner === null) return { success: false, text: `A tie, ${m.score[0]}–${m.score[1]}. Not quite.` };
  return { success: false, text: `You lost ${m.score[0]}–${m.score[1]}.` };
}
