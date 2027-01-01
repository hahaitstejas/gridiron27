// Fast result model for franchise games nobody plays on the field: a final score from the teams'
// offense/defense ratings, then team totals split among the depth chart's players as box-score lines
// (same field names as Match stats). Pure logic, seeded.
import { RNG } from '../core/rng.js';
import { teamRatings } from '../data/positions.js';
import { missingKickers } from '../data/rosterOps.js';
import { rollSpecific, injuryWeight } from './health.js';
import { careerStarts, spelledStarter, BACKUP_SHARE } from './career.js';

const healthy = (t, id) => { const i = t.roster.find((p) => p.id === id)?.injury; return !(i?.weeks > 0 || i?.ir || i?.sit); };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Simulate home vs away. Returns { score: [home, away], lines: { rid: statLine } }. */
export function quickSim(home, away, seed, { neutral = false, noTies = false, injuryRate = 1, short = [], idx = null } = {}) {
  const rng = new RNG(seed);
  const rh = teamRatings(home), ra = teamRatings(away);
  const lines = {};
  const sides = [
    { team: home, opp: away, off: rh.off, def: ra.def, hfa: neutral ? 0 : 1.5 },
    { team: away, opp: home, off: ra.off, def: rh.def, hfa: 0 },
  ];
  // A short week (Thursday after Sunday) costs a little: tired legs, less preparation. Morale shades it too.
  if (idx && short.length) sides.forEach((sd, i) => { if (short.includes(idx[i])) sd.hfa -= 1.2; });
  sides.forEach((sd) => { sd.hfa += moraleEdge(sd.team) - moraleEdge(sd.opp) * 0.5; });
  const lacks = sides.map((s) => missingKickers(s.team));
  // No punter: the other side keeps starting on a short field.
  sides.forEach((sd, i) => { if (lacks[1 - i].includes('P')) sd.hfa += 2; });
  const scores = sides.map((s, i) => botch(rng, scoreFor(rng, s.off - s.def + s.hfa), lacks[i]));
  if (scores[0].pts === scores[1].pts && (noTies || rng.chance(0.96))) { // overtime nearly always settles it (about one tie a season)
    // Overtime: the better team usually gets the last field goal.
    const w = rng.chance(clamp(0.5 + (rh.ovr - ra.ovr) * 0.02, 0.2, 0.8)) ? 0 : 1;
    scores[w].fgs++; scores[w].pts += 3;
  }
  const took = sides.map((s, i) => teamLines(rng, s, scores[i], scores[1 - i], lines));
  // Picks thrown by one side are the other's picks caught.
  took.forEach((t, i) => split(rng, took[1 - i].dbs, t.ints, (id, n) => { (lines[id] ||= {}).defInt = (lines[id].defInt || 0) + n; }));
  for (const t of [home, away]) spellBackup(t, lines);
  // Injuries: about 2 a team a game that cost game time (NFL-like), more often to starters and to backs, linemen
  // and defenders; the type and how long come from franchise/health.js.
  const injuries = [];
  for (const t of [home, away]) {
    const starters = new Set(Object.values(t.depth).flatMap((ids) => ids.slice(0, 1)));
    const pool = [...new Set(Object.values(t.depth).flatMap((ids) => ids.slice(0, 2)))].filter((id) => healthy(t, id)).map((id) => t.roster.find((p) => p.id === id)).filter(Boolean);
    const n = poisson(rng, 2.1 * injuryRate);
    for (let k = 0; k < n && pool.length; k++) {
      const p = rng.weighted(pool, (q) => injuryWeight(q, starters.has(q.id)));
      pool.splice(pool.indexOf(p), 1);
      const inj = rollSpecific(rng);
      injuries.push({ rid: p.id, ...inj, type: inj.name });
    }
  }
  return { score: [scores[0].pts, scores[1].pts], lines, injuries };
}

/** No kicker or long snapper: some field goals and extra points are thrown away (sim/kicking.js does it on the field). */
function botch(rng, s, lacks) {
  const noK = lacks.includes('K'), noLS = lacks.includes('LS');
  if (!noK && !noLS) return s;
  const keep = (n, p) => { let made = 0; for (let i = 0; i < n; i++) if (!rng.chance(p)) made++; return made; };
  const fgs = keep(s.fgs, noK && noLS ? 0.6 : noK ? 0.45 : 0.3);
  const xps = keep(s.tds, noK && noLS ? 0.35 : noK ? 0.25 : 0.15);
  return { tds: s.tds, fgs, xps, missed: s.fgs - fgs, pts: s.tds * 6 + xps + fgs * 3 };
}

/** Points as touchdowns and field goals (expected ~22, better offense vs worse defense scores more). */
function poisson(rng, lambda) {
  let k = 0, p = Math.exp(-lambda), sum = p;
  const u = rng.next();
  while (u > sum && k < 8) { k++; p *= lambda / k; sum += p; }
  return k;
}

/** Team mood as points of edge (-1..+0.8). */
function moraleEdge(team) {
  const r = team.roster;
  if (!r.length) return 0;
  const m = r.reduce((a, p) => a + (p.morale ?? 70), 0) / r.length;
  return Math.max(-1, Math.min(0.8, (m - 70) / 20));
}

function scoreFor(rng, edge) {
  const pts = clamp(Math.round(rng.gauss(22 + edge * 0.6, 8.5)), 0, 63);
  const tds = clamp(Math.round((pts - rng.range(0, 6)) / 7), 0, 9);
  const fgs = clamp(Math.round((pts - tds * 7) / 3), 0, 5);
  return { tds, fgs, pts: tds * 7 + fgs * 3 };
}

function teamLines(rng, side, mine, theirs, lines) {
  const t = side.team;
  const byId = new Map(t.roster.map((p) => [p.id, p]));
  // The i-th healthy player at a depth spot (injured players don't play).
  const at = (slot, i = 0) => (t.depth[slot] || []).filter((id) => healthy(t, id))[i];
  const ovr = (id) => byId.get(id)?.ovr ?? 60;
  const line = (id) => (id === undefined ? null : (lines[id] ||= {}));
  const add = (id, f, v) => { const l = line(id); if (l) l[f] = (l[f] || 0) + v; };
  const edge = side.off - side.def;
  // Team totals.
  const qb = at('QB');
  const att = clamp(Math.round(rng.gauss(34 + (theirs.pts - mine.pts) * 0.25, 5)), 18, 55);
  const cmpRate = clamp(0.62 + (ovr(qb) - 75) * 0.003 + edge * 0.003 + rng.gauss(0, 0.05), 0.4, 0.82);
  const cmp = Math.round(att * cmpRate);
  const passYds = Math.max(40, Math.round(cmp * clamp(rng.gauss(11 + edge * 0.08, 1.6), 6, 17)));
  const ints = Math.max(0, Math.round(rng.gauss(0.8 - edge * 0.03, 0.8)));
  const rushAtt = clamp(Math.round(rng.gauss(26 + (mine.pts - theirs.pts) * 0.25, 4)), 12, 45);
  const rushYds = Math.round(rushAtt * clamp(rng.gauss(4.2 + edge * 0.04, 0.8), 1.5, 8));
  const passTD = Math.round(mine.tds * rng.range(0.45, 0.75));
  const rushTD = mine.tds - passTD;
  // Passing.
  add(qb, 'passAtt', att); add(qb, 'passCmp', cmp); add(qb, 'passYds', passYds); add(qb, 'passTD', passTD); add(qb, 'int', ints);
  // Receiving: share of catches by depth spot, yards and TDs follow catches.
  const targets = [[at('WR', 0), 0.26], [at('WR', 1), 0.2], [at('TE', 0), 0.16], [at('WR', 2), 0.13], [at('HB', 0), 0.11], [at('TE', 1), 0.05], [at('HB', 1), 0.05], [at('WR', 3), 0.04]]
    .filter(([id]) => id !== undefined);
  split(rng, targets, cmp, (id, n) => { add(id, 'rec', n); add(id, 'tgt', n); });
  split(rng, targets, att - cmp, (id, n) => add(id, 'tgt', n)); // incompletions (targets = catches + these)
  const caught = targets.filter(([id]) => lines[id]?.rec); // no yards or scores without a catch
  split(rng, caught.map(([id, w]) => [id, w * (0.7 + ovr(id) / 250)]), passYds, (id, n) => add(id, 'recYds', n));
  split(rng, caught.map(([id, w]) => [id, id === at('HB', 0) ? w * 0.5 : w]), passTD, (id, n) => add(id, 'recTD', n));
  // Rushing.
  const runners = [[at('HB', 0), 0.62], [at('HB', 1), 0.22], [qb, 0.1], [at('FB', 0), 0.03], [at('WR', 0), 0.03]].filter(([id]) => id !== undefined);
  split(rng, runners, rushAtt, (id, n) => add(id, 'rushAtt', n));
  split(rng, runners, rushYds, (id, n) => add(id, 'rushYds', n));
  split(rng, runners.filter(([id]) => id !== at('WR', 0)), rushTD, (id, n) => add(id, 'rushTD', n));
  // Kicking.
  const k = at('K'), p = at('P');
  add(k, 'xpAtt', mine.tds); add(k, 'xpMade', mine.xps ?? mine.tds);
  add(k, 'fgMade', mine.fgs); add(k, 'fgAtt', mine.fgs + (mine.missed || 0) + (rng.chance(0.35) ? 1 : 0));
  add(p, 'punts', clamp(Math.round(rng.gauss(4.5 - (mine.pts - 20) * 0.08, 1.2)), 0, 9));
  const pl = lines[p];
  if (pl?.punts) pl.puntYds = (pl.puntYds || 0) + Math.round(pl.punts * rng.gauss(45, 3));
  // Defense against the opponent's plays: tackles, sacks, interceptions, forced fumbles.
  const tackles = Math.round(rng.gauss(58, 6));
  // One man per spot: the same player can top two spots on the chart (an OLB who is also the best MLB), and counting him
  // twice gave league leaders 300 tackles and 35 sacks.
  const used = new Set();
  const own = (slot) => { const id = (t.depth[slot] || []).find((x) => healthy(t, x) && !used.has(x)); used.add(id); return id; };
  const [le, re, dt, dt2] = ['LE', 'RE', 'DT', 'DT'].map(own);
  const [mlb, lolb, rolb, cb, cb2, fs, ss, cb3, mlb2, dt3] = ['MLB', 'LOLB', 'ROLB', 'CB', 'CB', 'FS', 'SS', 'CB', 'MLB', 'DT'].map(own);
  const tacklers = [[mlb, 0.13], [lolb, 0.1], [rolb, 0.1], [ss, 0.1], [fs, 0.08], [cb, 0.07], [cb2, 0.07], [cb3, 0.05], [le, 0.06], [re, 0.06], [dt, 0.05], [dt2, 0.05], [mlb2, 0.03], [dt3, 0.02]]
    .filter(([id]) => id !== undefined);
  split(rng, tacklers, tackles, (id, n) => add(id, 'tackles', n));
  const sacks = Math.max(0, Math.round(rng.gauss(2.3 + edge * 0.04, 1.2)));
  split(rng, [[le, 0.3], [re, 0.3], [dt, 0.15], [lolb, 0.1], [rolb, 0.1], [dt2, 0.05]].filter(([id]) => id !== undefined), sacks, (id, n) => add(id, 'sacks', n));
  if (rng.chance(0.4) && tacklers.length) add(rng.pick(tacklers)[0], 'ff', 1);
  // Tackles for loss (sacks count as one, as in the NFL) and the offense's fumbles.
  const tfl = sacks + Math.max(0, Math.round(rng.gauss(3.2, 1.3)));
  split(rng, tacklers.map(([id, w], i) => [id, i >= 8 ? w * 2.2 : w]), tfl, (id, n) => add(id, 'tfl', n));
  const fum = Math.max(0, Math.round(rng.gauss(0.6, 0.7)));
  split(rng, [...runners, ...targets.map(([id, w]) => [id, w * 0.4])], fum, (id, n) => { add(id, 'fum', n); if (rng.chance(0.5)) add(id, 'fumLost', n); });
  return { ints, dbs: [[cb, 0.3], [cb2, 0.25], [fs, 0.2], [ss, 0.12], [cb3, 0.08], [mlb, 0.05]].filter(([id]) => id !== undefined) };
}

/** A career player on the bench still gets his drives: half of the last starter's numbers are his. */
function spellBackup(t, lines) {
  const p = t.roster.find((q) => q.career);
  if (!p || !healthy(t, p.id) || careerStarts(t, p)) return;
  const from = lines[spelledStarter(t, p)];
  for (const [k, v] of Object.entries(from || {})) {
    const n = Math.round(v * BACKUP_SHARE);
    if (!n) continue;
    from[k] -= n;
    (lines[p.id] ||= {})[k] = (lines[p.id][k] || 0) + n;
  }
}

/** Split an integer total among weighted ids (multinomial-ish with noise). */
function split(rng, weighted, total, put) {
  if (!weighted.length || total <= 0) return;
  const w = weighted.map(([id, x]) => [id, Math.max(0.001, x * rng.range(0.6, 1.4))]);
  const sum = w.reduce((a, [, x]) => a + x, 0);
  let left = total;
  const parts = w.map(([id, x]) => { const n = Math.floor((total * x) / sum); left -= n; return [id, n, (total * x) / sum - n]; });
  parts.sort((a, b) => b[2] - a[2]);
  for (let i = 0; left > 0; i = (i + 1) % parts.length, left--) parts[i][1]++;
  for (const [id, n] of parts) if (n) put(id, n);
}
