import { describe, it, expect } from 'vitest';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

// all five receivers sit down at 5-6 yards: the QB used to wait for "open" until he was sacked (about 45% of tries)
describe('hitches are thrown on time', () => {
  it('an all-hitch play gets the ball out', () => {
    const teams = generateLeagueRosters(defaultTeams(), 2027), defs = listDefPlays(), offPlay = listOffPlays().find((p) => p.id === 'gun-empty-trips-te-right__hitch-h-quick-out');
    let sacks = 0; const N = 80;
    for (let i = 0; i < N; i++) {
      const s = new PlaySim({ rng: new RNG(i * 31 + 7), teams: [teams[(i * 5) % 32], teams[(i * 11 + 3) % 32]], offIdx: 0, dir: 1, losX: -10, ballZ: 0, offPlay, defPlay: defs[(i * 37) % defs.length], humanTeam: null });
      s.snap();
      for (let t = 0; t < 900 && !s.finished; t++) s.tick(1 / 60, null);
      if (s.result?.sack) sacks++;
    }
    expect(sacks / N).toBeLessThan(0.3);
  }, 30000);
});
