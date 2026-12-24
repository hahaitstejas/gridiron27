import { describe, it, expect } from 'vitest';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const RUN = { lx: 0, ly: -1, rx: 0, ry: 0, lt: 0, rt: 1, down: {}, pressed: {}, released: {}, held: {}, flick: {} }; // stick upfield, sprint held
const top = (spd) => 3.5 + spd * 0.0718;

/** A back runs up the open field with a corner 5 yds behind him, both at speed; everybody else is far behind. Returns how much the gap grew in `T` s. */
function chase(runner, chaser, { human = false, T = 5 } = {}) {
  const sim = new PlaySim({ rng: new RNG(4), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -40, ballZ: 0,
    offPlay: getOffPlay('st_punt'), defPlay: getDefPlay('st_punt_return'), humanTeam: human ? 0 : null });
  sim.snap(); sim.kick = null;
  const c = sim.players.find((p) => p.team === 0), d = sim.players.find((p) => p.team === 1);
  for (const p of sim.players) { p.x = -58; p.z = p.id - 11; p.maxSpeed = 1; p.engagement = null; p.task = { type: 'idle' }; }
  Object.assign(c, { x: -20, z: 0, vx: top(runner) * 0.9, vz: 0, maxSpeed: top(runner), facing: 0 });
  Object.assign(d, { x: -25, z: 0, vx: top(chaser) * 0.9, vz: 0, maxSpeed: top(chaser), facing: 0, task: { type: 'pursue', at: 0 } });
  sim.ball.state = 'held'; sim.ball.carrier = c.id;
  sim.setRunner(c, 'handoff');
  if (human) sim.controlledId = c.id;
  d.task = { type: 'pursue', at: 0 };
  const gap = () => Math.hypot(c.x - d.x, c.z - d.z), g0 = gap();
  for (let i = 0; i < T * 60; i++) sim.tick(1 / 60, human ? RUN : null);
  return gap() - g0;
}

describe('open-field chase', () => {
  it('a runner 10 points faster pulls away for the whole run', () => {
    expect(chase(95, 85)).toBeGreaterThan(1);
    expect(chase(95, 85, { T: 6 })).toBeGreaterThan(chase(95, 85, { T: 3 }));
  });
  it('a runner 15 points faster is well clear', () => expect(chase(95, 80)).toBeGreaterThan(2.5));
  it('your own sprinting runner pulls away too', () => expect(chase(95, 85, { human: true })).toBeGreaterThan(1));
  it('a chaser 10 points faster still runs him down', () => expect(chase(80, 90)).toBeLessThan(-2));
});
