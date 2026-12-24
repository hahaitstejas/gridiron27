import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { PlayArtOverlay } from './playArt.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import envDayUrl from '../assets/env/orlando_stadium_1k.hdr?url'; // CC0, Poly Haven: midday inside a stadium (stands in the reflections)
import envDuskUrl from '../assets/env/stadium_01_1k.hdr?url'; // CC0, Poly Haven: a stadium at sunset
import envDayLite from '../assets/env/orlando_stadium_512.hdr?url'; // half size for Low: ~1 MB less to download
import envDuskLite from '../assets/env/stadium_01_512.hdr?url';
import { buildStadium } from './stadium.js';
import { PlayerRenderer, FW_COUNT } from './players.js';
import { CameraRig } from './camera.js';
import { FieldLines, AimMark } from './lines.js';
import { Precipitation } from './weather.js';
import { Breath } from './breath.js';
import { Pyro } from './pyro.js';
import { TurfSpray } from './spray.js';
import { makeBall, makeTee } from './ball.js';
import { Presentation } from './presentation.js';
import { KickAim } from './kickAim.js';

// Lighting and sky by time of day (sky colors are linear RGB top / middle / horizon).
const EXPOSURE_K = 1.0; // Neutral vs the ACES-tuned exposures below
/**
 * The tone mapping (Neutral) squares everything dark (min channel under 0.08), which turned navy jerseys and the stands black.
 * Every lit surface adds back most of what it takes, so dark colors stay themselves in the shade. The turf opts out
 * (stadium.js `RAW_DARKS`): the field's green stays as it is (the owner's rule).
 */
THREE.ShaderChunk.opaque_fragment = `#ifndef RAW_DARKS
{ float mk = max(0.0, min(outgoingLight.r, min(outgoingLight.g, outgoingLight.b)));
  outgoingLight += 0.75 * (mk < 0.04 ? sqrt(mk / 6.25) - mk : 0.04); }
#endif
` + THREE.ShaderChunk.opaque_fragment;
// And they get more sky light than the turf: shaded sides of players, the bench and the stands read as shade, not as night.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/irradiance \+= (getHemisphereLightIrradiance\([^;]*\));/, `#ifdef RAW_DARKS
	irradiance += $1;
#else
	irradiance += 2.4 * $1;
#endif`);

const TIME_LOOKS = {
  day: { hemi: [0xdfeaff, 0x3a4a2a, 0.5], key: [0xfff2dc, 3.9], rim: [0xffffff, 1.2], fog: [0xa9c4e0, 220, 640], sky: [[0.18, 0.38, 0.78], [0.42, 0.62, 0.9], [0.78, 0.84, 0.9]], lamps: 0x9a9a9a, exposure: 0.95, grey: 1, pool: 0.15, shadow: [1.0, 3.5, 0.8] },
  dusk: { hemi: [0xffc9a8, 0x2a2a20, 0.48], key: [0xffb070, 3.0], rim: [0x8899ff, 1.2], fog: [0x4a3a50, 170, 460], sky: [[0.08, 0.1, 0.28], [0.45, 0.28, 0.4], [0.98, 0.55, 0.3]], lamps: 0xfff6dd, exposure: 1.05, grey: 0.5, dim: 0.85, pool: 0.6, shadow: [0.62, 2.0, 0.9] },
  // Night: a near-black sky with haze over the bowl (the far stands fall back into it), little ambient fill, the floodlit field carries the picture
  // (the crowd and stands dim: `dim`).
  night: { hemi: [0xb8c8ff, 0x18220f, 0.3], key: [0xf6f8ff, 3.3], rim: [0xaabbff, 1.5], fog: [0x141a2a, 90, 330], sky: [[0.004, 0.008, 0.022], [0.02, 0.03, 0.07], [0.12, 0.11, 0.16]], lamps: 0xfffaf0, exposure: 1.08, grey: 0.15, dim: 0.4, pool: 1, shadow: [0.95, 4.0, 0.75] },
};

/** Owns the WebGL renderer, scene, lights and all visual sub-systems. */
const _fxv = new THREE.Vector3(), _fxs = new THREE.Vector3();
const _bm = new THREE.Matrix4();
const _X = new THREE.Vector3(1, 0, 0);
const Q_ALONG = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); // the ball's long axis along the forearm

export class GameRenderer {
  constructor(container, home, away, lite = false) {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // 1.5 at most: on a Retina screen 2x is 78% more pixels (and the post chain runs on all of them) for a barely visible gain
    // with MSAA on; it was what made laptops run hot.
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.pixelRatio = this.maxPixelRatio;
    r.setPixelRatio(this.pixelRatio);
    r.setSize(container.clientWidth, container.clientHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    // AgX (Blender's default view transform): highlights roll off instead of clipping, so a white jersey under the key light
    // keeps its folds and shading instead of going flat white plastic (ACES did that); it runs darker, hence EXPOSURE_K.
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap; // (PCFSoft was removed from three; PCF + the 2048 map is soft enough)
    container.appendChild(r.domElement);
    this.renderer = r;

    const scene = new THREE.Scene();
    // A soft studio environment map for the PBR player materials (helmet shine, fabric sheen). Built once.
    const pmrem = new THREE.PMREMGenerator(r);
    const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.fog = new THREE.Fog(0x0b1020, 160, 420);
    this.scene = scene;

    // Night game lighting: cool sky fill + strong key light from the stadium lights.
    this.hemi = new THREE.HemisphereLight(0xb8c8ff, 0x203018, 1.1);
    scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xfff4e0, 2.4);
    key.position.set(-25, 60, 30);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 10; sc.far = 140; // follows the ball: tighter = crisper player shadows
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    scene.add(key.target);
    this.key = key;
    // (Key over fill: a strong key and a low hemisphere fill model the bodies; front light from the camera looked flat / 2D.)
    // Key light direction relative to the camera (ang: 0 = from behind the camera, PI/2 = from the side) and elevation.
    this.lightRig = { ang: 1.25, el: 0.72 }; // from the side, ~41 deg up: shadows run across the turf and bodies get a lit and a shaded side
    const rim = new THREE.DirectionalLight(0xaabbff, 0.6);
    rim.position.set(40, 40, -30);
    scene.add(rim);
    this.rim = rim;

    this.stadium = buildStadium(r, home, away);
    scene.add(this.stadium.group);
    this.players = new PlayerRenderer(scene, envMap);
    this.players.fwCount = FW_COUNT;
    // Image-based light for the players: a real outdoor sky / grass / sun environment (CC0 HDRI) replaces the studio room once
    // it loads, so uniforms, skin and helmets pick up believable sky fill, green bounce from the turf and sun reflections.
    // UPDATE 6.1 (the 2016-era look: mirror-glossy helmets with the stadium in them): one environment per time of day:
    // midday = a real stadium HDRI, dusk = a stadium at sunset, night = our own lit stadium captured into a cube map.
    this.envs = {};
    this.envKey = null;
    this.lite = lite;
    this.loadEnv('day', lite ? envDayLite : envDayUrl); // Z3: the menus use the day stadium too (one HDRI fewer to download)
    this.presentation = new Presentation(); // only the players use it (scene.environment would light the whole stadium)
    this.lines = new FieldLines(scene);
    this.precip = new Precipitation(scene);
    this.breath = new Breath(scene); // breath vapor in snow games
    this.pyro = new Pyro(scene); // flame cannons / fireworks (T4-T6)
    this.spray = new TurfSpray(scene); this.spray.puddleAt = (x, z) => this.stadium?.puddleAt?.(x, z) || 0; // turf kicked up by cuts and tackles

    this.ball = makeBall(); // pointed leather ball with laces (render/ball.js)
    this.ball.castShadow = true;
    scene.add(this.ball);
    this._tees = new WeakMap();
    this.tee = makeTee(); // kickoff tee: stays on the turf after the kick until the play is over
    scene.add(this.tee);
    // The coin for the pregame toss (E9): a small gold disc (a real one is 1.5 in; this one is a touch bigger so it reads from the camera).
    this.coin = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.018, 28), [new THREE.MeshBasicMaterial({ color: 0xb98a2a }), new THREE.MeshBasicMaterial({ color: 0xffd45e }), new THREE.MeshBasicMaterial({ color: 0xf0c040 })]); // unlit: the stadium has no scene environment for a metal to reflect
    this.coin.visible = false;
    scene.add(this.coin);
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.18, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.02;
    scene.add(this.ballShadow);
    // S1 contact shadows: one soft dark blob under every drawn body (a single instanced draw; ambient occlusion where the cleats meet the turf).
    const bc = document.createElement('canvas'); bc.width = bc.height = 64;
    const bx = bc.getContext('2d'), bg = bx.createRadialGradient(32, 32, 0, 32, 32, 32);
    bg.addColorStop(0, 'rgba(0,0,0,0.85)'); bg.addColorStop(0.55, 'rgba(0,0,0,0.4)'); bg.addColorStop(1, 'rgba(0,0,0,0)');
    bx.fillStyle = bg; bx.fillRect(0, 0, 64, 64);
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 80);
    this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1;
    scene.add(this.blobs);

    // Kick aim arrow and penalty flag.
    const aimGeo = new THREE.ConeGeometry(0.5, 1.6, 3);
    aimGeo.rotateZ(-Math.PI / 2);
    this.aim = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.25), new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.85, depthWrite: false }));
    shaft.rotation.x = -Math.PI / 2; shaft.position.x = 3;
    const tip = new THREE.Mesh(aimGeo, new THREE.MeshBasicMaterial({ color: 0xffe14d }));
    tip.position.set(6.6, 0.05, 0); tip.scale.y = 0.2;
    this.aim.add(shaft, tip);
    this.aim.position.y = 0.04;
    this.aim.visible = false;
    scene.add(this.aim);
    // Penalty flag: a yellow square of cloth knotted round a weight in the middle (thrown by an official, see showFlag).
    {
      const fm = new THREE.MeshLambertMaterial({ color: 0xffd400, emissive: 0x332a00, side: THREE.DoubleSide });
      const cloth = new THREE.PlaneGeometry(0.4, 0.4, 4, 4);
      cloth.rotateX(-Math.PI / 2);
      const cp = cloth.attributes.position; // the corners droop from the knot
      for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), z = cp.getZ(i); cp.setY(i, -0.05 * (x * x + z * z) / 0.08 + 0.01 * Math.sin(x * 19 + z * 7)); }
      cloth.computeVertexNormals();
      this.flag = new THREE.Group();
      const c = new THREE.Mesh(cloth, fm); c.castShadow = true;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), fm); knot.position.y = 0.02; knot.castShadow = true;
      this.flag.add(c, knot);
    }
    this.flag.visible = false;
    scene.add(this.flag);
    // R6: the head coach's challenge flag, a red twin of the yellow one (own group, same shapes).
    this.flagRed = this.flag.clone(); this.flagRed.traverse((o) => { if (o.material) o.material = o.material.clone(), o.material.color.set(0xd01818), o.material.emissive.set(0x300404); });
    this.flagRed.visible = false; scene.add(this.flagRed);
    this.playArt = new PlayArtOverlay(scene);
    this.aimMark = new AimMark(scene); // keyboard + mouse: where the throw goes
    this.kickAim = new KickAim(scene); // field goal beam, kickoff landing zone + target (render/kickAim.js)

    this.rig = new CameraRig(container.clientWidth / container.clientHeight);
    this.container = container;
    this.setupPost();
    window.addEventListener('resize', () => this.resize());
    this.frameTimes = [];
    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
  }

  /** Time of day and weather for this game ({ type, wind, time } from game/weather.js). */
  /** Load an HDRI once (cached); when it's the one the current time of day wants, hand it to the players. */
  loadEnv(key, url) {
    if (this.envs[key]) return;
    this.envs[key] = 'loading';
    new HDRLoader().load(url, (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envs[key] = pm.fromEquirectangular(tex).texture;
      pm.dispose(); tex.dispose();
      if (this.envKey === key || (key === 'day' && !this.envKey)) this.players.setEnvMap(this.envs[key]);
    }, undefined, () => { this.envs[key] = null; /* keep what we have */ });
  }

  /** Night: render the stadium as it is (lights on, crowd, video boards) from midfield, chest high, into the environment. */
  captureNightEnv() {
    if (this.envs.night) { this.players.setEnvMap(this.envs.night); return; }
    try {
      const P = this.players;
      const hide = [...Object.values(P.parts), P.contact, P.ring, P.ring2, P.pulse, P.landMark, this.precip?.rain, this.precip?.snow, this.precip?.leaves].filter((o) => o && 'visible' in o);
      const was = hide.map((o) => o.visible);
      hide.forEach((o) => { o.visible = false; });
      const pm = new THREE.PMREMGenerator(this.renderer);
      const exp = this.renderer.toneMappingExposure;
      const rt = pm.fromScene(this.scene, 0.02, 0.5, 900, { position: new THREE.Vector3(0, 1.6, 0) });
      this.renderer.toneMappingExposure = exp;
      pm.dispose();
      hide.forEach((o, i) => { o.visible = was[i]; });
      this.envs.night = rt.texture;
      if (this.envKey === 'night') this.players.setEnvMap(rt.texture);
    } catch (e) { console.warn('night environment:', e?.message || e); }
  }

  useEnvFor(time) {
    const key = time === 'day' ? 'day' : time === 'dusk' ? 'dusk' : 'night';
    this.envKey = key;
    if (key === 'night') { requestAnimationFrame(() => requestAnimationFrame(() => { if (this.envKey === 'night') this.captureNightEnv(); })); return; }
    const env = this.envs[key];
    if (env && env !== 'loading') this.players.setEnvMap(env);
    else this.loadEnv(key, key === 'day' ? (this.lite ? envDayLite : envDayUrl) : (this.lite ? envDuskLite : envDuskUrl));
  }

  /** Snow games: feet clear the snow as players run (a print every ~0.6 yd, left / right of the path), a body on the ground a patch. */
  wearSnow(sim) {
    const W = (this._wear ||= new Map());
    if (this._wearSim !== sim) { W.clear(); this._wearSim = sim; }
    for (const p of sim.players || []) {
      const w = W.get(p.id);
      if (!w) { W.set(p.id, { x: p.x, z: p.z, side: 1, down: p.anim === 'down' }); continue; }
      const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz);
      if (d > 0.6) {
        const nx = -dz / d, nz = dx / d;
        // Prints every ~0.6 yd along the way since the last one (a slow frame can cover several); a jump of 10+ = a new play's spot.
        if (d < 10) for (let k = 0.6; k <= d + 0.01; k += 0.6) {
          const x = w.x + dx * (k / d), z = w.z + dz * (k / d);
          this.stadium.wearSnow(x + nx * 0.14 * w.side, z + nz * 0.14 * w.side, 0.3, 0.55); // the print
          this.stadium.wearSnow(x, z, 0.75, 0.07); // the path wears in where many feet go
          w.side = -w.side;
        }
        w.x = p.x; w.z = p.z;
      }
      const down = p.anim === 'down';
      if (down && !w.down) this.stadium.wearSnow(p.x, p.z, 1.0, 0.6);
      w.down = down;
    }
  }

  /** Grass / artificial turf wear (F1), every 3rd draw: paths and falls wear the field between the hashes, the line of scrimmage and the
   *  goal-post ends wear faster, hard cuts and landings leave divots. Rates: a 0.9-yd stride stamps 0.02 trample (r 0.8), x1.6 at the
   *  ball's spot, x2 inside 12 yd of the goal posts; a body on the ground 0.07 + a 0.5 divot (r 0.45); a cut of 35+ deg at 5+ yd/s a 0.35 divot. */
  wearTurf(sim) {
    this._twN = ((this._twN || 0) + 1) % 3; if (this._twN) return;
    const T = (this._twear ||= new Map());
    if (this._twSim !== sim) { T.clear(); this._twSim = sim; this._twSpot = false; }
    const st = this.stadium, bx = sim.ball?.x;
    if (!this._twSpot && Number.isFinite(bx)) { this._twSpot = true; st.wearTurf(bx, sim.ball.z || 0, 2.2, 0.05); } // a new play: the spot gets stood on
    for (const p of sim.players || []) {
      const w = T.get(p.id), down = p.anim === 'down';
      if (!w) { T.set(p.id, { x: p.x, z: p.z, ang: 0, down }); continue; }
      const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz);
      const goal = Math.abs(p.x) > 48 ? 2 : 1;
      if (d > 0.9 && d < 10) {
        const ang = Math.atan2(dz, dx), sp = d / (3 / 60);
        for (let k = 0.9; k <= d + 0.01; k += 0.9) st.wearTurf(w.x + dx * (k / d), w.z + dz * (k / d), 0.8, 0.03 * goal * (Number.isFinite(bx) && Math.abs(p.x - bx) < 6 ? 1.6 : 1));
        let da = Math.abs(ang - w.ang); if (da > Math.PI) da = 2 * Math.PI - da;
        if (w.ang !== 0 && da > 0.61 && sp > 5) st.wearTurf(p.x, p.z, 0.35, 0.03, 0.35); // a hard cut digs in
        w.ang = ang; w.x = p.x; w.z = p.z;
      } else if (d >= 10) { w.x = p.x; w.z = p.z; w.ang = 0; }
      if (down && !w.down) st.wearTurf(p.x, p.z, 0.45, 0.07 * goal, 0.5);
      if (p.anim === 'toetap') st.wearTurf(p.x, p.z, 0.16, 0.05, 0.45); // PG4: the dragged toes scuff the turf at the sideline
      w.down = down;
    }
  }

  setConditions(c = {}) {
    const look = TIME_LOOKS[c.time] || TIME_LOOKS.night;
    this.useEnvFor(c.time);
    const wet = c.type === 'rain' || c.type === 'snow';
    { const m = this.ball.material; m.color.setScalar(c.type === 'rain' ? 0.72 : 1); m.roughness = c.type === 'rain' ? 0.3 : 0.58; } // CK9: a wet ball is darker and glossy
    const grey = new THREE.Color().setRGB(0.36, 0.38, 0.42).multiplyScalar(look.grey);
    this.hemi.color.set(look.hemi[0]); this.hemi.groundColor.set(look.hemi[1]); this.hemi.intensity = look.hemi[2] * (wet ? 0.9 : 1);
    this.key.color.set(look.key[0]); this.key.intensity = look.key[1] * (wet ? 0.55 : 1);
    this.rim.color.set(look.rim[0]); this.rim.intensity = look.rim[1];
    const fog = new THREE.Color(look.fog[0]);
    if (wet) fog.lerp(grey, 0.6);
    this.scene.fog.color.copy(fog);
    this.scene.fog.near = wet ? look.fog[1] * 0.45 : look.fog[1];
    this.scene.fog.far = wet ? look.fog[2] * 0.6 : look.fog[2];
    const sky = this.stadium.sky;
    [sky.uTop, sky.uMid, sky.uHor].forEach((u, i) => { u.value.setRGB(...look.sky[i]); if (wet) u.value.lerp(grey, 0.75); });
    // Clouds (F9): fair-weather scatter ~25%, rain overcast ~85%, snow flat overcast, night barely there.
    const dark = c.time === 'night', cl = c.type === 'rain' ? 0.85 : c.type === 'snow' ? 1 : 0.25;
    sky.uCover.value = dark ? (c.type === 'clear' || !c.type ? 0.1 : cl * 0.5) : cl;
    sky.uFlat.value = c.type === 'snow' ? 1 : c.type === 'rain' ? 0.6 : 0;
    sky.uCloudLit.value.setRGB(...(dark ? [0.05, 0.06, 0.1] : c.time === 'dusk' ? [1.0, 0.62, 0.45] : [1, 1, 1]));
    sky.uCloudDark.value.setRGB(...(dark ? [0.02, 0.025, 0.05] : c.time === 'dusk' ? [0.38, 0.3, 0.42] : [0.62, 0.68, 0.78]));
    if (wet) { sky.uCloudLit.value.lerp(grey, dark ? 0.3 : 0.85).multiplyScalar(dark ? 1 : 1.15); sky.uCloudDark.value.lerp(grey, 0.9).multiplyScalar(0.75); }
    const wx = c.wind?.x || 0, wz = c.wind?.z || 0;
    sky.uDrift.value.set(0.004 + wx * 0.0015, 0.0015 + wz * 0.0015); // slow drift along the wind
    this.setLensRain?.(c.type === 'rain' ? 1 : 0); // F10: droplets on the lens in rain games
    this.stadium.lampMat.color.set(look.lamps); this._lampBase = this.stadium.lampMat.color.clone(); this._night = c.time !== 'day'; this._glowMax = c.time === 'night' ? 0.9 : 0.55; // BE8: dusk lamps come on too
    this.stadium.glow.material.opacity = c.time === 'night' ? 0.9 : c.time === 'dusk' ? 0.55 : 0;
    this.stadium.snow.visible = c.type === 'snow';
    this.stadium.setDim?.(look.dim ?? 1);
    this.stadium.setPool?.(look.pool ?? 0.5);
    const wetNight = wet ? (c.time === 'night' ? 1 : c.time === 'dusk' ? 0.5 : 0) : 0;
    this.stadium.setAtmos?.({ mist: wetNight, glare: c.time === 'night' ? 1 : c.time === 'dusk' ? 0.5 : 0, lit: c.time === 'night' ? 1 : c.time === 'dusk' ? 0.5 : 0, rain: c.type === 'rain' ? wetNight : 0, shade: c.time === 'night' ? 0 : c.type === 'clear' ? (c.time === 'dusk' ? 1 : 0.8) : 0.15, clouds: c.time === 'night' ? 0 : c.type === 'rain' ? 0.35 : c.type === 'snow' ? 0.2 : c.time === 'dusk' ? 0.6 : 1 }); // O2 / O3 / O6 / O16
    this.players.setNight?.(c.time === 'night' ? 1 : c.time === 'dusk' ? 0.5 : 0); // AQ9
    this.stadium.setCold?.(c.type === 'snow'); // sideline heaters steaming in the cold
    this.stadium.clearSnowWear?.(); this._wear?.clear();
    this.stadium.clearTurfWear?.(); this._twear?.clear(); this._twSim = null; // and fresh turf
    this.stadium.setTurfSurface?.(this._surface, c.type === 'rain' || c.type === 'snow'); // a fresh, untouched snow field each game
    this.stadium.setPuddles?.(c.type === 'rain' ? 1 : 0, this.scene.fog?.color && this.scene.fog.color.clone().lerp(new THREE.Color(1, 1, 1), 0.3)); // O14: standing water in rain games, mirroring the (grey) sky
    this.stadium.setFlashes?.(c.time === 'night' ? 1 : c.time === 'dusk' ? 0.45 : 0); // camera flashes in the stands
    // Shadow look per time: [key elevation (rad), PCF blur radius, darkness]. A midday sun is high (short shadows) and soft-edged
    // through the haze; dusk is low and crisper; night floodlights from many banks give short, soft, lighter shadows.
    const [el, rad, sInt] = look.shadow || [0.72, 2, 1];
    this.lightRig.el = el; this.key.shadow.radius = rad; this.key.shadow.intensity = sInt * (wet ? 0.7 : 1);
    this.renderer.toneMappingExposure = look.exposure * EXPOSURE_K;
    this.precip.set(c.type, c.wind, c.holiday || null);
    this.breath.set(c);
    this.pyro.clear(); this.pyro.setWind(c.wind);
    this.stadium.setWind?.(c.wind?.x || 0, c.wind?.z || 0);
    this.cond = c; this.spray.set(c, this._surface);
    this.baseExposure = look.exposure * EXPOSURE_K;
    this.cond = c;
  }

  /** Timeout cutaway: frame the video board on the side `side` (±1) for `secs`. */
  /** The toss coin (E9): world position and the turns about x (null hides it). */
  setCoin(pos, turns = 0) {
    this.coin.visible = !!pos;
    if (pos) { this.coin.position.set(pos.x, pos.y, pos.z); this.coin.rotation.set(turns * Math.PI * 2, 0.4, 0); }
  }

  boardShot(side = 1, secs = 2.4) { this.boardSide = side >= 0 ? 1 : -1; this.boardT = this.boardDur = secs; this.boardKind = 'board'; }
  /** Touchdown cut-away: fans going wild in the end-zone stands with the video board (flashing TOUCHDOWN) above them. */
  /** Coordinator cut-away (Dec 2026): a tight sideline shot of a team's coordinator with his play sheet up, from the field side. */
  coachShot(team, secs = 2.8, role = null) {
    this.boardSide = 1; this.coachTeam = team; this.boardT = this.boardDur = secs; this.boardKind = 'coach'; this.presentation.coordCut = { team, t: secs };
    const co = role && this.presentation.bench?.find((b) => b.coord && b.team === team);
    if (co && co.photo !== co.faces[role]) { co.photo = co.faces[role]; this.presentation.benchRev = (this.presentation.benchRev || 0) + 1; } // the one coordinator figure wears the OC's or the DC's photo (players.setColors repaints on the change)
  }
  /** Break cut (E6, Dec 2026): a slow crane from a high corner of the bowl down over the field; `side` ±1 picks the end, `corner` ±1 the sideline. */
  craneShot(side = 1, corner = 1, secs = 2.5) { this.boardSide = side >= 0 ? 1 : -1; this.craneZ = corner >= 0 ? 1 : -1; this.boardT = this.boardDur = secs; this.boardKind = 'crane'; }
  /** N3 / N4: a close-up of a player at the line (`p` = the sim player, `dir` = the way his face points: +1 / -1 along x). */
  faceShot(p, dir, secs = 1.4) { this.shotP = p; this.shotDir = dir >= 0 ? 1 : -1; this.boardT = this.boardDur = secs; this.boardKind = 'face'; }
  /** A sideline scene (presentation.js SCENES): `n` picks the angle and the move (push in, drift past, pull back). */
  sceneShot(team, kind, n = 0, secs = 3.2) {
    const men = (this.presentation.bench || []).filter((b) => b.team === team && b.scene === kind);
    if (!men.length) return false;
    const mid = (k) => men.reduce((a, b) => a + b[k], 0) / men.length, z = mid('z'), s = Math.sign(z), low = men.every((b) => b.seat);
    const at = { x: mid('x'), y: low ? 0.98 : kind === 'board' ? 0.95 : 1.4, z }, far = 2.6 + men.length * 0.45 + (kind === 'hype' ? 1.2 : 0);
    const yaw = (n % 2 ? -1 : 1) * ((kind === 'board' ? 0.8 : 0.35) + (n % 3) * 0.12), move = n % 3;
    const spot = (k) => { const e = k * k * (3 - 2 * k), a = yaw * (move === 1 ? 1 - 1.6 * e : 1), d = far * (move === 0 ? 1.12 - 0.27 * e : move === 2 ? 0.85 + 0.27 * e : 1); return { x: at.x + Math.sin(a) * d, y: at.y + (low ? 0.45 : 0.25), z: at.z - s * Math.cos(a) * d }; };
    this.scene = { at, spot }; this.presentation.scene = { team, kind, at, cam: spot(0) };
    this.boardT = this.boardDur = secs; this.boardKind = 'scene';
    return true;
  }
  /** N9 / N10: a high wide aerial over the bowl; `low` = the weather establishing shot (closer, over the near sideline), else the blimp. */
  /** AP4: a slow push in on the offense's huddle at (x, z); `dir` = the offense's direction. */
  huddleShot(x, z, dir, secs = 6) { this.shotAt = { x, z, dir }; this.boardT = this.boardDur = secs; this.boardKind = 'huddle'; }
  /**
   * UA2: a tight shot from behind / beside two players walking back after an ordinary play (linemen first), so the name and
   * number on the back read. False when no pair is up and walking (the caller skips the cut).
   */
  pairShot(secs = 1.6) {
    const ds = this.presentation.disp || [], LINE = /^(LT|LG|C|RG|RT|LE|RE|LDT|RDT|NT|DT\d?)$/;
    const up = ds.map((d, i) => ({ d, i })).filter(({ d }) => d && !d.down && d.anim !== 'getup' && Math.hypot(d.vx, d.vz) > 0.6);
    let best = null, bs = 1e9;
    for (const a of up) for (const b of up) {
      if (b.i <= a.i || a.d.team !== b.d.team) continue;
      const gap = Math.hypot(a.d.x - b.d.x, a.d.z - b.d.z), sc = gap + (LINE.test(a.d.slot) && LINE.test(b.d.slot) ? 0 : 4);
      if (gap > 0.7 && gap < 3.2 && sc < bs) { bs = sc; best = [a.i, b.i]; }
    }
    if (!best) return false;
    this.pair = best; this.pairSide = (best[0] + best[1]) % 2 ? 1 : -1; this.pairU = null;
    this.boardT = this.boardDur = secs; this.boardKind = 'pair';
    return true;
  }
  /** AP8: a sideline shot of `team`'s players walking back to their bench. */
  walkShot(team, secs = 1.5) { this.coachTeam = team; this.boardT = this.boardDur = secs; this.boardKind = 'walk'; }
  aerialShot(side = 1, low = false, secs = 2.2) { this.boardSide = side >= 0 ? 1 : -1; this.aerialLow = low; this.boardT = this.boardDur = secs; this.boardKind = 'aerial'; }
  refShot(secs = 3.4) { this.boardT = this.boardDur = secs; this.boardKind = 'ref'; } // EK4: the referee announcing a foul
  crowdShot(side = 1, secs = 2.2) { this.boardSide = side >= 0 ? 1 : -1; this.boardT = this.boardDur = secs; this.boardKind = 'crowd'; }

  /** Touchdown light show: the stadium lights pulse for a couple of seconds. */
  lightShow(secs = 2.4) { this.flashT = secs; }

  /** Dynamic lighting each frame: the light show, and a dusk game slowly getting darker as it goes on (k = 0..1). */
  updateLighting(dt, progress = null) {
    let exp = this.baseExposure ?? this.renderer.toneMappingExposure;
    if (progress !== null && this.cond?.time === 'dusk') {
      exp *= 1 - Math.min(1, progress) * 0.18;
      this.stadium.glow.material.opacity = 0.55 + Math.min(1, progress) * 0.35;
    }
    if (this.flashT > 0) {
      this.flashT -= dt;
      exp *= 1 + 0.28 * Math.max(0, Math.sin(this.flashT * 22)) * Math.min(1, this.flashT);
    }
    this.renderer.toneMappingExposure = exp * (this._adapt ?? 1); // S3: eye adaptation (cameraFx)
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    if (this.composer) { this.composer.setPixelRatio(this.pixelRatio); this.composer.setSize(w, h); this.dof?.uniforms.uTexel.value.set(1 / (w * this.pixelRatio), 1 / (h * this.pixelRatio)); }
    this.rig.resize(w / h);
  }

  /**
   * Broadcast look (Settings → Graphics): an HDR render target with MSAA, a soft bloom on the stadium lights, glossy
   * helmets and white paint, then tone mapping and a grade (a little contrast and saturation, a gentle vignette).
   * 'low' skips all of it and draws straight to the screen.
   */
  setupPost() {
    const r = this.renderer, w = this.container.clientWidth, h = this.container.clientHeight;
    const rt = new THREE.WebGLRenderTarget(w * this.pixelRatio, h * this.pixelRatio, { type: THREE.HalfFloatType, samples: 4 });
    rt.depthTexture = new THREE.DepthTexture(w * this.pixelRatio, h * this.pixelRatio); // read by the depth of field (resolved from MSAA)
    const c = new EffectComposer(r, rt);
    c.setPixelRatio(this.pixelRatio);
    c.setSize(w, h);
    this.renderPass = new RenderPass(this.scene, this.rig.camera);
    c.addPass(this.renderPass);
    // Bad-pixel scrub (Dec 2026, the user's black flashes): a NaN / infinite pixel from any shader is spread by the bloom's
    // blur mips into a big black block for that frame. Clear them (and cap wild highlights) before bloom and depth of field.
    // A bit test on the float, not isnan(): fast-math GPU compilers may fold isnan() away.
    this.scrub = new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        bool bad(float x){ return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
        void main(){
          vec4 c = texture2D(tDiffuse, vUv);
          if (bad(c.r) || bad(c.g) || bad(c.b) || bad(c.a)) c = vec4(0.0, 0.0, 0.0, 1.0);
          gl_FragColor = vec4(min(c.rgb, vec3(256.0)), c.a);
        }`,
    });
    c.addPass(this.scrub);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.5, 1.6);
    c.addPass(this.bloom);
    // Depth of field (high only): blur grows with the distance (from the scene's depth buffer) to the focus point, the
    // camera's look-at: stands, sky and the near sideline go soft, the play stays sharp, the broadcast look.
    this.dof = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
        uNear: { value: 0.5 }, uFar: { value: 1000 }, uFocus: { value: 30 }, uMax: { value: 5 }, uDead: { value: 0.3 },
        uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform vec2 uTexel; uniform float uNear, uFar, uFocus, uMax, uDead; uniform mat4 uInvProj, uCamWorld; varying vec2 vUv;
        float coc(vec2 uv){
          float z = texture2D(tDepth, uv).r;
          vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); v.xyz /= v.w;
          vec3 w = (uCamWorld * vec4(v.xyz, 1.0)).xyz;
          // The field itself (turf, end zones, anyone standing on it) is never blurred, only the stands, sky and what's
          // outside the field: a far end zone going soft looked wrong.
          if (abs(w.x) < 63.0 && abs(w.z) < 31.0 && w.y < 4.0) return 0.0;
          float dist = length(v.xyz);
          return clamp((abs(min(dist, 160.0) - uFocus) - uDead * uFocus) / (uFocus * 0.85), 0.0, 1.0);
        }
        void main(){
          float c0 = coc(vUv);
          vec3 acc = texture2D(tDiffuse, vUv).rgb; float wsum = 1.0;
          if (c0 > 0.02) {
            float R = c0 * uMax;
            for (int i = 1; i <= 10; i++) {
              float fi = float(i), a = fi * 2.39996, r = sqrt(fi / 10.0) * R;
              vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
              float w = 0.15 + coc(uv); // sharp samples count less: a player in focus doesn't smear into the blur behind him
              acc += texture2D(tDiffuse, uv).rgb * w; wsum += w;
            }
          }
          gl_FragColor = vec4(acc / wsum, 1.0);
        }`,
    });
    this.dof.uniforms.uTexel.value.set(1 / (w * this.pixelRatio), 1 / (h * this.pixelRatio));
    c.addPass(this.dof);
    c.addPass(new OutputPass());
    // Rain on the lens (F10): a few beads of water that refract the picture and slide down. Off (pass disabled) unless
    // setLensRain(k > 0); after tone mapping so the refracted picture is the final one. No-op on 'low' (no post chain).
    this.lens = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uStr: { value: 0 }, uAspect: { value: w / Math.max(1, h) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uStr, uAspect; varying vec2 vUv;
        float h11(float n){ return fract(sin(n * 91.345 + 17.13) * 43758.5453); }
        void main(){
          vec2 off = vec2(0.0); float shade = 0.0;
          for (int i = 0; i < 14; i++) {
            float fi = float(i);
            float per = 4.5 + h11(fi + 3.0) * 3.5;               // life of this drop, s
            float tt = uTime / per + h11(fi + 7.0);
            float cyc = floor(tt), ph = fract(tt);
            float sd = fi * 13.0 + cyc * 5.0;
            vec2 p0 = vec2(h11(sd + 1.0) * uAspect, 0.15 + h11(sd + 2.0) * 0.8);
            float r = 0.012 + h11(sd + 4.0) * 0.016;              // bead radius (screen height units)
            float slide = smoothstep(0.35, 1.0, ph);               // beads for a while, then runs down
            vec2 p = p0 + vec2(sin(ph * 9.0 + sd) * 0.004 * slide, -slide * slide * (0.12 + h11(sd + 5.0) * 0.18));
            float life = smoothstep(0.0, 0.06, ph) * (1.0 - smoothstep(0.88, 1.0, ph));
            vec2 d = vec2(vUv.x * uAspect, vUv.y) - p;
            d.y *= 0.8;                                            // slightly tall drop
            float l = length(d);
            float m = (1.0 - smoothstep(r * 0.8, r, l)) * life;
            // a lens: the picture inside is flipped / magnified, so look the opposite way from the center
            off += -d * 0.9 * m;
            float rim = smoothstep(r * 0.55, r * 0.95, l) * m; shade -= rim * 0.12;            // a thin dark edge (the drop bends light away)
            shade += (1.0 - smoothstep(0.0, r * 0.22, length(d - vec2(-0.3, 0.35) * r))) * life * 0.35; // a small specular glint
          }
          off.x /= uAspect;
          vec3 c = texture2D(tDiffuse, clamp(vUv + off * uStr, 0.001, 0.999)).rgb;
          c = max(c + vec3(shade * uStr), vec3(0.0));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.lens.enabled = (this._lensK || 0) > 0;
    c.addPass(this.lens);
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uVig: { value: 0.16 }, uSat: { value: 1.1 }, uCon: { value: 1.1 }, uTime: { value: 0 }, uGrain: { value: 0.02 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uCA: { value: 0 }, uBlur: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector3() }, uAsp: { value: 1.78 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uSat, uCon, uTime, uGrain, uCA, uAsp; uniform vec3 uTint, uSun; uniform vec2 uBlur; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          vec2 rd = vUv - 0.5;
          // S9: tiny chromatic aberration toward the edges (replays only); S10: a short directional blur on fast camera whips (high only).
          if (uCA > 0.0) { vec2 o = rd * dot(rd, rd) * uCA; c = vec3(texture2D(tDiffuse, vUv + o).r, c.g, texture2D(tDiffuse, vUv - o).b); }
          if (dot(uBlur, uBlur) > 0.0) { for (int i = 1; i <= 4; i++) c += texture2D(tDiffuse, vUv + uBlur * float(i) * 0.25).rgb + texture2D(tDiffuse, vUv - uBlur * float(i) * 0.25).rgb; c /= 9.0; }
          // S5: low sun glare (dusk, camera facing it): a warm halo with a faint horizontal streak at the sun's screen spot.
          if (uSun.z > 0.0) { vec2 sd = (vUv - uSun.xy) * vec2(uAsp, 1.0); float sr = length(sd); c += vec3(1.0, 0.62, 0.3) * uSun.z * (0.5 * exp(-sr * 5.0) + 0.9 * exp(-sr * sr * 120.0) + 0.25 * exp(-abs(sd.y) * 45.0) * exp(-abs(sd.x) * 2.5)); }
          c *= uTint; // S8: per broadcast package
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, uSat);
          // Contrast and the S-curve leave the darks alone (they clipped navy jerseys and the stands to black); lit grass and up get all of it.
          float dk = smoothstep(0.02, 0.24, l);
          c = mix(c, (c - 0.5) * uCon + 0.5, dk);
          // Filmic split tone: shadows lean cool teal, highlights warm, a soft S-curve so the picture has depth instead of one flat exposure.
          float lm = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c += vec3(-0.012, 0.004, 0.02) * (1.0 - smoothstep(0.0, 0.45, lm));
          c += vec3(0.02, 0.008, -0.016) * smoothstep(0.55, 1.0, lm);
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.28 * dk);
          vec2 d = vUv - 0.5;
          c *= 1.0 - uVig * smoothstep(0.35, 0.85, length(d * vec2(1.25, 1.0)));
          c += (hash(vUv * vec2(1731.0, 977.0) + fract(uTime) * 61.0) - 0.5) * uGrain * (1.0 - lm * 0.6); // film grain, stronger in the shadows
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`,
    });
    c.addPass(this.grade);
    this.composer = c;
  }

  /** Rain on the lens strength (0 = off, 1 = a light shower of drops); set from setConditions. Needs the post chain (not 'low'). */
  setLensRain(k = 0) {
    this._lensK = Math.max(0, Math.min(1, +k || 0));
    if (this.lens) { this.lens.uniforms.uStr.value = this._lensK; this.lens.enabled = this._lensK > 0 && this.quality !== 'low'; }
  }

  /** AQ1: at night the light banks flicker on over the first second of the intro (k = intro time in s; >= 1.2 = fully on). */
  lampsOn(t) {
    if (!this._night || !this._lampBase) return;
    // BE8: the banks come on one after another (the lamp mesh is one material, so the glow sprites' share of the opacity staggers it).
    const k = t >= 1.2 ? 1 : Math.min(1, t / 1.0) * (Math.sin(t * 47) > -0.2 || t > 0.9 ? 1 : 0.25);
    this.stadium.lampMat.color.copy(this._lampBase).multiplyScalar(k);
    this.stadium.glow.material.opacity = (this._glowMax || 0.9) * k;
    // BE1: haze rolls out of both team tunnels during the run-out (the 2nd shot), reusing the pyro smoke pool.
    if (this.quality !== 'low' && t > 3 && t < 6.4 && (this._fogT = (this._fogT || 0) + 1) % 4 === 0)
      for (const sg of [-1, 1]) this.pyro.add(sg * 71, 0.6 + Math.random() * 1.5, (Math.random() - 0.5) * 3, -sg * (1.5 + Math.random()), 0.3, (Math.random() - 0.5) * 0.8, 3.5, 4 + Math.random() * 2, 0.55, 0.56, 0.6, true, 0.05);
  }

  /** Graphics quality: 'high' (post + bloom), 'medium' (post, no bloom), 'low' (no post, lower pixel ratio cap). */
  setQuality(q) {
    this.quality = q;
    this.setLite(q === 'low');
    // Sharper shadows on high: a 4096 map over the same area (the PCF blur radius is in texels, so it halves in yards too).
    const ms = q === 'high' ? 4096 : 2048;
    if (this.key.shadow.mapSize.x !== ms) { this.key.shadow.mapSize.set(ms, ms); this.key.shadow.map?.dispose(); this.key.shadow.map = null; }
    this.bloom.enabled = q === 'high';
    // Depth of field is off (perf, Dec 2026: the owner's 40-45 fps): ~21 texture reads a pixel over the stands for a
    // softening few people notice. The pass stays built for a future toggle.
    if (this.dof) this.dof.enabled = false;
    if (this.lens) this.lens.enabled = this._lensK > 0 && q !== 'low';
    this.shed = 0; this.noPost = false; // quality ladder (adapt) starts over
    for (const fx of [this.spray, this.breath, this.pyro]) fx.points.visible = q !== 'low'; // AJ3: particle effects off on low
    if (q === 'low' && this.pixelRatio > 1) { this.pixelRatio = 1; this.renderer.setPixelRatio(1); this.resize(); }
  }

  /** Weak graphics (Chromebooks): no shadow pass (the contact blobs stay), lighter bodies, half the crowd. */
  setLite(on) {
    this.lite = on;
    this.key.castShadow = !on;
    this.players.setLite(on);
    this.presentation.lite = on; // fewer reserves, from the next game
    this.stadium.setLite(on);
  }

  /** Per-frame camera-driven looks in the grade pass: S3 eye adaptation, S5 dusk sun glare, S9 replay fringing, S10 whip blur. */
  cameraFx(cam, now) {
    const u = this.grade.uniforms, hi = this.quality === 'high', prev = this._fx;
    cam.getWorldDirection(_fxv);
    const yaw = Math.atan2(_fxv.z, _fxv.x), dt = prev ? Math.min(0.1, Math.max(1e-3, now - prev.t)) : 0.016;
    let rate = 0;
    if (prev) { let dy = yaw - prev.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); rate = Math.abs(dy) / dt; }
    this._fx = { t: now, yaw };
    // S10: only a real whip (> 1.6 rad/s) blurs, smoothly; the blur runs along the screen's x axis.
    const wh = Math.min(1, Math.max(0, (rate - 1.6) / 2.2));
    this._whip = (this._whip || 0) + (wh - (this._whip || 0)) * Math.min(1, dt * 10);
    const bl = hi ? this._whip * 0.012 : 0;
    u.uBlur.value.set(bl, 0);
    u.uCA.value = this._ca && this.quality !== 'low' ? 0.012 : 0; this._ca = false;
    // S3: looking up at the dark stands opens the exposure a little, the bright turf closes it (about a 1.5 s ease).
    const tgt = 1 + Math.max(-1, Math.min(1, (_fxv.y + 0.12) * 4)) * 0.05;
    this._adapt = (this._adapt ?? 1) + (tgt - (this._adapt ?? 1)) * Math.min(1, dt * 0.7);
    // S5: the dusk sun sits low in the west (-x); project it and fade the glare in when it is within ~50 deg of the view axis.
    let sk = 0;
    if (this.cond?.time === 'dusk') {
      _fxs.set(-1, 0.1, 0.25).normalize();
      const fac = _fxs.dot(_fxv);
      if (fac > 0.55) { _fxs.multiplyScalar(500).add(cam.position).project(cam); u.uSun.value.set(_fxs.x * 0.5 + 0.5, _fxs.y * 0.5 + 0.5, 0.28 * Math.min(1, (fac - 0.55) / 0.3)); sk = 1; }
    }
    if (!sk) u.uSun.value.z = 0;
    u.uAsp.value = this.container.clientWidth / Math.max(1, this.container.clientHeight);
  }

  /** S8: the grade follows the broadcast package: prime time a touch cooler and contrastier, holidays warmer. */
  setPackage(id) {
    const T = { night: [0.985, 1, 1.025, 1.05], thu: [0.98, 0.995, 1.03, 1.06], sun: [0.985, 1, 1.025, 1.05], mon: [1, 0.995, 1.015, 1.05], title: [1.02, 1.005, 0.98, 1.05], holiday: [1.02, 1, 0.97, 1.0], intl: [0.99, 1.005, 1.01, 1.03] }[id] || [1, 1, 1, 1];
    this.grade.uniforms.uTint.value.set(T[0], T[1], T[2]);
    this.grade.uniforms.uCon.value = 1.1 * T[3];
  }

  /** Draw the scene through the post chain (or straight to the screen on low). */
  draw(cam, dt = 0) {
    this.rig.glide(dt); // the camera travels to a new view, it never jumps
    if (this.stadium.flare) { cam.userData.drawH = this.renderer.domElement.height; this.stadium.flare(cam); }
    if (this.quality === 'low' || this.noPost || !this.composer) { this.renderer.render(this.scene, cam); return; }
    this.renderPass.camera = cam;
    if (this.dof?.enabled) {
      const u = this.dof.uniforms;
      u.tDepth.value = this.composer.readBuffer.depthTexture; // the RenderPass draws into the read buffer each frame
      u.uNear.value = cam.near; u.uFar.value = cam.far;
      cam.updateMatrixWorld(); u.uCamWorld.value.copy(cam.matrixWorld); u.uInvProj.value.copy(cam.projectionMatrixInverse);
      const f = cam.position.distanceTo(this.rig.look);
      u.uFocus.value += (Math.max(4, Math.min(80, f)) - u.uFocus.value) * 0.25; // racks focus smoothly when the camera cuts
      u.uMax.value = 5.2 * (this.container.clientHeight * this.pixelRatio) / 1080;
    }
    const now = performance.now() / 1000;
    if (this.pyro.live && this.quality !== 'low') { this.pyro.resize(this.renderer.domElement.height, cam.fov); this.pyro.update(Math.min(0.1, now - (this._pyT ?? now))); }
    this._pyT = now;
    this.grade.uniforms.uTime.value = now;
    this.cameraFx(cam, now);
    this.stadium.sky.uTime.value = now % 100000; // cloud drift
    if (this.lens?.enabled) {
      // Only on live / broadcast framings (the replay orbit and scripted close-ups still get it; menus never draw here in rain).
      this.lens.uniforms.uTime.value = now % 10000;
      this.lens.uniforms.uStr.value = this._lensK * (this.lensCamera === false ? 0 : 1);
      this.lens.uniforms.uAspect.value = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    }
    this.composer.render();
  }

  setTeams(home, away, opts) { this.stadium.setTeams(home, away, opts); }

  /** Lower the pixel ratio if frames run long (keeps 60fps on integrated GPUs). */
  adapt(frameMs) {
    const ft = this.frameTimes;
    ft.push(frameMs);
    if (ft.length < 90) return;
    // The median, not the mean: one long frame between plays (the play-call screen being built, a texture upload) used to
    // pull the average over the line and cost a resolution step. Frames are capped at 60 fps (~16.7 ms), so "fast" = at the cap.
    const avg = [...ft].sort((a, b) => a - b)[ft.length >> 1];
    ft.length = 0;
    // Every change reallocates the HDR / bloom targets (a visible hitch), so never step back up to a ratio that was
    // already too slow this session (it used to bounce between two ratios every 1.5 s), and wait a while before trying.
    const now = performance.now();
    // Quality ladder (perf, Dec 2026): when frames still run long, shed what costs most for what it shows, one step per
    // check, never back up in a session: the 4096 shadow map, then the pixel ratio steps (below), then bloom, then MSAA.
    if (avg > 18.5) { // PI7: far too slow (~30 fps) = two steps a check, so a slow machine settles in seconds, not half a minute
      for (let n = avg > 26 ? 2 : 1; n > 0; n--) {
        if (this.shedStep(now)) continue;
        if (this.pixelRatio <= 1) break;
        this.tooSlow = Math.min(this.tooSlow ?? Infinity, this.pixelRatio);
        this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
        this.renderer.setPixelRatio(this.pixelRatio);
        this.resize();
        this._adaptAt = now;
      }
    } else if (avg < 17.4 && this.pixelRatio < this.maxPixelRatio && this.quality !== 'low'
      && this.pixelRatio + 0.25 < (this.tooSlow ?? Infinity) && now - (this._adaptAt || 0) > 20000) {
      this._adaptAt = now;
      this.pixelRatio = Math.min(this.maxPixelRatio, this.pixelRatio + 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.resize();
    }
  }

  /** One quality-ladder step that comes before / after the pixel ratio steps; true when it changed something. */
  shedStep(now) {
    const k = this.key.shadow;
    if (k.mapSize.x > 2048) { k.mapSize.set(2048, 2048); k.map?.dispose(); k.map = null; this._adaptAt = now; return true; }
    if (this.pixelRatio > 1) return false; // the pixel ratio goes next (adapt)
    if (this.quality === 'low') return this.pixelRatio > 0.75 && this.dropPixels(now); // no post chain to shed on low
    if (this.bloom?.enabled) { this.bloom.enabled = false; this._adaptAt = now; return true; }
    const rt = this.composer?.renderTarget1;
    if (rt && rt.samples > 2) {
      for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { t.samples = 2; t.dispose(); }
      this._adaptAt = now; return true;
    }
    // Still slow (Dec 14 2026, the owner at ~30 fps): no MSAA, then no post chain at all (the 'low' path), then under 1x pixels.
    if (rt && rt.samples > 0) { for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { t.samples = 0; t.dispose(); } this._adaptAt = now; return true; }
    if (!this.noPost && this.composer) { this.noPost = true; this._adaptAt = now; return true; }
    if (!this.lite) { this.setLite(true); this._adaptAt = now; return true; }
    return this.pixelRatio > 0.75 && this.dropPixels(now);
  }

  dropPixels(now) {
    this.tooSlow = Math.min(this.tooSlow ?? Infinity, this.pixelRatio);
    this.pixelRatio = Math.max(0.75, this.pixelRatio - 0.125);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.resize();
    this._adaptAt = now;
    return true;
  }

  /** Draw a frame of a play simulation. */
  /** Draw a play. With `session` (live games, not replays) the between-play presentation and officials run too. */
  drawSim(sim, alpha, time, session = null) {
    const players = this.players;
    this._lastSim = sim;
    // BE3 / BE7: kick nets up for field goals / PATs; the home fans' card stunt while a kickoff waits on the tee.
    const kk = sim.kick; this.stadium.fadePosts(this.rig.camera.position.x); players.benchNear = Math.abs(this.rig.camera.position.z) > 12;
    if (kk?.type === 'fg' && kk.netHit && this._netKick !== kk) { this._netKick = kk; this.stadium.netHit?.(sim.dir, kk.netHit.y, kk.netHit.z); } this.stadium.setCards?.(kk?.type === 'kickoff' && !kk.launched && !session?.fast);
    this.ball.visible = true;
    this._fbP ||= new THREE.Vector3();
    this.players.setFieldShade(this.stadium.shade || 0); // UB10: players in the stands' shadow darken too
    const dt = Math.min(0.1, Math.max(0, time - (this._presT ?? time)));
    this._presT = time;
    const ch = this.lines.chains;
    this.presentation.chainAt = ch.group.visible ? { back: ch.back.position.x, front: ch.front.position.x, box: ch.box.position.x, z: ch.front.position.z } : null;
    this.presentation.drawn = players.drawnAt; this.presentation.gang = players.gang; this.presentation.hands = players.hands; this.presentation.ballPos = this.ball?.position;
    const pr = session ? this.presentation.frame(session, sim, dt) : null;
    this.lines.measure = session ? this.presentation.measureGear() : null;
    players.display = pr?.display || null;
    players.snapIn = session?.cpuSnapIn?.() ?? null; // QB cadence gestures just before a CPU snap
    players.atLine = session?.state === 'presnap' ? session.presnapT : null;
    // The sidelines appear on the first presented frame: color them once.
    // (and again when a coach's photo changes or finishes loading: the coordinator cut swaps OC / DC, faces load late)
    const bk = players.faceRev + ':' + (this.presentation.benchRev || 0);
    if (pr?.bench && (players.extra !== pr.bench || this._benchKey !== bk)) { players.extra = pr.bench; players.colorsKey = null; players.setColors(sim, session.teams); this._benchKey = bk; }
    players.update(sim, alpha, time, sim.coopTeam != null ? [sim.controlled[sim.coopTeam] ?? -1, sim.coopId ?? -1] : sim.humanTeams?.length ? sim.humanTeams.map((t) => sim.controlled[t] ?? -1) : sim.humanTeam !== null ? sim.controlledId : -1, pr?.refs || null);
    if (this.quality !== 'low') { this.breath.resize(this.renderer.domElement.height, this.rig.camera.fov); const ps = players.display || sim.players; const bdt = Math.min(0.1, Math.max(0, time - (this._brT ?? time))); this._brT = time; this.breath.update(bdt, players, sim.players.length, (k) => Math.hypot(ps[k]?.vx || 0, ps[k]?.vz || 0)); }
    { if (sim.surface && sim.surface !== this._surface) { this._surface = sim.surface; this.spray.set(this.cond, sim.surface); this.stadium.setTurfSurface?.(sim.surface, this.cond?.type === 'rain' || this.cond?.type === 'snow'); } const sdt = Math.min(0.1, Math.max(0, time - (this._spT ?? time))); this._spT = time; if (sdt > 0 && this.quality !== 'low') this.spray.watch(sim, sdt, players.drawnAt); if (sdt > 0 && this.cond?.type === 'snow') this.wearSnow(sim); else if (sdt > 0) this.wearTurf(sim); this.spray.update(sdt, this.renderer.domElement.height, this.rig.camera.fov); }
    // Ball
    const b = sim.ball;
    const bm = this.ball;
    bm.scale.set(1, 1, 1);
    if ((b.state === 'held' || b.state === 'presnap') && b.carrier >= 0) {
      const cp = sim.players[b.carrier];
      if (b.state === 'presnap') { bm.position.set(b.x, 0.12, b.z); bm.rotation.set(0, Math.PI - cp.facing, 0); this._snapFrom = { sim, x: b.x, y: 0.12, z: b.z, q: bm.quaternion.clone() }; }
      else {
        // In the posed arm (cradled along the forearm, or in the hands), also going down and on the ground: not at the sim's
        // spotting point, which runs ahead of a sideways or backward fall and made every tackle look like a fumble.
        // Where the posed body holds it, blended in the carrier's own frame: a catch tucks the ball from the hands to the
        // cradle (and a caught pass starts from where the ball was in the air) without lagging behind a running player.
        const prev = this._held ||= { id: -1, rel: new THREE.Vector3(), root: new THREE.Vector3(), from: new THREE.Vector3() };
        const rx = cp.px + (cp.x - cp.px) * alpha, rz = cp.pz + (cp.z - cp.pz) * alpha;
        const was = bm.position.clone();
        players.carryPoint(sim, b.carrier, alpha, bm.position, bm.quaternion);
        const rel = new THREE.Vector3(bm.position.x - rx, bm.position.y, bm.position.z - rz);
        if (prev.id !== b.carrier) prev.rel.set(was.x - rx, was.y, was.z - rz); // from wherever the ball was a frame ago
        if (prev.rel.distanceTo(rel) > 3 || prev.sim !== sim || sim.t < prev.t) prev.rel.copy(rel); // a new play / a snap / a replay seek back: no blend
        prev.sim = sim; prev.t = sim.t;
        // Follow the hands exactly while they move smoothly (a fast fall turns the body quickly); blend only a real jump
        // (a catch tucking to the cradle, a handoff, the QB's hands to the throwing hand).
        const th = cp.anim === 'throw' && prev.id === b.carrier;
        if (th && prev.at) prev.rel.add(rel).sub(prev.at); // the throwing hand outruns the blend: the ball rides along with it
        prev.at = th ? rel : null;
        if (prev.rel.distanceTo(rel) < 0.12) prev.rel.copy(rel); else prev.rel.lerp(rel, 1 - Math.exp(-dt * 16));
        prev.id = b.carrier;
        bm.position.set(rx + prev.rel.x, Math.max(0.1, prev.rel.y), rz + prev.rel.z);
        // K14: under center the snap is a motion: the ball leaves the turf, turns a quarter turn about its long axis (laces to the
        // fingers) and rises into the quarterback's hands over ~0.2 s instead of appearing there.
        const sf = this._snapFrom;
        if (sf && sf.sim === sim && sim.state === 'live' && sim.t < 0.2 && cp.slot === 'QB' && !b.pitch && Math.hypot(sf.x - rx, sf.z - rz) < 2.2) {
          const u = Math.max(0, sim.t) / 0.2, k = u * u * (3 - 2 * u);
          bm.position.x = sf.x + (bm.position.x - sf.x) * k; bm.position.z = sf.z + (bm.position.z - sf.z) * k;
          bm.position.y = sf.y + (bm.position.y - sf.y) * k + Math.sin(Math.PI * k) * 0.06;
          const qc = bm.quaternion.clone(), qt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(sf.q), (1 - k) * Math.PI * 0.5);
          bm.quaternion.copy(sf.q).premultiply(qt).slerp(qc, k);
        }
        (this._heldAt ||= new THREE.Vector3()).copy(bm.position); this._heldT = time; // AB5: where the hands had it
      }
    } else {
      if (this._held) this._held.id = -1;
      bm.position.set(b.px + (b.x - b.px) * alpha, b.py + (b.y - b.py) * alpha, b.pz + (b.z - b.pz) * alpha);
      // A pass on its way in: over the last 0.3 s it eases into the hands of whoever is reaching for it nearest its target
      // (the sim resolves the catch at the target spot, up to ~1.25 yd from the catcher, which made the ball jump to him).
      // After the resolution (a drop or a tip) the offset fades out instead of snapping back.
      const off = (this._ballOff ||= new THREE.Vector3());
      if (b.state === 'air' && b.target && !b.resolved && b.T - b.t < 0.3) {
        let best = -1, bd = 2.6;
        for (const p of sim.players) {
          if (!(p.anim === 'reach' || p.anim === 'swat' || p.anim === 'pick' || p.anim === 'catch')) continue;
          const d = Math.hypot(p.x - b.target.x, p.z - b.target.z) - (p.id === b.intended ? 0.4 : 0);
          if (d < bd && players.hands[p.id]) { bd = d; best = p.id; }
        }
        if (best >= 0) {
          const hs = players.hands[best];
          const k = 1 - Math.max(0, b.T - b.t) / 0.3, e = k * k * (3 - 2 * k);
          players.gripPoint(best, off).sub(bm.position).multiplyScalar(e); // one hand or both
          if (off.length() > 2) off.setLength(2);
        } else off.multiplyScalar(Math.exp(-dt * 12));
      } else off.multiplyScalar(Math.exp(-dt * 12));
      if (b.state === 'air' || b.state === 'loose') bm.position.add(off); else off.set(0, 0, 0);
      // AB5: a fumble starts from the hands, not from the sim's spot: the gap closes over ~0.2 s so the ball squirts out along its own flight.
      const fo = (this._fumOff ||= new THREE.Vector3());
      // PC6: a pass starts from the hand the same way (the sim releases it from a fixed point over his shoulder).
      const free = b.state === 'loose' || (b.state === 'air' && b.t < 0.25);
      if (free && this._heldAt && time - this._heldT < 0.2) fo.copy(this._heldAt).sub(bm.position).clampLength(0, 2);
      else fo.multiplyScalar(Math.exp(-dt * 12));
      if (free) bm.position.add(fo); else fo.set(0, 0, 0);
      this._heldAt = null;
      // AB4: at foot contact the ball squashes along its long axis for two frames.
      if (b.state === 'kick' && b.t < 0.035) bm.scale.set(0.84, 1.1, 1.1);
      if (b.state === 'air' && b.wobble < 0) bm.rotation.set(0, Math.atan2(-b.vz, b.vx), (b.spin || 0) * 0.45, 'YZX'); // B7: tipped / dropped: end over end
      else if (b.state === 'kick') {
        // CK5 / CK6: kickoffs and field goals turn end over end, punts spiral nose along the flight; on the turf it tumbles with
        // its speed (a point hop flips it faster) and settles lying on its side.
        const yaw = Math.atan2(-b.vz, b.vx), sp = Math.hypot(b.vx, b.vz), st = sim.kick?.style;
        if (!b.bounces && st === 'punt' && !b.eoe) { // DC7: a crosswind makes the spiral's nose wobble
          const w = sim.wind || { x: 0, z: 0 }, cw = sp ? Math.min(0.35, Math.abs(w.x * b.vz - w.z * b.vx) / sp * 0.05) : 0, ph = (b.spin || 0) * 0.3;
          bm.rotation.set(b.spin || 0, yaw + Math.cos(ph) * cw, Math.atan2(b.vy, sp || 1) + Math.sin(ph) * cw, 'YZX');
        }
        else {
          if (this._kickT?.b !== b || this._kickT.sim !== sim) this._kickT = { b, sim, a: 0 };
          const kt = this._kickT;
          kt.a += dt * (b.bounces ? sp * (b.hop ? 3.4 : 1.6) : (9 + 7 * (b.pow ?? 0.7)) * (1 - 0.4 * Math.min(1, b.t / (b.T || 3)))); // FF9: the turn slows over a long flight
          if (b.bounces && sp < 0.5 && b.y < 0.2) kt.a += (Math.round(kt.a / Math.PI) * Math.PI - kt.a) * Math.min(1, dt * 6); // lies flat
          bm.rotation.set(b.bounces ? 0.35 : 0, yaw, -kt.a, 'YZX');
        }
      }
      else if (b.state === 'loose') bm.rotation.set(b.tumble ?? b.spin ?? 0, Math.atan2(-b.vz, b.vx), (b.tumble ?? b.spin ?? 0) * 0.6, 'YZX'); // end over end
      else if (b.state === 'air' || b.state === 'snap') {
        // Point along the velocity with a spiral.
        const yaw = Math.atan2(-(b.vz), b.vx);
        const pitch = Math.atan2(b.vy, Math.hypot(b.vx, b.vz));
        // B15: a hurried / hit throw wobbles (the nose circles around the flight line) instead of a tight spiral.
        const w = b.state === 'air' ? (b.wobble || 0) * 0.32 : 0, ph = (b.spin || 0) * 0.45;
        bm.rotation.set(b.spin || 0, yaw + w * Math.cos(ph), pitch + w * Math.sin(ph), 'YZX');
        if (b.state === 'snap' && b.from && sim.players[b.carrier]) {
          // K14: a shotgun snap flies back nose first, spiralling about its long axis, along the line from the center to the QB.
          const qb = sim.players[b.carrier], dx = qb.x - b.from.x, dz = qb.z - b.from.z;
          bm.rotation.set(b.t * 26, Math.atan2(-dz, dx), Math.atan2(0.9 * (1 - 2 * Math.min(1, b.t / (b.T || 0.3))), Math.hypot(dx, dz) || 1) * 0.5, 'YZX');
        }
      }
    }
    // Kickoff tee: the ball stands on it (tilted back a touch), and it stays where it was after the kick until the next play.
    if (b.state === 'tee') {
      this._tees.set(sim, { x: b.x, z: b.z, dir: sim.dir || 1 }); // TD10: per sim, so a kickoff replay's ghost doesn't take the live tee away
      bm.position.set(b.x, 0.25, b.z); bm.rotation.set(0, 0, Math.PI / 2 - 0.2 * (sim.dir || 1));
    }
    const ta = this._tees.get(sim);
    this.tee.visible = !!ta;
    if (this.tee.visible) { this.tee.position.set(ta.x, 0, ta.z); this.tee.rotation.y = ta.dir > 0 ? 0 : Math.PI; }
    if (pr?.ballAt) {
      const k = pr.ballAt.ref, ri = sim.players.length + (k ?? 0), cr = k !== undefined && players.cradle[ri];
      const fb = pr.ballAt.free;
      if (fb) { // a scorer's spike / flick / spun ball (presentation.js stepBall), eased in from where his hand had it
        if (this._fb !== fb) { this._fb = fb; this._fbOff = bm.position.clone().sub(this._fbP.set(fb.x, fb.y, fb.z)); if (this._fbOff.length() > 3) this._fbOff.set(0, 0, 0); }
        this._fbOff.multiplyScalar(Math.max(0, 1 - dt * 14));
        bm.position.set(fb.x, fb.y, fb.z).add(this._fbOff);
        const tilt = fb.fell ? Math.min(1, (fb.t - fb.tipT) / 0.3) : 0;
        if (fb.spinR !== undefined) bm.rotation.set(0, fb.rot, (Math.PI / 2) * (1 - tilt), 'XYZ'); // stood on its point, then tips over
        else bm.rotation.set(fb.rot * 0.7, fb.yaw, fb.rot, 'XYZ'); // tumbling
        if (fb.gone) bm.position.set(0, -30, 0); // tossed into the stands
      } else if (cr) bm.position.copy(cr[1]), bm.quaternion.copy(players.foreQ[ri][1]).multiply(Q_ALONG).multiply(this._q.setFromAxisAngle(_X, time * 2.6 + Math.sin(time * 1.3) * 0.5)); // an official carrying it to the spot, turning it in his hands (AB9)
      else bm.position.set(pr.ballAt.x, 0.12, pr.ballAt.z), bm.rotation.set(0, 0, 0); // spotted for the next play
    }
    this.ballShadow.position.x = bm.position.x;
    this.ballShadow.position.z = bm.position.z;
    this.ballShadow.visible = bm.position.y > 0.3 || sim?.ball?.state === 'kick' || sim?.ball?.state === 'loose'; // DC8: rolling on the turf too
    // S11: the ball's shadow grows small, dark and sharp as it comes down (a catch cue); high up it is a big faint smudge.
    { const k = Math.min(1, bm.position.y / 7); this.ballShadow.scale.setScalar(0.7 + 1.5 * k); this.ballShadow.material.opacity = 0.62 - 0.4 * k; }
    { // S1 blobs under drawn bodies (this frame's only: between plays the array holds stale rows)
      const da = players.drawnAt, bl = this.blobs, fr = players.frameNo, ground = this.cond?.type === 'snow' ? 0.5 : 1;
      let n = 0;
      if (da) for (let i = 0; i < da.length && n < 80; i++) { // every drawn figure (the sideline ones have no cast shadow)
        const d = da[i]; if (!d || d.frame !== fr) continue;
        const w = d.lie ? 0.85 : 0.62; // a man down: under his body, not where his feet were
        _bm.makeScale(w, 1, w).setPosition(d.lie?.[0] ?? d.x, 0.025, d.lie?.[1] ?? d.z); bl.setMatrixAt(n++, _bm);
      }
      this.stadium.setBodies?.(da, fr);
      bl.count = n; bl.instanceMatrix.needsUpdate = true; bl.material.opacity = 0.4 * ground * (this.cond?.time === 'night' ? 0.7 : 1);
    }
    // Shadow camera follows the action. The key light comes from above and a little to one side of the camera (as a TV
    // broadcast lights the field), so the faces of the players the camera sees are lit and shaped instead of backlit.
    const cp = this.rig.camera.position, kx = cp.x - bm.position.x, kz = cp.z - bm.position.z, kd = Math.hypot(kx, kz) || 1;
    const L = this.lightRig;
    const ux = kx / kd, uz = kz / kd, ang = L.ang, ca = Math.cos(ang), sa = Math.sin(ang);
    const el = L.el, hd = 60 * Math.cos(el), hy = 60 * Math.sin(el);
    this.key.position.set(bm.position.x + (ux * ca - uz * sa) * hd, hy, bm.position.z + (ux * sa + uz * ca) * hd);
    this.key.target.position.set(bm.position.x, 0, bm.position.z);
    // Close shots (replays, celebrations, tight angles) shrink the shadow box around the ball: crisper shadows where the
    // camera can see them. A wide view keeps the whole formation (+-26 yd). Hysteresis so it doesn't flip each frame.
    const cd = Math.hypot(kx, cp.y, kz), sc = this.key.shadow.camera;
    const want = cd < 10 ? 12 : cd > 13 ? 26 : sc.right;
    if (want !== sc.right) { sc.left = sc.bottom = -want; sc.right = sc.top = want; sc.updateProjectionMatrix(); }
  }

  hidePlayers() {
    for (const m of Object.values(this.players.parts)) m.count = 0;
    this.players.ring.visible = false;
    this.players.ring2.visible = false;
    this.ball.visible = false;
    this.ballShadow.visible = false;
    this.blobs.count = 0;
    this.aim.visible = false;
    this.kickAim.group.visible = false;
  }

  /** Aim arrow while the human sets up a kick. */
  setAim(sim) {
    // The old flat arrow stays off: the beam / landing zone / target (render/kickAim.js) show the aim now. 2P: a fake shows it too.
    this.kickAim.update(sim, performance.now() / 1000);
    this.aim.visible = false;
    const show = false;
    if (!show) return;
    const b = sim.ball;
    let yaw;
    if (sim.offPlay.type === 'fg' || sim.offPlay.fake === 'fg') yaw = Math.atan2((sim.kickAim || 0) * 6 - b.z, 60 * sim.dir - b.x);
    else yaw = Math.atan2((sim.kickAim || 0) * (sim.offPlay.type === 'punt' ? 14 : 18), sim.dir * 40);
    this.aim.position.set(b.x, 0.04, b.z);
    this.aim.rotation.y = -yaw;
  }

  showFlag(e) {
    if (!e || e.presnap || !e.live) return;
    // The official nearest the foul throws it (presentation.js sets flagThrow on the same event): it leaves his hand at the top
    // of the throw and lands near the spot in a tumbling arc. No official placed (replays, a sideline view): it just lands there.
    const ft = this.presentation.flagThrow;
    this.presentation.flagThrow = null;
    const sim = this._lastSim;
    const p = sim?.players[e.player] || sim?.players.find((q) => q.team === e.team) || null;
    if (ft) this.flagFly = { r: ft.r, tx: ft.tx, tz: ft.tz, wait: ft.at, t: -1, dur: 0.8 };
    else { this.flagFly = null; this.flag.position.set((p?.x ?? 0) + 0.6, 0.02, (p?.z ?? 0) + 0.4); this.flag.rotation.set(0, 0.7, 0); this.flag.visible = true; }
    this.flagT = 6;
  }

  /** R6: a challenge was thrown (session 'review' event): the challenging team's head coach tosses the red flag onto the turf. */
  challengeFlag(e) {
    if (e.booth || e.by === null || e.by === undefined) return;
    const c = this.presentation.bench?.find((b) => b.coach && !b.coord && b.team === e.by);
    if (!c) return;
    const b = this._lastSim?.ball, s = Math.sign(c.z) || 1;
    c.redT = 1.1; // the coach's arm comes up (presentation.sidelines)
    this.showRedFlag(c, (b?.x ?? c.x) + 2, s * (26.67 - 2.4));
  }

  /** R6: the head coach (a bench entry) throws the red flag onto the turf near (x, z). */
  showRedFlag(coach, x, z) {
    this.flagFlyR = { r: coach, tx: x, tz: z, wait: 0.35, t: -1, dur: 0.9, fy: 1.9 };
    this.flagRedT = 7;
  }

  /** Penalty flag flight (see showFlag): a lob from the official's raised hand that tumbles and lands flat. */
  updateFlag(dt) {
    this.flyFlag(dt, this.flag, 'flagFly');
    this.flyFlag(dt, this.flagRed, 'flagFlyR');
  }

  flyFlag(dt, flag, key) {
    const f = this[key];
    if (!f) return;
    if (f.t < 0) {
      if ((f.wait -= dt) > 0) { flag.visible = false; return; }
      f.t = 0; f.fx = f.r.x; f.fz = f.r.z; f.fy ??= 2.15;
      flag.visible = true;
    }
    f.t += dt;
    const k = Math.min(1, f.t / f.dur), peak = 1.2 + Math.hypot(f.tx - f.fx, f.tz - f.fz) * 0.12;
    const y = f.fy + (0.02 - f.fy) * k + 4 * peak * k * (1 - k);
    flag.position.set(f.fx + (f.tx - f.fx) * k, Math.max(0.02, y), f.fz + (f.tz - f.fz) * k);
    if (k < 1) flag.rotation.set(f.t * 9, f.t * 4, f.t * 6);
    else { flag.rotation.set(0, 0.7, 0); this[key] = null; }
  }

  /** Replay camera: orbit (yaw/pitch/dist) around a focus point that it eases toward. */
  renderReplay(dt, focus, yaw, pitch, dist, snap = false) {
    this.precip.update(dt, this.rig.camera.position);
    this.stadium.setBall(this.ball.position.x, this.ball.position.z); this.stadium.update(dt, 0.4);
    const cam = this.rig.camera;
    this.rig.setFov();
    const f = this._replayFocus || (this._replayFocus = { x: focus.x, y: focus.y, z: focus.z });
    const k = snap ? 1 : 1 - Math.exp(-dt * 6);
    f.x += (focus.x - f.x) * k; f.y += (focus.y - f.y) * k; f.z += (focus.z - f.z) * k;
    cam.position.set(f.x + Math.cos(yaw) * Math.cos(pitch) * dist, f.y + Math.sin(pitch) * dist, f.z + Math.sin(yaw) * Math.cos(pitch) * dist);
    // the orbit used to pass through bodies (a helmet filling the frame): rise over anyone within 1.7 yd of the lens
    let lift = 0;
    const da = this.players.drawnAt, fr = this.players.frameNo;
    if (da) for (const a of da) if (a && fr - a.frame < 3) lift = Math.max(lift, (3.8 - cam.position.y) * THREE.MathUtils.clamp((1.7 - Math.hypot(a.x - cam.position.x, a.z - cam.position.z)) / 0.7, 0, 1));
    this._rLift = snap ? lift : (this._rLift || 0) + (lift - (this._rLift || 0)) * (1 - Math.exp(-dt * (lift > (this._rLift || 0) ? 10 : 2)));
    cam.position.y += this._rLift;
    this.rig.aim(f.x, f.y, f.z);
    this._ca = true; // S9
    this.draw(cam, dt);
  }

  /** Pylon camera (replays): fixed low at `at`, turning to follow the eased focus, zooming in as the play gets farther away. */
  renderPylon(dt, focus, at, snap = false) {
    this.precip.update(dt, this.rig.camera.position);
    this.stadium.setBall(this.ball.position.x, this.ball.position.z); this.stadium.update(dt, 0.4);
    const cam = this.rig.camera;
    const f = this._replayFocus || (this._replayFocus = { x: focus.x, y: focus.y, z: focus.z });
    const k = snap ? 1 : 1 - Math.exp(-dt * 5);
    f.x += (focus.x - f.x) * k; f.y += (focus.y - f.y) * k; f.z += (focus.z - f.z) * k;
    const d = Math.hypot(f.x - at.x, f.z - at.z);
    this.rig.setFov(Math.min(62, Math.max(16, (2 * Math.atan(7 / Math.max(1, d)) * 180) / Math.PI)));
    cam.position.set(at.x, at.y, at.z);
    this.rig.aim(f.x, Math.min(Math.max(0.6, f.y * 0.8), 3), f.z); // stays on the field under a kick / pass in the air (zoomed in on a high ball it was a shot of the sky and a light tower)
    this.draw(cam, dt);
  }

  /** A scripted camera shot (pregame intro): pos/look arrays. Also parks the game camera there for a smooth hand-off. */
  renderShot(dt, pos, look, excitement = 0.5) {
    this.precip.update(dt, this.rig.camera.position);
    this.stadium.setBall(this.ball.position.x, this.ball.position.z); this.stadium.update(dt, excitement);
    const cam = this.rig.camera;
    this.rig.setFov();
    cam.position.set(...pos);
    this.rig.aim(...look);
    this.rig.pos.copy(cam.position);
    this.rig.look.set(...look);
    this.draw(cam, dt);
  }

  /** Slow orbit over the empty stadium for menus. */
  renderOrbit(dt, t) {
    this.precip.update(dt, this.rig.camera.position);
    this.stadium.setBall(this.ball.position.x, this.ball.position.z); this.stadium.update(dt, 0.2);
    const cam = this.rig.camera;
    this.rig.setFov();
    cam.position.set(Math.cos(t) * 70, 28, Math.sin(t) * 45);
    this.rig.aim(0, 0, 0);
    this.draw(cam, dt);
  }

  /** End of the game (E11): a high, slow orbit round the lit bowl for `secs`; k = 0..1 through the shot, `excitement` for the crowd. */
  renderFinal(dt, k, excitement = 0.6) {
    this.precip.update(dt, this.rig.camera.position);
    this.stadium.setBall(this.ball.position.x, this.ball.position.z); this.stadium.update(dt, excitement);
    const cam = this.rig.camera, a = 0.5 + k * 1.1, e = k * k * (3 - 2 * k);
    this.rig.setFov(46);
    cam.position.set(Math.cos(a) * 112, 46 - e * 8, Math.sin(a) * 70);
    this.rig.aim(0, 2, 0);
    this.rig.pos.copy(cam.position);
    this.draw(cam, dt);
  }

  render(dt, focus, dir, phase, snap, excitement = 0.2) {
    this.precip.update(dt, this.rig.camera.position);
    this.updateFlag(dt);
    if (this.flagT > 0 && (this.flagT -= dt) <= 0) { this.flag.visible = false; this.flagFly = null; }
    if (this.flagRedT > 0 && (this.flagRedT -= dt) <= 0) { this.flagRed.visible = false; this.flagFlyR = null; }
    this.stadium.setBall(this.ball.position.x, this.ball.position.z); this.stadium.update(dt, excitement);
    if (this.boardT > 0) {
      // Timeout cutaway (the user's reference video): a high wide shot across the bowl to the big video board flashing TIMEOUT,
      // with a slow push in; then back to the game camera.
      if (!this.rig.flying) this.boardT -= dt; // the shot's time starts once the camera is there
      const k = 1 - Math.max(0, this.boardT) / this.boardDur, sx = this.boardSide, st = this.stadium;
      const cam = this.rig.camera;
      const co = this.boardKind === 'coach' && this.presentation.bench?.find((b) => b.coord && b.team === this.coachTeam);
      if (this.boardKind === 'coach' && !co) this.boardT = 0;
      if (this.boardKind === 'ref') {
        // In front of the referee at chest height, a little to his left, pushing in slowly while he signals and points.
        const r = this.presentation.refs?.[0];
        if (!r) this.boardT = 0;
        else {
          const fx = Math.cos(r.facing), fz = Math.sin(r.facing);
          this.rig.setFov(30 - k * 4);
          cam.position.set(r.x + fx * (5 - k * 0.6) + fz * 1, 1.8, r.z + fz * (5 - k * 0.6) - fx * 1);
          this.rig.aim(r.x, 1.35, r.z);
        }
      } else if (this.boardKind === 'scene') {
        const { at, spot } = this.scene, p = spot(k);
        this.rig.setFov(34);
        cam.position.set(p.x, p.y, p.z);
        this.rig.aim(at.x, at.y, at.z);
      } else if (this.boardKind === 'face') {
        // In front of him, a little to the side and low, a slow push in on the face under the helmet.
        const { x, z } = this.shotP;
        this.rig.setFov(24);
        cam.position.set(x + this.shotDir * (4.2 - k * 0.7), 1.9, z + 1.7);
        this.rig.aim(x, 1.75, z);
      } else if (this.boardKind === 'huddle') {
        const h = this.shotAt, sz = Math.sign(h.z) || 1; // from the field side, behind the huddle, pushing in
        this.rig.setFov(34);
        cam.position.set(h.x - h.dir * (7 - k * 2), 2.3, h.z - sz * (9 - k * 2.5));
        this.rig.aim(h.x, 1.3, h.z);
      } else if (this.boardKind === 'pair') {
        // UA2: behind the two (opposite the way they walk) and a step to one side, chest high, a slow push in on their backs.
        const a = this.presentation.disp[this.pair[0]], b = this.presentation.disp[this.pair[1]];
        if (!a || !b) this.boardT = 0;
        else {
          const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, vx = a.vx + b.vx, vz = a.vz + b.vz, v = Math.hypot(vx, vz);
          const ux = v > 0.3 ? vx / v : Math.cos(a.facing), uz = v > 0.3 ? vz / v : Math.sin(a.facing);
          if (!this.pairU) this.pairU = { x: ux, z: uz };
          const u = this.pairU; u.x += (ux - u.x) * 0.05; u.z += (uz - u.z) * 0.05; // smoothed: their walking line wobbles
          const back = 5.2 - k * 1.2, side = 1.6 * this.pairSide;
          this.rig.setFov(30);
          cam.position.set(x - u.x * back - u.z * side, 1.75, z - u.z * back + u.x * side);
          this.rig.aim(x + u.x * 0.6, 1.35, z + u.z * 0.6);
        }
      } else if (this.boardKind === 'walk') {
        const g = this.presentation.disp.filter((d) => d.team === this.coachTeam);
        if (!g.length) this.boardT = 0;
        const x = g.reduce((a, d) => a + d.x, 0) / (g.length || 1), z = g.reduce((a, d) => a + d.z, 0) / (g.length || 1), s = Math.sign(z) || 1;
        this.rig.setFov(34);
        cam.position.set(x - 4 + k * 3, 2.4, z - s * 14);
        this.rig.aim(x, 1.3, z);
      } else if (this.boardKind === 'aerial') {
        // The blimp: far above the end stands, drifting sideways while it looks down on the field; the weather shot is lower and nearer.
        const sx = this.boardSide, low = this.aerialLow;
        this.rig.setFov(low ? 50 : 38);
        cam.position.set(sx * (low ? 70 : 118) - sx * k * 8, low ? 38 : 82, (low ? -52 : -70) + k * (low ? 16 : 40));
        this.rig.aim(0, 0, 0);
      } else if (co) {
        // He walks toward the camera reading the sheet (presentation.js coordCut): from in front of him and a little to the field
        // side, it backs off at his pace with a slow push in on his face and the sheet.
        const s = Math.sign(co.z) || 1;
        this.rig.setFov(24 - k * 3);
        cam.position.set(co.x + 3.2, 1.8, co.z - s * 1.6);
        this.rig.aim(co.x, 1.55, co.z);
      } else if (this.boardKind === 'crane') {
        // Sweeping in from above a corner of the rim, looking down the field at midfield.
        const e = k * k * (3 - 2 * k), sz = this.craneZ || 1;
        this.rig.setFov(40);
        cam.position.set(sx * (96 - e * 30), 56 - e * 16, sz * (34 - e * 14)); // over the end stands, clear of the light towers on the long sides
        this.rig.aim(-sx * (4 + e * 6), 0, 0);
      } else if (this.boardKind === 'crowd') {
        // Low on the end line, tilted up at the fans in the end-zone stands, the board above them; a slow drift across.
        // N6: tighter than before (a group of fans, not the whole end), still a slow drift across.
        this.rig.setFov(32);
        cam.position.set(sx * (st.endLineX - 7 - k * 1.5), 1.6 + k * 0.5, 17 - k * 7);
        this.rig.aim(sx * (st.endLineX + 22), st.boardY * 0.3, 9 - k * 8);
      } else {
        this.rig.setFov(34);
        cam.position.set(sx * (st.boardX - 62 + k * 6), st.boardY - 9 + k * 1.5, 14 - k * 5);
        this.rig.aim(sx * st.boardX, st.boardY - 2, 0);
      }
      this._cutBack = true; // the game camera's own view at once: rig.glide flies there
      this.draw(cam, dt);
      return;
    }
    this.presentation.scene = null;
    const mv = this.presentation.measureView?.();
    if (mv) {
      // The measurement (Dec 2026): low from the far side, looking straight down the line to gain at the front stake and the
      // ball's nose; a slow push in, tilting up to the referee's signal.
      const cam = this.rig.camera;
      this.rig.setFov(36);
      cam.position.set(mv.x, 0.62 + mv.up * 0.35, mv.z + 5.2 - mv.k * 1.1);
      this.rig.aim(mv.x, 0.3 + mv.up * 0.75, mv.z - 0.7);
      this._cutBack = true;
      this.draw(cam, dt);
      return;
    }
    const shot = this.presentation.celebration();
    this.rig.update(dt, focus, dir, phase, snap || this._cutBack || this.presentation.cut, { shot });
    this._cutBack = this.presentation.cut = false;
    // Live camera low behind a pile (after the whistle, carry / kick shots): a man walking past the lens filled the frame with
    // his helmet. Rise over anyone within 1.7 yd of it, like the replay orbit (not in the scorer close-up, which is meant to be tight).
    const cam = this.rig.camera;
    let lift = 0;
    const da = this.players.drawnAt, fr = this.players.frameNo;
    if (!shot && !this.rig.debug && da) for (const a of da) if (a && fr - a.frame < 3) lift = Math.max(lift, (3.8 - cam.position.y) * THREE.MathUtils.clamp((1.7 - Math.hypot(a.x - cam.position.x, a.z - cam.position.z)) / 0.7, 0, 1));
    this._lLift = snap ? lift : (this._lLift || 0) + (lift - (this._lLift || 0)) * (1 - Math.exp(-dt * (lift > (this._lLift || 0) ? 10 : 2)));
    if (this._lLift > 0.01) { cam.position.y += this._lLift; this.rig.aim(this.rig.look.x, this.rig.look.y, this.rig.look.z); }
    this.draw(cam, dt);
  }

  /** The turf spot under a screen pixel (the mouse throw); above the horizon it runs far down the field. */
  toField(px, py) {
    const cam = this.rig.camera, o = cam.position;
    const v = this._v.set((px / this.container.clientWidth) * 2 - 1, 1 - (py / this.container.clientHeight) * 2, 0.5).unproject(cam).sub(o).normalize();
    const k = o.y / Math.max(0.01, -v.y);
    return { x: o.x + v.x * k, z: o.z + v.z * k };
  }

  /** Project a world point to screen pixels (for DOM overlays like receiver icons). */
  project(x, y, z) {
    const v = this._v.set(x, y, z).project(this.rig.camera);
    return { x: (v.x * 0.5 + 0.5) * this.container.clientWidth, y: (-v.y * 0.5 + 0.5) * this.container.clientHeight, visible: v.z < 1 };
  }
}
