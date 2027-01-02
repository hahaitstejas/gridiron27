// An engaged block posed as one pair (render only): both men read the same engagement clock and balance, so when one drives the
// other gives. pose.stag = feet forward (+) / back (-) in yards, read by gait.js. The sim still decides who wins.
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const pulse = (u, a, b) => Math.sin(Math.PI * clamp01((u - a) / (b - a)));
const LEVEL = 1.55; // upper-arm pitch that points a straight arm forward from an upright chest

export function linePair(pose, p, eg, sim, time, w) {
  const rush = p === eg.d, run = eg.mode !== 'pass';
  const bal = Math.max(-1, Math.min(1, (eg.bal || 0) / 9)); // > 0: the defender is winning
  const lose = clamp01(rush ? -bal : bal), win = clamp01(rush ? bal : -bal);
  // one rhythm for the two: the rusher drives (surge), the blocker pulls his hands back and punches again (load)
  const per = 1.1 + (eg.d.id % 5) * 0.1, u = (eg.t / per + eg.d.id * 0.37) % 1;
  const surge = pulse(u, 0.1, 0.65), load = pulse(u, 0.66, 0.86), punch = Math.max(pulse(u, 0.8, 1), pulse(eg.t, 0.05, 0.4));
  const lead = eg.d.id % 2; // which foot the rusher drives off
  let crouch, lean, head, elbow, out, wide, stag, pitch = 0;
  if (!run && !rush) { // anchor: sits like on a chair, chest back, wide base, long arms; giving ground folds him
    crouch = -0.38 - 0.05 * surge; lean = 0.2 - 0.14 * surge - 0.26 * lose + 0.12 * punch + 0.1 * win; head = -0.12;
    elbow = 0.12 + (0.75 + 0.7 * lose) * surge + 1.25 * load - 0.1 * punch; out = -0.08 + 0.3 * load; wide = 0.55; stag = [0.16, -0.22];
  } else if (!run) { // bull: body slanted into him behind a long back leg; the punch stands him up
    crouch = -0.26 - 0.1 * surge; lean = 0.6 + 0.18 * surge - 0.42 * punch - 0.4 * lose + 0.06 * win; head = -0.4;
    elbow = 0.95 - 0.75 * surge + 0.5 * punch; out = 0.06; wide = 0.2; stag = lead ? [0.2, -0.6] : [-0.6, 0.2]; pitch = 0.22;
  } else if (!rush) { // drive block: pads under his, short inside hands, feet churning
    crouch = -0.36 - 0.04 * surge; lean = 0.6 + 0.14 * surge - 0.4 * lose; head = -0.5;
    elbow = 1.15 - 0.8 * punch - 0.4 * surge * win + 0.4 * lose; out = -0.2; wide = 0.4; stag = [0.15, -0.15];
  } else { // stacks the block: arms out to keep him off his body, stood up and walked back when he loses
    crouch = -0.3 + 0.16 * lose; lean = 0.45 - 0.55 * lose + 0.15 * win - 0.15 * punch; head = -0.25 - 0.3 * lose;
    elbow = 0.35 + 0.9 * lose; out = 0.05 + 0.3 * lose; wide = 0.38; stag = lead ? [0.15, -0.35] : [-0.35, 0.15];
  }
  // The blocker answers the rusher's move: walked back by power, falling into the space a finesse move leaves.
  const mv = eg.d.moveVis, dt = mv ? sim.t - mv.t : -1;
  const hit = !rush && dt >= 0.08 && dt < 0.7 ? pulse(dt, 0.08, 0.7) : 0;
  if (hit) {
    const power = mv.kind === 'bull' || mv.kind === 'longarm';
    lean += (power ? -0.45 : 0.4) * hit; head += (power ? -0.2 : 0.3) * hit; elbow += (power ? 1.1 : -0.1) * hit; crouch += (power ? 0.1 : 0) * hit;
    if (power) stag = [stag[0] + 0.25 * hit, stag[1] + 0.25 * hit]; // heels out in front, skidding
  }
  const mix = (o, key, v, k = w) => { o[key] += (v - o[key]) * k; };
  mix(pose, 'crouch', Math.max(-0.4, crouch)); mix(pose, 'lean', lean); mix(pose, 'head', head);
  mix(pose, 'twist', run ? Math.max(-0.45, Math.min(0.45, (eg.spin || 0) * 0.35)) : 0.12 * surge * (lead ? 1 : -1)); // a turned block turns both shoulders
  pose.stag = [stag[0] * w, stag[1] * w];
  if (w > 0.5) pose.chop = { hz: (run ? 2.9 : 2.2) + 0.8 * surge, lift: run ? 0.24 : 0.18, sway: 0.07 };
  for (const [k, a] of pose.arms.entries()) {
    const e = Math.max(0.05, Math.min(2.1, elbow + Math.sin(time * 7 + p.id + k * 2.4) * 0.07));
    const knocked = hit && mv.kind !== 'bull' && mv.kind !== 'longarm' && k === (mv.side > 0 ? 0 : 1) ? hit : 0; // swatted off his pads
    mix(a, 'elbow', e); mix(a, 'pitch', LEVEL + pitch + lean - e / 2 - 1.1 * knocked); mix(a, 'out', out + 0.5 * knocked); mix(a, 'twist', 0);
  }
  for (const l of pose.legs) l.out = (l.out || 0) * (1 - w) + wide * w;
}

// The blocker just beaten (sim: shed → `stumble`, but his anim goes straight back to a set pose, so he stood there while the
// rusher ran by): he whiffs, turns and grabs after him for the 0.45 s the sim has him off balance. Render only.
export function beaten(pose, p, sim) {
  if (!sim?.players || p.state !== 'stumble' || p.anim === 'stumble' || p.anim === 'drop' || p.anim === 'down') return;
  let r = null, near = 2.5;
  for (const q of sim.players) {
    const dt = q.moveVis ? sim.t - q.moveVis.t : -1, d = Math.hypot(q.x - p.x, q.z - p.z);
    if (q.team !== p.team && dt >= 0 && dt < 0.9 && d < near) { r = q; near = d; }
  }
  if (!r) return;
  const u = clamp01(1 - (p.stumbleT || 0) / 0.45), w = Math.min(1, u / 0.25) * Math.min(1, (1 - u) / 0.35);
  let a = Math.atan2(r.z - p.z, r.x - p.x) - p.facing; a = Math.atan2(Math.sin(a), Math.cos(a));
  const turn = Math.max(-1.3, Math.min(1.3, a)) * w;
  pose.rootYaw -= turn * 0.8; pose.twist -= turn * 0.3; // render yaw runs opposite to sim angles
  pose.lean += 0.55 * w; pose.rootPitch += 0.14 * w; pose.crouch -= 0.06 * w; pose.head -= 0.25 * w;
  for (const [k, arm] of pose.arms.entries()) { arm.pitch += (1.75 - k * 0.35 - arm.pitch) * w; arm.elbow += (0.15 + k * 0.4 - arm.elbow) * w; arm.out += (0.2 - arm.out) * w; }
}
