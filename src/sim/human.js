import { lateral, lateralTarget } from './tricks.js';
import { startThrow } from './passing.js';
import { startMove } from './tackling.js';
import { passRushMove } from './blocking.js';
import { dynamicKickoff } from './kicking.js';

const BULLET_HOLD = 0.17; // seconds held before a press becomes a bullet pass
const RECEIVER_BUTTONS = ['A', 'B', 'X', 'Y', 'RB'];

/**
 * Apply the human controller to the player they control. AI has already set a desired
 * velocity; stick input overrides it ("assisted" control when the stick is neutral).
 * Input: { lx, ly, rx, ry, lt, rt, down:{}, pressed:{}, released:{}, held:{}, flick:{} }
 */
export function applyHuman(sim, inp, dt = 1 / 60) {
  let p = sim.players[sim.controlledId];
  if (!p) return;
  const cam = sim.camDir;
  // Stick to world: up = away from camera (along +camDir x), right = screen right (+z * camDir).
  let sx = -inp.ly * cam, sz = inp.lx * cam;
  let mag = Math.min(1, Math.hypot(inp.lx, inp.ly));
  // EL1: the QB's stick still held after a throw must not steer the receiver away from the ball. It is ignored until it
  // comes back to neutral, swings 60+ degrees off the QB's direction, or the pass is over (the AI runs to the catch; the windup counts).
  const lk = sim._stickLatch;
  if (lk && lk.id === p.id) {
    if (mag < 0.25 || !(sim.ball.state === 'air' || (sim.ball.state === 'held' && sim.ball.carrier !== p.id)) || sx * lk.x + sz * lk.z < 0.5 * Math.hypot(sx, sz)) sim._stickLatch = null;
    else { sx = sz = mag = 0; inp = { ...inp, lx: 0, ly: 0 }; }
  }
  const sprint = inp.rt > 0.5;
  const onOffense = p.team === sim.possTeam;

  if (!onOffense) {
    if (inp.pressed.B && sim.lockId < 0) {
      // Switch to the defender nearest the ball (or the next nearest if that's me).
      // CH6: aim at where the play is going (a pass's landing spot, a runner 0.4 s ahead), and a blocked man counts as farther.
      const b = sim.ball, c = sim.carrier();
      const at = b.state === 'air' && b.target ? b.target : c ? { x: c.x + c.vx * 0.4, z: c.z + c.vz * 0.4 } : b;
      // GI4: a man the runner has already gone by (behind him, running away from him) counts as farther too.
      const cs = c ? Math.hypot(c.vx, c.vz) : 0;
      const beaten = (q) => c && c.team !== q.team && cs > 3 && ((q.x - c.x) * c.vx + (q.z - c.z) * c.vz) / cs < -1;
      const cands = sim.players.filter((q) => q.team === p.team && q.state !== 'down')
        .map((q) => ({ q, d: Math.hypot(q.x - at.x, q.z - at.z) + (q.engagement ? 3 : 0) + (beaten(q) ? 3 : 0) + (q.state === 'stumble' ? 3 : 0) })).sort((a, c) => a.d - c.d);
      const next = cands[0]?.q === p ? cands[1]?.q : cands[0]?.q;
      if (next) { sim.controlledId = next.id; p = next; sim.emit('switch', { player: p.id }); }
    }
  }
  p.userActive = mag > 0.2;
  if (p.state !== 'active') return;
  // Handoffs are automatic (no QB keepers on straight runs): the QB is locked until the mesh.
  if (p.task?.type === 'qb_handoff') {
    // Read option: hold LT through the mesh to keep it yourself.
    if (inp.lt > 0.5 && (sim.offPlay.run?.style === 'read' || sim.offPlay.rpo)) p.task.forceKeep = true; // RPO: LT pulls it to throw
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
    if (p.task?.type === 'qb_pass') p.task.phase = 'user';
  } else if (!p.userActive && sim.ball.carrier === p.id && sim.ball.state === 'held' && p.task?.type === 'carrier') {
    // Neutral stick on a ball carrier: AI keeps running (assisted).
  } else if (!p.userActive && p.task?.type === 'qb_pass' && p.task.phase === 'user') {
    p.desired.x = 0; p.desired.z = 0;
  }

  const b = sim.ball;
  const hasBall = b.state === 'held' && b.carrier === p.id;
  const isPasser = hasBall && (p.slot === 'QB' || p.trickPasser) && p.team === sim.offIdx && !sim.passThrown && !sim.qbCrossed && sim.offPlay.type === 'pass' && sim.possTeam === sim.offIdx;

  if (isPasser && b.state === 'held') {
    handlePassing(sim, p, inp);
    return;
  }
  if (hasBall) {
    handleCarrier(sim, p, inp, cam, dt);
    return;
  }
  if (onOffense) {
    // Ball in the air to my receiver: pick a catch type (A secure / possession, X run after catch, Y aggressive).
    if (b.state === 'air' && b.intended === p.id) {
      const type = inp.pressed.Y ? 'aggressive' : inp.pressed.X ? 'rac' : inp.pressed.A || inp.pressed.B ? 'possession' : null;
      if (type) b.ctAt = b.t; // II2: when it was pressed (a press in the last half second is timed)
      if (type && b.catchType !== type) { b.catchType = type; sim.emit('catchType', { player: p.id, kind: type }); }
    }
    return;
  }
  handleDefense(sim, p, inp);
}

function handlePassing(sim, qb, inp) {
  const st = sim._passBtn || (sim._passBtn = { btn: null, t0: 0 });
  if (inp.pressed.RS) { startThrow(sim, qb, null, 'throwaway'); return; }
  if (inp.pressed.LS && !st.btn) { pumpFake(sim, qb); return; }
  for (const btn of RECEIVER_BUTTONS) {
    if (inp.pressed[btn] && sim.icons[btn] !== undefined && !st.btn) { st.btn = btn; st.t0 = sim.t; }
  }
  if (!st.btn) return;
  const held = sim.t - st.t0;
  const released = !inp.down[st.btn];
  if (released || held >= BULLET_HOLD) {
    const rec = sim.players[sim.icons[st.btn]];
    const kind = held >= BULLET_HOLD ? 'bullet' : 'lob';
    const cam = sim.camDir;
    const lead = Math.hypot(inp.lx, inp.ly) > 0.3 ? { x: -inp.ly * cam * 3, z: inp.lx * cam * 3 } : null;
    // Placement: hold LB for a high pass (over underneath defenders), LT for a low one (away from them).
    const place = inp.down.LB ? 'high' : inp.lt > 0.5 ? 'low' : null;
    if (startThrow(sim, qb, rec, kind, lead, place)) {
      if (sim.lockId < 0) {
        sim.controlledId = rec.id; // follow the receiver once the ball is out (not in career mode)
        const m = Math.hypot(inp.lx, inp.ly);
        if (m > 0.25) sim._stickLatch = { id: rec.id, x: -inp.ly * cam / m, z: inp.lx * cam / m }; // EL1
      }
      sim.emit('userThrow', { kind, btn: st.btn });
    }
    st.btn = null;
  }
}

function handleCarrier(sim, p, inp, cam, dt = 1 / 60) {
  p.protect = !!inp.down.RB;
  taunt(sim, p, inp, dt);
  // RS click: switch the ball to the other arm (keep it away from the closest defender).
  if (inp.pressed.RS) { p.ballArm = -(p.ballArm || 1); p.armLocked = true; sim.emit('switchArm', { player: p.id, arm: p.ballArm }); }
  if (p.task?.option && inp.pressed.LB && sim.pitchOption()) return; // speed option pitch
  // LB: lateral to the best teammate level with or behind you (last-gasp plays, hook and ladders).
  if (inp.pressed.LB && !p.task?.option) { const to = lateralTarget(sim, p); if (to && lateral(sim, p, to, 'run')) return; }
  const isQB = p.slot === 'QB';
  if (inp.pressed.A) startMove(sim, p, 'stiffarm');
  else if (inp.pressed.B) startMove(sim, p, 'spin');
  else if (inp.pressed.X && !isQB) startMove(sim, p, 'dive');
  else if (isQB && (inp.pressed.X || p.slidePend)) {
    // QB: a short tap of X slides (gives himself up, spotted where the slide starts); holding X dives for the yards.
    p.slidePend = true;
    if (!inp.down.X) { p.slidePend = false; startMove(sim, p, 'slide'); }
    else if (inp.held.X >= 0.22) { p.slidePend = false; startMove(sim, p, 'dive'); }
  }
  else if (inp.pressed.Y) startMove(sim, p, 'hurdle');
  else if (inp.flick.up) startMove(sim, p, 'truck');
  else if (inp.flick.down) startMove(sim, p, 'stopgo');
  else if (inp.flick.left || inp.flick.right) {
    // Juke toward the screen side the stick was flicked. Juke side vector is (-fz, fx) * dir;
    // screen right in world space is (0, cam).
    const want = inp.flick.right ? 1 : -1;
    const fx = Math.cos(p.facing);
    const dir = Math.abs(fx) > 0.3 ? Math.sign(fx * cam) * want : want;
    startMove(sim, p, 'juke', dir || want);
    // HI3: a juke has a timing window like the dive: cut with the tackler 1.5-3 yds in front and it shakes him; too late, he's on you.
    if (p.move?.type === 'juke') {
      let gap = 99;
      for (const d of sim.players) if (d.team !== p.team && d.state === 'active' && Math.cos(p.facing) * (d.x - p.x) + Math.sin(p.facing) * (d.z - p.z) > 0) gap = Math.min(gap, Math.hypot(d.x - p.x, d.z - p.z));
      p.move.timed = gap >= 1.5 && gap <= 3; p.move.late = gap < 1.1;
    }
  }
}

function handleDefense(sim, p, inp) {
  const b = sim.ball;
  if (p.engagement && p.engagement.d === p) {
    // JG1: a button move goes on release, or charged (+0.08) once it has been held 0.4 s; stick flicks go at once.
    const BTN = { A: 'bull', X: 'swim', Y: 'spin' };
    for (const k in BTN) if (inp.pressed[k]) p._rh = { k, t: sim.t };
    const h = p._rh;
    if (h && (inp.released[h.k] || !inp.down[h.k] || sim.t - h.t >= 0.4)) { p._rh = null; passRushMove(sim, p, BTN[h.k], sim.t - h.t >= 0.4 ? 0.08 : 0); }
    else if (inp.flick.up) passRushMove(sim, p, 'bull');
    else if (inp.flick.left) passRushMove(sim, p, 'swim');
    else if (inp.flick.right) passRushMove(sim, p, 'spin');
    else if (inp.flick.down) passRushMove(sim, p, 'rip');
    return;
  }
  p._rh = null;
  if (inp.pressed.A && b.state === 'air') {
    b.swatT?.set(p.id, sim.t);
    p.anim = 'swat'; p.animT = 0;
  }
  if (inp.pressed.Y && b.state === 'loose') p.scoopT = sim.t; // JG6: Y at a loose ball = scoop it up on the run
  // Y with the ball in the air: go up for the interception (more picks when close, but a miss leaves the catch open).
  if (inp.pressed.Y && b.state === 'air') {
    b.pickT?.set(p.id, sim.t);
    p.anim = 'swat'; p.animT = 0;
    return;
  }
  const c = sim.carrier();
  const faceCarrier = () => {
    const bl = sim.ball.state === 'loose' ? sim.ball : null; // II6: a dive at a loose ball goes at the ball
    if (bl && Math.hypot(bl.x - p.x, bl.z - p.z) < 4) p.facing = Math.atan2(bl.z - p.z, bl.x - p.x);
    else if (c && Math.hypot(c.x - p.x, c.z - p.z) < 5) p.facing = Math.atan2(c.z - p.z, c.x - p.x);
  };
  if (inp.pressed.X) {
    faceCarrier();
    if (startMove(sim, p, 'tackle_dive') && c) {
      const gap = Math.hypot(c.x - p.x, c.z - p.z); // CH4: timing of the press
      p.move.timed = gap >= 0.8 && gap <= 1.4 && Math.cos(p.facing) * (c.x - p.x) + Math.sin(p.facing) * (c.z - p.z) > 0;
      p.move.early = gap > 2.2;
    }
  }
  else if (inp.pressed.Y) startMove(sim, p, 'strip');
  else if (inp.flick.up) {
    faceCarrier();
    if (startMove(sim, p, 'hitstick') && c) { // DH3: the same timing window as the dive, a step closer (attemptTackle reads it)
      const gap = Math.hypot(c.x - p.x, c.z - p.z);
      p.move.timed = gap >= 0.6 && gap <= 1.2 && Math.cos(p.facing) * (c.x - p.x) + Math.sin(p.facing) * (c.z - p.z) > 0;
      p.move.early = gap > 2;
    }
  }
}

/**
 * Pump fake (LS click): the QB shows a throw toward his first open read. Defenders in coverage may bite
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
 * Taunting (UPDATE 5.4): hold LT with the ball (not the QB still in the pocket) to high-step / hold the ball out on the
 * way in. A little slower, and the ball is loose: a defender closing in can knock it out (much likelier the closer he is),
 * and even in space it can slip. Render: the ball arm held out, players.js `taunt`.
 */
function taunt(sim, p, inp, dt) {
  // Only once he's 3+ yds past the line (LT also keeps a read option / pulls an RPO at the mesh).
  const want = inp.lt > 0.5 && p.state === 'active' && !p.move && !(p.task?.type === 'qb_pass' && !sim.passThrown) && (p.x - sim.losX) * sim.teamDir(p.team) > 3;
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
