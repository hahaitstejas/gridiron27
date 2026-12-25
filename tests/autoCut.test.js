// The auto cut weighs more than the rating: spot on the depth chart, age, last season, the deal and what a cut saves.
import { describe, it, expect } from 'vitest';
import { keepScore, upgrades } from '../src/franchise/offseason.js';

const man = (id, o) => ({ id, pos: 'WR', ovr: 72, age: 27, years: 1, salary: 1, ratings: {}, ...o });

describe('keep score at cut-down', () => {
  const team = { depth: { WR: [1, 2] } };
  const score = (p, f = null) => keepScore(f, team, p);
  it('keeps the starter and the young man over an equal bench veteran', () => {
    const vet = man(9, { age: 33 });
    expect(score(man(1, {}))).toBeGreaterThan(score(man(8, {})));
    expect(score(man(8, { age: 23, pot: 0.8 }))).toBeGreaterThan(score(vet));
  });
  it('counts last season, years left and the money a cut saves', () => {
    const f = { year: 2028, stats: { 8: { gp: 17, recYds: 1500, recTD: 12, rec: 100 } } };
    expect(score(man(8, {}), f)).toBeGreaterThan(score(man(9, {}), f));
    expect(score(man(8, { years: 3 }))).toBeGreaterThan(score(man(9, {})));
    expect(score(man(8, { salary: 12 }))).toBeLessThan(score(man(9, {})));
  });
});

describe('free agency upgrades', () => {
  it('wants a far better man even with the spot filled, but not a slightly better one or a kicker', () => {
    const team = { roster: [man(1, { pos: 'QB', ovr: 62 }), man(2, { pos: 'WR', ovr: 80 }), man(3, { pos: 'K', ovr: 50 })] };
    expect(upgrades(team, [man(4, { pos: 'K', ovr: 80 }), man(5, { pos: 'QB', ovr: 85 }), man(6, { pos: 'WR', ovr: 83 })])).toContain('QB');
    expect(upgrades(team, [man(6, { pos: 'WR', ovr: 83 }), man(4, { pos: 'K', ovr: 80 })])).toEqual([]);
  });
});
