// Physics ragdolls for falls (render only: the sim never sees any of this).
// When a player goes down (falling / tackle / tackle_dive / down) his 13 bones become 13 rigid bodies (Rapier) joined at the
// joints, spawned exactly on the animated pose with its momentum plus a push from the hit. Bodies are solid: dolls land on each
// other and bump into the standing men beside them. Every joint holds its bend from the animation the way a muscle does, measured
// from the part it hangs on (so an arm stays an arm whichever way he lands), and gives only up to LOOSE; the hips are steered lightly.
// Once he has landed (REST) the way he lies IS the pose: nothing pulls on him any more, he goes heavy and falls asleep (the owner,
// Dec 23: men on the turf had spasms, their muscles fighting the turf for a set lying pose).
// He rests where he lands (within NEAR of his real spot). On getup players.js takes over from how he lies (riseFrom).
import * as THREE from 'three';
import { BONE, BIND } from './body.js';

export const RAG_BONES = 13; // the solid parts: the trunk, head and limbs (body.js BONE 0..12)

let R = null, loading = null;
/** Load the physics engine (wasm, a separate chunk) once; until it's in, falls use the spring layer alone. */
export function loadRagdolls() {
  return (loading ||= import('@dimforge/rapier3d-compat').then(async (m) => { const r = m.default || m; await r.init(); R = r; }).catch(() => { }));
}

export const PARENT = [-1, BONE.hips, BONE.chest, BONE.chest, BONE.chest, BONE.shL, BONE.shR, BONE.hips, BONE.hips, BONE.hipL, BONE.hipR, BONE.kneeL, BONE.kneeR];
// Hinges about the bone's own x axis (players.js: el = sh * rotX(-elbow), knee = hip * rotX(knee), foot = knee * rotX(ankle)), limits in rad.
const HINGE = { [BONE.elL]: [-2.6, 0.05], [BONE.elR]: [-2.6, 0.05], [BONE.kneeL]: [-0.05, 2.6], [BONE.kneeR]: [-0.05, 2.6], [BONE.footL]: [-0.9, 0.5], [BONE.footR]: [-0.9, 0.5] };
// How far (rad) a joint may be bent away from the animated pose: a head or hip never folds the wrong way round.
const LOOSE = { [BONE.chest]: 0.5, [BONE.head]: 0.55, [BONE.shL]: 1.1, [BONE.shR]: 1.1, [BONE.hipL]: 0.7, [BONE.hipR]: 0.7,
  [BONE.elL]: 1.2, [BONE.elR]: 1.2, [BONE.kneeL]: 1.2, [BONE.kneeR]: 1.2 };
const NEAR = 0.45; // yd from his real spot he may come to rest without being pulled
const REST = [0.35, 0.85]; // s after he's off his feet: the pull of the pose fades out over this
// How far a thigh swings against the hips (sine): out to the side, across the other leg, straight back. One man in ten used to lie in a split.
const HIP_OUT = 0.68, HIP_IN = 0.42, HIP_BACK = 0.42, _d0 = new THREE.Vector3(), _d1 = new THREE.Vector3(), _ql = new THREE.Quaternion(), _qh = new THREE.Quaternion();
/** Bring a thigh's bend q (against the hips) inside those limits, in place; returns how far (rad) it was past them. */
export function hipLimit(q, left) {
  const s = left ? 1 : -1, v = _d0.set(0, -1, 0).applyQuaternion(q);
  const x = Math.max(-HIP_IN, Math.min(HIP_OUT, v.x * s)) * s, z = Math.max(-HIP_BACK, v.z);
  if (x === v.x && z === v.z && (v.y <= 0 || z > 0)) return 0;
  _d1.set(x, 0, z); if (_d1.length() > 1) _d1.setLength(1);
  _d1.y = (v.y > 0 && z > 0.3 ? 1 : -1) * Math.sqrt(Math.max(0, 1 - _d1.x ** 2 - _d1.z ** 2));
  q.premultiply(_ql.setFromUnitVectors(v, _d1));
  return v.angleTo(_d1);
}
// How a falling man folds: nobody goes down like a plank. Four ways (picked per fall), as bends against the part it hangs on:
// trunk forward, then [thigh forward, thigh out, knee] for the left and the right leg.
const FOLDS = [
  [0.35, [0.95, 0.2, 1.35], [0.3, 0.12, 0.75]],
  [0.25, [0.25, 0.15, 0.9], [1.1, 0.25, 1.5]],
  [0.5, [0.75, 0.1, 1.1], [0.95, 0.3, 1.25]],
  [0.15, [0.5, 0.35, 0.6], [0.1, 0.1, 1.15]],
];
const _fe = new THREE.Euler();
/** The bend of joint b in fold f into q; false = this joint keeps the pose's own. */
function foldOf(f, b, q) {
  if (b === BONE.chest) { q.setFromEuler(_fe.set(f[0], 0, 0)); return true; }
  const left = b === BONE.hipL || b === BONE.kneeL, leg = f[left ? 1 : 2];
  if (b === BONE.hipL || b === BONE.hipR) { q.setFromEuler(_fe.set(-leg[0], 0, left ? leg[1] : -leg[1])); return true; }
  if (b === BONE.kneeL || b === BONE.kneeR) { q.setFromEuler(_fe.set(leg[2], 0, 0)); return true; }
  return false;
}
const LIMP = 7; // damping (1/s) of a man at rest
const HOLD_T = 0.9; // s a tackler's hands stay on the man he brought down
// Collision groups (membership << 16 | what it hits): turf bit 0, standing men bit 1, then one bit per doll (a doll never hits
// itself: joined parts would fight).
const MAX_DOLLS = 12, ALL = ((1 << MAX_DOLLS) - 1) << 2;
const groups = (is, hits) => ((is << 16) | hits) >>> 0;
const GROUND = groups(1, ALL), WALL = groups(2, ALL), dollGroup = (slot) => groups(4 << slot, 1 | 2 | (ALL & ~(4 << slot)));
// A man knocked down goes down, not up (the owner, Dec 22: tackled players were flung through the air). Whatever throws a body
// (a pose that jumps in one frame, a slow-motion frame, the turf pushing a buried limb out) is capped here. yd/s and rad/s.
export const UP_MAX = 1.6, FLAT_MAX = 8, SPIN_MAX = 10;
function tame(body) {
  const v = body.linvel(), w = body.angvel(), h = Math.hypot(v.x, v.z), s = Math.hypot(w.x, w.y, w.z);
  if (v.y > UP_MAX || h > FLAT_MAX) { const k = h > FLAT_MAX ? FLAT_MAX / h : 1; body.setLinvel({ x: v.x * k, y: Math.min(v.y, UP_MAX), z: v.z * k }, true); }
  if (s > SPIN_MAX) { const k = SPIN_MAX / s; body.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true); }
}
const still = (b) => { const v = b.linvel(), w = b.angvel(); return Math.hypot(v.x, v.y, v.z) < 0.25 && Math.hypot(w.x, w.y, w.z) < 0.8; };
export const OUT_T = 0.35; // blend back to the animation over this long when he leaves the ground some other way than getting up

/** Collider for bone b in its own frame (model units, scaled by s): [desc, center]. */
function shapeOf(b, s) {
  const B = BIND, cap = (len, r) => R.ColliderDesc.capsule(Math.max(0.01, len / 2 - r) * s, r * s);
  switch (b) {
    case BONE.hips: return [R.ColliderDesc.cuboid(0.16 * s, 0.13 * s, 0.13 * s), [0, 0.02, 0]];
    case BONE.chest: return [R.ColliderDesc.cuboid(B.shX * 0.8 * s, B.shY * 0.5 * s, 0.15 * s), [0, B.shY * 0.5, 0]];
    case BONE.head: return [R.ColliderDesc.capsule(0.06 * s, 0.145 * s), [0, 0.08 + (B.helmY || 0), 0.02 + (B.helmZ || 0)]] /* helmet and neck */;
    case BONE.shL: case BONE.shR: return [cap(B.upper, 0.08), [0, -B.upper / 2, 0]];
    case BONE.elL: case BONE.elR: return [cap(B.fore + 0.05, 0.055), [0, -(B.fore + 0.05) / 2, 0]];
    case BONE.hipL: case BONE.hipR: return [cap(B.thigh, 0.105), [0, -B.thigh / 2, (B.kneeZ ?? 0) / 2]];
    case BONE.kneeL: case BONE.kneeR: return [cap(B.shin, 0.08), [0, -B.shin / 2, 0]];
    default: return [R.ColliderDesc.cuboid(0.05 * s, 0.04 * s, 0.12 * s), [0, -0.05, 0.06]];
  }
}

const ZERO = { x: 0, y: 0, z: 0 };
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _qi = new THREE.Quaternion(), _qc = new THREE.Quaternion();

export class Ragdolls {
  constructor() { this.world = null; this.dolls = new Map(); this.walls = new Map(); this.acc = 0; }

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

  /** The joints of men (not i) lying within a stride of (x, z), for the feet of whoever runs there. Null = clear turf. */
  underfoot(i, x, z) {
    let out = null;
    for (const [k, d] of this.dolls) {
      const h = d.bodies[0].translation();
      if (k === i || h.y > 0.5 || Math.hypot(h.x - x, h.z - z) > 2.5) continue;
      for (const b of d.bodies) { const t = b.translation(); if (t.y < 0.6) (out ||= []).push(t); }
    }
    return out;
  }

  /** A doll for player i on the animated bone matrices A (world, with the player's scale), bone velocities V, plus a push. `lbs` = his weight. He starts `dt` further along
   *  with his hips, all in one piece: each bone stepping by itself used to lock a stretched leg into the joints. */
  spawn(i, A, V, push, low, lbs = 215, dt = 0) {
    if (this.dolls.size >= MAX_DOLLS || !this.ready()) return null;
    const W = this.world, bodies = [], used = new Set([...this.dolls.values()].map((d) => d.slot));
    let slot = 0; while (used.has(slot)) slot++;
    this.unwall(i);
    A[0].decompose(_p, _q, _s);
    const s = _s.x;
    for (let b = 0; b < RAG_BONES; b++) {
      A[b].decompose(_p, _q, _s);
      const legs = b >= BONE.hipL, kick = (legs ? low : !low) ? 1 : 0.25;
      const body = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(_p.x + V[0].x * dt, _p.y + V[0].y * dt, _p.z + V[0].z * dt).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
        .setLinvel(V[b].x + push.x * kick, V[b].y + push.y * kick, V[b].z + push.z * kick).setAngularDamping(0.5).setCcdEnabled(false));
      const [desc, c] = shapeOf(b, s);
      W.createCollider(desc.setTranslation(c[0] * s, c[1] * s, c[2] * s).setFriction(0.8).setDensity((b === BONE.head ? 1.6 : 1) * lbs / 215).setCollisionGroups(dollGroup(slot)), body);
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
    const d = { bodies, s, slot, t: 0, out: 0, grips: [], fold: FOLDS[(i * 7 + Math.floor(Math.abs(_p.x) * 3)) % FOLDS.length] };
    this.dolls.set(i, d);
    return d;
  }

  /** The standing man i as a solid post from the thighs up (a man lying at his feet is not kicked along). */
  wall(i, x, z, s = 1) {
    if (!this.world) return;
    let b = this.walls.get(i);
    if (!b) {
      b = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 1.15 * s, z));
      this.world.createCollider(R.ColliderDesc.capsule(0.35 * s, 0.32 * s).setFriction(0.4).setCollisionGroups(WALL), b);
      this.walls.set(i, b);
    }
    b.setNextKinematicTranslation({ x, y: 1.15 * s, z });
  }

  unwall(i) { const b = this.walls.get(i); if (b) { this.world.removeRigidBody(b); this.walls.delete(i); } }

  /** Doll i (the tackler) takes hold of doll j: a short rope from each forearm to the part of him nearest that hand. */
  grab(i, j) {
    const a = this.dolls.get(i), c = this.dolls.get(j);
    if (!a || !c || (a.held === j && (a.grips.length || a.holdT > 0.35))) return; // hands that missed keep reaching for a moment
    if (a.held !== j) { a.held = j; a.holdT = 0; }
    for (const b of [BONE.elL, BONE.elR]) {
      const hand = { x: 0, y: -(BIND.fore + 0.05) * a.s, z: 0 }, t = a.bodies[b].translation(), r = a.bodies[b].rotation();
      _p.set(hand.x, hand.y, hand.z).applyQuaternion(_q.set(r.x, r.y, r.z, r.w)); _p.x += t.x; _p.y += t.y; _p.z += t.z;
      let best = null, bd = 0.7; // no hold on a man out of reach
      for (const k of [BONE.hips, BONE.chest, BONE.hipL, BONE.hipR, BONE.kneeL, BONE.kneeR]) { const q = c.bodies[k].translation(), d = Math.hypot(q.x - _p.x, q.y - _p.y, q.z - _p.z); if (d < bd) { bd = d; best = k; } }
      if (best !== null) a.grips.push(this.world.createImpulseJoint(R.JointData.rope(Math.max(0.2, bd), hand, { x: 0, y: 0, z: 0 }), a.bodies[b], c.bodies[best], true));
    }
    // Trunk to trunk as well: held by the hands alone the two still came apart on the way down.
    const me = a.bodies[BONE.chest].translation(), him = c.bodies[BONE.hips].translation(), gap = Math.hypot(me.x - him.x, me.y - him.y, me.z - him.z);
    if (a.grips.length && gap < 1.1) a.grips.push(this.world.createImpulseJoint(R.JointData.rope(Math.max(0.4, gap), { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), a.bodies[BONE.chest], c.bodies[BONE.hips], true));
  }

  letGo(d) { for (const g of d.grips) this.world.removeImpulseJoint(g, true); d.grips.length = 0; }

  /**
   * Hold doll i's joints at the animated pose A's bends: km = muscle gain (1/s) of every joint, kh = how hard the hips are
   * moved toward the animation's, kr = how hard they are turned to it (0: he lands the way the hit sends him), `tuck` = the arm holding the ball (0 left, 1 right; it holds on tight).
   */
  drive(i, A, km, kh, kr, dt, tuck = -1) {
    const d = this.dolls.get(i);
    if (!d || !(dt > 0)) return;
    if (d.held !== undefined && (d.holdT += dt) > HOLD_T) this.letGo(d);
    const u = Math.max(0, Math.min(1, (d.t - REST[0]) / (REST[1] - REST[0]))), give = 1 - u * u * (3 - 2 * u); // 1 = held to the pose, 0 = at rest
    if (give < 1) for (const body of d.bodies) { body.setLinearDamping(LIMP * (1 - give)); body.setAngularDamping(0.5 + LIMP * (1 - give)); }
    if (give === 0) { if (!d.rest) d.rest = this.restOf(d, A); if (d.neck < 0.2 && d.bodies.every(still)) return; } // lying still: leave him be, the engine puts him to sleep
    const hold = tuck < 0 ? [] : tuck ? [BONE.shR, BONE.elR] : [BONE.shL, BONE.elL];
    for (let b = 0; b < RAG_BONES; b++) {
      const body = d.bodies[b], k = b === 0 ? kr : hold.includes(b) ? Math.max(18, km) : km, ra = Math.min(1, dt * k * 1.2);
      A[b].decompose(_p, _q, _s);
      let pw = ZERO;
      if (b > 0) { // the pose's bend against its parent, put on the parent as it really lies
        const pb = d.bodies[PARENT[b]], c = pb.rotation(); pw = pb.angvel();
        if (d.rest) _q.copy(d.rest[b]); else this.bendTo(d, b, A);
        _qi.set(c.x, c.y, c.z, c.w);
        if (b === BONE.hipL || b === BONE.hipR) {
          hipLimit(_q, b === BONE.hipL);
          const n = body.rotation(), past = hipLimit(_qh.set(n.x, n.y, n.z, n.w).premultiply(_qc.copy(_qi).invert()), b === BONE.hipL);
          if (past > 0.05) { _qh.premultiply(_qi); _qc.set(n.x, n.y, n.z, n.w).slerp(_qh, Math.min(1, dt * 12)); body.setRotation({ x: _qc.x, y: _qc.y, z: _qc.z, w: _qc.w }, true); }
        }
        _q.premultiply(_qi);
      }
      const r = body.rotation();
      _qi.set(r.x, r.y, r.z, r.w).invert().premultiply(_q); // target * current^-1
      if (_qi.w < 0) { _qi.x = -_qi.x; _qi.y = -_qi.y; _qi.z = -_qi.z; _qi.w = -_qi.w; }
      const sn = Math.hypot(_qi.x, _qi.y, _qi.z), ang = 2 * Math.atan2(sn, _qi.w), over = Math.max(0, ang - (d.rest ? 0.15 : LOOSE[b] ?? 9));
      if (b === BONE.head) d.neck = over;
      if (over > 0.1 && (!d.rest || b === BONE.head)) { // past what a neck or shoulder allows (his weight came down on it): bring it back at once
        _qc.set(r.x, r.y, r.z, r.w).slerp(_q, Math.min(over - 0.1, dt * (b === BONE.head ? 20 : 8)) / ang); // at a rate, never in one snap
        body.setRotation({ x: _qc.x, y: _qc.y, z: _qc.z, w: _qc.w }, true);
      }
      const kk = sn > 1e-6 ? (ang * k * give + over * (d.rest ? 6 : 30)) / sn : 0, rr = over > 0 ? Math.max(ra, d.rest ? 0.3 : 0.6) : ra, w = body.angvel();
      body.setAngvel({ x: w.x + (pw.x + _qi.x * kk - w.x) * rr, y: w.y + (pw.y + _qi.y * kk - w.y) * rr, z: w.z + (pw.z + _qi.z * kk - w.z) * rr }, true);
      if (b > 0 || d.rest) continue; // at rest he stays put
      const t = body.translation(), v = body.linvel(), dx = _p.x - t.x, dz = _p.z - t.z, far = Math.hypot(dx, dz), rp = Math.min(1, dt * kh * 1.2);
      const pull = Math.max(0, far - NEAR) / Math.max(far, 1e-6);
      if (pull > 0) body.setLinvel({ x: v.x + (dx * pull * kh - v.x) * rp, y: v.y, z: v.z + (dz * pull * kh - v.z) * rp }, true);
    }
  }

  /** The bend joint b is held to, into _q (which holds the pose's world turn): the pose's as he is hit, his fold once he is falling. */
  bendTo(d, b, A) {
    A[PARENT[b]].decompose(_v, _qc, _s); _q.premultiply(_qc.invert());
    const u = Math.max(0, Math.min(1, (d.t - 0.08) / 0.25));
    if (u > 0 && foldOf(d.fold, b, _qc)) _q.slerp(_qc, u);
  }

  /** Each joint's bend as he lies now, against the part it hangs on. */
  bends(d) {
    const q = d.bodies.map((b) => { const r = b.rotation(); return new THREE.Quaternion(r.x, r.y, r.z, r.w); });
    return q.map((x, b) => (b ? q[PARENT[b]].clone().invert().multiply(x) : x.clone()));
  }

  /** The bends he keeps lying down: as he landed, but no joint past what it allows (LOOSE from the pose). */
  restOf(d, A) {
    return this.bends(d).map((q, b) => {
      if (!b) return q;
      A[b].decompose(_p, _q, _s); this.bendTo(d, b, A);
      const ang = _q.angleTo(q), max = LOOSE[b] ?? 9;
      const e = ang > max ? _q.clone().slerp(q, max / ang) : q;
      if (b === BONE.hipL || b === BONE.hipR) hipLimit(e, b === BONE.hipL);
      return e;
    });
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
    this.world.numSolverIterations = 8; // piles: more passes keep stacked men out of each other
    while (this.acc >= 1 / 60) {
      for (const d of this.dolls.values()) d.bodies.forEach(tame);
      this.world.step(); this.acc -= 1 / 60;
      for (const d of this.dolls.values()) d.bodies.forEach(tame);
    }
  }

  remove(i) {
    const d = this.dolls.get(i);
    if (!d) return;
    this.letGo(d);
    for (const e of this.dolls.values()) if (e.held === i) { this.letGo(e); e.held = undefined; }
    for (const b of d.bodies) this.world.removeRigidBody(b);
    this.dolls.delete(i);
  }

  clear() { for (const i of [...this.dolls.keys()]) this.remove(i); for (const i of [...this.walls.keys()]) this.unwall(i); }
}

