// UPDATE 7.0: the shared online league engine (pure): friend games wait for posted results, the rest is simmed, the
// owner advances, seasons and offseasons roll on with no single "user team".
import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { createOnlineLeague, friendGames, gameKey, advanceOnline, weekStatus, depthMove, applyMoves, isHuman, weekStamp, inDraft, runDraft } from '../src/franchise/onlineLeague.js';
import { quickSim } from '../src/franchise/quicksim.js';
import { currentGames } from '../src/franchise/franchise.js';
import { serializeLeague, deserializeLeague } from '../src/data/league.js';

describe('online league', () => {
  it('plays two seasons: friend games from posted results, the rest simmed, offseasons by themselves', () => {
    const teams = generateLeagueRosters(defaultTeams(), 41);
    const humans = [0, 1, 2, 3, 4, 5, 6, 7]; // a whole division plus: plenty of friend games
    let f = createOnlineLeague(teams, { name: 'Friends', humans, seed: 5 });
    let lg = teams;
    let friendPlayed = 0, seasons = 0, guard = 0;
    while (seasons < 2 && guard++ < 80) {
      const results = {};
      for (const g of friendGames(f)) {
        const r = quickSim(lg[g.home], lg[g.away], 1000 + guard, { noTies: f.phase === 'playoffs' }); // stands in for the online game
        results[gameKey(f, g)] = { score: r.score, lines: r.lines, injuries: [] };
        friendPlayed++;
      }
      const year = f.year;
      const out = advanceOnline(f, lg, results, { autoDraft: true });
      expect(out.ok).toBe(true);
      if (f.year > year) seasons++;
      // Every so often the league goes through a save file and back (the owner uploads it, members download it).
      if (guard % 7 === 0) {
        const L = deserializeLeague(JSON.parse(JSON.stringify(serializeLeague(lg, { franchise: f }))));
        lg = L.teams; f = L.franchise;
      }
    }
    expect(seasons).toBe(2);
    expect(friendPlayed).toBeGreaterThan(10);
    expect(f.phase).toBe('regular');
    for (const t of lg) expect(t.roster.length).toBeGreaterThanOrEqual(46);
  }, 600000);

  it('stops at the draft: friends pick on the clock, the CPU the rest, the owner can pick for someone away', () => {
    const teams = generateLeagueRosters(defaultTeams(), 44);
    const f = createOnlineLeague(teams, { humans: [0, 1], seed: 9 });
    let guard = 0;
    while (!inDraft(f) && guard++ < 40) advanceOnline(f, teams, {}, { simFriendGames: true });
    expect(inDraft(f)).toBe(true);
    const year = f.year, copy = () => deserializeLeague(JSON.parse(JSON.stringify(serializeLeague(teams, { franchise: f }))));
    const file = copy();
    const first = runDraft(f, teams);
    const at = f.offseason.draft.at, want = f.offseason.draft.cls.at(-1);
    expect([0, 1]).toContain(first.team);
    const moves = { [first.team]: { draft: { year, picks: { [at]: want.id } } } };
    const next = runDraft(f, teams, moves);
    expect(f.offseason.draft.picks[at].player.id).toBe(want.id);
    expect(next.team).not.toBe(first.team);
    runDraft(file.franchise, file.teams, moves); // another computer, same file and moves: same board
    expect(file.franchise.offseason.draft.picks).toEqual(f.offseason.draft.picks);
    const stuck = f.offseason.draft.at;
    expect(advanceOnline(f, teams, {}, { moves }).ok).toBe(false);
    runDraft(f, teams, moves, [stuck]); // owner picks for them
    expect(f.offseason.draft.picks[stuck].player).toBeTruthy();
    expect(advanceOnline(f, teams, {}, { moves, autoDraft: true }).ok).toBe(true);
    expect(f.year).toBe(year + 1);
    expect(f.phase).toBe('regular');
  }, 600000);

  it('waits for unplayed friend games unless the owner sims them', () => {
    const teams = generateLeagueRosters(defaultTeams(), 42);
    const f = createOnlineLeague(teams, { humans: teams.map((_, i) => i), seed: 6 }); // everyone human: all friend games
    const st = weekStatus(f);
    expect(st.waiting.length).toBe(currentGames(f).length);
    const out = advanceOnline(f, teams, {});
    expect(out.ok).toBe(false);
    expect(f.week).toBe(0);
    const out2 = advanceOnline(f, teams, {}, { simFriendGames: true });
    expect(out2.ok).toBe(true);
    expect(f.week).toBe(1);
  });

  it('ignores results posted for games no two friends played, and broken ones', () => {
    const teams = generateLeagueRosters(defaultTeams(), 43);
    const f = createOnlineLeague(teams, { humans: [0, 1, 2, 3, 4, 5, 6, 7], seed: 5 });
    const cpu = currentGames(f).find((g) => !(isHuman(f, g.home) && isHuman(f, g.away)));
    const bad = friendGames(f).map((g) => [gameKey(f, g), { score: ['9', -1] }]);
    const out = advanceOnline(f, teams, { [gameKey(f, cpu)]: { score: [150, 3] }, ...Object.fromEntries(bad) }, { simFriendGames: true });
    expect(out.played).toBe(0);
    expect(cpu.score).not.toEqual([150, 3]);
  });

  it("keeps a member's depth chart (CPU teams get rebuilt each week)", () => {
    const teams = generateLeagueRosters(defaultTeams(), 43);
    const f = createOnlineLeague(teams, { humans: [3], seed: 7 });
    const qbs = teams[3].depth.QB;
    const flipped = [qbs[1], qbs[0], ...qbs.slice(2)];
    const move = depthMove({ depth: { QB: flipped } });
    applyMoves(f, teams, { 3: move });
    expect(teams[3].depth.QB.slice(0, 2)).toEqual(flipped.slice(0, 2));
    advanceOnline(f, teams, {}, { simFriendGames: true, moves: { 3: move } });
    expect(teams[3].depth.QB[0]).toBe(flipped[0]); // not rebuilt by the weekly CPU depth pass
  });
});

describe('head-to-head across computers', async () => {
  const { mergeHeadToHead } = await import('../src/ui/online.js');
  it('keeps the record with more games and the union of recent games', () => {
    const a = { Bo: { w: 2, l: 1, t: 0, games: [{ at: '2026-12-02T10:00:00Z', mine: 21, theirs: 14 }] } };
    const b = { Bo: { w: 3, l: 1, t: 0, games: [{ at: '2026-12-03T10:00:00Z', mine: 7, theirs: 3 }, { at: '2026-12-02T10:00:00Z', mine: 21, theirs: 14 }] }, Al: { w: 0, l: 1, t: 0, games: [] } };
    const m = mergeHeadToHead(a, b);
    expect(m.Bo.w).toBe(3);
    expect(m.Bo.games.map((g) => g.at)).toEqual(['2026-12-03T10:00:00Z', '2026-12-02T10:00:00Z']);
    expect(m.Al.l).toBe(1);
  });

  it("a friend's front office: sign, release and extend at the advance, once, by the franchise rules", () => {
    const teams = generateLeagueRosters(defaultTeams(), 41), f = createOnlineLeague(teams, { humans: [0, 1], seed: 5 });
    const t = teams[0], fa = [...f.freeAgents].sort((a, b) => a.ovr - b.ovr)[0], drop = [...t.roster].filter((p) => !['K', 'P', 'LS', 'QB'].includes(p.pos)).sort((a, b) => a.ovr - b.ovr)[0];
    const last = t.roster.find((p) => p.id !== drop.id && p.ovr > 70); last.years = 1; delete last.ext;
    const office = { stamp: weekStamp(f), year: f.year, keep: [last.id], list: [{ do: 'sign', id: fa.id, drop: drop.id }, { do: 'extend', id: last.id }, { do: 'release', id: teams[5].roster[0].id }] };
    const other = teams[5].roster.length;
    applyMoves(f, teams, { 0: { office }, 5: { office } }); applyMoves(f, teams, { 0: { office } }); // team 5 is nobody's; twice changes nothing
    expect(t.roster.some((p) => p.id === fa.id)).toBe(true);
    expect(t.roster.some((p) => p.id === drop.id)).toBe(false);
    expect(last.ext).toBeTruthy();
    expect(t.roster.length).toBe(53); expect(teams[5].roster.length).toBe(other);
    expect(f.online.keep[0]).toEqual([last.id]);
    const n = t.roster.length; applyMoves(f, teams, { 0: { office: { ...office, stamp: 'old', list: [{ do: 'release', id: t.roster[9].id }] } } });
    expect(t.roster.length).toBe(n);
  });
});
