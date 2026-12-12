// Stadium pyro (render only, T4-T6): flame cannons on the end-zone wall after a home touchdown at night, their smoke drifting
// with the wind, and fireworks over the bowl after a home win at night. One THREE.Points pool: glowing particles add light
// (alpha 0 with ONE / ONE_MINUS_SRC_ALPHA blending), smoke is ordinary see-through grey.
import * as THREE from 'three';

const N = 2400;

const VERT = /* glsl */ `
attribute float aAge; attribute float aLife; attribute float aSize; attribute vec3 aCol; attribute float aSmoke;
uniform float uScale;
varying vec3 vCol; varying float vA; varying float vSmoke;
void main() {
  float k = clamp(aAge / aLife, 0.0, 1.0);
  vSmoke = aSmoke; vCol = aCol;
  vA = aAge < 0.0 ? 0.0 : aSmoke > 0.5 ? smoothstep(0.0, 0.15, k) * (1.0 - k) : (1.0 - k * k);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float s = aSmoke > 0.5 ? aSize * (0.4 + 1.6 * sqrt(k)) : aSize * (1.0 - 0.5 * k);
  gl_PointSize = aAge < 0.0 ? 0.0 : s * uScale / max(0.5, -mv.z);
}`;

const FRAG = /* glsl */ `
varying vec3 vCol; varying float vA; varying float vSmoke;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float f = pow(max(0.0, 1.0 - r), vSmoke > 0.5 ? 1.6 : 2.4) * vA;
  if (f < 0.003) discard;
  // Smoke: premultiplied grey with alpha. Glow: pure addition (alpha 0).
  gl_FragColor = vSmoke > 0.5 ? vec4(vCol * f * 0.22, f * 0.22) : vec4(vCol * f, 0.0);
}`;

export class Pyro {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3);
    this.age = new Float32Array(N).fill(-1); this.life = new Float32Array(N).fill(1);
    this.size = new Float32Array(N); this.col = new Float32Array(N * 3); this.smoke = new Float32Array(N);
    this.grav = new Float32Array(N); // per particle: gravity (sparks) or lift (flame, smoke)
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('aSmoke', new THREE.BufferAttribute(this.smoke, 1));
    this.uniforms = { uScale: { value: 600 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 3;
    scene.add(this.points);
    this.cursor = 0; this.live = 0;
    this.jobs = []; // timed launches: { t, fn }
    this.wind = { x: 0, z: 0 };
  }

  resize(h, fov) { this.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360)); }
  setWind(w) { this.wind = { x: (w?.x || 0) * 0.5, z: (w?.z || 0) * 0.5 }; }
  clear() { this.age.fill(-1); this.jobs.length = 0; this.live = 0; this.points.visible = false; }

  add(x, y, z, vx, vy, vz, life, size, r, g, b, smoke, grav, delay = 0) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % N;
    const j = i * 3;
    this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
    this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.col[j] = r; this.col[j + 1] = g; this.col[j + 2] = b;
    this.age[i] = -delay; this.life[i] = life; this.size[i] = size; this.smoke[i] = smoke ? 1 : 0; this.grav[i] = grav;
    this.live = 1;
  }

  /** Flame cannons along the end-zone wall at x = side * 61.5: four columns, two bursts each, then their smoke. */
  flames(side) {
    const x = side * 61.5;
    for (const z of [-21, -9, 9, 21]) {
      for (let burst = 0; burst < 2; burst++) {
        const d = burst * 0.9 + Math.abs(z) * 0.006;
        for (let k = 0; k < 70; k++) {
          const t = k / 70, up = 16 + Math.random() * 7;
          const heat = 1 - t * 0.6;
          this.add(x + (Math.random() - 0.5) * 0.4, 2.2, z + (Math.random() - 0.5) * 0.4,
            (Math.random() - 0.5) * 1.2, up, (Math.random() - 0.5) * 1.2,
            0.55 + Math.random() * 0.25, 1.8 + Math.random() * 1.2, 1.9 * heat, 0.9 * heat * heat, 0.25 * heat * heat * heat, false, -6, d + t * 0.45);
        }
        for (let k = 0; k < 10; k++) {
          this.add(x + (Math.random() - 0.5) * 2, 8 + Math.random() * 6, z + (Math.random() - 0.5) * 2,
            (Math.random() - 0.5) * 1.2, 1.5 + Math.random(), (Math.random() - 0.5) * 1.2,
            4 + Math.random() * 2.5, 6 + Math.random() * 3, 0.3, 0.29, 0.28, true, 0.2, d + 0.35 + Math.random() * 0.5);
        }
      }
    }
  }

  /** Fireworks over the bowl for `secs` seconds in the given CSS colors. */
  fireworks(colors, secs = 6) {
    colors = colors.map((c) => new THREE.Color(c));
    const n = Math.round(secs * 1.6);
    for (let s = 0; s < n; s++) {
      const delay = s / 1.6 + Math.random() * 0.4;
      const c = colors[s % colors.length];
      const x = (Math.random() - 0.5) * 110, z = (Math.random() - 0.5) * 60, y = 38 + Math.random() * 16;
      // the shell's trail rising to the burst
      for (let k = 0; k < 10; k++) this.add(x, y - 30 + k * 3, z, 0, 0, 0, 0.35, 0.6, 1.2, 1.0, 0.7, false, 0, delay - 0.6 + k * 0.06);
      for (let k = 0; k < 110; k++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, sp = 26 + Math.random() * 6, q = Math.sqrt(1 - u * u);
        this.add(x, y, z, q * Math.cos(a) * sp, u * sp, q * Math.sin(a) * sp,
          1.6 + Math.random() * 0.6, 2.4, c.r * 1.8, c.g * 1.8, c.b * 1.8, false, -5, delay);
      }
      for (let k = 0; k < 6; k++) this.add(x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 6, z + (Math.random() - 0.5) * 8, 0, 0.3, 0, 6, 9, 0.4, 0.4, 0.42, true, 0.05, delay + 0.4);
    }
  }

  update(dt) {
    if (!this.live || dt <= 0) { this.points.visible = false; return; }
    let any = 0;
    const drag = Math.exp(-dt * 1.4);
    for (let i = 0; i < N; i++) {
      if (this.age[i] === -1) continue;
      const a = this.age[i] + dt;
      if (a >= this.life[i]) { this.age[i] = -1; continue; }
      this.age[i] = a; any = 1;
      if (a < 0) continue;
      const j = i * 3, sm = this.smoke[i] > 0.5;
      const d = sm ? Math.exp(-dt * 0.8) : drag;
      this.vel[j] = this.vel[j] * d + (sm ? this.wind.x * (1 - d) : 0);
      this.vel[j + 1] = this.vel[j + 1] * d + this.grav[i] * dt;
      this.vel[j + 2] = this.vel[j + 2] * d + (sm ? this.wind.z * (1 - d) : 0);
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
    }
    this.live = any; this.points.visible = !!any;
    const g = this.points.geometry;
    for (const k of ['position', 'aAge', 'aLife', 'aSize', 'aCol', 'aSmoke']) g.attributes[k].needsUpdate = true;
  }
}
