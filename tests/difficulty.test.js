import { describe, it, expect } from 'vitest';
import { DIFFICULTY, tierFor, dynamicLevel, suggestedDifficulty } from '../src/ai/difficulty.js';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
const loadTeams = () => generateLeagueRosters(defaultTeams(), 7).slice(0, 2);

describe('Dynamic difficulty', () => {
  it('blends the fixed tiers, steps slowly and suggests the nearest one', () => {
    expect(tierFor('dynamic', 1)).toMatchObject({ cpuBoost: DIFFICULTY.pro.cpuBoost, blitz: DIFFICULTY.pro.blitz });
    expect(tierFor('dynamic', 3).cpuReact).toBeCloseTo(DIFFICULTY.legend.cpuReact);
    expect(tierFor('dynamic', 0.5).cpuBoost).toBe(-2.5);
    expect(tierFor('dynamic', 0).humanTraffic).toBe(0.15); // a new player starts here: fewer of his passes knocked away or dropped
    expect(tierFor('pro').humanMiss).toBe(1); // higher levels are not eased
    expect(dynamicLevel(1, 14, 7)).toBe(1.25);
    expect(dynamicLevel(1, -14, -7)).toBe(0.75);
    expect(dynamicLevel(1, 0, 0)).toBe(1);
    expect(dynamicLevel(0, -30, 0)).toBe(0);
    expect(suggestedDifficulty(1.8)).toBe('allpro');
  });

  it('eases off between drives when you are losing, and never in a fixed level', () => {
    for (const [difficulty, after] of [['dynamic', 0.75], ['pro', 1]]) {
      const s = new GameSession({ teams: loadTeams(), settings: { difficulty }, humanTeam: 0, seed: 1 });
      s.match.score = [0, 14];
      s.match.drives = [{}];
      s.enterPlaycall();
      s.enterPlaycall(); // same drive: only one step
      expect(s.level).toBe(after);
    }
  });
});
