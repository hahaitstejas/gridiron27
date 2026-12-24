import { describe, it, expect } from 'vitest';
import { passRushMove } from '../src/sim/blocking.js';
import { RNG } from '../src/core/rng.js';
import { applyPlayFatigue, newEnergy } from '../src/game/fatigue.js';

// A minimal stand-in for PlaySim: just what passRushMove / shed read.
function setup(prs, energy, seed = 1) {
  const sim = { t: 5, offIdx: 0, rng: new RNG(seed), emit() {}, isHumanControlled: () => false, bySlot: () => null, breakEngagement() {}, kick: null,
    R: (p, k) => p.r[k] ?? 70 };
  const b = { id: 1, team: 0, r: {} };
  const d = { id: 2, team: 1, r: { passRush: prs }, energy, traits: [] };
  d.engagement = { d, b, t: 0.6, helpers: [], bal: 0 };
  return { sim, d, b };
}
function winRate(energy) {
  let wins = 0;
  for (let i = 0; i < 3000; i++) {
    const { sim, d } = setup(75, energy, i + 1);
    passRushMove(sim, d, 'swim');
    if (d.rushMoveCd - sim.t < 1) wins++; // a win sets a 0.9 s cooldown, a miss 1.8
  }
  return wins / 3000;
}

describe('pass-rush stamina', () => {
  it('each move costs energy, less for a great rusher', () => {
    const avg = setup(65, 1), great = setup(95, 1);
    for (let i = 0; i < 5; i++) for (const s of [avg, great]) {
      s.sim.t += 2; s.d.engagement = { d: s.d, b: s.b, t: 0.6, helpers: [], bal: 0 };
      passRushMove(s.sim, s.d, 'rip');
    }
    expect(avg.d.energy).toBeLessThan(0.95);
    expect(great.d.energy).toBeGreaterThan(avg.d.energy);
    expect(great.d.rushSpent).toBeCloseTo(1 - great.d.energy, 6);
  });
  it('a winded rusher wins less often; a fresh one is unchanged by the stamina rule', () => {
    const fresh = winRate(1), mild = winRate(0.8), tired = winRate(0.2);
    expect(Math.abs(fresh - mild)).toBeLessThan(0.03); // nothing above 0.75 energy
    expect(tired).toBeLessThan(fresh - 0.12);
  });
  it('an even matchup: a fresh move gets past the blocker often (Dec 24, the owner: too hard)', () => {
    expect(winRate(1)).toBeGreaterThan(0.35);
  });
  it('the energy spent carries over in the fatigue model', () => {
    const energy = newEnergy();
    const p = { id: 3, team: 1, rid: 9, pos: 'DE', task: { type: 'rush' } };
    applyPlayFatigue(energy, { players: [p] }, 5);
    const plain = energy[1].get(9);
    const energy2 = newEnergy();
    applyPlayFatigue(energy2, { players: [{ ...p, rushSpent: 0.05 }] }, 5);
    expect(energy2[1].get(9)).toBeCloseTo(plain - 0.05, 6);
  });
});
