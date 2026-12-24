import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays, mirrorOffPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { STEP } from '../src/core/constants.js';
import { emptyFrame } from '../src/input/actions.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const simFor = (offPlay) => new PlaySim({ rng: new RNG(1), teams, offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay, defPlay: listDefPlays()[0], humanTeam: 0, camDir: 1 });

// The owner (Dec 24): "Verticals Y Cross", he pressed Y and it went to somebody else: the tight end had B.
describe('receiver buttons', () => {
  it('the Y man is on Y and the X man on X in every pass play, flipped too, and nobody has two buttons', () => {
    for (const p of listOffPlays().filter((q) => q.type === 'pass').flatMap((q, i) => (i % 5 ? [q] : [q, mirrorOffPlay(q)]))) {
      const sim = simFor(p), ids = Object.values(sim.icons);
      expect(new Set(ids).size, p.id).toBe(ids.length);
      for (const btn of ['X', 'Y']) {
        const man = sim.offense().find((q) => q.slot === btn);
        if (man && ids.includes(man.id) && sim.icons.RB !== man.id) expect(sim.icons[btn], `${p.id} ${btn}`).toBe(man.id);
      }
    }
  });
});

// The owner (Dec 24): "unplayable": he rolled out, the receivers left their routes to run with him, and the ball still went along the old route (4.6 yds off, often 10+).
describe('throwing on the move', () => {
  it('the ball comes down where the receiver runs, not where his old route went', () => {
    const plays = listOffPlays().filter((p) => p.type === 'pass' && !p.trick), defs = listDefPlays(), miss = [];
    for (let i = 3; i < plays.length; i += 190) for (const btn of ['X', 'Y', 'A', 'B']) {
      const sim = new PlaySim({ rng: new RNG(i), teams, offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: plays[i], defPlay: defs[(i * 7) % defs.length], humanTeam: 0, camDir: 1 });
      const man = sim.players[sim.icons[btn]];
      if (!man) continue;
      for (const q of sim.players) if (q.team === 1 && q.task?.type === 'rush') q.maxSpeed = 0.01; // time to roll out
      sim.snap();
      for (let k = 0, pressed = false; k < 600 && sim.state === 'live'; k++) {
        const f = emptyFrame();
        if (sim.t > 0.6) { f.lx = 0.9; f.ly = -0.3; f.rt = 1; }
        if (sim.t > 2.6 && !pressed) { f.pressed[btn] = f.down[btn] = true; pressed = true; }
        sim.tick(STEP, f);
        const b = sim.ball;
        if (b.state === 'air' && b.T - b.t < 0.04) { expect(b.intended).toBe(man.id); miss.push(Math.hypot(man.x - b.target.x, man.z - b.target.z)); break; }
      }
    }
    miss.sort((a, b) => a - b);
    expect(miss.length).toBeGreaterThan(20);
    expect(miss[miss.length >> 1]).toBeLessThan(0.7);
    expect(miss[Math.floor(miss.length * 0.9)]).toBeLessThan(2.5);
  });
});
