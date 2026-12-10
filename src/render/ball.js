// The football (render only): a pointed prolate shape (lathe), pebbled brown leather, four panel seams and white laces
// with their cross stitches on the top panel. Long axis = local x (as before: the old ellipsoid was scaled 0.17 x 0.105 x 0.105).
import * as THREE from 'three';

const HALF = 0.17, R = 0.105; // half length, radius (yards): a little larger than real so it reads on a broadcast view

/** Radius along the ball at u in -1..1 (0 = the middle): blunt-pointed ends like a real ball. */
const prof = (u) => R * Math.pow(Math.max(0, 1 - u * u), 0.62);

function leatherCanvas() {
  const W = 512, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#6a3318'; g.fillRect(0, 0, W, H);
  // Pebble grain: many tiny darker / lighter dots (fixed pattern: a small LCG, not Math.random, so it's the same each load).
  let s = 12345; const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * W, y = rnd() * H, l = rnd();
    g.fillStyle = l < 0.5 ? `rgba(40,16,6,${0.25 + l * 0.3})` : `rgba(150,82,44,${0.12 + (l - 0.5) * 0.3})`;
    g.fillRect(x, y, 1.6, 1.6);
  }
  // Wear toward the tips is darker; the middle slightly lighter where hands rub.
  const gr = g.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0, 'rgba(20,8,2,0.35)'); gr.addColorStop(0.2, 'rgba(20,8,2,0)'); gr.addColorStop(0.5, 'rgba(255,200,150,0.06)');
  gr.addColorStop(0.8, 'rgba(20,8,2,0)'); gr.addColorStop(1, 'rgba(20,8,2,0.35)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // v = angle around the long axis (0..1), u = along it. Four panels: seams at v = 0.125, 0.375, 0.625, 0.875 (laces on top at 0.25 + 0.125).
  g.strokeStyle = 'rgba(25,10,3,0.9)'; g.lineWidth = 2.2;
  for (let k = 0; k < 4; k++) { const y = (0.125 + k * 0.25) * H; g.beginPath(); g.moveTo(W * 0.03, y); g.lineTo(W * 0.97, y); g.stroke(); }
  // Laces: on the seam that ends up on top (uv v = 0.375; the canvas is flipped, so 0.625 down from its top).
  const ly = 0.625 * H, x0 = W * 0.33, x1 = W * 0.67;
  g.fillStyle = '#f4f1ea';
  g.fillRect(x0, ly - 2.5, x1 - x0, 5); // the long lace
  for (let i = 0; i < 8; i++) { const x = x0 + 6 + (i * (x1 - x0 - 12)) / 7; g.fillRect(x - 2.5, ly - 13, 5, 26); }
  g.fillStyle = 'rgba(0,0,0,0.25)'; // shadow under the cross laces
  for (let i = 0; i < 8; i++) { const x = x0 + 6 + (i * (x1 - x0 - 12)) / 7; g.fillRect(x + 2.5, ly - 13, 1.5, 26); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The ball mesh (geometry along x, laces up +y). */
export function makeBall() {
  const N = 24, M = 20, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = -1 + (2 * i) / N, r = prof(u);
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * Math.PI * 2;
      // v = 0.375 (the lace seam) points up +y.
      const ang = a - 0.25 * Math.PI;
      pos.push(u * HALF, Math.sin(ang) * r, Math.cos(ang) * r);
      uv.push(i / N, j / M);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1); // wound outward
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // The tips are single points (zero-area triangles): give them the axis as the normal (a zero normal is a NaN pixel).
  const nr = geo.attributes.normal;
  for (let j = 0; j <= M; j++) { nr.setXYZ(j, -1, 0, 0); nr.setXYZ(N * (M + 1) + j, 1, 0, 0); }
  const tex = typeof document !== 'undefined' ? leatherCanvas() : null;
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.58, metalness: 0 });
  return new THREE.Mesh(geo, mat);
}

/** A plastic kickoff tee (render only): a wide flat base, a short neck and a cup with two side wings the ball stands in. */
export function makeTee() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xf26a1b, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 });
  const prof = [[0, 0], [0.1, 0], [0.105, 0.008], [0.09, 0.018], [0.035, 0.03], [0.028, 0.06], [0.045, 0.085], [0.05, 0.095], [0.04, 0.095], [0, 0.07]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), mat);
  body.castShadow = true; g.add(body);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.007, 6, 24), dark);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.006; g.add(ring);
  for (const s of [-1, 1]) { // wings that cradle the ball's sides
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.05), mat);
    w.position.set(s * 0.05, 0.115, 0); w.rotation.z = -s * 0.25; w.castShadow = true; g.add(w);
  }
  g.visible = false;
  return g;
}
