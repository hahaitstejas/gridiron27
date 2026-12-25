import { clamp } from '../core/math.js';
import { HALF_WIDTH } from '../core/constants.js';
import { moveDir, seek } from '../sim/movement.js';
import { startMove } from '../sim/tackling.js';

const ANGLES = [];
for (let a = -85; a <= 85; a += 10) ANGLES.push((a * Math.PI) / 180);

/** AI for whoever carries the ball: find running lanes and use moves on nearby tacklers. */
export function carrierAI(sim, p, dt) {
  if (sim.isHumanControlled(p) && p.userActive) return;
  if (p.state !== 'active') return;
  const t = p.task;
  // Initial aiming point (run hole) for handoffs.
  if (t.aim && sim.t < t.aimUntil) {
    // GB2: a free defender already standing in the hole: a back with vision (AWR) leaves the called hole early and finds a lane.
    if (!t.holeRead && sim.players.some((d) => d.team !== p.team && d.state === 'active' && !d.engagement && Math.hypot(d.x - t.aim.x, d.z - t.aim.z) < 1.5)) {
      t.holeRead = true;
      if (sim.rng.next() < clamp((sim.R(p, 'awareness') - 50) / 40, 0.1, 0.85)) t.aimUntil = 0;
    }
  }
  if (t.aim && sim.t < t.aimUntil) {
    const d = seek(p, t.aim.x, t.aim.z, 1, 0.1);
    if (d < 0.8) {
      t.aimUntil = 0;
      // JB3: a lead blocker just ahead (fullback, puller) still looking for his man: follow him through the hole for a beat
      const lead = sim.players.find((q) => q.team === p.team && q.task?.type === 'run_block' && !q.engagement && q.state === 'active'
        && (q.slot === 'FB' || q.task.pull) && (q.x - p.x) * sim.teamDir(p.team) > 0.5 && Math.hypot(q.x - p.x, q.z - p.z) < 3.5);
      if (lead) { t.lead = lead.id; t.followUntil = sim.t + 0.4; }
    }
    aiMoves(sim, p);
    return;
  }
  const ld = t.followUntil > sim.t ? sim.players[t.lead] : null;
  if (ld && !ld.engagement && ld.state === 'active') {
    seek(p, ld.x - sim.teamDir(p.team) * 1.1, ld.z, 1, 0.1);
    aiMoves(sim, p);
    return;
  }
  const td = sim.teamDir(p.team);
  const base = td > 0 ? 0 : Math.PI;
  const opp = sim.players.filter((d) => d.team !== p.team && d.state !== 'down' && d.state !== 'tackled');
  // An interception in the end zone: take a knee (touchback at the 20) unless the field is wide open in front.
  if (p.caughtInEZ && sim.stats.intBy === p.id && p.x * td <= -50 && t.ezDecided === undefined) {
    const near = Math.min(99, ...opp.map((d) => Math.hypot(d.x - p.x, d.z - p.z)));
    const deep = -50 - p.x * td;
    t.ezDecided = !(near > 11 && deep < 4);
    if (t.ezDecided) { p.anim = 'down'; p.vx = p.vz = 0; sim.tackleCarrier(p, null, 0); p.fallT = 0.15; return; }
  }
  // Clock management: when his team needs the clock stopped he works to the sideline and steps out (CPU carriers; not on
  // kicks or returns after a turnover).
  // It's never worth stepping out short of the sticks on 3rd / 4th down (4th = turnover on downs), or with open field ahead
  // (a free touchdown / big gain beats a stopped clock). He heads out only near the sideline, with a man in front of him.
  const ours = p.team === sim.offIdx && !sim.isKick;
  let ahead = 99; // nearest free defender between him and the yards
  if (ours && sim.cfg.clockOut) for (const d of opp) if (!d.engagement && (d.x - p.x) * td > 0.5) ahead = Math.min(ahead, Math.hypot(d.x - p.x, d.z - p.z));
  const fx = sim.cfg.firstDownX;
  const pastSticks = fx === null || fx === undefined || (p.x - fx) * td >= 0.3;
  const needSticks = (sim.down || 0) >= 3 && !pastSticks;
  // With yards still to be had he takes them: no stepping out in the open field, from mid-field, or a step short of the sticks.
  const nearSticks = !pastSticks && (fx - p.x) * td < 3;
  const out = sim.cfg.clockOut && ours && !needSticks && !nearSticks && ahead < 4.5 && HALF_WIDTH - Math.abs(p.z) < 10;
  // Ahead / tied at the end of the game with the win guaranteed by kneels (session downShort): no touchdown that hands the
  // ball back, he takes a knee short of the goal line.
  const ds = ours && sim.cfg.downShort;
  if (ds && (fx != null && (p.x - fx) * td >= 0 ? ds.fresh : ds.keep) && 50 - p.x * td < 2.5 && 50 - p.x * td > 1) {
    p.vx = p.vz = 0; p.kneeling = true; p.anim = 'kneel'; sim.tackleCarrier(p, null, 0); p.fallT = 0.15; p.fallDir = { fwd: 0, side: 0 }; // ball stays short of the plane
    sim.emit('downShort', { player: p.id });
    return;
  }
  // NB4: a yard short of the sticks on 3rd / 4th with a tackler right in front: no dancing, pads down and straight at the marker.
  if (ours && needSticks && (fx - p.x) * td < 1.5 && opp.some((d) => !d.engagement && (d.x - p.x) * td > 0 && Math.hypot(d.x - p.x, d.z - p.z) < 2.5)) {
    seek(p, p.x + td * 3, p.z, 1, 0.1);
    return;
  }
  const side = Math.sign(p.z) || 1;
  const outK = out ? 1 : 0;
  // Protecting a lead late: stay in bounds so the clock keeps running.
  const stayIn = sim.cfg.clockIn && ours;
  // CB7 cutback: most close pursuers are on one side and running faster that way than he is: they are overrunning, so cut back.
  let cutSide = 0;
  {
    let n = 0, sum = 0, fast = 0;
    for (const d of opp) {
      if (Math.hypot(d.x - p.x, d.z - p.z) > 8) continue;
      n++; sum += Math.sign(d.z - p.z); fast += (d.vz - p.vz) * Math.sign(d.z - p.z) > 1 ? 1 : 0;
    }
    // GB9: only a back with the vision (AWR 72+) sees the backside lane open.
    if (n >= 3 && Math.abs(sum) >= n * 0.7 && fast >= n * 0.5 && sim.R(p, 'awareness') >= 72) cutSide = Math.sign(sum);
    // OB4: a pursuer trailing him on the backside is waiting for exactly that cut
    if (cutSide && opp.some((d) => (d.x - p.x) * td < 0 && Math.sign(d.z - p.z) === -cutSide && Math.hypot(d.x - p.x, d.z - p.z) < 4)) cutSide = 0;
  }
  const fwdW = 50 - p.x * td < 5 ? 2.2 : 1.4; // LB9: inside the 5 he lowers his shoulder for the goal line instead of dancing
  // NB3: just caught a crosser at speed: he keeps his momentum across the field for a beat instead of turning straight up
  const pv = Math.hypot(p.vx, p.vz), carry = t.how === 'catch' && sim.t - t.t0 < 0.6 && pv > 4 && Math.abs(p.vz) > pv * 0.6 ? Math.atan2(p.vz, p.vx) : null;
  let bestA = base, bestS = -1e9, keepS = -1e9;
  for (const a0 of ANGLES) {
    const a = base + a0;
    const dx = Math.cos(a), dz = Math.sin(a);
    let s = Math.cos(a0) * fwdW;
    if (carry !== null) s += Math.cos(a - carry) * 1.2;
    for (const r of [1.5, 3.5, 6.5]) {
      const px = p.x + dx * r, pz = p.z + dz * r;
      let md = 99;
      for (const d of opp) {
        const ox = d.x + d.vx * 0.25, oz = d.z + d.vz * 0.25;
        let dd = Math.hypot(ox - px, oz - pz);
        if (d.engagement) dd += 1.5;
        if (dd < md) md = dd;
      }
      s -= Math.max(0, 3.2 - md) * (r < 2 ? 0.9 : r < 4 ? 0.6 : 0.3);
      if (Math.abs(pz) > HALF_WIDTH - 1) s += out && Math.sign(pz) === side ? 0.4 : -(1.5 + (Math.abs(pz) - HALF_WIDTH + 1));
      else if (stayIn && Math.abs(pz) > HALF_WIDTH - 3.5) s -= 0.5;
    }
    if (cutSide && dz * cutSide < 0) s += Math.min(0.2, -dz * cutSide * 0.3); // small: a bigger pull made runs too easy (29 pts)
    if (outK) s += dz * side * outK;
    if (t.lastA !== undefined) s -= Math.abs(a - t.lastA) * 0.25;
    // A called return (left / right): early on, the returner heads for that side's lane.
    if (sim.returnSide && sim.kick && (p.slot === 'KR' || p.slot === 'PR') && Math.abs(p.z - (t.retZ ??= p.z)) < 12) s += dz * sim.returnSide * 0.35;
    if (t.lastA !== undefined && Math.abs(a - t.lastA) < 1e-6) keepS = s;
    if (s > bestS) { bestS = s; bestA = a; }
  }
  // Commit to a lane: in open field (returns especially) neighbouring lanes score within a hair of each other and the pick
  // used to flip every tick, so the runner wobbled left-right. Keep the current lane unless another is clearly better.
  // After a cut he commits to it for a beat (~0.3 s) unless the lane closes badly: a real runner plants and goes, he doesn't
  // re-aim every frame (that read as dancing in place near tacklers).
  const committed = t.laneT !== undefined && sim.t - t.laneT < 0.3;
  if (keepS > -1e9 && keepS > bestS - (committed ? 0.6 : 0.12)) bestA = t.lastA;
  else t.laneT = sim.t;
  t.lastA = bestA;
  // CB8: in traffic (2+ defenders inside 2.5 yd) he tucks the ball (fewer fumbles, ~5% slower).
  // HC4: protecting a late lead (clockIn) he covers the ball with a single man close.
  // JB2: a returner with one cover man 4-7 yds dead ahead stutters once (0.22 s at half speed): the cover man breaks down, then he cuts
  if (sim.kick && (p.slot === 'KR' || p.slot === 'PR') && t.stut === undefined) {
    const m = opp.filter((d) => d.state === 'active' && !d.engagement && Math.hypot(d.x - p.x, d.z - p.z) < 7.5);
    const d = m.length === 1 ? m[0] : null;
    if (d && (d.x - p.x) * td > 4 && Math.abs(d.z - p.z) < 2) { t.stut = sim.t; d.vx *= 0.65; d.vz *= 0.65; }
  }
  if (t.stut !== undefined && sim.t - t.stut < 0.22) { moveDir(p, Math.cos(bestA), Math.sin(bestA), 0.5); return; }
  p.protect = opp.reduce((n, d) => n + (Math.hypot(d.x - p.x, d.z - p.z) < 2.5 ? 1 : 0), 0) >= (sim.cfg.clockIn && p.team === sim.offIdx ? 1 : 2);
  // KB2: a blocker just ahead on his lane is still fighting for position (engaged under 0.4 s): he throttles down to let it set
  const setting = sim.players.some((q) => q.team === p.team && q.engagement?.b === q && q.engagement.t < 0.4 && (q.x - p.x) * td > 0.5
    && Math.hypot(q.x - p.x, q.z - p.z) < 2.5 && Math.cos(Math.atan2(q.z - p.z, q.x - p.x) - bestA) > 0.88);
  // OB1: two escorts 1-5 yds ahead on his lane with a defender still to beat: he stays behind them instead of outrunning the convoy
  const lane = (q) => (q.x - p.x) * td > 1 && Math.hypot(q.x - p.x, q.z - p.z) < 5 && Math.cos(Math.atan2(q.z - p.z, q.x - p.x) - bestA) > 0.8;
  const convoy = (sim.kick || p.team !== sim.offIdx) && sim.players.filter((q) => q.team === p.team && q !== p && q.state === 'active' && !q.engagement && lane(q)).length >= 2
    && opp.some((d) => (d.x - p.x) * td > 3 && Math.hypot(d.x - p.x, d.z - p.z) < 12);
  moveDir(p, Math.cos(bestA), Math.sin(bestA), (p.protect ? 0.95 : 1) * (setting ? 0.85 : convoy ? 0.9 : 1));
  aiMoves(sim, p);
}

function aiMoves(sim, p) {
  if (p.move || (p.moveCd || 0) > sim.t || p.task?.sneak) return; // a sneak just drives
  const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
  for (const d of sim.players) {
    if (d.team === p.team || d.state !== 'active' || d.engagement) continue;
    const dx = d.x - p.x, dz = d.z - p.z;
    const dist = Math.hypot(dx, dz);
    const front = (dx * fx + dz * fz) / (dist || 1);
    // FB6: a CPU QB on the run sees a man squarely in front sooner and gets down (slide) from 3.2 yds.
    // GB6: protecting a late lead (clockIn) he gets down sooner and always slides.
    const reach = p.slot === 'QB' && p.team === sim.offIdx && front > 0.8 ? (sim.cfg.clockIn ? 4.2 : 3.2) : 2.3;
    if (dist > reach || dist < 0.8) continue;
    if (front < 0.35) continue;
    if (p.lastMoveVs === d.id) continue;
    p.lastMoveVs = d.id;
    const isQB = p.slot === 'QB' && p.team === sim.offIdx;
    // Never behind the line on a called run: he slid down at his own center's feet on every other sneak and boot.
    const early = p.task?.type === 'carrier' && !sim.passThrown && sim.offPlay.type === 'run' && sim.toLocal(p.x, p.z).down < 1;
    if (isQB && !early && (sim.cfg.clockIn || sim.rng.chance(0.6))) { startMove(sim, p, 'slide'); return; }
    if (sim.cfg.clockIn && p.team === sim.offIdx) return; // HC4: no jukes with the game in hand: take the yards and go down
    // CB5 dead leg: one lone pursuer closing from the front at an angle (not head-on): he hesitates, the pursuer overruns.
    if (front < 0.9 && dist > 1.2 && !sim.cfg.noDeadLeg && sim.rng.chance(0.14)
      && !sim.players.some((o) => o !== d && o.team === d.team && o.state === 'active' && Math.hypot(o.x - p.x, o.z - p.z) < 4)) {
      p.speedCap = Math.min(p.speedCap, 0.3); p.recoverAt = sim.t + 0.2;
      d.state = 'stumble'; d.stumbleT = 0.45; d.speedCap = 0.4; d.anim = 'stumble'; d.animT = 0;
      sim.emit('deadLeg', { player: p.id, defender: d.id });
      return;
    }
    // EC9: one man to beat in space (second level, nobody else near): backs try a move more and lean on the juke.
    const space = sim.toLocal(p.x, p.z).down > 5 && !sim.players.some((o) => o !== d && o.team === d.team && o.state === 'active' && Math.hypot(o.x - p.x, o.z - p.z) < 5);
    if (!sim.rng.chance(space ? 0.42 : 0.3)) return;
    const agi = sim.R(p, 'agility'), str = sim.R(p, 'strength'), btk = sim.R(p, 'breakTackle');
    const choice = sim.rng.weighted(
      [['juke', agi * (space ? 1.05 : 0.7)], ['spin', agi * 0.6], ['stiffarm', str * 0.8], ['truck', (str + btk) / 2 * (0.4 + p.bulk)]],
      (c) => c[1] - 40,
    )[0];
    const side = Math.sign(-fz * dx + fx * dz) || 1; // which side the defender is on
    startMove(sim, p, choice, -side);
    return;
  }
}
