import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { createFranchise } from '../src/franchise/franchise.js';
import { finishResigning, advanceFreeAgency, faAsk, askingSalary, signFreeAgent, FA_HOURS } from '../src/franchise/offseason.js';

describe('free agent frenzy', () => {
  it('runs on a clock: CPU teams sign while you wait and prices drop', () => {
    const teams = generateLeagueRosters(defaultTeams(), 2027);
    const f = createFranchise(teams, { userTeam: 0, seed: 3 });
    f.offseason = { step: 'resign' };
    finishResigning(f, teams);
    // Leave the CPU teams some holes to fill (a generated league starts with full rosters).
    for (const t of teams.slice(1)) for (const pos of ['WR', 'CB', 'DE']) { const i = t.roster.findIndex((q) => q.pos === pos); if (i >= 0) t.roster.splice(i, 1); }
    const p = f.offseason.pool[f.offseason.pool.length - 1];
    expect(faAsk(f, p)).toBe(askingSalary(p));
    const n = f.offseason.pool.length;
    const out = advanceFreeAgency(f, teams, 12);
    expect(f.offseason.fa.hour).toBe(12);
    expect(out.length).toBeGreaterThan(0);
    expect(f.offseason.pool.length).toBe(n - out.length);
    expect(out.every((x) => x.ti !== f.userTeam)).toBe(true);
    expect(faAsk(f, p)).toBeLessThan(askingSalary(p));
    advanceFreeAgency(f, teams, 999);
    expect(f.offseason.fa.hour).toBe(FA_HOURS);
    // You still sign at the current price.
    const q = f.offseason.pool.find((x) => x.ovr < 70);
    if (q) { const ask = faAsk(f, q); expect(signFreeAgent(f, teams[0], q.id)?.salary).toBe(ask); }
  });
});
