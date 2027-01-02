// The spot a button throw is aimed at: in bounds, and on the man when the QB is only using the stick to run.
import { describe, it, expect } from 'vitest';
import { STEP, HALF_WIDTH } from '../src/core/constants.js';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { startThrow } from '../src/sim/passing.js';
import { emptyFrame } from '../src/input/actions.js';

const league = generateLeagueRosters(defaultTeams(), 2027);
function pocket(seed, t = 1.2) {
  const sim = new PlaySim({ rng: new RNG(seed), teams: [league[0], league[1]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
    offPlay: getOffPlay('gun-doubles-back-right-te-right__verticals-h-go'), defPlay: getDefPlay('4-3-over__cover-3-sky-right'), humanTeam: 0 });
  sim.snap();
  while (sim.t < t && !sim.finished) sim.tick(STEP, emptyFrame());
  sim.rng.gauss = () => 0; // no scatter: the aim itself
  return sim;
}
function aimed(stick) {
  const sim = pocket(5), f = emptyFrame(), btn = Object.keys(sim.icons)[0];
  f.pressed[btn] = true; f.down[btn] = true; Object.assign(f, stick); sim.tick(STEP, f);
  f.pressed[btn] = false; f.down[btn] = false;
  for (let i = 0; i < 60 && sim.ball.state !== 'air'; i++) sim.tick(STEP, f);
  expect(sim.ball.state).toBe('air');
  return sim.ball.target.z;
}

describe('where a button throw goes', () => {
  it('a sprinting QB steers himself: the stick leads the man only with LT', () => {
    // The QB drifts a little in the few ticks before the ball is out, so compare with the 3 / 5 yd leads.
    const still = aimed({}), run = aimed({ lx: 1, rt: 1 }), lead = aimed({ lx: 1 }), free = aimed({ lx: 1, rt: 1, lt: 1 });
    expect(Math.abs(run - still)).toBeLessThan(1);
    expect(Math.abs(lead - still)).toBeGreaterThan(2);
    expect(Math.abs(free - still)).toBeGreaterThan(3.5);
  });

  it('a stick already walking the QB does not push the throw off its man', () => {
    const held = (before) => {
      const sim = pocket(5), f = emptyFrame(), btn = Object.keys(sim.icons)[0];
      f.lx = 1;
      for (let i = 0; i < before; i++) sim.tick(STEP, f);
      f.pressed[btn] = true; f.down[btn] = true; sim.tick(STEP, f);
      f.pressed[btn] = false; f.down[btn] = false;
      for (let i = 0; i < 60 && sim.ball.state !== 'air'; i++) sim.tick(STEP, f);
      return Math.abs(sim.ball.target.z - sim.players[sim.ball.intended].z);
    };
    expect(held(0) - held(40)).toBeGreaterThan(1.5); // pushed with the throw it leads him; held for 2/3 s it was only steering
  });

  it('is aimed in bounds even when his route runs out of the field', () => {
    const sim = pocket(7), r = sim.players[Object.values(sim.icons)[0]], side = Math.sign(r.z) || 1;
    r.z = side * (HALF_WIDTH - 3);
    r.task = { type: 'route', name: 'out', pts: [{ x: r.x, z: side * (HALF_WIDTH + 12) }], idx: 0, end: 'continue' };
    r.vx = 0; r.vz = side * 8;
    startThrow(sim, sim.bySlot(0, 'QB'), r, 'lob');
    for (let i = 0; i < 60 && sim.ball.state !== 'air'; i++) sim.tick(STEP, emptyFrame());
    expect(Math.abs(sim.ball.target.z)).toBeCloseTo(HALF_WIDTH - 1, 1);
  });
});

describe('career CATCH (phone)', () => {
  it('a tap counts as the catch button and says if it was early', () => {
    const sim = pocket(5), btn = Object.keys(sim.icons)[0], id = sim.icons[btn], f = emptyFrame();
    startThrow(sim, sim.bySlot(0, 'QB'), sim.players[id], 'lob');
    for (let i = 0; i < 60 && sim.ball.state !== 'air'; i++) sim.tick(STEP, f);
    sim.lockId = sim.controlledId = id;
    const tap = () => { const g = emptyFrame(); g.down.SIMPLE = true; g.pressed.A = true; sim.tick(STEP, g); return sim.ball.tap?.good; };
    sim.ball.t = sim.ball.T - 1; expect(tap()).toBe(false);
    sim.ball.t = sim.ball.T - 0.3; expect(tap()).toBe(true);
    expect(sim.ball.T - sim.ball.ctAt).toBeLessThan(0.5);
  });
});
