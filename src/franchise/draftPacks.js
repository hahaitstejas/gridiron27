// Shared draft classes (Dec 2026, the user's request): a draft class as a plain JSON pack that can go to Community Files,
// sit in "My Draft Classes" and be used for a franchise's coming draft (or the first draft of a new franchise).
// Pure logic: no DOM, no Math.random().
import { RNG } from '../core/rng.js';
import { takePlayerId } from '../data/generator.js';
import { ROSTER_COUNTS, RATING_KEYS, overall } from '../data/positions.js';
import { CLASS_SIZE, generateClass, withScouting } from './draftClass.js';

export const MAX_PROSPECTS = 400;
// What a prospect keeps in a file: who he is and how good. Scouting, contracts and ids belong to a franchise.
const KEEP = ['first', 'last', 'pos', 'age', 'height', 'weight', 'college', 'number', 'skin', 'look', 'pot', 'ovrAdj', 'face', 'photo'];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Players (a franchise class, a CSV import...) → a draft class pack. */
export function draftPack(players, name = 'Draft class') {
  return {
    pack: 'draft', version: 1, name: String(name).slice(0, 60),
    players: players.slice(0, MAX_PROSPECTS).map((p) => {
      const o = { ratings: {} };
      for (const k of KEEP) if (p[k] !== undefined && p[k] !== null) o[k] = JSON.parse(JSON.stringify(p[k]));
      for (const k of RATING_KEYS) o.ratings[k] = Math.round(p.ratings?.[k] ?? 50);
      return o;
    }),
  };
}

/** Why a pack can't be used (a string), or null when it's fine. */
export function badDraftPack(p) {
  if (!p || p.pack !== 'draft' || !Array.isArray(p.players)) return "it isn't a draft class file";
  if (!p.players.length) return 'it has no prospects';
  if (p.players.length > MAX_PROSPECTS) return `it has more than ${MAX_PROSPECTS} prospects`;
  const bad = p.players.findIndex((q) => !q || !ROSTER_COUNTS[q.pos] || !(q.first || q.last) || typeof q.ratings !== 'object');
  if (bad >= 0) return `prospect ${bad + 1} is missing a name, a position or ratings`;
  return null;
}

/** Fresh players (new ids, rookie contracts, sane ratings) from a pack, best first. */
export function prospectsFrom(pack, seed = 1) {
  const rng = new RNG(seed);
  return pack.players.map((q) => {
    const p = JSON.parse(JSON.stringify(q));
    p.id = takePlayerId();
    p.first = String(p.first || '').slice(0, 24); p.last = String(p.last || '').slice(0, 24);
    for (const k of RATING_KEYS) p.ratings[k] = clamp(Math.round(Number(p.ratings[k]) || 50), 20, 99);
    p.age = Number.isFinite(p.age) && p.age >= 20 && p.age < 30 ? Math.round(p.age) : rng.int(21, 23);
    p.pot = Number.isFinite(p.pot) ? clamp(p.pot, 0, 1) : clamp(rng.gauss(0.62, 0.2), 0, 1);
    p.height = Number.isFinite(p.height) ? p.height : undefined;
    p.years = 4; p.rookie = true; p.proYears = 0;
    if (p.skin === undefined) p.skin = rng.int(0, 5);
    p.ovr = overall(p);
    return p;
  });
}

/**
 * Use a pack as the franchise's coming draft class (f.year + 1), like a CSV import: scouting starts over, a short class is
 * topped up with generated (late-round) prospects so all seven rounds have players.
 */
export function useDraftPack(f, pack) {
  const why = badDraftPack(pack);
  if (why) throw new Error(`Can't use that draft class: ${why}.`);
  const players = prospectsFrom(pack, f.seed * 7 + f.year);
  const fill = players.length < CLASS_SIZE ? generateClass(f.seed * 23 + f.year, CLASS_SIZE - players.length).map((p) => { p.ovr = Math.min(p.ovr, 68); return p; }) : [];
  for (const p of [...players, ...fill]) { delete p.scoutErr; delete p.scouted; }
  f.draftClass = { year: f.year + 1, players: withScouting([...players, ...fill], new RNG(f.seed * 11 + f.year)), imported: true, name: pack.name || 'Shared class' };
  return f.draftClass;
}

/** One line about a pack for lists: "212 prospects · 4 QB · top: J. Smith (QB 78)". */
export function packSummary(pack) {
  const ps = pack.players || [];
  const qbs = ps.filter((p) => p.pos === 'QB').length;
  const top = ps.map((p) => ({ p, o: overall({ ...p, ratings: p.ratings || {} }) })).sort((a, b) => b.o - a.o)[0];
  return `${ps.length} prospects · ${qbs} QB${top ? ` · top: ${(top.p.first || '')[0] || ''}. ${top.p.last || ''} (${top.p.pos} ${top.o})` : ''}`;
}
