// A game kept at every dead ball, so closing the tab doesn't lose it. Plain data in, plain data out (main.js stores it).

const MATCH_SKIP = new Set(['teams', 'settings', 'rng']); // built again from the same start

export function snapshot(session) {
  const match = Object.fromEntries(Object.entries(session.match).filter(([k]) => !MATCH_SKIP.has(k)));
  const { injuries, tricksRun, plays, level, drivesSeen, lastMargin, grade, goalsMet } = session;
  return JSON.parse(JSON.stringify({ match, rng: session.rng.state, energy: session.energy.map((m) => [...m]), injuries, tricksRun, plays, level, drivesSeen, lastMargin, grade, goalsMet: [...goalsMet] }));
}

/** Put a snapshot into a session made with the same teams and settings, and open its play call. */
export function restore(session, snap) {
  const { match, rng, energy, goalsMet = [], ...rest } = snap; // older saves lack some of these
  Object.assign(session.match, match);
  Object.assign(session, rest);
  session.energy = energy.map((e) => new Map(e));
  session.goalsMet = new Set(goalsMet);
  session.rng.state = rng;
  session.events.length = 0;
  session.enterPlaycall();
}
