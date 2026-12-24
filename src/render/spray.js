// Turf spray (render only): bits of the playing surface kicked up by hard cuts and by bodies hitting the ground. Grass gives
// green / brown clippings, artificial turf black rubber pellets, snow white puffs, rain a splash of water. One Points pool,
// simple ballistic bits that land and fade. Read from motion each frame (sim.players), so replays get it too.
import * as THREE from 'three';

const N = 700;
const KINDS = {
  grass: { cols: [[0.22, 0.36, 0.12], [0.3, 0.42, 0.15], [0.33, 0.25, 0.14]], size: 0.05, life: 1.0, up: 2.4, n: 1.4 },
  turf: { cols: [[0.05, 0.05, 0.05], [0.09, 0.09, 0.08], [0.18, 0.3, 0.1]], size: 0.04, life: 0.9, up: 2.2, n: 1.8 },
  snow: { cols: [[0.95, 0.96, 1.0], [0.88, 0.9, 0.95]], size: 0.08, life: 1.1, up: 1.8, n: 2 },
  splash: { cols: [[0.86, 0.9, 0.95], [0.7, 0.78, 0.86]], size: 0.04, life: 0.5, up: 2.4, n: 0.5 }, // O14: a footstep through a puddle
  sweat: { cols: [[0.95, 0.97, 1.0], [0.8, 0.9, 1.0]], size: 0.035, life: 0.55, up: 2.0, n: 0.6 }, // AA8: drops flicked off a helmet on a big hit
  rain: { cols: [[0.75, 0.8, 0.85], [0.6, 0.66, 0.72]], size: 0.03, life: 0.55, up: 2.6, n: 1.4 },
};

const VERT = /* glsl */ `
attribute float aAge; attribute float aLife; attribute float aSize; attribute vec3 aCol;
uniform float uScale;
varying float vA; varying vec3 vCol;
void main() {
  float k = aAge / aLife;
  vA = aAge < 0.0 || k >= 1.0 ? 0.0 : 1.0 - smoothstep(0.6, 1.0, k);
  vCol = aCol;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = vA <= 0.0 ? 0.0 : max(1.5, aSize * uScale / max(0.5, -mv.z));
}`;
const FRAG = /* glsl */ `
varying float vA; varying vec3 vCol;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  gl_FragColor = vec4(vCol, vA);
}`;

export class TurfSpray {
  constructor(scene) {
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3);
    this.age = new Float32Array(N).fill(-1); this.life = new Float32Array(N).fill(1);
    this.size = new Float32Array(N); this.col = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));
    this.uniforms = { uScale: { value: 600 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.cursor = 0;
    this.kind = KINDS.grass;
    this.last = new Map(); // player id -> { vx, vz, anim, sim }
    this.count = 0; // bursts so far (dev checks)
    this.puddleAt = null; // (x, z) -> 0..1 standing water, set by the renderer (O14)
    this.splashes = 0; // footstep splashes so far (dev checks)
  }

  /** weather type + the field surface ('grass' | 'turf'); dome games stay dry. */
  set(cond, surface = 'grass') {
    const t = cond?.type;
    this.kind = t === 'snow' ? KINDS.snow : t === 'rain' ? KINDS.rain : surface === 'turf' ? KINDS.turf : KINDS.grass;
  }

  burst(x, z, dx, dz, power, kind) {
    const K = kind || this.kind, n = Math.round((4 + power * 14) * K.n);
    for (let k = 0; k < n; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % N;
      const c = K.cols[(Math.random() * K.cols.length) | 0];
      this.col[i * 3] = c[0]; this.col[i * 3 + 1] = c[1]; this.col[i * 3 + 2] = c[2];
      this.pos[i * 3] = x + (Math.random() - 0.5) * 0.25; this.pos[i * 3 + 1] = 0.03; this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
      const s = 0.6 + Math.random() * 0.8;
      this.vel[i * 3] = (dx * (1.2 + power * 2) + (Math.random() - 0.5) * 1.6) * s;
      this.vel[i * 3 + 1] = K.up * (0.4 + Math.random() * 0.8) * (0.6 + power * 0.6);
      this.vel[i * 3 + 2] = (dz * (1.2 + power * 2) + (Math.random() - 0.5) * 1.6) * s;
      this.age[i] = 0; this.life[i] = K.life * (0.7 + Math.random() * 0.5); this.size[i] = K.size * (0.7 + Math.random() * 0.7);
    }
    this.count++;
  }

  /** AA8: a few bright drops off a helmet at (x, z), head height, thrown away from the hit. */
  sweat(x, z, dx, dz) {
    const K = KINDS.sweat;
    for (let k = 0; k < 7; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % N; const c = K.cols[k & 1];
      this.col[i * 3] = c[0]; this.col[i * 3 + 1] = c[1]; this.col[i * 3 + 2] = c[2];
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = 1.7; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = dx * 3 * (0.5 + Math.random()) + (Math.random() - 0.5) * 2; this.vel[i * 3 + 1] = K.up * (0.3 + Math.random());
      this.vel[i * 3 + 2] = dz * 3 * (0.5 + Math.random()) + (Math.random() - 0.5) * 2;
      this.age[i] = 0; this.life[i] = K.life * (0.7 + Math.random() * 0.5); this.size[i] = K.size * (0.7 + Math.random() * 0.7);
    }
  }

  /** Watch the players for hard cuts (sharp change of velocity at speed) and bodies landing on the turf. */
  watch(sim, dt, drawn) {
    if (!sim?.players || dt <= 0) return;
    if (this.lastSim !== sim) { this.last.clear(); this.lastSim = sim; }
    const inv = 60; // per sim tick (STEP = 1/60 s)
    const wet = this.puddleAt && this.kind === KINDS.rain; let budget = 5; // footstep splashes this call: capped so it stays cheap
    for (const p of sim.players) {
      const vx = (p.x - (p.px ?? p.x)) * inv, vz = (p.z - (p.pz ?? p.z)) * inv;
      const L = this.last.get(p.id);
      if (L) {
        const sp = Math.hypot(vx, vz), was = Math.hypot(L.vx, L.vz);
        // a cut: fast both before and after, and the direction turned hard (the plant foot throws turf out the far side)
        if (sp > 4.5 && was > 4.5 && (L.cd -= dt) <= 0) {
          const cos = (vx * L.vx + vz * L.vz) / (sp * was);
          if (cos < 0.86) { this.burst(p.x, p.z, -vx / sp * 0.4 + L.vx / was * 0.6, -vz / sp * 0.4 + L.vz / was * 0.6, Math.min(1, (1 - cos) * 2)); L.cd = 0.35; }
        }
        // O14: a runner's foot through a puddle (about every 0.28 s at speed) throws a small fan of water up and out
        if (wet && budget > 0 && sp > 3.2 && (L.sd = (L.sd ?? 0) - dt) <= 0 && this.puddleAt(p.x, p.z) > 0.3) {
          L.sd = 0.34 - Math.min(0.12, sp * 0.012); budget--; this.splashes++;
          this.burst(p.x, p.z, vx / sp * 0.5, vz / sp * 0.5, Math.min(0.6, 0.15 + sp * 0.04), KINDS.splash);
        }
        // landing: falling / tackled / diving into the turf
        if (p.anim === 'down' && L.anim && L.anim !== 'down' && L.anim !== 'getup') this.burst(drawn?.[p.id]?.lie?.[0] ?? p.x, drawn?.[p.id]?.lie?.[1] ?? p.z, L.vx * 0.1, L.vz * 0.1, Math.min(1, 0.5 + was * 0.06));
        if (sp > 0.3 || p.anim !== L.anim) { L.vx = vx; L.vz = vz; }
        L.anim = p.anim;
      } else this.last.set(p.id, { vx, vz, anim: p.anim, cd: 0 });
    }
  }

  update(dt, h, fov) {
    this.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
    let live = false;
    for (let i = 0; i < N; i++) {
      if (this.age[i] < 0) continue;
      const a = this.age[i] + dt;
      if (a >= this.life[i]) { this.age[i] = -1; continue; }
      this.age[i] = a; live = true;
      const j = i * 3;
      if (this.pos[j + 1] > 0.02) {
        this.vel[j + 1] -= 9.8 * 1.09 * dt; // gravity in yd/s^2
        this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
        if (this.pos[j + 1] < 0.02) { this.pos[j + 1] = 0.02; this.vel[j] = this.vel[j + 2] = 0; }
      }
    }
    this.points.visible = live;
    const g = this.points.geometry;
    for (const k of ['position', 'aAge', 'aLife', 'aSize', 'aCol']) g.attributes[k].needsUpdate = true;
  }
}
