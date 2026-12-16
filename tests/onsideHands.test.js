import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { STEP } from '../src/core/constants.js';
import { getOffPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);

// The owner (Dec 16): an onside kick always brings the receiving team's hands team on, human or CPU on either side.
describe('onside kick -> hands team', () => {
  for (const [kick, human] of [[0, 0], [0, 1], [1, 0], [0, null]]) {
    it(`kicking team ${kick}, human ${human}`, () => {
      const s = new GameSession({ teams, settings: { quarterMinutes: 15, penalties: false }, humanTeam: human, seed: 3 });
      const m = s.match;
      m.phase = 'kickoff'; m.possession = kick;
      s.enterPlaycall();
      if (s.choice.off?.id !== 'st_onside') s.choice.off = null;
      if (s.calls?.(kick) || !s.choice.off) s.humanChooseFor(kick, getOffPlay('st_onside'));
      for (let i = 0; i < 60 && !s.sim; i++) s.tick(STEP, null);
      if (!s.sim) s.startPresnap();
      expect(s.sim.offPlay.id).toBe('st_onside');
      expect(s.sim.defPlay.id).toBe('st_onside_return');
    });
  }
});
