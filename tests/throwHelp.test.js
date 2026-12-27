import { describe, it, expect } from 'vitest';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { emptyFrame } from '../src/input/actions.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const play = listOffPlays().find((p) => p.type === 'pass' && !p.trick);
const def = listDefPlays().find((d) => !/^st_/.test(d.id));
const thrown = (throwHelp) => {
  const sim = new PlaySim({ rng: new RNG(3), teams, offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: play, defPlay: def, humanTeam: 0, camDir: 1, throwHelp });
  for (let i = 0; i < 20; i++) sim.tick(STEP, emptyFrame());
  sim.snap();
  for (let i = 0; i < 200 && sim.ball.state !== 'air'; i++) {
    const f = emptyFrame();
    f.down.SIMPLE = true; // the phone or keyboard
    if (i === 60) f.pressed.X = f.down.X = true;
    sim.tick(STEP, f);
  }
  return sim.ball;
};

describe('phone receiver button throws', () => {
  it('a button throw carries the help only when the game asks for it', () => {
    expect(thrown(true)).toMatchObject({ state: 'air', help: true });
    expect(thrown(false)).toMatchObject({ state: 'air', help: false });
  });
});
