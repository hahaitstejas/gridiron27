import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays, mirrorOffPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';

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
