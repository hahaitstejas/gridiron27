import { RULES, readHit, stepHold, updateFooting, lbs } from './contact.js';
import { has } from '../data/traits.js';
import { clamp } from '../core/math.js';
import { HALF_WIDTH, GOAL_X } from '../core/constants.js';
import { injuryChance, rollInjury } from './injuries.js';
import { addFoul, foulRate } from './fouls.js';
import { knockLoose } from './passing.js';
import { tackleSituation, pickTackleStyle, setTackleStyle, noteContact } from './tackleStyle.js';

// Ball-carrier moves: duration and the window during which they affect tackles.
export const MOVES = {
  juke: { dur: 0.45, window: 0.35, cd: 0.5 },
  stopgo: { dur: 0.55, window: 0.4, cd: 0.8 },
  spin: { dur: 0.55, window: 0.45, cd: 0.6 },
  stiffarm: { dur: 0.6, window: 0.55, cd: 0.4 },
  truck: { dur: 0.5, window: 0.45, cd: 0.5 },
  hurdle: { dur: 0.6, window: 0.5, cd: 0.8 },
  dive: { dur: 0.6, window: 0.6, cd: 1 },
  slide: { dur: 0.6, window: 0.6, cd: 1 },
  // Defender moves
  tackle_dive: { dur: 0.6, window: 0.4, cd: 1 },
  hitstick: { dur: 0.45, window: 0.35, cd: 1 },
  strip: { dur: 0.4, window: 0.35, cd: 0.8 },
};

export function startMove(sim, p, type, dir = 0) {
  const m = MOVES[type];
  if (!m || p.move || (p.wrap && type !== 'spin' && type !== 'juke') || (p.moveCd || 0) > sim.t || p.state !== 'active' || p.engagement) return false;
  p.move = { type, t: 0, dur: m.dur, window: m.window, dir, startFacing: p.facing, n: type === 'juke' ? (p.jukes = (p.jukes || 0) + 1) : 1 };
  // A sliding runner gives himself up: the ball is spotted where the slide begins.
  if (type === 'slide' && sim.ball.state === 'held' && sim.ball.carrier === p.id) p.slideSpot = sim.carrierBallPos(p);
  p.anim = type;
  p.animT = 0;
  sim.emit('move', { player: p.id, kind: type });
  return true;
}

/**
 * The cut of a juke: defenders squared up in front of the runner may bite the wrong way (agility vs. their agility
 * and awareness): they stumble for a beat, which is what makes the juke beat the man instead of just moving.
 */
/** New rules: only a man who has already committed (ai/defense.js squareUp) bites; his own lunge carries him by. */
function biteOn(sim, p, m) {
  for (const d of sim.players) {
    if (d.team === p.team || d.state !== 'active' || d.engagement || d.bitT > sim.t || !(d.commitT > sim.t) || d.commitAt > sim.t - m.t + 0.03) continue;
    if (Math.hypot(d.x - p.x, d.z - p.z) > 3.2) continue;
    d.bitT = sim.t + 0.4; sim.emit('juked', { player: d.id, by: p.id });
  }
}
function jukeDefenders(sim, p, m) {
  const td = sim.teamDir(p.team);
  const agi = sim.R(p, 'agility');
  for (const d of sim.players) {
    if (d.team === p.team || d.state !== 'active' || d.engagement) continue;
    const dx = d.x - p.x, dz = d.z - p.z, dist = Math.hypot(dx, dz);
    if (dist > 3.2 || dist < 0.7 || dx * td < -0.5) continue;
    let chance = (sim.isHumanControlled(p) ? 0.34 : 0.02) + (agi - (sim.R(d, 'agility') + sim.R(d, 'awareness')) / 2) * 0.01;
    if (dist < 1.3) chance -= 0.15; // too close: he's already got a hand on you
    if (sim.isHumanControlled(d)) chance -= 0.1;
    if (sim.rng.next() < clamp(chance, 0.06, 0.7)) {
      d.state = 'stumble'; d.stumbleT = 0.36; d.speedCap = 0.4;
      d.vx *= 0.4; d.vz = d.vz * 0.4 - m.sideZ * 1.5; // leaning the wrong way
      d.anim = 'stumble'; d.animT = 0;
      sim.emit('juked', { player: d.id, by: p.id });
    }
  }
}

export function updateMoves(sim, dt) {
  for (const p of sim.players) {
    const m = p.move;
    if (!m) continue;
    m.t += dt;
    const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
    switch (m.type) {
      case 'juke': {
        const td = sim.teamDir(p.team);
        if (!sim.isHumanControlled(p)) {
          // CPU runners: a quick sidestep away from the tackler (never backward).
          if (m.t < 0.25) {
            const sx = -fz * m.dir, sz = fx * m.dir;
            const s = p.maxSpeed * (0.75 + sim.R(p, 'agility') * 0.002);
            p.desired.x = sx * s + fx * s * 0.45;
            p.desired.z = sz * s + fz * s * 0.45;
            if (p.desired.x * td < 0) p.desired.x = 0;
            if (Math.abs(p.z) > HALF_WIDTH - 3 && p.desired.z * p.z > 0) p.desired.z = 0; // GB5: never sidestep out of bounds
            p.vx += (p.desired.x - p.vx) * Math.min(1, dt * 14);
            p.vz += (p.desired.z - p.vz) * Math.min(1, dt * 14);
          }
          break;
        }
        // The human's juke: plant (a short stutter) then a hard lateral cut that keeps moving downfield. It never
        // gives ground, and the man in front may bite the wrong way.
        if (m.sideZ === undefined) {
          const sz0 = fx * m.dir;
          m.sideZ = Math.abs(sz0) > 0.25 ? Math.sign(sz0) : (m.dir || 1);
        }
        const s = p.maxSpeed * (0.7 + sim.R(p, 'agility') * 0.0018);
        if (RULES.contact && m.t < 0.2) biteOn(sim, p, m);
        if (m.t < 0.1) {
          p.desired.x = p.vx * 0.55; p.desired.z = p.vz * 0.55;
          if ((p.desired.x * td) < 0) p.desired.x = 0;
        } else if (m.t < 0.32) {
          p.desired.x = td * s * 0.3;
          p.desired.z = m.sideZ * s * 0.86;
          p.vx += (p.desired.x - p.vx) * Math.min(1, dt * 16);
          p.vz += (p.desired.z - p.vz) * Math.min(1, dt * 16);
          if (!m.fooled) { m.fooled = true; if (!RULES.contact) jukeDefenders(sim, p, m); }
        }
        // GB5: a cut toward a sideline he's already on stops short of it instead of carrying him out
        if (Math.abs(p.z) > HALF_WIDTH - 1.4 && p.vz * p.z > 0) { p.desired.z = 0; p.vz *= 0.3; }
        break;
      }
      case 'stopgo': {
        // JG4: a human's stop-and-go: brake hard, then burst; a chaser flying in at speed may overrun him.
        const k = m.t < 0.22 ? 0.15 : 1;
        p.desired.x = fx * p.maxSpeed * k; p.desired.z = fz * p.maxSpeed * k;
        if (m.t < 0.22) { p.vx += (p.desired.x - p.vx) * Math.min(1, dt * 12); p.vz += (p.desired.z - p.vz) * Math.min(1, dt * 12); }
        else if (!m.fooled) {
          m.fooled = true;
          for (const d of sim.players) {
            if (d.team === p.team || d.state !== 'active' || d.engagement) continue;
            const dx = p.x - d.x, dz = p.z - d.z, dist = Math.hypot(dx, dz);
            if (dist > 4 || dist < 0.8 || (d.vx * dx + d.vz * dz) / dist < 5) continue;
            if (sim.rng.next() < clamp(0.3 + (sim.R(p, 'agility') - sim.R(d, 'awareness')) * 0.01, 0.08, 0.6)) {
              d.state = 'stumble'; d.stumbleT = 0.3; d.speedCap = 0.6; d.anim = 'stumble'; d.animT = 0;
              sim.emit('juked', { player: d.id, by: p.id });
            }
          }
        }
        break;
      }
      case 'spin':
        p.speedCap = 0.85 - Math.max(0, 0.7 - (p.energy ?? 1)) * 0.3; // KB8: on tired legs the spin bleeds more speed
        break;
      case 'truck':
        p.speedCap = 0.95;
        break;
      case 'dive':
      case 'slide':
        // A slide sits down quickly (the ball is spotted where it began, so he shouldn't glide 4 yards past it).
        if (m.t < 0.3) {
          const k = m.type === 'slide' ? Math.max(0.15, 0.6 - m.t * 2) : 1;
          p.desired.x = fx * p.maxSpeed * k; p.desired.z = fz * p.maxSpeed * k;
          if (m.type === 'slide') { p.vx += (p.desired.x - p.vx) * Math.min(1, dt * 10); p.vz += (p.desired.z - p.vz) * Math.min(1, dt * 10); }
        }
        else if (p.state === 'active' && sim.ball.carrier === p.id && sim.ball.state === 'held') {
          // Carrier gives himself up: down by contact with the ground.
          sim.tackleCarrier(p, null, 0);
          p.fallT = 0.1;
        }
        break;
      case 'tackle_dive':
        if (m.t < 0.3) {
          p.desired.x = fx * p.maxSpeed * 1.25; p.desired.z = fz * p.maxSpeed * 1.25;
          p.vx = p.desired.x; p.vz = p.desired.z;
        } else if (p.state === 'active') {
          p.state = 'down'; p.downT = 1.2; p.anim = 'down'; p.animT = 0;
          if (sim.slick && sim.isHumanControlled(p)) p.diveSlide = sim.t + 0.5; // JG2: a human's dive skids on wet turf
        }
        break;
      case 'hitstick':
        if (m.t < 0.3) { p.desired.x = fx * p.maxSpeed * 1.05; p.desired.z = fz * p.maxSpeed * 1.05; }
        break;
    }
    if (m.t >= m.dur) {
      p.move = null;
      // DH2: a human's juke / spin comes back slower when he's winded (sprint stamina, CH9) or tired.
      const winded = (m.type === 'juke' || m.type === 'spin') && sim.isHumanControlled(p) ? (sim._spr?.id === p.id && sim._spr.tired ? 1.4 : 1) + Math.max(0, 0.7 - (p.energy ?? 1)) : 1;
      p.moveCd = sim.t + (MOVES[m.type]?.cd ?? 0.5) * winded;
      if (p.state === 'active' && (m.type === 'spin' || m.type === 'truck')) p.speedCap = 1;
    }
  }
}

function moveActive(p, type) {
  return p.move && p.move.type === type && p.move.t <= p.move.window;
}

export function updateTackles(sim, dt) {
  if (sim.state !== 'live') return;
  if (sim.kick && !sim.kick.launched) return; // nobody gets to the punter/holder before the kick
  if (RULES.contact) for (const p of sim.players) if (p.state === 'active' || p.wrapOn != null) updateFooting(sim, p, dt);
  if (updateWrap(sim, dt)) return;
  if (updateTrip(sim, dt)) return;
  const c = sim.carrier();
  if (!c || c.state === 'tackled' || c.state === 'down') return;
  const air = moveActive(c, 'hurdle') && c.move.t > 0.1 && c.move.t < 0.45;
  // Ball security: carry it in the outside arm (away from the field's traffic) unless the human switched it (RS).
  if (!c.armLocked) {
    const rightIsOutside = Math.cos(c.facing) * Math.sign(c.z || 1) > 0; // right-hand side points to the near sideline
    c.ballArm = rightIsOutside ? 1 : -1;
  }
  for (const d of sim.players) {
    if (d.team === c.team || d.state === 'down' || d.state === 'tackled' || d.tackleCd > 0) continue;
    const dist = Math.hypot(d.x - c.x, d.z - c.z);
    // Near the sideline a pursuer on the inside shoves the runner out of bounds.
    if (!d.engagement && d.state === 'active' && dist < 1.6 && Math.abs(c.z) > HALF_WIDTH - 2.2 && Math.abs(d.z) < Math.abs(c.z)) {
      c.vz += Math.sign(c.z) * 9 * dt;
      // A9: the shove shows: the pursuer punches both hands into him (pose 'shove') and the runner
      // staggers toward the sideline, once a play, render only.
      if (!c.shoved && dist < 1.35 && !c.move && !c.wrap && !c.trip && !d.move && c.anim !== 'stagger') {
        c.shoved = true;
        d.anim = 'shove'; d.animT = 0;
        const right = -Math.sin(c.facing) * (d.x - c.x) + Math.cos(c.facing) * (d.z - c.z);
        c.anim = 'stagger'; c.animT = 0; c.stag = right >= 0 ? -1 : 1;
        sim.emit('pushOut', { player: c.id, by: d.id });
      }
    }
    let reach = 1.05;
    if (moveActive(d, 'tackle_dive')) reach = clamp(1.5 + 0.05 * Math.hypot(d.vx, d.vz), 1.5, 2.1); // CH5: a faster dive reaches farther
    else if (moveActive(d, 'hitstick')) reach = 1.15;
    if (d.engagement) reach = 0.65;
    if (d.state === 'stumble') reach = 0.6;
    if (dist > reach) continue;
    attemptTackle(sim, d, c, air);
    if (c.state === 'tackled' || sim.state !== 'live' || sim.carrier() !== c) return;
  }
}

export function attemptTackle(sim, d, c, air) {
  if (RULES.contact) return contactTackle(sim, d, c, air);
  const rng = sim.rng;
  d.tackleCd = 1.0;
  noteContact(c);
  const tak = sim.R(d, 'tackling');
  const btk = sim.R(c, 'breakTackle');
  let p = 0.8 + (tak - btk) * 0.006;
  // Approach angle: hits from the side/behind are harder to escape.
  const fx = Math.cos(c.facing), fz = Math.sin(c.facing);
  let rx = d.x - c.x, rz = d.z - c.z;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const front = fx * rx + fz * rz; // 1 = directly in front
  // DB1: a chaser who took an angle gets a body on him; one trailing straight behind with little closing speed only reaches.
  if (front < -0.2) p += front < -0.85 && Math.hypot(c.vx - d.vx, c.vz - d.vz) < 1.5 ? 0.08 : 0.14;
  else if (front < 0.4) p += 0.05;
  const cSpeed = Math.hypot(c.vx, c.vz);
  if (cSpeed > 7 && front > 0.3) p -= 0.05;
  // DB5: in open field (no other defender near) a tackler who arrives under control squares up and wraps; one flying in overruns.
  const dSpeed = Math.hypot(d.vx, d.vz);
  if (front > 0.3 && !sim.players.some((o) => o !== d && o.team === d.team && o.state === 'active' && Math.hypot(o.x - c.x, o.z - c.z) < 5)) p += dSpeed < 5 ? 0.02 + (tak - 70) * 0.001 : dSpeed > 8 ? -0.04 : 0;
  // DB7: at the goal line the defense meets him low: head-on stops inside a yard of the goal line come a little easier.
  const gl = (GOAL_X - c.x * sim.teamDir(c.team));
  if (front > 0.3 && gl > 0 && gl < 1.2 && c.task?.type !== 'qb_pass') p += 0.05 + clamp((sim.R(d, 'strength') - sim.R(c, 'strength')) * 0.003, -0.06, 0.06); // NA4: there it's a shove: the stronger man wins
  // EA1: head-on, the lower man wins leverage (a 5'10" safety under a 6'3" back's pads); EA5: a gassed tackler arm-tackles.
  if (front > 0.3) p += clamp((c.height - d.height) * 0.9, -0.04, 0.04);
  p -= Math.max(0, 0.5 - (d.energy ?? 1)) * 0.2;
  if ((d.noEngageT || 0) > 0.5) p -= 0.05; // HB4: just off a block, not set to tackle
  if (Math.cos(d.facing) * d.vx + Math.sin(d.facing) * d.vz < -1.5) p -= 0.05; // JA6: backpedalling into contact, no base to tackle from
  // KA2: overpursued: moving fast but mostly across / past him, not into him, he grabs at air
  if (dSpeed > 4 && -(d.vx * rx + d.vz * rz) < 0.2 * dSpeed) p -= 0.06;
  // KA3: a much bigger runner breaks a small man's tackle more often
  p -= Math.max(0, (c.bulk || 0) - (d.bulk || 0) - 0.3) * 0.12;
  // LA1: caught mid-cut (his run still turning hard toward where he wants to go) he has no base to break it.
  const cv = Math.hypot(c.vx, c.vz), cd = Math.hypot(c.desired.x, c.desired.z);
  if (cv > 3 && cd > 1 && (c.vx * c.desired.x + c.vz * c.desired.z) / (cv * cd) < 0.8) p += 0.05;
  p += 0.03 * Math.min(3, c.brokeN || 0); // MA1: every tackle he has already broken this play has taken something out of him
  if (d.engagement) p = 0.18 + (tak - btk) * 0.003;
  // QB sneak / short-yardage pile: the surge behind him is hard to stop right at the line.
  if (c.task?.sneak && Math.abs(sim.toLocal(c.x, c.z).down) < 1.8) {
    // Tush push: the surge behind him depends on the timing of the push (the human's meter, or the CPU's roll).
    const q = sim.offPlay.push ? (sim.push?.quality ?? 0.5) : null;
    p *= q === null ? 0.45 : 0.22 + (1 - q) * 0.5;
  }

  let knockDown = false;
  let bigHit = false, stiff = false;
  const brokenBy = c.move?.type;
  // A juke only helps once he's cut (planted in front of a tackler he's a sitting duck).
  if (moveActive(c, 'juke') && front > -0.1 && c.move.t >= 0.1) p *= (1 - (0.22 + sim.R(c, 'agility') * 0.0025) * Math.max(0.4, 1 - 0.2 * (c.move.n - 1)) /* LB7: the third juke on a play fools nobody */ + sim.R(d, 'awareness') * 0.001) * (c.move.timed ? 0.85 : c.move.late ? 1.1 : 1);
  else if (moveActive(c, 'spin') && front > -0.4) // OG6: spinning into a second man close by only spins him into that one
    p *= 1 - (0.15 + sim.R(c, 'agility') * 0.0025) * (sim.players.some((q) => q !== d && q.team === d.team && q.state === 'active' && Math.hypot(q.x - c.x, q.z - c.z) < 2) ? 0.4 : 1);
  else if (moveActive(c, 'stiffarm') && front > -0.3) {
    stiff = true;
    p *= 1 - clamp(0.15 + (sim.R(c, 'strength') * 0.5 + btk * 0.5 - tak * 0.4) * 0.004 + ((c.bulk || 0) - (d.bulk || 0)) * 0.1, 0.1, 0.6); // NG3: easier on a smaller man
    knockDown = true;
  } else if (moveActive(c, 'truck') && front > 0.2) {
    const atk = sim.R(c, 'strength') * 0.5 + btk * 0.5 + c.bulk * 15;
    const def = tak * 0.5 + sim.R(d, 'strength') * 0.5 + d.bulk * 15;
    if (atk - def + rng.gauss(0, 10) > 0) {
      p = 0; knockDown = true;
      // CB3: he runs the tackler over: knocked down backward, away from the runner.
      d.vx = -rx * 3; d.vz = -rz * 3;
      sim.emit('truck', { player: c.id, tackler: d.id });
    } else { p = 0.97; bigHit = true; }
  } else if (air) {
    p = moveActive(d, 'tackle_dive') ? 0.05 : p + 0.08;
  }
  if (moveActive(d, 'tackle_dive')) {
    p += d.move.t > 0.35 ? -0.06 : 0.05; // KB7: late in the dive he's falling past, only an arm left on the runner
    // CB4: a nimble runner meeting a diver head-on hops him; the render shows it from c.hurdleT.
    if (front > 0.5 && !c.move && sim.R(c, 'agility') >= 80 && rng.next() < 0.25) {
      p = 0.03; c.hurdleT = sim.t; sim.emit('hurdle', { player: c.id, tackler: d.id });
    }
  }
  // CH4: a human's dive timed with the runner 0.8-1.4 yd away gets a bonus; one thrown from past 2.2 yd is a whiff dive.
  if (d.move?.timed) p += 0.1; else if (d.move?.early) p -= 0.12;
  if (sim.stats.catchX != null && sim.stats.receiver === c.id) p += 0.04; // Y1: trims run-after-catch (median YAC was 5+ yds)
  // Hit stick: high risk, high reward. Lead with the shoulder instead of wrapping up: more whiffs, but the ones
  // that land are big hits that jar the ball loose.
  const stick = moveActive(d, 'hitstick');
  // Cut stick (RS down): the same hit at the legs: fewer whiffs, no big hit, he goes down low.
  // Set base: running straight at him (moving the way he faces) puts all his weight in it; a lunge across / turning hits light.
  const base = dSpeed > 2 ? (Math.cos(d.facing) * d.vx + Math.sin(d.facing) * d.vz) / dSpeed : 0;
  if (stick) { const low = d.move?.low; p -= (low ? 0.1 : 0.16) - (sim.R(d, 'hitPower') - 70) * 0.002 - (base > 0.9 ? 0.04 : base < 0.6 ? -0.06 : 0); bigHit = !low; }
  // Breakdown tackle (A): under control, wrap and bring him down: surer, never a big hit.
  const brk = d.breakdownT != null && sim.t - d.breakdownT < 0.9;
  if (brk) p += 0.08;
  if (moveActive(d, 'strip')) p -= 0.12;
  // Gang tackling.
  for (const o of sim.players) {
    if (o === d || o.team === c.team || o.state !== 'active' || o.engagement) continue;
    if (Math.hypot(o.x - c.x, o.z - c.z) < 1.4) p += 0.1;
  }
  if (sim.difficulty) p += c.team === sim.humanTeam ? (sim.difficulty.cpuTackle ?? 0) : -(sim.difficulty.humanTackle ?? 0);
  p += 0.12 * sim.sl(d.team, 'tackling');
  // Traits: an Enforcer wraps up (and hits harder), a Bruiser shrugs off arm tackles.
  const enf = has(d, 'enforcer') ? 0.07 : 0, bru = has(c, 'bruiser') && !d.engagement ? 0.08 : 0;
  // MA6: a second man closing from the other side at the same moment leaves him nowhere to go (same test as tackleStyle's sandwich)
  if (!d.engagement && sim.players.some((q) => q !== d && q.team === d.team && q.state === 'active' && !q.engagement && Math.hypot(q.x - c.x, q.z - c.z) < 1.6
    && ((q.x - c.x) * rx + (q.z - c.z) * rz) / (Math.hypot(q.x - c.x, q.z - c.z) || 1) < -0.5)) p += 0.1;
  p = clamp(p + enf - bru, 0.04, 0.97);
  let tRoll = rng.next();
  // CA9: caught within a yard of his own goal line, the runner wrestles the safety once (~30% he squirms clear).
  if (tRoll < p && !c.ezTried && c.task?.type !== 'qb_pass' && c.x * sim.teamDir(c.team) < -49 && c.x * sim.teamDir(c.team) > -51.5) {
    c.ezTried = true;
    if (rng.next() < 0.3) { tRoll = 1; sim.emit('safetyWrestle', { player: c.id, tackler: d.id }); }
  }
  if (enf && tRoll < p && tRoll >= p - enf) sim.emit('trait', { player: d.id, trait: 'enforcer' });
  if (bru && tRoll >= p && tRoll < p + bru) sim.emit('trait', { player: c.id, trait: 'bruiser' });
  if (enf && !bigHit && !brk && cSpeedHit(c, d) > 6) bigHit = true;

  if (tRoll < p) {
    const power = Math.hypot(c.vx - d.vx, c.vz - d.vz) / 10 + (bigHit ? 0.6 : 0);
    // GI1: a human hit stick from behind goes for the ball (counts as a strip).
    const o = { bigHit: bigHit && !brk, set: base > 0.9 && !moveActive(d, 'tackle_dive'), stick, cut: stick && !!d.move?.low, front, rx, rz, power, strip: moveActive(d, 'strip') || (stick && front < -0.3 && sim.isHumanControlled(d)), dive: moveActive(d, 'tackle_dive') };
    if (d.move?.timed) sim.emit('timedTackle', { player: d.id, carrier: c.id });
    // One place picks how he goes down (tackleStyle.js, plan A0). Wrap-up and drive (A1): a tackle that isn't a big hit,
    // a dive or from behind at speed may become a wrap: the tackler hangs on and the runner churns forward for a beat
    // (strength and break tackle against the tackler's strength and tackling); a second defender finishes it.
    if (stiff) { sim.emit('stiffLose', { player: c.id, tackler: d.id }); c.stiffLost = sim.t; c.speedCap = Math.min(c.speedCap, 0.8); }
    const sit = tackleSituation(sim, d, c, o);
    const wrapOk = canWrap(sim, d, c, o, air);
    let drive = 0, wrapP = 0;
    if (wrapOk) {
      drive = sim.R(c, 'strength') * 0.5 + btk * 0.5 + c.bulk * 12 - (sim.R(d, 'strength') * 0.5 + tak * 0.5 + d.bulk * 12);
      wrapP = clamp(0.55 + drive * 0.012 + (tak - 70) * 0.004, 0.2, 0.8); // DB2: sure tacklers wrap, poor ones grab and drag
    }
    const style = pickTackleStyle(sim, sit, { wrapOk, wrapP });
    setTackleStyle(sim, d, c, style, sit);
    if (style === 'wrap') { startWrap(sim, d, c, o, drive); return; }
    if (style === 'trip') { startTrip(sim, d, c, o); return; }
    completeTackle(sim, d, c, o);
  } else {
    missTackle(sim, d, c, { stiff, knockDown, brokenBy, front, rx, rz });
  }
}

/** He got through it: the tackler lands, stumbles or lays out past him; the runner loses a step. */
function missTackle(sim, d, c, { stiff, knockDown, brokenBy, front, rx, rz }) {
  // Broken tackle.
  if (stiff) sim.emit('stiffWin', { player: c.id, tackler: d.id }); // knockDown below sends him stumbling back
  if (knockDown || moveActive(d, 'tackle_dive') || moveActive(d, 'hitstick')) {
    d.state = 'down'; d.downT = knockDown ? 1.4 : 1.1; d.anim = 'down'; d.animT = 0;
    d.move = null;
  } else if (!d.engagement && d.state === 'active' && cSpeedHit(c, d) > 4 && !sim.isHumanControlled(d) && sim.rng.next() < 0.35
    && startMove(sim, d, 'tackle_dive')) {
    // A11: a whiff at speed: he lunges where the runner was and lays out past him (the dive's own move and pose).
    // List 23 (owner clip): aimed at the runner, the lunge went straight through him; aim beside and a step behind him, on
    // the tackler's own side, so the miss reads as a miss.
    const cv = Math.hypot(c.vx, c.vz) || 1, ux = c.vx / cv, uz = c.vz / cv, side = ux * (d.z - c.z) - uz * (d.x - c.x) >= 0 ? 1 : -1;
    const ax = c.x - c.vx * 0.2 - uz * side * 0.9, az = c.z - c.vz * 0.2 + ux * side * 0.9;
    d.facing = Math.atan2(az - d.z, ax - d.x);
    d.tackleCd = 2;
    sim.emit('whiff', { player: d.id, carrier: c.id });
  } else {
    d.state = 'stumble'; d.stumbleT = 0.7; d.speedCap = 0.35; d.anim = 'stumble'; d.animT = 0;
    // CC2 overrun: he plants and turns, so he can't just keep running at full speed past the runner.
    if (cSpeedHit(c, d) > 4) { d.speedCap = 0.35; d.stumbleT = 0.4; }
    // DB6: he carries on past the runner along the line he committed to (not left standing in front of him).
    const ds = Math.max(2, Math.min(5, Math.hypot(d.vx, d.vz))); d.vx = -rx * ds; d.vz = -rz * ds;
  }
  c.speedCap = Math.min(c.speedCap, 0.88 - 0.16 * Math.max(0, front)); // IC9: a square hit he ran through costs more speed than a glancing one
  c.recoverAt = sim.t + 0.35;
  // A6: a glancing arm tackle he ran through (no move of his own) knocks him off balance: he lurches away from the hit and
  // touches the turf with a hand, then carries on (render: 'stagger'; the speed cap above is the only gameplay effect).
  if (!brokenBy && front < 0.4 && !c.wrap && c.task?.type !== 'qb_pass' && sim.rng.next() < 0.6) {
    // CB6: a clumsy runner (low agility) sometimes goes down untouched; the nimble put a hand down and keep going.
    if (sim.R(c, 'agility') < 68 && sim.rng.next() < 0.08) { sim.emit('stumbleDown', { player: c.id }); sim.tackleCarrier(c, null, 0); return; }
    const right = -Math.sin(c.facing) * rx + Math.cos(c.facing) * rz;
    c.anim = 'stagger'; c.animT = 0; c.stag = right >= 0 ? -1 : 1; // lurches away from the tackler's side
  }
  c.brokeN = (c.brokeN || 0) + 1;
  sim.emit('brokenTackle', { player: c.id, tackler: d.id, move: brokenBy || null });
}

/** How hard the pads met: sound, buzz and camera follow it. */
export function emitContact(sim, c, d, h) {
  if (h.arms > 0.3) sim.emit('contact', { player: c.id, tackler: d.id, force: clamp(Math.max(h.dv, h.dvT) / 8, 0, 1.2) });
}

/** The new rules (contact.js): read the hit, take his balance, then he falls, is held, or runs out of it. */
function contactTackle(sim, d, c, air) {
  // A diver is judged where he gets closest, not where he takes off.
  if (moveActive(d, 'tackle_dive') && d.move.t < 0.27) {
    const x = d.x - c.x, z = d.z - c.z, r = Math.hypot(x, z);
    if (r > 0.9 && x * (d.vx - c.vx) + z * (d.vz - c.vz) < 0) return;
  }
  d.tackleCd = 1.0;
  noteContact(c);
  const agi = sim.R(c, 'agility'), mv = c.move, dive = moveActive(d, 'tackle_dive'), stick = moveActive(d, 'hitstick');
  const rx = d.x - c.x, rz = d.z - c.z, rl = Math.hypot(rx, rz) || 1, front = (Math.cos(c.facing) * rx + Math.sin(c.facing) * rz) / rl;
  const crowd = sim.players.some((q) => q !== d && q.team === d.team && q.state === 'active' && Math.hypot(q.x - c.x, q.z - c.z) < 2);
  const m = { air, dive, stick, low: stick && !!d.move?.low, strip: moveActive(d, 'strip'), late: !!d.move?.early, timed: !!d.move?.timed,
    brk: d.breakdownT != null && sim.t - d.breakdownT < 0.9 };
  if (moveActive(c, 'juke') && front > -0.1) m.juke = (d.bitT > sim.t ? 0.48 + agi * 0.007 - sim.R(d, 'agility') * 0.004 : 0.02 + agi * 0.001) * (mv.timed ? 1.1 : mv.late ? 0.7 : 1) * Math.max(0.4, 1 - 0.2 * (mv.n - 1)) * (m.brk ? 0.6 : 1);
  if (moveActive(c, 'spin') && front > -0.4) m.spin = clamp((d.commitT > sim.t ? 0.12 : -0.08) + agi * 0.0045, 0, 0.6) * (crowd ? 0.4 : 1);
  const stiff = moveActive(c, 'stiffarm') && front > -0.3;
  if (stiff) m.stiff = clamp(0.36 + (sim.R(c, 'strength') * 0.5 + sim.R(c, 'breakTackle') * 0.5 - sim.R(d, 'tackling') * 0.7 - 20) * 0.008 + (lbs(c) - lbs(d)) * 0.0015, 0.08, 0.7);
  const truck = moveActive(c, 'truck') && front > 0.2;
  if (truck) m.truck = clamp(0.75 - (sim.R(c, 'strength') - 75) * 0.006, 0.45, 0.95);
  // The pile behind a sneak holds him up: the push's timing decides how much.
  const sneak = c.task?.sneak && Math.abs(sim.toLocal(c.x, c.z).down) < 1.8;
  const h = readHit(sim, d, c, m);
  emitContact(sim, c, d, h);
  if (c.secure && knockLoose(sim, d, c, h)) return;
  if (sneak) h.cost *= sim.offPlay.push ? 0.25 + 0.6 * (1 - (sim.push?.quality ?? 0.5)) : 0.5;
  if (dive && front > 0.5 && !mv && agi >= 80 && sim.rng.next() < 0.25) { h.cost = 0.02; h.grip = 0; c.hurdleT = sim.t; sim.emit('hurdle', { player: c.id, tackler: d.id }); }
  // The man who gets the worse of it: a tackler run through hard enough by a bigger or lower runner goes over backward.
  const over = (truck ? 1.35 : 1) * h.dvT * (0.8 + sim.R(c, 'strength') * 0.003) / (0.55 + sim.R(d, 'strength') * 0.006) > (truck ? 9 : 8.5) && front > 0.2 && lbs(c) * (truck ? 1.25 : 1) > lbs(d);
  c.bal = (c.bal ?? 1) - h.cost;
  const big = !m.low && !dive && (stick ? h.solid > 0.45 : h.dv > 7.8 && h.solid > 0.88);
  const o = { bigHit: big && !m.brk, set: h.solid > 0.85 && !dive, stick, cut: m.low, front, rx: h.rx, rz: h.rz, power: h.closing / 10 + (big ? 0.6 : 0),
    strip: m.strip || (stick && front < -0.3 && sim.isHumanControlled(d)), dive };
  const okHold = canHold(sim, c) && !air;
  // Nobody can be held up here (a passer, the goal line, the sideline): the same grip pulls him down on the spot or doesn't.
  const down = c.bal <= 0 || (!okHold && !sneak && c.bal - h.grip * (c.task?.type === 'qb_pass' ? 2 : 1.15) <= 0) /* a passer with his eyes downfield isn't braced */;
  if (down && !(over && c.bal > -0.25)) {
    if (has(d, 'enforcer') && (o.bigHit || (c.bal <= 0 && c.bal > -0.1 * h.cost))) sim.emit('trait', { player: d.id, trait: 'enforcer' }); // his extra power put him down
    if (m.timed) sim.emit('timedTackle', { player: d.id, carrier: c.id });
    if (stiff) { sim.emit('stiffLose', { player: c.id, tackler: d.id }); c.stiffLost = sim.t; }
    const sit = tackleSituation(sim, d, c, o), style = pickTackleStyle(sim, sit, { wrapOk: false, wrapP: 0 });
    setTackleStyle(sim, d, c, style, sit);
    if (style === 'trip') startTrip(sim, d, c, o); else completeTackle(sim, d, c, o);
    return;
  }
  if (!over && okHold && h.grip > 0.2) {
    c.bal = Math.max(c.bal, 0.05);
    if (has(d, 'enforcer') && h.grip <= 0.3) sim.emit('trait', { player: d.id, trait: 'enforcer' }); // his hands made the difference
    startHold(sim, d, c, h, o); return;
  }
  if (has(c, 'bruiser') && !over && h.grip > 0.1) sim.emit('trait', { player: c.id, trait: 'bruiser' });
  c.bal = Math.max(c.bal, 0.05);
  if (over) { d.vx = h.rx * Math.min(3, h.dvT * 0.4); d.vz = h.rz * Math.min(3, h.dvT * 0.4); if (truck) sim.emit('truck', { player: c.id, tackler: d.id }); }
  c.vx -= h.rx * h.dv * 0.45; c.vz -= h.rz * h.dv * 0.45; // what the hit took off him; he has to run it back up
  missTackle(sim, d, c, { stiff, knockDown: over || (stiff && h.solid < 0.75), brokenBy: mv?.type, front, rx: h.rx, rz: h.rz });
}
function canHold(sim, c) {
  if (c.task?.sneak || c.slideSpot || c.smother || c.task?.type === 'qb_pass' || c.kneeling || (sim.kick && !sim.kick.launched)) return false;
  return GOAL_X - c.x * sim.teamDir(c.team) > 1.5 && Math.abs(c.z) < HALF_WIDTH - 1.2;
}

/** A tackler gets hands on him: the first starts the hold, later ones add their own grip to it. */
function startHold(sim, d, c, h, o) {
  const td = sim.teamDir(c.team), fx = Math.cos(c.facing), fz = Math.sin(c.facing);
  // The two bodies share their momentum as far as the hit was solid.
  const k = h.solid * lbs(d) / (lbs(d) + lbs(c));
  c.vx += (d.vx - c.vx) * k; c.vz += (d.vz - c.vz) * k;
  const g = { d, id: d.id, grip: h.grip, off: { f: (h.rx * fx + h.rz * fz) * 0.55, s: (-h.rx * fz + h.rz * fx) * 0.55 }, o };
  if (!c.wrap) {
    const sp = Math.hypot(c.vx, c.vz);
    let dx = (sp > 0.5 ? c.vx / sp : td) + td * 0.8, dz = sp > 0.5 ? c.vz / sp : 0; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    c.wrap = { by: d.id, t: 0, dur: 2, dx, dz, speed: c.vx * dx + c.vz * dz, grips: [], off: g.off, side: g.off.s, o };
    const sit = tackleSituation(sim, d, c, o); setTackleStyle(sim, d, c, 'wrap', sit);
    for (const q of sim.players) { // everyone close comes at once
      if (q.team !== d.team || q === d || q.state !== 'active' || q.engagement || q.task?.type === 'pursue') continue;
      if (Math.hypot(q.x - c.x, q.z - c.z) < 5 && !sim.isHumanControlled(q)) q.task = { type: 'pursue', at: sim.t };
    }
    sim.emit('wrap', { player: c.id, tackler: d.id });
  } else {
    d.tstyle = 'gang'; c.wrap.speed = c.vx * c.wrap.dx + c.vz * c.wrap.dz;
    const le = sim.tackleLog?.findLast?.((q) => q.carrier === c.id && q.yac == null); if (le) le.fin = d.id;
    sim.emit('gangPush', { player: c.id, by: d.id });
  }
  c.wrap.grips.push(g); c.move = null;
  d.state = 'down'; d.downT = 9; d.wrapOn = c.id; d.anim = 'wrap'; d.animT = 0; d.move = null; d.tackleCd = 9;
}

/** Held: his legs against their hands, tick by tick. He goes down when his balance is gone and runs free when the last grip slips. */
function updateHold(sim, c, dt) {
  const w = c.wrap;
  for (const p of sim.players) if (p.wrapOn != null && (p.wrapOn !== c.id || !w.grips.some((g) => g.d === p))) releaseWrapper(p);
  const freeAll = () => { for (const g of w.grips) releaseWrapper(g.d); c.wrap = null; };
  if (sim.state !== 'live' || c.state !== 'active') { freeAll(); return true; }
  w.t += dt;
  const fx = Math.cos(c.facing), fz = Math.sin(c.facing);
  for (const g of w.grips) { // each man hangs on at his own side, eased onto it
    const { d } = g, gx = c.x + fx * g.off.f - fz * g.off.s, gz = c.z + fz * g.off.f + fx * g.off.s, k = Math.min(1, dt * (w.t < 0.2 ? 7 : 20));
    d.x += c.vx * dt; d.z += c.vz * dt; d.x += (gx - d.x) * k; d.z += (gz - d.z) * k; d.vx = c.vx; d.vz = c.vz; d.facing = Math.atan2(c.z - d.z, c.x - d.x);
  }
  // A cut or a spin peels hands off, the weakest first; the others still have him.
  if (w.tries == null) w.tries = !sim.isHumanControlled(c) && sim.rng.chance(0.2);
  if (w.tries && !w.spunT && w.t > 0.08) startMove(sim, c, w.grips[0].grip < 0.45 ? 'juke' : 'spin', w.side > 0 ? -1 : 1);
  if ((c.move?.type === 'spin' || c.move?.type === 'juke') && !w.spunT) {
    w.spunT = 1;
    const weak = w.grips.reduce((a, g) => (g.grip < a.grip ? g : a));
    weak.grip -= 0.03 + sim.R(c, 'agility') * 0.003 - sim.R(weak.d, 'tackling') * 0.0015;
    w.move = c.move.type; c.move = null; c.moveCd = sim.t + 0.5; c.bal -= 0.06; // it costs him some footing too
  }
  const td = sim.teamDir(c.team);
  let helpers = 0;
  for (const q of sim.players) {
    if (q === c || q.state !== 'active' || q.engagement) continue;
    const ox = q.x - c.x, oz = q.z - c.z, od = Math.hypot(ox, oz);
    if (q.team === c.team) {
      if (od > 1.4 || (ox * w.dx + oz * w.dz) / (od || 1) > -0.2) continue;
      if (++helpers === 1 && !w.pushBy) { w.pushBy = q.id; q.anim = 'shove'; q.animT = 0; q.vx = c.vx; q.vz = c.vz; sim.emit('wrapPush', { player: c.id, by: q.id }); }
    } else if (od < 1.15 && !(q.tackleCd > 0) && w.grips.length < 4) {
      const h = readHit(sim, q, c, { dive: moveActive(q, 'tackle_dive'), stick: moveActive(q, 'hitstick') });
      q.tackleCd = 1; c.bal -= h.cost;
      if (h.grip > 0.15) startHold(sim, q, c, h, { bigHit: false, front: h.front, rx: h.rx, rz: h.rz, power: h.closing / 10 });
      w.last = q;
    }
  }
  const want = stepHold(sim, c, w.grips, helpers, dt), hang = w.grips.reduce((a, g) => a + g.grip * lbs(g.d), 0) / lbs(c);
  w.speed += clamp(want - w.speed, -(7 + 12 * hang) * dt, 5 * dt); // the more weight hanging on him the sooner he slows
  const lost = w.grips.filter((g) => g.grip < 0.12);
  w.grips = w.grips.filter((g) => g.grip >= 0.12);
  for (const g of lost) { // he slides off and lies where he let go
    const { d } = g; releaseWrapper(d); d.state = 'down'; d.downT = 0.9; d.anim = 'down'; d.animT = 0; d.tackleCd = 1.5;
    if (w.grips.length) continue;
    c.wrap = null; c.speedCap = 0.85; c.recoverAt = sim.t + 0.4; c.bal = Math.max(c.bal, 0.25); c.brokeN = (c.brokeN || 0) + 1;
    if (has(c, 'bruiser') && !w.move) sim.emit('trait', { player: c.id, trait: 'bruiser' });
    sim.emit('brokenTackle', { player: c.id, tackler: d.id, move: w.move || null, slip: true });
    return true;
  }
  if (c.bal <= 0 || w.t > 2.4) {
    const main = w.grips.reduce((a, g) => (g.grip > a.grip ? g : a)), { d } = main, fin = w.grips.length > 1 ? w.grips.find((g) => g !== main).d : null;
    const spd = w.speed;
    freeAll();
    for (const g of w.grips) { g.d.state = 'down'; g.d.downT = 1.2; g.d.anim = 'tackle'; g.d.animT = 0.25; }
    completeTackle(sim, d, c, { ...w.o, bigHit: false, stick: false, secondEffort: spd * td > 0 && !fin, power: Math.max(w.o.power, fin ? 0.5 : 0.25), finisherId: fin?.id,
      stripPf: fin ? 0.03 + clamp((sim.R(fin, 'hitPower') - 60) * 0.0008, 0, 0.03) : 0 });
    if (fin) sim.stats.assist = fin.id;
  }
  return true;
}

/** The tackle lands: momentum, the pile push, a fumble roll, flags, injuries, the pile. */
// OA3: are at least `n` other defenders (besides the tackler) within r of him?
function gangOf(sim, c, r, n) {
  let k = 0;
  for (const q of sim.players) if (q.team !== c.team && q.state !== 'down' && Math.hypot(q.x - c.x, q.z - c.z) < r && ++k > n) return true;
  return false;
}

function completeTackle(sim, d, c, o) {
  const { bigHit, stick, front, rx, rz, power } = o;
  const runIn = Math.hypot(c.vx, c.vz); // his speed into the tackle (A7)
    // Wrap and fall forward with momentum.
    if (!o.trip) { d.anim = 'tackle'; d.animT = 0; d.state = 'down'; d.downT = 1.2; } // a trip's tackler already lies behind him
    // Momentum: the pair moves together, weighted by size. A head-on hit stops the runner (or drives him back
    // on a big hit); from behind he keeps falling forward. Forward progress protects the spot either way.
    const mc = 1 + c.bulk * 0.6, md = 1 + d.bulk * 0.6;
    const vx = (c.vx * mc + d.vx * md) / (mc + md), vz = (c.vz * mc + d.vz * md) / (mc + md);
    const keep = bigHit ? 0.75 : 0.6;
    const ovz = c.vz, odz = d.vz;
    c.vx = vx * keep; c.vz = vz * keep;
    // CA7: a tackle at the sideline with both men already heading out keeps the runner's own lateral speed: they tumble out together.
    if (Math.abs(c.z) > HALF_WIDTH - 1.5 && ovz * c.z > 0 && odz * c.z > 0) c.vz = ovz * 0.95;
    // Pile push: a runner stopped in a crowd gets surged by the bodies around him (his blockers and backs pushing
    // forward, defenders driving him back): strength in numbers moves the pile a yard or two.
    if (front > 0.2 && Math.hypot(vx, vz) < 5) {
      const cl = sim.toLocal(c.x, c.z);
      let push = 0, nO = 0, nD = 0;
      for (const o of sim.players) {
        if (o === c || o === d || o.state === 'down') continue;
        const dd = Math.hypot(o.x - c.x, o.z - c.z);
        if (dd > 2.2) continue;
        const ol = sim.toLocal(o.x, o.z);
        const behind = (ol.down - cl.down) * sim.teamDir(c.team) * sim.dir < 0.6; // teammates behind / beside him push
        const w = (0.6 + o.bulk * 0.6 + sim.R(o, 'strength') / 200) * (1 - dd / 2.6);
        // JA9: each extra body on a side adds less than the one before
        if (o.team === c.team && behind) push += w / (1 + 0.4 * nO++); else if (o.team !== c.team) push -= w * 0.9 / (1 + 0.4 * nD++);
      }
      // JB9: a back in short yardage (2 or less to go at the line) gets his pads low and leans for it
      if (c.team === sim.offIdx && (c.slot === 'HB' || c.slot === 'RB' || c.slot === 'FB') && sim.firstDownX != null && Math.abs(sim.firstDownX - sim.losX) <= 2 && Math.abs(c.x - sim.losX) < 2.5) push += 0.35;
      const surge = clamp(push * 0.55 - 0.15, -1.5, 1.6);
      if (Math.abs(surge) > 0.2) {
        const td = sim.teamDir(c.team);
        c.vx += td * surge * 1.2;
        sim.emit('pileSurge', { player: c.id, yards: surge });
      }
    }
    if (!o.trip) { d.vx = c.vx * 0.9 + (c.x - d.x) * 1.5; d.vz = c.vz * 0.9 + (c.z - d.z) * 1.5; } // ...and lands on him
    // A square big hit from a set base drives him back a yard or two (forward progress keeps the spot).
    if (bigHit && o.set && front > 0.4 && c.tstyle !== 'lift') {
      const dv = Math.hypot(d.vx, d.vz) || 1, k = clamp(1.4 + power * 1.6, 1.4, 3.4);
      c.vx = (d.vx / dv) * k; c.vz = (d.vz / dv) * k;
    }
    if (bigHit) sim.emit('bigHit', { player: c.id, tackler: d.id });
    // Fumble? More likely on big hits and strip attempts, less when protecting the ball.
    let pf = 0.010 + (sim.R(d, 'hitPower') - sim.R(c, 'carrying')) * 0.0005 + (bigHit ? 0.05 : 0) + (stick ? 0.1 + sim.R(d, 'hitPower') * 0.0008 : 0) + (o.strip ? 0.12 : 0) + (o.stripPf || 0);
    if (front < -0.2) pf += 0.01;
    if (front < -0.2 && c.task?.type === 'qb_pass') pf += 0.04; // MA5: a blind-side sack catches the ball out in the open
    if (c.tstyle === 'sandwich') pf += 0.02; // HB8: hit from both sides at once
    if (c.protect) pf *= 0.3;
    // Ball security: hit on the side he carries it = likelier to come out; on the other side, his body shields it.
    const right = -Math.sin(c.facing) * rx + Math.cos(c.facing) * rz; // > 0: the tackler is on his right
    if (Math.abs(right) > 0.3) pf *= Math.sign(right) === (c.ballArm || 1) ? 1.45 : 0.7;
    pf *= 1 + 0.8 * sim.sl(c.team, 'fumbles');
    if (sim.difficulty) pf *= c.team === sim.humanTeam ? (sim.difficulty.humanFumble ?? 1) : (sim.difficulty.cpuFumble ?? 1);
    const fumbled = sim.rng.next() < Math.max(0.002, pf);
    if (o.stripPf && fumbled) sim.emit('strip', { player: c.id, by: o.finisherId });
    // IB7 / IB8: a reach from behind grabs the mask more; a collar tackle is a horse collar now and then.
    if (sim.rng.next() < 0.006 * (front < -0.2 ? 1.8 : 1) * foulRate(sim)) addFoul(sim, 'facemask_def', d.team, d, { spotX: c.x });
    else if (c.tstyle === 'collar' && sim.rng.next() < 0.1 * foulRate(sim)) addFoul(sim, 'horse_collar', d.team, d, { spotX: c.x });
    // A second defender piling on late (unnecessary roughness), now and then near the sideline.
    else if (sim.rng.next() < (Math.abs(c.z) > 23 ? 0.012 : 0.004) * foulRate(sim)) {
      const late = sim.players.find((q) => q.team === d.team && q !== d && q.state === 'active' && Math.hypot(q.x - c.x, q.z - c.z) < 2.2);
      if (late) addFoul(sim, 'unr_def', late.team, late, { spotX: c.x });
    }
    sim.tackleCarrier(c, d, power);
    // A3 hip drag: he's swung round toward the tackler by the hips (facing turns ~90-120 deg over the fall) and goes down on
    // that side, a little forward. fallDir is in his own frame, so the ball spot follows the turn (carrierBallPos).
    if (c.tstyle === 'hipdrag' && c.state === 'tackled' && !c.slideSpot) {
      const s = Math.sign(-Math.sin(c.facing) * rx + Math.cos(c.facing) * rz) || 1; // the tackler's side (+ = facing turns toward him)
      c.swing = s * (1.6 + sim.rng.next() * 0.5) / Math.max(0.3, c.fallT);
      c.fallDir = { fwd: 0.35, side: s * 0.75 };
      sim.emit('hipDrag', { player: c.id, tackler: d.id });
    }
    // CA4 spin-down: half a turn toward the tackler's side, landing on that hip.
    else if (c.tstyle === 'spindown' && c.state === 'tackled' && !c.slideSpot) {
      const s = Math.sign(-Math.sin(c.facing) * rx + Math.cos(c.facing) * rz) || 1;
      c.swing = s * (2.6 + sim.rng.next() * 0.6) / Math.max(0.3, c.fallT);
      c.fallDir = { fwd: 0.2, side: -s * 0.6 };
    }
    // CA3 / CA2 / CA6: pulled down backward from behind, folded in the middle by two men, or lifted and driven back.
    // Forward progress still protects the spot where the ball got to.
    else if ((c.tstyle === 'collar' || c.tstyle === 'sandwich' || c.tstyle === 'lift') && c.state === 'tackled' && !c.slideSpot) {
      const td = sim.teamDir(c.team);
      c.fallDir = { fwd: c.tstyle === 'sandwich' ? 0 : -0.35, side: 0 };
      if (c.tstyle === 'lift') { c.vx = -td * 1.0; c.vz *= 0.3; c.lifted = 1; sim.emit('lift', { player: c.id, tackler: d.id }); }
      if (c.tstyle === 'sandwich') { c.vx *= 0.3; c.vz *= 0.3; }
    }
    // GA5: at the goal line a stronger man meeting him head-on stands him up and twists him back, so he can't fall over the plane.
    else if (front > 0.3 && c.state === 'tackled' && !c.slideSpot && (GOAL_X - c.x * sim.teamDir(c.team)) > 0 && (GOAL_X - c.x * sim.teamDir(c.team)) < 2
      && sim.R(d, 'strength') + d.bulk * 15 - sim.R(c, 'strength') - c.bulk * 15 > 0 && sim.rng.next() < 0.6) {
      c.fallDir = { fwd: -0.3, side: c.fallDir?.side ?? 0 }; c.reachOut = false;
      c.vx = -sim.teamDir(c.team) * 0.6; c.vz *= 0.3;
      sim.emit('goalStop', { player: c.id, tackler: d.id });
    }
    // DB3: a wrap he churned all the way through (nobody came to finish it) gets the same second effort.
    // A7: a runner going downhill who is stronger than the man in front of him falls forward through the tackle for a little
    // extra (lean, pads over the ball): a soft head-on / angled tackle, not a big hit. The spot follows the fall.
    else if (!bigHit && !o.trip && c.tstyle !== 'shoulder' && c.tstyle !== 'sandwich' /* JA4: hit from both sides, he goes straight down */ && front > 0.3 && !gangOf(sim, c, 1.6, 2) /* OA3: three men on him stop him dead */ && (runIn > 3 || o.secondEffort) && c.state === 'tackled' && !c.slideSpot && c.task?.type !== 'qb_pass') {
      const edge = sim.R(c, 'strength') * 0.5 + sim.R(c, 'breakTackle') * 0.5 + c.bulk * 12 - (sim.R(d, 'strength') * 0.5 + sim.R(d, 'tackling') * 0.5 + d.bulk * 12);
      // IC6: on 3rd / 4th down just short of the sticks he lunges for it.
      const short = c.team === sim.offIdx && sim.down >= 3 && sim.firstDownX != null && (sim.firstDownX - c.x) * sim.dir > 0 && (sim.firstDownX - c.x) * sim.dir < 1.5;
      if (sim.rng.next() < clamp(0.45 + edge * 0.012 + (short ? 0.15 : 0), 0.12, 0.85)) {
        const td = sim.teamDir(c.team), side = c.fallDir?.side ?? 0;
        c.fallDir = { fwd: 0.9, side: clamp(side, -0.35, 0.35) };
        c.vx = c.vx * 0.5 + td * (1.2 + runIn * 0.12);
        sim.emit('fallForward', { player: c.id, tackler: d.id });
      }
    }
    // KA8: cut low, a big runner's weight carries him forward over the tackler.
    else if (c.tstyle === 'low' && c.bulk > 0.5 && front > 0.3 && c.state === 'tackled' && !c.slideSpot) {
      c.fallDir = { fwd: 0.8, side: c.fallDir?.side ?? 0 };
      c.vx = c.vx * 0.6 + sim.teamDir(c.team) * c.bulk * 1.2;
    }
    // Injuries (off unless the session sets an injury rate).
    const rate = sim.cfg.injuryRate || 0;
    if (rate > 0) {
      if (!c.injured && sim.rng.next() < injuryChance(c, power, bigHit, rate)) injure(sim, c);
      else if (bigHit && !d.injured && sim.rng.next() < injuryChance(d, 0.3, false, rate) * 0.3) injure(sim, d);
    }
    if (fumbled) sim.fumble(c, d, bigHit ? 1 : power);
    else pileOn(sim, c, d);
}

/** Can this tackle become a wrap-up and drive? */
function canWrap(sim, d, c, o, air) {
  if (o.bigHit || o.stick || air || moveActive(d, 'tackle_dive') || c.task?.sneak || c.slideSpot || c.smother) return false;
  if (c.task?.type === 'qb_pass' || c.kneeling || (sim.kick && !sim.kick.launched)) return false;
  if (cSpeedHit(c, d) > (o.front < -0.2 ? 8 : 13)) return false; // a hard hit puts him down at once
  // Right at the goal line it's a scrum, not a drive (the rules settle it on contact).
  const toGoal = (GOAL_X - c.x * sim.teamDir(c.team));
  return toGoal > 1.5 && Math.abs(c.z) < HALF_WIDTH - 1.2;
}

function startWrap(sim, d, c, o, drive) {
  const sp = Math.hypot(c.vx, c.vz), td = sim.teamDir(c.team);
  // Drive direction: his momentum, leaning toward the goal he attacks.
  let dx = (sp > 0.5 ? c.vx / sp : td) + td * 0.8, dz = sp > 0.5 ? c.vz / sp : 0;
  const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  const fx = Math.cos(c.facing), fz = Math.sin(c.facing);
  // Where the tackler hangs on, in the runner's frame (front / side), about half a yard off his hips.
  let ox = d.x - c.x, oz = d.z - c.z; const ol = Math.hypot(ox, oz) || 1; ox = (ox / ol) * 0.55; oz = (oz / ol) * 0.55;
  c.wrap = { by: d.id, t: 0, dur: 0.35 + sim.rng.next() * 0.35 + clamp(drive * 0.008, 0, 0.3), dx, dz,
    // Grip (0..1): squared up with a sure tackler = both arms locked; from the side / behind, or arriving fast, he has one arm on him.
    grip: clamp(0.45 + (sim.R(d, 'tackling') - 70) * 0.012 + o.front * 0.3 - (cSpeedHit(c, d) > 7 ? 0.12 : 0), 0.1, 1),
    speed: clamp(1.3 + drive * 0.05, 0.5, 2.8), side: ox * fz * -1 + oz * fx, off: { f: ox * fx + oz * fz, s: -ox * fz + oz * fx }, o };
  c.move = null;
  d.state = 'down'; d.downT = 9; d.wrapOn = c.id; d.anim = 'wrap'; d.animT = 0; d.move = null;
  d.tackleCd = 9;
  // CC3 rally: everyone within 5 yd comes at once (no zone / man reading).
  for (const o of sim.players) {
    if (o.team !== d.team || o === d || o.state !== 'active' || o.engagement || o.task?.type === 'pursue') continue;
    if (Math.hypot(o.x - c.x, o.z - c.z) < 5 && !sim.isHumanControlled(o)) o.task = { type: 'pursue', at: sim.t };
  }
  sim.emit('wrap', { player: c.id, tackler: d.id });
}

/** Per tick while a runner is wrapped: drive, keep the tackler on him, finish on a second hit or when the drive is spent. */
export function updateWrap(sim, dt) {
  const c = sim.carrier();
  if (c?.wrap?.grips) return updateHold(sim, c, dt);
  for (const p of sim.players) {
    if (p.wrapOn != null && (!c || c.id !== p.wrapOn || !c.wrap)) releaseWrapper(p);
    if (p.wrap && p !== c) p.wrap = null; // a lateral out of the wrap
  }
  if (!c || !c.wrap) return false;
  const w = c.wrap, d = sim.players[w.by];
  w.t += dt;
  // Glue the tackler to him (his frame offset turned with him), dragged along.
  const fx = Math.cos(c.facing), fz = Math.sin(c.facing);
  { const L = Math.hypot(w.off.f, w.off.s), k = L > 0.55 ? Math.max(0.55 / L, 1 - dt * 6) : 1; w.off.f *= k; w.off.s *= k; } // EK3: he closes to body contact
  // carried along with him, easing onto the glued spot: a hard snap swung him half a yard in one tick when the runner turned
  { const gx = c.x + fx * w.off.f - fz * w.off.s, gz = c.z + fz * w.off.f + fx * w.off.s, k = Math.min(1, dt * (w.t < 0.2 ? 7 : 20)); // softer in the first beat: he lunges in, no snap
    d.x += c.vx * dt; d.z += c.vz * dt; d.x += (gx - d.x) * k; d.z += (gz - d.z) * k; }
  d.vx = c.vx; d.vz = c.vz; d.facing = Math.atan2(c.z - d.z, c.x - d.x);
  if (sim.state !== 'live' || c.state !== 'active') { c.wrap = null; releaseWrapper(d); return true; }
  // CB2: a spin early in the wrap (CPU runners try one now and then) may shake the tackler off.
  // A weak (one-arm) grip invites a cut away from it instead (a juke pulls loose a man who only has a hand on him).
  if (w.tries == null) w.tries = !sim.isHumanControlled(c) && sim.rng.chance(w.grip < 0.45 ? 0.4 : 0.25); // one roll per wrap
  if (w.tries && !w.spunT && w.t < 0.15) startMove(sim, c, w.grip < 0.45 ? 'juke' : 'spin', w.side > 0 ? -1 : 1);
  if ((c.move?.type === 'spin' || c.move?.type === 'juke') && !w.spunT) {
    w.spunT = 1;
    const pull = c.move.type === 'juke' ? (1 - w.grip) * 0.45 - 0.05 : 0.2 + (0.5 - w.grip) * 0.2;
    if (w.t < 0.5 && sim.rng.next() < clamp(pull + (sim.R(c, 'agility') - sim.R(d, 'tackling')) * 0.004, 0.04, 0.4)) {
      c.wrap = null; releaseWrapper(d);
      d.state = 'down'; d.downT = 0.9; d.anim = 'down'; d.animT = 0; d.tackleCd = 1.5;
      c.speedCap = 0.85; c.recoverAt = sim.t + 0.4;
      sim.emit('brokenTackle', { player: c.id, tackler: d.id, move: c.move?.type || 'spin', slip: w.grip < 0.45 });
      return true;
    }
    c.move = null; c.moveCd = sim.t + 0.5; // the spin is stuffed
  }
  // A free teammate arriving behind him puts a shoulder in his back: the pile goes further and lasts a beat longer (once).
  if (!w.pushBy) for (const o of sim.players) {
    if (o.team !== c.team || o === c || o.state !== 'active' || o.engagement) continue;
    const ox = o.x - c.x, oz = o.z - c.z, od = Math.hypot(ox, oz);
    if (od > 1.4 || (ox * w.dx + oz * w.dz) / (od || 1) > -0.2) continue;
    w.pushBy = o.id; w.speed = Math.min(3.4, w.speed + 0.9); w.dur += 0.25;
    o.anim = 'shove'; o.animT = 0; o.vx = c.vx; o.vz = c.vz;
    sim.emit('wrapPush', { player: c.id, by: o.id }); break;
  }
  // A second defender gets there: down he goes.
  let finisher = null;
  for (const o of sim.players) {
    if (o === d || o.team === c.team || o.state !== 'active' || o.engagement || o.tackleCd > 0) continue;
    if (Math.hypot(o.x - c.x, o.z - c.z) < 1.15) { finisher = o; break; }
  }
  if (finisher || w.t >= w.dur) {
    c.wrap = null;
    releaseWrapper(d);
    d.state = 'down'; d.downT = 1.2; d.anim = 'tackle'; d.animT = 0.25;
    if (finisher) { const le = sim.tackleLog?.findLast?.((q) => q.carrier === c.id && q.yac == null); if (le) le.fin = finisher.id; finisher.tstyle = 'gang'; finisher.anim = 'tackle'; finisher.animT = 0; finisher.state = 'down'; finisher.downT = 1.2; finisher.tackleCd = 1;
      finisher.vx = (c.x - finisher.x) * 2 + c.vx * 0.5; finisher.vz = (c.z - finisher.z) * 2 + c.vz * 0.5;
      // A5: the second man hits the pile running: his shove moves the pair half a yard to a yard his way.
      const ux = c.x - finisher.x, uz = c.z - finisher.z, ul = Math.hypot(ux, uz) || 1;
      const shove = clamp(1.2 + Math.hypot(finisher.vx, finisher.vz) * 0.25, 1.2, 3.2);
      c.vx += (ux / ul) * shove; c.vz += (uz / ul) * shove;
      sim.emit('gangPush', { player: c.id, by: finisher.id }); }
    // He falls the way he was driving (forward progress): a fresh read of the angle for the fall.
    // CC4: the second man goes for the ball (power-based strip roll, added to the fumble roll).
    completeTackle(sim, d, c, { ...w.o, secondEffort: !finisher, front: 0.6, power: Math.max(w.o.power, finisher ? 0.5 : 0.25), finisherId: finisher?.id, stripPf: finisher ? 0.03 + clamp((sim.R(finisher, 'hitPower') - 60) * 0.0008, 0, 0.03) : 0 });
    if (finisher) sim.stats.assist = finisher.id; // GA7: the man who finished the wrap gets an assist
  }
  return true;
}

/**
 * A2 shoestring trip: the diving tackler (from behind / the side) clips his feet and lies where he landed; the runner's next
 * steps go out from under him: 0.3-0.55 s of stumbling on along his line, slowing, then he falls forward (completeTackle).
 * A defender who gets there first finishes it.
 */
function startTrip(sim, d, c, o) {
  const sp = Math.hypot(c.vx, c.vz) || 1;
  c.trip = { by: d.id, t: 0, dur: 0.18 + sim.rng.next() * 0.14, dx: c.vx / sp, dz: c.vz / sp, speed: Math.min(sp, 7) * 0.35, o };
  c.move = null; c.anim = 'trip'; c.animT = 0;
  d.state = 'down'; d.downT = 1.3; d.move = null; d.anim = 'down'; d.animT = 0; d.tackleCd = 2;
  d.vx *= 0.25; d.vz *= 0.25; // he lands on his belly behind him
  sim.emit('trip', { player: c.id, tackler: d.id });
}

/** Per tick while a runner is tripping. True while a trip is running (the normal tackle loop waits). */
export function updateTrip(sim, dt) {
  const c = sim.carrier();
  for (const p of sim.players) if (p.trip && p !== c) p.trip = null;
  if (!c || !c.trip) return false;
  const tr = c.trip, d = sim.players[tr.by];
  if (sim.state !== 'live' || c.state !== 'active') { c.trip = null; return true; }
  tr.t += dt;
  c.anim = 'trip';
  // EK3: the diver hangs on to the ankles: he slides along behind the runner (lying, hands at his feet) instead of being left a yard back.
  if (d) { // at most the runner's pace plus 3 yd/s (a gain-based ease slid him 0.3 yd a tick from a yard back)
    const hx = c.x - tr.dx * 1.15, hz = c.z - tr.dz * 1.15, L = Math.hypot(hx - d.x, hz - d.z), st = L > 1e-6 ? Math.min(L, (Math.hypot(c.vx, c.vz) + 3) * dt) / L : 0;
    d.x += (hx - d.x) * st; d.z += (hz - d.z) * st;
  }
  let finisher = null;
  for (const o of sim.players) {
    if (o === d || o.team === c.team || o.state !== 'active' || o.engagement || o.tackleCd > 0) continue;
    if (Math.hypot(o.x - c.x, o.z - c.z) < 1.15) { finisher = o; break; }
  }
  if (finisher || tr.t >= tr.dur) {
    c.trip = null;
    // LA9: an agile runner puts a hand down and stays up now and then (no one there to finish it)
    if (!finisher && sim.rng.next() < clamp((sim.R(c, 'agility') - 75) * 0.006, 0, 0.12)) {
      c.anim = 'stagger'; c.animT = 0; c.stag = 1; c.speedCap = Math.min(c.speedCap, 0.55); c.recoverAt = sim.t + 0.5;
      sim.emit('tripSave', { player: c.id, tackler: d?.id }); return true;
    }
    if (finisher) { const le = sim.tackleLog?.findLast?.((q) => q.carrier === c.id && q.yac == null); if (le) le.fin = finisher.id; finisher.tstyle = 'gang'; finisher.anim = 'tackle'; finisher.animT = 0; finisher.state = 'down'; finisher.downT = 1.2; finisher.tackleCd = 1;
      finisher.vx = (c.x - finisher.x) * 2 + c.vx * 0.5; finisher.vz = (c.z - finisher.z) * 2 + c.vz * 0.5; }
    completeTackle(sim, d, c, { ...tr.o, front: -0.6, power: Math.max(0.2, tr.o.power * 0.6), trip: true });
  }
  return true;
}

function releaseWrapper(p) { p.wrapOn = null; if (p.downT > 2) p.downT = 1.2; if (p.tackleCd > 2) p.tackleCd = 1; }

/**
 * Gang tackle: defenders arriving at the pile dive on (visual: the play is over unless the ball came out). A14: at the goal
 * line or on short yardage (inside 2.5 of the goal or the line to gain, near the line of scrimmage) it's a pile: more of
 * the defense and the runner's own linemen / backs pushing behind him land on it too.
 */
function pileOn(sim, c, d) {
  const td = sim.teamDir(c.team);
  const toGoal = GOAL_X - c.x * td, toLine = sim.firstDownX != null && c.team === sim.offIdx ? (sim.firstDownX - c.x) * td : 99;
  const scrum = (toGoal < 2.5 || Math.abs(toLine) < 2) && Math.abs(sim.toLocal(c.x, c.z).down) < 3 && !sim.kick;
  let mates = 0;
  for (const o of sim.players) {
    if (o === d || o.state !== 'active' || o.engagement) continue;
    const dist = Math.hypot(o.x - c.x, o.z - c.z);
    if (o.team === c.team) {
      // His own men pile in only behind / beside him in a scrum.
      const behind = ((o.x - c.x) * td) < 0.6;
      if (!scrum || o === c || !behind || dist > 2.2 || sim.rng.next() > 0.55) continue;
      mates++;
    } else if (dist > (scrum ? 2.8 : 2.4) || sim.rng.next() > (scrum ? 0.85 : 0.6)) continue;
    o.anim = 'tackle'; o.animT = 0; o.tstyle = o.id % 2 ? 'low' : 'gang';
    o.state = 'down'; o.downT = 1.2;
    o.vx = (c.x - o.x) * 2 + c.vx * 0.5; o.vz = (c.z - o.z) * 2 + c.vz * 0.5;
  }
  if (mates) sim.emit('scrum', { player: c.id, mates });
}

/** Hurt a player: he finishes this play, then the session keeps him out (see game/session.js). */
function injure(sim, p) {
  const inj = rollInjury(sim.rng);
  p.injured = inj;
  // `inj.name` is the injury's name; the entry's `name` is the player's (the injury goes in `type`).
  sim.injuries.push({ ...inj, id: p.id, rid: p.rid, team: p.team, name: p.name, pos: p.pos, number: p.number, type: inj.name });
  sim.emit('injury', { ...inj, player: p.id });
}

/** Closing speed between tackler and runner (yd/s). */
function cSpeedHit(c, d) { return Math.hypot(c.vx - d.vx, c.vz - d.vz); }
