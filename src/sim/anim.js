import { wrapAngle } from '../core/math.js';
// Chooses a high-level animation state for each player. The renderer turns these into poses.
const HOLD = new Set(['throw', 'catch', 'tackle', 'getup', 'juke', 'spin', 'stiffarm', 'truck', 'hurdle', 'dive', 'slide', 'tackle_dive', 'hitstick', 'strip', 'stumble', 'stagger', 'slipoff', 'shove', 'swat', 'celebrate', 'pick', 'kick', 'drop', 'toetap']);
const HOLD_TIME = { throw: 0.45, catch: 0.35, pick: 0.5, getup: 0.6, stumble: 0.5, stagger: 0.6, slipoff: 0.75, shove: 0.45, swat: 0.5, tackle: 0.6, celebrate: 99, kick: 0.7, drop: 0.75, toetap: 0.7 }; // kick: the follow-through plays out (render only)

export function updateAnimations(sim, dt) {
  for (const p of sim.players) {
    let speed = Math.hypot(p.vx, p.vz);
    // After the whistle a man leaning on a pile keeps some speed and goes nowhere: by the ground he covers, he's standing.
    if (sim.state === 'dead' && p.px !== undefined) speed = Math.min(speed, Math.hypot(p.x - p.px, p.z - p.pz) / dt);
    p.cycle += dt * (2.2 + speed * 1.05);
    // Face movement direction unless a task set an explicit facing target.
    if (p.state === 'active' && !p.engagement && sim.state !== 'presnap') {
      let target;
      if (p.face) target = Math.atan2(p.face.z - p.z, p.face.x - p.x);
      else if (speed > 0.6) target = Math.atan2(p.vz, p.vx);
      if (target !== undefined && !(p.move && (p.move.type === 'spin'))) {
        const d = wrapAngle(target - p.facing);
        const rate = 9 * dt;
        p.facing += Math.abs(d) < rate ? d : Math.sign(d) * rate;
      }
      if (p.move && p.move.type === 'spin') p.facing = p.move.startFacing + (p.move.t / p.move.dur) * Math.PI * 2;
    }
    if (p.slideSpot && (p.state === 'down' || p.state === 'tackled')) { p.anim = 'slide'; continue; } // sat down: hold the slide
    if (p.smother && (p.state === 'down' || p.state === 'tackled')) { p.anim = 'smother'; continue; } // on the loose ball
    if (p.wrapOn != null) { p.anim = 'wrap'; continue; } // hanging on a runner (tackling.js startHold)
    if (p.state === 'down') { if (p.kneeling) p.anim = 'kneel'; else if (p.anim !== 'tackle' || p.animT > 0.6) p.anim = 'down'; continue; }
    if (p.kneeling && p.state === 'tackled') { p.anim = 'kneel'; continue; }
    if (p.state === 'tackled') { p.anim = 'falling'; continue; }
    if (sim.state === 'presnap') continue;
    if (p.engagement) { p.anim = 'block'; continue; }
    if (p.wrap) { setAnim(p, 'drive'); continue; } // wrapped up, driving for yards
    if (p.trip) { if (p.anim !== 'trip') { p.anim = 'trip'; p.animT = 0; } continue; } // feet clipped, stumbling (tackling.js startTrip)
    if (p.move && p.move.type !== 'stopgo') { p.anim = p.move.type; continue; }
    if (HOLD.has(p.anim) && p.animT < (HOLD_TIME[p.anim] ?? 0.4)) continue;
    if (p.anim === 'stance_qb' || p.anim === 'stance2' || p.anim === 'stance3') {
      if (sim.state === 'live' && sim.t > 0.05) { p.anim = 'run'; p.animT = 0; }
      else continue;
    }
    if (p.wantsBall && sim.ball.state === 'air' && sim.ball.T - sim.ball.t < 0.6) { setAnim(p, 'reach'); continue; }
    // Fair catch: the returner waves one arm over his head while the punt is in the air.
    if (p.fairCatch && sim.ball.state === 'kick' && sim.ball.T - sim.ball.t > 0.45) { setAnim(p, 'fair_catch'); continue; }
    if (p.task?.type === 'pass_block' && speed < 2.5) { setAnim(p, 'passset'); continue; }
    if (sim.state === 'dead' && sim.result?.touchdown === p.team && p.id === sim.result.carrierId) { setAnim(p, 'celebrate'); continue; }
    // Backpedal when moving opposite to facing.
    const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
    const along = speed > 0.5 ? (p.vx * fx + p.vz * fz) / speed : 1;
    // TC7: nobody backpedals / shuffles at full speed: past ~6.8 yd/s he turns and runs (the render turns the body to the run
    // and keeps the eyes back over the shoulder); hysteresis so he doesn't flicker between the two.
    const fast = speed > (p.anim === 'run' ? 6.0 : 6.8);
    // TC8: a band around each threshold that favors the current anim (a spy mirroring the QB flickered run / shuffle / idle ~2.4 times a second)
    const cur = p.anim, h = 0.12;
    if (speed < (cur === 'idle' ? 0.65 : 0.4)) setAnim(p, 'idle');
    else if (fast) setAnim(p, 'run');
    else if (along < (cur === 'backpedal' ? -0.3 + h : -0.3 - h)) setAnim(p, 'backpedal');
    else if (along > (cur === 'run' ? 0.3 - h : 0.3 + h)) setAnim(p, 'run');
    else setAnim(p, 'shuffle');
  }
}

function setAnim(p, a) {
  if (p.anim !== a) { p.anim = a; p.animT = 0; }
}
