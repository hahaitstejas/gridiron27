import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { packInstances, PlayerRenderer } from '../src/render/players.js';
import { TEX_W } from '../src/render/body.js';

describe('instances scaled to nothing', () => {
  it('are left out of the draw, with colour and data kept in step, and put back', () => {
    const geo = new THREE.BoxGeometry(), data = new THREE.InstancedBufferAttribute(new Float32Array([1, 2, 3]), 1);
    geo.setAttribute('aX', data);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 3), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    [zero, new THREE.Matrix4(), new THREE.Matrix4().setPosition(5, 0, 0)].forEach((t, i) => { m.setMatrixAt(i, t); m.setColorAt(i, new THREE.Color(i / 4, 0, 0)); });
    const matrix = m.instanceMatrix, undo = packInstances(m);
    expect([m.count, m.instanceMatrix.array[28], m.instanceColor.array[0], geo.attributes.aX.array[1]]).toEqual([2, 5, 0.25, 3]);
    undo();
    expect([m.count, m.instanceMatrix === matrix, geo.attributes.aX === data]).toEqual([3, true, true]);
  });
});

describe('what the camera cannot see', () => {
  it('drops gear out of view, except the first `always` instances', () => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3);
    [50, 0, 60].forEach((x, i) => m.setMatrixAt(i, new THREE.Matrix4().setPosition(x, 0, 0)));
    const undo = packInstances(m, (x) => x < 10, 1);
    expect([m.count, m.userData.head, m.instanceMatrix.array[12]]).toEqual([2, 1, 50]);
    undo();
  });
  it('moves the bodies in view to the front of a copy of the bone texture, field and sideline apart', () => {
    const W = TEX_W * 4, data = new Float32Array(W * 4);
    for (let i = 0; i < 4; i++) data[i * W] = i + 1;
    const self = { parts: { body: { count: 2 }, bodyLod: { count: 2 } }, boneData: data, boneTex: { image: { data } }, _jt: [50, 0, 50, 0].map((x) => [[x, 0, 0]]) };
    const undo = PlayerRenderer.prototype.cullBodies.call(self, (x) => x < 10);
    expect([0, 1, 2, 3].map((i) => self.boneTex.image.data[i * W])).toEqual([2, 1, 4, 3]);
    expect([self.parts.body.count, self.parts.bodyLod.count, data[0]]).toEqual([1, 1, 1]);
    undo();
    expect([self.parts.body.count, self.boneTex.image.data === data]).toEqual([2, true]);
  });
});
