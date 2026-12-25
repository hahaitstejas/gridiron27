import { describe, it, expect } from 'vitest';
import { quickSetup } from '../src/ui/onlineGame.js';
import { takePlayerId } from '../src/data/generator.js';

describe('quick match setup', () => {
  it('both computers build the same game from the seed, whatever their player counter says', () => {
    const a = JSON.stringify(quickSetup(12345));
    for (let i = 0; i < 500; i++) takePlayerId();
    expect(JSON.stringify(quickSetup(12345))).toBe(a);
  });
  it('two different teams, every id unique, depth chart points at real players', () => {
    for (const seed of [0, 1, 99, 987654321]) {
      const { teams } = quickSetup(seed);
      expect(teams[0].abbr).not.toBe(teams[1].abbr);
      const ids = teams.flatMap((t) => t.roster.map((p) => p.id));
      expect(new Set(ids).size).toBe(ids.length);
      for (const t of teams) for (const list of Object.values(t.depth)) for (const id of list) expect(ids).toContain(id);
    }
  });
});
