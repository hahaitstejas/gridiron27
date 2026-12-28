import { assignCaptains, hasCaptain } from './captains.js';
import { applyCoachTendencies } from './extraCSV.js';
// League save format (pure logic): the whole league — teams, colors, logos, rosters, depth charts —
// as plain JSON, plus which team the player uses. Browser storage lives in storage.js.
import { setNextPlayerId } from './generator.js';
import { useMoney } from '../franchise/contracts.js';
import { numberAllowed, NUMBER_RULES, overall } from './positions.js';
import { buildDepthChart } from './depthChart.js';
import { setLeagueInfo, leagueInfoJSON } from './leagueInfo.js';
import { altLogoJSON } from './altLogos.js';

export const SAVE_VERSION = 1;

/** Plain-JSON snapshot of the league. Logo images travel as data URLs (logo.dataUrl). */
export function serializeLeague(teams, { name = 'My League', playAs = null, franchise = null, book = undefined } = {}) {
  return {
    version: SAVE_VERSION,
    name,
    franchise: franchise ? JSON.parse(JSON.stringify(franchise)) : null, // franchise mode state (src/franchise)
    savedAt: new Date().toISOString(),
    playAs,
    info: leagueInfoJSON(), // league name, conference names, league logo
    book, // the league file's free agents / schedule (leagueBook.js bookJSON()), when the caller passes them
    teams: teams.map((t) => {
      const { _img, ...logo } = t.logo || {};
      return {
        id: t.id, city: t.city, name: t.name, abbr: t.abbr, conference: t.conference, division: t.division,
        colors: { ...t.colors }, uniform: t.uniform ? { ...t.uniform } : undefined, logo,
        helmetLogo: altLogoJSON(t.helmetLogo), fieldLogo: altLogoJSON(t.fieldLogo), // alternate logos (images only)
        roster: t.roster.map((p) => { const { _tmp, ...q } = p; return { ...q, ratings: { ...p.ratings } }; }),
        ps: (t.ps || []).map((p) => ({ ...p, ratings: { ...p.ratings } })), // practice squad
        uniforms: t.uniforms ? JSON.parse(JSON.stringify(t.uniforms)) : undefined,
        coaches: t.coaches ? JSON.parse(JSON.stringify(t.coaches)) : undefined,
        stadium: t.stadium ? { ...t.stadium } : undefined,
        retired: t.retired ? [...t.retired] : undefined,
        irReturns: t.irReturns || 0,
        deadCap: t.deadCap || 0, deadNext: t.deadNext || 0, // franchise dead money ($M)
        depth: Object.fromEntries(Object.entries(t.depth || {}).map(([k, v]) => [k, [...v]])),
      };
    }),
  };
}

/**
 * Rebuild teams from a snapshot. Bad or missing pieces are repaired (missing depth slots are rebuilt,
 * unknown ids dropped, overall recomputed) so an edited or older file still loads.
 */
export function deserializeLeague(data) {
  if (!data || !Array.isArray(data.teams) || !data.teams.length) throw new Error('Not a Gridiron 27 league file');
  let maxId = 0;
  const teams = data.teams.map((t, i) => {
    const roster = (t.roster || []).map((p) => {
      const q = { ...p, ratings: { ...p.ratings } };
      q.ovr = overall(q);
      maxId = Math.max(maxId, q.id || 0);
      return q;
    });
    const ids = new Set(roster.map((p) => p.id));
    const auto = buildDepthChart(roster);
    const depth = {};
    for (const slot of Object.keys(auto)) {
      const saved = (t.depth?.[slot] || []).filter((id) => ids.has(id));
      depth[slot] = saved.length ? saved : auto[slot];
    }
    // An elevated man is on both lists: he must stay one object, or going back after the game misses the squad's copy.
    const ps = (t.ps || []).map((p) => { const up = roster.find((r) => r.id === p.id); if (up) return up; delete p.elevated; const q = { ...p, ratings: { ...p.ratings } }; q.ovr = overall(q); maxId = Math.max(maxId, q.id || 0); return q; });
    return { ...t, id: t.id ?? i, colors: { ...t.colors }, logo: { ...t.logo }, helmetLogo: altLogoJSON(t.helmetLogo), fieldLogo: altLogoJSON(t.fieldLogo), roster, depth, ps };
  });
  for (const t of teams) if (t.coaches) applyCoachTendencies(t);
  for (const t of teams) if (!hasCaptain(t)) assignCaptains(t); // older saves: the default captains
  for (const p of data.book?.freeAgents || []) maxId = Math.max(maxId, p.id || 0); // their ids must stay unique too
  // The franchise holds players too (free agents, draft classes): new ids must clear them all, or a reload hands the same id out twice.
  const held = [];
  const find = (o) => { if (!o || typeof o !== 'object') return; if (o.ratings && o.id) held.push(o); for (const v of Object.values(o)) find(v); };
  find(data.franchise);
  for (const p of held) { maxId = Math.max(maxId, p.id); p.ovr = overall(p); } // free agents and prospects rate like rostered men
  // Saves made before that fix can already share ids: the later man gets a new one. New ids count up from the file's own highest,
  // so everyone who loads an online league names him the same. A copy of the same man (a draft pick's record) keeps his id.
  const taken = new Map();
  for (const t of [...teams, { roster: held, ps: [] }]) for (const p of [...t.roster, ...t.ps]) {
    const who = `${p.first} ${p.last}`, was = p.id;
    if (taken.has(was) && taken.get(was) !== who) {
      p.id = ++maxId;
      for (const ids of Object.values(t.depth || {})) ids.forEach((x, k) => { if (x === was) ids[k] = p.id; });
    }
    taken.set(p.id, who);
  }
  setNextPlayerId(maxId + 1);
  setLeagueInfo(data.info || null);
  if (data.franchise) useMoney(data.franchise);
  return { teams, playAs: data.playAs ?? null, name: data.name || 'My League', franchise: data.franchise || null, book: data.book || null };
}

/** Next free jersey number on a team (keeps `prefer` if it's free). */
export function freeNumber(team, prefer, pos = null) {
  // Taken numbers, the team's retired numbers and (with a position) the NFL's position number rules.
  const used = new Set([...team.roster.map((p) => p.number), ...(team.retired || []).map((r) => (typeof r === 'object' ? +r.number : +r))]);
  const ok = (n) => !used.has(n) && (!pos || numberAllowed(pos, n));
  if (prefer !== undefined && prefer >= 0 && prefer <= 99 && ok(prefer)) return prefer;
  for (const [a, b] of pos ? (NUMBER_RULES[pos] || [[1, 99]]) : [[1, 99]]) for (let n = Math.max(a, 1); n <= b; n++) if (ok(n)) return n;
  for (let n = 1; n <= 99; n++) if (!used.has(n)) return n;
  return 0;
}
