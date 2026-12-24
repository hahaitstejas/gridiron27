import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { meterPress, updateMeter } from '../src/sim/kicking.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const meterAt = (yards, dir = 1, play = getOffPlay('st_fg')) => new PlaySim({ rng: new RNG(1), teams, offIdx: 0, dir, losX: (67 - yards) * dir, ballZ: 0,
  offPlay: play, defPlay: getDefPlay('st_fg_block'), humanTeam: 0, camDir: dir }).meter;
// Seconds up to full power, then back down to the accuracy line.
function times(m) {
  let up = 0, down = 0;
  meterPress(m); while (m.value < 1) { updateMeter(m, 1 / 240); up += 1 / 240; }
  meterPress(m); while (m.needle > 0.08) { updateMeter(m, 1 / 240); down += 1 / 240; }
  return [up, down];
}

// The owner (Dec 24): a short field goal gives you more time on the meter, a long one less.
describe('field goal meter speed', () => {
  it('runs faster the longer the kick, both ways', () => {
    const t = [20, 33, 45, 52, 60, 66].map((y) => times(meterAt(y)));
    for (let i = 1; i < 5; i++) for (const k of [0, 1]) expect(t[i][k]).toBeLessThan(t[i - 1][k]);
    expect(t[0][0]).toBeGreaterThan(1.1); expect(t[4][0]).toBeCloseTo(0.79, 1); expect(t[5]).toEqual(t[4]); // 60 yards is the fastest it gets
  });
  it('is the same going either way, on a fake, and unchanged for punts and kickoffs', () => {
    expect(meterAt(50, -1).speed).toBeCloseTo(meterAt(50).speed);
    const fake = listOffPlays(true).find((p) => p.fake === 'fg');
    expect(meterAt(50, 1, fake).speed).toBeCloseTo(meterAt(50).speed);
    expect(meterAt(50, 1, getOffPlay('st_punt')).speed).toBe(1);
  });
});
