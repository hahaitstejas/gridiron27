import { describe, it, expect } from 'vitest';
import { PlaySim } from '../src/sim/play.js';

/** Flags from a rusher half a yard from the QB just after the throw, moving at him at `vx`. */
function roughing(vx) {
  const qb = { team: 0, x: 0, z: 0 }, d = { id: 1, team: 1, state: 'active', x: -0.5, z: 0, vx, vz: 0 };
  const sim = { t: 1, releaseT: 0.6, offIdx: 0, players: [qb, d], bySlot: () => qb, rng: { next: () => 0 }, cfg: {}, ball: {}, passThrown: true, emit() {} };
  PlaySim.prototype.checkLateHits.call(sim, 1 / 60);
  return sim.fouls?.length || 0;
}

describe('flags need a hit', () => {
  it('roughing the passer: only a man running into him', () => {
    expect(roughing(0)).toBe(0);
    expect(roughing(5)).toBe(1);
  });
});
