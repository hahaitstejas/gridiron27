import { overall } from './positions.js';

// Depth chart slots and which roster positions can fill them (in preference order).
export const DEPTH_SLOTS = {
  QB: ['QB'], HB: ['HB', 'FB'], FB: ['FB', 'HB', 'TE'], WR: ['WR', 'TE', 'HB'], TE: ['TE', 'FB', 'T'],
  LT: ['T', 'G'], LG: ['G', 'C', 'T'], C: ['C', 'G'], RG: ['G', 'C', 'T'], RT: ['T', 'G'],
  LE: ['DE', 'OLB', 'DT'], RE: ['DE', 'OLB', 'DT'], DT: ['DT', 'DE'], LOLB: ['OLB', 'MLB', 'DE'], MLB: ['MLB', 'OLB'],
  ROLB: ['OLB', 'MLB', 'DE'], CB: ['CB', 'FS', 'SS'], FS: ['FS', 'SS', 'CB'], SS: ['SS', 'FS', 'CB'], K: ['K', 'P'], P: ['P', 'K'], LS: ['LS', 'C', 'G'],
  KR: ['WR', 'HB', 'CB'], PR: ['WR', 'CB', 'HB'],
  // Situational spots (the owner, Dec 2026): who comes in on 3rd down / short yardage, in the slot, as the nickel back or the
  // backer left in sub packages, on kickoffs and as field-goal-block rushers. PlaySim.specialist in play.js picks when.
  '3DRB': ['HB', 'FB'], PWHB: ['HB', 'FB'], SLWR: ['WR', 'TE', 'HB'], NB: ['CB', 'FS', 'SS'], SUBLB: ['MLB', 'OLB'],
  KOS: ['K', 'P'], RLE: ['DE', 'OLB', 'DT'], RRE: ['DE', 'OLB', 'DT'], RDT: ['DT', 'DE'],
};
// How good a player is at a situational spot (0-99, from the ratings that job needs).
const SPEC_SCORE = {
  '3DRB': (r) => (2 * r.catching + r.routeRunning + r.passBlock + r.agility + r.carrying) / 6,
  PWHB: (r) => (2 * r.breakTackle + 2 * r.strength + r.carrying + r.acceleration) / 6,
  SLWR: (r) => (2 * r.catching + 2 * r.routeRunning + r.agility + r.acceleration) / 6,
  NB: (r) => (2 * r.coverage + r.agility + r.acceleration + r.speed + r.awareness) / 6,
  SUBLB: (r) => (2 * r.coverage + r.speed + r.tackling + r.awareness + r.agility) / 6,
  KOS: (r) => (3 * r.kickPower + r.kickAccuracy) / 4,
  RLE: (r) => (r.speed + 2 * r.acceleration + r.blockShed + r.agility) / 5,
  RDT: (r) => (2 * r.strength + 2 * r.blockShed + r.acceleration) / 5,
};
SPEC_SCORE.RRE = SPEC_SCORE.RLE;
const SLOT_DEPTH = { WR: 5, CB: 5, DT: 3, LS: 2 };

/** Builds {slot: [playerId,...]} ordered best first. OL/edge pairs split so L and R starters differ. */
export function buildDepthChart(roster) {
  const depth = {};
  const byPos = (positions) => {
    const list = [];
    // Specialists (K / P / LS) stay at their own job: a real kicker, even a weak one, kicks ahead of the punter.
    const step = ['K', 'P', 'LS'].includes(positions[0]) ? 40 : 6;
    positions.forEach((pos, pri) => {
      // Pinned (imported) players start ahead of everyone at their own position, in file order.
      for (const p of roster) if (p.pos === pos) list.push({ p, score: overall({ ...p, pos: positions[0] }) - pri * step + (p.pinned && pri === 0 ? 1000 - p.pinned : 0) });
    });
    list.sort((a, b) => b.score - a.score);
    return list.map((x) => x.p.id);
  };
  for (const slot of Object.keys(DEPTH_SLOTS)) depth[slot] = byPos(DEPTH_SLOTS[slot]);
  // Pairs: make the 2nd best tackle/guard/end/olb the "right" starter.
  const pair = (l, r, pos) => {
    const list = byPos(DEPTH_SLOTS[l]).filter((id) => roster.find((p) => p.id === id).pos === pos);
    if (list.length >= 2) {
      depth[l] = [list[0], ...depth[l].filter((x) => x !== list[0] && x !== list[1])];
      depth[r] = [list[1], ...depth[r].filter((x) => x !== list[0] && x !== list[1])];
    }
  };
  pair('LT', 'RT', 'T');
  pair('LG', 'RG', 'G');
  pair('LE', 'RE', 'DE');
  pair('LOLB', 'ROLB', 'OLB');
  distinctStarters(depth, roster);
  for (const slot in depth) depth[slot] = depth[slot].slice(0, SLOT_DEPTH[slot] ?? 4);
  if (!roster.some((p) => p.pos === 'FB')) depth.FB = fbFallback({ roster, depth });
  // KR/PR: the fastest backups, like real depth charts (the owner, Dec 25: no starting back or star receiver returning kicks).
  const starters = new Set([depth.HB[0], depth.WR[0], depth.WR[1], depth.CB[0], depth.CB[1]]);
  const fast = [...roster].filter((p) => ['WR', 'HB', 'CB'].includes(p.pos)).sort((a, b) => starters.has(a.id) - starters.has(b.id) || b.ratings.speed - a.ratings.speed);
  depth.KR = fast.slice(0, 3).map((p) => p.id);
  depth.PR = fast.slice(0, 3).map((p) => p.id);
  // Situational spots: best at that job; the slot receiver / nickel back skip the two outside starters (they already play).
  const skip = { SLWR: depth.WR.slice(0, 2), NB: depth.CB.slice(0, 2) };
  for (const slot of Object.keys(SPEC_SCORE)) {
    const positions = DEPTH_SLOTS[slot], step = slot === 'KOS' ? 40 : 6;
    depth[slot] = roster.filter((p) => positions.includes(p.pos) && !skip[slot]?.includes(p.id))
      .map((p) => ({ id: p.id, s: SPEC_SCORE[slot](p.ratings) - positions.indexOf(p.pos) * step })).sort((a, b) => b.s - a.s)
      .slice(0, 3).map((x) => x.id);
  }
  if (depth.RLE.length > 1) depth.RRE = [depth.RLE[1], depth.RLE[0], ...depth.RLE.slice(2)];
  return depth;
}

// One man, one starting spot: LG/C, FS/SS and LOLB/MLB draw on the same men, so without this he started twice and the
// real center or safety sat. A man at his own position keeps it; the other slot takes its next one.
const UNITS = [['QB', 'HB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'], ['LE', 'RE', 'DT', 'LOLB', 'MLB', 'ROLB', 'CB', 'FS', 'SS']];
const STARTERS = { WR: 3, DT: 2, CB: 3 };
function distinctStarters(depth, roster) {
  const pos = new Map(roster.map((p) => [p.id, p.pos]));
  for (const unit of UNITS) {
    const taken = new Set();
    for (const own of [true, false]) for (const slot of unit) {
      const list = depth[slot];
      for (let i = 0; i < (STARTERS[slot] ?? 1) && i < list.length; i++) {
        if (own) { if (pos.get(list[i]) === DEPTH_SLOTS[slot][0]) taken.add(list[i]); continue; }
        if (pos.get(list[i]) === DEPTH_SLOTS[slot][0]) continue;
        const j = list.findIndex((id, k) => k >= i && !taken.has(id));
        if (j < 0) continue;
        list.splice(i, 0, ...list.splice(j, 1));
        taken.add(list[i]);
      }
    }
  }
}

/**
 * No fullback on the roster: the third / fourth tight end plays FB (they block like one), then the backup halfbacks,
 * then the top two tight ends and the starting back as a last resort. `unavailable` = ids that can't play.
 */
export function fbFallback(team, unavailable = new Set()) {
  const ok = (p) => !unavailable.has(p.id);
  const fbScore = (p) => overall({ ...p, pos: 'FB' });
  const listed = (team.depth?.TE || []).map((id) => team.roster.find((p) => p.id === id)).filter((p) => p?.pos === 'TE');
  const tes = listed.concat(team.roster.filter((p) => p.pos === 'TE' && !listed.includes(p)).sort((a, b) => b.ovr - a.ovr)).filter(ok);
  const hbs = team.roster.filter((p) => p.pos === 'HB' && ok(p)).sort((a, b) => b.ovr - a.ovr);
  const deepTE = tes.slice(2).sort((a, b) => fbScore(b) - fbScore(a));
  const order = [...deepTE, ...hbs.slice(1), ...tes.slice(0, 2), ...hbs.slice(0, 1)];
  return [...new Set(order.map((p) => p.id))].slice(0, 4);
}

// When a slot's depth chart runs dry in a game (injuries), who steps in: players of a similar archetype, never a
// quarterback (except at QB) or a kicker. KR / PR go by speed.
const FALLBACK = {
  QB: ['QB'], HB: ['HB', 'FB', 'WR', 'TE', 'CB'], FB: ['FB', 'TE', 'HB', 'T', 'G'], WR: ['WR', 'TE', 'HB', 'CB', 'FS'], TE: ['TE', 'FB', 'T', 'WR'],
  LT: ['T', 'G', 'C'], LG: ['G', 'C', 'T'], C: ['C', 'G', 'T'], RG: ['G', 'C', 'T'], RT: ['T', 'G', 'C'],
  LE: ['DE', 'OLB', 'DT'], RE: ['DE', 'OLB', 'DT'], DT: ['DT', 'DE', 'OLB'], LOLB: ['OLB', 'MLB', 'DE', 'SS'], MLB: ['MLB', 'OLB', 'SS'],
  ROLB: ['OLB', 'MLB', 'DE', 'SS'], CB: ['CB', 'FS', 'SS', 'WR'], FS: ['FS', 'SS', 'CB'], SS: ['SS', 'FS', 'CB', 'OLB'],
  K: ['K', 'P'], P: ['P', 'K'], LS: ['LS', 'C', 'G', 'T', 'TE'], KR: ['WR', 'HB', 'CB', 'FS', 'SS', 'TE'], PR: ['WR', 'CB', 'HB', 'FS', 'SS'],
};
/** Fallback order for `slot` (or a plain position): similar players, best fit first; `skip` = ids to leave out. */
export function fallbackOrder(team, slot, skip = new Set()) {
  const positions = FALLBACK[slot] || DEPTH_SLOTS[slot] || [slot];
  const ret = slot === 'KR' || slot === 'PR';
  return team.roster.filter((p) => positions.includes(p.pos) && !skip.has(p.id))
    .map((p) => ({ p, s: (ret ? p.ratings.speed : slotRating(p, slot)) - positions.indexOf(p.pos) * 4 }))
    .sort((a, b) => b.s - a.s).map((x) => x.p.id);
}

/** Roster players who can play `slot`, best first by their overall at that spot, excluding ones listed. */
export function eligibleForSlot(team, slot) {
  const positions = DEPTH_SLOTS[slot] || [slot];
  const listed = new Set(team.depth[slot] || []);
  return team.roster
    .filter((p) => positions.includes(p.pos) && !listed.has(p.id))
    .sort((a, b) => slotRating(b, slot) - slotRating(a, slot));
}

/** A player's overall rating if he plays `slot`. */
export function slotRating(p, slot) {
  if (SPEC_SCORE[slot]) return Math.round(SPEC_SCORE[slot](p.ratings));
  return overall({ ...p, pos: (DEPTH_SLOTS[slot] || [slot in FALLBACK ? slot : p.pos])[0] });
}

/** Move a player to position `to` in a slot's order (adding him if he isn't listed). */
export function placeInDepth(team, slot, id, to) {
  const list = (team.depth[slot] || []).filter((x) => x !== id);
  list.splice(Math.max(0, Math.min(list.length, to)), 0, id);
  team.depth[slot] = list;
  return list;
}

/** Take a player off a slot (a slot always keeps at least one player). */
export function removeFromDepth(team, slot, id) {
  const list = team.depth[slot] || [];
  if (list.length > 1) team.depth[slot] = list.filter((x) => x !== id);
  return team.depth[slot];
}

// --- 3-4 teams in four-man fronts (the owner's report: "EDGE players playing LB") ---
// Real 3-4 rosters list their edge rushers as OLB. In a 4-3 / nickel / dime look those men play END, the 3-4 ends move
// inside to tackle, and the inside backers play the linebacker spots. Without this the rush OLBs dropped into coverage as
// 4-3 linebackers.

/** An outside linebacker built to rush the passer (a 3-4 "edge"). */
export const isEdgeOLB = (p) => !!p && p.pos === 'OLB' && p.ratings.passRush >= p.ratings.coverage + 12 && p.ratings.passRush >= 60;

/** '3-4' or '4-3': the team's `scheme` if set (coaches.csv DC column `scheme`), else 3-4 when a starting OLB is an edge rusher
 *  (Dec 2026: it used to need both, so a 3-4 team with one edge OLB and one coverage OLB played its star rusher at linebacker). */
export function defScheme(team) {
  const s = String(team.scheme || team.coaches?.dc?.scheme || '').replace(/\s/g, '');
  if (s === '3-4' || s === '34') return '3-4';
  if (s === '4-3' || s === '43') return '4-3';
  const by = (id) => team.roster.find((p) => p.id === id);
  return isEdgeOLB(by(team.depth?.LOLB?.[0])) || isEdgeOLB(by(team.depth?.ROLB?.[0])) ? '3-4' : '4-3';
}

/**
 * Depth lists to use instead of team.depth for a defensive formation, or null to use the chart as it is. Only a 3-4 team
 * in a front with two ends and two or more tackles changes: ends = its edge OLBs first, tackles = its tackles then its
 * 3-4 ends, linebackers = its other backers (inside backers past the starters too).
 */
export function frontLists(team, formation) {
  const ps = formation.players.map((fp) => fp.p);
  if (!ps.includes('LE') || !ps.includes('RE')) return null;
  if (defScheme(team) !== '3-4') return null;
  const d = team.depth || {}, by = (id) => team.roster.find((p) => p.id === id);
  const uniq = (a) => [...new Set(a)];
  const edges = (slot) => (d[slot] || []).filter((id) => isEdgeOLB(by(id)));
  // A three-man front with no outside backers (dime / quarter looks): the edges play end so they stay on the field.
  if (ps.filter((p) => p === 'DT').length < 2) {
    if (ps.includes('LOLB') || ps.includes('ROLB')) return null; // 3-4 / 3-3-5 looks: the chart as it is (assignDefense makes them rush)
    return {
      LE: uniq([...edges('LOLB'), ...edges('ROLB').slice(1), ...(d.LE || [])]),
      RE: uniq([...edges('ROLB'), ...edges('LOLB').slice(1), ...(d.RE || [])]),
    };
  }
  const notEdge = (id) => !isEdgeOLB(by(id));
  const mlb = uniq([...(d.MLB || []).filter(notEdge), ...team.roster.filter((p) => p.pos === 'MLB').sort((a, b) => b.ovr - a.ovr).map((p) => p.id)]);
  const moreLB = team.roster.filter((p) => (p.pos === 'MLB' || p.pos === 'OLB') && !isEdgeOLB(p)).sort((a, b) => b.ovr - a.ovr).map((p) => p.id);
  // Outside backers: the 3-4's coverage OLBs, then inside backers past the middle starter.
  const pool = uniq([...(d.LOLB || []), ...(d.ROLB || []), ...mlb.slice(1), ...moreLB].filter(notEdge)).filter((id) => id !== mlb[0]);
  return {
    LE: uniq([...edges('LOLB'), ...edges('ROLB').slice(1), ...(d.LE || [])]),
    RE: uniq([...edges('ROLB'), ...edges('LOLB').slice(1), ...(d.RE || [])]),
    DT: uniq([...(d.DT || []), ...(d.LE || []), ...(d.RE || [])]),
    LOLB: pool,
    ROLB: uniq([...pool.slice(1, 2), ...pool]),
    MLB: uniq([...mlb, ...moreLB]),
  };
}
