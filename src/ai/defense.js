import { clamp } from '../core/math.js';
import { HALF_WIDTH } from '../core/constants.js';
import { seek, stop } from '../sim/movement.js';
import { DIVE_REACH, diveSpeed, startMove } from '../sim/tackling.js';
import { ZONES } from './zones.js';

const DEF_TASKS = new Set(['rush', 'man', 'zone', 'spy', 'pursue', 'ball', 'bracket']);

/**
 * Match man defenders to receivers. Rules in the play (man:L1, man:RB, ...) are hints; anyone
 * whose hint doesn't resolve sensibly is matched to the nearest uncovered receiver by alignment. Two men the call gives
 * the same receiver double him, once nobody else is left open (the second one in the map is the man over the top).
 * Returns Map(defenderId -> receiver).
 */
export function matchMan(sim) {
  const assign = sim.defPlay.assign || {};
  const sets = sim.receiverSets();
  const pick = (rule) => {
    if (rule === 'RB') return sets.backs[0];
    if (rule === 'TE') return sets.TE[0];
    const k = rule[0], n = parseInt(rule.slice(1), 10);
    if (k === 'L') return sets.L[n - 1];
    if (k === 'R') return sets.R[n - 1];
    return null;
  };
  const lat = (p) => sim.toLocal(p.x, p.z).lat;
  const out = new Map();
  const covered = new Set();
  // Safeties last: in a double the corner / nickel is the man underneath.
  const manDefs = sim.defense().filter((d) => (assign[d.slot] || '').startsWith('man:')).sort((a, b) => SAFETIES.has(a.slot) - SAFETIES.has(b.slot));
  const doubler = (d) => {
    const r = pick(assign[d.slot].slice(4));
    return !!r && manDefs.some((o) => o !== d && assign[o.slot] === assign[d.slot] && out.get(o.id) === r);
  };
  const pending = [];
  for (const d of manDefs) {
    const r = pick(assign[d.slot].slice(4));
    const homeLat = d.at ? d.at[1] : lat(d);
    if (r && !covered.has(r.id) && Math.abs(lat(r) - homeLat) < 14) { out.set(d.id, r); covered.add(r.id); }
    else pending.push(d);
  }
  // Greedy nearest matching for the rest. DBs prefer split receivers, LBs prefer backs/TEs.
  const isDB = (d) => ['LCB', 'RCB', 'NB', 'DB', 'DC', 'FS', 'SS'].includes(d.slot);
  const pairs = [];
  for (const d of pending) for (const r of sets.elig) {
    if (covered.has(r.id)) continue;
    const back = sets.backs.includes(r) || r.pos === 'TE';
    let cost = Math.abs(lat(r) - (d.at ? d.at[1] : lat(d)));
    if (isDB(d) && back) cost += 6;
    if (!isDB(d) && !back) cost += 6;
    if (doubler(d)) cost += 100; // he only leaves the double when nobody else can take the open man
    pairs.push({ d, r, cost });
  }
  pairs.sort((a, b) => a.cost - b.cost);
  const done = new Set();
  for (const { d, r } of pairs) {
    if (done.has(d.id) || covered.has(r.id)) continue;
    out.set(d.id, r); covered.add(r.id); done.add(d.id);
  }
  for (const d of pending) if (!done.has(d.id) && doubler(d)) out.set(d.id, pick(assign[d.slot].slice(4)));
  return out;
}

/** Is he the second man on his receiver (over the top of a double)? */
export const overTop = (man, d) => man.has(d.id) && [...man].find(([, r]) => r === man.get(d.id))[0] !== d.id;

const CB_SLOTS = new Set(['LCB', 'RCB', 'NB', 'DB', 'DC']);

/** Corner depth for the pre-snap coverage call: press (1 yd), off (8 yds) or the play's default. */
function cbDepth(sim, def) {
  const c = sim.defAdj?.cover;
  return c === 'press' || c === 'bail' ? 1.1 : c === 'off' ? Math.max(def, 8) : def;
}

/**
 * Pre-snap: man defenders walk out to line up on their receiver. With `walk` (seconds) they move
 * toward that spot at a jog instead of jumping there, and keep their man (following motion).
 */
export function alignMan(sim, walk = 0) {
  const manPlay = sim.defPlay.coverage === 'man' || Object.values(sim.defPlay.assign || {}).some((a) => a.startsWith('man:'));
  if (!manPlay) { if (!walk) alignCorners(sim); return; }
  const m = walk && sim.manMatch ? sim.manMatch : matchMan(sim);
  sim.manMatch = m;
  for (const d of sim.defense()) {
    const r = sim.players[m.get(d.id)?.id];
    if (!r || (walk && (d.disguised || d.userMoved))) continue;
    const rl = sim.toLocal(r.x, r.z);
    const back = rl.down < -2.5;
    const isCB = CB_SLOTS.has(d.slot);
    let depth, shade;
    if (overTop(m, d)) { depth = Math.max(10, d.at[0]); shade = -2; }
    else if (back) { depth = Math.max(4, d.at[0]); shade = 0; }
    else if (isCB) { depth = cbDepth(sim, Math.abs(rl.lat) > 10 ? 6 : 5); shade = Math.abs(rl.lat) > 10 ? 0.8 : -0.8; }
    else { depth = 4.5; shade = -0.8; }
    const latOut = rl.lat + Math.sign(rl.lat || 1) * shade;
    const w = sim.toWorld(depth, back ? rl.lat * 0.5 : latOut);
    const tz = Math.max(-25.5, Math.min(25.5, w.z));
    if (!walk) { d.x = w.x; d.z = tz; continue; }
    const dx = w.x - d.x, dz = tz - d.z, dl = Math.hypot(dx, dz);
    const step = Math.min(dl, 6.5 * walk);
    if (dl > 1e-3) { d.x += (dx / dl) * step; d.z += (dz / dl) * step; }
  }
  if (!walk) alignCorners(sim, true);
}

const SAFETIES = new Set(['FS', 'SS']);
const ENDS = new Set(['LE', 'RE']), TACKLES = new Set(['LDT', 'RDT', 'DT', 'NT']), BACKERS = new Set(['LOLB', 'MLB', 'ROLB', 'LILB', 'RILB', 'WLB', 'SLB']);

const BLITZ_DBS = new Set(['NB', 'DB', 'DC', 'FS', 'SS']);
/**
 * Nickel / dime / safety blitzers line up near the line (the owner: from depth they never got home):
 * 3.5 yds off the ball (2.5 made 16% sacks on these blitzes, 3.5 = 12.5%, from depth 6%), outside the guards, no wider than 7.
 */
export function blitzAlign(sim) {
  if (/^st_/.test(sim.defPlay.id || '')) return;
  const assign = sim.defPlay.assign || {};
  for (const d of sim.defense()) {
    if (!BLITZ_DBS.has(d.slot) || assign[d.slot] !== 'blitz') continue;
    const l = sim.toLocal(d.x, d.z);
    const side = Math.sign(l.lat || 1);
    const lat = side * clamp(Math.abs(l.lat), 3.5, 7);
    const w = sim.toWorld(Math.min(l.down, 3.5), lat);
    d.x = w.x; d.z = clamp(w.z, -25.5, 25.5); d.disguised = false;
  }
}

/**
 * Front calls (defAdj.front / defAdj.show, defense RB at the line): pinch the line inside or spread it wide,
 * walk the linebackers up to show blitz, or crowd the line with safeties and backers in the box.
 */
export function frontAlign(sim) {
  const a = sim.defAdj;
  if (!a || (!a.front && !a.show) || /^st_/.test(sim.defPlay.id || '')) return;
  for (const d of sim.defense()) {
    const l = sim.toLocal(d.x, d.z);
    let down = l.down, lat = l.lat;
    const side = Math.sign(lat || 1);
    if (a.front === 'pinch') { if (ENDS.has(d.slot)) lat -= side * 1.1; else if (TACKLES.has(d.slot)) lat -= side * 0.4; }
    if (a.front === 'spread') { if (ENDS.has(d.slot)) lat += side * 0.3; } // a wider set; the edge-rush effect is in frontBonus
    if (a.show === 'blitz' && BACKERS.has(d.slot)) { down = 2.3; lat *= 0.85; }
    // Simulated pressure: the backers and the strong safety walk up into the line; who comes is anyone's guess.
    if (a.show === 'sim') {
      if (BACKERS.has(d.slot)) { down = 1.6; lat *= 0.8; }
      if (d.slot === 'SS' && !d.disguised) { down = 2.6; lat = clamp(lat, -5.5, 5.5); }
    }
    if (a.show === 'crowd') {
      if (BACKERS.has(d.slot)) down = Math.min(down, 3.2);
      if (SAFETIES.has(d.slot) && !d.disguised) { down = Math.min(down, 7.5); lat = clamp(lat, -6, 6); }
    }
    if (down === l.down && lat === l.lat) continue;
    const w = sim.toWorld(down, lat);
    d.x = w.x; d.z = clamp(w.z, -25.5, 25.5);
  }
}

/**
 * Shed bonus from the front for a defensive lineman (+ helps him): pinched lines win inside runs and lose the
 * edge; spread lines win the edge rush and give up inside runs. Linebackers showing blitz arrive faster.
 */
export function frontBonus(sim, d, pass) {
  const f = sim.defAdj?.front;
  if (!f || d.team !== sim.defIdx) return 0;
  const run = sim.offPlay.type === 'run' && sim.offPlay.run;
  const inside = run && Math.abs(run.aim?.[1] ?? 0) < 3;
  if (f === 'pinch') return run ? (inside ? 5 : -5) : -2;
  if (f === 'spread') return pass ? (ENDS.has(d.slot) ? 9 : 0) : run ? (inside ? -4 : 6) : 0;
  return 0;
}
/** Safeties with a deep job: 0 (cover 0), 1 (one high) or 2 (two high) is the shell the play really plays. */
export function shellOf(defPlay) {
  let n = 0;
  for (const [slot, a] of Object.entries(defPlay.assign || {})) if (SAFETIES.has(slot) && /^zone:deep_/.test(a)) n++;
  return n;
}

/**
 * Disguised coverage (defAdj.disguise): the safeties show the other shell before the snap (two high over a
 * one-high or zero coverage, one high with a safety walked down over a two-high one) and rotate to their real
 * jobs at the snap. Their tasks start from wherever they stand, so the rotation costs a step; the payoff is the
 * QB's read (`d.disguised` in qb.js evaluateTarget).
 */
export function disguiseAlign(sim) {
  sim.disguise = null;
  if (/^st_/.test(sim.defPlay.id || '') || sim.defPlay.fake) return;
  const safeties = sim.defense().filter((d) => SAFETIES.has(d.slot));
  if (safeties.length < 2) return;
  const real = shellOf(sim.defPlay);
  const disguise = !!sim.defAdj?.disguise;
  // Without a disguise the safeties simply show the real shell (cover 0 keeps its man alignment).
  if (!disguise && real === 0) return;
  const shown = !disguise ? Math.min(real, 2) : real >= 2 ? 1 : 2;
  const lat = (d) => sim.toLocal(d.x, d.z).lat;
  const [a, b] = lat(safeties[0]) <= lat(safeties[1]) ? safeties : [safeties[1], safeties[0]];
  const put = (d, down, l) => { const w = sim.toWorld(down, l); d.x = w.x; d.z = clamp(w.z, -25.5, 25.5); d.disguised = disguise; };
  if (shown === 2) { put(a, 12.5, -9.5); put(b, 12.5, 9.5); }
  else {
    // The safety with the shorter real job walks down; the other one sits in the middle of the field.
    const deep = (d) => /^zone:deep_/.test(sim.defPlay.assign?.[d.slot] || '') ? 1 : 0;
    const [high, low] = deep(a) >= deep(b) ? [a, b] : [b, a];
    put(high, 13.5, 0);
    // Not disguised: the low safety stays where the formation (or his man) put him.
    if (disguise) put(low, 6.5, Math.sign(lat(low) || 1) * 4.5);
  }
  if (disguise) sim.disguise = { real, shown, hold: 0 };
  // Delayed rotation (CPU, `defAdj.delay`): the safeties sit in the shown shell for a beat after the snap, the
  // aware ones longer (they still get there), then rotate; the QB's misread lasts that much longer (qb.js `fool`).
  if (disguise && sim.defAdj.delay) for (const d of [a, b]) sim.disguise.hold = Math.max(sim.disguise.hold, d.holdShell = rotateHold(sim.R(d, 'awareness')));
}

/** Seconds a delayed-rotation safety holds the shown shell after the snap: AWR 50 = 0.3, 90 = 0.7. */
export const rotateHold = (awr) => clamp(0.3 + (awr - 50) * 0.01, 0.3, 0.7);

/** Zone corners (and man corners without a man) move to press or off depth. */
function alignCorners(sim, manOnly = false) {
  if (!sim.defAdj?.cover) return;
  for (const d of sim.defense()) {
    if (!CB_SLOTS.has(d.slot) || (manOnly && sim.manMatch?.has(d.id))) continue;
    const l = sim.toLocal(d.x, d.z);
    if (l.down < 3 && sim.defAdj.cover !== 'press') continue;
    const w = sim.toWorld(cbDepth(sim, l.down), l.lat);
    d.x = w.x; d.z = w.z;
  }
}

/**
 * Press coverage at the snap: a corner within reach of a receiver jams him. Win and the receiver's
 * release is slowed (timing routes get late); lose and the corner is a step behind.
 */
function pressJams(sim) {
  if (sim.defAdj?.cover !== 'press') return;
  for (const d of sim.defense()) {
    if (!CB_SLOTS.has(d.slot)) continue;
    let r = null, best = 2.6;
    for (const o of sim.offense()) {
      if (o.task?.type !== 'route') continue;
      const dd = Math.hypot(o.x - d.x, o.z - d.z);
      if (dd < best) { best = dd; r = o; }
    }
    if (!r) continue;
    const edge = (sim.R(d, 'strength') + sim.R(d, 'coverage') - sim.R(r, 'strength') - sim.R(r, 'routeRunning')) * 0.006;
    if (sim.rng.next() < clamp(0.5 + edge + sim.sl(d.team, 'passCoverage') * 0.1, 0.2, 0.8)) { r.speedCap = 0.4; r.recoverAt = 0.55; d.jamWon = true; }
    else { d.speedCap = 0.45; d.recoverAt = 0.6; sim.pressBeat = (sim.pressBeat || 0) + 1; }
  }
}

/** Leverage from the coverage call: man defenders play this far inside (negative = outside) of their man. */
export function leverage(sim) {
  const s = sim.defAdj?.shade;
  return s === 'in' ? 1.4 : s === 'out' ? -0.9 : 0.5;
}

/** Special-teams units caught by a fake (no assignments): the front rushes, everyone else plays zone. */
function fakeKickAssign(sim) {
  // A fake: the return / block unit reads it. The edge men contain, the jammers stay on the gunners, the hold-up man
  // spies the up-back and whoever is deep plays the middle. (They used to all rush or drift: a free 6 yards.)
  const out = {};
  const off = sim.offense();
  const men = new Map();
  for (const d of sim.defense()) {
    const l = sim.toLocal(d.x, d.z);
    if (l.down < 2.5 && Math.abs(l.lat) > 12) {
      // Jammer: cover the nearest gunner.
      let best = null, bd = 1e9;
      for (const o of off) { const k = Math.hypot(o.x - d.x, o.z - d.z); if (k < bd && !men.has(o.id)) { bd = k; best = o; } }
      if (best) { men.set(best.id, d.id); out[d.slot] = `fakeman:${best.id}`; continue; }
    }
    // IH2: a 'safe' punt return call is waiting for the fake: the inside men read it (spy) instead of rushing.
    out[d.slot] = l.down < 2.5 ? (Math.abs(l.lat) >= 4 ? 'contain' : sim.returnScheme === 'safe' ? 'spy' : 'rush') : l.down > 14 ? 'zone:deep_middle' : 'spy';
  }
  return out;
}

/** Resolve the defensive play's assignments against the offense's alignment at the snap. */
export function assignDefense(sim) {
  const assign = sim.defPlay.assign || fakeKickAssign(sim);
  const man = sim.manMatch || matchMan(sim);
  for (const d of sim.defense()) {
    const a = assign[d.slot] || 'zone:hook_middle';
    d.perceived = { x: 0, z: 0 };
    if (a === 'rush' || a === 'blitz') d.task = { type: 'rush', blitz: a === 'blitz' };
    else if (a === 'contain') d.task = { type: 'rush', contain: true };
    else if (a.startsWith('fakeman:')) d.task = { type: 'man', target: +a.slice(8), cushion: 1.5 };
    else if (a.startsWith('man:')) {
      const r = man.get(d.id);
      if (r && overTop(man, d)) d.task = { type: 'bracket', target: r.id, over: true };
      else if (r) d.task = { type: 'man', target: r.id, cushion: Math.max(1, Math.min(7, Math.abs(sim.toLocal(d.x, d.z).down - sim.toLocal(r.x, r.z).down))) };
      else d.task = { type: 'zone', zone: sim.toLocal(d.x, d.z).lat < 0 ? 'hook_l' : 'hook_r' };
    } else if (a.startsWith('zone:')) d.task = { type: 'zone', zone: a.slice(5) };
    else if (a === 'spy') d.task = { type: 'spy' };
    else d.task = { type: 'zone', zone: 'hook_middle' };
  }
  // Edge rushers listed at outside backer (Dec 2026, the owner: an OLB edge like his star rusher kept dropping into coverage). In the
  // fronts where he stays at OLB (3-4 / 3-3-5 looks: the 4-man fronts put him at end, depthChart.js frontLists), he rushes, whatever spot he
  // lines up at (the 3-4 pictures draw him at LE / RE, and those calls dropped him as often as not): he swaps
  // jobs with a backer / DB the call sends after the QB, else a zone drop becomes a rush ~90% of the time (a man assignment stays).
  if (!/^st_/.test(sim.defPlay.id || '')) {
    const edge = (d) => d.pos === 'OLB' && (d.r.passRush ?? 0) >= (d.r.coverage ?? 0) + 12 && (d.r.passRush ?? 0) >= 60;
    for (const d of sim.defense()) {
      if (!edge(d) || d.task.type === 'rush') continue;
      const mate = sim.defense().find((o) => o !== d && o.task.type === 'rush' && o.task.blitz && !edge(o) && /LB|S$|CB/.test(o.slot));
      if (mate) { const t = d.task; d.task = mate.task; mate.task = t; }
      else if (d.task.type === 'zone' && sim.rng.next() < 0.9) d.task = { type: 'rush', blitz: false };
    }
  }
  // A spy on the quarterback (the CPU's answer to a scrambler): the middle linebacker if he isn't rushing.
  if (sim.defAdj?.spy) {
    const lb = sim.defense().filter((d) => /MLB|OLB/.test(d.slot) && d.task?.type !== 'rush').sort((a, b) => (a.slot === 'MLB' ? -1 : 0) - (b.slot === 'MLB' ? -1 : 0))[0];
    if (lb) lb.task = { type: 'spy' };
  }
  const ex = /^st_/.test(sim.defPlay.id || '') ? null : sim.defAdj?.expect;
  if (ex === 'screen') {
    // Backers take the backs man to man wherever they go (a screen to them is covered; the middle is open), ends stay home.
    const backs = sim.offense().filter((o) => ['RB', 'HB', 'FB'].includes(o.slot) || o.slot === 'TE' && sim.toLocal(o.x, o.z).down < -0.5);
    const lbs = sim.defense().filter((d) => BACKERS.has(d.slot) && d.task?.type !== 'rush');
    for (const b of backs) {
      const lb = lbs.sort((x, y) => Math.hypot(x.x - b.x, x.z - b.z) - Math.hypot(y.x - b.x, y.z - b.z)).shift();
      if (lb) lb.task = { type: 'man', target: b.id, cushion: 2.5 };
    }
    for (const d of sim.defense()) if (ENDS.has(d.slot) && d.task?.type === 'rush') d.task.contain = true;
  }
  if (ex === 'house') for (const d of sim.defense()) if (BACKERS.has(d.slot) && d.task?.type !== 'rush' && d.task?.type !== 'spy') d.task = { type: 'rush', blitz: true };
  stunts(sim);
  pressJams(sim);
  // Press-bail: the corners don't jam; they bail at the snap.
  if (sim.defAdj?.cover === 'bail') for (const d of sim.defense()) if (CB_SLOTS.has(d.slot) && (d.task?.type === 'man' || d.task?.type === 'zone')) d.task.bail = 0.5;
  // A bluffed sim look (`bluff`, vs a human offense): nobody extra comes, the walked-up men bail to their drops.
  if (sim.defAdj?.show === 'sim' && !sim.defAdj.bluff && !/^st_/.test(sim.defPlay.id || '')) simPressure(sim);
  // Timed blitz (session.js `blitzTiming`): a blitzer who read the cadence is already moving at the snap.
  for (const d of sim.defense()) if (d.timedBlitz && d.task?.type === 'rush') {
    const qb = sim.bySlot(sim.offIdx, 'QB');
    const dx = (qb?.x ?? d.x - sim.dir) - d.x, dz = (qb?.z ?? d.z) - d.z, l = Math.hypot(dx, dz) || 1;
    d.vx = dx / l * 3; d.vz = dz / l * 3; d.accel *= 1.1;
  }
  if (sim.defAdj?.bracket) bracketStar(sim);
}

/**
 * CE2: a CPU line stunt (~15% of dropbacks, ~30% on 3rd & 6+): an end and the tackle beside him swap lanes. The tackle crashes
 * out into the end's gap, the end loops behind him into the tackle's gap and can't be blocked for a beat (noEngageT), so the line
 * has to pass them off (a guard whose man is taken picks up the looper, passBlock) and a slow pickup is a free rush.
 */
function stunts(sim) {
  if (sim.offPlay.type !== 'pass' || sim.offPlay.screen || sim.kick || /^st_/.test(sim.defPlay.id || '')) return;
  const toGo = sim.firstDownX != null ? (sim.firstDownX - sim.losX) * sim.dir : 10;
  if (sim.rng.next() >= (sim.down >= 3 && toGo >= 6 ? 0.3 : 0.15)) return;
  const [endSlot, tackleSlot] = sim.rng.next() < 0.5 ? ['LE', 'LDT'] : ['RE', 'RDT'];
  const e = sim.defense().find((d) => d.slot === endSlot), t = sim.defense().find((d) => d.slot === tackleSlot);
  const ok = (d) => d && d.task?.type === 'rush' && !d.task.blitz && !sim.isHumanControlled(d);
  if (!ok(e) || !ok(t)) return;
  const el = sim.toLocal(e.x, e.z).lat, tl = sim.toLocal(t.x, t.z).lat;
  // FE9: an aware pair runs it tighter (the crash and the loop come sooner, AWR 50 = 1, 90 = 0.84).
  const k = 1.2 - 0.002 * (sim.R(e, 'awareness') + sim.R(t, 'awareness'));
  t.task.stunt = { crash: true, lat: el, k }; // lat = the lane he is heading for
  e.task.stunt = { crash: false, lat: tl, k };
  // IE1: a line that slid away from the twist has the man-blocking side handle it: the looper is free a beat longer.
  const slide = sim.offPlay.prot === 'left' ? -1 : sim.offPlay.prot === 'right' ? 1 : Math.sign(sim.creepSlide || 0);
  e.noEngageT = slide && slide !== Math.sign(el) ? 0.75 : 0.55;
}

/**
 * Simulated pressure: from the walked-up look, one or two of the backers / the strong safety come and as many
 * linemen drop into the flats, so the offense sees 7-8 at the line, gets 4-5 rushers, from places it didn't expect.
 */
function simPressure(sim) {
  const rng = sim.rng;
  const up = sim.defense().filter((d) => (BACKERS.has(d.slot) || d.slot === 'SS') && d.task?.type !== 'rush');
  const ends = sim.defense().filter((d) => ENDS.has(d.slot) && d.task?.type === 'rush');
  const n = Math.min(up.length, ends.length, 1 + (rng.next() < 0.5 ? 1 : 0));
  for (let i = 0; i < n; i++) {
    const b = up.splice(Math.floor(rng.next() * up.length), 1)[0];
    b.task = { type: 'rush', blitz: true };
    const e = ends.splice(Math.floor(rng.next() * ends.length), 1)[0];
    e.task = { type: 'zone', zone: sim.toLocal(e.x, e.z).lat < 0 ? 'curl_flat_l' : 'curl_flat_r' };
  }
  sim.simPressure = n;
}

/** Bracket: double the offense's best receiver with a safety over the top (or a backer underneath). */
function bracketStar(sim) {
  const recs = sim.offense().filter((o) => o.task?.type === 'route' && /WR|TE/.test(o.pos));
  if (!recs.length) return;
  const val = (r) => sim.R(r, 'routeRunning') + sim.R(r, 'speed') + sim.R(r, 'catching');
  const star = recs.sort((a, b) => val(b) - val(a))[0];
  const sl = sim.toLocal(star.x, star.z);
  const coverMen = sim.defense().filter((d) => d.task && d.task.type !== 'rush' && !(d.task.type === 'man' && d.task.target === star.id));
  const deepOnes = coverMen.filter((d) => SAFETIES.has(d.slot) && /^deep_/.test(d.task.zone || ''));
  // Over the top: the safety on his side, if the shell can spare one; else a backer / nickel underneath.
  let helper = deepOnes.length >= 2 ? deepOnes.sort((a, b) => Math.abs(sim.toLocal(a.x, a.z).lat - sl.lat) - Math.abs(sim.toLocal(b.x, b.z).lat - sl.lat))[0] : null;
  const over = !!helper;
  if (!helper) helper = coverMen.filter((d) => !SAFETIES.has(d.slot) && !CB_SLOTS.has(d.slot) || d.slot === 'NB').sort((a, b) => Math.hypot(a.x - star.x, a.z - star.z) - Math.hypot(b.x - star.x, b.z - star.z))[0];
  if (!helper) return;
  helper.task = { type: 'bracket', target: star.id, over };
  // Somebody has to be on him too: if nobody plays him man, the nearest corner does.
  if (!sim.defense().some((d) => d.task?.type === 'man' && d.task.target === star.id)) {
    const cb = sim.defense().filter((d) => CB_SLOTS.has(d.slot) && d !== helper).sort((a, b) => Math.hypot(a.x - star.x, a.z - star.z) - Math.hypot(b.x - star.x, b.z - star.z))[0];
    if (cb) cb.task = { type: 'man', target: star.id, cushion: 3, under: over };
  }
  sim.bracketOn = star.id;
}

/** The bracket defender: over the top of his man (between him and the goal line), or underneath and inside. */
function bracket(sim, p) {
  const r = sim.players[p.task.target];
  if (!r || r.state !== 'active') { p.task = { type: 'zone', zone: 'hook_middle' }; return; }
  const l = sim.toLocal(r.x, r.z);
  const inside = -Math.sign(l.lat || 1);
  const w = p.task.over ? sim.toWorld(Math.max(l.down + 5, 9), l.lat + inside * 1.2) : sim.toWorld(Math.max(1.5, l.down - 1.5), l.lat + inside * 2);
  seek(p, w.x, w.z, 1, 0.4);
  p.face = { x: r.x, z: r.z };
}

/**
 * The QB is holding it forever (behind the line, no throw yet): the coverage "plasters" its men and the underneath
 * defenders with nobody near them come after him, more of them the longer he waits.
 */
function plaster(sim) {
  const qb = sim.carrier();
  if (!qb || qb.slot !== 'QB' || qb.team !== sim.offIdx || sim.passThrown || sim.qbCrossed || sim.ballLiveRun || sim.offPlay.type !== 'pass') return;
  // A quarterback who keeps the ball and runs around in the backfield (UPDATE 5.1: a human could circle for 30+ s and
  // lose 30 yds a snap): the longer he holds it and the deeper he drifts behind the line, the less his blocks last.
  // Coverage never leaves for him (the owner, Dec 24: run back, everybody comes up, throw it over them): the rushers get loose, and only
  // short zones with nobody near them join in. After 8 s (he's just running round) the rest come one at a time, the deep men last (10 s).
  const depth = (sim.losX - qb.x) * sim.dir, collapse = sim.t > 5.5 || depth > 11, late = sim.t > 7.5 || depth > 16;
  if (collapse) for (const d of sim.players) if (d.engagement?.d === d && d.team !== qb.team && (late || d.engagement.t > 3.5)) sim.breakEngagement(d.engagement);
  if (sim.t < 4.0 && !collapse) return;
  const want = sim.t > 8 ? 11 : late ? 3 : collapse || sim.t > 5 ? 2 : 1;
  let have = 0;
  for (const d of sim.players) if (d.team !== qb.team && d.task?.plaster) have++;
  if (have >= want) return;
  let best = null, bs = 1e9;
  for (const d of sim.players) {
    if (d.team === qb.team || d.engagement || d.state !== 'active' || (d.task?.type !== 'zone' && !(sim.t > 8 && d.task?.type === 'man')) || (sim.t < 10 && ZONES[d.task.zone]?.deep)) continue;
    let near = 99;
    for (const r of sim.players) if (r.team === qb.team && (r.task?.type === 'route' || r.task?.type === 'catch')) near = Math.min(near, Math.hypot(r.x - d.x, r.z - d.z));
    if (near < 4 && sim.t < 8) continue;
    const s = Math.hypot(d.x - qb.x, d.z - qb.z) - near * 0.3;
    if (s < bs) { bs = s; best = d; }
  }
  if (best) best.task = collapse ? { type: 'pursue', at: sim.t, hunt: true, plaster: true } : { type: 'rush', blitz: true, plaster: true };
}

export function runDefenseAI(sim, dt) {
  if ((sim._plasterT = (sim._plasterT || 0) - dt) <= 0) { sim._plasterT = 0.25; plaster(sim); }
  // The quarterback tucks it and runs at the line: the two short-zone men nearest his path step up before he gets there (they used to wait until he was past it).
  const qr = sim.carrier(), run = new Set();
  if (qr?.slot === 'QB' && qr.team === sim.offIdx && sim.offPlay.type === 'pass' && !sim.passThrown && !sim.qbCrossed && sim.t > 0.9 && qr.vx * sim.dir > 3.5 && (sim.losX - qr.x) * sim.dir < 4.5) {
    const at = { x: sim.losX + sim.dir * 2, z: qr.z + qr.vz * 0.6 };
    sim.players.filter((d) => d.team !== qr.team && d.state === 'active' && !d.engagement && (d.task?.type === 'zone' || d.task?.type === 'spy') && !ZONES[d.task.zone]?.deep)
      .map((d) => [Math.hypot(d.x - at.x, d.z - at.z), d]).filter(([k]) => k < 12).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, d]) => run.add(d.id));
  }
  for (const p of sim.players) {
    if (!p.task || !DEF_TASKS.has(p.task.type)) continue;
    if (p.state !== 'active' || p.engagement || p.move) continue;
    p.face = null;
    // React to a thrown ball.
    if (sim.ball.state === 'air' && p.task.type !== 'ball' && p.ballReactAt !== undefined && sim.t >= p.ballReactAt && sim.ball.kind !== 'throwaway') {
      const b = sim.ball;
      const dist = Math.hypot(b.target.x - p.x, b.target.z - p.z);
      const timeLeft = Math.max(0.1, b.T - b.t);
      const canReach = dist < p.maxSpeed * (timeLeft + 0.6);
      const isMyMan = (p.task.type === 'man' || p.task.type === 'bracket') && p.task.target === b.intended;
      // A man defender trailing his receiver has his back to the QB: he stays in phase and only
      // finds the ball in the last moment.
      const rec = sim.players[b.intended];
      const trailing = isMyMan && rec && (rec.x - p.x) * sim.dir > 0.3;
      if (trailing && timeLeft > 0.4) { /* keep running with the receiver */ }
      else if (isMyMan || canReach) {
        // Defenders read the throw rather than knowing the exact spot: error grows with distance.
        let sd = (0.15 + dist * 0.045) * (1.6 - sim.R(p, "awareness") / 100);
        if (sim.difficulty && p.team !== sim.humanTeam) sd *= sim.difficulty.cpuRead ?? 1;
        p.task = { type: 'ball', prev: p.task, err: { x: sim.rng.gauss(0, sd), z: sim.rng.gauss(0, sd) } };
      }
      else if (dist < 22 && p.task.type !== 'rush') p.task = { type: 'ball', prev: p.task, rally: true };
    }
    // Delayed rotation: the safety sits in the shell he showed until his beat is up (a thrown ball or a run past him frees him).
    if (p.holdShell && sim.t < p.holdShell && p.task.type !== 'ball' && !sim.ballLiveRun) { stop(p); continue; }
    // Play action: linebackers and safeties step up to the run fake; less aware players bite longer.
    const flea = sim.offPlay?.trick?.type === 'flea' || sim.offPlay?.trick?.type === 'reverse';
    // A real run gets the same first step from the backers, until the handoff (they used to drop into coverage while the line fired out).
    const runKey = sim.offPlay?.type === 'run' && sim.offPlay.run?.style !== 'draw' && !sim.offPlay.rpo;
    if ((sim.offPlay?.pa || runKey) && sim.ball.state !== 'air' && (p.task.type === 'zone' || p.task.type === 'man' || p.task.type === 'spy') && (flea || !/CB|NB|DB/.test(p.slot))) {
      // Safeties are taught to read their keys first: they bite less than linebackers. A flea flicker's real
      // handoff fools everyone for longer, corners included.
      const safety = p.slot === 'FS' || p.slot === 'SS';
      let bite = safety ? 0.15 + (1 - sim.R(p, 'awareness') / 100) * 0.5 : 0.3 + (1 - sim.R(p, 'awareness') / 100) * 1.0;
      if (sim.defAdj?.aggr) bite *= sim.defAdj.aggr === 'aggressive' ? 1.4 : 0.6; // aggressive defenders fly to the fake
      if (flea) bite = /CB|NB|DB/.test(p.slot) ? bite * 0.3 : bite + 0.1;
      // Seen it already this game: they don't fall for it twice.
      if (sim.cfg.trickSeen) bite *= 0.35;
      if (sim.t < bite || (runKey && !safety)) {
        const l = sim.toLocal(p.x, p.z);
        const wide = runKey && sim.t > 0.25 && Math.abs(sim.offPlay.run?.aim?.[1] ?? 0) >= 6; // the line goes sideways: he goes with it
        const w = wide ? sim.toWorld(Math.max(2, l.down - 1.5), l.lat + Math.sign(sim.offPlay.run.aim[1]) * (sim.nakedBoot() ? -4 : 4)) : sim.toWorld(Math.max(1.5, l.down - 3), l.lat * 0.9);
        seek(p, w.x, w.z, wide ? 0.85 : 0.6, 0.3);
        continue;
      }
    }
    // EC5: a draw shows pass first: backers take their pass drop before they read the handoff (the less aware longer).
    if (sim.offPlay?.run?.style === 'draw' && !sim.carrier()?.task?.type?.startsWith('carrier') && (p.task.type === 'zone' || p.task.type === 'man' || p.task.type === 'spy') && !/CB|NB|DB|FS|SS/.test(p.slot)
      && sim.t < 0.55 + (1 - sim.R(p, 'awareness') / 100) * 0.6) {
      const l = sim.toLocal(p.x, p.z), w = sim.toWorld(l.down + 4, l.lat);
      seek(p, w.x, w.z, 0.75, 0.3);
      continue;
    }
    // Press-bail: he showed press; at the snap he turns and bails to a deep cushion before playing his job.
    if (p.task.bail && sim.t < p.task.bail) {
      const l = sim.toLocal(p.x, p.z);
      const w = sim.toWorld(l.down + 6, l.lat);
      seek(p, w.x, w.z, 0.9, 0.3);
      continue;
    }
    if (run.has(p.id)) { p.face = { x: qr.x, z: qr.z }; seek(p, qr.x + qr.vx * 0.45, qr.z + qr.vz * 0.45, 1, 0.1); continue; }
    switch (p.task.type) {
      case 'bracket': bracket(sim, p); break;
      case 'rush': rush(sim, p); break;
      case 'man': man(sim, p, dt); break;
      case 'zone': zone(sim, p); break;
      case 'spy': spy(sim, p); break;
      case 'pursue': pursue(sim, p, dt); break;
      case 'ball': playBall(sim, p); break;
    }
  }
}

function rush(sim, p) {
  const qb = sim.bySlot(sim.offIdx, 'QB');
  const c = sim.carrier();
  if (sim.ballLiveRun && c) { p.task = { type: 'pursue', at: sim.t }; return; }
  const goal = c || qb;
  if (!goal) { stop(p); return; }
  // A free rusher after a quarterback on the move takes a pursuit angle instead of chasing his back.
  if (goal === qb && sim.ball.carrier === qb.id && !sim.passThrown && sim.t > 1.8 && Math.hypot(qb.vx, qb.vz) > 3.5 && Math.hypot(qb.x - p.x, qb.z - p.z) > 1.5) {
    p.task = { type: 'pursue', at: sim.t, hunt: true }; return;
  }
  let tx = goal.x, tz = goal.z;
  // GD4: 3rd / 4th and 7+: the rush pins its ears back (no run to respect): a quicker get-off.
  if (!p._go && sim.down >= 3 && sim.firstDownX != null && (sim.firstDownX - sim.losX) * sim.dir >= 7) { p._go = true; p.accel *= 1.12; }
  // Y6: a lineman who reads the screen (awareness) peels off after ~0.7 s and sniffs out the target.
  const scr = sim.offPlay.screen;
  // OC4: a blitzer can read it too (less often: he's running full tilt at the QB)
  if (scr && goal === qb && (p.task.blitz || /^(LE|RE|LDT|RDT|DT)/.test(p.slot)) && sim.t > 0.7) {
    p.sniff ??= sim.rng.next() < clamp((sim.R(p, 'awareness') - 60) / 50, 0, 0.8) * (p.task.blitz ? 0.25 : 1) ? 1 : 0;
    const tr = p.sniff && sim.bySlot(sim.possTeam, scr.target);
    if (tr) { tx = tr.x; tz = tr.z; }
  }
  // Edge rushers keep contain early in the down.
  if (((p.slot === 'LE' || p.slot === 'RE') && sim.t < 1.6 && !p.task.blitz) || (p.task.contain && sim.t < 2.2)) {
    const side = p.task.contain ? Math.sign(sim.toLocal(p.x, p.z).lat) || 1 : (p.slot === 'LE' ? -1 : 1) * (sim.defPlay.flipped ? -1 : 1); // a flipped defense has LE on the right
    const w = sim.toLocal(goal.x, goal.z);
    // OD1: already inside the QB's shoulder (won inside): straight at him, no loop back out to the contain point
    if (side * (sim.toLocal(p.x, p.z).lat - w.lat) > 0.8 || p.task.contain) {
      const pt = sim.toWorld(w.down + 0.5, w.lat + side * 2.2);
      tx = pt.x; tz = pt.z;
    }
  }
  // CE2 stunt: crash into the partner's lane first, then the looper comes free behind him.
  const st = p.task.stunt;
  if (st && sim.t < (st.crash ? 0.4 : 0.6) * st.k) { const w = sim.toWorld(st.crash ? 0.8 : 0.3, st.lat); tx = w.x; tz = w.z; }
  // Bootleg fake: the end on the boot side crashes on the run fake for a beat (the point of a naked boot); aware ends bite less.
  const bt = sim.offPlay.boot;
  if (bt && sim.offPlay.pa && goal === qb && !p.task.blitz && Math.sign(sim.toLocal(p.x, p.z).lat) === bt
    && (p.slot === 'LE' || p.slot === 'RE' || p.slot === 'LOLB' || p.slot === 'ROLB') && sim.t < 0.35 + (1 - sim.R(p, 'awareness') / 100) * 0.9) {
    const w = sim.toWorld(-1.5, 0); tx = w.x; tz = w.z;
  }
  // Slip around unengaged blockers standing between us and the goal.
  let ax = tx - p.x, az = tz - p.z;
  const al = Math.hypot(ax, az) || 1;
  ax /= al; az /= al;
  let sx = 0, sz = 0;
  for (const b of sim.players) {
    if (b.team !== sim.possTeam || b.engagement || b === goal || b.state !== 'active') continue;
    const dx = b.x - p.x, dz = b.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 2.2 || d < 1e-3) continue;
    const ahead = (dx * ax + dz * az) / d;
    if (ahead < 0.3) continue;
    const side = Math.sign(dx * az - dz * ax) || 1;
    sx += -az * -side * (2.2 - d);
    sz += ax * -side * (2.2 - d);
  }
  // Out of his stance he builds up speed (about 4 yd in the first second, a real 10-yard split); full tilt by 1.75 s.
  seek(p, p.x + ax * 3 + sx * 2, p.z + az * 3 + sz * 2, goal === qb && sim.offPlay.type === 'pass' ? Math.min(1, 0.3 + 0.4 * sim.t) : 1, 0.1);
  if (sim.ball.state === 'air' && sim.toLocal(p.x, p.z).down < 2 && !p.swatted) {
    p.swatted = true;
    p.anim = 'swat'; p.animT = 0;
  }
}

function man(sim, p, dt) {
  const r = sim.players[p.task.target];
  if (!r) { stop(p); return; }
  if (sim.ball.carrier === r.id && sim.ballLiveRun) { p.task = { type: 'pursue', at: sim.t }; return; }
  // A man target who stays in to block: become a short zone "robber".
  if ((r.task?.type === 'pass_block' || r.task?.type === 'run_block') && sim.t > 0.8) {
    p.task = { type: 'zone', zone: 'mid_robber' };
    return;
  }
  // His man only blocks and it's a pass: a screen. The widest of them sets the edge outside his blocker, the others go and get the catcher.
  const scr = r.task?.type === 'stalk' && sim.offPlay.screen && sim.t > 0.95 - sim.R(p, 'awareness') * 0.005 && sim.bySlot(sim.offIdx, sim.offPlay.screen.target);
  if (scr) {
    const rl = sim.toLocal(r.x, r.z), side = Math.sign(rl.lat) || 1;
    p.force = !sim.players.some((q) => q.team === r.team && q.task?.type === 'stalk' && sim.toLocal(q.x, q.z).lat * side > rl.lat * side + 0.5);
    const at = p.force ? sim.toWorld(Math.max(1, rl.down + 1), rl.lat + side * 1.6) : { x: scr.x + sim.dir, z: scr.z + scr.vz * 0.4 };
    seek(p, at.x, at.z, 1, 0.5);
    return;
  }
  // Perceived velocity lags reality: better coverage/awareness = less lag.
  const cov = sim.R(p, 'coverage');
  let tau = 0.34 - cov * 0.0024 + (sim.R(r, 'routeRunning') - 70) * 0.0018;
  tau = clamp(tau, 0.06, 0.4);
  let k = Math.min(1, dt / tau);
  // HA7: a double move freezes the man who bit on the first break (route running vs coverage).
  if (r.dblT != null && sim.t - r.dblT < 0.45) k *= clamp(0.35 + (cov - sim.R(r, 'routeRunning')) * 0.02, 0.1, 1);
  p.perceived.x += (r.vx - p.perceived.x) * k;
  p.perceived.z += (r.vz - p.perceived.z) * k;
  // Coverage depth (defAdj.depth): over the top keeps a bigger cushion, underneath sits on the route.
  const dep = sim.defAdj?.depth;
  const cushion = Math.max(dep === 'over' ? 1.3 : dep === 'under' ? 0.35 : 0.6, Math.min(5, p.task.cushion) + (dep === 'over' ? 0.8 : 0) - sim.t * 4);
  const rl = sim.toLocal(r.x, r.z);
  // JC2: with no shade called, an aware nickel (AWR 70+) takes outside leverage on a slot whose route breaks out (he reads the split)
  const outB = !sim.defAdj?.shade && p.slot === 'NB' && sim.R(p, 'awareness') >= 70 && /out|flat|corner|arrow|whip|wheel/.test(r.task?.name || '');
  const inside = (rl.lat > 0 ? -1 : 1) * (outB ? -0.6 : leverage(sim));
  const tgt = sim.toWorld(rl.down + cushion, rl.lat + inside);
  const lead = 0.35;
  tgt.x += p.perceived.x * lead;
  tgt.z += p.perceived.z * lead;
  const dx = tgt.x - p.x, dz = tgt.z - p.z;
  const gain = 3;
  let vx = p.perceived.x + dx * gain, vz = p.perceived.z + dz * gain;
  const vl = Math.hypot(vx, vz);
  const max = p.maxSpeed * p.speedCap;
  if (vl > max) { vx = (vx / vl) * max; vz = (vz / vl) * max; }
  p.desired.x = vx; p.desired.z = vz;
  if (sim.t < 0.7) { const qb = sim.bySlot(sim.offIdx, 'QB'); if (qb) p.face = { x: qb.x, z: qb.z }; }
}

const LEAD_DEEP = 0.4; // s
function zone(sim, p) {
  const z = ZONES[p.task.zone] || ZONES.hook_middle;
  const c = sim.carrier();
  if (sim.ballLiveRun && c) { p.task = { type: 'pursue', at: sim.t + 0.15 }; return; }
  // Landmark in world space, kept on the field.
  const latLimit = (sgn) => sgn * (HALF_WIDTH - 2) * sim.dir - sim.ballZ * sim.dir;
  // Shade the underneath zones toward the middle or the sidelines.
  const sh = sim.defAdj?.shade;
  let lat = z.deep || !sh ? z.lat : z.lat * (sh === 'in' ? 0.8 : 1.2);
  lat = clamp(lat, Math.min(latLimit(-1), latLimit(1)), Math.max(latLimit(-1), latLimit(1)));
  const dep = sim.defAdj?.depth;
  const home = { down: z.down + (dep === 'over' ? 1.2 : dep === 'under' ? (z.deep ? -0.5 : -1.5) : 0) + (p.task.sink > sim.t ? 2 : 0), lat };
  // Threats in my area. Deep defenders stay over the top of all vertical threats and split the
  // difference between them; underneath defenders mirror the most dangerous one.
  const flat = /flat/.test(p.task.zone);
  let threat = null, ts = -1e9;
  let deepest = -99, latSum = 0, wSum = 0;
  for (const r of sim.players) {
    if (r.team !== sim.possTeam || (r.task?.type !== 'route' && r.task?.type !== 'catch')) continue;
    const l = sim.toLocal(r.x, r.z);
    let dd = Math.hypot(l.down - home.down, l.lat - home.lat);
    if (flat && l.down < 7 && l.lat * home.lat > 0 && Math.abs(l.lat) > 3) { // a back or tight end on his way out to the flat: seen while he is still coming, and he outranks the route behind it
      const go = Math.max(0, sim.toLocal(r.x + r.vx, r.z + r.vz).lat * Math.sign(home.lat) - Math.abs(l.lat)); // yd/s toward the sideline
      if (go > 1.5 || Math.abs(l.lat) > 8) dd = Math.max(0, dd * 0.5 - 1.5);
    }
    // Deep zones own their lane all the way to the end line; underneath zones have a radius.
    if (z.deep ? Math.abs(l.lat - home.lat) > z.r * 1.1 || l.down < home.down - z.r : dd > z.r * 1.35) continue;
    if (z.deep) {
      if (l.down > 4) {
        const w = Math.max(0.2, l.down - 4);
        latSum += l.lat * w; wSum += w;
        deepest = Math.max(deepest, l.down + clamp(r.vx * sim.dir, 0, 9) * LEAD_DEEP); // where he'll be, or a man at full speed runs past the cushion
      }
    } else {
      // ED3: pass off a crosser a teammate's zone already has closer (last tick's claims), so two men don't carry one route.
      const cl = sim._zc?.get(r.id), taken = cl && cl.pid !== p.id && cl.t >= sim.t - 0.1 && cl.dd < dd;
      const s = -dd + (r.task.settled ? 1 : 0) - (taken ? 3 : 0);
      if (s > ts) { ts = s; threat = { r, l, dd }; }
    }
  }
  let tDown = home.down, tLat = home.lat;
  if (z.deep && wSum > 0) {
    const tight = dep === 'over' ? 4.5 : dep === 'under' ? 3 : 3.5;
    // He backpedals as soon as a man threatens deep, with extra cushion early: waiting until the man was on him left two-deep
    // safeties standing at 14 yds and beaten over the top more than a single one. Not on Rookie, which stays as it was.
    const cushion = (sim.difficulty?.smart ?? 1) > 0.7 ? clamp(home.down + 7 - deepest, tight, 12) : tight;
    tDown = Math.max(home.down * 0.7, deepest + cushion + (sim.defAdj?.aggr === 'conservative' ? 1 : 0));
    tLat = clamp(latSum / wSum, home.lat - z.r * 0.6, home.lat + z.r * 0.6);
  } else if (threat) {
    const { l, r } = threat;
    const zc = (sim._zc ||= new Map()), cl = zc.get(r.id);
    if (!cl || cl.pid === p.id || cl.t < sim.t - 0.1 || threat.dd < cl.dd) zc.set(r.id, { pid: p.id, dd: threat.dd, t: sim.t });
    const ag = sim.defAdj?.aggr; // aggressive squats on the route, conservative keeps it in front
    tDown = clamp(l.down + (ag === 'aggressive' ? -1.5 : ag === 'conservative' ? 0.4 : -0.8), 1, home.down + 3);
    tLat = l.lat + (r.vz * sim.dir) * 0.3;
  } else {
    // Nobody in my area: sink under the nearest vertical route (e.g. a Cover 2 corner under the go).
    let v = null, vd = z.r * 2.2;
    for (const r of sim.players) {
      if (r.team !== sim.possTeam || r.task?.type !== 'route') continue;
      const l = sim.toLocal(r.x, r.z);
      const dd = Math.abs(l.lat - home.lat);
      if (l.down > home.down + 2 && dd < vd) { vd = dd; v = l; }
    }
    if (v) { tDown = Math.min(v.down - 2.5, home.down + (flat ? 5 : 9)); tLat = home.lat + (v.lat - home.lat) * 0.8; }
  }
  // Backed up to the goal line: the zone shrinks into the end zone (nobody stands past the end line).
  tDown = Math.min(tDown, sim.roomDeep ? sim.roomDeep() : tDown);
  const w = sim.toWorld(tDown, tLat);
  const qb = sim.bySlot(sim.offIdx, 'QB');
  const d = seek(p, w.x, w.z, z.deep ? (deepest > 12 ? 1 : 0.95) : threat && Math.hypot(w.x - p.x, w.z - p.z) > 3 ? 1 : 0.85, 1.2);
  if (qb && d < 5) p.face = { x: qb.x, z: qb.z };
}

function spy(sim, p) {
  const qb = sim.bySlot(sim.offIdx, 'QB');
  if (!qb) return stop(p);
  if (sim.ballLiveRun) { p.task = { type: 'pursue', at: sim.t }; return; }
  // FE4: he mirrors where the QB was a beat ago (a lag that shrinks with awareness), so a quick QB can get a step on a slow-reading spy.
  const lag = 0.35 * (1 - sim.R(p, 'awareness') / 100);
  const l = sim.toLocal(qb.x - qb.vx * lag, qb.z - qb.vz * lag);
  const w = sim.toWorld(Math.max(4, l.down + 6), l.lat);
  seek(p, w.x, w.z, 0.8, 1);
  p.face = { x: qb.x, z: qb.z };
}

/**
 * Alone in front of a runner: slow down, stay square, then commit from about a yard and a half and live with it for `LUNGE` s.
 * He reads the runner's cuts a beat late, so a cut after he commits beats him and one from further off gives him time to follow.
 */
const LUNGE = 0.34;
function squareUp(sim, p, c, dist, awr, dt) {
  if (p.commitT > sim.t) { p.desired.x = p.commitX * p.maxSpeed * 0.8; p.desired.z = p.commitZ * p.maxSpeed * 0.8; return true; }
  const cs = Math.hypot(c.vx, c.vz), ux = c.x - p.x, uz = c.z - p.z;
  if (dist > 6 || cs < 2 || c.wrap || c.trip || p.state !== 'active' || -(c.vx * ux + c.vz * uz) / (cs * dist) < (p.readV && dist < 3.5 ? 0.1 : 0.55) || c.task?.type === 'qb_pass'
    || sim.players.some((q) => q !== p && q.team === p.team && q.state === 'active' && !q.engagement && Math.hypot(q.x - c.x, q.z - c.z) < 4)) { p.readV = null; return false; }
  const lag = 0.22 - awr * 0.0013, k = Math.min(1, dt / lag), rv = (p.readV ||= { x: c.vx, z: c.vz });
  rv.x += (c.vx - rv.x) * k; rv.z += (c.vz - rv.z) * k;
  const px = c.x - (c.vx - rv.x) * lag, pz = c.z - (c.vz - rv.z) * lag; // where he thinks the runner is
  const cross = -(c.vx * ux + c.vz * uz) / (cs * dist) < 0.7; // cutting across him: he picks his feet up again
  const v = p.maxSpeed * clamp(0.3 + (dist - 1.8) * 0.16, cross ? 0.5 : 0.3, 1), t = dist / Math.max(4, cs + v);
  let dx = px + rv.x * t - p.x, dz = pz + rv.z * t - p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  const m = c.move, plant = m?.type === 'juke' && !m.jab && m.t > lag * 0.5 && m.t < 0.1 + lag; // he sees the plant foot go down: no lunge until he knows which way (unless he's on him)
  if (dist < (plant ? 1.1 : 1.45 + 0.06 * cs) && !sim.isHumanControlled(p)) { p.commitAt = sim.t; p.commitT = sim.t + LUNGE; p.commitX = dx; p.commitZ = dz; }
  p.desired.x = dx * v; p.desired.z = dz * v; p.face = { x: px, z: pz };
  return true;
}

/** The back trailing a QB on an option run, while the pitch is still on. */
function pitchMan(sim, c) {
  if (!c.task?.option || c.slot !== 'QB' || sim.toLocal(c.x, c.z).down > 2) return null;
  return sim.players.find((q) => q.team === c.team && q.task?.type === 'pitch_trail' && q.state === 'active') || null;
}

/** Who plays the pitch: of the free men, the one nearest the back's side of the field who isn't the closest to the QB. */
function pitchGuard(sim, c, back) {
  if (sim._pgT === sim.t) return sim._pg;
  const free = sim.players.filter((d) => d.team !== c.team && d.state === 'active' && !d.engagement && d.task?.type === 'pursue');
  const qbMan = free.reduce((a, d) => (!a || Math.hypot(d.x - c.x, d.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? d : a), null);
  const far = (d) => Math.hypot(d.x - (sim.losX + 2 * sim.dir), d.z - (back.z + back.vz * 0.6)) - (d === sim._pg ? 1.5 : 0); // the same man keeps him
  sim._pg = free.filter((d) => d !== qbMan).sort((a, b) => far(a) - far(b))[0] || null;
  sim._pgT = sim.t;
  return sim._pg;
}

function pursue(sim, p, dt) {
  const c = sim.carrier();
  if (!c) { stop(p); return; }
  // CC8: a man who just shed a block (noEngageT is 1.0 at the shed) reads nothing: he goes straight at the runner.
  if (sim.t < p.task.at && !(p.noEngageT > 0.6)) {
    // Still reading: drift with current momentum.
    p.desired.x = p.vx * 0.9; p.desired.z = p.vz * 0.9;
    return;
  }
  const dist = Math.hypot(c.x - p.x, c.z - p.z);
  const awr = sim.R(p, 'awareness');
  const back = pitchMan(sim, c);
  if (back && pitchGuard(sim, c, back) === p) { // option: he has the pitch, somebody else has the QB
    const d = sim.dir;
    seek(p, Math.max(back.x * d, sim.losX * d) * d + 2.5 * d, back.z + back.vz * 0.4 + Math.sign(back.z - c.z) * 1.2, 1, 0.5); // outside him, up at the line
    p.face = { x: back.x, z: back.z };
    return;
  }
  if (squareUp(sim, p, c, dist, awr, dt)) return;
  // Solve for the intercept point |C + V t - P| = s t; better awareness takes truer angles.
  const s = p.maxSpeed;
  const rx = c.x - p.x, rz = c.z - p.z;
  const a = c.vx * c.vx + c.vz * c.vz - s * s;
  const bq = 2 * (c.vx * rx + c.vz * rz);
  const cq = rx * rx + rz * rz;
  let ti;
  if (Math.abs(a) < 1e-6) ti = bq < 0 ? -cq / bq : dist / s;
  else {
    const disc = bq * bq - 4 * a * cq;
    if (disc >= 0) {
      const r1 = (-bq - Math.sqrt(disc)) / (2 * a), r2 = (-bq + Math.sqrt(disc)) / (2 * a);
      ti = Math.min(...[r1, r2].filter((x) => x > 0), 99);
    } else ti = 99;
  }
  if (ti > 4) ti = Math.min(4, dist / s * 1.6); // can't catch him: take a deep angle ahead of him
  // Defenders already downfield of the runner overshoot the intercept (take away the alley);
  // low-awareness pursuers undershoot and end up chasing.
  const td = sim.teamDir(c.team);
  const ahead = (p.x - c.x) * td > 1;
  // ...but a defender squarely in the runner's path should meet him, not overrun him.
  const cs = Math.hypot(c.vx, c.vz) || 1;
  const headOn = ((p.x - c.x) * c.vx + (p.z - c.z) * c.vz) / (cs * (dist || 1)) > 0.8;
  const k = ahead && !headOn ? 1.15 : headOn ? 0.85 : clamp(0.55 + awr * 0.0055, 0.55, 1.05);
  let tx = c.x + c.vx * ti * k, tz = c.z + c.vz * ti * k;
  // A returner who has broken 25 yds: lanes are over, everybody takes an angle on him.
  if (p.task.lane !== undefined && dist > 6 && !(sim.kick?.type === 'kickoff' && sim.kick.caughtAt && (sim.kick.caughtAt.x - c.x) * sim.dir > 25)) tz = tz * 0.6 + (c.z + p.task.lane) * 0.4;
  // CC9 contain: an edge man outside the runner stays outside him until the runner is past the line.
  const off = p.z - c.z;
  const edge = p.slot === 'LE' || p.slot === 'RE' || p.slot === 'LOLB' || p.slot === 'ROLB';
  if ((edge ? sim.ballLiveRun && sim.toLocal(c.x, c.z).down < 0.5 : p.force && sim.toLocal(c.x, c.z).down < 6) && Math.abs(off) > 0.5) {
    tz = c.z + Math.sign(off) * Math.max(Math.abs(tz - c.z), 1.2);
  }
  // DB8: on a reverse / bootleg an aware backside edge man stays home for a beat instead of chasing the flow away from him.
  const flip = sim.offPlay?.trick?.type === 'reverse' || sim.offPlay?.boot;
  if (flip && edge && sim.t < 1.6 && c.vz * (c.z - p.z) > 0 && Math.abs(c.vz) > 2.5 && sim.R(p, 'awareness') >= 68) tz = p.z;
  // UA9: a pursuer 10+ yds behind a faster runner eases off to ~85% after 1.5 s of a hopeless chase (out of reach).
  const behind = (c.x - p.x) * td >= 10 && c.maxSpeed > p.maxSpeed;
  p.task.gaveT = behind ? (p.task.gaveT || 0) + dt : 0;
  seek(p, tx, tz, p.task.gaveT > 1.5 ? 0.85 : 1, 0.05);
  if (sim.isHumanControlled(p)) return;
  // Occasional dive at an escaping runner, or a big hit head-on.
  if (!p.move && (p.moveCd || 0) < sim.t && dist > 1.2 && dist < 2.6) {
    const cs = Math.hypot(c.vx, c.vz);
    const away = ((c.x - p.x) * c.vx + (c.z - p.z) * c.vz) / (dist * (cs || 1));
    if (away > 0.3 && cs > p.maxSpeed * 0.8 && dist < DIVE_REACH + 0.27 * (diveSpeed(p) - cs * away) /* he can get there */ && sim.rng.chance(dt * 8)) {
      const lead = Math.min(0.28, dist / Math.max(4, diveSpeed(p) - cs * away)); // he lays out for where the runner will be
      p.facing = Math.atan2(c.z + c.vz * lead - p.z, c.x + c.vx * lead - p.x);
      startMove(sim, p, 'tackle_dive');
    } else if (away < -0.5 && sim.R(p, 'hitPower') > 80 && sim.rng.chance(dt * 1.2)) {
      p.facing = Math.atan2(c.z - p.z, c.x - p.x);
      startMove(sim, p, 'hitstick');
    }
  }
}

function playBall(sim, p) {
  const b = sim.ball;
  if (b.state !== 'air' || !b.target) {
    const prev = p.task.prev;
    p.task = sim.ballLiveRun ? { type: 'pursue', at: sim.t + 0.2 } : prev || { type: 'zone', zone: 'hook_middle' };
    return;
  }
  const qb = sim.players[b.thrower];
  let ux = qb ? qb.x - b.target.x : 0, uz = qb ? qb.z - b.target.z : 0;
  const ul = Math.hypot(ux, uz) || 1;
  if (p.task.rally) {
    // Rallying defenders far from the catch point keep leverage: deep players stay downfield of it,
    // underneath players come up in front of it.
    const deeper = (p.x - b.target.x) * sim.dir > 0;
    if (deeper) seek(p, b.target.x + sim.dir * 3, b.target.z, 1, 1.5);
    else seek(p, b.target.x + (ux / ul) * 2.5, b.target.z + (uz / ul) * 2.5, 1, 2);
  } else {
    // Drive on the catch point at full speed: shallower defenders undercut it, deeper ones come down
    // on top of it so the receiver runs into them. If already there, hit the receiver.
    const rec = sim.players[b.intended];
    const deeper = (p.x - b.target.x) * sim.dir > 0.5;
    const e = p.task.err || { x: 0, z: 0 };
    // The error shrinks as the ball gets close and the defender can track it.
    const k = Math.min(1, Math.max(0, (b.T - b.t) / 0.6));
    let tx = (deeper ? b.target.x + sim.dir * 0.7 : b.target.x + (ux / ul) * 0.4) + e.x * k;
    let tz = (deeper ? b.target.z : b.target.z + (uz / ul) * 0.4) + e.z * k;
    if (rec && Math.hypot(tx - p.x, tz - p.z) < 0.8) { tx = rec.x; tz = rec.z; }
    seek(p, tx, tz, 1, 0.05);
  }
  p.face = { x: b.x, z: b.z };
}
