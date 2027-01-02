import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { stepOf } from '../src/online/playStats.js';

describe('play stats', () => {
  it('says how far a visit got, and ignores watching the computer', () => {
    const s = (over) => ({ humanTeams: [0], state: 'presnap', plays: 0, match: {}, ...over });
    expect([stepOf(null), stepOf(s()), stepOf(s({ plays: 1 })), stepOf(s({ plays: 6, match: { drives: [{}] } })), stepOf(s({ state: 'over' })), stepOf(s({ humanTeams: [], plays: 3 }))])
      .toEqual([0, 1, 2, 3, 4, 0]);
  });

  it('remembers which bio link brought the browser, and nothing else', () => {
    const script = fs.readFileSync('site/visits.js', 'utf8');
    const visit = (path, search = '') => {
      const kept = {};
      new Function('location', 'localStorage', 'navigator', script)({ pathname: path, search }, { setItem: (k, v) => { kept[k] = v; }, getItem: () => null }, { webdriver: true });
      return kept['g27.from'];
    };
    expect([visit('/ig'), visit('/tt.html'), visit('/yt/'), visit('/play/', '?from=tt'), visit('/'), visit('/play/', '?from=someone')]).toEqual(['ig', 'tt', 'yt', 'tt', undefined, undefined]);
  });
});
