import { GOAL_X, HALF_WIDTH, END_X } from '../core/constants.js';
import { lateral, lateralTarget } from './tricks.js';
import { startThrow, flightTime, maxThrowDist, predictPos, TURN, WINDUP } from './passing.js';
import { startMove } from './tackling.js';
import { seek } from './movement.js';
import { passRushMove, RUSH_MOVES, userBlockMove, blowUpBlocker } from './blocking.js';
import { dynamicKickoff } from './kicking.js';

const BULLET_HOLD = 0.17; // seconds held before a press becomes a bullet pass
const RECEIVER_BUTTONS = ['A', 'B', 'X', 'Y', 'RB'];
const PICK_WINDOW = 0.5; // s before the ball arrives in which the phone's PICK counts
const THROWN_PAST = 8; // yards from the landing spot past which a steered defender is out of the play
const PAST_ME = 4; // yd a runner is beyond your blocked man before he is handed off for a free one
// A held stick was steering the other man: it waits until it is let go or swung. True = drop it for this tick.
function lockStick(sim, p, x, z, mag) {
  if (mag <= 0.2) return false;
  const l = Math.hypot(x, z); sim._stickLock = { id: p.id, on: true, x: x / l, z: z / l };
  return true;
}
const SPEED_COST = 0.05; // going around beats most blockers' hands: it pays a little for that
const FRESH_LEAD = 0.35; // s: a stick pushed this long before the throw was walking him round the pocket, not aiming
const DOUBLE_TAP = 0.2; // a second tap of the same receiver button this soon = pump fake

/**
 * Apply the human controller to the player they control. AI has already set a desired
 * velocity; stick input overrides it ("assisted" control when the stick is neutral).
 * Input: { lx, ly, rx, ry, lt, rt, down:{}, pressed:{}, released:{}, held:{}, flick:{}, aim:{x,z}|null }
 */
export function applyHuman(sim, inp, dt = 1 / 60) {
  let p = sim.players[sim.controlledId];
  if (!p || p.task?.sneak) return; // a sneak is the push: no steering, no moves
  const cam = sim.camDir;
  // Stick to world: up = away from camera (along +camDir x), right = screen right (+z * camDir).
  let sx = -inp.ly * cam, sz = inp.lx * cam;
  let mag = Math.min(1, Math.hypot(inp.lx, inp.ly));
  // The man you threw to runs to the ball by himself: the stick does nothing until he has it, or until A (possession) or X (run after catch)
  // is pressed with the ball in the air. A stick already held at that press doesn't count until it is let go or swings 60+ degrees.
  const lk = sim._stickLock, bs = sim.ball.state;
  if (lk && lk.id === p.id) {
    const l = Math.hypot(sx, sz) || 1;
    if (!lk.on && bs === 'air' && !inp.down.SIMPLE && (inp.pressed.A || inp.pressed.X)) { lk.on = true; lk.x = sx / l; lk.z = sz / l; }
    const coming = bs === 'air' || (bs === 'held' && sim.ball.carrier !== p.id); // (the windup counts)
    if (!coming || (lk.on && (mag < 0.25 || (sx * lk.x + sz * lk.z) / l < 0.5))) sim._stickLock = null;
    else { sx = sz = mag = 0; inp = { ...inp, lx: 0, ly: 0 }; }
  }
  const sprint = inp.rt > 0.5;
  const onOffense = p.team === sim.possTeam;

  if (!onOffense) {
    // Touch (main.js sends the tapped spot with A): a teammate = become him; the runner = dive at him; anywhere else = nothing.
    if (inp.aim && inp.pressed.A && sim.state === 'live') {
      const mate = sim.lockId < 0 ? manAt(sim, p.team, inp.aim) : null, c = sim.carrier();
      let A = true, X = inp.pressed.X;
      if (mate && mate !== p && mate.state !== 'down') { sim.controlledId = mate.id; p = mate; sim.emit('switch', { player: p.id }); A = false; }
      else if (sim.ball.state !== 'air' && !p.engagement && c && c.team !== p.team && !(c.task?.type === 'qb_pass' && !sim.passThrown)) {
        A = false; // a runner: only a tap on him does something
        if (Math.hypot(c.x - inp.aim.x, c.z - inp.aim.z) < 1.5) { if (Math.hypot(c.x - p.x, c.z - p.z) < 3) X = true; else A = true; } // far off: break down instead of diving at air
      }
      inp = { ...inp, pressed: { ...inp.pressed, A, X } };
    }
    // Auto switch (phone; the owner, Dec 26): a throw, a catch or a handoff gives you the man best placed, never while you are steering
    // one, mid-move or on top of the ball. Until you touch the stick he keeps doing his job (sim._auto), so a switch never freezes anyone.
    // Not on a kick to you until somebody has fielded it: the punter holding the snap took a phone player off his returner.
    const kickComing = sim.isKick && p.team === sim.defIdx && sim.possTeam === sim.offIdx;
    if (inp.down.AUTO && sim.state === 'live' && sim.lockId < 0 && !kickComing) {
      const b = sim.ball, key = b.state === 'held' ? b.carrier : b.state;
      // At the snap you stay the man you were (testers, Dec 27: it jumped to a lineman); he does his job unless you chose him yourself.
      if (sim._ballKey === undefined) { sim._ballKey = 'snap'; if (p.id === sim.defaultDefender()) sim._auto = p.id; }
      if (b.state === 'held') sim._had = true; // the snap itself flies loose for a moment before anyone has it
      if (sim._had && sim.players[key]?.slot !== 'QB' && sim._ballKey !== key) {
        sim._ballKey = key;
        const at = b.state === 'air' && b.target ? b.target : sim.carrier() || b, gap = Math.hypot(at.x - p.x, at.z - p.z);
        // A thumb on the stick keeps its man, unless a throw lands so far off that he can do nothing about it.
        const out = b.state === 'air' && gap > THROWN_PAST;
        if ((mag <= 0.2 || out) && !p.move && !(p.chaseT > sim.t) && gap > 3) {
          const best = byBall(sim, p.team)[0]?.q;
          if (best && best !== p) {
            sim.controlledId = best.id; p = best; sim._auto = p.id; sim.emit('switch', { player: p.id });
            if (lockStick(sim, p, sx, sz, mag)) sx = sz = mag = 0;
          }
        }
      }
    }
    // Held in a block while the runner is already past you, there is nothing left to do: you get the free man nearest him.
    if (inp.down.AUTO && sim.state === 'live' && sim.lockId < 0 && !kickComing && p.engagement?.d === p) {
      const c = sim.carrier();
      if (c && c.team !== p.team && c.slot !== 'QB' && (c.x - p.x) * sim.dir > PAST_ME) {
        const free = byBall(sim, p.team).find(({ q }) => !q.engagement && q.state === 'active')?.q;
        if (free) { sim.controlledId = free.id; p = free; sim._auto = p.id; sim.emit('switch', { player: p.id }); if (lockStick(sim, p, sx, sz, mag)) sx = sz = mag = 0; }
      }
    }
    if (inp.pressed.B && sim.lockId < 0) {
      // Switch to the defender nearest the ball (or the next nearest if that's me).
      // Pressed again within 1.5 s it goes on to the next man out, not back to the one just left.
      const old = sim._cyc, seen = old && old.state === sim.state && sim.t - old.t < 1.5 ? old.seen : new Set();
      seen.add(p.id);
      const cands = byBall(sim, p.team).map((c) => c.q);
      let next = cands.find((q) => !seen.has(q.id));
      if (!next) { seen.clear(); next = cands.find((q) => q !== p); }
      sim._cyc = { t: sim.t, state: sim.state, seen };
      if (next) { sim.controlledId = next.id; p = next; sim.emit('switch', { player: p.id }); if (inp.down.AUTO) sim._auto = p.id; }
    }
    // Switch stick: before the throw a man in coverage flicks the right stick at a teammate in coverage and becomes him. (With the ball out, or
    // right on the passer, the same flick is the hit stick.)
    const to = sim.lockId < 0 ? switchStick(sim, p, inp.flick, cam) : null;
    if (to) { sim.controlledId = to.id; p = to; sim.emit('switch', { player: p.id }); inp = { ...inp, flick: {} }; }
    // GO (the phone's one button: go get the ball). Blocked, it is the rush move (handleDefense). Otherwise it takes the man best placed
    // and sends him: after the ball in the air, or at the man who has it (close enough, he dives). One press is never wasted.
    if (inp.pressed.GO && sim.state === 'live' && p.engagement?.d !== p && !kickComing) { // (HIT while the punt is on its way is not a switch)
      const b = sim.ball, c = sim.carrier(), at = b.state === 'air' && b.target ? b.target : c || b;
      // One send at a time: hammering it hopped from blocker to blocker, a fresh rush move each (three sacks in the time of one).
      const key = b.state === 'held' ? b.carrier : b.state, sent = sim._goKey === key && sim._goT > sim.t;
      if (!sent) { sim._goKey = key; sim._goT = sim.t + 1.5; }
      const best = !sent && sim.lockId < 0 && (p.state !== 'active' || p.engagement || Math.hypot(at.x - p.x, at.z - p.z) > 4) && byBall(sim, p.team)[0]?.q;
      if (best && best !== p) { sim.controlledId = best.id; p = best; sim.emit('switch', { player: p.id }); }
      p.chaseT = sim.t + (b.state === 'air' ? 3 : 1.5);
      sim._auto = null;
    }
    if (mag > 0.2) sim._auto = null;
    if (sim._swId !== p.id) { if (sim._swId !== undefined) sim._swT = sim.t; sim._swId = p.id; }
    // LB: defensive assist (the AI plays him while it's held). Without it he does nothing by himself (the owner, Dec 23): no stick, he stops.
    if (inp.down.LB && !(sim.ball.state === 'held' && sim.ball.carrier === p.id)) { sx = sz = mag = 0; }
    // Sent by GO and no stick: it runs him, for that long and no longer.
    else if (mag <= 0.2 && p.chaseT > sim.t && p.state === 'active' && !p.engagement) { // (blocked, it must not count as a thumb on the stick: that sheds blocks)
      const b = sim.ball, c = sim.carrier(), at = b.state === 'air' && b.target ? b.target : c && c.team !== p.team ? c : b.state === 'loose' ? b : null;
      const d = at ? Math.hypot(at.x - p.x, at.z - p.z) : 0;
      if (d > 0.4) { sx = (at.x - p.x) / d; sz = (at.z - p.z) / d; mag = 1; } else { p.desired.x = 0; p.desired.z = 0; }
    }
    else if (mag <= 0.2 && sim._auto !== p.id && p.state === 'active' && !p.move && !(sim.t - (sim._swT ?? -9) < SWITCH_CARRY)) { p.desired.x = 0; p.desired.z = 0; }
  } else if (inp.pressed.B && sim.lockId < 0 && sim.state === 'live' && !(sim.ball.state === 'held' && sim.ball.carrier === p.id)) {
    // Offense B (not the ball carrier): switch to the man with the ball, or the one the pass is going to / nearest the ball.
    const b = sim.ball, held = b.state === 'held' ? sim.players[b.carrier] : null;
    let next = held && held.team === p.team ? held : b.state === 'air' && b.intended != null ? sim.players[b.intended] : null;
    if (!next || next === p) {
      const at = b.state === 'air' && b.target ? b.target : b;
      next = sim.players.filter((q) => q.team === p.team && q !== p && q.state === 'active' && q.slot !== 'QB').sort((a, c) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(c.x - at.x, c.z - at.z))[0];
    }
    if (next && next !== p && next.team === p.team && !(b.state === 'held' && b.carrier === next.id && next.slot === 'QB' && !sim.passThrown)) { sim.controlledId = next.id; p = next; sim.emit('switch', { player: p.id }); }
  }
  p.userActive = mag > 0.2;
  // Career: a throw in the air takes the stick away from your own man too (the owner, Dec 24), or a held stick runs him off the ball.
  if (sim.lockId === p.id && p.team === sim.offIdx && sim.passThrown && sim.ball.state === 'air') { sx = sz = mag = 0; p.userActive = false; }
  // Career back: until the ball is in his arms he runs to it himself; a stick held at the snap walked him past the handoff.
  if (sim.lockId === p.id && !sim.handedOff && sim.ball.carrier !== p.id && p.slot !== 'QB' && sim.offPlay.type === 'run' && sim.offPlay.run?.carrier === p.slot) { sx = sz = mag = 0; p.userActive = false; }
  // Career receiver: before the throw he goes only where your stick says; once it's up the stick no longer moves him (the owner, Dec 24).
  if (sim.manual === p.id && p.task?.type === 'route') {
    if (sim.passThrown) { sx = sz = mag = 0; p.userActive = false; }
    else p.userActive = true;
  }
  if (p.state !== 'active') return;
  // Handoffs are automatic (no QB keepers on straight runs): the QB is locked until the mesh.
  if (p.task?.type === 'qb_handoff') {
    // Read option: hold LT through the mesh to keep it yourself.
    if (inp.lt > 0.5 && (sim.offPlay.run?.style === 'read' || sim.offPlay.rpo)) p.task.forceKeep = true; // RPO: LT pulls it to throw
    const rpoBtn = sim.offPlay.rpo && RECEIVER_BUTTONS.find((k) => inp.pressed[k] && sim.icons[k] !== undefined);
    if (inp.pressed.ML && inp.aim && sim.offPlay.rpo) { p.task.forceKeep = true; p.task.rpoBtn = 'ML'; } // or a click: thrown to the spot under the mouse
    if (rpoBtn) { p.task.forceKeep = true; p.task.rpoBtn = rpoBtn; } // RPO: a receiver's button pulls it and throws to him
    p.userActive = false;
    return;
  }
  // Kickers follow the meter; the left stick aims (handled in kicking.js).
  if (p.task?.type === 'kicker' || p.task?.type === 'kneel' || p.task?.type === 'spike') { p.userActive = false; return; }
  // Rushing a field goal or punt: A jumps with the hands up, X lays out (both reach higher for the block).
  if (sim.kick && sim.kick.type !== 'kickoff' && p.team !== sim.offIdx && !p.engagement && (inp.pressed.A || inp.pressed.X) && (!sim.kick.launched || sim.ball.t < 0.4)) {
    p.blockJump = sim.t; p.blockDive = !!inp.pressed.X; p.anim = 'swat'; p.animT = 0;
    // X: lay out across the front of the kick (a lunge at the spot ~2.5 yds in front of the holder).
    if (inp.pressed.X) {
      const h = sim.players[sim.kick.kickerId];
      const hl = h ? sim.toLocal(h.x, h.z) : { down: -7, lat: 0 };
      const spot = sim.toWorld(hl.down + 2.4, 0);
      p.facing = Math.atan2(spot.z - p.z, spot.x - p.x);
      startMove(sim, p, 'tackle_dive');
    }
  }
  // Returner while the kick is in the air: Y = fair catch (punts), X = kneel it in the end zone.
  if (sim.kick && p.task?.type === 'returner' && sim.ball.state === 'kick') {
    if (inp.pressed.Y && sim.kick.type === 'punt' && !p.fairCatch) { p.fairCatch = true; sim.emit('fairCatchSignal', { player: p.id }); }
    if (inp.pressed.X) p.kneel = true;
    if (inp.pressed.A && sim.kick.type === 'punt' && !p.fairCatch) p.upfield = { x0: null }; // TB2: A at the catch = take it straight up
  }

  // Dynamic kickoff: until the ball hits the ground or a player, nobody but the kicker and the returners moves (the
  // stick does nothing for a coverage man or a setup-zone blocker). The kicker follows the AI (kicking.js: not past midfield).
  const kb = sim.ball;
  if (sim.kick?.type === 'kickoff' && dynamicKickoff(sim) && (kb.state === 'tee' || (kb.state === 'kick' && !kb.bounces))) {
    const t = p.task?.type;
    if (t === 'cover' || t === 'cover_wait' || t === 'kr_block') { p.userActive = false; p.desired.x = 0; p.desired.z = 0; return; }
  }

  // CH9: ~4 s of unbroken sprint costs ~6% top speed until he lets go for 1.5 s (per play, per controlled man).
  const sp = sim._spr?.id === p.id ? sim._spr : (sim._spr = { id: p.id, run: 0, rest: 0, tired: false, total: 0 });
  if (sprint && mag > 0.2) { sp.run += dt; sp.total += dt; sp.rest = 0; if (sp.run > 4) sp.tired = true; }
  else { sp.run = 0; sp.rest += dt; if (sp.rest >= 1.5) sp.tired = false; }
  // PH1: a human blocker driving the stick into his man leans on him (blocking.js: a better contest, a slower shed).
  const eg = p.engagement;
  p.userPush = eg && eg.b === p && p.userActive && mag > 0.3 ? Math.max(0, ((eg.d.x - p.x) * sx + (eg.d.z - p.z) * sz) / ((Math.hypot(eg.d.x - p.x, eg.d.z - p.z) || 1) * mag)) : 0;

  // Pocket movement: a QB with the ball, in the pocket and not sprinting, steps up / slides / climbs at a controlled
  // pace, shoulders square to the field, ready to throw (passing.js: little accuracy cost). RT breaks the pocket.
  const inPocket = p.task?.type === 'qb_pass' && !sim.passThrown && !sim.qbCrossed && sim.ball.carrier === p.id && sim.ball.state === 'held'
    && !sprint && Math.abs(sim.toLocal(p.x, p.z).lat) < 5.5 && sim.toLocal(p.x, p.z).down < -1;
  p.pocketStep = false;
  if (inPocket && p.userActive && !p.engagement && !p.move) {
    const pace = (2.9 + sim.R(p, 'awareness') * 0.009) * Math.max(0.35, mag);
    p.desired.x = (sx / (mag || 1)) * pace; p.desired.z = (sz / (mag || 1)) * pace;
    p.face = { x: p.x + sim.dir * 20, z: p.z };
    p.task.phase = 'user';
    p.pocketStep = true;
  } else if (p.userActive && !p.engagement && !(p.move && ['juke', 'dive', 'slide', 'tackle_dive', 'hitstick'].includes(p.move.type) && p.move.t < 0.3)) {
    const max = p.maxSpeed * p.speedCap * (sprint ? (sp.tired ? 0.94 : 1) : 0.86) * Math.max(0.35, mag);
    p.desired.x = (sx / (mag || 1)) * max * (mag > 0 ? 1 : 0);
    p.desired.z = (sz / (mag || 1)) * max * (mag > 0 ? 1 : 0);
    // A runner plants for a hard cut (30 degrees or more at a run): he used to bank round it like a car, 0.6 s for a square cut.
    const v = Math.hypot(p.vx, p.vz);
    if (sim.ball.carrier === p.id && v > 3 && p.desired.x * p.vx + p.desired.z * p.vz < 0.87 * v * Math.hypot(p.desired.x, p.desired.z)) p.cut = CUT_BITE;
    if (p.task?.type === 'qb_pass') p.task.phase = 'user';
  } else if (!p.userActive && sim.ball.carrier === p.id && sim.ball.state === 'held' && p.task?.type === 'carrier') {
    // Neutral stick on a ball carrier: AI keeps running (assisted).
  } else if (!p.userActive && p.task?.type === 'qb_pass' && p.task.phase === 'user') {
    p.desired.x = 0; p.desired.z = 0;
  }

  const b = sim.ball;
  const hasBall = b.state === 'held' && b.carrier === p.id;
  if (p.upfield && hasBall && !p.userActive && !p.move) { // TB2: straight up the field for ~6 yds, then the assist takes over
    const u = p.upfield; u.x0 ??= p.x; const td = sim.teamDir(p.team);
    if ((p.x - u.x0) * td > 6) p.upfield = null;
    else { p.desired.x = td * p.maxSpeed * p.speedCap; p.desired.z = 0; }
  } else if (p.upfield && (p.userActive || (b.state !== 'kick' && !hasBall))) p.upfield = null;
  // LT without the ball: strafe (face the ball / the runner while moving, a little slower).
  const strafe = inp.lt > 0.5 && !hasBall && !p.engagement && p.userActive && p.task?.type !== 'qb_pass' && !releaseWindow(sim, p);
  if (strafe) {
    const c = sim.carrier();
    const at = b.state === 'air' && b.target ? b.target : c && c.id !== p.id ? c : b;
    p.face = { x: at.x, z: at.z }; p.strafing = true;
    p.desired.x *= 0.8; p.desired.z *= 0.8;
  } else if (p.strafing) { p.strafing = false; p.face = null; }
  if (releaseWindow(sim, p)) releaseMove(sim, p, inp);
  if (inp.pressed.Y && canCallBall(sim, p)) { sim.ballCall = p.id; sim.emit('ballCall', { player: p.id }); }
  // Blocking: RT = effort (drive harder), RS up = aggressive impact block, RS down = cut block.
  if (onOffense && p.engagement?.b === p) {
    if (inp.rt > 0.5) p.userPush = Math.min(1.35, p.userPush * 1.35 + 0.2);
    if (inp.flick.up) userBlockMove(sim, p, 'impact');
    else if (inp.flick.down) userBlockMove(sim, p, 'cut');
  }
  if (canPass(sim, p)) {
    handlePassing(sim, p, inp);
    return;
  }
  if (hasBall) {
    handleCarrier(sim, p, inp, cam, dt);
    return;
  }
  if (onOffense) {
    // Phone and keyboard have no catch buttons: as the ball arrives the man picks by who is near him.
    if (inp.down.SIMPLE && b.state === 'air' && b.intended === p.id && !b.catchType && b.T - b.t < 0.5) {
      const near = Math.min(...sim.players.filter((q) => q.team !== p.team && q.state !== 'down').map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
      b.catchType = near < 1.5 ? 'aggressive' : near > 3 ? 'rac' : 'possession';
    }
    // Career CATCH (phone): no type to pick, but a tap in the last half second is the same small boost a catch button gets.
    if (inp.down.SIMPLE && inp.pressed.A && sim.lockId === p.id && b.state === 'air' && b.intended === p.id) { b.ctAt = b.t; b.tap = { good: b.T - b.t < 0.5 }; }
    // Ball in the air to my receiver: pick a catch type (A possession, X run after catch, Y aggressive, LB spectacular).
    if (b.state === 'air' && b.intended === p.id && !inp.down.SIMPLE) {
      const type = inp.pressed.Y ? 'aggressive' : inp.pressed.X ? 'rac' : inp.pressed.A ? 'possession' : inp.pressed.LB ? 'spectacular' : null;
      if (type) b.ctAt = b.t; // II2: when it was pressed (a press in the last half second is timed)
      if (type && b.catchType !== type) { b.catchType = type; sim.emit('catchType', { player: p.id, kind: type }); }
    }
    return;
  }
  handleDefense(sim, p, inp);
}

/**
 * The phone's one RUSH button has two moves, picked by the stick: pushed across the line to the QB he goes around the blocker (speed),
 * otherwise through him (power). `best`: this is the better of the two against this man.
 */
/** The man with the ball is a runner, not the passer: getting off a block means going at him. */
export const runnerOut = (sim, p) => { const c = sim.carrier(); return !!c && c.team !== p.team && c.slot !== 'QB'; };
export function phoneRush(sim, p, inp) {
  // On a run the pass rush choice is wrong: SPEED goes for the quarterback, away from the ball.
  if (runnerOut(sim, p)) return { kind: 'disengage', best: false, run: true };
  const qb = sim.bySlot(sim.offIdx, 'QB'), x = -inp.ly * sim.camDir, z = inp.lx * sim.camDir;
  const ux = qb.x - p.x, uz = qb.z - p.z, m = Math.hypot(x, z);
  const kind = m > 0.4 && Math.abs(x * uz - z * ux) > 0.75 * m * Math.hypot(ux, uz) ? 'swim' : 'disengage';
  const edge = (k) => RUSH_MOVES[k].atk(sim, p) - RUSH_MOVES[k].def(sim, p.engagement.b);
  const better = edge('swim') - SPEED_COST / 0.013 > edge('disengage') ? 'swim' : 'disengage'; // 0.013 = passRushMove's odds per point
  return { kind, best: better === kind };
}

/** Is this the moment for my defender's button? 'rush' (just after the blocker's hands), 'pick' (ball nearly here), 'hit' (in diving range), or null. */
export function defTap(sim, p) {
  if (sim.state !== 'live' || !p || p.team === sim.offIdx || p.team === sim.possTeam || p.state !== 'active') return null;
  const e = p.engagement, b = sim.ball, c = sim.carrier();
  if (e && e.d === p) return e.t >= 0.2 && e.t <= 0.7 && p.goRush !== e ? 'rush' : null;
  if (b.state === 'air') return b.target && b.T - b.t <= PICK_WINDOW && !b.pickT?.has(p.id) && Math.hypot(b.target.x - p.x, b.target.z - p.z) < 4 ? 'pick' : null;
  if (!c || c.team === p.team || (c.task?.type === 'qb_pass' && !sim.passThrown)) return null;
  const gap = Math.hypot(c.x - p.x, c.z - p.z);
  return gap >= 0.6 && gap <= 2 && Math.cos(p.facing) * (c.x - p.x) + Math.sin(p.facing) * (c.z - p.z) > 0 ? 'hit' : null;
}

/** My defenders, best placed for the ball first. CH6: where the play is going (a pass's landing spot, a runner 0.4 s ahead); blocked counts as farther. */
function byBall(sim, team) {
  const b = sim.ball, c = sim.carrier();
  const at = b.state === 'air' && b.target ? b.target : c ? { x: c.x + c.vx * 0.4, z: c.z + c.vz * 0.4 } : b;
  // GI4: a man the runner has already gone by (behind him, running away from him) counts as farther too.
  const cs = c ? Math.hypot(c.vx, c.vz) : 0;
  const beaten = (q) => c && c.team !== q.team && cs > 3 && ((q.x - c.x) * c.vx + (q.z - c.z) * c.vz) / cs < -1;
  return sim.players.filter((q) => q.team === team && q.state !== 'down')
    .map((q) => ({ q, d: Math.hypot(q.x - at.x, q.z - at.z) + (q.engagement ? 3 : 0) + (beaten(q) ? 3 : 0) + (q.state === 'stumble' ? 3 : 0) })).sort((a, c) => a.d - c.d);
}

/** The man of `team` standing at a tapped spot, or null. */
export function manAt(sim, team, spot) {
  return sim.players.find((q) => q.team === team && Math.hypot(q.x - spot.x, q.z - spot.z) < 0.5) || null;
}

const SWITCH_CARRY = 0.35; // s a man just switched to keeps doing his job before an idle stick stops him
const COVER = new Set(['man', 'zone', 'spy', 'bracket']);
const DIRS = { up: [1, 0], upRight: [1, 1], right: [0, 1], downRight: [-1, 1], down: [-1, 0], downLeft: [-1, -1], left: [0, -1], upLeft: [1, -1] }; // [away from the camera, screen right]

/** The teammate in coverage nearest to where the flick points (within 60 degrees of it), or null. */
function switchStick(sim, p, flick, cam) {
  const k = Object.keys(DIRS).find((d) => flick[d]), qb = sim.ball.state === 'held' ? sim.players[sim.ball.carrier] : null;
  if (!k || sim.state !== 'live' || sim.kick || sim.passThrown || qb?.task?.type !== 'qb_pass' || !COVER.has(p.task?.type) || p.engagement || Math.hypot(qb.x - p.x, qb.z - p.z) < 3.5) return null;
  const l = Math.hypot(...DIRS[k]), ux = DIRS[k][0] * cam / l, uz = DIRS[k][1] * cam / l;
  let best = null, bs = Infinity;
  for (const q of sim.players) {
    if (q === p || q.team !== p.team || q.state !== 'active' || q.engagement || !COVER.has(q.task?.type)) continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1, cos = (dx * ux + dz * uz) / d;
    if (cos > 0.5 && d / cos ** 3 < bs) { bs = d / cos ** 3; best = q; }
  }
  return best;
}

/** Can this man throw a pass right now? */
export function canPass(sim, p) {
  return sim.ball.state === 'held' && sim.ball.carrier === p.id && (p.slot === 'QB' || !!p.trickPasser) && p.team === sim.offIdx && !sim.passThrown && !sim.qbCrossed && sim.offPlay.type === 'pass' && sim.possTeam === sim.offIdx;
}

const HELP_FULL = 1, HELP_R = 2.5; // yards from his catch point: a click inside the first goes right to it, the help fades out by the second

/**
 * A mouse throw at the field spot `aim`: who gets it and where it goes, { rec, x, z }. The receiver is the one whose route has him
 * closest to the spot when the ball comes down; a click near his catch point is eased onto it. Out of bounds = thrown away (rec null).
 */
export function mouseTarget(sim, qb, aim, kind = 'lob') {
  const thp = sim.R(qb, 'throwPower');
  const d = Math.hypot(aim.x - qb.x, aim.z - qb.z), k = Math.min(1, maxThrowDist(thp) / (d || 1)); // the arm's limit
  let x = qb.x + (aim.x - qb.x) * k, z = qb.z + (aim.z - qb.z) * k;
  if (Math.abs(aim.z) > HALF_WIDTH + 1 || Math.abs(aim.x) > END_X + 1) return { rec: null, x, z };
  let rec = null, at = null, best = Infinity;
  for (const id of new Set(Object.values(sim.icons))) {
    const r = sim.players[id];
    if (r.state !== 'active' || r === qb) continue;
    const c = predictPos(sim, r, WINDUP + flightTime(d * k, kind, thp), TURN);
    const gap = Math.hypot(c.x - x, c.z - z);
    if (gap < best) { best = gap; rec = r; at = c; }
  }
  if (!rec) return { rec: null, x, z };
  const ease = Math.max(0, Math.min(1, (HELP_R - best) / (HELP_R - HELP_FULL)));
  x += (at.x - x) * ease; z += (at.z - z) * ease;
  return { rec, x, z };
}

function handlePassing(sim, qb, inp) {
  const st = sim._passBtn || (sim._passBtn = { btn: null, t0: 0, tap: null, tapT: 0 });
  if (inp.pressed.RS) { startThrow(sim, qb, null, 'throwaway'); return; }
  const cam = sim.camDir;
  if (inp.pressed.PUMP) { pumpFake(sim, qb); return; } // phone: no double tap there
  // LT + RS flick: playmaker (the receivers break toward that side while he extends the play). RT + RS: QB special moves.
  const fl = inp.flick;
  if (inp.lt > 0.5 && (fl.left || fl.right || fl.up || fl.down || fl.upLeft || fl.upRight || fl.downLeft || fl.downRight)) {
    const sx = (fl.left || fl.upLeft || fl.downLeft ? -1 : fl.right || fl.upRight || fl.downRight ? 1 : 0), sy = (fl.up || fl.upLeft || fl.upRight ? -1 : fl.down || fl.downLeft || fl.downRight ? 1 : 0);
    const n = Math.hypot(sx, sy) || 1;
    sim.playmaker = { x: -sy * cam / n, z: sx * cam / n, t: sim.t };
    sim.emit('playmaker', { qb: qb.id });
  } else if (inp.rt > 0.5) stickMove(sim, qb, inp, cam);
  // Phone, "drag to aim": thrown at the spot the finger let go of (let go = lob, held = bullet).
  if (inp.pressed.ML && inp.aim && !st.btn && !st.tap) { st.btn = 'ML'; st.t0 = sim.t; st.aim = inp.aim; }
  if (st.btn === 'ML') {
    const aim = st.aim || inp.aim; // (an RPO pulled with a click has no saved spot)
    const kind = sim.t - st.t0 >= BULLET_HOLD ? 'bullet' : inp.down.ML ? null : 'lob';
    if (kind) { st.btn = null; st.aim = null; if (aim) mouseThrow(sim, qb, inp, aim, kind); }
    return;
  }
  // Since when the stick has pointed this way (45 degrees either side).
  const m = Math.hypot(inp.lx, inp.ly);
  if (m <= 0.3) st.dir = null;
  else if (!st.dir || (inp.lx * st.dir.x + inp.ly * st.dir.y) / m < 0.7) st.dir = { x: inp.lx / m, y: inp.ly / m, t: sim.t };
  // A tap waits a beat: a second tap of the same button is a pump fake, otherwise the lob goes.
  if (st.tap) {
    if (inp.pressed[st.tap]) { st.tap = null; pumpFake(sim, qb); return; }
    if (sim.t - st.tapT < DOUBLE_TAP) return;
    const btn = st.tap; st.tap = null;
    throwTo(sim, qb, st.aimAt, btn, 'lob', st.steering);
    return;
  }
  for (const btn of RECEIVER_BUTTONS) {
    if (inp.pressed[btn] && sim.icons[btn] !== undefined && !st.btn) { st.btn = btn; st.t0 = sim.t; }
  }
  if (!st.btn) return;
  const held = sim.t - st.t0;
  const steering = !!st.dir && st.t0 - st.dir.t > FRESH_LEAD;
  if (held >= BULLET_HOLD) { throwTo(sim, qb, inp, st.btn, 'bullet', steering); st.btn = null; }
  else if (!inp.down[st.btn]) {
    if (inp.down.SIMPLE) throwTo(sim, qb, inp, st.btn, 'lob', steering); // phone and keyboard have no double-tap fake: throw on the lift
    else { // the stick as it was on release: moving it during the double-tap wait must not change the throw
      st.tap = st.btn; st.tapT = sim.t; st.aimAt = { lx: inp.lx, ly: inp.ly, lt: inp.lt, rt: inp.rt, down: { LB: inp.down.LB } };
      st.steering = steering;
    }
    st.btn = null;
  }
}

function throwTo(sim, qb, inp, btn, kind, steering = false) {
  const rec = sim.players[sim.icons[btn]];
  if (!rec) return;
  const cam = sim.camDir, m = Math.hypot(inp.lx, inp.ly);
  // A QB sprinting out (RT) steers himself with the stick, so it only leads the receiver with LT: held through the throw it used to put
  // every ball 3 yds off its man.
  // The left stick leads him when pushed as you throw (LT = free form: further, any direction, any time); LB = high, the
  // stick pulled back = low. A stick that was already moving the QB does neither: slides in the pocket used to miss by 3 yds.
  const reach = inp.lt > 0.5 ? 5 : 3;
  const aims = !steering || inp.lt > 0.5;
  const place = inp.down.LB ? 'high' : aims && inp.ly > 0.6 ? 'low' : null;
  // A low ball only leads sideways: pulling the stick back for it used to drop the throw short as well.
  const lead = aims && m > 0.3 && (inp.rt <= 0.5 || inp.lt > 0.5) ? { x: place === 'low' ? 0 : -inp.ly * cam * reach, z: inp.lx * cam * reach } : null;
  if (startThrow(sim, qb, rec, kind, lead, place)) { sim.pendingThrow.help = !!sim.cfg.throwHelp && !!inp.down.SIMPLE; followPass(sim, rec); sim.emit('userThrow', { kind, btn }); }
}

function mouseThrow(sim, qb, inp, aim, kind) {
  const { rec, x, z } = mouseTarget(sim, qb, aim, kind);
  if (!startThrow(sim, qb, rec, rec ? kind : 'throwaway', null, inp.down.LB ? 'high' : null, { x, z }) || !rec) return;
  followPass(sim, rec);
  sim.emit('userThrow', { kind, btn: 'ML' });
}

/** The user takes over the receiver once the ball is out (not in career mode). */
function followPass(sim, rec) {
  if (sim.lockId >= 0) return;
  sim.controlledId = rec.id;
  sim._stickLock = { id: rec.id, on: false };
}

/** Career: a receiver out on his route can call for the ball (Y) until it's thrown. */
export function canCallBall(sim, p) {
  const qb = sim.bySlot(sim.offIdx, 'QB');
  return sim.lockId === p.id && sim.ballCall == null && p !== qb && p.team === sim.offIdx && p.task?.type === 'route' && sim.state === 'live'
    && !sim.passThrown && !sim.pendingThrow && sim.offPlay.type !== 'run' && !!qb && qb.task?.type === 'qb_pass' && sim.ball.state === 'held' && sim.ball.carrier === qb.id;
}

/** A player-locked receiver in the first 0.6 s after the snap: release moves against a jam. */
function releaseWindow(sim, p) {
  return sim.lockId === p.id && p.task?.type === 'route' && sim.state === 'live' && sim.t < 0.6;
}

function releaseMove(sim, p, inp) {
  const fl = inp.flick;
  const kind = inp.lt > 0.5 && !p._rel ? 'footfire' : inp.rt > 0.5 && !p._rel ? 'justgo' : inp.pressed.A ? 'conservative'
    : fl.left || fl.right || fl.up || fl.down || fl.upLeft || fl.upRight || fl.downLeft || fl.downRight ? 'hopstep' : null;
  if (!kind || p._rel) return;
  p._rel = kind;
  sim.emit('release', { player: p.id, kind });
  if (!(p.speedCap < 1 && (p.recoverAt || 0) > sim.t)) return; // not jammed: nothing to beat
  const agi = sim.R(p, 'agility'), rte = sim.R(p, 'routeRunning');
  const win = kind === 'conservative' ? 1 : kind === 'justgo' ? 0.3 + (sim.R(p, 'speed') - 75) * 0.01 : kind === 'footfire' ? 0.35 + (agi - 75) * 0.01 : 0.4 + (agi + rte - 150) * 0.006;
  if (kind === 'conservative') p.recoverAt = sim.t + (p.recoverAt - sim.t) * 0.6;
  else if (sim.rng.next() < Math.max(0.1, Math.min(0.8, win))) { p.speedCap = 1; p.recoverAt = 0; }
}

function handleCarrier(sim, p, inp, cam, dt = 1 / 60) {
  p.protect = !!inp.down.RB;
  // LT + RT + A: celebrate on the way in (high step, ball held out) until LT comes off.
  const celebrate = inp.lt > 0.5 && inp.rt > 0.5 && inp.pressed.A;
  taunt(sim, p, inp, dt, celebrate);
  if (celebrate) return;
  // Just after a catch, a late catch button (X, Y, LB) must not become a slide, hurdle or pitch.
  if (sim.t - (p.gotT ?? -9) < 0.35) inp = { ...inp, pressed: { ...inp.pressed, X: false, Y: false, LB: false } };
  if (p.task?.option && inp.pressed.LB && sim.pitchOption()) return; // speed option pitch
  // LB: pitch / lateral to the best teammate level with or behind you (last-gasp plays, hook and ladders).
  if (inp.pressed.LB && !p.task?.option) { const to = lateralTarget(sim, p); if (to && lateral(sim, p, to, 'run')) return; }
  // LT + RS up: effort reach (stretch the ball out for the line / the goal line as he goes down).
  if (inp.lt > 0.5 && inp.flick.up) { p.reachT = sim.t; sim.emit('effortReach', { player: p.id }); return; }
  inp = queueMove(sim, p, inp);
  if (inp.pressed.A && !p.upfield) startMove(sim, p, 'stiffarm'); // TB2: the A that called the run up the field isn't a stiff arm
  else if (inp.pressed.B) startMove(sim, p, 'spin');
  else if (inp.pressed.X || p.slidePend) {
    // X: a tap slides (a QB) / gives himself up (anyone else), spotted where it starts; holding it dives for the yards.
    // UB14: inside 4 yds of the goal line any X dives for the plane with the ball stretched out (giving up there is never wanted).
    const toGoal = GOAL_X - p.x * sim.teamDir(p.team);
    if (toGoal > 0 && toGoal < 4 && !(p.slot === 'QB' && !sim.qbCrossed)) { p.slidePend = false; if (startMove(sim, p, 'dive')) p.reachT = sim.t; }
    else {
      p.slidePend = true;
      if (!inp.down.X) { p.slidePend = false; startMove(sim, p, 'slide'); }
      else if (inp.held.X >= 0.22 && startMove(sim, p, 'dive')) p.slidePend = false; // (kept while the last move finishes)
    }
  }
  else if (inp.pressed.Y) startMove(sim, p, 'hurdle');
  else stickMove(sim, p, inp, cam);
}

const CUT_BITE = 1.6; // how much harder that foot pushes than a running step (sim/movement.js)
/** A move asked for while the last one is still finishing is held for a moment and fires when he can: taps used to be lost. */
const MOVE_QUEUE_T = 0.3;
function queueMove(sim, p, inp) {
  const busy = !!p.move || (p.moveCd || 0) > sim.t;
  const q = { A: inp.pressed.A && !p.upfield, B: inp.pressed.B, Y: inp.pressed.Y };
  if (busy) {
    if (q.A || q.B || q.Y || Object.values(inp.flick).some(Boolean)) p.queued = { pressed: q, flick: { ...inp.flick }, until: sim.t + MOVE_QUEUE_T };
    return inp;
  }
  const h = p.queued;
  p.queued = null;
  return h && sim.t < h.until ? { ...inp, pressed: { ...inp.pressed, ...h.pressed }, flick: h.flick } : inp;
}

/** Nobody ahead to fool: the move is only a step in stride, so a chaser gains nothing by it. */
const clearAhead = (sim, p) => !sim.players.some((d) => d.team !== p.team && d.state === 'active' && Math.cos(p.facing) * (d.x - p.x) + Math.sin(p.facing) * (d.z - p.z) > 0 && Math.hypot(d.x - p.x, d.z - p.z) < 5);

/** Right-stick moves with the ball: up truck, down dead leg, left / right juke, a half turn spin. */
function stickMove(sim, p, inp, cam) {
  const fl = inp.flick;
  if (fl.spinL || fl.spinR) startMove(sim, p, 'spin');
  else if (fl.up) startMove(sim, p, 'truck');
  else if (fl.down) { if (startMove(sim, p, 'stopgo')) p.move.jab = clearAhead(sim, p); } // the dead leg
  else if (fl.left || fl.right) {
    // Juke toward the screen side the stick was flicked. Juke side vector is (-fz, fx) * dir;
    // screen right in world space is (0, cam).
    const want = fl.right ? 1 : -1;
    const fx = Math.cos(p.facing);
    const dir = Math.abs(fx) > 0.3 ? Math.sign(fx * cam) * want : want;
    startMove(sim, p, 'juke', dir || want);
    // HI3: a juke has a timing window like the dive: cut with the tackler 1.5-3 yds in front and it shakes him; too late, he's on you.
    if (p.move?.type === 'juke') {
      let gap = 99;
      for (const d of sim.players) if (d.team !== p.team && d.state === 'active' && Math.cos(p.facing) * (d.x - p.x) + Math.sin(p.facing) * (d.z - p.z) > 0) gap = Math.min(gap, Math.hypot(d.x - p.x, d.z - p.z));
      p.move.timed = gap >= 1.5 && gap <= 3; p.move.late = gap < 1.1; p.move.early = gap > 3 && gap < 99;
      p.move.jab = clearAhead(sim, p);
    }
  }
}

function handleDefense(sim, p, inp) {
  const b = sim.ball, fl = inp.flick;
  if (p.engagement && p.engagement.d === p) {
    // Engaged: A disengage (on release, or charged +0.08 once held 0.4 s), Y hands up to bat the throw, and the right stick:
    // up bull rush, up-left / up-right club, left / right rip, a half turn spin, down-left / down-right swim, down long arm.
    if (inp.pressed.Y) { p.batHands = sim.t; }
    const go = inp.pressed.GO && p.goRush !== p.engagement; // the phone's RUSH: one try a block, hammering it buys nothing
    if (go) p.goRush = p.engagement;
    // Good timing is just after contact (the get-off). Late is a long shot, and before the hands are on him (hammering the button) is nothing.
    if (go && p.engagement.t >= 0.2) { const { kind } = phoneRush(sim, p, inp); passRushMove(sim, p, kind, (p.engagement.t <= 0.7 ? -0.1 : -0.3) - (kind === 'swim' ? SPEED_COST : 0)); }
    if (inp.pressed.A) p._rh = { k: 'A', t: sim.t };
    const h = p._rh;
    if (h && (inp.released.A || !inp.down.A || sim.t - h.t >= 0.4)) { p._rh = null; passRushMove(sim, p, 'disengage', sim.t - h.t >= 0.4 ? 0.08 : 0); }
    else if (fl.spinL || fl.spinR) passRushMove(sim, p, 'spin');
    else if (fl.up) passRushMove(sim, p, 'bull');
    else if (fl.upLeft || fl.upRight) passRushMove(sim, p, 'club');
    else if (fl.left || fl.right) passRushMove(sim, p, 'rip');
    else if (fl.downLeft || fl.downRight) passRushMove(sim, p, 'swim');
    else if (fl.down) passRushMove(sim, p, 'longarm');
    return;
  }
  p._rh = null;
  // Ball in the air: X swat, A play the receiver (hit him as it arrives), Y ball hawk (go for the pick).
  if (b.state === 'air') {
    // With the stick pushed, the press bends his run: Y to where the ball comes down, X / A to the man it is thrown to, from up
    // to 4 yd away. Stick at rest he stays put (the owner's rule: your defender never moves by himself).
    const pick = b.pickT?.get(p.id) !== undefined, rec = sim.players[b.intended], at = pick ? b.target : rec;
    if (at && p.userActive && !p.move && (pick || b.swatT?.get(p.id) !== undefined) && Math.hypot(at.x - p.x, at.z - p.z) < 4) seek(p, at.x, at.z, 1, 0.05);
    // One press a throw, whichever button (mashing used to be as good as timing it). X / A swat; Y or the phone's PICK goes for
    // the interception as the ball arrives, and pressed early he only knocks it down when it gets there.
    if (b.pickT?.has(p.id) || b.swatT?.has(p.id)) return;
    if (inp.pressed.GO || inp.pressed.Y) {
      const good = b.T - b.t <= PICK_WINDOW;
      b.pickT?.set(p.id, good ? sim.t : -9);
      if (good) { p.anim = 'swat'; p.animT = 0; }
      else b.swatT?.set(p.id, sim.t + Math.max(0, b.T - b.t - 0.25)); // timed for him
    }
    else if (inp.pressed.X || inp.pressed.A) { b.swatT?.set(p.id, sim.t); p.anim = 'swat'; p.animT = 0; }
    return;
  }
  const c = sim.carrier();
  const runner = c && c.team !== p.team && !(c.task?.type === 'qb_pass' && !sim.passThrown) ? c : null;
  const faceCarrier = () => {
    const bl = sim.ball.state === 'loose' ? sim.ball : null; // II6: a dive at a loose ball goes at the ball
    if (bl && Math.hypot(bl.x - p.x, bl.z - p.z) < 4) p.facing = Math.atan2(bl.z - p.z, bl.x - p.x);
    else if (c && Math.hypot(c.x - p.x, c.z - p.z) < 5) p.facing = Math.atan2(c.z - p.z, c.x - p.x);
  };
  // GO on a runner: within reach he dives (the window is wider than the X button's: a thumb on glass), farther off he breaks down and keeps coming.
  const gap = c ? Math.hypot(c.x - p.x, c.z - p.z) : 99, go = inp.pressed.GO && c && c.team !== p.team;
  if (go && gap <= 2.2) {
    faceCarrier();
    if (startMove(sim, p, 'tackle_dive')) p.move.timed = gap >= 0.6 && gap <= 2 && Math.cos(p.facing) * (c.x - p.x) + Math.sin(p.facing) * (c.z - p.z) > 0;
  } else if (go) { if (runner) { p.breakdownT = sim.t; sim.emit('breakdown', { player: p.id }); } }
  else if (inp.pressed.A) {
    // A: breakdown tackle on a runner (under control, surer); before the throw, A (with the stick) chucks the receiver in front of him.
    if (runner) { p.breakdownT = sim.t; sim.emit('breakdown', { player: p.id }); }
    else if (!sim.passThrown) chuck(sim, p);
  }
  if (inp.pressed.X) {
    faceCarrier();
    if (startMove(sim, p, 'tackle_dive') && c) {
      const gap = Math.hypot(c.x - p.x, c.z - p.z); // CH4: timing of the press
      p.move.timed = gap >= 0.8 && gap <= 1.4 && Math.cos(p.facing) * (c.x - p.x) + Math.sin(p.facing) * (c.z - p.z) > 0;
      p.move.early = gap > 2.2;
    }
  }
  else if (inp.pressed.RB) startMove(sim, p, 'strip');
  else if (fl.up || fl.down) {
    // RS up: hit stick; RS down: cut stick (the same hit, at the legs).
    faceCarrier();
    if (startMove(sim, p, 'hitstick') && c) { // DH3: the same timing window as the dive, a step closer (contactTackle reads it)
      p.move.low = !!fl.down;
      const gap = Math.hypot(c.x - p.x, c.z - p.z);
      p.move.timed = gap >= 0.6 && gap <= 1.2 && Math.cos(p.facing) * (c.x - p.x) + Math.sin(p.facing) * (c.z - p.z) > 0;
      p.move.early = gap > 2;
    }
  }
  else if (fl.left || fl.right || fl.upLeft || fl.upRight || fl.downLeft || fl.downRight || fl.spinL || fl.spinR) blowUpBlocker(sim, p);
}

/** Coverage A: a jam on the receiver within reach before the throw (strength + coverage vs strength + route running). */
function chuck(sim, p) {
  if ((p.chuckCd || 0) > sim.t) return;
  let r = null, best = 1.6;
  for (const o of sim.players) {
    if (o.team === p.team || o.task?.type !== 'route' || o.state !== 'active') continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < best) { best = d; r = o; }
  }
  if (!r) return;
  p.chuckCd = sim.t + 1;
  p.anim = 'shove'; p.animT = 0;
  const edge = (sim.R(p, 'strength') + sim.R(p, 'coverage') - sim.R(r, 'strength') - sim.R(r, 'routeRunning')) * 0.006;
  if (sim.rng.next() < Math.max(0.2, Math.min(0.8, 0.5 + edge))) { r.speedCap = Math.min(r.speedCap, 0.45); r.recoverAt = sim.t + 0.4; sim.emit('chuck', { player: p.id, receiver: r.id }); }
  else { p.speedCap = 0.5; p.recoverAt = sim.t + 0.4; }
}

/**
 * Pump fake (double tap of a receiver button): the QB shows a throw toward his first open read. Defenders in coverage may bite
 * (freeze for a moment): better awareness bites less. Once per 0.8 s.
 */
export function pumpFake(sim, qb) {
  if (sim.t - (sim._pumpT ?? -9) < 0.8 || sim.pendingThrow) return;
  sim._pumpT = sim.t;
  qb.anim = 'throw'; qb.animT = 0.12;
  for (const d of sim.players) {
    if (d.team === qb.team || d.state !== 'active' || !['man', 'zone'].includes(d.task?.type)) continue;
    const ag = sim.defAdj?.aggr, bite = Math.max(0.12, Math.min(0.55, 0.75 - sim.R(d, 'awareness') * 0.006)) * (ag === 'aggressive' ? 1.5 : ag === 'conservative' ? 0.5 : 1);
    const da = Math.atan2(d.z - qb.z, d.x - qb.x) - (qb.facing ?? 0), look = Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) < 0.35 ? 1.4 : 1; // OG5: the man he's looking at bites hardest
    if (sim.rng.next() < bite * look) { d.speedCap = Math.min(d.speedCap, 0.3); d.recoverAt = sim.t + 0.4; }
    else if (d.task.type === 'zone' && !/deep/.test(d.task.zone || '')) d.task.sink = sim.t + 0.8; // JC9: one who reads it gains depth under the fake
  }
  sim.emit('pumpFake', { qb: qb.id });
}

/**
 * Taunting (UPDATE 5.4; LT + RT + A since Dec 2026, kept while LT is held): with the ball (not the QB still in the pocket) to high-step / hold the ball out on the
 * way in. A little slower, and the ball is loose: a defender closing in can knock it out (much likelier the closer he is),
 * and even in space it can slip. Render: the ball arm held out, players.js `taunt`.
 */
function taunt(sim, p, inp, dt, start) {
  // Only once he's 3+ yds past the line (LT also keeps a read option / pulls an RPO at the mesh).
  const want = inp.lt > 0.5 && (start || p.taunting) && p.state === 'active' && !p.move && !(p.task?.type === 'qb_pass' && !sim.passThrown) && (p.x - sim.losX) * sim.teamDir(p.team) > 3;
  if (!want) { if (p.taunting) { p.taunting = false; } return; }
  if (!p.taunting) { p.taunting = true; sim.emit('taunt', { player: p.id }); }
  p.speedCap = Math.min(p.speedCap, 0.84);
  p.recoverAt = Math.max(p.recoverAt || 0, sim.t + 0.15);
  let near = null, nd = 99;
  for (const d of sim.players) {
    if (d.team === p.team || d.state !== 'active' || d.engagement) continue;
    const dd = Math.hypot(d.x - p.x, d.z - p.z);
    if (dd < nd) { nd = dd; near = d; }
  }
  const close = Math.max(0, (6 - nd) / 6);
  const rate = 0.05 + 2.2 * close * close; // per second: ~5% a second in the clear, ~60%/s with a man 3 yds away, ~1.5/s at 1 yd
  if (sim.rng.next() < rate * dt) { p.taunting = false; sim.fumble(p, nd < 2.5 ? near : null); }
}
