import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { createFranchise } from '../src/franchise/franchise.js';
import { dealRoom, roomMove, roomValue, dealbreakerOf, applyTerms, DEALBREAKERS } from '../src/franchise/negotiation.js';
import { resign } from '../src/franchise/offseason.js';
import { selectHonors } from '../src/franchise/honors.js';

const league = () => { const teams = generateLeagueRosters(defaultTeams(), 2027); return { teams, f: createFranchise(teams, { userTeam: 0, seed: 3 }) }; };

describe('contract extras (deal room)', () => {
  it('a no-trade clause and incentives ride on the signed deal; a plain deal clears them', () => {
    const { teams } = league();
    const p = teams[0].roster[0];
    resign(teams[0], p.id, { salary: 5, years: 3, ntc: true, incent: 0.75 });
    expect(p.noTrade).toBe(true);
    expect(p.incentive).toBe(0.75);
    applyTerms(p, { salary: 5, years: 2 });
    expect(p.noTrade).toBeUndefined();
    expect(p.incentive).toBeUndefined();
  });

  it('a player with a dealbreaker will not sign until it is met', () => {
    const { teams, f } = league();
    let found = null;
    for (const t of teams) for (const p of t.roster) if (!found && dealbreakerOf(p)?.id === 'ntc') found = { t, p };
    expect(found).not.toBeNull();
    const { t, p } = found;
    const tk = dealRoom(f, teams, t, p, {});
    tk.room.base = tk.salary * 1.5; tk.room.years = tk.years;
    expect(roomValue(f, teams, t, p, tk).broken).toBe(true);
    expect(roomValue(f, teams, t, p, tk).v).toBeLessThan(0.985);
    tk.room.ntc = true;
    expect(DEALBREAKERS.ntc.met(tk.room, tk)).toBe(true);
    const r = roomMove(f, teams, t, p, 'hold', {});
    void r;
    expect(roomValue(f, teams, t, p, tk).broken).toBe(false);
  });

  it('an earned incentive lands on next season\'s cap', () => {
    const { teams, f } = league();
    const best = teams.flatMap((t, ti) => t.roster.map((p) => ({ p, ti }))).sort((a, b) => b.p.ovr - a.p.ovr)[0];
    best.p.incentive = 2;
    const before = teams[best.ti].deadNext || 0;
    selectHonors(f, teams);
    const honored = (best.p.honors || []).some((h) => h.year === f.year);
    expect(teams[best.ti].deadNext || 0).toBe(honored ? before + 2 : before);
  });
});
