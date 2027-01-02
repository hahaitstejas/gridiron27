import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF_WIDTH } from '../core/constants.js';

// Sideline life (render only): team staff standing behind the bench rows, photographers past the 30s and along the end lines,
// benches against the wall and team-color coolers. Cheap stand-ins (three instanced meshes + two merged ones), so the
// sidelines read as busy like a TV broadcast without adding full player bodies. Home (team 0) is on the -z sideline, as the
// reserves in presentation.js.

// R7: the replay-review monitor under a hood on the visitors' sideline; the referee stands at `MONITOR.x, MONITOR.z - 0.9` (presentation.js).
export const MONITOR = { x: -6, z: HALF_WIDTH + 2.9 };
const STAFF = 0; // per team: the block figures read as cheap up close; the team staff are real bodies now (presentation.js makeBench `staff`)
const PHOTOGS = 8 * 4 + 10 * 2; // four sideline stretches past the 30s, both end lines
const DANCERS = 7; // AG6: per team, a squad at the +x end of each team area
const BOYS = [-30, 30]; // AG7: a ball boy at each end of each team area, holding a spare ball
// Arm poses for the standing figures: [shoulder forward, shoulder out, elbow forward, forearm out], radians.
const ARMS = [
  [0, 0.06, 0.2, 0], // hanging
  [0.2, 0.1, 1.0, -1.35], // folded
  [-0.35, 0.1, -0.3, -0.9], // hands behind his back
  [-0.1, 0.6, 0.25, -1.3], // on the hips
  [0.5, 0.1, 2.4, -0.5], // a hand to his mouth (headset)
  [0.15, 0.05, 0.8, -0.75], // clasped in front (ball boys hold theirs here)
  [0.9, 0.1, 1.9, -0.6], // a camera at his eye
];

export function buildSideline(group) {
  let seed = 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // cosmetic, not sim randomness

  // One standing figure in three parts sharing a matrix: shirt (torso + arms, instance color), pants, head.
  const torso = new THREE.CylinderGeometry(0.2, 0.15, 0.6, 8, 1).scale(1.12, 1, 0.62).translate(0, 1.2, 0);
  const shoulders = new THREE.SphereGeometry(0.2, 8, 4, 0, 6.283, 0, 1.2).scale(1.2, 0.55, 0.64).translate(0, 1.47, 0);
  // aArm = which arm a vertex is on (-1 / 1, 0 = body); aFore = below the elbow. The shader poses them (ARMS).
  const tag = (g, side = 0, fore = 0) => { const n = g.attributes.position.count; g.setAttribute('aArm', new THREE.Float32BufferAttribute(new Float32Array(n).fill(side), 1)); g.setAttribute('aFore', new THREE.Float32BufferAttribute(new Float32Array(n).fill(fore), 1)); return g; };
  const arm = (s) => [tag(new THREE.CylinderGeometry(0.06, 0.053, 0.3, 5, 1).translate(s * 0.265, 1.34, 0), s), tag(new THREE.CylinderGeometry(0.053, 0.046, 0.3, 5, 1).translate(s * 0.265, 1.055, 0), s, 1)];
  const shirtGeo = mergeGeometries([tag(torso), tag(shoulders), ...arm(-1), ...arm(1)]);
  const leg = (s) => new THREE.CylinderGeometry(0.085, 0.06, 0.88, 6, 1).translate(s * 0.095, 0.44, 0);
  const shoe = (s) => new THREE.BoxGeometry(0.11, 0.07, 0.25).translate(s * 0.095, 0.035, 0.05);
  const pantsGeo = mergeGeometries([leg(-1), leg(1), shoe(-1), shoe(1)]);
  // skin parts share the instance color: head, neck, hands
  const hand = (s) => tag(new THREE.SphereGeometry(0.05, 5, 4).translate(s * 0.265, 0.88, 0.02), s, 1);
  const headGeo = mergeGeometries([tag(new THREE.SphereGeometry(0.115, 10, 8).scale(0.9, 1.2, 1).translate(0, 1.69, 0.01)), tag(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 5).translate(0, 1.56, 0)), hand(-1), hand(1)]);
  // hair or cap: a shell over the top of the head, with a short brim in front (cap color = instance color)
  const hairGeo = mergeGeometries([new THREE.SphereGeometry(0.128, 10, 5, 0, 6.283, 0, 1.45).scale(0.92, 1.2, 1.05).translate(0, 1.71, 0), new THREE.BoxGeometry(0.17, 0.014, 0.1).translate(0, 1.72, 0.14)]);
  const camGeo = new THREE.BoxGeometry(0.16, 0.14, 0.34).translate(0.05, 1.58, 0.24); // photographers' camera + lens
  const N = STAFF * 2 + PHOTOGS + BOYS.length * 2 + DANCERS * 2;
  // How each stands: arms by pose (ARMS row) and a slow shift of weight, each on his own phase.
  const poseAttr = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2), uTime = { value: 0 };
  const posed = (geo, mat) => {
    geo.setAttribute('aPose', poseAttr);
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; attribute vec2 aPose;${geo.attributes.aArm ? ' attribute float aArm; attribute float aFore;' : ''}
          // Swing v about a joint: forward by a, then out from the body by b (negative = across it).
          vec3 swing(vec3 v, vec3 j, float a, float b) { vec3 d = v - j; d.yz = vec2(d.y * cos(a) + d.z * sin(a), d.z * cos(a) - d.y * sin(a)); d.xy = vec2(d.x * cos(b) - d.y * sin(b), d.x * sin(b) + d.y * cos(b)); return j + d; }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${geo.attributes.aArm ? `if (aArm != 0.0) {
            vec4 r = ${ARMS.map((r, i) => `aPose.x < ${i}.5 ? vec4(${r.map((n) => n.toFixed(2))}) : `).join('')}vec4(0.0);
            if (aPose.x > 3.5 && aPose.x < 4.5 && aArm > 0.0) r = vec4(0.0, 0.06, 0.2, 0.0); // a hand to his mouth is one hand
            if (aFore > 0.5) transformed = swing(transformed, vec3(aArm * 0.265, 1.2, 0.0), r.z, r.w * aArm);
            transformed = swing(transformed, vec3(aArm * 0.265, 1.47, 0.0), r.x, r.y * aArm);
          }` : ''}
          transformed.x += sin(uTime * (0.5 + 0.4 * fract(aPose.y)) + aPose.y * 6.3) * 0.035 * transformed.y;`);
    };
    mat.customProgramCacheKey = () => (geo.attributes.aArm ? 'staffArms' : 'staff');
    return mat;
  };
  const mk = (geo, color, n = N) => {
    const m = new THREE.InstancedMesh(geo, n === N ? posed(geo, new THREE.MeshLambertMaterial({ color })) : new THREE.MeshLambertMaterial({ color }), n);
    m.castShadow = true; m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const shirts = mk(shirtGeo, 0xffffff), pants = mk(pantsGeo, 0xffffff), heads = mk(headGeo, 0xffffff), hairs = mk(hairGeo, 0xffffff), cams = mk(camGeo, 0x15161a, PHOTOGS);

  const spots = []; // { x, z, yaw, team (-1 = photographer), k }
  for (const team of [0, 1]) {
    const s = team === 0 ? -1 : 1;
    for (let k = 0; k < STAFF; k++) {
      const x = -22 + rnd() * 44, z = s * (HALF_WIDTH + 7.1 + rnd() * 1.4);
      spots.push({ x, z, yaw: Math.atan2(-s, (rnd() - 0.5) * 0.8), team, k });
    }
  }
  for (const team of [0, 1]) for (const x of BOYS) spots.push({ x, z: (team === 0 ? -1 : 1) * (HALF_WIDTH + 4.6), yaw: Math.atan2(team === 0 ? 1 : -1, 0), team, k: 3 });
  const dancers = []; // AG6: plain team-color tops, white bottoms, pom-poms; matrices rewritten each frame in update()
  for (const team of [0, 1]) for (let k = 0; k < DANCERS; k++) {
    const s = team === 0 ? -1 : 1, d = { x: 36 + k * 1.1, z: s * (HALF_WIDTH + 5.5), yaw: Math.atan2(-s, 0), team, k, dn: true, i: spots.length };
    spots.push(d); dancers.push(d);
  }
  for (const sx of [-1, 1]) for (const s of [-1, 1]) for (let k = 0; k < 8; k++) {
    const x = sx * (31 + rnd() * 17), z = s * (HALF_WIDTH + 2.2 + rnd() * 1.2);
    spots.push({ x, z, yaw: Math.atan2(-s, -sx * 0.6), team: -1, k });
  }
  for (const sx of [-1, 1]) for (let k = 0; k < 10; k++) {
    const x = sx * (61.2 + rnd() * 1.6), z = -19 + k * 4.2 + rnd() * 1.5;
    spots.push({ x, z, yaw: Math.atan2(0, -sx), team: -1, k });
  }
  const pomGeo = new THREE.IcosahedronGeometry(0.11, 0);
  const poms = new THREE.InstancedMesh(pomGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), dancers.length * 2);
  poms.frustumCulled = false; group.add(poms);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), qt = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  let ci = 0;
  spots.forEach((p, i) => {
    // Three.js yaw 0 faces +z: turn the figure toward its look direction (yaw = atan2(dz, dx) in field terms).
    q.setFromAxisAngle(up, Math.PI / 2 - p.yaw);
    const h = 0.95 + rnd() * 0.1;
    // slight per-figure lean (weight on one leg, head forward) and build
    q.multiply(qt.setFromEuler(eu.set((rnd() - 0.4) * 0.08, 0, (rnd() - 0.5) * 0.1)));
    sc.set(0.92 + rnd() * 0.2, h, 0.95 + rnd() * 0.12); pos.set(p.x, 0, p.z);
    m.compose(pos, q, sc);
    // dancers hang loose, ball boys hold the ball, photographers hold their cameras, staff stand every which way
    poseAttr.setXY(i, p.dn ? 0 : p.team < 0 ? 6 : p.k === 3 && Math.abs(p.x) === 30 ? 5 : Math.floor(rnd() * 6), rnd() * 7);
    shirts.setMatrixAt(i, m); pants.setMatrixAt(i, m); heads.setMatrixAt(i, m); hairs.setMatrixAt(i, m);
    if (p.team < 0) cams.setMatrixAt(ci++, m);
  });
  cams.count = ci;

  // Benches against the wall and coolers at each end of the team area.
  const benchGeos = [], coolerGeos = [[], []], tableGeos = [];
  for (const team of [0, 1]) {
    const s = team === 0 ? -1 : 1;
    for (const bx of [-14, 0, 14]) benchGeos.push(new THREE.BoxGeometry(11, 0.48, 0.55).translate(bx, 0.24, s * (HALF_WIDTH + 8.8)));
    for (const cx of [-24, -23.2, 23.2, 24]) coolerGeos[team].push(new THREE.CylinderGeometry(0.3, 0.28, 0.62, 10).translate(cx, 0.31, s * (HALF_WIDTH + 6.4)));
    // Water tables (Dec 2026) beside the coolers: a folding table with rows of cups in the team color and a jug on top.
    for (const tx of [-26.1, 26.1]) {
      const z = s * (HALF_WIDTH + 6.5);
      tableGeos.push(new THREE.BoxGeometry(1.9, 0.04, 0.62).translate(tx, 0.8, z));
      for (const lx of [-0.85, 0.85]) for (const lz of [-0.25, 0.25]) tableGeos.push(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 4).translate(tx + lx, 0.39, z + lz));
      for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) coolerGeos[team].push(new THREE.CylinderGeometry(0.05, 0.038, 0.12, 6).translate(tx - 0.75 + i * 0.16, 0.88, z - 0.18 + j * 0.15));
      coolerGeos[team].push(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 10).translate(tx + 0.72, 1.02, z));
    }
  }
  const benches = new THREE.Mesh(mergeGeometries(benchGeos), new THREE.MeshLambertMaterial({ color: 0x2b2f36 }));
  benches.castShadow = true; group.add(benches);
  const tables = new THREE.Mesh(mergeGeometries(tableGeos), new THREE.MeshLambertMaterial({ color: 0x9aa0a8 }));
  tables.castShadow = true; group.add(tables);
  const coolers = coolerGeos.map((g) => { const c = new THREE.Mesh(mergeGeometries(g), new THREE.MeshLambertMaterial({ color: 0xffffff })); c.castShadow = true; group.add(c); return c; });

  // More props (Dec 2026, plan F7): TV camera tripods and a camera cart with their operators along each sideline, equipment trunks,
  // a kicking net and a pop-up medical tent per team. One merged mesh for the neutral gear (vertex colors), one per team for the
  // team-color bits (tent roof, trunk lids), one for the nets. Original shapes, no marks.
  const gear = [], teamBits = [[], []], netGeos = [];
  const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
  const put = (g, hex, x, y, z, ry = 0) => { gear.push(paint(g.rotateY(ry).translate(x, y, z), hex)); };
  const operator = (x, z, ry) => { // a camera operator standing behind the viewfinder
    put(new THREE.CylinderGeometry(0.2, 0.16, 0.7, 6).scale(1, 1, 0.65), 0x2c3a4e, x, 1.2, z, ry);
    put(new THREE.CylinderGeometry(0.075, 0.065, 0.85, 5), 0x1e1f24, x, 0.43, z, ry);
    put(new THREE.SphereGeometry(0.12, 7, 5), 0xc68e6a, x, 1.7, z, ry);
  };
  for (const team of [0, 1]) for (const x of BOYS) { // the ball boys' footballs, held at the chest
    const s = team === 0 ? -1 : 1;
    put(new THREE.SphereGeometry(0.1, 8, 6).scale(1.5, 1, 1), 0x6b3a1e, x, 1.08, s * (HALF_WIDTH + 4.6) - s * 0.24, 0);
  }
  const tripodCam = (x, z, ry) => { // legs, head, a shoulder-style broadcast camera with a lens hood, and the operator behind it
    const c = Math.cos(ry), sn = Math.sin(ry);
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + 0.5, lx = Math.cos(a) * 0.38, lz = Math.sin(a) * 0.38;
      const leg = new THREE.CylinderGeometry(0.018, 0.018, 1.45, 3);
      leg.rotateZ(-lx * 0.9).rotateX(lz * 0.9).translate(lx * 0.5, 0.72, lz * 0.5);
      put(leg, 0x15161a, x, 0, z);
    }
    put(new THREE.BoxGeometry(0.2, 0.18, 0.5), 0x15161a, x, 1.62, z, ry);
    put(new THREE.CylinderGeometry(0.1, 0.13, 0.34, 6).rotateX(Math.PI / 2).translate(0, 0.02, 0.38), 0x2a2c32, x, 1.62, z, ry);
    operator(x - sn * 0.55, z - c * 0.55, ry);
  };
  { // review booth: a pedestal with a glowing screen under a three-sided hood open toward the field (-z)
    const { x, z } = MONITOR;
    put(new THREE.BoxGeometry(0.9, 1.0, 0.7), 0x23262b, x, 0.5, z);
    put(new THREE.BoxGeometry(0.66, 0.46, 0.04).rotateX(-0.35), 0x7fb4ff, x, 1.22, z - 0.2); // HDR-ish blue screen (vertex color)
    put(new THREE.BoxGeometry(1.2, 0.05, 1.0), 0x111214, x, 1.9, z - 0.15); // hood: roof, back and two sides
    put(new THREE.BoxGeometry(1.2, 0.75, 0.05), 0x111214, x, 1.5, z + 0.35);
    for (const sx of [-0.58, 0.58]) put(new THREE.BoxGeometry(0.05, 0.75, 1.0), 0x111214, x + sx, 1.5, z - 0.15);
  }
  for (const s of [-1, 1]) {
    const zc = s * (HALF_WIDTH + 4.3), face = s < 0 ? 0 : Math.PI; // lenses toward the field
    for (const tx of [-12, 16]) { tripodCam(tx, zc, face); }
    // camera cart: a low flat cart on four wheels with a pedestal camera and its operator
    const cx = -29 * s;
    put(new THREE.BoxGeometry(1.7, 0.16, 1.0), 0x3a3d44, cx, 0.3, zc);
    for (const wx of [-0.7, 0.7]) for (const wz of [-0.4, 0.4]) put(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 8).rotateX(Math.PI / 2), 0x111214, cx + wx, 0.16, zc + wz);
    put(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 6), 0x2a2c32, cx, 0.9, zc);
    put(new THREE.BoxGeometry(0.22, 0.2, 0.55), 0x15161a, cx, 1.55, zc, face);
    operator(cx + 0.5, zc, face);
  }
  for (const team of [0, 1]) {
    const s = team === 0 ? -1 : 1, zb = s * (HALF_WIDTH + 8.6);
    // equipment trunks behind the bench, team-color lids, a stack on the end
    for (const tx of [-18.5, -17.2, 17.2, 18.5]) {
      put(new THREE.BoxGeometry(1.1, 0.62, 0.62), 0x1c1e23, tx, 0.31, zb + s * 0.4);
      teamBits[team].push(new THREE.BoxGeometry(1.12, 0.08, 0.64).translate(tx, 0.66, zb + s * 0.4));
    }
    put(new THREE.BoxGeometry(1.1, 0.62, 0.62), 0x1c1e23, 17.85, 0.93, zb + s * 0.4);
    teamBits[team].push(new THREE.BoxGeometry(1.12, 0.08, 0.64).translate(17.85, 1.28, zb + s * 0.4));
    // medical tent: four legs, canopy and a cot with a bag under it
    const tx = -32, tz = s * (HALF_WIDTH + 7.2);
    for (const lx of [-1.3, 1.3]) for (const lz of [-1.3, 1.3]) put(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 4), 0xcfd2d6, tx + lx, 1.15, tz + lz);
    teamBits[team].push(new THREE.CylinderGeometry(0.1, 2.15, 0.62, 4, 1).rotateY(Math.PI / 4).translate(tx, 2.6, tz));
    teamBits[team].push(new THREE.BoxGeometry(2.8, 0.28, 2.8).translate(tx, 2.25, tz));
    put(new THREE.BoxGeometry(0.8, 0.1, 1.9), 0xe8e8ea, tx, 0.5, tz);
    put(new THREE.BoxGeometry(0.7, 0.3, 0.5), 0xb02a2a, tx + 1.0, 0.15, tz - 0.8);
    // kicking net: two poles and a taut net, plane along the sideline
    const nx = 31, nz = s * (HALF_WIDTH + 7.9);
    for (const px of [-2.6, 2.6]) put(new THREE.CylinderGeometry(0.04, 0.05, 3.2, 5), 0x3c4048, nx + px, 1.6, nz);
    put(new THREE.BoxGeometry(5.3, 0.05, 0.05), 0x3c4048, nx, 3.18, nz);
    netGeos.push(new THREE.PlaneGeometry(5.2, 3.0).translate(nx, 1.7, nz));
  }
  const netC = document.createElement('canvas'); netC.width = netC.height = 64;
  { const g2 = netC.getContext('2d'); g2.strokeStyle = '#d8dce2'; g2.lineWidth = 7; g2.strokeRect(0, 0, 64, 64); }
  const netTex = new THREE.CanvasTexture(netC); netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.repeat.set(20, 12); netTex.anisotropy = 4;
  const netMesh = new THREE.Mesh(mergeGeometries(netGeos), new THREE.MeshBasicMaterial({ map: netTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, depthWrite: false, color: 0xaab0b8 }));
  group.add(netMesh);
  const props = new THREE.Mesh(mergeGeometries(gear), new THREE.MeshLambertMaterial({ vertexColors: true }));
  props.castShadow = true; group.add(props);
  const teamProps = teamBits.map((g) => { const t = new THREE.Mesh(mergeGeometries(g), new THREE.MeshLambertMaterial({ color: 0xffffff })); t.castShadow = true; group.add(t); return t; });
  const propTris = [gear, ...teamBits, netGeos].flat().reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);

  // Sideline heaters (Dec 2026, snow games): a big drum heater at each end of both benches and between them, its intake ring
  // glowing orange, with steam / warm air rising off the top (one Points pool). Hidden unless it's cold (setCold).
  const HEAT = [];
  for (const s of [-1, 1]) for (const hx of [-20.6, -7, 7, 20.6]) HEAT.push([hx, s * (HALF_WIDTH + 8.0)]);
  const drum = mergeGeometries(HEAT.map(([x, z]) => mergeGeometries([
    new THREE.CylinderGeometry(0.36, 0.4, 1.05, 14).translate(0, 0.62, 0), new THREE.CylinderGeometry(0.28, 0.3, 0.1, 10).translate(0, 0.05, 0),
  ]).translate(x, 0, z)));
  const heaters = new THREE.Mesh(drum, new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.6 }));
  heaters.castShadow = true;
  const glowGeo = mergeGeometries(HEAT.map(([x, z]) => new THREE.CylinderGeometry(0.37, 0.37, 0.12, 14, 1, true).translate(x, 1.0, z)));
  const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.9, 0.25) })); // HDR: a soft bloom
  const SN = 360, sPos = new Float32Array(SN * 3), sAge = new Float32Array(SN).fill(-1), sVel = new Float32Array(SN * 3);
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('aAge', new THREE.BufferAttribute(sAge, 1));
  const steam = new THREE.Points(sGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uScale: { value: 600 } },
    vertexShader: `attribute float aAge; uniform float uScale; varying float vA;
      void main() { float k = aAge / 2.6; vA = aAge < 0.0 || k >= 1.0 ? 0.0 : smoothstep(0.0, 0.12, k) * (1.0 - k) * 0.5;
        vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = vA <= 0.0 ? 0.0 : (0.5 + 1.6 * k) * uScale / max(0.5, -mv.z); }`,
    fragmentShader: `varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
      gl_FragColor = vec4(vec3(0.92), vA * pow(1.0 - r, 1.8)); }`,
  }));
  steam.frustumCulled = false;
  const heat = new THREE.Group(); heat.add(heaters, glow, steam); heat.visible = false; group.add(heat);
  let sCur = 0, sNext = 0;

  let dt0 = 0;
  const dq = new THREE.Quaternion(), dl = new THREE.Quaternion(), de = new THREE.Euler(), dp = new THREE.Vector3(), ds = new THREE.Vector3(1, 1, 1), dm = new THREE.Matrix4(), dv = new THREE.Vector3();
  function dance(dt, excite) {
    dt0 += dt;
    const e = Math.min(1, Math.max(0, (excite - 0.25) / 0.6));
    for (const d of dancers) {
      const ph = d.k * 0.9 + d.team * 2, beat = dt0 * (2.4 + 2.2 * e) * 3 + ph;
      dp.set(d.x, Math.abs(Math.sin(beat)) * 0.14 * e, d.z + Math.sin(dt0 * 0.7 + ph) * 0.2 * e);
      dq.setFromAxisAngle(up, Math.PI / 2 - d.yaw + Math.sin(beat * 0.5) * 0.25 * e);
      dq.multiply(dl.setFromEuler(de.set(0, 0, Math.sin(beat * 0.5) * (0.04 + 0.14 * e))));
      dm.compose(dp, dq, ds);
      for (const mm of [shirts, pants, heads, hairs]) mm.setMatrixAt(d.i, dm);
      for (const sd of [-1, 1]) { // pom-poms: at the hips when idle, overhead and shaking when the crowd is up
        const up2 = 0.9 + e * (0.65 + 0.2 * Math.sin(beat * 2 + sd));
        dm.compose(dv.set(sd * (0.3 + 0.28 * e), up2, 0.05).applyQuaternion(dq).add(dp), dq, ds);
        poms.setMatrixAt((d.team * DANCERS + d.k) * 2 + (sd > 0 ? 1 : 0), dm);
      }
    }
    for (const mm of [shirts, pants, heads, hairs, poms]) mm.instanceMatrix.needsUpdate = true;
  }
  const col = new THREE.Color(), wind = { x: 0, z: 0 };
  const HAIR = [0x1a1512, 0x2e2118, 0x4a3524, 0x8a6a40, 0x9a9a9a, 0x0e0e0e];
  const SKIN = [0xe8c1a0, 0xc68e6a, 0x8d5a3b, 0x5b3a26, 0xf1d2b6];
  return {
    propTris,
    setTeams(h, a) {
      const teams = [h, a];
      spots.forEach((p, i) => {
        const t0 = teams[p.team]; // (dancers use it)
        const r = (p.k * 7919 + i * 31) % 100 / 100;
        if (p.dn) { shirts.setColorAt(i, col.set(t0.colors.primary)); pants.setColorAt(i, col.set(0xf2f2f2)); heads.setColorAt(i, col.set(SKIN[(p.k * 2 + p.team) % SKIN.length])); hairs.setColorAt(i, col.set(HAIR[(p.k + p.team * 3) % HAIR.length])); return; }
        if (p.team < 0) col.set(r < 0.4 ? 0xd8d8d0 : r < 0.7 ? 0xc9a227 : 0x5c6b86); // photographers wear vests: near-black ones read as flat black cut-outs on snow
        else { const t = teams[p.team]; col.set(r < 0.45 ? t.colors.primary : r < 0.7 ? t.colors.secondary : r < 0.85 ? 0xeeeeee : 0x8a8d94); }
        shirts.setColorAt(i, col);
        pants.setColorAt(i, col.set(p.team < 0 || r > 0.2 ? (r > 0.6 ? 0x1e1f24 : 0x3a3c42) : 0x9c8c6c)); // dark, a few in khakis
        heads.setColorAt(i, col.set(SKIN[(p.k + i) % SKIN.length]));
        const r2 = (p.k * 104729 + i * 17) % 100 / 100; // cap in the team color, a visor, or hair
        hairs.setColorAt(i, col.set(p.team >= 0 && r2 < 0.5 ? teams[p.team].colors.primary : p.team < 0 && r2 < 0.5 ? 0x15161a : HAIR[(p.k + i * 3) % HAIR.length]));
      });
      for (const m2 of [shirts, pants, heads, hairs]) m2.instanceColor.needsUpdate = true;
      dancers.forEach((d) => poms.setColorAt((d.team * DANCERS + d.k) * 2, col.set(teams[d.team].colors.secondary)) || poms.setColorAt((d.team * DANCERS + d.k) * 2 + 1, col));
      poms.instanceColor.needsUpdate = true;
      coolers.forEach((c, k) => c.material.color.set(teams[k].colors.primary));
      teamProps.forEach((c, k) => c.material.color.set(teams[k].colors.primary));
    },
    /** Heaters out (snow games) or packed away. */
    setCold(on) { heat.visible = !!on; },
    setWind(x, z) { wind.x = x; wind.z = z; },
    /** Steam off the heaters (render only, Math.random is fine here); scale = pixels per yd at 1 yd for the point size. */
    update(dt, scale, excite = 0.2) {
      if (dt > 0) { dance(dt, excite); uTime.value += dt; }
      if (!heat.visible || dt <= 0) return;
      steam.material.uniforms.uScale.value = scale;
      sNext -= dt;
      while (sNext <= 0) {
        sNext += 0.022;
        const [x, z] = HEAT[(Math.random() * HEAT.length) | 0], i = sCur; sCur = (sCur + 1) % SN;
        const a = Math.random() * 6.283, r = Math.random() * 0.25;
        sPos.set([x + Math.cos(a) * r, 1.15, z + Math.sin(a) * r], i * 3);
        sVel.set([(Math.random() - 0.5) * 0.25, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.25], i * 3);
        sAge[i] = 0;
      }
      for (let i = 0; i < SN; i++) {
        if (sAge[i] < 0) continue;
        sAge[i] += dt; if (sAge[i] > 2.6) { sAge[i] = -1; continue; }
        const j = i * 3; sVel[j + 1] *= Math.exp(-0.6 * dt);
        sPos[j] += (sVel[j] + wind.x * 0.35 * Math.min(1, sAge[i])) * dt; sPos[j + 1] += sVel[j + 1] * dt; sPos[j + 2] += (sVel[j + 2] + wind.z * 0.35 * Math.min(1, sAge[i])) * dt; // AG5: drifts downwind as it rises
      }
      sGeo.attributes.position.needsUpdate = true; sGeo.attributes.aAge.needsUpdate = true;
    },
  };
}
