import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { packInstances } from '../src/render/players.js';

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
