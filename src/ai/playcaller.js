import { listOffPlays, listDefPlays, getOffPlay, getDefPlay, getOffFormation, getDefFormation } from '../data/playbook.js';
import { ROUTES } from '../data/routes.js';
import { pressureOf } from '../data/pressure.js';
import { fgDistance } from '../sim/kicking.js';
import { fourthOptions, convRate, fgMake, puntResult, wpFor, lateGame } from '../game/winprob.js';

// Situational CPU play calling: run/pass mix by down, distance, field, score and clock; 4th-down
// decisions; two-minute drill; kneel-downs; PAT vs 2-point; defensive calls; timeouts.

const DEEP = new Set(['go', 'fade', 'post', 'corner', 'seam', 'wheel', 'skinny_post', 'out_up', 'deep_out']);
const QUICK = new Set(['slant', 'quick_out', 'hitch', 'flat', 'swing', 'screen', 'rb_screen', 'arrow', 'stick', 'sit', 'drag', 'shallow', 'whip']);

/** Tags derived from a play's routes so the caller can pick by depth. */
export function playTags(p) {
  if (p._tags) return p._tags;
  const routes = Object.values(p.routes || {}).map((r) => r.replace(/_(l|r)$/, '')).map((r) => ROUTES[r]?.kind || r);
  const deep = routes.filter((r) => DEEP.has(r)).length;
  const quick = routes.filter((r) => QUICK.has(r)).length;
  const f = getOffFormation(p.formation), at = (q) => p.align?.[q.s] || q.at;
  const tags = {
    run: p.type === 'run',
    pass: p.type === 'pass',
    deep: p.type === 'pass' && deep >= 2,
    quick: p.type === 'pass' && quick >= Math.max(2, routes.length / 2),
    goalLine: /goal/i.test(p.formation) || /goal/i.test(f?.family || ''),
    shotgun: /gun/i.test(p.formation),
    sneak: p.type === 'run' && /sneak/i.test(p.name),
    wr: (f?.players || []).filter((q) => q.p === 'WR').length,
    empty: !(f?.players || []).some((q) => (q.p === 'HB' || q.p === 'FB') && at(q)[0] < -2 && Math.abs(at(q)[1]) < 4), // nobody behind the line but the QB
    trick: !!p.trick || /reverse/i.test(p.name),
    // How far past the line each route works (yards), longest first.
    reach: Object.values(p.routes || {}).map((r) => ROUTES[r.replace(/_(l|r)$/, '')]).filter(Boolean).map((r) => Math.max(...r.pts.map((q) => q[0]))).sort((a, b) => b - a),
    // Routes that end at the sideline (stop the clock by getting out of bounds).
    sideline: p.type === 'pass' && routes.filter((r) => ['out', 'quick_out', 'deep_out', 'corner', 'comeback', 'fade', 'flat', 'out_up', 'wheel'].includes(r)).length >= 2,
  };
  p._tags = tags;
  return tags;
}

/**
 * Field-goal target zone for a team's kicker, like real staffs set before every game. `comfort` = the longest kick
 * the coach sends him out for without a second thought (NFL norm: every kicker is good from 50-52, big legs 55+);
 * `max` = the long shot, taken on 4th and long or when the half is ending. Leg strength sets the range, accuracy adds
 * a little; a headwind or snow shortens it, a tailwind stretches it. `m` (optional) supplies weather and direction.
 */
export function fgZone(team, m = null, kickTeam = null) {
  const k = team.roster.find((p) => p.id === team.depth.K?.[0]);
  const real = !k?.pos || k.pos === 'K'; // a stand-in is only trusted from short range (sim/kicking.js)
  const kpw = real ? k?.ratings.kickPower ?? 80 : 50, kac = real ? k?.ratings.kickAccuracy ?? 78 : 45;
  let comfort = 53 + (kpw - 85) * 0.4 + (kac - 80) * 0.1;
  const w = m?.settings?.weather;
  if (w) {
    if (w.type === 'snow') comfort -= 4; else if (w.type === 'rain') comfort -= 1.5;
    const dir = kickTeam !== null && m.dirOf ? m.dirOf(kickTeam) : 0;
    comfort += (w.wind?.x || 0) * dir * 1.2; // wind along the kick (yd/s): + tailwind, - headwind
  }
  comfort += (team.coach?.longFG || 0) * 3; // a head coach who likes long field goals sends the kicker out from further
  comfort = Math.max(38, Math.min(60, comfort));
  return { comfort: Math.round(comfort), max: Math.round(Math.min(64, comfort + 4)) };
}

/** Longest field goal the CPU will try (the comfort zone; `longShot` = the end-of-half / 4th-and-long range). */
export function kickerMaxFG(team, m = null, kickTeam = null, longShot = false) {
  const z = fgZone(team, m, kickTeam);
  return longShot ? z.max : z.comfort;
}

/** The clock is about to run out on this team (25 s, no timeouts) while it still needs points. */
const dying = (m, lead) => m.clock <= 25 && m.timeouts[m.possession] === 0 && (m.quarter === 2 || (m.quarter >= 4 && lead <= 0));

// Plays that lost yards on 70%+ of 40 tries (tools/playaudit.mjs, Dec 23): never called or suggested.
// shortcut: a hand-kept list, audit again when those plays are fixed and empty it.
const LOSERS = new Set(['gun-doubles-wing-2-te-back-right__motion-read-option-right', 'gun-doubles-tight-wing-2-te-back-left-te-right__rpo-read-option-right-lt-lg-pull', ]);

/**
 * Calls no coach makes here, whoever is choosing (CPU or the suggestions): an empty backfield on its own goal line, the
 * goal-line set in the open field, play action on 3rd and long, draws and screens with the clock gone, a bomb on 4th and 1...
 */
export function badCall(m, p) {
  const t = playTags(p), lead = m.score[m.possession] - m.score[1 - m.possession], { down, toGo, yardLine: yl } = m;
  if (LOSERS.has(p.id)) return true;
  if (/hail/i.test(p.formation)) return true; // chosen on purpose (chooseOffense, suggestPlays), like the trick plays
  if (m.phase !== 'scrimmage') return false;
  const noClock = dying(m, lead);
  if (t.empty && yl <= 3) return true;
  if (t.goalLine && yl < 95 && toGo > 2) return true;
  if (t.sneak && toGo > 1.5) return true;
  if (t.trick && (down > 2 || yl < 35 || yl > 75 || m.inTwoMinutes)) return true;
  if (t.run) return noClock || (down === 4 && toGo > 3) || (down === 3 && toGo >= 15 && lead < 0);
  if (noClock && (p.pa || p.screen)) return true;
  if (p.pa && down >= 3 && toGo >= 10) return true;
  if (down < 4) return false;
  const lastShot = m.clock <= 25 && (m.quarter === 2 || (m.quarter >= 4 && lead < 0));
  if (p.screen && toGo > 2) return true;
  return !lastShot && ((t.deep && toGo <= 1.5) || !(t.reach[1] >= Math.min(toGo, 100 - yl, 18))); // 4th down: two men at the sticks (18 = deep routes run on from there)
}

const clamp01 = (x) => Math.max(0.02, Math.min(0.95, x));

/** Is this team in a two-minute drill (trailing late, or driving before the half)? */
/** When the two-minute drill starts: 2:00 in full quarters, later in short ones (never under 0:40), or it is the whole half. */
export const hurryFrom = (m) => Math.min(120, Math.max(40, (m.settings?.quarterMinutes || 15) * 15));

export function hurryUp(m, team) {
  if (bleedForFG(m, team)) return false;
  const lead = m.score[team] - m.score[1 - team];
  // Trailing in the 4th: hurry once the clock is short of what the scores still needed take (~2:20 a drive).
  if (m.quarter >= 4 && lead < 0 && m.clock < (Math.ceil(-lead / 8) * 140 + 20) * hurryFrom(m) / 120) return true;
  if (!m.inTwoMinutes || m.clock > hurryFrom(m)) return false;
  return m.quarter === 2 ? !(lead > 0 && m.yardLine < 20) : lead <= 0;
}

/** In Hail Mary country with only a touchdown worth anything (too far for a kick before the half; behind by 1-8 at the end). */
function needsHail(m, team) {
  if (m.yardLine < 35 || m.yardLine >= 75) return false;
  const lead = m.score[team] - m.score[1 - team];
  if (m.quarter === 2) return fgDistance(m.yardLine) > kickerMaxFG(m.teams[team], m, team, true) + 2;
  return m.quarter >= 4 && lead < 0 && lead >= -8;
}

/** Decide what to do on the current snap. Returns a play object (may be special teams). */
export function chooseOffense(m, team, rng, smart = 0.85, stats = null) {
  const s = m.situation();
  if (m.phase === 'kickoff') {
    // Onside only when kicking deep can't get the ball back in time: two scores down, or one with the timeouts gone.
    const trailingLate = m.quarter >= 4 && m.clock < 150 && s.lead < 0 && s.lead >= -16;
    if (trailingLate && (s.lead < -8 || m.clock < 150 - 30 * m.timeouts[team]) && rng.chance(0.9)) return getOffPlay('st_onside');
    // IH3: keep it away from a dangerous returner: squib half the time vs a 90+ speed KR.
    const rt = m.teams?.[1 - team], kr = rt?.roster?.find((p) => p.id === rt.depth?.KR?.[0]);
    return getOffPlay((kr?.ratings?.speed ?? 0) >= 90 && rng.chance(0.5) ? 'st_squib' : 'st_kickoff');
  }
  if (m.phase === 'try') {
    if (chooseTry(m, team) !== '2pt') return getOffPlay('st_fg');
    // Two-point tries: ~60% passes (quick game from the 2), the rest short runs from the goal-line set (G13).
    const wantRun = rng.chance(0.4);
    return pickPlay(m, rng, { run: wantRun, quick: !wantRun, goalLine: true, shortYardage: wantRun });
  }
  const lead = s.lead;
  const q4 = m.quarter >= 4;
  // Victory formation.
  if (shouldKneel(m, team)) return getOffPlay('st_kneel');
  const drain = drainForFG(m, team); // tied: kneel it down, then the walk-off field goal
  if (drain) return getOffPlay(drain === 'fg' ? 'st_fg' : 'st_kneel');
  // Spike to stop the clock in a hurry.
  // Only when it helps: never on 3rd down unless it sets up a field goal, and before the half only in range of points.
  if (m.inTwoMinutes && m.clockRunning && m.timeouts[team] === 0 && m.clock < 35 && m.clock > 4) {
    const fgOK = fgDistance(m.yardLine) <= kickerMaxFG(m.teams[team], m, team, true);
    const worth = q4 ? lead <= 0 : m.quarter === 2 && m.yardLine >= 45;
    if (worth && (m.down <= 2 || (m.down === 3 && fgOK && (!q4 || (lead >= -3))))) return getOffPlay('st_spike');
  }
  // 4th down / end-of-half field goals.
  if (m.down === 4) {
    const d = fourthDown(m, team, rng);
    // Now and then a gamble: a fake on 4th and short.
    if (d === 'punt') return !m.inTwoMinutes && m.toGo <= 2 && m.yardLine >= 30 && m.yardLine <= 60 && rng.next() < 0.04 ? getOffPlay(rng.next() < 0.5 ? 'st_fake_punt' : 'st_fake_punt_pass') : getOffPlay('st_punt');
    if (d === 'fg') return !m.inTwoMinutes && m.toGo <= 3 && rng.next() < 0.025 ? getOffPlay('st_fake_fg') : getOffPlay('st_fg');
  }
  const fgDist = fgDistance(m.yardLine);
  // Last seconds of a half: any kick inside the long-shot range (nothing to lose).
  const lastShot = kickerMaxFG(m.teams[team], m, team, true) + (m.quarter === 2 ? 2 : 0);
  if ((m.quarter === 2 || q4) && m.clock < 8 && !m.clockRunning && fgDist <= lastShot && (m.quarter === 2 || (lead >= -3 && lead <= 0))) return getOffPlay('st_fg');
  if ((m.quarter === 2 || q4) && m.clock < 4 && m.clockRunning && fgDist <= lastShot && (m.quarter === 2 || (lead >= -3 && lead <= 0))) return getOffPlay('st_fg');
  // The clock stopped, a makeable kick that ties / wins (or ends the half with points), little time: kick it now rather
  // than risk one more play running the clock out.
  const comfy = fgDistance(m.yardLine) <= kickerMaxFG(m.teams[team], m, team, false);
  // With a timeout left there's time for one more play first (then the timeout): kick only when it's the last chance.
  const early = m.timeouts[team] > 0 ? 8 : 0;
  if (!m.clockRunning && comfy && m.down >= 2 && ((q4 && lead >= -3 && lead <= 0 && m.clock <= (early || 20)) || (m.quarter === 2 && m.clock <= (early || 12)))) return getOffPlay('st_fg');

  // Last play, too far for a kick, needing a touchdown: Hail Mary.
  if (needsHail(m, team) && (m.clock <= 6 || (m.clock <= 12 && m.timeouts[team] === 0 && m.clockRunning))) return getOffPlay('hail-mary__hail-mary');
  // Now and then a trick play, early downs with room to work (never in the red zone or a two-minute drill).
  if (m.down <= 2 && m.yardLine >= 35 && m.yardLine <= 75 && !m.inTwoMinutes && rng.next() < 0.012) {
    const tricks = listOffPlays().filter((p) => !p.custom && playTags(p).trick && !badCall(m, p));
    if (tricks.length) return rng.pick(tricks);
  }
  // Run/pass mix.
  let run = 0.45;
  const toGo = m.toGo;
  if (m.down === 1) run = 0.45; // the QB checks to a few more runs at the line (light box)
  if (m.down === 2) run = toGo >= 8 ? 0.31 : toGo <= 3 ? 0.52 : 0.39;
  if (m.down >= 3) run = toGo <= 1.5 ? 0.76 : toGo <= 2.5 ? 0.55 : toGo <= 4 ? 0.2 : 0.08;
  if (m.yardLine >= 97) run = Math.max(run + 0.08, 0.58); else if (m.yardLine >= 95) run += 0.08;
  // Two-minute drill (always before the half unless backed up and ahead): throw, and with no timeouts left
  // stay away from runs in the middle of the field that keep the clock moving.
  const drill = hurryUp(m, team);
  if (drill) run = m.timeouts[team] === 0 ? 0.02 : 0.1;
  else if (m.quarter === 2 && m.inTwoMinutes) run = 0.7; // ahead and backed up before the half: run it, keep the clock going
  if (bleedForFG(m, team)) run = 0.97;
  // Needing points with the clock nearly gone (no time to line up again after a tackle in bounds): throw, never run.
  if (q4 && lead > 0 && m.clock < 360) run = 0.75;
  if (q4 && lead > 8 && m.clock < 200) run = 0.97; // two scores up and late: don't stop the clock
  if (q4 && lead < -8 && m.clock < 480) run *= 0.5;
  // The offensive coordinator's run/pass lean (coaches.csv run_pct; 45 = league average).
  const oc = m.teams?.[team]?.coach;
  if (oc?.runPct !== null && oc?.runPct !== undefined) run += (oc.runPct - 45) / 100;
  // Playbook style (Team Select → Advanced: power runs more, spread and air raid throw more and quicker / deeper).
  const style = m.settings?.styles?.[team];
  if (style === 'power') run += 0.12; else if (style === 'spread') run -= 0.08; else if (style === 'airraid') run -= 0.14; else if (style === 'westcoast') run -= 0.04;
  const ts = m.stats?.team?.[team]; // OH4: the passing game isn't working today: lean on the run (not in a hurry-up)
  if (!drill && ts && ts.passAtt >= 12 && ts.passCmp / ts.passAtt < 0.45) run += 0.1;
  run = clamp01(run);
  const desperate = (q4 && lead < 0 && m.clock <= 40) || (m.quarter === 2 && m.clock <= 20 && m.yardLine >= 40);
  // No timeouts in a hurry-up: a run in bounds burns 30+ seconds whether the clock is stopped now or not.
  if (desperate || (drill && m.timeouts[team] === 0)) run = 0;
  const wantRun = rng.chance(run);
  // 3rd / 4th and a yard or less: the sneak, with any quarterback (it needs a push, not legs).
  if (wantRun && m.down >= 3 && toGo <= 1 && rng.chance(0.4)) {
    const sneak = listOffPlays().find((p) => !p.custom && playTags(p).sneak && !badCall(m, p));
    if (sneak) return sneak;
  }
  return pickPlay(m, rng, {
    run: wantRun,
    deep: !wantRun && ((q4 && lead < -3 && m.clock <= 40 && m.yardLine < 70) || toGo >= 12 || style === 'airraid' || (m.inTwoMinutes && lead < 0 && m.yardLine < 60) || (m.bigAllowed?.[1 - team] ?? 0) >= 3 /* LH5: sudden change after a takeaway */ || (m.driveStart?.plays === 0 && /Interception|Fumble/.test(m.drives?.at(-1)?.result || ''))) && rng.chance(style === 'airraid' ? 0.45 : 0.55),
    quick: !wantRun && (toGo <= 5 || (m.down === 3 && toGo <= 7) || style === 'westcoast' || style === 'spread') && rng.chance(style === 'westcoast' ? 0.75 : 0.6),
    sideline: !wantRun && drill && m.timeouts[team] <= 1, sidelineHard: !wantRun && drill && m.timeouts[team] === 0,
    goalLine: m.yardLine >= 97,
    shortYardage: toGo <= 1.5,
    pa: !wantRun && (m.runStreak?.[team] ?? 0) >= 2,
    screen: !wantRun && (m.defCalls?.[1 - team]?.[0] ?? 0) >= 8 && m.defCalls[1 - team][1] / m.defCalls[1 - team][0] > 0.35,
  }, null, stats && notWorking(stats));
}

/** A weight per play from today's calls (session.callStats): a play or a concept that isn't gaining comes up far less. */
function notWorking(stats) {
  const concept = new Map();
  for (const [id, c] of Object.entries(stats)) {
    const k = getOffPlay(id)?.concept; if (!k) continue;
    const e = concept.get(k) || { n: 0, yds: 0 }; e.n += c.n; e.yds += c.yds; concept.set(k, e);
  }
  return (p) => {
    const c = stats[p.id], k = concept.get(p.concept);
    return (c && c.yds / c.n < 2 ? 0.15 : 1) * (k?.n >= 2 && k.yds / k.n < 3 ? 0.35 : 1);
  };
}

// Plays built around the QB running the ball (designed runs, options): only for a QB who can run.
const qbRun = (p) => p.type === 'run' && (p.run.carrier === 'QB' || p.run.style === 'read' || p.run.style === 'speed_option');

/**
 * One play from the stock playbook for `want` (never a `badCall`; trick plays are called on purpose, above). `keep` narrows the
 * list, `boost(p)` multiplies a play's weight (suggestPlays). Returns null when nothing fits.
 */
function pickPlay(m, rng, want, keep = null, boost = null) {
  const team = m.teams?.[m.possession];
  const qb = team?.roster.find((x) => x.id === team.depth?.QB?.[0]);
  const mobile = (qb?.ratings?.speed ?? 0) >= 76;
  const fits = (p) => !p.custom && !p.trick && !p.hail && (mobile || !qbRun(p)) && !playTags(p).trick && (!keep || keep(p)) && !badCall(m, p);
  let pool = listOffPlays().filter((p) => (want.run === undefined || want.run === (p.type === 'run')) && fits(p));
  if (!pool.length) pool = listOffPlays().filter(fits); // e.g. a run called where every run is a bad idea
  if (!pool.length) return null;
  const short = want.shortYardage || want.goalLine;
  const score = (p) => {
    const t = playTags(p);
    let w = 1;
    // Personnel: three receivers are the base offense; short yardage brings the big people.
    if (t.wr >= 3) w *= short ? 0.6 : 1.9;
    if (want.deep && t.deep) w *= 3;
    else if (t.deep) w *= 0.25; // deep shots are a change-up, not the base offense
    if (t.pass && p.pa && !want.run && m.down >= 3) w *= 0.3; // nobody bites on play action on 3rd and long
    else if (p.pa) w *= 1.7;
    if (p.screen) w *= want.screen ? 3 : 0.75;
    if (want.quick && t.quick) w *= 2.2;
    if (want.pa && p.pa) w *= 3;
    if (want.sideline) w *= t.sideline ? (want.sidelineHard ? 6 : 3) : (want.sidelineHard ? 0.25 : 0.5);
    if (want.deep && t.quick) w *= 0.4;
    // 3rd down: somebody has to get to the sticks (up to 15 yards; past that take what is there).
    if (t.pass && m.down === 3 && m.phase === 'scrimmage' && !(t.reach[1] >= Math.min(m.toGo, 15))) w *= 0.35;
    // Change-ups that gain little here (audit: draws 2.7 a try, QB runs 1.0).
    if (p.run?.style === 'jet') w *= 0.3; else if (p.run?.style === 'draw') w *= 0.4; else if (p.run?.carrier === 'QB') w *= 0.4;
    if (t.goalLine) w *= want.goalLine ? 30 : want.shortYardage ? 8 : 0.15; // 18 plays out of 8,700
    else if (want.goalLine && t.deep) w *= 0.2;
    return boost ? w * boost(p) : w;
  };
  return rng.weighted(pool, score);
}

const SUGGESTIONS = 15; // five pages of three cards (the owner, Dec 24)
/**
 * Different ideas for a human's call, three at a time (each page of cards): offense = a safe one, one that gets the yards needed, a change-up; defense = zone,
 * man, pressure. Never a `badCall`, never the same play name twice (nor concept, while there are others). `stats` = this team's calls today (session.callStats["team:side"]): what worked for this
 * team today comes back, what lost yards does not. `offPlay` = the offense's call when the defense may see its personnel
 * (2 players); `keep` = a filter on the plays (skills drills).
 */
/** The beginner's three calls in plain words: [play, name, what it means]. The middle one (Space) is the safe one. */
export function easyPlays(m, team, rng) {
  if (team !== m.possession) {
    const d = (words, f) => [pickDefense(m, rng, listDefPlays().filter((p) => !p.custom && f(p, pressureOf(p).rushers))), ...words];
    return [d(['Guard your man', 'Every defender follows one receiver'], (p, n) => p.coverage === 'man' && n < 5),
      d(['Play it safe', 'Defenders guard areas and stop long throws'], (p, n) => p.coverage !== 'man' && n < 5),
      d(['Rush the QB', 'Extra men chase the thrower. Risky'], (p, n) => n >= 5)];
  }
  // (a run on 4th and 8 is a bad call, but the beginner still gets his three choices)
  const o = (words, want, f) => [pickPlay(m, rng, want, f) || listOffPlays().find((p) => !p.custom && f(p)), ...words];
  const run = o(['Run it', 'Give it to your runner'], { run: true }, (p) => p.type === 'run' && !p.fake);
  const short = o(['Short pass', 'Quick throw to a close man'], { run: false, quick: true }, (p) => p.type === 'pass' && !playTags(p).deep && !p.screen);
  const long = o(['Long pass', 'Big gain or nothing'], { run: false, deep: true }, (p) => p.type === 'pass' && playTags(p).deep);
  return [run, short, long]; // always the same three places, so the keys never change
}

export function suggestPlays(m, team, rng, { stats = null, offPlay = null, keep = null } = {}) {
  const offense = team === m.possession, get = offense ? getOffPlay : getDefPlay;
  if (m.phase === 'kickoff') return [];
  const base = (p) => p.name.replace(/^Motion /, '');
  // Today's results by play and by concept (offense: yards made; defense: yards allowed).
  const mine = new Map(), byConcept = new Map();
  for (const [id, c] of Object.entries(stats || {})) {
    const p = get(id); if (!p) continue;
    mine.set(id, c.yds / c.n);
    const e = byConcept.get(p.concept) || { n: 0, yds: 0 }; e.n += c.n; e.yds += c.yds; byConcept.set(p.concept, e);
  }
  const boost = (p) => {
    const avg = mine.get(p.id), c = offense ? byConcept.get(p.concept) : null;
    let w = c?.n >= 2 ? (c.yds / c.n >= 6 ? 2.5 : c.yds / c.n < 2 ? 0.3 : 1) : 1;
    if (avg !== undefined) w *= (offense ? avg >= 6 : avg <= 3) ? 150 : (offense ? avg < 2 : avg > 7) ? 0 : 1;
    return w;
  };
  const out = [];
  let anyConcept = false;
  const fresh = (p) => (!keep || keep(p)) && !out.some((q) => base(q) === base(p) || (offense && !anyConcept && q.concept === p.concept));
  const add = (p) => { if (p && fresh(p)) out.push(p); };
  if (!offense) {
    const last = lastSnaps(m);
    const kinds = [(p, heat) => !heat && p.coverage !== 'man', (p, heat) => !heat && p.coverage === 'man', (p, heat) => (last ? !heat : heat)];
    for (let i = 0; i < SUGGESTIONS; i++) {
      const f = kinds[i % 3];
      add(pickDefense(m, rng, listDefPlays().filter((p) => !p.custom && fresh(p) && f(p, pressureOf(p).rushers >= 5)), null, offPlay, boost));
    }
    return out;
  }
  const lead = m.score[team] - m.score[1 - team], { down, clock } = m;
  const toGo = m.phase === 'try' ? 2 : m.toGo, yl = m.phase === 'try' ? 98 : m.yardLine;
  const need = Math.min(toGo, 100 - yl, 18), hurry = hurryUp(m, team), noTO = m.timeouts[team] === 0;
  const want = { goalLine: yl >= 97, shortYardage: toGo <= 1.5, sideline: hurry && m.timeouts[team] <= 1, sidelineHard: hurry && noTO };
  const kind = (p) => (p.type === 'run' ? (p.run.style === 'draw' ? 'draw' : 'run') : p.screen ? 'screen' : p.pa ? 'pa' : playTags(p).deep ? 'deep' : 'pass');
  const reaches = (p) => playTags(p).reach[1] >= need;
  const pick = (w, f) => pickPlay(m, rng, { ...want, ...w }, (p) => fresh(p) && f(p), boost);
  // Runs are the safe call while the yards are there for them and the clock allows it; else a short throw.
  const runOK = !(hurry && noTO) && (down <= 2 ? toGo <= 12 : toGo <= 3);
  while (out.length < SUGGESTIONS) {
    const n = out.length, page = n + 3;
    add(runOK && pick({ run: true }, (p) => kind(p) === 'run'));
    if (out.length === n) add(pick({ run: false, quick: true }, (p) => kind(p) === 'pass' && (down < 3 || need > 15 || reaches(p))));
    add(pick({ run: false }, (p) => kind(p) === 'pass' && reaches(p)) || pick({ run: false, deep: true }, (p) => (kind(p) === 'pass' || kind(p) === 'deep') && reaches(p)));
    // The change-up: the end zone on the last play, else play action, a screen, a draw or a shot downfield.
    if (needsHail(m, team) && clock <= 12) add(getOffPlay('hail-mary__hail-mary'));
    const ups = ['pa', 'screen', 'deep', ...(runOK || (down === 3 && !hurry) ? ['draw'] : [])];
    while (out.length < page && ups.length) { const k = ups.splice(Math.floor(rng.next() * ups.length), 1)[0]; add(pick({}, (p) => kind(p) === k && (down < 3 || k === 'screen' || k === 'draw' || reaches(p)))); }
    for (let i = 0; i < 6 && out.length < page; i++) add(pick({}, () => true)); // a drill's filter, or little left that fits
    if (out.length === n) { if (anyConcept) break; anyConcept = true; }
  }
  out.length = Math.min(out.length, SUGGESTIONS);
  return out;
}

export function shouldKneel(m, team) {
  const lead = m.score[team] - m.score[1 - team];
  if (m.yardLine < 4) return false; // a kneel from the 1-3 would back into a safety
  // End of the half. A leader kneels in its own end without a realistic way to kicking range (about their 38). A team
  // that isn't ahead needs points: it kneels only deep (inside its 20), or with almost no time for where it is.
  if (m.quarter === 2 && m.clock <= 40 && (m.down < 4 || m.clock <= 2)) {
    const short = m.clock * (0.5 + 0.25 * m.timeouts[team]) < 62 - m.yardLine;
    if (m.yardLine < 12) return true;
    if (lead > 0 || m.yardLine < 20 ? m.yardLine < 35 && short : m.yardLine < 35 && m.clock <= 14 - 4 * m.timeouts[team]) return true;
  }
  if (lead <= 0) return false;
  if (m.quarter >= 4 && m.clock <= kneelKill(m.down, m.timeouts[1 - team])) return true;
  if (m.quarter === 2 && m.clock <= 25 && m.yardLine < 50 && (m.down < 4 || m.clock <= 2) && m.clock * (0.5 + 0.25 * m.timeouts[team]) < 62 - m.yardLine) return true; // near midfield with time and timeouts: keep playing
  return false;
}

/**
 * Seconds a lead can surely kneel off from `down`: each kneel takes ~2 s and the play clock runs ~38 s before the next one
 * unless the opponent stops it with a timeout. A 4th-down kneel hands the ball over, so it only counts when it ends the game.
 */
export function kneelKill(down, oppTO) {
  const snaps = 5 - down;
  return snaps * 2 + Math.max(0, snaps - 1 - oppTO) * 38;
}

/**
 * Tied late in the 4th with a chip-shot field goal: kneel the clock down and kick it as the last play of the game.
 * Returns 'kneel' | 'fg' while that plan works (the kneels before 4th down plus the play clocks the defense can't stop
 * take the clock down to ~3 s), else null. `o` overrides the state (session: the spot a runner could go down at).
 */
export function drainForFG(m, team, o = {}) {
  const { down = m.down, yl = m.yardLine, running = m.clockRunning, clock = m.clock } = o;
  if (m.quarter !== 4 || m.phase !== 'scrimmage' || m.score[team] !== m.score[1 - team]) return null;
  const run = running ? 37 : 0; // play clock before the next snap
  // A comfortable kick and less than a play clock left: it is the last play, on any down (stopped: kneel once to start it).
  if (clock <= 42 && fgDistance(yl) + 2 <= Math.min(48, kickerMaxFG(m.teams[team], m, team))) return running || clock <= 4 || down === 4 ? 'fg' : 'kneel';
  const k = 4 - down; // kneels before the kick (each loses ~2 yds)
  if (fgDistance(yl) + 2 * k > Math.min(38, kickerMaxFG(m.teams[team], m, team))) return null;
  if (clock - 3 > run + k * 2 + Math.max(0, k - m.timeouts[1 - team]) * 37) return null;
  return k === 0 || clock <= run + 4 ? 'fg' : 'kneel';
}

/** Tied late with the kick already in range: nothing to gain by stopping the clock or throwing. Run it down, kick last. */
export function bleedForFG(m, team) {
  return m.quarter === 4 && m.phase === 'scrimmage' && m.score[team] === m.score[1 - team]
    && fgDistance(m.yardLine) <= Math.min(48, kickerMaxFG(m.teams[team], m, team));
}

/**
 * 4th-down decision from the numbers (game/winprob.js): expected points through three quarters, win probability late
 * in the fourth quarter / OT (score, clock, timeouts, field position). `aggr` (coach tendency, -1..1) shifts how much
 * better going for it has to look. Returns 'go' | 'punt' | 'fg'.
 */
export function fourthDown(m, team, rng, aggr = null) {
  const d = fourthDecision(m, team, aggr ?? (m.teams?.[team]?.coach?.aggr ?? 0));
  return d.choice;
}

export function fourthDecision(m, team, aggr = 0) {
  const yl = m.yardLine, toGo = Math.max(1, Math.round(m.toGo));
  const z = fgZone(m.teams[team], m, team);
  const lead = m.score[team] - m.score[1 - team];
  const fgDist = fgDistance(yl);
  const maxFG = toGo >= 6 ? z.max : z.comfort; // the long-shot band only when a punt nets little
  const o = fourthOptions(toGo, yl, z.comfort, maxFG);
  let v = { go: o.go, punt: o.punt, fg: fgDist <= maxFG ? o.fg : null };
  // Coaches lean conservative: going has to look clearly better early, more so in their own territory.
  let margin = 0.7 + (yl < 40 ? 0.8 : 0) - aggr * 0.35;
  if (lateGame(m)) {
    // Win probability (x100) for each branch.
    const c = convRate(toGo, yl);
    const gain = yl + toGo + 3;
    const succ = gain >= 100 ? wpFor(m, team, { mine: false, yl: 30, lead: lead + 7 }) : wpFor(m, team, { mine: true, yl: gain });
    const fail = wpFor(m, team, { mine: false, yl: 100 - yl });
    v.go = 100 * (c * succ + (1 - c) * fail);
    v.punt = 100 * wpFor(m, team, { mine: false, yl: puntResult(yl) });
    if (v.fg !== null) {
      const p = fgMake(fgDist, z.comfort);
      v.fg = 100 * (p * wpFor(m, team, { mine: false, yl: 30, lead: lead + 3 }) + (1 - p) * wpFor(m, team, { mine: false, yl: Math.max(20, 107 - yl) }));
    }
    // Late: win probability points; when the game is nearly lost anyway, the bigger chance wins.
    margin = Math.min(0.4 - aggr * 0.4, 0.5 * Math.max(v.go, v.punt, v.fg ?? 0));
  } else if (m.quarter === 2 && m.clock < 40 && v.fg !== null) {
    v.go -= 1; // end of the half: take the points
  }
  // Trailing in overtime this is the only possession left: a punt loses.
  if (m.ot && lead < 0) return { choice: v.fg !== null && lead >= -3 ? 'fg' : 'go', values: v };
  // Down 9-11 a field goal makes it one score; down 1-3 it ties or leads. Take it unless the distance is short.
  if (m.quarter >= 4 && ((lead >= -3 && lead < 0) || (lead >= -11 && lead <= -9)) && toGo >= 4 && fgDist <= z.comfort) return { choice: 'fg', values: v };
  // Down 8 a field goal still leaves a touchdown to get: go for it from here, late.
  if (m.quarter >= 4 && m.clock <= 300 && lead === -8 && toGo <= 9 && yl >= 67) return { choice: 'go', values: v };
  // Trailing late: if a punt lets them run the clock out (kneels; our timeouts each save one), the game is over anyway.
  if (m.quarter >= 4 && lead < 0) {
    const need = Math.ceil(-lead / 8); // scores still needed
    const back = m.clock - Math.max(0, 3 - m.timeouts[team]) * 40 - 8; // seconds left when we'd get it back
    if (back < 35 * need) return { choice: v.fg !== null && lead >= -3 ? 'fg' : 'go', values: v };
  }
  // Tied with under a minute, stuck in its own half: punt and play overtime, don't hand them a short field.
  if (m.quarter === 4 && lead === 0 && m.clock <= 60 && yl < 50 && toGo > 2) return { choice: 'punt', values: v };
  // (nobody punts from inside the 33 with the kick in range, whatever a coin-flip in the numbers says)
  const kick = v.fg !== null && (v.fg >= v.punt || yl >= 67) ? 'fg' : 'punt';
  const choice = v.go > v[kick] + margin ? 'go' : kick;
  return { choice, values: v };
}

export function chooseTry(m, team) {
  // Classic two-point chart (margin after the touchdown, before the try), used in the 4th quarter.
  const diff = m.score[team] - m.score[1 - team];
  if (m.quarter < 4) return 'kick';
  return [-10, -9, -5, -2, 1, 5, 12].includes(diff) ? '2pt' : 'kick';
}

/** The last snaps of a half with the offense needing it all at once: somebody has to be deep. */
const lastSnaps = (m) => m.clock <= 25 && m.yardLine < 90 && (m.quarter === 2 || (m.quarter >= 4 && m.score[m.possession] < m.score[1 - m.possession]));

/** Defensive call for the situation. `offPlay` = the offense's call: only its personnel (how many receivers) is read. */
export function chooseDefense(m, team, rng, blitzRate = 0.2, offPlay = null, stats = null) {
  if (m.phase === 'kickoff') return getDefPlay('st_kick_return');
  // the user's own defenses are only for the user
  return pickDefense(m, rng, listDefPlays().filter((p) => !p.custom), blitzRate, offPlay, adjust(m, stats));
}

/** Weights from today: calls being shredded come up less; a ground game that is running over them gets more big bodies. */
function adjust(m, stats) {
  const run = m.stats?.team?.[m.possession], gashed = run?.rushAtt >= 10 && run.rushYds / run.rushAtt >= 5.5;
  return (p) => {
    const c = stats?.[p.id];
    return (c?.n >= 2 && c.yds / c.n >= 8 ? 0.3 : 1) * (gashed && m.toGo <= 8 && defTags(p).cb < 3 ? 2.5 : 1);
  };
}

/** `blitzRate` null = the pool is already all pressures or none (suggestPlays). */
function pickDefense(m, rng, all, blitzRate, offPlay = null, boost = null) {
  const toGo = m.toGo;
  const passDown = m.down >= 3 && toGo >= 6 || m.down === 2 && toGo >= 10 || (m.inTwoMinutes && m.score[m.possession] <= m.score[1 - m.possession]);
  const shortYds = toGo <= 2 || m.yardLine >= 96;
  const last = lastSnaps(m);
  const blitz = blitzRate === null ? null : rng.chance(blitzRate * (last ? 0.3 : m.down === 3 ? 1.5 : 1));
  const prevent = m.inTwoMinutes && m.score[1 - m.possession] - m.score[m.possession] >= 4;
  const wr = offPlay && (offPlay.type === 'run' || offPlay.type === 'pass') ? playTags(offPlay).wr : null;
  const score = (p) => {
    const t = defTags(p), fam = t.fam;
    let w = 1;
    const nickelish = t.cb >= 3 && !t.goal;
    const heavy = /4-4|46|5-2/.test(fam);
    const shell = /Quarter|Prevent/.test(fam);
    if (last && !t.deep) return 0;
    if (shell && !last && (toGo <= 3 || m.yardLine >= 90)) return 0;
    if (t.goal && !shortYds) return 0;
    if (heavy && m.down >= 3 && toGo >= 15) return 0;
    if (!last && m.down >= 3 && toGo <= 1.5 && t.deep >= 4) return 0;
    if (passDown) w *= nickelish ? 2.5 : 0.8;
    if (shortYds) w *= t.goal ? 6 : nickelish ? 0.3 : 1.5;
    // Match the receivers on the field: corners for a spread set, big people for a heavy one.
    if (wr >= 4) w *= t.cb < 3 ? 0 : t.cb >= 4 ? 1.8 : 1;
    else if (wr === 3) w *= t.goal ? (m.yardLine >= 96 ? 0.3 : 0) : t.cb < 3 ? (shortYds ? 0.5 : 0) : 1;
    else if (wr !== null && !last) w *= t.cb < 3 ? (wr === 2 ? 4 : 6) : t.cb >= 4 ? (wr === 2 ? 0.3 : passDown && !shortYds ? 0.15 : 0) : 1;
    // Heavy run fronts on short yardage, the prevent shells only when protecting a lead late or on very long downs.
    if (heavy) w *= shortYds ? 3 : passDown ? 0.15 : 0.6;
    if (shell) w *= prevent ? 6 : passDown && toGo >= 15 ? 0.8 : 0.02;
    if (blitz !== null) w *= blitz === t.heat ? 1 : 0.1;
    if (p.coverage === 'man' && !prevent) w *= 1.3;
    if (t.rushers >= 6) w *= 0.6; // sending the house is rare
    if (prevent) w *= /cover 4|quarters|prevent|cover 3|cover 6|deep/i.test(p.name) ? 4 : 0.4;
    return boost ? w * boost(p) : w;
  };
  return all.length ? rng.weighted(all, score) : null;
}

/** What a defensive call is: its family, corners, men deep, rushers. */
function defTags(p) {
  if (p._tags) return p._tags;
  const f = getDefFormation(p.formation), fam = f?.family || '', { rushers } = pressureOf(p);
  p._tags = { fam, goal: fam === 'Goal', cb: (f?.players || []).filter((q) => q.p === 'CB').length, deep: Object.values(p.assign || {}).filter((a) => /^zone:deep/.test(a)).length, rushers, heat: rushers >= 5 };
  return p._tags;
}

/** Special-teams defensive look for a known special offensive call. */
export function defenseForSpecial(offPlay) {
  // An onside kick is declared (dynamic kickoff rules): the receiving team brings its hands team.
  if (offPlay.type === 'kickoff') return getDefPlay(offPlay.kick === 'onside' ? 'st_onside_return' : 'st_kick_return');
  if (offPlay.fake) return getDefPlay(offPlay.fake === 'punt' ? 'st_punt_return' : 'st_fg_block'); // the fake fools them
  if (offPlay.type === 'punt') return getDefPlay('st_punt_return');
  if (offPlay.type === 'fg') return getDefPlay('st_fg_block');
  return null;
}

/** Seconds of play clock the CPU offense uses before snapping (tempo). */
export function cpuTempo(m, team, rng) {
  const lead = m.score[team] - m.score[1 - team];
  if (m.phase === 'scrimmage' && m.possession === team && shouldKneel(m, team)) return 39.5; // victory formation: let the play clock run all the way down
  const drain = m.phase === 'scrimmage' && m.possession === team ? drainForFG(m, team) : null;
  if (drain === 'kneel') return 39.5;
  if (drain === 'fg') return Math.min(39.5, Math.max(0, m.clock - 3)); // snap the walk-off kick with ~3 s left
  if (m.phase === 'scrimmage' && m.possession === team && bleedForFG(m, team)) return 37 + rng.next() * 2;
  if (hurryUp(m, team) && (m.quarter !== 2 || lead <= 0)) return 10 + rng.next() * 5; // hurry-up: 10-15 s whistle to snap
  if (m.quarter === 2 && m.inTwoMinutes && m.clock <= hurryFrom(m) && !hurryUp(m, team)) return 37 + rng.next() * 2; // not driving before the half: no hurry
  if (m.quarter >= 4 && m.clock < 480 && lead < -8) return 14 + rng.next() * 6; // down two scores: quicker before the two-minute warning
  if (m.quarter >= 4 && lead > 0 && m.clock < 360) return 37 + rng.next() * 2; // milk the clock
  return 31 + rng.next() * 7; // pro offenses snap with a few seconds left on the 40-second clock
}

/**
 * Icing the kicker: the defense calls timeout just before a field goal that would tie or win it late (or end
 * the half), if it has one to spare.
 */
export function wantsIce(m, defTeam, kickTeam) {
  if (m.timeouts[defTeam] <= 0 || m.phase !== 'scrimmage' || m.over) return false;
  const margin = m.score[defTeam] - m.score[kickTeam]; // what the kick has to make up
  const clutch = (m.quarter >= 4 && m.clock <= 40 && margin >= 0 && margin <= 3) || (m.quarter >= 5 && margin >= 0 && margin <= 3);
  return clutch;
}

/**
 * Should this team call a timeout right now (between plays, the clock running)? Only when stopping the clock buys something:
 *  - never early, never with the clock already stopped, never right before the two-minute warning (a free stop),
 *  - offense: trailing / tied late in the 4th (tied: only past its own 30, deep in its own end it plays for overtime), or
 *    driving before the half (past its own 40, or past its 25 with 30+ s left); never when ahead,
 *  - defense: only while trailing / tied in the 4th (to get the ball back), or before the half when the other team is backed
 *    up in its own end and not kneeling (a punt could give us a shot); never when ahead.
 */
export function cpuTimeout(m, team) {
  if (m.timeouts[team] <= 0 || !m.clockRunning || m.over || m.phase !== 'scrimmage') return false;
  const q4 = m.quarter >= 4, q2 = m.quarter === 2;
  if (!(q2 && m.clock < 120) && !(q4 && m.clock < 150)) return false;
  // The two-minute warning stops the clock for free: don't spend a timeout just before it.
  if ((q2 || m.quarter === 4) && m.clock > 120 && !m.twoMinWarned?.[m.quarter]) return false;
  const lead = m.score[team] - m.score[1 - team];
  if (q4 && (lead < -16 || (lead < -8 && m.clock < 60))) return false; // out of reach: let it end
  if (m.possession === team) {
    if (q4) {
      if (lead > 0) return false;
      if (lead === 0 && (m.yardLine < 30 || bleedForFG(m, team))) return false;
      return m.clock < 75;
    }
    // Before the half: hurry to the line first, and spend timeouts only once the time gets short (more of them, sooner).
    if (m.clock > 20 + 12 * m.timeouts[team] || shouldKneel(m, team)) return false;
    return m.yardLine >= 40 || (lead <= 0 && m.yardLine >= 20); // a leader only stops the clock once a field goal is in reach
  }
  if (q4) return lead <= 0;
  return lead <= 0 && m.yardLine < 30 && m.clock < 60 && !shouldKneel(m, 1 - team); // never when ahead, or vs a kneel
}
