import { expectedPoints, epFirst, TD_VALUE, FG_VALUE, lateGame, wpFor, stateValue } from './winprob.js';
// Penalty definitions, enforcement and automatic accept/decline (pure logic).
// Yard lines are from the offense's own goal line (0..100), as in Match.

export const PENALTIES = {
  false_start: { name: 'False start', side: 'off', yards: 5, dead: true },
  delay_of_game: { name: 'Delay of game', side: 'off', yards: 5, dead: true },
  offsides: { name: 'Offsides', side: 'def', yards: 5, dead: true },
  offsides_live: { name: 'Offsides', side: 'def', yards: 5 }, // the defender jumped and the snap came anyway: free play
  holding_off: { name: 'Holding', side: 'off', yards: 10 },
  holding_def: { name: 'Defensive holding', side: 'def', yards: 5, autoFirst: true },
  dpi: { name: 'Pass interference', side: 'def', spot: true, autoFirst: true },
  roughing: { name: 'Roughing the passer', side: 'def', yards: 15, tackOn: true, autoFirst: true },
  facemask_def: { name: 'Face mask', side: 'def', yards: 15, tackOn: true, autoFirst: true },
  facemask_off: { name: 'Face mask', side: 'off', yards: 15 },
  horse_collar: { name: 'Horse collar tackle', side: 'def', yards: 15, tackOn: true, autoFirst: true },
  grounding: { name: 'Intentional grounding', side: 'off', yards: 10, lossOfDown: true },
  illegal_formation: { name: 'Illegal formation', side: 'off', yards: 5 },
  illegal_motion: { name: 'Illegal motion', side: 'off', yards: 5 },
  opi: { name: 'Offensive pass interference', side: 'off', yards: 10 },
  illegal_contact: { name: 'Illegal contact', side: 'def', yards: 5, autoFirst: true },
  unr_def: { name: 'Unnecessary roughness', side: 'def', yards: 15, tackOn: true, autoFirst: true },
  unr_off: { name: 'Unnecessary roughness', side: 'off', yards: 15 },
  running_into_kicker: { name: 'Running into the kicker', side: 'def', yards: 5 },
  ibb: { name: 'Illegal block in the back', side: 'def', yards: 10 }, // a return team's foul, applied to the result inside the sim (fouls.js returnFoul)
  fc_interference: { name: 'Fair catch interference', side: 'off', yards: 15 }, // the kicking team's foul
  roughing_kicker: { name: 'Roughing the kicker', side: 'def', yards: 15, autoFirst: true },
};

/** Fouls enforced on punts and field goals (the rest are ignored on kicks). */
export const KICK_FOULS = new Set(['running_into_kicker', 'roughing_kicker', 'fc_interference']);

export { expectedPoints };

/**
 * Value to the offense (team `off`) of a resulting state: `st` = { own: bool (offense keeps it), down, toGo, yl (from
 * the possessing team's goal), pts (points the offense scored, negative = conceded) }. Expected points early, win
 * probability (x20) late in the game, so a defense declines to force 4th & short instead of giving 3rd & long.
 */
export function stateVal(m, off, st) {
  const pts = st.pts || 0;
  if (!lateGame(m)) {
    if (st.scored) return st.pts > 0 ? (st.pts === 3 ? FG_VALUE : st.pts === 2 ? 1.5 : TD_VALUE) : -(st.pts === -2 ? 3 : TD_VALUE);
    return st.own ? expectedPoints(st.yl, st.down, st.toGo) : -epFirst(st.yl);
  }
  if (st.scored) return 20 * wpFor(m, off, { mine: pts === -6, yl: pts === -2 ? 40 : 30, lead: m.score[off] - m.score[1 - off] + (pts === 6 ? 7 : pts === -6 ? -7 : pts) });
  return st.own ? stateValue(m, off, st.down, st.toGo, st.yl) : 20 * wpFor(m, off, { mine: false, yl: st.yl });
}

/** The state the play itself produced (the penalty declined). */
function playState(m, r) {
  const off = r.offTeam;
  if (r.kickType === 'fg' && r.possTeam === off && !r.touchdown) return r.fgGood ? { scored: true, pts: 3 } : { own: false, yl: Math.max(20, 107 - m.yardLine) };
  if (r.touchdown === off) return { scored: true, pts: 6 };
  if (r.touchdown !== null && r.touchdown !== undefined) return { scored: true, pts: -6 };
  if (r.safety) return { scored: true, pts: -2 };
  if (r.possTeam !== off) return { own: false, yl: r.touchback ? 20 : m.ylOf(r.possTeam, r.spotX) };
  const yl = r.incomplete ? m.yardLine : m.ylOf(off, r.spotX);
  if (yl >= m.firstYL) return { own: true, down: 1, toGo: Math.min(10, 100 - yl), yl };
  if (m.down + 1 > 4) return { own: false, yl: 100 - yl };
  return { own: true, down: m.down + 1, toGo: m.firstYL - yl, yl };
}

/**
 * Value (to the offense) of the state the play itself produced, if the penalty were declined.
 * `m` = Match before the play, `r` = PlaySim result.
 */
export function valueOfPlay(m, r) {
  return stateVal(m, r.offTeam, playState(m, r));
}

/**
 * Enforce a foul. Returns the outcome: { accepted, text, newYL, autoFirst, lossOfDown, team, replay }.
 * foul = { type, team (offending team index), spotX (absolute x for spot fouls), player }
 */
export function enforce(m, foul, r) {
  const def = PENALTIES[foul.type];
  const off = m.possession;
  const offending = foul.team === off ? 'off' : 'def';
  // Where the yards are walked off from: the line of scrimmage, but a personal foul on the runner goes on the end of the play (which counts), and
  // holding on a run past the line is walked off from the hold (or where the run ended, if that's shorter).
  const end = r && r.possTeam === off && !r.incomplete && !r.kickType && r.touchdown == null && !r.safety && m.phase === 'scrimmage' ? m.ylOf(off, r.spotX) : null;
  const tackOn = offending === 'def' && !!def.tackOn && end > m.yardLine;
  const yl = tackOn ? end : foul.type === 'holding_off' && foul.run && end !== null ? Math.max(m.yardLine, Math.min(end, m.ylOf(off, foul.spotX))) : m.yardLine;
  let newYL;
  if (def.spot && foul.spotX !== undefined) {
    // Spot foul (pass interference): ball at the spot; in the end zone it goes to the 1.
    newYL = Math.min(99, m.ylOf(off, foul.spotX));
    if (newYL <= yl) newYL = Math.min(99, yl + 1);
  } else if (offending === 'off') {
    // Half the distance to the goal if the full penalty would be more than that.
    const yards = Math.min(def.yards, yl / 2);
    newYL = yl - yards;
    if (foul.type === 'grounding' && foul.spotX !== undefined) newYL = Math.min(newYL, m.ylOf(off, foul.spotX));
  } else {
    const yards = Math.min(def.yards, (100 - yl) / 2);
    newYL = yl + yards;
  }
  const who = foul.player ? `, #${foul.player.number}` : '';
  const sideTxt = offending === 'off' ? 'offense' : 'defense';
  const yds = Math.round(Math.abs(newYL - yl));
  const autoFirst = !!def.autoFirst;
  const lossOfDown = !!def.lossOfDown;
  let text = `${def.name}, ${sideTxt}${who}. ${yds} yard penalty`;
  if (autoFirst) text += ', automatic first down';
  else if (lossOfDown) text += ', loss of down';
  else if (!def.dead) text += `, repeat ${['', '1st', '2nd', '3rd', '4th'][m.down]} down`;
  const outcome = { type: foul.type, team: foul.team, newYL, fromYL: yl, yards: yds, autoFirst, lossOfDown, text, accepted: true, dead: !!def.dead, replay: !lossOfDown };
  if (tackOn) { outcome.tackOn = true; outcome.z = r.spotZ; outcome.text = text.replace(' yard penalty', ' yards added to the play'); }
  else if (def.spot) outcome.z = foul.spotZ; // a spot foul: that side of the field too
  if (foul.type === 'fc_interference' && r) { // the receivers' ball, 15 yards on from where he was hit
    const at = m.ylOf(1 - off, foul.spotX);
    Object.assign(outcome, { newYL: yl, yards: Math.round(Math.min(15, (100 - at) / 2)), kickSpot: Math.max(1, at + Math.min(15, (100 - at) / 2)), z: foul.spotZ, replay: false });
    outcome.text = outcome.acceptText = `${def.name}${who}. ${outcome.yards} yards from the spot`;
    return outcome;
  }

  if (def.dead || !r) return outcome;
  // Accept or decline: the fouled team takes whichever leaves them better off.
  const playVal = valueOfPlay(m, r);
  const clock = m.clock;
  if (offending === 'def' && clock <= 0) m.clock = 4; // accepting buys an untimed down, so judge it as a live one
  let penVal;
  if (offending === 'off') {
    const down = lossOfDown ? m.down + 1 : m.down;
    penVal = stateVal(m, off, down > 4 ? { own: false, yl: 100 - newYL } : { own: true, down, toGo: m.firstYL - newYL, yl: newYL });
    outcome.accepted = penVal < playVal; // defense wants the lower offensive value
  } else {
    penVal = stateVal(m, off, autoFirst || newYL >= m.firstYL ? { own: true, down: 1, toGo: Math.min(10, 100 - newYL), yl: newYL } : { own: true, down: m.down, toGo: m.firstYL - newYL, yl: newYL });
    outcome.accepted = penVal > playVal;
  }
  m.clock = clock;
  // NH8: offensive holding or grounding in its own end zone is a safety (the defense takes it unless the play already scored for it).
  if ((foul.type === 'holding_off' || foul.type === 'grounding') && foul.spotX !== undefined && m.phase === 'scrimmage' && m.ylOf(off, foul.spotX) < 0) {
    outcome.safety = true; outcome.newYL = yl; outcome.replay = false;
    outcome.text = `${foul.type === 'grounding' ? 'Intentional grounding' : 'Holding'} in the end zone, offense${who}. Safety`;
    outcome.accepted = !r.safety && !(r.turnover && r.touchdown != null);
  }
  outcome.acceptText = outcome.text;
  if (!outcome.accepted) outcome.text = `${def.name}, ${sideTxt}${who} — declined`;
  return outcome;
}

/**
 * Home crowd noise when the visitors (team 1) have the ball, 0..1: third and fourth downs, a close fourth quarter and
 * the red zone get loud, rivals (same division) more so. Neutral sites (settings.neutral) are quiet. Road offenses false-start
 * more in the noise.
 */
export const rivals = (t) => !!t?.[1]?.division && t[0].conference === t[1].conference && t[0].division === t[1].division;
export function crowdNoise(m) {
  if (m.settings?.neutral || m.possession !== 1 || m.phase !== 'scrimmage') return 0;
  let n = 0.25;
  if (m.down >= 3) n += 0.3;
  if (m.quarter >= 4 && Math.abs(m.score[0] - m.score[1]) <= 8) n += 0.25;
  if (m.yardLine >= 80) n += 0.15;
  if (m.settings?.gameDay?.prime) n *= 1.25; // prime time: the building is louder
  if (rivals(m.teams)) n *= 1.25;
  return Math.min(1, n);
}

export const LOUD = 0.65; // crowdNoise from here on: the screen trembles and the visitors can miss things

/**
 * How much faster this kick's needle runs (1 = normal): louder road kicks, and late kicks he must make (tied or down 3 or less
 * in the last 2 minutes or overtime; a PAT only tied or down 1). Settings → Pressure moments turns it off.
 */
export function kickNerve(m) {
  if (m.settings?.pressure === false || (m.phase !== 'scrimmage' && m.phase !== 'try')) return 1;
  const t = m.possession, behind = m.score[1 - t] - m.score[t];
  const late = m.quarter > 4 || (m.quarter === 4 && m.clock <= 120);
  const must = late && behind >= 0 && behind <= (m.phase === 'try' ? 1 : 3);
  const loud = t === 1 && crowdNoise({ ...m, phase: 'scrimmage', down: 4, yardLine: 0 }) >= LOUD;
  return 1 + (loud ? 0.08 : 0) + (must ? 0.12 : 0);
}

/** Random pre-snap fouls (CPU-side mistakes). Returns a foul or null. */
export function rollPresnapFoul(m, sim, rng, rate = 1) {
  if (m.phase !== 'scrimmage' || sim.isKick) return null;
  const off = sim.offense();
  const ol = off.filter((p) => ['LT', 'LG', 'C', 'RG', 'RT'].includes(p.slot));
  const awr = ol.reduce((a, p) => a + p.r.awareness, 0) / Math.max(1, ol.length);
  const legs = ol.reduce((a, p) => a + (p.energy ?? 1), 0) / Math.max(1, ol.length); // AS6: a gassed line jumps more
  if (rng.chance(0.007 * rate * (1 + (70 - awr) / 40) * (1 + crowdNoise(m) * 1.6) * (1 + Math.max(0, 0.9 - legs) * 3))) {
    const p = rng.pick(ol.length ? ol : off);
    return { type: 'false_start', team: sim.offIdx, player: p };
  }
  if (rng.chance(0.005 * rate)) {
    const dl = sim.defense().filter((p) => /E$|DT/.test(p.slot));
    return { type: 'offsides', team: sim.defIdx, player: rng.pick(dl.length ? dl : sim.defense()) };
  }
  return null;
}

const ORD = ['', '1st', '2nd', '3rd', '4th'];

/**
 * What accepting or declining a foul would leave, for the accept/decline choice:
 * { name, yards, accept, decline } as short "1st & 10 on OPP 13" style lines.
 * `place(yl)` names a yard line (from the offense's goal) for display.
 */
export function describeChoice(m, outcome, r, place) {
  const def = PENALTIES[outcome.type];
  const off = m.possession;
  const situation = (down, yl, firstYL) => {
    const togo = firstYL >= 100 ? 'Goal' : String(Math.max(1, Math.round(firstYL) - Math.round(yl)));
    return `${ORD[down]} & ${togo} on ${place(yl)}`;
  };
  // Accepting: the penalty yardage, then the down that follows.
  const nyl = outcome.newYL;
  let accept;
  const offending = outcome.team === off ? 'off' : 'def';
  if (outcome.kickSpot) accept = `Your ball, ${outcome.yards} yards from the spot`;
  else if (outcome.safety) accept = 'Safety: 2 points and their free kick';
  else if (outcome.autoFirst || (offending === 'def' && nyl >= m.firstYL)) accept = situation(1, nyl, Math.min(100, nyl + 10));
  else if (offending === 'off' && outcome.lossOfDown && m.down >= 4) accept = 'Turnover on downs';
  else accept = situation(offending === 'off' && outcome.lossOfDown ? m.down + 1 : m.down, nyl, m.firstYL);
  // Declining: the play stands.
  let decline;
  if (r.touchdown === off) decline = 'Touchdown stands';
  else if (r.touchdown !== null && r.touchdown !== undefined) decline = 'Defensive touchdown stands';
  else if (r.safety) decline = 'Safety stands';
  else if (r.kickType === 'fg' && r.possTeam === off) decline = r.fgGood ? 'Field goal is good (+3)' : 'Missed field goal stands';
  else if (r.kickType === 'punt' && r.possTeam !== off) decline = 'Punt stands';
  else if (r.possTeam !== off) decline = r.interception ? 'Interception stands' : 'Turnover stands';
  else {
    const yl = r.incomplete ? m.yardLine : m.ylOf(off, r.spotX);
    if (yl >= m.firstYL) decline = situation(1, yl, Math.min(100, yl + 10));
    else if (m.down >= 4) decline = 'Turnover on downs';
    else decline = situation(m.down + 1, yl, m.firstYL);
  }
  return { name: def.name, yards: outcome.yards ?? Math.round(Math.abs(nyl - m.yardLine)), accept, decline };
}
