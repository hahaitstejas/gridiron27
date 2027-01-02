import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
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
import { buildStadium, GRADE_GLSL } from './stadium.js';
import { PlayerRenderer, FW_COUNT } from './players.js';
import { CameraRig } from './camera.js';
import { FieldLines, AimMark, lobLift } from './lines.js';
import { Precipitation } from './weather.js';
import { Breath } from './breath.js';
import { Pyro } from './pyro.js';
import { TurfSpray } from './spray.js';
import { makeBall, makeTee } from './ball.js';
import { BONE } from './body.js';
import { Presentation } from './presentation.js';
import { KickAim } from './kickAim.js';

// Lighting and sky by time of day (sky colors are linear RGB top / middle / horizon).
const EXPOSURE_K = globalThis.g27Phone ? 1.35 : 1.0; // a phone draws without bloom or grade and read too dark (the owner, Dec 26) // Neutral vs the ACES-tuned exposures below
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
  dusk: { hemi: [0xffdcc8, 0x6a7650, 1.2], key: [0xffd2a8, 4.3], rim: [0x8899ff, 1.2], fog: [0x4a3a50, 170, 460], sky: [[0.08, 0.1, 0.28], [0.45, 0.28, 0.4], [0.98, 0.55, 0.3]], lamps: 0xfff6dd, exposure: 1.36, grey: 0.5, dim: 0.95, pool: 0.35, shadow: [0.62, 2.0, 0.9] },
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
  /** Built in slices (`pause` between them), so a phone's taps get answered on the way. */
  async build(container, home, away, lite, pause) {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // 1.5 at most: on a Retina screen 2x is 78% more pixels (and the post chain runs on all of them) for a barely visible gain
    // with MSAA on; it was what made laptops run hot.
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, window.g27Phone ? 1 : 1.5); // a phone's 1400 px layout is already plenty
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
    r.debug.checkShaderErrors = import.meta.env.DEV; // the check waits for each shader in turn: seconds of freeze on a first visit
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

    await pause();
    this.stadium = buildStadium(r, home, away);
    scene.add(this.stadium.group);
    await pause();
    this.players = new PlayerRenderer(scene, envMap);
    this.players.fwCount = FW_COUNT;
    // Image-based light for the players: a real outdoor sky / grass / sun environment (CC0 HDRI) replaces the studio room once
    // it loads, so uniforms, skin and helmets pick up believable sky fill, green bounce from the turf and sun reflections.
    // UPDATE 6.1 (the 2016-era look: mirror-glossy helmets with the stadium in them): one environment per time of day:
    // midday = a real stadium HDRI, dusk = a stadium at sunset, night = our own lit stadium captured into a cube map.
    this.envs = {};
    this.envKey = null;
    this.lite = lite;
    await pause();
    this.envReady = this.loadEnv('day', lite ? envDayLite : envDayUrl); // Z3: the menus use the day stadium too (one HDRI fewer to download)
    this.presentation = new Presentation(); // only the players use it (scene.environment would light the whole stadium)
    this.lines = new FieldLines(scene);
    this.calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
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
    // A loose ball gets a gold ring on the turf, drawn over the bodies: from the play camera on a phone it vanished in the crowd.
    this.looseRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
    this.looseRing.renderOrder = 4; this.looseRing.position.y = 0.05; this.scene.add(this.looseRing); // always in the scene, shown by opacity (shader built up front)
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
    // The box, not the window: a phone re-lays the page out (our viewport meta, its own bars) with no resize event after, and a
    // canvas left too big showed only the sky in its top corner (the owner, Dec 26).
    new ResizeObserver(() => this.resize()).observe(container);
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
    return new Promise((done) => new HDRLoader().load(url, (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envs[key] = pm.fromEquirectangular(tex).texture;
      pm.dispose(); tex.dispose();
      if (this.envKey === key || (key === 'day' && !this.envKey)) this.players.setEnvMap(this.envs[key]);
      done();
    }, undefined, () => { this.envs[key] = null; /* keep what we have */ done(); }));
  }

  /** Night: render the stadium as it is (lights on, crowd, video boards) from midfield, chest high, into the environment. */
  captureNightEnv() {
    if (this.envs.night) { this.players.setEnvMap(this.envs.night); return; }
    try {
      const P = this.players;
      const hide = [...Object.values(P.parts), P.contact, P.ring, P.ring2, P.pulse, P.landMark, this.precip?.rain, this.precip?.snow].filter((o) => o && 'visible' in o);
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
    if (key === 'night') { requestAnimationFrame(() => requestAnimationFrame(async () => { await this.warming; if (this.envKey === 'night') this.captureNightEnv(); })); return; }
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
          this.stadium.wearSnow(x + nx * 0.14 * w.side, z + nz * 0.14 * w.side, 0.4, 0.22); // the print: faint, or from the broadcast camera the field is all dark dots
          this.stadium.wearSnow(x, z, 0.9, 0.035); // the path wears in where many feet go
          w.side = -w.side;
        }
        w.x = p.x; w.z = p.z;
      }
      const down = p.anim === 'down';
      if (down && !w.down) this.stadium.wearSnow(p.x, p.z, 1.0, 0.35);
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
    this.stadium.lampMat.color.set(look.lamps); this._lampBase = this.stadium.lampMat.color.clone(); this._night = c.time !== 'day'; this._glowMax = c.time === 'night' ? 0.9 : 0.55; // BE8: dusk lamps come on too
    this.stadium.glow.material.opacity = c.time === 'night' ? 0.9 : c.time === 'dusk' ? 0.55 : 0;
    this.stadium.snow.visible = c.type === 'snow';
    this.stadium.setDim?.(look.dim ?? 1);
    this.stadium.setPool?.(look.pool ?? 0.5);
    const wetNight = wet ? (c.time === 'night' ? 1 : c.time === 'dusk' ? 0.5 : 0) : 0;
    this.stadium.setAtmos?.({ mist: wetNight, glare: c.time === 'night' ? 1 : c.time === 'dusk' ? 0.5 : 0, lit: c.time === 'night' ? 1 : c.time === 'dusk' ? 0.5 : 0, rain: c.type === 'rain' ? wetNight : 0, shade: c.time === 'night' ? 0 : c.type === 'clear' ? (c.time === 'dusk' ? 0.55 : 0.8) : 0.15, clouds: c.time === 'night' ? 0 : c.type === 'rain' ? 0.35 : c.type === 'snow' ? 0.2 : c.time === 'dusk' ? 0.6 : 1 }); // O2 / O3 / O6 / O16
    this.players.setNight?.(c.time === 'night' ? 1 : c.time === 'dusk' ? 0.5 : 0); // AQ9
    this.stadium.setCold?.(c.type === 'snow'); // sideline heaters steaming in the cold
    this.stadium.clearSnowWear?.(); this._wear?.clear();
    this.stadium.clearTurfWear?.(); this._twear?.clear(); this._twSim = null; // and fresh turf
    this.stadium.setTurfSurface?.(this._surface, c.type === 'rain' || c.type === 'snow'); // a fresh, untouched snow field each game
    this.stadium.setPuddles?.(c.type === 'rain' ? 1 : 0, this.scene.fog?.color && this.scene.fog.color.clone().lerp(new THREE.Color(1, 1, 1), 0.3)); // O14: a wet sheen in rain games, mirroring the (grey) sky
    this.stadium.setFlashes?.(c.time === 'night' ? 1 : c.time === 'dusk' ? 0.45 : 0); // camera flashes in the stands
    // Shadow look per time: [key elevation (rad), PCF blur radius, darkness]. A midday sun is high (short shadows) and soft-edged
    // through the haze; dusk is low and crisper; night floodlights from many banks give short, soft, lighter shadows.
    const [el, rad, sInt] = look.shadow || [0.72, 2, 1];
    this.lightRig.el = el; this.key.shadow.radius = rad; this.key.shadow.intensity = sInt * (wet ? 0.7 : 1);
    this.renderer.toneMappingExposure = look.exposure * EXPOSURE_K;
    this.precip.set(c.type, c.wind);
    this.breath.set(c);
    this.pyro.clear(); this.pyro.setWind(c.wind);
    this.stadium.setWind?.(c.wind?.x || 0, c.wind?.z || 0);
    this.cond = c; this.spray.set(c, this._surface);
    this.baseExposure = look.exposure * EXPOSURE_K;
    // Build the shaders now, on the way into the game, not mid-intro or mid-cutscene (again 3 frames on, for what those frames add).
    this.warmUp();
    const warm = (n) => requestAnimationFrame(() => (n ? warm(n - 1) : this.warmShaders()));
    warm(3);
  }

  /** Build every shader side by side before drawing with them; draw() holds the last picture meanwhile, menus stay live. */
  warmUp() {
    if (window.g27Phone) return;
    const posed = new Promise((done) => (this.posed = done)); // after a first drawSim: team colours change the players' shaders
    const built = Promise.all([this.envReady, posed]).then(() => this.warmShaders()); // and the sky: arriving late it changes them too
    const job = this.warming = Promise.race([built, new Promise((done) => setTimeout(done, 15000))]) // never a black screen for good
      .catch((e) => console.warn('shaders:', e?.message || e)).then(() => { if (this.warming === job) this.warming = null; });
  }

  warmShaders() {
    if (window.g27Phone) return; // 24 programs nothing was using yet (43 -> 67): an iPhone needs the graphics memory more than a smooth first cut scene
    const direct = this.quality === 'low' || this.noPost || !this.composer;
    this.renderer.setRenderTarget(direct ? null : this.msaa); // the programs differ by target, so build for the one draw() uses
    this.renderer.compile(this.scene, this.rig.camera); // starts them all; compileAsync would only wait for the last one of each material, so wait on every program below
    if (!direct) { // the picture passes (bloom, grade) too
      const quad = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal'), passes = new THREE.Group(); // as the passes' own quad, or they are built twice
      for (const m of this.composer.passes.flatMap((p) => Object.values(p).flat())) if (m?.isMaterial) passes.add(new THREE.Mesh(quad, m));
      this.renderer.compile(passes, this.rig.camera);
    }
    this.renderer.setRenderTarget(null);
    return new Promise((done) => { const wait = () => (this.renderer.info.programs.every((p) => p.isReady()) ? done() : setTimeout(wait, 30)); wait(); });
  }

  /** A cut-out head shot of player i as drawn right now (PNG data URL), for the scoring graphic. */
  headshot(i, facing, size = 256) {
    const r = this.renderer, head = this.players.boneFrames(i)[BONE.head].elements;
    const at = new THREE.Vector3(head[12], head[13] - 0.04, head[14]), cam = new THREE.PerspectiveCamera(32, 1, 1.3, 2.5); // near cuts a man standing in front of him, far the field and stands
    cam.position.set(at.x + Math.cos(facing - 0.35) * 1.75, at.y + 0.1, at.z + Math.sin(facing - 0.35) * 1.75); cam.lookAt(at);
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
    const bg = this.scene.background, alpha = r.getClearAlpha(), px = new Uint8Array(size * size * 4);
    this.scene.background = null; r.setClearAlpha(0);
    r.setRenderTarget(rt); r.clear(); r.render(this.scene, cam); r.readRenderTargetPixels(rt, 0, 0, size, size, px);
    r.setRenderTarget(null); r.setClearAlpha(alpha); this.scene.background = bg; rt.dispose();
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4); // GL reads bottom up
    g.putImageData(img, 0, 0);
    return c.toDataURL();
  }

  /** The toss coin (E9): world position and the turns about x (null hides it). */
  setCoin(pos, turns = 0) {
    this.coin.visible = !!pos;
    if (pos) { this.coin.position.set(pos.x, pos.y, pos.z); this.coin.rotation.set(turns * Math.PI * 2, 0.4, 0); }
  }

  /** Touchdown cut-away: fans going wild in the end-zone stands with the video board (flashing TOUCHDOWN) above them. */
  /** A steady shot of a team's head coach (`role` 'hc') or of its coordinator with his play sheet (the OC's or DC's face).
   *  `hold`: the play-call screen waits for it. */
  coachShot(team, secs = 2.2, role = null, hold = false) {
    this.coachTeam = team; this.coachHead = role === 'hc'; this.boardHold = hold; this.coachCam = null;
    this.boardT = this.boardDur = secs; this.boardKind = 'coach';
    if (this.coachHead) return;
    this.presentation.coordCut = { team, t: secs };
    const co = role && this.presentation.bench?.find((b) => b.coord && b.team === team);
    if (co && co.photo !== co.faces[role]) { co.photo = co.faces[role]; this.presentation.benchRev = (this.presentation.benchRev || 0) + 1; } // the one coordinator figure wears the OC's or the DC's photo (players.setColors repaints on the change)
  }
  /** Break cut (E6, Dec 2026): a slow crane from a high corner of the bowl down over the field; `side` ±1 picks the end, `corner` ±1 the sideline. */
  craneShot(side = 1, corner = 1, secs = 2.5) { this.boardSide = side >= 0 ? 1 : -1; this.craneZ = corner >= 0 ? 1 : -1; this.boardT = this.boardDur = secs; this.boardKind = 'crane'; }
  /** A sideline scene (sceneLibrary.js), one steady shot; `n` picks the side of the angle. */
  sceneShot(team, kind, n = 0, secs = 2.2) {
    this.presentation.castScene(team, kind);
    const men = (this.presentation.bench || []).filter((b) => b.team === team && b.scene === kind);
    if (!men.length) return false;
    const mid = (k) => men.reduce((a, b) => a + b[k], 0) / men.length, z = mid('z'), s = Math.sign(z), low = men.every((b) => b.seat);
    const at = { x: mid('x'), y: low ? 0.7 : kind === 'board' ? 0.95 : 1.4, z }, far = 2.6 + men.length * 0.45;
    const yaw = (n % 2 ? -1 : 1) * (kind === 'board' ? 0.8 : 0.45);
    const cam = { x: at.x + Math.sin(yaw) * far, y: at.y + (low ? 0.75 : 0.25), z: at.z - s * Math.cos(yaw) * far };
    this.shotScene = { at, cam }; this.presentation.scene = { team, kind, at, cam };
    this.boardT = this.boardDur = secs; this.boardKind = 'scene'; this.boardHold = true;
    return true;
  }
  /** A break: `team`'s huddle from the side, while the water is brought out. */
  waterShot(team, secs = 3.5) {
    const h = this.presentation.huddles?.[team];
    if (!h) return;
    const s = team === 0 ? -1 : 1;
    this.shotScene = { at: { x: h.x, y: 1.1, z: h.z }, cam: { x: h.x + 4.5, y: 2.6, z: h.z - s * 7.5 } };
    this.boardT = this.boardDur = secs; this.boardKind = 'scene'; this.boardHold = true;
  }
  /** N9 / N10: a high wide aerial over the bowl; `low` = the weather establishing shot (closer, over the near sideline), else the blimp. */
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
    if (this.composer) { this.composer.setPixelRatio(this.pixelRatio); this.composer.setSize(w, h); this.msaa.setSize(w * this.pixelRatio, h * this.pixelRatio); }
    this.rig.resize(w / h);
  }

  /**
   * Broadcast look (Settings → Graphics): an HDR render target with MSAA, a soft bloom on the stadium lights, glossy
   * helmets and white paint, then tone mapping and a grade (a little contrast and saturation, a gentle vignette).
   * 'low' skips all of it and draws straight to the screen.
   */
  setupPost() {
    const r = this.renderer, w = this.container.clientWidth, h = this.container.clientHeight;
    // Only the scene is drawn with MSAA. The composer's own two buffers have none: every pass after the scene is one
    // flat rectangle, and smoothing those again cost about a third of the frame on the owner's MacBook for nothing.
    // Colour in 4 bytes a pixel, not 8 (no alpha, and nothing here needs it), and the depth is never read back after the
    // smoothing: together about 2 ms a frame on the owner's MacBook, no visible change. Old devices keep the 8 bytes.
    const hdr = r.extensions.has('EXT_color_buffer_float') ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType };
    this.msaa = new THREE.WebGLRenderTarget(w * this.pixelRatio, h * this.pixelRatio, { ...hdr, samples: 4, resolveDepthBuffer: false, resolveStencilBuffer: false });
    this.msaa.depthTexture = new THREE.DepthTexture(w * this.pixelRatio, h * this.pixelRatio); // read only for a replay's depth of field
    const rt = new THREE.WebGLRenderTarget(w * this.pixelRatio, h * this.pixelRatio, { ...hdr, depthBuffer: false });
    const c = new EffectComposer(r, rt);
    c.setPixelRatio(this.pixelRatio);
    c.setSize(w, h);
    // Bad-pixel scrub (Dec 2026, the user's black flashes): a NaN / infinite pixel from any shader is spread by the bloom's
    // blur mips into a big black block for that frame. Clear them (and cap wild highlights) before the bloom.
    // A bit test on the float, not isnan(): fast-math GPU compilers may fold isnan() away.
    this.scrub = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uDof: { value: 0 }, uFocus: { value: 20 }, uLens: { value: new THREE.Vector3(0.1, 1000, 1.78) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform float uDof, uFocus; uniform vec3 uLens; varying vec2 vUv;
        bool bad(float x){ return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
        void main(){
          vec4 c = texture2D(tDiffuse, vUv);
          if (bad(c.r) || bad(c.g) || bad(c.b) || bad(c.a)) c = vec4(0.0, 0.0, 0.0, 1.0);
          if (uDof > 0.0) { // replay depth of field: the farther from what the camera looks at, the softer
            float d = texture2D(tDepth, vUv).x, z = 2.0 * uLens.x * uLens.y / (uLens.y + uLens.x - (2.0 * d - 1.0) * (uLens.y - uLens.x));
            float r = uDof * 0.018 * clamp((abs(z - uFocus) / z - 0.08) * 1.6, 0.0, 1.0);
            if (r > 0.0) { vec3 sum = c.rgb; float n = 1.0;
              for (int i = 1; i <= 24; i++) { float a = float(i) * 2.39996, q = sqrt(float(i) / 24.0) * r; vec3 t = texture2D(tDiffuse, vUv + vec2(cos(a) * q / uLens.z, sin(a) * q)).rgb; if (!bad(t.r) && !bad(t.g) && !bad(t.b)) { sum += t; n += 1.0; } }
              c.rgb = sum / n; }
          }
          gl_FragColor = vec4(min(c.rgb, vec3(256.0)), c.a);
        }`,
    }, 'none');
    // The same pass draws the scene: into the MSAA target, then scrubbed from there into the composer.
    const scrubQuad = this.scrub.render.bind(this.scrub);
    this.scrub.render = (gl, write) => {
      gl.setRenderTarget(this.msaa);
      this.msaa.resolveDepthBuffer = this._dof > 0;
      gl.render(this.scene, this.viewCam);
      const u = this.scrub.uniforms;
      u.tDiffuse.value = this.msaa.texture; u.tDepth.value = this.msaa.depthTexture;
      u.uDof.value = this._dof || 0; u.uFocus.value = this._focus || 20; u.uLens.value.set(this.viewCam.near, this.viewCam.far, this.viewCam.aspect);
      this._dof = 0; // one frame's worth: the next replay frame asks again
      scrubQuad(gl, write, this.msaa);
    };
    c.addPass(this.scrub);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.5, 1.6);
    // The glow is a soft blur: working it out from half the pixels looks the same and saves almost 1 ms a frame on the owner's MacBook.
    const glowSize = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (bw, bh) => glowSize(bw / 2, bh / 2);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uVig: { value: 0.16 }, uSat: { value: 1.1 }, uCon: { value: 1.1 }, uTime: { value: 0 }, uGrain: { value: 0.02 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uCA: { value: 0 }, uBlur: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector3() }, uAsp: { value: 1.78 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uSat, uCon, uTime, uGrain, uCA, uAsp; uniform vec3 uTint, uSun; uniform vec2 uBlur; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        ${GRADE_GLSL}
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          vec2 rd = vUv - 0.5;
          // S9: tiny chromatic aberration toward the edges (replays only); S10: a short directional blur on fast camera whips (high only).
          if (uCA > 0.0) { vec2 o = rd * dot(rd, rd) * uCA; c = vec3(texture2D(tDiffuse, vUv + o).r, c.g, texture2D(tDiffuse, vUv - o).b); }
          if (dot(uBlur, uBlur) > 0.0) { for (int i = 1; i <= 4; i++) c += texture2D(tDiffuse, vUv + uBlur * float(i) * 0.25).rgb + texture2D(tDiffuse, vUv - uBlur * float(i) * 0.25).rgb; c /= 9.0; }
          // S5: low sun glare (dusk, camera facing it): a warm halo with a faint horizontal streak at the sun's screen spot.
          if (uSun.z > 0.0) { vec2 sd = (vUv - uSun.xy) * vec2(uAsp, 1.0); float sr = length(sd); c += vec3(1.0, 0.62, 0.3) * uSun.z * (0.5 * exp(-sr * 5.0) + 0.9 * exp(-sr * sr * 120.0) + 0.25 * exp(-abs(sd.y) * 45.0) * exp(-abs(sd.x) * 2.5)); }
          c = grade(c, vUv, uSat, uCon, uVig, uTint); // shared with the turf's own copy for Low (stadium.js)
          float lm = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c += (hash(vUv * vec2(1731.0, 977.0) + fract(uTime) * 61.0) - 0.5) * uGrain * (1.0 - lm * 0.6); // film grain, stronger in the shadows
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`,
    });
    c.addPass(this.grade);
    this.composer = c;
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
    const set = `${q} ${this.autoSpeed}`; // a camera change calls this too: keep what was already turned down
    if (set === this._applied) return;
    this._applied = set;
    this.quality = q;
    this.setLite(q === 'low');
    // Sharper shadows on high: a 4096 map over the same area (the PCF blur radius is in texels, so it halves in yards too).
    const ms = q === 'high' ? 4096 : 2048;
    if (this.key.shadow.mapSize.x !== ms) { this.key.shadow.mapSize.set(ms, ms); this.key.shadow.map?.dispose(); this.key.shadow.map = null; }
    this.bloom.enabled = q === 'high';
    this.shed = 0; this.noPost = false; this.setSamples(4); // quality ladder (adapt) starts over
    for (const fx of [this.spray, this.breath, this.pyro]) fx.points.visible = q !== 'low'; // AJ3: particle effects off on low
    const pr = q === 'low' ? Math.min(1, this.pixelRatio) : this.maxPixelRatio; // and every pixel back
    if (pr !== this.pixelRatio) { this.pixelRatio = pr; this.renderer.setPixelRatio(pr); this.resize(); }
  }

  /** Weak graphics (Chromebooks): no shadow pass (the contact blobs stay), lighter bodies, half the crowd. */
  setLite(on) {
    this.lite = on;
    this.players.lowPower = on;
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
    if (this.rig.jumped || this.rig.flying) { rate = 0; this._whip = 0; } // neither a cut nor the flight back between plays is a whip pan (the flight smeared the whole screen)
    // S10: only a real whip (> 1.6 rad/s) blurs, smoothly; the blur runs along the screen's x axis.
    const wh = Math.min(1, Math.max(0, (rate - 1.6) / 2.2));
    this._whip = (this._whip || 0) + (wh - (this._whip || 0)) * Math.min(1, dt * 10);
    const bl = hi && !this.calm?.matches ? this._whip * 0.012 : 0; // reduced motion: no blur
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

  /** S8: the grade follows the broadcast package: prime time a touch cooler and contrastier. */
  setPackage(id) {
    const T = { night: [0.985, 1, 1.025, 1.05], thu: [0.98, 0.995, 1.03, 1.06], sun: [0.985, 1, 1.025, 1.05], mon: [1, 0.995, 1.015, 1.05], title: [1.02, 1.005, 0.98, 1.05], intl: [0.99, 1.005, 1.01, 1.03] }[id] || [1, 1, 1, 1];
    this.grade.uniforms.uTint.value.set(T[0], T[1], T[2]);
    this.grade.uniforms.uCon.value = 1.1 * T[3];
  }

  /** Draw the scene through the post chain (or straight to the screen on low). */
  draw(cam, dt = 0) {
    this.rig.glide(dt); // the camera travels to a new view, it never jumps (first: packed() drops what it can't see)
    if (this.warming) return this.posed(); // shaders still building: drawing now would freeze the page until they are done
    this.players.packed(() => this.drawPacked(cam, dt), cam);
  }

  drawPacked(cam, dt) {
    // A man only a few dozen pixels wide needs no 25,000 triangles: the full body mesh is for close-ups. Measured on the
    // owner's MacBook, it was the biggest cost a picture could lose without showing it (about 4 ms a frame).
    this.players.setLite(this.lite || !this.closeUp(cam));
    if (this.stadium.flare) { cam.userData.drawH = this.renderer.domElement.height; this.stadium.flare(cam); }
    const direct = this.quality === 'low' || this.noPost || !this.composer;
    // No post chain: the turf grades itself, so its green is the same as on High (the owner's rule).
    const tg = this.stadium.turfGrade;
    tg.uGradeOn.value = direct ? 1 : 0;
    if (direct) { this.renderer.getDrawingBufferSize(tg.uGradeRes.value); tg.uGradeCon.value = this.grade.uniforms.uCon.value; tg.uGradeTint.value.copy(this.grade.uniforms.uTint.value); this.renderer.render(this.scene, cam); return; }
    this.viewCam = cam; // for the scene pass (setupPost)
    const now = performance.now() / 1000;
    if (this.pyro.live && this.quality !== 'low') { this.pyro.resize(this.renderer.domElement.height, cam.fov); this.pyro.update(Math.min(0.1, now - (this._pyT ?? now))); }
    this._pyT = now;
    this.grade.uniforms.uTime.value = now;
    this.cameraFx(cam, now);
    this.stadium.sky.uTime.value = now % 100000; // cloud drift
    this.composer.render();
  }

  /** Is any drawn man taller than a quarter of the screen? */
  closeUp(cam) {
    const p = this.players, near = 4 / Math.tan((cam.fov * Math.PI) / 360), c = cam.position; // 2 yd of man over a quarter of the view
    return !!p.drawnAt?.some((a, i) => a && i < p._nMain && a.frame === p.frameNo && Math.hypot(a.x - c.x, 1 - c.y, a.z - c.z) < near);
  }

  setTeams(home, away, opts) { this.stadium.setTeams(home, away, opts); }

  /** Every animation frame, drawn or not: the screen's own frame time, so a 30 Hz screen or a power limit isn't taken for slowness. */
  tick(now) {
    const gaps = this.gaps ||= [];
    if (this._tick !== undefined) gaps.push(now - this._tick);
    this._tick = now;
    if (gaps.length < 60) return;
    this.refresh = Math.min(this.refresh ?? Infinity, gaps.sort((x, y) => x - y)[6]); // the best it has managed
    gaps.length = 0;
  }

  /** Turn one thing down while the game runs under 55 fps (Settings > Keep 60 FPS), until it holds. */
  adapt(frameMs, live = false) {
    if (this.autoSpeed === false) return;
    const ft = this.frameTimes;
    ft.push(frameMs);
    // 90 frames, or 3 seconds of them: at 20 fps, waiting for 90 twice left the whole first play slow.
    if ((ft.length < 90 && !(ft.length >= 20 && ft.reduce((a, b) => a + b, 0) > 3000)) || live) return; // never change the picture in the middle of a play
    // The mean without the longest tenth: one long frame between plays (the play-call screen being built, a texture upload)
    // mustn't cost a step, and a median hid a game stuck at 40 fps (most of its frames still take one refresh, 16.7 ms).
    const most = [...ft].sort((a, b) => a - b).slice(0, Math.ceil(ft.length * 0.9));
    const avg = most.reduce((a, b) => a + b, 0) / most.length;
    ft.length = 0;
    const crawling = most[most.length >> 1] > 40; // under 25 fps most of the time: no hiccup, don't check twice
    // One step a time, and never back up: going to and fro is worse than either picture. So it takes two slow checks in a
    // row: one rough patch (another app, a hiccup) mustn't cost a look for the rest of the game.
    // (No screen is slower than 30 Hz: a "refresh" past that is the machine itself, and would excuse it for good.)
    const screen = this.saver ? 1000 / 30 : Math.min(this.refresh ?? 0, 1000 / 30); // battery saver draws at 30 on purpose
    if (!(avg > Math.max(1000 / 55, screen * 1.1))) this.slowChecks = 0;
    else if ((this.slowChecks = (this.slowChecks || 0) + 1) >= (crawling ? 1 : 2)) {
      this.slowChecks = 0; // a weak machine takes several steps at once, or it is still slow plays later
      for (let n = crawling ? 5 : avg > 32 ? 3 : avg > 25 ? 2 : 1; n > 0; n--) this.shedStep(performance.now());
    }
  }

  /** One step down, least visible first and sharpness (names and numbers) last; false when there is nothing left. */
  shedStep(now) {
    const k = this.key.shadow, m = this.msaa;
    if (k.mapSize.x > 2048) { k.mapSize.set(2048, 2048); k.map?.dispose(); k.map = null; return true; }
    if (this.quality !== 'low') { // low has no post chain to shed
      if (this.bloom?.enabled) { this.bloom.enabled = false; return true; }
      if (m && m.samples > 2) { this.setSamples(2); return true; }
      if (m && m.samples > 0) { this.setSamples(0); return true; }
      if (!this.noPost && this.composer) { this.noPost = true; return true; }
      if (!this.lite) { this.setLite(true); return true; }
    }
    return this.pixelRatio > 0.625 && this.dropPixels(now);
  }

  setSamples(n) {
    if (!this.msaa || this.msaa.samples === n) return;
    this.msaa.samples = n; this.msaa.dispose(); // rebuilt at the next draw
  }

  dropPixels() {
    this.pixelRatio = Math.max(0.625, this.pixelRatio - (this.pixelRatio > 1 ? 0.25 : 0.125));
    this.renderer.setPixelRatio(this.pixelRatio);
    this.resize();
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
    const pr = session ? this.presentation.frame(session, sim, dt, alpha) : null;
    this.lines.measure = session ? this.presentation.measureGear() : null;
    players.display = pr?.display || null;
    players.snapIn = session?.cpuSnapIn?.() ?? null; // QB cadence gestures just before a CPU snap
    players.atLine = session?.state === 'presnap' ? session.presnapT : null;
    // The sidelines appear on the first presented frame: color them once.
    // (and again when a coach's photo changes or finishes loading: the coordinator cut swaps OC / DC, faces load late)
    const bk = players.faceRev + ':' + (this.presentation.benchRev || 0);
    if (pr?.bench && (players.extra !== pr.bench || this._benchKey !== bk)) { players.extra = pr.bench; players.colorsKey = null; players.setColors(sim, session.teams); this._benchKey = bk; }
    players.update(sim, players.display && this.presentation.mode ? 1 : alpha, time, sim.coopTeam != null ? [sim.controlled[sim.coopTeam] ?? -1, sim.coopId ?? -1] : sim.humanTeams?.length ? sim.humanTeams.map((t) => sim.controlled[t] ?? -1) : sim.humanTeam !== null ? sim.controlledId : -1, pr?.refs || null);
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
      if (b.state === 'air' && !b.tipped && b.T) bm.position.y += lobLift(b.kind, Math.hypot(b.vx, b.vz) * b.T, Math.min(1, b.t / b.T));
      // A punt or kickoff far off is a couple of pixels on a phone: draw it bigger the farther it is from the camera (up to 3x).
      if (b.state === 'kick' && sim.kick?.type !== 'fg') bm.scale.setScalar(Math.max(1, Math.min(3, bm.position.distanceTo(this.rig.camera.position) / 14)));
      // A pass is a speck on a phone: a bit bigger far from the camera, true size again by the time it is in the hands.
      if (b.state === 'air' && !b.resolved) bm.scale.setScalar(1 + Math.max(0, Math.min(1, bm.position.distanceTo(this.rig.camera.position) / 11 - 1)) * Math.max(0, Math.min(1, b.t / 0.15, (b.T - b.t) / 0.15)));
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
      // Knocked away or off his own fingers: it leaves from the hand of the man who touched it, so you see who did.
      if (b.state === 'air' && b.tipped && this._tipped === false) {
        const hs = players.hands[b.offHands ? b.intended : sim.stats?.pdBy];
        if (hs) off.copy(hs[hs[0].distanceToSquared(bm.position) < hs[1].distanceToSquared(bm.position) ? 0 : 1]).sub(bm.position).clampLength(0, 1.6);
      }
      this._tipped = !!b.tipped;
      if (b.state === 'air' || b.state === 'loose') bm.position.add(off); else off.set(0, 0, 0);
      // AB5: a fumble starts from the hands, not from the sim's spot: the gap closes over ~0.2 s so the ball squirts out along its own flight.
      const fo = (this._fumOff ||= new THREE.Vector3());
      // PC6: a pass starts from the hand the same way (the sim releases it from a fixed point over his shoulder).
      const free = b.state === 'loose' || (b.state === 'air' && b.t < 0.25);
      if (free && this._heldAt && time - this._heldT < 0.2) fo.copy(this._heldAt).sub(bm.position).clampLength(0, 2);
      else fo.multiplyScalar(Math.exp(-dt * 12));
      if (free) bm.position.add(fo); else fo.set(0, 0, 0);
      this._heldAt = null;
      // The sim stops ticking a moment after the whistle: a ball still bouncing then must not hang in mid-air, so it drops here.
      if (sim.finished && (b.state === 'air' || b.state === 'loose')) { this._dropT = (this._dropT || 0) + dt; bm.position.set(b.x, Math.max(0.12, b.y - 5.4 * this._dropT ** 2), b.z); } else this._dropT = 0;
      // AB4: at foot contact the ball squashes along its long axis for two frames.
      if (b.state === 'kick' && b.t < 0.035) bm.scale.set(0.84, 1.1, 1.1);
      // A fumble is drawn a bit big while it's loose: at true size it vanished among the legs.
      else if (b.state === 'loose' && !sim.kick) bm.scale.setScalar(1.7);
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
      // A shotgun / punt / kick snap leaves from where the ball lay under the center's hand, not from his middle.
      const sf = this._snapFrom;
      if (b.state === 'snap' && sf && sf.sim === sim && b.t < 0.12) { const k = 1 - Math.max(0, b.t) / 0.12; bm.position.x += (sf.x - bm.position.x) * k; bm.position.y += (sf.y - bm.position.y) * k; bm.position.z += (sf.z - bm.position.z) * k; }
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
    { const loose = sim?.state === 'live' && sim.ball.state === 'loose'; this.looseRing.position.x = bm.position.x; this.looseRing.position.z = bm.position.z; this.looseRing.material.opacity = loose ? 0.75 + 0.25 * Math.sin(time * 14) : 0; }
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
  /** Depth of field needs the post chain (not on Low). */
  hasDof() { return !!this.composer && this.quality !== 'low' && !this.noPost; }

  renderReplay(dt, focus, yaw, pitch, dist, snap = false, dof = 0) {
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
    if (snap) this.rig.shown = null; // a new replay angle is a cut
    this.rig.cuts = true; // and so is the way back to the game
    this._ca = true; // S9
    this._dof = dof; this._focus = Math.hypot(cam.position.x - f.x, cam.position.y - f.y, cam.position.z - f.z);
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
    if (snap) this.rig.shown = null;
    this.rig.cuts = true;
    this.rig.aim(f.x, Math.min(Math.max(0.6, f.y * 0.8), 3), f.z); // stays on the field under a kick / pass in the air (zoomed in on a high ball it was a shot of the sky and a light tower)
    this.draw(cam, dt);
  }

  /** A scripted camera shot (pregame intro): pos/look arrays. Also parks the game camera there for a smooth hand-off. */
  renderShot(dt, pos, look, excitement = 0.5) {
    this.precip.update(dt, this.rig.camera.position);
    this.stadium.setBall(this.ball.position.x, this.ball.position.z); this.stadium.update(dt, excitement);
    const cam = this.rig.camera;
    this.rig.cuts = true; // the intro, the toss, the player of the game: cut between shots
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

  /** End of the game (E11): a high still of the lit bowl; `excitement` for the crowd. */
  renderFinal(dt, excitement = 0.6) {
    this.precip.update(dt, this.rig.camera.position);
    this.stadium.setBall(this.ball.position.x, this.ball.position.z); this.stadium.update(dt, excitement);
    const cam = this.rig.camera;
    this.rig.cuts = true;
    this.rig.setFov(46);
    cam.position.set(Math.cos(1.05) * 112, 42, Math.sin(1.05) * 70);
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
    if (this.boardT <= 0 || this.boardKind !== 'ref') this.refCam = null;
    if (this.boardT > 0) {
      // A cutscene: one steady framing, cut straight in and out (the owner, Dec 25: the pan and zoom looked weird).
      this.rig.cuts = true;
      this.boardT -= dt;
      const sx = this.boardSide, st = this.stadium;
      const cam = this.rig.camera;
      const co = this.boardKind === 'coach' && this.presentation.bench?.find((b) => b.coach && b.team === this.coachTeam && !!b.coord !== this.coachHead);
      if (this.boardKind === 'coach' && !co) this.boardT = 0;
      if (this.boardKind === 'ref') {
        // In front of the referee at chest height, a little to his left, while he signals and points.
        const r = this.presentation.refs?.[0];
        if (!r) this.boardT = 0;
        else {
          const fx = Math.cos(r.facing), fz = Math.sin(r.facing);
          this.rig.setFov(42); // close in: from further off a man walking past filled the frame
          // Picked once a shot (it holds still): the first side with nobody standing between the camera and him.
          if (!this.refCam) {
            const near = this.players.drawnAt?.filter((a) => a && a.frame === this.players.frameNo) || [];
            const spot = (s) => [r.x + fx * 2.6 + fz * s, r.z + fz * 2.6 - fx * s];
            const clear = ([cx, cz]) => !near.some((a) => { const dx = cx - r.x, dz = cz - r.z, k = ((a.x - r.x) * dx + (a.z - r.z) * dz) / (dx * dx + dz * dz); return k > 0.15 && k < 1.2 && Math.hypot(a.x - r.x - dx * k, a.z - r.z - dz * k) < 0.8; });
            this.refCam = [0.5, -0.5, 1.6, -1.6, 2.8, -2.8].map(spot).find(clear) || spot(0.5);
          }
          cam.position.set(this.refCam[0], 1.9, this.refCam[1]);
          this.rig.aim(r.x, 1.35, r.z);
        }
      } else if (this.boardKind === 'scene') {
        const { at, cam: p } = this.shotScene;
        this.rig.setFov(34);
        cam.position.set(p.x, p.y, p.z);
        this.rig.aim(at.x, at.y, at.z);
      } else if (this.boardKind === 'walk') {
        const g = this.presentation.disp.filter((d) => d.team === this.coachTeam);
        if (!g.length) this.boardT = 0;
        const x = g.reduce((a, d) => a + d.x, 0) / (g.length || 1), z = g.reduce((a, d) => a + d.z, 0) / (g.length || 1), s = Math.sign(z) || 1;
        this.rig.setFov(34);
        cam.position.set(x - 2, 2.4, z - s * 14);
        this.rig.aim(x, 1.3, z);
      } else if (this.boardKind === 'aerial') {
        // The blimp: far above the end stands, drifting sideways while it looks down on the field; the weather shot is lower and nearer.
        const sx = this.boardSide, low = this.aerialLow;
        this.rig.setFov(low ? 50 : 38);
        cam.position.set(sx * (low ? 66 : 114), low ? 38 : 82, low ? -44 : -50);
        this.rig.aim(0, 0, 0);
      } else if (co) {
        // Head coach: from the field side. Coordinator: in front of him as he reads his sheet. The camera stays put.
        const s = Math.sign(co.z) || 1;
        this.coachCam ||= this.coachHead ? [co.x + 1.6, 1.8, co.z - s * 4.2] : [co.x + 3.2, 1.8, co.z - s * 1.6];
        this.rig.setFov(this.coachHead ? 28 : 23);
        cam.position.set(...this.coachCam);
        this.rig.aim(co.x, 1.55, co.z);
        this.presentation.scene = { team: this.coachTeam, at: { x: co.x, z: co.z }, cam: { x: this.coachCam[0], z: this.coachCam[2] } };
      } else if (this.boardKind === 'crane') {
        // From above a corner of the rim, looking down the field at midfield.
        const sz = this.craneZ || 1;
        this.rig.setFov(40);
        cam.position.set(sx * 81, 48, sz * 27); // over the end stands, clear of the light towers on the long sides
        this.rig.aim(-sx * 7, 0, 0);
      } else if (this.boardKind === 'crowd') {
        // Low on the end line, tilted up at the fans in the end-zone stands, the board above them.
        this.rig.setFov(32);
        cam.position.set(sx * (st.endLineX - 8), 3.4, 13.5); // over the helmets of anyone standing there
        this.rig.aim(sx * (st.endLineX + 22), st.boardY * 0.3, 5);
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
      this.rig.cuts = true;
      cam.position.set(mv.x, 0.62 + mv.up * 0.35, mv.z + 4.6);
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
