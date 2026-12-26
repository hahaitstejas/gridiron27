import { describe, it, expect } from 'vitest';
import { bookTabs, byKind, keyPlayers, keySlot, lineup, playerRows, shortRows, useOf } from '../src/ui/playgroups.js';
import { listOffPlays, listDefPlays, getOffFormation, getDefFormation } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const team = generateLeagueRosters(defaultTeams(), 5)[0];
const total = (rows) => rows.reduce((n, r) => n + r.plays.length, 0);

describe('play-call groups', () => {
  it('every tab puts every play in exactly one row, and builds the book once', () => {
    const off = bookTabs('offense'), def = bookTabs('defense');
    const all = listOffPlays().length, odd = listOffPlays().filter((p) => p.trick || p.hail).length;
    expect(total(off.Formation())).toBe(all);
    expect(total(off.Personnel())).toBe(all);
    expect(total(off.Concept())).toBe(all - odd);
    expect(total(off['Play Type']())).toBe(all - odd);
    for (const t of ['Formation', 'Coverage', 'Type']) expect(total(def[t]())).toBe(listDefPlays().length);
    expect(bookTabs('offense').Formation()).toBe(off.Formation());
    expect(total(bookTabs('offense', (p) => p.type === 'run').Formation())).toBe(listOffPlays().filter((p) => p.type === 'run').length);
  });
  it('personnel comes from the men in the formation', () => {
    const r = bookTabs('offense').Personnel().find((x) => x.name === '12');
    expect(r.sub).toBe('1 RB 2 TE 2 WR');
    for (const p of r.plays) expect(getOffFormation(p.formation).players.filter((q) => q.p === 'TE').length).toBe(2);
  });
  it('the player tab goes by the depth chart, and an injured man drops off it', () => {
    const of = (out) => { const seen = {}; return (id) => (seen[id] ||= lineup(team, 'offense', getOffFormation(id), out)); };
    const rows = playerRows(listOffPlays(), of());
    expect(total(rows)).toBe(listOffPlays().length);
    const hb = team.roster.find((p) => p.id === team.depth.HB[0]);
    const mine = rows.find((r) => r.man === hb);
    expect(mine.plays.some((p) => p.type === 'run' && keySlot(p) === 'RB')).toBe(true);
    expect(playerRows(listOffPlays(), of(new Set([hb.id]))).some((r) => r.man === hb)).toBe(false);
    expect(keyPlayers('offense', mine.plays.slice(0, 3), of())).toEqual([hb]);
    const d = listDefPlays().find((p) => Object.values(p.assign).includes('blitz'));
    expect(keyPlayers('defense', [d], (id) => lineup(team, 'defense', getDefFormation(id))).length).toBeGreaterThan(0);
  });
  it('use: share of the calls and average yards, flipped calls included', () => {
    const [a, b] = listOffPlays();
    const stats = { [a.id]: { n: 3, yds: 12 }, other: { n: 1, yds: 0 } };
    expect(useOf([{ ...a, id: a.id + '__flip' }, b], stats)).toEqual({ n: 3, share: 0.75, avg: 4 });
    expect(useOf([b], stats)).toBe(null);
  });
  it('short lists split into kinds only when there is more than one', () => {
    const run = listOffPlays().find((p) => p.type === 'run'), pass = listOffPlays().find((p) => p.type === 'pass');
    expect(byKind('All', [run, pass]).map((r) => r.name)).toEqual(['All', 'Runs', 'Passes']);
    expect(byKind('All', [run]).length).toBe(1);
    expect(byKind('All', [])).toEqual([]);
  });
});

describe('the short book a game shows', () => {
  it('cuts every row to 12 different plays, keeps starred ones first and thins formations', () => {
    const full = bookTabs('offense').Formation(), star = full[0].plays.at(-1).id;
    const short = shortRows(full, new Set([star]));
    expect(short.length).toBeLessThan(full.length / 4);
    expect(short[0].plays[0].id).toBe(star);
    for (const rows of [short, shortRows(bookTabs('offense')['Play Type']()), shortRows(bookTabs('defense').Coverage())]) {
      for (const r of rows) { expect(r.plays.length).toBeLessThanOrEqual(12); expect(new Set(r.plays).size).toBe(r.plays.length); }
    }
    const inside = shortRows(bookTabs('offense')['Play Type']()).find((r) => r.name === 'Inside Runs').plays;
    expect(new Set(inside.map((p) => p.formation)).size).toBeGreaterThan(8);
  });
});
