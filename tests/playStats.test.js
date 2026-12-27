import { describe, it, expect } from 'vitest';
import { stepOf } from '../src/online/playStats.js';

describe('play stats', () => {
  it('says how far a visit got, and ignores watching the computer', () => {
    const s = (over) => ({ humanTeams: [0], state: 'presnap', plays: 0, match: {}, ...over });
    expect([stepOf(null), stepOf(s()), stepOf(s({ plays: 1 })), stepOf(s({ plays: 6, match: { drives: [{}] } })), stepOf(s({ state: 'over' })), stepOf(s({ humanTeams: [], plays: 3 }))])
      .toEqual([0, 1, 2, 3, 4, 0]);
  });
});
