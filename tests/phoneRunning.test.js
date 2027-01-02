import { describe, it, expect } from 'vitest';
import { ControllerState, emptyFrame } from '../src/input/actions.js';
import { applyHuman } from '../src/sim/human.js';
import { PlaySim } from '../src/sim/play.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);

describe('running with the ball on a phone', () => {
  it('reads a thumb swipe that takes several frames to travel', () => {
    for (const frames of [2, 4, 8]) {
      const c = new ControllerState();
      let got = 0;
      for (let i = 0; i <= 12; i++) {
        c.update({ lx: 0, ly: 0, rx: Math.min(1, i / frames), ry: 0, lt: 0, rt: 0, buttons: {} }, STEP);
        got += c.frame.flick.right ? 1 : 0;
        c.consumeEdges();
      }
      expect(got).toBe(1);
    }
  });

  it('holds a move tapped while the last one is finishing', () => {
    const op = listOffPlays().find((p) => p.type === 'run');
    const sim = new PlaySim({ rng: new RNG(1), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: op, defPlay: listDefPlays()[2], humanTeam: 0 });
    sim.snap();
    const back = sim.bySlot(0, 'HB') || sim.bySlot(0, 'QB');
    sim.setRunner(back, 'scramble');
    sim.controlledId = back.id;
    back.moveCd = sim.t + 0.2;
    const tap = emptyFrame(); tap.pressed.B = true;
    applyHuman(sim, tap);
    expect(back.move).toBeFalsy();
    sim.t += 0.25;
    applyHuman(sim, emptyFrame());
    expect(back.move?.type).toBe('spin');
  });

  it('plants and turns on a square cut instead of banking round it', () => {
    const op = listOffPlays().find((p) => p.type === 'run');
    const sim = new PlaySim({ rng: new RNG(1), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: op, defPlay: listDefPlays()[2], humanTeam: 0 });
    sim.snap();
    const back = sim.bySlot(0, 'RB');
    Object.assign(back, { x: -30, z: 0, vx: 9, vz: 0, facing: 0 });
    for (const d of sim.defense()) d.x = 40;
    sim.setRunner(back, 'scramble');
    sim.controlledId = back.id;
    const right = emptyFrame(); right.lx = sim.camDir; right.rt = 1;
    for (let i = 0; i < 15; i++) sim.tick(STEP, right); // a quarter of a second
    expect(Math.abs(Math.atan2(back.vz, back.vx))).toBeGreaterThan(Math.PI / 3); // past 60 degrees (30 without the plant)
  });
});
