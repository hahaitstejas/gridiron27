import { has } from '../data/traits.js';
import { GRAVITY, HALF_WIDTH, END_X } from '../core/constants.js';
import { clamp } from '../core/math.js';
import { reactionDelay } from './play.js';
import { attemptTackle } from './tackling.js';
import { addFoul, foulRate } from './fouls.js';

const RELEASE_HEIGHT = 2.0;
const CATCH_HEIGHT = 1.35;
const WINDUP = 0.2;

export function flightTime(dist, kind, thp) {
  if (kind === 'bullet') return dist / (15 + thp * 0.12) + 0.05;
  if (kind === 'throwaway') return dist / 26 + 0.1;
  return dist / (13.5 + thp * 0.09) + 0.12; // lob / touch: some air under it, but not a floater
}

export function maxThrowDist(thp) { return 38 + thp * 0.33; }

/** Predict where a receiver will be in T seconds by walking his remaining route. */
export function predictPos(sim, r, T) {
  const t = r.task;
  const sp = Math.max(Math.hypot(r.vx, r.vz), r.maxSpeed * 0.85);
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

/** Begin a throw. kind: 'bullet' | 'lob' | 'throwaway'. lead: {x,z} world-space stick lead (yards). */
export function startThrow(sim, qb, receiver, kind, lead = null, place = null) {
  if (sim.passThrown || sim.pendingThrow || sim.ball.state !== 'held' || sim.ball.carrier !== qb.id) return false;
  if (sim.qbCrossed) return false;
  sim.pendingThrow = { qb: qb.id, rec: receiver ? receiver.id : -1, kind, lead, place, at: sim.t + WINDUP };
  qb.anim = 'throw';
  qb.animT = 0;
  if (receiver) qb.face = { x: receiver.x, z: receiver.z };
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
  release(sim, qb, pt.rec >= 0 ? sim.players[pt.rec] : null, pt.kind, pt.lead, pt.place);
}

function release(sim, qb, rec, kind, lead, place = null) {
  const rng = sim.rng;
  const thp = sim.R(qb, 'throwPower');
  const tha = sim.R(qb, 'throwAccuracy');
  let tx, tz, T, wobble = 0;
  if (kind === 'throwaway' || !rec) {
    // Throw it out of bounds toward the nearest sideline, downfield.
    const side = Math.sign(qb.z) || 1;
    tx = sim.losX + sim.dir * Math.max(3, (qb.x - sim.losX) * sim.dir + 5); // NC9: it lands past the line, even from deep in the pocket
    tz = side * (HALF_WIDTH + 2);
    kind = 'throwaway';
    T = flightTime(Math.hypot(tx - qb.x, tz - qb.z), kind, thp);
  } else {
    // Iterate time-of-flight against the receiver's predicted position.
    let p = { x: rec.x, z: rec.z };
    T = 0.5;
    for (let i = 0; i < 4; i++) {
      T = flightTime(Math.hypot(p.x - qb.x, p.z - qb.z), kind, thp);
      p = predictPos(sim, rec, T);
    }
    tx = p.x; tz = p.z;
    if (lead) { tx += lead.x; tz += lead.z; }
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
    // Wind: deep balls wander and drift with it.
    const wv = Math.hypot(sim.wind.x, sim.wind.z);
    sd *= 1 + wv * 0.025 * Math.min(2, dist / 25);
    const fwd0 = (tx - qb.x) * sim.dir;
    tx += rng.gauss(0, sd) + sim.wind.x * T * 0.1;
    tz += rng.gauss(0, sd) + sim.wind.z * T * 0.1;
    // TF9: scatter never turns a forward throw into one that goes backwards (a wild short throw stays a forward pass)
    if (fwd0 > 0 && (tx - qb.x) * sim.dir < Math.min(fwd0, 0.5)) tx = qb.x + Math.min(fwd0, 0.5) * sim.dir;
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
  b.kind = kind;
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
  b.catchType = null; b.ctAt = null; // user receiver's catch type: 'aggressive' | 'rac' | 'possession'
  b.tipped = false;
  // DF4: an out route thrown late (he's 3+ yds past his break, the corner has driven on it) is a ball the defense can undercut.
  const rt = rec?.task, pts = rt?.pts;
  b.late = !!(rt?.type === 'route' && /^(quick_out|out|deep_out|comeback)/.test(rt.name || '') && pts?.length > 1 && rt.idx >= pts.length - 1
    && Math.hypot(rec.x - pts[pts.length - 2].x, rec.z - pts[pts.length - 2].z) > 3);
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
    d.ballReactAt = sim.t + reactionDelay(sim, d) * (stare && (d.slot === 'FS' || d.slot === 'SS' || d.task?.zone === 'mid_robber') ? /* FE1: the robber too */ 1 - 0.4 * stare : 1);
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

  if (b.kind === 'throwaway') {
    if (b.y <= 0.15 || Math.abs(b.z) > HALF_WIDTH + 0.5) incomplete(sim, 'throwaway');
    return;
  }
  // Batted at the line: a rusher in the throwing lane right in front of the QB gets his hands up on it (once each).
  if (b.t < 0.32 && !b.tipped && b.kind !== 'throwaway') batAtLine(sim, b);
  else if (!b.tipped && !b.resolved && b.T - b.t > 0.2) laneTip(sim, b);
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
      deflect(sim, d, 0.7);
      b.batted = true;
      b.vy += 2.2; b.vx *= 0.5; b.vz *= 0.5; // ED7: off the hands at the line it pops straight up and comes down near the line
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
    if (d.team === sim.possTeam || d.state !== 'active' || d.engagement || b.laneTried.has(d.id)) continue;
    const t = d.task?.type;
    if (t !== 'zone' && t !== 'man' && t !== 'ball' && t !== 'spy') continue;
    const off = Math.hypot(d.x - b.x, d.z - b.z);
    if (off > 0.8 || b.y > 2.5 + ((d.height || 2.06) * 36 - 74) * 0.025) continue;
    if (Math.hypot(d.x - b.target.x, d.z - b.target.z) < 2.5) continue; // at the catch point resolveCatch plays it
    b.laneTried.add(d.id);
    const chance = (b.kind === 'lob' ? 0.1 : 0.4) * (1 - off / 0.9) + sim.R(d, 'coverage') * 0.001;
    if (sim.rng.next() < chance) {
      deflect(sim, d, 0.8);
      d.anim = 'swat'; d.animT = 0;
      return;
    }
  }
}

// Bodies can't overlap (2 × PLAYER_RADIUS = 0.84 yd apart), so "in contact" at the catch is within a yard.
const CONTACT = 1.0;

function swatBonus(sim, d) {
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
    // Receivers can extend for the ball (intended receiver most of all); defenders reach less unless swatting.
    const isRec = p.team === sim.possTeam;
    const r = reach + (isRec ? (p.id === b.intended ? 0.45 : 0.2) : 0) + (!isRec && swatBonus(sim, p) ? 0.6 : 0) + (p.move?.type === 'dive' ? 0.6 : 0);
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
  const recDist = offC.length ? offC[0].d : 9;

  for (const dc of defC) {
    const d = dc.p;
    const reacted = d.task?.type === 'ball' || dc.d < 0.6;
    const userPick = pickBonus(sim, d);
    const userSwat = swatBonus(sim, d) || userPick;
    let pPlay = 0.12 + sim.R(d, 'coverage') * 0.0035 + (recDist - dc.d) * 0.28 + (reacted ? 0.08 : -0.15) + (userSwat ? 0.25 : 0);
    if (b.kind === 'lob') {
      // Touch passes drop in over underneath defenders; a defender over the top can still play it.
      const qb = sim.players[b.thrower];
      const under = qb && Math.hypot(d.x - qb.x, d.z - qb.z) < Math.hypot(b.target.x - qb.x, b.target.z - qb.z) - 1;
      pPlay += under ? -0.1 : 0.03;
    }
    if (late) pPlay -= 0.1;
    // Y7: on a 30+ yd throw a safety who got there plays the ball in the air (deep help over the top).
    const qbT = sim.players[b.thrower];
    if (qbT && Math.hypot(b.target.x - qbT.x, b.target.z - qbT.z) >= 30) pPlay += (d.slot === 'FS' || d.slot === 'SS') ? 0.08 : 0.02;
    if (50 - sim.losX * sim.dir <= 20) pPlay += 0.04; // Y1: a short field, less room to throw into (red-zone TDs were ~65%)
    // A screen thrown on time arrives with the blockers already out front: much harder to get a hand on.
    if (sim.offPlay.screen && b.intended === sim.bySlot(sim.possTeam, sim.offPlay.screen.target)?.id) pPlay -= 0.14;
    // Placement keeps the ball away from defenders: high over the underneath ones, low away from all of them.
    if (b.place) {
      const qb = sim.players[b.thrower];
      const under = qb && Math.hypot(d.x - qb.x, d.z - qb.z) < Math.hypot(b.target.x - qb.x, b.target.z - qb.z) - 1;
      pPlay -= b.place === 'low' ? 0.08 : under ? 0.16 : 0.04;
    }
    // An aggressive catch fights through the defender (he plays it less); a run-after-catch try lets him in.
    if (b.catchType === 'aggressive') pPlay -= 0.08;
    else if (b.catchType === 'rac') pPlay += 0.05;
    if (userPick) pPlay -= 0.06; // going for the pick, not the swat: miss it and the receiver has it
    // Traits: a Lockdown defender plays more balls; a Route Technician's breaks leave him a step behind.
    const intendedR = sim.players[b.intended];
    const lock = has(d, 'lockdown') ? 0.07 : 0, tech = has(intendedR, 'routeTech') ? 0.06 : 0;
    pPlay = clamp(pPlay + lock - tech, 0.03, 0.95);
    const playRoll = rng.next();
    if (tech && playRoll >= pPlay && playRoll < pPlay + tech) sim.emit('trait', { player: intendedR.id, trait: 'routeTech' });
    if (playRoll < pPlay) {
      if (lock && playRoll >= pPlay - lock) sim.emit('trait', { player: d.id, trait: 'lockdown' });
      // Base hands, then much better odds when the defender beat the receiver to the ball, when the
      // ball is thrown into a crowd, or when the receiver is out of the play entirely.
      const ir = sim.players[b.intended];
      const irDist = ir ? Math.hypot(ir.x - b.x, ir.z - b.z) : 9;
      const away = Math.min(recDist, irDist);
      const crowd = defC.filter((c) => c.d < 1.6).length;
      let pInt = (0.045 + sim.R(d, 'catching') * 0.0028) * (dc.d < 0.7 ? 1 : 0.5);
      pInt += clamp(away - dc.d - 0.2, 0, 1.5) * 0.12 + Math.max(0, crowd - 1) * 0.14;
      const clean = dc.d < 0.9 && away > 2 ? clamp(0.5 + (away - 2) / 1.5, 0, 1) : 0;
      pInt += (0.5 + sim.R(d, 'catching') * 0.004 - pInt) * clean;
      pInt = Math.min(0.9, pInt * (1 + 0.7 * sim.sl(d.team, 'interceptions')));
      if (b.late) pInt *= 1.5;
      if (b.tipped) pInt *= 0.4;
      if (b.place) pInt *= 0.6;
      if (recDist < 0.8) pInt *= 0.6;
      if (userPick) pInt = Math.min(0.92, pInt + 0.22 + sim.R(d, 'catching') * 0.002);
      const hawk = has(d, 'ballhawk') ? 0.12 : 0;
      const intRoll = rng.next();
      if (intRoll < pInt + hawk && Math.abs(b.z) < HALF_WIDTH - 0.2) {
        if (hawk && intRoll >= pInt) sim.emit('trait', { player: d.id, trait: 'ballhawk' });
        interception(sim, d);
      } else {
        deflect(sim, d);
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
    for (const d of sim.players) {
      if (d.team === sim.possTeam || d.state !== 'active') continue;
      const dd = Math.hypot(d.x - ir.x, d.z - ir.z);
      const toBall = Math.hypot(d.x - b.x, d.z - b.z);
      // Playing the ball is legal; a defender still behind the receiver (trailing, through his back) is not.
      const playingBall = d.task?.type === 'ball' && toBall < 1.2 && toBall < Math.hypot(ir.x - b.x, ir.z - b.z) + 0.3;
      if (dd < CONTACT && !playingBall && rng.next() < 0.09 * ((b.x - sim.losX) * sim.dir > 15 ? 1.5 : 0.85) * foulRate(sim)) { // HD6: most DPI is on deep balls
        addFoul(sim, 'dpi', d.team, d, { spotX: b.x });
        break;
      }
    }
  }
  if (!offC.length) return;
  const rc = offC[0];
  const r = rc.p;
  let contest = 0;
  const up = (b.catchType === 'aggressive' || b.catchType === 'spectacular') && r.id === b.intended ? 2 : 0; // KG5: Y = he goes up early, worth 2 inches on a high ball
  for (const d of sim.players) {
    if (d.team === sim.possTeam || d.state === 'down') continue;
    const dd = Math.hypot(d.x - r.x, d.z - r.z);
    // GC8: on a high ball the traffic counts 12% more per inch the defender is taller (less if shorter), up to 4 inches.
    const tall = b.y > 1.9 ? 1 + clamp(((d.height || 2.06) - (r.height || 2.06)) * 36 - up, -4, 4) * 0.12 : 1;
    if (dd < 2) contest += (2 - dd) * 0.13 * (sim.R(d, 'coverage') / 80) * tall;
    if (b.T > 1.5 && dd < 2.5 && Math.hypot(d.x - b.x, d.z - b.z) < Math.hypot(r.x - b.x, r.z - b.z) - 0.3) contest += 0.08; // LC4: an underthrown deep ball comes down on the trailing man
  }
  // Catch types: aggressive halves the effect of traffic, run-after-catch makes it worse, possession is surer when clean.
  const ct = b.catchType && r.id === b.intended ? b.catchType : null;
  if (sim.backShoulder === r.id) contest *= 0.4 * clamp(1 - ((r.height || 2.06) - 2.06) * 4, 0.75, 1.2); // NC5: a tall receiver shields it better (height in yd; 2.06 = 6'2") // GC2: the corner running deep has his back to a back-shoulder ball (1 of 7 used to be caught)
  if (ct === 'aggressive') contest *= 0.55;
  else if (ct === 'spectacular') contest *= 0.45; // LB: a full-extension grab: wins in traffic, a little harder to hold
  else if (ct === 'rac') contest *= 1.35;
  // An on-time screen: the rushers going by are chasing the quarterback, not playing the catch.
  if (sim.offPlay.screen && r === sim.bySlot(sim.possTeam, sim.offPlay.screen.target)) contest *= 0.45;
  const sure = has(r, 'sureHands') ? contest * 0.4 : 0; // Sure Hands: traffic matters much less
  contest -= sure;
  let pCatch = 0.50 + sim.R(r, 'catching') * 0.0036 - contest - clamp((rc.d - 0.8) * 0.15, 0, 0.15);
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
  pCatch -= Math.max(0, b.T - 1.3) * 0.12; // long balls: more time for the defense to get a hand in
  pCatch += 0.12 * sim.sl(r.team, 'catching');
  if (ct === 'possession') pCatch += contest < 0.1 ? 0.06 : 0.02;
  else if (ct === 'spectacular') pCatch -= 0.04;
  else if (ct === 'aggressive' && contest > 0.15) pCatch += 0.03;
  // CD9: a ball thrown behind his run direction is harder to turn back for.
  const rsp = Math.hypot(r.vx, r.vz);
  // JC3: an aware route runner (AWR + RTE >= 160) throttles down and comes back to it instead
  if (rsp > 2 && ((b.x - r.x) * r.vx + (b.z - r.z) * r.vz) / rsp < -0.4) pCatch -= sim.R(r, 'awareness') + sim.R(r, 'routeRunning') >= 160 ? 0.01 : 0.04;
  pCatch = clamp(pCatch, 0.1, 0.97);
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
  }
  // A defender closing on the catch gets a shot at him as the ball arrives.
  let hitter = null, hd = 2.2, hClose = 0;
  for (const d of sim.players) {
    if (d.team === r.team || d.state !== 'active' || d.engagement) continue;
    const dx = r.x - d.x, dz = r.z - d.z, dd = Math.hypot(dx, dz);
    const closing = (d.vx * dx + d.vz * dz) / (dd || 1);
    if (dd < hd && (closing > 2 || dd < 1.2)) { hd = dd; hitter = d; hClose = closing; }
  }
  const catchRoll = rng.next();
  // CD1: a hit that arrives within ~0.3 s of the catch can jar it loose (his hands vs the hitter's power).
  let jarred = false;
  if (catchRoll < pCatch && hitter && !rc.dive && hClose > 3.5 && hd / hClose < 0.3) {
    const pJar = clamp(0.05 + (sim.R(hitter, 'hitPower') - (sim.R(r, 'catching') + sim.R(r, 'carrying')) / 2) * 0.004 + (hClose - 6) * 0.006, 0, 0.3) * (ct === 'possession' ? 0.6 : 1)
      * (b.y > 2.1 ? 1.6 : 1); // FC2: caught high, up in the air, he can't brace for the hit
    jarred = rng.next() < pJar;
  }
  // CD7: a defender who gets there as the ball does (inside 0.8 yd) sometimes swipes at the hands instead of the body.
  const swiped = catchRoll < pCatch && !jarred && !!hitter && hd < 0.8 && !rc.dive && rng.next() < 0.04 + sim.R(hitter, 'coverage') * 0.0006;
  // CD2: a contested catch can bobble; a second grab roll decides it (the miss branch below shows it as a tip / drop).
  let bobbled = false;
  if (catchRoll < pCatch && !jarred && !swiped && contest > 0.15 && rng.next() < 0.07) {
    sim.emit('bobble', { player: r.id });
    bobbled = rng.next() >= pCatch * 0.8;
  }
  if (catchRoll < pCatch && !jarred && !swiped && !bobbled) {
    // CD4 / CD5 (render flags): an off-target ball for a CTH 85+ receiver is rarely taken one-handed; a low-CTH receiver
    // without a defender on him traps it against the chest.
    const oneH = rc.d > 0.9 && sim.R(r, 'catching') >= 85 && rng.next() < 0.2;
    r.oneHandArm = oneH ? (((b.x - r.x) * Math.sin(r.facing) - (b.z - r.z) * Math.cos(r.facing)) >= 0 ? 1 : 0) : -1; // the arm on the ball's side
    r.bodyCatch = sim.R(r, 'catching') < 65 && contest < 0.1 && !oneH;
    if (sure > 0.05 && catchRoll >= pCatch - sure) sim.emit('trait', { player: r.id, trait: 'sureHands' });
    sim.stats.receiver = r.id;
    sim.stats.catchX = r.x; sim.stats.catchZ = r.z;
    r.anim = r.toeTap ? 'toetap' : 'catch'; r.animT = 0;
    sim.emit('catch', { player: r.id, contested: contest > 0.15 });
    // Securing the catch costs a step, more so in traffic: gives defenders a chance to close.
    r.speedCap = contest > 0.15 ? 0.5 : contest < 0.05 && Math.hypot(r.vx, r.vz) > 6 ? 0.74 : 0.66; // TB4: a clean catch at speed stays in stride
    r.recoverAt = sim.t + 0.42;
    // Going up or down for the ball costs the run after the catch.
    if (b.place) { r.speedCap = Math.min(r.speedCap, b.place === 'low' ? 0.35 : 0.45); r.recoverAt = sim.t + 0.6; }
    if (ct === 'aggressive' || ct === 'possession') { r.speedCap = Math.min(r.speedCap, ct === 'aggressive' ? 0.3 : 0.4); r.recoverAt = sim.t + 0.65; }
    else if (ct === 'rac') { r.speedCap = 0.95; r.recoverAt = sim.t + 0.1; }
    sim.setRunner(r, 'catch');
    // A diving catch ends on the ground (down where he lands, a little past the catch).
    if (rc.dive) { sim.emit('divingCatch', { player: r.id }); sim.tackleCarrier(r, null, 0.2); return; }
    if (hitter) attemptTackle(sim, hitter, r, false);
  } else {
    // In traffic the miss is the defender's doing: he gets a hand in and knocks it away (a breakup, same odds); a clean
    // miss is a drop (the ball pops off the receiver's hands).
    let breaker = jarred || swiped ? hitter : null, bd = 1.3;
    if (jarred) sim.emit('jarred', { player: r.id, by: hitter.id });
    else if (swiped) sim.emit('swipe', { player: r.id, by: hitter.id });
    else if (contest > 0.12 || bobbled) for (const d of sim.players) {
      if (d.team === sim.possTeam || d.state !== 'active' || d.engagement) continue;
      const dd = Math.hypot(d.x - r.x, d.z - r.z);
      if (dd < bd) { bd = dd; breaker = d; }
    }
    if (breaker) {
      breaker.anim = 'swat'; breaker.animT = 0;
      r.anim = 'drop'; r.animT = 0;
      deflect(sim, breaker, 0.7);
    } else if (rc.d > 1.0 || rc.dive || late || b.place) {
      // Stretched out for it (a ball off target, a dive, a placed ball): it goes off his fingertips, not a drop.
      sim.emit('fingertips', { player: r.id });
      r.anim = 'drop'; r.animT = 0;
      deflect(sim, r, 0.5);
    } else {
      sim.emit('drop', { player: r.id });
      r.anim = 'drop'; r.animT = 0; // the ball pops off his hands (pose only)
      deflect(sim, r, 0.6);
      sim.ball.vy += 2.4; // B7: it pops up off his hands before it falls (no rng; the ball is dead on an incompletion)
    }
  }
}

function pickBonus(sim, d) {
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

function deflect(sim, p, mag = 1) {
  const b = sim.ball;
  const rng = sim.rng;
  // GF4: it glances off away from the hand / pad that hit it (from the deflector toward the ball), plus some scatter.
  const ax = b.x - p.x, az = b.z - p.z, al = Math.hypot(ax, az) || 1;
  b.vx = b.vx * 0.15 + (ax / al) * 1.5 * mag + rng.gauss(0, 2) * mag;
  b.vz = b.vz * 0.15 + (az / al) * 1.5 * mag + rng.gauss(0, 2) * mag;
  b.vy = Math.abs(b.vy) * 0.15 + rng.range(0.8, 2.6) * mag;
  b.tipped = true;
  b.wobble = -1; // render only: a tipped / dropped ball tumbles end over end (the replay keeps wobble)
  b.resolved = true;
  if (p.team !== sim.possTeam) sim.stats.pdBy = p.id; // a pass defended (stats, ability goals)
  sim.emit('deflection', { player: p.id });
}

export function incomplete(sim, why) {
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
