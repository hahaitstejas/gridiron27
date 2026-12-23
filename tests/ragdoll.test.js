import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Ragdolls, loadRagdolls, RAG_BONES } from '../src/render/ragdoll.js';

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
    for (let t = 0; t < 120; t++) { for (const i of [0, 1]) rag.drive(i, poses[i], 6, 1, 1 / 60); rag.step(1 / 60); }
    const chest = (i) => rag.dolls.get(i).bodies[1].translation(), a = chest(0), b = chest(1);
    expect(a.y).toBeLessThan(0.9); // both went down
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.2);
  });
  it('a tackler lets go after a moment and removing a man clears the hold', async () => {
    const { rag, poses } = await men([[0, 0], [0.45, 0]]);
    rag.grab(1, 0);
    const d = rag.dolls.get(1);
    expect(d.grips.length).toBeGreaterThan(0);
    for (let t = 0; t < 70; t++) { rag.drive(1, poses[1], 6, 1, 1 / 60); rag.step(1 / 60); }
    expect(d.grips.length).toBe(0);
    rag.remove(0); rag.step(1 / 60); rag.remove(1);
    expect(rag.count).toBe(0);
  });
});
