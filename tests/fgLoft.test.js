import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { fgPreview } from '../src/sim/kicking.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);

// The owner (Dec 16): left stick up / down = a higher / lower field goal; the preview and the rings follow it.
describe('field goal loft', () => {
  it('stick up kicks higher at the posts than stick down', () => {
    const sim = new PlaySim({ rng: new RNG(1), teams, offIdx: 0, dir: 1, losX: 30, ballZ: 0,
      offPlay: getOffPlay('st_fg'), defPlay: getDefPlay('st_fg_block'), humanTeam: 0, camDir: 1 });
    const at = (loft) => fgPreview(sim, 23, 0, 0, 1, loft).pts.at(-1)[1];
    expect(at(1)).toBeGreaterThan(at(0) + 1);
    expect(at(0)).toBeGreaterThan(at(-1) + 1);
  });

  // The owner (Dec 24): "move the left stick up and your range expands": a 59-yard leg made 65.
  it('lifting the kick never adds range', () => {
    const longest = (loft) => {
      let best = 0;
      for (let d = 40; d < 80; d += 0.5) {
        const sim = new PlaySim({ rng: new RNG(1), teams, offIdx: 0, dir: 1, losX: 67 - d, ballZ: 0,
          offPlay: getOffPlay('st_fg'), defPlay: getDefPlay('st_fg_block'), humanTeam: 0, camDir: 1, weather: { type: 'clear', wind: { x: 6.8, z: 0 }, time: 'day' } });
        if (fgPreview(sim, 60 - d, 0, 0, 1, loft).good) best = d;
      }
      return best;
    };
    const flat = longest(0);
    expect(flat).toBeGreaterThan(50);
    for (const loft of [0.1, 0.25, 0.5, 0.75, 1]) expect(longest(loft)).toBeLessThanOrEqual(flat);
  });
});
