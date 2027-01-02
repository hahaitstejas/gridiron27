import { test, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';

test('after a fair catch the returner stands still with the ball', () => {
  const lg = generateLeagueRosters(defaultTeams(), 2027);
  // seed 307: the first punt that ends in a fair catch with these teams
  const sim = new PlaySim({ rng: new RNG(307), teams: [lg[0], lg[1]], offIdx: 0, dir: 1, losX: -15, ballZ: 0, offPlay: getOffPlay('st_punt'), defPlay: getDefPlay('st_punt_return') });
  sim.snap();
  for (let i = 0; i < 2000 && sim.state === 'live'; i++) sim.tick(STEP, emptyFrame());
  expect(sim.result?.fairCatch).toBe(true);
  const p = sim.players[sim.ball.carrier], at = [p.x, p.z, p.facing];
  for (let i = 0; i < 90; i++) sim.tick(STEP, emptyFrame());
  expect([p.x, p.z, p.facing]).toEqual(at);
});
