// Physics ragdolls for falls (render only: the sim never sees any of this).
// When a player goes down (falling / tackle / tackle_dive / down) his 13 bones become 13 rigid bodies (Rapier) joined at the
// joints, spawned exactly on the animated pose with its momentum plus a push from the hit. Each body is driven toward the animated
// pose's orientation, and the hips toward its spot, with a gain that starts low (the hit throws him around, gravity and the turf
// take over) and rises as he settles (he ends in the authored pose, where getup starts). On getup the bodies blend back out.
// An "active ragdoll" in the usual sense: physics bodies with motors that try to hold a pose.
import * as THREE from 'three';
import { BONE, BIND } from './body.js';

export const RAG_BONES = 13; // the solid parts: the trunk, head and limbs (body.js BONE 0..12)

let R = null, loading = null;
/** Load the physics engine (wasm, a separate chunk) once; until it's in, falls use the spring layer alone. */
export function loadRagdolls() {
  return (loading ||= import('@dimforge/rapier3d-compat').then(async (m) => { const r = m.default || m; await r.init(); R = r; }).catch(() => { }));
}

const PARENT = [-1, BONE.hips, BONE.chest, BONE.chest, BONE.chest, BONE.shL, BONE.shR, BONE.hips, BONE.hips, BONE.hipL, BONE.hipR, BONE.kneeL, BONE.kneeR];
// Hinges about the bone's own x axis (players.js: el = sh * rotX(-elbow), knee = hip * rotX(knee), foot = knee * rotX(ankle)), limits in rad.
const HINGE = { [BONE.elL]: [-2.6, 0.05], [BONE.elR]: [-2.6, 0.05], [BONE.kneeL]: [-0.05, 2.6], [BONE.kneeR]: [-0.05, 2.6], [BONE.footL]: [-0.9, 0.5], [BONE.footR]: [-0.9, 0.5] };
const GROUND = 0x00010002, BODY = 0x00020001; // bodies hit the turf, never each other (joined parts would fight)
const MAX_DOLLS = 10;
// A man knocked down goes down, not up (the owner, Dec 22: tackled players were flung through the air). Whatever throws a body
// (a pose that jumps in one frame, a slow-motion frame, the turf pushing a buried limb out) is capped here. yd/s and rad/s.
export const UP_MAX = 1.6, FLAT_MAX = 8, SPIN_MAX = 10;
function tame(body) {
  const v = body.linvel(), w = body.angvel(), h = Math.hypot(v.x, v.z), s = Math.hypot(w.x, w.y, w.z);
  if (v.y > UP_MAX || h > FLAT_MAX) { const k = h > FLAT_MAX ? FLAT_MAX / h : 1; body.setLinvel({ x: v.x * k, y: Math.min(v.y, UP_MAX), z: v.z * k }, true); }
  if (s > SPIN_MAX) { const k = SPIN_MAX / s; body.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true); }
}
export const OUT_T = 0.35; // blend back to the animation over this long once he starts to get up

/** Collider for bone b in its own frame (model units, scaled by s): [desc, center]. */
function shapeOf(b, s) {
  const B = BIND, cap = (len, r) => R.ColliderDesc.capsule(Math.max(0.01, len / 2 - r) * s, r * s);
  switch (b) {
    case BONE.hips: return [R.ColliderDesc.cuboid(0.16 * s, 0.1 * s, 0.12 * s), [0, -0.02, 0]];
    case BONE.chest: return [R.ColliderDesc.cuboid(B.shX * 0.8 * s, B.shY * 0.45 * s, 0.13 * s), [0, B.shY * 0.55, 0]];
    case BONE.head: return [R.ColliderDesc.ball(0.15 * s), [0, 0.12 + (B.helmY || 0), 0.02 + (B.helmZ || 0)]];
    case BONE.shL: case BONE.shR: return [cap(B.upper, 0.065), [0, -B.upper / 2, 0]];
    case BONE.elL: case BONE.elR: return [cap(B.fore + 0.05, 0.055), [0, -(B.fore + 0.05) / 2, 0]];
    case BONE.hipL: case BONE.hipR: return [cap(B.thigh, 0.085), [0, -B.thigh / 2, (B.kneeZ ?? 0) / 2]];
    case BONE.kneeL: case BONE.kneeR: return [cap(B.shin, 0.065), [0, -B.shin / 2, 0]];
    default: return [R.ColliderDesc.cuboid(0.05 * s, 0.04 * s, 0.12 * s), [0, -0.05, 0.06]];
  }
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _qi = new THREE.Quaternion(), _qc = new THREE.Quaternion();

export class Ragdolls {
  constructor() { this.world = null; this.dolls = new Map(); this.acc = 0; }

  ready() {
    if (!R) return false;
    if (!this.world) {
      this.world = new R.World({ x: 0, y: -10.7, z: 0 }); // 9.8 m/s^2 in yards
      const g = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -1, 0));
      this.world.createCollider(R.ColliderDesc.cuboid(300, 1, 300).setFriction(0.9).setCollisionGroups(GROUND), g);
    }
    return true;
  }

  get(i) { return this.dolls.get(i); }
  get count() { return this.dolls.size; }

  /** A doll for player i on the animated bone matrices A (world, with the player's scale), bone velocities V, plus a push. */
  spawn(i, A, V, push, low) {
    if (this.dolls.size >= MAX_DOLLS || !this.ready()) return null;
    const W = this.world, bodies = [];
    A[0].decompose(_p, _q, _s);
    const s = _s.x;
    for (let b = 0; b < RAG_BONES; b++) {
      A[b].decompose(_p, _q, _s);
      const legs = b >= BONE.hipL, kick = (legs ? low : !low) ? 1 : 0.25;
      const body = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(_p.x, _p.y, _p.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
        .setLinvel(V[b].x + push.x * kick, V[b].y + push.y * kick, V[b].z + push.z * kick).setAngularDamping(0.5).setCcdEnabled(false));
      const [desc, c] = shapeOf(b, s);
      W.createCollider(desc.setTranslation(c[0] * s, c[1] * s, c[2] * s).setFriction(0.8).setDensity(b === BONE.head ? 1.6 : 1).setCollisionGroups(BODY), body);
      tame(body);
      bodies.push(body);
    }
    for (let b = 1; b < RAG_BONES; b++) {
      const pb = PARENT[b];
      // The joint sits at the child's origin (the chest bends at spineY above the hips): the same world point in both frames.
      _v.set(0, b === BONE.chest ? (BIND.spineY || 0) : 0, 0);
      _w.copy(_v).applyMatrix4(A[b]);
      A[pb].decompose(_p, _q, _s);
      const ap = _w.sub(_p).applyQuaternion(_qi.copy(_q).invert());
      const a1 = { x: ap.x, y: ap.y, z: ap.z }, a2 = { x: 0, y: _v.y * s, z: 0 };
      const h = HINGE[b];
      const j = W.createImpulseJoint(h ? R.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 }) : R.JointData.spherical(a1, a2), bodies[pb], bodies[b], true);
      if (h) j.setLimits(h[0], h[1]);
    }
    const d = { bodies, s, t: 0, out: 0 };
    this.dolls.set(i, d);
    return d;
  }

  /**
   * Steer doll i toward the animated pose A: ka = orientation gain (1/s), kl = hips position gain. `tuck` = the arm holding the ball
   * (0 left, 1 right): it holds its place against his own chest, however the chest turns, so he clutches the ball all the way down.
   */
  drive(i, A, ka, kl, dt, tuck = -1) {
    const d = this.dolls.get(i);
    if (!d || !(dt > 0)) return;
    const ra = Math.min(1, dt * ka * 1.2), rl = Math.min(1, dt * kl * 1.2);
    const kaAll = ka, raAll = ra, hold = tuck < 0 ? [] : tuck ? [BONE.shR, BONE.elR] : [BONE.shL, BONE.elL];
    if (tuck >= 0) { const c = d.bodies[BONE.chest].rotation(); A[BONE.chest].decompose(_p, _qc, _s); _qc.invert().premultiply(_qi.set(c.x, c.y, c.z, c.w)); }
    for (let b = 0; b < RAG_BONES; b++) {
      const body = d.bodies[b], held = hold.includes(b);
      A[b].decompose(_p, _q, _s);
      if (held) _q.premultiply(_qc);
      const ka = held ? Math.max(18, kaAll) : kaAll, ra = held ? Math.min(1, dt * ka * 1.2) : raAll;
      const r = body.rotation();
      _qi.set(r.x, r.y, r.z, r.w).invert().premultiply(_q); // target * current^-1
      if (_qi.w < 0) { _qi.x = -_qi.x; _qi.y = -_qi.y; _qi.z = -_qi.z; _qi.w = -_qi.w; }
      const sn = Math.hypot(_qi.x, _qi.y, _qi.z), ang = 2 * Math.atan2(sn, _qi.w), k = sn > 1e-6 ? ang / sn * ka : 0;
      const w = body.angvel();
      body.setAngvel({ x: w.x + (_qi.x * k - w.x) * ra, y: w.y + (_qi.y * k - w.y) * ra, z: w.z + (_qi.z * k - w.z) * ra }, true);
      if (b === BONE.hips) {
        const t = body.translation(), v = body.linvel();
        body.setLinvel({ x: v.x + ((_p.x - t.x) * kl - v.x) * rl, y: v.y + ((_p.y - t.y) * kl - v.y) * rl, z: v.z + ((_p.z - t.z) * kl - v.z) * rl }, true);
      }
    }
  }

  /** Bone b of doll i as a world matrix (with the player's scale) into m. */
  matrix(i, b, m) {
    const d = this.dolls.get(i), body = d.bodies[b], t = body.translation(), r = body.rotation();
    return m.compose(_p.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(d.s, d.s, d.s));
  }

  /** Advance the world once a frame (dt on the animation clock: slow motion and pauses carry through). */
  step(dt) {
    if (!this.world || !this.dolls.size || !(dt > 0)) return;
    this.acc = Math.min(this.acc + dt, 4 / 60);
    this.world.timestep = 1 / 60;
    while (this.acc >= 1 / 60) {
      for (const d of this.dolls.values()) d.bodies.forEach(tame);
      this.world.step(); this.acc -= 1 / 60;
      for (const d of this.dolls.values()) d.bodies.forEach(tame);
    }
  }

  remove(i) {
    const d = this.dolls.get(i);
    if (!d) return;
    for (const b of d.bodies) this.world.removeRigidBody(b);
    this.dolls.delete(i);
  }

  clear() { for (const i of [...this.dolls.keys()]) this.remove(i); }
}

