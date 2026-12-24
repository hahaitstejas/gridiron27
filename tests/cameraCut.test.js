import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../src/render/camera.js';

describe('close-up from the other side', () => {
  it('cuts there in one frame and never passes over the scorer', () => {
    const rig = new CameraRig(new THREE.PerspectiveCamera()), man = { x: 54, z: 5 }, f = { x: 54, y: 1, z: 5 };
    rig.update(1 / 60, f, -1, 'live', true); // the camera faces -x
    let near = 9, most = 0, last = null;
    for (let i = 0; i < 240; i++) {
      rig.update(1 / 60, f, -1, 'dead', false, i > 10 && i < 150 ? { shot: { ...man, facing: Math.PI } } : {});
      const d = new THREE.Vector3(); rig.camera.getWorldDirection(d);
      near = Math.min(near, Math.hypot(rig.pos.x - man.x, rig.pos.z - man.z));
      const a = Math.atan2(d.z, d.x);
      if (last !== null) { let t = Math.abs(a - last) * 57.3; if (t > 180) t = 360 - t; if (t > 3 && t < 60) most = Math.max(most, t); } // a pan, not a cut
      last = a;
    }
    expect(near).toBeGreaterThan(2);
    expect(most).toBe(0);
  });
});
