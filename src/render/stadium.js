import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF_WIDTH } from '../core/constants.js';
import { makeFieldCanvas, FX, FZ } from './fieldTexture.js';
import { ensureFonts } from './fonts.js';
import { fontOf } from '../data/design.js';
import { drawLogo } from './logo.js';
import { buildSideline } from './sideline.js';

const WALL_Z = 36; // stands start this far from the center line (sidelines)
const WALL_X = 72; // and this far behind each end line
const ROWS = 34;
const ROW_DEPTH = 0.95;
const ROW_RISE = 0.55;
const WALL_H = 2.6;
const RIBBON_ROW = 13; // the LED ribbon board runs along the front of this row
// Two decks: the rows above the ribbon row sit DECK_LIFT higher and DECK_SET further back; a fascia (with the ribbon board on it)
// closes the gap and the ribbon row becomes a concourse walkway, so the bowl reads as a lower and an upper deck.
const DECK_LIFT = 6 * 0.55, DECK_SET = 3;
const rowY = (r) => WALL_H + r * ROW_RISE + (r > RIBBON_ROW ? DECK_LIFT : 0);
const rowOff = (r) => r * ROW_DEPTH + (r > RIBBON_ROW ? DECK_SET : 0);
const AISLE = 12, AISLE_W = 1.5; // stair aisles: spacing and width (yds, along the row)
const TUNNEL_ROWS = 6, TUNNEL_W = 3.2; // tunnel mouths: rows up from the wall, width; every other gap between aisles

/** Builds the static stadium. Returns { group, update(dt, excitement), setTeams(home, away) }. */
/** 256 px tile of grass blades for the field's detail layer (grey: multiplies the painted turf). */
export function grassDetailCanvas() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * 256, y = rnd() * 256, l = 2 + rnd() * 5, a = rnd() * Math.PI * 2;
    const v = Math.floor(70 + rnd() * 120);
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 0.6 + rnd() * 0.8;
    // Blades that cross an edge are drawn again on the other side, so the tile repeats seamlessly.
    for (const ox of x > 248 ? [0, -256] : [0]) for (const oy of y > 248 ? [0, -256] : [0]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
    }
  }
  return c;
}

/** A tangent-space normal map from a grey height canvas (Sobel), tiling like its source. */
function normalFromHeight(src, strength = 2) {
  const N = src.width, g = src.getContext('2d'), h = g.getImageData(0, 0, N, N).data;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const og = c.getContext('2d'), out = og.createImageData(N, N);
  const H = (x, y) => h[(((y + N) % N) * N + ((x + N) % N)) * 4] / 255;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    out.data[i] = (-dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
  }
  og.putImageData(out, 0, 0);
  return c;
}

/** The colour grade: tint, saturation, contrast, split tone, vignette. The post chain runs it over the whole picture; Low on the turf only. */
export const GRADE_GLSL = `vec3 grade(vec3 c, vec2 uv, float sat, float con, float vig, vec3 tint){
  c *= tint; // S8: per broadcast package
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, sat);
  // Contrast and the S-curve leave the darks alone (they clipped navy jerseys and the stands to black); lit grass and up get all of it.
  float dk = smoothstep(0.02, 0.24, l);
  c = mix(c, (c - 0.5) * con + 0.5, dk);
  // Filmic split tone: shadows lean cool teal, highlights warm, a soft S-curve so the picture has depth instead of one flat exposure.
  float lm = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c += vec3(-0.012, 0.004, 0.02) * (1.0 - smoothstep(0.0, 0.45, lm));
  c += vec3(0.02, 0.008, -0.016) * smoothstep(0.55, 1.0, lm);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.28 * dk);
  return c * (1.0 - vig * smoothstep(0.35, 0.85, length((uv - 0.5) * vec2(1.25, 1.0))));
}`;

export function buildStadium(renderer, home, away) {
  const group = new THREE.Group();

  // Sky dome: a three-stop gradient (colors set by time of day / weather, see GameRenderer.setConditions).
  const skyUniforms = {
    uTop: { value: new THREE.Color(0.015, 0.03, 0.08) },
    uMid: { value: new THREE.Color(0.06, 0.09, 0.2) },
    uHor: { value: new THREE.Color(0.22, 0.2, 0.3) },
    // Clouds (F9): coverage 0..1, light / shadow colors, drift velocity (wind), clock.
    uCover: { value: 0 }, uCloudLit: { value: new THREE.Color(1, 1, 1) }, uCloudDark: { value: new THREE.Color(0.6, 0.65, 0.75) },
    uDrift: { value: new THREE.Vector2(0.004, 0.0015) }, uTime: { value: 0 }, uFlat: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uCloudLit; uniform vec3 uCloudDark;
      uniform float uCover, uTime, uFlat; uniform vec2 uDrift; varying vec3 vP;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
      void main(){
        vec3 dir = normalize(vP + vec3(0.0, 1e-4, 0.0));
        float h = dir.y;
        vec3 top = uTop, mid = uMid, hor = uHor;
        vec3 c = h > 0.08 ? mix(mid, top, smoothstep(0.08, 0.6, h)) : mix(hor, mid, smoothstep(-0.05, 0.08, h));
        if (uCover > 0.001 && h > 0.0) {
          // Project onto a flat cloud layer (stretches toward the horizon), drift with the wind.
          vec2 q = dir.xz / (h + 0.18) * 0.9 + uDrift * uTime;
          float n = fbm(q * 1.3);
          float body = mix(n, 0.62, uFlat); // overcast = flat grey, little structure
          float t = 1.0 - uCover;
          float m = smoothstep(t * 0.75, t * 0.75 + 0.28, body);
          m *= smoothstep(0.0, 0.12, h); // fade into the haze at the horizon
          float shade = clamp(fbm(q * 1.3 + vec2(0.07, 0.11)) - n + 0.5, 0.0, 1.0); // sun side lighter
          vec3 cc = mix(uCloudDark, uCloudLit, mix(shade, 0.5, uFlat));
          c = mix(c, cc, clamp(m, 0.0, 1.0) * mix(0.85, 1.0, uFlat));
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
    }),
  );
  group.add(sky);

  // Ground outside the field.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 700), new THREE.MeshLambertMaterial({ color: 0x1d3d1a }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  // Drawn first and without depth: 2 cm under the turf, it won the depth test in some frames and the whole painted field vanished (flicker by the end zones).
  ground.material.depthWrite = false; ground.renderOrder = -1; sky.renderOrder = -2;
  group.add(ground);

  // O1: a city skyline ringing the bowl beyond the rim: dark towers with lit windows and red beacons on one 2048 x 256 canvas wrapped on an
  // open cylinder (1 draw call, ~100 tris). By day it is a faint blue-grey haze (opacity 0.3), under the lights it is fully there (applyDim).
  const skylineMat = (() => {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 256;
    const g = c.getContext('2d');
    let sd = 99; const r = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let x = 0; x < 2048;) {
      const w = Math.min(2048 - x, 12 + Math.floor(r() * 26)), h = (r() < 0.35 ? 150 : 50) + r() * (r() < 0.35 ? 95 : 70);
      g.fillStyle = `rgb(${12 + Math.floor(r() * 10)},${16 + Math.floor(r() * 10)},${26 + Math.floor(r() * 14)})`;
      g.fillRect(x, 256 - h, w, h);
      for (let wy = 256 - h + 8; wy < 250; wy += 9) for (let wx = x + 4; wx < x + w - 4; wx += 7) if (r() < 0.38) { g.fillStyle = r() < 0.8 ? '#ffd98a' : '#bcd6ff'; g.fillRect(wx, wy, 3, 4); }
      if (h > 170) { g.fillStyle = '#ff3030'; g.fillRect(x + w / 2 - 2, 256 - h - 6, 4, 4); }
      x += w + (r() < 0.3 ? 6 : 0);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = 3; t.anisotropy = 4; // x3: towers 5-17 yds wide, not slabs
    return new THREE.MeshBasicMaterial({ map: t, color: 0xb0b0b0, transparent: true, opacity: 0.3, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
  })();
  const skyline = new THREE.Mesh(new THREE.CylinderGeometry(420, 420, 90, 64, 1, true), skylineMat);
  skyline.position.y = 38; // tops ~83 yds up at 420 out: a low band just over the rim, not a wall
  group.add(skyline);
  // AG9: plowed snowbanks against the walls in snow games (lumpy white mounds; one merged mesh, shown by setCold).
  const snowbanks = (() => {
    const gs = []; let k = 7;
    const r = () => (k = (k * 16807) % 2147483647) / 2147483647;
    const lump = (x, z, rx, rz) => { const s = 0.9 + r() * 0.8; gs.push(new THREE.IcosahedronGeometry(1, 1).scale(rx * s, 0.38 * s, rz * s).translate(x, 0, z)); };
    for (let x = -66; x <= 66; x += 1.3) if (Math.abs(x) > 25) for (const sg of [-1, 1]) lump(x + r(), sg * (WALL_Z - 0.9), 1.6, 1); // none behind the benches: the men sat thigh-deep in it
    for (let z = -32; z <= 32; z += 1.3) if (Math.abs(z) > 5) for (const sg of [-1, 1]) lump(sg * (WALL_X - 0.9), z + r(), 1, 1.6);
    const m = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshStandardMaterial({ color: 0xcfd6de, roughness: 1 }));
    m.receiveShadow = true; m.visible = false; group.add(m); return m;
  })();
  // AG3: an airship circling high over day games (plain grey and white, a dark band, no marks). One merged mesh, hidden at night / in domes.
  const airship = (() => {
    const env = new THREE.SphereGeometry(1, 24, 12).scale(15, 4, 4); env.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(env.attributes.position.count * 3).map((_, i) => { const y = env.attributes.position.getY((i / 3) | 0); return Math.abs(y + 0.3) < 0.9 ? 0.18 : 0.86; }), 3));
    const fin = (y, z, w, h) => { const g = new THREE.BoxGeometry(4, h, w).translate(-13, y, z); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.7), 3)); return g; };
    const gon = new THREE.BoxGeometry(4.5, 1.4, 1.6).translate(1, -4.4, 0); gon.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(gon.attributes.position.count * 3).fill(0.3), 3));
    const m = new THREE.Mesh(mergeGeometries([env, fin(0, 0, 0.3, 7), fin(0, 0, 7, 0.3), gon]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    group.add(m); return m;
  })();

  // The horseshoe's open end (-x): a concrete plaza, a row of lit lamp posts and a low skyline wall behind it (the skyline cylinder
  // is 420 out, so the gap showed bare ground). One merged mesh + one glow mesh + a plane sharing skylineMat; hidden for closed bowls.
  const openEnd = new THREE.Group();
  {
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(80, 120).rotateX(-Math.PI / 2).translate(-108, 0.02, 0), new THREE.MeshLambertMaterial({ color: 0x3a3d42 }));
    const posts = [], heads = [];
    for (const px of [-82, -104, -126]) for (let k = -4; k <= 4; k++) {
      posts.push(new THREE.CylinderGeometry(0.18, 0.28, 11, 5).translate(px, 5.5, k * 11));
      heads.push(new THREE.BoxGeometry(0.45, 0.25, 0.9).translate(px, 11.25, k * 11)); // small lamp heads: long bars read as white dashes from the far end
    }
    const lowWall = new THREE.BoxGeometry(2, 3.2, 120).translate(-146, 1.6, 0);
    const post = new THREE.Mesh(mergeGeometries([...posts, lowWall]), new THREE.MeshLambertMaterial({ color: 0x5a5e66 })); // concrete grey: darker read as a black bar across the end
    const glowH = new THREE.Mesh(mergeGeometries(heads), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.55, 1.2), fog: false })); // HDR: a soft bloom
    const backMat = skylineMat.clone(); backMat.map = skylineMat.map.clone(); backMat.map.repeat.set(1.6, 1); backMat.map.needsUpdate = true; // unstretched: 420 x 40 yds
    const back = new THREE.Mesh(new THREE.PlaneGeometry(420, 40).rotateY(-Math.PI / 2).translate(-380, 17, 0), backMat); // far off (it was 100 yds out and filled the end): back face toward the field
    openEnd.userData.backMat = backMat;
    openEnd.add(plaza, post, glowH, back);
    openEnd.visible = false; group.add(openEnd);
  }

  // O11: a dome's ceiling. An ellipsoid cap over the bowl (steel panels, truss ribs, four rings of warm lamps), only shown for roof 'dome'.
  const dome = (() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#323a48'); gr.addColorStop(1, '#171b24');
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 4;
    for (let x = 0; x < 1024; x += 1024 / 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke(); }
    g.strokeStyle = 'rgba(120,135,160,0.25)'; g.lineWidth = 2;
    for (let x = 0; x < 1024; x += 1024 / 32) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 16, 512); g.stroke(); }
    for (const [y, th] of [[70, 9], [170, 11], [280, 13], [390, 15]]) {
      g.fillStyle = 'rgba(255,244,214,0.35)'; g.fillRect(0, y - th, 1024, th * 2); // glow
      g.fillStyle = '#fff3d0'; g.fillRect(0, y - th / 3, 1024, th * 0.66);
      g.fillStyle = '#ffffff'; for (let x = 0; x < 1024; x += 16) g.fillRect(x, y - th * 0.75, 6, th * 1.5); // the lamps
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, toneMapped: false, color: 0xcfcfcf }));
    m.scale.set(125, 80, 90); m.position.y = 20; m.visible = false;
    return m;
  })();
  group.add(dome);

  // The field. A tiled blade-detail texture adds grain up close, and the mowing stripes catch the light
  // depending on which way you look along the field (cut grass leans one way per stripe).
  const detailCanvas = grassDetailCanvas();
  // Blade relief as a normal map (from the same tile), so the grass picks up the stadium lights and player shadows.
  const nrm = new THREE.CanvasTexture(normalFromHeight(detailCanvas, 2.2));
  nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping;
  nrm.repeat.set(FX * 2 * 0.45, FZ * 2 * 0.45);
  nrm.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const fieldMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0, normalMap: nrm, normalScale: new THREE.Vector2(0.7, 0.7) });
  const detail = new THREE.CanvasTexture(detailCanvas);
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.anisotropy = renderer.capabilities.getMaxAnisotropy();
  // Floodlight pools (0 = flat daylight .. 1 = night): the field is brighter where the tower banks aim and falls off toward
  // the corners and end lines, so the turf has light and depth instead of one flat green.
  const uPool = { value: 0.5 };
  // O16: soft cloud shadows drifting over the field by day (x = strength 0..1, y = clock). Set by setConditions / update.
  const uCloudSh = { value: new THREE.Vector2(0, 0) };
  const uShade = { value: 0 }; // AQ6: the upper deck's late-day shadow across the near sideline (day / dusk, open air)
  // Turf wear (F1): a field-sized, low-res canvas. R = trampled / scuffed amount, G = divots. Strokes add up ('lighter'), so a
  // path walked over and over gets darker, browner and flatter; the field shader samples it by world x / z.
  const TW_PX = 4, twC = document.createElement('canvas');
  twC.width = Math.round(FX * 2 * TW_PX); twC.height = Math.round(FZ * 2 * TW_PX);
  const twG = twC.getContext('2d');
  const twTex = new THREE.CanvasTexture(twC);
  twTex.colorSpace = THREE.NoColorSpace;
  const uWear = { value: twTex }, uWearK = { value: new THREE.Vector4(1, 0, 0, 0) }; // x strength (1 grass, ~0.3 artificial), y artificial, z wet / mud
  const clearTurfWear = () => { twG.globalCompositeOperation = 'source-over'; twG.fillStyle = '#000'; twG.fillRect(0, 0, twC.width, twC.height); twTex.needsUpdate = true; };
  clearTurfWear();
  let twDirty = false, twT = 0;
  // O14: puddles in rain. A low-res value-noise mask (4 px a yard, R = height of the water table; puddle where it passes PUD_LO..PUD_HI),
  // biased toward the middle of the field (trampled, between the hashes) and the sidelines (the crown of the field drains there).
  // The same array answers puddleAt(x, z) for the footstep splashes, so what splashes is what shows.
  const PD_PX = 4, PD_W = Math.round(FX * 2 * PD_PX), PD_H = Math.round(FZ * 2 * PD_PX), PUD_LO = 0.52, PUD_HI = 0.82; // wide and soft: hard-edged blobs looked painted on
  const pdData = new Uint8Array(PD_W * PD_H * 4), pdVal = new Float32Array(PD_W * PD_H);
  const pdTex = new THREE.DataTexture(pdData, PD_W, PD_H, THREE.RGBAFormat);
  pdTex.magFilter = pdTex.minFilter = THREE.LinearFilter; pdTex.colorSpace = THREE.NoColorSpace; pdTex.flipY = false; pdTex.needsUpdate = true;
  const uPud = { value: 0 }, uPudSky = { value: new THREE.Color(0.55, 0.62, 0.7) };
  let pdBuilt = false;
  const buildPuddles = () => {
    pdBuilt = true;
    const hs = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
    const vn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      return (hs(ix, iy) * (1 - u) + hs(ix + 1, iy) * u) * (1 - v) + (hs(ix, iy + 1) * (1 - u) + hs(ix + 1, iy + 1) * u) * v; };
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let j = 0; j < PD_H; j++) for (let i = 0; i < PD_W; i++) {
      const x = (i + 0.5) / PD_PX - FX, z = (j + 0.5) / PD_PX - FZ, az = Math.abs(z);
      let v = vn(x / 11 + 3.1, z / 11 + 7.7) * 0.6 + vn(x / 4.2 + 11.3, z / 4.2 + 2.9) * 0.28 + vn(x / 1.6 + 5.1, z / 1.6 + 9.3) * 0.12;
      v += 0.09 * (1 - sm(0, 5, az)) + 0.13 * sm(15, 24, az); // between the hashes, near the sidelines
      v = Math.min(1, Math.max(0, v));
      pdVal[j * PD_W + i] = v; pdData[(j * PD_W + i) * 4] = Math.round(v * 255); pdData[(j * PD_W + i) * 4 + 3] = 255;
    }
    pdTex.needsUpdate = true;
  };
  fieldMat.defines.RAW_DARKS = ''; // the turf keeps its own green (renderer.js opaque_fragment)
  const turfGrade = { uGradeOn: { value: 0 }, uGradeCon: { value: 1.1 }, uGradeTint: { value: new THREE.Vector3(1, 1, 1) }, uGradeRes: { value: new THREE.Vector2(1, 1) } };
  fieldMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, turfGrade);
    sh.fragmentShader = `uniform float uGradeOn, uGradeCon; uniform vec3 uGradeTint; uniform vec2 uGradeRes;\n${GRADE_GLSL}\n` + sh.fragmentShader.replace('#include <fog_fragment>', `#include <fog_fragment>
      if (uGradeOn > 0.5) gl_FragColor.rgb = clamp(grade(gl_FragColor.rgb, gl_FragCoord.xy / uGradeRes, 1.1, uGradeCon, 0.16, uGradeTint), 0.0, 1.0);`);
    sh.uniforms.tDetail = { value: detail };
    sh.uniforms.uPool = uPool; sh.uniforms.uCloudSh = uCloudSh; sh.uniforms.uShade = uShade;
    sh.uniforms.tWear = uWear; sh.uniforms.uWearK = uWearK; sh.uniforms.tPud = { value: pdTex }; sh.uniforms.uPud = uPud; sh.uniforms.uPudSky = uPudSky;
    sh.uniforms.uWearHalf = { value: new THREE.Vector2(FX, FZ) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;\nuniform sampler2D tDetail;\nuniform float uPool;\nuniform sampler2D tWear;\nuniform vec4 uWearK;\nuniform sampler2D tPud; uniform float uPud; uniform vec3 uPudSky;\nuniform vec2 uWearHalf;\nuniform vec2 uCloudSh;\nuniform float uShade;\nfloat cH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat cN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cH(i), cH(i + vec2(1.0, 0.0)), f.x), mix(cH(i + vec2(0.0, 1.0)), cH(i + vec2(1.0, 1.0)), f.x), f.y); }')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dGrain = texture2D(tDetail, vGW.xz * 0.45).r * 0.6 + texture2D(tDetail, vGW.xz * 0.11 + 0.37).r * 0.4;
        float onGrass = step(abs(vGW.z), 26.6) * step(abs(vGW.x), 49.9);
        // Mowing sheen: 5-yard bands, brighter when you look along the cut, darker against it.
        float band = mod(floor((vGW.x + 50.0) / 5.0), 2.0) * 2.0 - 1.0;
        float look = clamp((cameraPosition.x - vGW.x) / 25.0, -1.0, 1.0);
        // Turf wear: trampled grass loses its sheen, goes darker and browner; divots are dark brown chunks (grass only).
        vec2 wUv = vec2((vGW.x + uWearHalf.x) / (2.0 * uWearHalf.x), 1.0 - (vGW.z + uWearHalf.y) / (2.0 * uWearHalf.y));
        vec2 wS = texture2D(tWear, wUv).rg;
        float wNoise = texture2D(tDetail, vGW.xz * 0.9).r;
        float wearK = clamp(wS.r * uWearK.x * (0.75 + 0.5 * wNoise), 0.0, 1.0) * onGrass * (1.0 - 0.45 * smoothstep(14.0, 25.0, abs(vGW.z)));
        float divK = smoothstep(0.35, 0.7, wS.g * (0.55 + 0.9 * texture2D(tDetail, vGW.xz * 2.3 + 0.2).r)) * onGrass * (1.0 - uWearK.y);
        float sheen = mix(1.0 + band * look * 0.24 * onGrass, 1.0, wearK);
        // Light pools from the eight tower banks (sidelines at x = +-12, +-36), aimed a little inside the near hash.
        float pool = 0.0;
        for (int i = 0; i < 8; i++) {
          float px = (i < 4 ? 1.0 : -1.0) * (mod(float(i), 2.0) < 1.0 ? 12.0 : 36.0);
          float pz = (mod(float(i / 2), 2.0) < 1.0 ? 1.0 : -1.0) * 9.0;
          vec2 d = (vGW.xz - vec2(px, pz)) / vec2(22.0, 17.0);
          pool += exp(-dot(d, d));
        }
        float edge = smoothstep(66.0, 46.0, abs(vGW.x)) * smoothstep(36.0, 22.0, abs(vGW.z));
        float light = mix(1.0, clamp(0.7 + pool * 0.22, 0.7, 1.0) * mix(0.8, 1.0, edge), uPool);
        // Cloud shadows: two octaves of value noise in world space, drifting ~0.6 yd/s, soft-edged blotches ~40 yd across.
        vec2 cp = vGW.xz * 0.04 + vec2(uCloudSh.y * 0.022, uCloudSh.y * 0.009);
        float cn = cN(cp) * 0.62 + cN(cp * 2.4 + 7.3) * 0.38;
        light *= 1.0 - uCloudSh.x * smoothstep(0.42, 0.62, (cn - 0.5) * 1.7 + 0.5) * 0.4;
        // AQ6 / UB10: the far stands' shadow across the turf (day / dusk): a firm edge with the aisles' notches, plus the two
        // inner light towers' long streaks reaching across the field along the sun.
        float shEdge = 9.0 - vGW.x * 0.12 + 0.45 * step(0.55, fract(vGW.x * 0.11));
        float shBand = smoothstep(shEdge - 0.7, shEdge + 0.7, vGW.z);
        float shTw = 0.0;
        for (int k = 0; k < 2; k++) { float px = vGW.x - (k == 0 ? -33.4 : 33.4) + (67.0 - vGW.z) * 0.3; shTw = max(shTw, 1.0 - smoothstep(0.6, 1.2, abs(px))); }
        light *= 1.0 - min(0.5, uShade * 0.55 * max(shBand, shTw * 0.85)); // strong: tone mapping squashes a mild one to nothing
        float grainK = mix(0.35, 1.0, step(0.32, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.8)); // less on paint
        // Patchy color over a few yards (real grass is never one flat green): darker clumps, lighter dry spots.
        float macro = texture2D(tDetail, vGW.xz * 0.018 + 0.11).r * 0.6 + texture2D(tDetail, vGW.xz * 0.043 + 0.53).r * 0.4;
        float paint = (1.0 - grainK) / 0.65; // painted lines and end zones
        float gPatch = mix(1.0, 0.86 + macro * 0.3, max(grainK * onGrass, paint) * (1.0 - 0.8 * uWearK.y)); // artificial turf is even
        // Paint gets stronger blades, or its flat color swallows them.
        diffuseColor.rgb *= sheen * light * gPatch * mix(0.76 + dGrain * 0.44, 0.35 + dGrain * 1.3, paint);
        // Broadcast turf is a deeper, warmer, sun-yellowed olive green than the paint chart: pull the grass (not the paint) down a touch.
        float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(gl), diffuseColor.rgb, 0.78) * vec3(1.02, 0.92, 0.72), grainK * onGrass);
        // O12 artificial turf up close: tufted rows, black rubber infill speckle, a brighter plastic green (no olive pull); fades past ~16 yds.
        float artK = uWearK.y * grainK * onGrass * (1.0 - smoothstep(5.0, 16.0, distance(cameraPosition, vGW)));
        float pel = step(0.82, cH(floor(vGW.xz * 24.0)));
        diffuseColor.rgb *= 1.0 - artK * (0.4 * pel + 0.16 * (0.5 + 0.5 * sin(vGW.z * 30.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 1.1, 0.92) + vec3(0.0, 0.015, 0.0), uWearK.y * grainK * onGrass * 0.5);
        // Wear tint: grass goes toward a dull brown-olive (never fully brown); artificial turf scuffs darker and grey; mud is dark and wet.
        vec3 wTint = mix(vec3(0.74, 0.66, 0.5), vec3(0.8, 0.82, 0.82), uWearK.y);
        wTint = mix(wTint, vec3(0.5, 0.4, 0.3), uWearK.z * (1.0 - uWearK.y));
        diffuseColor.rgb *= mix(vec3(1.0), wTint, clamp(wearK * 0.62 * (1.0 + 0.4 * uWearK.z), 0.0, 0.7) * grainK);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.13, 0.08) * (1.0 - 0.3 * uWearK.z), divK * 0.75 * grainK);
        // O14 rain: the whole turf is darker and a little shiny, with soft wetter spots (see the roughness / normal / emissive chunks).
        float pud = 0.0;
        if (uPud > 0.0) {
          float pv = texture2D(tPud, vec2(wUv.x, 1.0 - wUv.y)).r + (texture2D(tDetail, vGW.xz * 0.33).r - 0.5) * 0.07;
          pud = smoothstep(${PUD_LO.toFixed(2)}, ${PUD_HI.toFixed(2)}, pv) * uPud * step(abs(vGW.z), 26.6) * step(abs(vGW.x), 59.0);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.78, 0.82), uPud) * (1.0 - 0.18 * pud);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * (1.0 - 0.45 * uWearK.z * wearK) + 0.06 * wearK + 0.1 * divK, 0.2, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.5 - 0.25 * pud, uPud);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, pud * 0.5)); // water lies flatter than grass`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uPud > 0.0) {
          float wetK = uPud * 0.18 + pud * 0.35; // thin sheen everywhere, a bit more in the wetter spots
          // A fake mirror: the sky / lights show in the water more at grazing angles (the field has no environment map of its own).
          vec3 pvd = normalize(cameraPosition - vGW);
          float fres = 0.1 + 0.9 * pow(1.0 - clamp(pvd.y, 0.0, 1.0), 2.5);
          float ripple = texture2D(tDetail, vGW.xz * 0.21 + uPud * 0.0).r;
          totalEmissiveRadiance += uPudSky * wetK * fres * (0.1 + 0.08 * ripple);
          // S7: at night the banks smear into long streaks along the view direction on the wet turf (each bank's pool, stretched toward the camera).
          vec2 cdir = normalize(cameraPosition.xz - vGW.xz + 1e-4);
          float streak = 0.0;
          for (int i = 0; i < 8; i++) {
            vec2 bp = vec2((i < 4 ? 1.0 : -1.0) * (mod(float(i), 2.0) < 1.0 ? 12.0 : 36.0), (mod(float(i / 2), 2.0) < 1.0 ? 1.0 : -1.0) * 9.0);
            vec2 q = vGW.xz - bp; float along = dot(q, cdir), across = dot(q, vec2(-cdir.y, cdir.x));
            streak += exp(-across * across / 1.2) * exp(-abs(along) / 14.0);
          }
          totalEmissiveRadiance += vec3(1.0, 0.97, 0.88) * wetK * fres * streak * uPool * uPool * 0.12;
        }`);
  };
  const field = new THREE.Mesh(new THREE.PlaneGeometry(FX * 2, FZ * 2), fieldMat);
  field.rotation.x = -Math.PI / 2;
  field.receiveShadow = true;
  group.add(field);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  let lastTeams = null;
  const fontTries = new Set(); // each font set is waited for once (a font that never loads must not repaint forever)
  const setTeams = (h, a, opts = {}) => {
    lastTeams = [h, a, opts];
    // End zone / yard-number fonts from the spreadsheet: until they are loaded the field is drawn in a fallback, then repainted.
    const want = [h.stadium?.ezFont, h.stadium?.yardFont].filter(Boolean);
    if (want.length && !fontTries.has(want.join()) && typeof document !== 'undefined' && !want.every((id) => { const f = fontOf(id); return !f || document.fonts.check(`${f.weight} 40px "${f.family}"`); })) {
      fontTries.add(want.join());
      ensureFonts(want).then(() => { if (lastTeams && lastTeams[0] === h && lastTeams[1] === a) setTeams(h, a, opts); });
    }
    if (fieldMat.map) fieldMat.map.dispose();
    const tex = new THREE.CanvasTexture(makeFieldCanvas(h, a, opts));
    tex.anisotropy = maxAniso;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    fieldMat.map = tex;
    fieldMat.needsUpdate = true;
    updateBoards(h, a);
    paintWalls(h, a);
  };

  // Field-level wall with team-colored padding.
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const wallGeo = [];
  const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
  wallGeo.push(box(WALL_X * 2, WALL_H, 0.6, 0, WALL_H / 2, WALL_Z));
  wallGeo.push(box(WALL_X * 2, WALL_H, 0.6, 0, WALL_H / 2, -WALL_Z));
  wallGeo.push(box(0.6, WALL_H, WALL_Z * 2, WALL_X, WALL_H / 2, 0));
  wallGeo.push(box(0.6, WALL_H, WALL_Z * 2, -WALL_X, WALL_H / 2, 0));
  const walls = new THREE.Mesh(mergeGeometries(wallGeo), wallMat);
  group.add(walls);
  const paintWalls = (h) => wallMat.color.set(h.colors.primary).multiplyScalar(0.8);

  // AG1: a team tunnel in the middle of each end wall (the run-out starts in it): a frame in the wall's padding color around a
  // dark mouth with a warm light at the far end. Two meshes per end, so the horseshoe's open end can drop its tunnel.
  const tunnels = [-1, 1].map((sg) => {
    const D = 3.2, X = sg * (WALL_X - D / 2), g = new THREE.Group();
    g.add(new THREE.Mesh(mergeGeometries([box(D, 3.8, 0.6, X, 1.9, -2.9), box(D, 3.8, 0.6, X, 1.9, 2.9), box(D, 0.6, 6.4, X, 3.5, 0)]), wallMat));
    const back = (w, h, col, dx) => { const q = new THREE.PlaneGeometry(w, h); q.rotateY(sg > 0 ? -Math.PI / 2 : Math.PI / 2); q.translate(sg * (WALL_X - dx), h / 2, 0);
      const c = new THREE.Color(col), a = []; for (let k = 0; k < 4; k++) a.push(c.r, c.g, c.b); q.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); return q; };
    g.add(new THREE.Mesh(mergeGeometries([back(5.2, 3.2, 0x07080a, 0.35), back(1.9, 2.5, 0x8a6e4c, 0.4)]), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
    group.add(g); return g;
  });

  // O7: field-level banners along the wall's inner face, original text only (the home team's city / name and the game's own mark).
  // One tiled canvas (two 11.7-yd blocks), one merged mesh (4 quads), lit like the wall.
  const BN_W = 2048, BN_H = 96, BN_YD = 23.5; // tile width in yards at height 1.1
  const bnC = document.createElement('canvas'); bnC.width = BN_W; bnC.height = BN_H;
  const bnTex = new THREE.CanvasTexture(bnC);
  bnTex.wrapS = THREE.RepeatWrapping; bnTex.colorSpace = THREE.SRGBColorSpace; bnTex.anisotropy = 4;
  const bnMat = new THREE.MeshLambertMaterial({ map: bnTex });
  const paintBanners = (h) => {
    const g = bnC.getContext('2d'), pc = new THREE.Color(h.colors.primary), sc = new THREE.Color(h.colors.secondary || '#ffffff');
    const bg = pc.clone().multiplyScalar(0.55).getStyle(), hi = sc.getStyle();
    g.fillStyle = bg; g.fillRect(0, 0, BN_W, BN_H);
    g.fillStyle = hi; g.fillRect(0, 0, BN_W, 7); g.fillRect(0, BN_H - 7, BN_W, 7);
    g.textBaseline = 'middle'; g.textAlign = 'center';
    const lum = (c) => 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
    const ink = lum(pc.clone().multiplyScalar(0.55)) > 0.5 ? '#10141c' : '#ffffff';
    const half = BN_W / 2;
    // Block 1: logo and team name; block 2: the game's own mark.
    drawLogo(g, h.logo, 90, BN_H / 2, 34);
    g.fillStyle = ink; g.font = '800 52px "Saira Condensed", "Arial Narrow", sans-serif';
    g.fillText(`${h.city} ${h.name}`.toUpperCase(), half / 2 + 40, BN_H / 2 + 2, half - 220);
    g.fillStyle = hi; g.fillRect(half - 6, 14, 6, BN_H - 28);
    g.fillStyle = ink; g.font = '700 46px "Saira Condensed", "Arial Narrow", sans-serif';
    g.fillText('GRIDIRON 27', half + half / 2, BN_H / 2 + 2, half - 120);
    g.fillStyle = hi; g.fillRect(BN_W - 6, 14, 6, BN_H - 28);
    bnTex.needsUpdate = true;
  };
  {
    const geos = [], bh = 1.1, by = 0.2 + bh / 2, off = 0.33;
    const quad = (len, x, z, ry) => {
      const g = new THREE.PlaneGeometry(len, bh), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / BN_YD);
      g.rotateY(ry); g.translate(x, by, z); geos.push(g);
    };
    quad(WALL_X * 2, 0, -(WALL_Z - off), 0); // far / near long walls face inward (+z / -z)
    quad(WALL_X * 2, 0, WALL_Z - off, Math.PI);
    quad(WALL_Z * 2, -(WALL_X - off), 0, Math.PI / 2);
    quad(WALL_Z * 2, WALL_X - off, 0, -Math.PI / 2);
    group.add(new THREE.Mesh(mergeGeometries(geos), bnMat));
  }

  // BE3: kick nets behind the goal posts, up all game: one see-through dark grid plane per end.
  const NET_A = 0.6, netMat = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
    g.fillStyle = '#33383e'; g.fillRect(0, 0, 16, 2); g.fillRect(0, 0, 2, 16); // strands keep their share when mipmapped far away
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(72, 60); // ~0.17 yd mesh: reads as a light haze from the broadcast shots, like a real kick net
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: NET_A, side: THREE.DoubleSide, depthWrite: false, fog: false });
  })();
  const nets = [-1, 1].map((sg) => {
    // about the width of the uprights, hung from crossbar height just behind them
    const g = new THREE.PlaneGeometry(12, 10, 24, 20); g.rotateY(Math.PI / 2); g.translate(0, 5, 0);
    const m = new THREE.Mesh(g, sg < 0 ? netMat : netMat.clone()); m.position.set(sg * 61.5, 3.3, 0); group.add(m);
    m.userData = { sg, base: g.attributes.position.array.slice(), hit: null }; return m;
  });
  // The ball hitting a net: it bags out behind the posts around the spot (~0.9 yd deep) and swings back over ~1 s.
  const netBulge = (m, dt) => {
    const u = m.userData, h = u.hit; if (!h) return;
    h.t += dt;
    const a = h.t < 0.12 ? h.t / 0.12 : Math.exp(-(h.t - 0.12) * 3.2) * Math.cos((h.t - 0.12) * 7);
    const pos = m.geometry.attributes.position, arr = pos.array, b = u.base;
    for (let i = 0; i < arr.length; i += 3) {
      const d2 = (b[i + 1] - h.y) ** 2 + (b[i + 2] - h.z) ** 2;
      arr[i] = b[i] + u.sg * 0.9 * a * Math.exp(-d2 / 6);
    }
    pos.needsUpdate = true;
    if (h.t > 2.5) { arr.set(b); u.hit = null; }
  };

  // Stands: stepped rows on all four sides plus corner fills. Stair aisles every AISLE yds and tunnel mouths in the lower bowl
  // (the stand shader paints them; no seats there).
  const mod = (v, m) => ((v % m) + m) % m;
  const gap = (along, r) => Math.abs(mod(along + AISLE / 2, AISLE) - AISLE / 2) < AISLE_W / 2 + 0.3
    || (r < TUNNEL_ROWS && Math.abs(mod(along - AISLE / 2 + AISLE, AISLE * 2) - AISLE) < TUNNEL_W / 2 + 0.3);
  const standGeos = [], endP = [], endM = []; // long sides, +x end stands, -x end stands (O10: the horseshoe leaves the -x end open)
  const bowl = new THREE.Group(); // stands, fans, suites, ribbon: the steep bowl stretches it (O10)
  group.add(bowl);
  const seatPositions = [];
  for (let r = 0; r < ROWS; r++) {
    const y = rowY(r);
    const off = rowOff(r);
    const dep = r === RIBBON_ROW ? ROW_DEPTH + DECK_SET : ROW_DEPTH; // the concourse walkway under the upper deck's front
    const lenX = (WALL_X + off) * 2;
    const lenZ = (WALL_Z + off) * 2;
    standGeos.push(box(lenX, ROW_RISE, dep, 0, y - ROW_RISE / 2 + 0.01, WALL_Z + off + dep / 2));
    standGeos.push(box(lenX, ROW_RISE, dep, 0, y - ROW_RISE / 2 + 0.01, -(WALL_Z + off + dep / 2)));
    endP.push(box(dep, ROW_RISE, lenZ, WALL_X + off + dep / 2, y - ROW_RISE / 2 + 0.01, 0));
    endM.push(box(dep, ROW_RISE, lenZ, -(WALL_X + off + dep / 2), y - ROW_RISE / 2 + 0.01, 0));
    if (r === RIBBON_ROW) {
      // Upper deck fascia: from the walkway up to the first upper row, at the upper deck's front edge.
      const fo = rowOff(r + 1), fy = WALL_H + r * ROW_RISE + DECK_LIFT / 2, fl = (WALL_X + fo) * 2, fw = (WALL_Z + fo) * 2;
      standGeos.push(box(fl, DECK_LIFT, 0.4, 0, fy, WALL_Z + fo + 0.2), box(fl, DECK_LIFT, 0.4, 0, fy, -(WALL_Z + fo + 0.2)));
      endP.push(box(0.4, DECK_LIFT, fw, WALL_X + fo + 0.2, fy, 0)); endM.push(box(0.4, DECK_LIFT, fw, -(WALL_X + fo + 0.2), fy, 0));
    }
    // Spectator spots along each row (1 per ~0.95 yards), skipping aisles and the ribbon-board row.
    if (r === RIBBON_ROW) continue;
    for (let x = -WALL_X - off + 1; x < WALL_X + off - 1; x += 0.95) {
      if (gap(x, r)) continue;
      seatPositions.push([x, y, WALL_Z + off + 0.45, 0, r]);
      seatPositions.push([x, y, -(WALL_Z + off + 0.45), Math.PI, r]);
    }
    for (let z = -WALL_Z - off + 1; z < WALL_Z + off - 1; z += 0.95) {
      if (gap(z, r)) continue;
      seatPositions.push([WALL_X + off + 0.45, y, z, Math.PI / 2, r]);
      seatPositions.push([-(WALL_X + off + 0.45), y, z, -Math.PI / 2, r]);
    }
  }
  // Back wall / rim of the bowl.
  const topY = WALL_H + ROWS * ROW_RISE + DECK_LIFT;
  const backOff = ROWS * ROW_DEPTH + DECK_SET;
  standGeos.push(box((WALL_X + backOff) * 2 + 2, 6, 1, 0, topY + 3 - 1, WALL_Z + backOff + 0.5));
  standGeos.push(box((WALL_X + backOff) * 2 + 2, 6, 1, 0, topY + 3 - 1, -(WALL_Z + backOff + 0.5)));
  endP.push(box(1, 6, (WALL_Z + backOff) * 2 + 2, WALL_X + backOff + 0.5, topY + 3 - 1, 0));
  endM.push(box(1, 6, (WALL_Z + backOff) * 2 + 2, -(WALL_X + backOff + 0.5), topY + 3 - 1, 0));
  // BE10: team-color banners along the top of the upper deck (same canvas / material as the field-level banners: city / name, game mark,
  // no sponsors) on the rim wall's inner face; BE5: snow capping the rim in snow games (shown by setCold).
  const rimBanner = (() => {
    const geos = [], bh = 1.7, add = (len, x, z, ry) => { const g = new THREE.PlaneGeometry(len, bh), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / (BN_YD * bh / 1.1)); g.rotateY(ry); g.translate(x, topY + 1.4, z); geos.push(g); };
    add((WALL_X + backOff) * 2, 0, -(WALL_Z + backOff - 0.02), 0); add((WALL_X + backOff) * 2, 0, WALL_Z + backOff - 0.02, Math.PI);
    add((WALL_Z + backOff) * 2, WALL_X + backOff - 0.02, 0, -Math.PI / 2); add((WALL_Z + backOff) * 2, -(WALL_X + backOff - 0.02), 0, Math.PI / 2);
    const m = new THREE.Mesh(mergeGeometries(geos), bnMat); m.userData.endIdx = geos[0].index.count * 3; bowl.add(m); return m; // far, near, +x end, -x end (last)
  })();
  const rimSnow = (() => {
    const y = topY + 5.15, L = (WALL_X + backOff) * 2 + 2.6, W = (WALL_Z + backOff) * 2 + 2.6;
    const m = new THREE.Mesh(mergeGeometries([box(L, 0.4, 1.5, 0, y, WALL_Z + backOff + 0.5), box(L, 0.4, 1.5, 0, y, -(WALL_Z + backOff + 0.5)),
      box(1.5, 0.4, W, WALL_X + backOff + 0.5, y, 0), box(1.5, 0.4, W, -(WALL_X + backOff + 0.5), y, 0)]), new THREE.MeshStandardMaterial({ color: 0xe4e9ef, roughness: 1 }));
    m.visible = false; bowl.add(m); return m;
  })();
  // Suites (Dec 2026): a ring of glass boxes along both long sides between the top row and the rim, and a press box standing
  // proud of the rim at midfield on the far (+z) side. One canvas of window bays (mullions, a ceiling light strip, a few people
  // in each box) on a basic material: dark reflective glass by day, warm lit rooms at night (setDim).
  const suiteCanvas = document.createElement('canvas');
  suiteCanvas.width = 1024; suiteCanvas.height = 96;
  {
    const g = suiteCanvas.getContext('2d');
    let sd = 777; const rnd = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    const bay = 1024 / 14;
    for (let k = 0; k < 14; k++) {
      const x0 = k * bay;
      const room = g.createLinearGradient(0, 0, 0, 96);
      room.addColorStop(0, '#d9c49a'); room.addColorStop(0.18, '#8f7a58'); room.addColorStop(1, '#2a2620');
      g.fillStyle = room; g.fillRect(x0, 0, bay, 96);
      g.fillStyle = '#fff4d8'; g.fillRect(x0 + 4, 6, bay - 8, 4); // ceiling light strip
      const n = 1 + Math.floor(rnd() * 4);
      for (let q = 0; q < n; q++) {
        const px = x0 + 8 + rnd() * (bay - 16), h = 34 + rnd() * 12, w = 9 + rnd() * 4;
        g.fillStyle = `rgb(${20 + rnd() * 40},${20 + rnd() * 30},${25 + rnd() * 40})`;
        g.fillRect(px - w / 2, 96 - h, w, h - 14); // body (shirt)
        g.beginPath(); g.arc(px, 96 - h - 5, 5.5, 0, Math.PI * 2); g.fill(); // head
      }
      g.fillStyle = '#1a1d22'; g.fillRect(x0, 0, 5, 96); g.fillRect(x0 + bay / 2 - 1.5, 0, 3, 96); // mullions
      g.fillStyle = '#20242a'; g.fillRect(x0, 70, bay, 4); // the rail along the front of the box
    }
  }
  const suiteTex = new THREE.CanvasTexture(suiteCanvas);
  suiteTex.wrapS = THREE.RepeatWrapping; suiteTex.colorSpace = THREE.SRGBColorSpace; suiteTex.anisotropy = 4;
  const suiteMat = new THREE.MeshBasicMaterial({ map: suiteTex, fog: true });
  const pressBodyMat = new THREE.MeshLambertMaterial({ color: 0x2a2e36 });
  const pressBandMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  {
    const sy = WALL_H + ROWS * ROW_RISE + DECK_LIFT, sz = WALL_Z + backOff - 0.03, len = (WALL_X + backOff) * 2 - 4;
    const PRESS_L = 36, PRESS_Y = sy + 5, PRESS_H = 3.4, PRESS_D = 3;
    const glass = [];
    const pane = (l, h, x, y, z, rotY) => {
      const g = new THREE.PlaneGeometry(l, h); const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * l / 24);
      g.rotateY(rotY); g.translate(x, y, z); glass.push(g);
    };
    pane(len, 2.4, 0, sy + 1.5, sz, Math.PI); // near the far stands' rim, facing the field (-z)
    pane(len, 2.4, 0, sy + 1.5, -sz, 0);
    // Press box: glass front over a team-color band, a dark body, standing on the far rim at midfield.
    pane(PRESS_L, PRESS_H - 1, 0, PRESS_Y + 0.5 + (PRESS_H - 1) / 2, sz - PRESS_D - 0.02, Math.PI);
    bowl.add(new THREE.Mesh(mergeGeometries(glass), suiteMat));
    const body = new THREE.Mesh(box(PRESS_L + 0.4, PRESS_H + 0.6, PRESS_D, 0, PRESS_Y + PRESS_H / 2 + 0.2, sz - PRESS_D / 2 + 0.03), pressBodyMat);
    body.geometry.translate(0, 0, 0.02);
    bowl.add(body);
    bowl.add(new THREE.Mesh(box(PRESS_L + 0.5, 0.5, 0.1, 0, PRESS_Y + 0.25, sz - PRESS_D - 0.08), pressBandMat));
  }
  // Seats take a dark tint of the home team's color (set in setTeams), so every stadium looks like home.
  const standMat = new THREE.MeshLambertMaterial({ color: 0x3a3f4a });
  // Seat treads in the seat color, darker risers (so the rows read), concrete stair aisles with light step edges, dark tunnels.
  const uStandDim = { value: 1 }, uSeatWet = { value: 0 }; // AQ5: rain soaks the seats
  standMat.onBeforeCompile = (sh) => {
    sh.uniforms.uDim = uStandDim; sh.uniforms.uWet = uSeatWet;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSW; varying vec3 vSN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSW = position; vSN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSW; varying vec3 vSN; uniform float uDim; uniform float uWet;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float side = step(abs(vSW.x) - ${WALL_X.toFixed(1)}, abs(vSW.z) - ${WALL_Z.toFixed(1)}); // 1 on the long sides
        float along = mix(vSW.z, vSW.x, side);
        float row = (vSW.y - ${WALL_H.toFixed(2)}) / ${ROW_RISE.toFixed(2)};
        float aisle = step(abs(mod(along + ${(AISLE / 2).toFixed(1)}, ${AISLE.toFixed(1)}) - ${(AISLE / 2).toFixed(1)}), ${(AISLE_W / 2).toFixed(2)});
        float tunnel = step(row, ${TUNNEL_ROWS.toFixed(1)}) * step(abs(mod(along - ${(AISLE / 2).toFixed(1)} + ${AISLE.toFixed(1)}, ${(AISLE * 2).toFixed(1)}) - ${AISLE.toFixed(1)}), ${(TUNNEL_W / 2).toFixed(2)});
        float tread = step(0.5, vSN.y);
        vec3 concrete = vec3(0.46, 0.46, 0.47) * uDim;
        vec3 seat = diffuseColor.rgb * mix(0.55, 1.0, tread);
        vec3 stair = concrete * mix(0.7, 1.0, tread);
        stair = mix(stair, vec3(0.85, 0.82, 0.62) * uDim, (1.0 - tread) * step(0.82, fract(row))); // painted step edge
        diffuseColor.rgb = mix(seat, stair, aisle);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), tunnel * (1.0 - aisle));
        diffuseColor.rgb *= 1.0 - 0.3 * uWet; // soaked seats and concrete go darker`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.035, 0.042, 0.055) * uWet * uDim * step(0.5, vSN.y); // a faint cool sheen on wet treads`);
  };
  // One merged mesh, ordered long sides / +x end / -x end, so a draw range hides the -x end (horseshoe) with no extra draw call.
  const idxN = (a) => a.reduce((n, g) => n + g.index.count, 0);
  const standOpen = idxN(standGeos) + idxN(endP);
  const stands = new THREE.Mesh(mergeGeometries([...standGeos, ...endP, ...endM]), standMat);
  bowl.add(stands);

  // LED ribbon board between the lower and upper rows, all the way around: scrolling team / league messages.
  const ribbonCanvas = document.createElement('canvas');
  ribbonCanvas.width = 2048; ribbonCanvas.height = 64;
  const ribbonTex = new THREE.CanvasTexture(ribbonCanvas);
  ribbonTex.wrapS = THREE.RepeatWrapping; ribbonTex.colorSpace = THREE.SRGBColorSpace; ribbonTex.anisotropy = 4;
  const ribbonMat = new THREE.MeshBasicMaterial({ map: ribbonTex, toneMapped: false, fog: false });
  let ribbonOpen = 0, ribbonMesh = null, ribbonKey = '', shadeK = 0;
  {
    const ry = WALL_H + RIBBON_ROW * ROW_RISE + DECK_LIFT / 2, ro = rowOff(RIBBON_ROW + 1); // on the upper deck's fascia
    const geos = [];
    const strip = (len, x, z, rotY) => { const g = new THREE.PlaneGeometry(len, 1.1); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * len / 30); g.rotateY(rotY); g.translate(x, ry, z); geos.push(g); };
    strip((WALL_X + ro) * 2, 0, WALL_Z + ro - 0.02, Math.PI);
    strip((WALL_X + ro) * 2, 0, -(WALL_Z + ro - 0.02), 0);
    strip((WALL_Z + ro) * 2, WALL_X + ro - 0.02, 0, -Math.PI / 2);
    strip((WALL_Z + ro) * 2, -(WALL_X + ro - 0.02), 0, Math.PI / 2);
    const ribbon = new THREE.Mesh(mergeGeometries(geos), ribbonMat); // far, near, +x end, -x end: index range hides the -x end
    ribbonOpen = geos[0].index.count * 3;
    ribbonMesh = ribbon;
    bowl.add(ribbon);
  }
  // AQ4: at night a warm concourse glow shows as a thin lit band along the top of the upper deck's fascia (above the ribbon board).
  const concMat = new THREE.MeshBasicMaterial({ color: 0xffb860, toneMapped: false, fog: false });
  const concMesh = (() => {
    const cy = WALL_H + RIBBON_ROW * ROW_RISE + DECK_LIFT - 0.5, co = rowOff(RIBBON_ROW + 1) - 0.03, geos = [];
    const strip = (len, x, z, rotY) => { const g = new THREE.PlaneGeometry(len, 0.4); g.rotateY(rotY); g.translate(x, cy, z); geos.push(g); };
    strip((WALL_X + co) * 2, 0, WALL_Z + co, Math.PI); strip((WALL_X + co) * 2, 0, -(WALL_Z + co), 0);
    strip((WALL_Z + co) * 2, WALL_X + co, 0, -Math.PI / 2); strip((WALL_Z + co) * 2, -(WALL_X + co), 0, Math.PI / 2);
    const m = new THREE.Mesh(mergeGeometries(geos), concMat); m.visible = false; bowl.add(m); return m; // same order as the ribbon: the -x end is last
  })();
  // O5: scores flash the scoring team's color with running chevrons (the board scrolls, so they move); 3rd / 4th down gets its own
  // team-color message with a logo.
  const paintRibbon = (h, a, flash = null, third = false) => {
    ribbonKey = flash ? flash.text : third ? 'third' : '';
    const g = ribbonCanvas.getContext('2d');
    const segs = flash ? Array(4).fill(flash.text) : third ? ['MAKE SOME NOISE', 'DE-FENSE', 'MAKE SOME NOISE', 'DE-FENSE'] : [h.name.toUpperCase(), 'GRIDIRON 27', h.city.toUpperCase(), 'GAME DAY'];
    const W = 2048 / segs.length;
    segs.forEach((t, k) => {
      const lit = flash || third;
      const bg = flash ? flash.color : third ? (k % 2 ? '#0c0f16' : h.colors.primary) : k % 2 ? '#0c0f16' : h.colors.primary;
      g.fillStyle = bg; g.fillRect(k * W, 0, W, 64);
      if (lit) { // slanted chevron bars across the segment
        g.fillStyle = 'rgba(255,255,255,0.16)';
        for (let x = k * W - 40; x < (k + 1) * W; x += 56) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 18, 0); g.lineTo(x + 38, 32); g.lineTo(x + 18, 64); g.lineTo(x, 64); g.lineTo(x + 20, 32); g.closePath(); g.fill(); }
        if (third) drawLogo(g, h.logo, k * W + 44, 32, 24);
      }
      g.fillStyle = k % 2 && !flash ? h.colors.secondary : '#ffffff';
      g.font = '800 44px "Saira Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t, k * W + W / 2, 34, W - 20);
    });
    ribbonTex.needsUpdate = true;
  };

  // AQ10: orange flip-number yard markers standing in front of both long walls at the 20, 10 and goal line (the benches fill
  // the wall between the 30s). One canvas with three cells (20 / 10 / G), one merged mesh.
  {
    const c = document.createElement('canvas'); c.width = 384; c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#f06a12'; g.fillRect(0, 0, 384, 128);
    g.fillStyle = '#fff'; g.font = 'bold 84px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    ['20', '10', 'G'].forEach((t, i) => { g.fillText(t, 64 + i * 128, 68); g.fillStyle = '#1a1a1a'; g.fillRect(i * 128 + 124, 0, 8, 128); g.fillStyle = '#fff'; });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const geos = [];
    for (const sg of [1, -1]) for (const sx of [1, -1]) [30, 40, 50].forEach((x, i) => {
      const box = new THREE.BoxGeometry(0.9, 0.85, 0.3), uv = box.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i + 0.06 + uv.getX(k) * 0.88) / 3); // every face shows the cell
      box.translate(sx * x, 0.43, sg * (WALL_Z - 0.75)); geos.push(box);
    });
    group.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: tex })));
  }
  // T10: field-level LED boards above the sideline banners on both long walls: the ribbon's own messages (shared canvas), scrolling the other way.
  const ledTex = ribbonTex.clone(); // same image source: paintRibbon repaints both (flashes, 3rd-down message)
  ledTex.wrapS = THREE.RepeatWrapping; ledTex.colorSpace = THREE.SRGBColorSpace; ledTex.needsUpdate = true;
  {
    const geos = [];
    for (const sg of [1, -1]) {
      const g = new THREE.PlaneGeometry(WALL_X * 2, 0.7), uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * WALL_X * 2 / 40);
      g.rotateY(sg > 0 ? Math.PI : 0); g.translate(0, 1.6, sg * (WALL_Z - 0.34)); geos.push(g);
    }
    group.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false, fog: false })));
  }
  // T7: a drum line (10 figures, one instanced draw) in the low +x end stands; they bounce on the beat, higher the louder the crowd.
  const DRUMS = 10, drumRow = 2;
  const drumMesh = (() => {
    const part = (g, r, gr, b) => { g = g.toNonIndexed(); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).map((_, k) => [r, gr, b][k % 3]), 3)); g.deleteAttribute('uv'); return g; };
    const gs = [
      part(new THREE.LatheGeometry([[0.15, 0], [0.23, 0.44], [0.07, 0.6]].map(([x, y]) => new THREE.Vector2(x, y)), 6).scale(1, 1, 0.7), 0.8, 0.12, 0.1), // jacket with shoulders
      part(new THREE.IcosahedronGeometry(0.11, 0).translate(0, 0.72, 0), 0.8, 0.6, 0.45), // head
      part(new THREE.CylinderGeometry(0.1, 0.11, 0.2, 6).translate(0, 0.9, 0), 0.07, 0.08, 0.14), // tall band hat
      part(new THREE.CylinderGeometry(0.17, 0.17, 0.22, 8).rotateX(Math.PI / 2 - 0.35).translate(0, 0.26, -0.28), 0.8, 0.12, 0.1), // drum on his front (faces -z)
      part(new THREE.CylinderGeometry(0.15, 0.15, 0.24, 8).rotateX(Math.PI / 2 - 0.35).translate(0, 0.26, -0.28), 0.92, 0.92, 0.95), // its skin, inside a team-red shell
      ...[-1, 1].map((sd) => part(new THREE.CylinderGeometry(0.06, 0.045, 0.42, 4).rotateX(1.0).translate(sd * 0.23, 0.36, -0.15), 0.8, 0.12, 0.1)), // arms out to the drum
    ];
    const m = new THREE.InstancedMesh(mergeGeometries(gs), new THREE.MeshLambertMaterial({ vertexColors: true }), DRUMS);
    m.frustumCulled = false; bowl.add(m); return m;
  })();
  const drumDummy = new THREE.Object3D();
  const drumTick = (t, ex) => {
    const amp = 0.03 + 0.2 * ex, beat = Math.abs(Math.sin(t * Math.PI * 2.1)); // ~126 bpm
    for (let i = 0; i < DRUMS; i++) {
      const z = (i - (DRUMS - 1) / 2) * 1.1, y = rowY(drumRow) + amp * Math.abs(Math.sin(t * Math.PI * 2.1 + (i % 3) * 0.25));
      drumDummy.position.set(WALL_X + rowOff(drumRow) + 0.1, y, z);
      drumDummy.rotation.set(0, Math.PI / 2, 0); // drum side (-z) toward the field (-x)
      drumDummy.scale.set(1.5, 1.4 + 0.1 * beat * ex, 1.5);
      drumDummy.updateMatrix(); drumMesh.setMatrixAt(i, drumDummy.matrix);
    }
    drumMesh.instanceMatrix.needsUpdate = true;
  };
  drumTick(0, 0);

  // Crowd: one instanced mesh, bobbing in the vertex shader. Excitement drives the motion.
  // Each fan: a torso (shirt = instance color) and a head (skin tone, sometimes a cap) from one merged
  // geometry; aHead marks the head's vertices so the shader colors it.
  // Rounded, people-shaped fans: tapered torso, head, and two arms that go up when the crowd gets loud.
  const torsoG = new THREE.LatheGeometry([[0.15, 0], [0.24, 0.46], [0.07, 0.6]].map(([x, y]) => new THREE.Vector2(x, y)), 5).scale(1, 1, 0.68); torsoG.translate(0, 0.02, 0); // hips, shoulders, neck: a straight tube read as a paper doll
  const headG = new THREE.IcosahedronGeometry(0.108, 0).scale(1, 1.12, 1); headG.translate(0, 0.72, 0.02); // round (the octahedron read as a cone hat); +12 tris a fan
  const armG = (side) => { const g = new THREE.CylinderGeometry(0.064, 0.05, 0.4, 4, 1, true); g.translate(side * 0.225, 0.32, 0.02); return g; };
  const tag = (g, head, arm) => {
    const n = g.attributes.position.count;
    g.setAttribute('aHead', new THREE.Float32BufferAttribute(new Float32Array(n).fill(head), 1));
    g.setAttribute('aArm', new THREE.Float32BufferAttribute(new Float32Array(n).fill(arm), 1));
    return g.index ? g.toNonIndexed() : g;
  };
  // Rally towel (Dec 2026): a small cloth hanging from the right hand, shown only on home fans while the towels are out
  // (stadium.setTowels: the visitors' big downs, home scores); aHead 2 marks it for the shader.
  // Two-sided (a front and a back face): the crowd material culls back faces.
  const towelSide = (flip) => { const g = new THREE.PlaneGeometry(0.26, 0.36, 1, 2); if (flip) g.rotateY(Math.PI); g.translate(0.225, 0.12 - 0.19, 0.05); return g; }; // hangs from the hand (the arm's bottom end in the bind pose)
  // A seated lap and shins (aHead 3), 4 triangles: without legs they were shirts floating over the seats.
  const lapG = new THREE.PlaneGeometry(0.34, 0.28).rotateX(-Math.PI / 2).translate(0, 0.08, -0.14), shinG = new THREE.PlaneGeometry(0.34, 0.28).rotateY(Math.PI).translate(0, -0.06, -0.28);
  const crowdGeo = mergeGeometries([tag(torsoG, 0, 0), tag(headG, 1, 0), tag(armG(-1), 0, -1), tag(armG(1), 0, 1), tag(towelSide(false), 2, 1), tag(towelSide(true), 2, 1), tag(lapG, 3, 0), tag(shinG, 3, 0)]);
  const crowdMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const crowdUniforms = { uTime: { value: 0 }, uExcite: { value: 0.2 }, uOpen: { value: 0 }, uTowel: { value: 0 }, uTowelCol: { value: new THREE.Color(0xffffff) }, uFlash: { value: 0 }, uPhone: { value: 0 }, uWinter: { value: 0 }, uThin: { value: 0 }, uWave: { value: new THREE.Vector4(0, 0, 99, 0) }, uBall: { value: new THREE.Vector2(0, 0) }, uCards: { value: 0 }, uCardB: { value: new THREE.Color(0xffffff) } };
  crowdMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = crowdUniforms.uTime;
    shader.uniforms.uExcite = crowdUniforms.uExcite;
    shader.uniforms.uTowel = crowdUniforms.uTowel; shader.uniforms.uOpen = crowdUniforms.uOpen;
    shader.uniforms.uTowelCol = crowdUniforms.uTowelCol;
    shader.uniforms.uFlash = crowdUniforms.uFlash; shader.uniforms.uPhone = crowdUniforms.uPhone;
    shader.uniforms.uWinter = crowdUniforms.uWinter;
    shader.uniforms.uThin = crowdUniforms.uThin;
    shader.uniforms.uCards = crowdUniforms.uCards; shader.uniforms.uCardB = crowdUniforms.uCardB; shader.uniforms.uWave = crowdUniforms.uWave; shader.uniforms.uBall = crowdUniforms.uBall;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uExcite; uniform float uTowel; uniform float uThin; uniform float uOpen; uniform vec4 uWave; uniform vec2 uBall;\nattribute float aUp; attribute float aHead; attribute float aArm; attribute float aHome; attribute float aId; varying float vHead; varying float vH; varying float vBand; varying float vY; varying float vArm;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = aId * 12.9898;
        float h = fract(sin(ph) * 43758.5453);
        vHead = aHead; vH = h; vBand = instanceMatrix[3].y; vY = position.y; vArm = abs(aArm);
        // Fans move in groups: neighbors share gh (a block of seats about 3.5 yd wide), so they stand and clap together.
        vec2 fp = instanceMatrix[3].xz;
        float gh = fract(sin(dot(floor(fp / 3.5), vec2(12.9898, 78.233))) * 43758.5453);
        float bob = max(0.0, sin(uTime * (5.0 + h * 4.0) + h * 30.0));
        // Towel fans: home fans (two in three of them) while the towels are out; they fade in one by one.
        float tw = aHome * step(fract(h * 3.13), 0.66) * smoothstep(fract(h * 9.7) * 0.6, fract(h * 9.7) * 0.6 + 0.4, uTowel);
        if (aHead > 1.5 && aHead < 2.5) {
          // The towel twirls round the hand: swing it about the vertical through the hand, then let the cloth flap.
          vec2 hand = vec2(0.225, 0.12);
          float sp = uTime * (7.0 + h * 3.0) + h * 40.0;
          float sw = sin(sp) * 1.2;
          vec3 o = transformed - vec3(hand, 0.05);
          o.z += sin(sp * 1.7 + o.y * 9.0) * 0.06 * (-o.y / 0.3);
          float cs = cos(sw), sn = sin(sw);
          o.xz = vec2(o.x * cs - o.z * sn, o.x * sn + o.z * cs);
          transformed = vec3(hand, 0.05) + o * tw;
        }
        // Big moments (Dec 2026, plan F6): past ~0.55 excitement fans rise out of their seats one by one (each has its own threshold),
        // the loudest jump on their own beat, and a ripple (uWave: centre x / z, age, strength) runs out from the end where it happened.
        float th0 = mix(fract(h * 13.7), fract(gh * 5.3), 0.7);
        float stand = smoothstep(0.5 + 0.32 * th0, 0.62 + 0.32 * th0, uExcite) * step(0.12, fract(h * 4.31));
        float jb = sin(uTime * (3.5 + 3.0 * fract(h * 2.9)) + h * 50.0);
        float jump = stand * smoothstep(0.78, 1.0, uExcite) * step(0.35, fract(h * 8.9)) * jb * jb * (0.12 + 0.22 * fract(h * 6.1)) * step(0.0, jb);
        float wd = length(fp - uWave.xy) - uWave.z * 26.0;
        float wv = uWave.w * exp(-wd * wd / 60.0) * step(0.0, wd + 14.0);
        transformed.y += stand * 0.26 + jump + wv * (0.3 + 0.2 * fract(h * 3.3));
        if (aHead > 2.5) { // legs: the knee and foot come in under a fan on his feet
          if (position.z < -0.1) { transformed.z *= 1.0 - 0.9 * stand; transformed.y -= stand * (position.y > 0.0 ? 0.2 : 0.1); }
        }
        // T1: heads follow the ball. Fans face local -z (toward the field); each turns up to ~0.9 rad, some barely (h-based), about the neck.
        if (aHead > 0.5 && aHead < 1.5) {
          vec3 bd = vec3(uBall.x - fp.x, 0.0, uBall.y - instanceMatrix[3].z);
          float lx = dot(bd, normalize(instanceMatrix[0].xyz)), lz = dot(bd, normalize(instanceMatrix[2].xyz));
          float yaw = clamp(atan(lx, -lz), -0.9, 0.9) * (0.4 + 0.6 * fract(h * 17.3)) * -1.0;
          float cy = cos(yaw), sy = sin(yaw); vec3 ho = transformed - vec3(0.0, 0.62, 0.0);
          transformed = vec3(0.0, 0.62, 0.0) + vec3(ho.x * cy + ho.z * sy, ho.y, -ho.x * sy + ho.z * cy);
        }
        // Arms: hanging, or thrown up (and pumping) by the fans who are into it right now (towel fans hold the right one up).
        if (abs(aArm) > 0.5) {
          float into = step(0.55 - uExcite * 0.5, fract(h * 5.77));
          float pump = sin(uTime * (4.5 + h * 5.0) + h * 9.0 + (fract(h * 8.1) > 0.5 ? aArm * 1.6 : 0.0)); // varied rhythm, some alternate arms
          float up = smoothstep(0.25, 0.75, max(max(into * smoothstep(0.15, 0.6, uExcite), stand * 0.9 * step(0.4, fract(h * 2.3))), max(aArm > 0.5 ? tw : 0.0, wv))); // up or down: a half raise held them straight out (a T-pose)
          // Down: hands forward in the lap. Now and then a group claps together (each block on its own 5 s turns).
          float clap = step(0.72 - 0.4 * uExcite, fract(gh * 7.7 + floor(uTime / 5.0 + gh) * 0.37)) * step(0.3, fract(h * 11.0)) * (1.0 - up);
          vec2 piv = vec2(aArm * 0.225, 0.5);
          float fw = mix(0.5, 1.2, clap) * (1.0 - up), hang = piv.y - position.y;
          transformed.y = piv.y - hang * cos(fw);
          transformed.z -= hang * sin(fw);
          transformed.x -= aArm * hang * clap * (0.3 + 0.2 * sin(uTime * 13.0 + gh * 40.0));
          float th = mix(0.1, 2.6 + pump * (0.12 + 0.4 * fract(h * 3.3) * smoothstep(0.55, 1.0, uExcite)), up);
          vec2 v = transformed.xy - piv;
          float a = th * aArm, c = cos(a), s2 = sin(a);
          transformed.xy = piv + vec2(v.x * c - v.y * s2, v.x * s2 + v.y * c);
        }
        transformed.y += bob * (0.05 + uExcite * 0.55) * step(0.35, h + uExcite * 0.6);
        // A sway from the hips: each block leans together, every fan a little off it.
        transformed.x += (sin(uTime * (0.9 + gh) + gh * 30.0) * 0.08 + sin(uTime * (1.3 + h) + h * 20.0) * 0.03) * max(0.0, position.y);
        // O9: in a late blowout the upper deck empties: each upper-deck fan has his own moment to leave (uThin = share gone, eased).
        // T3: they get up and walk up the steps (away from the field, rising) for a while, then are gone.
        float lk = aUp * clamp((uThin * 0.8 - fract(h * 23.7)) / 0.16, 0.0, 1.0);
        transformed.z += lk * 5.0; transformed.y += lk * 2.2 + sin(uTime * 7.0 + h * 30.0) * 0.04 * step(0.01, lk) * step(lk, 0.99);
        transformed *= 1.0 - smoothstep(0.85, 1.0, lk);
        transformed *= 1.0 - uOpen * step(abs(instanceMatrix[0][0]), abs(instanceMatrix[0][2])) * step(instanceMatrix[3].x, 0.0); // horseshoe: no fans at the open -x end
`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTowelCol; uniform float uFlash; uniform float uPhone; uniform float uTime; uniform float uWinter; uniform float uCards; uniform vec3 uCardB; varying float vHead; varying float vH; varying float vBand; varying float vY; varying float vArm;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vHead > 1.5 && vHead < 2.5) totalEmissiveRadiance += uTowelCol * 0.45; // a towel catches the light even in the shaded stands
        // Camera flashes (night / dusk, big moments): a fan's head flares white for one 1/12 s slot now and then; uFlash is the
        // chance per fan per slot (stadium.setFlashes). HDR-bright, so the bloom turns each into a little starburst.
        if (vHead > 0.5 && vHead < 1.5 && uFlash > 0.0) {
          float slot = floor(uTime * 12.0 + vH * 97.0);
          float r = fract(sin(slot * 12.9898 + vH * 7853.17) * 43758.5453);
          if (r < uFlash) totalEmissiveRadiance += vec3(12.0, 12.3, 13.0);
        }
        // AQ3: phone lights held up in the night crowd during a lull (~3% of fans, steady, a slow sway in brightness).
        if (vHead > 0.5 && vHead < 1.5 && uPhone > 0.0 && fract(vH * 311.7) < 0.03) totalEmissiveRadiance += vec3(1.1, 1.2, 1.4) * uPhone * (0.75 + 0.25 * sin(uTime * 1.3 + vH * 40.0));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // BE7: card stunt: the held-up towels become cards in two stripes of the home colors, bands by seat height.
        if (vHead > 2.5) diffuseColor.rgb = min(diffuse, 1.0) * (fract(vH * 13.1) < 0.6 ? vec3(0.04, 0.06, 0.12) : fract(vH * 13.1) < 0.85 ? vec3(0.025) : vec3(0.1, 0.08, 0.05)); // jeans, black, khaki
        else if (vHead > 1.5) diffuseColor.rgb = uCards > 0.0 ? (fract(vBand * 0.1) < 0.5 ? uTowelCol : uCardB) : uTowelCol;
        else if (vHead > 0.5) {
          // Skin tones, with a cap in the shirt color on about a quarter of the fans.
          vec3 skin = mix(vec3(0.93, 0.76, 0.62), vec3(0.36, 0.22, 0.14), fract(vH * 7.31));
          diffuseColor.rgb = fract(vH * 3.7) < mix(0.25, 0.78, uWinter) ? diffuseColor.rgb * 0.9 : skin; // caps; beanies in the cold
          if (vY > 0.775) { if (fract(vH * 3.7) >= mix(0.25, 0.78, uWinter)) diffuseColor.rgb = min(diffuse, 1.0) * (fract(vH * 19.3) < 0.7 ? vec3(0.05, 0.03, 0.02) : fract(vH * 19.3) < 0.88 ? vec3(0.32, 0.2, 0.08) : vec3(0.25)); } // hair
        }
        else if (vArm > 0.5 && vY < 0.2) diffuseColor.rgb = mix(vec3(0.93, 0.76, 0.62), vec3(0.36, 0.22, 0.14), fract(vH * 7.31)); // hands`);
  };
  // About one seat in ten is empty (the seat color shows through); the rest are filled.
  let es = 7;
  const fill = seatPositions.filter(() => ((es = (es * 16807) % 2147483647) / 2147483647) > 0.1);
  seatPositions.length = 0; seatPositions.push(...fill);
  // Drawn in slices of the bowl, so the stands behind the camera cost nothing (they were a fifth of the frame's triangles). `crowd` only holds the arrays.
  const SLICES = 14, slice = (s) => Math.min(SLICES - 1, Math.floor((Math.atan2(s[2], s[0]) / (2 * Math.PI) + 0.5) * SLICES));
  // Mixed up within a slice, so Low can draw the first half of each and lose fans evenly, not whole rows.
  const mix = (s) => Math.abs(Math.sin(s[0] * 12.9898 + s[1] * 4.1414 + s[2] * 78.233) * 43758.5453) % 1;
  seatPositions.sort((p, r) => slice(p) - slice(r) || mix(p) - mix(r));
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, seatPositions.length), crowdParts = [];
  const homeAttr = new THREE.InstancedBufferAttribute(new Float32Array(seatPositions.length), 1);
  const upAttr = new THREE.InstancedBufferAttribute(new Float32Array(seatPositions.length), 1); // 1 = upper deck (O9)
  for (let i = 0; i < seatPositions.length; i++) upAttr.array[i] = seatPositions[i][4] > RIBBON_ROW ? 1 : 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let winter = false, lastH = null, lastA = null;
  const COATS = ['#16171b', '#23262c', '#33373f', '#463a2d', '#1c2636', '#4e1c1c', '#2e3a2a'];
  const fillCrowdColors = (h, a) => {
    lastH = h; lastA = a; seed = 11; // same fans every time
    const palette = [h.colors.primary, h.colors.primary, h.colors.secondary, h.colors.primary, h.colors.primary, a.colors.primary, a.colors.secondary,
      '#e8e8e8', '#d8d8d8', '#202020', '#3b4f6b', '#5a5f66', '#7a5c3a'];
    for (let i = 0; i < seatPositions.length; i++) {
      // Leave some seats empty-looking (dark), keep a mostly-home crowd.
      const c = rnd(), k = Math.floor(c * palette.length);
      col.set(palette[k]);
      // Winter (snow games): about half the fans zip a dark coat over the jersey.
      if (winter && rnd() < 0.5) col.set(COATS[Math.floor(rnd() * COATS.length)]);
      if (seatPositions[i][0] > 28 && seatPositions[i][2] > 14 && seatPositions[i][4] < RIBBON_ROW && rnd() < 0.8) { col.set(rnd() < 0.7 ? a.colors.primary : a.colors.secondary); homeAttr.array[i] = 0; } // T2: visitors' corner
      else homeAttr.array[i] = k < 5 || k >= 7 ? (k < 5 ? 1 : (i % 3 === 0 ? 1 : 0)) : 0; // home colors, and some of the neutral shirts
      col.offsetHSL(0, -0.12 * rnd(), (rnd() - 0.5) * 0.18);
      crowd.setColorAt(i, col);
    }
    for (const c of crowdParts) c.instanceColor.needsUpdate = c.geometry.attributes.aHome.needsUpdate = true;
    // Towels in the home primary (the secondary or white when it's too dark to read in the stands).
    const tc = new THREE.Color(h.colors.primary), t2 = new THREE.Color(h.colors.secondary || '#f2f2f2');
    crowdUniforms.uCardB.value.copy(tc.getHSL({}).l >= 0.2 ? t2 : tc); crowdUniforms.uTowelCol.value.copy(tc.getHSL({}).l >= 0.2 ? tc : t2.getHSL({}).l >= 0.3 ? t2 : new THREE.Color(0xf2f2f2));
  };
  for (let i = 0; i < seatPositions.length; i++) {
    const [x, y, z, ry] = seatPositions[i];
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    const s = 0.95 + rnd() * 0.3; // a little bigger: small fans left gaps and read as cut-outs
    const w = s * (0.88 + rnd() * 0.28); // broad and slight people
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, s, w));
    crowd.setMatrixAt(i, m);
    crowd.setColorAt(i, col.set(0x888888));
  }
  for (let k = 0, a = 0; k < SLICES; k++) {
    let b = a; while (b < seatPositions.length && slice(seatPositions[b]) === k) b++;
    if (b > a) {
      const g = new THREE.BufferGeometry(), part = (arr, n) => new THREE.InstancedBufferAttribute(arr.subarray(a * n, b * n), n);
      for (const [n, at] of Object.entries(crowdGeo.attributes)) g.setAttribute(n, at);
      g.setIndex(crowdGeo.index);
      g.setAttribute('aHome', part(homeAttr.array, 1)); g.setAttribute('aUp', part(upAttr.array, 1));
      g.setAttribute('aId', new THREE.InstancedBufferAttribute(Float32Array.from({ length: b - a }, (_, i) => a + i), 1));
      const c = new THREE.InstancedMesh(g, crowdMat, b - a);
      c.instanceMatrix = part(crowd.instanceMatrix.array, 16); c.instanceColor = part(crowd.instanceColor.array, 3);
      c.computeBoundingSphere(); c.boundingSphere.radius += 2; // arms, towels and jumps
      crowdParts.push(c); bowl.add(c);
    }
    a = b;
  }
  let cardsWant = 0, towelWant = 0, flashK = 0, thinWant = 0;
  const fanCount = seatPositions.length;

  // O8: hand-held signs. About 330 fans hold a poster board on a stick (one instanced mesh, one draw call, ~4 tris each); the pictures are
  // cells of one canvas atlas (4 x 4 cells of 256 x 128, repainted with the home team's colors and city). Held low in front of the chest,
  // thrown up as the crowd's excitement rises (each sign has its own moment); upper-deck signs go with their fans in a blowout (O9).
  const SG_COLS = 4, SG_ROWS = 4, SG_W = 256, SG_H = 128;
  const sgC = document.createElement('canvas'); sgC.width = SG_COLS * SG_W; sgC.height = SG_ROWS * SG_H;
  const sgTex = new THREE.CanvasTexture(sgC);
  sgTex.colorSpace = THREE.SRGBColorSpace; sgTex.anisotropy = 4;
  const paintSigns = (h) => {
    const g = sgC.getContext('2d');
    const P = h.colors.primary, S = h.colors.secondary || '#f2f2f2', city = (h.city || 'HOME').toUpperCase(), nick = (h.name || 'TEAM').toUpperCase();
    const font = (px) => `700 ${px}px Oswald, "Saira Condensed", Impact, sans-serif`;
    const fit = (txt, cx, cy, w, hgt, fg) => { // one line of block letters shrunk to fit the cell
      let px = hgt; g.font = font(px);
      while (g.measureText(txt).width > w && px > 14) { px -= 4; g.font = font(px); }
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, cx, cy + px * 0.04);
    };
    // [background, text color, lines]
    const dark = (c) => new THREE.Color(c).getHSL({}).l < 0.5;
    const on = (bg) => (dark(bg) ? '#ffffff' : '#14161a');
    const defs = [
      ['#ffffff', P, ['DEFENSE']], ['#fff3a8', '#1b1d22', ["LET'S GO", nick]], ['#ffffff', P, ['#1']], 'fence',
      [P, on(P), [city]], [S, on(S), ['GO ' + nick]], ['#ffffff', '#c8201e', ['TOUCHDOWN']], ['#1b1d22', '#ffd23a', ['LOUDER']],
      ['#ffffff', P, ['HI MOM']], [P, on(P), ['WE BELIEVE']], ['#9fd3ff', '#10243d', ['RUN IT']], ['#ffffff', '#1b1d22', ['THROW IT']],
      [S, on(S), [city, 'FOREVER']], ['#ffffff', '#c8201e', ['BLITZ']], ['#2b6cb0', '#ffffff', ['MAKE SOME', 'NOISE']], ['#ffe14a', '#1b1d22', ['HOME', 'TURF']],
    ];
    defs.forEach((d, i) => {
      const x0 = (i % SG_COLS) * SG_W, y0 = Math.floor(i / SG_COLS) * SG_H;
      g.save(); g.beginPath(); g.rect(x0, y0, SG_W, SG_H); g.clip();
      if (d === 'fence') { // a big D and a picket fence: DE-FENCE
        g.fillStyle = '#ffffff'; g.fillRect(x0, y0, SG_W, SG_H);
        g.font = font(124); g.fillStyle = P; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('D', x0 + 62, y0 + 70);
        g.fillStyle = '#2a2d33';
        for (let k = 0; k < 5; k++) { const fx = x0 + 128 + k * 24; g.beginPath(); g.moveTo(fx, y0 + 30); g.lineTo(fx + 10, y0 + 18); g.lineTo(fx + 20, y0 + 30); g.lineTo(fx + 20, y0 + 112); g.lineTo(fx, y0 + 112); g.closePath(); g.fill(); }
        g.fillRect(x0 + 124, y0 + 52, 122, 9); g.fillRect(x0 + 124, y0 + 86, 122, 9);
      } else {
        g.fillStyle = d[0]; g.fillRect(x0, y0, SG_W, SG_H);
        g.strokeStyle = d[1]; g.lineWidth = 6; g.globalAlpha = 0.55; g.strokeRect(x0 + 5, y0 + 5, SG_W - 10, SG_H - 10); g.globalAlpha = 1;
        const lines = d[2], lh = (SG_H - 24) / lines.length;
        lines.forEach((t, k) => fit(t, x0 + SG_W / 2, y0 + 12 + lh * (k + 0.5), SG_W - 28, lh * 0.9, d[1]));
      }
      g.restore();
    });
    sgTex.needsUpdate = true;
  };
  const SG_SLOTS = 16;
  const sgPlane = new THREE.PlaneGeometry(1.3, 0.65).rotateY(Math.PI).translate(0, 0.55, -0.26); // faces the field (the fans' local -z)
  const sgStick = new THREE.PlaneGeometry(0.05, 0.9).translate(0, 0.0, -0.265);
  const sgTag = (g, stick) => { g.setAttribute('aStick', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(stick), 1)); return g; };
  const signGeo = mergeGeometries([sgTag(sgPlane, 0), sgTag(sgStick, 1)]);
  const signMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  signMat.onBeforeCompile = (sh) => {
    sh.uniforms.tSigns = { value: sgTex }; sh.uniforms.uTime = crowdUniforms.uTime; sh.uniforms.uExcite = crowdUniforms.uExcite; sh.uniforms.uThin = crowdUniforms.uThin; sh.uniforms.uOpen = crowdUniforms.uOpen;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uExcite; uniform float uThin; uniform float uOpen;\nattribute vec4 aRect; attribute vec2 aFan; attribute float aStick; varying vec2 vSg; varying float vStick;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSg = aRect.xy + uv * aRect.zw; vStick = aStick;
        float sh = fract(sin(aFan.x * 12.9898) * 43758.5453);         // the fan's own hash, as in the crowd shader
        float sr = fract(sh * 7.7);
        // Held low at the chest, thrown up as the crowd rises (each sign has its own moment), a little wave once up.
        float up = smoothstep(0.22 + 0.32 * sr, 0.5 + 0.32 * sr, uExcite);
        transformed.y += up * 0.62 + 0.05 * up * sin(uTime * (3.0 + 2.0 * sr) + sh * 40.0);
        transformed.x += sin(uTime * (1.3 + sh) + sh * 20.0) * 0.03 + up * sin(uTime * (2.5 + sr) + sh * 9.0) * 0.06 * (transformed.y);
        transformed *= 1.0 - aFan.y * smoothstep(0.0, 0.06, uThin * 0.8 - fract(sh * 23.7));
        transformed *= 1.0 - uOpen * step(abs(instanceMatrix[0][0]), abs(instanceMatrix[0][2])) * step(instanceMatrix[3].x, 0.0); // horseshoe: no fans at the open -x end
`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tSigns; varying vec2 vSg; varying float vStick;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= vStick > 0.5 ? vec3(0.42, 0.32, 0.22) : texture2D(tSigns, vSg).rgb;`);
  };
  const signPick = [];
  { let ss = 4242; const sr = () => ((ss = (ss * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < seatPositions.length; i++) {
      const r = seatPositions[i][4];
      const pr = r < 7 ? 0.039 : r > RIBBON_ROW ? 0.0155 : 0.0215; // thickest where the cameras look: the lower rows
      if (sr() < pr && signPick.length < 400) signPick.push([i, Math.floor(sr() * SG_SLOTS)]);
    } }
  const signs = new THREE.InstancedMesh(signGeo, signMat, Math.max(1, signPick.length));
  { const rect = new Float32Array(signPick.length * 4), fan = new Float32Array(signPick.length * 2), mm = new THREE.Matrix4();
    signPick.forEach(([fi, slot], k) => {
      crowd.getMatrixAt(fi, mm); signs.setMatrixAt(k, mm);
      rect.set([(slot % SG_COLS) / SG_COLS, 1 - (Math.floor(slot / SG_COLS) + 1) / SG_ROWS, 1 / SG_COLS, 1 / SG_ROWS], k * 4);
      fan.set([fi, seatPositions[fi][4] > RIBBON_ROW ? 1 : 0], k * 2);
    });
    signGeo.setAttribute('aRect', new THREE.InstancedBufferAttribute(rect, 4));
    signGeo.setAttribute('aFan', new THREE.InstancedBufferAttribute(fan, 2)); }
  signs.count = signPick.length;
  signs.frustumCulled = false;
  bowl.add(signs);

  // Light towers on the rim with emissive banks.
  const towerMat = new THREE.MeshLambertMaterial({ color: 0x555b66 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6dd });
  const towerGeos = [], lampGeos = [];
  const tx = WALL_X + backOff - 6, tz = WALL_Z + backOff - 2;
  for (const sx of [-1, -0.33, 0.33, 1]) for (const sz of [-1, 1]) {
    const x = sx * tx, z = sz * tz;
    towerGeos.push(box(0.8, 30, 0.8, x, topY + 15, z));
    const panel = box(9, 3.2, 0.6, x, topY + 31, z);
    panel.rotateY(0);
    lampGeos.push(panel);
  }
  group.add(new THREE.Mesh(mergeGeometries(towerGeos), towerMat));
  group.add(new THREE.Mesh(mergeGeometries(lampGeos), lampMat));
  // Glow around each lamp bank at dusk and night: one additive points draw, faded by setConditions.
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,250,235,1)'); grd.addColorStop(0.15, 'rgba(255,240,210,0.55)'); grd.addColorStop(1, 'rgba(255,230,200,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const glowPos = [];
  for (const sx of [-1, -0.33, 0.33, 1]) for (const sz of [-1, 1]) glowPos.push(sx * tx, topY + 31, sz * (tz - 0.6));
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
  const glow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ map: glowTex, size: 34, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  group.add(glow);

  // Goalposts (gooseneck) at both end lines.
  const postMat = new THREE.MeshLambertMaterial({ color: 0xf5d000, emissive: 0x332a00, transparent: true });
  const posts = [-1, 1].map((s) => {
    const postGeos = [];
    const ex = s * 60;
    const cyl = (r, h, x, y, z, rx = 0, rz = 0) => {
      const g = new THREE.CylinderGeometry(r, r, h, 8);
      if (rx) g.rotateX(rx);
      if (rz) g.rotateZ(rz);
      g.translate(x, y, z);
      return g;
    };
    postGeos.push(cyl(0.12, 3.0, ex + s * 2, 1.5, 0)); // base pole behind end line
    postGeos.push(cyl(0.1, 2, ex + s * 1, 3.1, 0, 0, Math.PI / 2)); // gooseneck arm
    postGeos.push(cyl(0.07, 6.17, ex, 3.33, 0, Math.PI / 2)); // crossbar along z
    for (const zz of [-3.08, 3.08]) postGeos.push(cyl(0.06, 11.7, ex, 3.33 + 5.85, zz)); // uprights
    postGeos.push(cyl(0.12, 0.25, ex, 3.2, 0)); // joint
    const m = new THREE.Mesh(mergeGeometries(postGeos), postMat.clone());
    m.castShadow = true;
    group.add(m);
    return m;
  });
  // O6: padded base of each goalpost's pole, in the home team's color (set in setTeams).
  const padMat = new THREE.MeshLambertMaterial({ color: 0x224488, vertexColors: true }); // BE9: vertex colors = scuffs
  const padBase = new THREE.Color(0x224488); let padWet = 0; // AQ7: soaked pads go darker in rain
  const paintPad = () => padMat.color.copy(padBase).multiplyScalar(1 - 0.38 * padWet);
  const padGeos = [];
  for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(0.2, 0.2, 1.9, 12, 8); g.translate(s * 62, 0.95, 0);
    // BE9: scuffs and dirt where players hit the pad: darker patches, most on the lower half and the side facing the field.
    const P = g.attributes.position, c = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i), a = Math.atan2(P.getZ(i), P.getX(i) - s * 62), n = Math.sin(a * 3 + y * 9 + s) * Math.sin(y * 17 + a * 2 + s * 4);
      const k = 1 - Math.max(0, n - 0.1) * 0.9 * (1.1 - y / 1.9) * (0.5 + 0.5 * Math.cos(a - (s > 0 ? Math.PI : 0)));
      c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = Math.max(0.35, k);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); padGeos.push(g); }
  group.add(new THREE.Mesh(mergeGeometries(padGeos), padMat));

  // T8 / T9: wind cloth. Rim flags (home / away colors alternating) and a streamer on each upright, one ShaderMaterial / one draw call.
  // Each cloth is a strip of 8 segments along the wind (aU = distance from the pole, aV = height share); the vertex shader lays it
  // downwind (hanging when calm) and ripples it. setWind(x, z) from renderer.setConditions.
  const windU = { uWind: { value: new THREE.Vector2(0, 0) }, uTime: { value: 0 }, uDim: { value: 1 } };
  const clothMat = new THREE.ShaderMaterial({
    uniforms: windU, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aPiv; attribute vec2 aUV; attribute vec3 aCol; uniform vec2 uWind; uniform float uTime, uDim; varying vec3 vC;
      void main() {
        float sp = length(uWind), k = clamp(sp / 6.0, 0.0, 1.0);
        vec2 wd = sp > 0.05 ? uWind / sp : vec2(1.0, 0.0);
        float u = aUV.x, v = aUV.y;
        float fl = sin(u * 2.4 - uTime * (4.0 + sp * 1.2) + aPiv.x * 0.7) * (0.12 + 0.35 * k) * u * (0.3 + 0.5 * k);
        vec3 p = aPiv + vec3(wd.x, 0.0, wd.y) * u * (0.12 + 0.88 * k) + vec3(0.0, -u * (1.0 - k) * 0.95 + v + fl * 0.5, 0.0) + vec3(-wd.y, 0.0, wd.x) * fl;
        vC = aCol * (0.55 + 0.45 * (1.0 - fl * 0.5)) * uDim;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }`,
  });
  const clothParts = [];
  const cloth = (x, y, z, len, hgt, c1, c2) => { // c2 = a stripe color for the outer half
    const S = 8, pos = [], piv = [], uv = [], cols = [], idx = [];
    for (let i = 0; i <= S; i++) for (const v of [0, -hgt]) {
      pos.push(0, 0, 0); piv.push(x, y, z); uv.push(len * i / S, v);
      const c = i >= S / 2 ? c2 : c1; cols.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < S; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPiv', new THREE.Float32BufferAttribute(piv, 3));
    g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx); clothParts.push(g);
  };
  let rimTop = 0, maxZ = 0, maxX = 0;
  for (const sp of seatPositions) { rimTop = Math.max(rimTop, sp[1]); maxZ = Math.max(maxZ, Math.abs(sp[2])); maxX = Math.max(maxX, Math.abs(sp[0])); }
  const flagPoles = [];
  const flagCols = [new THREE.Color(0x2a4fa8), new THREE.Color(0xf2f2f2), new THREE.Color(0xc0262d), new THREE.Color(0xf2f2f2)];
  let fi = 0;
  const flagAt = (x, z) => { const c = flagCols[fi++ % 4], c2 = flagCols[fi % 4]; flagPoles.push(box(0.12, 7, 0.12, x, rimTop + 2.5, z)); cloth(x, rimTop + 5.8, z, 4.2, 2.2, c, c2); };
  for (let x = -60; x <= 60; x += 20) { flagAt(x, maxZ + 1.5); flagAt(x, -(maxZ + 1.5)); }
  for (const z of [-20, 0, 20]) { flagAt(maxX + 1.5, z); flagAt(-(maxX + 1.5), z); }
  for (const sx of [-1, 1]) for (const zz of [-3.08, 3.08]) cloth(sx * 60, 15.0, zz, 3.0, 0.22, new THREE.Color(0xff7a00), new THREE.Color(0xffffff)); // T9 streamers on the upright tips
  const clothMesh = new THREE.Mesh(mergeGeometries(clothParts), clothMat);
  clothMesh.frustumCulled = false;
  group.add(clothMesh);
  group.add(new THREE.Mesh(mergeGeometries(flagPoles), new THREE.MeshLambertMaterial({ color: 0xb8bcc4 })));

  // Pylons at the end-zone corners: one instanced body + one lit cap (O6), 8 instances, so AQ8 can tilt each when a body brushes it.
  const PYL = [];
  for (const sx of [-60, -50, 50, 60]) for (const sz of [-1, 1]) PYL.push({ x: sx, z: sz * (HALF_WIDTH + 0.06), tx: 0, tz: 0 });
  const pylBody = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.6, 0.12).translate(0, 0.3, 0), new THREE.MeshLambertMaterial({ color: 0xff6a00, emissive: 0x401800 }), PYL.length);
  const tipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.5, 0.1) }); // the tip glows at night; kept just past 1 so the bloom only kisses it
  const pylTip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.1, 0.15).translate(0, 0.64, 0), tipMat, PYL.length);
  pylBody.frustumCulled = pylTip.frustumCulled = false;
  group.add(pylBody, pylTip);
  const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pa = new THREE.Vector3(), _pp = new THREE.Vector3(), _ps = new THREE.Vector3(1, 1, 1);
  let pylBodies = null, pylFrame = 0, pylDirty = true;
  const setPylons = () => PYL.forEach((q, i) => {
    const a = Math.hypot(q.tx, q.tz);
    if (a > 1e-4) _pq.setFromAxisAngle(_pa.set(q.tz / a, 0, -q.tx / a), a); else _pq.identity();
    _pm.compose(_pp.set(q.x, 0, q.z), _pq, _ps); pylBody.setMatrixAt(i, _pm); pylTip.setMatrixAt(i, _pm);
  });
  setPylons();
  // AQ8: a drawn body within 0.6 yd leans the pylon away (to ~0.55 rad); it eases back in about half a second.
  const pylonTick = (dt) => {
    for (const q of PYL) {
      let gx = 0, gz = 0;
      if (pylBodies) for (let i = 0; i < pylBodies.length; i++) {
        const d = pylBodies[i]; if (!d || d.frame !== pylFrame) continue;
        const dx = q.x - d.x, dz = q.z - d.z, r = Math.hypot(dx, dz);
        if (r < 0.6) { gx = dx / (r || 1) * 0.55; gz = dz / (r || 1) * 0.55; break; }
      }
      const k = Math.min(1, dt * (gx || gz ? 14 : 7));
      const nx = q.tx + (gx - q.tx) * k, nz = q.tz + (gz - q.tz) * k;
      if (Math.abs(nx - q.tx) + Math.abs(nz - q.tz) > 1e-5) pylDirty = true;
      q.tx = Math.abs(nx) < 1e-4 ? 0 : nx; q.tz = Math.abs(nz) < 1e-4 ? 0 : nz;
    }
    if (pylDirty) { pylDirty = false; setPylons(); pylBody.instanceMatrix.needsUpdate = pylTip.instanceMatrix.needsUpdate = true; }
  };
  const setTipLit = (k) => tipMat.color.setRGB(1, 0.5, 0.1).multiplyScalar(1 + 0.7 * k);

  // O2: mist in the bowl (cold / wet games under the lights): two soft drifting noise sheets at 1.1 and 2.7 yd, one draw call.
  const mistU = { uTime: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color(0.3, 0.34, 0.42) } };
  const mistGeo = (() => {
    const gs = [], lv = [];
    [1.1, 2.7].forEach((y, i) => { const g = new THREE.PlaneGeometry(190, 120); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); gs.push(g); lv.push(...Array(g.attributes.position.count).fill(i)); });
    const m = mergeGeometries(gs); m.setAttribute('aLv', new THREE.Float32BufferAttribute(lv, 1)); return m;
  })();
  const mist = new THREE.Mesh(mistGeo, new THREE.ShaderMaterial({
    uniforms: mistU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute float aLv; varying vec3 vW; varying float vL; void main() { vL = aLv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime, uK; uniform vec3 uCol; varying vec3 vW; varying float vL;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {
        vec2 p = vW.xz * (0.045 + 0.02 * vL) + vec2(uTime * (0.012 + 0.008 * vL), uTime * 0.005 * (1.0 + vL)) + vL * 11.0;
        float d = n(p) * 0.6 + n(p * 2.3 + 5.0) * 0.4;
        float a = smoothstep(0.3, 0.8, d) * uK * (vL < 0.5 ? 0.28 : 0.18);
        a *= smoothstep(95.0, 55.0, abs(vW.x)) * smoothstep(60.0, 32.0, abs(vW.z));
        a *= smoothstep(4.0, 22.0, distance(cameraPosition, vW)); // no veil right at the lens
        gl_FragColor = vec4(uCol, a);
      }`,
  }));
  mist.visible = false; mist.renderOrder = 2; mist.frustumCulled = false;
  group.add(mist);

  // O3: light-tower glare. When the camera looks toward a lamp bank a soft glow with a horizontal streak blooms over it (one
  // additive Points draw; sizes in pixels, colors <= ~0.6 so the bloom threshold is never crossed).
  const flareTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    let gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,248,230,0.9)'); gr.addColorStop(0.08, 'rgba(255,236,200,0.45)'); gr.addColorStop(0.4, 'rgba(255,225,190,0.1)'); gr.addColorStop(1, 'rgba(255,220,180,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.save(); g.translate(128, 128); g.scale(1, 0.035);
    gr = g.createRadialGradient(0, 0, 0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,245,225,0.55)'); gr.addColorStop(1, 'rgba(255,230,200,0)');
    g.fillStyle = gr; g.fillRect(-128, -128, 256, 256); g.restore();
    return new THREE.CanvasTexture(c);
  })();
  const flarePts = (() => {
    const pos = [];
    for (const sx of [-1, -0.33, 0.33, 1]) for (const sz of [-1, 1]) pos.push(sx * tx, topY + 31, sz * (tz - 0.6));
    return pos;
  })();
  const flareGeo = new THREE.BufferGeometry();
  flareGeo.setAttribute('position', new THREE.Float32BufferAttribute(flarePts, 3));
  const flareK = new Float32Array(flarePts.length / 3);
  flareGeo.setAttribute('aK', new THREE.BufferAttribute(flareK, 1));
  const flareU = { uTex: { value: flareTex }, uPx: { value: 400 } };
  const flare = new THREE.Points(flareGeo, new THREE.ShaderMaterial({
    uniforms: flareU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float aK; uniform float uPx; varying float vK; void main() { vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = aK > 0.001 ? min(uPx * (0.45 + 0.55 * aK), 480.0) : 0.0; }',
    fragmentShader: 'uniform sampler2D uTex; varying float vK; void main() { vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(t.rgb * t.a * vK * 0.7, 1.0); }',
  }));
  flare.frustumCulled = false; flare.visible = false;
  group.add(flare);

  // T13: rain sheets in the light cones: from each lamp bank toward the field two crossed sheets of falling additive streaks (one draw).
  const rainU = { uTime: { value: 0 }, uK: { value: 0 } };
  const rain = (() => {
    const pos = [], uvs = [], idx = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let b = 0; b < flarePts.length / 3; b++) {
      const P = new THREE.Vector3(flarePts[b * 3], flarePts[b * 3 + 1] - 1.5, flarePts[b * 3 + 2]);
      const T = new THREE.Vector3(P.x * 0.3, 0, P.z * 0.25), ax = T.clone().sub(P).normalize();
      const w1 = new THREE.Vector3().crossVectors(ax, up).normalize(), w2 = new THREE.Vector3().crossVectors(ax, w1).normalize();
      for (const w of [w1, w2]) {
        const o = pos.length / 3;
        for (const [pt, hw, v] of [[P, 3, 0], [T, 17, 1]]) for (const sg of [-1, 1]) { pos.push(pt.x + w.x * hw * sg, pt.y + w.y * hw * sg, pt.z + w.z * hw * sg); uvs.push(sg * 0.5 + 0.5, v); }
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: rainU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vU; varying vec3 vW; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uTime, uK; varying vec2 vU; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float c = vU.x * 40.0 + vW.x * 0.9 + vW.z * 1.1, col = floor(c), fc = fract(c);
          float y = vW.y * 0.12 + uTime * (1.6 + 1.2 * h(vec2(col, 1.0))) + h(vec2(col, 2.0)) * 20.0;
          float streak = smoothstep(0.7, 1.0, fract(y)) * step(0.5, h(vec2(col, 3.0))) * smoothstep(0.3, 0.45, fc) * smoothstep(0.7, 0.55, fc);
          float edge = pow(sin(vU.x * 3.14159), 3.0); float along = smoothstep(0.0, 0.25, vU.y) * (1.0 - vU.y * 0.55);
          // a sheet seen edge-on packs its streaks into one solid slab: fade it as it turns side-on to the camera
          vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); edge *= smoothstep(0.15, 0.6, abs(dot(N, normalize(cameraPosition - vW))));
          edge *= smoothstep(15.0, 40.0, distance(cameraPosition, vW)); // close to the lens a sheet is a fat white beam across the picture
          gl_FragColor = vec4(vec3(0.55, 0.58, 0.6) * streak * edge * along * uK, 1.0);
        }`,
    }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = 3; group.add(m); return m;
  })();
  let flareOn = 0;
  const _fw = new THREE.Vector3(), _fd = new THREE.Vector3();

  let boardKey = ''; // last live-scoreboard text (setBoardGame)
  // Video boards above each end.
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 1024; boardCanvas.height = 384;
  const boardTex = new THREE.CanvasTexture(boardCanvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  const boardMat = new THREE.MeshBasicMaterial({ map: boardTex });
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(36, 13.5), boardMat);
    b.position.set(s * (WALL_X + backOff + 2), topY + 14, 0);
    b.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(b);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 15, 38), towerMat);
    frame.position.set(s * (WALL_X + backOff + 2.6), topY + 14, 0);
    group.add(frame);
  }
  // AQ2: a small game clock (quarter + time) on each end wall, one merged mesh; repainted only when the text changes.
  const clkC = document.createElement('canvas'); clkC.width = 256; clkC.height = 80;
  const clkTex = new THREE.CanvasTexture(clkC); clkTex.colorSpace = THREE.SRGBColorSpace;
  let clkKey = '';
  const clkGeo = mergeGeometries([-1, 1].map((sg) => { const q = new THREE.PlaneGeometry(5, 1.56); q.rotateY(sg > 0 ? -Math.PI / 2 : Math.PI / 2); q.translate(sg * (WALL_X - 0.35), 1.7, 14); return q; }));
  group.add(new THREE.Mesh(clkGeo, new THREE.MeshBasicMaterial({ map: clkTex, toneMapped: false })));
  const paintClock = (q, clock) => {
    const key = q + '|' + clock; if (key === clkKey) return; clkKey = key;
    const g = clkC.getContext('2d');
    g.fillStyle = '#05070c'; g.fillRect(0, 0, 256, 80);
    g.textBaseline = 'middle'; g.textAlign = 'center';
    g.font = '800 44px "Saira Condensed", "Arial Narrow", sans-serif'; g.fillStyle = '#ffd34d'; g.fillText(q, 56, 42);
    g.fillStyle = '#ff5a3c'; g.fillText(clock || '', 170, 42);
    clkTex.needsUpdate = true;
  };
  function updateBoards(h, a, line = 'GRIDIRON 27') {
    boardKey = ''; // the next live update repaints over this
    const g = boardCanvas.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 384);
    grd.addColorStop(0, '#0a0f1e'); grd.addColorStop(1, '#151d38');
    g.fillStyle = grd; g.fillRect(0, 0, 1024, 384);
    drawLogo(g, h.logo, 170, 175, 120);
    drawLogo(g, a.logo, 854, 175, 120);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = '800 68px "Saira Condensed", "Arial Narrow", sans-serif';
    g.fillText('VS', 512, 200);
    g.font = '700 42px "Saira Condensed", "Arial Narrow", sans-serif';
    g.fillStyle = '#ffd34d';
    g.fillText(line, 512, 340);
    boardTex.needsUpdate = true;
  }
  // O4: the last play on a mini field (the cheap honest replay): both end zones in team color, yard ticks, a curved arrow from where the
  // play started to where it ended (dashed for a pass).
  function miniField(g, h, a, L) {
    const X0 = 112, X1 = 912, Y0 = 322, Y1 = 372, px = (x) => X0 + (x + 60) / 120 * (X1 - X0), pz = (z) => (Y0 + Y1) / 2 + z / 26.67 * (Y1 - Y0) / 2;
    g.fillStyle = '#1f5a2c'; g.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
    g.fillStyle = h.colors.primary; g.fillRect(px(-60), Y0, px(-50) - px(-60), Y1 - Y0);
    g.fillStyle = a.colors.primary; g.fillRect(px(50), Y0, px(60) - px(50), Y1 - Y0);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let x = -50; x <= 50; x += 10) g.fillRect(px(x) - 1, Y0, 2, Y1 - Y0);
    const tc = (L.off === 0 ? h : a).colors, x0 = px(L.x0), x1 = px(L.x1), zc = pz(L.z), ym = (Y0 + Y1) / 2;
    g.strokeStyle = '#ffd34d'; g.fillStyle = '#ffd34d'; g.lineWidth = 5; g.lineCap = 'round';
    if (L.pass) g.setLineDash([9, 7]);
    g.beginPath(); g.moveTo(x0, ym); g.quadraticCurveTo((x0 + x1) / 2, L.pass ? Y0 - 8 : (ym + zc) / 2, x1, zc); g.stroke();
    g.setLineDash([]);
    const dx = Math.sign(x1 - x0) || 1;
    g.beginPath(); g.moveTo(x1 + dx * 9, zc); g.lineTo(x1 - dx * 5, zc - 8); g.lineTo(x1 - dx * 5, zc + 8); g.closePath(); g.fill();
    g.fillStyle = tc.primary; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.arc(x0, ym, 6, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  const setBoardText = (h, a, text) => updateBoards(h, a, text);

  /**
   * Live scoreboard: { score: [h, a], q, clock, down, flash } — logos with scores, quarter and clock, down and
   * distance, or a big flash ("TOUCHDOWN") in the scoring team's color. Repaints only when the text changes.
   */
  const setBoardGame = (h, a, info) => {
    const L = info.last, lk = L ? [Math.round(L.x0), Math.round(L.x1), Math.round(L.z)].join() : '';
    const key = [info.score, info.q, info.clock, info.down, info.flash?.text, lk].join('|');
    if (key === boardKey) return;
    // The ribbon boards flash with the video board (TOUCHDOWN, FIELD GOAL…) in the scoring team's color; 3rd / 4th down has its own.
    const want = info.flash ? info.flash.text : info.third ? 'third' : '';
    if (want !== ribbonKey) paintRibbon(h, a, info.flash || null, !!info.third && !info.flash);
    boardKey = key; paintClock(info.q, info.clock);
    const g = boardCanvas.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 384);
    grd.addColorStop(0, '#0a0f1e'); grd.addColorStop(1, '#151d38');
    g.fillStyle = grd; g.fillRect(0, 0, 1024, 384);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (info.flash) {
      g.fillStyle = info.flash.color; g.fillRect(0, 0, 1024, 384);
      // stripes and repeated words: a shot that catches only the board's edge saw a plain orange slab
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let x = -384; x < 1024; x += 128) { g.beginPath(); g.moveTo(x, 384); g.lineTo(x + 384, 0); g.lineTo(x + 448, 0); g.lineTo(x + 64, 384); g.fill(); }
      g.fillRect(0, 0, 1024, 78); g.fillRect(0, 306, 1024, 78);
      g.fillStyle = '#fff'; g.font = '800 46px "Saira Condensed", "Arial Narrow", sans-serif';
      const row = Array(6).fill(info.flash.text).join('     ');
      g.fillText(row, 512, 40); g.fillText(row, 512, 346);
      g.font = '900 150px "Saira Condensed", "Arial Narrow", sans-serif';
      g.fillText(info.flash.text, 512, 192, 980);
      boardTex.needsUpdate = true;
      return;
    }
    drawLogo(g, a.logo, 130, 150, 95);
    drawLogo(g, h.logo, 894, 150, 95);
    g.fillStyle = '#fff'; g.font = '900 150px "Saira Condensed", "Arial Narrow", sans-serif';
    g.fillText(String(info.score[1]), 330, 160); g.fillText(String(info.score[0]), 694, 160);
    g.font = '800 54px "Saira Condensed", "Arial Narrow", sans-serif'; g.fillStyle = '#ffd34d';
    g.fillText(info.q, 512, 110); g.fillStyle = '#fff'; g.fillText(info.clock, 512, 190);
    g.font = '700 46px "Saira Condensed", "Arial Narrow", sans-serif'; g.fillStyle = '#9fb3d9';
    g.fillText(`${a.abbr}        ${h.abbr}`, 512, L ? 255 : 290);
    g.fillStyle = '#ffd34d'; g.fillText(info.down || '', 512, L ? 300 : 345);
    if (L) miniField(g, h, a, L);
    boardTex.needsUpdate = true;
  };

  // O10: three bowls: classic oval, horseshoe (the -x end open: stands, fans and ribbon there are skipped by draw range / shader), steep
  // (the whole bowl stretched 30% taller, same footprint). team.stadium.bowl picks one, else by team index. O11: dome roof = ceiling cap.
  const BOWLS = ['oval', 'horseshoe', 'steep'];
  const bowlOf = (h) => (BOWLS.includes(h.stadium?.bowl) ? h.stadium.bowl : ['oval', 'horseshoe', 'oval', 'steep', 'oval', 'horseshoe'][(((h.id ?? 0) % 6) + 6) % 6]);
  let bowlNow = '';
  const setBowl = (h, opts = {}) => {
    const kind = bowlOf(h), isDome = !opts.neutral && h.stadium?.roof === 'dome';
    if (kind !== bowlNow) {
      bowlNow = kind;
      stands.geometry.setDrawRange(0, kind === 'horseshoe' ? standOpen : Infinity);
      ribbonMesh.geometry.setDrawRange(0, kind === 'horseshoe' ? ribbonOpen : Infinity);
      crowdUniforms.uOpen.value = kind === 'horseshoe' ? 1 : 0;
      bowl.scale.y = kind === 'steep' ? 1.3 : 1; bowl.position.y = kind === 'steep' ? -0.3 * WALL_H : 0;
    }
    dome.visible = isDome; uShade.value = isDome ? 0 : shadeK; concMesh.geometry.setDrawRange(0, kind === 'horseshoe' ? ribbonOpen : Infinity); rimBanner.geometry.setDrawRange(0, kind === 'horseshoe' ? rimBanner.userData.endIdx * 3 : Infinity); skyline.visible = !isDome; openEnd.visible = kind === 'horseshoe' && !isDome; tunnels[0].visible = kind !== 'horseshoe' || isDome;
  };
  setTeams(home, away);
  fillCrowdColors(home, away);
  paintRibbon(home, away);
  setBowl(home, {});

  let time = 0;
  // Snow cover: a white, slightly patchy layer over the field (shown in snow games).
  const snowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
    // Soft drifts (big faint blue-grey shadows, wrapped so the tile repeats cleanly) and fine grain: powder, not polka dots.
    // Cosmetic only, not sim randomness.
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * 256, y = Math.random() * 256, r = 18 + Math.random() * 46, a = 0.04 + Math.random() * 0.07;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, `rgba(160,178,200,${a.toFixed(3)})`); gr.addColorStop(1, 'rgba(160,178,200,0)');
        g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = Math.random() < 0.5 ? `rgba(140,160,185,${(Math.random() * 0.18).toFixed(2)})` : `rgba(255,255,255,${(Math.random() * 0.6).toFixed(2)})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(10, 5);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  // Worn snow (Dec 2026, the owner's snow reference): an alpha mask over the field that players' feet clear as they run, so paths
  // and footprints of grass show through (white = snow, black = cleared). WEAR_PX pixels per yard.
  const WEAR_PX = 8, wearC = document.createElement('canvas');
  wearC.width = Math.round(FX * 2 * WEAR_PX); wearC.height = Math.round(FZ * 2 * WEAR_PX);
  const wearG = wearC.getContext('2d');
  const wearTex = new THREE.CanvasTexture(wearC);
  // O15: the grounds crew has brushed the painted lines: the snow's alpha is low along every yard line, hash mark, goal line and
  // sideline (a strip of grass about a yard wide), so the lines read through a snowed-in field.
  const brushLines = () => {
    const X = (x) => (x + FX) * WEAR_PX, Z = (z) => (z + FZ) * WEAR_PX, HZ = 3.08, HW = 26.67;
    wearG.fillStyle = '#000'; // down to the grass: white paint on a green strip is what reads against white snow
    for (let x = -50; x <= 50; x += 5) { const w = Math.abs(x) === 50 ? 1.35 : 1.05; wearG.fillRect(X(x) - (w * WEAR_PX) / 2, Z(-HW), w * WEAR_PX, HW * 2 * WEAR_PX); }
    for (let x = -49; x <= 49; x++) {
      if (x % 5 === 0) continue;
      for (const zc of [-HZ, HZ, -(HW - 0.66), HW - 0.66]) wearG.fillRect(X(x) - 0.12 * WEAR_PX, Z(zc) - 0.42 * WEAR_PX, 0.24 * WEAR_PX, 0.84 * WEAR_PX);
    }
    // ...and the yard numbers, digit by digit (same places as fieldTexture.js).
    wearG.save(); wearG.font = `700 ${2.2 * WEAR_PX}px "Saira Condensed", "Arial Narrow", sans-serif`; wearG.textAlign = 'center'; wearG.textBaseline = 'middle';
    wearG.strokeStyle = wearG.fillStyle; wearG.lineWidth = 0.3 * WEAR_PX;
    for (let x = -40; x <= 40; x += 10) for (const side of [-1, 1]) {
      wearG.save(); wearG.translate(X(x), Z(side * (HW - 10))); wearG.rotate(side > 0 ? 0 : Math.PI);
      [...String(50 - Math.abs(x))].forEach((d, i) => { const at = (i ? 0.95 : -0.95) * WEAR_PX; wearG.strokeText(d, at, 0); wearG.fillText(d, at, 0); });
      wearG.restore();
    }
    wearG.restore();
    // the 2-yd white border: sidelines and end lines (the paint is a solid band there)
    wearG.fillRect(X(-62), Z(-HW - 2), 124 * WEAR_PX, 2 * WEAR_PX); wearG.fillRect(X(-62), Z(HW), 124 * WEAR_PX, 2 * WEAR_PX);
    wearG.fillRect(X(-62), Z(-HW - 2), 2 * WEAR_PX, (HW * 2 + 4) * WEAR_PX); wearG.fillRect(X(60), Z(-HW - 2), 2 * WEAR_PX, (HW * 2 + 4) * WEAR_PX);
  };
  const clearWear = () => { wearG.globalCompositeOperation = 'source-over'; wearG.fillStyle = '#fff'; wearG.fillRect(0, 0, wearC.width, wearC.height); brushLines(); wearTex.needsUpdate = true; };
  clearWear();
  let wearDirty = false, wearT = 0;
  const snow = new THREE.Mesh(new THREE.PlaneGeometry(FX * 2, FZ * 2), new THREE.MeshLambertMaterial({ map: snowTex, alphaMap: wearTex, transparent: true, opacity: 0.32, depthWrite: false }));
  snow.rotation.x = -Math.PI / 2;
  snow.position.y = 0.006; // under the line-of-scrimmage / first-down lines
  snow.receiveShadow = true;
  snow.visible = false;
  group.add(snow);

  const sideline = buildSideline(group);

  let dim = 1;
  const seatBase = standMat.color.clone();
  const applyDim = () => { const lit = dim * (dim >= 1 ? 1.8 : 1); /* daylight bounces around the bowl */ standMat.color.copy(seatBase).multiplyScalar(lit); crowdMat.color.setScalar(lit); signMat.color.setScalar(lit); windU.uDim.value = Math.max(0.35, dim); uStandDim.value = dim; suiteMat.color.setRGB(0.58 + (1 - dim) * 1.2, 0.6 + (1 - dim) * 1.1, 0.66 + (1 - dim) * 0.85); skylineMat.opacity = 0.3 + 0.7 * Math.min(1, (1 - dim) / 0.3); openEnd.userData.backMat.opacity = skylineMat.opacity; };
  return {
    group, get shade() { return uShade.value; },
    // Where the video boards hang (x = ±boardX, y = boardY, z = 0): the timeout cutaway frames one (renderer.boardShot).
    boardX: WALL_X + backOff + 2, boardY: topY + 14, endLineX: 60,
    sky: skyUniforms,
    lampMat,
    glow,
    snow,
    setTeams: (h, a, opts) => {
      setTeams(h, a, opts); fillCrowdColors(h, a); paintSigns(h); paintRibbon(h, a); sideline.setTeams(h, a);
      pressBandMat.color.set(h.colors.primary);
      padBase.set(h.colors.primary); paintPad(); paintBanners(h);
      // Seats: the stadium creator's color, else a dark tint of the home color.
      if (h.stadium?.seats && !opts?.neutral) standMat.color.set(h.stadium.seats).multiplyScalar(0.85);
      else standMat.color.set(0x3a3f4a).lerp(new THREE.Color(h.colors.primary), 0.35).multiplyScalar(0.85);
      seatBase.copy(standMat.color); applyDim();
      setBowl(h, opts);
    },
    /** Under the lights the field is lit and the bowl around it falls off (1 = day, ~0.6 = night). */
    setDim(k) { dim = k; applyDim(); },
    setPool(k) { uPool.value = k; },
    /** AQ8: the drawn body rows (players.drawnAt) and their frame number, read by the pylon lean in update(). */
    setBodies(da, fr) { pylBodies = da; pylFrame = fr; },
    /** Night atmosphere: mist (0..1: cold / wet games under the lights), glare (0..1 lamp flare), pylon tip lit, cloud shadows (0..1, by day). */
    setAtmos({ mist: m = 0, glare = 0, lit = 0, clouds = 0, rain: rn = 0, shade = 0 } = {}) {
      shadeK = shade; uShade.value = dome.visible ? 0 : shadeK; concMat.color.setRGB(1, 0.72, 0.38).multiplyScalar(lit); concMesh.visible = lit > 0.05;
      mistU.uK.value = m; mist.visible = m > 0.01;
      rainU.uK.value = 0.45 * rn; rain.visible = rn > 0.01; // T13
      flareOn = glare; flare.visible = glare > 0.01;
      setTipLit(lit); uCloudSh.value.x = clouds;
    },
    /** Per frame: the flare of each lamp bank follows how squarely the camera looks at it. */
    flare(cam) {
      if (flareOn <= 0.01) return;
      cam.getWorldDirection(_fw);
      for (let i = 0; i < flareK.length; i++) {
        _fd.set(flarePts[i * 3], flarePts[i * 3 + 1], flarePts[i * 3 + 2]).sub(cam.position);
        const dist = _fd.length(); _fd.multiplyScalar(1 / dist);
        const c = _fd.dot(_fw);
        flareK[i] = flareOn * Math.min(1, Math.max(0, (c - 0.82) / 0.17) ** 1.5) * Math.min(1, dist / 40);
      }
      flareGeo.attributes.aK.needsUpdate = true;
      const h = cam.userData.drawH || 720;
      flareU.uPx.value = 0.5 * h;
    },
    /** Surface + weather for the wear look: artificial turf wears lightly (scuffs), rain / snow mud makes it dark and wet. */
    /** O14: puddles on / off (k 0..1) and the sky color they mirror. Built once, on the first wet game. */
    setPuddles(k, sky) { padWet = k; paintPad(); uSeatWet.value = k; if (k > 0 && !pdBuilt) buildPuddles(); uPud.value = k; if (sky) uPudSky.value.copy(sky); },
    /** O14: how much standing water is at world (x, z), 0..1 (0 when it's dry); the splash code asks. */
    puddleAt(x, z) {
      if (uPud.value <= 0 || !pdBuilt || Math.abs(z) > 26.6 || Math.abs(x) > 59) return 0;
      const i = Math.min(PD_W - 1, Math.max(0, Math.floor((x + FX) * PD_PX))), j = Math.min(PD_H - 1, Math.max(0, Math.floor((z + FZ) * PD_PX)));
      const t = Math.min(1, Math.max(0, (pdVal[j * PD_W + i] - PUD_LO) / (PUD_HI - PUD_LO)));
      return t * t * (3 - 2 * t) * uPud.value;
    },
    setTurfSurface(surface, wet) { const art = surface === 'turf' ? 1 : 0; uWearK.value.set(art ? 0.35 : 1, art, wet ? 1 : 0, 0); },
    /** Wear at world (x, z): r = radius (yd), k = trample (0..1), d = divot amount (0..1). Strokes add up. */
    wearTurf(x, z, r = 0.8, k = 0.03, d = 0) {
      const px = (x + FX) * TW_PX, py = (z + FZ) * TW_PX, rr = Math.max(1.5, r * TW_PX);
      if (px < -rr || py < -rr || px > twC.width + rr || py > twC.height + rr) return;
      twG.globalCompositeOperation = 'lighter';
      const g = twG.createRadialGradient(px, py, 0, px, py, rr);
      g.addColorStop(0, `rgba(${Math.round(255 * k)},${Math.round(255 * d)},0,1)`); g.addColorStop(1, 'rgba(0,0,0,1)');
      twG.fillStyle = g; twG.fillRect(px - rr, py - rr, rr * 2, rr * 2);
      twDirty = true;
    },
    clearTurfWear,
    turfWearCanvas: twC,
    setBoardText,
    setBoardGame,
    /** Snow depth 0..1 over a snow game (main.js, by game time): a thin dusting to a nearly white field. */
    setSnowDepth(k) { snow.material.opacity = 0.3 + 0.45 * Math.max(0, Math.min(1, k)); }, // never so white the paint is lost
    /** A foot (or a body on the ground: bigger r) clears a little snow at world (x, z); k = how much (0..1). */
    wearSnow(x, z, r = 0.3, k = 0.12) {
      if (!snow.visible) return;
      // Plane uv: x along +x, v up = -z (the plane is rotated -90 deg about x), canvas y = 1 - v.
      const px = (x + FX) * WEAR_PX, py = (z + FZ) * WEAR_PX, rr = Math.max(1.5, r * WEAR_PX);
      const g = wearG.createRadialGradient(px, py, 0, px, py, rr);
      g.addColorStop(0, `rgba(0,0,0,${k})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      wearG.fillStyle = g; wearG.fillRect(px - rr, py - rr, rr * 2, rr * 2);
      wearDirty = true;
    },
    clearSnowWear: clearWear,
    snowWearCanvas: wearC,
    setCold(on) {
      sideline.setCold(on); snowbanks.visible = !!on && skyline.visible; rimSnow.visible = !!on && skyline.visible;
      crowdUniforms.uWinter.value = on ? 1 : 0;
      if (!!on !== winter) { winter = !!on; if (lastH) fillCrowdColors(lastH, lastA); }
    },
    update(dt, excitement, scale = 600) {
      time += dt;
      mistU.uTime.value = time; uCloudSh.value.y = time;
      if (twDirty && (twT += dt) > 0.4) { twT = 0; twDirty = false; twTex.needsUpdate = true; } // ~2.5 uploads a second
      if (wearDirty && (wearT += dt) > 0.25) { wearT = 0; wearDirty = false; wearTex.needsUpdate = true; } // re-upload ~4x a second
      sideline.update(dt, scale, excitement);
      airship.visible = flashK === 0 && skyline.visible;
      if (airship.visible) { const a = time * 0.012; airship.position.set(Math.cos(a) * 190, 105, Math.sin(a) * 150); airship.rotation.y = -a - Math.PI / 2; }
      crowdUniforms.uTime.value = time; windU.uTime.value = time;
      ribbonTex.offset.x = (time * 0.04) % 1; ledTex.offset.x = (-time * 0.06) % 1;
      drumTick(time, crowdUniforms.uExcite.value);
      rainU.uTime.value = time; pylonTick(dt);
      crowdUniforms.uExcite.value += (excitement - crowdUniforms.uExcite.value) * Math.min(1, dt * 3);
      if (crowdUniforms.uWave.value.w > 0) { // the ripple spreads (about 3 s across the bowl) and fades
        const w = crowdUniforms.uWave.value; w.z += dt / 3.2; w.w = Math.max(0, w.w - dt / 4.5);
      }
      crowdUniforms.uThin.value += (thinWant - crowdUniforms.uThin.value) * Math.min(1, dt * 0.4);
      for (const n of nets) netBulge(n, dt);
      crowdUniforms.uCards.value = cardsWant; crowdUniforms.uTowel.value += (Math.max(towelWant, cardsWant) - crowdUniforms.uTowel.value) * Math.min(1, dt * 1.5);
      // Flashes: a trickle under the lights, a storm when the place goes wild (~flashBase .. ~70 a second over the bowl).
      const ex = crowdUniforms.uExcite.value;
      const perSec = flashK * (4 + 70 * Math.max(0, ex - 0.45) ** 2 / 0.3);
      crowdUniforms.uFlash.value = flashK > 0 ? perSec / (12 * Math.max(1, fanCount)) : 0;
      crowdUniforms.uPhone.value = flashK * Math.max(0, 1 - ex / 0.4); // quiet moments only (a calm crowd under the lights)
    },
    /** Camera flashes in the crowd: 0 by day, 1 at night (dusk ~0.5); scaled by the crowd's excitement each frame. */
    setFlashes(k) { flashK = k; },
    /** A ripple through the stands from (x, z) in yards (a score at that end). */
    /** T1: where the ball is (world x / z): fans' heads follow it. */
    setWind(x, z) { windU.uWind.value.set(x, z); sideline.setWind(x, z); },
    setBall(x, z) { crowdUniforms.uBall.value.set(x, z); },
    crowdWave(x, z = 0) { crowdUniforms.uWave.value.set(x, z, 0, 1); },
    /** Rally towels out (1) or away (0): eased, fans join in one by one. */
    setTowels(k) { towelWant = k; },
    setCards(on) { cardsWant = on ? 1 : 0; },
    /** The goalpost and net of an end the camera is behind are hidden. */
    fadePosts(camX) {
      [-1, 1].forEach((s, i) => { const see = camX * s > 56; posts[i].visible = !see; nets[i].visible = !see; }); // a yard from the lens even a faded upright is a fat yellow bar down the play
    },
    /** The kicked ball hit the net at that end (sg = sign of x) at height y / across z (world yards). */
    netHit(sg, y, z) { const m = nets[sg > 0 ? 1 : 0]; m.userData.hit = { y: y - 3.3, z, t: 0 }; },
    /** O9: the upper deck thins out in a late blowout (0 = full .. 1 = most of the deck has gone home); eased. */
    setBlowout(k) { thinWant = k; },
    turfGrade,
    setLite(on) { for (const c of crowdParts) c.count = Math.ceil(c.instanceMatrix.count * (on ? (globalThis.g27Phone ? 0.35 : 0.5) : 1)); },
    get thin() { return crowdUniforms.uThin.value; }, // dev check
    get signCount() { return signs.count; },
  };
}
