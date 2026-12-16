import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { createFranchise, weekInBetween } from '../src/franchise/franchise.js';
import { canExtend, dealRoom, roomMove, roomExtension, personaOf, dealbreakerOf, capHit, extStore, applyExtension, franchiseStyle } from '../src/franchise/negotiation.js';
import { deadMoney } from '../src/franchise/contracts.js';

// Basic / Advanced franchises (Dec 2026, the owner's request).
describe('franchise styles', () => {
  it('old saves and the default are advanced; basic is kept', () => {
    expect(franchiseStyle({})).toBe('advanced');
    const lg = generateLeagueRosters(defaultTeams(), 71);
    expect(createFranchise(lg, { userTeam: 1, weeks: 6, seed: 3, style: 'basic' }).style).toBe('basic');
  });

  it('basic: no in-season extensions, level morale, no demands', () => {
    const lg = generateLeagueRosters(defaultTeams(), 72);
    const f = createFranchise(lg, { userTeam: 1, weeks: 6, seed: 3, style: 'basic' });
    const p = lg[1].roster.find((q) => !q.career);
    p.years = 1;
    expect(canExtend(f, p)).toBe(false);
    for (const q of lg[1].roster) q.morale = 10;
    for (let w = 0; w < 6; w++) { weekInBetween(f, lg); f.week++; }
    expect(lg[1].roster.every((q) => q.morale > 30)).toBe(true); // drifts back toward content
    expect(lg[1].roster.some((q) => q.tradeRequest)).toBe(false);
  });

  it('advanced: personas are stable and cover every focus', () => {
    const lg = generateLeagueRosters(defaultTeams(), 73);
    const all = lg.flatMap((t) => t.roster);
    const seen = new Set(all.map((p) => personaOf(p).focus));
    expect(seen.size).toBe(4);
    expect(personaOf(all[5])).toEqual(personaOf(all[5]));
  });

  it('deal room: raising the offer gets him signed; holding firm runs out his patience', () => {
    const lg = generateLeagueRosters(defaultTeams(), 74);
    const f = createFranchise(lg, { userTeam: 2, weeks: 6, seed: 4 });
    const team = lg[2], [a, b] = [...team.roster].filter((p) => !dealbreakerOf(p)).sort((x, y) => y.ovr - x.ovr); // a dealbreaker needs more than raises
    let r, n = 0;
    const sa = {};
    do { r = roomMove(f, lg, team, a, 'base10', sa); n++; } while (r.result === 'counter' && n < 12);
    expect(r.result).toBe('accept');
    expect(r.talks.done.salary).toBe(capHit(r.talks.room));
    const store = {};
    dealRoom(f, lg, team, b, store);
    n = 0;
    do { r = roomMove(f, lg, team, b, 'hold', store); n++; } while (r.result === 'counter' && n < 20);
    expect(r.result).toBe('walk');
  });

  it('a signing bonus is spread over the deal and accelerates as dead money', () => {
    const lg = generateLeagueRosters(defaultTeams(), 75);
    const f = createFranchise(lg, { userTeam: 0, weeks: 6, seed: 5 });
    const team = lg[0], p = team.roster.find((q) => !q.career && !dealbreakerOf(q) && q.ovr >= 75); // a big enough deal that the bonus shows after rounding
    p.years = 1;
    let r, n = 0;
    do { r = roomExtension(f, lg, team, p, n % 2 ? 'base10' : 'bonus20'); n++; } while (r.result === 'counter' && n < 12);
    expect(r.result).toBe('accept');
    expect(p.ext.bonus).toBeGreaterThan(0);
    expect(extStore(f)[p.id].done).toBeTruthy();
    p.years = 0;
    applyExtension(p);
    expect(p.bonusPer).toBeCloseTo(p.ext?.bonus ?? r.talks.done.bonus / p.years, 1);
    const withBonus = deadMoney(f, p);
    delete p.bonusPer;
    expect(withBonus).toBeGreaterThan(deadMoney(f, p));
  });
});
