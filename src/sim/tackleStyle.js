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
};

/** What the tackle looks like before anyone decides how it goes: angle, speeds, field position, help. */
export function tackleSituation(sim, d, c, o) {
  const front = o.front;
  const right = -Math.sin(c.facing) * o.rx + Math.cos(c.facing) * o.rz; // > 0: tackler on the runner's right
  let helpers = 0;
  for (const q of sim.players) {
    if (q === d || q.team === c.team || q.state !== 'active' || q.engagement) continue;
    if (Math.hypot(q.x - c.x, q.z - c.z) < 1.6) helpers++;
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
    dive: !!o.dive,
    hit: !!(o.bigHit || o.stick),
  };
}

/**
 * Pick the style. `wrapOk` / `wrapP`: whether a wrap-up is possible here and its chance (tackling.js canWrap / drive).
 * The wrap roll comes first so its odds are unchanged from A1.
 */
export function pickTackleStyle(sim, sit, { wrapOk = false, wrapP = 0 } = {}) {
  const rng = sim.rng;
  if (sit.dive) return sit.angle !== 'front' && sit.runSpeed > 3.5 && !sit.helpers && rng.next() < 0.6 ? 'trip' : 'dive';
  if (sit.hit) return 'shoulder';
  if (wrapOk && rng.next() < wrapP) return 'wrap';
  if (sit.angle === 'behind') return 'drag';
  if (sit.angle === 'side' && sit.runSpeed > 2.5 && sit.toSideline > 1.5 && rng.next() < 0.6) return 'hipdrag';
  if (sit.angle === 'front' && sit.close > 10 && sit.runSpeed > 4.5) return 'shoulder'; // a true collision, both at speed
  return rng.next() < 0.3 ? 'low' : 'form';
}

/** Mark both players with the style and open a log entry (yards after contact are filled in when he's down). */
export function setTackleStyle(sim, d, c, style, sit) {
  c.tstyle = style; d.tstyle = style;
  if (!sim.tackleLog) sim.tackleLog = [];
  const x0 = c.contactX ?? c.x;
  sim.tackleLog.push({ style, carrier: c.id, tackler: d.id, angle: sit?.angle, x0, xs: c.x, yac: null, post: null });
}

/** First contact on this runner (a tackle attempt, made or broken): the start of yards after contact. */
export function noteContact(c) { if (c.contactX == null) c.contactX = c.x; }

/** The runner is down (or scored): close his open log entry with the yards gained since first contact. */
export function closeTackleLog(sim, c, x) {
  const e = sim.tackleLog?.findLast?.((q) => q.carrier === c.id && q.yac == null);
  if (e) { e.yac = (x - e.x0) * sim.teamDir(c.team); e.post = (x - e.xs) * sim.teamDir(c.team); } // post: since this tackle began
}
