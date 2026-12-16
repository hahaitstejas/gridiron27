import { listOffPlays, listDefPlays, getOffPlay, getDefPlay, getOffFormation, getDefFormation } from '../data/playbook.js';
import { ROUTES } from '../data/routes.js';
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
  const f = getOffFormation(p.formation);
  const tags = {
    run: p.type === 'run',
    pass: p.type === 'pass',
    deep: p.type === 'pass' && deep >= 2,
    quick: p.type === 'pass' && quick >= Math.max(2, routes.length / 2),
    goalLine: /goal/i.test(p.formation) || /goal/i.test(f?.family || ''),
    shotgun: /gun/i.test(p.formation),
    sneak: p.run?.carrier === 'QB',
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
  const kpw = k ? k.ratings.kickPower : 80, kac = k ? k.ratings.kickAccuracy : 78;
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

const clamp01 = (x) => Math.max(0.02, Math.min(0.95, x));

/** Is this team in a two-minute drill (trailing late, or driving before the half)? */
export function hurryUp(m, team) {
  const lead = m.score[team] - m.score[1 - team];
  // Trailing in the 4th: hurry once the clock is short of what the scores still needed take (~2:20 a drive).
  if (m.quarter >= 4 && lead < 0 && m.clock < Math.ceil(-lead / 8) * 140 + 20) return true;
  if (!m.inTwoMinutes) return false;
  return m.quarter === 2 ? !(lead > 0 && m.yardLine < 20) : lead <= 0;
}

/** Decide what to do on the current snap. Returns a play object (may be special teams). */
export function chooseOffense(m, team, rng, smart = 0.85) {
  const s = m.situation();
  if (m.phase === 'kickoff') {
    const trailingLate = m.quarter >= 4 && m.clock < 150 && s.lead < 0 && s.lead >= -16;
    if (trailingLate && rng.chance(0.8)) return getOffPlay('st_onside');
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
    if (d === 'punt') return m.toGo <= 2 && m.yardLine >= 30 && m.yardLine <= 60 && rng.next() < 0.04 ? getOffPlay(rng.next() < 0.5 ? 'st_fake_punt' : 'st_fake_punt_pass') : getOffPlay('st_punt');
    if (d === 'fg') return m.toGo <= 3 && rng.next() < 0.025 ? getOffPlay('st_fake_fg') : getOffPlay('st_fg');
  }
  const fgDist = fgDistance(m.yardLine);
  // Last seconds of a half: any kick inside the long-shot range (nothing to lose).
  const lastShot = kickerMaxFG(m.teams[team], m, team, true) + (m.quarter === 2 ? 2 : 0);
  if ((m.quarter === 2 || q4) && m.clock < 8 && !m.clockRunning && fgDist <= lastShot && (m.quarter === 2 || (lead >= -3 && lead <= 0))) return getOffPlay('st_fg');
  if ((m.quarter === 2 || q4) && m.clock < 4 && m.clockRunning && fgDist <= lastShot) return getOffPlay('st_fg');
  // The clock stopped, a makeable kick that ties / wins (or ends the half with points), little time: kick it now rather
  // than risk one more play running the clock out.
  const comfy = fgDistance(m.yardLine) <= kickerMaxFG(m.teams[team], m, team, false);
  // With a timeout left there's time for one more play first (then the timeout): kick only when it's the last chance.
  const early = m.timeouts[team] > 0 ? 8 : 0;
  if (!m.clockRunning && comfy && m.down >= 2 && ((q4 && lead >= -3 && lead <= 0 && m.clock <= (early || 20)) || (m.quarter === 2 && m.clock <= (early || 12)))) return getOffPlay('st_fg');

  // Last play, too far for a kick, needing a touchdown: Hail Mary.
  const needTD = m.quarter === 2 ? fgDist > lastShot : q4 && lead < 0 && lead >= -8;
  if ((m.quarter === 2 || q4) && needTD && m.yardLine >= 35 && m.yardLine < 75 && (m.clock <= 6 || (m.clock <= 12 && m.timeouts[team] === 0 && m.clockRunning))) return getOffPlay('hail_mary_hail_mary__hail_mary');
  // Now and then a trick play, early downs with room to work (never in the red zone or a two-minute drill).
  if (m.down <= 2 && m.yardLine >= 35 && m.yardLine <= 75 && !m.inTwoMinutes && rng.next() < 0.012) {
    const tricks = listOffPlays().filter((p) => p.trick);
    if (tricks.length) return rng.pick(tricks);
  }
  // Run/pass mix.
  let run = 0.45;
  const toGo = m.toGo;
  if (m.down === 1) run = 0.5;
  if (m.down === 2) run = toGo >= 8 ? 0.35 : toGo <= 3 ? 0.55 : 0.45;
  if (m.down >= 3) run = toGo <= 2 ? 0.55 : toGo <= 4 ? 0.3 : 0.1;
  if (m.yardLine >= 95) run += 0.15;
  // Two-minute drill (always before the half unless backed up and ahead): throw, and with no timeouts left
  // stay away from runs in the middle of the field that keep the clock moving.
  const drill = hurryUp(m, team);
  if (drill) run = m.timeouts[team] === 0 ? 0.02 : 0.1;
  else if (m.quarter === 2 && m.inTwoMinutes) run = 0.7; // ahead and backed up before the half: run it, keep the clock going
  // Needing points with the clock nearly gone (no time to line up again after a tackle in bounds): throw, never run.
  if (q4 && lead > 0 && m.clock < 360) run = 0.75;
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
  return pickPlay(m, rng, {
    run: wantRun,
    deep: !wantRun && ((q4 && lead < -3 && m.clock <= 40 && m.yardLine < 70) || toGo >= 12 || style === 'airraid' || (m.inTwoMinutes && lead < 0 && m.yardLine < 60) || (m.bigAllowed?.[1 - team] ?? 0) >= 3 /* LH5: sudden change after a takeaway */ || (m.driveStart?.plays === 0 && /Interception|Fumble/.test(m.drives?.at(-1)?.result || ''))) && rng.chance(style === 'airraid' ? 0.45 : 0.55),
    quick: !wantRun && (toGo <= 5 || (m.down === 3 && toGo <= 7) || style === 'westcoast' || style === 'spread') && rng.chance(style === 'westcoast' ? 0.75 : 0.6),
    sideline: !wantRun && drill && m.timeouts[team] <= 1, sidelineHard: !wantRun && drill && m.timeouts[team] === 0,
    goalLine: m.yardLine >= 97,
    shortYardage: toGo <= 1,
    pa: !wantRun && (m.runStreak?.[team] ?? 0) >= 2,
    screen: !wantRun && (m.defCalls?.[1 - team]?.[0] ?? 0) >= 8 && m.defCalls[1 - team][1] / m.defCalls[1 - team][0] > 0.35,
  });
}

// Plays built around the QB running the ball (designed runs, options): only for a QB who can run.
const qbRun = (p) => p.type === 'run' && (p.run.carrier === 'QB' || p.run.style === 'read' || p.run.style === 'speed_option') && p.id !== 'gl_sneak';

function pickPlay(m, rng, want) {
  const team = m.teams?.[m.possession];
  const qb = team?.roster.find((x) => x.id === team.depth?.QB?.[0]);
  const mobile = (qb?.ratings?.speed ?? 0) >= 76;
  // The CPU sticks to the stock playbook (trick plays are called on purpose, below).
  let pool = listOffPlays().filter((p) => !p.custom && !p.trick && !p.hail && (mobile || !qbRun(p)));
  const score = (p) => {
    const t = playTags(p);
    let w = 1;
    if (want.run !== undefined) w *= want.run === t.run ? 6 : 0.2;
    if (want.deep && t.deep) w *= 3;
    else if (t.deep) w *= 0.4; // deep shots are a change-up, not the base offense
    if (t.pass && p.pa && !want.run && m.down >= 3) w *= 0.3; // nobody bites on play action on 3rd and long
    if (want.quick && t.quick) w *= 3;
    if (want.screen && p.screen) w *= 3;
    if (want.pa && p.pa) w *= 3;
    if (want.sideline) w *= t.sideline ? (want.sidelineHard ? 6 : 3) : (want.sidelineHard ? 0.25 : 0.5);
    if (want.deep && t.quick) w *= 0.4;
    if (want.goalLine) w *= t.goalLine ? 3 : t.deep ? 0.2 : 1;
    if (want.shortYardage && t.sneak) w *= m.toGo < 1 ? 6 : 3; // NH4: inches: the QB sneak
    if (!want.goalLine && t.goalLine) w *= 0.15;
    if (!want.shortYardage && t.sneak) w *= 0.1;
    return w;
  };
  return rng.weighted(pool, score);
}

export function shouldKneel(m, team) {
  const lead = m.score[team] - m.score[1 - team];
  if (m.yardLine < 4) return false; // a kneel from the 1-3 would back into a safety
  // End of the half deep in its own end (any score): nothing to gain, a turnover to lose.
  if (m.quarter === 2 && m.clock <= 40 && m.yardLine < 25 && (m.down < 4 || m.clock <= 2)) return true;
  if (lead <= 0) return false;
  if (m.quarter >= 4 && m.clock <= kneelKill(m.down, m.timeouts[1 - team])) return true;
  if (m.quarter === 2 && m.clock <= 25 && m.yardLine < 50 && (m.down < 4 || m.clock <= 2)) return true;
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
  const k = 4 - down; // kneels before the kick (each loses ~2 yds)
  if (fgDistance(yl) + 2 * k > Math.min(38, kickerMaxFG(m.teams[team], m, team))) return null;
  const run = running ? 37 : 0; // play clock before the next snap
  if (clock - 3 > run + k * 2 + Math.max(0, k - m.timeouts[1 - team]) * 37) return null;
  return k === 0 || clock <= run + 4 ? 'fg' : 'kneel';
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
  let margin = 0.25 + (yl < 40 ? 0.8 : 0) - aggr * 0.35;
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
  // Trailing late: if a punt lets them run the clock out (kneels; our timeouts each save one), the game is over anyway.
  if (m.quarter >= 4 && lead < 0) {
    const need = Math.ceil(-lead / 8); // scores still needed
    const back = m.clock - Math.max(0, 3 - m.timeouts[team]) * 40 - 8; // seconds left when we'd get it back
    if (back < 35 * need) return { choice: v.fg !== null && lead >= -3 ? 'fg' : 'go', values: v };
  }
  const kick = v.fg !== null && v.fg >= v.punt ? 'fg' : 'punt';
  const choice = v.go > v[kick] + margin ? 'go' : kick;
  return { choice, values: v };
}

export function chooseTry(m, team) {
  // Classic two-point chart (margin after the touchdown, before the try), used in the 4th quarter.
  const diff = m.score[team] - m.score[1 - team];
  if (m.quarter < 4) return 'kick';
  return [-10, -9, -5, -2, 1, 5, 12].includes(diff) ? '2pt' : 'kick';
}

/** Defensive call for the situation. */
export function chooseDefense(m, team, rng, blitzRate = 0.2) {
  if (m.phase === 'kickoff') return getDefPlay('st_kick_return');
  const all = listDefPlays().filter((p) => !p.custom); // the user's own defenses are only for the user
  const s = m.situation();
  const off = s.possession;
  // Special teams looks.
  return pickDefense(m, rng, all, blitzRate, off);
}

function pickDefense(m, rng, all, blitzRate) {
  const toGo = m.toGo;
  const passDown = m.down >= 3 && toGo >= 6 || m.down === 2 && toGo >= 10 || (m.inTwoMinutes && m.score[m.possession] <= m.score[1 - m.possession]);
  const shortYds = toGo <= 2 || m.yardLine >= 96;
  const blitz = rng.chance(blitzRate * (m.down === 3 ? 1.5 : 1));
  const prevent = m.inTwoMinutes && m.score[1 - m.possession] - m.score[m.possession] >= 4;
  return rng.weighted(all, (p) => {
    const fam = getDefFormation(p.formation)?.family || '';
    let w = 1;
    const nickelish = /Nickel|Dime|Dollar|Quarter|Prevent|3-3-5|4-2-5|2-4-5|2-5/.test(fam);
    const goal = fam === 'Goal';
    const heavy = /4-4|46|5-2/.test(fam);
    const shell = /Quarter|Prevent/.test(fam);
    if (passDown) w *= nickelish ? 4 : 0.6;
    if (shortYds) w *= goal ? 6 : nickelish ? 0.3 : 1.5;
    if (!shortYds && goal) w *= 0.05;
    // Heavy run fronts on short yardage, the prevent shells only when protecting a lead late or on very long downs.
    if (heavy) w *= shortYds ? 3 : passDown ? 0.15 : 0.6;
    if (shell) w *= prevent ? 6 : passDown && toGo >= 15 ? 0.8 : 0.02;
    const isBlitz = !!p.blitz || /blitz|fire|zero/i.test(p.name);
    w *= blitz ? (isBlitz ? 4 : 0.6) : (isBlitz ? 0.3 : 1);
    if (prevent) w *= /cover 4|quarters|prevent|cover 3|cover 6|deep/i.test(p.name) ? 4 : 0.4;
    return w;
  });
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
  if (hurryUp(m, team) && (m.quarter !== 2 || lead <= 0)) return 10 + rng.next() * 5; // hurry-up: 10-15 s whistle to snap
  if (m.quarter === 2 && m.inTwoMinutes && !hurryUp(m, team)) return 37 + rng.next() * 2; // not driving before the half: no hurry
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
  if (m.possession === team) {
    if (q4) {
      if (lead > 0) return false;
      if (lead === 0 && m.yardLine < 30) return false;
      return m.clock < 75;
    }
    return m.yardLine >= 40 || (lead <= 0 && m.yardLine >= 25 && m.clock >= 30); // a leader only stops the clock once a field goal is in reach
  }
  if (q4) return lead <= 0;
  return lead <= 0 && m.yardLine < 30 && m.clock < 60 && !shouldKneel(m, 1 - team); // never when ahead, or vs a kneel
}
