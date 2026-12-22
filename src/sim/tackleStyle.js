// Tackle system (plan A0, Dec 2026): one place that reads a tackle's situation and picks how it goes down. Pure and
// deterministic (sim.rng only). The sim stores the style on both players (`tstyle`), the renderer and replays read it
// (no second guess on the render side), and every tackle is logged (`sim.tackleLog`) with its yards after contact so the
// mix can be measured (tools/tacklemix.mjs). New tackle variations are rows in STYLES plus a branch in pickTackleStyle.
import { HALF_WIDTH, GOAL_X } from '../core/constants.js';

/**
 * Each style: `render` = the tackler's pose family in players.js (form | low | drag | shoulder), `wrap` = goes through the
 * wrap-up-and-drive phase first (tackling.js startWrap).
 */
export const STYLES = {
  form: { render: 'form' },          // square up and wrap, head-on or at an angle
  low: { render: 'low' },            // at the thighs / knees
  drag: { render: 'drag' },          // from behind: grab the pads and sit him down
  shoulder: { render: 'shoulder' },  // a big hit / hit stick: shoulder first
  dive: { render: 'low' },           // a diving tackle
  wrap: { render: 'form', wrap: true }, // hangs on while the runner drives (A1)
  gang: { render: 'form' },          // the second man finishing a wrap
  trip: { render: 'low', trip: true }, // A2: a dive from behind / the side clips his feet; he stumbles a step or two, then falls
  hipdrag: { render: 'drag', swing: true }, // A3: from the side, grabs the hips and swings him round as he goes down
  spindown: { render: 'form', swing: true }, // CA4: hit on the hip at speed, he spins half a turn before he lands
  collar: { render: 'drag' },        // CA3: caught from behind by the back of the pads, pulled down backward
  sandwich: { render: 'shoulder' },  // CA2: two men hit him at once from opposite sides, he folds in the middle
  lift: { render: 'shoulder' },      // CA6: a much bigger tackler head-on lifts him and drives him back
};

/** What the tackle looks like before anyone decides how it goes: angle, speeds, field position, help. */
export function tackleSituation(sim, d, c, o) {
  const front = o.front;
  const right = -Math.sin(c.facing) * o.rx + Math.cos(c.facing) * o.rz; // > 0: tackler on the runner's right
  let helpers = 0, opposite = false;
  for (const q of sim.players) {
    if (q === d || q.team === c.team || q.state !== 'active' || q.engagement) continue;
    const qd = Math.hypot(q.x - c.x, q.z - c.z);
    if (qd < 1.6) helpers++;
    // CA2: a second man right at him from the other side (the two directions roughly opposite)
    if (qd < 1.6 && ((q.x - c.x) * o.rx + (q.z - c.z) * o.rz) / qd < -0.5) opposite = true;
  }
  return {
    front,
    angle: front > 0.4 ? 'front' : front < -0.2 ? 'behind' : 'side',
    side: right >= 0 ? 1 : -1,
    close: Math.hypot(c.vx - d.vx, c.vz - d.vz),
    runSpeed: Math.hypot(c.vx, c.vz),
    toSideline: HALF_WIDTH - Math.abs(c.z),
    toGoal: GOAL_X - c.x * sim.teamDir(c.team),
    helpers,
    opposite,
    // CA6: how much bigger / stronger the tackler is (strength + bulk)
    size: (sim.R(d, 'strength') + d.bulk * 25) - (sim.R(c, 'strength') + c.bulk * 25),
    dive: !!o.dive,
    short: (d.height || 2.06) < 1.95,
    cover: (d.pos === 'CB' || d.pos === 'FS' || d.pos === 'SS') && (c.pos === 'WR' || c.pos === 'TE'), // MA8: a DB bringing down a receiver
    hit: !!(o.bigHit || o.stick),
    set: !!o.set,
    cut: !!o.cut,
  };
}

/**
 * Pick the style. `wrapOk` / `wrapP`: whether a wrap-up is possible here and its chance (tackling.js canWrap / drive).
 * The wrap roll comes first so its odds are unchanged from A1.
 */
export function pickTackleStyle(sim, sit, { wrapOk = false, wrapP = 0 } = {}) {
  const rng = sim.rng;
  if (sit.dive) return sit.angle !== 'front' && sit.runSpeed > 3.5 && !sit.helpers && rng.next() < 0.6 ? 'trip' : 'dive';
  if (sit.cut) return 'low';
  // A hard, square hit by a man with his feet set lifts him off his feet (never on dives or late piles: those return above / below).
  if (sit.hit && sit.set && sit.angle === 'front' && sit.close > 7 && !sit.helpers && rng.next() < 0.4) return 'lift';
  if (sit.hit) return sit.close < 4 ? 'form' : 'shoulder'; // NA6: a hit stick with nothing behind it is just a form tackle
  if (wrapOk && rng.next() < wrapP) return 'wrap';
  if (sit.opposite && rng.next() < 0.7) return 'sandwich';
  if (sit.angle === 'behind') return sit.close < 5 && rng.next() < 0.4 ? 'collar' : 'drag';
  if (sit.angle === 'side' && sit.runSpeed > 2.5 && sit.toSideline > 1.5 && rng.next() < 0.6) return 'hipdrag';
  if (sit.angle === 'side' && sit.runSpeed > 4 && rng.next() < 0.6) return 'spindown';
  if (sit.angle === 'front' && sit.size > 18 && sit.close > 5 && rng.next() < 0.3) return 'lift';
  if (sit.angle === 'front' && sit.set && sit.close > 8 && !sit.helpers && rng.next() < 0.12) return 'lift'; // feet set, square, hard
  if (sit.cover && sit.angle === 'front' && rng.next() < 0.5) return 'hipdrag'; // MA8: corners grab and swing a receiver down more than they collide
  // a true collision, both at speed; OA8: cover men on a return break down and wrap more often than they launch
  if (sit.angle === 'front' && sit.close > 10 && sit.runSpeed > 4.5) return sim.kick && rng.next() < 0.5 ? 'form' : 'shoulder';
  return rng.next() < (sit.short ? 0.5 : 0.3) ? 'low' : 'form'; // OA7: a short man (under 5'10") goes at the legs more
}

/** Mark both players with the style and open a log entry (yards after contact are filled in when he's down). */
export function setTackleStyle(sim, d, c, style, sit) {
  c.tstyle = style; d.tstyle = style;
  if (!sim.tackleLog) sim.tackleLog = [];
  const x0 = c.contactX ?? c.x;
  sim.tackleLog.push({ style, carrier: c.id, tackler: d.id, angle: sit?.angle, x0, xs: c.x, bulk: c.bulk, gap: Math.hypot(d.x - c.x, d.z - c.z), yac: null, post: null });
}

/** First contact on this runner (a tackle attempt, made or broken): the start of yards after contact. */
export function noteContact(c) { if (c.contactX == null) c.contactX = c.x; }

/** The runner is down (or scored): close his open log entry with the yards gained since first contact. */
export function closeTackleLog(sim, c, x) {
  const e = sim.tackleLog?.findLast?.((q) => q.carrier === c.id && q.yac == null);
  if (e) { e.yac = (x - e.x0) * sim.teamDir(c.team); e.post = (x - e.xs) * sim.teamDir(c.team); } // post: since this tackle began
}
