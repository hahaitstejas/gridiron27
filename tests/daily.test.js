import { describe, it, expect } from 'vitest';
import { dailyScenario, scenarioById, dayKey } from '../src/game/scenarios.js';

describe('daily challenge', () => {
  it('is the same for everyone on a date, and a playable late situation every day', () => {
    expect(dailyScenario('2026-12-26')).toEqual(dailyScenario('2026-12-26'));
    expect(scenarioById('daily-2026-12-26')).toEqual(dailyScenario('2026-12-26'));
    expect(dayKey(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
    const seen = new Set();
    for (let d = 1; d <= 31; d++) {
      const sc = dailyScenario(`2027-01-${String(d).padStart(2, '0')}`);
      expect(sc.score[0]).toBeLessThan(sc.score[1]);
      expect(sc.yardLine).toBeGreaterThan(0);
      expect(sc.yardLine).toBeLessThan(100);
      seen.add(sc.desc);
    }
    expect(seen.size).toBeGreaterThan(25);
  });
});
