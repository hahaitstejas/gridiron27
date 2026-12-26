import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';
import { buildDepthChart } from '../src/data/depthChart.js';
import { kickWarning } from '../src/data/rosterOps.js';
import { createFranchise } from '../src/franchise/franchise.js';
import { quickSim } from '../src/franchise/quicksim.js';

// No kicker, punter or long snapper in the roster file: nobody is made up, and the kicks are bad.
const league = (...drop) => {
  const lg = generateLeagueRosters(defaultTeams(), 2027);
  lg[0].roster = lg[0].roster.filter((p) => !drop.includes(p.pos));
  lg[0].depth = buildDepthChart(lg[0].roster);
  return lg;
};

function field(teams, n) {
  let made = 0;
  for (let s = 1; s <= n; s++) {
    const sim = new PlaySim({ rng: new RNG(s), teams, offIdx: 0, dir: 1, losX: 25, ballZ: 0, offPlay: getOffPlay('st_fg'), defPlay: getDefPlay('st_fg_block') });
    sim.snap();
    const f = emptyFrame();
    for (let k = 0; k < 3000 && !sim.finished; k++) sim.tick(STEP, f);
    expect(sim.finished).toBe(true);
    if (sim.kick.fgGood) made++;
  }
  return made / n;
}

describe('stand-in kickers', () => {
  it('miss a lot more on the field, but not always', () => {
    const full = field(league(), 60);
    for (const drop of ['LS', 'K']) {
      const bad = field(league(drop), 60);
      expect(bad).toBeGreaterThan(0.1);
      expect(bad).toBeLessThan(full - 0.15);
    }
  });
  it('lose points in simmed games', () => {
    const pts = (teams) => { let sum = 0; for (let s = 1; s <= 600; s++) sum += quickSim(teams[0], teams[1], s).score[0]; return sum / 600; };
    expect(pts(league('K', 'P', 'LS'))).toBeLessThan(pts(league()) - 2);
  });
  it('a franchise adds nobody where the file had none, and says why kicks are bad', () => {
    const lg = league('K', 'P', 'LS');
    createFranchise(lg, { userTeam: 0, weeks: 6, seed: 4 });
    expect(lg[0].roster.filter((p) => ['K', 'P', 'LS'].includes(p.pos))).toEqual([]);
    expect(kickWarning(lg[0])).toContain('No long snapper');
    expect(kickWarning(lg[1])).toBe('');
  });
});
