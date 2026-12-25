import { it, expect } from 'vitest';
import { marketValue } from '../src/franchise/contracts.js';
import { tagSalary } from '../src/franchise/honors.js';
it('honors and repeated tags cannot run a salary away', () => {
  const p = { pos: 'QB', ovr: 95, age: 27, salary: 90, ratings: {} }, fair = marketValue(p);
  const decorated = { ...p, honors: [2027, 2028, 2029].flatMap((year) => [{ year, h: 'All-Pro' }, { year, h: 'All-Star' }]) };
  expect(marketValue(decorated)).toBeLessThanOrEqual(fair * 1.19);
  expect(tagSalary([{ roster: [p] }], p)).toBeLessThanOrEqual(fair * 1.36);
});
