import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../src/render/camera.js';

describe('hard cuts', () => {
  it('glide marks a cutscene cut, so the whip blur skips it', () => {
    const rig = new CameraRig(new THREE.PerspectiveCamera());
    rig.camera.position.set(0, 10, 20); rig.aim(0, 0, 0); rig.glide(1 / 60);
    rig.glide(1 / 60);
    expect(rig.jumped).toBe(false);
    rig.cuts = true; rig.camera.position.set(40, 3, -20); rig.aim(30, 1, 0); rig.glide(1 / 60);
    expect(rig.jumped).toBe(true);
  });
});
