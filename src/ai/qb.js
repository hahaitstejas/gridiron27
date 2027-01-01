import { clamp } from '../core/math.js';
import { flightTime, predictPos, pressureOn, startThrow, maxThrowDist } from '../sim/passing.js';
import { pumpFake } from '../sim/human.js';

/** Rate how open a receiver will be when a throw arrives. Higher is better (yards of separation-ish). */
const CK = 2.6, CKW = 1.6;
export function evaluateTarget(sim, qb, r, kind = 'bullet') {
  const thp = sim.R(qb, 'throwPower');
  // An option route: the QB waits to see which way he breaks (just after the break he's throwing on time).
  if (r.task?.type === 'route' && /^option/.test(r.task.name) && (!r.task.broke || sim.t - r.task.brokeAt < 0.25)) return { score: -9, pred: { x: r.x, z: r.z }, T: 0.5, dist: 0 };
  let pred = { x: r.x, z: r.z };
  let T = 0.5;
  for (let i = 0; i < 3; i++) {
    T = flightTime(Math.hypot(pred.x - qb.x, pred.z - qb.z), kind, thp);
    pred = predictPos(sim, r, T);
  }
  const dist = Math.hypot(pred.x - qb.x, pred.z - qb.z);
  if (dist > maxThrowDist(thp) * 0.95) return { score: -9, pred, T, dist };
  // For each defender: yards still between him and the catch point once the ball arrives,
  // assuming he reacts in ~0.3s and runs flat out. Negative = he gets there first.
  let sep = 99, sep2 = 99;
  let lane = 0;
  // A disguised safety still rotating: the QB reads the shell he was shown and underrates how far that safety
  // can get (less so with awareness, and less as the rotation finishes).
  // A delayed rotation (defense.js `rotateHold`) starts the fade only once the safeties move.
  const rt = sim.t - (sim.disguise?.hold || 0);
  const fool = sim.disguise && rt < 1.6 ? clamp(0.5 - (sim.R(qb, 'awareness') - 65) * 0.012, 0.1, 0.5) * Math.min(1, 1 - rt / 1.6) : 0;
  const lx = pred.x - qb.x, lz = pred.z - qb.z;
  const ll = Math.hypot(lx, lz) || 1;
  for (const d of sim.players) {
    if (d.team === qb.team || d.state === 'down') continue;
    // Matches the defense: ~0.2s read, full-speed break, ~1.2 yd reach at the catch.
    const close = d.maxSpeed * Math.max(0, T - 0.2) * (d.engagement ? 0.2 : 1) * (d.disguised ? 1 - fool : 1) + 1.2;
    let s = Math.hypot(d.x - pred.x, d.z - pred.z) - close;
    // Behind a man who sits down: he shields the ball from him (passing.js boxedOut).
    if (r.task?.settled) s += 1.2 * Math.max(0, ((d.x - pred.x) * lx + (d.z - pred.z) * lz) / ll / (Math.hypot(d.x - pred.x, d.z - pred.z) || 1));
    if (s < sep) { sep2 = sep; sep = s; } else if (s < sep2) sep2 = s;
    // Defenders sitting in the throwing lane.
    const proj = ((d.x - qb.x) * lx + (d.z - qb.z) * lz) / ll;
    if (proj > 2 && proj < ll - 1.5) {
      const off = Math.abs((d.x - qb.x) * lz - (d.z - qb.z) * lx) / ll;
      const h = kind === 'lob' ? 0.4 : 1;
      if (off < 1.3) lane += (1.3 - off) * h * (d.engagement ? 0.3 : 1);
    }
  }
  // ED9: a low-awareness QB misses the second man (the safety over the top) and throws into double coverage.
  const s2 = Math.min(sep2, 4), blind = clamp((70 - sim.R(qb, 'awareness')) * 0.025, 0, 0.6);
  sep += (s2 + (4 - s2) * blind) * 0.25;
  const gain = (pred.x - sim.losX) * sim.dir;
  let score = sep - lane * 1.6 + clamp(gain, -5, 30) * 0.04;
  // Early on he looks for the chunk behind the backers before the check-down, and a 35-yard heave has to be wide open (pro mix by air yards: 17 / 47 / 21 / 12%).
  if (sim.t < 2.6) score += gain >= 9 && gain <= 22 ? 1.6 : gain < 2 ? -0.3 : 0;
  if (gain > 32) score -= 1;
  if (sim.firstDownX !== null) {
    const past = (pred.x - sim.firstDownX) * sim.dir;
    // On 3rd / 4th down the sticks are the point: a catch short of them usually loses the down.
    const money = sim.down >= 3;
    if (past >= 0) score += money ? 1.3 : 0.4;
    else if (money && past < -1.5) score -= Math.min(1.2, (-past - 1.5) * 0.25);
  }
  if (Math.abs(pred.z) > 25.5) score -= 2;
  // The clock is the enemy (trailing late with no timeouts, or the end of the half): throws near the sideline let the
  // catcher step out; a catch in the middle keeps the clock running (unless it gets a big chunk / a first down's worth).
  if (sim.cfg.sidelinePass && qb.team === sim.offIdx) {
    const wide = Math.abs(pred.z);
    if (wide > 17) score += 0.9; else if (wide < 11 && gain < 15) score -= 0.9;
  }
  // A back who check-released (offense.js backProtect) is the last read: the QB works his routes first.
  if (r.task?.checkdown && sim.t < CK) score -= CKW * (CK - sim.t);
  if (sim.cfg.favor?.id === r.id) score += sim.cfg.favor.bonus; // career: the QB leans on a man who grades well
  return { score, pred, T, dist, gain, lane };
}

const QUICK = new Set(['option', 'slant', 'quick_out', 'hitch', 'flat', 'swing', 'screen', 'rb_screen', 'arrow', 'drag', 'stick', 'sit', 'shallow', 'angle', 'whip']);
const DEEP = new Set(['go', 'fade', 'post', 'corner', 'seam', 'wheel', 'skinny_post', 'out_up', 'deep_out', 'comeback']);

function routeDeveloped(sim, r) {
  const t = r.task;
  if (!t || (t.type !== 'route' && t.type !== 'catch')) return false;
  if (t.settled) return true;
  const minT = QUICK.has(t.name) ? 1.0 : DEEP.has(t.name) ? 2.1 : 1.6;
  return sim.t > minT && t.idx >= 1;
}

/**
 * A short hitch or stop is thrown on time (deep curls that way got picked): the ball leaves about half a second before he sits down and gets there as he turns, while his
 * man is still giving ground. Once he sits everybody drives on him, so by the reach sums above he was never open and the QB held it.
 */
function onTime(sim, r, ev) {
  const k = r.task;
  if (k.type !== 'route' || k.end !== 'settle' || k.settled || k.checkdown || ev.gain < 3 || ev.gain > 8 || ev.lane > 0.3) return false;
  let left = 0, x = r.x, z = r.z;
  for (let i = k.idx; i < k.pts.length; i++) { left += Math.hypot(k.pts[i].x - x, k.pts[i].z - z); x = k.pts[i].x; z = k.pts[i].z; }
  if (left > r.maxSpeed * 0.5) return false;
  const qb = sim.bySlot(sim.offIdx, 'QB'), px = ev.pred.x - qb.x, pz = ev.pred.z - qb.z, pl = Math.hypot(px, pz) || 1;
  return !sim.players.some((d) => { // a man under the throw drives on it and gets there first: he needs more room than one behind it
    const dx = d.x - ev.pred.x, dz = d.z - ev.pred.z, dd = Math.hypot(dx, dz);
    return d.team !== r.team && d.state === 'active' && !d.engagement && d.task?.type !== 'rush' && dd < (dx * px + dz * pz < -0.2 * dd * pl ? 8 : 6.2) * Math.max(0.75, ev.T);
  });
}

export function qbDecide(sim, qb, dt) {
  if (sim.passThrown || sim.pendingThrow || sim.qbCrossed) return;
  // A trick play's script runs first (the flea flicker's pitch back, the double pass's lateral).
  const tr = sim.offPlay.trick;
  if (tr && (tr.type === 'flea' || tr.type === 'double') && !sim.trickReady) return;
  // Career: your man called for it. He gets it as soon as the ball can come out, covered or not.
  const call = sim.ballCall != null ? sim.players[sim.ballCall] : null;
  if (call && call.state === 'active' && sim.t > 0.6 && (qb.task.phase !== 'drop' || pressureOn(sim, qb, true) > 0.55)) {
    startThrow(sim, qb, call, DEEP.has(call.task?.name) && call.task.name !== 'comeback' ? 'lob' : 'bullet');
    return;
  }
  if ((qb._decT = (qb._decT || 0) - dt) > 0) return;
  // Designed screen: wait for the linemen to get out in front (unless he's about to get hit).
  const scr = sim.offPlay.screen;
  const quick = scr && !scr.release?.length && Math.abs(sim.toLocal(0, sim.bySlot(sim.offIdx, scr.target)?.z ?? 0).lat) > 4.5; // to a man split out, no linemen to wait for: out at once
  const scrAt = quick ? 0.6 : scr?.throwAt ?? 1.35;
  if (scr && sim.t < scrAt && pressureOn(sim, qb, true) < 0.55) return;
  qb._decT = 0.1;
  const t = sim.t;
  const awr = sim.R(qb, 'awareness');
  const pressure = pressureOn(sim, qb, true);
  const task = qb.task;
  // Hail Mary: nothing deep ever grades as open, so put it up to the deepest man before the rush gets home.
  if (sim.offPlay.hail && (t > 3.6 || (t > 1 && pressure > 0.4))) {
    const r = sim.players.filter((p) => p.team === qb.team && p !== qb && p.task?.type === 'route' && p.state === 'active').sort((a, b) => (b.x - a.x) * sim.dir)[0];
    if (r) { startThrow(sim, qb, r, 'lob'); return; }
  }
  // Finish the drop before reading (unless the rush forces an early throw).
  // ...a bootleg is read on the move: the roll-out is long and the end on that side is often unblocked.
  if (!quick && (t < 0.55 || (task.phase === 'drop' && !(sim.offPlay.boot && t > 1.1 && pressure > 0.4))) && pressure < 0.7) return;
  // AS3: a double move (out-and-up, zig) gets a pump fake as the receiver makes his first break, once a play.
  if (t > 1.15 && t < 1.6 && sim._pumpT === undefined && pressure < 0.5 && Object.values(sim.offPlay.routes || {}).some((r) => /^(out_up|zig)/.test(r))) { pumpFake(sim, qb); qb._decT = 0.35; return; }
  // Designed screen (Dec 2026): the line has let the rush in on purpose, so it's the screen or nothing: throw it on time
  // unless a defender sits on the target (then wait a beat, and throw it away before the free rushers get there).
  if (scr) {
    const st = sim.bySlot(sim.offIdx, scr.target);
    if (st && st.state === 'active' && (st.task?.type === 'route' || st.task?.type === 'catch')) {
      let near = 9;
      // Rushers going by him on their way to the quarterback don't count: that's the screen working.
      for (const d of sim.players) if (d.team !== qb.team && d.state === 'active' && !d.engagement && d.task?.type !== 'rush') near = Math.min(near, Math.hypot(d.x - st.x, d.z - st.z));
      if (near > 1.4 || t > scrAt + 0.45) {
        if (near > 1.0 || pressure < 0.5) { startThrow(sim, qb, st, 'bullet'); return; }
        startThrow(sim, qb, null, 'throwaway'); return;
      }
      if (pressure > 0.75) { startThrow(sim, qb, null, 'throwaway'); return; }
      return;
    }
  }

  const order = (sim.offPlay.read || []).map((s) => sim.bySlot(sim.offIdx, s)).filter((r) => r && r !== qb);
  for (const p of sim.players) if (p.team === sim.offIdx && p.task?.type === 'route' && !order.includes(p)) order.push(p);
  const readTime = 0.6 - awr * 0.0025;
  // Everybody has sat down (hitches): from here on the windows only close, so the best man gets it now.
  const sat = order.every((r) => r.task?.settled || r.task?.type !== 'route');
  const seen = sat ? order.length : Math.max(1, Math.floor((t - 0.6) / readTime) + 1);
  // Few receivers out (max protect, two-man routes): nobody else is coming open, so he settles sooner.
  const few = order.length <= 3;
  // 4.2: at 2.6 the ball was gone in 2.1 s and rushers who had won never got there (sacks 4%, now 7%).
  let threshold = 4.2 - clamp((t - 1.3) / (few ? 1.6 : 2.4), 0, 1) * 3.30;
  if (pressure > 0.55) threshold = Math.min(threshold, -0.5);
  // IE2: a rusher pushing the pocket up the middle (in his face, inside 3 yds) gets the ball out a beat sooner.
  const ql = sim.toLocal(qb.x, qb.z).lat;
  if (sim.players.some((d) => d.team !== qb.team && d.state === 'active' && d.task?.type === 'rush' && Math.abs(sim.toLocal(d.x, d.z).lat - ql) < 2.5 && Math.hypot(d.x - qb.x, d.z - qb.z) < 3)) threshold -= 0.25;
  const noise = (100 - awr) * 0.02;

  // A free blitzer coming (UPDATE 5.1): an unblocked defender closing fast from within 7 yds that the QB can see — he
  // gets the ball out to his hot read before the rusher arrives instead of waiting to feel him.
  let incoming = false;
  if (awr > 40) for (const d of sim.players) {
    if (d.team === qb.team || d.engagement || d.state !== 'active') continue;
    const dx = qb.x - d.x, dz = qb.z - d.z, dist = Math.hypot(dx, dz);
    if (dist > 7 || dist < 0.5) continue;
    const closing = (dx * d.vx + dz * d.vz) / dist;
    const seen = (-dx * Math.cos(qb.facing) - dz * Math.sin(qb.facing)) / dist > -0.35 || awr > 85;
    // Truly free: no blocker within 2 yds of him; an aware QB spots it more often.
    const blocked = sim.players.some((o) => o.team === qb.team && o !== qb && Math.hypot(o.x - d.x, o.z - d.z) < 2);
    if (closing > 3.5 && seen && !blocked && sim.rng.next() < 0.15 + awr * 0.006) { incoming = true; break; }
  }
  // He saw a man walk up to the line before the snap (offense.js readCreep): once that man comes free, he goes hot at once.
  const cr = sim.creepRead != null ? sim.players[sim.creepRead] : null;
  if (!incoming && cr && !cr.engagement && cr.state === 'active' && t < 2.2) {
    const dx = qb.x - cr.x, dz = qb.z - cr.z, dist = Math.hypot(dx, dz);
    const blocked = sim.players.some((o) => o.team === qb.team && o !== qb && Math.hypot(o.x - cr.x, o.z - cr.z) < 1.6);
    if (dist < 8.5 && !blocked && (dx * cr.vx + dz * cr.vz) / (dist || 1) > 2.5) incoming = true;
  }
  if (incoming || sat) threshold = Math.min(threshold, -0.3);
  const hot = pressure > 0.6 || incoming;
  let pick = null, best = null;
  for (let i = 0; i < order.length; i++) {
    const r = order[i];
    // Under pressure the QB takes his hot read even if the route hasn't broken yet.
    const dev = routeDeveloped(sim, r) || (hot && sim.t > 0.45);
    if (r.state !== 'active' || (!dev && !(r.task?.end === 'settle' && t > 0.8))) continue;
    const deep = r.task && DEEP.has(r.task.name) && r.task.name !== 'comeback';
    const kind = deep ? 'lob' : 'bullet';
    const ev = evaluateTarget(sim, qb, r, kind);
    const s = ev.score + sim.rng.gauss(0, noise);
    if (!pick && i < seen && ((dev && s > threshold) || onTime(sim, r, ev))) pick = { r, kind, s };
    if (!dev) continue;
    if (!best || s > best.s) best = { r, kind, s };
  }
  if (pick) {
    startThrow(sim, qb, pick.r, pick.kind, backShoulder(sim, qb, pick.r));
    return;
  }
  // Clean pocket and nothing open late (UPDATE 5.1: he used to throw it away with nobody near him): check it down to
  // anyone halfway open, or take off if he can run; otherwise keep looking (the coverage won't hold forever either).
  const clean = pressure < 0.3 && !incoming;
  if (clean && t > (few ? 3.2 : 4.2) && t < 6.8) {
    if (best && best.s > -1.6) { startThrow(sim, qb, best.r, best.kind); return; }
    if (sim.R(qb, 'speed') > 70 && task.phase !== 'scramble' && t > (few ? 3.6 : 4.8)) {
      task.phase = 'scramble';
      task.side = sim.rng.chance(0.5) ? 1 : -1;
    }
    return;
  }
  // Under heavy pressure or holding too long: best available, scramble or throw it away.
  if ((pressure > 0.7 && t > 0.5) || t > (few ? 3.2 : 4.2)) {
    const spd = sim.R(qb, 'speed'), mobile = spd > 76;
    // DH8: a real runner would rather take off than force a marginal throw under pressure.
    if (best && best.s > (spd > 88 && pressure > 0.7 ? -0.7 : -1.0)) { startThrow(sim, qb, best.r, best.kind); return; }
    if (mobile && task.phase !== 'scramble' && pressure > 0.5) {
      task.phase = 'scramble';
      // ...out the side away from the nearest rusher
      let near = null, nd = 99;
      for (const d of sim.players) if (d.team !== qb.team && d.state === 'active') { const dd = Math.hypot(d.x - qb.x, d.z - qb.z); if (dd < nd) { nd = dd; near = d; } }
      task.side = near && nd < 4 && sim.rng.chance(0.5) ? (near.z > qb.z ? -1 : 1) : sim.rng.chance(0.5) ? 1 : -1;
      return;
    }
    // Smart quarterbacks live to play another down: they throw it away before the sack is certain.
    if (t > (few ? 3.7 : 5.2) || pressure > clamp(0.82 + (80 - awr) * 0.004, 0.76, 0.95)) startThrow(sim, qb, null, 'throwaway');
  }
}

// ED5: a go / fade with the corner on top of the receiver (no more than a yard behind him, within 2.2 yd): an aware QB throws it short and
// to the sideline side, the receiver turns back for it and the corner running deep can't. Returns a lead offset or null.
function backShoulder(sim, qb, r) {
  const n = r.task?.name || '';
  if (!/^(go|fade)/.test(n) || sim.R(qb, 'awareness') < 72) return null;
  const rl = sim.toLocal(r.x, r.z);
  if (rl.down < 12) return null;
  const on = sim.players.some((d) => d.team !== r.team && d.state === 'active' && Math.hypot(d.x - r.x, d.z - r.z) < 2.2 && sim.toLocal(d.x, d.z).down >= rl.down - 1);
  if (!on || !sim.rng.chance(0.6)) return null;
  sim.backShoulder = r.id;
  const out = Math.sign(r.z) || 1; // toward his sideline (world z)
  return { x: -sim.dir * 2.2, z: out * 1.0 };
}

