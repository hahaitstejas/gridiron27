import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

describe('depth chart', () => {
  it('starts nobody twice on either side of the ball', () => {
    const units = [['QB', 'HB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'], ['LE', 'RE', 'DT', 'LOLB', 'MLB', 'ROLB', 'CB', 'FS', 'SS']];
    const n = { WR: 3, DT: 2, CB: 3 };
    for (const t of generateLeagueRosters(defaultTeams())) for (const u of units) {
      const ids = u.flatMap((s) => t.depth[s].slice(0, n[s] ?? 1));
      expect(new Set(ids).size, t.abbr).toBe(ids.length);
    }
  });
});
