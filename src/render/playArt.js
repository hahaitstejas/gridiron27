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
  }

  /** art = playArt() shapes or null to hide. Fades in/out. */
  update(art, dt) {
    this.fade = Math.max(0, Math.min(1, this.fade + (art ? dt : -dt) * 6));
    this.mesh.visible = this.fade > 0.01;
    this.mesh.material.opacity = this.fade;
    if (!art) return;
    this.t -= dt;
    if (this.t > 0 && this.built) return;
    this.t = 0.12;
    this.build(art);
  }

  build(art) {
    // The 3D look (Dec 2026, the owner's reference): every ribbon is a little raised tube (dark rim, bright crest, a soft shadow
    // beside it), arrowheads are ridged, zones are raised double rings with a faint fill, and the line from a zone defender to his
    // zone is a solid bar that brightens toward the zone. Still one mesh with RGBA vertex colors.
    const pos = [], col = [];
    const c = new THREE.Color(), hi = new THREE.Color(), lo = new THREE.Color(), dark = new THREE.Color(0x05080c), white = new THREE.Color(1, 1, 1);
    const V = (x, y, z, k, a) => { pos.push(x, y, z); col.push(k.r, k.g, k.b, a); };
    const T = (a, b, d) => { for (const v of [a, b, d]) V(v[0], v[1], v[2], v[3], v[4]); };
    const tone = (color) => { c.set(color); hi.copy(c).lerp(white, 0.22); lo.copy(c).multiplyScalar(0.5); };
    // A raised strip from p to q (crest height h); a0 / a1 = alpha at each end.
    const tube = (p, q, w, h, a0 = 0.95, a1 = a0) => {
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, r = w * 0.5;
      // shadow (offset toward the camera side a touch) and dark outline
      const so = w * 0.35, sw = r * 1.9;
      const S = (t, s) => [t.x + nx * s + so, 0.002, t.z + nz * s + so * 0.6];
      T([...S(p, sw), dark, 0.3 * a0], [...S(q, sw), dark, 0.3 * a1], [...S(q, -sw), dark, 0.3 * a1]); T([...S(p, sw), dark, 0.3 * a0], [...S(q, -sw), dark, 0.3 * a1], [...S(p, -sw), dark, 0.3 * a0]);
      const O = (t, s) => [t.x + nx * s, 0.006, t.z + nz * s];
      const ow = r * 1.32;
      T([...O(p, ow), dark, 0.85 * a0], [...O(q, ow), dark, 0.85 * a1], [...O(q, -ow), dark, 0.85 * a1]); T([...O(p, ow), dark, 0.85 * a0], [...O(q, -ow), dark, 0.85 * a1], [...O(p, -ow), dark, 0.85 * a0]);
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
      tone(z.color);
      const N = 48, ring = (rad, wid, h, a, fill) => {
        for (let i = 0; i < N; i++) {
          const t0 = (i / N) * Math.PI * 2, t1 = ((i + 1) / N) * Math.PI * 2;
          const P = (t, d, y, k, al) => [z.x + Math.cos(t) * (z.rx + d), y, z.z + Math.sin(t) * (z.rz + d), k, al];
          if (fill) { T([z.x, 0.004, z.z, c, fill], P(t0, -rad - wid, 0.004, c, fill * 0.4), P(t1, -rad - wid, 0.004, c, fill * 0.4)); continue; }
          // shadow, outline, then the beveled rim (inner edge -> crest -> outer edge)
          T(P(t0, rad - wid * 1.5, 0.003, dark, 0.32 * a), P(t0, rad + wid * 1.9, 0.003, dark, 0.32 * a), P(t1, rad + wid * 1.9, 0.003, dark, 0.32 * a));
          T(P(t0, rad - wid * 1.5, 0.003, dark, 0.32 * a), P(t1, rad + wid * 1.9, 0.003, dark, 0.32 * a), P(t1, rad - wid * 1.5, 0.003, dark, 0.32 * a));
          T(P(t0, rad - wid * 1.3, 0.006, dark, 0.8 * a), P(t0, rad + wid * 1.3, 0.006, dark, 0.8 * a), P(t1, rad + wid * 1.3, 0.006, dark, 0.8 * a));
          T(P(t0, rad - wid * 1.3, 0.006, dark, 0.8 * a), P(t1, rad + wid * 1.3, 0.006, dark, 0.8 * a), P(t1, rad - wid * 1.3, 0.006, dark, 0.8 * a));
          for (const sg of [-1, 1]) {
            T(P(t0, rad + sg * wid, 0.012, lo, a), P(t1, rad + sg * wid, 0.012, lo, a), P(t1, rad, h, hi, a));
            T(P(t0, rad + sg * wid, 0.012, lo, a), P(t1, rad, h, hi, a), P(t0, rad, h, hi, a));
          }
        }
      };
      ring(0, 0, 0, 0, 0.09); // faint fill
      ring(0, 0.2, 0.14, 0.95); // outer rim
      ring(-0.75, 0.09, 0.07, 0.6); // thin inner ring
    }
    for (const L of art.lines) {
      tone(L.color);
      const w = (L.width || 0.25) * 1.15, h = 0.05 + w * 0.12;
      const pts = L.pts;
      const last = pts[pts.length - 1], prev = pts[pts.length - 2];
      const hl = L.head ? Math.min(w * 3.2, Math.hypot(last.x - prev.x, last.z - prev.z) * 0.8) : 0;
      let total = 0, run = 0;
      for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      const alphaAt = (d) => (L.fade ? 0.3 + 0.68 * Math.min(1, d / Math.max(0.01, total)) : 0.95);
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
      if (L.head) {
        const dx = last.x - prev.x, dz = last.z - prev.z, l = Math.hypot(dx, dz) || 1;
        const ux = dx / l, uz = dz / l, hw = w * 1.6, a = alphaAt(total);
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
