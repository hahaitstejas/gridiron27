// What the play-call screen lists, tab by tab (no DOM). A row = { name, plays } plus, where it fits, `head` (the heading it
// sits under), `sub` (a small second line) and `man` (a roster player).
import { listOffPlays, listDefPlays, getOffFormation, getDefFormation } from '../data/playbook.js';
import { personnelOf } from '../game/session.js';
import { PlaySim } from '../sim/play.js';
import { GOAL_X } from '../core/constants.js';

/** Buckets plays by `key(play)` in the order the keys first show up; a null key leaves the play out. */
function bucket(plays, key) {
  const by = new Map();
  for (const p of plays) { const k = key(p); if (k == null) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  return by;
}
/** Big rows hold the same call from many formations: one of each name first, then the second of each, ... */
function mixed(plays) {
  const seen = new Map(), rounds = [];
  for (const p of plays) { const k = seen.get(p.name) || 0; seen.set(p.name, k + 1); (rounds[k] ||= []).push(p); }
  return rounds.flat();
}
const rowsIn = (by, order) => order.filter((k) => by.has(k)).map((name) => ({ name, plays: mixed(by.get(name)) }));
const stock = (p) => !p.custom;
const normal = (p) => !p.trick && !p.custom && !p.hail; // trick plays only show under their formation

/** Every formation under its family; the family's name isn't repeated on the row. */
function byFormation(plays, get) {
  const fams = bucket(plays, (p) => get(p.formation).family);
  return [...fams].flatMap(([head, ps]) => [...bucket(ps, (p) => p.formation)].map(([id, fp]) => {
    const name = get(id).name;
    return { head, title: name, name: name.startsWith(head + ' ') ? name.slice(head.length + 1) : name, plays: fp };
  }).sort((a, b) => a.name.localeCompare(b.name)));
}

const INSIDE = new Set(['Inside Zone', 'Power', 'Dive', 'Counter', 'Iso', 'Draw', 'Sneak', 'Trap', 'Duo']);
const OUTSIDE = new Set(['Outside Zone', 'Toss', 'Sweep', 'Jet sweep']);
const OPTION = new Set(['Read option', 'Option', 'RPO', 'Screen']); // a run called "Screen" is a run with a screen to throw
function offenseType(p) {
  if (p.type === 'run') {
    if (p.rpo || ['read', 'speed_option'].includes(p.run?.style) || OPTION.has(p.concept)) return 'Options & RPO';
    return !INSIDE.has(p.concept) && (OUTSIDE.has(p.concept) || ['pitch', 'jet'].includes(p.run?.style)) ? 'Outside Runs' : 'Inside Runs';
  }
  if (p.screen || p.concept === 'Screen') return 'Screens';
  if (p.pa || p.boot) return 'Play Action';
  return (p.dropback ?? 5) <= 3 ? 'Quick Pass' : 'Dropback';
}
const TYPES = ['Quick Pass', 'Dropback', 'Play Action', 'Screens', 'Inside Runs', 'Outside Runs', 'Options & RPO'];

/** The passing or running idea, under Passes / Runs; what the names don't tell goes last in its half. */
function conceptRows(plays) {
  const half = (type, head, rename, last) => [...bucket(plays.filter((p) => p.type === type), rename)]
    .map(([name, ps]) => ({ head, name, plays: mixed(ps) })).sort((a, b) => (a.name === last) - (b.name === last) || a.name.localeCompare(b.name));
  const isRun = (c) => INSIDE.has(c) || OUTSIDE.has(c);
  return [
    ...half('pass', 'Passes', (p) => (p.concept === 'Pass' ? 'Other Passes' : /^option/i.test(p.concept) ? 'Option Routes'
      : isRun(p.concept) || p.concept === 'Read option' ? 'Run Fakes' : p.concept), 'Other Passes'),
    ...half('run', 'Runs', (p) => (isRun(p.concept) || ['Read option', 'Option'].includes(p.concept) ? p.concept
      : p.rpo || p.concept === 'RPO' ? 'RPO' : 'Other Runs'), 'Other Runs'),
  ];
}

const personnelRows = (plays) => [...bucket(plays, (p) => personnelOf(p).code)]
  .map(([name, ps]) => ({ name, title: `${name} personnel`, sub: personnelOf(ps[0]).text.split(' · ').slice(1).join(' '), plays: mixed(ps) }))
  .sort((a, b) => b.plays.length - a.plays.length);

/** The coverage shell a defense plays, read from its name and assignments (Cover 0 ... Cover 6, Prevent). */
export function shellName(p) {
  const n = p.name;
  if (/prevent/i.test(n)) return 'Prevent';
  if (/tampa/i.test(n)) return 'Tampa 2';
  if (/quarters|cover 4/i.test(n)) return 'Quarters';
  const m = n.match(/(?:cover|blitz|zone|pressure|fire)\s*([0-6])/i);
  if (m) return m[1] === '4' ? 'Quarters' : `Cover ${m[1]}`;
  const deep = Object.values(p.assign || {}).filter((a) => /^zone:deep/.test(a)).length;
  return p.coverage === 'man' ? (deep ? 'Cover 1' : 'Cover 0') : deep >= 3 ? 'Cover 3' : deep === 2 ? 'Cover 2' : 'Cover 3';
}
const SHELLS = ['Cover 0', 'Cover 1', 'Cover 2', 'Tampa 2', 'Cover 3', 'Quarters', 'Cover 5', 'Cover 6', 'Prevent'];
function defenseType(p) {
  const rushers = Object.values(p.assign || {}).filter((a) => a === 'rush' || a === 'blitz' || a === 'contain').length;
  const man = p.coverage === 'man';
  return rushers >= 5 || p.blitz ? (man ? 'Man Blitz' : 'Zone Blitz') : man ? 'Man' : 'Zone';
}

/** The tabs whose rows depend on the playbook alone: [name, build(plays)]. */
const BOOK = {
  offense: [
    ['Formation', (ps) => byFormation(ps.filter(stock), getOffFormation)],
    ['Concept', (ps) => conceptRows(ps.filter(normal))],
    ['Play Type', (ps) => rowsIn(bucket(ps.filter(normal), offenseType), TYPES)],
    ['Personnel', (ps) => personnelRows(ps.filter(stock))],
  ],
  defense: [
    ['Formation', (ps) => byFormation(ps.filter(stock), getDefFormation)],
    ['Coverage', (ps) => rowsIn(bucket(ps.filter(stock), shellName), SHELLS)],
    ['Type', (ps) => rowsIn(bucket(ps.filter(stock), defenseType), ['Zone', 'Man', 'Zone Blitz', 'Man Blitz'])],
  ],
};
const built = new Map(); // the whole book is sorted once per side (again only when a playbook pack adds plays)
/** `{ tab name: () => rows }` for a side; `keep` limits it (a drill that only takes runs) and is never cached. */
export function bookTabs(side, keep = null) {
  const plays = side === 'offense' ? listOffPlays() : listDefPlays();
  const n = plays.filter(stock).length;
  return Object.fromEntries(BOOK[side].map(([name, build]) => [name, () => {
    if (keep) return build(plays.filter(keep));
    const key = `${side}:${name}:${n}`;
    if (!built.has(key)) built.set(key, build(plays));
    return built.get(key);
  }]));
}

// The short book a game shows (owner, Dec 26: hundreds of plays a row was too much). The whole book stays in the Playbook tab.
const PER_ROW = 12, PER_FAMILY = 4;

/** Starred plays first, then up to 12 as unlike each other as the list allows (name, then formation, then concept). */
export function shortPlays(plays, starred = new Set()) {
  const out = [], left = [...plays], seen = new Map();
  const keys = (p) => [`n:${p.name}`, `f:${p.formation}`, `c:${p.concept}`];
  const score = (p) => keys(p).reduce((t, k, i) => t + (seen.get(k) || 0) * [100, 10, 1][i], 0);
  const take = (i) => { const [p] = left.splice(i, 1); out.push(p); for (const k of keys(p)) seen.set(k, (seen.get(k) || 0) + 1); };
  for (let i = 0; i < left.length; i++) if (starred.has(left[i].id)) take(i--);
  while (out.length < PER_ROW && left.length) {
    let best = 0;
    for (let i = 1, low = score(left[0]); i < left.length && low; i++) { const s = score(left[i]); if (s < low) { low = s; best = i; } }
    take(best);
  }
  return out;
}

/** A tab's rows cut short. Formations (rows with a `head` and a `title`): 4 a family, the biggest of each kind, plus any with a star. */
export function shortRows(rows, starred = new Set()) {
  const keep = new Set();
  for (const fam of bucket(rows, (r) => (r.head && r.title ? r.head : null)).values()) {
    const big = [...fam].sort((a, b) => b.plays.length - a.plays.length), kinds = new Set(), pick = [];
    for (const r of big) { const k = r.name.split(' ')[0]; if (!kinds.has(k)) { kinds.add(k); pick.push(r); } }
    for (const r of [...new Set([...pick, ...big])].slice(0, PER_FAMILY)) keep.add(r);
  }
  return rows.filter((r) => !r.title || !r.head || keep.has(r) || r.plays.some((p) => starred.has(p.id)))
    .map((r) => ({ ...r, plays: shortPlays(r.plays, starred) }));
}

/** A short list as "All" plus its kinds (a list with one kind stays one row). */
export function byKind(name, plays) {
  const by = bucket(plays, (p) => (p.fake ? 'Fakes' : ['kneel', 'spike'].includes(p.type) ? 'Clock' : /^st_/.test(p.id) ? 'Kicks'
    : p.assign ? defenseType(p) : p.type === 'run' ? 'Runs' : 'Passes'));
  if (!plays.length) return [];
  return [{ name, plays }, ...(by.size > 1 ? [...by].map(([k, ps]) => ({ name: k, plays: ps })) : [])];
}

/** The spot a play is for: who carries it, the screen's target, or the first read. */
export const keySlot = (p) => (p.type === 'run' ? p.run?.carrier : p.screen?.target || p.read?.[0]);

/**
 * Who lines up where: { slot: roster player } from the depth chart, by the sim's own rules (PlaySim.place), minus tired legs.
 * `out` = ids that can't play, `m` = the match (third down and short yardage bring on their own back).
 */
export function lineup(team, side, formation, out = new Set(), m = null) {
  const scrimmage = m?.phase === 'scrimmage', losX = (m?.yardLine ?? 50) - GOAL_X;
  const sim = Object.assign(Object.create(PlaySim.prototype), { teams: [team], cfg: { unavailable: [out] }, players: [], offPlay: { type: 'pass' }, defPlay: {},
    dir: 1, losX, ballZ: 0, down: scrimmage ? m.down : 0, firstDownX: scrimmage ? losX + m.toGo : null });
  sim.place(formation, 0, side === 'offense' ? 'O' : 'D');
  const byId = new Map(team.roster.map((p) => [p.id, p]));
  return Object.fromEntries(sim.players.map((p) => [p.slot, byId.get(p.rid)]));
}

/** One row per man who is the first read or carrier of any play, the most-featured man first. `lineupOf(formation id)` as above. */
export function playerRows(plays, lineupOf) {
  return [...bucket(plays.filter(stock), (p) => lineupOf(p.formation)[keySlot(p)])]
    .map(([man, ps]) => ({ man, name: `${man.first[0]}. ${man.last}`, sub: `#${man.number} ${man.pos}`, plays: mixed(ps) }))
    .sort((a, b) => b.plays.length - a.plays.length);
}

/** The men the shown plays are about, best rating first: first read / carrier on offense, on defense the blitzers (else the rush). */
export function keyPlayers(side, plays, lineupOf) {
  const men = new Set();
  for (const p of plays) {
    if (/^st_/.test(p.id)) continue;
    const at = lineupOf(p.formation), a = Object.entries(p.assign || {}), blitz = a.filter(([, v]) => v === 'blitz');
    const slots = side === 'offense' ? [keySlot(p)] : (blitz.length ? blitz : a.filter(([, v]) => v === 'rush')).map(([s]) => s);
    for (const s of slots) if (at[s]) men.add(at[s]);
  }
  return [...men].sort((a, b) => b.ovr - a.ovr).slice(0, 3);
}

/** This team's use of a set of plays this game: { n, share of its calls, avg yards }, null before the first one. */
export function useOf(plays, stats = {}, total = Object.values(stats).reduce((t, s) => t + s.n, 0)) {
  let n = 0, yds = 0;
  for (const p of plays) { const s = stats[baseId(p)]; if (s) { n += s.n; yds += s.yds; } }
  return n ? { n, share: n / total, avg: yds / n } : null;
}
export const baseId = (p) => p.id.replace(/(__flip)+$/, '');
