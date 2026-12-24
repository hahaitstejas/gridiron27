import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { defaultTeams } from '../src/data/teams.js';

// UB14: inside 4 yds of the goal line a tap of X dives for the plane (it used to give himself up).
describe('goal-line dive', () => {
  const lg = generateLeagueRosters(defaultTeams(), 6);
  const frame = (o = {}) => ({ lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, down: {}, pressed: {}, released: {}, held: {}, flick: {}, ...o });
  const play = listOffPlays().find((p) => p.type === 'run' && p.run?.carrier !== 'QB' && !p.run?.style);
  const setup = (gx) => {
    const sim = new PlaySim({ rng: new RNG(3), teams: [lg[0], lg[1]], offIdx: 0, dir: 1, losX: 40, ballZ: 0, offPlay: play, defPlay: listDefPlays()[0], humanTeam: 0 });
    sim.snap();
    for (let i = 0; i < 400 && !(sim.ball.state === 'held' && sim.players[sim.ball.carrier].slot !== 'QB'); i++) sim.tick(STEP, frame());
    const c = sim.players[sim.ball.carrier];
    sim.controlled[0] = c.id;
    for (const d of sim.players) if (d !== c) { d.x = -40; d.z = 0; d.engagement = null; } // nobody in his way, his own blockers included
    Object.assign(c, { x: 50 - gx, z: 0, px: 50 - gx, pz: 0, vx: 6, vz: 0, facing: 0 });
    return { sim, c };
  };
  it('a tap of X at the 3 scores; at the 8 he still gives himself up', () => {
    let { sim } = setup(3);
    sim.tick(STEP, frame({ pressed: { X: true }, down: { X: true } }));
    let td = false;
    for (let i = 0; i < 120 && sim.state === 'live'; i++) { sim.tick(STEP, frame()); if (sim.events.some((e) => e.type === 'touchdown')) td = true; }
    expect(td || sim.result?.touchdown).toBe(true);
    ({ sim } = setup(8));
    sim.tick(STEP, frame({ pressed: { X: true }, down: { X: true } }));
    for (let i = 0; i < 120 && sim.state === 'live'; i++) sim.tick(STEP, frame());
    expect(sim.result?.touchdown).toBeFalsy();
  });
});
