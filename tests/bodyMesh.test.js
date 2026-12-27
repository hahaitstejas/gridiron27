import { it, expect } from 'vitest';
import h from '../src/assets/human_b.json';

const dec = (s, T) => { const u = Buffer.from(s, 'base64'); return new T(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); };

// The belt buckle was once bound to the toes: a flat blade stretched between the feet of every player.
it('no triangle of the player mesh ties one foot to the other, and feet bones move only feet', () => {
  const J = dec(h.skinIndex, Uint8Array), W = dec(h.skinWeight, Float32Array), P = dec(h.position, Float32Array), I = dec(h.index, Uint16Array);
  const on = (v, bones) => [0, 1, 2, 3].some((k) => W[v * 4 + k] > 0.02 && bones.includes(J[v * 4 + k]));
  let ties = 0, high = 0;
  for (let t = 0; t < I.length; t += 3) { const v = [I[t], I[t + 1], I[t + 2]]; if (v.some((q) => on(q, [11, 19])) && v.some((q) => on(q, [12, 20]))) ties++; }
  for (let v = 0; v < P.length / 3; v++) if (on(v, [19, 20]) && P[v * 3 + 1] > 0.4) high++;
  expect(ties).toBe(0);
  expect(high).toBe(0);
});

// A bent lineman's number was pulled to twice its height: the back print hung 80% on the hips.
it('the printed numbers ride the pads, not the waist', async () => {
  const { buildDecalGeometry, BONE } = await import('../src/render/body.js');
  const g = buildDecalGeometry(h);
  const p = g.attributes.position.array, idx = g.attributes.aIdx.array, wt = g.attributes.aWt.array;
  let waist = 0;
  for (let i = 0; i < p.length / 3; i++) for (let j = 0; j < 4; j++) if (p[i * 3 + 1] > 1.34 && (idx[i * 4 + j] === BONE.hips || idx[i * 4 + j] === BONE.spine)) waist = Math.max(waist, wt[i * 4 + j]);
  expect(waist).toBeLessThan(0.05);
});
