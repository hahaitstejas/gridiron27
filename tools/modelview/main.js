// Real-time look at the baked player model (tools/blender/bake_player.py → art/model/game/player.glb) with the game's stadium
// lighting: the step before it goes into the game. Dev only: npm run dev, then /tools/modelview/ (never part of a build).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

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
  scene.environment = hdr; scene.background = hdr; scene.backgroundBlurriness = 0.35; scene.backgroundIntensity = 0.6;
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

new GLTFLoader().load(new URL('../../art/model/game/player.glb', import.meta.url).href, (g) => {
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    if (q.has('nosheen') && o.material.sheen !== undefined) o.material.sheen = 0;
    if (q.has('nonormal')) o.material.normalMap = null;
    if (q.has('mats')) console.log(o.name, o.material.type, 'sheen', o.material.sheen, 'rough', o.material.roughness, 'normal', !!o.material.normalMap);
  });
  scene.add(g.scene);
  window.__ready = true;
  document.getElementById('info').textContent += ` · ${count(g.scene)} triangles`;
}, undefined, (e) => { document.getElementById('info').textContent = 'load failed: ' + e.message; window.__ready = 'error'; });
function count(root) { let n = 0; root.traverse((o) => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }); return n | 0; }

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
