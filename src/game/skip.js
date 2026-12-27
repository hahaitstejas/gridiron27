// Fast Forward: the CPU plays both sides headless (session.fast) until the point asked for, then the humans take over
// again. "Moments" mode plays only the drives that matter and forwards through the rest. Pure logic.

/** Why this snap is a big moment for `team`, or null. */
export function momentAt(m, team) {
  if (m.over || m.phase !== 'scrimmage') return null;
  const mine = m.possession === team, gap = Math.abs(m.score[0] - m.score[1]);
  if (m.quarter >= 4 && m.clock <= 300 && gap <= 8) return 'Crunch time';
  if (m.quarter === 2 && m.clock <= 120 && gap <= 16) return 'Two-minute drill';
  if (m.yardLine >= 80) return mine ? 'Red zone' : 'Goal-line stand';
  return null;
}

/** The choices for where this game stands: [label, kind]. */
export function skipOptions(s) {
  const m = s.match, mine = s.humanTeams.length === 1;
  return [
    ['Next play', 'play'],
    ...(mine ? [['My next offense drive', 'offense'], ['My next defense drive', 'defense'], ['Next big moment', 'moment']] : [['Next drive', 'drive']]),
    ...((m.quarter === 2 || m.quarter === 4) && m.clock > 120 ? [['Two-minute warning', 'twoMinute']] : []),
    ...(m.quarter <= 2 ? [['Halftime', 'half']] : []),
    ...(m.quarter === 1 || m.quarter === 3 ? [['End of quarter', 'quarter']] : []),
    ['End of game', 'end'],
    ...(mine && s.lock === null ? [s.moments ? ['Stop moments only', 'all'] : ['Play moments only', 'moments']] : []),
  ];
}

/** Hand both teams to the CPU. Call between plays. */
export function startSkip(s, kind) {
  const m = s.match, humans = [...s.humanTeams];
  s.skip = { kind, humans, quarter: m.quarter, plays: s.plays, drive: m.driveStart, inMoment: !!momentAt(m, humans[0]) && m.driveStart };
  s.fast = true;
  s.skippedPlays = true; // main.js: no difficulty suggestion off a game the CPU mostly played
  s.watching = false;
  s.holdHuddle = false; // nobody draws the huddle now, so main.js never lets go of a snap it was holding
  s.lastReplay = null;
  s.setHumans([]);
}

/** True at the first play call past the asked-for point. */
export function skipDone(s) {
  const m = s.match, k = s.skip;
  if (s.state === 'over') return true;
  if (s.state !== 'playcall') return false;
  const newDrive = m.phase === 'scrimmage' && m.driveStart !== k.drive;
  switch (k.kind) {
    case 'play': return s.plays > k.plays;
    case 'drive': return newDrive;
    case 'offense': return newDrive && m.possession === k.humans[0];
    case 'defense': return newDrive && m.possession !== k.humans[0];
    case 'moment': return !!momentAt(m, k.humans[0]) && m.driveStart !== k.inMoment;
    case 'twoMinute': return m.quarter > k.quarter || m.inTwoMinutes;
    case 'half': return m.quarter >= 3;
    case 'quarter': return m.quarter > k.quarter;
    default: return false; // end of game
  }
}

/** Give the teams back. */
export function endSkip(s) {
  const { kind, humans } = s.skip;
  s.skip = null;
  s.fast = false;
  s.setHumans(humans);
  if (kind === 'moment') s.momentDrive = s.match.driveStart;
}

/** Moments mode: at a play call, is the moment being played finished (time to forward again)? */
export function momentOver(s) {
  const m = s.match;
  // A kickoff with nothing to call goes straight to the line: forward from there too, not after the return.
  const waiting = s.state === 'playcall' || (m.phase === 'kickoff' && s.state === 'presnap' && s.sim?.state === 'presnap');
  if (!waiting || m.phase === 'try' || momentAt(m, s.humanTeams[0])) return false;
  return s.momentDrive === undefined || m.phase === 'kickoff' || m.driveStart !== s.momentDrive;
}
