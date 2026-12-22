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
