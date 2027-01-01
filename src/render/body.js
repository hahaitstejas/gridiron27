import * as THREE from 'three';
import fabricUrl from '../assets/fabric_normal.jpg'; // ambientCG Fabric030 normal map (CC0), see CREDITS.md

// One smooth, skinned football-player body (torso over shoulder pads, pelvis, arms with gloves, legs with socks),
// drawn for every player with a single InstancedMesh. Each instance is skinned on the GPU from a float texture of
// bone matrices (one row per instance), so elbows, knees, the waist and the shoulders bend as one surface instead of
// separate capsules meeting at the joints. Uniform colors, the jersey number and the name on the back come from the
// same texture (no per-part draw calls).
//
// Bind pose = PlayerRenderer's pose with every angle 0, height scale 1 and width 1 (standing straight, arms hanging).
// Bones (texture columns b*4 .. b*4+3):
export const BONE = { hips: 0, chest: 1, head: 2, shL: 3, shR: 4, elL: 5, elR: 6, hipL: 7, hipR: 8, kneeL: 9, kneeR: 10, footL: 11, footR: 12,
  clavL: 13, clavR: 14, spine: 15, neck: 16, handL: 17, handR: 18, toeL: 19, toeR: 20 }; // the last 8 ride on the first 13 (falls: ragdoll.js)
export const BONES = 21;
export const COL_PARAMS = 84; // (width, limb thickness, chest depth, shoulder-pad width)
export const COL_COLORS = 85; // 9 region colors
export const COL_NUMBER = 94; // (atlas cell x, cell y, name row, show number)
export const COL_NUMCOL = 95; // number color
export const COL_FLAGS = 96; // (officials' stripes, lineman bulk 0..1, shoulder pads 0..1, face photo)
export const COL_GEAR = 97; // elbow pad (r, g, b, on 0/1)
export const COL_OCC = 98; // 4 occluder spheres (world x, y, z, radius; radius 0 = none): the nearest neighbours' chests and hips
export const COL_LOOK = 102; // (eye black 0/1, stain amount, mud 0/1, times-down growth 0..1)
export const COL_GLOVE = 103; // (palm r, g, b, flags: 1 = palm patch, 2 = taped fingers, 3 = both)
export const COL_FLEX = 104; // 3 texels of joint bend (players.js `flex`, 0..1): (elbow L, R, knee L, R), (hip L, R, chest lean, -), (arm raise L, R, fingers closed L, R)
export const COL_STYLE = 107; // (arm-sleeve pattern color r, g, b; pattern 0 none / 1 rings / 2 length stripe)
export const COL_STYLE2 = 108; // (slide / dive grass stain 0..1, side -1 / +1 of the body (bind x), jersey hem untucked 0..1 (J9), snow stuck on the back 0..1 (J13))
export const COL_STYLE3 = 109; // (cleat accent r, g, b; flags: 1 = white tape over the cleat, 2 = hand-warmer pouch (shown in snow games))
export const COL_STYLE4 = 110; // (flags: 1 sagging socks, (2 was the neck roll), 4 knee braces, 8 rib protector, 16 folded-over sock top; rib side -1 / +1 (bind x); wrist tape 0 plain / 1 pencil marks / 2 double band / 3 black; -)
export const COL_STYLE5 = 111; // (bicep band r, g, b (0 = none); torn sleeve edge 0..1 after many falls)
export const COL_STYLE6 = 112; // per frame: (jersey hem flap 0..1 by speed on skill players, blink 0 / 1, -, animation clock for the flap phase)
export const COL_OUTLINE = 113; // the uniform's number outline (r, g, b, 1 = it has one)
export const TEX_W = 114;
// Uniform regions (vertex attribute) → color texel.
export const REGION = { jersey: 0, sleeve: 1, pants: 2, stripe: 3, socks: 4, skin: 5, forearm: 6, gloves: 7, shoe: 8 };

// Bind-pose joint positions (yards) for width w: kept in sync with PlayerRenderer.drawPlayer's frames.
// Procedural defaults; applySkeleton() replaces them with the MakeHuman body's (src/assets/human.json) at boot.
export const BIND = { spineY: 0, hipH: 1.0, hipX: 0.125, thigh: 0.48, shin: 0.47, torso: 0.66, shX: 0.27, shY: 0.66 * 0.84, shZ: 0, upper: 0.34, fore: 0.32, headY: 0.86, headZ: 0.02, helmY: 0, helmZ: 0,
  spine2Y: 0.3, neckY: 0.7, neckZ: 0, clavX: 0.03, clavY: 0.57, clavZ: 0, ballY: -0.05, ballZ: 0.16 };
/** Use a body's skeleton (yards). Everything that poses or skins players reads BIND, so this is the one switch. */
export function applySkeleton(sk) { Object.assign(BIND, sk); }
/** Bind-space origin of bone b for width w (the bind pose has no rotations, so bind = a translation). */
export function bindOrigin(b, w, out) {
  const B = BIND, shY = B.hipH + B.shY;
  switch (b) {
    // The trunk's frames (and the neck and collarbones) are all "the trunk, turned at a pivot": their origin is the hips.
    case BONE.hips: case BONE.chest: case BONE.spine: case BONE.neck: case BONE.clavL: case BONE.clavR: return out.set(0, B.hipH, 0);
    case BONE.handL: case BONE.handR: return out.set((b === BONE.handL ? -1 : 1) * B.shX * w, shY - B.upper - B.fore, B.shZ);
    case BONE.head: return out.set(0, B.hipH + B.headY, B.headZ);
    case BONE.shL: case BONE.shR: return out.set((b === BONE.shL ? -1 : 1) * B.shX * w, shY, B.shZ);
    case BONE.elL: case BONE.elR: return out.set((b === BONE.elL ? -1 : 1) * B.shX * w, shY - B.upper, B.shZ);
    case BONE.hipL: case BONE.hipR: return out.set((b === BONE.hipL ? -1 : 1) * B.hipX * w, B.hipH, 0);
    case BONE.kneeL: case BONE.kneeR: return out.set((b === BONE.kneeL ? -1 : 1) * B.hipX * w, B.hipH - B.thigh, B.kneeZ ?? 0);
    default: return out.set((b === BONE.footL || b === BONE.toeL ? -1 : 1) * B.hipX * w, B.hipH - B.thigh - B.shin - 0.01, B.footZ ?? 0.06);
  }
}

// ---------- geometry ----------
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Vertex kinds (how a player's build reshapes the bind mesh in the shader): 0 chest (x by width, z by chest depth),
// 1 limb (axis x by width, radius by limb thickness), 3 pelvis (x and z by width).
const KIND_CHEST = 0, KIND_LIMB = 1, KIND_PELVIS = 3;

/**
 * A tube of horizontal elliptical rings along bind-space y. rings: [{ y, rx, rz, cz? }] from top to bottom (or bottom
 * to top); f(y, angle) → { a, b, w, region } picks the two bones and weight (w on a) and the uniform region.
 * n = segments around; exp = superellipse exponent (2 = ellipse, higher = boxier, for the chest).
 */
function tube(out, cx, rings, n, f, kind, { exp = 2, capTop = true, capBottom = true, bodyUv = null, flatSide = 0 } = {}) {
  const base = out.pos.length / 3;
  const pw = 2 / exp;
  // A ring marked split is emitted twice (same place, the region above / below it), so uniform seams are clean lines.
  const desc = rings.length > 1 && rings[rings.length - 1].y < rings[0].y;
  rings = rings.flatMap((R) => (R.split ? (desc ? [{ ...R, ry: 1 }, { ...R, ry: -1 }] : [{ ...R, ry: -1 }, { ...R, ry: 1 }]) : [R]));
  for (let r = 0; r < rings.length; r++) {
    const R = rings[r];
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2; // 0 = front (+z), increasing toward +x
      const s = Math.sin(a), c = Math.cos(a);
      const sx = Math.sign(s) * Math.pow(Math.abs(s), pw), sz = Math.sign(c) * Math.pow(Math.abs(c), pw);
      // flatSide: flatten the inner face of a limb a little (thighs against each other read less like pipes).
      const inner = flatSide ? Math.max(0, -s * Math.sign(cx || 1)) : 0;
      const x = cx + sx * R.rx * (1 - inner * flatSide), z = (R.cz || 0) + sz * R.rz, y = R.y;
      out.pos.push(x, y, z);
      out.axis.push(cx, y, R.cz || 0);
      const wt = f(y, a, s);
      const region = R.ry ? f(y + R.ry * 0.002, a, s).region : wt.region;
      out.skin.push(wt.a, wt.b, wt.w, region);
      out.kind.push(kind);
      out.uv.push(k / n * (R.rx + R.rz) * 9, y * 9);
      out.body.push(bodyUv ? bodyUv(y, a)[0] : -1, bodyUv ? bodyUv(y, a)[1] : -1);
    }
  }
  const row = n + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let k = 0; k < n; k++) {
      const i0 = base + r * row + k, i1 = i0 + 1, j0 = i0 + row, j1 = j0 + 1;
      // Rings run top to bottom or bottom to top: wind so the faces point outward either way.
      if (rings[r + 1].y < rings[r].y) out.idx.push(i0, j0, i1, i1, j0, j1);
      else out.idx.push(i0, i1, j0, i1, j1, j0);
    }
  }
  const cap = (r, top) => {
    const R = rings[r];
    const ci = out.pos.length / 3;
    const dir = rings.length > 1 ? Math.sign(R.y - rings[r === 0 ? 1 : r - 1].y) : 1;
    const y = R.y + dir * Math.min(R.rx, R.rz) * 0.6;
    out.pos.push(cx, y, R.cz || 0); out.axis.push(cx, y, R.cz || 0);
    const wt = f(y, 0, 0);
    out.skin.push(wt.a, wt.b, wt.w, wt.region); out.kind.push(kind); out.uv.push(0, y * 9); out.body.push(-1, -1);
    for (let k = 0; k < n; k++) {
      const i0 = base + r * row + k, i1 = i0 + 1;
      if ((dir > 0) === top) out.idx.push(ci, i1, i0); else out.idx.push(ci, i0, i1);
      if (dir < 0 && top) { out.idx.pop(); out.idx.pop(); out.idx.pop(); out.idx.push(ci, i0, i1); }
    }
  };
  const first = 0, last = rings.length - 1;
  // The first ring is the top for tubes listed top-down.
  if (capTop) cap(rings[first].y > rings[last].y ? first : last, true);
  if (capBottom) cap(rings[first].y > rings[last].y ? last : first, false);
}

/** The whole body in bind space (BufferGeometry with position, normal, uv, aSkin, aAxis, aKind, aBody). */
export function buildBodyGeometry() {
  const out = { pos: [], axis: [], skin: [], kind: [], uv: [], body: [], idx: [] };
  const B = BIND;
  const shY = B.hipH + B.torso * 0.84, elY = shY - B.upper, kneeY = B.hipH - B.thigh;
  const top = B.hipH + B.torso; // collar

  // Torso: pelvis (pants) up to the collar, the jersey pulled over wide shoulder pads.
  const torsoRings = [
    { y: 0.84, rx: 0.162, rz: 0.119 }, { y: 0.9, rx: 0.205, rz: 0.140, cz: -0.005 }, { y: 0.97, rx: 0.221, rz: 0.151, cz: -0.01 },
    { y: 1.04, rx: 0.221, rz: 0.146 }, { y: 1.05, rx: 0.219, rz: 0.145, split: true }, { y: 1.1, rx: 0.211, rz: 0.140, cz: 0.005 }, { y: 1.18, rx: 0.216, rz: 0.146, cz: 0.01 },
    { y: 1.27, rx: 0.232, rz: 0.157, cz: 0.012 }, { y: 1.36, rx: 0.254, rz: 0.167, cz: 0.012 }, { y: 1.44, rx: 0.292, rz: 0.178, cz: 0.01 },
    { y: 1.5, rx: 0.346, rz: 0.192 }, { y: 1.56, rx: 0.373, rz: 0.200 }, { y: 1.61, rx: 0.362, rz: 0.192 },
    { y: 1.645, rx: 0.292, rz: 0.162 }, { y: top - 0.005, rx: 0.162, rz: 0.119 },
  ];
  const torsoW = (y, a, s) => {
    const region = y < 1.05 ? REGION.pants : REGION.jersey;
    // Hips bone below the belt, chest bone from the ribs up: the spine bends through the waist.
    const w = 1 - smooth(1.04, 1.32, y);
    return { a: BONE.hips, b: BONE.chest, w, region };
  };
  const numberUv = (y, a) => [a + Math.PI / 2, (y - 1.06) / (1.64 - 1.06)]; // same convention as the MakeHuman body
  tube(out, 0, torsoRings, 40, torsoW, KIND_CHEST, { exp: 2.5, capBottom: true, capTop: true, bodyUv: numberUv });
  // Neck: chest to head.
  tube(out, 0, [{ y: top - 0.06, rx: 0.088, rz: 0.088, cz: 0.0 }, { y: top + 0.04, rx: 0.08, rz: 0.08, cz: 0.012 }, { y: top + 0.13, rx: 0.075, rz: 0.075, cz: 0.02 }], 12,
    (y) => ({ a: BONE.chest, b: BONE.head, w: 1 - smooth(top + 0.0, top + 0.12, y), region: REGION.skin }), KIND_LIMB, { capBottom: false });

  for (const side of [-1, 1]) {
    const L = side < 0;
    const sh = L ? BONE.shL : BONE.shR, el = L ? BONE.elL : BONE.elR;
    const hp = L ? BONE.hipL : BONE.hipR, kn = L ? BONE.kneeL : BONE.kneeR;
    // Arm: deltoid (under the pad), biceps, elbow, forearm, wrist, glove.
    const ax = side * B.shX;
    const armRings = [
      { y: shY + 0.06, rx: 0.090, rz: 0.096 }, { y: shY, rx: 0.113, rz: 0.115 }, { y: shY - 0.08, rx: 0.106, rz: 0.110 },
      { y: shY - 0.13, rx: 0.102, rz: 0.106, cz: 0.002, split: true }, { y: shY - 0.17, rx: 0.099, rz: 0.102, cz: 0.004 }, { y: shY - 0.26, rx: 0.084, rz: 0.087 }, { y: elY, rx: 0.077, rz: 0.079 },
      { y: elY - 0.06, rx: 0.082, rz: 0.084, cz: 0.004 }, { y: elY - 0.14, rx: 0.074, rz: 0.077 }, { y: elY - 0.25, rx: 0.059, rz: 0.061 },
      { y: elY - 0.3, rx: 0.055, rz: 0.059 }, { y: elY - 0.31, rx: 0.053, rz: 0.059, split: true }, { y: elY - 0.34, rx: 0.04, rz: 0.062, cz: 0.006 }, { y: elY - 0.39, rx: 0.036, rz: 0.058, cz: 0.01 },
      { y: elY - 0.43, rx: 0.03, rz: 0.044, cz: 0.012 },
    ];
    tube(out, ax, armRings, 16, (y) => {
      const region = y > shY - 0.13 ? REGION.sleeve : y > elY - 0.31 ? REGION.forearm : REGION.gloves;
      if (y > shY - 0.02) return { a: sh, b: BONE.chest, w: 1 - 0.55 * smooth(shY - 0.02, shY + 0.06, y), region };
      return { a: sh, b: el, w: 1 - smooth(elY + 0.05, elY - 0.05, y), region };
    }, KIND_LIMB);
    // Leg: glute / thigh, knee, calf, ankle (the cleat is a rigid part on the foot bone).
    const lx = side * B.hipX;
    const legRings = [
      { y: B.hipH + 0.04, rx: 0.132, rz: 0.144, cz: -0.01 }, { y: B.hipH - 0.04, rx: 0.144, rz: 0.150, cz: -0.005 }, { y: B.hipH - 0.14, rx: 0.138, rz: 0.142 },
      { y: B.hipH - 0.26, rx: 0.124, rz: 0.127, cz: 0.006 }, { y: B.hipH - 0.38, rx: 0.106, rz: 0.108, cz: 0.008 }, { y: kneeY + 0.02, rx: 0.091, rz: 0.096, cz: 0.01 },
      { y: kneeY - 0.05, rx: 0.086, rz: 0.090, cz: 0.004 }, { y: kneeY - 0.07, rx: 0.087, rz: 0.092, split: true }, { y: kneeY - 0.13, rx: 0.090, rz: 0.096, cz: -0.012 }, { y: kneeY - 0.22, rx: 0.082, rz: 0.084, cz: -0.01 },
      { y: kneeY - 0.32, rx: 0.062, rz: 0.065 }, { y: kneeY - 0.41, rx: 0.054, rz: 0.056 }, { y: kneeY - 0.47, rx: 0.055, rz: 0.060, cz: 0.01 },
    ];
    tube(out, lx, legRings, 24, (y, a, s) => {
      const region = y > kneeY - 0.07 ? REGION.pants : REGION.socks;
      if (y > B.hipH - 0.08) return { a: hp, b: BONE.hips, w: 1 - 0.5 * smooth(B.hipH - 0.08, B.hipH + 0.04, y), region };
      return { a: hp, b: kn, w: 1 - smooth(kneeY + 0.06, kneeY - 0.06, y), region };
    }, KIND_LIMB, { flatSide: 0.15, bodyUv: (y, a) => [Math.cos(a - side * Math.PI / 2), side < 0 ? -2 : -3] }); // 0 = the outside of the leg
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  // Same attribute layout as the MakeHuman body: 4 bone indices / weights, region, zero shape deltas.
  const n = out.pos.length / 3, idx = new Float32Array(n * 4), wt = new Float32Array(n * 4), reg = new Float32Array(n);
  for (let k = 0; k < n; k++) { idx[k * 4] = out.skin[k * 4]; idx[k * 4 + 1] = out.skin[k * 4 + 1]; wt[k * 4] = out.skin[k * 4 + 2]; wt[k * 4 + 1] = 1 - out.skin[k * 4 + 2]; reg[k] = out.skin[k * 4 + 3]; }
  g.setAttribute('aIdx', new THREE.BufferAttribute(idx, 4));
  g.setAttribute('aWt', new THREE.BufferAttribute(wt, 4));
  g.setAttribute('aRegion', new THREE.BufferAttribute(reg, 1));
  g.setAttribute('aBulkD', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aPadD', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aAxis', new THREE.Float32BufferAttribute(out.axis, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(out.kind, 1));
  g.setAttribute('aBody', new THREE.Float32BufferAttribute(out.body, 2));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(out.pos.length / 3).fill(-1), 1));
  g.setIndex(out.idx);
  g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return g;
}

// ---------- shaders ----------
const VERT_HEAD = /* glsl */`
uniform sampler2D boneTex;
varying vec3 vAOP;
varying float vBindX; varying float vBindZ;
attribute vec4 aIdx;
attribute vec4 aWt;
attribute float aRegion;
attribute vec3 aBulkD;
attribute vec3 aPadD;
attribute vec3 aAxis;
attribute float aKind;
attribute vec2 aBody;
attribute float aPart;
flat varying float vInst;
flat varying float vRegion;
varying vec2 vBody;
flat varying float vPart;
varying float vBindY;
varying vec3 vBindN;
uniform float uWet; // rain: the cloth clings (AR7)
uniform float uShell; // > 0: this mesh is the jersey shell (or a print on it): pushed out by the cloth thickness x uShell
uniform vec4 uRegY;
uniform float uElbowY; // bind-pose elbow height (arms hang straight down in the bind pose)
uniform float uTakeIn; // 1 = the old MakeHuman body's hip / seat / thigh take-in; 0 for the new model (human_b: already shaped)
uniform int uRowOff; // the first bone-texture row this mesh draws (the sideline LOD mesh starts after the main players)
mat4 boneMat(int b) {
  int c = b * 4;
  return mat4(texelFetch(boneTex, ivec2(c, gl_InstanceID + uRowOff), 0), texelFetch(boneTex, ivec2(c + 1, gl_InstanceID + uRowOff), 0),
              texelFetch(boneTex, ivec2(c + 2, gl_InstanceID + uRowOff), 0), texelFetch(boneTex, ivec2(c + 3, gl_InstanceID + uRowOff), 0));
}
// Coaches / officials: the neck's lighting normal comes from the padded player's shape (its base turns up into the pad tops and lit as a
// flat pale band); a bare neck gets a round one.
vec3 curlHand(vec3 p, inout vec3 n);
vec3 bareNeckN(vec3 p, vec3 n) {
  curlHand(p, n);
  if (aKind < 4.5 || aRegion < 4.5 || aRegion > 5.5 || abs(p.x) > 0.12 || p.y < 1.7 || p.y > 1.92 || uTakeIn > 0.5) return n;
  if (texelFetch(boneTex, ivec2(${COL_FLAGS}, gl_InstanceID + uRowOff), 0).z > 0.01) return n;
  return normalize(mix(n, normalize(vec3(p.x, 1e-4, p.z - 0.01)), smoothstep(1.92, 1.85, p.y)));
}
// Fingers (rigid on the hand bone): everything below the knuckles bends round toward the palm along an arc, the thumb half as much
// across it. k 0 = open hand, 1 = closed on a ball. Bind pose: the hand hangs straight down, palm toward the body's middle.
vec3 curlHand(vec3 p, inout vec3 n) {
  if (aKind < 4.5 || aIdx.x < 16.5 || aIdx.x > 18.5 || aWt.x < 0.9) return p;
  vec4 fx = texelFetch(boneTex, ivec2(${COL_FLEX + 2}, gl_InstanceID + uRowOff), 0);
  float k = p.x < 0.0 ? fx.z : fx.w, below = uRegY.z - 0.112 - p.y, sd = -sign(p.x);
  if (k <= 0.0 || below <= 0.0 || p.z > 0.075) return p;
  float bend = 15.0 * k, a = bend * below, c = cos(a), s = sin(a), off = (p.x - sign(p.x) * 0.2) * sd; // off: toward the palm
  n = vec3(sd * (n.x * sd * c - n.y * s), n.y * c + n.x * sd * s, n.z);
  return vec3(sign(p.x) * 0.2 + sd * ((1.0 - c) / bend + off * c), uRegY.z - 0.112 - s / bend + off * s, p.z);
}
vec3 buildPos(vec3 p, vec3 nrm) {
  p = curlHand(p, nrm);
  vec4 prm = texelFetch(boneTex, ivec2(${COL_PARAMS}, gl_InstanceID + uRowOff), 0); // width, limb, chest depth
  if (aKind < 0.5) { float pad = mix(1.0, prm.w, smoothstep(1.38, 1.56, p.y)); return vec3(p.x * prm.x * pad, p.y, p.z * prm.z); }
  if (aKind < 1.5) { vec3 ax = vec3(aAxis.x * prm.x, aAxis.y, aAxis.z); return ax + (p - aAxis) * vec3(prm.y, 1.0, prm.y); }
  if (aKind > 4.5) {
    // The MakeHuman body: build (tools/buildhuman.mjs mass: neck, chest, belly, arms, thighs; 1 = a ~320 lb lineman) and
    // pads as shape deltas, then the hips, seat and thighs taken in toward each leg's center so the shoulder pads read
    // wider than the hips the way a player in uniform does on TV.
    vec4 fl = texelFetch(boneTex, ivec2(${COL_FLAGS}, gl_InstanceID + uRowOff), 0);
    float lower = smoothstep(1.34, 1.12, p.y); // from the lower ribs down: the jersey tapers into the belt, hips and seat trimmed
    vec3 q = p + aBulkD * fl.y + aPadD * fl.z;
    // Officials / coaches (no pads) wear a ball cap: the top of the skull is tucked in a little so it never pokes through it.
    if (fl.z < 0.01 && aPart > 2.5) {
      float capK = smoothstep(1.93, 1.98, p.y) * 0.13;
      vec3 hc = vec3(0.0, 1.95, 0.035);
      q = hc + (q - hc) * (1.0 - capK);
    }
    // The new body has the shoulder pads in the mesh (no pad delta): officials / coaches (no pads) get them taken off here, the
    // pad caps pulled in over the deltoids and the plates' depth trimmed, so they don't look padded under a polo / striped shirt.
    if (fl.z < 0.01 && uTakeIn < 0.5) {
      float sh = smoothstep(1.48, 1.6, p.y) * smoothstep(1.9, 1.76, p.y);
      float ax = abs(q.x);
      if (ax > 0.17) q.x = sign(q.x) * (0.17 + (ax - 0.17) * (1.0 - 0.55 * sh));
      q.z = 0.03 + (q.z - 0.03) * (1.0 - 0.18 * sh * smoothstep(0.05, 0.15, ax));
      q.y -= 0.035 * sh * smoothstep(1.66, 1.76, p.y) * smoothstep(0.08, 0.2, ax); // the pad tops
    }
    float t = lower * smoothstep(0.32, 0.6, p.y) * uTakeIn;
    float cx = 0.105 * clamp(q.x / 0.05, -1.0, 1.0);
    q.x = cx + (q.x - cx) * (1.0 - 0.45 * t);
    // The belly comes in over a longer ramp than the sides / seat: a short ramp left the chest overhanging it (it read as
    // two pec lumps from the front three-quarter view).
    float tf = smoothstep(1.5, 1.1, p.y) * smoothstep(0.32, 0.6, p.y) * uTakeIn;
    q.z = q.z < -0.03 ? -0.03 + (q.z + 0.03) * (1.0 - 0.45 * t) : q.z * (1.0 - 0.11 * tf);
    // Arms (Dec 2026, research table "arms a bit thin"): forearms ~20% and upper arms ~7% thicker around the arm's own axis
    // (bind pose: hanging straight down at x = +-0.205, z = 0.033), only where the skin is (almost) all on the arm bones.
    if (aPart < -0.5 && abs(p.x) > 0.12) {
      float aw = 0.0;
      for (int k = 0; k < 4; k++) if ((aIdx[k] > 2.5 && aIdx[k] < 6.5) || (aIdx[k] > 16.5 && aIdx[k] < 18.5)) aw += aWt[k];
      aw = smoothstep(0.6, 0.95, aw);
      float fo = smoothstep(uRegY.z + 0.02, uRegY.z + 0.12, p.y) * smoothstep(uElbowY + 0.04, uElbowY - 0.04, p.y);
      float up = smoothstep(uElbowY - 0.02, uElbowY + 0.06, p.y) * smoothstep(uRegY.y + 0.1, uRegY.y - 0.02, p.y);
      float k = 1.0 + aw * (0.2 * fo + 0.07 * up);
      vec2 ax = vec2(sign(p.x) * 0.205, 0.033);
      q.xz = ax + (q.xz - ax) * k;
    }
    // Coaches / officials (no pads, no helmet): the neck tube (r ~0.065) sits inside a collar three times as wide, and the
    // field / the shirt's inside showed through the gap:
    bool bare = fl.z < 0.01 && uTakeIn < 0.5;
    // the shirt's collar is pulled in to hug the neck (a crew / polo neckline); the old fix flared the neck out to the collar
    // and its stretched triangles showed as jagged skin wedges.
    if (bare && aRegion < 0.5 && p.y > 1.72 && abs(p.x) < 0.32) {
      float k = 1.0 - 0.5 * smoothstep(1.72, 1.815, p.y);
      q.xz = vec2(0.0, 0.01) + (q.xz - vec2(0.0, 0.01)) * k;
    }
    // ...and the neck's bottom ring (front 1.78, back 1.84) runs straight on down inside the shirt, so no gap shows round it
    if (bare && aRegion > 4.5 && aRegion < 5.5 && abs(p.x) < 0.1 && p.y > 1.77 && p.y < 1.92) {
      float back = smoothstep(0.03, -0.03, p.z), ring = mix(1.78, 1.84, back);
      float w = smoothstep(ring + 0.08, ring - 0.01, p.y); // a long taper (a 0.04 band stretched into a box-like step)
      q.y -= w * mix(0.1, 0.07, back);
      q.z -= w * back * 0.035; q.x *= 1.0 + 0.12 * w; // out to the collar's back and sides
    }
    // Elbow pad: a padded sleeve around the elbow (a little bulk on the arm tube) for players who wear one.
    if (((aPart > 0.5 && aPart < 1.5) || (aPart < -0.5 && aRegion > 4.5 && aRegion < 6.5)) && uShell <= 0.0) {
      float gear = texelFetch(boneTex, ivec2(${COL_GEAR}, gl_InstanceID + uRowOff), 0).w;
      if (gear > 0.0) q += nrm * inversesqrt(max(dot(nrm, nrm), 1e-8)) * 0.011 * gear * smoothstep(0.075, 0.05, abs(p.y - uElbowY + 0.01));
    }
    // Knee brace (plan U8): a hinged sleeve over the pants at the knee, a centimetre of bulk.
    if (aRegion > 1.5 && aRegion < 2.5 && uShell <= 0.0) {
      float kb = mod(floor(texelFetch(boneTex, ivec2(${COL_STYLE4}, gl_InstanceID + uRowOff), 0).x / 4.0), 2.0);
      if (kb > 0.5) q += nrm * inversesqrt(max(dot(nrm, nrm), 1e-8)) * 0.011 * smoothstep(0.085, 0.06, abs(p.y - uRegY.w - 0.07));
    }
    if (aRegion < 1.5) {
      // Shoulder pads (plan J8): the pad's outer edge lifts and swings out when the arm is raised (COL_FLEX + 2: arm raise L, R).
      vec4 fx = texelFetch(boneTex, ivec2(${COL_FLEX + 2}, gl_InstanceID + uRowOff), 0);
      float rz = p.x < 0.0 ? fx.x : fx.y;
      float shy = uElbowY + 0.315, pe = smoothstep(0.15, 0.26, abs(p.x)) * smoothstep(shy - 0.2, shy - 0.05, p.y) * (1.0 - smoothstep(shy, shy + 0.1, p.y));
      q.y += rz * 0.03 * pe; q.x += sign(p.x) * rz * 0.012 * pe;
    }
    // Untucked hem (plan J9): after hard falls the jersey tail rides out and down over the belt, a little uneven around the waist.
    float ut = texelFetch(boneTex, ivec2(${COL_STYLE2}, gl_InstanceID + uRowOff), 0).z;
    if (ut > 0.0 && aRegion < 0.5 && uShell >= 0.0) {
      float hm = (1.0 - smoothstep(uRegY.x, uRegY.x + 0.14, p.y)) * (0.65 + 0.35 * sin(atan(p.x, p.z) * 5.0 + texelFetch(boneTex, ivec2(${COL_PARAMS}, gl_InstanceID + uRowOff), 0).x * 53.0));
      q += normalize(nrm) * 0.018 * ut * hm; q.y -= 0.02 * ut * hm;
    }
    // Hem flap (plan AH1): the loose jersey tail wobbles with speed (COL_STYLE6.x, skill players), on the cloth shell only.
    if (uShell > 0.0 && aRegion < 0.5 && aPart < 0.5) {
      vec4 s6 = texelFetch(boneTex, ivec2(${COL_STYLE6}, gl_InstanceID + uRowOff), 0);
      if (s6.x > 0.0) q += normalize(nrm) * 0.016 * s6.x * (1.0 - smoothstep(uRegY.x, uRegY.x + 0.16, p.y)) * (0.6 + 0.4 * sin(atan(p.x, p.z) * 4.0 + s6.w * 13.0));
    }
    if (uShell < 0.0 && aRegion < 1.5 && aPart < 1.5) q -= normalize(nrm) * 0.013; // under the shell: tucked inside it
    if (uShell > 0.0) {
      // Cloth is a layer, not skin: a centimetre or so over the pads and body, looser toward the hem and at the sleeve ends.
      float cl = 0.0;
      // The jersey is tucked in: a little fuller over the chest, snug at the belt (looseness at the hem flared it into a skirt).
      if (aPart < 0.5) cl = 0.007 + 0.005 * smoothstep(uRegY.x + 0.12, uRegY.x + 0.35, p.y);
      else if (aPart < 1.5) cl = 0.010 + 0.009 * smoothstep(uRegY.y + 0.18, uRegY.y - 0.02, p.y);
      // Shoulder pad tops are stretched tight (plan U1): thinner cloth there.
      cl *= 1.0 - 0.5 * smoothstep(1.55, 1.65, p.y) * smoothstep(0.3, 0.7, normalize(nrm).y);
      cl *= 1.0 - 0.35 * uWet; // wet cloth clings: tighter over the pads (plan AR7)
      // Rib protector (plan U9): a stiff plate under one side of the jersey below the arm.
      vec4 s4 = texelFetch(boneTex, ivec2(${COL_STYLE4}, gl_InstanceID + uRowOff), 0);
      if (mod(floor(s4.x / 8.0), 2.0) > 0.5 && aRegion < 0.5) cl += 0.014 * smoothstep(0.1, 0.16, p.x * s4.y) * smoothstep(1.16, 1.24, p.y) * smoothstep(1.44, 1.36, p.y);
      q += normalize(nrm) * cl * uShell;
    }
    return q;
  }
  return vec3(p.x * prm.x, p.y, p.z * prm.x);
}
mat4 skinMat() { return boneMat(int(aIdx.x)) * aWt.x + boneMat(int(aIdx.y)) * aWt.y + boneMat(int(aIdx.z)) * aWt.z + boneMat(int(aIdx.w)) * aWt.w; }
`;

function patchVertex(sh, normals = true, rowOff = null, shell = null) {
  sh.uniforms.boneTex = BODY_UNIFORMS.boneTex;
  sh.uniforms.uShell = shell || { value: 0 };
  sh.uniforms.uWet = BODY_UNIFORMS.wet;
  sh.uniforms.uRegY = BODY_UNIFORMS.regionY;
  sh.uniforms.uElbowY = BODY_UNIFORMS.elbowY;
  sh.uniforms.uTakeIn = BODY_UNIFORMS.takeIn;
  sh.uniforms.uRowOff = rowOff || { value: 0 };
  let v = VERT_HEAD + 'mat4 gSk;\n' + sh.vertexShader;
  if (normals) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\ngSk = skinMat();\nobjectNormal = normalize(mat3(gSk) * bareNeckN(position, objectNormal));');
  v = v.replace('#include <begin_vertex>', `#include <begin_vertex>\n${normals ? '' : 'gSk = skinMat();'}\ntransformed = (gSk * vec4(buildPos(position, normal), 1.0)).xyz;\nvInst = float(gl_InstanceID + uRowOff); vRegion = aRegion; vBody = aBody; vPart = aPart; vBindY = position.y;${normals ? ' vBindN = normal; vBindX = position.x; vBindZ = position.z; vAOP = (modelMatrix * vec4(transformed, 1.0)).xyz;' : ''}`);
  sh.vertexShader = v;
}

export const BODY_UNIFORMS = { takeIn: { value: 1 }, numTex2: { value: null }, patchTex: { value: null }, boneTex: { value: null }, numTex: { value: null }, nameTex: { value: null }, nameRows: { value: 56 }, faceTex: { value: null }, sweat: { value: 0 }, snow: { value: 0 }, wet: { value: 0 }, night: { value: 0 }, fieldShade: { value: 0 },
  regionY: { value: new THREE.Vector4(1.156, 1.531, 1.113, 0.488) }, shoeY: { value: 0.109 }, elbowY: { value: 1.36 }, collarY: { value: 1.79 }, decals: { value: 0 } };

/** The body's material: per-instance region colors, numbers / name printed on the jersey, fabric sheen. */
/** opts.shell: draw as the jersey shell (cloth thickness, cut to the jersey zones); opts.under: the plain body hides its jersey zones behind a dark undershirt layer. */
export function bodyMaterial(envMap, fabric, rowOff = { value: 0 }, opts = {}) {
  // The plain body under the jersey shell gets uShell = -1: its jersey / sleeve zones sit a little inside (buildPos), so the
  // shell never has the body poking through it (it showed as dark sawtooth patches on the shoulders and back).
  const uShell = { value: opts.under ? -1 : opts.shell || 0 }, uUnder = { value: opts.under ? 1 : 0 };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0, envMap, envMapIntensity: 0.36,
    sheen: 0.85, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.58, 0.58, 0.6), normalMap: fabric, normalScale: new THREE.Vector2(0.6, 0.6) });
  m.userData.layer = { uShell, uUnder }; // the new player model (human_b) has a real jersey: no undershirt layer / tuck
  m.onBeforeCompile = (sh) => {
    patchVertex(sh, true, rowOff, uShell);
    sh.uniforms.uUnder = uUnder;
    sh.uniforms.numTex = BODY_UNIFORMS.numTex; sh.uniforms.nameTex = BODY_UNIFORMS.nameTex; sh.uniforms.nameRows = BODY_UNIFORMS.nameRows; sh.uniforms.faceTex = BODY_UNIFORMS.faceTex; sh.uniforms.uSweat = BODY_UNIFORMS.sweat; sh.uniforms.uSnowCov = BODY_UNIFORMS.snow; sh.uniforms.uWet = BODY_UNIFORMS.wet; sh.uniforms.uNight = BODY_UNIFORMS.night;
    sh.uniforms.uRegY = BODY_UNIFORMS.regionY; sh.uniforms.uElbowY = BODY_UNIFORMS.elbowY; sh.uniforms.uShoeY = BODY_UNIFORMS.shoeY; sh.uniforms.uCollarY = BODY_UNIFORMS.collarY; sh.uniforms.uDecals = BODY_UNIFORMS.decals;
    sh.fragmentShader = `uniform sampler2D boneTex; uniform sampler2D numTex; uniform sampler2D nameTex; uniform float nameRows; uniform sampler2D faceTex; uniform float uSweat; uniform float uSnowCov; uniform float uWet; uniform float uNight;
uniform vec4 uRegY; uniform float uElbowY; uniform float uShoeY; uniform float uCollarY; uniform float uDecals; uniform float uShell; uniform float uUnder;
flat varying float vInst; flat varying float vRegion; varying vec2 vBody; flat varying float vPart; varying float vBindY; varying vec3 vBindN; varying vec3 vAOP; varying float vBindX; varying float vBindZ;
vec4 tex(int c) { return texelFetch(boneTex, ivec2(c, int(vInst + 0.5)), 0); }
float vh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(vh(i), vh(i + vec2(1.0, 0.0)), f.x), mix(vh(i + vec2(0.0, 1.0)), vh(i + vec2(1.0, 1.0)), f.x), f.y) * 2.0 - 1.0; }
float gFold = 0.0; // cloth fold height (-1..1): shades the creases and bends the normal
` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      int region = int(floor(vRegion + 0.5));
      // MakeHuman body: each part's uniform edges come from the bind-pose height per pixel (clean lines, not triangle zigzags).
      // uRegY = (waist, sleeve end, wrist, sock top), uShoeY = top of the cleat.
      bool band = false;
      if (vPart > -0.5) {
        int part = int(floor(vPart + 0.5));
        float y = vBindY;
        if (part == 0) region = y > uCollarY ? 5 : y > uRegY.x ? (region == 1 ? 1 : 0) : 2;
        else if (part == 1) region = y > uRegY.y + 0.07 * mix(tex(${COL_FLEX + 2}).y, tex(${COL_FLEX + 2}).x, step(vBindX, 0.0)) ? 1 : (y > uRegY.z ? 6 : 7);
        else if (part == 2) { region = y > uRegY.w ? 2 : (y > uShoeY ? 4 : 8); float d = uRegY.w - y; band = region == 4 && ((d > 0.05 && d < 0.066) || (d > 0.08 && d < 0.096)); }
        else region = y > uCollarY - 0.03 ? 5 : 0; // the head part's lowest ring is the collar
      }
      // Per-player extras (COL_STYLE4): bit 1 sagging socks (plan U4): the sock top rolled down, bare shin above it.
      vec4 s4 = tex(${COL_STYLE4});
      float sag = mod(floor(s4.x), 2.0) * 0.11;
      bool sagRim = sag > 0.0 && region == 4 && vBindY < uRegY.w - sag + 0.012 && vBindY > uRegY.w - sag - 0.004;
      // Under the helmet: the neck is its own smooth piece (players.js necks), the undershirt's tight collar goes with the old one, and what shows
      // through the helmet's vents and ear holes is padding, not a bare head.
      if (vPart < -0.5 && tex(${COL_FLAGS}).z > 0.01) {
        if ((region == 5 && vBindY > 1.77 && vBindY < 1.9 && vBindZ < 0.108 && abs(vBindX) < 0.12) || (region == 0 && vBindY > 1.775 && length(vec2(vBindX, vBindZ - 0.04)) < 0.1)) discard;
      }
      if (sag > 0.0 && region == 4 && vBindY > uRegY.w - sag) region = 5;
      // Layers: the shell is only the jersey and sleeves (cut per pixel at the real hem, cuff and neck); the plain body hides
      // those zones behind a dark undershirt, so the arm shows inside the sleeve and a gap at the hem reads as depth.
      bool underLayer = false;
      if (uShell > 0.5) { if (region != 0 && region != 1) discard; }
      else if (uUnder > 0.5 && (region == 0 || region == 1)) { underLayer = true; region = 6; }
      vec3 col = tex(${COL_COLORS} + region).rgb;
      if (underLayer) col *= 0.5;
      // Sleeve and sock stripes in the trim color (the pants stripe's), when it differs from the base.
      if (sagRim) col *= 0.55;
      // Folded-over sock top (plan AR3): a turned-down cuff, its outer face darker with a lighter lip.
      float cuffY = vBindY - (uRegY.w - 0.085);
      if (region == 4 && mod(floor(s4.x / 16.0), 2.0) > 0.5 && cuffY > -0.03 && cuffY < 0.085) col *= cuffY < 0.0 ? 1.18 : 0.78;
      // Jersey cloth stretched tight over the shoulder-pad tops (plan U1): a lighter, glossier sheen there.
      if ((region == 0 || region == 1) && !underLayer) col *= 1.0 + 0.09 * smoothstep(1.56, 1.64, vBindY) * smoothstep(0.35, 0.75, vBindN.y * inversesqrt(max(dot(vBindN, vBindN), 1e-8)));
      if (vPart < -0.5 && region == 5 && tex(${COL_FLAGS}).z > 0.01 && vBindY >= 1.9 && vBindZ < 0.095) col = vec3(0.035);
      // Knee brace (plan U8): dark sleeve with straps top and bottom and a metal hinge on each side of the knee.
      if (region == 2 && mod(floor(s4.x / 4.0), 2.0) > 0.5) {
        float ky = vBindY - uRegY.w - 0.07;
        if (abs(ky) < 0.072) {
          col = vec3(0.09);
          col = mix(col, vec3(0.3), step(0.05, abs(ky)) * 0.8);
          float hinge = step(0.85, abs(vBindN.x) * inversesqrt(max(dot(vBindN, vBindN), 1e-8))) * step(abs(ky), 0.04);
          col = mix(col, vec3(0.62), hinge);
        }
      }
      if (band) { vec3 tc = tex(${COL_COLORS} + 3).rgb; if (distance(tc, col) > 0.08) col = tc; }
      // Arm sleeve with a printed pattern (Dec 2026, plan J7): some players who wear a sleeve (the wristband's color) have it run up the
      // forearm to just under the elbow, in that color, with a dark hem and a team-color design (COL_STYLE.w 1 = three thin rings,
      // 2 = a stripe down the outside of the arm between two rings). Drawn before the elbow pad so the pad still sits on top.
      if (region == 5 && abs(vBindX) > 0.17 && vBindY > uRegY.z + 0.045 && vBindY < uElbowY + 0.06) {
        vec4 sp = tex(${COL_STYLE});
        if (sp.w > 0.5) {
          float fy = vBindY - (uRegY.z + 0.17); // up from where the glove strap ends
          vec3 sc = tex(${COL_COLORS} + 6).rgb;
          float pat = 0.0;
          if (sp.w < 1.5) pat = step(abs(fy - 0.03), 0.0075) + step(abs(fy - 0.065), 0.0075) + step(abs(fy - 0.1), 0.0075) + step(abs(fy - 0.135), 0.0075);
          else pat = max(step(0.55, vBindN.x * sign(vBindX) * inversesqrt(max(dot(vBindN, vBindN), 1e-8))) * step(0.03, fy) * step(fy, 0.13), step(abs(fy - 0.012), 0.007) + step(abs(fy - 0.15), 0.007));
          col = mix(sc, sp.rgb, clamp(pat, 0.0, 1.0));
          col *= 1.0 - 0.3 * smoothstep(0.0, 0.01, 0.01 - abs(vBindY - (uRegY.z + 0.17) - 0.168)); // the sleeve's top edge, a seam darker
        }
      }
      // Elbow pad: a band of padded fabric over the elbow, quilted ribs across it and a darker bound edge top and bottom.
      // Arms: part 1 on the old body; the new body has no parts, so its bare-arm / arm-sleeve regions at elbow height.
      if ((vPart > 0.5 && vPart < 1.5 && (region == 6 || region == 1)) || (vPart < -0.5 && (region == 5 || region == 6))) {
        vec4 gear = tex(${COL_GEAR});
        float e = vBindY - uElbowY + 0.01;
        if (gear.w > 0.5 && abs(e) < 0.068) {
          col = gear.rgb;
          float rib = smoothstep(0.35, 0.5, abs(fract(e * 55.0) - 0.5));
          col *= 1.0 - 0.18 * rib * (1.0 - smoothstep(0.5, 1.2, fwidth(e * 55.0)));
          if (abs(e) > 0.056) col = mix(col, col * 0.45 + 0.03, 0.8);
        }
      }
      if (vPart > -0.5) {
        vec3 jer = tex(${COL_COLORS}).rgb, tr = tex(${COL_COLORS} + 3).rgb;
        vec3 trimC = distance(tr, jer) > 0.12 ? tr : (dot(jer, vec3(0.33)) > 0.5 ? vec3(0.08) : vec3(0.92));
        float y = vBindY;
        // Sleeve stripes: two bands just above the sleeve's end, on the arm tube and the shoulder cap alike.
        if (region == 1 && vPart > 0.5 && vPart < 1.5) { vec4 fr = tex(${COL_FLEX + 2}); float rz = mix(fr.y, fr.x, step(vBindX, 0.0)); float d = (y - uRegY.y - 0.07 * rz) / (1.0 + 0.7 * rz); /* BG2: a raised arm drags the sleeve end up and stretches the stripes */ if ((d > 0.018 && d < 0.032) || (d > 0.044 && d < 0.058)) col = trimC; }
        // Jersey neckline: a V in front with a trim edge and the undershirt inside, a trim collar band all round.
        // Cloth: a few soft vertical drape folds hanging from the pads, horizontal tuck wrinkles above the belt, and the
        // pants bunching at the knees: shading only (no geometry), strongest where real fabric gathers.
        if (region == 0) {
          float a = vBody.x;
          float h = (y - uRegY.x) / max(0.01, uRegY.y - uRegY.x);
          float drape = sin(a * 9.0 + sin(a * 2.0) * 1.5) * 0.5 + 0.5;
          float tuck = (sin(y * 260.0 + sin(a * 5.0) * 2.0) * 0.5 + 0.5) * (1.0 - smoothstep(0.0, 0.22, h));
          if (abs(dFdx(vBody.x)) + abs(dFdy(vBody.x)) < 0.6) col *= 1.0 - 0.07 * drape * smoothstep(0.1, 0.5, 1.0 - h) - 0.12 * tuck; // not across the wrap seam
        }
        if (region == 2 && vPart > 1.5 && vPart < 2.5) {
          float k = max(0.0, 1.0 - abs(y - uRegY.w - 0.07) / 0.06);
          col *= 1.0 - 0.1 * k * (sin(y * 300.0) * 0.5 + 0.5);
        }
        if (region == 0 && vBody.y > 0.5 && abs(dFdx(vBody.x)) + abs(dFdy(vBody.x)) < 0.6) { // (not across the wrap seam)
          float a = vBody.x - 1.5708; float fa = a > 3.14159 ? a - 6.28318 : a;
          float depth = 1.0 - vBody.y;
          float vee = 0.17 * max(0.0, 1.0 - abs(fa) / 0.4);
          if (depth < vee - 0.03) col = jer * 0.3;
          else if (depth < vee || depth < 0.022) col = trimC;
        }
        // Wrist tape: nearly everyone (not officials / coaches) wears a white band above the glove or bare hand, QBs included.
        if (region == 6 && tex(${COL_FLAGS}).x < 0.5) {
          float d = y - uRegY.z, tp = s4.z; // plan U10: 0 plain, 1 pencilled marks, 2 two thin bands, 3 black tape
          if (d > 0.004 && d < 0.05 && !(tp > 1.5 && tp < 2.5 && abs(d - 0.027) < 0.005)) {
            col = tp > 2.5 ? vec3(0.07) : (tp < 0.5 && fract(sin(vInst * 17.31) * 4375.5) < 0.5) ? trimC : vec3(0.92); // BG7: half the plain wristbands in the trim color
            if (tp > 0.5 && tp < 1.5) col = mix(col, vec3(0.1, 0.1, 0.16), 0.85 * step(0.62, fract(atan(vBindN.z, vBindN.x * sign(vBindX + 1e-5)) * 1.1 + d * 36.0)) * step(0.01, d) * step(d, 0.044));
          }
        }
        // Jersey mesh: a fine punched-hole pattern on the lower torso and sides (fades out where the holes are under a pixel).
        if (region == 0 && vBody.y > 0.0 && vBody.y < 0.5) {
          vec2 mp = vec2(vBody.x * 26.0, vBody.y * 70.0);
          float w = fwidth(mp.x) + fwidth(mp.y);
          vec2 cell = fract(mp) - 0.5;
          float hole = smoothstep(0.34, 0.2, length(cell)) * (1.0 - smoothstep(0.3, 0.8, w)) * smoothstep(0.5, 0.25, vBody.y);
          col *= 1.0 - 0.1 * hole;
        }
      }
      vec4 flg = tex(${COL_FLAGS});
      // Officials' stripes by angle round the torso fan out from the neck over the shoulder tops: on the front, back and top
      // of the shirt they go by x instead (straight down the chest and over the shoulder, like the real shirt); angle on the sides.
      if (flg.x > 0.5 && (region == 0 || region == 1)) { float a = abs(vBindX) < 0.235 || vBindY > 1.56 ? vBindX * 10.5 + 0.5 : vBody.x * 1.909; /* chosen by position (a straight side-panel seam): by the normal it zigzagged over the shoulders */ float sw = clamp((abs(fract(a) - 0.5) - 0.25) / max(fwidth(a) * 2.0, 1e-4) + 0.5, 0.0, 1.0); col *= mix(0.05, 1.0, sw); } // filtered edge: squeezed at a grazing angle they fade to grey, no shimmer
      if (region == 0 && vBody.y > -0.5 && uDecals < 0.5) {
        vec4 nb = tex(${COL_NUMBER});
        vec3 ncol = tex(${COL_NUMCOL}).rgb;
        float a = vBody.x - 1.5708; // stored with the seam under the left arm: 0 = front, PI = back
        // A triangle that straddles the seam under the left arm interpolates the angle all the way round: skip it.
        float seamJump = abs(dFdx(vBody.x)) + abs(dFdy(vBody.x));
        if (nb.w > 0.5 && seamJump < 0.6) {
          // Front number (chest) and back number (bigger), name above it across the shoulders.
          vec2 st = vec2(-1.0);
          float fa = a > 3.14159 ? a - 6.28318 : a;
          if (abs(fa) < 0.78 && vBody.y > 0.3 && vBody.y < 0.8) st = vec2(fa / 1.56 + 0.5, (vBody.y - 0.3) / 0.5);
          float ba = a - 3.14159;
          if (abs(ba) < 0.95 && vBody.y > 0.1 && vBody.y < 0.74) st = vec2(ba / 1.9 + 0.5, (vBody.y - 0.1) / 0.64);
          if (st.x >= 0.0) {
            // Crop the atlas cell to the digits (they sit mid-cell with wide margins) so the number fills its patch.
            vec2 sc = vec2(0.07 + st.x * 0.86, 0.2 + (1.0 - st.y) * 0.64);
            vec2 uvN = vec2((sc.x + nb.x) / 10.0, 1.0 - (sc.y + nb.y) / 10.0);
            vec4 t = texture2D(numTex, uvN);
            if (t.a * (1.0 - clamp(t.b - t.r, 0.0, 1.0)) > 0.4) col = mix(ncol * 0.12, ncol, t.r);
          }
          if (abs(ba) < 0.85 && vBody.y > 0.76 && vBody.y < 0.92 && nb.z >= 0.0) {
            vec2 s2 = vec2(ba / 1.7 + 0.5, (vBody.y - 0.76) / 0.16);
            vec4 t = texture2D(nameTex, vec2(s2.x, 1.0 - (nb.z + 1.0 - s2.y) / nameRows));
            if (t.a > 0.45) col = ncol;
          }
        }
      }
      // Pants stripe down the outside of each leg (vBody.y = -2 left leg, -3 right leg; x = angle around it).
      // Thigh pads under the pants: a raised rectangle on the front of each thigh with three soft grooves, and a knee pad.
      if (region == 2 && vPart > 1.5 && vPart < 2.5) {
        vec3 tn = normalize(vBindN);
        float front = smoothstep(0.35, 0.7, tn.z);
        float yy = vBindY - uRegY.w;
        float pad = front * smoothstep(0.1, 0.16, yy) * (1.0 - smoothstep(0.34, 0.4, yy));
        float groove = pad * smoothstep(0.78, 1.0, abs(sin(yy * 52.0)));
        col *= 1.0 - 0.05 * pad - 0.11 * groove;
        float knee = front * (1.0 - smoothstep(0.0, 0.07, abs(yy - 0.07)));
        col *= 1.0 - 0.07 * knee;
      }
      // Measured on the bind-pose leg: a straight band of one width down its outer line (lz = where that line runs, by height).
      if (region == 2 && vPart < -0.5) {
        float ly = vBindY, lz = ly < 0.7 ? mix(-0.022, 0.0, smoothstep(0.52, 0.7, ly)) : 0.018 * smoothstep(1.0, 1.15, ly);
        float sd = abs(vBindZ - lz), aw = max(fwidth(vBindZ), 1e-4);
        vec3 st = tex(${COL_COLORS} + 3).rgb;
        if (abs(vBindX) > 0.15 && ly < uRegY.x - 0.012) col = mix(col, st, 1.0 - smoothstep(0.034 - aw, 0.034 + aw, sd));
        // Belt: the raised band at the top of the pants; on dark pants the team's stripe color, else near black. Loops in the pants color.
        if (ly > uRegY.x - 0.012) {
          vec3 pc = tex(${COL_COLORS} + 2).rgb;
          vec3 bc = dot(pc, vec3(0.33)) > 0.12 ? vec3(0.035) : distance(st, pc) > 0.1 ? st : vec3(0.75);
          float an = abs(atan(vBindX, vBindZ - 0.03));
          float loop = min(min(abs(an - 0.55), abs(an - 1.45)), min(abs(an - 2.3), abs(an - 3.1416)));
          col = loop < 0.05 ? pc : bc;
        }
      }
      // Sleeve: two trim bands above the cuff (the new body's sleeve is part of the jersey piece; cuff at y ~1.58).
      if (region == 0 && vPart < -0.5 && vBody.y > -0.5 && abs(vBindX) > 0.24) {
        float sy = vBindY - 1.606; vec3 tr = tex(${COL_COLORS} + 3).rgb, jc = tex(${COL_COLORS}).rgb;
        if (distance(tr, jc) < 0.12) tr = dot(jc, vec3(0.33)) > 0.4 ? vec3(0.06) : vec3(0.85);
        float aw = max(fwidth(vBindY), 1e-4);
        col = mix(col, tr, 1.0 - min(smoothstep(0.011, 0.011 + aw, abs(sy)), smoothstep(0.011, 0.011 + aw, abs(sy - 0.036))));
      }
      // Face photo (8 x 8 atlas, cell = instance) on the front of the MakeHuman head (vBody.y > 5 marks it), faded into the skin.
      if (region == 5 && vBody.y > 5.0 && flg.w > 0.5) {
        vec2 st = vec2(vBody.x, vBody.y - 10.0);
        float k = smoothstep(0.5, 0.3, length(st - 0.5));
        float inst = vInst + 0.5;
        vec2 cell = vec2(mod(floor(inst), 8.0), floor(floor(inst) / 8.0));
        vec2 q = clamp(st, 0.0, 1.0) * 0.84 + 0.08;
        col = mix(col, texture2D(faceTex, vec2((cell.x + q.x) / 8.0, 1.0 - (cell.y + 1.0 - q.y) / 8.0)).rgb, k);
      }
      // Cloth folds: drape hanging from the pads, tuck wrinkles at the hem, underarm stress lines; pants bunch at the hip and knee.
      gFold = 0.0;
      if (vPart > -0.5) {
        float fy = vBindY;
        float nz = vn(vec2(fy * 6.0, vInst * 0.37));
        if (region == 0 && vBody.y > 0.0) {
          // The jersey angle per pixel from the bind normal (front = PI/2, the wrap under the left arm, like vBody.x):
          // interpolating vBody.x across a triangle that straddles the wrap gave checkered speckle on the left shoulder.
          vec3 nbj = normalize(vBindN);
          float ja = 3.14159265 - atan(nbj.z, nbj.x);
          float fa = ja - 1.5708, fv = vBody.y;
          float drape = sin(fa * 7.0 + nz * 3.0 + sin(fy * 9.0) * 0.8);
          float tuck = sin(fy * 120.0 + fa * 3.0 + nz * 4.0);
          float fside = smoothstep(0.55, 0.9, abs(sin(fa)));
          float under = sin(fy * 55.0 - fa * 8.0) * smoothstep(0.5, 0.85, fv) * fside;
          // A triangle that straddles the wrap seam under the left arm interpolates the angle all the way round: no folds there
          // (they turned into speckle at the armpit).
          {
            // Only folds that stay continuous across the arm / torso triangles: the procedural drape and underarm lines jumped
            // there (streaks on the shoulders). The tuck at the hem and the baked reference folds below the armpits remain.
            gFold = 0.45 * tuck * smoothstep(uRegY.x + 0.22, uRegY.x + 0.02, vBindY) + 0.0 * (drape + under); // only near the belt
            // Fade out toward the shoulder / armpit junction: arm triangles use the sleeve's folds, and a jump between the two
            // along their shared edges showed as jagged streaks on the shoulders.
            gFold *= 1.0 - smoothstep(0.55, 0.95, fside) * smoothstep(0.55, 0.85, fv);
            // Real folds from the reference shirt (unrolled around the torso): below the armpits only.
          }
        } else if (region == 1) {
          float ang = atan(vBindN.z, vBindN.x);
          gFold = 0.0; // sleeves: no procedural folds (they seamed against the torso's at the shoulder)
        } else if (region == 2 && vPart > 1.5 && vPart < 2.5) {
          float ang = atan(vBindN.z, vBindN.x);
          float hip = smoothstep(uRegY.w + 0.45, uRegY.w + 0.7, fy);
          float knee = smoothstep(0.1, 0.0, abs(fy - uRegY.w - 0.07));
          gFold = 0.35 * hip * sin(fy * 45.0 + ang * 6.0 + nz * 3.0) + 0.3 * knee * sin(fy * 95.0 + ang * 2.0 + nz * 5.0);
          // The pads under the pants (tools/buildhuman.mjs): a crease along the thigh plate's top and bottom edges and round
          // the knee cap, on the front of the leg (knee = uRegY.w + 0.07).
          float front = smoothstep(0.25, 0.6, normalize(vBindN).z);
          vec4 kf = tex(${COL_FLEX}); float kbend = mix(kf.w, kf.z, smoothstep(0.03, -0.03, vBindX)); // BG3: the knee cap outline shows more as the knee bends
          float edge = smoothstep(0.035, 0.0, abs(abs(fy - uRegY.w - 0.32) - 0.125)) + 0.6 * (1.0 + 1.5 * kbend) * smoothstep(0.03, 0.0, abs(abs(fy - uRegY.w - 0.085) - 0.06));
          gFold -= 0.55 * edge * front;
        }
      }
      // Pose wrinkles (Dec 2026, plan F3): cloth bunches where a joint bends. COL_FLEX holds how far each joint is bent right now
      // (players.js flex, 0..1, smooth): inside of the elbow, behind the knee, the front of the hips, across the belly when the
      // chest leans forward, under the armpit when the arm is raised. Built from smooth bind-pose varyings only (no per-triangle
      // jumps), added to gFold so the normal bends with the shading; the left bones carry the bind x < 0 side.
      float wr = 0.0;
      if (region <= 2 || region == 6) {
        vec4 fa = tex(${COL_FLEX}), fb = tex(${COL_FLEX + 1}), fc = tex(${COL_FLEX + 2});
        if (fa.x + fa.y + fa.z + fa.w + fb.x + fb.y + fb.z + fc.x + fc.y > 0.002) {
          float sL = smoothstep(0.03, -0.03, vBindX);
          vec3 bw = vBindN * inversesqrt(max(dot(vBindN, vBindN), 1e-8));
          float wy = vBindY, wx = bw.x * 2.5 + vn(vec2(vBindY * 7.0 + bw.x * 3.0, vInst * 0.61)) * 1.6; // wx: phase, wobbled so the folds aren't ruler-straight
          if (region == 2) {
            float hip = mix(fb.y, fb.x, sL) * smoothstep(0.0, 0.5, bw.z) * smoothstep(0.17, 0.02, abs(wy - uRegY.w - 0.6));
            float knee = mix(fa.w, fa.z, sL) * smoothstep(0.0, -0.45, bw.z) * smoothstep(0.13, 0.02, abs(wy - uRegY.w - 0.07));
            float waist = fb.z * smoothstep(-0.3, 0.3, bw.z) * smoothstep(0.1, 0.02, abs(wy - uRegY.x + 0.05)); // bent over in a stance: the belt gathers (plan AH3)
            wr += waist * (2.0 * abs(sin(wy * 120.0 + wx * 0.8)) - 1.0) + hip * (2.0 * abs(sin(wy * 62.0 + wx)) - 1.0) + knee * (1.0 + 0.8 * knee) * (2.0 * abs(sin(wy * 105.0 + wx * 1.4)) - 1.0);
          } else if (region == 0) {
            float belly = fb.z * smoothstep(0.1, 0.55, bw.z) * smoothstep(uRegY.x - 0.02, uRegY.x + 0.08, wy) * smoothstep(uRegY.x + 0.42, uRegY.x + 0.22, wy);
            float pit = mix(fc.y, fc.x, sL) * smoothstep(0.35, 0.8, abs(bw.x)) * smoothstep(0.17, 0.04, abs(wy - uElbowY - 0.2));
            wr += belly * (2.0 * abs(sin(wy * 70.0 + wx * 1.2)) - 1.0) + pit * (2.0 * abs(sin(wy * 58.0 - bw.z * 7.0)) - 1.0);
          } else if (abs(vBindX) > 0.12) {
            float el = mix(fa.y, fa.x, sL) * smoothstep(0.0, 0.5, bw.z) * smoothstep(0.1, 0.01, abs(wy - uElbowY + 0.01));
            wr += el * (2.0 * abs(sin(wy * 95.0 + wx)) - 1.0);
          }
        }
      }
      wr *= 0.5 - 0.25 * uWet; gFold *= 1.0 - 0.4 * uWet; // wet cloth clings: fewer, softer folds
      gFold += wr;
      // Back plate (plan AR5): the lower edge of the back pad shows as a faint ridge across the jersey's back (and a slight spine groove).
      if (region == 0 && uShell > 0.5) {
        float bk = smoothstep(-0.3, -0.7, normalize(vBindN).z), hy = vBindY - uRegY.x;
        gFold += 0.2 * bk * (smoothstep(0.03, 0.0, abs(hy - 0.34)) * smoothstep(0.26, 0.1, abs(vBindX)) + 0.4 * smoothstep(0.02, 0.0, abs(vBindX)) * smoothstep(0.1, 0.34, hy));
      }
      // Socks in two colors: a team-color sock over a white crew sock; a white sock gets the team's color on top instead. A fine knit rib.
      if (region == 4) {
        vec3 st = tex(${COL_COLORS} + 3).rgb, jc = tex(${COL_COLORS}).rgb;
        bool light = dot(col, vec3(0.33)) > 0.45;
        vec3 other = !light ? vec3(0.86) : dot(st, vec3(0.33)) < 0.45 ? st : dot(jc, vec3(0.33)) < 0.45 ? jc : vec3(0.05);
        float ay = vBindY - uShoeY, aw = max(fwidth(vBindY), 1e-4);
        float top = smoothstep(0.2 - aw, 0.2 + aw, ay);
        col = mix(light ? col : other, light ? other : col, top);
        float ph = atan(vBindN.z, vBindN.x * sign(vBindX + 1e-5)) * 30.0, rw = fwidth(ph);
        col *= 1.0 - 0.1 * (sin(ph) * 0.5 + 0.5) * (1.0 - smoothstep(1.0, 2.2, rw));
        col *= 1.0 - 0.18 * smoothstep(0.008, 0.0, abs(ay - 0.2)); // the edge where one sock ends
      }
      // Bicep band (plan AH6) and a torn sleeve edge after many falls (plan AH8), both from COL_STYLE5.
      vec4 s5 = tex(${COL_STYLE5});
      if (s5.r + s5.g + s5.b > 0.0 && abs(vBindX) > 0.12 && (region == 1 || region == 5 || region == 6)) {
        float by = mix(uElbowY, uRegY.y, 0.5);
        col = mix(col, s5.rgb, 0.93 * (1.0 - smoothstep(0.026, 0.032, abs(vBindY - by))));
      }
      if (s5.w > 0.0 && region == 1 && uShell > 0.5) {
        float ed = vBindY - uRegY.y, cl = s5.w * (0.008 + 0.04 * vn(vec2(atan(vBindN.x, vBindN.z) * 11.0, vInst * 3.1)));
        if (ed < cl) discard;
        col *= 1.0 - 0.45 * smoothstep(cl + 0.012, cl, ed); // frayed, darker edge
      }
      if (region == 0 && uShell > 0.5) {
        // BG5: the collar frays at the back after many falls (same count and owners as the torn sleeve).
        float cd = uCollarY - vBindY, bkc = smoothstep(0.2, -0.3, normalize(vBindN).z);
        float ct = s5.w * bkc * (0.004 + 0.02 * max(0.0, vn(vec2(atan(vBindN.x, vBindN.z) * 9.0, vInst * 5.3))));
        if (s5.w > 0.0 && cd < ct) discard;
        col *= 1.0 - 0.4 * s5.w * bkc * smoothstep(ct + 0.01, ct, cd);
        // BG10: sweat darkens the collar late in a game.
        col *= 1.0 - 0.22 * smoothstep(0.4, 1.0, uSweat) * smoothstep(0.07, 0.0, cd);
      }
      if (region <= 1 && vBindN.y > 0.5 && vBindY > uRegY.y - 0.1) {
        // BG9: dirt on the shoulder-pad tops, from his falls this game (COL_LOOK.w).
        vec4 lk9 = tex(${COL_LOOK});
        col = mix(col, mix(vec3(0.26, 0.31, 0.12), vec3(0.24, 0.17, 0.09), lk9.z), 0.55 * lk9.w * smoothstep(0.5, 0.8, vBindN.y) * smoothstep(-0.2, 0.5, vn(vBindN.xz * 30.0 + vInst)));
      }
      col *= 1.0 + 0.08 * wr; // valleys a touch darker, ridges lighter (on top of the gFold shading below)
            col *= 1.0 + 0.12 * gFold; // creases read darker, ridges lighter
      // Cleats: a dark molded sole and a welt line, a darker heel counter and toe so the foot reads as a shoe.
      if (region == 8) {
        float sy = vBindY;
        vec3 sn = normalize(vBindN);
        if (sy < 0.034) col = mix(col, vec3(0.05), 0.85);
        else if (sy < 0.042) col *= 0.55;
        col = mix(col, vec3(0.2, 0.13, 0.07), 0.75 * uWet * smoothstep(0.1, 0.045, sy) * (0.55 + 0.45 * vn(vAOP.xz * 55.0 + vAOP.y * 40.0))); // BG6: mud caked on in the rain
        col *= 1.0 - 0.25 * smoothstep(0.4, 0.9, -sn.z) - 0.15 * smoothstep(0.5, 0.95, sn.z) * step(sy, 0.06);
        // Laces and tongue (plan AH4): on the top of the instep a row of pale lace bars across a darker tongue.
        float top = smoothstep(0.55, 0.85, sn.y) * smoothstep(0.052, 0.062, sy) * smoothstep(0.108, 0.098, sy);
        col = mix(col, col * 0.6, top * 0.5);
        col = mix(col, vec3(0.88), top * step(0.5, fract(sy * 150.0)) * 0.7);
        // Plan J4: a second accent color on the welt and up the side, and white tape wrapped over the ankle of some linemen's cleats.
        vec4 cs = tex(${COL_STYLE3});
        if (cs.r + cs.g + cs.b > 0.0) {
          float side = smoothstep(0.3, 0.8, abs(sn.x));
          col = mix(col, cs.rgb, 0.9 * (smoothstep(0.042, 0.05, sy) * (1.0 - smoothstep(0.058, 0.066, sy)) + side * smoothstep(0.07, 0.078, sy) * (1.0 - smoothstep(0.087, 0.095, sy)) * 0.8));
        }
        if (mod(floor(cs.w + 0.5), 2.0) > 0.5 && sy > 0.05) {
          float tape = (step(0.058, sy) - step(0.07, sy)) + (step(0.076, sy) - step(0.088, sy)) + (step(0.094, sy) - step(0.108, sy));
          col = mix(col, vec3(0.92, 0.91, 0.88), tape * 0.95);
        }
      }
      // No photo: a painted face (eyes, brows, nose, mouth, and stubble or a beard on some players), so the helmet opening isn't a blank mask.
      if (region == 5 && vBody.y > 5.0 && flg.w < 0.5) {
        vec2 st = vec2(vBody.x, vBody.y - 10.0);
        float hh = fract(sin(vInst * 12.9898) * 43758.5453), h2 = fract(sin(vInst * 78.233) * 12345.6789);
        float fm = smoothstep(0.62, 0.38, abs(st.x - 0.5)) * smoothstep(0.0, 0.12, st.y) * smoothstep(1.0, 0.8, st.y);
        vec3 skinC = col;
        vec3 dark = skinC * 0.55;
        // Beard / stubble on the jaw and upper lip for about a third of the players, a lighter shadow for most of the rest.
        float h3 = fract(sin(vInst * 39.346) * 24634.6345), h4 = fract(sin(vInst * 91.17) * 31415.9265); // jaw / brow variety (plan AA2)
        vec4 s6 = tex(${COL_STYLE6});
        float jaw = smoothstep(0.34, 0.14, st.y) * smoothstep(0.62 - 0.1 * h3, 0.4 - 0.08 * h3, abs(st.x - 0.5)) + 0.7 * smoothstep(0.015, 0.0, abs(st.y - 0.285)) * smoothstep(0.2, 0.1, abs(st.x - 0.5));
        float beard = hh < 0.33 ? 0.85 : hh < 0.7 ? 0.22 : 0.0;
        col = mix(col, skinC * 0.28, clamp(jaw, 0.0, 1.0) * beard * fm);
        // Eyes: white, a dark-brown / hazel iris, pupil, upper lid shadow.
        vec3 iris = h2 < 0.6 ? vec3(0.16, 0.1, 0.06) : h2 < 0.85 ? vec3(0.25, 0.17, 0.08) : vec3(0.22, 0.3, 0.38);
        for (int e = 0; e < 2; e++) {
          vec2 ec = vec2(e == 0 ? 0.31 : 0.69, 0.548); // on the mesh's eye openings (0.585 left the lit lower lid showing as a bright slit)
          vec2 d = (st - ec) / vec2(0.095, 0.04);
          float eye = smoothstep(1.0, 0.8, length(d));
          float ir = smoothstep(0.9, 0.72, length((st - ec) / vec2(0.05, 0.05)));
          float pu = smoothstep(0.34, 0.24, length((st - ec) / vec2(0.05, 0.05)));
          // The white of the eye: small, toned well down toward the skin and shaded under the upper lid (in the light it read as
          // two glowing slits).
          col = mix(col, mix(skinC, vec3(0.6, 0.57, 0.54), 0.5) * mix(0.55, 0.9, smoothstep(0.03, -0.01, st.y - ec.y)), eye);
          col = mix(col, iris, ir * eye);
          col = mix(col, vec3(0.02), pu * eye);
          // Socket shade: the lower lid faces up into the light and read as a bright rim; the socket sits in shadow.
          col *= 1.0 - 0.5 * smoothstep(1.9, 1.0, length(d * vec2(1.0, 0.8)));
          col = mix(col, dark * 0.7, smoothstep(0.07, 0.0, abs(st.y - (ec.y + 0.042))) * smoothstep(1.15, 0.7, abs(d.x)) * 0.8); // lid line
          col = mix(col, skinC * 0.45, smoothstep(0.03, 0.0, abs(st.y - (ec.y - 0.045))) * smoothstep(1.2, 0.8, abs(d.x)) * 0.75); // lower lash line over the lit lid
          // Blink (plan AA1): for ~0.1 s the eye is a lid: skin and a dark lash line.
          col = mix(col, mix(skinC * 0.9, dark * 0.45, smoothstep(0.014, 0.0, abs(st.y - ec.y + 0.008))), s6.y * eye);
          // Brow: a thick dark arc above the eye.
          vec2 bd = (st - ec - vec2(0.0, 0.152 + (h4 - 0.5) * 0.03 + (e == 0 ? -1.0 : 1.0) * (h3 - 0.5) * 0.02 + (st.x - ec.x) * (h4 - 0.5) * (e == 0 ? 0.5 : -0.5))) / vec2(0.14, 0.016 + 0.014 * h3 + 0.01 * h4);
          col = mix(col, skinC * 0.22, smoothstep(1.0, 0.6, length(bd)) * 0.85 * fm);
        }
        // Up-facing creases below the brows (eyelids, the lips' seam) take the overhead light straight on and read as glowing slits.
        col *= 1.0 - 0.75 * smoothstep(0.4, 0.75, vBindN.y * inversesqrt(max(dot(vBindN, vBindN), 1e-8))) * smoothstep(0.66, 0.6, st.y);
        // Nose: soft shadow on either side of the bridge and the nostrils.
        col *= 1.0 - 0.18 * smoothstep(0.08, 0.0, abs(abs(st.x - 0.5) - 0.07)) * smoothstep(0.25, 0.4, st.y) * smoothstep(0.62, 0.5, st.y) * fm;
        col = mix(col, dark * 0.6, smoothstep(0.05, 0.0, length((st - vec2(0.5, 0.375)) / vec2(0.1, 0.04))) * 0.7 * fm);
        // Mouth: a darker lip band with the line between the lips.
        float lip = smoothstep(1.0, 0.7, length((st - vec2(0.5, 0.215)) / vec2(0.15, 0.038)));
        col = mix(col, mix(skinC, vec3(0.45, 0.2, 0.2), 0.55) * 0.9, lip * 0.75 * fm);
        // Officials / coaches (no pads): the cap brim throws a soft shadow over the brow (plan AA7).
        col *= 1.0 - 0.38 * smoothstep(0.02, 0.2, flg.z < 0.01 ? st.y - 0.64 : 0.0) * fm;
        // Coaches / officials (no pads): hair under the cap (sideburns down the temples, plan AA9) and, on some coaches, thin-framed glasses (AA6).
        if (flg.z < 0.01) {
          vec3 hair = h3 < 0.35 ? vec3(0.09, 0.06, 0.04) : h3 < 0.7 ? vec3(0.3, 0.3, 0.3) : vec3(0.58, 0.58, 0.56);
          float sb = smoothstep(0.3, 0.38, abs(st.x - 0.5)) * smoothstep(0.4, 0.55, st.y) * smoothstep(0.86, 0.7, st.y);
          col = mix(col, hair, sb * 0.8);
          if (flg.x < 0.5 && h4 < 0.4) {
            float gl = 0.0;
            for (int e = 0; e < 2; e++) { vec2 gd = (st - vec2(e == 0 ? 0.31 : 0.69, 0.585)) / vec2(0.15, 0.115); gl += smoothstep(0.1, 0.0, abs(length(gd) - 1.0)); }
            gl += smoothstep(0.012, 0.0, abs(st.y - 0.6)) * smoothstep(0.12, 0.08, abs(st.x - 0.5)); // bridge
            col = mix(col, vec3(0.05), clamp(gl, 0.0, 1.0) * 0.75 * fm);
          }
        }
        col = mix(col, vec3(0.1, 0.03, 0.03), smoothstep(0.012, 0.0, abs(st.y - 0.215)) * smoothstep(0.14, 0.09, abs(st.x - 0.5)) * 0.85 * fm);
      }
      // Coaches / officials (no pads): a haircut on the back and sides of the skull under the cap (they read as bald without
      // it): the hairline sits low at the nape, rises over the ears to the temples; short strands darken it; ~3 in 10 have gone grey.
      if (region == 5 && flg.z < 0.01 && vBindY > 1.86) {
        float hh = fract(sin(vInst * 39.346) * 24634.6345);
        vec3 hn = vBindN * inversesqrt(max(dot(vBindN, vBindN), 1e-8));
        float line = mix(1.895, 1.975, smoothstep(-0.2, 0.55, hn.z));
        // never over the face: faded by the bind normal alone (the face-uv mask zigzagged on triangles straddling the face patch)
        float hairK = smoothstep(line - 0.006, line + 0.006, vBindY) * smoothstep(0.5, 0.3, hn.z);
        vec3 hair = hh < 0.35 ? vec3(0.07, 0.05, 0.035) : hh < 0.55 ? vec3(0.16, 0.11, 0.07) : hh < 0.7 ? vec3(0.03) : hh < 0.86 ? vec3(0.3, 0.29, 0.28) : vec3(0.55, 0.54, 0.52);
        float strand = vn(vec2(atan(hn.x, hn.z) * 60.0, vBindY * 260.0)) * 0.6 + vn(vec2(atan(hn.x, hn.z) * 140.0, vBindY * 90.0)) * 0.4;
        hair *= 0.75 + 0.5 * strand;
        col = mix(col, hair, clamp(hairK, 0.0, 1.0) * 0.96);
      }
      // Skin life: mottled tone, and on a painted face a flush on the cheeks, shadow under the eyes and a warmer nose tip.
      if (region == 5) {
        float mot = vn(vec2(vBindY * 38.0, atan(vBindN.x, vBindN.z) * 5.0 + vInst * 1.7)) * 0.6 + vn(vec2(vBindY * 120.0 + 9.0, atan(vBindN.x, vBindN.z) * 14.0)) * 0.4;
        col *= 1.0 + 0.05 * mot;
        if (vBody.y > 5.0 && flg.w < 0.5) {
          vec2 fs = vec2(vBody.x, vBody.y - 10.0);
          float fmask = smoothstep(0.62, 0.38, abs(fs.x - 0.5)) * smoothstep(0.0, 0.12, fs.y) * smoothstep(1.0, 0.8, fs.y);
          float cheek = smoothstep(0.17, 0.0, length((fs - vec2(0.25, 0.43)) * vec2(1.0, 1.25))) + smoothstep(0.17, 0.0, length((fs - vec2(0.75, 0.43)) * vec2(1.0, 1.25)));
          col = mix(col, col * vec3(1.14, 0.8, 0.76), clamp(cheek, 0.0, 1.0) * 0.4 * fmask);
          float under = smoothstep(0.045, 0.0, abs(fs.y - 0.52)) * (smoothstep(0.15, 0.07, abs(fs.x - 0.31)) + smoothstep(0.15, 0.07, abs(fs.x - 0.69)));
          col *= 1.0 - 0.14 * under * fmask;
          col = mix(col, col * vec3(1.1, 0.85, 0.82), smoothstep(0.05, 0.0, length((fs - vec2(0.5, 0.4)) * vec2(1.0, 1.4))) * 0.3 * fmask);
        }
      }
      if ((uShell > 0.5 || region == 0) && !gl_FrontFacing) col *= uShell > 0.5 ? 0.45 : 0.7; // the inside of the cloth
      // Gloves: a grippy palm patch in a contrasting color (skill players), white tape round the fingers (some linemen). The hand
      // hangs straight down in the bind pose, palm toward the thigh: the palm side faces the body's middle (bind normal x against
      // the side the hand is on). Fingers start ~0.12 yd below the wrist.
      if (region == 7) {
        vec4 gl = tex(${COL_GLOVE});
        // Plan AR9: linemen's gloves pick up green-brown smears as the game goes (COL_LOOK.w = his falls, COL_FLAGS.y = bulk).
        vec2 gk = vec2(tex(${COL_LOOK}).w, tex(${COL_FLAGS}).y);
        if (gk.x * step(0.5, gk.y) > 0.0) col = mix(col, mix(vec3(0.3, 0.38, 0.12), vec3(0.28, 0.2, 0.1), tex(${COL_LOOK}).z), smoothstep(0.1, 0.8, vn(vAOP.xz * 40.0 + vAOP.y * 25.0) * 0.5 + 0.5 + gk.x * 0.6 - 0.5) * 0.6);
        float below = uRegY.z - vBindY;
        if (gl.w > 0.5 && below > 0.0) {
          int fl = int(floor(gl.w + 0.5));
          vec3 bn = vBindN * inversesqrt(max(dot(vBindN, vBindN), 1e-8));
          float palm = smoothstep(0.15, 0.45, -bn.x * sign(vBindX));
          if ((fl == 1 || fl == 3) && below > 0.015) col = mix(col, gl.rgb, palm);
          if ((fl == 2 || fl == 3) && below > 0.115) {
            // two wraps per finger, between the knuckles
            float band = (step(0.132, below) - step(0.162, below)) + (step(0.178, below) - step(0.206, below));
            col = mix(col, vec3(0.9, 0.89, 0.86), band * 0.95);
          }
        }
      }
      // Grass / mud stains (Dec 2026): patchy smears where players hit the turf: knees and thigh fronts, the hips' sides, the
      // belly of the jersey and the elbows. COL_LOOK.y = how dirty this player is (players.js, by game time, weather, position),
      // .z = 0 grass (green-brown), 1 mud (brown). Value noise on the bind-pose surface breaks it into smears.
      {
        vec4 lk = tex(${COL_LOOK});
        if (lk.y > 0.0 && (region <= 3 || region == 6)) {
          // lk.w = how often he has been on the ground this game (0..1, players.js downs): the stains spread (bigger smears, more
          // of them) and reach the elbows, forearms, back, shoulders and hips as it grows.
          float gr = lk.w;
          float front = smoothstep(0.05, 0.6, vBindN.z), back = smoothstep(0.05, 0.6, -vBindN.z);
          float w = region == 6 ? 0.0 : exp(-pow((vBindY - 0.62) / (0.1 + 0.07 * gr), 2.0)) * front * (1.0 + 0.4 * gr)   // knees
            + (region == 6 ? 0.0 : smoothstep(0.7, 0.85, vBindY) * smoothstep(1.12, 0.95, vBindY) * front * (0.55 + 0.3 * gr))  // thigh fronts
            + (region == 6 ? 0.0 : smoothstep(0.45, 0.85, abs(vBindN.x)) * smoothstep(0.85, 1.0, vBindY) * smoothstep(1.3, 1.12, vBindY) * (0.5 + 0.4 * gr)) // hips
            + (region == 0 ? smoothstep(1.42, 1.2, vBindY) * front * (0.45 + 0.3 * gr) : 0.0)             // belly
            + (region == 0 ? gr * (back * smoothstep(1.2, 1.4, vBindY) * smoothstep(1.7, 1.5, vBindY) * 0.55 + smoothstep(1.45, 1.6, vBindY) * 0.3) : 0.0) // back, shoulders
            + (region == 1 ? (0.35 + 0.4 * gr) * smoothstep(0.2, 0.7, -vBindN.z) : 0.0)                  // sleeve backs
            + ((region == 6 || region == 1) && abs(vBindX) > 0.12 ? gr * smoothstep(0.16, 0.02, abs(vBindY - uElbowY)) * 0.9 : 0.0); // elbows
          vec2 q = vec2(vBindX * (11.0 - 3.5 * gr) + vBindN.x * 2.0, vBindY * (11.0 - 3.5 * gr) + vBindN.z * 2.0) + vInst * 3.17;
          vec2 i0 = floor(q), f0 = fract(q); f0 = f0 * f0 * (3.0 - 2.0 * f0);
          #define H2(v) fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453)
          float n = mix(mix(H2(i0), H2(i0 + vec2(1, 0)), f0.x), mix(H2(i0 + vec2(0, 1)), H2(i0 + vec2(1, 1)), f0.x), f0.y);
          vec2 q2 = q * 2.3; vec2 i1 = floor(q2), f1 = fract(q2); f1 = f1 * f1 * (3.0 - 2.0 * f1);
          n = n * 0.65 + 0.35 * mix(mix(H2(i1), H2(i1 + vec2(1, 0)), f1.x), mix(H2(i1 + vec2(0, 1)), H2(i1 + vec2(1, 1)), f1.x), f1.y);
          #undef H2
          float m = clamp(w * lk.y * (1.8 + 1.0 * gr) - (1.0 - n) * (1.1 - 0.3 * gr), 0.0, 1.0);
          vec3 stain = mix(vec3(0.24, 0.3, 0.13), vec3(0.27, 0.19, 0.11), lk.z);
          col = mix(col, stain * (0.8 + 0.4 * n), m * 0.6);
        }
      }
      // Eye black (some players): a matte smear under each eye, on the photo or the painted face alike (both put the eyes at
      // 0.31 / 0.69 across, 0.585 up the face).
      // COL_LOOK.x: 1 = a smear under each eye, 2 = two thin stripes under each eye (plan J10), 0 = none.
      if (region == 5 && vBody.y > 5.0 && tex(${COL_LOOK}).x > 1.5) {
        vec2 st = vec2(vBody.x, vBody.y - 10.0);
        for (int e = 0; e < 2; e++) {
          float sx = e == 0 ? 1.0 : -1.0;
          vec2 b = st - vec2(e == 0 ? 0.3 : 0.7, 0.49 + (st.x - 0.5) * (e == 0 ? 0.06 : -0.06));
          // two short strokes, slanted a little outward, 0.045 apart, rounded ends
          float m = 0.0;
          for (int k = 0; k < 2; k++) {
            vec2 d = b - vec2(k == 0 ? -0.025 : 0.025, 0.0);
            d.x += d.y * sx * 0.35;
            m = max(m, smoothstep(0.011, 0.007, abs(d.x)) * smoothstep(0.03, 0.022, abs(d.y - 0.008)));
          }
          col = mix(col, vec3(0.025, 0.023, 0.022), m * 0.92);
        }
      }
      if (region == 5 && vBody.y > 5.0 && abs(tex(${COL_LOOK}).x - 1.0) < 0.5) {
        vec2 st = vec2(vBody.x, vBody.y - 10.0);
        for (int e = 0; e < 2; e++) {
          vec2 d = (st - vec2(e == 0 ? 0.3 : 0.7, 0.49 + (st.x - 0.5) * (e == 0 ? 0.06 : -0.06))) / vec2(0.085, 0.03);
          float m = smoothstep(1.0, 0.75, pow(max(abs(d.x) * d.x * d.x + abs(d.y) * d.y * d.y, 1e-6), 1.0 / 3.0));
          col = mix(col, vec3(0.025, 0.023, 0.022), m * 0.92);
        }
      }
      // Slide / dive stain (plan J14): a long grass streak down the outside of the thigh and the hip, on the side he slid or dove on
      // (COL_STYLE2: amount, side). Smears are stretched along the leg.
      {
        vec4 sl = tex(${COL_STYLE2});
        if (sl.x > 0.0 && (region == 0 || region == 2 || region == 3)) {
          float sd = sl.y;
          vec3 bn = vBindN * inversesqrt(max(dot(vBindN, vBindN), 1e-8));
          float sideM = smoothstep(0.3, 0.8, bn.x * sd) * step(0.0, vBindX * sd);
          float along = smoothstep(0.42, 0.62, vBindY) * smoothstep(1.34, 1.1, vBindY);
          vec2 q = vec2(bn.z * 7.0 + bn.x * 3.0, vBindY * 5.0) + vInst * 1.7;
          vec2 i0 = floor(q), f0 = fract(q); f0 = f0 * f0 * (3.0 - 2.0 * f0);
          #define H3(v) fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453)
          float n = mix(mix(H3(i0), H3(i0 + vec2(1, 0)), f0.x), mix(H3(i0 + vec2(0, 1)), H3(i0 + vec2(1, 1)), f0.x), f0.y);
          #undef H3
          float m = clamp(sideM * along * sl.x * 1.7 - (1.0 - n) * 0.75, 0.0, 1.0);
          col = mix(col, mix(vec3(0.19, 0.29, 0.09), vec3(0.26, 0.18, 0.1), tex(${COL_LOOK}).z) * (0.8 + 0.4 * n), m * 0.88);
        }
      }
      // Hand-warmer pouch (plan J6): QBs and centers in cold games wear one at the waist: a dark muff on the belly with a slit and seams
      // (heights relative to the hem, uRegY.x).
      if (uSnowCov > 0.0 && region == 0 && vBindN.z > 0.2 && mod(floor(tex(${COL_STYLE3}).w * 0.5), 2.0) > 0.5) {
        float px = abs(vBindX), hy = vBindY - uRegY.x;
        float pm = (1.0 - smoothstep(0.135, 0.15, px)) * smoothstep(0.03, 0.045, hy) * (1.0 - smoothstep(0.15, 0.165, hy));
        float edge = (1.0 - smoothstep(0.0, 0.011, abs(px - 0.138))) + (1.0 - smoothstep(0.0, 0.011, abs(hy - 0.158))) * (1.0 - smoothstep(0.13, 0.15, px));
        float slit = (1.0 - smoothstep(0.0, 0.009, abs(hy - 0.1))) * (1.0 - smoothstep(0.08, 0.1, px));
        col = mix(col, (col * 0.36 + 0.015) * (1.0 - 0.5 * slit) * (1.0 + 0.9 * edge), pm * 0.96);
      }
      // Snow on the back (plan J13): after lying in the snow, flakes cling to the back of the jersey, the shoulders and the seat
      // (COL_STYLE2.w, from his falls in a snow game), thickest at the shoulder blades, in soft patches.
      {
        float sb = tex(${COL_STYLE2}).w;
        if (sb > 0.0 && region <= 3) {
          float hy = vBindY - uRegY.x, back = (1.0 - smoothstep(-0.5, 0.0, vBindN.z)) * (smoothstep(0.05, 0.25, hy) * (1.0 - smoothstep(uCollarY - uRegY.x - 0.2, uCollarY - uRegY.x - 0.02, hy)) + (region == 2 ? smoothstep(-0.5, -0.38, hy) * (1.0 - smoothstep(-0.12, 0.0, hy)) * 0.7 : 0.0));
          float n = vn(vAOP.xz * 55.0 + vAOP.y * 23.0) * 0.5 + 0.5, n2 = vn(vAOP.xz * 9.0 + vAOP.y * 7.0) * 0.5 + 0.5;
          float m = clamp((back * sb * 1.3 - (1.0 - n * 0.6 - n2 * 0.4) * 0.9), 0.0, 1.0);
          col = mix(col, vec3(0.9, 0.92, 0.96), m * 0.4); // a frosting: stronger it read as spilled paint
        }
      }
      // Wet uniforms (plan J12, rain): darker, a bit more saturated cloth; the sheen comes from the lower roughness below.
      if (uWet > 0.0 && (region <= 4 || region == 6)) {
        float wl = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(wl), col, 1.0 + 0.12 * uWet) * (1.0 - 0.24 * uWet);
      }
      diffuseColor.rgb = col;`)
      // Skin gets no cloth sheen: at grazing angles (the eyelid creases) it lit up as two glowing slits.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      #ifdef USE_SHEEN
      if (region == 5) material.sheenColor = vec3(0.0);
      #endif
      if (region == 5 && vBody.y > 5.0) { float upk = smoothstep(0.4, 0.75, vBindN.y * inversesqrt(max(dot(vBindN, vBindN), 1e-8))) * smoothstep(0.66, 0.6, vBody.y - 10.0); material.specularColor *= 1.0 - upk; material.specularF90 *= 1.0 - upk; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = region == 5 ? 0.5 - uSweat * 0.22 : region == 7 ? 0.55 - 0.15 * uNight : region == 8 ? 0.35 + 0.3 * uWet : region == 2 || region == 3 ? 0.62 - 0.2 * uWet : 0.78 - uSweat * 0.08 - 0.28 * uWet;
      // Shiny pants (plan J2): metallic gold and silver (bright yellow, mid-bright grey; not white) read as satin: lower roughness, a little metal.
      float pantsShine = 0.0;
      if (region == 2 || region == 3) {
        vec3 pc = diffuseColor.rgb;
        float mx = max(pc.r, max(pc.g, pc.b)), mn = min(pc.r, min(pc.g, pc.b)), pl = dot(pc, vec3(0.299, 0.587, 0.114)), ps = (mx - mn) / max(mx, 1e-3);
        float silver = smoothstep(0.28, 0.45, pl) * (1.0 - smoothstep(0.68, 0.82, pl)) * (1.0 - smoothstep(0.1, 0.25, ps));
        float gold = smoothstep(0.4, 0.6, pc.r) * smoothstep(0.25, 0.4, pc.g) * (1.0 - smoothstep(0.3, 0.55, pc.b / max(pc.r, 1e-3))) * smoothstep(0.1, 0.5, ps);
        pantsShine = max(silver, gold);
        roughnessFactor = mix(roughnessFactor, 0.3, pantsShine);
      }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor = pantsShine * 0.35;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      // Cheap occlusion: surfaces facing the turf (under the arms, the undersides of the pads, inside the legs) and the
      // lower legs get less of the sky; whites are cloth, not paint (a touch under pure white so folds and shading read).
      if (region == 5) normal = nonPerturbedNormal; // no cloth weave on skin
      // A triangle across the fabric uv's wrap (down the middle of the back) samples the knit map across the whole texture:
      // no weave there (speckle otherwise). Its uv derivative is huge and the same over the whole triangle.
      if (fwidth(vNormalMapUv.x) > 1.5) normal = nonPerturbedNormal;
      if (gFold != 0.0) {
        vec3 fsx = dFdx(-vViewPosition), fsy = dFdy(-vViewPosition);
        vec3 fr1 = cross(fsy, normal), fr2 = cross(normal, fsx);
        float fdet = dot(fsx, fr1);
        // Clamped: gFold jumps where triangles of different parts meet (arm / torso), and the derivative of that jump in a
        // 2x2 pixel block was a black / white speckle along the seam. Real folds change far less than this per pixel.
        vec2 fdh = clamp(vec2(dFdx(gFold), dFdy(gFold)), -0.12, 0.12) * 0.007;
        normal = normalize(abs(fdet) * normal - sign(fdet) * (fdh.x * fr1 + fdh.y * fr2));
      }
      // Armpit cloth is folded up in the bind pose, so its stored directions mean nothing once the arm lifts (white speckle):
      // where they disagree with the surface as drawn, use the surface.
      if (region == 0) {
        vec3 gN = normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition)));
        normal = normalize(mix(gN, normal, smoothstep(0.1, 0.45, dot(gN, normal))));
      }
      vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      // Snow settling on the cloth (Dec 2026, snow games: BODY_UNIFORMS.snow builds up over the game): upward faces (shoulder pad
      // tops, thighs when bent, a man lying down) speckle white in ~2 cm flakes that fill in as the snow gets heavier.
      if (uSnowCov > 0.0 && region <= 3) {
        float up = smoothstep(0.65, 0.95, wN.y);
        vec2 sq = vAOP.xz * 90.0 + vAOP.y * 31.0;
        #define SH(v) fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453)
        vec2 si = floor(sq), sf = fract(sq); sf = sf * sf * (3.0 - 2.0 * sf);
        float fl = mix(mix(SH(si), SH(si + vec2(1, 0)), sf.x), mix(SH(si + vec2(0, 1)), SH(si + vec2(1, 1)), sf.x), sf.y);
        vec2 sq2 = sq * 0.27; vec2 sj = floor(sq2), sg = fract(sq2); sg = sg * sg * (3.0 - 2.0 * sg);
        fl = fl * 0.8 + 0.2 * mix(mix(SH(sj), SH(sj + vec2(1, 0)), sg.x), mix(SH(sj + vec2(0, 1)), SH(sj + vec2(1, 1)), sg.x), sg.y);
        #undef SH
        float m = up * smoothstep(1.0 - uSnowCov * 0.36, 1.1 - uSnowCov * 0.28, fl * 0.75 + up * 0.25); // separate flakes: solid patches read as spilled paint
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), m * 0.55);
      }
      float ao = mix(region == 2 ? 0.74 : 0.6, 1.0, smoothstep(-0.8, 0.35, wN.y)); // padded pants: softer under the seat
      if (vPart > -0.5) ao *= mix(0.8, 1.0, smoothstep(0.25, 1.15, vBindY));
      // Players darken each other up close (pile-ups, the line, a tackle): analytic sphere occlusion from the nearest
      // neighbours' chests and hips (PlayerRenderer.occluders); the side of the body facing them gets less sky.
      for (int k = 0; k < 4; k++) {
        vec4 sp = tex(${COL_OCC} + k);
        if (sp.w > 0.0) {
          vec3 d = sp.xyz - vAOP; float l2 = max(dot(d, d), sp.w * sp.w);
          float occ = sp.w * sp.w / l2 * clamp(dot(wN, d * inversesqrt(l2)) * 0.8 + 0.2, 0.0, 1.0);
          ao *= 1.0 - 0.55 * min(occ, 0.85);
        }
      }
      if (region == 5) { // skin: a little warmth where the surface turns away from the light (cheap subsurface scatter)
        float rim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 0.82, 0.7), rim * 0.55);
        // Plan J11: thin edges (arm and neck silhouettes) glow warm where light scatters through them: a redder, brighter band right at the rim.
        diffuseColor.rgb += diffuseColor.rgb * vec3(0.5, 0.14, 0.05) * smoothstep(0.55, 0.95, rim) * 0.6;
      }
      float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
      diffuseColor.rgb *= ao * mix(1.0, 0.85, smoothstep(0.7, 0.95, lum));`);
    // UB10: a man standing in the stadium's shadow on the turf (same band as stadium.js) loses most of the sun.
    sh.uniforms.uFieldShade = BODY_UNIFORMS.fieldShade;
    sh.fragmentShader = 'uniform float uFieldShade;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `if (uFieldShade > 0.0) {
        float shEdge = 9.0 - vAOP.x * 0.12 + 0.45 * step(0.55, fract(vAOP.x * 0.11)), shTw = 0.0;
        for (int k = 0; k < 2; k++) shTw = max(shTw, 1.0 - smoothstep(0.6, 1.2, abs(vAOP.x - (k == 0 ? -33.4 : 33.4) + (67.0 - vAOP.z) * 0.3)));
        outgoingLight *= 1.0 - min(0.4, uFieldShade * 0.5 * max(smoothstep(shEdge - 0.7, shEdge + 0.7, vAOP.z), shTw * 0.85));
      }
      #include <opaque_fragment>
      ${NO_GLOW}`);
  };
  return m;
}

/** Shadow-pass material with the same skinning (otherwise shadows would be the bind pose). */
export function bodyDepthMaterial(rowOff = { value: 0 }, shell = 0) {
  const uShell = { value: shell };
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    patchVertex(sh, false, rowOff, uShell);
    sh.fragmentShader = 'flat varying float vInst; flat varying float vRegion; varying vec2 vBody; flat varying float vPart; varying float vBindY;\n' + sh.fragmentShader;
  };
  return m;
}

/** Jersey / pants fabric: a real fine knit (ambientCG Fabric030, CC0) as a tiling normal map; a procedural knit stands in until it loads. */
export function fabricNormal() {
  const N = 64;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.6, 0.6); // one tile ≈ 0.18 yd (the geometry's uv is ~9 per yd)
  t.anisotropy = 8;
  new THREE.TextureLoader().load(fabricUrl, (img) => {
    t.image = img.image; t.needsUpdate = true;
  });
  return t;
}

/** The MakeHuman body (tools/buildhuman.mjs → src/assets/human.json) as a BufferGeometry in our bind pose. */
/**
 * The upper back and chest sit on shoulder pads, which don't stretch: from the ribs up, weight that hung on the hips / spine
 * moves to the chest. Without it a lineman in his stance had a number pulled to nearly twice its height.
 */
function ridePads(g) {
  const p = g.attributes.position.array, idx = g.attributes.aIdx.array, wt = g.attributes.aWt.array;
  for (let i = 0; i < p.length / 3; i++) {
    const u = Math.min(1, (p[i * 3 + 1] - 1.0) / 0.33);
    if (u <= 0) continue;
    const k = u * u * (3 - 2 * u), o = i * 4;
    let c = -1, free = -1;
    for (let j = 0; j < 4; j++) { if (wt[o + j] <= 0) free = j; else if (idx[o + j] === BONE.chest) c = j; }
    if (c < 0 && free >= 0) { c = free; idx[o + c] = BONE.chest; }
    for (let j = 0; j < 4; j++) {
      if (j === c || (idx[o + j] !== BONE.hips && idx[o + j] !== BONE.spine) || wt[o + j] <= 0) continue;
      if (c < 0) { if (k > 0.5) idx[o + j] = BONE.chest; } else { wt[o + c] += wt[o + j] * k; wt[o + j] *= 1 - k; }
    }
  }
}

export function buildHumanGeometry(h) {
  const dec = (b64, T) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
  const g = new THREE.BufferGeometry();
  const n = h.count;
  g.setAttribute('position', new THREE.BufferAttribute(dec(h.position, Float32Array), 3));
  g.setAttribute('aBulkD', new THREE.BufferAttribute(dec(h.bulk, Float32Array), 3));
  g.setAttribute('aPadD', new THREE.BufferAttribute(dec(h.pad, Float32Array), 3));
  g.setAttribute('aIdx', new THREE.BufferAttribute(Float32Array.from(dec(h.skinIndex, Uint8Array)), 4));
  g.setAttribute('aWt', new THREE.BufferAttribute(dec(h.skinWeight, Float32Array), 4));
  g.setAttribute('aRegion', new THREE.BufferAttribute(Float32Array.from(dec(h.region, Uint8Array)), 1));
  g.setAttribute('aBody', new THREE.BufferAttribute(dec(h.body, Float32Array), 2));
  g.setAttribute('aPart', new THREE.BufferAttribute(h.part ? Float32Array.from(dec(h.part, Uint8Array)) : new Float32Array(n).fill(-1), 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(5), 1));
  g.setAttribute('aAxis', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  // Fabric UVs for the knit normal map: a simple cylindrical wrap (only the tiling matters).
  const p = g.attributes.position.array, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = Math.atan2(p[i * 3], p[i * 3 + 2]) * 1.6; uv[i * 2 + 1] = p[i * 3 + 1] * 9; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(dec(h.index, Uint16Array), 1));
  ridePads(g);
  // Normals from the dressed shape (pads x 1.3, the default), not the bare MakeHuman body: those carried its pecs and abs
  // into the lighting through a smooth jersey (two round lumps on the chest from the front three-quarter view).
  {
    const pos = g.attributes.position.array, pad = g.attributes.aPadD.array, dressed = new Float32Array(pos.length);
    for (let k = 0; k < pos.length; k++) dressed[k] = pos[k] + pad[k] * 1.3;
    const t = new THREE.BufferGeometry();
    t.setAttribute('position', new THREE.BufferAttribute(dressed, 3));
    t.setIndex(g.index);
    t.computeVertexNormals();
    g.setAttribute('normal', t.attributes.normal);
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return g;
}

/** The jersey shell: the same vertices and attributes as the body with only the torso / upper-arm triangles (`shellIndex`). */
export function buildHumanShellGeometry(full, h) {
  const dec = (b64, T) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
  const g = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(full.attributes)) g.setAttribute(name, attr);
  g.setIndex(new THREE.BufferAttribute(dec(h.shellIndex, Uint16Array), 1));
  g.boundingSphere = full.boundingSphere;
  return g;
}

/** The sideline LOD: the same vertices and attributes as the full body with the much lighter index buffer (`lodIndex`). */
export function buildHumanLodGeometry(full, h) {
  const dec = (b64, T) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
  const g = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(full.attributes)) g.setAttribute(name, attr);
  g.setIndex(new THREE.BufferAttribute(dec(h.lodIndex, Uint16Array), 1));
  g.boundingSphere = full.boundingSphere;
  return g;
}

/** The printed numbers / name plate (tools/buildhuman.mjs decals): thin skinned patches on the chest and back. */
export function buildDecalGeometry(h) {
  const d = h.decals;
  const dec = (b64, T) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
  const g = new THREE.BufferGeometry(), n = d.count;
  g.setAttribute('position', new THREE.BufferAttribute(dec(d.position, Float32Array), 3));
  g.setAttribute('aBulkD', new THREE.BufferAttribute(dec(d.bulk, Float32Array), 3));
  g.setAttribute('aPadD', new THREE.BufferAttribute(dec(d.pad, Float32Array), 3));
  g.setAttribute('aIdx', new THREE.BufferAttribute(Float32Array.from(dec(d.skinIndex, Uint8Array)), 4));
  g.setAttribute('aWt', new THREE.BufferAttribute(dec(d.skinWeight, Float32Array), 4));
  g.setAttribute('aRegion', new THREE.BufferAttribute(Float32Array.from(dec(d.kind, Uint8Array)), 1)); // 0 front number, 1 back number, 2 name
  g.setAttribute('aBody', new THREE.BufferAttribute(dec(d.uv, Float32Array), 2));
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(5), 1));
  g.setAttribute('aAxis', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  // aPart: the prints ride on the jersey shell's layer (0 torso, 1 sleeve: kinds 5 / 6), so they get the same cloth offset.
  g.setAttribute('aPart', new THREE.BufferAttribute(Float32Array.from(dec(d.kind, Uint8Array), (k) => (k === 5 || k === 6 ? 1 : 0)), 1));
  g.setIndex(new THREE.BufferAttribute(dec(d.index, Uint16Array), 1));
  ridePads(g);
  g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return g;
}

/** Sunlit white cloth and printing roll off under the bloom threshold (1.6): white jerseys used to glow like lamps, close up most of all. */
const NO_GLOW = `float pk = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
      if (pk > 1.0) gl_FragColor.rgb *= (1.0 + 0.5 * (1.0 - exp((1.0 - pk) * 1.6))) / pk;`;

/**
 * Lettering material: the instance's number (filled in its number color, outlined in the trim color like a twill
 * number) or its name, with soft anti-aliased edges; everything else on the patch is transparent.
 */
export function decalMaterial(envMap, shellK = 0) {
  const uShell = { value: shellK };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, envMap, envMapIntensity: 0.3, transparent: true,
    depthWrite: false, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 });
  m.onBeforeCompile = (sh) => {
    patchVertex(sh, true, null, uShell);
    sh.uniforms.numTex = BODY_UNIFORMS.numTex; sh.uniforms.numTex2 = BODY_UNIFORMS.numTex2; sh.uniforms.patchTex = BODY_UNIFORMS.patchTex; sh.uniforms.nameTex = BODY_UNIFORMS.nameTex; sh.uniforms.nameRows = BODY_UNIFORMS.nameRows; sh.uniforms.uNight = BODY_UNIFORMS.night;
    sh.fragmentShader = `uniform float uNight; uniform sampler2D boneTex; uniform sampler2D numTex; uniform sampler2D numTex2; uniform sampler2D patchTex; uniform sampler2D nameTex; uniform float nameRows;
flat varying float vInst; flat varying float vRegion; varying vec2 vBody; flat varying float vPart; varying float vBindY; varying vec3 vBindN; varying vec3 vAOP; varying float vBindX; varying float vBindZ;
vec4 tex(int c) { return texelFetch(boneTex, ivec2(c, int(vInst + 0.5)), 0); }
` + sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      ${NO_GLOW}`).replace('#include <color_fragment>', `#include <color_fragment>
      vec4 nb = tex(${COL_NUMBER});
      vec3 ncol = tex(${COL_NUMCOL}).rgb, jersey = tex(${COL_COLORS}).rgb, trim = tex(${COL_COLORS} + 3).rgb;
      // The outline: the uniform's own when it stands out from the jersey and the number, else the trim color, else a dark edge.
      vec4 own = tex(${COL_OUTLINE});
      bool twoTone = own.w > 0.5 && distance(own.rgb, jersey) > 0.15 && distance(own.rgb, ncol) > 0.15;
      vec3 edge = twoTone ? own.rgb
        : (distance(trim, jersey) > 0.15 && distance(trim, ncol) > 0.15) ? trim : ncol * 0.15;
      int kind = int(floor(vRegion + 0.5));
      vec2 st = 1.0 - vBody; // the patch's grid runs the other way round from the atlas cell
      float alpha = 0.0; vec3 col = ncol;
      // Which of the two teams in the game this player is (1 or 2 in the number color's w; 0 = an official: no patches, team 1's numbers).
      float wv = tex(${COL_NUMCOL}).w;                       // 0 official, 1 / 2 = team 0 / 1, +2 for a team captain
      float team = wv > 0.5 ? mod(wv - 1.0, 2.0) + 1.0 : 0.0; // 0 official, 1 or 2
      bool captain = wv > 2.5;
      if (kind >= 3) {
        // Patches (3 left chest, 4 right chest, 5 left sleeve, 6 right sleeve, 7 under the V-neck; cell 5 = the captain's badge, which
        // takes the right chest's place on a captain): a 6 x 2 atlas, one row per team.
        if (team > 0.5) {
          float row = team > 1.5 ? 1.0 : 0.0;
          float cell = (kind == 4 && captain) ? 5.0 : float(kind - 3);
          vec4 t = texture2D(patchTex, vec2((cell + clamp(vBody.x, 0.0, 1.0)) / 6.0, 1.0 - (row + 1.0 - clamp(vBody.y, 0.0, 1.0)) / 2.0));
          alpha = t.a; col = t.rgb;
          if (captain && kind == 4) {
            // Stitched edge (plan AH10): where the patch is about to end (a sample just outside it is empty) a dashed thread runs round it.
            vec2 uo = (clamp(vBody.xy, 0.0, 1.0) - 0.5) * 1.16 + 0.5;
            float out2 = texture2D(patchTex, vec2((cell + clamp(uo.x, 0.0, 1.0)) / 6.0, 1.0 - (row + 1.0 - clamp(uo.y, 0.0, 1.0)) / 2.0)).a;
            float th = t.a * (1.0 - out2) * step(0.5, fract((vBody.x + vBody.y) * 34.0));
            col = mix(col, vec3(0.92, 0.9, 0.82), th * 0.85);
          }
        }
      } else if (nb.w > 0.5) {
        if (kind < 2) {
          vec2 sc = vec2(0.12 + st.x * 0.76, 0.2 + (1.0 - st.y) * 0.64);
          vec2 nuv = vec2((sc.x + nb.x) / 10.0, 1.0 - (sc.y + nb.y) / 10.0);
          vec4 t = mix(texture(numTex, nuv, -1.0), texture(numTex2, nuv, -1.0), step(1.5, team)); // each team has its own number font
          alpha = smoothstep(0.25, 0.6, twoTone ? t.a : t.a * (1.0 - clamp(t.b - t.r, 0.0, 1.0)));
          // Only inside the digits' box: keeps mip bleed from the neighbouring cells off the shirt.
          alpha *= step(0.0, st.x) * step(st.x, 1.0) * step(0.02, st.y) * step(st.y, 0.98);
          col = mix(edge, ncol, smoothstep(0.35, 0.75, t.r));
          // Twill (plan J1): the outline is a shade darker toward the outer rim and a row of tiny stitch dashes runs along the fill's edge.
          float inner = smoothstep(0.35, 0.75, t.r);
          col *= 1.0 - 0.28 * (1.0 - inner) * (1.0 - smoothstep(0.5, 0.95, alpha));
          float rim = smoothstep(0.55, 0.72, t.r) * (1.0 - smoothstep(0.8, 0.95, t.r)); // the thin band where fill meets outline
          float dash = step(0.5, fract((st.x * 1.0 + st.y * 1.37) * 60.0));
          col = mix(col, col * (0.45 + 0.7 * dash), rim * 0.9);
        } else if (nb.z >= 0.0) {
          vec4 t = texture2D(nameTex, vec2(st.x, 1.0 - (nb.z + 1.0 - st.y) / nameRows));
          alpha = smoothstep(0.3, 0.65, t.a);
        }
      }
      if (kind == 1) col *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.5, abs(uNight - 0.5))) * smoothstep(0.5, 1.0, st.y); // BG1: at dusk (low sun) the pad edge shades the top of the back number
      if (kind < 2) col *= 1.0 - 0.3 * smoothstep(0.35, 0.85, normalize(vBindN).y) * smoothstep(1.45, 1.58, vBindY); // the print curls over the shoulder pad (plan AR1)
      if (alpha < 0.02) discard;
      diffuseColor = vec4(col, alpha);`);
  };
  return m;
}
