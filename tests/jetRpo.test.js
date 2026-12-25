import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { defaultTeams } from '../src/data/teams.js';

const lg = generateLeagueRosters(defaultTeams(), 6);
const frame = (o = {}) => ({ lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, down: {}, pressed: {}, released: {}, held: {}, flick: {}, ...o });
const make = (play, humanTeam = null) => new PlaySim({ rng: new RNG(3), teams: [lg[0], lg[1]], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay: play, defPlay: listDefPlays()[0], humanTeam });

describe('RPO for a human', () => {
  const play = listOffPlays().find((p) => p.rpo && p.run?.carrier !== 'QB' && !p.run?.style);
  it('shows the pass half buttons at the line, and a receiver button at the mesh pulls it and throws to him', () => {
    const sim = make(play, 0);
    const btn = Object.keys(sim.icons).find((k) => sim.players[sim.icons[k]].slot === play.rpo.target);
    expect(btn).toBeTruthy();
    sim.snap();
    for (let i = 0; i < 12; i++) sim.tick(STEP, frame()); // the snap arrives
    sim.tick(STEP, frame({ pressed: { [btn]: true }, down: { [btn]: true } }));
    let thrown = null;
    for (let i = 0; i < 90 && !thrown; i++) { sim.tick(STEP, frame()); thrown = sim.events.find((e) => e.type === 'throw'); }
    expect(sim.offPlay.rpoPulled).toBe(true);
    expect(sim.handedOff).toBeFalsy();
    expect(sim.ball.intended).toBe(sim.icons[btn]);
  });
});

describe('jet sweep', () => {
  it('the jet man takes the ball at speed, snapped as he reaches the QB', () => {
    for (const id of ['singleback-doubles-tight-2-te__motion-jet-sweep-right', 'gun-doubles-back-right-te-right__motion-jet-sweep-right-h-keep']) {
      const play = listOffPlays().find((p) => p.id === id);
      const sim = make(play);
      const man = sim.offense().find((q) => q.slot === play.motion.slot);
      sim.startMotion(man.id, true, play.motion);
      let t = 0;
      while (Math.abs(sim.toLocal(man.x, man.z).lat - play.motion.to) >= 1.3 && t < 3) { sim.tick(STEP, null); t += STEP; }
      expect(t).toBeLessThan(1.6); // jet motion, not a stroll across the formation
      sim.snap();
      for (let i = 0; i < 90 && sim.ball.carrier !== man.id; i++) sim.tick(STEP, null);
      expect(sim.ball.carrier).toBe(man.id);
      expect(Math.hypot(man.vx, man.vz)).toBeGreaterThan(5);
    }
  });
});
