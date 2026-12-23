// UPDATE 7.0: the shared online league engine (pure): friend games wait for posted results, the rest is simmed, the
// owner advances, seasons and offseasons roll on with no single "user team".
import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { createOnlineLeague, friendGames, gameKey, advanceOnline, weekStatus, depthMove, applyMoves, isHuman } from '../src/franchise/onlineLeague.js';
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
      const out = advanceOnline(f, lg, results);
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
});
