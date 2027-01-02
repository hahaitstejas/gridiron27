// Foot planting for the procedural poses (render-only). Each leg runs its own gait phase, driven by the distance the
// player actually covers, so stride and cadence always match his speed: while a foot is in stance it stays planted on
// the turf (world position fixed) and the body passes over it; in swing it arcs to where it will land next. Two-bone
// IK turns each foot target into the hip / knee / splay angles the pose uses. Also: lean into acceleration and turns,
// and a head that tracks the ball.

import { BIND } from './body.js';
import { stepLen, dutyOf, STAND } from '../sim/contact.js';
// Leg lengths and ankle height come from the body's skeleton (BIND), read live so the MakeHuman body's apply.
const LEG = { get thigh() { return BIND.thigh; }, get shin() { return BIND.shin; }, get ankleY() { return BIND.hipH - BIND.thigh - BIND.shin - 0.01; } };
// Gaits that plant their feet. Everything else (falls, dives, jumps, celebrations) keeps its authored legs.
export const GAIT_ANIMS = new Set(['run', 'idle', 'backpedal', 'shuffle', 'passset', 'block', 'juke', 'stiffarm', 'shove', 'truck', 'strip', 'catch', 'reach', 'swat', 'stumble', 'fair_catch', 'sig_flag', 'tired', 'walk_hips', 'drop', 'assist', 'hobble', 'coinwait', 'coinflip', 'drive', 'wrap', 'playsheet', 'readsheet']);

// ---------- our own run cycles (tools/anim/loco.mjs → src/assets/clips.json) ----------
let LOCO = null; // forward locomotion clips sorted by speed: { speed, samples[N][18] }
let LAYOUT = null;
/** Install the clips (main.js at boot). */
export function setClips(data) {
  LAYOUT = data.layout;
  LOCO = data.clips.filter((c) => c.kind === 'cycle' && !c.dir).sort((a, b) => a.speed - b.speed);
  DIR = {};
  for (const c of data.clips) if (c.dir) {
    DIR[c.name] = c;
    c.mean = c.samples[0].map((_, j) => c.samples.reduce((s2, r) => s2 + r[j], 0) / c.samples.length);
  }
}
// Backpedal / shuffle (100STYLE backward / sideways runs): only the clip's MOTION (bounce, sway, arm pump: each sample minus
// the cycle's mean) goes on top of the hand-made low pose, scaled up for game speed (the clips are ~1 yd/s, a DB 4-6).
let DIR = {};
const DIR_ANIMS = { backpedal: 'backpedal', shuffle: 'shuffle' };
const DIR_KEYS = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10];
const MIRROR = [0, 1, 2, 3, 8, 9, 10, 11, 4, 5, 6, 7, 15, 16, 17, 12, 13, 14];
const MD = new Float32Array(18);
const MOCAP_ANIMS = new Set(['run', 'strip']);
// The plant step: a man on his feet who changes speed or heading hard (yd/s², smoothed) puts one foot out against it.
const PLANT_ANIMS = new Set(['run', 'backpedal', 'shuffle', 'idle', 'juke']), PLANT_ACC = 9, PLANT_T = 0.22, EASE_T = 0.14, CHOP_AIR = 0.45; // EASE_T: a foot that has to be somewhere else gets there over this, never in one frame
const TMPA = new Float32Array(18), TMPB = new Float32Array(18);
/** One clip at gait phase ph (0..1, 0 = left foot down), linearly interpolated, into out. */
function sampleClip(c, ph, out) {
  const n = c.samples.length, f = ph * n, i0 = Math.floor(f) % n, i1 = (i0 + 1) % n, t = f - Math.floor(f);
  const a = c.samples[i0], b = c.samples[i1];
  for (let k = 0; k < 18; k++) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}
/** Locomotion at speed sp: the two clips around it blended; above the fastest, its swing is exaggerated (a sprint). */
function sampleLoco(sp, ph, out) {
  let hi = LOCO.findIndex((c) => c.speed >= sp);
  if (hi === 0) return sampleClip(LOCO[0], ph, out);
  if (hi < 0) {
    const top = LOCO[LOCO.length - 1];
    sampleClip(top, ph, out);
    const k = Math.min(1.5, 1 + ((sp - top.speed) / top.speed) * 0.55);
    // Exaggerate around the cycle's mean: bigger arm pump, more torso rotation, a deeper bob.
    const mean = top.mean || (top.mean = top.samples[0].map((_, j) => top.samples.reduce((s2, r) => s2 + r[j], 0) / top.samples.length));
    for (const j of [0, 2, 4, 6, 8, 10, 12, 13, 15, 16]) out[j] = mean[j] + (out[j] - mean[j]) * k;
    out[1] += (k - 1) * 0.15; // sprinters lean a little further forward
    return out;
  }
  const a = LOCO[hi - 1], b = LOCO[hi], t = (sp - a.speed) / (b.speed - a.speed);
  sampleClip(a, ph, TMPA); sampleClip(b, ph, TMPB);
  for (let k = 0; k < 18; k++) out[k] = TMPA[k] + (TMPB[k] - TMPA[k]) * t;
  return out;
}
const MC = new Float32Array(18);
/** The captured swinging foot at k (0 = toe off, 1 = landing): [how far along, how high in yards] at speed sp, blended between runs. */
function sampleSwing(sp, k) {
  const runs = LOCO?.filter((c) => c.swing);
  if (!runs?.length) return null;
  const at = (c) => { const f = k * (c.swing.length - 1), i = Math.min(c.swing.length - 2, Math.floor(f)), t = f - i; return [0, 1].map((j) => c.swing[i][j] + (c.swing[i + 1][j] - c.swing[i][j]) * t); };
  const hi = runs.findIndex((c) => c.speed >= sp), top = runs[runs.length - 1];
  if (hi === 0) return at(runs[0]);
  if (hi < 0) { const [e, h] = at(top); return [e, h * Math.min(1.3, 1 + ((sp - top.speed) / top.speed) * 0.4)]; } // a sprint kicks higher than any of them
  const a = at(runs[hi - 1]), b = at(runs[hi]), t = (sp - runs[hi - 1].speed) / (runs[hi].speed - runs[hi - 1].speed);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export class Gait {
  constructor() { this.s = []; }

  reset() { this.s.length = 0; }

  state(i) {
    return (this.s[i] ||= { init: false, ph: 0, w: 0, vx: 0, vz: 0, sp: 0, f: 0, lean: 0, roll: 0, headYaw: 0,
      feet: [{ x: 0, z: 0, px: 0, pz: 0, tx: 0, tz: 0, planted: true }, { x: 0, z: 0, px: 0, pz: 0, tx: 0, tz: 0, planted: true }] });
  }

  /**
   * Adjust pose for player p (instance i) at world (x, z) facing f, scale sc, width w. dt = frame time.
   * look = world point the head turns toward (or null). turf = joints { x, y, z } of men lying near his feet: he steps over them.
   */
  apply(p, i, pose, x, z, f, sc, w, dt, look, turf = null) {
    const g = this.state(i);
    const vx = p.vx || 0, vz = p.vz || 0, sp = Math.hypot(vx, vz);
    const sin = Math.sin(f), cos = Math.cos(f);
    const hipX = BIND.hipX * w;
    if (!g.init || dt > 0.25 || Math.hypot(x - g.bx, z - g.bz) > 3) {
      // First frame (or a jump in time): feet under the hips.
      g.init = true; g.f = f; g.vx = vx; g.vz = vz; g.sp = sp; g.ax = g.az = g.dip = g.cool = 0; g.plant = null;
      g.feet.forEach((ft, s) => { const side = s ? 1 : -1; ft.x = ft.px = ft.tx = x + sin * side * hipX * sc; ft.z = ft.pz = ft.tz = z - cos * side * hipX * sc; ft.planted = true; ft.last = ft.off = null; });
    }
    g.bx = x; g.bz = z;
    // ---- body dynamics: lean forward when speeding up, back when braking, into the turn when cutting ----
    if (dt > 0) {
      const acc = (sp - g.sp) / dt;
      // Turn rate from the direction of travel when moving (the facing lags a cut), else from the facing.
      const h = Math.atan2(vz, vx), h0 = Math.atan2(g.vz, g.vx);
      let dF = sp > 1.5 && g.sp > 1.5 ? h - h0 : f - g.f; while (dF > Math.PI) dF -= 2 * Math.PI; while (dF < -Math.PI) dF += 2 * Math.PI;
      const yawRate = dF / dt;
      const k = 1 - Math.exp(-dt * 9);
      g.lean += (Math.max(-0.22, Math.min(0.28, acc * 0.022)) - g.lean) * k;
      // Lean into a cut (lateral acceleration = speed x turn rate) and sink the hips on a hard plant. Capped near 17 degrees and
      // eased in slower than the other terms: the whole body banks as one piece, and the old 31 degrees made returners on a long
      // curve look like a motorcycle tipping over.
      const kr = 1 - Math.exp(-dt * 5);
      // A hard cut (not a long curve: those stay mild) banks further, up to 25 degrees.
      const hard = Math.max(0, Math.min(1, (Math.abs(yawRate) - 1) / 1.5)), top = 0.3 + 0.14 * hard;
      g.roll += (Math.max(-top, Math.min(top, -yawRate * sp * (0.017 + 0.012 * hard))) - g.roll) * kr;
      g.lead = (g.lead || 0) + (Math.max(-0.6, Math.min(0.6, yawRate * 0.1)) - (g.lead || 0)) * k; // AA5: eyes lead a cut (the head turns into it a beat before the shoulders)
      g.brake = (g.brake || 0) + (Math.min(1, Math.max(0, -acc - 4) / 8) - (g.brake || 0)) * k; // a hard stop: sit down on it
      const ka = 1 - Math.exp(-dt * 14); // smoothed: steering jitter averages out, a real cut or stop stays
      g.ax += ((vx - g.vx) / dt - g.ax) * ka; g.az += ((vz - g.vz) / dt - g.az) * ka;
      g.sp = sp; g.f = f; g.vx = vx; g.vz = vz;
    }
    const want = !pose.noGait && GAIT_ANIMS.has(p.anim) && Math.abs(pose.rootPitch) < 0.3 && (p.anim === 'wrap' || p.state !== 'down' && p.state !== 'tackled') ? 1 : 0;
    g.w += (want - g.w) * Math.min(1, dt * (pose.noGait ? 25 : 8)); // a kick / hold cuts the running legs off at once
    pose.lean += g.lean * g.w; pose.rootRoll += g.roll * Math.min(1, sp / 4) * g.w; pose.crouch -= Math.min(0.14, Math.abs(g.roll) * 0.45 + (g.brake || 0) * 0.14) * g.w; // faded with the gait: dropped at once, a braking man popped upright
    this.head(g, pose, x, z, f, look, dt);
    if (g.w < 0.02) { g.plant = null; if (pose.noGait) g.init = false; return; } // back from a spin or a dive, the feet start under him, not where he left them

    const fwd = sp > 0.01 ? (vx * cos + vz * sin) / sp : 0;
    const low = Math.min(1, Math.max(0, (0.6 - fwd) / 0.6)); // backward / sideways: short quick steps with the feet kept near the turf
    // ---- gait phase: one full cycle = two steps; the distance covered drives it ----
    const L = stepLen(p, sp), duty = dutyOf(sp, L);
    const cycleT = sp > STAND ? (2 * L) / sp : 1;
    // The sim counts the same steps (p.stride, odd = right foot down) and its rules use them: drift into step with it by hurrying or
    // slowing the feet; standing on both, just take its count. Replays, walk-offs and a dead play (stride at rest) run on their own.
    if (p.stride !== g.st) { g.st = p.stride; g.stT = 0; } else g.stT += dt;
    let off = 0;
    if (p.stride != null && g.stT < 0.05) { off = p.stride / 2 - g.ph; off -= Math.round(off); }
    if (sp > STAND) g.ph = (g.ph + (dt / cycleT) * (1 + Math.max(-0.5, Math.min(0.8, off * 4)))) % 1;
    else if (p.stride != null) g.ph = (p.stride / 2) % 1;
    // Plant and cut / hard stop / turning out of a backpedal: the foot goes out against the change, takes the weight, hips drop.
    const am = Math.hypot(g.ax, g.az), acting = PLANT_ANIMS.has(p.anim) && !p.engagement;
    g.cool -= dt;
    if (!g.plant && g.cool <= 0 && am > PLANT_ACC && sp > 2.5 && acting) {
      const across = -g.ax * sin + g.az * cos; // > 0: the change pushes to his right, so the outside (left, 1) foot takes it
      const s = Math.abs(across) > am * 0.35 ? (across > 0 ? 1 : 0) : (g.feet[0].planted ? 1 : 0); // straight brake: the free foot
      const side = s ? 1 : -1, ft = g.feet[s], out = Math.min(0.5, am * 0.032) * sc;
      let dx = sin * side * hipX * sc - (g.ax / am) * out + vx * PLANT_T * 0.4, dz = -cos * side * hipX * sc - (g.az / am) * out + vz * PLANT_T * 0.4;
      const r = Math.hypot(dx, dz), max = 0.72 * sc;
      if (r > max) { dx *= max / r; dz *= max / r; }
      g.plant = { s, t: 0, x: x + dx, z: z + dz, k: Math.min(1, am / 14) };
      g.feet[0].cut = g.feet[1].cut = true;
    }
    const plant = g.plant;
    if (plant) {
      plant.t += dt;
      if (plant.t > PLANT_T || !acting || Math.hypot(plant.x - x, plant.z - z) > 0.9 * sc) { g.plant = null; g.cool = 0.16; g.feet[plant.s].cut = true; }
    }
    g.dip += ((g.plant ? g.plant.k : 0) - g.dip) * Math.min(1, dt * 14);
    // Motion capture for running: arms, torso, head and the bob come from the clip at this phase (legs: the IK below,
    // which keeps them planted). Faded in and out so changes of animation don't pop.
    const wantMc = LOCO && MOCAP_ANIMS.has(p.anim) && sp > 1.0 && fwd > 0.5 ? 1 : 0;
    g.mw = (g.mw || 0) + (wantMc - (g.mw || 0)) * Math.min(1, dt * 7);
    if (g.mw > 0.01 && LOCO) {
      const m = sampleLoco(sp, g.ph, MC), k = g.mw * g.w;
      const mix = (a, b) => a + (b - a) * k;
      pose.rootY = mix(pose.rootY, m[0]); pose.lean = mix(pose.lean, Math.min(0.42, m[1] + g.lean * 0.6)); // the clip already leans; cap it so nobody runs like he's falling
      pose.twist = mix(pose.twist, m[2]);
      pose.head = mix(pose.head, m[3]);
      const dash = Math.min(1, Math.max(0, (sp - 5) / 3)); // CMU has no sprint: pump the arms harder at top speed
      const carry = pose.carryArm; // the ball arm keeps its cradle (computePose set it; 2 = both arms protect it)
      for (let s2 = 0; s2 < 2; s2++) {
        if (carry === s2 || carry === 2) continue;
        const a = pose.arms[s2], o = 4 + s2 * 4;
        a.pitch = mix(a.pitch, m[o] * (1.3 + 0.5 * dash)); a.out = mix(a.out, m[o + 1] + (carry === 0 || carry === 1 ? 0.18 : 0)); // ball carrier: the free arm pumps wider
        a.elbow = mix(a.elbow, m[o + 2]); a.twist = mix(a.twist || 0, 0); // no upper-arm roll: it wrings the skinned arm
      }
      if (carry === 0 || carry === 1) pose.lean += 0.14 * k; // and drives forward over the ball
      for (let s2 = 0; s2 < 2; s2++) { const l = pose.legs[s2], o = 12 + s2 * 3; l.hip = mix(l.hip, m[o]); l.knee = mix(l.knee, m[o + 1]); l.out = mix(l.out || 0, m[o + 2]); }
    }
    const dc = DIR[DIR_ANIMS[p.anim]];
    const wantDir = dc && sp > 0.8 ? 1 : 0;
    g.dw = (g.dw || 0) + (wantDir - (g.dw || 0)) * Math.min(1, dt * 7);
    if (g.dw > 0.01 && dc) {
      // Sideways clips go to the actor's right: moving left = the mirror image, half a cycle on (the other foot leads).
      const lat = sp > 0.01 ? (vx * sin - vz * cos) / sp : 0;
      const left = dc.dir === 'side' && lat * (dc.right || 1) < 0;
      sampleClip(dc, left ? (g.ph + 0.5) % 1 : g.ph, MC);
      if (left) { for (let j = 0; j < 18; j++) MD[j] = MC[MIRROR[j]]; MD[2] = -MD[2]; MC.set(MD); }
      const gain = Math.min(2.5, Math.max(1, sp / dc.speed)), k = g.dw * g.w;
      const carry = pose.carryArm;
      for (const j of DIR_KEYS) {
        const d = (MC[j] - dc.mean[j]) * (j === 0 ? Math.min(1.4, gain) : gain) * k;
        if (j === 0) pose.rootY += d; else if (j === 1) pose.lean += d; else if (j === 2) pose.twist += d; else if (j === 3) pose.head += d * 0.5;
        else {
          const s2 = j < 8 ? 0 : 1; if (carry === s2 || carry === 2) continue;
          const a = pose.arms[s2], o = (j - 4) % 4;
          if (o === 0) a.pitch += d; else if (o === 1) a.out += d * 0.6; else a.elbow += d;
        }
      }
    }
    const run = Math.min(1, Math.max(0, (sp - 3) / 3.5)) * (1 - low); // 0 = walking, 1 = running
    pose.lean += 0.1 * run * g.w;
    const along = sp > 0.5 ? (g.ax * vx + g.az * vz) / sp : 0;
    pose.lean += Math.min(0.22, Math.max(0, along) * 0.018) * g.w; // first steps: pads out over the feet
    pose.crouch = Math.max(Math.min(pose.crouch, -0.28), pose.crouch - 0.1 * g.dip * g.w); // never dips a low man onto his knee
    if (!!pose.chop !== !!g.chopOn) { g.chopOn = !!pose.chop; g.feet[0].cut = g.feet[1].cut = true; } // chop steps starting or stopping moved a foot a yard in one frame: ease there
    if (pose.chop) { // the weight goes over to the foot that stays down
      g.cp = (g.cp ?? (p.id || 0) * 0.37) + dt * pose.chop.hz;
      pose.rootRoll += Math.sin(g.cp * Math.PI * 2) * pose.chop.sway * g.w;
    }
    const crouch = pose.crouch, hipY = (BIND.hipH + crouch + pose.rootY) * sc;
    for (let s = 0; s < 2; s++) {
      const side = s ? 1 : -1, ft = g.feet[s];
      const ph = (g.ph + (s ? 0.5 : 0)) % 1;
      // Where this foot would land if it touched down now: ahead of the hip by half the stance travel, splayed a bit.
      const reach = sp > STAND ? sp * duty * cycleT * 0.5 : 0;
      const plant = side * g.roll < 0 ? Math.min(1, Math.abs(g.roll) * 5) : 0; // cutting: the outside foot plants wide and takes it
      const splay = hipX * sc * (1 + (pose.legs[s].out || 0) * 2.2 + plant * 1.4);
      let landX = x + (sp > 0.01 ? (vx / sp) * reach : 0) + sin * side * splay;
      let landZ = z + (sp > 0.01 ? (vz / sp) * reach : 0) - cos * side * splay;
      if (pose.stag) { landX += cos * pose.stag[s] * sc; landZ += sin * pose.stag[s] * sc; } // a set base: one foot back
      let fy = LEG.ankleY * sc, flat = 1;
      if (pose.chop) {
        // Live feet (a man in a block, a passer waiting): short quick steps on the clock, even while the body barely moves.
        const { hz, lift } = pose.chop, t = g.cp + s * 0.5, u = t % 1;
        if (u < CHOP_AIR) {
          if (ft.planted) { ft.planted = false; ft.px = ft.x; ft.pz = ft.z; }
          const k = u / CHOP_AIR, e = k * k * (3 - 2 * k), n = Math.floor(t) % 2 ? 1 : -1; // in, then out again
          const tx = landX + vx * (0.5 / hz) + (sin * side + cos) * n * 0.1 * sc, tz = landZ + vz * (0.5 / hz) + (sin - cos * side) * n * 0.1 * sc;
          ft.x = ft.px + (tx - ft.px) * e; ft.z = ft.pz + (tz - ft.pz) * e;
          fy += Math.sin(k * Math.PI) * lift * sc; flat = 0.5;
        } else ft.planted = true;
        const r = Math.hypot(ft.x - x, ft.z - z), max = 0.72 * sc;
        if (r > max) { ft.x = x + (ft.x - x) * max / r; ft.z = z + (ft.z - z) * max / r; }
        ft.tx = ft.x; ft.tz = ft.z;
      } else if (g.plant?.s === s) {
        ft.x = g.plant.x; ft.z = g.plant.z; ft.planted = g.plant.t >= EASE_T; ft.planting = true;
      } else if (sp <= STAND) {
        // Standing: a foot that's far from its spot steps there (a quick shuffle), otherwise it stays put.
        if (!ft.planted || ft.over || Math.hypot(ft.x - landX, ft.z - landZ) > 0.42 * sc) { // IG1: out of the leg's reach = step, not drag
          if (ft.planted) { ft.planted = false; ft.px = ft.x; ft.pz = ft.z; ft.t = 0; }
          ft.t = Math.min(1, (ft.t || 0) + dt / 0.22);
          const e = ft.t * ft.t * (3 - 2 * ft.t);
          ft.x = ft.px + (landX - ft.px) * e; ft.z = ft.pz + (landZ - ft.pz) * e;
          fy += Math.sin(ft.t * Math.PI) * 0.06 * sc;
          if (ft.t >= 1) ft.planted = true;
        }
      } else if (ph < duty) {
        // Stance: planted. Touching down this frame → lock where it lands.
        if (!ft.planted) {
          ft.cut = Math.hypot(ft.tx - ft.x, ft.tz - ft.z) > 0.3 * sc; // slowing cut his swing short: ease down, no teleport
          ft.planted = true; ft.x = ft.tx; ft.z = ft.tz;
        }
        flat = 1 - Math.max(0, (ph / duty - 0.7) / 0.3) * 0.6; // the heel comes up for the push-off
      } else {
        // Swing: from where it lifted to the predicted landing (body travel during the rest of the swing + half a stance).
        const lifted = ft.planted;
        if (ft.planted) { ft.planted = false; ft.px = ft.x; ft.pz = ft.z; }
        const k = (ph - duty) / (1 - duty);
        const ahead = (1 - k) * (1 - duty) * cycleT;
        // Where it is heading moves over, not in one frame: a cut mid-stride changed the spot by a yard at once.
        const kt = lifted ? 1 : Math.min(1, dt * 18);
        ft.tx += (landX + vx * ahead - ft.tx) * kt; ft.tz += (landZ + vz * ahead - ft.tz) * kt;
        if (turf) for (const q of turf) { // no foot comes down on a man: beside him instead
          const qx = ft.tx - q.x, qz = ft.tz - q.z, d = Math.hypot(qx, qz) || 1;
          if (d < 0.24) { ft.tx += qx / d * (0.24 - d); ft.tz += qz / d * (0.24 - d); }
        }
        // A runner's foot trails a moment as it comes off the turf, then whips through.
        const j = Math.max(0, (k - 0.12 * run) / (1 - 0.12 * run)), e = j * j * (3 - 2 * j);
        // A real runner's foot path (motion capture) once he's running: heel up behind, knee through, reach and put down.
        const mc = g.mw > 0.01 ? sampleSwing(sp, k) : null, mw = mc ? g.mw * run : 0;
        const along = mc ? e + (mc[0] - e) * mw : e;
        ft.x = ft.px + (ft.tx - ft.px) * along; ft.z = ft.pz + (ft.tz - ft.pz) * along;
        // Otherwise a plain arc: low at a walk; a blocker's feet chop on the turf, no marching knees.
        let lift = Math.sin(k ** (1 - 0.35 * run) * Math.PI) * (Math.min(0.42, 0.1 + sp * 0.03) + 0.3 * run) * (p.anim === 'block' ? 0.3 : 1) * (k < 0.5 ? 1 : 0.7);
        if (mc) lift += (mc[1] * Math.min(1, k * 8) - lift) * mw;
        const dash = Math.min(1, Math.max(0, (sp - 5) / 3)); // a sprint: the clip is a jog
        lift *= 1 + 0.6 * dash; // heel up behind...
        if (k > 0.4) lift += 0.22 * dash * Math.sin(Math.min(1, (k - 0.4) / 0.55) * Math.PI); // ...then the knee comes through high
        lift *= g.plant ? 0.25 : 1 - 0.65 * Math.max(g.dip, Math.min(1, am / 14)); // braking or cutting, the other foot stays low and quick
        fy += lift * (1 - 0.6 * low) * sc;
        if (turf) { // ...and swings higher over him
          let up = 0;
          for (const q of turf) { const d = Math.hypot(ft.x - q.x, ft.z - q.z) / 0.5; if (d < 1) up = Math.max(up, (q.y + 0.3) * (1 - d * d)); }
          fy = Math.max(fy, Math.min(0.62, up) + LEG.ankleY * sc);
        }
        flat = 0.25;
      }
      // A blocker's feet chop under him: one left behind by a shove was out of the leg's reach and hung in the air.
      if (p.anim === 'block' && !pose.chop) {
        const r = Math.hypot(ft.x - x, ft.z - z), max = 0.72 * sc;
        if (r > max) { ft.x = x + (ft.x - x) * max / r; ft.z = z + (ft.z - z) * max / r; }
        fy = Math.min(fy, (LEG.ankleY + 0.12) * sc);
      }
      // A plant or a change of move puts the foot somewhere new: ease there from where it was drawn.
      let dxw = ft.x - x, dzw = ft.z - z;
      if ((ft.cut || g.anim !== p.anim) && ft.last && Math.hypot(ft.last[0] - dxw, ft.last[1] - fy, ft.last[2] - dzw) > 0.25 * sc) { ft.off = [ft.last[0] - dxw, ft.last[1] - fy, ft.last[2] - dzw]; ft.ease = 0; }
      ft.cut = false;
      if (ft.off) {
        const u = (ft.ease += dt) / EASE_T, k = u < 1 ? 1 - u * u * (3 - 2 * u) : 0;
        dxw += ft.off[0] * k; fy += ft.off[1] * k; dzw += ft.off[2] * k;
        if (!k) ft.off = null;
      }
      ft.last = [dxw, fy, dzw];
      // A swinging foot aimed past the leg's reach drew the leg straight out in front like a kick.
      const far = Math.hypot(dxw, dzw) / (0.8 * sc);
      if (!ft.planted && far > 1) { dxw /= far; dzw /= far; }
      if (!ft.planted && am > 6) fy = Math.min(fy, (LEG.ankleY + 0.32) * sc); // turning or braking, no knee up at the chest
      // ---- two-bone IK in the player's own frame (+z = facing, +x = his right) ----
      const lx = (dxw * sin - dzw * cos) / sc - side * hipX, lz = (dxw * cos + dzw * sin) / sc;
      // negative: the foot is below the hip. A banked body rolls about the turf, which would sink or float a wide foot.
      const ly = (fy - hipY) / sc - (ft.planted || g.plant?.s === s ? (lx + side * hipX) * Math.sin(pose.rootRoll) : 0);
      const a = LEG.thigh, b = LEG.shin + 0.01; // (the ankle joint sits 0.01 below the shin: players.js)
      let d = Math.hypot(lx, ly, lz);
      const dmax = (a + b) * 0.995;
      const scaleD = d > dmax ? dmax / d : 1;
      ft.over = scaleD < 0.97;
      d = Math.min(d, dmax);
      // Exact for the bone order (hip swings, then splays, then the knee bends): the shin of a splayed, bent leg folds back, not out.
      const ck = Math.max(-1, Math.min(1, (d * d - a * a - b * b) / (2 * a * b))), knee = Math.acos(ck);
      const down = Math.max(0.05, a + b * ck); // the leg's length along the thigh
      const out = Math.asin(Math.max(-0.72, Math.min(0.72, (lx * side * scaleD) / down)));
      // The plant is over (time, or the body has gone past what the leg can reach): let go, don't drag the foot.
      if (ft.planting && ft.planted && (g.plant?.s !== s || ft.over || Math.abs(lx) > 0.72 * down)) {
        if (g.plant?.s === s) { g.plant = null; g.cool = 0.16; }
        ft.cut = true; ft.planting = ft.planted = false; ft.px = ft.x; ft.pz = ft.z; ft.tx = landX; ft.tz = landZ; // its next step is under him, not back here
      }
      const hip = Math.atan2(lz, -ly) + Math.atan2(b * Math.sin(knee), down * Math.cos(out));
      const leg = pose.legs[s], W = g.w;
      leg.hip += (hip - leg.hip) * W;
      leg.knee += (knee - leg.knee) * W;
      leg.out = (leg.out || 0) + (out - (leg.out || 0)) * W;
      leg.flat = (leg.flat ?? 0.6) + (flat - (leg.flat ?? 0.6)) * W;
    }
    g.anim = p.anim;
  }

  /** The head turns toward `look` (the ball, mostly) within what a neck can do, smoothly. */
  head(g, pose, x, z, f, look, dt) {
    let target = 0;
    if (look) {
      let a = Math.atan2(look.z - z, look.x - x) - f - (pose.twist || 0);
      while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
      if (Math.abs(a) < 2.4) target = Math.max(-1.05, Math.min(1.05, a));
    }
    target = Math.max(-1.05, Math.min(1.05, target + (g.lead || 0)));
    g.headYaw += (target - g.headYaw) * Math.min(1, dt * 6);
    pose.headYaw = g.headYaw;
  }
}
