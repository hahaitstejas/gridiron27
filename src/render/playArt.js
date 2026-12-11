import * as THREE from 'three';

/**
 * Play art painted on the turf (game/playArt.js shapes): raised ribbons with ridged arrowheads and raised zone
 * rings, all in one mesh with RGBA vertex colors (one draw call). Rebuilt a few times a second while shown,
 * so receivers in motion drag their routes along.
 */
export class PlayArtOverlay {
  constructor(scene) {
    this.geo = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.mesh.position.y = 0.03;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.t = 0;
    this.fade = 0;
    this.grow = 1; // 0..1: the art grows out of the players for ~0.3 s when it turns on (plan C8)
  }

  /** art = playArt() shapes or null to hide. Fades in/out. */
  update(art, dt) {
    if (art && this.fade < 0.01) this.grow = 0; // was hidden: start a fresh grow
    this.fade = Math.max(0, Math.min(1, this.fade + (art ? dt : -dt) * 6));
    this.mesh.visible = this.fade > 0.01;
    this.mesh.material.opacity = this.fade;
    if (!art) return;
    const growing = this.grow < 1;
    if (growing) this.grow = Math.min(1, this.grow + dt * 3.5);
    this.t -= dt;
    // while growing, rebuild every frame so the lines visibly extend (the 0.12 s throttle would make it steppy)
    if (!growing && this.t > 0 && this.built) return;
    this.t = 0.12;
    this.build(art);
  }

  build(art) {
    // The 3D look (Dec 2026, the owner's reference): every ribbon is a little raised tube (dark rim, bright crest, a soft shadow
    // beside it), arrowheads are ridged, zones are raised double rings with a faint fill, and the line from a zone defender to his
    // zone is a solid bar that brightens toward the zone. Still one mesh with RGBA vertex colors.
    const pos = [], col = [];
    const g = this.grow ?? 1, e = g * g * (3 - 2 * g); // eased grow-in; 1 = fully drawn
    const c = new THREE.Color(), hi = new THREE.Color(), lo = new THREE.Color(), dark = new THREE.Color(0x05080c), white = new THREE.Color(1, 1, 1);
    const V = (x, y, z, k, a) => { pos.push(x, y, z); col.push(k.r, k.g, k.b, a); };
    const T = (a, b, d) => { for (const v of [a, b, d]) V(v[0], v[1], v[2], v[3], v[4]); };
    const tone = (color) => { c.set(color); hi.copy(c).lerp(white, 0.1); lo.copy(c).multiplyScalar(0.78); };
    // A raised strip from p to q (crest height h); a0 / a1 = alpha at each end.
    const tube = (p, q, w, h, a0 = 0.95, a1 = a0) => {
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, r = w * 0.5;
      // shadow (offset toward the camera side a touch) and dark outline
      const so = w * 0.35, sw = r * 1.9;
      const S = (t, s) => [t.x + nx * s + so, 0.002, t.z + nz * s + so * 0.6];
      T([...S(p, sw), dark, 0.3 * a0], [...S(q, sw), dark, 0.3 * a1], [...S(q, -sw), dark, 0.3 * a1]); T([...S(p, sw), dark, 0.3 * a0], [...S(q, -sw), dark, 0.3 * a1], [...S(p, -sw), dark, 0.3 * a0]);
      const O = (t, s) => [t.x + nx * s, 0.006, t.z + nz * s];
      const ow = r * 1.2;
      T([...O(p, ow), dark, 0.55 * a0], [...O(q, ow), dark, 0.55 * a1], [...O(q, -ow), dark, 0.55 * a1]); T([...O(p, ow), dark, 0.55 * a0], [...O(q, -ow), dark, 0.55 * a1], [...O(p, -ow), dark, 0.55 * a0]);
      // two bevels: edge (low, dark) -> crest (high, bright) -> edge
      for (const sg of [1, -1]) {
        const E = (t) => [t.x + nx * r * sg, 0.012, t.z + nz * r * sg], C = (t) => [t.x, h, t.z];
        T([...E(p), lo, a0], [...E(q), lo, a1], [...C(q), hi, a1]); T([...E(p), lo, a0], [...C(q), hi, a1], [...C(p), hi, a0]);
      }
    };
    // A round joint (bends, line starts): a low cone, bright at the top.
    const knob = (p, w, h, a) => {
      const N = 10, r = w * 0.5;
      for (let i = 0; i < N; i++) {
        const t0 = (i / N) * Math.PI * 2, t1 = ((i + 1) / N) * Math.PI * 2;
        T([p.x, h, p.z, hi, a], [p.x + Math.cos(t0) * r, 0.012, p.z + Math.sin(t0) * r, lo, a], [p.x + Math.cos(t1) * r, 0.012, p.z + Math.sin(t1) * r, lo, a]);
      }
    };
    for (const z of art.zones) {
      // Several thin strokes around the ellipse (the reference's spun-ring look): each brightens and fades around its loop with
      // its own phase, a soft glow band under them, almost no fill.
      tone(z.color);
      const zrx = z.rx * e, zrz = z.rz * e;
      if (zrx < 0.05) continue;
      const N = 72, S = (t, d) => [z.x + Math.cos(t) * (zrx + d), z.z + Math.sin(t) * (zrz + d)];
      const band = (d, wid, y, k, aF) => {
        for (let i = 0; i < N; i++) {
          const t0 = (i / N) * Math.PI * 2, t1 = ((i + 1) / N) * Math.PI * 2, a0 = aF(t0), a1 = aF(t1);
          const p0 = S(t0, d - wid), p1 = S(t0, d + wid), q0 = S(t1, d - wid), q1 = S(t1, d + wid);
          T([p0[0], y, p0[1], k, a0], [p1[0], y, p1[1], k, a0], [q1[0], y, q1[1], k, a1]);
          T([p0[0], y, p0[1], k, a0], [q1[0], y, q1[1], k, a1], [q0[0], y, q0[1], k, a1]);
        }
      };
      const ph = (z.x * 0.37 + z.z * 0.21) % 6.28;
      for (let i = 0; i < N; i++) { // faint fill
        const t0 = (i / N) * Math.PI * 2, t1 = ((i + 1) / N) * Math.PI * 2, p0 = S(t0, -0.4), p1 = S(t1, -0.4);
        T([z.x, 0.004, z.z, c, 0.05], [p0[0], 0.004, p0[1], c, 0.02], [p1[0], 0.004, p1[1], c, 0.02]);
      }
      band(-0.3, 0.55, 0.005, c, () => 0.1); // glow
      const strokes = [[0, 0.09, 0.95, 0], [-0.32, 0.06, 0.7, 1.9], [-0.6, 0.05, 0.5, 3.7], [0.28, 0.045, 0.45, 5.1]];
      for (const [d, wid, a, off] of strokes) {
        // comet: a bright head with a tail that fades in toward it, then a short soft cut and nothing (not a full loop)
        const sw = (t) => {
          const u = ((((t + ph + off) / (Math.PI * 2)) % 1) + 1) % 1;
          if (u < 0.68) return a * Math.pow(u / 0.68, 1.6);
          if (u < 0.72) return a * (1 - (u - 0.68) / 0.04);
          return 0;
        };
        band(d, wid * 1.9, 0.008, dark, (t) => sw(t) * 0.35);
        band(d, wid, 0.012, hi, sw);
      }
    }
    for (const L of art.lines) {
      tone(L.color);
      const w = (L.width || 0.25) * 1.15, h = 0.022;
      let total = 0, run = 0;
      for (let i = 1; i < L.pts.length; i++) total += Math.hypot(L.pts[i].x - L.pts[i - 1].x, L.pts[i].z - L.pts[i - 1].z);
      let pts = L.pts;
      if (e < 1) { // grow-in: keep only the first e * total of the polyline (alphaAt still uses the full total so colors hold)
        const want = e * total;
        if (want < 0.05) continue;
        const cut = [pts[0]];
        let acc = 0;
        for (let i = 1; i < pts.length; i++) {
          const sl = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
          if (acc + sl >= want) {
            const k = sl > 0 ? (want - acc) / sl : 0;
            cut.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k });
            break;
          }
          acc += sl;
          cut.push(pts[i]);
        }
        pts = cut;
      }
      if (pts.length < 2) continue;
      const showHead = L.head && (e >= 1 || e * total > 0.3);
      const last = pts[pts.length - 1], prev = pts[pts.length - 2];
      const hl = showHead ? Math.min(w * 3.2, Math.hypot(last.x - prev.x, last.z - prev.z) * 0.8) : 0;
      const alphaAt = (d) => (L.fade ? 0.3 + 0.68 * Math.min(1, d / Math.max(0.01, total)) : L.alpha ?? 0.95);
      if (!L.dashed) knob(pts[0], w * 1.1, h, alphaAt(0));
      for (let i = 1; i < pts.length; i++) {
        let p = pts[i - 1], q = pts[i];
        const seglen = Math.hypot(q.x - p.x, q.z - p.z);
        if (i === pts.length - 1 && hl) {
          const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
          q = { x: q.x - (dx / l) * hl, z: q.z - (dz / l) * hl };
        }
        if (L.dashed) {
          const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
          for (let s = 0; s < l; s += 1.4) {
            const e = Math.min(l, s + 0.8);
            tube({ x: p.x + (dx / l) * s, z: p.z + (dz / l) * s }, { x: p.x + (dx / l) * e, z: p.z + (dz / l) * e }, w, h, 0.9);
          }
        } else {
          tube(p, q, w, h, alphaAt(run), alphaAt(run + seglen));
          if (i < pts.length - 1) knob(q, w, h, alphaAt(run + seglen));
        }
        run += seglen;
      }
      if (showHead) {
        const dx = last.x - prev.x, dz = last.z - prev.z, l = Math.hypot(dx, dz) || 1;
        const ux = dx / l, uz = dz / l, hw = w * 1.6, a = alphaAt(run);
        const base = { x: last.x - ux * hl, z: last.z - uz * hl };
        const bl = [base.x - uz * hw, base.z + ux * hw], br = [base.x + uz * hw, base.z - ux * hw];
        const o = 1.3, tip = [last.x + ux * w * 0.4, last.z + uz * w * 0.4];
        T([tip[0], 0.006, tip[1], dark, 0.85 * a], [base.x - uz * hw * o - ux * w * 0.3, 0.006, base.z + ux * hw * o - uz * w * 0.3, dark, 0.85 * a], [base.x + uz * hw * o - ux * w * 0.3, 0.006, base.z - ux * hw * o - uz * w * 0.3, dark, 0.85 * a]);
        // ridged: the spine (tip -> base middle) is the crest
        T([last.x, h, last.z, hi, a], [bl[0], 0.012, bl[1], lo, a], [base.x, h * 1.4, base.z, hi, a]);
        T([last.x, h, last.z, hi, a], [base.x, h * 1.4, base.z, hi, a], [br[0], 0.012, br[1], lo, a]);
      }
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    this.geo.computeBoundingSphere();
    this.built = true;
  }
}
