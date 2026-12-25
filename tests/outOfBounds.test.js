import { describe, it, expect } from 'vitest';
import { carrierAI } from '../src/ai/carrier.js';

// A runner 8 yds from the sideline, his team needing the clock stopped.
const run = (defDx) => {
  const p = { id: 1, team: 0, x: 0, z: 18.67, vx: 6, vz: 0, state: 'active', task: {}, ratings: {}, slot: 'HB', maxSpeed: 9, speedCap: 1, desired: {} };
  const d = { id: 2, team: 1, x: defDx, z: 18.67, vx: 0, vz: 0, state: 'active' };
  const sim = { t: 1, players: [p, d], isHumanControlled: () => false, teamDir: () => 1, offIdx: 0, isKick: false, down: 1, cfg: { clockOut: true, firstDownX: 10 }, stats: {}, R: () => 50, emit() {} };
  carrierAI(sim, p);
  return p;
};

describe('stepping out to stop the clock', () => {
  it('keeps going upfield while nobody is in front of him', () => {
    for (const dx of [-3, 12]) expect(Math.abs(run(dx).task.lastA)).toBeLessThan(0.3);
  });
  it('heads for the sideline once a tackler is in front', () => expect(Math.sin(run(3).task.lastA)).toBeGreaterThan(0.5));
});
