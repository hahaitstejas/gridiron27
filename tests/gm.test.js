import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { createFranchise, advance, simOthers, userGame, simGame } from '../src/franchise/franchise.js';
import { gmCards, gmHandle, gmLater } from '../src/franchise/gm.js';
import { releasePlayer } from '../src/data/rosterOps.js';

const setup = () => { const lg = generateLeagueRosters(defaultTeams(), 2027); return { lg, f: createFranchise(lg, { userTeam: 2, weeks: 6, seed: 4 }) }; };

describe('delegate to the GM', () => {
  it('shows a card for a hurt starter and the GM fixes the depth chart', () => {
    const { lg, f } = setup();
    const t = lg[2], qb = t.roster.find((p) => p.id === t.depth.QB[0]);
    qb.injury = { type: 'Ankle', weeks: 3 };
    const c = gmCards(f, lg).find((x) => x.kind === 'depth');
    expect(c).toBeTruthy();
    expect(gmHandle(f, lg, c).ok).toBe(true);
    expect(t.depth.QB[0]).not.toBe(qb.id);
    expect(gmCards(f, lg).some((x) => x.kind === 'depth')).toBe(false);
  });

  it('signs a free agent at a thin position, and Not now hides a card for the week', () => {
    const { lg, f } = setup();
    const t = lg[2];
    for (const p of t.roster.filter((q) => q.pos === 'CB').slice(0, 3)) releasePlayer(t, p.id);
    const c = gmCards(f, lg).find((x) => x.kind === 'need' && x.pos === 'CB');
    expect(c).toBeTruthy();
    const before = t.roster.filter((p) => p.pos === 'CB').length;
    const r = gmHandle(f, lg, c);
    if (r.ok) expect(t.roster.filter((p) => p.pos === 'CB').length).toBe(before + 1);
    const c2 = gmCards(f, lg)[0];
    if (c2) { gmLater(f, c2); expect(gmCards(f, lg).some((x) => x.id === c2.id)).toBe(false); }
  });

  it('delegated kinds are handled every week', () => {
    const { lg, f } = setup();
    f.gmAuto = { depth: true };
    const t = lg[2];
    t.roster.find((p) => p.id === t.depth.HB[0]).injury = { type: 'Knee', weeks: 4 };
    simOthers(f, lg); const g = userGame(f); if (g && !g.score) simGame(f, lg, g);
    advance(f, lg);
    expect(gmCards(f, lg).some((x) => x.kind === 'depth')).toBe(false);
  });
});
