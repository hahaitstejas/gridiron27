import { test, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';

test('a runner whistled while held is let go', () => {
  const lg = generateLeagueRosters(defaultTeams(), 2027), runs = listOffPlays().filter((p) => p.type === 'run');
  let sim, c;
  for (let s = 1; s < 200 && !c; s++) {
    sim = new PlaySim({ rng: new RNG(s), teams: [lg[0], lg[1]], offIdx: 0, dir: 1, losX: -15, ballZ: 0, offPlay: runs[s % runs.length], defPlay: getDefPlay('4-3-over__cover-3-sky-right') });
    sim.snap();
    for (let i = 0; i < 900 && sim.state === 'live'; i++) { sim.tick(STEP, emptyFrame()); if (sim.carrier()?.wrap && sim.state === 'live') { c = sim.carrier(); break; } }
  }
  expect(c).toBeTruthy();
  const holders = c.wrap.grips.map((g) => g.d);
  sim.whistle('oob');
  sim.tick(STEP, emptyFrame());
  expect(c.wrap).toBeNull();
  for (const d of holders) { expect(d.wrapOn).toBeNull(); expect(d.anim).not.toBe('wrap'); }
});
