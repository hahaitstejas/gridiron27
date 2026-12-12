// In-play fouls, recorded on the PlaySim as they happen (enforced after the whistle).
export function addFoul(sim, type, team, player, extra = {}) {
  sim.fouls ||= [];
  if (sim.fouls.some((f) => f.type === type && f.team === team)) return;
  sim.fouls.push({ type, team, player: player ? { id: player.id, number: player.number, rid: player.rid } : null, t: sim.t, ...extra });
  sim.emit('flag', { foulType: type, team, live: true, run: extra.run, player: player ? player.id : -1 });
}

export function foulRate(sim) {
  return sim.cfg.penaltyRate ?? 1;
}

/**
 * Illegal block in the back on a kick return: the receivers' blocker beaten and grabbing a coverage man from behind.
 * Called by the block contest; flagged once a return (addFoul dedupes by type + team).
 */
export function rollReturnFoul(sim, b, d, e, dt) {
  const runner = sim.carrier();
  if (!runner || runner.team !== b.team || sim.ball.state !== 'held' || e.bal < 3) return;
  // From behind: the coverage man is between the blocker and the runner.
  if (Math.hypot(d.x - runner.x, d.z - runner.z) > Math.hypot(b.x - runner.x, b.z - runner.z)) return;
  if (sim.rng.next() < 0.05 * foulRate(sim) * dt) addFoul(sim, 'ibb', b.team, b, { spotX: b.x });
}

/**
 * Enforce a return foul on the finished result: 10 yards back from the foul (never inside the 1), a return touchdown
 * is wiped out. The kicking team declines when the return ended farther back anyway. Returns true if it was enforced.
 */
export function applyReturnFoul(sim, r) {
  const f = (sim.fouls || []).find((x) => x.type === 'ibb');
  if (!f || !sim.kick || r.possTeam === sim.offIdx || r.touchback || r.kickOOB || r.kickShort) return false;
  const d = sim.dir; // the kicking team attacks +d, so the receivers' own goal is at +d
  const lim = 49 * d, back = f.spotX + 10 * d;
  const spot = d > 0 ? Math.min(back, lim) : Math.max(back, lim);
  if (r.touchdown === null && (spot - r.spotX) * d <= 0) return false; // the play ended farther back: declined
  r.touchdown = null;
  r.spotX = spot;
  r.yards = (r.losX - spot) * d;
  r.ibb = { team: f.team, yards: 10 };
  return true;
}
