// What a hit does, worked out from the two bodies: weight, speed, where it lands, footing, brace and hands. No dice decide who
// wins; a small aim error (smaller for sure tacklers) is the only roll. Pure math: online play needs both computers to agree.
// Units: yards, seconds, pounds. tackling.js turns the answers into falls, holds and broken tackles (only while `RULES.contact` is on).
import { clamp } from '../core/math.js';
import { HALF_WIDTH } from '../core/constants.js';
import { has } from '../data/traits.js';

/** The switch between these rules and the old dice while they are being tuned (delete the switch and the dice at the end of the rebuild). */
export const RULES = { contact: true };

export const lbs = (p) => 180 + 140 * (p.bulk || 0);
/** Slower than this (yd/s) he stands: both feet down, no steps. */
export const STAND = 0.35;
/** One step's length (yd) at speed v: walk → jog → sprint. The rules below and the drawn feet (render/gait.js) share it. */
export function stepLen(p, v) {
  const fwd = v > 0.01 ? (p.vx * Math.cos(p.facing) + p.vz * Math.sin(p.facing)) / v : 0;
  const low = Math.min(1, Math.max(0, (0.6 - fwd) / 0.6)); // backward / sideways: short quick steps
  // DD7: a big back getting going (still under 6 yd/s) and any man in a hold take short choppy steps; long strides once through.
  const chop = p.wrap || p.wrapOn != null ? 0.7 : p.task?.type === 'carrier' && (p.bulk || 0) > 0.4 && v < 6 ? 0.78 : 1;
  return Math.min(2.45, 0.42 + 0.19 * v) * chop * (1 - 0.25 * low);
}
/** Share of a two-step cycle each foot is down. HG1: stance travel kept inside the leg's reach (a longer one dragged the planted foot). */
export const dutyOf = (v, L) => (v > STAND ? Math.min(0.62, Math.max(0.26, 0.62 - 0.036 * v), 0.72 / (2 * L)) : 1);

/** Feet and balance, once a tick for every man on his feet. `stride`: whole part = steps taken (odd = right foot), rest = how far into it. */
export function updateFooting(sim, p, dt) {
  const v = Math.hypot(p.vx, p.vz);
  p.stride = (p.stride ?? p.id * 0.37) + (v > STAND ? (v * dt) / stepLen(p, v) : 0);
  p.bal = Math.min(1, (p.bal ?? 1) + dt * (0.35 + sim.R(p, 'agility') * 0.004)); // back to full in ~1.5 s
}
/** The sideline: 'out' = a foot he has down touches the white, 'in' = down inside it, null = both feet in the air (he isn't out until he lands). */
export function feetAt(p) {
  let at = null;
  const v = Math.hypot(p.vx, p.vz), L = stepLen(p, v), duty = dutyOf(v, L), sin = Math.sin(p.facing), cos = Math.cos(p.facing);
  for (const side of [-1, 1]) { // left, right
    const ph = ((p.stride || 0) / 2 + (side > 0 ? 0.5 : 0)) % 1;
    if (ph >= duty) continue;
    const along = v > STAND ? L * duty * (1 - (2 * ph) / duty) : 0; // it lands ahead of him and he runs over it
    const z = p.z + (along ? (p.vz / v) * along : 0) - cos * side * 0.12;
    at = 'in';
    for (const end of [0.2, -0.08]) if (Math.abs(z + sin * end) + 0.05 * Math.abs(cos) > HALF_WIDTH) return 'out'; // toe, heel, half the shoe's width
  }
  return at;
}
/** 1 = foot under him, down to 0.75 between steps. */
const footing = (p) => { const k = (p.stride || 0) % 1; return k < 0.55 ? 1 : 0.75; };

/** How hard he is to knock over: ~1 for an average back. */
export const stability = (sim, c) => (0.45 + (sim.R(c, 'breakTackle') * 0.45 + sim.R(c, 'strength') * 0.3 + sim.R(c, 'agility') * 0.25) * 0.0073)
  * footing(c) * (0.85 + 0.15 * (c.energy ?? 1)) * (0.8 + lbs(c) / 1100);

/**
 * Tackler d reaches runner c. Returns { dv, dvT, cost, grip, solid, closing, front, rx, rz }:
 * dv = speed the hit takes off the runner along the hit line, dvT = the same for the tackler, cost = balance he loses (he has 0..1),
 * grip = how well the tackler has hold of him (0..1), solid = how square it lands (1 = through the middle).
 * m = what both men are doing: { juke, spin, stiff, truck, air, dive, stick, low, brk, strip, late, timed } (0 / false = not).
 */
export function readHit(sim, d, c, m) {
  let rx = d.x - c.x, rz = d.z - c.z; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl; // toward the tackler
  const front = Math.cos(c.facing) * rx + Math.sin(c.facing) * rz;
  const wx = d.vx - c.vx, wz = d.vz - c.vz, w = Math.hypot(wx, wz);
  const closing = Math.max(0, -(wx * rx + wz * rz));
  const tak = sim.R(d, 'tackling'), pow = sim.R(d, 'hitPower'), str = sim.R(d, 'strength');
  // How far off the middle his line runs past the runner; a slow meeting is a reach, judged by where he faces.
  const cross = Math.abs(wx * rz - wz * rx) * rl / (w || 1), away = 1 + Math.cos(d.facing) * rx + Math.sin(d.facing) * rz;
  const k = clamp((w - 1) / 3, 0, 1);
  let miss = cross * k + 0.35 * away * (1 - k);
  if (m.juke) miss += m.juke;
  const err = (0.32 - tak * 0.0019) * (closing > 9 ? 1.25 : 1);
  miss += sim.rng.gauss(0, err) + (m.late ? 0.2 : 0) - (m.timed ? 0.15 : 0) - (m.brk ? 0.1 : 0);
  let solid = clamp(1.08 - 0.95 * Math.abs(miss), 0.08, 1);
  let arms = clamp((m.dive ? 1.45 : 1.3) - (m.dive ? 0.55 : 0.75) * Math.abs(miss), 0.05, 1); // hands reach where the shoulder doesn't
  if (m.spin) solid *= 1 - m.spin;
  if (d.engagement) { solid *= 0.3; arms *= 0.55; }
  solid *= 1 - Math.max(0, 0.5 - (d.energy ?? 1)) * 0.5;

  const md = lbs(d), mc = lbs(c), along = Math.hypot(d.vx, d.vz) > 2 ? (Math.cos(d.facing) * d.vx + Math.sin(d.facing) * d.vz) / Math.hypot(d.vx, d.vz) : 0.5;
  const punch = (0.7 + pow * 0.0035) * (along > 0.9 ? 1.08 : along < 0.5 ? 0.85 : 1) * (m.stick ? 1.55 : 1);
  const J = (md * mc) / (md + mc) * (closing + 1.5) * solid * punch; // + 1.5: he runs his feet through it
  const dv = J / mc, dvT = J / md;
  // Side on he has nothing planted against it; head on he can lean in; from behind he is already going that way.
  const side = Math.sqrt(Math.max(0, 1 - front * front));
  let cost = dv * (0.12 + 0.1 * side + (front < -0.5 ? 0.06 : 0)) / stability(sim, c);
  if (m.dive || m.low) cost = cost * 0.6 + arms * 0.8 / footing(c); // at the legs: speed matters less, his feet more
  if (m.air) cost += solid * 0.7;
  if (m.truck) cost *= m.truck;

  let grip = 0.1 + 0.3 * arms + 0.3 * solid + (tak - 75) * 0.008 + (str - 75) * 0.002 + (front < -0.3 ? 0.06 : 0) - Math.max(0, closing - 6) * 0.018;
  if (m.stick) grip -= 0.35;
  if (m.dive) grip -= 0.2;
  if (m.strip) grip -= 0.15;
  if (m.brk) grip += 0.12;
  if (m.stiff) { grip -= m.stiff; cost *= 1 - m.stiff * 0.7; }
  if (m.spin) grip *= 1 - m.spin;
  if (arms < 0.4) grip *= arms / 0.4; // fingertips
  // Difficulty, sliders and star traits shift strength and hands, not the outcome.
  const edge = (sim.difficulty ? (c.team === sim.humanTeam ? sim.difficulty.cpuTackle ?? 0 : -(sim.difficulty.humanTackle ?? 0)) : 0)
    + 0.12 * sim.sl(d.team, 'tackling') + (has(d, 'enforcer') ? 0.07 : 0) - (has(c, 'bruiser') && !d.engagement ? 0.08 : 0);
  return { dv, dvT, cost: cost * clamp(1 + edge * 1.6, 0.4, 1.8), grip: clamp(grip + edge, 0, 1), solid, arms, closing, front, rx, rz };
}

/** One tick of a runner held by `grips` ([{ d, grip }], d = the tackler): changes his balance and the grips, returns the speed he churns toward. */
export function stepHold(sim, c, grips, helpers, dt) {
  const legs = (sim.R(c, 'strength') * 0.45 + sim.R(c, 'breakTackle') * 0.55) / 75 * (lbs(c) / 215) * footing(c) * (0.6 + 0.4 * (c.bal ?? 1));
  let pull = 0;
  for (const g of grips) {
    const { d } = g;
    pull += g.grip * (sim.R(d, 'strength') * 0.5 + sim.R(d, 'tackling') * 0.5) / 75 * (lbs(d) / 215);
    // His legs work the hands loose; a sure tackler re-grips. Spent legs stop pulling free.
    g.grip = clamp(g.grip - dt * (0.3 * legs - 0.0022 * (sim.R(d, 'tackling') - 40) - (grips.length > 1 ? 0.08 : 0)), 0, 1);
  }
  c.bal = (c.bal ?? 1) - dt * (0.45 + 1.9 * pull) / stability(sim, c);
  return clamp(1.6 + 2.2 * legs - 3.4 * pull + 0.7 * helpers, -1.4, 3.4);
}
