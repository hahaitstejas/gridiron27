import { describe, it, expect } from 'vitest';
import { PlaySim } from '../src/sim/play.js';
import { STEP } from '../src/core/constants.js';
import { RNG } from '../src/core/rng.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { canCallBall } from '../src/sim/human.js';
import { gradeSnap, favorBonus, letterFor, START_GRADE } from '../src/game/playGrade.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { defaultTeams } from '../src/data/teams.js';

const lg = generateLeagueRosters(defaultTeams(), 6);

describe('career play grade', () => {
  it('marks blocks, catches and routes', () => {
    const me = { id: 3, team: 0, slot: 'X' };
    const sim = { offIdx: 0, stats: { tackler: 9 }, offPlay: { type: 'run' }, result: { yards: 2 } };
    expect(gradeSnap(sim, me, { blocked: new Set([4]) }).delta).toBeGreaterThan(0);
    expect(gradeSnap(sim, me, { blocked: new Set([9]) }).delta).toBeLessThan(0);
    const pass = { offIdx: 0, stats: { receiver: 3, target: 3 }, offPlay: { type: 'pass' }, result: { yards: 14, complete: true } };
    expect(gradeSnap(pass, me, { route: true, threw: true, ran: true, open: 4 }).why).toBe('Catch, Good route, Got open');
    expect(favorBonus(START_GRADE)).toBe(0);
    expect(favorBonus(95)).toBeGreaterThan(favorBonus(40));
    expect(letterFor(91)).toBe('A+');
  });

  it('the quarterback throws to you when you call for it', () => {
    let called = 0, thrownToMe = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const sim = new PlaySim({ teams: [lg[0], lg[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, down: 1, distance: 10, offPlay: listOffPlays().find((p) => p.type === 'pass' && p.routes?.X && !p.trick), defPlay: listDefPlays()[0], humanTeam: 0, humanTeams: [0], rng: new RNG(seed), penaltyRate: 0 });
      const me = sim.players.find((p) => p.team === 0 && p.slot === 'X');
      sim.lockId = me.id;
      sim.controlledId = me.id;
      sim.snap();
      let target = null;
      for (let i = 0; i < 600 && sim.state === 'live'; i++) {
        const press = !sim.ballCall && sim.t > 0.7 && canCallBall(sim, me);
        sim.tick(STEP, { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, flick: {}, down: {}, pressed: press ? { Y: true } : {}, held: {} });
        if (sim.passThrown && target === null) target = sim.stats.target;
      }
      if (sim.ballCall === me.id) { called++; if (target === me.id) thrownToMe++; }
    }
    expect(called).toBeGreaterThan(4);
    expect(thrownToMe).toBe(called);
  });
});
