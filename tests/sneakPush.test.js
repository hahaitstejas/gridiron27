import { describe, it, expect } from 'vitest';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';

describe('QB sneaks', () => {
  it('every sneak has the timed push', () => {
    const sneaks = listOffPlays().filter((p) => p.type === 'run' && /sneak/i.test(p.name));
    expect(sneaks.length).toBeGreaterThan(0);
    for (const p of sneaks) expect(p.push, p.id).toBe(true);
  });

  it('ends in the pile: a timed one gets a little, a missed one is stuffed', () => {
    const teams = generateLeagueRosters(defaultTeams(), 2027), defs = listDefPlays(), rng = new RNG(5);
    const play = listOffPlays().find((p) => p.push);
    const gains = (quality) => Array.from({ length: 60 }, (_, i) => {
      const sim = new PlaySim({ rng, teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay: play, defPlay: defs[i % defs.length], humanTeam: null });
      sim.snap(); sim.push = { t0: 0, quality };
      for (let t = 0; !sim.finished && t < 20 / STEP; t++) sim.tick(STEP, null);
      return sim.result.turnover ? 0 : sim.result.yards;
    });
    const good = gains(1), bad = gains(0), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(Math.max(...good)).toBeLessThan(5);
    expect(mean(good)).toBeGreaterThan(1);
    expect(mean(bad)).toBeLessThan(0.5);
  });
});
