import { addFoul, foulRate } from './fouls.js';
import { has } from '../data/traits.js';
import { GOAL_X, END_X, HALF_WIDTH, GRAVITY } from '../core/constants.js';

const WIND_PUSH = 0.12; // wind acceleration on a kicked ball, per yd/s of wind
import { clamp } from '../core/math.js';
import { seek, stop, moveDir } from './movement.js';
import { startMove } from './tackling.js';

// Special teams: kick meter, kick physics, field goals, kickoffs/punts and their returns.
// The kicking team is the PlaySim "offense" (sim.offIdx, attacking sim.dir).

export const GOALPOST_HALF_WIDTH = 3.08; // 18'6" between uprights
export const CROSSBAR = 3.33; // 10 ft

// ---------- Kick meter (classic three-press) ----------
// Press 1 starts the power bar rising, press 2 sets power, then the needle falls back; press 3
// near the accuracy line sets accuracy. Error is how far from the line the third press was.
export const METER = { riseTime: 0.9, fallSpeed: 1.35, // the owner (Dec 24: 0.6 s was too fast): 0.9 s up, 0.9 s from the top back to the end (less when power is set early)
  accLine: 0.08, floor: -0.22, top: 1.116, red: 1.084 };
// The owner's clip: the fixed 100 line (value 1) sits ~9% of the bar below the tip; past it the bar keeps going (still full power,
// launchKick clamps to 1) to `top`; red = where the bar's red cap starts (hud.js / style.css .km-cap, the last 2.4%) = an overkick.

/** The owner (Dec 24): the farther the field goal, the faster the needle both ways: 1.3 s up on a chip shot, 0.9 s at 47 yards, never under 0.79 s (60+): faster was too fast for him. */
export const METER_MAX = 1.14; // 0.79 s up
export const fgMeterSpeed = (yards) => clamp(METER_MAX - (60 - yards) * 0.011, 0.7, METER_MAX);

/** `fgYards` = how far a field goal (or a fake one: no tell) is; punts and kickoffs run at the normal speed. */
export function newMeter(fgYards = null) {
  return { phase: 'idle', t: 0, value: 0, power: 0, accuracy: 0, needle: 0, speed: fgYards === null ? 1 : fgMeterSpeed(fgYards) };
}

export function meterPress(m) {
  if (m.phase === 'idle') { m.phase = 'power'; m.t = 0; m.value = 0; }
  else if (m.phase === 'power') { m.power = m.value; m.over = m.value >= METER.red; m.phase = 'accuracy'; m.t = 0; m.needle = m.value; }
  else if (m.phase === 'accuracy') { m.accuracy = m.needle - METER.accLine; m.phase = 'done'; }
}

export function updateMeter(m, dt) {
  if (m.phase === 'power') {
    m.t += dt;
    m.value = Math.min(METER.top, m.t * (m.speed || 1) / METER.riseTime);
    if (m.value >= METER.top) { m.power = METER.top; m.over = true; m.phase = 'accuracy'; m.t = 0; m.needle = METER.top; }
  } else if (m.phase === 'accuracy') {
    m.t += dt;
    m.needle = m.power - m.t * METER.fallSpeed * (m.speed || 1) * (m.fall || 1); // an iced kicker's needle runs a little faster
    if (m.wob) m.needle += Math.sin(m.t * 19) * m.wob;
    if (m.needle <= METER.floor) { m.accuracy = METER.floor - METER.accLine; m.phase = 'done'; }
  }
}

// ---------- Kick physics ----------
const KICKS = {
  deep: { angle: 44, range: (kpw) => 44 + kpw * 0.3 },
  squib: { angle: 14, range: (kpw) => (38 + kpw * 0.15) }, // a line drive into the landing zone
  onside: { angle: 30, range: () => 13 },
  punt: { angle: 61, range: (kpw) => 42 + kpw * 0.25 },
  pooch: { angle: 70, range: (kpw) => 34 + kpw * 0.15 }, // high and soft (aimed short of the goal line)
  fg: { angle: 33, range: (kpw) => 44 + kpw * 0.24 },
};

export function kickRange(type, kpw, power = 1) {
  return KICKS[type].range(kpw) * power;
}

// A team with no kicker or punter pays for it: whoever fills in kicks short and wild.
export const standIn = (p, type) => p.pos !== (type === 'punt' ? 'P' : 'K');
const STAND_IN = { kickPower: 50, kickAccuracy: 45, range: 0.85, fgRange: 0.95 };
function foot(sim, p, type, key) {
  const r = sim.R(p, key);
  return standIn(p, type) ? Math.min(r, STAND_IN[key]) : r;
}
const reach = (p, type) => (standIn(p, type) ? (type === 'fg' ? STAND_IN.fgRange : STAND_IN.range) : 1);

/**
 * Where a human's punt or kickoff comes down if it is timed right: a spot on the field he moves freely with the stick, as far as this
 * kicker's leg reaches (null for field goals and onside kicks). Punts may be aimed over the sideline (a coffin corner), kickoffs stay in.
 */
export function kickSpot(sim, lx = 0, ly = 0, dt = 0, preset = null) {
  const punt = sim.offPlay.type === 'punt' || sim.offPlay.fake === 'punt', style = punt ? 'punt' : sim.offPlay.kick || 'deep';
  if (!punt && (sim.offPlay.type !== 'kickoff' || style === 'onside')) return null;
  const kicker = sim.bySlot(sim.offIdx, punt ? 'P' : 'K') || sim.bySlot(sim.offIdx, 'K'), dir = sim.dir;
  const from = (sim.kickFrom ||= punt ? { x: kicker.x, z: kicker.z } : { x: sim.ball.x, z: sim.ball.z });
  const max = reach(kicker, style) * kickRange(style, foot(sim, kicker, style, 'kickPower') + (has(kicker, 'bigLeg') ? 3 : 0)) * (1 + 0.15 * sim.sl(kicker.team, punt ? 'puntPower' : 'kickoffPower'));
  const side = HALF_WIDTH + (punt ? 1.5 : -1.5), min = punt ? 22 : 30;
  if (!sim.kickSpot || preset) {
    const yl = { coffin: 7, pooch: 9 }[preset] ?? (punt ? 12 : 4); // yards from their goal line
    sim.kickSpot = { x: Math.min(from.x * dir + max, GOAL_X - yl) * dir, z: preset === 'coffin' ? Math.sign(sim.kickSpot?.z || 1) * side : 0 };
  }
  const s = sim.kickSpot;
  const x = clamp((s.x + -ly * sim.camDir * dt * 16) * dir, from.x * dir + min, GOAL_X + 8) * dir, z = clamp(s.z + lx * sim.camDir * dt * 16, -side, side);
  const dx = x - from.x, dz = z - from.z, k = Math.min(1, max / (Math.hypot(dx, dz) || 1)); // the leg's reach is a circle round him
  s.x = from.x + dx * k; s.z = from.z + dz * k;
  return s;
}

/**
 * Blocked kicks: a rusher right in front of the kicker as the ball comes off his foot may get a hand on it.
 * Long field goals fly lower and are easier to block; punts are harder (the punter is deeper). Real rates
 * are ~1-2% of field goals (more from 50+) and well under 1% of punts.
 */
/**
 * Field goal / punt protection: a free rusher wading through the wall of linemen barely moves (the human's
 * rusher too), so getting a hand on the kick takes a well-timed rush through a gap. Applied as a speed cap.
 */
export function protectionWall(sim) {
  const k = sim.kick;
  if (!k || (k.type !== 'fg' && k.type !== 'punt')) return;
  // The holder, the kicker and the punter are planted until the kick: a rusher in front of them can't shove them (or the ball).
  const plant = !k.launched && (sim.ball.state === 'snap' || sim.ball.state === 'held');
  const holder = k.type === 'fg' ? sim.bySlot(sim.offIdx, 'H') : null;
  for (const p of sim.players) p.planted = plant && (p === holder || p.id === k.kickerId);
  let edgeLat = 0;
  for (const o of sim.players) if (o.team === sim.offIdx && o.task?.type === 'pass_block') edgeLat = Math.max(edgeLat, Math.abs(sim.toLocal(o.x, o.z).lat));
  k.edgeLat = edgeLat;
  for (const p of sim.players) {
    if (p.team === sim.offIdx || p.engagement || p.state !== 'active') continue;
    let wall = 1;
    // Coming off the edge, outside the wing: nobody to wade through (the long way round, though).
    const lat = Math.abs(sim.toLocal(p.x, p.z).lat);
    if (!k.launched && lat < edgeLat + 0.5) {
      for (const o of sim.players) {
        if (o.team !== sim.offIdx || o.task?.type !== 'pass_block') continue;
        const dd = Math.hypot(o.x - p.x, o.z - p.z);
        // The interior (center, guards) is shoulder to shoulder: nobody walks through the A gaps.
        const mid = Math.abs(sim.toLocal(o.x, o.z).lat) < 2.2 ? 0.45 : 1;
        if (dd < WALL_R) wall = Math.min(wall, WALL_MIN * mid + (dd / WALL_R) * (1 - WALL_MIN * mid));
      }
    }
    // A human kicker who is slow on the meter shouldn't hand the CPU rush extra time: once the kick is due
    // (when a CPU kicker would have launched) the protection holds for up to a second more.
    if (!k.launched && k.dueT != null && sim.t - k.dueT < LATE_GRACE && !sim.isHumanControlled(p)) wall = Math.min(wall, 0.12);
    // An all-out punt block (everybody comes, nobody sets up the return): the shield can't hold them all.
    if (k.type === 'punt' && p.task?.free && !k.launched) wall = 1;
    p.speedCap = wall;
  }
}
const LATE_GRACE = 1.0, LANE_Z = 9, TIRE_AT = 35;

/**
 * Field-goal wall (Dec 16, the owner: "so easy for blockers to get in", playing a goal-line defense): before the kick,
 * nobody lined up inside the wings gets more than `WALL_DOWN` yds into the backfield, whatever defense was called. The
 * line is shoulder to shoulder; he can slide along it to the edge and come round the long way. Run after the collisions.
 */
export function fgWall(sim) {
  const k = sim.kick;
  if (!k || k.type !== 'fg' || k.launched || !k.edgeLat || (sim.ball.state !== 'snap' && sim.ball.state !== 'held')) return;
  for (const p of sim.players) {
    if (p.team === sim.offIdx || p.state === 'down') continue;
    const l = sim.toLocal(p.x, p.z);
    // Inside the wings and still at the line (a man already deep came round the edge: leave him be).
    if (Math.abs(l.lat) > k.edgeLat - 0.3 || l.down >= WALL_DOWN || l.down < WALL_DOWN - 0.6) continue;
    p.x = sim.losX + sim.dir * WALL_DOWN;
    if (p.vx * sim.dir < 0) p.vx = 0;
  }
}
const WALL_DOWN = -1.2;

/** The moment a CPU kicker would kick: remember how far each rusher was (see blockCheck). */
function markDue(sim, kicker) {
  const k = sim.kick;
  k.dueT = sim.t;
  k.dueAt = {};
  for (const d of sim.players) if (d.team !== sim.offIdx) k.dueAt[d.id] = Math.hypot(d.x - kicker.x, d.z - kicker.z);
}
const WALL_R = 1.5, WALL_MIN = 0.5;

/** Field-goal block: only the two edge corners (B1 / B8) come off the edge with a real shot at the kick. */
const edgeMan = (d) => d.slot === 'B1' || d.slot === 'B8';

function blockCheck(sim, kicker, type, range) {
  const kl = sim.toLocal(kicker.x, kicker.z);
  // Long field goals come off the foot lower (and the kicker swings harder): far more of them get blocked.
  const low = type === 'fg' ? 0.4 + Math.max(0, range - 30) / 18 : 0.45;
  const k = sim.kick, lateOK = k.dueAt && sim.t - k.dueT < LATE_GRACE;
  for (const d of sim.players) {
    if (d.team === kicker.team || d.state !== 'active') continue;
    if (type === 'fg' && sim.isHumanControlled(d) && !edgeMan(d)) continue; // a human only blocks a field goal from the edge (owner: no switching to an inside man)
    // A CPU lineman at the wall (fgWall) gets a hand up over the kick now and then (real blocks are mostly these):
    // ~1% of 35-yarders, ~1.5% of 50s, engaged or not.
    const wl = type === 'fg' && !sim.isHumanControlled(d) && (d.pos === 'DT' || d.pos === 'DE') ? sim.toLocal(d.x, d.z) : null;
    if (wl && wl.down < 0.6 && Math.abs(wl.lat - kl.lat) < 1.8 && sim.rng.next() < 0.0025 * low) { popBlock(sim, d, type); return true; }
    if (d.engagement) continue;
    let dist = Math.hypot(d.x - kicker.x, d.z - kicker.z);
    // A late human kick is judged from where the CPU rush was when the kick was due (momentum carries them in).
    if (lateOK && !sim.isHumanControlled(d) && k.dueAt[d.id] != null) dist = Math.max(dist, k.dueAt[d.id]);
    // A free punt-block rusher lays out at the kick from further away.
    const lay = type === 'punt' && d.task?.free ? 4.2 : 2.6;
    if (dist > lay || sim.toLocal(d.x, d.z).down < kl.down + 0.4) continue;
    const reach = Math.pow((lay - dist) / lay, 1.5) * (lay > 2.6 ? 0.6 : 0.26) * low; // owner: blocks were too easy (0.38 -> 0.26)
    if (sim.rng.next() < reach) { popBlock(sim, d, type); return true; }
  }
  return false;
}

/** The ball comes off a blocker's raised hands. */
function popBlock(sim, d, type) {
  const b = sim.ball;
  // TD3: it comes off the blocker's raised hands (it used to pop up from the kicker's foot, a yard or two short of him).
  const hx = d.x - b.x, hz = d.z - b.z, hd = Math.hypot(hx, hz) || 1, go = Math.max(0, hd - 0.45) / hd;
  b.x += hx * go; b.z += hz * go; b.y = 1.9;
  // The ball pops up and dies short of the line.
  b.vx = b.vx * 0.12 + sim.rng.gauss(0, 1.5); b.vz = b.vz * 0.12 + sim.rng.gauss(0, 2); b.vy = sim.rng.range(2, 5);
  b.vx -= sim.dir * (type === 'punt' ? 2.5 : 1.5); // KE4 / ME4: a blocked kick comes off the rusher's hands back toward the kicking team's goal
  b.target = { x: b.x + b.vx * 0.8, z: b.z + b.vz * 0.8 };
  b.T = 0.8;
  sim.kick.blocked = true; sim.kick.blockedBy = d.id; sim.kick.blockedAt = sim.t; // (render: his arms stay up)
  sim.emit('kickBlocked', { player: d.id, kind: type });
}

/**
 * A rusher standing in the ball's path just after the kick gets a hand on it if it's still low enough to reach
 * (about 3 yards in front of the holder for a field goal). This is what a human rusher who beats the protection
 * earns: jumping (A) or laying out (X) at the kick raises the reach. One chance per defender.
 */
function flightBlock(sim) {
  const b = sim.ball, k = sim.kick;
  k.flightTried ||= new Set();
  // Longer kicks fly lower for longer.
  const dist = k.type === 'fg' ? Math.abs(sim.dir * 50 - sim.losX) + 17 : 40;
  const longF = k.type === 'fg' ? 0.6 + Math.max(0, dist - 30) / 25 : 1;
  for (const d of sim.players) {
    if (d.team === sim.offIdx || (d.state !== 'active' && !(d.blockDive && sim.t - d.blockJump < 0.7)) || d.engagement || k.flightTried.has(d.id)) continue;
    const human = sim.isHumanControlled(d) && (k.type !== 'fg' || edgeMan(d));
    if (!human && sim.isHumanControlled(d)) continue; // an inside man the human switched to can't block it
    const jumped = human && d.blockJump != null && sim.t - d.blockJump < 0.6;
    const dove = jumped && d.blockDive;
    const off = Math.hypot(d.x - b.x, d.z - b.z);
    if (off > (dove ? 2.4 : 0.9)) continue; // laid out, arms extended: about a body length of reach
    // CG8: CPU interior rushers jump as the kick leaves (a little reach, not a better chance: CPU block rate stays ~2%).
    const cpuJump = !human && (d.pos === 'DE' || d.pos === 'DT');
    if (cpuJump && d.anim !== 'swat') { d.anim = 'swat'; d.animT = 0; }
    const reach = (dove ? 2.45 : 2.25) + (jumped && !dove ? 0.65 : 0) + (d.pos === 'DE' || d.pos === 'DT' ? 0.15 : 0) + (cpuJump ? 0.3 : 0);
    if (b.y > reach) continue;
    k.flightTried.add(d.id);
    const chance = (human ? (dove ? 0.6 : jumped ? 0.16 : 0.07) : 0.012) * (1 - off / (dove ? 3.2 : 1.4)) * longF;
    if (sim.rng.next() < chance) {
      b.vx = b.vx * 0.12 + sim.rng.gauss(0, 1.5); b.vz = b.vz * 0.12 + sim.rng.gauss(0, 2); b.vy = sim.rng.range(2, 5);
      b.target = { x: b.x + b.vx * 0.8, z: b.z + b.vz * 0.8 };
      b.T = 0.8;
      k.blocked = true; k.blockedBy = d.id; k.blockedAt = sim.t;
      sim.emit('kickBlocked', { player: d.id, kind: k.type });
      return;
    }
  }
}

/**
 * A rusher who misses the ball and keeps going into the kicker: running into the kicker (5) or, at full speed,
 * roughing the kicker (15, automatic first down). Not when the kick was blocked. One flag per kick.
 */
function kickerContact(sim) {
  const k = sim.kick, kicker = sim.players[k.kickerId];
  if (!kicker) return;
  for (const d of sim.players) {
    if (d.team === sim.offIdx || d.state !== 'active' || Math.hypot(d.x - kicker.x, d.z - kicker.z) > 0.75) continue;
    k.kickerHit = true;
    const speed = Math.hypot(d.vx, d.vz);
    if (sim.rng.next() < 0.6 * foulRate(sim)) {
      addFoul(sim, speed > 4.5 && sim.rng.next() < 0.5 ? 'roughing_kicker' : 'running_into_kicker', d.team, d, { spotX: sim.losX });
      kicker.anim = 'falling'; kicker.animT = 0;
    }
    return;
  }
}

/** CG6: a coverage man within a yard of a returner who signaled a fair catch, before the catch: 15 yards (rare, once per kick). */
function fairCatchInterference(sim) {
  const k = sim.kick;
  if (k.fcChecked) return;
  const ret = sim.players.find((p) => p.team === sim.defIdx && p.fairCatch);
  if (!ret) return;
  for (const d of sim.players) {
    if (d.team !== sim.offIdx || d.state !== 'active' || Math.hypot(d.x - ret.x, d.z - ret.z) > 1) continue;
    k.fcChecked = true;
    if (sim.rng.next() < 0.1 * foulRate(sim)) addFoul(sim, 'fc_interference', d.team, d, { spotX: ret.x, spotZ: ret.z });
    return;
  }
}

/** The dynamic kickoff (every kickoff except a declared onside kick): see special.json `kickoff`. */
export const dynamicKickoff = (sim) => sim.offPlay.type === 'kickoff' && sim.offPlay.kick !== 'onside';
export const LANDING_ZONE = 20; // the receiving 20 to the goal line

/** Field-goal distance in yards from a line of scrimmage (yard line = yards from own goal). */
// Whole yards, rounded up (a 52.2-yard kick is announced as 53).
export const fgDistance = (yardLine) => Math.ceil(100 - yardLine + 17 - 1e-6);

/**
 * Launch the ball. params: { type: deep|squib|onside|punt|fg, power 0..1, accuracy (meter error),
 * aim -1..1 (left/right) }.
 */
/**
 * The field goal's flight before the kick, for the aim arc (render/kickAim.js): the same physics as launchKick / updateKickFlight
 * at full power with no hook or slice (his best kick at that aim, wind included), traced from (sx, sz) until it crosses the
 * goalpost plane or comes down short. Pure: no RNG. Returns { pts: [[x, y, z]], good, short } or null without a kicker.
 */
/** The owner (Dec 16): the left stick up / down lifts or lowers a field goal (FG_LOFT deg each way at the same leg speed): higher
 *  clears the line and the bar sooner but carries no farther; lower goes a touch shorter and is easier to block. */
export const FG_LOFT = 7;
/** Height isn't free: a lifted kick loses up to 8% of its distance (the same leg speed at 40 deg used to carry farther than at 33). */
const fgSpeed = (R, loft) => Math.sqrt((R * (1 - 0.08 * Math.max(0, loft || 0)) * GRAVITY) / Math.sin(2 * (loft > 0 ? fgAngle(loft) : (KICKS.fg.angle * Math.PI) / 180)));
export const fgAngle = (loft) => ((KICKS.fg.angle + clamp(loft || 0, -1, 1) * FG_LOFT) * Math.PI) / 180;

export function fgPreview(sim, sx, sz, aim, power = 1, loft = 0) {
  const kicker = sim.players.find((p) => p.team === sim.offIdx && p.slot === 'K') || sim.players.find((p) => p.team === sim.offIdx && p.slot === 'P');
  if (!kicker) return null;
  const kpw = sim.R(kicker, 'kickPower') + (has(kicker, 'bigLeg') ? 3 : 0);
  const R = KICKS.fg.range(kpw) * power * (1 + 0.15 * sim.sl(kicker.team, 'fgPower'));
  const v = fgSpeed(R, loft), theta = fgAngle(loft);
  const plane = (GOAL_X + 10) * sim.dir, az = clamp(aim || 0, -1, 1) * 6, yaw = Math.atan2(az - sz, plane - sx);
  let x = sx, y = 0.5, z = sz, vx = Math.cos(yaw) * v * Math.cos(theta), vz = Math.sin(yaw) * v * Math.cos(theta), vy = v * Math.sin(theta);
  const pts = [[x, y, z]], dt = 1 / 60;
  for (let i = 0; i < 600; i++) {
    vy -= GRAVITY * dt; vx += sim.wind.x * WIND_PUSH * dt; vz += sim.wind.z * WIND_PUSH * dt;
    const nx = x + vx * dt, ny = y + vy * dt, nz = z + vz * dt;
    if ((nx - plane) * sim.dir >= 0) { // crosses the posts: stop exactly on the plane
      const k = (plane - x) / (nx - x || 1e-6); x = plane; y += (ny - y) * k; z += (nz - z) * k; pts.push([x, y, z]);
      return { pts, good: Math.abs(z) < GOALPOST_HALF_WIDTH && y > CROSSBAR, short: y <= CROSSBAR };
    }
    if (ny <= 0) { const k = y / (y - ny || 1e-6); x += (nx - x) * k; z += (nz - z) * k; y = 0; pts.push([x, y, z]); return { pts, good: false, short: true }; }
    x = nx; y = ny; z = nz;
    if (i % 3 === 2) pts.push([x, y, z]);
  }
  return { pts, good: false, short: true };
}

export function launchKick(sim, kicker, params) {
  const b = sim.ball;
  const type = params.type;
  const kac = foot(sim, kicker, type, 'kickAccuracy');
  const kpw = foot(sim, kicker, type, 'kickPower') + (has(kicker, 'bigLeg') ? 3 : 0); // Big Leg: a few more yards
  // Punt styles: a pooch uses its own flight; a coffin corner aims for the sideline about 8 yards from the goal line.
  const style = type === 'punt' ? params.style || 'normal' : null;
  const spec = style === 'pooch' ? KICKS.pooch : KICKS[type];
  // A mis-timed meter press is a shank, not a dribbler that dies at the tee.
  // Dec 16 (the owner): power in the red cap (or left to run out) = an overkick: a kickoff sails out of bounds (their ball at the 40),
  // a punt is shanked short and sideways, a field goal is shanked wide.
  const shank = !!params.over && type !== 'onside';
  const power = shank && type === 'punt' ? 0.45 + sim.rng.next() * 0.15 : clamp(params.power, type === 'fg' ? 0.05 : type === 'squib' ? 0.6 : 0.45, 1);
  const kickKey = type === 'fg' ? 'fg' : type === 'punt' ? 'punt' : 'kickoff';
  const R = (type === 'onside' ? spec.range(kpw) : spec.range(kpw) * power * reach(kicker, type)) * (1 + 0.15 * sim.sl(kicker.team, kickKey + 'Power'));
  let theta = (spec.angle * Math.PI) / 180;
  let v = Math.sqrt((R * GRAVITY) / Math.sin(2 * theta));
  if (type === 'fg') { theta = fgAngle(params.loft); v = fgSpeed(R, params.loft); }
  // Aim: a point downfield; field goals aim at the posts.
  let ax, az;
  const sx = b.x, sz = b.z;
  if (type === 'fg') {
    ax = GOAL_X * sim.dir + 10 * sim.dir; // goalposts sit on the end line
    az = clamp(params.aim || 0, -1, 1) * 6;
  } else {
    ax = sx + sim.dir * R;
    if (params.to) { // a human's spot: the full leg, launched higher the shorter it is, and he plays the wind; the meter's power falls short of it
      const want = Math.hypot(params.to.x - sx, params.to.z - sz) || 1, full = R / power;
      theta = Math.max(theta, Math.min(1.22, (Math.PI - Math.asin(Math.min(1, (want / full) * Math.sin(2 * theta)))) / 2));
      v = Math.sqrt((want * power * GRAVITY) / Math.sin(2 * theta));
      const T = (2 * v * Math.sin(theta)) / GRAVITY;
      ax = params.to.x - 0.5 * sim.wind.x * WIND_PUSH * T * T;
    }
    az = params.to ? params.to.z - 0.5 * sim.wind.z * WIND_PUSH * (2 * v * Math.sin(theta) / GRAVITY) ** 2 : sz + clamp(params.aim || 0, -1, 1) * (type === 'punt' ? 14 : type === 'onside' ? 8 : 18);
    if (type === 'onside') {
      // Onside: angled toward a sideline but still past the 10 yards it has to go (a short hop the hands team chases).
      const lat = clamp(params.aim || 0, -1, 1) * 11, down = 10.5;
      ax = sx + sim.dir * down; az = sz + lat;
      v = Math.sqrt((Math.hypot(down, lat) * GRAVITY) / Math.sin(2 * theta));
    }
    if (!params.to && (style === 'coffin' || style === 'pooch')) {
      // Coffin corner: out of bounds around their 8, on the chosen side (right if aiming straight). Pooch: high and
      // soft to about their 9 (coverage gets there for a fair catch or a downing). Never longer than his leg allows.
      const side = Math.sign(params.aim || 1);
      ax = GOAL_X * sim.dir - (style === 'coffin' ? 8 : 9) * sim.dir;
      az = style === 'coffin' ? side * (HALF_WIDTH + 0.8) : az;
      const want = Math.hypot(ax - sx, az - sz);
      if (want > R) { const k = R / want; ax = sx + (ax - sx) * k; az = sz + (az - sz) * k; }
      v = Math.sqrt((Math.min(R, want) * GRAVITY) / Math.sin(2 * theta));
    }
  }
  let yaw = Math.atan2(az - sz, ax - sx);
  const side = shank ? (sim.rng.next() < 0.5 ? -1 : 1) : 0;
  if (shank && type === 'fg') yaw = Math.atan2(side * (GOALPOST_HALF_WIDTH + 2 + sim.rng.next() * 3) - sz, ax - sx);
  else if (shank && type === 'punt') yaw += side * (0.3 + sim.rng.next() * 0.25);
  else if (shank) yaw = Math.atan2(side * (HALF_WIDTH + 4) - sz, sim.dir * R * 0.8); // kickoff: out of bounds in the air
  // Accuracy: meter error (hook/slice) scaled by the kicker's accuracy, plus a little natural noise.
  // Real kickers miss: ~2.4 deg spread for an 85-accuracy CPU kicker (NFL: ~82% from 40-49, ~65-70% from 50+). A human's meter press replaces
  // most of that randomness with skill.
  const human = sim.humanTeam === sim.offIdx;
  const noise = (human ? 0.5 + (100 - kac) * 0.04 : 0.6 + (100 - kac) * 0.1) * (type === 'fg' ? 0.7 + 0.5 * power : 1) * (sim.cfg.iced && !human ? 1.15 : 1) * (sim.kick?.badSnap ? 1.6 : 1) * (sim.kick?.standInSnap ? 1.4 : 1) * (1 - 0.5 * sim.sl(kicker.team, kickKey + 'Accuracy'));
  let errDeg = (params.accuracy || 0) * 26 * (1.3 - kac / 100) + sim.rng.gauss(0, noise);
  if (shank) errDeg = side * Math.abs(errDeg) * (type === 'fg' ? 1 : 0.3); // the miss only gets worse (+ deg is always toward +z)
  const errRad = (errDeg * Math.PI) / 180 * (sim.dir > 0 ? 1 : -1);
  // HF9: a field goal's miss is partly a hook / slice: 60% off the foot, the rest curves in over the flight (same end point).
  const curl = type === 'fg' ? 0.4 : 0;
  yaw += errRad * (1 - curl);
  const vh = v * Math.cos(theta);
  b.state = 'kick';
  b.kind = type;
  b.x = sx; b.z = sz; b.y = type === 'fg' || type === 'punt' ? 0.5 : 0.2;
  b.vx = Math.cos(yaw) * vh;
  b.vz = Math.sin(yaw) * vh;
  b.vy = v * Math.sin(theta);
  b.t = 0;
  b.carrier = -1;
  b.bounces = 0;
  b.kicker = kicker.id;
  b.pow = power; // EE7 (render): a harder kick turns over faster
  b.pooch = style === 'pooch'; // IF9: a high soft punt checks up near where it lands
  b.eoe = type === 'punt' && (style === 'pooch' || power < 0.7 || Math.abs(errDeg) > 8); // EE6 (render): a pooch or a shank turns end over end
  if (b.eoe && !b.pooch) { b.vx *= 0.93; b.vz *= 0.93; } // JE6: a shank tumbling end over end doesn't carry like a spiral
  b.kickedFrom = { x: sx, z: sz };
  // Predicted landing point (ignoring bounces) for returners and coverage.
  const T = (2 * b.vy) / GRAVITY;
  b.T = T;
  b.curve = curl ? (2 * vh * curl * errRad) / T : 0; // lateral yd/s² so the curl adds ~vh·T·curl·err by the landing
  b.yaw0 = yaw;
  b.target = { x: sx + b.vx * T + 0.5 * sim.wind.x * WIND_PUSH * T * T, z: sz + b.vz * T + 0.5 * sim.wind.z * WIND_PUSH * T * T };
  sim.kick.launched = true;
  sim.kick.launchT = sim.t;
  sim.kick.style = type; // deep / squib / onside / punt / fg (kick.type stays kickoff/punt/fg)
  sim.possTeam = sim.defIdx; // ball belongs to nobody in the air; the receiving team blocks
  sim.emit('kick', { kind: type, power, kicker: kicker.id });
  if (type === 'fg' || type === 'punt') blockCheck(sim, kicker, type, R);
  for (const p of sim.players) {
    // Dynamic kickoff: the coverage stays put at the receiving 40 until the ball hits the ground or a player.
    if (p.team === sim.offIdx && p.task && ['pass_block', 'hold_kick', 'cover_wait'].includes(p.task.type)) p.task = { type: 'cover', safety: !!p.task.safety, hold: dynamicKickoff(sim) };
    // The punt-rush unit (and the safe call's hold men) turns and blocks for the return (it used to just jog back without blocking anyone).
    if (p.team !== sim.offIdx && (p.task?.type === 'st_rush' || p.task?.type === 'st_hold') && type === 'punt') p.task = { type: 'kr_block', drive: { x: -sim.dir, z: 0 } };
    if (p.engagement) sim.breakEngagement(p.engagement);
    if (type === 'punt' && p.team === sim.offIdx && p.slot !== 'GL' && p.slot !== 'GR') p.noEngageT = 1.2 + (p.id % 4) * 0.1; // the shield lets its men go and gets a step before anybody turns to block it
  }
  // Kickoff return: every blocker up front takes one man, in order across the field, and turns him away from the lane
  // (the called side, else the middle), so the returner has a hole to read instead of a crowd.
  if (dynamicKickoff(sim)) {
    const across = (team, t) => sim.players.filter((p) => p.team === team && p.task?.type === t).sort((a, b) => a.z - b.z);
    const men = across(sim.offIdx, 'cover'), lane = (sim.returnSide || 0) * LANE_Z;
    across(sim.defIdx, 'kr_block').forEach((p, i, all) => {
      const m = men[Math.round((i * (men.length - 1)) / Math.max(1, all.length - 1))];
      if (!m) return;
      p.task.man = m.id;
      p.task.drive = { x: -sim.dir * 0.5, z: m.z >= lane ? 0.5 : -0.5 };
    });
  }
  // A human on the kicking team takes over a coverage man in the middle of the field.
  if (sim.humanTeam === sim.offIdx && type !== 'fg') {
    let best = null, bd = 1e9;
    for (const p of sim.players) {
      if (p.team !== sim.offIdx || p.task?.type !== 'cover') continue;
      const d = Math.abs(p.z - b.target.z) + (p.slot === 'C' ? 50 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) sim.controlledId = best.id;
  }
}

// ---------- Setup at the snap ----------
export function setupSpecialSnap(sim) {
  const type = sim.offPlay.type;
  const k = (sim.kick = { type, launched: false, snapDone: type === 'kickoff', kickerId: -1, resolved: false });
  const kickerSlot = type === 'punt' ? 'P' : 'K';
  const kicker = sim.bySlot(sim.offIdx, kickerSlot);
  k.kickerId = kicker ? kicker.id : -1;
  for (const p of sim.players) {
    p.state = 'active';
    if (p.team === sim.offIdx) {
      if (p.id === k.kickerId) p.task = { type: 'kicker' };
      else if (p.slot === 'H') p.task = { type: 'hold_kick' };
      else if (type === 'kickoff') p.task = { type: 'cover_wait', safety: p.slot === 'L5' || p.slot === 'R5' };
      else if (p.slot === 'GL' || p.slot === 'GR') p.task = { type: 'cover' };
      else p.task = { type: 'pass_block', releaseAt: type === 'punt' ? 0.15 + (p.slot === 'C' ? 0.35 : (p.id % 4) * 0.06) : 99 };
    } else {
      if (p.slot === 'KR' || p.slot === 'PR') p.task = { type: 'returner' };
      else if (type === 'punt' && sim.returnScheme === 'safe' && !/^V/.test(p.slot)) {
        // Safe: the hands team stays home against a fake: everybody but the jammers covers someone or sits short.
        const l = sim.toLocal(p.x, p.z);
        p.task = Math.abs(l.lat) < 6 ? { type: 'st_hold', spot: sim.toWorld(Math.max(2, l.down + 3), l.lat) } : { type: 'st_rush', soft: true };
      } else if (type === 'punt' && /^V/.test(p.slot) && sim.returnScheme === 'block') {
        p.task = { type: 'st_rush', block: true }; // all-out block: the jammers come too
      } else if (type === 'punt' && /^V/.test(p.slot)) {
        const g = sim.bySlot(sim.offIdx, p.slot[1] === 'L' ? 'GL' : 'GR');
        p.task = { type: 'kr_block', target: g ? g.id : undefined, drive: { x: -sim.dir, z: 0 } };
      } else if (type === 'kickoff') p.task = { type: 'kr_block', drive: { x: -sim.dir, z: 0 } };
      else p.task = { type: 'st_rush', block: sim.returnScheme === 'block' };
    }
  }
  // All-out punt block: the two rushers lined up closest to the snapper come free (an overload the shield can't fit).
  if (type === 'punt' && sim.returnScheme === 'block') {
    // The two end rushers of the front come off the edges, outside the wings, where nobody can fit them.
    const r = sim.players.filter((p) => p.team !== sim.offIdx && p.task?.type === 'st_rush' && Math.abs(sim.toLocal(p.x, p.z).lat) < 8).sort((a, b) => Math.abs(sim.toLocal(b.x, b.z).lat) - Math.abs(sim.toLocal(a.x, a.z).lat));
    for (const p of r.slice(0, 2)) { p.task.free = true; p.task.side = Math.sign(sim.toLocal(p.x, p.z).lat) || 1; }
  }
  // Long snap to the punter / holder.
  if (type === 'punt' || type === 'fg') {
    const to = type === 'punt' ? kicker : sim.bySlot(sim.offIdx, 'H');
    const c = sim.bySlot(sim.offIdx, 'C');
    if (to && c) {
      sim.ball.state = 'snap';
      sim.ball.t = 0;
      // The snapper matters (UPDATE 5.7): a real long snapper (KAC = snap accuracy) gets it back fast and on target.
      // Anyone filling in is slow, puts it high or low, and now and then loses it (a live ball).
      const fill = c.pos !== 'LS';
      const q = fill ? 0.5 : clamp(sim.R(c, 'kickAccuracy') / 100, 0.4, 1);
      const wx = sim.cfg.weather?.type === 'rain' ? 1.6 : sim.cfg.weather?.type === 'snow' ? 1.3 : 1; // FF5: a wet ball squirts
      const roll = sim.rng.next();
      const lost = fill && roll < 0.06 * wx;
      const bad = lost || roll < (fill ? 0.3 : 0.001 + (1 - q) * (1 - q) * 0.12) * wx;
      sim.ball.T = (type === 'punt' ? 0.75 : 0.42) * (fill ? 1.5 : 1 + (1 - q) * 0.45) + (bad ? 0.35 : 0);
      sim.ball.muff = lost;
      k.standInSnap = fill;
      if (bad) { k.badSnap = true; k.lowSnap = fill && sim.rng.next() < 0.5; sim.emit('badSnap', { player: c.id }); }
      sim.ball.from = { x: c.x, y: 0.4, z: c.z };
      sim.ball.carrier = to.id;
    }
  } else {
    sim.ball.state = 'tee';
  }
  sim.emit('snap');
}

/** CPU kick decisions (power/accuracy/aim) for the kicking team. */
export function cpuKickParams(sim, kicker) {
  const type = sim.offPlay.type;
  const rng = sim.rng;
  const leg = (t) => kickRange(t, foot(sim, kicker, t, 'kickPower')) * reach(kicker, t);
  const accErr = 0; // CPU spread comes from launchKick's rating-based noise
  if (type === 'fg') {
    const dist = Math.abs(GOAL_X * sim.dir + 10 * sim.dir - sim.ball.x);
    const need = (dist + 6) / leg('fg');
    const T = dist / 21; // LE6: aims into a crosswind (about its drift over the flight, a touch less: kickers under-play it)
    return { type: 'fg', power: clamp(need * 1.08 + 0.05, 0.6, 1), accuracy: accErr, aim: clamp(-0.6 * 0.5 * sim.wind.z * WIND_PUSH * T * T / 6, -0.6, 0.6) };
  }
  if (type === 'punt') {
    const toGoal = (GOAL_X - sim.ball.x * sim.dir);
    const full = leg('punt');
    // Pin it deep: from midfield-ish, aim to land around the 14 (Dec 16: landing at the 10 rolled into the end zone ~85% of the time).
    const power = toGoal - 14 < full ? clamp((toGoal - 14) / full, 0.45, 1) : clamp(0.92 + rng.gauss(0, 0.05), 0.7, 1);
    if (toGoal < 50) return { type: 'punt', power: 1, accuracy: accErr, aim: rng.gauss(0, 0.25), style: 'pooch' }; // JH5: from their side of midfield, pooch it
    return { type: 'punt', power, accuracy: accErr, aim: rng.gauss(0, 0.25) };
  }
  const style = sim.offPlay.kick || 'deep';
  if (style === 'onside') return { type: style, power: 1, accuracy: accErr, aim: (rng.next() < 0.5 ? -1 : 1) * (0.7 + rng.next() * 0.3) }; // to one sideline
  // Dynamic kickoff: a touchback gives them the 35, so kickers aim for the landing zone (deep kicks around the 5,
  // squibs around the 15), with some spread — a few land in the end zone or come up short.
  const toGoal = GOAL_X - sim.ball.x * sim.dir; // yards from the kick to the receiving goal line
  const land = style === 'squib' ? 15 + rng.gauss(0, 3) : 5 + rng.gauss(0, 4.5);
  const power = clamp((toGoal - land) / leg(style), 0.6, 1);
  return { type: style, power, accuracy: accErr, aim: rng.gauss(0, 0.3) };
}

// ---------- Per-tick special teams logic ----------
export function updateSpecial(sim, dt, input) {
  const k = sim.kick;
  if (!k) return;
  const b = sim.ball;
  const kicker = sim.players[k.kickerId];
  const humanKicks = sim.humanTeam === sim.offIdx;
  protectionWall(sim);
  // Human meter.
  if (humanKicks && sim.meter && !k.launched) {
    if (input?.pressed.A && sim.meter.phase !== 'done' && sim.meter.phase !== 'idle') meterPress(sim.meter);
    updateMeter(sim.meter, dt);
    if (input) sim.kickAim = clamp(sim.kickAim + input.lx * dt * 1.2 * (sim.camDir > 0 ? 1 : -1), -1, 1);
    if (input) kickSpot(sim, input.lx, input.ly, dt);
    if (input && sim.offPlay.type === 'fg') sim.kickLoft = clamp((sim.kickLoft || 0) - (input.ly || 0) * dt * 1.2, -1, 1);
  }
  const ready = !humanKicks || (sim.meter && sim.meter.phase === 'done');
  const params = () => humanKicks
    ? { type: sim.offPlay.type === 'kickoff' ? sim.offPlay.kick || 'deep' : sim.offPlay.type, power: sim.meter.power, accuracy: sim.meter.accuracy, over: sim.meter.over, aim: sim.kickAim, loft: sim.kickLoft, style: sim.kickStyle, to: kickSpot(sim) }
    : cpuKickParams(sim, kicker);

  if (!k.launched && kicker && kicker.state === 'active') {
    if (k.type === 'kickoff') {
      // Approach and kick off the tee.
      // Approach right away; kick once at the ball and the meter is set.
      if (sim.t > 0.3) {
        const d = seek(kicker, b.x - sim.dir * 0.4, b.z, sim.offPlay.kick === 'squib' ? 0.6 : 0.75, ready ? 0.05 : 1.2); // IH7: a softer approach for a squib
        kicker.face = { x: b.x + sim.dir * 10, z: b.z };
        if (ready && d < 0.5) { kicker.anim = 'kick'; kicker.animT = 0; launchKick(sim, kicker, params()); }
      } else stop(kicker);
    } else if (k.type === 'punt') {
      if (b.state === 'held' && b.carrier === kicker.id) {
        k.heldT = (k.heldT || 0) + dt;
        // The punter's two steps into the kick (a real operation is ~2.0-2.2 s snap to kick).
        if (k.heldT < 0.9) moveDir(kicker, sim.dir, 0, 0.22); else stop(kicker);
        kicker.face = { x: kicker.x + sim.dir * 10, z: kicker.z };
        if (k.heldT > 1.1 && k.dueT == null) markDue(sim, kicker);
        if (ready && k.heldT > (humanKicks ? 0.35 : 1.1)) { kicker.anim = 'kick'; kicker.animT = 0; launchKick(sim, kicker, params()); }
      } else stop(kicker);
    } else if (k.type === 'fg') {
      const holder = sim.bySlot(sim.offIdx, 'H');
      const held = b.state === 'held' && holder && b.carrier === holder.id;
      if (held) {
        k.heldT = (k.heldT || 0) + dt;
        b.y = 0.35;
        if (k.heldT > 0.2) {
          const d = seek(kicker, holder.x + sim.dir * 0.2, holder.z - 0.5, 0.55, ready ? 0.05 : 1.0);
          kicker.face = { x: kicker.x + sim.dir * 10, z: kicker.z };
          if (d < 0.7 && k.dueT == null) markDue(sim, kicker);
          if (ready && d < 0.7) {
            kicker.anim = 'kick'; kicker.animT = 0;
            b.x = holder.x + sim.dir * 0.5; b.z = holder.z;
            launchKick(sim, kicker, params());
          }
        } else stop(kicker);
      } else stop(kicker);
    }
  }

  // Ball in flight after the kick.
  if (b.state === 'kick') updateKickFlight(sim, dt);
  runSpecialAI(sim, dt);
}

function updateKickFlight(sim, dt) {
  const b = sim.ball;
  const k = sim.kick;
  b.t += dt;
  const px = b.x;
  b.vy -= GRAVITY * dt;
  // Wind pushes the ball while it's up.
  if (b.y > 0.3) { b.vx += sim.wind.x * WIND_PUSH * dt; b.vz += sim.wind.z * WIND_PUSH * dt; } // not once it's skidding on the turf
  if (b.curve && b.y > 0.3 && !k.blocked) { b.vx -= Math.sin(b.yaw0) * b.curve * dt; b.vz += Math.cos(b.yaw0) * b.curve * dt; }
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  b.spin += dt * 12;
  // A blocked punt / field goal is a live ball once it comes down: anyone can scoop it (the defense can return it).
  if (k.blocked && (k.type === 'fg' || k.type === 'punt') && b.y <= 0.3 && b.vy < 0 && b.t > 0.15) {
    k.resolved = true;
    b.state = 'loose'; b.y = 0.3; b.vy = Math.abs(b.vy) * 0.3;
    b.looseFrom = sim.offIdx;
    sim.emit('looseKick', {});
    return;
  }

  if ((k.type === 'fg' || k.type === 'punt') && !k.blocked && b.t < 0.4) flightBlock(sim);
  if ((k.type === 'fg' || k.type === 'punt') && !k.blocked && !k.kickerHit && b.t < 0.7) kickerContact(sim);
  if (k.type === 'punt' && b.bounces === 0 && b.vy < 0) fairCatchInterference(sim);

  if (k.type === 'fg') {
    const plane = (GOAL_X + 10) * sim.dir;
    if (!k.resolved && (px - plane) * (b.x - plane) <= 0) {
      k.resolved = true;
      let good = Math.abs(b.z) < GOALPOST_HALF_WIDTH && b.y > CROSSBAR;
      // DG7: a ball that reaches the plane right on an upright or the crossbar clangs off it (mostly back out: no good).
      const onPost = Math.abs(Math.abs(b.z) - GOALPOST_HALF_WIDTH) < 0.18 && b.y > CROSSBAR - 0.1, onBar = Math.abs(b.y - CROSSBAR) < 0.15 && Math.abs(b.z) < GOALPOST_HALF_WIDTH;
      if ((onPost || onBar) && sim.rng.next() < 0.6) {
        good = onBar && sim.rng.next() < 0.35; // off the crossbar it sometimes drops over
        b.vx *= good ? 0.2 : -0.25; b.vz = onPost ? -Math.sign(b.z) * (1 + sim.rng.next()) : b.vz * 0.3; b.vy = Math.min(b.vy, 0) * 0.3;
        b.hop = 1; k.doink = true; sim.emit('fgDoink', { post: onPost });
      }
      k.fgGood = good;
      sim.emit(good ? 'fieldGoal' : 'fgMiss', { wide: Math.abs(b.z) >= GOALPOST_HALF_WIDTH, short: b.y <= CROSSBAR });
      sim.whistle('fg');
    } else if (!k.resolved && b.y <= 0.15) {
      k.resolved = true;
      k.fgGood = false;
      sim.emit('fgMiss', { short: true });
      sim.whistle('fg');
    }
    return;
  }

  // Catchable kicks: in the air on the way down, or loose on the ground after a bounce.
  const onGround = b.bounces > 0 && b.y <= 0.35;
  if ((b.vy < 0 && b.y < 2.6 && b.y > 0.3) || onGround) {
    // The kicking team can only recover a kickoff once it has gone 10 yards.
    const traveled = (b.x - b.kickedFrom.x) * sim.dir;
    for (const p of sim.players) {
      if (p.state !== 'active' || p.engagement) continue;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      const isRet = p.task?.type === 'returner';
      if (k.muffed && (p.recoverTry || 0) > sim.t) continue; // the muffer can't re-grab it at once
      if (d > (isRet || onGround ? 1.2 : 0.7)) continue;
      // Touched by a man standing short of the landing zone before it got there: the same dead ball as one that lands there.
      if (isRet && b.bounces === 0 && k.type === 'kickoff' && dynamicKickoff(sim) && GOAL_X + p.x * sim.teamDir(sim.defIdx) > LANDING_ZONE) { kickDead(sim, 'kickShort'); return; }
      // Only the receiving team fields kicks in the air (kicking team must let it land, except onside).
      // Dec 16 (the owner: the punting team never downs it): a cover man who gets to a bouncing punt short of the goal line downs it there.
      if (p.team === sim.offIdx && k.type === 'punt' && b.bounces > 0 && !k.muffed && d < 1 && b.x * sim.dir < GOAL_X - 0.3 && !sim.isHumanControlled(p)) { kickDead(sim, 'downed'); return; }
      if (p.team === sim.offIdx && !(k.type === 'kickoff' && b.bounces > 0 && traveled >= 10) && !k.muffed) continue;
      if (p.team === sim.defIdx && !isRet && b.bounces === 0) {
        // FF8: a punt coming down onto an up-man's back / helmet is touched by the receiving team: a live ball, either side's.
        if (k.type === 'punt' && !k.muffed && b.y < 1.9 && d < 0.5) {
          k.muffed = true;
          const a = Math.atan2(b.vz, b.vx) + (sim.rng.next() - 0.5) * 1.6;
          b.vx = Math.cos(a) * 3; b.vz = Math.sin(a) * 3; b.vy = 1.6; b.bounces = 1; b.line = a;
          p.recoverTry = sim.t + 0.4;
          sim.emit('kickTouched', { player: p.id });
          return;
        }
        continue;
      }
      if ((p.team === sim.offIdx || (k.style === 'onside' && !isRet)) && !securesLooseKick(sim, p)) continue;
      catchKick(sim, p);
      return;
    }
  }
  // Out of bounds or through the end zone.
  if (Math.abs(b.z) > HALF_WIDTH) { kickDead(sim, 'kickOOB'); return; }
  if (b.x * sim.dir > END_X) { kickDead(sim, 'touchback'); return; }

  if (b.y <= 0.12 && b.vy < 0) {
    b.y = 0.12;
    // CK4: a soft touch after the first hop is the ball rolling / skidding along the turf, not a new bounce: friction slows it
    // (more on wet grass) and it keeps its line (the old code turned it at random every tick it touched the ground).
    if (b.bounces > 0 && b.vy > -1.5 && k.style !== 'onside') {
      b.vy = 0;
      const sp = Math.hypot(b.vx, b.vz), wet = sim.cfg.weather?.type === 'rain' || sim.cfg.weather?.type === 'snow';
      const f = sp > 0 ? Math.max(0, sp - (wet ? (sim.cfg.weather?.type === 'snow' ? 12 : 9) : sim.surface === 'turf' ? 4.8 : 6) * dt) / sp : 0; // EE8: carpet lets it skid on
      b.vx *= f; b.vz *= f;
      b.rolling = true;
    } else {
    b.bounces++;
    if (b.bounces === 1) {
      sim.emit('kickLanded', {});
      // Dynamic kickoff: short of the landing zone = dead, the receiving 40. One that comes down in the end zone is live: run it out or down it (the 35).
      if (k.type === 'kickoff' && dynamicKickoff(sim)) {
        k.landYL = GOAL_X + b.x * sim.teamDir(sim.defIdx);
        if (k.landYL > LANDING_ZONE) { kickDead(sim, 'kickShort'); return; }
      }
    }
    const sp = Math.hypot(b.vx, b.vz);
    if (k.style === 'onside') {
      // Onside kicks are meant to hop wildly.
      const yaw = Math.atan2(b.vz, b.vx) + sim.rng.gauss(0, 0.5);
      // CG10: the first hop is a high pop-up (big vy, loses speed) or a hard skid (low, keeps its speed), 50/50.
      const pop = b.bounces === 1 && sim.rng.next() < 0.5, skidHop = b.bounces === 1 && !pop;
      b.vx = Math.cos(yaw) * sp * (pop ? 0.6 : skidHop ? 0.9 : 0.75); b.vz = Math.sin(yaw) * sp * (pop ? 0.6 : skidHop ? 0.9 : 0.75);
      b.vy = Math.abs(b.vy) * (pop ? 0.75 + sim.rng.next() * 0.2 : skidHop ? 0.08 + sim.rng.next() * 0.08 : 0.3 + sim.rng.next() * 0.25);
    } else {
      // CK2 / CK3: a prolate ball. Landing on its belly it skids on along its line and hops low; landing on a point it
      // kicks up higher and off at an angle, losing more speed. Every hop stays inside a cone around the line it was kicked
      // on (b.line), so a squib can't wander 20 yards across the field.
      if (b.line == null) b.line = Math.atan2(b.vz, b.vx);
      const point = sim.rng.next() < 0.35;
      let yaw = Math.atan2(b.vz, b.vx) + (point ? clamp(sim.rng.gauss(0, 0.22), -0.35, 0.35) : sim.rng.gauss(0, 0.06));
      let dy = yaw - b.line; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      yaw = b.line + clamp(dy, -0.3, 0.3);
      let keep = point ? 0.4 + sim.rng.next() * 0.15 : 0.6 + sim.rng.next() * 0.12;
      if (sim.cfg.weather?.type === 'snow') keep *= 0.85; // FF6: snow eats the hop
      if (b.pooch) keep *= 0.6;
      // DC1: an end-over-end punt landing nose first sometimes checks up and kicks back toward the kicker (backspin).
      if (k.type === 'punt' && b.bounces === 1 && point && sim.rng.next() < 0.3) { b.line += Math.PI; yaw = b.line + sim.rng.gauss(0, 0.15); keep = 0.15 + sim.rng.next() * 0.12; sim.emit('puntCheck', {}); }
      b.vx = Math.cos(yaw) * sp * keep; b.vz = Math.sin(yaw) * sp * keep;
      b.vy = Math.abs(b.vy) * (point ? 0.45 + sim.rng.next() * 0.3 : 0.2 + sim.rng.next() * 0.15);
      b.hop = point ? 1 : 0; // render: end over end on a point bounce
      if (sp * keep < 1.2 && b.vy < 1) { b.vx = b.vz = b.vy = 0; }
    }
    }
  }
  // Ball stopped rolling: punts are downed where they stop (in the end zone = touchback).
  const rolling = Math.hypot(b.vx, b.vz);
  if (b.bounces > 0 && (rolling < 1.2 || b.t > 7.5)) {
    if (k.type === 'punt') {
      // Kicking team downs it once it settles (or it dies on its own).
      const toucher = sim.players.find((p) => p.team === sim.offIdx && Math.hypot(p.x - b.x, p.z - b.z) < 1.2);
      if (toucher || b.t > 7.5) kickDead(sim, b.x * sim.dir > GOAL_X ? 'touchback' : 'downed');
    } else if (b.x * sim.dir > GOAL_X) kickDead(sim, 'touchback');
    else {
      // A loose kickoff nobody falls on is the receiving team's ball where it stops.
      k.restT = (k.restT || 0) + dt;
      if (k.restT > 2.5) kickDead(sim, 'downed');
    }
  }
}

/**
 * Someone gets a hand on a loose kickoff. Onside kicks hop and spin, so even the receiving team's
 * hands team doesn't always secure it; the kicking team has it much harder, especially in a scrum.
 * A failed try knocks the ball loose.
 */
function securesLooseKick(sim, p) {
  if ((p.recoverTry || 0) > sim.t) return false;
  p.recoverTry = sim.t + 0.5;
  const b = sim.ball;
  const hands = sim.R(p, 'catching') * 0.002;
  let chance;
  // An onside kick skips hard and sideways off the turf: hard to field cleanly while it's still moving fast.
  const skid = sim.kick?.style === 'onside' && Math.hypot(b.vx, b.vz) > 3 ? 0.26 : 1;
  if (p.team === sim.defIdx) chance = (0.5 + hands) * skid;
  else {
    const crowd = sim.players.filter((q) => q.team === sim.defIdx && q.state === 'active' && Math.hypot(q.x - b.x, q.z - b.z) < 2.2).length;
    chance = (0.6 + hands) * (crowd ? 1 / crowd : 1);
  }
  if (sim.rng.next() < chance) return true;
  // Batted around: squirts off in a random direction.
  const a = sim.rng.next() * Math.PI * 2, sp = 2 + sim.rng.next() * 3;
  b.vx = Math.cos(a) * sp; b.vz = Math.sin(a) * sp; b.vy = 1.2; b.line = a; // its next hops follow the new line
  b.y = Math.max(b.y, 0.2);
  return false;
}

function catchKick(sim, p) {
  const b = sim.ball;
  const k = sim.kick;
  b.state = 'held';
  p.anim = 'catch'; p.animT = 0;
  p.face = null; // he was watching the ball, now in his arms: facing it spun him round and read as a crouched shuffle after a fair catch
  const recvDir = sim.teamDir(sim.defIdx);
  // CG1: a returner fielding a punt in the air muffs it now and then (twice as often in rain): a live loose kick that
  // either team can recover (the kicking team via securesLooseKick, as on an onside kick).
  if (k.type === 'punt' && p.team === sim.defIdx && b.bounces === 0 && !p.fairCatch && !k.muffed) {
    const rain = (sim.cfg.weather?.type === 'rain' ? 2 : sim.cfg.weather?.type === 'snow' ? 1.5 : 1) + Math.min(0.6, Math.hypot(sim.wind.x, sim.wind.z) * 0.06); // EI1: snow and a swirling wind too
    if (sim.rng.next() < 0.02 * rain * (1 - (sim.R(p, 'catching') - 70) * 0.004)) {
      k.muffed = true;
      const a = sim.rng.next() * Math.PI * 2;
      b.vx = Math.cos(a) * 2.5; b.vz = Math.sin(a) * 2.5; b.vy = 2.2; b.bounces = 1; b.line = a;
      b.state = 'kick'; p.recoverTry = sim.t + 0.5; p.anim = 'drop'; p.animT = 0;
      sim.emit('muff', { player: p.id });
      return;
    }
  }
  k.caughtAt = { x: b.x, z: b.z };
  sim.stats.returner = p.team === sim.defIdx ? p.id : null;
  sim.emit('kickCaught', { player: p.id });
  if (p.team === sim.offIdx) {
    // The kicking team recovered it (onside kick, muffed punt): dead right there, they can't run with it. In the end zone it's a touchdown.
    sim.emit('onsideRecovered', { player: p.id });
    sim.possTeam = sim.offIdx;
    sim.setRunner(p, 'onside');
    sim.whistle(p.x * sim.dir >= GOAL_X ? 'td' : 'recovered');
    return;
  }
  // Fair catch (punts): called while the ball was in the air.
  if (k.type === 'punt' && p.fairCatch) {
    b.carrier = p.id;
    sim.possTeam = sim.defIdx;
    kickDead(sim, 'fairCatch');
    return;
  }
  // Kneel in the end zone for a touchback.
  const deep = -b.x * recvDir - GOAL_X; // yards deep in own end zone (positive = in end zone)
  // CPU returner: a kickoff caught in the air in the end zone is a touchback to the 35, better than most returns;
  // one that bounced in from the landing zone only comes out to the 20, so he usually brings that one out.
  const cpuKneel = !sim.isHumanControlled(p) && k.type === 'kickoff' && (dynamicKickoff(sim) ? (k.landYL >= 0 ? deep > 3 : deep > 0.3) : deep > 2.5);
  if (deep > 0 && (p.kneel || cpuKneel)) {
    b.carrier = p.id;
    p.kneeling = true; p.state = 'down'; p.downT = 3; p.anim = 'kneel'; p.vx *= 0.3; p.vz *= 0.3; // DG10: he takes a knee in the end zone
    sim.possTeam = sim.defIdx;
    kickDead(sim, 'touchback');
    return;
  }
  p.caughtInEZ = deep > 0;
  if (deep > 0 && k.type === 'kickoff') k.touchbackYL = kickoffTouchback(sim); // tackled in there: the same spot as a knee
  sim.setRunner(p, 'return');
  // Securing a kick costs a beat before the return gets going.
  // DG3: one already moving upfield at the catch takes it in stride (catch and go in one motion).
  const inStride = -p.vx * sim.dir > 2;
  const crowded = sim.players.some((q) => q.team === sim.offIdx && q.state === 'active' && Math.hypot(q.x - p.x, q.z - p.z) < 3); // NB5: a cover man right there: he gathers himself first
  p.speedCap = inStride ? 0.85 : 0.8; p.recoverAt = sim.t + (inStride ? 0.25 : 0.3) + (crowded ? 0.2 : 0); const keepV = inStride ? 0.55 : 0.4; p.vx *= keepV; p.vz *= keepV;
}

/** Where a kickoff touchback comes out: the 20 if it landed in the landing zone first, else the 35. */
const kickoffTouchback = (sim) => (dynamicKickoff(sim) && sim.kick.landYL >= 0 ? 20 : 35);

/** Kick play ends without a live return. */
function kickDead(sim, why) {
  const k = sim.kick;
  k.endReason = why;
  // Kickoff touchbacks: to the 35 when it reached the end zone in the air, to the 20 when it landed in the
  // landing zone first and was downed in the end zone (dynamic kickoff); 35 for every old-style kick too.
  if (why === 'touchback' && k.type === 'kickoff') k.touchbackYL = kickoffTouchback(sim);
  sim.possTeam = sim.defIdx;
  sim.emit(why, {});
  sim.whistle(why);
}

function runSpecialAI(sim, dt) {
  const b = sim.ball;
  const k = sim.kick;
  // A long kickoff return wears the returner down: past 35 yds he loses a step and gets run down (touchdowns stay rare).
  const rr = k.type === 'kickoff' && b.state === 'held' && k.caughtAt ? sim.players[b.carrier] : null;
  if (rr && rr.team === sim.defIdx && rr.state === 'active' && (k.caughtAt.x - rr.x) * sim.dir > TIRE_AT && sim.t > (rr.recoverAt || 0)) rr.speedCap = 0.8;
  for (const p of sim.players) {
    // Punt protection blocks briefly, then releases into coverage.
    // Only the gunners leave before the kick (the rule, and the owner's "6 guys on you at the catch": the shield used to
    // release at 1.0 s, a second before the punt, and arrived with the ball). The rest block until the punt is away, then
    // release a beat apart (releaseAt = seconds after the kick).
    if (p.task?.type === 'pass_block' && p.task.releaseAt !== undefined && k.type === 'punt' && k.launched && !k.blocked && sim.t - k.launchT > p.task.releaseAt) {
      if (p.engagement) sim.breakEngagement(p.engagement);
      p.task = { type: 'cover' };
    }
    if (p.state !== 'active' || p.engagement) continue;
    const t = p.task?.type;
    if (sim.isHumanControlled(p) && p.userActive && t !== 'kicker') continue;
    switch (t) {
      case 'cover_wait': {
        // Dynamic kickoff: set at the receiving 40, no running start. (Onside: the traditional alignment, creeping
        // up to the ball line as the kicker approaches.)
        if (dynamicKickoff(sim)) { stop(p); break; }
        const w = sim.toWorld(-0.6, sim.toLocal(p.x, p.z).lat);
        seek(p, w.x, w.z, 0.3, 0.5);
        break;
      }
      case 'cover': {
        if (p.task.hold) {
          if (b.state === 'kick' && !b.bounces) { stop(p); break; }
          p.task.hold = false; // it landed (or someone caught it): go
        }
        const ret = sim.players.find((q) => q.team === sim.defIdx && q.task?.type === 'returner');
        // Before the punt the ball is behind them: they go to where it will come down (they used to run back at their own punter).
        const tgt = b.state === 'kick' && !b.bounces ? b.target : k.type === 'punt' && !k.launched ? { x: sim.dir * Math.min(sim.losX * sim.dir + 44, GOAL_X - 2), z: sim.ballZ } : b;
        // Stay in lanes until close, then converge on the returner/ball.
        const lat0 = sim.toLocal(p.alignX, p.alignZ).lat;
        const d = Math.hypot(tgt.x - p.x, tgt.z - p.z);
        const laneZ = tgt.z + sim.dir * lat0 * clamp((d - 8) / 40, 0, 0.6);
        if (b.state === 'kick' && (k.style === 'onside' || b.bounces > 0)) {
          // Onside or loose kick: race to where it comes down, then attack the ball itself.
          if (!b.bounces && b.target) seek(p, b.target.x, b.target.z, 1, 0.05);
          else if (k.type === 'punt' && b.vx * sim.dir > 0) seek(p, b.x + b.vx * 0.6, b.z + b.vz * 0.6, 1, 0.05); // get in front of a punt rolling for the end zone
          else seek(p, b.x + b.vx * 0.25, b.z + b.vz * 0.25, 1, 0.05);
        } else if (b.state === 'kick') {
          // Ball still in the air: get downfield in your lane, then break down a few yards short of the catch
          // (no contact before the catch), so the returner gets a moment to start.
          // Dec 16 (the owner): a punt coming down inside the 16: race to the goal line to stop it bouncing in, then down it.
          // Not when the returner is under it: both gunners ran by him to the goal line and he had nobody in front of him.
          if (k.type === 'punt' && GOAL_X - tgt.x * sim.dir < 16 && !(ret && Math.hypot(ret.x - tgt.x, ret.z - tgt.z) < 4)) { seek(p, sim.dir * (GOAL_X - 1.5), tgt.z + sim.dir * lat0 * 0.15, 1, 0.3); break; }
          const stopAt = k.type === 'punt' ? 6 : 4; // Dec 16 (the owner: 2-3 on the returner at once): punts give him a beat more
          seek(p, tgt.x - sim.dir * stopAt, laneZ, d < stopAt + 5 ? 0.5 : 1, 0.6);
        } else if (ret && d < 14) seek(p, ret.x, ret.z, 1, 0.1);
        else seek(p, tgt.x - sim.dir * (d > 15 ? 4 : 0), laneZ, 1, 0.5);
        break;
      }
      case 'hold_kick':
        stop(p);
        p.face = { x: p.x + sim.dir * 10, z: p.z };
        break;
      case 'returner': {
        if (b.state === 'kick' && b.bounces > 0 && k.type === 'kickoff') {
          // Short or bouncing kickoff: go get it.
          seek(p, b.x, b.z, 1, 0.1);
        } else if (b.state === 'kick' && b.target) {
          // Field the kick; let punts landing inside the 10 bounce into the end zone.
          const recvDir = sim.teamDir(sim.defIdx);
          const landYL = GOAL_X + b.target.x * recvDir; // yards from own goal line
          const avoid = k.type === 'punt' && landYL < 9 && !sim.isHumanControlled(p);
          if (avoid) seek(p, b.target.x + recvDir * 6, b.target.z, 0.8, 1);
          else seek(p, b.target.x, b.target.z, 1, 0.4);
          p.face = { x: b.x, z: b.z };
          // CPU fair catch when the coverage will be on him as the ball arrives.
          if (k.type === 'punt' && !p.fairCatch && !sim.isHumanControlled(p) && b.T - b.t < 1.2) {
            const left = Math.max(0, b.T - b.t);
            const r = (landYL < 15 ? 12 : 4) + Math.min(3, Math.hypot(sim.wind.x, sim.wind.z) * 0.4); // HH1: a ball moving in the wind is harder to field on the run; AS7: backed up inside his 15 he takes the sure thing sooner
            const close = sim.players.some((q) => q.team === sim.offIdx && Math.hypot(q.x - b.target.x, q.z - b.target.z) < r + q.maxSpeed * left * 0.4);
            if (close) { p.fairCatch = true; sim.emit('fairCatchSignal', { player: p.id }); }
          }
        } else if (b.state === 'kick') stop(p);
        else if (b.state === 'tee' || b.state === 'snap' || (b.state === 'held' && !sim.ballLiveRun)) stop(p);
        break;
      }
      case 'kr_block': {
        // Dynamic kickoff: the setup zone can't move until the ball hits the ground or a player.
        if (k.type === 'kickoff' && dynamicKickoff(sim) && (b.state === 'tee' || (b.state === 'kick' && !b.bounces))) { stop(p); break; }
        { // TC2: a cover man inside 5 yd: he turns to face him (drops back shuffling) instead of showing him his back
          let cm = null, cd = 5;
          for (const q of sim.players) if (q.team === sim.offIdx && q.state === 'active' && !q.engagement) { const dd = Math.hypot(q.x - p.x, q.z - p.z); if (dd < cd) { cd = dd; cm = q; } }
          p.face = cm ? { x: cm.x, z: cm.z } : null;
        }
        // Set up a wall in front of the landing spot, then block whoever comes through.
        if (b.state === 'kick' && b.bounces > 0 && Math.hypot(b.x - p.x, b.z - p.z) < 10) { seek(p, b.x, b.z, 1, 0.1); break; } // loose ball: fall on it
        if (b.state === 'kick' && k.style === 'onside' && b.t > 0.35 && b.target && Math.hypot(b.target.x - p.x, b.target.z - p.z) < 25) {
          // Onside: the front line attacks the ball instead of setting up blocks.
          seek(p, b.bounces ? b.x : b.target.x, b.bounces ? b.z : b.target.z, 1, 0.1);
          break;
        }
        const tgt = b.state === 'kick' && b.target ? b.target : null;
        const runner = sim.ballLiveRun && sim.ball.state === 'held' ? sim.players[sim.ball.carrier] : null;
        if (!tgt && runner && runner.team === p.team) {
          // The return is on: pick up the most dangerous coverage man near me and get between him and the runner.
          // His own man first (kickoffs), while that man is still there to be had: get between him and the lane.
          const own = sim.players[p.task.man];
          if (own && own.state === 'active' && !own.engagement && (runner.x - own.x) * sim.dir > -2 && Math.hypot(own.x - p.x, own.z - p.z) < 8) {
            seek(p, own.x + (runner.x - own.x) * 0.1, own.z - p.task.drive.z * 0.7, 1, 0.1);
            break;
          }
          let threat = null, ts = 1e9;
          for (const q of sim.players) {
            if (q.team === p.team || q.engagement || q.state !== 'active') continue;
            const dMe = Math.hypot(q.x - p.x, q.z - p.z);
            if (dMe > 9) continue;
            // JE1: a cover man another blocker already took counts for less: the blocks spread across the lanes
            const s = dMe + Math.hypot(q.x - runner.x, q.z - runner.z) * 0.6 + (sim.players.some((o) => o !== p && o.task?.cover === q.id) ? 4 : 0);
            if (s < ts) { ts = s; threat = q; }
          }
          p.task.cover = threat?.id;
          if (threat) seek(p, threat.x + (runner.x - threat.x) * 0.2, threat.z + (runner.z - threat.z) * 0.2, 1, 0.1);
          else seek(p, runner.x - sim.dir * 6, runner.z + (p.z - runner.z) * 0.5, 0.9, 1); // lead the way
          break;
        }
        if (!tgt) {
          if (k.type === 'punt' && p.task.target !== undefined) {
            const g = sim.players[p.task.target];
            seek(p, g.x + sim.dir * 1, g.z, 0.9, 0.2);
          } else stop(p);
          break;
        }
        const lat0 = sim.toLocal(p.alignX, p.alignZ).lat;
        const wallX = tgt.x - sim.dir * 12;
        // Return scheme (kickoffs): the wall sets up toward the called side (world z), opening a lane there.
        const shift = (sim.returnSide || 0) * 9;
        const wallZ = clamp(tgt.z + sim.dir * lat0 * 0.35 - shift * 0.6, -HALF_WIDTH + 2, HALF_WIDTH - 2);
        let threat = null, td = 9;
        for (const q of sim.players) {
          if (q.team !== sim.offIdx || q.engagement || q.state !== 'active') continue;
          const dd = Math.hypot(q.x - p.x, q.z - p.z);
          if (dd < td) { td = dd; threat = q; }
        }
        if (threat && (threat.x - wallX) * sim.dir > -3) { p.task.target = threat.id; seek(p, threat.x, threat.z, 0.9, 0.2); }
        else seek(p, wallX, wallZ, 0.95, 1);
        break;
      }
      case 'st_hold': {
        // Safe punt return: hold the spot (a fake has to beat them), then drop back and block once it's kicked.
        if (!k.launched) { seek(p, p.task.spot.x, p.task.spot.z, 0.6, 0.5); break; }
        if (b.state === 'kick' && b.target) seek(p, b.target.x - sim.dir * 14, clamp(p.z, -20, 20), 0.8, 1);
        else p.task = { type: 'kr_block', drive: { x: -sim.dir, z: 0 } };
        break;
      }
      case 'st_rush': {
        const kicker = sim.players[k.kickerId];
        if (!k.launched && kicker && p.task.soft) { const l = sim.toLocal(p.x, p.z); const w = sim.toWorld(Math.max(0.8, l.down - 0.5), l.lat); seek(p, w.x, w.z, 0.5, 0.5); break; }
        if (!k.launched && kicker && p.task.free && sim.toLocal(p.x, p.z).down > -4.2) {
          const w = sim.toWorld(-4.6, p.task.side * 5.4); // around the wing first
          seek(p, w.x, w.z, 1, 0.1);
        } else if (!k.launched && kicker) seek(p, kicker.x, kicker.z, 1, 0.1);
        else if (b.state === 'kick' && b.target) {
          // Turn and set up blocks for the return.
          seek(p, b.target.x - sim.dir * 15, clamp(p.z, -20, 20), 0.8, 1);
        } else stop(p);
        break;
      }
      case 'kicker':
        // TD1: the plant foot stays down through contact: he stops on it instead of running on through the kick pose.
        if (k.launched && p.anim === 'kick' && p.animT < 0.3) { p.vx *= 0.8; p.vz *= 0.8; stop(p); break; }
        if (k.launched) {
          // After the kick the kicker is the safety valve: stay back, then pursue.
          const tgt = b.state === 'kick' && b.target ? b.target : b;
          let gx = tgt.x - sim.dir * 25;
          // Dynamic kickoff: the kicker can't cross midfield until the ball hits the ground or a player.
          if (k.type === 'kickoff' && dynamicKickoff(sim) && b.state === 'kick' && !b.bounces) gx = sim.dir > 0 ? Math.min(gx, -1) : Math.max(gx, 1);
          const rn = b.state === 'held' ? sim.players[b.carrier] : null;
          // GH6: a returner who got within 12 yd of the last man gets met (he used to keep backing off 25 yd behind the ball).
          if (rn && rn.team !== p.team && Math.hypot(rn.x - p.x, rn.z - p.z) < 12) seek(p, rn.x + rn.vx * 0.4, rn.z + rn.vz * 0.4, 1, 0.3);
          else seek(p, gx, tgt.z * 0.5, 0.6, 2);
          // CG4: the kicker is the last man: a returner within ~2.5 yd and coming at him gets a dive (his tackling rating does the rest).
          if (rn && rn.team !== p.team && !p.move && !sim.isHumanControlled(p) && Math.hypot(rn.x - p.x, rn.z - p.z) < 2.5) {
            p.facing = Math.atan2(rn.z - p.z, rn.x - p.x);
            startMove(sim, p, 'tackle_dive');
          }
        }
        break;
    }
  }
}

/** DG6: after a field goal is decided the ball carries on (the play is dead): into the net behind the posts, or down to the turf. */
export function fgCoast(sim, dt) {
  const b = sim.ball, k = sim.kick;
  if (b.state !== 'kick' || k?.type !== 'fg' || sim.deadT > 1.5) return;
  const past = (b.x - (GOAL_X + 10) * sim.dir) * sim.dir;
  b.vy -= GRAVITY * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.spin += dt * 12;
  // The net hangs 1.5 yds behind the posts from the crossbar up (stadium.js nets): it catches the ball, which drops straight down.
  if (past > 1.5 && b.vx * sim.dir > 0 && !k.netHit && b.y > 3.3 && b.y < 13.3 && Math.abs(b.z) < 6) {
    k.netHit = { y: b.y, z: b.z };
    b.vx = -sim.dir * 0.8; b.vz *= 0.15; b.vy = Math.min(b.vy, 0) * 0.3 - 3;
  }
  if (past > 9 && b.vx * sim.dir > 0) { b.vx *= -0.1; b.vz *= 0.3; } // a ball over or wide of the net: the wall behind the end zone
  if (b.y <= 0.12) { b.y = 0.12; b.vy = Math.abs(b.vy) > 1.5 ? -b.vy * 0.3 : 0; b.vx *= 0.6; b.vz *= 0.6; }
}
