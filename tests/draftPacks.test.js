import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { createFranchise } from '../src/franchise/franchise.js';
import { draftPack, badDraftPack, useDraftPack, packSummary, MAX_PROSPECTS } from '../src/franchise/draftPacks.js';
import { CLASS_SIZE } from '../src/franchise/draftClass.js';

describe('shared draft classes', () => {
  it('a franchise class goes into a pack and becomes another franchise\'s coming draft class', () => {
    const teams = generateLeagueRosters(defaultTeams(), 21);
    const a = createFranchise(teams, { userTeam: 1, weeks: 6, seed: 4 });
    const pack = JSON.parse(JSON.stringify(draftPack(a.draftClass.players.slice(0, 120), 'Test class')));
    expect(badDraftPack(pack)).toBe(null);
    expect(pack.players[0].id).toBeUndefined();
    expect(pack.players[0].scoutErr).toBeUndefined();
    expect(packSummary(pack)).toMatch(/^120 prospects/);

    const teams2 = generateLeagueRosters(defaultTeams(), 22);
    const b = createFranchise(teams2, { userTeam: 3, weeks: 6, seed: 9 });
    const dc = useDraftPack(b, pack);
    expect(dc.year).toBe(b.year + 1);
    expect(dc.name).toBe('Test class');
    expect(dc.players.length).toBe(CLASS_SIZE);
    const names = new Set(dc.players.map((p) => `${p.first} ${p.last}`));
    for (const p of pack.players) expect(names.has(`${p.first} ${p.last}`)).toBe(true);
    const ids = new Set([...teams2.flatMap((t) => t.roster.map((p) => p.id)), ...b.freeAgents.map((p) => p.id)]);
    for (const p of dc.players) { expect(ids.has(p.id)).toBe(false); ids.add(p.id); }
    for (const p of dc.players) { expect(p.rookie).toBe(true); expect(p.years).toBe(4); expect(p.ovr).toBeGreaterThan(20); expect(Number.isFinite(p.scoutErr)).toBe(true); }
  });

  it('turns away broken files', () => {
    expect(badDraftPack(null)).toMatch(/isn't/);
    expect(badDraftPack({ pack: 'playbook', players: [] })).toMatch(/isn't/);
    expect(badDraftPack({ pack: 'draft', players: [] })).toMatch(/no prospects/);
    expect(badDraftPack({ pack: 'draft', players: [{ first: 'A', last: 'B', pos: 'XX', ratings: {} }] })).toMatch(/prospect 1/);
    expect(badDraftPack({ pack: 'draft', players: Array(MAX_PROSPECTS + 1).fill({ first: 'A', pos: 'QB', ratings: {} }) })).toMatch(/more than/);
    const teams = generateLeagueRosters(defaultTeams(), 23);
    const f = createFranchise(teams, { userTeam: 0, weeks: 6, seed: 2 });
    expect(() => useDraftPack(f, { pack: 'draft', players: [] })).toThrow();
  });

  it('cleans odd values (ratings out of range, silly ages)', () => {
    const teams = generateLeagueRosters(defaultTeams(), 24);
    const f = createFranchise(teams, { userTeam: 0, weeks: 6, seed: 3 });
    const dc = useDraftPack(f, { pack: 'draft', name: 'Odd', players: [{ first: 'Big', last: 'Arm', pos: 'QB', age: 55, ratings: { throwPower: 400, speed: -3 } }] });
    const p = dc.players.find((q) => q.last === 'Arm');
    expect(p.ratings.throwPower).toBe(99);
    expect(p.ratings.speed).toBe(20);
    expect(p.age).toBeLessThan(30);
  });
});
