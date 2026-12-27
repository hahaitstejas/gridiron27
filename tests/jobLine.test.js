import { describe, it, expect } from 'vitest';
import { jobLine, userArt } from '../src/game/playArt.js';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js'; import { generateLeagueRosters } from '../src/data/generator.js'; 
const TEAMS = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);

describe('career: your own job', () => {
  it('says something and draws it for every man on a scrimmage play', () => {
    const s = new GameSession({ teams: TEAMS, humanTeam: null, seed: 5 });
    while (s.state !== 'presnap' || s.match.phase !== 'scrimmage') s.tick(1 / 60, null);
    for (const p of s.sim.players) {
      expect(jobLine(s.sim, p).length).toBeGreaterThan(5);
      if (p.team === s.sim.offIdx && p.slot !== 'QB') expect(userArt(s.sim, p).lines.length).toBeGreaterThan(0);
    }
  });

  it('never says Block to a man with a numbered route', () => {
    const sim = { defIdx: 1, offPlay: { type: 'pass', routes: { X: 'slant_n6x194_r', TE: 'dig_n6x280' } } };
    for (const slot of ['X', 'TE']) expect(jobLine(sim, { team: 0, slot })).toContain('Run your line');
  });
});
