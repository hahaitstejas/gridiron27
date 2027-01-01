import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { makeSchedule, standings, rank, leaders } from '../src/franchise/season.js';
import { quickSim } from '../src/franchise/quicksim.js';
import { createFranchise, simOthers, simGame, userGame, advance, currentGames } from '../src/franchise/franchise.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);

describe('franchise schedule', () => {
  for (const weeks of [6, 10, 17]) {
    it(`${weeks}-week schedule: everyone plays once a week, no third meetings`, () => {
      const s = makeSchedule(teams, weeks, 3);
      expect(s).toHaveLength(weeks);
      const meet = new Map(), games = new Array(32).fill(0), home = new Array(32).fill(0);
      for (const wk of s) {
        const seen = new Set();
        for (const g of wk) {
          expect(seen.has(g.home) || seen.has(g.away)).toBe(false);
          seen.add(g.home); seen.add(g.away);
          games[g.home]++; games[g.away]++; home[g.home]++;
          const k = [g.home, g.away].sort().join('-');
          meet.set(k, (meet.get(k) || 0) + 1);
        }
        expect(seen.size).toBe(32);
      }
      expect(games.every((n) => n === weeks)).toBe(true);
      expect(Math.max(...meet.values())).toBeLessThanOrEqual(2);
      expect(Math.max(...home) - Math.min(...home)).toBeLessThanOrEqual(3);
    });
  }
});

describe('quick sim', () => {
  it('produces football scores and consistent box-score lines', () => {
    let pts = 0, n = 0;
    for (let s = 0; s < 200; s++) {
      const r = quickSim(teams[s % 32], teams[(s * 7 + 3) % 32 === s % 32 ? (s + 1) % 32 : (s * 7 + 3) % 32], s + 1);
      for (const sc of r.score) { expect(sc).toBeGreaterThanOrEqual(0); expect(sc % 1).toBe(0); pts += sc; n++; }
      const lines = Object.values(r.lines);
      const rec = lines.reduce((a, l) => a + (l.rec || 0), 0), cmp = lines.reduce((a, l) => a + (l.passCmp || 0), 0);
      expect(rec).toBe(cmp);
    }
    expect(pts / n).toBeGreaterThan(17);
    expect(pts / n).toBeLessThan(28);
  });
});

describe('franchise season', () => {
  it('runs a short season through the playoffs to a champion', () => {
    const f = createFranchise(teams, { userTeam: 20, weeks: 6, seed: 5 });
    let guard = 0;
    while (f.phase !== 'offseason' && guard++ < 50) {
      simOthers(f, teams);
      const g = userGame(f);
      if (g && !g.score) simGame(f, teams, g);
      expect(advance(f, teams)).toBe(true);
    }
    expect(f.phase).toBe('offseason');
    expect(f.playoffs.rounds).toHaveLength(4);
    expect(f.playoffs.seeds[0]).toHaveLength(7);
    expect(currentGames(f)).toHaveLength(0);
    const champ = f.history[0].champion;
    expect(f.playoffs.seeds.flat()).toContain(champ);
    const rows = rank(standings(teams, f.schedule));
    expect(rows[0].w + rows[0].l + rows[0].t).toBe(17);
    expect(leaders(f, 'passYds', 5)).toHaveLength(5);
    expect(leaders(f, 'passYds', 1)[0].value).toBeGreaterThan(700);
  });
});

describe('offseason', () => {
  it('ages, re-signs, runs free agency and the draft, and cuts every team to 53', async () => {
    const O = await import('../src/franchise/offseason.js');
    const { startNextSeason } = await import('../src/franchise/franchise.js');
    const lg = generateLeagueRosters(defaultTeams(), 99);
    const f = createFranchise(lg, { userTeam: 3, weeks: 6, seed: 9 });
    while (f.phase !== 'offseason') { simOthers(f, lg); const g = userGame(f); if (g && !g.score) simGame(f, lg, g); advance(f, lg); }
    const qb = lg[3].roster.find((p) => p.pos === 'QB');
    const age0 = qb.age;
    O.progressPlayers(f, lg);
    expect(f.offseason.step).toBe('progression');
    expect(lg[3].roster.find((p) => p.id === qb.id)?.age ?? age0 + 1).toBe(age0 + 1);
    f.offseason.step = 'resign';
    for (const p of O.expiring(lg[3]).slice(0, 2)) O.resign(lg[3], p.id);
    O.finishResigning(f, lg);
    expect(O.expiring(lg[3])).toHaveLength(0);
    expect(f.offseason.pool.length).toBeGreaterThan(20);
    O.cpuFreeAgency(f, lg);
    O.makeDraft(f, lg);
    expect(f.offseason.draft.picks.filter((p) => !p.comp)).toHaveLength(224); // plus compensatory picks
    expect(f.offseason.draft.picks.filter((p) => p.comp).length).toBeLessThanOrEqual(32);
    O.simToUserPick(f, lg);
    const myPick = f.offseason.draft.picks[f.offseason.draft.at];
    expect(myPick.team).toBe(3);
    const choice = f.offseason.draft.cls[0].id;
    O.makePick(f, lg, choice);
    expect(lg[3].roster.some((p) => p.id === choice)).toBe(true);
    O.finishDraft(f, lg);
    O.cpuCutDowns(f, lg);
    O.cutDown(lg[3]);
    for (const t of lg) {
      expect(t.roster.length).toBeLessThanOrEqual(53);
      for (const ids of Object.values(t.depth)) for (const id of ids) expect(t.roster.some((p) => p.id === id)).toBe(true);
      for (const slot of ['QB', 'HB', 'WR', 'LT', 'C', 'LE', 'CB', 'K']) expect(t.depth[slot].length).toBeGreaterThan(0);
    }
    startNextSeason(f, lg);
    expect(f.phase).toBe('regular');
    expect(f.year).toBe(2028);
  }, 180000);
});

describe('franchise injuries', () => {
  it('quick-sim injuries stick, keep players out, and heal week by week', async () => {
    const { heal } = await import('../src/franchise/franchise.js');
    const lg = generateLeagueRosters(defaultTeams(), 55);
    const f = createFranchise(lg, { userTeam: 0, weeks: 10, seed: 3 });
    let seen = null;
    for (let w = 0; w < 10 && !seen; w++) {
      simOthers(f, lg); const g = userGame(f); if (g && !g.score) simGame(f, lg, g);
      for (const t of lg) { const p = t.roster.find((q) => q.injury); if (p) seen = { p, weeks: p.injury.weeks }; }
      if (!seen) advance(f, lg);
    }
    expect(seen).not.toBeNull();
    const { quickSim } = await import('../src/franchise/quicksim.js');
    const team = lg.find((t) => t.roster.includes(seen.p));
    const opp = lg.find((t) => t !== team);
    const r = quickSim(team, opp, 99);
    expect(r.lines[seen.p.id]).toBeUndefined(); // injured players get no stats
    heal(lg);
    if (seen.weeks <= 1) expect(seen.p.injury).toBeUndefined();
    else expect(seen.p.injury.weeks).toBe(seen.weeks - 1);
  });
});

describe('franchise money', () => {
  it('sets a cap every team fits under, and keeps it through three offseasons', async () => {
    const O = await import('../src/franchise/offseason.js');
    const C = await import('../src/franchise/contracts.js');
    const { startNextSeason } = await import('../src/franchise/franchise.js');
    const lg = generateLeagueRosters(defaultTeams(), 7);
    const f = createFranchise(lg, { userTeam: 5, weeks: 6, seed: 4 });
    expect(f.cap).toBeGreaterThan(100);
    for (const t of lg) expect(C.payroll(t)).toBeLessThanOrEqual(f.cap);
    for (let season = 0; season < 3; season++) {
      while (f.phase !== 'offseason') { simOthers(f, lg); const g = userGame(f); if (g && !g.score) simGame(f, lg, g); advance(f, lg); }
      O.progressPlayers(f, lg);
      O.finishResigning(f, lg);
      O.cpuFreeAgency(f, lg);
      O.makeDraft(f, lg);
      O.finishDraft(f, lg);
      O.cpuCutDowns(f, lg);
      O.cutDownCharged(f, lg[5], f.cap);
      O.fillRoster(f, lg[5], 46);
      for (const t of lg) {
        expect(C.payroll(t)).toBeLessThanOrEqual(f.cap + 1e-6);
        expect(t.roster.length).toBeGreaterThanOrEqual(45);
        for (const p of t.roster) expect(p.salary).toBeGreaterThanOrEqual(C.MIN_SALARY);
      }
      startNextSeason(f, lg);
    }
  }, 180000);

  it('values stars over depth, and the CPU wants a fair deal', async () => {
    const C = await import('../src/franchise/contracts.js');
    const lg = generateLeagueRosters(defaultTeams(), 7);
    C.setupMoney(lg, 1);
    const [a, b] = lg;
    const star = [...b.roster].sort((x, y) => C.tradeValue(y) - C.tradeValue(x))[0];
    const scrub = [...a.roster].sort((x, y) => C.tradeValue(x) - C.tradeValue(y))[0];
    expect(C.tradeValue(star)).toBeGreaterThan(C.tradeValue(scrub) * 5);
    expect(C.evaluateTrade(b, [scrub], a, [star], 1e9).accept).toBe(false);
    const best = [...a.roster].sort((x, y) => C.tradeValue(y) - C.tradeValue(x)).slice(0, 3);
    expect(C.evaluateTrade(b, best, a, [scrub], 1e9).accept).toBe(true);
    C.executeTrade(a, best, b, [scrub]);
    expect(b.roster.some((p) => p.id === best[0].id)).toBe(true);
    expect(a.roster.some((p) => p.id === scrub.id)).toBe(true);
  });
});

describe('franchise extras', () => {
  it('gives awards, keeps records and news, and hides prospects until scouted', async () => {
    const O = await import('../src/franchise/offseason.js');
    const X = await import('../src/franchise/extras.js');
    const { startNextSeason } = await import('../src/franchise/franchise.js');
    const lg = generateLeagueRosters(defaultTeams(), 11);
    const f = createFranchise(lg, { userTeam: 2, weeks: 6, seed: 3 });
    const season = () => { while (f.phase !== 'offseason') { simOthers(f, lg); const g = userGame(f); if (g && !g.score) simGame(f, lg, g); advance(f, lg); } };
    season();
    expect(f.awards[2027].map((a) => a.award)).toContain('Most Valuable Player');
    expect(f.records.season.passYds.value).toBeGreaterThan(0);
    expect(f.records.game.rushYds.value).toBeGreaterThan(0);
    expect(f.news.some((n) => /Championship/.test(n.text))).toBe(true);
    O.progressPlayers(f, lg); O.finishResigning(f, lg); O.cpuFreeAgency(f, lg); O.makeDraft(f, lg);
    const d = f.offseason.draft;
    const left0 = d.scoutLeft; // draft points + whatever was left from in-season scouting
    expect(left0).toBeGreaterThanOrEqual(X.SCOUT_POINTS);
    const p = d.cls.find((q) => !q.scouted);
    expect(X.scoutView(p).pot).toBe('?');
    expect(X.scoutProspect(f, p.id)).toBe(true);
    expect(X.scoutView(p)).toMatchObject({ ovr: String(p.ovr), scouted: true });
    expect(d.scoutLeft).toBe(left0 - 1);
    O.finishDraft(f, lg); O.cpuCutDowns(f, lg); O.cutDown(lg[2], 53, f.cap); O.fillRoster(f, lg[2], 46);
    startNextSeason(f, lg);
    season();
    const names = f.awards[2028].map((a) => a.award);
    expect(names).toContain('Offensive Rookie of the Year');
    expect(names).toContain('Defensive Rookie of the Year');
  }, 180000);
});

describe('single season', () => {
  it('runs the regular season and playoffs, then ends without an offseason', () => {
    const lg = generateLeagueRosters(defaultTeams(), 77);
    const f = createFranchise(lg, { userTeam: 4, weeks: 6, seed: 2, mode: 'season' });
    expect(f.name).toMatch(/season$/);
    for (let k = 0; k < 40 && f.phase !== 'done'; k++) {
      simOthers(f, lg);
      const g = userGame(f);
      if (g && !g.score) simGame(f, lg, g);
      advance(f, lg);
    }
    expect(f.phase).toBe('done');
    expect(f.offseason).toBe(null);
    expect(f.history.length).toBe(1);
    expect(advance(f, lg)).toBe(false);
  });
});

describe('tournament', async () => {
  const T = await import('../src/franchise/tournament.js');
  it('seeds the field, keeps 1 and 2 apart and crowns one champion', () => {
    const lg = generateLeagueRosters(defaultTeams(), 12);
    for (const size of T.TOURNAMENT_SIZES) {
      const t = T.createTournament(lg, { size, userTeam: 7, seed: size });
      expect(t.seeds.length).toBe(size);
      expect(t.seeds).toContain(7);
      expect(new Set(t.seeds).size).toBe(size);
      const first = t.rounds[0];
      expect(first.length).toBe(size / 2);
      expect(first[0].home).toBe(t.seeds[0]);
      expect(first[0].away).toBe(t.seeds[size - 1]); // 1 plays N
      // Seeds 1 and 2 are in different halves.
      const half = (team) => first.findIndex((g) => g.home === team || g.away === team) < size / 4;
      expect(half(t.seeds[0])).not.toBe(half(t.seeds[1]));
      for (let k = 0; k < 10 && t.champion === null; k++) T.advanceTournament(t, lg);
      expect(t.rounds.length).toBe(Math.log2(size));
      expect(t.seeds).toContain(t.champion);
      for (const r of t.rounds) for (const g of r) expect(g.score[0]).not.toBe(g.score[1]);
    }
  });
});

describe('fantasy draft', async () => {
  const FD = await import('../src/franchise/fantasy.js');
  const { serializeLeague, deserializeLeague } = await import('../src/data/league.js');
  it('drafts full, balanced rosters from one pool and survives a save mid-draft', () => {
    const lg = generateLeagueRosters(defaultTeams(), 31);
    const total = lg.reduce((a, t) => a + t.roster.length, 0);
    const f = createFranchise(lg, { userTeam: 2, weeks: 6, seed: 8 });
    FD.startFantasyDraft(f, lg, 5);
    expect(lg.every((t) => t.roster.length === 0)).toBe(true);
    expect(f.fantasy.pool.length).toBe(total);
    FD.simToUser(f, lg);
    expect(FD.onTheClock(f.fantasy)).toBe(2);
    FD.makeFantasyPick(f, lg, f.fantasy.pool[0]);
    // Save and reload in the middle of the draft.
    const back = deserializeLeague(JSON.parse(JSON.stringify(serializeLeague(lg, { name: 'x', franchise: f }))));
    const f2 = back.franchise, lg2 = back.teams;
    expect(f2.fantasy.pick).toBe(f.fantasy.pick);
    expect(f2.fantasy.pool.length).toBe(f.fantasy.pool.length);
    FD.finishFantasyDraft(f2, lg2);
    expect(f2.fantasy.done).toBe(true);
    const ids = new Set();
    for (const t of lg2) {
      expect(t.roster.length).toBeGreaterThanOrEqual(50);
      expect(t.roster.filter((p) => p.pos === 'QB').length).toBeGreaterThanOrEqual(2);
      expect(t.roster.filter((p) => p.pos === 'K').length).toBeGreaterThanOrEqual(1);
      expect(t.depth.QB?.length).toBeGreaterThan(0);
      for (const p of t.roster) { expect(ids.has(p.id)).toBe(false); ids.add(p.id); }
    }
    expect(f2.cap).toBeGreaterThan(100);
  }, 180000);
});

describe('hall of fame', async () => {
  const L = await import('../src/franchise/legacy.js');
  it('archives seasons into careers and inducts great retired careers only', () => {
    const f = { year: 2030, stats: {}, awards: {}, careers: {}, news: [] };
    const line = (o) => ({ name: 'P', pos: 'HB', team: 'AAA', teamIdx: 1, gp: 17, passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, int: 0, rushAtt: 300, rushYds: 1300, rushTD: 12, rec: 30, recYds: 250, recTD: 1, tackles: 0, sacks: 0, defInt: 0, ff: 0, fgAtt: 0, fgMade: 0, xpAtt: 0, xpMade: 0, punts: 0, puntYds: 0, ...o });
    // 60 ordinary careers and one great one (ID 1: an MVP).
    for (let y = 0; y < 6; y++) {
      f.year = 2030 + y;
      f.stats = { 1: line({ name: 'Star Back', rushYds: 1900, rushTD: 20 }) };
      for (let i = 2; i < 62; i++) f.stats[i] = line({ name: `Guy ${i}`, rushYds: 300 + i, rushTD: 2, teamIdx: 3 });
      f.awards[f.year] = y === 2 ? [{ award: 'Most Valuable Player', rid: 1 }] : [];
      L.archiveSeason(f, 1);
    }
    expect(f.careers[1].seasons).toBe(6);
    expect(f.careers[1].rings).toBe(6);
    expect(f.careers[1].awards).toEqual(['2032 Most Valuable Player']);
    const inducted = L.retireCareers(f, [{ id: 1 }, { id: 5 }, { id: 6 }]);
    expect(inducted.map((h) => h.name)).toEqual(['Star Back']);
    expect(f.hof[0].inducted).toBe(f.year);
    expect(f.careers[5].retired).toBe(f.year);
    expect(L.retireCareers(f, [{ id: 1 }]).length).toBe(0); // only once
    expect(L.topActive(f, 3).length).toBe(3);
  });
});

describe('NFL playoff seeding', async () => {
  const S = await import('../src/franchise/season.js');
  it('seeds division winners 1-4 by record, then the best three others 5-7; head-to-head breaks ties', () => {
    const teams = defaultTeams();
    const row = (team, w, l, o = {}) => ({ team, conf: teams[team].conference, div: teams[team].division, w, l, t: 0, pct: w / (w + l), pf: 300, pa: 300, divW: 3, divL: 3, confW: 6, confL: 6, vs: {}, ...o });
    const conf0 = teams.map((t, i) => i).filter((i) => teams[i].conference === 0);
    const byDiv = [0, 1, 2, 3].map((d) => conf0.filter((i) => teams[i].division === d));
    const rows = [];
    // Division 0 is strong: its winner 14-3, runner-up 13-4 (better than every other division winner).
    rows.push(row(byDiv[0][0], 14, 3), row(byDiv[0][1], 13, 4), row(byDiv[0][2], 6, 11), row(byDiv[0][3], 5, 12));
    for (let d = 1; d < 4; d++) rows.push(row(byDiv[d][0], 9 + d, 8 - d), row(byDiv[d][1], 8, 9), row(byDiv[d][2], 7, 10), row(byDiv[d][3], 4, 13));
    const seeds = S.seeds(teams, rows, 0);
    expect(seeds.length).toBe(7);
    expect(seeds[0]).toBe(byDiv[0][0]); // best division winner: the bye
    expect(seeds.slice(0, 4)).toEqual(expect.arrayContaining([byDiv[1][0], byDiv[2][0], byDiv[3][0]]));
    expect(seeds[4]).toBe(byDiv[0][1]); // 13-4 but not a division winner: the 5 seed
    // Head-to-head: two 8-9 teams, the one that won their game ranks ahead.
    const a = row(byDiv[1][1], 8, 9, { vs: { [byDiv[2][1]]: 0.5 } }), b = row(byDiv[2][1], 8, 9, { vs: { [byDiv[1][1]]: -0.5 }, confW: 9, confL: 3 });
    expect(S.rank([b, a])[0].team).toBe(a.team);
    // The wild card round: 2v7, 3v6, 4v5 with the higher seed at home; 1 has a bye.
    const r1 = S.nextPlayoffRound({ seeds: [seeds, seeds], rounds: [] }).filter((g) => g.conf === 0);
    expect(r1.map((g) => [g.seedH, g.seedA])).toEqual([[2, 7], [3, 6], [4, 5]]);
  });
});

describe('in-season free agents', async () => {
  const FA = await import('../src/franchise/freeAgents.js');
  const { freeAgentsFromRows, parseCSV } = await import('../src/data/csv.js');
  const { payroll } = await import('../src/franchise/contracts.js');
  it('has a pool from day one, signs with cap and roster rules, releases into the pool, imports a CSV', () => {
    const lg = generateLeagueRosters(defaultTeams(), 41);
    const f = createFranchise(lg, { userTeam: 1, weeks: 6, seed: 2 });
    expect(f.freeAgents.length).toBeGreaterThan(40);
    const me = lg[1];
    while (me.roster.length < FA.ROSTER_MAX) me.roster.push({ ...me.roster[0], id: 900000 + me.roster.length, salary: 0.75 });
    const fa = f.freeAgents.find((p) => p.pos === 'WR');
    expect(FA.signInSeason(f, me, fa.id).reason).toBe('roster-full');
    const out = me.roster.filter((p) => p.pos === 'WR').sort((a, b) => a.ovr - b.ovr)[0];
    f.cap = payroll(me) + 50;
    const r = FA.signInSeason(f, me, fa.id, out.id);
    expect(r.ok).toBe(true);
    expect(me.roster.length).toBe(FA.ROSTER_MAX);
    expect(me.roster).toContain(fa);
    expect(fa.years).toBe(1);
    expect(f.freeAgents).toContain(out); // released: now a free agent
    expect(f.freeAgents).not.toContain(fa);
    // No cap room: no deal.
    f.cap = payroll(me) - 1;
    const other = f.freeAgents.find((p) => p !== out);
    expect(FA.signInSeason(f, me, other.id, me.roster.find((p) => p.salary <= 0.75).id).ok).toBe(false);
    // CSV of current free agents replaces the pool.
    const csv = 'team,first,last,pos,age,SPD,CTH\nFA,Kai,Rivers,WR,27,90,85\n,Bo,Stone,lb,31,,\nFA,No,Position,XX,30,,';
    const { players, skipped } = freeAgentsFromRows(parseCSV(csv));
    expect(players.map((p) => `${p.first} ${p.pos}`)).toEqual(['Kai WR', 'Bo OLB']);
    expect(skipped.length).toBe(1);
    FA.setFreeAgents(f, players);
    expect(f.freeAgents.length).toBe(2);
    expect(players[0].ratings.speed).toBe(90);
  });
  it('carries free agents into the offseason pool and the leftovers into next season', async () => {
    const O = await import('../src/franchise/offseason.js');
    const lg = generateLeagueRosters(defaultTeams(), 43);
    const f = createFranchise(lg, { userTeam: 0, weeks: 6, seed: 4 });
    while (f.phase !== 'offseason') { simOthers(f, lg); const g = userGame(f); if (g && !g.score) simGame(f, lg, g); advance(f, lg); }
    const marker = f.freeAgents[0]; // still unsigned at the end of the season (CPU teams sign free agents in-season)
    O.progressPlayers(f, lg);
    O.finishResigning(f, lg);
    expect(f.offseason.pool).toContain(marker);
    expect(f.freeAgents.length).toBe(0);
    O.cpuFreeAgency(f, lg); O.makeDraft(f, lg); O.finishDraft(f, lg); O.cpuCutDowns(f, lg); O.cutDown(lg[0], 53, f.cap);
    const { startNextSeason } = await import('../src/franchise/franchise.js');
    startNextSeason(f, lg);
    expect(f.freeAgents.length).toBeGreaterThan(10);
  }, 180000);
});

describe('NFL schedule', () => {
  it('17 games, 6 in the division, one bye, every team once a week', async () => {
    const { defaultTeams } = await import('../src/data/teams.js');
    const { nflSchedule, assignSlots } = await import('../src/franchise/nflSchedule.js');
    const teams = defaultTeams();
    for (let y = 0; y < 3; y++) {
      const s = nflSchedule(teams, y, 11 + y);
      expect(s).toHaveLength(18);
      const games = new Array(32).fill(0), div = new Array(32).fill(0);
      for (const wk of s) {
        const seen = new Set();
        for (const g of wk) {
          expect(seen.has(g.home) || seen.has(g.away)).toBe(false);
          seen.add(g.home); seen.add(g.away);
          games[g.home]++; games[g.away]++;
          if (teams[g.home].conference === teams[g.away].conference && teams[g.home].division === teams[g.away].division) { div[g.home]++; div[g.away]++; }
        }
      }
      expect(Math.min(...games)).toBe(17); expect(Math.max(...games)).toBe(17);
      expect(Math.min(...div)).toBe(6); expect(Math.max(...div)).toBe(6);
      assignSlots(s, teams, { year: 2026 + y, seed: 3 });
      expect(s.flat().every((g) => g.date && g.time)).toBe(true);
      expect(s.flat().some((g) => g.slot === 'Thanksgiving')).toBe(true);
    }
  });
});

describe('new franchise depth charts', () => {
  it('start best first at each position, whatever order the league file had', async () => {
    const { defaultTeams } = await import('../src/data/teams.js');
    const { generateLeagueRosters } = await import('../src/data/generator.js');
    const { createFranchise } = await import('../src/franchise/franchise.js');
    const teams = generateLeagueRosters(defaultTeams(), 31);
    const t = teams[2];
    // the league file's chart: the worst QB first (as if the starter were hurt in real life), a pinned backup HB
    t.depth.QB = [...t.depth.QB].reverse();
    const hb = t.roster.filter((p) => p.pos === 'HB').sort((a, b) => a.ovr - b.ovr)[0];
    hb.pinned = 1;
    createFranchise(teams, { userTeam: 0, weeks: 6, seed: 5 });
    const best = (pos) => t.roster.filter((p) => p.pos === pos && !p.practiceSquad).sort((a, b) => b.ovr - a.ovr)[0].id;
    expect(t.depth.QB[0]).toBe(best('QB'));
    expect(t.depth.HB[0]).toBe(best('HB'));
    expect(hb.pinned).toBeUndefined();
  });
});

describe('franchise money across saves', async () => {
  const C = await import('../src/franchise/contracts.js');
  it('a new franchise is not priced by the last one', () => {
    const make = () => createFranchise(generateLeagueRosters(defaultTeams(), 7), { userTeam: 0, weeks: 6, seed: 4 }).cap;
    const fresh = make();
    C.useMoney({ moneyLevel: 2 }); // a long franchise was open before
    expect(make()).toBe(fresh);
  });
  it('an old star still costs something', () => {
    const v = (ovr, age, pos) => C.tradeValue({ ovr, age, pos, pot: 0.5, salary: 0 });
    expect(v(89, 33, 'WR') * 1.08).toBeGreaterThan(v(82, 23, 'WR'));
  });
});

describe('depth chart and draft money', async () => {
  const { addPlayer } = await import('../src/data/rosterOps.js');
  const O = await import('../src/franchise/offseason.js');
  it('slots a newcomer by rating without reordering the others', () => {
    const [t] = generateLeagueRosters(defaultTeams(), 7);
    const hb = t.depth.HB.slice().reverse(); // a hand-set order
    t.depth.HB = hb.slice();
    const src = t.roster.find((p) => p.pos === 'HB');
    const star = { ...src, id: 999999, ratings: Object.fromEntries(Object.keys(src.ratings).map((k) => [k, 99])) };
    addPlayer(t, star);
    expect(t.depth.HB[0]).toBe(star.id);
    expect(t.depth.HB.filter((id) => id !== star.id)).toEqual(hb);
  });
  it('holds cap room for the picks, more for more picks', () => {
    const lg = generateLeagueRosters(defaultTeams(), 7);
    const f = createFranchise(lg, { userTeam: 0, weeks: 6, seed: 4 });
    const one = O.rookieReserve(f, 0);
    expect(one).toBeGreaterThan(5);
    f.picks[f.year + 1][1][1] = 0; // another first
    expect(O.rookieReserve(f, 0)).toBeGreaterThan(one);
  });
});

describe('long snappers', async () => {
  const { lastSnapper } = await import('../src/data/rosterOps.js');
  const O = await import('../src/franchise/offseason.js');
  const snappers = (t) => t.roster.filter((p) => p.pos === 'LS').length;
  it('a team keeps its only one, and a file without any gets none made up', () => {
    const lg = generateLeagueRosters(defaultTeams(), 7);
    lg[1].roster = lg[1].roster.filter((p) => p.pos !== 'LS');
    const f = createFranchise(lg, { userTeam: 0, weeks: 6, seed: 4 });
    expect(snappers(lg[1])).toBe(0);
    const t = lg[0];
    expect(snappers(t)).toBeGreaterThan(0);
    O.cutDown(t, 1, Infinity, f);
    expect(snappers(t)).toBe(1);
    expect(lastSnapper(t, t.roster.find((p) => p.pos === 'LS'))).toBe(true);
    expect(O.specialistsFromPool(f, lg[1])).toEqual([]);
    expect(snappers(lg[1])).toBe(0);
  });
});

describe('quick sim with a hole in the depth chart', () => {
  it('a team with no healthy defender listed still plays (Sim Game crashed, Dec 31)', () => {
    const bare = { ...teams[0], depth: { QB: teams[0].depth.QB } };
    for (let seed = 1; seed <= 20; seed++) expect(quickSim(bare, teams[1], seed).score).toHaveLength(2);
  });
});
