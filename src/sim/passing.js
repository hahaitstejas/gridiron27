import { has } from '../data/traits.js';
import { GRAVITY, HALF_WIDTH, END_X } from '../core/constants.js';
import { clamp } from '../core/math.js';
import { reactionDelay } from './play.js';
import { readHit } from './contact.js';
import { emitContact } from './tackling.js';
import { addFoul, foulRate } from './fouls.js';

const RELEASE_HEIGHT = 2.0;
const CATCH_HEIGHT = 1.35;
export const WINDUP = 0.2;

export const TURN = 0.45; // s a scrambling receiver needs to come round onto a new line

export function flightTime(dist, kind, thp) {
  if (kind === 'bullet') return dist / (15 + thp * 0.12) + 0.05;
  if (kind === 'throwaway') return dist / 26 + 0.1;
  return dist / (15.5 + thp * 0.09) + 0.12; // lob / touch: some air under it, not a floater (~47 mph; at 43 a tapped 25-yd ball hung 1.3 s and coverage closed)
}

export function maxThrowDist(thp) { return 38 + thp * 0.33; }

/** Predict where a receiver will be in T seconds by walking his remaining route. */
export function predictPos(sim, r, T, carry = 0) {
  const t = r.task;
  const sp = Math.max(Math.hypot(r.vx, r.vz), r.maxSpeed * 0.85);
  // Scramble drill (offense.js): he has left his drawn route for `t.spot`. Aiming along the old route threw it 10+ yds from him (the owner, Dec 24).
  if (t && t.type === 'route' && t.drill && t.spot) {
    // A person's throw (`carry`) allows for his legs taking him the old way for a moment: it landed up to 5 yds past reach.
    // The CPU passer's read is left as it was (it held the ball and took more sacks with this).
    const k = Math.min(T, carry), x = r.x + r.vx * k, z = r.z + r.vz * k;
    const dx = t.spot.x - x, dz = t.spot.z - z, d = Math.hypot(dx, dz) || 1, go = Math.min(d, sp * (T - k));
    return { x: x + (dx / d) * go, z: z + (dz / d) * go };
  }
  if (t && t.type === 'route' && !t.settled) {
    let x = r.x, z = r.z, remain = sp * T;
    for (let i = t.idx; i < t.pts.length && remain > 0; i++) {
      const p = t.pts[i];
      const d = Math.hypot(p.x - x, p.z - z);
      if (d >= remain) { x += ((p.x - x) / d) * remain; z += ((p.z - z) / d) * remain; remain = 0; break; }
      x = p.x; z = p.z; remain -= d;
    }
    return { x, z };
  }
  if (t && t.type === 'route' && t.settled) return { x: r.x + r.vx * T * 0.3, z: r.z + r.vz * T * 0.3 };
  return { x: r.x + r.vx * T, z: r.z + r.vz * T };
}

// Phone receiver buttons (cfg.throwHelp): a truer ball, and a man with room around him is hard to break up. A man who is
// blanketed plays as usual, so forcing it is still a mistake.
const HELP = { scatter: 0.5, gap: 1.3, play: 0.35, clear: 0.5, contest: 0.3 };

/** Begin a throw. kind: 'bullet' | 'lob' | 'throwaway'. lead: {x,z} world-space stick lead (yards).
 *  aim: {x,z} = the mouse throw: the ball goes to this spot instead of where the receiver will be. */
export function startThrow(sim, qb, receiver, kind, lead = null, place = null, aim = null) {
  if (sim.passThrown || sim.pendingThrow || sim.ball.state !== 'held' || sim.ball.carrier !== qb.id) return false;
  if (sim.qbCrossed) return false;
  sim.pendingThrow = { qb: qb.id, rec: receiver ? receiver.id : -1, kind, lead, place, aim, at: sim.t + WINDUP };
  qb.anim = 'throw';
  qb.animT = 0;
  if (aim || receiver) qb.face = { x: (aim || receiver).x, z: (aim || receiver).z };
  return true;
}

export function updatePendingThrow(sim) {
  const pt = sim.pendingThrow;
  if (!pt) return;
  const qb = sim.players[pt.qb];
  if (sim.ball.carrier !== qb.id || sim.ball.state !== 'held' || qb.state === 'tackled' || qb.state === 'down') {
    sim.pendingThrow = null; // sacked during the windup
    return;
  }
  if (sim.t < pt.at) return;
  sim.pendingThrow = null;
  release(sim, qb, pt.rec >= 0 ? sim.players[pt.rec] : null, pt.kind, pt.lead, pt.place, pt.aim, !!pt.help);
}

function release(sim, qb, rec, kind, lead, place = null, aim = null, help = false) {
  const rng = sim.rng;
  const thp = sim.R(qb, 'throwPower');
  const tha = sim.R(qb, 'throwAccuracy');
  let tx, tz, T, wobble = 0, off = 0;
  if (kind === 'throwaway' || !rec) {
    // Throw it out of bounds toward the nearest sideline, downfield.
    const side = Math.sign(qb.z) || 1;
    tx = sim.losX + sim.dir * Math.max(3, (qb.x - sim.losX) * sim.dir + 5); // NC9: it lands past the line, even from deep in the pocket
    tz = side * (HALF_WIDTH + 2);
    if (aim) { tx = aim.x; tz = aim.z; }
    kind = 'throwaway';
    T = flightTime(Math.hypot(tx - qb.x, tz - qb.z), kind, thp);
  } else {
    // Iterate time-of-flight against the receiver's predicted position.
    let p = { x: rec.x, z: rec.z };
    T = 0.5;
    for (let i = 0; i < 4; i++) {
      T = flightTime(Math.hypot(p.x - qb.x, p.z - qb.z), kind, thp);
      p = predictPos(sim, rec, T, qb.team === sim.humanTeam ? TURN : 0);
    }
    // His route can carry him over the line; the ball is thrown to where he can still catch it in bounds.
    tx = clamp(p.x, 1 - END_X, END_X - 1); tz = clamp(p.z, 1 - HALF_WIDTH, HALF_WIDTH - 1);
    if (aim) { tx = aim.x; tz = aim.z; }
    else if (lead) { tx += lead.x; tz += lead.z; }
    else if (kind === 'lob' && !sim.isHumanControlled(qb) && tha > 72) {
      // HD9: an accurate CPU QB puts the deep ball on the side away from the nearest defender.
      let nd = null, nb = 6;
      for (const d of sim.players) { if (d.team === qb.team || d.state !== 'active') continue; const dd = Math.hypot(d.x - tx, d.z - tz); if (dd < nb) { nb = dd; nd = d; } }
      if (nd && nb > 0.1) { const k = Math.min(0.8, (tha - 72) * 0.03) * (1 - nb / 6); tx += (tx - nd.x) / nb * k; tz += (tz - nd.z) / nb * k; }
    }
    // Accuracy: worse under pressure, on the move, and with distance.
    const dist = Math.hypot(tx - qb.x, tz - qb.z);
    const pressure = pressureOn(sim, qb);
    let moving = Math.min(1, Math.hypot(qb.vx, qb.vz) / 5);
    // Pocket steps keep the platform: stepping up into the throw costs almost nothing, sliding a little.
    if (qb.pocketStep) moving *= qb.vx * sim.dir >= -0.3 ? 0.25 : 0.55;
    // Traits: Pocket Poise halves the pressure penalty, Cannon keeps deep balls tighter.
    let sd = (0.06 + (100 - tha) * 0.014) * (0.45 + dist / 30 + Math.max(0, dist - 18) / 22 * (has(qb, 'cannon') ? 0.6 : 1)) * (1 + pressure * 1.5 * (has(qb, 'pocketPoise') ? 0.5 : 1) + moving * 0.7);
    if (kind === 'bullet') sd *= 1.1;
    // Throwing while backing up or fading away (off his platform): the ball sails.
    const back = -(qb.vx * sim.dir);
    if (back > 1.5) sd *= 1 + Math.min(0.6, (back - 1.5) * 0.15);
    // DF9: rolling one way and throwing back across his body to the other side: the ball floats and sails.
    const acrossBody = Math.abs(qb.vz) > 3 && qb.vz * (tz - qb.z) < 0 && Math.abs(tz - qb.z) > 5;
    if (acrossBody) sd *= 1.35;
    // Hit as he throws: a wounded duck.
    const duck = pressure > 0.85 && rng.next() < 0.35;
    if (duck) { sd *= 2.2; tx = qb.x + (tx - qb.x) * 0.9; tz = qb.z + (tz - qb.z) * 0.9; } // OE8: and it dies short
    // B15: how far off a clean spiral it comes out (render only: the ball's nose wobbles in flight).
    wobble = duck ? 1 : Math.min(0.8, pressure * 0.6 + moving * 0.25 + (back > 1.5 ? 0.25 : 0) + (acrossBody ? 0.3 : 0) + Math.max(0, 75 - thp) * 0.015); // EE1: a weak arm never quite spins it tight
    if (sim.difficulty) sd *= qb.team !== sim.humanTeam ? sim.difficulty.cpuAccuracy ?? 1 : sim.difficulty.humanAccuracy ?? 1;
    sd *= 1 - 0.45 * sim.sl(qb.team, 'qbAccuracy');
    if (help) sd *= HELP.scatter;
    // Wind: deep balls wander and drift with it.
    const wv = Math.hypot(sim.wind.x, sim.wind.z);
    sd *= 1 + wv * 0.025 * Math.min(2, dist / 25);
    const fwd0 = (tx - qb.x) * sim.dir, ax = tx, az = tz;
    tx += rng.gauss(0, sd) + sim.wind.x * T * 0.1;
    tz += rng.gauss(0, sd) + sim.wind.z * T * 0.1;
    // TF9: scatter never turns a forward throw into one that goes backwards (a wild short throw stays a forward pass)
    if (fwd0 > 0 && (tx - qb.x) * sim.dir < Math.min(fwd0, 0.5)) tx = qb.x + Math.min(fwd0, 0.5) * sim.dir;
    off = Math.hypot(tx - ax, tz - az);
    // Arm strength limit.
    const maxD = maxThrowDist(thp);
    const d2 = Math.hypot(tx - qb.x, tz - qb.z);
    if (d2 > maxD) {
      tx = qb.x + ((tx - qb.x) / d2) * maxD;
      tz = qb.z + ((tz - qb.z) / d2) * maxD;
    }
    T = flightTime(Math.hypot(tx - qb.x, tz - qb.z), kind, thp);
  }
  const b = sim.ball;
  b.state = 'air';
  b.flew = Math.hypot(tx - qb.x, tz - qb.z); // how long a throw it is
  b.kind = kind;
  b.help = help;
  b.x = qb.x; b.z = qb.z; b.y = RELEASE_HEIGHT;
  b.t = 0;
  b.T = T;
  b.vx = (tx - qb.x) / T;
  b.vz = (tz - qb.z) / T;
  // High passes arrive above the receiver's head, low ones at his knees.
  const arrive = CATCH_HEIGHT + (place === 'high' ? 0.7 : place === 'low' ? -0.65 : 0);
  b.vy = (arrive - RELEASE_HEIGHT + 0.5 * GRAVITY * T * T) / T;
  b.place = place;
  b.wobble = wobble;
  b.target = { x: tx, z: tz };
  b.intended = rec ? rec.id : -1;
  b.thrower = qb.id;
  b.carrier = -1;
  b.resolved = false;
  b.tried = new Set();
  b.swatT = new Map();
  b.pickT = new Map(); // user defenders going for the interception (Y)
  b.eyes = new Map(); // defenders with their eyes on the ball -> since when (`sees`)
  b.hits = new Map(); // defenders who ran into the receiver before it got there (`bodyOnReceiver`)
  b.off = off; // yards the throw missed its spot by: he has to adjust to it
  b.catchType = null; b.ctAt = null; b.tap = null; // user receiver's catch type: 'aggressive' | 'rac' | 'possession'
  b.tipped = false;
  // DF4: an out route thrown late (he's 3+ yds past his break, the corner has driven on it) is a ball the defense can undercut.
  // Same over the middle (5+ yds past the break, between the numbers): the safeties have had time to close on it.
  const rt = rec?.task, pts = rt?.pts;
  const past = rt?.type === 'route' && pts?.length > 1 && rt.idx >= pts.length - 1 ? Math.hypot(rec.x - pts[pts.length - 2].x, rec.z - pts[pts.length - 2].z) : 0;
  const middle = /^(in|dig|post|slant|skinny)/.test(rt?.name || '') && Math.abs(rec?.z) < 12;
  b.late = (/^(quick_out|out|deep_out|comeback)/.test(rt?.name || '') && past > 3) || (middle && past > 5);
  if (b.late) sim.emit('lateThrow', { player: rec.id });
  sim.passThrown = true;
  sim.stats.passer = qb.id;
  // Intentional grounding: throwing it away from inside the tackle box.
  if (kind === 'throwaway') {
    const l = sim.toLocal(qb.x, qb.z);
    // Flagged only when there's no receiver in the area (about a third of in-pocket throwaways).
    if (Math.abs(l.lat) < 4.5 && l.down < 0 && sim.rng.next() < 0.35) addFoul(sim, 'grounding', qb.team, qb, { spotX: qb.x });
  }
  sim.releaseT = sim.t;
  sim.stats.target = b.intended >= 0 ? b.intended : null;
  qb.face = null;
  sim.emit('throw', { qb: qb.id, rec: b.intended, kind, T });

  // Receiver works back to the ball; defenders react after their read delay.
  if (rec) {
    rec.task = { ...rec.task, prevType: rec.task?.type, type: 'catch' };
    rec.wantsBall = true;
  }
  // ED4: a CPU QB with low awareness stares down his man: the safeties read his eyes and break sooner.
  const stare = rec && !sim.humanTeams?.includes(qb.team) ? clamp((72 - sim.R(qb, 'awareness')) / 20, 0, 1) : 0;
  for (const d of sim.players) {
    if (d.team === sim.possTeam) continue;
    // A late ball is one they can see coming: they break on it sooner (the user sees the jump).
    d.ballReactAt = sim.t + reactionDelay(sim, d) * (b.late ? 0.6 : 1) * (stare && (d.slot === 'FS' || d.slot === 'SS' || d.task?.zone === 'mid_robber') ? /* FE1: the robber too */ 1 - 0.4 * stare : 1);
  }
}

/** Pressure 0..1 from free defenders near the QB. With perceived=true, blind-side rushers only
 * count once they are very close (better awareness widens the QB's feel for the rush). */
export function pressureOn(sim, qb, perceived = false) {
  let p = 0;
  const fx = Math.cos(qb.facing), fz = Math.sin(qb.facing);
  const feel = 0.8 + sim.R(qb, 'awareness') * 0.012;
  for (const d of sim.players) {
    if (d.team === qb.team || d.engagement || d.state !== 'active') continue;
    const dx = d.x - qb.x, dz = d.z - qb.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= 4) continue;
    if (perceived && (dx * fx + dz * fz) / (dist || 1) < -0.1 && dist > feel) continue;
    p = Math.max(p, 1 - dist / 4);
  }
  return p;
}

export function updateBallFlight(sim, dt) {
  const b = sim.ball;
  b.t += dt;
  b.vy -= GRAVITY * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  b.spin += dt * 20 * (1 - 0.4 * Math.min(1, b.t / 3)); // GF9: a long lob's spiral slows (look only)

  for (const d of sim.players) {
    if (d.team === sim.possTeam) continue;
    const x = b.x - d.x, z = b.z - d.z, l = Math.hypot(x, z);
    const look = Math.cos(d.facing) * x + Math.sin(d.facing) * z > 0.2 * l || swatting(sim, d) || picking(sim, d); // a user's swat / pick press turns his head
    if (look && !b.eyes.has(d.id)) b.eyes.set(d.id, sim.t);
    else if (!look && l > 1.5) b.eyes.delete(d.id); // a ball he has followed in doesn't get lost as it passes him
  }
  if (b.kind === 'throwaway') {
    if (b.y <= 0.15 || Math.abs(b.z) > HALF_WIDTH + 0.5) incomplete(sim, 'throwaway');
    return;
  }
  // Batted at the line: a rusher in the throwing lane right in front of the QB gets his hands up on it (once each).
  if (b.t < 0.32 && !b.tipped && b.kind !== 'throwaway') batAtLine(sim, b);
  else if (!b.tipped && !b.resolved && b.T - b.t > 0.2) laneTip(sim, b);
  bodyOnReceiver(sim, b);
  // Primary resolution when the ball reaches catch height at the target.
  if (!b.resolved && b.t >= b.T - dt * 0.5) {
    b.resolved = true;
    resolveCatch(sim, 1.25);
    return;
  }
  // Late catches (overthrows, tipped balls) while the ball is still catchable.
  if (b.resolved && b.state === 'air' && b.y > 0.25 && b.y < 2.8) {
    resolveCatch(sim, 0.75, true);
    if (b.state !== 'air') return;
  }
  if (b.y <= 0.12) incomplete(sim, 'ground');
}

function batAtLine(sim, b) {
  const qb = sim.players[b.thrower];
  if (!qb) return;
  b.batTried ||= new Set();
  for (const d of sim.players) {
    if (d.team === qb.team || d.state !== 'active' || b.batTried.has(d.id)) continue;
    const t = d.task?.type;
    if (t !== 'rush' && !(d.engagement && d.engagement.d === d)) continue;
    // Close to the ball's path, still low enough to reach (taller players reach higher; hands up when engaged).
    const off = Math.hypot(d.x - b.x, d.z - b.z);
    const hands = d.batHands != null && sim.t - d.batHands < 0.6; // a human rusher's Y: hands up into the throwing lane
    const reach = 2.35 + ((d.height || 2.06) * 36 - 74) * 0.025 + (d.engagement ? 0.15 : 0) + (hands ? 0.3 : 0);
    if (off > 0.95 || b.y > reach) continue;
    b.batTried.add(d.id);
    // Lobs go over the line, bullets on a line get batted more; the closer to his hands, the likelier.
    const chance = ((b.kind === 'lob' ? 0.18 : 0.42) * (1 - off / 1.1) + sim.R(d, 'passRush') * 0.0012) * (hands ? 1.6 : 1);
    const short = 1 + clamp((2.06 - (qb.height || 2.06)) * 36, -3, 4) * 0.12; // IE7: a short QB throws through the line's hands (OC7: a tall one over them)
    if (sim.rng.next() < chance * short) {
      deflect(sim, d, 'bat'); // ED7: off the hands at the line it pops up and comes down near the line
      b.batted = true;
      d.anim = 'swat'; d.animT = 0;
      sim.emit('batted', { player: d.id });
      return;
    }
  }
}

// PC1: a coverage defender standing in the ball's path on the way (not at the catch point) gets a hand on it, once each:
// a bullet thrown into an underneath defender's face is batted, a lob mostly goes over him.
function laneTip(sim, b) {
  b.laneTried ||= new Set();
  for (const d of sim.players) {
    if (d.team === sim.possTeam || d.state !== 'active' || d.engagement || b.laneTried.has(d.id) || !sees(sim, d)) continue;
    const t = d.task?.type;
    if (t !== 'zone' && t !== 'man' && t !== 'ball' && t !== 'spy') continue;
    const off = Math.hypot(d.x - b.x, d.z - b.z), up = b.y - 2.5 - ((d.height || 2.06) * 36 - 74) * 0.025; // over his standing reach: he has to jump for it
    if (off > 1.15 || up > 0.65) continue;
    if (Math.hypot(d.x - b.target.x, d.z - b.target.z) < 2.5) continue; // at the catch point resolveCatch plays it
    b.laneTried.add(d.id);
    const near = (1 - off / 1.25) * (1 - 0.6 * Math.max(0, up)), chance = (b.kind === 'lob' ? 0.15 : 0.55) * near + sim.R(d, 'coverage') * 0.001;
    if (sim.rng.next() < chance) {
      // Thrown right at him, between his knees and his helmet: he takes it.
      if (up < 0.3 && sim.rng.next() < near * (0.1 + sim.R(d, 'catching') * 0.006) * (picking(sim, d) ? 1.6 : 1)) { interception(sim, d); return; }
      deflect(sim, d);
      d.anim = 'swat'; d.animT = 0;
      return;
    }
  }
}

// Bodies can't overlap (2 × PLAYER_RADIUS = 0.84 yd apart), so "in contact" at the catch is within a yard.
const CONTACT = 1.0;

/** He has found the ball: it has been in front of him long enough to pick it up (sooner with awareness and coverage). */
export function sees(sim, d) {
  const t = sim.ball.eyes?.get(d.id);
  return t !== undefined && sim.t - t >= 0.64 - (sim.R(d, 'awareness') + sim.R(d, 'coverage')) * 0.0025;
}

/** How much of the catch a hit takes away (0..1): its force, less for strong sure hands, more when he is up in the air for it. */
function jolt(sim, h, r, high) {
  const b = sim.ball, hands = sim.R(r, 'catching') * 0.6 + sim.R(r, 'strength') * 0.4;
  return Math.max(0, h.dv - 0.8) * 0.11 * clamp(1.7 - hands * 0.01, 0.6, 1.4) * (high ? 1.4 : 1) * (b.catchType === 'possession' && r.id === b.intended ? 0.6 : 1);
}

/** The ball is almost there: a defender who runs into the man it is thrown to really hits him. */
function bodyOnReceiver(sim, b) {
  const r = sim.players[b.intended];
  if (!r || r.state !== 'active' || b.tipped || b.resolved || b.T - b.t > 0.5) return;
  for (const d of sim.players) {
    if (d.team === r.team || d.state !== 'active' || d.engagement || b.hits.has(d.id)) continue;
    const dx = r.x - d.x, dz = r.z - d.z, dd = Math.hypot(dx, dz) || 1;
    if (dd > CONTACT || ((d.vx - r.vx) * dx + (d.vz - r.vz) * dz) / dd < 2) continue; // running with him is coverage, not a hit
    const h = readHit(sim, d, r, { dive: d.move?.type === 'tackle_dive', stick: d.move?.type === 'hitstick' });
    b.hits.set(d.id, { h, early: b.T - b.t, sees: sees(sim, d) });
    r.vx -= h.rx * h.dv * 0.45; r.vz -= h.rz * h.dv * 0.45;
    emitContact(sim, r, d, h);
  }
}

/** A hit in the moment after the catch, before he has it put away: true = it came loose (incomplete unless someone grabs it). */
export function knockLoose(sim, d, r, h) {
  const b = sim.ball, s = r.secure;
  if (!s || sim.t > s.until || b.carrier !== r.id || b.hits.has(d.id)) return false;
  s.hold -= jolt(sim, h, r, s.high) * (s.until - sim.t) / SECURE;
  b.hits.set(d.id, { h, early: 0 });
  if (s.hold > 0) return false;
  r.secure = null;
  b.state = 'air'; b.carrier = -1;
  sim.ballLiveRun = false;
  sim.stats.receiver = null; sim.stats.catchX = sim.stats.catchZ = null;
  r.task = { type: 'route', done: true };
  r.vx -= h.rx * h.dv * 0.45; r.vz -= h.rz * h.dv * 0.45;
  r.state = 'stumble'; r.stumbleT = 0.4; r.anim = 'drop'; r.animT = 0;
  sim.emit('jarred', { player: r.id, by: d.id });
  deflect(sim, d);
  return true;
}
const SECURE = 0.3; // s it takes to put the ball away

function swatting(sim, d) {
  const t = sim.ball.swatT?.get(d.id);
  return t !== undefined && sim.t - t < 0.7;
}

function resolveCatch(sim, reach, late = false) {
  const b = sim.ball;
  const rng = sim.rng;
  const cands = [];
  for (const p of sim.players) {
    if (p.state === 'down' || p.state === 'tackled' || p.engagement) continue;
    if (late && b.tried.has(p.id)) continue;
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    // Receivers can extend for the ball (intended receiver most of all); defenders reach less unless a user swats (X) or goes for it (Y).
    const isRec = p.team === sim.possTeam;
    const r = reach + (isRec ? (p.id === b.intended ? 0.45 : 0.2) : 0) + (isRec ? 0 : swatting(sim, p) ? 0.6 : picking(sim, p) ? 0.35 : 0) + (p.move?.type === 'dive' ? 0.6 : 0);
    if (d <= r) cands.push({ p, d });
    // Just out of reach: the intended receiver lays out for it (a diving catch, harder to hold on to).
    else if (!late && p.id === b.intended && isRec && p.state === 'active' && !p.move && d <= r + 0.95) {
      p.anim = 'dive'; p.animT = 0; p.diving = true;
      cands.push({ p, d: d - 0.95, dive: true });
    }
  }
  if (!cands.length) return;
  cands.sort((a, c) => a.d - c.d);
  for (const c of cands) b.tried.add(c.p.id);
  const offC = cands.filter((c) => c.p.team === sim.possTeam && (c.p.slot !== 'QB' || c.p.task?.type === 'route' || c.p.id === b.intended) && !c.p.trickPasser && !['LT', 'LG', 'C', 'RG', 'RT'].includes(c.p.slot));
  const defC = cands.filter((c) => c.p.team !== sim.possTeam);
  defC.sort((a, c) => picking(sim, c.p) - picking(sim, a.p)); // the user going for the pick gets his try before a CPU teammate knocks it down
  const recDist = offC.length ? offC[0].d : 9;

  for (const dc of defC) {
    const d = dc.p;
    if (!sees(sim, d)) continue; // his back is to it: he can hit the man or get a late hand in, not play the ball
    const userPick = picking(sim, d), userSwat = swatting(sim, d) || userPick;
    // Who has the spot: nearer to the ball, in front of the man (between him and where it comes from), taller on a high ball, stronger chest to chest.
    const o = offC[0]?.p, qbT = sim.players[b.thrower];
    let pPlay = sim.R(d, 'coverage') * 0.0035 + 0.1 + clamp(recDist - dc.d, -1, 1.5) * 0.28 + (userPick ? 0.32 : userSwat ? 0.32 * (1 - Math.abs(sim.t - b.swatT.get(d.id) - 0.25) / 0.6) : 0); // a user's swat is worth most a quarter second before the ball; Y is not timed (tapping it over and over used to spoil it)
    if (o) pPlay += 0.2 * inFront(b, d, o) + 0.02 * taller(b, d, o) + (Math.hypot(d.x - o.x, d.z - o.z) < CONTACT ? (sim.R(d, 'strength') - sim.R(o, 'strength')) * 0.002 : 0);
    if (o) pPlay -= boxedOut(b, d, o) * 0.3;
    // Touch passes drop in over underneath defenders; a defender over the top can still play it.
    const under = qbT && Math.hypot(d.x - qbT.x, d.z - qbT.z) < Math.hypot(b.target.x - qbT.x, b.target.z - qbT.z) - 1;
    if (b.kind === 'lob') pPlay += under ? -0.1 : 0.03;
    if (late) pPlay -= 0.1;
    pPlay += 0.06 * clamp(((b.flew || 0) - 12) / 22, 0, 1) + 0.09 * Math.min(2, defC.filter((c) => c !== dc && c.d < 1.8).length); // help there: one takes the man, the other the ball
    // Y7: on a 30+ yd throw a safety who got there plays the ball in the air (deep help over the top).
    if (qbT && Math.hypot(b.target.x - qbT.x, b.target.z - qbT.z) >= 30) pPlay += (d.slot === 'FS' || d.slot === 'SS') ? 0.08 : 0.02;
    if (50 - sim.losX * sim.dir <= 20) pPlay += 0.1; // Y1: a short field, less room to throw into (red-zone TDs were ~70%)
    // A screen thrown on time arrives with the blockers already out front: much harder to get a hand on.
    if (sim.offPlay.screen && b.intended === sim.bySlot(sim.possTeam, sim.offPlay.screen.target)?.id) pPlay -= 0.14;
    // Placement keeps the ball away from defenders: high over the underneath ones, low away from all of them.
    if (b.place) pPlay -= b.place === 'low' ? 0.08 : under ? 0.16 : 0.04;
    // An aggressive catch fights through the defender (he plays it less); a run-after-catch try lets him in.
    if (b.catchType === 'aggressive') pPlay -= 0.08;
    else if (b.catchType === 'rac') pPlay += 0.05;
    // Traits: a Lockdown defender plays more balls; a Route Technician's breaks leave him a step behind.
    const intendedR = sim.players[b.intended];
    const lock = has(d, 'lockdown') ? 0.07 : 0, tech = has(intendedR, 'routeTech') ? 0.06 : 0;
    pPlay = clamp(pPlay + lock - tech, 0.03, 0.95);
    if (b.help && o && Math.hypot(d.x - o.x, d.z - o.z) > HELP.gap) pPlay *= HELP.play;
    if (sim.possTeam === sim.humanTeam) pPlay *= sim.difficulty?.humanTraffic ?? 1; // Rookie: they get to fewer of your balls
    const playRoll = rng.next();
    if (tech && playRoll >= pPlay && playRoll < pPlay + tech) sim.emit('trait', { player: intendedR.id, trait: 'routeTech' });
    if (playRoll < pPlay) {
      if (lock && playRoll >= pPlay - lock) sim.emit('trait', { player: d.id, trait: 'lockdown' });
      // Base hands, then much better odds when the defender beat the receiver to the ball, when the
      // ball is thrown into a crowd, or when the receiver is out of the play entirely.
      const ir = sim.players[b.intended];
      const irDist = ir ? Math.hypot(ir.x - b.x, ir.z - b.z) : 9;
      const away = Math.min(recDist, irDist);
      const crowd = defC.filter((c) => c.d < 1.6).length, long = clamp(((b.flew || 0) - 12) / 22, 0, 1);
      let pInt = (0.15 + sim.R(d, 'catching') * 0.0028) * (dc.d < 0.7 ? 1 : 0.5);
      pInt += clamp(away - dc.d - 0.2, 0, 1.5) * 0.12 + Math.max(0, crowd - 1) * 0.26 + long * 0.05;
      const clean = dc.d < 0.9 && away > 2 ? clamp(0.5 + (away - 2) / 1.5, 0, 1) : 0;
      pInt += (0.5 + sim.R(d, 'catching') * 0.004 - pInt) * clean;
      pInt = Math.min(0.9, pInt * (1 + 0.7 * sim.sl(d.team, 'interceptions')));
      if ((sim.difficulty?.smart ?? 1) > 0.7) pInt *= 1.25; // picks fell under 2% of passes once safeties sat deeper (Rookie as it was)
      if (b.late) pInt *= 1.5;
      if (b.tipped) pInt *= b.offHands ? 0.15 : 0.4;
      if (b.place) pInt *= 0.6;
      if (recDist < 0.8) pInt *= 0.7;
      if (userPick) pInt = Math.min(0.92, pInt + 0.22 + sim.R(d, 'catching') * 0.002 + (dc.d <= away + 0.1 ? 0.25 : 0)); // he beat the man to the spot and asked for the ball: more often than not it is his
      const hawk = has(d, 'ballhawk') ? 0.12 : 0;
      const intRoll = rng.next();
      if (intRoll < pInt + hawk && Math.abs(b.z) < HALF_WIDTH - 0.2) {
        if (hawk && intRoll >= pInt) sim.emit('trait', { player: d.id, trait: 'ballhawk' });
        interception(sim, d);
      } else {
        deflect(sim, d);
        d.anim = 'swat'; d.animT = 0; // render: you have to see who got a hand on it
        if (intRoll < pInt + hawk + 0.2) sim.emit('dropInt', { player: d.id }); // MI2: it was in his hands (render: he holds his helmet)
      }
      return;
    }
  }
  // Pass interference: a defender who didn't play the ball and is on top of the receiver (or the receiver
  // pushing off a tight defender: offensive pass interference, rarer, likelier for strong receivers).
  const ir = sim.players[b.intended];
  let opi = false;
  if (ir && !late) {
    for (const d of sim.players) {
      if (d.team === sim.possTeam || d.state !== 'active' || Math.hypot(d.x - ir.x, d.z - ir.z) > CONTACT) continue;
      if (rng.next() < (0.018 + (sim.R(ir, 'strength') - 60) * 0.0003) * foulRate(sim)) { addFoul(sim, 'opi', ir.team, ir, { spotX: sim.losX }); opi = true; }
      break;
    }
  }
  if (ir && !late && !opi) {
    for (const [id, q] of b.hits) {
      // Through him before the ball is there: the harder and the earlier, the plainer it is. A man with his eyes on the ball gets the benefit of the doubt.
      const p = clamp(q.h.dv * 0.15, 0, 0.6) * clamp((q.early - 0.08) / 0.2, 0, 1) * (q.sees ? 0.4 : 1);
      if (rng.next() < p * ((b.x - sim.losX) * sim.dir > 15 ? 1.5 : 0.85) * foulRate(sim)) { // HD6: most DPI is on deep balls
        addFoul(sim, 'dpi', sim.players[id].team, sim.players[id], { spotX: b.x, spotZ: b.z });
        break;
      }
    }
  }
  if (!offC.length) return;
  const rc = offC[0];
  const r = rc.p;
  // Bodies and hands around him: a man who sees the ball gets a hand to it, one with his back to it only a late one between the hands.
  let contest = 0;
  for (const d of sim.players) {
    if (d.team === sim.possTeam || d.state === 'down') continue;
    const dd = Math.hypot(d.x - r.x, d.z - r.z);
    if (dd < 2.2) contest += (2.2 - dd) * 0.3 * (sim.R(d, 'coverage') / 80) * (sees(sim, d) ? 1 : 0.55) * (1 + 0.35 * inFront(b, d, r)) * (1 + 0.12 * taller(b, d, r)) * (1 - 0.6 * boxedOut(b, d, r));
  }
  // A long ball gives them all time to get there, and two men on him leave no window at all.
  const long = clamp(((b.flew || 0) - 12) / 22, 0, 1), on = sim.players.filter((d) => d.team !== sim.possTeam && d.state !== 'down' && Math.hypot(d.x - r.x, d.z - r.z) < 2).length;
  contest *= 1 + 0.6 * long + 0.45 * Math.max(0, on - 1);
  if (b.help && contest < HELP.clear) contest *= HELP.contest;
  // Rookie: a defender closing on your man knocks less away (a new player saw open throws "keep getting dropped").
  if (r.team === sim.humanTeam) contest *= sim.difficulty?.humanTraffic ?? 1;
  // Catch types: aggressive halves the effect of traffic, run-after-catch makes it worse, possession is surer when clean.
  const ct = b.catchType && r.id === b.intended ? b.catchType : null;
  if (sim.backShoulder === r.id) contest *= 0.4 * clamp(1 - ((r.height || 2.06) - 2.06) * 4, 0.75, 1.2); // NC5: a tall receiver shields it better (height in yd; 2.06 = 6'2")
  if (ct === 'aggressive') contest *= 0.55;
  else if (ct === 'spectacular') contest *= 0.45; // LB: a full-extension grab: wins in traffic, a little harder to hold
  else if (ct === 'rac') contest *= 1.35;
  // An on-time screen: the rushers going by are chasing the quarterback, not playing the catch.
  if (sim.offPlay.screen && r === sim.bySlot(sim.possTeam, sim.offPlay.screen.target)) contest *= 0.45;
  const sure = has(r, 'sureHands') ? contest * 0.4 : 0; // Sure Hands: traffic matters much less
  contest -= sure;
  const clean = 0.82 + sim.R(r, 'catching') * 0.0018 + 0.12 * sim.sl(r.team, 'catching'); // hands alone: the rest of the way to 1 is a drop
  // The throw made it hard: off its spot, a stretch, a rocket from close in.
  let pCatch = clean - contest - Math.min(0.45, (b.off || 0) * 0.18) - clamp((rc.d - 0.8) * 0.15, 0, 0.15);
  if (b.kind === 'bullet' && b.T < 0.45) pCatch -= 0.05;
  const early = b.T - (b.ctAt ?? -9); // how long before the ball arrived the catch button went down
  if (sim.cfg.catchTiming && ct) { // Settings → Catch timing: the press itself is the skill
    const g = early < 0.2 ? 'perfect' : early < 0.45 ? 'good' : 'early';
    pCatch += g === 'perfect' ? 0.1 : g === 'good' ? 0.04 : -0.06;
    sim.emit('catchTiming', { player: r.id, grade: g });
  } else if (ct && early < 0.5) pCatch += 0.04; // II2: a catch button pressed right as it arrives
  if (late) pCatch -= 0.15;
  if (rc.dive) pCatch -= 0.16 - sim.R(r, 'catching') * 0.0006; // a diving grab
  if (b.tipped) pCatch -= 0.2;
  if (r.state === 'stumble') pCatch -= 0.12; // OC5: off balance when it gets there
  if (b.place) pCatch -= 0.05; // harder to catch away from the body
  if (b.kind === 'bullet' && sim.weather?.type === 'rain') pCatch -= 0.04; // MC8: a wet ball fired in skids off the hands
  if (ct === 'possession') pCatch += contest < 0.1 ? 0.06 : 0.02;
  else if (ct === 'spectacular') pCatch -= 0.04;
  else if (ct === 'aggressive' && contest > 0.15) pCatch += 0.03;
  // CD9: a ball thrown behind his run direction is harder to turn back for.
  const rsp = Math.hypot(r.vx, r.vz);
  // JC3: an aware route runner (AWR + RTE >= 160) throttles down and comes back to it instead
  if (rsp > 2 && ((b.x - r.x) * r.vx + (b.z - r.z) * r.vz) / rsp < -0.4) pCatch -= sim.R(r, 'awareness') + sim.R(r, 'routeRunning') >= 160 ? 0.01 : 0.04;
  // A hit just before the ball: it lands as he reaches for it.
  let jar = 0, hitter = null;
  if (!late && r.id === b.intended) for (const [id, q] of b.hits) {
    const j = jolt(sim, q.h, r, b.y > 2.1) * clamp(1.3 - q.early / 0.4, 0, 1);
    if (j > 0) { jar += j; hitter ||= sim.players[id]; }
  }
  pCatch = clamp(pCatch - jar, 0.04, 0.97);
  const raw = pCatch; // Rookie: fewer of every kind of miss on your own passes (humanMiss < 1)
  if (r.team === sim.humanTeam) pCatch = 1 - (1 - pCatch) * (sim.difficulty?.humanMiss ?? 1);
  // KC4: a catch past the end line is out of bounds (it used to count as a catch in the end zone)
  if (Math.abs(r.x) > END_X - 0.1) { sim.emit('oobCatch', { player: r.id }); incomplete(sim, 'oob'); return; }
  // A possession catch gets the feet down along the sideline.
  const edge = Math.abs(r.z) - HALF_WIDTH; // > 0: his body is over the line
  if (edge > (ct === 'possession' ? 0.3 : -0.15)) {
    // At the sideline: a toe-tap / drag of the feet keeps it in (awareness, a possession catch helps); else out.
    const tap = 0.25 + sim.R(r, 'awareness') * 0.0035 + (ct === 'possession' ? 0.25 : 0) - Math.max(0, edge) * 0.6;
    if (edge < 0.6 && sim.rng.next() < tap) {
      r.z = Math.sign(r.z) * (HALF_WIDTH - 0.1);
      r.anim = 'catch'; r.animT = 0;
      r.toeTap = true; // render: the feet drag in (anim 'toetap' once he has it)
      sim.emit('toeTap', { player: r.id });
    } else {
      // Caught out of bounds.
      sim.emit('oobCatch', { player: r.id });
      incomplete(sim, 'oob');
      return;
    }
  } else if (edge > -0.35) { r.toeTap = true; sim.emit('toeTap', { player: r.id }); } // both feet down just inside the line
  let catchRoll = rng.next();
  // An eased miss keeps its mix of reasons (hit, breakup, fingertips, drop): the same roll, stretched back over the uneased range.
  if (pCatch !== raw) catchRoll = catchRoll < pCatch ? Math.min(catchRoll, raw - 1e-6) : raw + (catchRoll - pCatch) / (1 - pCatch) * (1 - raw);
  if (catchRoll < raw) {
    // CD4 / CD5 (render flags): an off-target ball for a CTH 85+ receiver is rarely taken one-handed; a low-CTH receiver
    // without a defender on him traps it against the chest.
    const oneH = rc.d > 0.9 && sim.R(r, 'catching') >= 85 && rng.next() < 0.2;
    r.oneHandArm = oneH ? (((b.x - r.x) * Math.sin(r.facing) - (b.z - r.z) * Math.cos(r.facing)) >= 0 ? 1 : 0) : -1; // the arm on the ball's side
    r.bodyCatch = sim.R(r, 'catching') < 65 && contest < 0.1 && !oneH;
    if (sure > 0.05 && catchRoll >= raw - sure) sim.emit('trait', { player: r.id, trait: 'sureHands' });
    sim.stats.receiver = r.id;
    sim.stats.catchX = r.x; sim.stats.catchZ = r.z;
    r.anim = r.toeTap ? 'toetap' : 'catch'; r.animT = 0;
    sim.emit('catch', { player: r.id, contested: contest > 0.15 });
    // Securing the catch costs a step, more so in traffic: gives defenders a chance to close.
    r.speedCap = contest > 0.15 ? 0.3 : contest < 0.05 && Math.hypot(r.vx, r.vz) > 6 ? 0.6 : 0.46; // TB4: a clean catch at speed stays in stride
    r.recoverAt = sim.t + 0.6;
    // shortcut: a catch in the end zone is a touchdown at once, so only hits before the ball count there; delay the score if that shows.
    // He is reaching, looking back, on one foot: the longer the ball and the closer the coverage, the less he has under him for a hit.
    r.bal = Math.min(r.bal ?? 1, 1 - 0.35 * long - Math.min(0.35, contest));
    r.secure = { until: sim.t + SECURE, hold: pCatch - catchRoll, high: b.y > 2.1 }; // how surely he has it: a hit now can still take it (`knockLoose`)
    // Going up or down for the ball costs the run after the catch.
    if (b.place) { r.speedCap = Math.min(r.speedCap, b.place === 'low' ? 0.35 : 0.45); r.recoverAt = sim.t + 0.6; }
    if (ct === 'aggressive' || ct === 'possession') { r.speedCap = Math.min(r.speedCap, ct === 'aggressive' ? 0.3 : 0.4); r.recoverAt = sim.t + 0.65; }
    else if (ct === 'rac') { r.speedCap = 0.95; r.recoverAt = sim.t + 0.1; }
    r.gotT = sim.t;
    sim.setRunner(r, 'catch');
    // A diving catch ends on the ground (down where he lands, a little past the catch).
    if (rc.dive) { sim.emit('divingCatch', { player: r.id }); sim.tackleCarrier(r, null, 0.2); return; }
  } else {
    // What beat him, in order: the hit, the hands in there (a breakup), the throw (off his fingertips), else his own hands (a drop).
    const jarred = hitter && catchRoll < raw + jar;
    let breaker = jarred ? hitter : null, bd = 2;
    if (jarred) sim.emit('jarred', { player: r.id, by: hitter.id });
    else if (catchRoll < raw + jar + contest) for (const d of sim.players) {
      if (d.team === sim.possTeam || d.state !== 'active' || d.engagement) continue;
      const dd = Math.hypot(d.x - r.x, d.z - r.z);
      if (dd < bd) { bd = dd; breaker = d; }
    }
    if (breaker) {
      breaker.anim = 'swat'; breaker.animT = 0;
      r.anim = 'drop'; r.animT = 0;
      deflect(sim, breaker);
      if (jarred) sim.stats.missWhy = 'hit';
    } else if (catchRoll < clean) {
      sim.emit('fingertips', { player: r.id });
      r.anim = 'drop'; r.animT = 0;
      deflect(sim, r, 'tip');
    } else {
      sim.emit('drop', { player: r.id });
      r.anim = 'drop'; r.animT = 0; // the ball pops off his hands (pose only)
      deflect(sim, r, 'drop'); // B7: it pops up off his hands before it falls
    }
  }
}

/** 1 = the defender is squarely between the man and where the ball comes from, -1 = shielded behind him. */
function inFront(b, d, r) {
  const dx = d.x - r.x, dz = d.z - r.z;
  return -(dx * b.vx + dz * b.vz) / ((Math.hypot(dx, dz) || 1) * (Math.hypot(b.vx, b.vz) || 1));
}

/** 0..1: a man sitting down or coming back to the ball (curl, hitch) has his body between it and a defender behind him. */
function boxedOut(b, d, r) {
  const v = Math.hypot(b.vx, b.vz) || 1, away = (r.vx * b.vx + r.vz * b.vz) / v, side = (r.vx * b.vz - r.vz * b.vx) / v; // his speed away from the passer / across
  return clamp(1.5 - 0.5 * Math.hypot(Math.max(0, away), side), 0, 1) * Math.max(0, -inFront(b, d, r));
}

/** Inches the defender has on the man when they go up for a high ball (up to 4), else 0. KG5: going up early for it (Y / LB) is worth 2. */
function taller(b, d, r) {
  if (b.y <= 1.9 && !(b.kind === 'lob' && b.T > 1.3)) return 0;
  const up = (b.catchType === 'aggressive' || b.catchType === 'spectacular') && r.id === b.intended ? 2 : 0;
  return clamp(((d.height || 2.06) - (r.height || 2.06)) * 36 - up, -4, 4);
}

function picking(sim, d) {
  const t = sim.ball.pickT?.get(d.id);
  return t !== undefined && sim.t - t < 0.6;
}

function interception(sim, d) {
  const b = sim.ball;
  sim.stats.intBy = d.id;
  d.anim = 'pick'; d.animT = 0;
  const td = sim.teamDir(d.team);
  d.caughtInEZ = d.x * td <= -50;
  sim.emit('interception', { player: d.id });
  b.state = 'held';
  sim.setRunner(d, 'interception');
}

/**
 * The ball comes off a hand, and it has to look like it: `how` = 'knock' (a defender slaps it aside and down, 6-9 yd/s, or one in three pops up, where anybody may get it), 'tip' (it glances
 * off fingertips and flies on, up and a bit to the side), 'bat' (straight up off a rusher's hands), 'drop' (out of the receiver's own hands).
 */
function deflect(sim, p, how = 'knock') {
  const b = sim.ball, rng = sim.rng, a = rng.gauss(0, 1), c = Math.min(2, Math.abs(rng.gauss(0, 1))), u = rng.range(0, 1), v = Math.hypot(b.vx, b.vz) || 1;
  // Which side: away from the man who hit it (GF4), a coin flip when he is square behind the ball.
  const cross = b.vx * (b.z - p.z) - b.vz * (b.x - p.x), side = Math.abs(cross) > v * 0.12 ? Math.sign(cross) : Math.sign(a) || 1;
  const [turn, sp, vy] = how === 'knock' ? (u > 0.65 ? [0.9 + 0.35 * c, 2 + c, 3 + 2 * (u - 0.65)] : [0.9 + 0.35 * c, 5.5 + 1.6 * c, -1.6 + 3 * u]) : how === 'tip' ? [0.2 + 0.2 * c, v * 0.42, 0.3 + 1.1 * u]
    : how === 'bat' ? [1.2 + 0.6 * c, 1.2 + c, 3.4 + 1.4 * u] : [0.6 + 0.5 * c, 1.6 + 0.8 * c, 0.6 + u * u * 2.2]; // off a receiver's own hands it mostly falls at his feet: a pick off a drop is rare
  const dir = Math.atan2(b.vz, b.vx) + side * turn;
  b.vx = Math.cos(dir) * sp; b.vz = Math.sin(dir) * sp; b.vy = vy;
  b.tipped = true; b.offHands = p.team === sim.possTeam;
  b.wobble = -1; // render only: a tipped / dropped ball tumbles end over end (the replay keeps wobble)
  sim.stats.missWhy = p.team !== sim.possTeam ? 'knocked' : how === 'drop' ? 'drop' : 'fingers'; // said after the play
  b.resolved = true;
  if (p.team !== sim.possTeam) sim.stats.pdBy = p.id; // a pass defended (stats, ability goals)
  sim.emit('deflection', { player: p.id });
}

export function incomplete(sim, why) {
  if (why === 'oob') sim.stats.missWhy = 'oob';
  const b = sim.ball;
  b.state = 'loose';
  // B1: a pass that hits the turf skips on and kicks up (the loose-ball bounces in play.js take it from there), so you
  // see it land and die instead of stopping dead where it came down.
  const turf = why === 'ground' || why === 'throwaway';
  b.vx *= turf ? 0.5 : 0.3; b.vz *= turf ? 0.5 : 0.3; b.vy = Math.max(turf ? 1.4 : 0.5, Math.abs(b.vy) * (turf ? 0.42 : 0.3)) * (turf && sim.surface === 'turf' ? 1.15 : 1); // HF8: livelier off artificial turf
  if (b.y < 0.12) b.y = 0.12;
  // R10: a spike is slammed into the turf and bounces high (the loose-ball bounce in play.js sends it back up).
  if (why === 'spike') { b.vy = -11; b.vx = sim.dir * 0.8; b.vz = 0.3; }
  sim.emit('incomplete', { why });
  sim.whistle('incomplete');
}
