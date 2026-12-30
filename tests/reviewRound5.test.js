import { describe, it, expect } from 'vitest';
import { poolAfterOffseason } from '../src/franchise/freeAgents.js';
import { picksOf } from '../src/franchise/trades.js';

describe('franchise: round 5 fixes', () => {
  it('keeps this summer\'s cuts when the offseason pool comes back', () => {
    const f = { freeAgents: [{ id: 1, ovr: 70, age: 27 }] };
    poolAfterOffseason(f, [{ id: 2, ovr: 60, age: 24 }]);
    expect(f.freeAgents.map((p) => p.id).sort()).toEqual([1, 2]);
  });
  it('does not offer a pick already used on draft day', () => {
    const f = { year: 2026, picks: { 2027: { 1: { 3: 3 }, 2: { 3: 3 } } }, offseason: { draft: { at: 1, picks: [{ orig: 3, team: 3, round: 1 }, { orig: 3, team: 3, round: 2 }] } } };
    expect(picksOf(f, 3).map((p) => p.round)).toEqual([2]);
  });
});
