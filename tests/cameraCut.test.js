import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../src/render/camera.js';

const DT = 1 / 60;
/** Runs `n` frames of `frame(rig, i)` + glide like renderer.draw does; the biggest step / turn in one frame, the lowest pitch, the nearest pass to `man`. */
function film(rig, n, frame, man) {
  const out = { step: 0, turn: 0, pitch: 0, near: 99 }, p0 = new THREE.Vector3(), d0 = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    frame(rig, i);
    rig.glide(DT);
    const p = rig.camera.position; rig.camera.getWorldDirection(d);
    if (i) { out.step = Math.max(out.step, p.distanceTo(p0)); out.turn = Math.max(out.turn, d.angleTo(d0) * 57.3); }
    out.pitch = Math.min(out.pitch, Math.asin(d.y) * 57.3);
    if (man) out.near = Math.min(out.near, Math.hypot(p.x - man.x, p.z - man.z));
    p0.copy(p); d0.copy(d);
  }
  return out;
}

describe('the camera never jump cuts', () => {
  it('flies round to a close-up from the other side and back, never over or through the scorer', () => {
    const man = { x: 54, z: 5 }, f = { x: 54, y: 1, z: 5 }, rig = new CameraRig(1.6);
    const r = film(rig, 400, (g, i) => g.update(DT, f, -1, 'dead', i === 0, i > 10 && i < 200 ? { shot: { ...man, facing: Math.PI } } : {}), man);
    expect(r.step).toBeLessThan(1.3); expect(r.turn).toBeLessThan(5);
    expect(r.near).toBeGreaterThan(2); expect(r.pitch).toBeGreaterThan(-60);
    expect(rig.flying).toBe(false);
  });
  it('a snap to the far end of the field, a turned-round game camera and a changed mind mid-flight are all flights', () => {
    const rig = new CameraRig(1.6);
    const r = film(rig, 600, (g, i) => (i < 200 ? g.update(DT, { x: -40, y: 1, z: 0 }, 1, 'live', i === 0) : i < 230 ? g.update(DT, { x: 45, y: 1, z: 10 }, -1, 'live', i === 200)
      : g.update(DT, { x: -20, y: 1, z: -15 }, 1, 'presnap', i === 230)));
    expect(r.step).toBeLessThan(3); expect(r.turn).toBeLessThan(6);
    const c = rig.camera.position; expect(c.x).toBeCloseTo(rig.pos.x, 3); expect(c.z).toBeCloseTo(rig.pos.z, 3); // and it gets there
  });
});
