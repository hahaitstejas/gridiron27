import { wrapAngle } from '../core/math.js';
import { PLAYER_RADIUS } from '../core/constants.js';

/**
 * Accelerate player p toward the desired velocity (p.desired), respecting acceleration and agility,
 * then integrate position. Engaged/down players are moved elsewhere.
 */
export function integrate(p, dt) {
  const dx = p.desired.x - p.vx;
  const dz = p.desired.z - p.vz;
  const sp = Math.hypot(p.vx, p.vz);
  let ax = dx, az = dz;
  const dl = Math.hypot(dx, dz);
  if (dl > 1e-6) {
    // Split into along-velocity and lateral parts: lateral change (cutting) scales with agility.
    // `cut`: the foot he plants at a route's break pushes harder than a running step (set each tick by offense.js route).
    const cut = p.cut || 1;
    p.cut = 0;
    let limAlong = p.accel, limLat = p.accel * p.agil * cut;
    if (sp > 0.3) {
      const ux = p.vx / sp, uz = p.vz / sp;
      const along = dx * ux + dz * uz;
      const latx = dx - along * ux, latz = dz - along * uz;
      const brake = along < 0 ? 1.6 * cut : 1;
      // Speed builds up: the first steps are the hardest push, near top speed there is little left (10 yd in ~1.6 s, full speed after ~20).
      const push = limAlong * Math.max(0.08, 1.05 - 0.95 * sp / p.maxSpeed);
      const aAlong = Math.max(-limAlong * brake * dt, Math.min(push * dt, along));
      const ll = Math.hypot(latx, latz);
      // DH1: a big body at speed carries his momentum (turns wider than a light one).
      const latMax = limLat * dt * (1 + 0.6 * Math.max(0, 1 - sp / 6)) * (sp > 5 ? 1 - 0.2 * (p.bulk || 0) : 1);
      const s = ll > latMax ? latMax / ll : 1;
      ax = aAlong * ux + latx * s;
      az = aAlong * uz + latz * s;
    } else {
      const m = limAlong * dt;
      if (dl > m) { ax = (dx / dl) * m; az = (dz / dl) * m; }
    }
  }
  p.vx += ax;
  p.vz += az;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
}

/** Set desired velocity toward a point, slowing to arrive. */
export function seek(p, tx, tz, speedFrac = 1, arrive = 1.5) {
  const dx = tx - p.x, dz = tz - p.z;
  const d = Math.hypot(dx, dz);
  const max = p.maxSpeed * speedFrac * p.speedCap;
  if (d < 0.05) { p.desired.x = 0; p.desired.z = 0; return d; }
  const s = d < arrive ? max * (d / arrive) : max;
  p.desired.x = (dx / d) * s;
  p.desired.z = (dz / d) * s;
  return d;
}

export function moveDir(p, dx, dz, speedFrac = 1) {
  const l = Math.hypot(dx, dz);
  const max = p.maxSpeed * speedFrac * p.speedCap;
  if (l < 1e-6) { p.desired.x = 0; p.desired.z = 0; return; }
  p.desired.x = (dx / l) * max;
  p.desired.z = (dz / l) * max;
}

export function stop(p) { p.desired.x = 0; p.desired.z = 0; }

// A man on the turf reaches LIE yd from his spot (his feet) to his head; the first LEGS of it is legs. He lies the way he was moving when he went down.
const LIE = 1.1, LEGS = 0.45, ROUND = 0.55, FALL_T = 0.45; // for FALL_T s he is still coming down: all of him is in the way
const lies = (q) => q.state === 'down' && q.wrapOn == null && !q.kneeling;
const overHim = (b) => b.move && (b.move.type === 'hurdle' || b.move.type === 'dive' || b.move.type === 'tackle_dive' || b.move.type === 'slide');
const lieDir = (q) => (q.lie ??= Math.hypot(q.vx, q.vz) > 0.6 ? Math.atan2(q.vz, q.vx) : q.facing);
/** From the nearest point of downed man q's body between `from` and `to` yd up from his feet to b: { x, z, d }. */
function offBody(b, q, from, to) {
  const a = lieDir(q), ux = Math.cos(a), uz = Math.sin(a), t = Math.max(from, Math.min(to, (b.x - q.x) * ux + (b.z - q.z) * uz));
  const x = b.x - q.x - ux * t, z = b.z - q.z - uz * t;
  return { x, z, d: Math.hypot(x, z) };
}
/** Is p stepping over q's legs right now? */
export const overLegs = (p, q) => p !== q && lies(q) && q.animT > FALL_T && !overHim(p) && offBody(p, q, 0, LEGS).d < 0.35;

/** A trunk on the turf is solid: a man on his feet slides round it, toward the legs when he meets it square. He loses the speed he ran into it with. */
function roundBody(b, q) {
  const falling = q.animT < FALL_T, o = offBody(b, q, falling ? 0 : LEGS, LIE), round = falling ? 0.6 : ROUND;
  if (o.d >= round || b.anim === 'getup' || overHim(b)) return;
  const a = lieDir(q), nx = o.d > 1e-4 ? o.x / o.d : -Math.cos(a), nz = o.d > 1e-4 ? o.z / o.d : -Math.sin(a);
  const out = Math.min(0.04, round - o.d), vn = b.vx * nx + b.vz * nz;
  b.x += nx * out; b.z += nz * out;
  if (vn >= 0 || b.engagement) return;
  let tx = -nz, tz = nx; const vt = b.vx * tx + b.vz * tz;
  if (Math.abs(vt) > 0.25 * -vn ? vt < 0 : tx * Math.cos(a) + tz * Math.sin(a) > 0) { tx = -tx; tz = -tz; }
  const v = Math.abs(vt) + (Math.hypot(vt, vn) - Math.abs(vt)) * 0.6; // most of it turns into going round
  b.vx = tx * v; b.vz = tz * v;
}

/** A CPU man who sees a body in his way (it has lain there a beat) bends his run round it. */
export function steerRound(p, players) {
  const v = Math.hypot(p.desired.x, p.desired.z);
  if (v < 2 || p.move) return;
  const ux = p.desired.x / v, uz = p.desired.z / v;
  for (const q of players) {
    if (q === p || !lies(q) || q.animT < 0.2) continue;
    const a = lieDir(q), mid = (LEGS + LIE) / 2, x = q.x + Math.cos(a) * mid - p.x, z = q.z + Math.sin(a) * mid - p.z, ahead = x * ux + z * uz;
    if (ahead < 0.3 || ahead > 0.5 * v + 0.5) continue;
    const lat = z * ux - x * uz, dirLat = Math.sin(a) * ux - Math.cos(a) * uz, need = ROUND + 0.1 + Math.abs(dirLat) * (LIE - LEGS) / 2 - Math.abs(lat);
    if (need <= 0) continue;
    const s = (Math.abs(lat) > 0.1 ? -Math.sign(lat) : -Math.sign(dirLat) || 1) * Math.min(0.7, Math.atan2(need, ahead)), c = Math.cos(s), n = Math.sin(s);
    p.desired.x = (ux * c - uz * n) * v; p.desired.z = (ux * n + uz * c) * v;
    return;
  }
}

/** Push overlapping players apart. Heavier/stronger players move less. */
// Blocking / rushing contact is handled by the engagement system; ball carriers and passers by tackling.js.
const OPEN_FIELD_EXEMPT = new Set(['carrier', 'qb_pass', 'returner', 'kicker', 'pass_block', 'run_block', 'rush', 'kr_block', 'st_rush', 'screen_wall', 'stalk']);

export function resolveCollisions(players) {
  const minD = PLAYER_RADIUS * 2;
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    if (a.state === 'down') {
      if (lies(a)) for (const b of players) if (b.state !== 'down' && b.state !== 'tackled') roundBody(b, a);
      continue;
    }
    a.lie = null;
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      if (b.state === 'down') continue;
      if (a.engagement && a.engagement === b.engagement && a.team !== b.team) continue; // blocker and his man lean on each other; two blockers on him don't merge
      // A sneaking QB goes over the top of his own linemen.
      if (a.team === b.team && (a.task?.sneak || b.task?.sneak)) continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      const d = Math.sqrt(d2);
      const overlap = minD - d;
      const ma = 1 + a.bulk + a.r.strength / 100;
      const mb = 1 + b.bulk + b.r.strength / 100;
      // A planted holder / kicker (kicking.js protectionWall) doesn't give: the other man takes the whole overlap.
      let fa = a.engagement ? 0.15 : mb / (ma + mb);
      let fb = b.engagement ? 0.15 : ma / (ma + mb);
      if (a.planted || b.planted) { fa = a.planted ? 0 : 1; fb = b.planted ? 0 : 1; }
      // Two men on the exact same spot (stacked alignments) part across the field, not never.
      const nx = d > 1e-4 ? dx / d : 0, nz = d > 1e-4 ? dz / d : 1;
      a.x -= nx * overlap * fa; a.z -= nz * overlap * fa;
      b.x += nx * overlap * fb; b.z += nz * overlap * fb;
      // Momentum: a much bigger body running hard into a smaller opponent knocks him off balance (not blockers in
      // an engagement, not the ball carrier: tackling.js handles those).
      if (a.team !== b.team && !a.engagement && !b.engagement && !a.planted && !b.planted && a.state === 'active' && b.state === 'active') {
        const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; // > 0: a is running into b
        if (Math.abs(closing) > 5.5) {
          const [big, small, mBig, mSmall] = closing > 0 ? [a, b, ma, mb] : [b, a, mb, ma];
          if (mBig > mSmall * 1.45 && !OPEN_FIELD_EXEMPT.has(small.task?.type) && !OPEN_FIELD_EXEMPT.has(big.task?.type)) {
            small.state = 'stumble'; small.stumbleT = 0.35; small.speedCap = 0.4; small.anim = 'stumble'; small.animT = 0;
            small.vx += (big.vx - small.vx) * 0.4; small.vz += (big.vz - small.vz) * 0.4;
          }
        }
      }
    }
  }
}

/** After the whistle: men walking about step round bodies still on the turf instead of through them (the bodies stay put). */
export function keepOffBodies(players) {
  for (const a of players) {
    if (a.state !== 'down' && a.state !== 'tackled') continue;
    for (const b of players) {
      if (b === a || b.state === 'down' || b.state === 'tackled' || b.anim === 'tackle' || b.anim === 'tackle_dive' || b.anim === 'smother') continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= 0.75 || d < 1e-4) continue;
      b.x += (a.x + dx / d * 0.75 - b.x) * 0.2; b.z += (a.z + dz / d * 0.75 - b.z) * 0.2; // eased: a step off him, not a pop
    }
  }
}

export function faceToward(p, tx, tz, rate, dt) {
  const target = Math.atan2(tz - p.z, tx - p.x);
  turnTo(p, target, rate, dt);
}

export function turnTo(p, target, rate, dt) {
  const d = wrapAngle(target - p.facing);
  const m = rate * dt;
  p.facing += Math.abs(d) <= m ? d : Math.sign(d) * m;
}
