// Online franchise with friends (UPDATE 7.0): one shared league, several human-run teams. Pure logic (no network, no DOM):
// the league is an ordinary franchise (`f`) with `userTeam = -1` and `f.online = { humans: [team indexes] }`. Games
// between two human teams ("friend games") are played online and their results posted; every other game is quick-simmed
// when the owner advances the week. Human teams keep the depth charts their players set (`applyMoves`); everything else
// their front office moves (`office`: sign, release, extend, a keep list) and their draft picks (`runDraft`); the rest of the offseason runs like a CPU team. The network side is ui/onlineLeague.js.
import { createFranchise, currentGames, recordGame, simGame, advance, startNextSeason } from './franchise.js';
import { progressPlayers, finishResigning, cpuFreeAgency, makeDraft, makePick, finishDraft, cpuCutDowns } from './offseason.js';
import { placeInDepth } from '../data/depthChart.js';
import { releasePlayer, lastSnapper } from '../data/rosterOps.js';
import { signInSeason, addFreeAgent } from './freeAgents.js';
import { chargeRelease, useMoney } from './contracts.js';
import { canExtend, offerExtension, openingDemand } from './negotiation.js';
import { standings } from './season.js';

export const ONLINE_LEAGUE_VERSION = 1;

/** A new shared league from the current teams. `humans` = the team indexes people run (the owner's first). */
export function createOnlineLeague(teams, { name = 'Online League', humans = [], seed = 1, quarterMinutes = 5, difficulty = 'pro', year = 2027 } = {}) {
  const f = createFranchise(teams, { userTeam: -1, name, seed, quarterMinutes, difficulty, year });
  f.online = { version: ONLINE_LEAGUE_VERSION, humans: [...new Set(humans)] };
  delete f.needsCut; // nobody's personal cut-down screen: every roster was trimmed like a CPU team's
  return f;
}

export const isOnlineLeague = (f) => !!f?.online;
export const humanTeams = (f) => f?.online?.humans || [];
export const isHuman = (f, ti) => humanTeams(f).includes(ti);

/** A stable name for a game of the current week / round (results are posted under it). */
export function gameKey(f, g) {
  const when = f.phase === 'playoffs' ? `p${f.playoffs.rounds.length}` : `w${f.week}`;
  return `${f.year}-${when}-${g.home}-${g.away}`;
}

/** This week's games between two human teams. */
export const friendGames = (f) => currentGames(f).filter((g) => isHuman(f, g.home) && isHuman(f, g.away));

/** Where the week stands: { games, friend: [{ g, key, done }], waiting: friend games still to play, label }. */
export function weekStatus(f, results = {}) {
  const games = currentGames(f);
  const friend = friendGames(f).map((g) => ({ g, key: gameKey(f, g), done: !!g.score || !!results[gameKey(f, g)] }));
  return { games, friend, waiting: friend.filter((x) => !x.done), label: weekLabel(f) };
}

export function weekLabel(f) {
  if (f.phase === 'regular') return `${f.year} · Week ${f.week + 1} of ${f.weeks}`;
  if (f.phase === 'playoffs') return `${f.year} · Playoffs, round ${f.playoffs.rounds.length}`;
  if (f.phase === 'offseason') return `${f.year} · ${inDraft(f) ? 'Draft' : 'Offseason'}`;
  return `${f.year} · Season over`;
}

/** Which week a front-office list belongs to: last week's never runs again. */
export const weekStamp = (f) => `${f.year}-${f.phase}-${f.week}`;
export const MAX_OFFICE = 12;

/** One take-it-or-leave-it offer: 5% over his ask (there is no back and forth in an online league). */
export const extendTerms = (p) => { const o = openingDemand(p); return { ...o, salary: Math.round(o.salary * 21) / 20 }; };

/**
 * One front-office move on a team: { do: 'sign', id, drop } | { do: 'release', id } | { do: 'extend', id }. Checked by the same rules as a franchise
 * you run alone (cap, roster size, the player still there), so a stale or made-up move just fails. Returns { ok, reason }.
 */
export function officeMove(f, teams, ti, a) {
  useMoney(f);
  const t = teams[ti], p = t.roster.find((q) => q.id === a.id);
  if (f.phase === 'offseason') return { ok: false, reason: 'Wait for the season.' };
  if (a.do === 'sign') { const r = signInSeason(f, t, a.id, a.drop ?? null); return r.ok ? r : { ok: false, reason: r.reason === 'roster-full' ? 'Your roster is full: pick someone to release.' : r.reason }; }
  if (!p) return { ok: false, reason: 'He is not on your team.' };
  if (a.do === 'release') {
    if (t.roster.length <= 46) return { ok: false, reason: 'You need at least 46 players.' };
    if (lastSnapper(t, p)) return { ok: false, reason: 'He is your only long snapper.' };
    chargeRelease(f, t, p); releasePlayer(t, p.id); addFreeAgent(f, p);
    return { ok: true, player: p };
  }
  if (a.do === 'extend') {
    if (!canExtend(f, p)) return { ok: false, reason: 'Only players in the last year of a deal can be extended.' };
    return offerExtension(f, teams, t, p, extendTerms(p)).result === 'accept' ? { ok: true, player: p } : { ok: false, reason: `${p.last} wants to test the market.` };
  }
  return { ok: false, reason: 'Unknown move.' };
}

/** Everybody's front office for this week, the worst record first (so he gets first pick of the free agents). */
function applyOffice(f, teams, moves) {
  const row = standings(teams, f.schedule);
  const pct = (ti) => { const r = row[ti]; return (r.w || 0) / Math.max(1, (r.w || 0) + (r.l || 0) + (r.t || 0)); };
  const mine = Object.entries(moves).map(([ti, m]) => [+ti, m?.office]).filter(([ti, o]) => o && teams[ti] && isHuman(f, ti)).sort((a, b) => pct(a[0]) - pct(b[0]) || a[0] - b[0]);
  for (const [ti, o] of mine) {
    if (Array.isArray(o.keep) && o.year === f.year) (f.online.keep ||= {})[ti] = o.keep.slice(0, 60);
    if (o.stamp !== weekStamp(f) || !Array.isArray(o.list)) continue;
    for (const a of o.list.slice(0, MAX_OFFICE)) officeMove(f, teams, ti, a);
  }
}

/**
 * Members' moves on their own teams, applied before games are played or simmed: { [team]: { depth: { slot: [ids] } } }.
 * Unknown ids (released, traded) are dropped; a slot that ends up empty keeps the team's own order.
 */
export function applyMoves(f, teams, moves = {}) {
  applyOffice(f, teams, moves);
  for (const [ti, m] of Object.entries(moves)) {
    const t = teams[+ti];
    if (!t || !isHuman(f, +ti) || !m?.depth) continue;
    const ids = new Set(t.roster.map((p) => p.id));
    for (const [slot, list] of Object.entries(m.depth)) {
      const keep = (list || []).filter((id) => ids.has(id));
      if (!keep.length || !t.depth[slot]) continue;
      t.depth[slot] = [...keep, ...t.depth[slot].filter((id) => !keep.includes(id))];
    }
  }
  return teams;
}

const okScore = (s) => Array.isArray(s) && s.length === 2 && s.every((v) => Number.isInteger(v) && v >= 0 && v < 200);

/**
 * The owner moves the league on: posted results go in, every other game is simmed (friend games too only with
 * `simFriendGames`), then the week / round advances. An offseason runs by itself up to the draft, which waits for the
 * friends' picks (`runDraft`); `autoDraft` makes the rest for them. Returns { ok, waiting, played, simmed, onClock }.
 */
export function advanceOnline(f, teams, results = {}, { simFriendGames = false, moves = {}, skips = [], autoDraft = false } = {}) {
  useMoney(f);
  applyMoves(f, teams, moves);
  if (inDraft(f)) {
    const onClock = runDraft(f, teams, moves, skips, autoDraft);
    if (!onClock) endOffseason(f, teams);
    return { ok: !onClock, waiting: [], played: 0, simmed: 0, onClock };
  }
  const waiting = [];
  let played = 0, simmed = 0;
  for (const g of currentGames(f)) {
    if (g.score) continue;
    const r = isHuman(f, g.home) && isHuman(f, g.away) ? results[gameKey(f, g)] : null; // only friend games are played: a result posted for any other game is ignored
    if (okScore(r?.score)) { recordGame(f, teams, g, r.score, r.lines || {}, r.injuries || []); played++; continue; }
    if (isHuman(f, g.home) && isHuman(f, g.away) && !simFriendGames) { waiting.push(g); continue; }
    simGame(f, teams, g); simmed++;
  }
  if (waiting.length) return { ok: false, waiting, played, simmed };
  advance(f, teams);
  if (f.phase === 'offseason') startOffseason(f, teams);
  return { ok: true, waiting, played, simmed };
}

export const inDraft = (f) => f?.phase === 'offseason' && f.offseason?.step === 'draft';

/** Progression, contracts and free agency as the CPU does them, then the draft order and class. Friends draft next. */
function startOffseason(f, teams) {
  progressPlayers(f, teams);
  finishResigning(f, teams);
  cpuFreeAgency(f, teams);
  makeDraft(f, teams);
  f.online.drafters = [...humanTeams(f)]; // someone who joins mid-draft must not rewind the picks already made
  if (!f.online.drafters.length) endOffseason(f, teams);
}

/**
 * Make every pick that can be made: CPU teams by themselves, friends' teams from their moves ({ [team]: { draft: { year, picks:
 * { [pick index]: prospect id } } } }). `skips` = pick indexes the owner gave to the CPU. Returns the pick a friend is on the
 * clock for, or null when the draft is over. Every computer gets the same board from the same file and moves.
 */
export function runDraft(f, teams, moves = {}, skips = [], auto = false) {
  useMoney(f);
  const d = f.offseason.draft;
  while (d.at < d.picks.length) {
    const pick = d.picks[d.at];
    const mine = moves[pick.team]?.draft;
    const id = mine?.year === f.year && !skips.includes(d.at) ? mine.picks?.[d.at] : null;
    const theirs = isHuman(f, pick.team) && f.online.drafters?.includes(pick.team);
    if (theirs && !auto && !skips.includes(d.at) && !d.cls.some((p) => p.id === id)) return pick;
    makePick(f, teams, theirs ? id ?? null : null);
  }
  return null;
}

/** Cut-downs for everyone and on to the next season. */
function endOffseason(f, teams) {
  delete f.online.keep; // used up
  delete f.online.drafters;
  finishDraft(f, teams);
  cpuCutDowns(f, teams);
  startNextSeason(f, teams);
}

/** The online game's result in the shape `advanceOnline` takes (from a finished Match, via franchise matchToResult). */
export function resultFrom(r, injuries = []) {
  return { score: r.score, lines: r.lines, injuries: injuries.map(({ rid, type, name, weeks, part, severe }) => ({ rid, type, name, weeks, part, severe })) };
}

/** A member's depth chart as a move (only their own team's slots, ids only). */
export function depthMove(team) {
  return { depth: Object.fromEntries(Object.entries(team.depth || {}).map(([k, v]) => [k, [...v]])) };
}

export { placeInDepth };
