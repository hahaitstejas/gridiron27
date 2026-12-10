// Breath vapor (render only): in snow games every player's breath puffs out of his facemask as a small, soft cloud that
// drifts with the wind and fades. One THREE.Points pool; puffs come quicker when he is running hard.
import * as THREE from 'three';
import { BONE, BIND, TEX_W } from './body.js';

const N = 900; // particles in the pool
const LIFE = 1.25; // seconds a puff lasts

const VERT = /* glsl */ `
attribute float aAge; attribute float aSeed;
uniform float uScale;
varying float vA; varying float vSeed;
void main() {
  float k = clamp(aAge / ${LIFE.toFixed(2)}, 0.0, 1.0);
  vA = aAge < 0.0 ? 0.0 : (1.0 - k) * (1.0 - k) * smoothstep(0.0, 0.08, k);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vSeed = aSeed;
  float size = 0.07 + 0.5 * sqrt(k) + 0.08 * aSeed;
  gl_PointSize = aAge < 0.0 ? 0.0 : size * uScale / max(0.5, -mv.z);
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity;
varying float vA; varying float vSeed;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  // A soft wisp, not a ball: a falloff with no edge, broken up by a little swirl that differs per particle.
  float ang = atan(d.y, d.x) + vSeed * 6.28;
  float wisp = 0.65 + 0.35 * sin(ang * 3.0 + r * 5.0 + vSeed * 20.0);
  float a = pow(max(0.0, 1.0 - r), 2.2) * wisp * vA * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`;

export class Breath {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3);
    this.vel = new Float32Array(N * 3);
    this.age = new Float32Array(N).fill(-1);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) seed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.uniforms = { uScale: { value: 600 }, uColor: { value: new THREE.Color(0.92, 0.94, 0.97) }, uOpacity: { value: 0.16 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
    this.next = new Float32Array(64); // per instance: time until the next breath
    this.cursor = 0;
    this.wind = { x: 0, z: 0 };
    this.on = false;
  }

  set(cond) {
    this.on = cond?.type === 'snow';
    this.wind = { x: (cond?.wind?.x || 0) * 0.35, z: (cond?.wind?.z || 0) * 0.35 };
    this.uniforms.uOpacity.value = cond?.time === 'night' ? 0.2 : 0.16;
    if (!this.on) { this.age.fill(-1); this.points.visible = false; this.points.geometry.attributes.aAge.needsUpdate = true; }
  }

  /** Screen height in pixels (point size scale). */
  resize(h, fov) { this.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360)); }

  emit(x, y, z, fx, fy, fz, hard) {
    const n = hard ? 8 : 6;
    for (let k = 0; k < n; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % N;
      const s = 0.55 + Math.random() * 0.5, sp = (hard ? 0.9 : 0.6) * s;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = fx * sp + (Math.random() - 0.5) * 0.3;
      this.vel[i * 3 + 1] = fy * sp + 0.05 + (Math.random() - 0.5) * 0.08;
      this.vel[i * 3 + 2] = fz * sp + (Math.random() - 0.5) * 0.3;
      this.age[i] = -k * 0.03; // a puff comes out over a moment, not all at once
    }
  }

  /**
   * players = the PlayerRenderer (posed this frame), n = how many full-body figures to breathe for, speeds[i] = yd/s.
   * The mouth is a point in the head bone's bind space, mapped through the posed bone matrix.
   */
  update(dt, players, n, speed) {
    this.points.visible = this.on;
    if (!this.on || dt <= 0) return;
    const d = players.boneData, W = TEX_W * 4;
    const my = BIND.hipH + BIND.headY + (BIND.helmY || 0) - 0.03, mz = BIND.headZ + (BIND.helmZ || 0) + 0.17;
    for (let i = 0; i < Math.min(n, this.next.length); i++) {
      if ((this.next[i] -= dt) > 0) continue;
      const v = speed(i);
      const hard = v > 4;
      this.next[i] = (hard ? 0.75 : 1.7) + Math.random() * (hard ? 0.4 : 1.1);
      const c = i * W + BONE.head * 16;
      const x = d[c + 4] * my + d[c + 8] * mz + d[c + 12], y = d[c + 5] * my + d[c + 9] * mz + d[c + 13], z = d[c + 6] * my + d[c + 10] * mz + d[c + 14];
      const fx = d[c + 8], fy = d[c + 9], fz = d[c + 10];
      if (!Number.isFinite(x + y + z + fx + fy + fz) || y < 0.1) continue;
      this.emit(x, y, z, fx, fy, fz, hard);
    }
    const drag = Math.exp(-dt * 2.2);
    for (let i = 0; i < N; i++) {
      if (this.age[i] === -1) continue;
      const a = this.age[i] + dt;
      if (a >= LIFE) { this.age[i] = -1; continue; }
      this.age[i] = a;
      if (a < 0) continue;
      const j = i * 3;
      this.vel[j] = this.vel[j] * drag + this.wind.x * (1 - drag);
      this.vel[j + 1] = this.vel[j + 1] * drag + 0.12 * (1 - drag);
      this.vel[j + 2] = this.vel[j + 2] * drag + this.wind.z * (1 - drag);
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aAge.needsUpdate = true;
  }
}
