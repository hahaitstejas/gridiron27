import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { chooseOffense, chooseDefense } from '../src/ai/playcaller.js';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);

describe('coach mode', () => {
  it('only needs play calls: the team snaps, plays and kicks by itself with no input', () => {
    const s = new GameSession({ teams, humanTeam: 0, seed: 4, settings: { coach: true, quarterMinutes: 1, penalties: false } });
    const rng = new RNG(9);
    let calls = 0;
    for (let i = 0; i < 60 * 900 && s.state !== 'over' && s.plays < 25; i++) {
      if (s.needsHumanCall) { s.humanChoose(s.humanSide === 'offense' ? chooseOffense(s.match, 0, rng, 0.9) : chooseDefense(s.match, 0, rng, 0.9)); calls++; }
      s.tick(STEP, null); s.events.length = 0;
      if (s.sim) expect(s.sim.humanTeam).toBe(null);
    }
    expect(s.plays).toBeGreaterThan(10);
    expect(calls).toBeGreaterThan(5);
  }, 60000);
});
