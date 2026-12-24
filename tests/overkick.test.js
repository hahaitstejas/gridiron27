import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';
import { METER, meterPress, updateMeter } from '../src/sim/kicking.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);

// The owner (Dec 16): stopping the power in the meter's red cap = an overkick.
// Kickoff: out of bounds (ball at the 40); punt: shanked short; field goal: shanked wide.
function kick(off, def, losX, seed, red) {
  const sim = new PlaySim({ rng: new RNG(seed), teams, offIdx: 0, dir: 1, losX, ballZ: 0,
    offPlay: getOffPlay(off), defPlay: getDefPlay(def), humanTeam: 0, camDir: 1 });
  // Like the game: the meter runs at the line, the last press snaps the ball.
  const m = sim.meter;
  meterPress(m);
  while (m.phase === 'power') { updateMeter(m, STEP); if (m.value >= (red ? METER.red + 0.01 : 0.9)) meterPress(m); }
  while (m.phase === 'accuracy') { updateMeter(m, STEP); if (m.needle <= 0.08) meterPress(m); }
  sim.snap();
  const f = emptyFrame();
  let land = null;
  for (let k = 0; k < 3000 && !sim.finished; k++) {
    sim.tick(STEP, f);
    if (land === null && sim.kick?.launched && (sim.ball.state !== 'kick' || (sim.ball.vy < 0 && sim.ball.y < 1.5))) land = sim.ball.x - losX;
  }
  return { sim, land };
}

describe('meter red cap = overkick', () => {
  it('kickoff goes out of bounds', () => {
    for (let s = 1; s <= 4; s++) expect(kick('st_kickoff', 'st_kick_return', -15, s, true).sim.result.kickOOB).toBe(true);
  });
  it('punt is shanked short', () => {
    for (let s = 1; s <= 4; s++) {
      expect(kick('st_punt', 'st_punt_return', -20, s, true).land).toBeLessThan(33);
      expect(kick('st_punt', 'st_punt_return', -20, s, false).land).toBeGreaterThan(36);
    }
  });
  it('field goal is shanked wide', () => {
    for (let s = 1; s <= 4; s++) {
      expect(kick('st_fg', 'st_fg_block', 30, s, true).sim.kick.fgGood).toBeFalsy();
      expect(kick('st_fg', 'st_fg_block', 30, s, false).sim.kick.fgGood).toBe(true);
    }
  });
});
