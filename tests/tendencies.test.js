import { describe, it, expect } from 'vitest';
import { opponentTendencies } from '../src/franchise/tendencies.js';
import { gradeLetter } from '../src/franchise/career.js';

describe('opponent tendencies', () => {
  it('reads results and player totals', () => {
    const teams = [{ roster: [{ id: 1, pos: 'QB', first: 'Al', last: 'Roe' }, { id: 2, pos: 'HB', first: 'Bo', last: 'Lee' }] }, { roster: [] }];
    const f = { schedule: [[{ home: 0, away: 1, score: [27, 10] }], [{ home: 1, away: 0, score: [20, 13] }]], stats: { 1: { passAtt: 30, passYds: 250 }, 2: { rushAtt: 10, rushYds: 60 } } };
    const t = opponentTendencies(f, teams, 0);
    expect(t.gp).toBe(2); expect(t.pf).toBe(20); expect(t.pa).toBe(15);
    expect(t.passPct).toBe(75); expect(t.passer.name).toBe('A. Roe'); expect(t.rusher.yds).toBe(60);
  });
  it('grades a career game', () => {
    expect(gradeLetter('QB', { passYds: 350, passTD: 3 })).toBe('A+');
    expect(gradeLetter('WR', {})).toBe('F');
  });
});
