import * as THREE from 'three';
import { HALF_WIDTH } from '../core/constants.js';
import { grassDetailCanvas } from './stadium.js';

/** Line of scrimmage (blue) and first-down line (yellow) painted on the field. */
export class FieldLines {
  constructor(scene) {
    const grass = new THREE.CanvasTexture(grassDetailCanvas());
    grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
    grass.anisotropy = 8;
    // The blades show through the painted lines, sampled where the turf samples them.
    const blades = (sh) => {
      sh.uniforms.tGrass = { value: grass };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGrass;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvGrass = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGrass;\nuniform sampler2D tGrass;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.3 + (texture2D(tGrass, vGrass * 0.45).r * 0.6 + texture2D(tGrass, vGrass * 0.11 + 0.37).r * 0.4) * 1.4;');
    };
    const mk = (color) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.22, HALF_WIDTH * 2),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      );
      m.material.onBeforeCompile = blades;
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.015;
      m.renderOrder = 1;
      scene.add(m);
      return m;
    };
    this.los = mk(0x2a7bff);
    this.first = mk(0xffd400);
    this.chains = makeChains(scene);
    // First-down pulse: a pale flash that widens at the line's OLD spot (colors <= 1: bloom must not blow it out).
    this.pulseMesh = mk(0xfff2a8);
    this.pulseMesh.material.opacity = 0; this.pulseMesh.visible = false; this.pulseMesh.renderOrder = 2;
    this.pulseAt = null;
  }
  /** Flash the yellow line where it stands now (call before set() moves it to the new spot). */
  pulse(fourth = false) {
    if (!this.first.visible) return;
    this.pulseMesh.material.color.setHex(fourth ? 0xff6a50 : 0xfff2a8); // JI9: a 4th-down conversion flashes red (the line was red)
    this.pulseMesh.position.x = this.first.position.x;
    this.pulseAt = performance.now();
  }
  _pulseStep() {
    const pm = this.pulseMesh;
    if (this.pulseAt === null) return;
    const k = (performance.now() - this.pulseAt) / 800;
    if (k >= 1) { this.pulseAt = null; pm.visible = false; return; }
    pm.visible = true;
    pm.scale.x = 1 + 6 * (1 - (1 - k) * (1 - k)); // widens fast, then settles
    pm.material.opacity = 0.9 * (1 - k) * (k < 0.1 ? k / 0.1 : 1);
  }
  /** down (1-4) shows on the chain crew's down marker; the chains follow the lines on the near-home sideline. */
  set(losX, firstX, down = null) {
    this._pulseStep();
    this.los.position.x = losX;
    this.los.visible = losX !== null;
    this.first.material.color.setHex(down === 4 ? this.fourthColor ?? 0xff3b2f : 0xffd400); // 4th down: the line to gain turns red (white in color blind mode) (the scrimmage line stays blue)
    this.first.visible = firstX !== null && Math.abs(firstX) < 50;
    if (firstX !== null) this.first.position.x = firstX;
    const c = this.chains;
    const ms = this.measure; // presentation.js measureGear(): the chains are out on the field
    if (ms) {
      // A measurement: the back stake at the start of the series, the chain pulled tight along the turf to the front stake at
      // the line to gain, beside the ball; they come in from the home sideline (k) with the crew.
      c.group.visible = true;
      const z = ms.z - 0.7 - (1 - ms.k) * 5;
      c.bx = ms.x - ms.dir * 10; c.fx = ms.x;
      c.back.position.set(c.bx, 0, z); c.front.position.set(c.fx, 0, z);
      c.chain.position.set((c.bx + c.fx) / 2, 0.05, z); c.chain.scale.x = 10;
      c.measuring = true; c.t = performance.now();
      return;
    }
    if (c.measuring) { c.measuring = false; c.back.position.z = c.front.position.z = c.chain.position.z = CHAIN_Z; c.chain.position.y = 0.35; }
    c.group.visible = losX !== null && firstX !== null && Math.abs(firstX) < 50;
    if (!c.group.visible) return;
    // The back pole marks where the series started (10 yds behind the line to gain), the box the line of scrimmage. Each
    // moves at a walking pace (a jog when far) with its crew member (presentation.js chainMan), so a new set of downs is carried up the
    // sideline; a jump of 30+ yds (a turnover, a kick) just appears there.
    const backX = firstX + Math.sign(losX - firstX || 1) * 10;
    const now = performance.now(), dt = Math.min(0.1, (now - (c.t ?? now)) / 1000); c.t = now;
    // N15: a walk for a few yards, a jog (up to 7.5 yd/s) when the new spot is far (after a 10+ yd gain).
    const walk = (from, to) => {
      const d = to - from, cap = Math.min(7.5, Math.max(3, 3 + (Math.abs(d) - 4) * 0.8));
      return Math.abs(d) > 30 ? to : from + Math.max(-cap * dt, Math.min(cap * dt, d * (1 - Math.exp(-dt * 5))));
    };
    c.lx = walk(c.lx, losX); c.fx = walk(c.fx, firstX); c.bx = walk(c.bx ?? backX, backX);
    c.back.position.x = c.bx; c.front.position.x = c.fx; c.box.position.x = c.lx;
    c.chain.position.x = (c.bx + c.fx) / 2; c.chain.scale.x = Math.max(0.1, Math.abs(c.fx - c.bx));
    if (down && down !== c.down) { c.down = down; c.paint(down); }
  }
}

/** Keyboard + mouse: a ring on the turf where the ball will go and a thin one under the receiver who'd get it. */
/** Drawn height only: a lob really climbed about a yard more than its start and looked like a bullet. `s` 0..1 of the flight. */
export const lobLift = (kind, flew, s) => (kind === 'lob' ? Math.min(2.5, 0.09 * flew) * 4 * s * (1 - s) : 0);

export class AimMark {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    const flat = (r0, r1, color, opacity) => {
      const m = new THREE.Mesh((r0 ? new THREE.RingGeometry(r0, r1, 48) : new THREE.CircleGeometry(r1, 20)).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      m.position.y = 0.045; m.renderOrder = 3;
      return m;
    };
    this.spot = new THREE.Group();
    this.spot.add(flat(0.62, 1.02, 0x05080f, 0.45), flat(0.7, 0.92, 0xffffff, 0.95), flat(0, 0.16, 0xffffff, 0.95)); // the dark rim keeps it readable over the white field paint
    this.man = flat(0.62, 0.76, 0xffffff, 0.55);
    this.group.add(this.spot, this.man);
    scene.add(this.group);
    // Phones: the flight as a string of dots, and gold rings under the receivers.
    const dot = new THREE.SphereGeometry(0.14, 8, 6), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.dots = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(dot, white); this.group.add(m); return m; });
    this.rings = Array.from({ length: 6 }, () => { const m = flat(0.72, 0.95, 0xffc93c, 0.85); m.visible = false; scene.add(m); return m; });
  }
  /** t = { x, z, rec, far } (sim/human.js mouseTarget; far = yards from the camera's man, so a deep ring stays easy to see), or null. */
  eligible(men) {
    this.rings.forEach((r, i) => { r.visible = !!men[i]; if (men[i]) r.position.set(men[i].x, 0.045, men[i].z); });
  }
  set(t) {
    this.group.visible = !!t;
    if (!t) return;
    this.spot.position.set(t.x, 0, t.z);
    this.spot.scale.setScalar(1 + Math.min(1, t.far / 40) * 1.3);
    this.man.visible = !!t.rec;
    if (t.rec) this.man.position.set(t.rec.x, 0.045, t.rec.z);
    const apex = 10.7 * (t.hang || 0) ** 2 / 8; // yd/s^2: the rise of a ball that hangs that long
    this.dots.forEach((m, i) => {
      const s = (i + 1) / (this.dots.length + 1);
      m.visible = !!t.from && s > (t.flown ?? -1) + 0.04; // in the air: only the way still to go, or the string hides the ball
      if (!m.visible) return;
      m.position.set(t.from.x + (t.x - t.from.x) * s, 2 * (1 - s) + 0.3 * s + 4 * apex * s * (1 - s) + lobLift(t.kind, t.far, s), t.from.z + (t.z - t.from.z) * s);
      m.scale.setScalar(t.flown === undefined ? 1 + s * Math.min(1, t.far / 40) : 0.45); // in flight: smaller than the ball
    });
  }
}

const CHAIN_Z = -(HALF_WIDTH + 2.2);

/** The chain crew's gear: two orange poles joined by a chain, and the down marker with its flip card. */
function makeChains(scene) {
  const group = new THREE.Group();
  const orange = new THREE.MeshLambertMaterial({ color: 0xff7a1a });
  const black = new THREE.MeshLambertMaterial({ color: 0x111111 });
  const pole = () => {
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), black); stick.position.y = 1.3;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.5), orange); top.position.y = 2.75;
    g.add(stick, top); g.position.z = CHAIN_Z;
    group.add(g);
    return g;
  };
  const back = pole(), front = pole();
  const chain = new THREE.Mesh(new THREE.BoxGeometry(1, 0.03, 0.03), black);
  chain.position.set(0, 0.35, CHAIN_Z); group.add(chain);
  // Down marker: a pole with a box carrying the number on both faces.
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const paint = (d) => {
    const g = canvas.getContext('2d');
    g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#111'; g.font = '800 52px "Saira Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(d), 32, 35);
    tex.needsUpdate = true;
  };
  const box = new THREE.Group();
  const bstick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), black); bstick.position.y = 1.3;
  // The big faces point along the field (toward both end zones), where the broadcast camera sits.
  const num = new THREE.MeshLambertMaterial({ map: tex });
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.5), [num, num, orange, orange, orange, orange]);
  card.position.y = 2.75;
  box.add(bstick, card); box.position.z = CHAIN_Z - 1.2;
  group.add(box);
  group.visible = false;
  scene.add(group);
  return { group, back, front, chain, box, paint, down: 0, lx: 0, fx: 10 };
}
