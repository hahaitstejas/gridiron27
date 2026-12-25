#!/usr/bin/env node
// What the CPU calls (offense, defense) and what the game suggests to a human, situation by situation, with every call a
// coach would laugh at flagged; then the mix over real games next to rough pro numbers. No plays are simulated in the grid.
//   node tools/callcheck.mjs [--n 20] [--full] [--games 6] [--grid 0]
//   --n = calls per situation (a printed line pools ~200 or more). --full = one line per situation (default: a line per down / distance / clock group), --games 0 skips the games.
import { pathToFileURL } from 'url';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { Match } from '../src/game/match.js';
import { GameSession } from '../src/game/session.js';
import { getOffFormation, getDefFormation } from '../src/data/playbook.js';
import { ROUTES } from '../src/data/routes.js';
import { pressureOf } from '../src/data/pressure.js';
import * as PC from '../src/ai/playcaller.js';

export const teams = generateLeagueRosters(defaultTeams(), 2027);

// ---- situations ----
export const DOWNS = [1, 2, 3, 4], TOGO = [1, 3, 6, 10, 15, 25], SPOTS = [2, 20, 50, 70, 92, 98], LEADS = [0, 4, -4, -10, 17], TIMEOUTS = [3, 0];
export const CLOCKS = [{ id: 'start', quarter: 1, clock: 850 }, { id: 'half2:00', quarter: 2, clock: 119 }, { id: 'q4 4:00', quarter: 4, clock: 240 }, { id: 'q4 1:00', quarter: 4, clock: 60 }, { id: 'q4 0:20', quarter: 4, clock: 20 }];

export function matchAt({ down = 1, toGo = 10, yl = 50, lead = 0, quarter = 1, clock = 850, to = 3, running = false, mine = teams[0], theirs = teams[1] }) {
  const m = new Match({ teams: [mine, theirs], rng: new RNG(1), settings: { quarterMinutes: 15 } });
  m.newPossession(0, yl, 0);
  Object.assign(m, { quarter, clock, down, toGo: Math.min(toGo, 100 - yl), firstYL: Math.min(100, yl + toGo), score: lead >= 0 ? [lead, 0] : [0, -lead], timeouts: [to, 3], clockRunning: running });
  if (clock <= 120) m.twoMinWarned[quarter] = true;
  return m;
}
/** Every situation of the grid that can happen (no 1st & 3 at midfield, no 25 to go from the opponent's 8). */
export function* grid() {
  for (const c of CLOCKS) for (const down of DOWNS) for (const toGo of TOGO) for (const yl of SPOTS) for (const lead of LEADS) for (const to of TIMEOUTS) {
    if (yl + toGo > 100 && toGo !== TOGO.find((t) => yl + t >= 100)) continue;
    if (down === 1 && toGo < 10 && yl + toGo < 100) continue;
    if (c.id === 'start' && (lead || to === 0)) continue;
    yield { down, toGo: Math.min(toGo, 100 - yl), yl, lead, to, quarter: c.quarter, clock: c.clock, when: c.id };
  }
}

// ---- reading a call ----
const count = (f, pos) => (f?.players || []).filter((q) => pos.includes(q.p)).length;
export const wrs = (p) => count(getOffFormation(p.formation), ['WR']);
const cbs = (d) => count(getDefFormation(d.formation), ['CB']), safeties = (d) => count(getDefFormation(d.formation), ['FS', 'SS']);
const lbs = (d) => count(getDefFormation(d.formation), ['LOLB', 'MLB', 'ROLB']);
export const isGun = (p) => (getOffFormation(p.formation)?.players.find((q) => q.s === 'QB')?.at[0] ?? 0) < -2.5; // shotgun or pistol
export const isEmpty = (p) => !(getOffFormation(p.formation)?.players || []).some((q) => (q.p === 'HB' || q.p === 'FB') && Math.abs((p.align?.[q.s] || q.at)[1]) < 4 && (p.align?.[q.s] || q.at)[0] < -2);
const goalLineSet = (p) => /goal/i.test(getOffFormation(p.formation)?.family || '');
/** How far down the field each route works (yards past the line). */
const depths = (p) => Object.values(p.routes || {}).map((r) => ROUTES[r.replace(/_(l|r)$/, '')]).filter(Boolean).map((r) => Math.min(25, Math.max(...r.pts.map((q) => q[0]))));
const TRICK = /reverse|flea|fake rev/i;
export function kindOf(p) {
  if (p.type === 'run') return 'run';
  if (/^st_/.test(p.id)) return p.id.slice(3);
  if (p.screen) return 'screen';
  if (p.pa) return 'pa';
  const t = PC.playTags(p);
  return t.deep ? 'deep' : t.quick || p.dropback <= 3 ? 'quick' : 'dropback';
}
/** Expected yards, roughly: a run 4.4; a pass its middle route depth x 0.62 completion + 1.5 after the catch, less sacks. */
const expYards = (p) => { if (p.type === 'run') return 4.4; const d = depths(p).sort((a, b) => a - b); return p.screen ? 5 : d.length ? Math.max(2, d[d.length >> 1] * 0.55 + 1.5) : 0; };

/** What a coach would laugh at about this offensive call. */
export function offenseFlags(p, s) {
  const out = [], kind = kindOf(p), late = s.quarter >= 4, half = s.quarter === 2;
  const behind = s.lead < 0, dying = s.clock <= 25 && s.to === 0 && ((late && s.lead <= 0) || half);
  if (/^st_/.test(p.id)) {
    if (kind === 'kneel' && late && s.lead < 0) out.push('kneel while behind');
    if (kind === 'punt' && late && s.lead < 0 && s.clock <= 60 && s.to < 3) out.push('punt behind with no time');
    if (kind === 'fg' && late && s.lead < -3 && s.clock <= 60) out.push('field goal that does not help');
    if (kind === 'punt' && s.yl >= 70) out.push('punt inside their 30');
    return out;
  }
  const lastShot = s.clock <= 25 && ((late && behind) || half);
  if (p.type === 'run' && s.down === 3 && s.toGo >= 15 && behind) out.push('run on 3rd and 15 behind');
  if (p.type === 'run' && s.down === 4 && s.toGo >= 4) out.push('run on 4th and long');
  if (p.type === 'run' && dying && s.yl < 97) out.push('run, no clock, no timeouts');
  if ((p.pa || p.run?.style === 'draw') && dying) out.push('draw / play action, no clock');
  if (p.pa && s.down >= 3 && s.toGo >= 10) out.push('play action on 3rd / 4th and long');
  if (kind === 'deep' && s.down === 4 && s.toGo <= 1 && !lastShot) out.push('deep shot on 4th and 1');
  if (isEmpty(p) && s.yl <= 3) out.push('empty backfield on own goal line');
  if (goalLineSet(p) && s.yl < 95 && s.toGo > 2) out.push('goal-line set in the field');
  if (/hail/i.test(p.formation) && !lastShot) out.push('hail mary at a normal time');
  if ((p.trick || TRICK.test(p.name)) && (s.down >= 3 || s.yl < 20 || s.yl > 80 || (s.clock <= 120 && s.quarter !== 1))) out.push('trick play at a silly time');
  if (PC.playTags(p).sneak && s.toGo > 2) out.push('QB sneak with yards to go');
  if (p.type === 'pass' && s.down === 4 && !lastShot && depths(p).filter((d) => d >= Math.min(s.toGo, 100 - s.yl, 18)).length < 1) out.push('4th down pass, nobody past the sticks');
  if (p.screen && s.down === 4 && s.toGo >= 3) out.push('screen on 4th down');
  if (p.screen && dying) out.push('screen, no clock, no timeouts');
  return out;
}
/** ... and about this defensive call against that offensive personnel. */
export function defenseFlags(d, s, off) {
  const out = [], fam = getDefFormation(d.formation)?.family || '', late = s.quarter >= 4, w = off?.type === 'run' || off?.type === 'pass' ? wrs(off) : null;
  const deepMen = Object.values(d.assign).filter((a) => /^zone:deep/.test(a)).length;
  const lastSnaps = s.clock <= 25 && (late ? s.lead < 0 : s.quarter === 2) && s.yl < 90;
  if (/Prevent/.test(fam) && s.toGo <= 3 && !lastSnaps) out.push('prevent on short yardage');
  if (/Prevent|Quarter/.test(fam) && s.yl >= 90) out.push('prevent / quarter at the goal line');
  if (fam === 'Goal' && s.toGo > 2 && s.yl < 95) out.push('goal-line defense in the field');
  if (w !== null && w >= 4 && cbs(d) < 3) out.push('under 3 corners vs 4 receivers');
  if (w === 3 && cbs(d) < 3 && s.toGo > 2 && s.yl < 95) out.push('base defense vs 3 receivers');
  if (w !== null && w <= 1 && cbs(d) >= 4 && !lastSnaps && s.toGo < 15 && !(s.down >= 3 && s.toGo >= 7)) out.push('dime vs heavy personnel');
  if (lastSnaps && !deepMen) out.push('nobody deep on the last snaps');
  if (s.down >= 3 && s.toGo >= 15 && safeties(d) < 2) out.push('no safeties on 3rd and 15');
  if (s.down >= 3 && s.toGo <= 1 && deepMen >= 4 && !lastSnaps) out.push('four deep on 3rd and 1');
  return out;
}

export const suggest = (m, side, rng, opts) => PC.suggestPlays(m, side === 'offense' ? m.possession : 1 - m.possession, rng, opts);
export function suggestionFlags(list, s, side) {
  const out = list.flatMap((p) => (side === 'offense' ? offenseFlags(p, s) : defenseFlags(p, s, null)));
  if (list.length < 3) out.push('fewer than three ideas');
  if (new Set(list.map((p) => p.name)).size < list.length) out.push('the same name twice');
  if (side === 'offense' && list.length > 1 && new Set(list.map((p) => (p.type === 'run' ? p.concept : kindOf(p)))).size < 2) out.push('three times the same idea');
  if (side === 'offense' && s.down >= 3 && !list.some((p) => p.type === 'pass' ? depths(p).some((d) => d >= Math.min(s.toGo, 18)) : s.toGo <= 4)) out.push('no idea that gets the yards');
  return out;
}

// ---- tallies ----
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const tally = () => ({ n: 0, k: {}, form: {}, y: 0, gun: 0, names: {} });
const inc = (o, k, v = 1) => { o[k] = (o[k] || 0) + v; };
const top = (o, n = 4) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
const mix = (o, n, k = 4) => top(o, k).map(([a, b]) => `${a} ${pct(b, n)}`).join(' ');

function runGrid(N, full) {
  const rng = new RNG(7), rngD = new RNG(8), rngS = new RNG(9);
  const rows = new Map(), flags = { offense: {}, defense: {}, 'suggested offense': {}, 'suggested defense': {} }, totals = { offense: 0, defense: 0, 'suggested offense': 0, 'suggested defense': 0 };
  const note = (side, list, s, name) => { totals[side]++; for (const f of list) { const e = (flags[side][f] ||= { n: 0, ex: `${s.down}&${s.toGo} at ${s.yl}, lead ${s.lead}, ${s.when}, ${s.to} TO: ${name}` }); e.n++; } };
  for (const s of grid()) {
    const m = matchAt(s);
    const key = full ? `${s.when} ${s.down}&${s.toGo} @${s.yl} ${s.lead > 0 ? '+' : ''}${s.lead} to${s.to}` : `${s.when} ${s.down}&${s.toGo} ${s.lead > 0 ? 'ahead' : s.lead < 0 ? 'behind' : 'tied'}`;
    const r = rows.get(key) || { o: tally(), d: tally(), so: tally() }; rows.set(key, r);
    for (let i = 0; i < N; i++) {
      const p = PC.chooseOffense(m, 0, rng), k = kindOf(p);
      r.o.n++; inc(r.o.k, k);
      note('offense', offenseFlags(p, s), s, p.id);
      if (/^st_/.test(p.id)) continue;
      r.o.y += expYards(p); inc(r.o.k, 'snap'); if (isGun(p)) r.o.gun++; inc(r.o.form, getOffFormation(p.formation).family);
      const d = PC.chooseDefense(m, 1, rngD, 0.2, p);
      r.d.n++; inc(r.d.form, getDefFormation(d.formation).family); if (pressureOf(d).rushers >= 5) inc(r.d.k, 'blitz'); if (d.coverage === 'man') inc(r.d.k, 'man');
      note('defense', defenseFlags(d, s, p), s, `${d.id} vs ${wrs(p)} WR`);
    }
    for (const side of ['offense', 'defense']) for (let i = 0; i < Math.max(1, N / 10); i++) {
      const list = suggest(m, side, rngS);
      note('suggested ' + side, suggestionFlags(list, s, side), s, list.map((p) => p.id).join(' + '));
      if (side === 'offense') for (const p of list) { r.so.n++; inc(r.so.k, kindOf(p)); }
    }
  }
  console.log('situation                      run% quick drop  pa scrn deep | gun% exp yds | punt fg other | formations                        || defense: blitz man fronts                || suggested');
  for (const [key, { o, d, so }] of rows) {
    const c = o.k.snap || 0, g = (k) => String(pct(o.k[k] || 0, c)).padStart(4), st = o.n - c;
    console.log(`${key.padEnd(30)} ${g('run')} ${g('quick')} ${g('dropback')} ${g('pa')} ${g('screen')} ${g('deep')} | ${String(pct(o.gun, c)).padStart(4)} ${(c ? o.y / c : 0).toFixed(1).padStart(7)} | ${String(pct(o.k.punt || 0, o.n)).padStart(4)} ${String(pct(o.k.fg || 0, o.n)).padStart(3)} ${String(pct(st - (o.k.punt || 0) - (o.k.fg || 0), o.n)).padStart(4)} | ${mix(o.form, c, 3).padEnd(34)}|| ${String(pct(d.k.blitz || 0, d.n)).padStart(4)} ${String(pct(d.k.man || 0, d.n)).padStart(4)} ${mix(d.form, d.n).padEnd(38)}|| ${mix(so.k, so.n)}`);
  }
  console.log('\nFLAGS (calls flagged / calls sampled, first example)');
  let bad = 0;
  for (const [side, f] of Object.entries(flags)) { console.log(` ${side} (${totals[side]} sampled)`); for (const [name, e] of Object.entries(f).sort((a, b) => b[1].n - a[1].n)) { bad += e.n; console.log(`   ${String(e.n).padStart(6)} ${((100 * e.n) / totals[side]).toFixed(2)}%  ${name}   e.g. ${e.ex}`); } }
  return bad;
}

/** Calls over full CPU games. */
function runGames(G) {
  const o = {}, d = {}, names = [], ids = new Set(), play = {};
  let snaps = 0;
  for (let g = 0; g < G; g++) {
    const s = new GameSession({ teams: [teams[(g * 5) % 32], teams[(g * 11 + 7) % 32]], settings: { quarterMinutes: 15, accelClock: 20 }, humanTeam: null, seed: 1 + g * 977, fast: true });
    const m = s.match, seen = [{}, {}];
    for (let t = 0, last = null; s.state !== 'over' && t < 432000; t++) {
      s.tick(STEP, null);
      if (s.state !== 'live' || s.sim === last) continue;
      last = s.sim;
      const p = last.offPlay, q = last.defPlay;
      if (last.isKick || m.phase !== 'scrimmage' || p.fake || /^st_/.test(p.id)) continue;
      snaps++; ids.add(p.id); inc(seen[m.possession], p.name.replace(/^Motion /, ''));
      const kind = kindOf(p), run = p.type === 'run', c = (k, yes) => { const e = (o[k] ||= [0, 0]); e[1]++; if (yes) e[0]++; };
      const normal = !(m.inTwoMinutes || (m.quarter >= 4 && m.clock < 360));
      c('pass, all snaps [57]', !run);
      if (m.down === 1 && m.toGo === 10 && normal) c('pass, 1st and 10 [50]', !run);
      if (m.down === 2 && normal) c('pass, 2nd down [58]', !run);
      if (m.down === 3 && m.toGo >= 7) c('pass, 3rd and 7+ [90]', !run);
      if (m.down === 3 && m.toGo >= 3 && m.toGo < 7) c('pass, 3rd and 3-6 [85]', !run);
      if (m.down >= 3 && m.toGo < 2) c('run, 3rd / 4th and 1 [65]', run);
      if (m.yardLine >= 97) c('run, inside the 3 [55-60]', run);
      if (!run) { c('play action, of passes [20-25]', p.pa); c('screens, of passes [8-10]', p.screen); c('deep shots, of passes [12-18]', kind === 'deep'); c('quick game, of passes [25-35]', kind === 'quick'); }
      c('shotgun / pistol [65+]', isGun(p)); c('empty backfield [5-8]', isEmpty(p));
      c('3+ receivers [65-70]', wrs(p) >= 3);
      const dc = (k, yes) => { const e = (d[k] ||= [0, 0]); e[1]++; if (yes) e[0]++; };
      dc('nickel or lighter [65-70]', cbs(q) >= 3 && !/Goal/.test(getDefFormation(q.formation).family)); dc('dime or lighter [10-20]', cbs(q) >= 4); dc('5+ rushers [22-28]', pressureOf(q).rushers >= 5); dc('man coverage [30-40]', q.coverage === 'man');
      dc('under 3 corners vs 4+ receivers [0]', cbs(q) < 3 && wrs(p) >= 4); dc('2+ safeties [97]', safeties(q) >= 2 || lbs(q) < 0);
    }
    for (const t of seen) names.push(Math.max(...Object.values(t)));
  }
  console.log(`\nOVER ${G} GAMES (${snaps} snaps, rough pro number in brackets)`);
  for (const [k, [a, b]] of [...Object.entries(o), ...Object.entries(d)]) console.log(`  ${k.padEnd(40)} ${pct(a, b)}%  (${b})`);
  console.log(`  different plays used: ${ids.size} of ${snaps} snaps; most calls of one play name by a team in a game: avg ${(names.reduce((a, b) => a + b, 0) / names.length).toFixed(1)}, worst ${Math.max(...names)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k, v) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : v; };
  if (arg('grid', 1)) runGrid(arg('n', 20), process.argv.includes('--full'));
  const G = arg('games', 6);
  if (G) runGames(G);
}
