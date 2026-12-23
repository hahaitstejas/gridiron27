// Pose cue overlays (moved out of players.js, Dec 15 2026: the owner asked to keep players.js from growing into one big list of
// special cases). Each cue takes the pose computePose built and layers a small situational touch on it (line play, backs, passers,
// kicks, events from the sim). Render only. New cues belong here or in another module like it, not in players.js.
import { ONFIELD, GAIT_PH, BRACE_NO, bump, pointArm, sideOf, CUTBACKS } from './players.js';

const EVS = new WeakMap();
const ss01 = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
/** Plan DF6 / DF8 / DG4 / DG8 / DG9 (render only): shield the catch, look back for a deep ball, punchy squib swing,
 *  gunners hand-fighting the vise, onside leaps (DD8, the pylon reach, is in locoPost: the carry arm is set after these). */
export function cuesD2(pose, p, sim, time) {
  if (!sim?.players || !ONFIELD || p !== sim.players[p.id] || p.coach) return;
  const b = sim.ball, k = sim.kick, live = sim.state === 'live';
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let near = null, nd = 99;
  for (const q of sim.players) if (q.team !== p.team && q.state === 'active') { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < nd) { nd = d; near = q; } }
  // EF8: a spike: the throwing arm whips straight down at the turf and he bends over it.
  if (sim.stats?.spike && p.slot === 'QB' && p.team === sim.offIdx && sim.stats.spikeT != null) {
    // TB8: on the sim's clock, not the throw anim's: the arm is down as the ball hits (~0.1 s), held, then eased off (no pop at the anim change)
    const st = sim.t - sim.stats.spikeT, w = st < 0 ? 0 : st < 0.1 ? st / 0.1 : st < 0.5 ? 1 : Math.max(0, 1 - (st - 0.5) / 0.4);
    mixArm(pose.arms[1], 0.25, 0.1, 0.05, w); pose.lean += 0.35 * w; pose.head += 0.25 * w;
  }
  // EG9: closing on the ball carrier from the side, the near arm reaches out for him.
  const bc = b?.state === 'held' && sim.players[b.carrier];
  if (live && bc && bc.team !== p.team && p.anim === 'run' && !p.engagement) {
    const dd = Math.hypot(bc.x - p.x, bc.z - p.z);
    if (dd < 2.4 && dd > 0.9) {
      const da = wrapA(Math.atan2(bc.z - p.z, bc.x - p.x) - p.facing);
      if (Math.abs(da) > 0.3 && Math.abs(da) < 1.4) mixArm(pose.arms[da > 0 ? 0 : 1], 1.35, 0.25, 0.25, 0.7 * (1 - (dd - 0.9) / 1.5));
    }
  }
  // DF8: a deep ball coming over his shoulder: he runs on, head turned back to find it.
  if (live && b?.state === 'air' && b.intended === p.id && b.T - b.t < 1.3 && b.T - b.t > 0.2 && b.T > 1.4 && p.anim === 'run') {
    const da = wrapA(Math.atan2(b.z - p.z, b.x - p.x) - p.facing);
    if (Math.abs(da) > 1.2) pose.headYaw = (pose.headYaw || 0) + Math.sign(da) * Math.min(1.5, Math.abs(da) - 0.4);
  }
  // IG8: the pitch man on an option keeps his eyes on the QB for the pitch.
  if (live && p.task?.type === 'pitch_trail' && b?.state === 'held' && b.carrier !== p.id && sim.players[b.carrier]) {
    const q = sim.players[b.carrier];
    pose.headYaw = (pose.headYaw || 0) + Math.max(-1.4, Math.min(1.4, wrapA(Math.atan2(q.z - p.z, q.x - p.x) - p.facing))) * 0.8;
  }
  // DF6: just caught it with a man on him: turns his body between the defender and the ball.
  if (p.anim === 'catch' && (p.animT || 0) < 0.5 && near && nd < 1.6) {
    const side = Math.sign(wrapA(Math.atan2(near.z - p.z, near.x - p.x) - p.facing)) || 1, w = 1 - nd / 1.6;
    pose.twist = (pose.twist || 0) - side * 0.4 * w; pose.lean += 0.15 * w; pose.rootRoll += side * 0.08 * w;
  }
  // DE7: an engaged block: the man winning has his hands inside (elbows in), the loser's are outside, wide.
  const eg = p.engagement;
  if (live && eg && p.anim === 'block' && Math.abs(eg.bal || 0) > 5) {
    const win = eg.b === p ? (eg.bal < 0) : (eg.bal > 0), w = Math.min(1, (Math.abs(eg.bal) - 5) / 5);
    for (const [i, a] of pose.arms.entries()) a.out += (win ? -0.18 : 0.22) * w * (i ? 1 : -1); // + = wider for either arm
  }
  // DE10: the QB stepping up past a rusher locked on a blocker: the rusher's near hand goes up to bat at the ball.
  const qb = sim.bySlot?.(sim.offIdx, 'QB');
  if (live && eg && eg.d === p && qb?.pocketStep && !sim.passThrown && Math.hypot(qb.x - p.x, qb.z - p.z) < 2.6) {
    const side = Math.sign(wrapA(Math.atan2(qb.z - p.z, qb.x - p.x) - p.facing)) || 1;
    mixArm(pose.arms[side > 0 ? 0 : 1], 2.7, 0.3, 0.1, 0.8);
  }
  // DF5: a receiver and the man covering him inside a yard at the top of the route: both swipe at each other's hands.
  if (live && !sim.passThrown && sim.t > 0.5 && near && nd < 1.05 && p.anim === 'run'
    && ((p.task?.type === 'route' && near.task?.type === 'man') || (p.task?.type === 'man' && near.task?.type === 'route'))) {
    const c = Math.sin(time * 9 + p.id * 1.7), w = (1.05 - nd) / 1.05, side = Math.sign(wrapA(Math.atan2(near.z - p.z, near.x - p.x) - p.facing)) || 1;
    mixArm(pose.arms[side > 0 ? 0 : 1], 1.2 + 0.4 * c, 0.7, 0.15, w);
  }
  // DG4: a squib is a short punchy swing: less leg through, the body stays over the ball.
  if (p.anim === 'kick' && k?.type === 'kickoff' && k.style === 'squib') { pose.legs[1].hip *= 0.6; pose.lean += 0.12; }
  // HG8: the follow-through rises with how hard he hit it (b.pow, live only).
  else if (p.anim === 'kick' && sim.ball?.kicker === p.id && sim.ball.pow != null) pose.legs[1].hip *= 0.8 + 0.25 * Math.min(1, sim.ball.pow);
  // DG8: a gunner fighting the vise before the punt: hands swiping at the jammer's arms.
  if (live && k?.type === 'punt' && !k.launched && (p.slot === 'GL' || p.slot === 'GR') && near && nd < 1.4) {
    const c = Math.sin(time * 11 + p.id), w = 1 - nd / 1.4;
    mixArm(pose.arms[0], 1.3 + 0.5 * c, 0.6, -0.3 * c, w); mixArm(pose.arms[1], 1.3 - 0.5 * c, 0.6, 0.3 * c, w); pose.lean += 0.2 * w;
  }
  // DG9: an onside pop-up: everyone close to it goes up for it, arms high.
  if (live && k?.style === 'onside' && b?.state === 'kick' && b.y > 1 && b.y < 3.4 && p.state === 'active' && Math.hypot(b.x - p.x, b.z - p.z) < 2) {
    const w = Math.min(1, (b.y - 1) / 0.8);
    pose.rootY = (pose.rootY || 0) + 0.32 * w; for (const a of pose.arms) mixArm(a, 2.9, 0.3, 0.15, w);
    pose.legs[0].knee += 0.6 * w; pose.legs[1].knee += 0.3 * w;
  }

}

export function eventCues(pose, p, sim, time) {
  if (!sim?.players || !ONFIELD || p !== sim.players[p.id] || p.coach) return;
  const st = EVS.get(p) || (EVS.set(p, { sp: 0, blk: -9 }), EVS.get(p)), t = sim.t, live = sim.state === 'live';
  const sp = Math.hypot(p.vx || 0, p.vz || 0), fa = p.ballArm === -1 ? 0 : 1; // fa = his free (stiff-arm) arm
  if (p.state === 'active') { st.sp = sp; st.vic = st.bd = null; st.roll = null; if (p.anim === 'block' && p.engagement) st.blk = t; }
  const c = sim.ball?.carrier >= 0 && sim.ball.state === 'held' ? sim.players[sim.ball.carrier] : null;
  if (p.state === 'tackled' && p.anim === 'falling') { // NA1: going down, his helmet turns to the man who has him
    let tk = null, td = 2;
    for (const q of sim.players) if (q.team !== p.team && (q.anim === 'tackle' || q.anim === 'tackle_dive' || q.anim === 'wrap')) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < td) { td = d; tk = q; } }
    if (tk) { const rel = Math.atan2(Math.sin(Math.atan2(tk.z - p.z, tk.x - p.x) - p.facing), Math.cos(Math.atan2(tk.z - p.z, tk.x - p.x) - p.facing)); pose.headYaw = (pose.headYaw || 0) + Math.max(-0.8, Math.min(0.8, rel)) * 0.6; }
  }
  if (p.state === 'down' && p.anim === 'down' && (p.animT || 0) < 0.4 && st.vic == null && st.bd == null) {
    // DA1 / DA4: knocked down by a truck / stiff-arm that won (the runner's move is still running); DA5: an engaged blocker beaten badly goes down at once.
    const m = c && c.team !== p.team && Math.hypot(c.x - p.x, c.z - p.z) < 3 ? c.move?.type : null;
    if (m === 'truck' || m === 'stiffarm') st.vic = m; else if (t - st.blk < 0.4) st.bd = 1; else { st.vic = 0; st.bd = 0; }
  }
  const back = st.vic === 'truck' || st.vic === 'stiffarm' || st.bd === 1;
  if (back && p.state === 'down' && p.anim === 'down') {
    const u = p.animT || 0, k = ss01(u / (st.vic === 'truck' ? 0.28 : 0.35)), fl = st.vic === 'truck' ? 1 : 0.6; // thrown onto his back; a stiff-arm shove stumbles more gently
    pose.noGait = true; pose.rootPitch = -1.42 * k; pose.rootY = Math.sin(Math.min(1, u / 0.4) * Math.PI) * 0.3 * fl; pose.head = 0.45 * k;
    for (const a of pose.arms) { a.pitch = 2.3 * k; a.elbow = 0.4; a.out = 0.7 * k; a.twist = 0; }
    pose.legs[0].hip = 0.9 * k; pose.legs[0].knee = 1.2 * k; pose.legs[1].hip = 0.4 * k; pose.legs[1].knee = 0.6 * k;
  }
  // EB9: the man at the bottom of a pile: his free arm sticks out from under it along the turf.
  if (sim.ball?.carrier === p.id && p.anim === 'down' && pose.carryArm !== 2 && sim.players.some((q) => q !== p && q.team !== p.team && (q.anim === 'down' || q.anim === 'tackle') && Math.hypot(q.x - p.x, q.z - p.z) < 1.3)) {
    const w = ss01(Math.min(1, (p.animT || 0) / 0.5)), a = pose.arms[fa === pose.carryArm ? 1 - fa : fa];
    mixArm(a, 0.4, 0.25, 1.35, 0.8 * w);
  }
  // EF5: a pancake's follow-through: he goes down on top of it, hips dropping to a knee and leaning over the man he put down.
  if (p.pancakeT != null && t - p.pancakeT >= 0 && t - p.pancakeT < 0.8 && p.state === 'active') {
    const u = t - p.pancakeT, w = Math.sin(Math.min(1, u / 0.8) * Math.PI);
    pose.crouch -= 0.32 * w; pose.lean += 0.4 * w; pose.head += 0.15 * w;
    for (const a of pose.arms) mixArm(a, 1.3, 0.5, 0.15, 0.7 * w);
  }
  // DA3: the stiff-arm lost: the swatted arm drops and he is jolted toward the side it was on.
  if (p.stiffLost != null && t - p.stiffLost >= 0 && t - p.stiffLost < 0.35 && p.state !== 'down') {
    const w = 1 - (t - p.stiffLost) / 0.35, a = pose.arms[fa], side = fa ? 1 : -1;
    mixArm(a, 0.1, 0.3, 0.35, w); pose.twist += side * 0.5 * w; pose.rootRoll += side * 0.12 * w; pose.lean += 0.1 * w;
  }
  // DA6: caught at his own goal line, the runner twists and heaves against the safety's wrap (first ~0.7 s once it shows).
  if (c === p && p.ezTried && p.state === 'active' && p.anim !== 'drive') {
    if (st.wr == null) st.wr = t;
    const u = t - st.wr;
    if (u < 0.7) { const w = Math.sin(u / 0.7 * Math.PI), sw = Math.sin(u * 20); pose.twist += sw * 0.5 * w; pose.rootRoll += sw * 0.14 * w; pose.crouch -= 0.1 * w; for (const a of pose.arms) mixArm(a, 1.0, 1.0, 0.55, 0.6 * w); }
  } else if (c !== p) st.wr = null;
  // DA8: a well-timed dive (human, 0.8-1.4 yd out) is square: shoulders level, arms wide then closing, less of a flat-out layout.
  if (p.move?.timed && p.anim === 'tackle_dive') {
    const u = Math.min(1, (p.animT || 0) / 0.35); pose.rootPitch *= 0.75; pose.rootRoll *= 0.3; pose.twist *= 0.3;
    for (const a of pose.arms) { a.out += 0.35 * (1 - u); a.elbow += 0.25 * u; }
  }
  // DA10: a kicker / punter diving at the returner: ungainly, arms flung wide, legs splayed.
  if ((p.pos === 'K' || p.pos === 'P') && p.anim === 'tackle_dive') {
    const u = ss01((p.animT || 0) / 0.3);
    pose.rootRoll += 0.25 * u * (p.id % 2 ? 1 : -1); pose.rootPitch *= 0.85;
    for (const a of pose.arms) { a.pitch = 2.2; a.out = 0.9 * u; a.elbow = 0.1; }
    pose.legs[0].out = 0.5 * u; pose.legs[1].out = -0.5 * u; pose.legs[0].knee += 0.4 * u;
  }
  // DA9: a stunting end / tackle drives into the partner's lane, shoulders dipped that way; the looper then cuts back around.
  const sn = p.task?.stunt;
  if (live && sn && t < 0.8 && p.state === 'active') {
    const w = sim.toWorld(0.8, sn.lat), r = relTo(p, w.x, w.z), k = sn.crash ? 1 : Math.sin(Math.min(1, t / 0.6) * Math.PI);
    pose.twist += -r * 0.4 * k; pose.rootRoll += r * 0.1 * k; pose.crouch -= 0.06 * k; pose.headYaw = (pose.headYaw || 0) + r * 0.3 * k;
  }
  // DI6: a runner put down hard at speed (7+ yd/s) rolls once over his shoulder as he lands.
  if (p.state === 'down' && p.anim === 'down' && st.sp > 7 && c === p) { const u = (p.animT || 0) / 0.9; if (u < 1) pose.rootRoll += 6.28 * ss01(u) * (p.id % 2 ? 1 : -1) * (p.fallDir?.fwd < -0.25 ? 0 : 1); }
  // DI7: linemen in a three-point stance shift their weight side to side before the snap.
  if (p.anim === 'stance3' && sim.state === 'presnap') { const w = Math.sin(time * 1.7 + p.id * 1.3); pose.rootRoll += 0.03 * w; pose.legs[0].knee += 0.05 * w; pose.legs[1].knee -= 0.05 * w; }
  // DI8: a defender backpedalling in coverage keeps his head on the QB until the ball is thrown.
  if (live && p.anim === 'backpedal' && sim.offIdx != null && p.team !== sim.offIdx && sim.ball?.carrier !== p.id && !sim.passThrown && p.state === 'active') {
    const q = sim.players[sim.ball?.carrier];
    if (q && q.team !== p.team) pose.headYaw = (pose.headYaw || 0) * 0.4 + Math.max(-0.9, Math.min(0.9, relTo(p, q.x, q.z))) * 0.8;
  }
}
export function qbCues2(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || !ONFIELD || sim.kickLook) return;
  const b = sim.ball, live = sim.state === 'live';
  if (live && p.slot === 'QB' && p.team === sim.offIdx && b) {
    const st = cueState(p, time);
    if (p.anim === 'throw') {
      const t = p.animT || 0;
      // CF6: a throw on the move inside the 3: he hops up off the plant as the ball leaves
      if (50 - p.x * (sim.dir || 1) < 3 && Math.hypot(p.vx || 0, p.vz || 0) > 2) { const w = pulse(t, 0.05, 0.4); pose.rootY += 0.14 * w; pose.legs[0].knee += 0.5 * w; pose.legs[1].knee += 0.6 * w; }
    } else if (!sim.passThrown && b.carrier === p.id && b.state === 'held') {
      // CF4: stepping up in the pocket: a quick hitch (a short bounce, the knees trade) every ~0.35 s
      if (p.pocketStep && Math.hypot(p.vx || 0, p.vz || 0) > 0.8) {
        const h = Math.abs(Math.sin(time * 9 + p.id)); pose.rootY += 0.04 * h; pose.legs[0].knee += 0.3 * h; pose.legs[1].knee += 0.3 * (1 - h); pose.lean += 0.08;
      }
      // CF8: a rusher inside a yard and closing: both arms wrap the ball into his chest and he curls around it
      let w = 0;
      for (const q of sim.players) {
        if (q.team === p.team || q.state !== 'active') continue;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (d < 1 && (q.vx * -dx + q.vz * -dz) / (d || 1) > 1) { w = 1; break; }
      }
      st.tuck = (st.tuck || 0) + (w - (st.tuck || 0)) * Math.min(1, (st.dt || 0.016) * 14);
      if (st.tuck > 0.02) { for (const a of pose.arms) mixArm(a, 1.2, 1.9, -0.1, st.tuck); pose.lean += 0.3 * st.tuck; pose.crouch -= 0.08 * st.tuck; pose.head += 0.2 * st.tuck; pose.carryArm = 2; }
    }
    // CF7: the windup (0.2 s) starts with the eyes on the far side of the field, then they snap to the target at the release
    const pt = sim.pendingThrow;
    if (pt && pt.qb === p.id && sim.players[pt.rec] && (pt.rec + p.id) % 3 === 0) {
      const rel = wrapAng(Math.atan2(sim.players[pt.rec].z - p.z, sim.players[pt.rec].x - p.x) - p.facing);
      pose.headYaw = (pose.headYaw || 0) - Math.sign(rel || 1) * 0.55;
    }
  }
  // CI9: after the whistle two opposing linemen who are tangled up give each other one shove (about one pair in three)
  if (sim.state === 'dead' && LINE_SLOTS.has(p.slot) && (sim.deadT || 0) > 0.15 && (sim.deadT || 0) < 0.75) {
    let q = null, bd = 1.6;
    for (const o of sim.players) if (o.team !== p.team && LINE_SLOTS.has(o.slot) && o.state === 'active') { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; q = o; } }
    if (q && (p.id + q.id) % 3 === 0) {
      const w = pulse(sim.deadT, 0.15, 0.75);
      for (const a of pose.arms) mixArm(a, 1.5, 0.15, 0.15, w * 0.9);
      pose.lean += 0.25 * w; pose.twist += 0.15 * w;
    }
  }
}

// AE2 / AE3 / AE4 / AE10 (render only, plan AE): line and blitzer touches over the live pose.
const LC = new WeakMap(); // per player: motion side seen last frame, when he re-set
function lookAt(pose, p, q, k, max = 0.7) { // turn the head toward q (same sign convention as K17)
  const rel = wrapAng(Math.atan2(q.z - p.z, q.x - p.x) - p.facing);
  pose.headYaw = (pose.headYaw || 0) + Math.max(-max, Math.min(max, rel * 0.6)) * k;
}
export function lineCues(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || sim.kickLook || !ONFIELD) return;
  const st = LC.get(p) || (LC.set(p, {}), LC.get(p));
  const eg = p.engagement;
  // AE2: a man in motion crosses a lineman's spot: the lineman glances over, rises a touch, then sets again (~0.8 s)
  const mo = sim.state === 'presnap' && p.side === 'O' && sim.motion && sim.players[sim.motion.id];
  if (mo && LINE_SLOTS.has(p.slot)) {
    const sg = Math.sign(sim.toLocal(mo.x, mo.z).lat - sim.toLocal(p.x, p.z).lat);
    if (st.sg && sg && sg !== st.sg && Math.abs(mo.x - p.x) < 8) st.t0 = time;
    st.sg = sg || st.sg; st.mo = mo;
  } else st.sg = 0;
  const r = st.t0 === undefined ? 9 : time - st.t0;
  if (r >= 0 && r < 0.8 && sim.state === 'presnap') {
    const u = r / 0.8, k = Math.sin(Math.PI * u);
    if (st.mo) lookAt(pose, p, st.mo, k * (u < 0.5 ? 1 : 0.4));
    pose.rootY += 0.025 * k; pose.crouch += 0.05 * k; pose.legs[0].hip -= 0.08 * k; pose.legs[1].hip -= 0.08 * k; // a settle: up a bit, then back down into the stance
  }
  if (sim.state === 'live' && p.team === sim.offIdx && p.task?.type === 'run_block') {
    // AE3: a puller who has come through the hole turns up looking for the first defender
    if (p.task.pull && p.task.pulled && !eg && sim.t < 2.2) {
      let q = null, bd = 7;
      for (const d of sim.players) if (d.team !== p.team && d.state === 'active') { const dd = Math.hypot(d.x - p.x, d.z - p.z); if (dd < bd) { bd = dd; q = d; } }
      if (q) { lookAt(pose, p, q, 1, 0.8); pose.lean += 0.1; pose.crouch -= 0.04; }
    }
    // AE4: combo block: the second man of a double team starts to climb, shoulders and eyes to the nearest backer
    if (eg && eg.helpers?.length && eg.helpers[0] === p && sim.offPlay?.type === 'run' && eg.t > 0.4) {
      let q = null, bd = 7;
      for (const d of sim.players) if (d.team !== p.team && d.state === 'active' && LB_SLOTS.has(d.slot)) { const dd = Math.hypot(d.x - p.x, d.z - p.z); if (dd < bd) { bd = dd; q = d; } }
      if (q) { const k = Math.min(1, (eg.t - 0.4) / 0.3); lookAt(pose, p, q, k, 0.8); pose.twist += Math.sign(wrapAng(Math.atan2(q.z - p.z, q.x - p.x) - p.facing) || 1) * -0.25 * k; }
    }
  }
  // AE10: a blitzing backer times the snap: weight rocks on the balls of his feet, then he cheats forward at the snap
  if (p.team !== sim.offIdx && LB_SLOTS.has(p.slot) && p.task?.type === 'rush' && p.task.blitz) {
    if (sim.state === 'presnap' && (p.animT || 0) > 0.4) {
      const ph = time * 3.4 + p.id; // quicker rock than the usual LB bounce
      pose.rootY += Math.abs(Math.sin(ph)) * 0.03; pose.lean += 0.12 + Math.sin(ph) * 0.05; pose.crouch -= 0.03;
      const sw = Math.sin(ph * 1.3) * 0.12; pose.legs[0].hip += sw; pose.legs[1].hip -= sw;
    } else if (sim.state === 'live' && sim.t < 0.25) {
      const w = 1 - sim.t / 0.25; pose.lean += 0.22 * w; pose.crouch -= 0.05 * w; // jumps the count
    }
  }
}


// AO (render only, plan AO): linemen II, over the live pose before the planted-feet IK.
const pulse = (t, a, b) => Math.sin(Math.PI * Math.max(0, Math.min(1, (t - a) / (b - a)))); // 0 outside a..b, 1 mid
export function lineCues2(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || sim.kickLook || !ONFIELD || !LINE_SLOTS.has(p.slot)) return;
  const live = sim.state === 'live', pre = sim.state === 'presnap', off = p.side === 'O', t = sim.t || 0;
  const sp = Math.hypot(p.vx || 0, p.vz || 0), pass = sim.offPlay?.type === 'pass';
  // AO1: in the stance the weight settles now and then: a slow rock onto the hand, hips a touch higher, then back
  if (pre && p.anim === 'stance3') {
    const u = pulse((time * 0.3 + p.id * 0.37) % 1, 0.1, 0.45);
    pose.lean += 0.05 * u; pose.crouch += 0.015 * u; pose.legs[0].hip += 0.04 * u; pose.legs[1].hip += 0.04 * u;
  }
  // AO10: goal-line stance: inside the 3 everyone sinks lower, shoulders over the hand
  if (pre && p.anim === 'stance3' && 50 - p.x * (sim.dir || 1) < 3) { pose.crouch -= 0.06; pose.lean += 0.1; pose.head -= 0.05; }
  // AO8: the center snaps and gets his head up in one quick move, eyes to the man across
  if (live && off && p.slot === 'C' && t < 0.35) { const w = pulse(t, 0, 0.35); pose.head -= 0.4 * w; pose.lean -= 0.12 * w; }
  // AO9: after an incompletion the linemen stand at the line and look back toward the ball
  if (sim.state === 'dead' && sim.result?.incomplete && sp < 1.2 && sim.ball && (sim.deadT || 0) > 0.3) {
    const w = Math.min(1, ((sim.deadT || 0) - 0.3) / 0.4);
    lookAt(pose, p, sim.ball, w, 0.9); pose.lean -= 0.1 * w;
  }
  if (!live) return;
  const dl = p.side === 'D', loc = off && pass && p.task?.type === 'pass_block' ? sim.toLocal(p.x, p.z) : null;
  // AO2: a tackle with a wide rusher outside him kicks deeper (sits lower, longer first slide)
  if (loc && (p.slot === 'LT' || p.slot === 'RT') && t < 0.6) {
    const sg = p.slot === 'LT' ? -1 : 1; let wide = 0;
    for (const d of sim.players) if (d.team !== p.team && d.state === 'active' && d.task?.type === 'rush') { const q = sim.toLocal(d.x, d.z); if ((q.lat - loc.lat) * sg > 1.2 && Math.abs(q.down - loc.down) < 4) wide = 1; }
    const o = p.slot === 'LT' ? 0 : 1, w = wide * pulse(t, 0, 0.6);
    pose.legs[o].hip -= 0.25 * w; pose.legs[o].out += 0.15 * w; pose.crouch -= 0.03 * w;
  }
  // AO5: a pass blocker whose man has gone past him lunges back and looks over his shoulder
  if (loc && !p.engagement && t > 0.5) {
    for (const d of sim.players) if (d.team !== p.team && d.state === 'active' && d.task?.type === 'rush') {
      const q = sim.toLocal(d.x, d.z);
      if (loc.down - q.down > 0.4 && Math.hypot(q.lat - loc.lat, q.down - loc.down) < 2) {
        pose.lean += 0.3; pose.head += 0.1; lookAt(pose, p, d, 1, 0.9);
        for (const a of pose.arms) { a.pitch = 1.0; a.elbow = 0.4; }
        break;
      }
    }
  }
  // AO3: an interior rusher running a gap turns his shoulders to squeeze through it, hands up and narrow
  if (dl && !p.engagement && pass && sp > 3 && ['LDT', 'RDT', 'DT', 'NT', 'DT1', 'DT2'].includes(p.slot) && p.task?.type === 'rush') {
    const lat = sim.toLocal(p.x + (p.vx || 0), p.z + (p.vz || 0)).lat - sim.toLocal(p.x, p.z).lat;
    pose.twist += Math.sign(lat || 1) * 0.35; pose.rootRoll += Math.sign(lat || 1) * 0.08;
    for (const a of pose.arms) { a.out = 0.04; a.elbow = 1.0; }
  }
  // AO4: an interior rusher's swim reads as a club: one arm chops down across, the other hand up
  const mv = p.moveVis;
  if (dl && mv?.kind === 'swim' && ['LDT', 'RDT', 'DT', 'NT', 'DT1', 'DT2'].includes(p.slot)) {
    const dt = t - mv.t;
    if (dt >= 0 && dt < 0.5) {
      const k = pulse(dt, 0, 0.5), a = pose.arms[mv.side > 0 ? 1 : 0], o = pose.arms[mv.side > 0 ? 0 : 1];
      a.pitch += (2.6 - 2.2 * Math.min(1, dt / 0.25) - a.pitch) * k; a.elbow += (0.2 - a.elbow) * k; a.out += (-0.2 - a.out) * k;
      o.pitch += (1.5 - o.pitch) * k; o.elbow += (0.9 - o.elbow) * k;
    }
  }
}

// ---------- Plan L / M accents (Dec 12 2026, render only, all in the lower body / arms before the planted-feet IK) ----------
const LINE_SLOTS = new Set(['LT', 'LG', 'C', 'RG', 'RT', 'LE', 'LDT', 'RDT', 'RE', 'NT', 'DT', 'DT1', 'DT2']);
export const LB_SLOTS = new Set(['LOLB', 'MLB', 'ROLB']);
export const SAFE_SLOTS = new Set(['FS', 'SS']);
const ACC = new WeakMap(); // per player: when he last scraped
const wrapAng = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const lerpTo = (o, key, v, k) => { o[key] += (v - o[key]) * k; };
export function accents(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id]) return;
  const b = sim.ball, live = sim.state === 'live', sp = Math.hypot(p.vx || 0, p.vz || 0), eg = p.engagement;
  const dirv = sim.dir || 1, down = -(p.vx || 0) * dirv, lat = Math.abs(p.vz || 0); // `down` > 0 = coming up toward the line
  const defending = sim.possTeam !== undefined && p.team !== sim.possTeam;
  const k = sim.kick, st = ACC.get(p) || (ACC.set(p, { scrape: -9 }), ACC.get(p));
  // UA8: linemen locked up when the whistle blows on a run keep driving their feet for ~0.5 s (short fast steps, pads low).
  if (live && eg) { st.engSim = sim; st.engAt = sim.t; }
  if (sim.state === 'dead' && st.engSim === sim && sim.deadT < 0.55 && sim.t - sim.deadT - st.engAt < 0.05 && sim.offPlay?.type === 'run' && LINE_SLOTS.has(p.slot)) {
    const w = Math.min(1, (0.55 - sim.deadT) / 0.2), q = time * 15 + p.id * 1.3;
    for (let j = 0; j < 2; j++) { const ph = q + j * Math.PI; pose.legs[j].hip += 0.45 * w * Math.sin(ph); pose.legs[j].knee += (0.55 * Math.max(0, Math.sin(ph + 1)) + 0.25) * w; }
    pose.lean += 0.25 * w; pose.crouch -= 0.06 * w;
  }
  // L3: a blocker losing to a bull rush is walked back: torso bent back, legs stiff and out in front, feet skidding.
  if (eg && eg.b === p && eg.d?.moveVis?.kind === 'bull' && p.anim === 'block') {
    const dt = sim.t - eg.d.moveVis.t, w = dt >= 0 && dt < 1 ? Math.min(1, dt / 0.12) * Math.min(1, (1 - dt) / 0.3) : 0, lose = Math.max(0, Math.min(1, (eg.bal || 0) / 10 + 0.35));
    const kk = w * lose;
    if (kk > 0) {
      const sk = Math.sin(time * 17 + p.id) * 0.07;
      pose.lean -= 0.34 * kk; pose.crouch += 0.07 * kk; pose.head -= 0.2 * kk;
      pose.legs[0].hip += (0.55 + sk) * kk; pose.legs[1].hip += (0.4 - sk) * kk; pose.legs[0].knee = Math.max(0.05, pose.legs[0].knee * (1 - 0.7 * kk)); pose.legs[1].knee = Math.max(0.05, pose.legs[1].knee * (1 - 0.6 * kk));
      pose.legs[0].out += 0.28 * kk; pose.legs[1].out += 0.28 * kk;
      for (const a of pose.arms) { lerpTo(a, 'elbow', 1.25, kk); lerpTo(a, 'pitch', 1.05, kk); }
    }
  }
  // W2 / W3: run blocks that win big or go low (upper body only: the planted-feet IK owns the legs).
  if (eg && p.anim === 'block' && eg.b && eg.d && eg.mode !== 'pass' && sim.offPlay?.type === 'run') {
    const win = eg.d === p ? Math.max(0, Math.min(1, ((eg.bal || 0) - 5) / 4)) : eg.b === p ? Math.max(0, Math.min(1, ((eg.bal || 0) - 5) / 4)) : 0;
    if (win > 0) { // W2 pancake: the beaten man is driven flat onto his back, the winner leans over him
      const sgn = eg.d === p ? -1 : 1;
      pose.lean += (sgn < 0 ? -0.6 : 0.35) * win; pose.head += (sgn < 0 ? -0.5 : 0.2) * win; pose.rootPitch = (pose.rootPitch || 0) + (sgn < 0 ? -0.2 : 0.12) * win;
      if (sgn < 0) for (const [k, a] of pose.arms.entries()) { lerpTo(a, 'pitch', 2.3, win); lerpTo(a, 'out', k ? 0.9 : -0.9, win); lerpTo(a, 'elbow', 0.3, win); }
    } else if (eg.b === p && p.id % 3 === 0) {
      // W3 cut block: a backside blocker on an outside run dives low at the knees (deterministic from his id)
      const c = sim.players[sim.ball?.carrier];
      if (c && Math.abs(c.z - p.z) > 2.5 && Math.abs(sim.offPlay.run?.aim?.[1] ?? 0) >= 2) {
        pose.lean += 0.55; pose.crouch += 0.18; pose.head += 0.25; pose.rootPitch = (pose.rootPitch || 0) + 0.16;
        for (const a of pose.arms) { lerpTo(a, 'pitch', 1.9, 0.9); lerpTo(a, 'elbow', 0.2, 0.9); }
      }
    }
  }
  // W1: both lines fire out at the snap: pitched forward, hands punching into the man across (upper body only).
  if (live && sim.t < 0.3 && !sim.isKick && LINE_SLOTS.has(p.slot)) {
    const w = Math.min(1, sim.t / 0.07) * Math.min(1, (0.3 - sim.t) / 0.1), pu = Math.min(1, sim.t / 0.18);
    pose.lean += 0.4 * w; pose.head -= 0.2 * w; pose.rootPitch = (pose.rootPitch || 0) + 0.1 * w;
    for (const a of pose.arms) { lerpTo(a, 'pitch', pose.lean + 0.8 + 0.5 * pu, w); lerpTo(a, 'elbow', 0.9 - 0.8 * pu, w); lerpTo(a, 'out', 0.12, w); }
  }
  // W4: a defender in a double team squeezes: shoulders turned, one arm driving between the two blockers.
  if (eg && eg.d === p && eg.helpers?.length && live) {
    const h = eg.helpers[0], sgn = Math.sign((h.z - eg.b.z) * dirv) || 1, s = sgn > 0 ? 1 : 0;
    pose.twist += sgn * 0.5; pose.lean += 0.12; pose.crouch -= 0.04;
    lerpTo(pose.arms[s], 'pitch', pose.lean + 1.0, 0.85); lerpTo(pose.arms[s], 'elbow', 0.15, 0.85); lerpTo(pose.arms[s], 'out', -0.12, 0.85);
    lerpTo(pose.arms[1 - s], 'elbow', 1.3, 0.7);
    if (/DT|NT/.test(p.slot || '')) { pose.crouch -= 0.07; pose.legs[0].out = (pose.legs[0].out || 0) + 0.12; pose.legs[1].out = (pose.legs[1].out || 0) + 0.12; pose.legs[0].knee += 0.25; pose.legs[1].knee += 0.25; } // EG6: the nose anchors, hips sunk, feet wide
  }
  // W7: a defender who just shed his block: the arm swings over the beaten man, then a forward burst lean (~0.3 s).
  if (live && p.team !== sim.offIdx) {
    if (eg && eg.d === p) st.engT = sim.t;
    else if (!eg && st.engT !== undefined && sim.t >= st.engT && sim.t - st.engT < 0.2) { st.shedT = sim.t; st.engT = undefined; }
    const dt = sim.t - (st.shedT ?? -9);
    if (dt >= 0 && dt < 0.3 && !BRACE_NO.has(p.anim)) {
      const w = Math.min(1, dt / 0.06) * Math.min(1, (0.3 - dt) / 0.1), a = pose.arms[p.id % 2];
      pose.lean += 0.35 * w; pose.crouch -= 0.05 * w; pose.head -= 0.15 * w;
      lerpTo(a, 'pitch', 2.4 - 1.2 * (dt / 0.3), w); lerpTo(a, 'out', 0.55, w); lerpTo(a, 'elbow', 0.5, w);
    }
  } else if (!live) { st.engT = undefined; st.shedT = undefined; }
  // L5: a linebacker scrapes along the line (square, hips low, quick chop), then triggers downhill on the runner.
  if (live && defending && LB_SLOTS.has(p.slot) && !eg && b?.state === 'held' && sim.offPlay?.type === 'run' && !BRACE_NO.has(p.anim)) {
    const c = sim.players[b.carrier];
    if (c && c.team !== p.team && sp > 1.2) {
      const dc = Math.hypot(c.x - p.x, c.z - p.z);
      if (lat > 1.1 * Math.max(0.5, Math.abs(down)) && dc > 2.5) {
        st.scrape = time; const w = Math.min(1, lat / 4);
        pose.crouch -= 0.1 * w; pose.lean += 0.04 * w; pose.twist *= 1 - 0.7 * w; pose.head -= 0.1 * w; // eyes in the backfield
        for (const a of pose.arms) { lerpTo(a, 'out', 0.5, w); lerpTo(a, 'elbow', 0.9, w); lerpTo(a, 'pitch', 0.5, w); }
        pose.carryArm = 2;
      } else if (time - st.scrape < 0.9 && down > 1.5 && dc < 6) {
        const w = Math.min(1, (6 - dc) / 3) * Math.min(1, down / 4); // the trigger: pads over the toes, arms out ahead to wrap
        pose.lean += 0.42 * w; pose.crouch -= 0.12 * w; pose.head -= 0.15 * w;
        for (const a of pose.arms) { lerpTo(a, 'pitch', 1.5, w); lerpTo(a, 'out', 0.3, w); lerpTo(a, 'elbow', 0.5, w); }
        pose.carryArm = 2;
      }
    }
  }
  // L8: a disguised safety. Before the snap he creeps in place, hips cocked toward the shell he is showing and head on a swivel;
  // at the snap he bails (hips turned, pedaling deep) or rotates down (leans into the run / flat).
  if (SAFE_SLOTS.has(p.slot) && p.disguised && !sim.isKick && p.team !== sim.offIdx) {
    const side = Math.sign(p.z) || 1;
    if (sim.state === 'presnap') {
      const sw = Math.sin(time * 1.6 + p.id * 2);
      pose.headYaw = (pose.headYaw || 0) + sw * 0.7; pose.twist += side * 0.18; pose.crouch -= 0.03;
      const cr = Math.sin(time * 5 + p.id) * 0.22; pose.legs[0].hip += cr; pose.legs[1].hip -= cr; // the little creeping steps
    } else if (live && sim.t < 1.1) {
      const w = Math.min(1, sim.t / 0.15) * Math.max(0, Math.min(1, (1.1 - sim.t) / 0.4));
      if (-down > 1.2) { pose.twist += side * 0.55 * w; pose.headYaw = (pose.headYaw || 0) + side * -0.4 * w; pose.crouch -= 0.07 * w; pose.lean -= 0.06 * w; pose.rootRoll += side * 0.06 * w; } // bail
      else if (down > 1.2) { pose.lean += 0.3 * w; pose.crouch -= 0.1 * w; pose.head -= 0.1 * w; } // rotate down
    }
  }
  // L10: once the whistle blows the chasers ease up, arms dropping and swinging loose, chest coming up.
  if (sim.state === 'dead' && sp > 1.5 && (p.anim === 'run' || p.anim === 'shuffle') && !BRACE_NO.has(p.anim)) {
    const w = Math.min(1, ((sim.deadT || 0) + 0.15) / 0.3) || 1;
    pose.lean -= 0.14 * w; pose.crouch += 0.03 * w; pose.head += 0.08 * w;
    const sw = Math.sin(time * 5 + p.id) * 0.22;
    pose.arms[0].pitch = 0.1 + sw; pose.arms[1].pitch = 0.1 - sw;
    for (const a of pose.arms) { a.elbow = 0.55; a.out = 0.14; }
    pose.carryArm = 2;
  }
  kickCues(pose, p, sim, time);
  kickCues3(pose, p, sim, time); // BD3 / BD7 / BD10
  if (!k || !sim.isKick) return;
  const me = sim.players[b?.carrier];
  // M6: a gunner with a jammer on him fights through: shoulder dipped into the vise, one arm swimming / ripping, then the other.
  if ((p.slot === 'GL' || p.slot === 'GR') && p.team === sim.offIdx && k.type === 'punt' && (!k.launched || sim.t - (k.launchT ?? 0) < 1.6)) {
    let jam = null, jd = 2.2;
    for (const q of sim.players) if (q.team !== p.team && q.state === 'active') { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < jd) { jd = d; jam = q; } }
    if (jam) {
      const w = Math.min(1, (2.2 - jd) / 1), ph = (time * 3.2 + p.id * 0.7) % 2, s = ph < 1 ? 1 : 0, u = ph % 1, sg = s ? -1 : 1, mvk = Math.sin(Math.PI * u);
      pose.crouch -= 0.1 * w; pose.lean += 0.2 * w; pose.rootRoll += sg * 0.16 * mvk * w; pose.twist += sg * 0.35 * mvk * w;
      lerpTo(pose.arms[s], 'pitch', 2.4, mvk * w); lerpTo(pose.arms[s], 'elbow', 1.0, mvk * w);
      lerpTo(pose.arms[1 - s], 'pitch', 0.5, w); lerpTo(pose.arms[1 - s], 'out', 0.45, w);
      pose.carryArm = 2;
    }
  }
  // M7: coverage men squeeze the returner: inside ~7 yd they break down (hips low, short choppy strides, arms wide).
  if (p.team === sim.offIdx && p.task?.type === 'cover' && me && me.team !== p.team && b.state === 'held' && sp > 1) {
    const d = Math.hypot(me.x - p.x, me.z - p.z);
    if (d < 7) {
      const w = Math.min(1, (7 - d) / 3.5);
      pose.crouch -= 0.13 * w; pose.lean += 0.1 * w; pose.head -= 0.1 * w;
      const ch = Math.sin(time * 24 + p.id) * 0.18 * w; pose.legs[0].hip += ch; pose.legs[1].hip -= ch; pose.legs[0].out += 0.12 * w; pose.legs[1].out += 0.12 * w;
      for (const a of pose.arms) { lerpTo(a, 'out', 0.55, w); lerpTo(a, 'elbow', 0.8, w); lerpTo(a, 'pitch', 0.9, w); }
      pose.carryArm = 2;
    }
  }
  // M8: the man who got a hand on a kick keeps both arms up and jumps into the block.
  if (k.blocked && k.blockedBy === p.id && sim.t - (k.blockedAt ?? sim.t) < 1.0) {
    const u = (sim.t - (k.blockedAt ?? sim.t)) / 1.0, w = Math.min(1, u / 0.1) * Math.max(0, 1 - Math.max(0, u - 0.55) / 0.45);
    for (const a of pose.arms) { lerpTo(a, 'pitch', 3.0, w); lerpTo(a, 'elbow', 0.1, w); lerpTo(a, 'out', 0.18, w); }
    pose.rootY += 0.3 * Math.sin(Math.min(1, u / 0.55) * Math.PI) * w; pose.lean -= 0.2 * w; pose.head -= 0.35 * w;
    pose.legs[0].knee += 0.6 * w; pose.legs[1].knee += 0.4 * w; pose.carryArm = 2;
  }
  // M9: an onside kick: everyone near the loose ball goes low for it; two or more at once make a scrum (flat out, reaching, piling).
  if (k.style === 'onside' && b && (b.state === 'loose' || (b.state === 'kick' && (b.bounces > 0 || b.y < 0.8)))) {
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d < 2.4) {
      let n = 0; for (const q of sim.players) if (q.state === 'active' && Math.hypot(b.x - q.x, b.z - q.z) < 2.4) n++;
      const w = Math.min(1, (2.4 - d) / 1.2), sc = n >= 2 ? 1 : 0.6;
      pose.lean += 0.75 * w * sc; pose.crouch -= 0.28 * w * sc; pose.head -= 0.3 * w;
      const jit = Math.sin(time * 13 + p.id * 3) * 0.2 * (n >= 2 ? 1 : 0) * w;
      for (const [i, a] of pose.arms.entries()) { lerpTo(a, 'pitch', 1.9 + (i ? jit : -jit), w); lerpTo(a, 'elbow', 0.3 + 0.2 * (n >= 2 ? 1 : 0), w); lerpTo(a, 'out', 0.2, w); }
      pose.twist += jit * 0.8; pose.carryArm = 2;
    }
  }
}


/**
 * Special-teams cues (render only, plan AN1 / AN10): the returner signals the up man before the kick (hand up, a beat at a time),
 * and a deep kick coming down behind him is taken over the shoulder (head and chest turned to it, both hands reaching).
 */
function kickCues(pose, p, sim, time) {
  if (!sim.isKick || p.task?.type !== 'returner') return;
  const b = sim.ball;
  if (sim.state === 'presnap') {
    const u = (time * 0.5 + p.id * 0.13) % 1, w = smooth01(0, 0.15, u) * smooth01(0.5, 0.35, u); // hand up ~0.7 s of every 2
    lerpTo(pose.arms[p.id % 2], 'pitch', 2.7, w); lerpTo(pose.arms[p.id % 2], 'elbow', 0.25, w); lerpTo(pose.arms[p.id % 2], 'out', 0.2, w);
    return;
  }
  // IG9: while the kick is still going up he points his blockers to their men (one arm out, ahead and to a side).
  if (b?.state === 'kick' && !b.bounces && b.vy > 0 && b.y > 3) {
    const w = Math.min(1, (b.y - 3) / 3), s = p.id % 2, u = Math.sin(time * 3 + p.id);
    pointArm(pose, s, (s ? 1 : -1) * (0.6 + 0.3 * u), 0.15, 1, 0.1, w); pose.headYaw = (pose.headYaw || 0) + (s ? -1 : 1) * 0.3 * w;
    return;
  }
  if (b?.state !== 'kick' || b.y < 1.5) return;
  const f = p.facing || 0, qx = b.x - p.x, qz = b.z - p.z, lx = qx * Math.sin(f) - qz * Math.cos(f), lz = qx * Math.cos(f) + qz * Math.sin(f);
  if (lz > -0.5 || Math.hypot(qx, qz) > 30) return;
  const w = Math.min(1, -lz / 3), sg = Math.sign(lx || 1);
  pose.headYaw = (pose.headYaw || 0) - sg * 1.0 * w; pose.twist += sg * 0.45 * w; pose.head -= 0.25 * w;
  for (const a of pose.arms) { lerpTo(a, 'pitch', 1.7, w); lerpTo(a, 'elbow', 0.3, w); lerpTo(a, 'out', 0.2, w); }
}

// ---------- Offense cues (Dec 12 2026, plan K): pump fake, pitch, scramble, ball security, ball switch ----------
const PUMP_DUR = 0.6;
export const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 0..1 through a QB's pump fake (sim human.js pumpFake stamps sim._pumpT), else null. */
export function pumpPhase(p, sim) {
  if (!sim || sim._pumpT == null || p.slot !== 'QB' || sim.passThrown || sim.ball?.carrier !== p.id || sim.ball.state !== 'held') return null;
  const u = (sim.t - sim._pumpT) / PUMP_DUR;
  return u >= 0 && u < 1 ? u : null;
}
/** The QB who just pitched (ball in flight to the back, `ball.pitch`), with how long ago: null for anyone else. */
export function pitchPhase(p, sim) {
  const b = sim?.ball;
  if (!b || !b.pitch || b.state !== 'snap' || p.anim !== 'throw' || p.id === b.carrier) return null;
  const to = sim.players[b.carrier];
  if (!to || to.team !== p.team) return null;
  return to;
}
/** A QB scrambling with the ball before he throws it (CPU phase 'scramble', or he took off past the pocket). */
export function isScrambling(p, sim) {
  if (!sim || sim.state !== 'live' || p.slot !== 'QB' || p.team !== sim.offIdx || sim.passThrown) return false;
  const b = sim.ball;
  if (!b || b.carrier !== p.id || b.state !== 'held' || p.state !== 'active' || p.anim !== 'run') return false;
  if (Math.hypot(p.vx, p.vz) < 2.5 || sim.offPlay?.type !== 'pass') return false;
  return !!(sim.scramble || p.task?.phase === 'scramble' || sim.qbCrossed);
}
// Per-runner smoothed state for the cues that need a ramp (and the visible ball-arm switch).
export const CST = new WeakMap();
export function cueState(p, time) {
  let st = CST.get(p);
  if (!st) { st = { arm: p.ballArm === -1 ? 0 : 1, from: 0, s: 1, last: time, dt: 0, wantT: 0, prot: 0, open: 0, scr: 0 }; CST.set(p, st); }
  if (time !== st.last) { st.dt = Math.min(0.1, Math.max(0, time - st.last)); st.last = time; } // (a second look in the same frame keeps dt)
  return st;
}
/** AB7: the ball only crosses the chest in the open field: not with a defender close (1.8 yd) and never toward the side one is on (4 yd). */
export function armShut(p, sim, toArm) {
  const s = toArm === 1 ? 1 : -1, c = Math.cos(p.facing), n = Math.sin(p.facing);
  for (const q of sim.players) {
    if (q.team === p.team || q.state !== 'active') continue;
    const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz;
    if (d2 < 3.3 || (d2 < 16 && s * (c * dz - n * dx) > 0 && c * dx + n * dz > -1)) return true;
  }
  return false;
}
/** K13: the arm the ball is visibly in. The sim flips `ballArm` instantly (outside arm, away from the sideline traffic): the picture
 *  waits until the flip has held 0.25 s, then takes 0.45 s to move the ball across the chest (st.s 0..1, st.from -> st.arm). */
// TB10: the switch starts on a footfall (stride phase 0 / 0.5), never mid-stride (a cap of 0.7 s keeps it from waiting forever).
export function ballArmState(p, time, carrying, shut) {
  const st = cueState(p, time), want = p.ballArm === -1 ? 0 : 1;
  if (!carrying) { st.arm = want; st.s = 1; st.wantT = 0; return st; }
  if (st.s < 1) st.s = Math.min(1, st.s + st.dt / 0.45);
  else if (want !== st.arm) { st.wantT = shut && shut(want) ? 0 : st.wantT + st.dt; if (st.wantT > 0.25 && (GAIT_PH < 0 || GAIT_PH % 0.5 < 0.14 || st.wantT > 0.7)) { st.from = st.arm; st.arm = want; st.s = 0; st.wantT = 0; } }
  else st.wantT = 0;
  return st;
}
export const CRADLE = { pitch: 0.12, elbow: 2.15, out: -0.12 }; // elbow on the ribs, the ball high and tight on the chest
export const COVER = { pitch: 0.75, elbow: 1.75, out: 0.05, twist: -1 }; // the free forearm flat across the chest over the ball, below the chin (it stood up in front of his face)
const mixArm = (a, pitch, elbow, out, k) => { a.pitch += (pitch - a.pitch) * k; a.elbow += (elbow - a.elbow) * k; a.out += (out - a.out) * k; a.twist = (a.twist || 0) * (1 - k); };

/**
 * After the gait (it has written the mocap arms): cues that blend over whatever the arms are doing.
 *  K3  a scrambling QB's free arm points / waves downfield at his most open receiver;
 *  K8  a receiver whose route is done raises the hand nearest the QB while he extends the play;
 *  K12 a runner with a defender within ~1.5 yd covers the ball with the other arm too;
 *  K13 the ball moves across the chest to the other arm instead of popping.
 */
export function offensePost(pose, p, sim, time) {
  if (!sim || sim.state !== 'live' || p.state !== 'active') return;
  // R15: behind a QB sneak / tush push the offense drives the pile: pads low, legs churning in short fast steps.
  { const hc = sim.ball?.state === 'held' ? sim.players[sim.ball.carrier] : null;
    if (hc && hc !== p && hc.task?.sneak && p.team === hc.team && p.anim === 'block' && Math.hypot(p.x - hc.x, p.z - hc.z) < 5) {
      const q = time * 15 + p.id * 1.3;
      for (let k = 0; k < 2; k++) { const ph = q + k * Math.PI; pose.legs[k].hip += 0.5 * Math.sin(ph); pose.legs[k].knee += 0.6 * Math.max(0, Math.sin(ph + 1)) + 0.3; }
      pose.lean += 0.22; pose.crouch -= 0.07;
    } }
  const st = cueState(p, time), b = sim.ball, dt = st.dt || 0;
  const holder = b && b.state === 'held' && b.carrier === p.id;
  // --- K3 scramble
  // The free arm points in short bursts (~1 s in 3), not held out the whole scramble.
  // Only while he can still throw (behind the line; past it he just runs, ball tucked).
  const scr = isScrambling(p, sim) && !sim.qbCrossed && (p.x - sim.losX) * (sim.dir || 1) < -0.5 && Math.sin(time * 2.1 + p.id * 1.3) > 0.35;
  st.scr += ((scr ? 1 : 0) - st.scr) * Math.min(1, dt * 8);
  if (st.scr > 0.02) {
    const free = st.arm === 0 ? 1 : 0, fs = free ? 1 : -1;
    let tgt = null, best = -1e9;
    const dir = sim.dir || 1;
    for (const q of sim.players) {
      if (q.team !== p.team || q === p || q.slot === 'QB' || q.state !== 'active' || !['WR', 'TE', 'HB', 'FB'].includes(q.pos)) continue;
      const dd = Math.hypot(q.x - p.x, q.z - p.z);
      if (dd > 32 || dd < 2) continue;
      const sc = (q.x - p.x) * dir + (q.task?.drill ? 6 : 0) - dd * 0.2;
      if (sc > best) { best = sc; tgt = q; }
    }
    const fwd = tgt ? (Math.cos(p.facing) * (tgt.x - p.x) + Math.sin(p.facing) * (tgt.z - p.z)) : 1;
    const lat = tgt ? (Math.cos(p.facing) * (tgt.z - p.z) - Math.sin(p.facing) * (tgt.x - p.x)) : 0;
    const ang = Math.atan2(lat, Math.max(0.5, fwd)); // + = to his right
    const wave = Math.sin(time * 9 + p.id) * 0.16;
    const a = pose.arms[free];
    mixArm(a, 1.95 + wave * 0.5, 0.3 + Math.abs(wave) * 0.4, Math.max(-0.45, Math.min(1.25, fs * ang * 1.1 + 0.15)), st.scr);
    pose.twist += -fs * 0.12 * st.scr; pose.head -= 0.05 * st.scr; pose.lean -= 0.05 * st.scr;
    pose.headYaw = (pose.headYaw || 0) + Math.max(-0.5, Math.min(0.5, ang)) * 0.5 * st.scr; // eyes downfield
    pose.carryArm = pose.carryArm; // (the ball arm already keeps its cradle)
  }
  // --- K8 receivers: "I'm open"
  let qbX = null;
  if (b && b.state === 'held' && !holder && p.team === sim.offIdx && p.task && (p.task.drill || p.task.done) && ['WR', 'TE', 'HB', 'FB'].includes(p.pos)) {
    const q = sim.players[b.carrier];
    if (q && q.team === p.team && isScrambling(q, sim) && Math.hypot(q.x - p.x, q.z - p.z) < 38 && (p.anim === 'run' || p.anim === 'idle' || p.anim === 'shuffle')) qbX = q;
  }
  st.open += ((qbX ? 1 : 0) - st.open) * Math.min(1, dt * 7);
  if (st.open > 0.02) {
    const q = qbX || st.lastQb;
    if (qbX) st.lastQb = qbX;
    const s = q ? sideOf(p, q.x, q.z) : 0, a = pose.arms[s];
    const wave = Math.sin(time * 7.5 + p.id * 1.7);
    mixArm(a, 2.85, 0.2 + 0.1 * (wave + 1), 0.35 + wave * 0.28, st.open);
    pose.head -= 0.12 * st.open; // eyes on the QB, chin up
  }
  // --- K12 ball security in traffic
  let prot = 0;
  if (holder && !p.protect && !p.move && p.task?.type !== 'qb_pass' && !(p.slot === 'QB' && !sim.qbCrossed) && p.anim !== 'celebrate' && !sim.passThrown) {
    for (const d of sim.players) {
      if (d.team === p.team || d.state !== 'active' || d.engagement) continue;
      const dd = Math.hypot(d.x - p.x, d.z - p.z);
      if (dd < 1.6) { prot = 1; break; }
      if (dd < 2.4) prot = Math.max(prot, (2.4 - dd) / 0.8 * 0.6);
    }
  }
  st.prot += (prot - st.prot) * Math.min(1, dt * 9);
  if (holder && st.prot > 0.02) {
    const free = pose.arms[st.arm === 0 ? 1 : 0], own = pose.arms[st.arm];
    for (const key in COVER) free[key] += (COVER[key] - free[key]) * st.prot; // across the front of the ball
    mixArm(own, 0.15, 2.25, -0.28, st.prot * 0.8); // pulled in tight
    pose.lean += 0.06 * st.prot; pose.crouch -= 0.03 * st.prot;
  }
  // --- K13 the switch
  if (holder && st.s < 1) {
    const s = st.s, nw = pose.arms[st.arm], ol = pose.arms[st.from];
    const wnew = s < 0.5 ? smooth01(0, 0.5, s) : 1 - smooth01(0.5, 1, s); // reach across to the ball, then settle into the cradle
    if (s < 0.5) mixArm(nw, 1.15, 1.35, -0.62, wnew); else { mixArm(nw, 1.15, 1.35, -0.62, wnew); const c = smooth01(0.5, 1, s); mixArm(nw, CRADLE.pitch, CRADLE.elbow, CRADLE.out, c); }
    const hold = 1 - smooth01(0.3, 0.9, s); // the old arm lets go and goes back to swinging
    mixArm(ol, CRADLE.pitch, CRADLE.elbow, CRADLE.out, hold);
    pose.twist += (st.arm ? 1 : -1) * -0.08 * Math.sin(Math.PI * s);
  }
}

/** K2: pump fake. The ball goes back by the ear (shoulders close), the arm comes forward and STOPS short while the shoulders open
 *  toward the target, then it comes back to the chest. The ball stays in the throwing hand throughout. */
export function pumpPose(pose, p, u) {
  const a = smooth01(0, 0.3, u), b = smooth01(0.3, 0.52, u), c = smooth01(0.6, 1, u);
  const th = pose.arms[0], gd = pose.arms[1];
  th.pitch = 0.62 + 1.83 * a - 0.45 * b - 1.38 * c; th.elbow = 1.95 - 0.4 * a - 1.05 * b + 1.5 * c; th.out = -0.3 + 1.0 * a - 0.5 * b - 0.2 * c; th.twist = 0;
  gd.pitch = 0.62 + 0.7 * a + 0.2 * b - 0.9 * c; gd.elbow = 1.95 - 0.8 * a - 0.25 * b + 1.05 * c; gd.out = -0.3 + 0.55 * a - 0.15 * b - 0.4 * c; gd.twist = 0; // MF2: the guide hand rides along with the pump and meets the ball coming back
  pose.carryArm = 2;
  pose.twist += -0.7 * a + 1.45 * b - 0.75 * c;
  pose.lean += 0.04 + 0.2 * b * (1 - c); pose.head = -0.12;
  pose.crouch -= 0.05 * (a - c);
  pose.legs[1].hip = 0.1 + 0.3 * (b - c); pose.legs[1].knee = 0.2 + 0.2 * (b - c);
  pose.legs[0].hip = -0.06 - 0.2 * (b - c); pose.legs[0].knee = 0.25 + 0.2 * (b - c);
  pose.ballHand = u > 0.08 && u < 0.85 ? 0 : -1;
  if (pose.ballHand < 0) delete pose.ballHand;
}
/** K6: pitch. Both hands swing the ball underhand from the hip toward the back, the near foot steps at him, the chest follows. */
export function pitchPose(pose, p, to, t) {
  const s = sideOf(p, to.x, to.z), fs = s ? -1 : 1;
  const e = smooth01(0, 0.3, t), fol = smooth01(0.3, 0.55, t);
  for (const [i, a] of pose.arms.entries()) {
    const near = i === s;
    a.pitch = 0.15 + 1.25 * e - 0.55 * fol; a.elbow = 0.95 - 0.7 * e + 0.2 * fol; a.out = (near ? 0.12 : -0.42) + (near ? 0.12 : 0.3) * e; a.twist = 0;
  }
  pose.carryArm = 2;
  pose.twist += -fs * (0.2 + 0.45 * e - 0.25 * fol); pose.lean += 0.14 + 0.12 * e; pose.head = -0.1; pose.headYaw = (pose.headYaw || 0) + fs * 0.1;
  pose.crouch -= 0.07;
  pose.legs[s].hip = 0.35 * e + 0.1; pose.legs[s].knee = 0.45 - 0.15 * e; pose.legs[s].out = 0.18 * e; // the stride toward the back
  pose.legs[1 - s].hip = -0.2 * e; pose.legs[1 - s].knee = 0.3 + 0.15 * e;
}

// ---- Offense cues, plan K (K1 head / K7 / K9 / K10 / K16 / K17) -----------------------------------------------------------------
// Render only: everything reads the sim's tasks (route points, the stalk target, the pull flag) and positions. Turn direction
// convention below: lat > 0 = a turn toward his right; twist < 0 / headYaw > 0 = shoulders / eyes toward his right.
const SHAKE_ROUTES = new Set(['in', 'out', 'quick_out', 'deep_out', 'slant', 'dig', 'post', 'skinny_post', 'corner', 'whip', 'zig', 'out_up']);
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** K7: where a route runner is relative to a sharp break: { k 0..1, pre, turn (+1 right / -1 left) } or null. */
function routeBreak(p, sim) {
  const tk = p.task;
  if (tk?.type !== 'route' || !tk.pts || !tk.name || tk.settled) return null;
  const name = String(tk.name).replace(/_(l|r)$/, '');
  if (!SHAKE_ROUTES.has(name)) return null;
  const pts = tk.pts, i = tk.idx | 0, dir = sim.dir || 1;
  let best = null;
  const test = (bi, pre) => {
    const B = pts[bi], nx = pts[bi + 1], pv = bi > 0 ? pts[bi - 1] : null;
    if (!B || !nx) return;
    const ix = pv ? B.x - pv.x : dir, iz = pv ? B.z - pv.z : 0, ox = nx.x - B.x, oz = nx.z - B.z;
    const il = Math.hypot(ix, iz), ol = Math.hypot(ox, oz);
    if (il < 0.3 || ol < 0.3) return;
    const cos = (ix * ox + iz * oz) / (il * ol), lat = (ix * oz - iz * ox) / (il * ol);
    if (Math.acos(Math.max(-1, Math.min(1, cos))) < 0.5) return;
    const d = Math.hypot(p.x - B.x, p.z - B.z);
    const k = pre ? smooth01(1.7, 0.35, d) : 1 - smooth01(0.1, 1.1, d);
    if (k > 0.02 && (!best || k > best.k)) best = { k, pre, turn: Math.sign(lat) || 1 };
  };
  test(i, true); // the break ahead (pts[i] is the corner he is running to)
  if (i >= 1) test(i - 1, false); // the one he just made
  return best;
}

/** K1: the quarterback's play-action fake phase (matches the arms in qbCarriage), or null. */
function fakePhase(p, sim) {
  const tk = p.task, b = sim.ball;
  if (tk?.type !== 'qb_pass' || !tk.fake || b.state !== 'held' || b.carrier !== p.id || sim.passThrown || sim.t >= tk.fake.until + 0.35) return null;
  const u = Math.max(0, sim.t) / (tk.fake.until + 0.35), s = sideOf(p, tk.fake.x, tk.fake.z);
  const rel = wrapA(Math.atan2(tk.fake.z - p.z, tk.fake.x - p.x) - p.facing); // + = the back is to his right
  return { u, s, T: Math.max(0.35, Math.min(1.05, Math.abs(rel) * 0.85)), ext: smooth01(0, 0.28, u) * (1 - smooth01(0.56, 0.78, u)), hip: smooth01(0.56, 0.78, u) * (1 - smooth01(0.84, 1, u)) };
}

/** The defender a blocker is working: the stalk / run-block target, else the nearest defender in front within `r`. */
function blockTarget(p, sim, r) {
  const t = p.task?.target;
  const d = t !== undefined && t >= 0 ? sim.players[t] : null;
  if (d && d.team !== p.team && d.state !== 'down') return d;
  let best = null, bd = r;
  for (const q of sim.players) {
    if (q.team === p.team || q.state !== 'active') continue;
    const dd = Math.hypot(q.x - p.x, q.z - p.z);
    if (dd < bd) { bd = dd; best = q; }
  }
  return best;
}

/**
 * stage lower (computePose, before the gait's planted-feet IK): hips / pads.   stage upper (after it): shoulders, arms, head.
 *  K1  QB play fake: shoulders turn to the back while the head stays downfield.
 *  K7  receivers: a head / shoulder jab the other way at the top of in / out / slant / dig breaks, then the whip through.
 *  K9  stalk blocking: knees bent, hands up at the defender's chest, a sway as he mirrors him.
 *  K10 back's cut-back: a hard plant when his direction turns sharply (sinks, leans against the new line, outside arm out).
 *  K16 fullback lead block: pads low, one shoulder on the defender, the near arm driving.
 *  K17 pulling guard: hips open and a drop step, then he runs along the line with his shoulders still square to it.
 */
export function offenseCues(pose, p, sim, time, lower) {
  if (!sim || sim.state !== 'live' || p.state !== 'active' || !p.task) return;
  const tk = p.task, st = cueState(p, time), dt = st.dt || 0, dir = sim.dir || 1, b = sim.ball;
  const run = sim.offPlay?.type === 'run';
  const sp = Math.hypot(p.vx, p.vz), engaged = !!p.engagement;
  const k1 = Math.min(1, dt * 9);
  // --- K1 (upper only; the arms are in qbCarriage)
  if (!lower && p.slot === 'QB') {
    const fk = fakePhase(p, sim), fs = fk && fk.s ? -1 : 1;
    if (fk) st.fT = fk.T;
    st.fk = (st.fk || 0) + ((fk ? fk.ext : 0) - (st.fk || 0)) * k1;
    st.fh = (st.fh || 0) + ((fk ? fk.hip : 0) - (st.fh || 0)) * k1;
    if (st.fk > 0.01 || st.fh > 0.01) {
      const sg = fk ? fs : st.fs || 1, T = st.fT || 0.6;
      pose.twist += -sg * T * st.fk + sg * 0.12 * st.fh; // chest turned to the back
      pose.headYaw = (pose.headYaw || 0) - sg * T * 0.9 * st.fk; // eyes stay downfield
      if (fk) st.fs = fs;
    }
  }
  // --- K7 route breaks (upper)
  if (!lower && !engaged) {
    const rb = routeBreak(p, sim);
    const want = rb ? rb.k : 0;
    if (rb) { st.rbTurn = rb.turn; st.rbPre = rb.pre; }
    st.rb = (st.rb || 0) + (want - (st.rb || 0)) * Math.min(1, dt * 14);
    if (st.rb > 0.02) {
      const jab = st.rbPre ? -1 : 0.45; // before the break he sells the other way, after it the shoulders whip through
      pose.twist += -(st.rbTurn || 1) * jab * 0.55 * st.rb;
      pose.headYaw = (pose.headYaw || 0) + (st.rbTurn || 1) * jab * 0.6 * st.rb;
      pose.rootRoll = (pose.rootRoll || 0) + (st.rbTurn || 1) * jab * 0.1 * st.rb; // the far shoulder dips
    }
  }
  // --- K9 stalk blocking
  let stalkK = 0, sd = null;
  if (tk.type === 'stalk' && !engaged) {
    sd = blockTarget(p, sim, 4);
    if (sd) stalkK = smooth01(3.6, 1.9, Math.hypot(sd.x - p.x, sd.z - p.z));
  }
  st.stalk = (st.stalk || 0) + (stalkK - (st.stalk || 0)) * Math.min(1, dt * 8);
  if (st.stalk > 0.02) {
    const k = st.stalk, sway = Math.sin(time * 7.5 + p.id * 1.3);
    const drive = sim.offPlay?.screen && b?.state === 'held' && sim.players[b.carrier]?.team === p.team ? 1 : 0; // W12: screen caught: drive, don't wait
    if (lower) { pose.crouch -= 0.13 * k; pose.lean += ((0.48 + 0.3 * drive) - pose.lean) * 0.6 * k; pose.legs[0].knee += 0.3 * k; pose.legs[1].knee += 0.3 * k; }
    else {
      for (const [i, a] of pose.arms.entries()) mixArm(a, pose.lean + 0.7 + 0.5 * drive + (i ? sway : -sway) * 0.08 * (1 - drive), 0.55 - 0.3 * drive + 0.1 * (i ? -sway : sway), -0.14, k); // hands up at his chest
      pose.rootRoll = (pose.rootRoll || 0) + sway * 0.05 * k; pose.twist += sway * 0.07 * k; pose.head = -0.25 * k + pose.head * (1 - k);
    }
  }
  // --- K16 fullback lead block
  let leadK = 0, ld = null, lSide = 0;
  if (p.pos === 'FB' && run && (tk.type === 'run_block' || tk.type === 'escort')) {
    const c = b.state === 'held' ? sim.players[b.carrier] : null;
    if (c && c !== p && (p.x - c.x) * dir > -0.4 && Math.hypot(c.x - p.x, c.z - p.z) < 9) {
      ld = blockTarget(p, sim, 4.5);
      if (ld) { leadK = engaged ? 1 : smooth01(4.4, 1.6, Math.hypot(ld.x - p.x, ld.z - p.z)); lSide = Math.cos(p.facing) * (ld.z - p.z) - Math.sin(p.facing) * (ld.x - p.x) > 0 ? 0 : 1; }
    }
  }
  st.lead = (st.lead || 0) + (leadK - (st.lead || 0)) * Math.min(1, dt * 9);
  if (st.lead > 0.02) {
    const k = st.lead, fs = lSide ? -1 : 1;
    if (lower) { pose.crouch -= 0.12 * k; pose.lean += 0.3 * k; }
    else {
      pose.twist += -fs * 0.3 * k; pose.head = -0.3 * k + pose.head * (1 - k); // the lead shoulder turns into him, eyes on his chest
      if (!engaged) {
        mixArm(pose.arms[lSide], pose.lean + 0.95, 0.35, -0.1, k); // the near arm drives through him
        mixArm(pose.arms[1 - lSide], 0.2, 1.4, 0.05, k); // the other is tucked low
      }
    }
  }
  // --- K17 pulling guard
  const pullOn = tk.type === 'run_block' && tk.pull && !tk.pulled && !engaged;
  st.pull = (st.pull || 0) + ((pullOn ? 1 : 0) - (st.pull || 0)) * Math.min(1, dt * 7);
  if (st.pull > 0.02) {
    const k = st.pull, drop = 1 - smooth01(0.05, 0.38, sim.t);
    if (lower) { pose.lean += (0.42 - pose.lean) * k - 0.18 * drop * k; pose.crouch -= (0.12 + 0.06 * drop) * k; }
    else {
      const down = dir > 0 ? 0 : Math.PI, rel = wrapA(down - p.facing);
      pose.twist += -Math.max(-0.85, Math.min(0.85, rel * 0.75)) * k; // hips run along the line, shoulders stay square to it
      pose.headYaw = (pose.headYaw || 0) + Math.max(-0.6, Math.min(0.6, rel * 0.5)) * k; // eyes to the hole
      for (const a of pose.arms) { a.elbow = Math.min(a.elbow, 1.45); a.pitch += 0.12 * k; } // fists up, tight
      pose.rootRoll = (pose.rootRoll || 0) + Math.sign(rel || 1) * 0.1 * k * drop; // the drop step opens the hips
    }
  }
  // --- K10 cut-back plant
  if (!engaged && run && (p.pos === 'HB' || p.pos === 'FB') && (tk.type === 'carrier' || tk.type === 'run_path') && b.state === 'held' && b.carrier === p.id) {
    const h = Math.atan2(p.vz, p.vx);
    if (st.hRef === undefined || sp < 2) st.hRef = h;
    const turn = wrapA(h - st.hRef);
    if (sp > 3.4 && Math.abs(turn) > 0.62 && (st.cb || 0) < 0.15) { st.cb = 1; st.cbDir = Math.sign(Math.sin(turn)) || 1; CUTBACKS.n++; }
    st.hRef += wrapA(h - st.hRef) * Math.min(1, dt * 4.5);
  } else if (st.hRef !== undefined && !(p.pos === 'HB' || p.pos === 'FB')) st.hRef = undefined;
  if ((st.cb || 0) > 0.01) {
    const k = st.cb < 0.5 ? Math.sqrt(st.cb * 2) : 1, cd = st.cbDir || 1;
    if (lower) { pose.crouch -= 0.12 * k; pose.lean += 0.22 * k; pose.rootRoll = (pose.rootRoll || 0) + cd * 0.26 * k; }
    else {
      pose.twist += -cd * 0.3 * k; pose.headYaw = (pose.headYaw || 0) + cd * 0.3 * k;
      const out = pose.arms[cd > 0 ? 1 : 0]; out.out += 0.5 * k; out.pitch += 0.25 * k; // the outside arm flares for balance
    }
    if (!lower) st.cb = Math.max(0, st.cb - dt / 0.45);
  }
}
// ---- Backs and receivers, plan AK / AL (render only, reads tasks and positions) -------------------------------------------
// AK1 patience  AK2 jump cut  AK3 lowered shoulder  AK4 eyes on the hole  AK6 dead-leg  AK7 loose ball arm in the open  AK8 churning fall
// AK9 low pass-protect  AK10 checkdown turn  AL1 press swipe  AL3 comeback sink  AL6 seam look  AL7 crack block  AL9 (toetap case)  AL10 non-target turns.
// (Skipped, already there: AK5 spin arm, AL2 K7 head jab, AL4 reach window 0.55 s, AL5 stiffArmAim, AL8 locoPost / drop gesture.)
const DEF_LB = new Set(['OLB', 'MLB']);
const relTo = (p, x, z) => wrapA(Math.atan2(z - p.z, x - p.x) - p.facing); // + = toward his right
function nearestFoe(p, sim, r) {
  let best = null, bd = r;
  for (const q of sim.players) {
    if (q.team === p.team || q.state !== 'active') continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < bd) { bd = d; best = q; }
  }
  return best ? { q: best, d: bd } : null;
}
export function backCues(pose, p, sim, time, lower) {
  if (!sim || p.state === 'down') return;
  const st = cueState(p, time), dt = st.dt || 0, dir = sim.dir || 1, b = sim.ball, tk = p.task;
  const lerp = (key, want, rate = 9) => (st[key] = (st[key] || 0) + (want - (st[key] || 0)) * Math.min(1, dt * rate));
  const back = p.pos === 'HB' || p.pos === 'FB';
  // AK8: a back going down forward on short yardage keeps his legs driving into the pile
  if (lower && (p.anim === 'falling' || p.anim === 'down') && p.animT < 0.9 && p.fallDir?.fwd > 0.3 && back && (p.x - sim.losX) * dir < 4) {
    const q = time * 17 + p.id;
    for (let i = 0; i < 2; i++) { const ph = q + i * Math.PI; pose.legs[i].hip += 0.35 * Math.sin(ph); pose.legs[i].knee += 0.3 + 0.35 * Math.max(0, Math.sin(ph + 1)); }
  }
  if (sim.state !== 'live' || p.state !== 'active') return;
  const sp = Math.hypot(p.vx, p.vz), holder = b?.state === 'held' && b.carrier === p.id;
  const run = sim.offPlay?.type === 'run', engaged = !!p.engagement;
  if (holder && back && run && tk?.type === 'carrier') {
    const crowd = nearestFoe(p, sim, 6), pre = (p.x - sim.losX) * dir < 1.2 && sim.handedOff;
    // AK1: gap runs: choppy feet and a low body while the hole opens;  AK4: eyes on the aim point through the mesh
    lerp('pat', pre && sim.offPlay.run?.scheme === 'gap' && sp < 5.5 ? 1 : 0);
    if (lower && st.pat > 0.02) {
      const q = time * 19 + p.id;
      pose.crouch -= 0.05 * st.pat; pose.rootY += Math.abs(Math.sin(q)) * 0.025 * st.pat;
      for (let i = 0; i < 2; i++) pose.legs[i].knee += 0.25 * Math.max(0, Math.sin(q + i * Math.PI)) * st.pat;
    }
    const aim = sim.offPlay.run?.aim;
    lerp('eye', pre && aim ? 1 : 0, 7);
    if (!lower && st.eye > 0.02) { const w = sim.toWorld(aim[0], aim[1]); pose.headYaw = (pose.headYaw || 0) + Math.max(-0.7, Math.min(0.7, relTo(p, w.x, w.z))) * 0.8 * st.eye; }
    // AK2: some hard cut-back plants become a jump cut: both feet off the turf, down a step to the side
    if (st.cb > 0.9 && !(st.jc > 0) && sp > 5.5 && p.id % 2 === 0) st.jc = 1;
    if (lower && st.jc > 0) {
      const h = Math.sin((1 - st.jc) * Math.PI);
      pose.rootY += 0.13 * h; for (const l of pose.legs) { l.knee += 0.7 * h; l.hip += 0.3 * h; }
      st.jc = Math.max(0, st.jc - dt / 0.3);
    }
    // AK3: near the sideline with a tackler closing: pads down, the near shoulder lowered into him
    lerp('sh', Math.abs(p.z) > 23.3 && crowd && crowd.d < 3 && sp > 3.5 ? 1 : 0);
    if (st.sh > 0.02) {
      if (crowd) st.shS = relTo(p, crowd.q.x, crowd.q.z) > 0 ? 1 : -1;
      if (lower) { pose.crouch -= 0.1 * st.sh; pose.lean += 0.2 * st.sh; } else { pose.twist += -(st.shS || 1) * 0.3 * st.sh; pose.head += 0.2 * st.sh; }
    }
    // AK6: dead-leg: one planted half step as a closing defender arrives, once a play
    if (st.dlSim !== sim) { st.dlSim = sim; st.dl = 0; st.dlDone = false; }
    if (!st.dlDone && crowd && crowd.d < 3.2 && crowd.d > 1.8 && sp > 4 && p.id % 3 === 0) { st.dl = 1; st.dlDone = true; }
    if (lower && st.dl > 0) {
      const h = Math.sin((1 - st.dl) * Math.PI);
      pose.legs[1].hip += 0.5 * h; pose.legs[1].knee += 0.4 * h; pose.rootRoll = (pose.rootRoll || 0) + 0.1 * h; pose.crouch -= 0.04 * h;
      st.dl = Math.max(0, st.dl - dt / 0.28);
    }
    // AK7: in the open the ball arm hangs a little looser, in a crowd it stays tight (K12)
    lerp('loose', !crowd && sp > 6 ? 1 : 0, 4);
    if (!lower && st.loose > 0.02 && pose.carryArm !== 2) { const a = pose.arms[st.arm]; a.elbow += 0.18 * st.loose; a.out += 0.08 * st.loose; }
  } else { st.pat = st.eye = st.sh = st.loose = 0; }
  // AK9: a back picking up a linebacker / defensive back who comes in: hips sunk, hands low
  if (back && tk?.type === 'pass_block' && !holder) {
    const t = blockTarget(p, sim, 1.7);
    lerp('cut', t && !['DE', 'DT'].includes(t.pos) ? 1 : 0, 10);
    if (st.cut > 0.02) { if (lower) { pose.crouch -= 0.2 * st.cut; pose.lean += 0.35 * st.cut; } else for (const a of pose.arms) mixArm(a, 0.7, 0.9, 0.25, st.cut * 0.7); }
    // EF7: no one yet: his set, knees bent, hands up at the chest, eyes inside on the backers
    lerp('pset', !t && sim.state === 'live' && Math.hypot(p.vx, p.vz) < 2 ? 1 : 0, 6);
    if (st.pset > 0.02) {
      if (lower) { pose.crouch -= 0.12 * st.pset; pose.lean += 0.12 * st.pset; }
      else { for (const a of pose.arms) mixArm(a, 0.95, 1.6, 0.1, st.pset * 0.8); pose.headYaw = (pose.headYaw || 0) + Math.sign(relTo(p, sim.ball.x, sim.ball.z) || 1) * 0.25 * st.pset; } // headYaw + = his right
    }
  } else if (st.pset) st.pset = 0;
  // AK10: a checkdown caught and turned upfield: the plant foot digs in, hips swing round
  if (holder && back && sim.passThrown) { if (st.ckT === undefined) st.ckT = time; } else if (!holder) st.ckT = undefined;
  const ck = st.ckT !== undefined ? 1 - smooth01(0.1, 0.4, time - st.ckT) : 0;
  if (ck > 0.02) {
    const s = relTo(p, p.x, -Math.sign(p.z || 1) * 9) > 0 ? 1 : -1; // toward the middle of the field
    if (lower) { pose.crouch -= 0.1 * ck; pose.lean += 0.15 * ck; pose.rootRoll = (pose.rootRoll || 0) + s * 0.2 * ck; pose.legs[s > 0 ? 1 : 0].out += 0.3 * ck; }
    else pose.twist += -s * 0.25 * ck;
  }
  // --- receivers
  if (p.pos !== 'WR' && p.pos !== 'TE' && !back) return;
  const aloft = b?.state === 'air' && !b.resolved ? b : null, q0 = b?.state === 'held' ? sim.players[b.carrier] : null;
  const rt = tk?.type === 'route' && tk.name ? String(tk.name).replace(/_(l|r)$/, '') : '';
  // AL1: against a press defender in the first second the near hand swipes his hands off
  const pr = sim.t < 0.9 && rt && !engaged ? nearestFoe(p, sim, 1.5) : null;
  lerp('rel', pr && (Math.cos(p.facing) * (pr.q.x - p.x) + Math.sin(p.facing) * (pr.q.z - p.z)) > -0.2 ? 1 : 0, 12);
  if (!lower && st.rel > 0.02) {
    if (pr) st.rs = relTo(p, pr.q.x, pr.q.z) > 0 ? 0 : 1;
    const s = st.rs || 0, sw = Math.sin(time * 16 + p.id);
    mixArm(pose.arms[s], 1.5 + 0.3 * sw, 1.1, 0.05 + 0.2 * (s ? -sw : sw), st.rel);
    pose.twist += (s ? -1 : 1) * 0.18 * st.rel;
  }
  // AL3: comeback / curl / hitch: hips sink at the top, shoulders and eyes turn to the passer, a lean back toward the ball
  let c3 = 0;
  if (['comeback', 'curl', 'hitch'].includes(rt) && tk.pts && !tk.settled && !engaged) {
    const i = tk.idx | 0, c = tk.pts[i], pv = tk.pts[i - 1];
    c3 = Math.max(c ? smooth01(1.5, 0.3, Math.hypot(p.x - c.x, p.z - c.z)) : 0, pv && i >= 1 ? 1 - smooth01(0.1, 1.0, Math.hypot(p.x - pv.x, p.z - pv.z)) : 0);
  }
  lerp('cbk', c3, 12);
  if (st.cbk > 0.02) {
    const tgt = q0 || b;
    if (lower) { pose.crouch -= 0.12 * st.cbk; pose.lean -= 0.12 * st.cbk; }
    else if (tgt) { const r = Math.max(-1, Math.min(1, relTo(p, tgt.x, tgt.z))); pose.twist += -r * 0.35 * st.cbk; pose.headYaw = (pose.headYaw || 0) + r * 0.6 * st.cbk; }
  }
  // AL6: a seam runner looks back toward the ball once it is in the air to him
  lerp('seam', rt === 'seam' && aloft && aloft.intended === p.id && !lower ? 1 : 0, 8);
  if (!lower && st.seam > 0.02 && aloft?.target) { const r = Math.max(-1.2, Math.min(1.2, relTo(p, aloft.target.x, aloft.target.z))); pose.headYaw = (pose.headYaw || 0) + r * 0.7 * st.seam; pose.twist += -r * 0.25 * st.seam; }
  // AL7: crack block on a backer on a run: pads down, shoulder into him
  const crack = run && tk?.type === 'stalk' && !engaged ? blockTarget(p, sim, 3) : null;
  lerp('crack', crack && DEF_LB.has(crack.pos) ? smooth01(3, 1.2, Math.hypot(crack.x - p.x, crack.z - p.z)) : 0, 10);
  if (st.crack > 0.02) {
    if (lower) { pose.crouch -= 0.08 * st.crack; pose.lean += 0.15 * st.crack; }
    else { if (crack) st.crS = relTo(p, crack.x, crack.z) > 0 ? 1 : -1; pose.twist += -(st.crS || 1) * 0.22 * st.crack; }
  }
  // AL10: not the target: at the end of his route he eases up and turns to watch the ball, hands open
  lerp('watch', (tk?.done || tk?.settled) && aloft && aloft.intended !== p.id && sp < 3 ? 1 : 0, 6);
  if (st.watch > 0.02 && aloft?.target) {
    if (lower) pose.lean -= 0.08 * st.watch;
    else { const r = Math.max(-1.2, Math.min(1.2, relTo(p, aloft.target.x, aloft.target.z))); pose.twist += -r * 0.3 * st.watch; pose.headYaw = (pose.headYaw || 0) + r * 0.6 * st.watch; for (const a of pose.arms) mixArm(a, 0.45, 0.8, 0.3, st.watch * 0.6); }
  }
}
/**
 * Quarterbacks II / pass catching II (plan BA / BB, render only, upper body + a little crouch). BA1 / BA10 the QB's head sweeps the
 * defense before the snap (small under center, wide in the shotgun), BA2 shotgun hands come out for the snap now and then, BA3 the free
 * hand drops to the hip after a play-action fake, BA8 a slide's free hand goes up. BB3 low balls are scooped (knees bent, hands under),
 * BB6 a quick look upfield after the catch, BB7 a tight end braces his shoulders for the hit, BB8 a catch past the sticks gets a point.
 */
export function passCues(pose, p, sim, time) {
  if (!sim || p.state === 'down') return;
  const st = cueState(p, time), dt = st.dt || 0, b = sim.ball, dir = sim.dir || 1;
  const lerp = (key, want, rate = 9) => (st[key] = (st[key] || 0) + (want - (st[key] || 0)) * Math.min(1, dt * rate));
  if (p.slot === 'QB' && p.team === sim.offIdx && b) {
    if (sim.state === 'presnap' && b.carrier !== p.id) {
      const gun = Math.abs(p.x - b.x) > 2, u = (time * 0.3 + p.id * 0.17) % 1;
      pose.headYaw = (pose.headYaw || 0) + Math.sin(time * (gun ? 0.9 : 1.3) + p.id) * (gun ? 0.55 : 0.28); // BA1 / BA10
      lerp('hands', gun ? smooth01(0.7, 0.8, u) * smooth01(1, 0.92, u) : 0, 10); // BA2: hands out a beat
      if (st.hands > 0.02) { for (const a of pose.arms) mixArm(a, 1.35, 0.45, 0.12, st.hands * 0.8); pose.twist += Math.sin(time * 6) * 0.05 * st.hands; }
    } else st.hands = 0;
    const fk = sim.players.find((q) => q.team === p.team && q.task?.fake);
    const faked = fk && sim.state === 'live' && !sim.passThrown && b.carrier === p.id && sim.t > fk.task.fake.until && sim.t < fk.task.fake.until + 0.6;
    lerp('hip', faked ? 1 : 0, 8); // BA3
    if (st.hip > 0.02) mixArm(pose.arms[0], -0.1, 1.5, 0.55, st.hip * 0.9);
    if (p.anim === 'slide' && p.slideSpot) mixArm(pose.arms[0], 2.7, 0.2, 0.15, Math.min(1, p.animT / 0.2)); // BA8
  } else st.hands = st.hip = 0;
  if (p.pos !== 'WR' && p.pos !== 'TE' && p.pos !== 'HB') return;
  const aloft = b?.state === 'air' && !b.resolved && b.intended === p.id ? b : null;
  // BB3: a ball coming in low to him: knees bent, hands under it
  lerp('low', aloft && aloft.y < 0.8 && Math.hypot(aloft.x - p.x, aloft.z - p.z) < 3 ? 1 : 0, 10);
  if (st.low > 0.02) { pose.crouch -= 0.15 * st.low; pose.lean += 0.15 * st.low; for (const a of pose.arms) mixArm(a, 0.5, 0.35, 0.2, st.low * 0.7); }
  if (b?.state !== 'held' || b.carrier !== p.id || !sim.passThrown || sim.state !== 'live') { st.cat = undefined; return; }
  if (st.cat === undefined) st.cat = time;
  const t = time - st.cat;
  pose.head -= 0.18 * (1 - smooth01(0.1, 0.55, t)); // BB6: eyes up and upfield before he runs
  const foe = nearestFoe(p, sim, 2.5);
  if (p.pos === 'TE' && foe && t < 0.6) { pose.twist += -Math.sign(relTo(p, foe.q.x, foe.q.z) || 1) * 0.3; pose.lean += 0.12; } // BB7
  if (sim.firstDownX != null && (p.x - sim.firstDownX) * dir > 0 && (sim.firstDownX - sim.losX) * dir > 0 && t > 0.5 && t < 1.4 && !foe) mixArm(pose.arms[p.ballArm === -1 ? 1 : 0], 1.55, 0.1, 0.1, 0.9); // BB8
}
const bodyLoc = (p, q) => { const dx = q.x - p.x, dz = q.z - p.z, f = p.facing || 0; return [dx * Math.sin(f) - dz * Math.cos(f), dx * Math.cos(f) + dz * Math.sin(f), Math.hypot(dx, dz)]; };
// BH6-BH10 / CI1 / CI8 (render only): small idle life over the live pose, between plays and at the line.
const PCS = new Map(); // player id -> { f: facing last frame, t: clock then, turn: how much he is turning, hurt: limp seed }
export function polishCues(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || !ONFIELD || p.coach || sim.kickLook) return;
  const a = p.anim, id = p.id ?? 0, live = sim.state === 'live', pre = sim.state === 'presnap';
  const st = PCS.get(id) || { f: p.facing, t: time, turn: 0 }; PCS.set(id, st);
  const dt = time - st.t; st.t = time;
  if (dt > 0 && dt < 0.2) st.turn += (Math.abs(wrapAng(p.facing - st.f)) / dt - st.turn) * Math.min(1, dt * 8);
  st.f = p.facing;
  const still = a === 'idle' || a === 'huddle_stand' || a === 'tired' || a === 'huddle';
  const sp = Math.hypot(p.vx || 0, p.vz || 0);
  // BH6: turning on the spot: the feet step round (alternate knee lifts) instead of the body spinning on planted soles
  if (!live && sp < 0.4 && st.turn > 0.7 && (a === 'idle' || a === 'huddle_stand' || a === 'huddle')) {
    const k = Math.min(1, st.turn / 2.5), sw = Math.sin(time * 9);
    pose.legs[0].knee += Math.max(0, sw) * 0.35 * k; pose.legs[1].knee += Math.max(0, -sw) * 0.35 * k;
    pose.legs[0].hip += Math.max(0, sw) * 0.18 * k; pose.legs[1].hip += Math.max(0, -sw) * 0.18 * k;
  }
  if (live || pre) {
    // CI1: a receiver set on the line glances in at his quarterback
    if (pre && p.side === 'O' && (p.pos === 'WR' || p.pos === 'TE') && (a === 'stance2' || a === 'idle')) {
      const qb = sim.players.find((q) => q.team === p.team && q.slot === 'QB');
      if (qb) lookAt(pose, p, qb, 1, 0.9);
    }
    return;
  }
  // DI3: defenders jogging back after the play sneak a look up at the nearest video board (the replay is on).
  if (p.side === 'D' && sp > 0.8 && sp < 5.5) {
    const w = bump(((time * 0.45 + id * 0.37) % 1) / 0.35, 0, 1);
    if (w > 0) { lookAt(pose, p, { x: p.x > 0 ? 80 : -80, z: 0 }, w, 1.1); pose.head -= 0.18 * w; }
  }
  if (!still && a !== 'walk_hips') return;
  const e = p.energy ?? 1;
  const yds = Math.abs(sim.result?.yards || 0);
  if (still) {
    // BH8: breathing: harder and faster the more tired he is or the longer the last play went
    const k = Math.max(0, Math.min(1, Math.max(0.9 - e, yds / 45)));
    const br = Math.sin(time * (3.5 + 6 * k) + id);
    pose.lean += br * 0.035 * k; pose.rootY += br * 0.012 * k;
    for (const q of pose.arms) q.out += br * 0.04 * k;
    // BH7: now and then he shifts his weight onto the other foot
    if (a === 'idle' || a === 'huddle_stand') {
      const w = bump(((time + id * 2.3) % 5.5) / 1.4, 0, 1), s = id % 2 ? 1 : -1;
      pose.rootRoll += s * 0.05 * w; pose.legs[0].hip += s * 0.07 * w; pose.legs[1].hip -= s * 0.07 * w; pose.head += 0.03 * w;
    }
    // BH10: a gassed lineman's hands slip off his knees; he catches himself and puts them back
    if (a === 'tired' && id % 2 === 0) {
      const w = bump(((time * 0.33 + id * 0.41) % 1) / 0.12, 0, 1);
      for (const q of pose.arms) { q.pitch -= 0.8 * w; q.elbow += 0.5 * w; }
      pose.lean -= 0.12 * w; pose.crouch -= 0.04 * w;
    }
    // BH9: after the whistle everyone's eyes follow the ball until the huddle forms
    if (sim.ball && (a === 'idle' || a === 'tired')) lookAt(pose, p, sim.ball, 1, 0.9);
  }
  // CI8: a runner who took a hard shot (shoulder / dive tackle) limps his first steps back
  const lg = sim.tackleLog?.[sim.tackleLog.length - 1];
  if ((a === 'walk_hips' || a === 'run') && lg && lg.carrier === id && (lg.style === 'shoulder' || lg.style === 'dive') && (p.animT || 0) < 2.2 && sp < 4.5) {
    const bad = id % 2, w = 1 - (p.animT || 0) / 2.2;
    pose.legs[bad].hip *= 1 - 0.5 * w; pose.legs[bad].knee *= 1 - 0.4 * w;
    pose.rootRoll += (bad ? -1 : 1) * 0.06 * w * Math.sin(time * 6); pose.lean += 0.06 * w; pose.head += 0.12 * w;
  }
}

export function defCues3(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || sim.kickLook || !ONFIELD || BRACE_NO.has(p.anim)) return;
  const pre = sim.state === 'presnap', live = sim.state === 'live', dfn = p.team !== sim.offIdx, t = sim.t || 0, b = sim.ball;
  if (dfn && pre && LB_SLOTS.has(p.slot) && p.anim !== 'walk_hips') { // BC1: a backer points to the strong side (the tight end's), a beat at a time
    const te = sim.players.find((q) => q.team === sim.offIdx && q.state === 'active' && (q.slot === 'Y' || q.slot === 'TE'));
    if (te) { const [lx, lz] = bodyLoc(p, te), w = pulse((time * 0.35 + p.id * 0.31) % 1, 0.05, 0.4); pointArm(pose, lx >= 0 ? 1 : 0, lx, 0.1, Math.max(0.5, lz), 0.1, w); pose.headYaw = (pose.headYaw || 0) - Math.sign(lx || 1) * 0.3 * w; }
  }
  if (dfn && pre && (p.slot === 'LE' || p.slot === 'RE') && p.anim === 'stance3') { // BC4: now and then he twitches at the count, then resets
    const w = pulse(((time + p.id * 1.9) % 8) / 8, 0, 0.04); pose.lean += 0.14 * w; pose.crouch += 0.03 * w; pose.legs[0].hip += 0.1 * w;
  }
  if ((pre || sim.state === 'dead') && p.side === 'D' && LINE_SLOTS.has(p.slot) && (p.energy ?? 1) < 0.5 && (p.anim === 'idle' || p.anim === 'tired' || p.anim === 'stance2')) { // BC10: gassed linemen bend over, hands on knees
    const w = Math.min(1, (0.5 - (p.energy ?? 1)) * 5); pose.lean += 0.45 * w; pose.crouch -= 0.1 * w; pose.head += 0.2 * w;
    for (const a of pose.arms) { lerpTo(a, 'pitch', 0.9, w); lerpTo(a, 'elbow', 0.15, w); lerpTo(a, 'out', 0.25, w); }
  }
  if (!live || !dfn || !b) return;
  const c = b.state === 'held' ? sim.players[b.carrier] : null;
  if (c && c.team !== p.team && c.task?.type === 'qb_pass' && !sim.passThrown && p.task?.type === 'rush' && !p.engagement) { // BC7: a rusher on the QB chops at the ball
    const [lx, , d] = bodyLoc(p, c);
    if (d < 1.9) { const s = lx >= 0 ? 1 : 0, u = pulse((time * 3 + p.id * 0.2) % 1, 0, 1); pointArm(pose, s, lx, 0.2 - 0.5 * u, 0.7, 0.2, 0.9); }
  }
  if (c && c.team === p.team && !sim.isKick && c.team !== sim.offIdx && p.id === c.id && Math.hypot(c.vx || 0, c.vz || 0) > 1.5) { // BC8: the picker scans for a lane
    pose.headYaw = (pose.headYaw || 0) + Math.sin(time * 3.2) * 0.5;
  }
}
function kickCues3(pose, p, sim, time) {
  const k = sim?.kick;
  if (!sim?.isKick || !k || p.state !== 'active' || p !== sim.players[p.id] || !ONFIELD) return;
  if (k.type === 'fg' && sim.state === 'presnap' && p.team === sim.offIdx && LINE_SLOTS.has(p.slot) && p.anim === 'stance3') { pose.crouch -= 0.05; pose.lean += 0.08; } // BD3: the wall sits low
  // TD9: after the snap the wall stays down (low, chest over the knees) until the kick is away, not up in a pass set
  if (k.type === 'fg' && sim.state === 'live' && p.team === sim.offIdx && p.task?.type === 'pass_block' && (!k.launched || sim.t - (k.launchT ?? 0) < 0.15)) {
    pose.crouch = Math.min(pose.crouch, -0.2); pose.lean = Math.max(pose.lean, 0.55); pose.head = Math.min(pose.head, -0.2); // eyes up on the rush
  }
  if (k.type === 'fg' && k.fgGood && p.slot === 'H' && p.team === sim.offIdx && k.launched) { // BD7: the holder's hand goes up for the make
    const w = smooth01(0, 0.2, Math.max(0, (sim.t || 0) - (k.launchT ?? 0) - 0.6)); lerpTo(pose.arms[1], 'pitch', 2.7, w); lerpTo(pose.arms[1], 'elbow', 0.2, w);
  }
  if (k.type === 'punt' && sim.state === 'presnap' && p.slot === 'PP' && p.team === sim.offIdx) { // FH9: the personal protector points out the rushers, one after another
    const rush = sim.players.filter((q) => q.team !== p.team && Math.abs(q.z - p.z) < 9 && Math.abs(q.x - p.x) < 12);
    const q = rush[Math.floor((time + p.id) / 0.9) % (rush.length || 1)];
    if (q) {
      const rel = Math.atan2(q.z - p.z, q.x - p.x) - p.facing, lx = -Math.sin(rel), lz = Math.cos(rel), w = Math.sin(Math.min(1, ((time + p.id) % 0.9) / 0.9) * Math.PI);
      pointArm(pose, lx >= 0 ? 1 : 0, lx * 3, 0.1, Math.max(0.4, lz * 3), 0.1, w); pose.headYaw = (pose.headYaw || 0) + Math.max(-0.7, Math.min(0.7, wrapA(rel))) * w;
    }
  }
  if (p.id === k.kickerId && k.launched && sim.ball.state === 'air' && p.anim !== 'kick') { // KF6: the kicker's eyes stay on the ball in flight
    const b = sim.ball, d = Math.hypot(b.x - p.x, b.z - p.z) + 0.5;
    pose.head -= Math.min(0.9, Math.atan2(b.y - 1.7, d)) * 0.8; pose.headYaw = (pose.headYaw || 0) + Math.max(-0.8, Math.min(0.8, wrapA(Math.atan2(b.z - p.z, b.x - p.x) - p.facing))) * 0.6;
  }
  if (p.slot === 'LS' && k.launched && p.team === sim.offIdx && (k.type === 'punt' || k.type === 'fg')) { // BD10: after the snap he looks up and sets to block
    const w = smooth01(0, 0.25, (sim.t || 0) - (k.launchT ?? 0)); pose.head -= 0.3 * w; pose.lean -= 0.1 * w; for (const a of pose.arms) { lerpTo(a, 'pitch', 0.9, w); lerpTo(a, 'elbow', 0.7, w); lerpTo(a, 'out', 0.35, w); }
  }
}
