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
    let limAlong = p.accel, limLat = p.accel * p.agil;
    if (sp > 0.3) {
      const ux = p.vx / sp, uz = p.vz / sp;
      const along = dx * ux + dz * uz;
      const latx = dx - along * ux, latz = dz - along * uz;
      const brake = along < 0 ? 1.6 : 1;
      const aAlong = Math.max(-limAlong * brake * dt, Math.min(limAlong * dt, along));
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

/** Push overlapping players apart. Heavier/stronger players move less. */
// Blocking / rushing contact is handled by the engagement system; ball carriers and passers by tackling.js.
const OPEN_FIELD_EXEMPT = new Set(['carrier', 'qb_pass', 'returner', 'kicker', 'pass_block', 'run_block', 'rush', 'kr_block', 'st_rush', 'screen_wall', 'stalk']);

export function resolveCollisions(players) {
  const minD = PLAYER_RADIUS * 2;
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    if (a.state === 'down') continue;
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
