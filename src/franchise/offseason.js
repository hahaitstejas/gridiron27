import { applyExtension, applyTerms } from './negotiation.js';
import { tagSalary } from './honors.js';
import { generateClass } from './draftClass.js';
import { compPicks, noteFreeAgentMove } from './trades.js';
import { generatePool, posLevels } from './freeAgents.js';
// Franchise offseason (pure logic): progression and retirements, contracts, free agency, the draft and
// cut-downs. Steps run in order; f.offseason.step says where the user is:
//   summary -> progression -> resign -> freeagency -> draft -> cutdown -> (next season)
import { retireCareers } from './legacy.js';
import { poolForOffseason } from './freeAgents.js';
import { RNG } from '../core/rng.js';
import { generatePlayer } from '../data/generator.js';
import { OVERALL_WEIGHTS, ROSTER_COUNTS, overall, boardValue } from '../data/positions.js';
import { addPlayer, releasePlayer, lastSnapper } from '../data/rosterOps.js';
import { standings, rank } from './season.js';
import { setupScouting, addNews } from './extras.js';
import { SALARY_CAP, MIN_SALARY, marketValue, rookieSalary, payroll, fits, chargeRelease, deadSplit } from './contracts.js';
import { gameGrade } from './development.js';
import { managed } from './manager.js';

const capOf = (f) => f.cap ?? SALARY_CAP;
/** What a CPU team lets itself spend: the cap less a small deal for every roster spot still empty (else stars ate it all and rosters shrank to 40). */
const spendCap = (f, team, k, kept = team.roster.length) => capOf(f) * k - Math.max(0, ROSTER_LIMIT - kept) * MIN_SALARY * 1.5;

/** The league's mean overall. Whatever it has crept above the franchise's start comes off again at progression (tools/seasons.mjs). */
export const leagueMean = (teams) => { const a = teams.flatMap((t) => t.roster.map((p) => p.ovr ?? overall(p))); return a.reduce((x, y) => x + y, 0) / a.length; };

export const ROSTER_LIMIT = 53;
const PHYS = ['speed', 'acceleration', 'agility', 'strength'];
const clampR = (v) => Math.max(20, Math.min(99, Math.round(v)));
const rngOf = (f) => new RNG((f.seed += 7));

/** Hidden growth potential (0..1) and contract length, for players created before franchise mode. */
function ensureContract(p, rng) {
  if (p.pot === undefined) p.pot = Math.max(0, Math.min(1, rng.gauss(0.5, 0.22)));
  if (p.years === undefined) p.years = rng.int(1, 4);
}

/** Everyone ages a year: ratings grow or fade by age (and potential), some veterans retire. */
export function progressPlayers(f, teams) {
  const rng = rngOf(f);
  const report = [];
  const retired = [];
  const creep = f.creep = Math.max(0, Math.min(3, leagueMean(teams) - (f.mean0 ??= leagueMean(teams))));
  delete f.strength0; // the old top-22 baseline (older saves)
  teams.forEach((t, ti) => {
    for (const p of [...t.roster]) {
      ensureContract(p, rng);
      const before = overall(p);
      p.age = (p.age || 25) + 1;
      p.proYears = (p.proYears ?? Math.max(0, p.age - 23)) + 1; // accrued seasons (waivers, practice-squad eligibility)
      delete p.tradeRequest; p.morale = Math.round(((p.morale ?? 70) + 70) / 2);
      const age = p.age;
      // Skill growth by age; young players with high potential grow most. (About half of it now happens during the
      // season, two weeks at a time: development.js.)
      const skill = (age <= 23 ? rng.gauss(1.2 + p.pot * 1.5, 1.3) : age <= 26 ? rng.gauss(0.5 + p.pot * 0.8, 1.1) : age <= 29 ? rng.gauss(0.2, 1)
        : age <= 32 ? -rng.gauss(0.5, 1) : -rng.gauss(2.4, 1.4)) - (p.career ? 0 : Math.max(0, before - 85) * 0.22); // the best have the least left to learn
      // The career player grows through the points he earns (franchise/career.js), not by chance: only age fades him.
      const mine = p.career;
      const phys = mine && age <= 29 ? 0 : age <= 25 ? rng.gauss(0.5, 0.8) : age <= 28 ? rng.gauss(-0.3, 0.6) : age <= 31 ? -rng.gauss(1, 0.8) : -rng.gauss(2.6, 1.2);
      const keys = new Set([...Object.keys(OVERALL_WEIGHTS[p.pos] || {}), 'awareness']);
      if (!mine || age > 30) for (const k of keys) if (!PHYS.includes(k)) p.ratings[k] = clampR(p.ratings[k] + (mine ? Math.min(0, skill) : skill + rng.gauss(0, 0.8)));
      for (const k of PHYS) p.ratings[k] = clampR(p.ratings[k] + phys + rng.gauss(0, 0.6));
      // The creep comes off every rating that counts, legs included (whole points, rounded by chance so it averages out).
      if (!mine) for (const k of keys) p.ratings[k] = clampR(p.ratings[k] - Math.floor(creep + rng.next()));
      if (p.pos !== 'K' && p.pos !== 'P' && age >= 30) p.ratings.awareness = clampR(p.ratings.awareness + 1); // veterans still learn
      p.ovr = overall(p);
      p.years--;
      applyExtension(p); // an in-season extension starts now (negotiation.js)
      if (p.years <= 0) { delete p.bonusPer; delete p.noTrade; delete p.incentive; } // the old deal (bonus, extras) is over
      if (mine && p.years <= 0) p.years = contractYears(p); // the career player always re-ups
      // Retirement: likely past 33, sooner for fading veterans (the career player retires when you say so).
      const retire = !mine && age >= 32 && rng.chance(Math.min(0.9, 0.12 + (age - 32) * 0.18 + (p.ovr < 65 ? 0.2 : 0)));
      if (retire) {
        const replace = lastSnapper(t, p); // a team that had a long snapper gets a new one, a minimum deal
        releasePlayer(t, p.id); retired.push({ ...p, team: ti });
        if (replace) { const q = generatePlayer('LS', rng, -8, { age: 24 }); q.ovr = overall(q); q.salary = MIN_SALARY; q.years = 2; q.pot = 0.3; addPlayer(t, q); }
      }
      if (ti === f.userTeam) report.push({ id: p.id, name: `${p.first} ${p.last}`, pos: p.pos, age, before, after: retire ? null : p.ovr, retired: retire });
    }
  });
  // Practice squads and unsigned players age too (simpler: legs fade after 30, the old ones leave the league).
  const older = (p) => {
    p.age = (p.age || 25) + 1; p.proYears = (p.proYears ?? Math.max(0, p.age - 23)) + 1;
    if (p.age >= 31) { for (const k of PHYS) p.ratings[k] = clampR(p.ratings[k] - 2); p.ovr = overall(p); }
    return p.age < 33;
  };
  for (const t of teams) if (t.ps) t.ps = t.ps.filter(older);
  if (f.freeAgents) f.freeAgents = f.freeAgents.filter(older);
  f.offseason.report = report.sort((a, b) => (b.after ?? 0) - (b.before) - ((a.after ?? 0) - a.before));
  f.offseason.retired = retired.length;
  f.offseason.hof = retireCareers(f, retired); // Hall of Fame inductees (legacy.js)
  f.offseason.step = 'progression';
}

/** Players whose contracts ran out on a team. */
export function expiring(team) { return team.roster.filter((p) => p.years <= 0); }

/** Contract offer by age: younger players sign longer deals. */
export function contractYears(p) { return p.age <= 25 ? 4 : p.age <= 28 ? 3 : p.age <= 31 ? 2 : 1; }

/** What a player asks to re-sign or sign as a free agent ($M / season). */
export function askingSalary(p) { return marketValue(p); }

/** Payroll next season if these expiring players are re-signed at their asking price (the rest leave). */
export function projectedPayroll(team, keepIds, terms = null) {
  let pay = payroll(team);
  for (const p of expiring(team)) pay += (keepIds.has(p.id) ? (terms?.(p)?.salary ?? askingSalary(p)) : 0) - (p.salary || 0);
  return pay;
}

/** Re-sign at `deal` ({ salary, years }: the terms agreed in contract talks), else at his asking price. */
export function resign(team, id, deal = null) {
  const p = team.roster.find((q) => q.id === id);
  if (p) {
    p.years = deal?.years ?? contractYears(p); p.salary = deal?.salary ?? askingSalary(p);
    // A signing bonus (advanced deal room) is spread over the deal: its share is in the salary, what's left is dead money on a cut.
    if (deal?.bonus) p.bonusPer = Math.round(deal.bonus / p.years * 20) / 20; else delete p.bonusPer;
    applyTerms(p, deal); // no-trade clause / incentives from the deal room
  }
}

/** Close re-signing: CPU teams keep good players; everyone left without a contract becomes a free agent. */
export function finishResigning(f, teams) {
  const rng = rngOf(f);
  const pool = [...(f.offseason.pool || []), ...poolForOffseason(f)]; // this season's free agents are still out there
  teams.forEach((t, ti) => {
    // CPU teams keep their best expiring players while the money fits.
    let pay = payroll(t) - expiring(t).reduce((s, p) => s + (p.salary || 0), 0), kept = t.roster.length - expiring(t).length;
    // CPU teams franchise-tag a star they can't afford to lose.
    if (ti !== managed(f)) {
      const star = expiring(t).filter((p) => p.ovr >= 84 && p.age <= 30 && !p.career && p.tagged !== f.year - 1).sort((a, b) => b.ovr - a.ovr)[0];
      if (star && pay + tagSalary(teams, star) <= capOf(f) * 0.97 && rng.chance(0.7)) { star.salary = tagSalary(teams, star); star.years = 1; star.tagged = f.year; pay += star.salary; kept++; }
    }
    const list = f.online?.keep?.[ti] || [];
    for (const p of expiring(t).sort((a, b) => list.includes(b.id) - list.includes(a.id) || keepScore(f, t, b) - keepScore(f, t, a))) {
      const ask = askingSalary(p);
      const wanted = list.includes(p.id); // a friend's keep list (online leagues): first while the money lasts
      const keep = lastSnapper(t, p) || (wanted ? pay + ask <= capOf(f) * 0.99 : ti !== managed(f) && p.ovr >= 66 && (p.age < 33 || (p.ovr >= 82 && p.age < 36)) && pay + ask <= spendCap(f, t, 0.97, kept + 1) && rng.chance(0.75));
      if (keep) { p.years = contractYears(p); p.salary = ask; pay += ask; kept++; }
      else { releasePlayer(t, p.id); delete p.pinned; p.prevTeam = ti; pool.push(p); }
    }
  });
  // A few unsigned veterans fill out the market.
  for (const pos of Object.keys(ROSTER_COUNTS)) {
    for (let i = 0; i < Math.max(1, Math.round(ROSTER_COUNTS[pos] / 2)); i++) {
      const p = generatePlayer(pos, rng, rng.gauss(-6, 4));
      p.age = rng.int(26, 33); p.pot = 0.2; p.years = 0; p.salary = MIN_SALARY;
      pool.push(p);
    }
  }
  f.offseason.pool = pool.sort((a, b) => boardValue(b) - boardValue(a));
  f.offseason.fa = { hour: 0, feed: [] }; // the free-agency clock starts
  f.offseason.step = 'freeagency';
}

// ---------- Free agent frenzy (Dec 2026, the owner's list) ----------
// Free agency runs on a clock of FA_HOURS hours you advance (Y one hour, X six). Each hour CPU teams sign players
// they need (the best at a position first, so stars go early) and every unsigned player's price drops a little
// (down to FA_FLOOR of his ask by the last hour): wait for a bargain and someone else may sign him. `f.offseason.fa`
// = { hour, feed[] } (the newest signings, shown on the screen).
export const FA_HOURS = 48;
const FA_FLOOR = 0.7;
export const faClock = (f) => (f.offseason.fa ||= { hour: 0, feed: [] });
/** What a free agent asks right now (his asking salary, cheaper as the clock runs). */
export function faAsk(f, p) {
  const h = f.offseason?.fa?.hour || 0;
  return Math.round(askingSalary(p) * (1 - (1 - FA_FLOOR) * Math.min(1, h / FA_HOURS)) * 20) / 20;
}

/** Run the free-agency clock `hours` hours: CPU teams sign who they need; returns this stretch's signings. */
export function advanceFreeAgency(f, teams, hours = 1) {
  f.teamsRef = teams;
  const fa = faClock(f), rng = rngOf(f), out = [];
  for (let k = 0; k < hours && fa.hour < FA_HOURS; k++) {
    fa.hour++;
    const order = teams.map((t, ti) => ti).filter((ti) => ti !== managed(f)).sort(() => rng.next() - 0.5);
    for (const ti of order) {
      const t = teams[ti];
      const short = [...upgrades(t, f.offseason.pool).map((pos) => [pos, 9]), ...Object.entries(needs(t)).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])];
      if (!short.length || !rng.chance(0.06 + 0.04 * Math.min(4, short.length))) continue;
      const [pos] = short[rng.int(0, Math.min(2, short.length - 1))];
      const p = f.offseason.pool.find((q) => q.pos === pos && fits(t, faAsk(f, q), 0, spendCap(f, t, 0.98, t.roster.length + 1)));
      if (!p) continue;
      const ask = faAsk(f, p);
      if (signFreeAgent(f, t, p.id)) out.push({ hour: fa.hour, team: t.abbr, ti, pos: p.pos, name: `${p.first[0]}. ${p.last}`, ovr: p.ovr, salary: ask, years: p.years });
    }
  }
  fa.feed = [...out.reverse(), ...fa.feed].slice(0, 40);
  return out;
}

/** Cap room to hold back for this team's picks in the coming draft (each pick replaces at best a minimum deal). */
export function rookieReserve(f, ti) {
  const picks = f.picks?.[f.year + 1];
  if (!picks) return 0;
  let sum = 0;
  // shortcut: the order isn't known until the draft, so each pick is priced mid-round.
  for (const [round, owners] of Object.entries(picks)) for (const owner of Object.values(owners)) {
    if (owner === ti) sum += Math.max(0, rookieSalary((round - 1) * 32 + 16) - MIN_SALARY);
  }
  return Math.round(sum * 20) / 20;
}

/** Sign a free agent to a team at his asking price (`faAsk`: it drops as the clock runs); null if he isn't there or the team can't afford him. */
export function signFreeAgent(f, team, id) {
  const pool = f.offseason.pool;
  const i = pool.findIndex((p) => p.id === id);
  if (i < 0) return null;
  const ask = faAsk(f, pool[i]);
  if (!fits(team, ask, 0, capOf(f))) return null;
  const [p] = pool.splice(i, 1);
  p.years = Math.min(3, contractYears(p));
  p.salary = ask;
  addPlayer(team, p);
  if (f.teamsRef) noteFreeAgentMove(f, p.prevTeam, f.teamsRef.indexOf(team), p); // compensatory picks
  delete p.prevTeam;
  return p;
}

/** How short a team is at each position (target = the standard roster counts). */
export function needs(team) {
  const have = {};
  for (const p of team.roster) have[p.pos] = (have[p.pos] || 0) + 1;
  return Object.fromEntries(Object.entries(ROSTER_COUNTS).map(([pos, n]) => [pos, n - (have[pos] || 0)]));
}

/** Positions where the best man on the market is far better than anyone here: worth signing with no spot to fill. */
export function upgrades(team, pool) {
  return Object.keys(ROSTER_COUNTS).filter((pos) => !['K', 'P', 'LS'].includes(pos) &&
    pool.find((q) => q.pos === pos)?.ovr >= Math.max(0, ...team.roster.filter((p) => p.pos === pos).map((p) => p.ovr)) + 8);
}

/** CPU teams sign the best free agents at the positions they're short. */
export function cpuFreeAgency(f, teams) {
  f.teamsRef = teams;
  teams.forEach((t, ti) => {
    if (ti === managed(f)) return;
    for (const [pos, short] of Object.entries(needs(t))) {
      for (let k = 0; k < short; k++) {
        const p = f.offseason.pool.find((q) => q.pos === pos && fits(t, faAsk(f, q), 0, spendCap(f, t, 0.98, t.roster.length + 1)));
        if (p) signFreeAgent(f, t, p.id);
      }
    }
  });
}

/** Draft order: worst regular-season record first, champion last; 7 rounds. */
export function makeDraft(f, teams) {
  const rng = rngOf(f);
  const champ = f.history[f.history.length - 1]?.champion;
  const order = rank(standings(teams, f.schedule)).reverse().map((r) => r.team);
  const ordered = [...order.filter((t) => t !== champ), ...(champ !== undefined ? [champ] : [])];
  const picks = [];
  // Pick ownership (traded picks go to their new owner; trades.js), plus compensatory picks at the end of rounds 3-7.
  const year = f.year + 1;
  const own = (round, team) => f.picks?.[year]?.[round]?.[team] ?? team;
  const comp = compPicks(f);
  for (let round = 0; round < 7; round++) {
    ordered.forEach((team, i) => picks.push({ round: round + 1, pick: i + 1, team: own(round + 1, team), orig: team, player: null }));
    comp.filter((c) => c.round === round + 1).sort((a, b) => b.ovr - a.ovr).forEach((c, k) => picks.push({ round: round + 1, pick: ordered.length + k + 1, team: c.team, orig: c.team, comp: true, player: null }));
  }
  delete f.teamsRef;
  // The class you've been scouting all season (draftClass.js; imported from a CSV or generated), topped up if short.
  const cls = f.draftClass?.year === year ? [...f.draftClass.players] : generateClass(f.seed * 13 + f.year);
  if (cls.length < picks.length + 32) cls.push(...generateClass(f.seed * 19 + f.year, picks.length + 32 - cls.length));
  f.offseason.draft = { picks, at: 0, cls: cls.sort((a, b) => b.ovr - a.ovr) };
  setupScouting(f, rng);
  f.offseason.draft.scoutLeft += f.scoutPoints || 0; // unspent season points carry into the draft
  f.scoutPoints = 0;
  f.draftClass = null;
  f.offseason.step = 'draft';
}

/** Value of a prospect to a team: overall plus a bump at positions it needs. */
function draftValue(team, p) {
  const n = needs(team)[p.pos] || 0;
  const best = Math.max(50, ...team.roster.filter((q) => q.pos === p.pos).map((q) => q.ovr - Math.max(0, (q.age ?? 26) - 30) * 2));
  const gain = Math.max(-6, Math.min(6, (p.ovr + p.pot * 6 - best) * 0.3)) * (p.pos === 'QB' ? 2 : 1);
  return boardValue(p) + p.pot * 6 + Math.max(-4, Math.min(8, n * 4)) + gain;
}

/** Make the current pick (the human passes an id; CPU picks best value). Returns the pick or null. */
export function makePick(f, teams, id = null) {
  const d = f.offseason.draft;
  const pick = d.picks[d.at];
  if (!pick) return null;
  const team = teams[pick.team];
  let p = id !== null ? d.cls.find((q) => q.id === id) : null;
  if (!p) p = [...d.cls].sort((a, b) => draftValue(team, b) - draftValue(team, a))[0];
  // Pick grade (your picks): where his true value ranks among the prospects still on the board, against the pick spent.
  if (pick.team === f.userTeam) {
    const tv = (q) => (q.ovr ?? 0) + Math.max(0, (q.pot ?? q.ovr ?? 0) - (q.ovr ?? 0)) * 0.5 - Math.max(0, (q.age ?? 22) - 22) * 0.6;
    const ahead = d.cls.filter((q) => q !== p && tv(q) > tv(p)).length; // better prospects (true value) left on the board
    const g = ahead === 0 ? ['A', 'GREAT PICK'] : ahead <= 3 ? ['B+', 'GOOD PICK'] : ahead <= 10 ? ['B', 'SOLID PICK'] : ahead <= 25 ? ['C', 'REACH'] : ['D', 'BIG REACH'];
    const trueRank = ahead + 1;
    d.lastGrade = { at: d.at, name: `${p.first} ${p.last}`, pos: p.pos, letter: g[0], word: g[1], trueRank, pick: d.at + 1 };
  }
  d.cls.splice(d.cls.indexOf(p), 1);
  p.salary = rookieSalary(d.at + 1);
  p.rookieYear = f.year + 1; // the draft happens before next season
  delete p.scoutErr; delete p.scouted;
  addPlayer(team, p);
  pick.player = { id: p.id, name: `${p.first} ${p.last}`, pos: p.pos, ovr: p.ovr };
  if (d.at === 0) addNews(f, `${team.city} ${team.name} take ${p.pos} ${p.first} ${p.last} first overall`, 'draft');
  else if (pick.team === f.userTeam && pick.round <= 2) addNews(f, `${team.abbr} draft ${p.pos} ${p.first} ${p.last} in round ${pick.round} (#${d.at + 1})`, 'draft');
  d.at++;
  return pick;
}

/** CPU picks until it's the human's turn (or the draft ends). */
export function simToUserPick(f, teams) {
  const d = f.offseason.draft;
  while (d.at < d.picks.length && d.picks[d.at].team !== managed(f)) makePick(f, teams);
  return d.at >= d.picks.length;
}

/** Undrafted rookies join the free-agent pool; on to cut-downs. */
export function finishDraft(f, teams) {
  while (f.offseason.draft.at < f.offseason.draft.picks.length) makePick(f, teams);
  for (const p of f.offseason.draft.cls.slice(0, 30)) { p.salary = MIN_SALARY; p.years = 2; f.offseason.pool.push(p); }
  // Undrafted free agents: 300 more rookies join the pool every year (practice-squad and camp bodies).
  for (const p of generatePool(300, f.seed * 7 + f.year, { udfa: true, levels: posLevels(teams) })) { p.salary = MIN_SALARY; p.years = 2; f.offseason.pool.push(p); }
  f.offseason.step = 'cutdown';
}

/**
 * How much a team wants to keep a man at cut-down: his rating, then age and upside, his spot on the depth chart, how he
 * played last season, the years left on his deal, and what cutting him really frees under the cap (dead money, overpay).
 */
export function keepScore(f, team, p) {
  const age = p.age ?? 25;
  const spot = Math.min(9, ...Object.values(team.depth || {}).map((l) => l.indexOf(p.id)).filter((i) => i >= 0));
  let v = p.ovr + (spot === 0 ? 8 : spot === 1 ? 3 : 0);
  v += age <= 25 ? (p.pot ?? 0.5) * 6 : -Math.max(0, age - 29) * 1.5;
  v += Math.min(3, Math.max(0, (p.years ?? 1) - 1)) * 0.5;
  const s = f?.stats?.[p.id];
  if (s?.gp >= 4) v += (Math.min(1.2, gameGrade(p, Object.fromEntries(Object.entries(s).map(([k, x]) => [k, x / s.gp])))) - 0.45) * 6;
  const dead = f ? deadSplit(f, p).now : 0;
  v += Math.min(6, dead) - Math.min(6, Math.max(0, (p.salary || 0) - marketValue(p)) * 0.6);
  if (spot > 0) v -= Math.min(4, Math.max(0, (p.salary || 0) - dead) * 0.3); // a dear backup is money better spent
  return v;
}

/** Trim to 53 keeping position minimums (least worth keeping first), then (with a cap) release until under it. */
export function cutDown(team, limit = ROSTER_LIMIT, cap = Infinity, f = null) {
  const cut = [];
  const worst = (list) => list.map((p) => [keepScore(f, team, p), p]).sort((a, b) => a[0] - b[0])[0]?.[1];
  while (team.roster.length > limit) {
    const have = {};
    for (const p of team.roster) have[p.pos] = (have[p.pos] || 0) + 1;
    const min = (pos) => Math.max(1, ROSTER_COUNTS[pos] - 1);
    const p = worst(team.roster.filter((p) => have[p.pos] > min(p.pos) && !p.career)) || worst(team.roster.filter((q) => !q.career && !lastSnapper(team, q)));
    releasePlayer(team, p.id);
    cut.push(p);
  }
  while (payroll(team) > cap) {
    const have = {};
    for (const p of team.roster) have[p.pos] = (have[p.pos] || 0) + 1;
    // Least worth keeping per dollar it frees.
    const freed = (p) => p.salary - (f ? deadSplit(f, p).now : 0);
    const pricey = team.roster.filter((p) => p.salary > MIN_SALARY * 2 && freed(p) > 0 && have[p.pos] > 1 && !p.career)
      .map((p) => [(keepScore(f, team, p) - 50) / freed(p), p]).sort((a, b) => a[0] - b[0]);
    if (!pricey.length) break;
    releasePlayer(team, pricey[0][1].id);
    cut.push(pricey[0][1]);
  }
  return cut;
}

/** Offseason cut-down with dead money: each cut leaves its bonus share on the cap, so keep cutting until under it. */
export function cutDownCharged(f, team, cap) {
  const all = [];
  for (let i = 0; i < 12; i++) {
    const cut = cutDown(team, ROSTER_LIMIT, cap, f);
    for (const p of cut) chargeRelease(f, team, p);
    all.push(...cut);
    if (!cut.length || payroll(team) <= cap) break;
  }
  return all;
}

export function cpuCutDowns(f, teams) {
  teams.forEach((t, ti) => {
    if (ti === managed(f)) return;
    // Minimum deals that fill the roster can push back over the cap: cut that much deeper and fill again.
    const cuts = [];
    for (let i = 0, cap = capOf(f); i < 4; i++) {
      cuts.push(...cutDownCharged(f, t, cap));
      fillRoster(f, t, ROSTER_LIMIT);
      if (payroll(t) <= capOf(f)) break;
      cap -= payroll(t) - capOf(f);
    }
    specialistsFromPool(f, t);
    f.offseason?.pool?.push(...cuts.filter((p) => !t.roster.includes(p))); // other teams (and next season) can have them
  });
}

/** After cut-downs a CPU team without a kicker or punter signs the best one left in the pool (a minimum deal if need be). */
export function specialistsFromPool(f, team) {
  const added = [];
  const pool = f.offseason?.pool || [];
  for (const pos of ['K', 'P']) {
    if (team.roster.some((p) => p.pos === pos)) continue;
    let p = pool.filter((q) => q.pos === pos).sort((a, b) => b.ovr - a.ovr)[0];
    if (!p) { p = generatePlayer(pos, new RNG(f.seed + team.roster.length), -8, { age: 28 }); p.ovr = overall(p); pool.push(p); }
    pool.splice(pool.indexOf(p), 1);
    p.salary = Math.min(askingSalary(p), MIN_SALARY * 2);
    p.years = 1;
    addPlayer(team, p);
    team.depth[pos] = [p.id, ...(team.depth[pos] || []).filter((id) => id !== p.id)];
    added.push(p);
    cutDown(team, ROSTER_LIMIT, capOf(f), f); // back under 53 and the cap (a lone specialist is never the one cut)
  }
  return added;
}

/** Sign affordable free agents (neediest positions first) until the roster has `size` players. */
export function fillRoster(f, team, size) {
  const pool = f.offseason?.pool || [];
  while (team.roster.length < size) {
    const need = needs(team);
    const p = pool.filter((q) => fits(team, askingSalary(q), 0, capOf(f))).sort((a, b) => (need[b.pos] || 0) - (need[a.pos] || 0) || b.ovr - a.ovr)[0];
    if (p && signFreeAgent(f, team, p.id)) continue;
    // Nobody fits: a leftover on the minimum (teams always find a body).
    const q = pool.filter((x) => askingSalary(x) < MIN_SALARY * 6).sort((a, b) => (need[b.pos] || 0) - (need[a.pos] || 0) || b.ovr - a.ovr)[0];
    if (!q) break;
    pool.splice(pool.indexOf(q), 1); q.salary = MIN_SALARY; q.years = 1; addPlayer(team, q);
  }
}
