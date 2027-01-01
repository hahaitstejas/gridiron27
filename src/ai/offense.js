import { clamp } from '../core/math.js';
import { seek, stop, moveDir } from '../sim/movement.js';
import { carrierAI } from './carrier.js';
import { qbDecide } from './qb.js';
import { ROUTES } from '../data/routes.js';

const OFF_TASKS = new Set(['screen_wall', 'pitch_trail', 'pa_fake', 'qb_pass', 'qb_handoff', 'qb_fake', 'pass_block', 'run_block', 'stalk', 'route', 'catch', 'run_path', 'carrier', 'escort', 'scramble']);

export function runOffenseAI(sim, dt) {
  if ((sim._protT = (sim._protT || 0) - dt) <= 0) {
    sim._protT = 0.1;
    assignProtection(sim);
  }
  for (const p of sim.players) {
    if (!p.task || !OFF_TASKS.has(p.task.type)) continue;
    // Screen release: let go of the man you're blocking (engaged blockers skip the AI below).
    const scr = sim.offPlay.screen;
    if (p.engagement && scr && p.task.type === 'pass_block' && (scr.release || []).includes(p.slot) && sim.t > (scr.releaseAt ?? 0.75) && !sim.passThrown) {
      const d = p.engagement.d;
      sim.breakEngagement(p.engagement);
      if (d.team !== p.team) d.noEngageT = Math.max(d.noEngageT || 0, 0.5); // let him in: nobody picks him straight back up
    }
    if (p.state !== 'active' || p.engagement) continue;
    p.face = null;
    switch (p.task.type) {
      case 'qb_pass': qbPass(sim, p, dt); break;
      case 'qb_handoff': qbHandoff(sim, p, dt); break;
      case 'qb_fake': seek(p, p.task.to.x, p.task.to.z, 0.6); break;
      case 'pass_block': passBlock(sim, p); break;
      case 'pa_fake':
        if (seek(p, p.task.to.x, p.task.to.z, 0.7, 0.4) < 0.6 || sim.t > 1.3) p.task = { type: 'pass_block' };
        break;
      case 'run_block': runBlock(sim, p); break;
      case 'stalk': stalk(sim, p); break;
      case 'route': route(sim, p); break;
      case 'catch': catchBall(sim, p); break;
      case 'run_path': runPath(sim, p); break;
      case 'carrier': carrierAI(sim, p, dt); break;
      case 'escort': escort(sim, p); break;
      case 'screen_wall': screenWall(sim, p); break;
      case 'pitch_trail': pitchTrail(sim, p); break;
    }
  }
}

// ---------- QB ----------
function qbPass(sim, p, dt) {
  const t = p.task;
  const down = sim.dir; // downfield direction along x
  if (!t.start) {
    const play = sim.offPlay;
    t.start = { x: p.x, z: p.z };
    // Bootleg: roll out to one side (offense frame) instead of setting up in the pocket.
    const roll = play.boot ? sim.toWorld(-(t.drop + 1), play.boot * 7) : null;
    t.dropTo = roll ? { x: roll.x, z: roll.z } : { x: p.x - down * t.drop, z: p.z };
    // Play action: show the ball to the back first.
    if (play.pa) { const f = sim.toWorld(-2.6, play.boot ? -play.boot * 1.2 : 0.8); t.fake = { x: f.x, z: f.z, until: 0.65 }; }
  }
  p.face = { x: p.x + down * 20, z: p.z * 0.5 };
  if (sim.ball.state === 'snap') { stop(p); return; }
  if (t.phase === 'drop' && t.fake && sim.t < t.fake.until) {
    seek(p, t.fake.x, t.fake.z, 0.55, 0.3);
    p.face = { x: t.fake.x, z: t.fake.z };
  } else if (t.phase === 'drop') {
    const d = seek(p, t.dropTo.x, t.dropTo.z, sim.offPlay.boot ? 0.85 : 0.7, 0.8);
    if (d < 0.35 || (d < 1.2 && sim.t > 1.8)) { t.phase = 'set'; t.setT = sim.t; } // a back blocking on the spot never lets him reach it
  } else if (t.phase === 'set') {
    // A bootleg QB keeps drifting toward the sideline and downfield (standing still out there is a free sack).
    if (sim.offPlay.boot) { const g = sim.toWorld(-t.drop, sim.offPlay.boot * 14); seek(p, g.x, g.z, 0.45, 0.5); }
    else pocketMove(sim, p, t);
  } else if (t.phase === 'scramble') {
    const side = t.side;
    moveDir(p, down * 0.6, side, 1);
  }
  if (sim.passThrown) { t.phase = 'done'; stop(p); }
  if (!sim.isHumanControlled(p) && sim.ball.state === 'held' && sim.ball.carrier === p.id) qbDecide(sim, p, dt);
}

function pocketMove(sim, p, t) {
  p.pocketStep = false;
  // Slide away from the nearest free rusher but stay in the pocket.
  let tx = 0, tz = 0, threat = 0;
  for (const d of sim.players) {
    if (d.team === p.team || d.engagement || d.state !== 'active') continue;
    const dx = p.x - d.x, dz = p.z - d.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 4.5) {
      const w = (4.5 - dist) / 4.5;
      // OD3: a man coming straight up the middle collapses the pocket: slide out to a side, not back into the rush
      const mid = Math.abs(dz) < 1.5 && (d.x - p.x) * sim.dir > 0 ? 0.6 : 0;
      tx += (dx / dist) * w * (1 - mid); tz += (dz / dist) * w + (Math.sign(dz) || 1) * w * mid * 2;
      threat = Math.max(threat, w);
    }
  }
  // Pocket presence: pressure off the edges with the middle clean → step up into the pocket (aware QBs do it more).
  if (threat > 0.05 && !t.steppedUp) {
    let edge = 0, front = 0;
    for (const d of sim.players) {
      if (d.team === p.team || d.engagement || d.state !== 'active') continue;
      const l = sim.toLocal(d.x, d.z), q = sim.toLocal(p.x, p.z);
      const dd = Math.hypot(d.x - p.x, d.z - p.z);
      if (dd > 5) continue;
      if (Math.abs(l.lat - q.lat) > 2 && l.down < q.down + 1) edge++;
      else if (l.down > q.down) front++;
    }
    if (edge && !front && sim.rng.next() < 0.3 + sim.R(p, 'awareness') * 0.006) {
      t.steppedUp = true;
      const q = sim.toLocal(p.x, p.z);
      t.dropTo = sim.toWorld(Math.min(-2.5, q.down + 1.8), q.lat);
    }
  }
  if (t.steppedUp && Math.hypot(t.dropTo.x - p.x, t.dropTo.z - p.z) > 0.4 && threat < 0.6) { seek(p, t.dropTo.x, t.dropTo.z, 0.5, 0.3); p.pocketStep = true; return; }
  if (threat > 0.05) {
    const base = t.dropTo;
    let nx = clamp(p.x + tx * 2, base.x - 2, base.x + 2);
    let nz = clamp(p.z + tz * 2, base.z - 4, base.z + 4);
    seek(p, nx, nz, 0.6, 0.6);
  } else {
    stop(p);
  }
}

function qbHandoff(sim, p) {
  const play = sim.offPlay;
  const rb = sim.bySlot(sim.offIdx, play.run.carrier);
  if (sim.ball.state === 'snap') { stop(p); return; }
  // Toss: pitch the ball to the back as he flows to the edge.
  if (play.run.style === 'pitch') {
    stop(p);
    if (rb) p.face = { x: rb.x, z: rb.z };
    if (sim.ball.carrier === p.id && sim.ball.state === 'held' && rb && sim.t > 0.3) {
      const b = sim.ball;
      b.state = 'snap'; b.t = 0; b.T = 0.38; b.from = { x: p.x, y: 1.2, z: p.z }; b.carrier = rb.id; b.pitch = true;
      p.anim = 'throw'; p.animT = 0.15;
      p.task = { type: 'qb_fake', to: { x: p.x - sim.dir * 1.5, z: p.z } };
      sim.emit('pitch', { from: p.id, to: rb.id });
    }
    return;
  }
  // Jet touch pass: the QB flips it forward to the jet man as he comes past (a pitch that homes on him).
  if (play.run.toss && rb && rb.state === 'active' && sim.ball.carrier === p.id && sim.ball.state === 'held' && sim.t > 0.1 && Math.hypot(rb.x - p.x, rb.z - p.z) < 3.2) {
    const b = sim.ball;
    b.state = 'snap'; b.t = 0; b.T = 0.22; b.from = { x: p.x, y: 1.2, z: p.z }; b.carrier = rb.id; b.pitch = true;
    p.anim = 'throw'; p.animT = 0.15;
    p.task = { type: 'qb_fake', to: sim.toWorld(sim.toLocal(p.x, p.z).down - 1.5, -(play.run.side || 1) * 3) };
    sim.emit('pitch', { from: p.id, to: rb.id });
    return;
  }
  // RPO: at the mesh the QB reads the conflict defender; if he plays the run, pull it and throw the quick route.
  // A human pulls it any time before the handoff (LT, or a receiver's button = pull and throw to him).
  const human = sim.isHumanControlled(p);
  if (play.rpo && p.task.rpo === undefined && sim.ball.carrier === p.id && sim.ball.state === 'held' && (human ? p.task.forceKeep : sim.t > 0.32)) {
    p.task.rpo = human || rpoRead(sim, p);
    if (p.task.rpo) { rpoPull(sim, p, rb); return; }
  }
  const mesh = play.run.mesh ? sim.toWorld(play.run.mesh[0] + 0.6, play.run.mesh[1] - (play.run.side || 1) * 0.9) : { x: p.x - sim.dir, z: p.z };
  // Read option: at the mesh the QB reads the backside end: if he crashes on the back, the QB keeps.
  if (play.run.style === 'read' && rb && p.task.read === undefined && sim.t > (human ? 0.62 : 0.42) && sim.ball.carrier === p.id && sim.ball.state === 'held' && Math.hypot(rb.x - p.x, rb.z - p.z) < 1.6) {
    const read = p.task.read = p.task.forceKeep || readKeep(sim, rb);
    if (read) {
      sim.emit('keep', { qb: p.id });
      sim.setRunner(p, 'keep');
      const e = read !== true ? sim.toLocal(read.x, read.z) : null; // forceKeep = true
      p.task.aim = sim.toWorld(1, -(play.run.side || 1) * Math.max(5.5, e ? Math.abs(e.lat) + 3 : 0));
      p.task.aimUntil = sim.t + 1.1;
      return;
    }
  }
  seek(p, mesh.x, mesh.z, play.run.style === 'draw' ? 0.7 : 0.75, 0.6);
  if (rb) p.face = play.run.style === 'draw' && sim.t < 0.55 ? { x: p.x + sim.dir * 10, z: p.z } : { x: rb.x, z: rb.z };
  const minT = play.run.style === 'draw' ? 0.7 : play.run.style === 'jet' ? 0.05 : (play.run.style === 'read' || play.rpo) && human ? 0.62 : play.run.style === 'read' ? 0.42 : 0.35; // a human RPO gets a read-option ride to decide
  if (sim.ball.carrier === p.id && sim.ball.state === 'held' && rb && rb.state === 'active' && sim.t > minT && Math.hypot(rb.x - p.x, rb.z - p.z) < 1.3) {
    sim.handedOff = true;
    sim.emit('handoff', { from: p.id, to: rb.id });
    const aim = sim.toWorld(play.run.aim[0], play.run.aim[1]);
    sim.setRunner(rb, 'handoff');
    rb.task.aim = aim;
    rb.task.aimUntil = sim.t + 0.9;
    p.task = { type: 'qb_fake', to: sim.toWorld(sim.toLocal(p.x, p.z).down - 2, -(play.run.side || 1) * 4) };
    // GD3: a free defender already in the backfield at the mesh can knock the exchange loose.
    const d = sim.players.find((q) => q.team !== p.team && q.state === 'active' && !q.engagement && Math.hypot(q.x - rb.x, q.z - rb.z) < 2.2);
    if (d && sim.rng.next() < 0.25) sim.fumble(rb, d, 0); // rare: a man inside 2.2 yd at the exchange is ~1 in 1000 runs
  }
  // Safety net: if the RB never arrives, the QB keeps it.
  if (sim.t > 2.6 && sim.ball.carrier === p.id && sim.ball.state === 'held') sim.setRunner(p, 'keep');
}

function runPath(sim, p) {
  const play = sim.offPlay;
  const mesh = sim.toWorld(play.run.mesh?.[0] ?? -4, play.run.mesh?.[1] ?? 0);
  const aim = sim.toWorld(play.run.aim[0], play.run.aim[1]);
  if (p.task.phase === 'mesh') {
    // Delay slightly so the QB reaches the mesh point (much longer on draws: sell the pass first).
    if (sim.t < (play.run.style === 'draw' ? 0.35 : play.run.style === 'jet' ? 0 : 0.15)) { stop(p); return; }
    const d = seek(p, mesh.x, mesh.z, 0.7, 0.3);
    if (d < 0.6) p.task.phase = 'hole';
  } else {
    seek(p, aim.x, aim.z, 0.55, 0.1);
  }
}

/**
 * RPO read (CPU QB): the conflict defender is the underneath defender nearest the target's window. If he's stepping
 * up for the run (or is far from the window) and the target has room, the QB pulls it; better QBs read it better.
 */
function rpoRead(sim, qb) {
  const tgt = sim.bySlot(sim.offIdx, sim.offPlay.rpo.target);
  if (!tgt || tgt.state !== 'active') return false;
  const tl = sim.toLocal(tgt.x, tgt.z);
  const win = sim.toWorld(Math.max(3, tl.down + 3), tl.lat * 0.75); // where the quick throw goes
  let key = null, kd = 99, open = 99;
  for (const d of sim.players) {
    if (d.team === sim.offIdx || d.state !== 'active' || d.engagement) continue;
    const dd = Math.hypot(d.x - win.x, d.z - win.z);
    open = Math.min(open, dd);
    const l = sim.toLocal(d.x, d.z);
    if (l.down > 1 && l.down < 10 && dd < kd) { kd = dd; key = d; }
  }
  if (!key) return true;
  const downhill = -(key.vx * sim.dir) > 1.2; // moving toward the line of scrimmage
  const aw = sim.R(qb, 'awareness');
  const right = (downhill || kd > 6) && open > 2.2;
  // A misread now and then (fewer for aware QBs).
  return sim.rng.next() < (aw - 40) / 70 ? right : sim.rng.next() < 0.35;
}

/** Pull: the play becomes a quick pass to the RPO target (the back carries out the fake, the line was run blocking). */
function rpoPull(sim, qb, rb) {
  const play = sim.offPlay;
  sim.offPlay = { ...play, type: 'pass', dropback: 0, read: [play.rpo.target, ...(play.rpo.also || [])], rpoPulled: true };
  const btn = qb.task.rpoBtn;
  qb.task = { type: 'qb_pass', drop: 0, phase: 'set', start: { x: qb.x, z: qb.z }, dropTo: { x: qb.x - sim.dir * 0.6, z: qb.z }, setT: sim.t };
  if (btn) sim._passBtn = { btn, t0: sim.t, tap: null, tapT: 0 }; // the button that pulled it throws: a tap lobs, held = bullet
  if (rb && rb.task?.type === 'run_path') rb.task = { type: 'pa_fake', to: sim.toWorld(sim.toLocal(rb.x, rb.z).down + 2.5, sim.toLocal(rb.x, rb.z).lat - (play.run.side || 1) * 2) };
  sim.emit('rpoPull', { qb: qb.id, target: play.rpo.target });
}

/** The read on a zone read: the unblocked backside end crashing down on the back means keep. */
function readKeep(sim, rb) {
  const side = sim.offPlay.run.side || 1;
  let end = null, best = 99;
  for (const d of sim.players) {
    if (d.team === sim.offIdx || d.engagement || d.state !== 'active') continue;
    const l = sim.toLocal(d.x, d.z);
    const back = -side * l.lat; // how far toward the backside
    if (back > 2 && back < 9 && l.down < 4 && back < best) { best = back; end = d; }
  }
  if (!end) return false;
  const toRb = Math.hypot(rb.x - end.x, rb.z - end.z);
  // Keep when the end has crashed down inside (squeezed to the tackle) or is already on the back; an end who stays wide
  // (contain) means give. Every rusher closes on the mesh, so his speed alone says nothing.
  const l = sim.toLocal(end.x, end.z);
  return toRb < 2.2 || (-side * l.lat < 4.2 && l.down < 1.5) ? end : false; // the end, so the keeper can get outside him
}

/** Speed option pitch man: stay a few yards outside and behind the QB. */
function pitchTrail(sim, p) {
  const qb = sim.carrier();
  if (!qb || !qb.task?.option) {
    const l = sim.toLocal(p.x, p.z);
    const w = sim.toWorld(l.down, l.lat + (sim.offPlay.run.side || 1) * 2);
    seek(p, w.x, w.z, 0.6);
    return;
  }
  const l = sim.toLocal(qb.x, qb.z);
  const w = sim.toWorld(l.down - 1.6, l.lat + (sim.offPlay.run.side || 1) * 4);
  seek(p, w.x, w.z, 1, 0.3);
}

// ---------- Protection ----------
/**
 * A man walked up to the line before the snap (the owner, Dec 12: a human nickel / OLB / safety creeping up to the edge
 * got a free run, sacks 7% -> 13%). The QB sees him: by awareness, a back or TE on that side stays in to block him
 * instead of running his route, and the QB knows his hot read (`sim.creepRead` = the defender's id; qb.js).
 */
export function readCreep(sim) {
  sim.creepRead = null;
  sim.creepSlide = 0;
  if (sim.offPlay.type !== 'pass' || sim.offPlay.screen) return;
  const qb = sim.bySlot(sim.offIdx, 'QB');
  if (!qb) return;
  const awr = sim.R(qb, 'awareness');
  for (const d of sim.players) {
    if (d.team === sim.offIdx || !d.userMoved || d.pos === 'DE' || d.pos === 'DT') continue;
    const l = sim.toLocal(d.x, d.z), ql = sim.toLocal(qb.x, qb.z);
    if (l.down > 2.5 || Math.abs(l.lat - ql.lat) > 9) continue;
    sim.creepRead = d.id;
    sim.creepSlide = Math.sign(l.lat - ql.lat) * 1.9; // the line slides his way, backs take the other edge
    if (sim.rng.next() > 0.35 + awr * 0.005) return; // missed it: the hot read is still his
    let best = null, bd = 1e9;
    for (const p of sim.players) {
      if (p.team !== sim.offIdx || p.state !== 'active' || !(BACKS.has(p.pos) || p.pos === 'TE')) continue;
      if (p.task?.type !== 'route' && p.task?.type !== 'pass_block') continue;
      const pl = sim.toLocal(p.x, p.z);
      const dd = Math.abs(pl.lat - l.lat) + (p.task.type === 'pass_block' ? -3 : 0) + (BACKS.has(p.pos) ? 0 : 1);
      if (dd < bd) { bd = dd; best = p; }
    }
    if (best && bd < 8) best.task = { type: 'pass_block', target: d.id, creep: true, plan: 'stay' };
    return;
  }
}

const OL = ['LT', 'LG', 'C', 'RG', 'RT'];
/** Every man matched to a blocker without crossing (both lists left to right, no more men than blockers), least total cost: [[b, d]]. */
export function inOrder(bs, ds, cost) {
  const best = (i, j) => { // blockers from i on, men from j on
    if (j === ds.length) return { c: 0, m: [] };
    if (bs.length - i < ds.length - j) return { c: Infinity, m: [] };
    const skip = best(i + 1, j), take = best(i + 1, j + 1), c = take.c + cost(bs[i], ds[j]);
    return c <= skip.c ? { c, m: [[bs[i], ds[j]], ...take.m] } : skip;
  };
  return best(0, 0).m;
}

function assignProtection(sim) {
  if (sim.offPlay.type !== 'pass' || sim.ballLiveRun) return;
  const qb = sim.bySlot(sim.offIdx, 'QB');
  if (!qb) return;
  const blockers = sim.players.filter((p) => p.team === sim.possTeam && p.task?.type === 'pass_block' && p.state !== 'down');
  // Threats: designed rushers, plus anyone (blitzers, the human's defender) coming at the QB from the box.
  const threats = sim.players.filter((d) => {
    if (d.team === sim.possTeam || d.state === 'down') return false;
    if (d.task?.type === 'rush') return true;
    const dist = Math.hypot(d.x - qb.x, d.z - qb.z);
    if (sim.toLocal(d.x, d.z).down > 6 || dist > 11) return false;
    const closing = ((qb.x - d.x) * d.vx + (qb.z - d.z) * d.vz) / (dist || 1);
    if (sim.isHumanControlled(d) && closing > 2) return true; // the user's blitzer
    if (sim.t > 0.25 && closing < 0.5) return false; // he only showed blitz: he's backing out
    return sim.toLocal(d.x, d.z).down < 2.5 && dist < 9;
  });
  const taken = new Map();
  // Keep blockers already engaged on their man.
  for (const b of blockers) if (b.engagement && b.engagement.b === b) { b.task.target = b.engagement.d.id; taken.set(b.engagement.d.id, b); }
  // A back / TE kept in for the man who walked up (readCreep) stays on him.
  for (const b of blockers) if (b.task.creep && !taken.has(b.task.creep === true ? b.task.target : -1)) {
    const d = sim.players[b.task.target];
    if (d && d.state === 'active') taken.set(d.id, b); else b.task.creep = false;
  }
  const free = blockers.filter((b) => !(b.engagement && b.engagement.b === b) && !b.task.creep);
  for (const b of free) b.task.target = undefined;
  // Slide protection: the line works one gap toward the call, so the backs pick up the other edge.
  const slide = sim.offPlay.prot === 'left' ? -1.9 : sim.offPlay.prot === 'right' ? 1.9 : sim.creepSlide || 0;
  const lat = (p) => sim.toLocal(p.x, p.z).lat, mid = sim.toLocal(sim.losX, sim.ballZ).lat;
  // The line first, in order from left to right: a tackle has the end outside him and a guard the man inside, never crossed (nearest
  // man first gave wide ends to a guard or the center: they were on the QB in 1.4 s on a third of 4-man rushes). More of them than
  // linemen: down linemen and real rushers before men who may only be showing, then inside out.
  const line = free.filter((b) => OL.includes(b.slot)).sort((a, c) => lat(a) - lat(c));
  const front = (d) => (/^([LR]E|[LR]?DT|NT)$/.test(d.slot) && !(sim.t > 0.25 && d.task?.type !== 'rush') ? 0 : d.task?.type === 'rush' && sim.t > 0.25 ? 4 : 8) + Math.abs(lat(d) - mid);
  const men = threats.filter((d) => !taken.has(d.id)).sort((a, c) => front(a) - front(c)).slice(0, line.length).sort((a, c) => lat(a) - lat(c));
  for (const [b, d] of inOrder(line, men, (b, d) => Math.abs(lat(b) + slide - lat(d)))) { b.task.target = d.id; taken.set(d.id, b); }
  // Blitz pickup: more real rushers than blockers, and a back still beside the QB sees it (awareness, asked once): he stays in.
  if (sim.t < 0.5 && !sim.kick && !sim.offPlay.screen) {
    const extra = threats.filter((d) => !taken.has(d.id) && d.task?.type === 'rush').length - free.filter((b) => b.task.target === undefined && !OL.includes(b.slot)).length;
    const back = extra > 0 && sim.players.find((p) => p.team === sim.possTeam && BACKS.has(p.pos) && p.task?.type === 'route' && p.pickup === undefined && Math.hypot(p.x - qb.x, p.z - qb.z) < 4.5);
    if (back) { back.pickup = sim.rng.next() < 0.3 + sim.R(back, 'awareness') * 0.007; if (back.pickup) { back.task = { type: 'pass_block', plan: 'stay' }; free.push(back); } }
  }
  // Backs and tight ends: closest pairs first (and any lineman left over).
  const pairs = [], used = new Set(line.filter((b) => b.task.target !== undefined));
  for (const b of free) for (const d of threats) {
    if (used.has(b) || taken.has(d.id)) continue;
    const ol = OL.includes(b.slot);
    let cost = Math.hypot(b.x - d.x, b.z - d.z);
    if (!ol) cost += 1.5;
    // Blockers prefer the man on their side of the center.
    cost += Math.abs(sim.toLocal(b.x, b.z).lat + (ol ? slide : 0) - sim.toLocal(d.x, d.z).lat) * 0.6;
    pairs.push({ b, d, cost });
  }
  pairs.sort((a, c) => a.cost - c.cost);
  for (const pr of pairs) {
    if (used.has(pr.b) || taken.has(pr.d.id)) continue;
    used.add(pr.b);
    taken.set(pr.d.id, pr.b);
    pr.b.task.target = pr.d.id;
  }
}

function passBlock(sim, p) {
  const scr = sim.offPlay.screen;
  // Designed screen: the releasing linemen sell pass protection for a beat, then let their man go and set up a wall
  // in front of the screen target.
  if (scr && (scr.release || []).includes(p.slot) && sim.t > (scr.releaseAt ?? 0.75) && !sim.passThrown) { releaseToScreen(sim, p, scr); return; }
  const qb = sim.bySlot(sim.offIdx, 'QB');
  // A completed pass: a free pass blocker turns and jogs after it, staying 7+ yds back (as an escort he ran into his own
  // runner and cost ~3 points a game); standing in his set like a statue looked cheap.
  const cc = sim.passThrown && !p.engagement && sim.carrier();
  if (cc && cc.team === p.team && cc !== qb) {
    const dx = cc.x - p.x, dz = cc.z - p.z, d = Math.hypot(dx, dz);
    if (d > 7) seek(p, cc.x - dx / d * 7, cc.z - dz / d * 7, 0.6, 2); else stop(p);
    return;
  }
  const tgt = p.task.target !== undefined ? sim.players[p.task.target] : null;
  if (!p.task.home) {
    const l = sim.toLocal(p.x, p.z);
    p.task.home = sim.toWorld(Math.min(l.down - 1.2, -1.5), l.lat * 1.1);
  }
  // Pick up a free rusher (UPDATE 5.1: a defender who loops wide around the line had a free run at the QB): a blocker
  // whose man is taken (or gone) takes the nearest unblocked rusher closing on the quarterback.
  // His man isn't coming (dropped into coverage, spying) when he isn't rushing and isn't closing on the QB.
  // (A rusher = assigned to rush, or simply closing on the QB fast: a user-controlled defender keeps his coverage task.)
  const coming = (d) => ['rush', 'pursue'].includes(d.task?.type) || (qb && ((qb.x - d.x) * d.vx + (qb.z - d.z) * d.vz) / (Math.hypot(qb.x - d.x, qb.z - d.z) || 1) > 2.5);
  const idle = tgt && !coming(tgt) && Math.hypot(tgt.x - qb?.x, tgt.z - qb?.z) > 3.5;
  if (qb && (!tgt || tgt.engagement || tgt.state !== 'active' || idle) && sim.t > 0.35 && !sim.passThrown) {
    let best = null, bd = 4.5;
    for (const d of sim.players) {
      if (d.team === p.team || d.engagement || d.state !== 'active' || d.noEngageT > 0 || !coming(d)) continue;
      if ((sim.toLocal(d.x, d.z).down - sim.toLocal(qb.x, qb.z).down) < 0.5 || Math.hypot(d.x - qb.x, d.z - qb.z) > 9) continue; // still in front of the QB
      const taken = sim.players.some((o) => o !== p && o.team === p.team && o.task?.type === 'pass_block' && o.task.target === d.id && !o.engagement);
      const dd = Math.hypot(d.x - p.x, d.z - p.z) + (taken ? 3 : 0);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (best && best !== tgt) { p.task.target = best.id; return passBlock(sim, p); }
  }
  if (tgt && qb && !tgt.engagement) {
    let ux = qb.x - tgt.x, uz = qb.z - tgt.z;
    const ul = Math.hypot(ux, uz) || 1;
    // Cut him off: the spot on his path to the QB nearest this blocker. Aimed at his chest, a blocker chased a wide rusher's back and never touched him.
    const along = clamp(((p.x - tgt.x) * ux + (p.z - tgt.z) * uz) / ul, 0.9, Math.max(0.9, ul - 1));
    const px = tgt.x + (ux / ul) * along, pz = tgt.z + (uz / ul) * along;
    // Never chase past the line of scrimmage.
    const lx = sim.losX - sim.dir * 0.3;
    const cx = sim.dir > 0 ? Math.min(px, lx) : Math.max(px, lx);
    // A man looping outside of him: kick-slide at full speed to stay in front of him.
    const wide = Math.abs(sim.toLocal(tgt.x, tgt.z).lat - sim.toLocal(p.x, p.z).lat) > 1.2;
    seek(p, cx, pz, wide ? 1 : 0.85, 0.5);
    p.face = { x: tgt.x, z: tgt.z };
  } else {
    // Max protect: nobody to block → help on the nearest rusher a teammate is already blocking (a double team),
    // from the QB's side of him. (Always doing it made the pocket far too safe: holdBall ~6.6 s.)
    let help = null, hd = 3.5;
    if (qb && sim.offPlay.protKey === 'max') for (const o of sim.players) {
      const e = o.engagement;
      if (o.team !== p.team || o === p || !e || e.b !== o || e.helpers.length || e.mode === 'run') continue;
      const dd = Math.hypot(e.d.x - p.x, e.d.z - p.z);
      if (dd < hd) { hd = dd; help = e.d; }
    }
    if (help) {
      const ux = qb.x - help.x, uz = qb.z - help.z, ul = Math.hypot(ux, uz) || 1;
      seek(p, help.x + (ux / ul) * 0.8, help.z + (uz / ul) * 0.8, 0.7, 0.3);
      p.face = { x: help.x, z: help.z };
    } else if (qb && BACKS.has(p.pos) && sim.offPlay.protKey !== 'max' && !sim.passThrown) {
      backProtect(sim, p, qb);
    } else {
      seek(p, p.task.home.x, p.task.home.z, 0.5, 0.8);
      p.face = { x: p.x + sim.dir * 10, z: p.z };
    }
  }
}

const BACKS = new Set(['HB', 'FB']);
const STAY_IN = 0.6; // share of backs who stay in all play (the rest chip-and-release or check-release)

/**
 * A back kept in to protect with nobody coming (Dec 2026, the owner: "running backs don't do anything while blocking"; they
 * stood still a third of the time): he scans from his spot, then chips the nearest rusher a lineman is blocking (a shove from
 * the QB's side that slows him) and releases into the flat as a checkdown; with nobody to chip he check-releases at ~1.3 s.
 */
function backProtect(sim, p, qb) {
  const t = p.task;
  // (blocking.js may still fold him into a double team when he drifts onto one: that's a chip that sticks.)
  // His job for the play, rolled once: stay in and keep working the whole way, chip then release, or check-release.
  if (t.plan === undefined) { const r = sim.rng.next(); t.plan = r < STAY_IN ? 'stay' : r < STAY_IN + 0.25 ? 'chip' : 'release'; t.chipDone = t.plan !== 'chip'; }
  if (!t.chipDone && sim.t > 0.45) {
    let best = null, bd = 4.2;
    for (const o of sim.players) {
      const e = o.engagement;
      if (o.team !== p.team || o === p || !e || e.b !== o || e.mode === 'run' || e.d.state !== 'active') continue;
      const dd = Math.hypot(e.d.x - p.x, e.d.z - p.z);
      if (dd < bd) { bd = dd; best = e.d; }
    }
    if (best) {
      const ux = qb.x - best.x, uz = qb.z - best.z, ul = Math.hypot(ux, uz) || 1;
      seek(p, best.x + (ux / ul) * 0.75, best.z + (uz / ul) * 0.75, 0.85, 0.3);
      p.face = { x: best.x, z: best.z };
      if (bd < 1.15) { // the chip: a shove that knocks him back a step
        best.vx *= 0.35; best.vz *= 0.35;
        t.chipDone = true; t.chipAt = sim.t; p.chipT = sim.t; // (chipT: the renderer's punch pose, K15)
        sim.emit('chip', { player: p.id, rusher: best.id });
      }
      if (sim.t < 1.6) return;
      t.chipDone = true; t.chipAt = sim.t; // never got there: release anyway
    }
  }
  const releaseAt = t.plan === 'stay' ? Infinity : t.chipAt !== undefined ? t.chipAt + 0.25 : 1.3;
  if (sim.t >= releaseAt) {
    const side = Math.sign(sim.toLocal(p.x, p.z).lat) || (p.id % 2 ? 1 : -1);
    p.task = sim.makeRoute(p, side > 0 ? 'flat_r' : 'flat_l');
    p.task.checkdown = true;
    return;
  }
  // Scanning: slide to mirror the nearest unblocked defender in front (a backer who might come), stepping up into the
  // pocket, eyes on him; nobody there = he steps up beside the QB.
  const hl = sim.toLocal(t.home.x, t.home.z);
  let threat = null, td = 9;
  for (const d of sim.players) {
    if (d.team === p.team || d.engagement || d.state !== 'active') continue;
    const dl = sim.toLocal(d.x, d.z);
    if (dl.down < -0.5 || dl.down > 8) continue;
    const dd = Math.hypot(d.x - qb.x, d.z - qb.z);
    if (dd < td) { td = dd; threat = d; }
  }
  const step = Math.min(0.3, sim.t * 0.4);
  if (threat) {
    const lat = clamp(sim.toLocal(threat.x, threat.z).lat * 0.5, hl.lat - 1, hl.lat + 1);
    const w = sim.toWorld(hl.down + step, lat);
    seek(p, w.x, w.z, 0.55, 0.25);
    p.face = { x: threat.x, z: threat.z };
  } else {
    const w = sim.toWorld(hl.down + step, hl.lat);
    seek(p, w.x, w.z, 0.5, 0.25);
    p.face = { x: p.x + sim.dir * 10, z: p.z };
  }
}

// ---------- Run blocking ----------
function runBlock(sim, p) {
  const t = p.task;
  const play = sim.offPlay;
  const side = play.run?.side || 1;
  if (!t.drive) {
    const w = sim.toWorld(1, side * 0.45);
    const dx = w.x - sim.losX, dz = w.z - sim.ballZ;
    const l = Math.hypot(dx, dz);
    t.drive = { x: dx / l, z: dz / l };
  }
  if ((t.pull || t.slice !== undefined) && !t.pulled) {
    const l0 = sim.toLocal(p.x, p.z);
    const hole = sim.toWorld(-1.2, t.slice ?? play.run.aim[1]); // a slice man crosses behind the line to the spot he is drawn to
    if (!t.pullPt) t.pullPt = hole;
    const d = seek(p, t.pullPt.x, t.pullPt.z, 0.9, 0.3);
    if (d < 1 || sim.t > (t.slice !== undefined ? 1.8 : 1.4) || l0.down > 0) t.pulled = true;
    return;
  }
  const cur = t.target !== undefined ? sim.players[t.target] : null;
  if (!validTarget(sim, cur) || (cur.engagement && cur.engagement.b !== p)) t.target = pickRunTarget(sim, p, t.slice !== undefined ? -side : side);
  // A free man at his elbow comes before one he can't reach (he used to run past him after a far target, or after nobody).
  const gap = (q) => Math.hypot(q.x - p.x, q.z - p.z);
  if (sim.t > 0.5 && (t.target === undefined || gap(sim.players[t.target]) > 2.5)) {
    let bd = 2.5;
    for (const q of sim.players) {
      if (!validTarget(sim, q) || q.engagement || q.state !== 'active' || gap(q) >= bd) continue;
      if (sim.players.some((o) => o !== p && o.team === p.team && !o.engagement && o.task?.target === q.id)) continue;
      bd = gap(q); t.target = q.id;
    }
  }
  const d = t.target !== undefined ? sim.players[t.target] : null;
  if (d) {
    // Approach from the ball's side so we seal the defender away from the hole.
    let ax = d.x - t.drive.x * 0.5, az = d.z - t.drive.z * 0.5;
    // CE4: outside zone, the front-side lineman reaches: steps wide to get outside the defender's shoulder.
    if (play.run?.scheme === 'zone' && Math.abs(play.run.aim?.[1] ?? 0) >= 3 && !t.pull && sim.toLocal(p.x, p.z).lat * side > 1) { // playside of the center only
      const l = sim.toLocal(d.x, d.z), w = sim.toWorld(l.down - 0.3, l.lat + side * 0.8);
      ax = w.x; az = w.z;
    }
    seek(p, ax, az, 0.9, 0.3);
    p.face = { x: d.x, z: d.z };
  } else if (t.pulled) { // ND6: a puller with nobody to kick out turns up through the hole and leads
    const w = sim.toWorld(Math.max(2, sim.toLocal(p.x, p.z).down + 2), play.run?.aim?.[1] ?? 0);
    seek(p, w.x, w.z, 0.9, 0.5);
  } else {
    const c = sim.carrier(), cl = c && c.team === p.team && sim.toLocal(c.x, c.z); // OD7: trail the run downfield, don't stand at 3 yds
    const w = cl && cl.down > 3 ? sim.toWorld(cl.down - 2, cl.lat) : sim.toWorld(3, sim.toLocal(p.x, p.z).lat + side);
    seek(p, w.x, w.z, 0.6, 1);
  }
}

function validTarget(sim, d) {
  return d && d.team !== sim.possTeam && d.state !== 'down';
}

function pickRunTarget(sim, p, side) {
  const me = sim.toLocal(p.x, p.z);
  const claimed = new Set();
  for (const q of sim.players) if (q !== p && q.team === sim.possTeam && q.task?.target !== undefined) claimed.add(q.task.target);
  const wide = Math.abs(sim.offPlay.run?.aim?.[1] ?? 0) >= 5; // a wide run: the end man is his even lined up 3+ yds outside (he used to come in free)
  let best, bs = 1e9;
  for (const d of sim.players) {
    if (d.team === sim.possTeam || d.state === 'down' || claimed.has(d.id) || d.engagement) continue;
    const l = sim.toLocal(d.x, d.z);
    if (l.down < -1 || l.down > 10) continue;
    const second = l.down > 2.5; // linebackers / box safeties
    const latOff = (l.lat - me.lat) * side; // positive = playside of me
    if (latOff < (second ? -4 : -1.6) || latOff > (second ? 6 : wide ? 4.5 : 3.2)) continue;
    let s = Math.hypot(l.lat - me.lat - side * 0.6, (l.down - me.down) * 0.7);
    // CE5: a puller who has come around kicks out the first man outside the hole (the end / outside backer).
    if (p.task.pulled) s = Math.abs(l.lat - (p.task.slice ?? (sim.offPlay.run?.aim?.[1] ?? 0) + side * 1.8)) + Math.abs(l.down - 1) * 0.5;
    // JD8: on gap runs the playside tackle down-blocks: he takes the first man inside him (the puller kicks out the end)
    else if (sim.offPlay.run?.scheme === 'gap' && (p.slot === 'RT' || p.slot === 'LT') && me.lat * side > 1.5 && !second) s = Math.abs(l.lat - (me.lat - side * 1.3)) + Math.abs(l.down - 1) * 0.5;
    if (second) s += 1.5;
    else if (wide && !p.task.pulled && (p.slot === 'RT' || p.slot === 'LT') && me.lat * side > 1.5 && latOff > -0.3) s -= 3; // the play-side tackle takes the end before any backer
    if (s < bs) { bs = s; best = d.id; }
  }
  return best;
}

function stalk(sim, p) {
  // Receivers block the nearest defensive back in front of them.
  const scr = sim.offPlay.screen && sim.bySlot(sim.possTeam, sim.offPlay.screen.target);
  let best = null, bd = 14;
  for (const d of sim.players) {
    if (d.team === sim.possTeam || d.state === 'down') continue;
    if (!['LCB', 'RCB', 'NB', 'FS', 'SS', 'DB'].includes(d.slot) && !(scr && d.task?.type !== 'rush' && !d.engagement)) continue;
    // On a screen the men out there split the defenders nearest the catch between them.
    if (scr && sim.players.some((q) => q !== p && q.team === p.team && q.task?.type === 'stalk' && q.task.target === d.id && Math.hypot(d.x - q.x, d.z - q.z) < Math.hypot(d.x - p.x, d.z - p.z))) continue;
    const dist = Math.hypot(d.x - p.x, d.z - p.z) + (scr ? 0.6 * Math.hypot(d.x - scr.x, d.z - scr.z) : 0);
    if (dist < bd) { bd = dist; best = d; }
  }
  if (best) {
    p.task.target = best.id;
    const c = sim.carrier();
    const ref = scr && c?.slot === 'QB' ? scr : c || scr || { x: sim.losX, z: sim.ballZ };
    let ux = ref.x - best.x, uz = ref.z - best.z;
    const ul = Math.hypot(ux, uz) || 1;
    seek(p, best.x + (ux / ul) * 0.9, best.z + (uz / ul) * 0.9, bd > 3 ? 0.8 : 0.6, 0.6);
    p.face = { x: best.x, z: best.z };
  } else stop(p);
}

// ---------- Routes ----------
/**
 * Option route at the top of the stem: read the nearest coverage defender. Inside leverage (he's between me and the
 * ball) → break out; outside leverage → break in; playing off (4+ yds away, not closing) → sit in front of him.
 * Smarter route runners read it right more often (else a coin flip).
 */
function optionBreak(sim, p, t) {
  t.broke = true;
  let near = null, nd = 99;
  for (const d of sim.players) {
    if (d.team === p.team || d.state !== 'active' || d.engagement) continue;
    const dd = Math.hypot(d.x - p.x, d.z - p.z);
    if (dd < nd) { nd = dd; near = d; }
  }
  const pl = sim.toLocal(p.x, p.z);
  const out = Math.sign(pl.lat || 1);
  let read = 'sit';
  if (near && nd < 4) {
    const nl = sim.toLocal(near.x, near.z);
    read = (nl.lat - pl.lat) * out < 0 ? 'out' : 'in'; // defender inside of me → break out
  }
  const smart = 0.55 + sim.R(p, 'routeRunning') * 0.0045 + sim.R(p, 'awareness') * 0.001;
  if (sim.rng.next() > smart) read = ['in', 'out', 'sit'][Math.floor(sim.rng.next() * 3)];
  const deep = ROUTES[t.name].option === 'deep';
  const pts = read === 'out' ? [[deep ? -1.5 : -0.5, out * 10]] : read === 'in' ? [[deep ? 0 : 0.5, -out * 11]] : [[-1.3, 0]];
  t.brokeAt = sim.t;
  t.pts = [...t.pts.slice(0, t.idx), ...pts.map(([dd, ll]) => sim.toWorld(pl.down + dd, pl.lat + ll))];
  if (read === 'sit') t.end = 'settle';
  else { const a = t.pts[t.pts.length - 1]; const ux = a.x - p.x, uz = a.z - p.z, ul = Math.hypot(ux, uz) || 1; t.pts.push({ x: a.x + (ux / ul) * 30, z: a.z + (uz / ul) * 30 }); }
  t.optionRead = read;
  sim.emit('optionRoute', { player: p.id, read });
}

/**
 * Scramble drill: the QB still has the ball and the route is over, or he has left the pocket. Short men turn upfield, middle ones run
 * with him toward his sideline, deep ones come back to it; with the QB standing still each man slides to the grass away from his cover man.
 * Each picks a spot and runs to it at speed, then picks again.
 */
function scrambleDrill(sim, p, qb) {
  const t = p.task, me = sim.toLocal(p.x, p.z), q = sim.toLocal(qb.x, qb.z);
  const pm = sim.playmaker; // a human QB's LT + RS flick: everyone breaks toward that side for 3 s
  if (pm && sim.t - pm.t < 3) { t.spot = null; seek(p, p.x + pm.x * 7, clamp(p.z + pm.z * 7, -25, 25), 1, 0.8); return; }
  const vLat = sim.toLocal(qb.x + qb.vx, qb.z + qb.vz).lat - q.lat, roll = Math.abs(vLat) > 2 ? Math.sign(vLat) : Math.abs(q.lat) > 5 ? Math.sign(q.lat) : 0;
  if (!t.spot || sim.t > t.spotT || t.spotRoll !== roll || Math.hypot(t.spot.x - p.x, t.spot.z - p.z) < 1) {
    let near = null, nd = 7;
    for (const d of sim.players) {
      const dd = d.team === p.team || d.state !== 'active' ? 99 : Math.hypot(d.x - p.x, d.z - p.z);
      if (dd < nd) { nd = dd; near = d; }
    }
    const dl = near && sim.toLocal(near.x, near.z), away = near ? Math.sign(me.lat - dl.lat || -me.lat || 1) : 0;
    let down = me.down, lat = me.lat;
    if (!roll) { lat += away * 5; down += me.down < 7 ? 2 : me.down > 16 ? -4 : near && dl.down > me.down ? -2 : 1; }
    else if (me.down < 6 && Math.abs(me.lat - q.lat) < 14) { down += 11; lat += roll * 4; }
    else if (me.down > 17) { down -= 7; lat += roll * 5; }
    else { lat += roll * 9; down += near && dl.down > me.down ? -2 : 2; }
    if (Math.abs(lat) > 24.5) { lat = Math.sign(lat) * 24.5; down += me.down > 12 ? -5 : 4; } // out of room: up or back along the sideline
    t.spot = sim.toWorld(Math.max(2, down), lat); t.spotT = sim.t + 1.3; t.spotRoll = roll;
    t.spot.x = clamp(t.spot.x, -58.5, 58.5);
  }
  seek(p, t.spot.x, t.spot.z, 0.95, 0.4);
}

/** Is the QB still holding the ball behind the line, looking to throw? */
function qbExtending(sim, qb) {
  if (!qb || sim.passThrown || sim.ball.state !== 'held' || sim.ball.carrier !== qb.id) return false;
  if (sim.toLocal(qb.x, qb.z).down > 0) return false; // he's past the line: a runner now
  return true;
}

function route(sim, p) {
  const t = p.task;
  // Route run (or sitting in a void) while the QB extends the play: keep working to get open.
  const qbX = sim.bySlot(sim.offIdx, 'QB'), moving = qbX && Math.hypot(qbX.vx, qbX.vz) > 2.2;
  const broke = moving && !sim.offPlay.boot && sim.t > 1.8 && Math.abs(sim.toLocal(qbX.x, qbX.z).lat) > 5; // he has left the pocket: the drawn route is off
  if (qbX && (t.done || t.drill || broke || sim.t - (t.settledT ?? sim.t) > (moving ? 0.6 : 2)) && qbExtending(sim, qbX)) { t.drill = true; scrambleDrill(sim, p, qbX); return; }
  if (t.done) { stop(p); return; }
  if (t.settled) {
    // Sit in the void and face the QB, sliding away from the closest defender.
    const qb = sim.bySlot(sim.offIdx, 'QB');
    if (qb) p.face = { x: qb.x, z: qb.z };
    const sp = t.pts[t.pts.length - 1];
    let az = 0;
    for (const d of sim.players) {
      if (d.team === p.team || d.state === 'down') continue;
      const dz = p.z - d.z, dd = Math.hypot(p.x - d.x, dz);
      if (dd < 3 && dd > 1e-3) az += (dz / dd) * (3 - dd);
    }
    seek(p, sp.x, clamp(sp.z + az * 0.8, sp.z - 2, sp.z + 2), 0.4, 1);
    return;
  }
  const target = t.pts?.[t.idx];
  if (!target) { t.done = true; stop(p); return; }
  const dx = target.x - p.x, dz = target.z - p.z;
  const d = Math.hypot(dx, dz);
  // A break: he sinks his hips just in time to be at the corner's speed (the sharper the turn, the slower; better route runners keep
  // more), then plants (integrate `cut`) and leaves on the new line at once instead of rounding it off.
  let frac = 1, near = 0.6;
  const next = t.pts[t.idx + 1], rte = sim.R(p, 'routeRunning');
  if (next && d < 4) {
    const bx = next.x - target.x, bz = next.z - target.z, half = (1 - (dx * bx + dz * bz) / ((d || 1) * (Math.hypot(bx, bz) || 1))) / 2; // sin^2 of half the turn
    if (half > 0.08) {
      const vb = p.maxSpeed * Math.max(0.18, 1 - half * (1.45 - rte * 0.005));
      frac = Math.min(1, Math.sqrt(vb * vb + 2 * p.accel * 1.3 * Math.max(0, d - 0.3)) / p.maxSpeed);
      near = 0.35;
    }
  }
  if (sim.t < (t.cutT || 0)) p.cut = 1.1 + rte * 0.01;
  if (!next && t.end === 'settle') frac = Math.min(frac, 0.7);
  seek(p, target.x, target.z, frac, next || t.end === 'continue' ? 0.01 : 1.2);
  if (d < near) {
    t.idx++;
    if (near < 0.6) { t.cutT = sim.t + 0.22; p.cut = 1.1 + rte * 0.01; }
    if (t.idx === DOUBLE_MOVE[t.name?.replace(/_[lr]$/, '')]) p.dblT = sim.t; // HA7: the second break of a double move
    if (ROUTES[t.name]?.option && !t.broke && t.idx >= t.pts.length - 1) { optionBreak(sim, p, t); return; }
    if (t.idx >= t.pts.length) {
      if (t.end === 'settle') { t.settled = true; t.settledT = sim.t; }
      else { t.done = true; stop(p); }
    }
  }
}

const DOUBLE_MOVE = { out_up: 2, zig: 1 };

function catchBall(sim, p) {
  const b = sim.ball;
  if (b.state !== 'air' || !b.target) { p.task.type = p.task.pts ? 'route' : (p.task.prevType || 'route'); if (!p.task.pts && p.task.type === 'route') p.task.done = true; return; } // a blocker thrown to goes back to his own task
  // Time the run to meet the ball: arrive as it does, settle under it if early.
  const dx = b.target.x - p.x, dz = b.target.z - p.z;
  const d = Math.hypot(dx, dz);
  const left = Math.max(0.05, b.T - b.t);
  const v = d < 0.3 ? 0 : Math.min(p.maxSpeed * p.speedCap, (d / left) * 1.15 + 0.5);
  p.desired.x = d > 1e-3 ? (dx / d) * v : 0;
  p.desired.z = d > 1e-3 ? (dz / d) * v : 0;
  p.face = { x: b.x, z: b.z };
}

// ---------- After the catch / handoff ----------
function releaseToScreen(sim, p, scr) {
  const tgt = sim.bySlot(sim.offIdx, scr.target);
  if (!tgt) return;
  const i = scr.release.indexOf(p.slot), n = scr.release.length;
  // Where he'll catch it: the end of his screen route (else where he is now).
  const end = tgt.task?.pts?.length ? tgt.task.pts[tgt.task.pts.length - 1] : tgt;
  const tl = sim.toLocal(end.x, end.z);
  const out = Math.sign(tl.lat || 1);
  // Spread the wall across the target's path: inside, in front, outside.
  const lat = tl.lat + (i - (n - 1) / 2) * 3.2 - out * 1.2;
  p.task = { type: 'screen_wall', spot: sim.toWorld(Math.max(1, tl.down + 2.5 + (i % 2) * 1.5), lat) };
  sim.emit('screenRelease', { player: p.id });
}

/** A released lineman: get to his spot; once the screen is caught he leads like an escort. */
function screenWall(sim, p) {
  const c = sim.carrier();
  if (c && c.team === p.team && sim.ballLiveRun) { p.task = { type: 'escort', wall: true }; escort(sim, p); return; }
  if (seek(p, p.task.spot.x, p.task.spot.z, 0.85, 0.5) < 0.6) p.face = { x: p.x + sim.dir * 10, z: p.z };
}

function escort(sim, p) {
  const c = sim.carrier();
  if (!c) { stop(p); return; }
  // Last gasp: a couple of teammates trail the ball carrier for a lateral instead of blocking.
  if (sim.cfg.lastGasp && p.id % 3 === 0 && c.team === p.team && Math.hypot(c.x - p.x, c.z - p.z) < 14) {
    const td = sim.teamDir(c.team);
    const side = p.id % 2 ? 1 : -1;
    seek(p, c.x - td * 3, c.z + side * 4, 1, 0.3);
    return;
  }
  if (p.slot === 'QB' && p.team === sim.offIdx && sim.possTeam === sim.offIdx) {
    // He trails the play at a walk, ~9 yds behind the ball (standing frozen where he threw it looked like a statue).
    const td = sim.teamDir(c.team);
    seek(p, (c.x - p.x) * td > 9 ? c.x - td * 9 : p.x, p.z + (c.z - p.z) * 0.3, 0.3, 2);
    return;
  }
  const claimed = new Set();
  for (const q of sim.players) if (q !== p && q.team === p.team && q.task?.type === 'escort' && q.task.target !== undefined) claimed.add(q.task.target);
  let best = null, bs = 1e9;
  for (const d of sim.players) {
    if (d.team === p.team || d.state === 'down' || d.engagement) continue;
    const dc = Math.hypot(d.x - c.x, d.z - c.z);
    const dp = Math.hypot(d.x - p.x, d.z - p.z);
    if (dc > 14 || dp > dc + 2) continue;
    const s = dp + dc * 0.5 + (claimed.has(d.id) ? 6 : 0);
    if (s < bs) { bs = s; best = d; }
  }
  if (best) {
    p.task.target = best.id;
    let ux = c.x - best.x, uz = c.z - best.z;
    const ul = Math.hypot(ux, uz) || 1;
    seek(p, best.x + (ux / ul) * 0.8, best.z + (uz / ul) * 0.8, 0.95, 0.3);
  } else {
    p.task.target = undefined;
    const td = sim.teamDir(c.team);
    // A turnover return: nobody to block yet, so form a convoy in lanes ahead of the ball (alternating sides, a
    // couple of yards apart), rather than just jogging along.
    if (c.team !== sim.offIdx) {
      const k = (p.id % 4) - 1.5;
      seek(p, c.x + td * (3 + Math.abs(k) * 1.5), c.z + k * 3.2, 1, 1);
      return;
    }
    seek(p, c.x + td * 4, c.z + (p.z > c.z ? 3 : -3), 0.8, 2);
  }
}
