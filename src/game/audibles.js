// Pre-snap audibles and hot routes. Pure logic: the session asks for the options and swaps plays;
// the HUD only draws them.
import { pressureOf } from '../data/pressure.js';
import { listOffPlays, listDefPlays, mirrorOffPlay, getOffFormation, playId, formationId } from '../data/playbook.js';
import { playTags } from '../ai/playcaller.js';

const baseId = (id) => id.replace(/__flip$/, '');
const baseFormation = (f) => f.replace(/__flip$/, '');

// Audible packages (Playbook → Audibles): the user's own A / B / X / Y picks per formation, for offense and defense.
// The UI loads them from localStorage and registers them here, so this module stays pure.
let PACKAGES = { off: {}, def: {} };
export function setAudiblePackages(p) {
  const side = (s) => Object.fromEntries(Object.entries(s || {}).map(([f, pk]) => [formationId(f), Object.fromEntries(Object.entries(pk || {}).map(([b, id]) => [b, playId(id)]))]));
  PACKAGES = { off: side(p?.off), def: side(p?.def) };
}
export const audiblePackages = () => PACKAGES;
const AUD_BTNS = ['A', 'B', 'X', 'Y'];

/** The user's package for a formation as audible options (null if none set). */
function packageOptions(side, formation, current, view, list) {
  const pk = PACKAGES[side]?.[formation];
  if (!pk) return null;
  const out = [];
  for (const btn of AUD_BTNS) {
    const p = pk[btn] && list.find((x) => baseId(x.id) === pk[btn]);
    if (p && baseId(p.id) !== baseId(current.id)) out.push({ btn, label: p.name, play: view(p) });
  }
  return out.length ? out : null;
}

/** Offensive audibles from the current formation: A quick, B deep, X run left, Y run right, RB flip (or the user's package). */
export function offenseAudibles(play) {
  const flipped = /__flip$/.test(play.id);
  const view = (p) => (flipped ? mirrorOffPlay(p) : p);
  const flip = { btn: 'RB', label: 'Flip play', play: flipped ? listOffPlays().find((p) => p.id === baseId(play.id)) : mirrorOffPlay(play) };
  const mine = packageOptions('off', baseFormation(play.formation), play, view, listOffPlays());
  if (mine) return [...mine, flip].filter((o) => o.play);
  const same = listOffPlays().filter((p) => !p.custom && p.formation === baseFormation(play.formation) && baseId(p.id) !== baseId(play.id));
  const passes = same.filter((p) => p.type === 'pass');
  const runs = same.filter((p) => p.type === 'run').map(view);
  const pick = (list, ok) => list.find(ok) || list[0] || null;
  const taken = new Set();
  const take = (p) => { if (p) taken.add(p.id); return p; };
  const quick = take(pick(passes, (p) => playTags(p).quick));
  const deep = take(pick(passes.filter((p) => !taken.has(p.id)), (p) => playTags(p).deep || p.pa) || pick(passes.filter((p) => !taken.has(p.id)), () => true));
  const runL = take(pick(runs, (p) => p.run.side < 0));
  const runR = take(pick(runs.filter((p) => !taken.has(p.id)), (p) => p.run.side > 0));
  const out = [
    { btn: 'A', label: 'Quick pass', play: quick && view(quick) },
    { btn: 'B', label: 'Deep shot', play: deep && view(deep) },
    { btn: 'X', label: 'Run left', play: runL },
    { btn: 'Y', label: 'Run right', play: runR },
    { btn: 'RB', label: 'Flip play', play: flipped ? listOffPlays().find((p) => p.id === baseId(play.id)) : mirrorOffPlay(play) },
  ];
  return out.filter((o) => o.play);
}

/** Defensive audibles from the current formation: A zone, B man, X blitz, Y deep shell. */
export function defenseAudibles(play) {
  const mine = packageOptions('def', play.formation, play, (p) => p, listDefPlays());
  if (mine) return mine;
  const same = listDefPlays().filter((p) => !p.custom && p.formation === play.formation && p.id !== play.id);
  const blitz = (p) => /blitz|fire|cover-?0|double_a/i.test(p.id);
  const deep = (p) => /cover4|quarters|cover6|prevent|tampa|cover2(?!_man)/i.test(p.id);
  const taken = new Set();
  const take = (list) => { const p = list.find((x) => !taken.has(x.id)); if (p) taken.add(p.id); return p; };
  const out = [
    { btn: 'A', label: 'Zone', play: take(same.filter((p) => p.coverage === 'zone' && !blitz(p) && !deep(p))) },
    { btn: 'B', label: 'Man', play: take(same.filter((p) => p.coverage === 'man' && !blitz(p))) },
    { btn: 'X', label: 'Blitz', play: take(same.filter(blitz)) },
    { btn: 'Y', label: 'Deep shell', play: take(same.filter(deep)) },
  ];
  return out.filter((o) => o.play);
}

/** A phone's defense audible: always three bets a new player can read, from this formation or the closest one that has it. */
export function defenseBets(play) {
  const blitz = (p) => /blitz|fire|cover-?0|double_a/i.test(p.id);
  const bets = [
    ['Blitz: rush the passer', blitz],
    ['Tight: stop short passes', (p) => p.coverage === 'man' && !blitz(p) && pressureOf(p).rushers <= 4],
    ['Deep: stop the long ball', (p) => !blitz(p) && /cover-?4|quarters|cover-?6|prevent|tampa|cover-?2(?![-_]man)/i.test(p.id)],
  ];
  const family = (p, n) => p.formation.split('-').slice(0, n).join('-');
  const far = (p) => (p.formation === play.formation ? 0 : family(p, 2) === family(play, 2) ? 1 : family(p, 1) === family(play, 1) ? 2 : 3);
  const pool = listDefPlays().filter((p) => !p.custom && p.id !== play.id).sort((a, b) => far(a) - far(b));
  return bets.map(([label, fits], i) => ({ btn: 'ABX'[i], label, play: pool.find(fits) })).filter((o) => o.play);
}

// Pass protection calls (LB at the line on offense): slide the line, keep the backs and tight ends in, or send
// everyone out. `play.prot` = 'left' | 'right' (blocking.js / offense.js assignProtection reads it).
export const PROTECTION_CALLS = [
  { btn: 'A', key: 'left', label: 'Slide left' },
  { btn: 'B', key: 'right', label: 'Slide right' },
  { btn: 'X', key: 'max', label: 'Max protect (backs and TEs stay in)' },
  { btn: 'Y', key: 'out', label: 'Everyone out (backs and TEs release)' },
  { btn: 'LT', key: 'reset', label: 'Reset' },
];

/** A copy of the pass play with a protection call applied (reset returns the play as called). */
export function protectCall(play, key) {
  const base = play.protFrom || play;
  if (key === 'reset' || play.type !== 'pass') return base;
  const out = { ...play, protFrom: base };
  if (key === 'left' || key === 'right') { out.prot = key; return out; }
  const f = getOffFormation(play.formation) || getOffFormation(play.formation.replace(/__flip$/, ''));
  const helpers = (f?.players || []).filter((p) => ['HB', 'FB', 'TE'].includes(p.p));
  const routes = { ...play.routes };
  let read = [...(play.read || [])];
  for (const h of helpers) {
    const r = routes[h.s];
    if (key === 'max' && r && r !== 'block' && read.filter((s) => s !== h.s).length) { routes[h.s] = 'block'; read = read.filter((s) => s !== h.s); }
    if (key === 'out' && (!r || r === 'block' || r === 'stalk')) {
      routes[h.s] = h.p === 'TE' ? 'flat' : 'swing';
      read.push(h.s);
    }
  }
  return { ...out, routes, read, protKey: key };
}

// Hot routes: stick direction relative to the receiver.
export const HOT_ROUTES = { up: 'go', down: 'hitch', in: 'slant', out: 'quick_out', block: 'block' };

/** A copy of `play` with one receiver's route changed (the QB looks there first). */
export function hotRoute(play, slot, route) {
  const routes = { ...play.routes, [slot]: route };
  const read = route === 'block' ? (play.read || []).filter((s) => s !== slot) : [slot, ...(play.read || []).filter((s) => s !== slot)];
  return { ...play, routes, read, hot: { ...(play.hot || {}), [slot]: route } };
}

// Defensive coverage adjustments (LB at the line): corners press or play off, leverage inside or outside.
export const COVERAGE_CALLS = [
  { btn: 'A', key: 'press', label: 'Press', set: { cover: 'press' } },
  { btn: 'B', key: 'off', label: 'Play off', set: { cover: 'off' } },
  { btn: 'X', key: 'in', label: 'Shade inside', set: { shade: 'in' } },
  { btn: 'Y', key: 'out', label: 'Shade outside', set: { shade: 'out' } },
  { btn: 'RB', key: 'disguise', label: 'Disguise the shell', set: { disguise: true } },
  { btn: 'RT', key: 'bracket', label: 'Bracket their best receiver', set: { bracket: true } },
  { btn: 'LS', key: 'bail', label: 'Press-bail (show press, bail at the snap)', set: { cover: 'bail' } },
  // Global coverage depth / attitude on the D-pad (Dec 2026, the owner's reference): defense.js zone / man / reactionDelay.
  { btn: 'Up', glyph: '▲', key: 'over', label: 'Play over the top (deeper, give up short)', set: { depth: 'over' } },
  { btn: 'Down', glyph: '▼', key: 'under', label: 'Sit underneath (tighter, risk deep)', set: { depth: 'under' } },
  { btn: 'Right', glyph: '▶︎', key: 'aggressive', label: 'Aggressive (jump throws, bite on fakes)', set: { aggr: 'aggressive' } },
  { btn: 'Left', glyph: '◀︎', key: 'conservative', label: 'Conservative (keep it in front)', set: { aggr: 'conservative' } },
  { btn: 'LT', key: 'reset', label: 'Reset', set: null },
];

export const DISGUISE_RATE = 0.25;
/** Share of CPU disguises that hold the shown shell for a beat after the snap (defense.js `rotateHold`). */
export const DELAY_RATE = 0.4;

// Front calls (defense RB at the line): line splits and linebacker / safety depth.
export const FRONT_CALLS = [
  { btn: 'A', key: 'pinch', label: 'Pinch the line (stop inside runs)', set: { front: 'pinch' } },
  { btn: 'B', key: 'spread', label: 'Spread the line (contain the edge)', set: { front: 'spread' } },
  { btn: 'X', key: 'blitz', label: 'Show blitz (more sacks, weak outside)', set: { show: 'blitz' } },
  { btn: 'Y', key: 'crowd', label: 'Crowd the line (stop the run, thin coverage)', set: { show: 'crowd' } },
  { btn: 'RT', key: 'sim', label: 'Simulated pressure (show 7-8, rush 4-5 from anywhere)', set: { show: 'sim' } },
  // Tell the defense what to expect (Dec 2026, the owner's reference): defense.js assignDefense `defAdj.expect`.
  { btn: 'Up', glyph: '▲', key: 'scramble', label: 'Expect a scramble (a backer spies the QB)', set: { expect: 'scramble', spy: true } },
  { btn: 'Down', glyph: '▼', key: 'screen', label: 'Expect a screen (backers on the backs, ends stay home)', set: { expect: 'screen' } },
  { btn: 'Left', glyph: '◀︎', key: 'short', label: 'Expect short passes (sit underneath, jump routes)', set: { expect: 'short', depth: 'under', aggr: 'aggressive' } },
  { btn: 'Right', glyph: '▶︎', key: 'house', label: 'Bring the house (every backer blitzes)', set: { expect: 'house' } },
  { btn: 'LT', key: 'reset', label: 'Reset front', set: { front: null, show: null, expect: null, spy: null } },
];

/** The CPU defense's coverage call for a play: man coverage presses more often than zone. */
/** The CPU has seen this play too often: line up for its kind (a run in the box, a deep pass over the top, anything else squatting underneath). */
export function keyOn(play) {
  if (play.type === 'run') return { show: 'crowd', front: 'pinch' };
  return playTags(play).deep ? { depth: 'over', cover: 'off' } : { depth: 'under', aggr: 'aggressive' };
}

export function cpuCoverageCall(defPlay, rng, m = null) {
  if (!defPlay || /^st_/.test(defPlay.id)) return null;
  const r = rng.next();
  let call = defPlay.coverage === 'man' ? (r < 0.3 ? { cover: 'press' } : r < 0.42 ? { cover: 'off' } : null)
    : (r < 0.12 ? { cover: 'press' } : r < 0.27 ? { cover: 'off' } : null);
  // About a quarter of snaps the CPU disguises its safety shell.
  if (rng.next() < DISGUISE_RATE) call = { ...call, disguise: true, delay: rng.next() < DELAY_RATE };
  // Fronts by situation: short yardage pinches and crowds, obvious passing downs spread the rush.
  if (m && m.phase === 'scrimmage') {
    const f = rng.next();
    if (m.toGo <= 2 && f < 0.6) call = { ...call, front: 'pinch', show: f < 0.35 ? 'crowd' : null };
    else if (m.toGo >= 3 && m.toGo <= 6 && f < 0.25) call = { ...call, front: 'spread' };
    else if (/blitz|fire|cover-?0/i.test(defPlay.id) ? f < 0.3 : f < 0.06) call = { ...call, show: 'blitz' };
    // Depth / attitude: long yardage sits back over the top and plays it safe; short yardage squats underneath.
    const g = rng.next();
    if (m.toGo >= 10 && g < 0.45) call = { ...call, depth: 'over', aggr: g < 0.2 ? 'conservative' : null };
    else if (m.toGo <= 3 && g < 0.35) call = { ...call, depth: 'under', aggr: g < 0.15 ? 'aggressive' : null };
    else if (m.down >= 3 && m.toGo >= 5 && f < 0.2) call = { ...call, show: 'sim' };
    // Their best receiver on a passing down: double him now and then; corners sometimes show press and bail.
    if (m.down >= 2 && m.toGo >= 6 && rng.next() < 0.12) call = { ...call, bracket: true };
    if (call?.cover === 'press' && rng.next() < 0.25) call = { ...call, cover: 'bail' };
    // JH1: a weak-armed QB can't punish press over the top: crowd his receivers more.
    const ot = m.teams?.[m.possession], oqb = ot?.roster?.find((p) => p.id === ot.depth?.QB?.[0]);
    if ((oqb?.ratings?.throwPower ?? 99) < 80 && !call?.cover && rng.next() < 0.25) call = { ...call, cover: 'press' };
    // FE8: protecting a lead in the two-minute drill (playcaller.js `prevent`) keeps everything in front: deep over the top,
    // no squatting on routes, no press.
    if (/prevent/i.test(defPlay.id) || (m.inTwoMinutes && m.score[1 - m.possession] - m.score[m.possession] >= 4)) call = { ...call, depth: 'over', aggr: 'conservative', cover: 'off', show: null, front: 'spread' };
  }
  return call;
}

// Defensive hot routes (Y at the line, on the defender you control): a new assignment for that one player.
export const DEF_HOT = [
  { btn: 'A', key: 'blitz', label: 'Blitz' },
  { btn: 'X', key: 'spy', label: 'QB spy' },
  { btn: 'Y', key: 'hook', label: 'Hook zone' },
  { btn: 'B', key: 'deep', label: 'Deep zone' },
  { btn: 'RB', key: 'flat', label: 'Flat zone' },
];

/** A copy of the defensive play with `slot` reassigned; `lat` (offense frame) picks the side for flat/hook zones. */
export function defHotRoute(play, slot, key, lat = 0) {
  const side = lat < 0 ? 'l' : 'r';
  const assign = key === 'blitz' ? 'blitz' : key === 'spy' ? 'spy' : key === 'deep' ? 'zone:deep_middle'
    : key === 'flat' ? `zone:flat_${side}` : Math.abs(lat) > 3 ? `zone:hook_${side}` : 'zone:hook_middle';
  return { ...play, assign: { ...play.assign, [slot]: assign }, dhot: { ...(play.dhot || {}), [slot]: assign } };
}

/** Default audible picks for a formation (what the menu shows without a package): { A, B, X, Y } play ids. */
export function defaultPackage(side, formation) {
  const play = side === 'off' ? listOffPlays().find((p) => p.formation === formation && !p.custom) : listDefPlays().find((p) => p.formation === formation && !p.custom);
  if (!play) return {};
  const saved = PACKAGES[side][formation];
  delete PACKAGES[side][formation];
  // The auto picks exclude the current play, so build them from a play that isn't one of them.
  const opts = side === 'off' ? offenseAudibles({ ...play, id: '__none__' }) : defenseAudibles({ ...play, id: '__none__' });
  if (saved) PACKAGES[side][formation] = saved;
  return Object.fromEntries(opts.filter((o) => AUD_BTNS.includes(o.btn)).map((o) => [o.btn, baseId(o.play.id)]));
}

// The defense's pre-snap menus (Dec 2026, the owner's controller layout): LT global coverage, RB defensive keys, LB custom
// adjustments (coverage technique, then the line), RS click the pre-play menu. They reuse the calls above.
const isGlyph = (o) => !!o.glyph;
export const GLOBAL_CALLS = [...COVERAGE_CALLS.filter(isGlyph), { btn: 'A', key: 'reset', label: 'Reset', set: { depth: null, aggr: null } }];
export const KEY_CALLS = [...FRONT_CALLS.filter(isGlyph), { btn: 'A', key: 'reset', label: 'Reset', set: { expect: null, spy: null } }];
export const CUSTOM_CALLS = [
  { btn: 'A', label: 'Coverage (press, shade, disguise, bracket)', sub: COVERAGE_CALLS.filter((o) => !isGlyph(o) && o.key !== 'reset'), title: 'Coverage' },
  { btn: 'X', label: 'Line and linebackers (pinch, spread, show blitz)', sub: FRONT_CALLS.filter((o) => !isGlyph(o) && o.key !== 'reset'), title: 'Front' },
];
export const DEF_PREPLAY = [{ btn: 'A', key: 'reset', label: 'Reset every adjustment', set: null }];

/** Defense X: the other plays from this formation (up to four). */
export function defenseFormationAudibles(play) {
  const used = new Set(defenseAudibles(play).map((o) => o.play.id));
  const same = listDefPlays().filter((p) => !p.custom && p.formation === play.formation && p.id !== play.id);
  const pick = [...same.filter((p) => !used.has(p.id)), ...same.filter((p) => used.has(p.id))].slice(0, 4);
  return pick.map((p, i) => ({ btn: ['A', 'B', 'X', 'Y'][i], label: p.coverage === 'man' ? 'Man' : 'Zone', play: p }));
}
