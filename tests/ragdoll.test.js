import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Ragdolls, loadRagdolls, RAG_BONES, hipLimit } from '../src/render/ragdoll.js';

// A pose that jumps in one frame used to throw the whole doll yards into the air.
describe('physics falls', () => {
  it('never flings a body, however fast the pose says it was going', async () => {
    await loadRagdolls();
    const rag = new Ragdolls();
    const A = Array.from({ length: RAG_BONES }, (_, b) => new THREE.Matrix4().makeTranslation((b % 3) * 0.3, 1.2 - b * 0.06, 0));
    const V = A.map(() => new THREE.Vector3(10, 14, 10));
    const d = rag.spawn(0, A, V, { x: 20, y: 20, z: 0 }, false);
    expect(d).toBeTruthy();
    let top = 0;
    for (let i = 0; i < 90; i++) { rag.step(1 / 60); top = Math.max(top, d.bodies[0].translation().y); }
    expect(top).toBeLessThan(2); // hips started at 1.2
  });
});

const men = async (list) => { // dolls standing at list = [x, z], in the bind pose
  await loadRagdolls();
  const rag = new Ragdolls(), poses = [];
  for (const [i, [x, z]] of list.entries()) {
    const A = Array.from({ length: RAG_BONES }, () => new THREE.Matrix4());
    const at = (b, dx, y) => A[b].makeTranslation(x + dx, y, z);
    at(0, 0, 1.0); at(1, 0, 1.12); at(2, 0, 1.62); at(3, -0.2, 1.55); at(4, 0.2, 1.55); at(5, -0.2, 1.25); at(6, 0.2, 1.25);
    at(7, -0.1, 0.95); at(8, 0.1, 0.95); at(9, -0.1, 0.5); at(10, 0.1, 0.5); at(11, -0.1, 0.1); at(12, 0.1, 0.1);
    poses.push(A); rag.spawn(i, A, A.map(() => new THREE.Vector3(i ? -4 : 2, 0, 0)), { x: 0, y: 0, z: 0 }, false, i ? 300 : 190);
  }
  return { rag, poses };
};

describe('solid piles', () => {
  it('two men who hit each other do not end up inside each other', async () => {
    const { rag, poses } = await men([[0, 0], [0.9, 0]]);
    for (let t = 0; t < 120; t++) { for (const i of [0, 1]) rag.drive(i, poses[i], 6, 1, 1, 1 / 60); rag.step(1 / 60); }
    const chest = (i) => rag.dolls.get(i).bodies[1].translation(), a = chest(0), b = chest(1);
    expect(a.y).toBeLessThan(0.9); // both went down
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.2);
  });
  it('a tackler lets go after a moment and removing a man clears the hold', async () => {
    const { rag, poses } = await men([[0, 0], [0.45, 0]]);
    rag.grab(1, 0);
    const d = rag.dolls.get(1);
    expect(d.grips.length).toBeGreaterThan(0);
    for (let t = 0; t < 70; t++) { rag.drive(1, poses[1], 6, 1, 1, 1 / 60); rag.step(1 / 60); }
    expect(d.grips.length).toBe(0);
    rag.remove(0); rag.step(1 / 60); rag.remove(1);
    expect(rag.count).toBe(0);
  });
  it('a man lands with his legs folded, not like a plank', async () => {
    const { rag, poses } = await men([[0, 0]]); // the pose given is dead straight
    for (let t = 0; t < 70; t++) { rag.get(0).t += 1 / 60; rag.drive(0, poses[0], 6, 1, 0.2, 1 / 60); rag.step(1 / 60); }
    const turn = (a, b) => { const q = [a, b].map((k) => { const r = rag.get(0).bodies[k].rotation(); return new THREE.Quaternion(r.x, r.y, r.z, r.w); }); return q[0].angleTo(q[1]); };
    expect(Math.max(turn(7, 9), turn(8, 10))).toBeGreaterThan(0.6); // a knee, rad
  });
  it('men who have been down two seconds lie still, whatever the pose says (Dec 23: spasms)', async () => {
    const { rag, poses } = await men([[0, 0], [0.6, 0]]);
    for (const A of poses) for (const [b, x] of [[1, 0.6], [2, -0.6], [3, 2.1], [4, -1.6], [7, -1.2], [8, 1.2]]) A[b].multiply(new THREE.Matrix4().makeRotationX(x)); // limbs that would have to go through the turf
    const at = () => [...rag.dolls.values()].flatMap((d) => d.bodies.map((b) => b.translation()));
    let was, worst = 0;
    for (let t = 0; t < 200; t++) {
      for (const i of [0, 1]) { rag.get(i).t += 1 / 60; rag.drive(i, poses[i], 6, 2, 2, 1 / 60); }
      rag.step(1 / 60);
      const now = at(); if (t > 125) now.forEach((p, k) => { worst = Math.max(worst, Math.hypot(p.x - was[k].x, p.y - was[k].y, p.z - was[k].z) * 60); });
      was = now;
    }
    expect(worst).toBeLessThan(1); // yd/s: a slow slump off the other man is fine (it was 55)
  });
});

it('a fall never starts with a stretched limb, however fast a foot was moving', async () => {
  const { bindOrigin, BIND, BONE } = await import('../src/render/body.js');
  const { Ragdolls, loadRagdolls } = await import('../src/render/ragdoll.js'); await loadRagdolls();
  const rag = new Ragdolls(), A = Array.from({ length: 13 }, (_, b) => { const o = new THREE.Vector3(); bindOrigin(b, 1, o); return new THREE.Matrix4().makeTranslation(o.x, o.y + 0.3, o.z); });
  const V = A.map((_, b) => new THREE.Vector3(4, 0, b === BONE.footL ? 14 : 0));
  rag.ready(); const d = rag.spawn(0, A, V, { x: 0, y: 0, z: 0 }, false, 215, 1 / 60);
  for (let k = 0; k < 3; k++) rag.world.step();
  const f = d.bodies[BONE.footL].translation(), s = d.bodies[BONE.kneeL], t = s.translation(), q = s.rotation();
  const end = new THREE.Vector3(0, -BIND.shin, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  expect(Math.hypot(f.x - t.x - end.x, f.y - t.y - end.y, f.z - t.z - end.z)).toBeLessThan(0.1);
});

it('a thigh never lies out in a split or folded straight back', () => {
  const T = THREE, down = () => new T.Vector3(0, -1, 0);
  for (let i = 0; i < 300; i++) {
    const left = i % 2 === 0, q = new T.Quaternion().setFromEuler(new T.Euler(Math.sin(i) * 3, Math.sin(i * 2.3) * 3, Math.sin(i * 5.1) * 3));
    hipLimit(q, left); const v = down().applyQuaternion(q), out = v.x * (left ? 1 : -1);
    expect(Math.abs(q.length() - 1)).toBeLessThan(1e-6); expect(out).toBeLessThan(0.69); expect(out).toBeGreaterThan(-0.43); expect(v.z).toBeGreaterThan(-0.43);
    expect(hipLimit(q, left)).toBeLessThan(0.01); // already inside: left alone
  }
  expect(hipLimit(new T.Quaternion(), true)).toBe(0);
});
