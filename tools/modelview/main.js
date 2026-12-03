// Real-time look at the baked player model (tools/blender/bake_player.py → art/model/game/player.glb) with the game's stadium
// lighting: the step before it goes into the game. Dev only: npm run dev, then /tools/modelview/ (never part of a build).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildStadium } from '../../src/render/stadium.js';
import { defaultTeams } from '../../src/data/teams.js';

const q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping; // the game's tone mapping (renderer.js)
renderer.toneMappingExposure = +(q.get('exposure') || 1.0);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(+(q.get('fov') || 30), innerWidth / innerHeight, 0.05, 200);
const look = new THREE.Vector3(0, +(q.get('y') || 1.05), 0);
const ang = THREE.MathUtils.degToRad(+(q.get('angle') || 30)), dist = +(q.get('dist') || 4.2);
camera.position.set(Math.sin(ang) * dist, look.y + 0.1, Math.cos(ang) * dist);
const controls = new OrbitControls(camera, renderer.domElement); controls.target.copy(look); controls.update();

// stadium light (the game's day HDRI), shown softly behind
new RGBELoader().load(new URL('../../src/assets/env/orlando_stadium_1k.hdr', import.meta.url).href, (hdr) => {
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr; if (!q.has('stadium')) scene.background = hdr; scene.backgroundBlurriness = 0.35; scene.backgroundIntensity = 0.6;
  scene.environmentIntensity = +(q.get('env') || 0.9);
});
const sun = new THREE.DirectionalLight(0xffffff, +(q.get('sun') || 2.2));
sun.position.set(3, 6, 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1, near: 0.5, far: 20 }); sun.shadow.bias = -0.0004;
scene.add(sun);
const rim = new THREE.DirectionalLight(0xbfd4ff, 1.2); rim.position.set(-2, 3, -4); scene.add(rim);
// turf
const turf = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0x2f5a22, roughness: 0.9 }));
turf.rotation.x = -Math.PI / 2; turf.receiveShadow = true; scene.add(turf);
// ?stadium: the game's own stadium and field around the model (world units there are yards: the model is scaled to match)
const YD = 1 / 0.9144;
if (q.has('stadium')) {
  try {
    const teams = defaultTeams();
    const st = buildStadium(renderer, teams[+(q.get('home') || 0)], teams[+(q.get('away') || 1)]);
    scene.add(st.group); turf.visible = false;
    scene.background = null; scene.backgroundIntensity = 1;
  } catch (e) { console.error('stadium:', e.message); }
}

new GLTFLoader().load(new URL('../../art/model/game/' + (q.has('lod') ? 'player_lod.glb' : 'player.glb'), import.meta.url).href, (g) => {
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    if (q.has('nosheen') && o.material.sheen !== undefined) o.material.sheen = 0;
    if (q.has('nonormal')) o.material.normalMap = null;
    if (q.has('mats')) console.log(o.name, o.material.type, 'sheen', o.material.sheen, 'rough', o.material.roughness, 'normal', !!o.material.normalMap);
  });
  if (q.has('stadium')) g.scene.scale.setScalar(YD);
  scene.add(g.scene);
  if (q.get('pose')) pose(g.scene, POSES[q.get('pose')] || POSES.ready);
  // ?team=11: a lineup of copies (two rows like a formation) to see the look and cost at game distance
  const n = +(q.get('team') || 0);
  if (n > 1) {
    turf.geometry = new THREE.PlaneGeometry(120, 60);
    for (let i = 1; i < n; i++) {
      const c = SkeletonUtils.clone(g.scene);
      const row = i % 2, k = Math.ceil(i / 2) * (i % 4 < 2 ? 1 : -1);
      c.position.set(k * 1.6, 0, row ? 2.4 : -0.2);
      if (q.has('stadium')) c.position.multiplyScalar(YD);
      c.rotation.y = Math.PI;
      scene.add(c);
    }
    g.scene.rotation.y = Math.PI;
  }
  window.__ready = true;
  document.getElementById('info').textContent += ` · ${count(g.scene)} triangles`;
}, undefined, (e) => { document.getElementById('info').textContent = 'load failed: ' + e.message; window.__ready = 'error'; });
function count(root) { let n = 0; root.traverse((o) => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return n | 0; }

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

// Poses (same numbers as tools/blender/render_action.py): each bone turned about a BODY axis through its own joint.
// Blender X (sideways) = three X; Blender Y (front-back) = three -Z; Blender Z (up) = three Y.
const POSES = {
  ready: { spine: [14, 10, 6], neck: -14, head: -10, thigh: -50, calf: 74, foot: -24, spreadleg: 6, upper: -34, lower: -44, armin: 34, fingers: 25 },
  tall: { spine: [0, 0, 0], neck: 0, head: 0, thigh: -8, calf: 14, foot: -6, spreadleg: 0, upper: -8, lower: -25, armin: 30, fingers: 15, look: 20 },
  run: { spine: [10, 8, 4], neck: -8, head: -6, thigh: 0, calf: 0, foot: 0, spreadleg: 2, upper: 0, lower: -85, armin: 10, fingers: 35,
    thigh_l: -68, calf_l: 100, foot_l: 10, thigh_r: 20, calf_r: 18, foot_r: 22, upper_l: 34, lower_l: -55, upper_r: -34, lower_r: -62, look: -6 },
};
const AX = { X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 0, -1), Z: new THREE.Vector3(0, 1, 0) };
function pose(root, p) {
  const bones = {}; root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const pq = new THREE.Quaternion(), r = new THREE.Quaternion();
  const turn = (name, axis, deg) => {
    const b = bones[name]; if (!b) return;
    root.updateMatrixWorld(true);
    b.parent.getWorldQuaternion(pq);
    r.setFromAxisAngle(AX[axis], THREE.MathUtils.degToRad(deg));
    // local' = pw^-1 · R · pw · local (a world-axis turn about the bone's own origin)
    const m = pq.clone().invert().multiply(r).multiply(pq);
    b.quaternion.premultiply(m);
  };
  // Blender's wturn: X positive = rotate about +X; the same sense here (three's X is Blender's X).
  ['spine_01', 'spine_02', 'spine_03'].forEach((n, i) => turn(n, 'X', p.spine[i]));
  turn('neck_01', 'X', p.neck); turn('head', 'X', p.head);
  if (p.look) turn('head', 'Z', p.look);
  for (const [s, sx] of [['l', 1], ['r', -1]]) {
    const g = (k) => (p[k + '_' + s] ?? p[k]);
    turn('thigh_' + s, 'X', g('thigh'));
    if (p.spreadleg) turn('thigh_' + s, 'Y', -sx * p.spreadleg);
    turn('calf_' + s, 'X', g('calf')); turn('foot_' + s, 'X', g('foot'));
    if (p.armin) turn('upperarm_' + s, 'Y', sx * p.armin);
    turn('upperarm_' + s, 'X', g('upper')); turn('lowerarm_' + s, 'X', g('lower'));
    for (const f of ['index', 'middle', 'ring', 'pinky']) for (const j of [1, 2, 3]) turn(`${f}_0${j}_${s}`, 'X', p.fingers);
  }
  root.updateMatrixWorld(true);
  // feet back on the turf
  let low = Infinity; const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!(o.isMesh && /Cleat/i.test(o.name))) return; // the cleats ride the foot bones (rigid), or are skinned
    if (o.isSkinnedMesh) o.skeleton.update();
    const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i += 7) {
      if (o.isSkinnedMesh) o.getVertexPosition(i, v); else v.fromBufferAttribute(o.geometry.attributes.position, i);
      v.applyMatrix4(o.matrixWorld); low = Math.min(low, v.y);
    }
  });
  if (isFinite(low)) root.position.y -= low;
}
