import { describe, it, expect } from 'vitest';
import { integrate } from '../src/sim/movement.js';
import { predictPos, TURN } from '../src/sim/passing.js';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';

describe('speed builds up', () => {
  it('a 90-speed corner takes 1.5-1.75 s for 10 yards and is not at full speed after 4', () => {
    const p = { x: 0, z: 0, vx: 0, vz: 0, maxSpeed: 9.96, accel: 13, agil: 1, desired: { x: 9.96, z: 0 } };
    let t = 0, at4 = 0;
    while (p.x < 10) { integrate(p, 1 / 60); t += 1 / 60; if (!at4 && p.x >= 4) at4 = p.vx; }
    expect(t).toBeGreaterThan(1.5);
    expect(t).toBeLessThan(1.75);
    expect(at4 / 9.96).toBeLessThan(0.9);
  });
});

describe('punt gunners', () => {
  it('are downfield, not back with their punter, when the ball is kicked', () => {
    const teams = generateLeagueRosters(defaultTeams(), 2027);
    const sim = new PlaySim({ rng: new RNG(4), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0,
      offPlay: getOffPlay('st_punt'), defPlay: getDefPlay('st_punt_return'), humanTeam: null });
    sim.snap();
    for (let i = 0; i < 300 && !sim.kick.launched; i++) sim.tick(1 / 60, null);
    expect(sim.kick.launched).toBe(true);
    expect(Math.max(...sim.players.filter((p) => p.slot === 'GL' || p.slot === 'GR').map((p) => p.x + 20))).toBeGreaterThan(2);
  });
});

describe('a throw to a man working back across', () => {
  it('allows for the way his legs are still taking him', () => {
    const r = { x: 0, z: 0, vx: 0, vz: -7, maxSpeed: 9, task: { type: 'route', drill: true, spot: { x: 0, z: 10 } } };
    expect(predictPos({}, r, 1, TURN).z).toBeLessThan(predictPos({}, r, 1).z - 5); // 7 yd/s the wrong way: he can't be where an instant turn would put him
  });
});
