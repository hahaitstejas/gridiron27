import { uniformFor } from '../data/uniforms.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawLogo } from './logo.js';
import { logoFor } from '../data/altLogos.js';
import { fontOf, cssFont, resolvePatches, resolveCaptainPatch, PATCH_SLOTS, NUMBER_FONT, DEFAULT_FONT } from '../data/design.js';
import { ensureFonts } from './fonts.js';
import { LEAGUE } from '../data/leagueInfo.js';
import cleatData from '../assets/cleat.json'; // one cleat's shape from a CC BY 4.0 Sketchfab model (see CREDITS.md), built by tools/buildcleat.mjs
import helmetData from '../assets/helmet.json'; // CC0 helmet (BlendSwap, see src/assets/CREDITS.md), built by tools/blender/export_helmet.py
import { Gait, setClips } from './gait.js';
import { faceImage, skinToneFromImage, nearestSkin, SKIN_TONES } from '../ui/faces.js';
import { buildBodyGeometry, bodyMaterial, bodyDepthMaterial, fabricNormal, BODY_UNIFORMS, BONE, BONES, bindOrigin, TEX_W, COL_PARAMS, COL_COLORS, COL_NUMBER, COL_NUMCOL, COL_FLAGS, COL_GEAR, COL_OCC, COL_LOOK, COL_STYLE, COL_STYLE2, COL_STYLE3, COL_STYLE4, COL_STYLE5, COL_STYLE6, COL_GLOVE, COL_FLEX, REGION, BIND, applySkeleton, buildHumanGeometry, buildDecalGeometry, decalMaterial, buildHumanLodGeometry, buildHumanShellGeometry } from './body.js';
import { STYLES } from '../sim/tackleStyle.js';

// Low-poly players drawn with one InstancedMesh per body part (about 15 draw calls for all 22
// players). Poses are computed procedurally from the sim's animation state every frame.

const SKIN = SKIN_TONES;
const WHITE = new THREE.Color('#ffffff');
const MUD = new THREE.Color('#4a3a28'); // muddy / grass-stained uniforms (setColors, this.dirt)
const MAX = 74; // 22 players + 7 officials + 24 on the sidelines (reserves, coaches, coordinators) + the chain crew + 4 trainers + 10 staff (+ spare)

// Proportions for a 6'2" player, in yards: the body's skeleton (render/body.js BIND, set from the MakeHuman asset at boot).
const B = BIND;

/** Officials' black-and-white vertical stripes, per instance (aStripe = 1), drawn around the body in object space. */
function striped(mat, count, geo) {
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  geo.setAttribute('aStripe', attr);
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aStripe;\nvarying float vStripe;\nvarying vec3 vObjPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvStripe = aStripe; vObjPos = position;');
    sh.fragmentShader = 'varying float vStripe;\nvarying vec3 vObjPos;\n' + sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nif (vStripe > 0.5) { float a = atan(vObjPos.x, vObjPos.z); diffuseColor.rgb *= fract(a * 1.909) < 0.5 ? 1.0 : 0.05; }');
  };
  return attr;
}

/** A coach's call sheet: laminated card, columns of small play diagrams (O's, X's, route lines), a red header strip. */
function sheetMaterial(envMap) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d');
  g.fillStyle = '#f3f1ea'; g.fillRect(0, 0, 128, 256);
  g.fillStyle = '#b3262a'; g.fillRect(0, 0, 128, 14);
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; // fixed seed: the same sheet everywhere
  for (let row = 0; row < 6; row++) for (let col = 0; col < 2; col++) {
    const x0 = 6 + col * 60, y0 = 20 + row * 39;
    g.strokeStyle = '#9a9a9a'; g.lineWidth = 1; g.strokeRect(x0, y0, 56, 35);
    g.fillStyle = '#222'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x0 + 12 + k * 8, y0 + 24, 2.2, 0, 7); g.fill(); }
    g.strokeStyle = rnd() < 0.5 ? '#1d3f99' : '#b3262a'; g.lineWidth = 1.4;
    for (let k = 0; k < 3; k++) { const sx = x0 + 6 + rnd() * 44, sy = y0 + 22; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + (rnd() - 0.5) * 8, sy - 8 - rnd() * 8); g.lineTo(sx + (rnd() - 0.5) * 26, y0 + 4 + rnd() * 6); g.stroke(); }
    g.fillStyle = '#444'; g.fillRect(x0 + 3, y0 + 30, 20 + rnd() * 20, 2);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0, envMap, envMapIntensity: 0.4 }); // laminated: a little gloss
}

function part(geo, mat, count, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.castShadow = shadow;
  m.frustumCulled = false;
  m.count = 0;
  return m;
}

/**
 * Jersey numbers 0-99, one per cell of a 10 x 10 atlas (2048 px: sharp even across a whole back). Block style: heavy,
 * widened digits with a dark outline (the color is applied in the shader; the outline stays dark).
 */
function numberAtlas(fontId = NUMBER_FONT) {
  const N = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData = { font: null };
  paintNumberAtlas(t, fontId);
  return t;
}
/** (Re)paint an atlas texture in a font (a font id from data/design.js); each font has its own digit squeeze. */
function paintNumberAtlas(tex, fontId) {
  const c = tex.image, N = c.width, C = N / 10;
  const f = fontOf(fontId) || fontOf(NUMBER_FONT);
  const g = c.getContext('2d');
  g.clearRect(0, 0, N, N);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${f.weight} 150px "${f.family}", "Arial Narrow", sans-serif`;
  g.lineJoin = 'round';
  for (let n = 0; n < 100; n++) {
    const cx = (n % 10) * C + C / 2, cy = Math.floor(n / 10) * C + C * 0.53;
    const s = String(n);
    // Digits are squeezed by the font's own factor (Oswald's natural digits look too wide on a chest), and always kept inside the cell.
    const wide = Math.min(f.squeeze ?? 1, (C * 0.76) / Math.max(1, g.measureText(s).width)); // margin so blurrier mips don't bleed into the next cell
    g.save(); g.translate(cx, cy); g.scale(wide, 1);
    g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,1)'; g.strokeText(s, 0, 0);
    g.fillStyle = '#ffffff'; g.fillText(s, 0, 0);
    g.restore();
  }
  tex.userData.font = f.id;
  tex.needsUpdate = true;
}

// Face down, a thigh swung back past flat (rootPitch - hip > lim) or a shin folded up behind it put his feet in the air.
function flatLegs(pose, lim) {
  for (const l of pose.legs) { l.hip = Math.max(l.hip, pose.rootPitch - lim); l.knee = Math.min(l.knee, Math.max(0, lim + 0.25 - pose.rootPitch + l.hip)); }
}

export class PlayerRenderer {
  constructor(scene, envMap = null) {
    this.scene = scene;
    this.envMap = envMap;
    // Physically based materials (lit by the scene's environment map): matte jerseys, glossy helmets.
    const mat = (roughness = 0.75, metalness = 0, env = 0.3) => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness, envMap, envMapIntensity: env });
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    this.numAtlas = [numberAtlas(), numberAtlas()]; // one per team in the game (each team can have its own number font)

    // Helmet decals: a patch bent onto the helmet shell (same local space as helmetGeo), the team's logo from a
    // two-cell atlas (home | away) picked per instance; aDecal = (cell, side). Dec 2026, the owner's report: both sides showed the logo mirrored, so the
    // flip is the other way round now and both read the right way.
    // Big, like a real helmet logo: most of the side of the shell, centered a little behind and above the ear hole.
    const decalGeo = helmetPart(helmetData.decal, { uv: true }); // projected onto the real shell (right side; the left is its mirror)
    const decalAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2 * 2), 2);
    decalGeo.setAttribute('aDecal', decalAttr);
    this.decalAttr = decalAttr;
    this.logoCanvas = document.createElement('canvas');
    this.logoCanvas.width = 512; this.logoCanvas.height = 256;
    this.logoTex = new THREE.CanvasTexture(this.logoCanvas);
    this.logoTex.colorSpace = THREE.SRGBColorSpace;
    this.logoTex.anisotropy = 4;
    const decalMat = new THREE.MeshStandardMaterial({ map: this.logoTex, transparent: true, alphaTest: 0.35, roughness: 0.5, metalness: 0, envMap, envMapIntensity: 0.25,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    decalMat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute vec2 aDecal;\n' + sh.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\nvMapUv.x = (aDecal.y > 0.5 ? vMapUv.x : 1.0 - vMapUv.x) * 0.5 + aDecal.x * 0.5;');
    };

    // Names on the back: one atlas row per instance (repainted with the roster each play setup).
    this.nameCanvas = document.createElement('canvas');
    this.nameCanvas.width = 512; this.nameCanvas.height = MAX * 32;
    this.nameTex = new THREE.CanvasTexture(this.nameCanvas);
    this.nameTex.colorSpace = THREE.SRGBColorSpace; this.nameTex.anisotropy = 4;
    // The body: one skinned, instanced mesh (render/body.js); bones, colors and numbers live in boneTex.
    this.downs = new Map(); this.countDowns = false; // times each player (by id) went to the ground this game (updateStains)
    this.boneData = new Float32Array(TEX_W * MAX * 4);
    this.boneTex = new THREE.DataTexture(this.boneData, TEX_W, MAX, THREE.RGBAFormat, THREE.FloatType);
    this.boneTex.needsUpdate = true;
    BODY_UNIFORMS.boneTex.value = this.boneTex;
    BODY_UNIFORMS.numTex.value = this.numAtlas[0];
    BODY_UNIFORMS.numTex2.value = this.numAtlas[1];
    // Patches (left chest, right chest, left sleeve, right sleeve, under the V-neck, captain's badge): 6 cells of 128 px per team, repainted per matchup.
    this.patchCanvas = document.createElement('canvas');
    this.patchCanvas.width = 768; this.patchCanvas.height = 256;
    this.patchTex = new THREE.CanvasTexture(this.patchCanvas);
    this.patchTex.colorSpace = THREE.SRGBColorSpace; this.patchTex.anisotropy = 4;
    BODY_UNIFORMS.patchTex.value = this.patchTex;
    BODY_UNIFORMS.nameTex.value = this.nameTex;
    BODY_UNIFORMS.nameRows.value = MAX;
    const fabric = fabricNormal();
    this.body = part(buildBodyGeometry(), bodyMaterial(envMap, fabric, { value: 0 }, { under: true }), MAX);
    this.body.customDepthMaterial = bodyDepthMaterial({ value: 0 }, -1); // its jersey zones tucked inside the shell in the shadow pass too (acne on the shell)
    this.body.receiveShadow = true;
    // Sideline players (the instances after the 22 players and 7 officials) are drawn from a much lighter copy of the body:
    // its material reads the bone texture from row `rowOff` on.
    this.rowOff = { value: 0 };
    // The jersey as its own layer over the body (render/body.js `uShell`): cloth thickness, the arm inside the sleeve, a visible hem.
    this.shell = part(buildBodyGeometry(), Object.assign(bodyMaterial(envMap, fabric, { value: 0 }, { shell: 1 }), { side: THREE.DoubleSide }), MAX);
    this.shell.customDepthMaterial = bodyDepthMaterial({ value: 0 }, 1);
    this.shell.receiveShadow = true;
    this.shell.visible = false; // until the human body loads (the procedural fallback has no shell)
    this.bodyLod = part(buildBodyGeometry(), bodyMaterial(envMap, fabric, this.rowOff), MAX);
    this.bodyLod.customDepthMaterial = bodyDepthMaterial(this.rowOff);
    this.bodyLod.receiveShadow = true;
    // Shadows (perf, Dec 2026: the owner's 40-45 fps): the field players cast their shadow from the light body (~7k tris
    // instead of ~25k, drawn again in the shadow pass) once it loads. Its geometry shares the light body's buffers and has
    // an empty draw range except inside the shadow pass (onBeforeShadow / onAfterShadow), so the main pass never draws it.
    this.shadowBody = part(buildBodyGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), MAX);
    this.shadowBody.customDepthMaterial = bodyDepthMaterial({ value: 0 });
    this.shadowBody.visible = false;
    this.shadowBody.onBeforeShadow = () => this.shadowBody.geometry.setDrawRange(0, Infinity);
    this.shadowBody.onAfterShadow = () => this.shadowBody.geometry.setDrawRange(0, 0);
    const helmetMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.22, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08, envMap, envMapIntensity: 0.9 });
    this.parts = {
      body: this.body,
      bodyLod: this.bodyLod,
      shell: this.shell,
      shadowBody: this.shadowBody,
      shoe: part(cleatGeometry(false), mat(0.62, 0, 0.45), MAX), // right foot
      shoeL: part(cleatGeometry(true), mat(0.62, 0, 0.45), MAX), // left foot (mirrored geometry: a negative-scale matrix would flip the faces)
      helmet: part(helmetPart(helmetData.shell, { color: true }), helmetMat, MAX),
      face: part(new THREE.SphereGeometry(0.085, 18, 14).scale(0.95, 1.15, 1), this.faceMaterial(mat(0.55)), MAX, false),
      stripe: part(helmetStripeGeometry(), Object.assign(mat(0.25, 0.1, 0.8), { side: THREE.DoubleSide }), MAX, false), // only the officials' / coaches' cap brim uses it now
      mask: part(helmetPart(helmetData.mask), mat(0.3, 0.55, 1), MAX, false),
      chin: part(helmetPart(helmetData.chin, { color: true }), Object.assign(mat(0.45, 0.1, 0.6), { vertexColors: true }), MAX, false),
      decal: part(decalGeo, decalMat, MAX * 2, false),
      // Gear: a tinted visor on some helmets, a towel tucked in the front of some skill players' pants.
      visor: part(new THREE.SphereGeometry(0.52, 10, 4, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.4, Math.PI * 0.16), Object.assign(mat(0.04, 0.2, 0.65), { transparent: true, opacity: 0.4, depthWrite: false }), MAX, false), // see-through: the face stays readable behind the tint
      towel: part(new THREE.BoxGeometry(0.11, 0.24, 0.015).translate(0, -0.12, 0), mat(0.9), MAX, false),
      sheet: part(new THREE.BoxGeometry(0.11, 0.24, 0.006).translate(0, -0.12, 0), sheetMaterial(envMap), MAX, false), // a coach's laminated call sheet (printed plays)
      // Officials' / coaches' ball cap: a rounded six-panel crown and a curved front brim (unit sizes, scaled per instance).
      capC: part(mergeGeometries([new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.SphereGeometry(0.09, 8, 4).scale(1, 0.6, 1).translate(0, 1, 0)].map((g) => g.toNonIndexed())), mat(0.85), MAX, false), // + the button on top (PG5)
      capB: part(new THREE.CylinderGeometry(1, 1, 1, 18, 1, false, -Math.PI / 2, Math.PI), mat(0.8), MAX, false),
      neck: part(new THREE.CylinderGeometry(1, 1, 1, 16, 1, false), mat(0.7), MAX, false), // officials / coaches: a skin plug filling the gap between a loose collar and the neck (the field showed through it)
      headset: part(headsetGeometry(), mat(0.45, 0.2), MAX, false), // PG6: head coach / coordinators, over the cap (skull frame, yards)
    };
    this.parts.face.geometry.setAttribute('aFace', this.faceAttr);
    this.pairs = new Set([this.parts.decal]);
    for (const p of Object.values(this.parts)) scene.add(p);

    // Contact shadows: a soft dark patch under every figure (grounds the feet; the sun shadow alone reads as floating).
    {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.25)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
      const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      this.contact = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), MAX);
      this.contact.frustumCulled = false; this.contact.renderOrder = 1; this.contact.count = 0;
      scene.add(this.contact);
    }
    // Marker under the user-controlled player (UPDATE 5.4, the user's reference): a thin solid teal hexagon inside a broken
    // bright-green one with a dark edge, points to the sides of the screen. Painted once into a texture; player 2's is orange.
    const hexTex = (outer, inner) => {
      const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
      const g = c.getContext('2d');
      const hex = (r) => { g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 2 + (k * Math.PI) / 3; const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r * 0.92; if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); };
      g.lineJoin = 'miter';
      // Outer: a dark band, then the bright broken line on it (long dashes, a few short ones).
      hex(112); g.strokeStyle = 'rgba(5, 20, 8, 0.75)'; g.lineWidth = 22; g.stroke();
      hex(112); g.strokeStyle = outer; g.lineWidth = 11; g.setLineDash([62, 12, 20, 12, 90, 16]); g.lineDashOffset = 30; g.stroke(); g.setLineDash([]);
      // Inner: thin solid line with a soft glow, lighter toward the bottom of the cell (the near side).
      const grad = g.createLinearGradient(0, 30, 0, 226); grad.addColorStop(0, inner[0]); grad.addColorStop(1, inner[1]);
      hex(88); g.shadowColor = inner[1]; g.shadowBlur = 8; g.strokeStyle = grad; g.lineWidth = 6; g.stroke(); g.shadowBlur = 0;
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      return t;
    };
    const hexMat = (tex) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), hexMat(hexTex('#3dff6e', ['#2fd8c8', '#7ff3e6'])));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.ring.renderOrder = 2;
    this.ring.visible = false;
    scene.add(this.ring);
    // Second marker for player 2 in local 2-player games (orange).
    this.ring2 = this.ring.clone();
    this.ring2.material = hexMat(hexTex('#ff9a2f', ['#ffcf5a', '#ffe7a8']));
    scene.add(this.ring2);
    // CH8: a tiny energy bar beside the controlled player's ring (one draw), only once he's below 85%, green to red.
    const eg = new THREE.PlaneGeometry(0.12, 1.2); eg.translate(0, 0.6, 0);
    this.energyBar = new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ color: 0x3dff6e, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    this.energyBar.rotation.x = -Math.PI / 2; this.energyBar.position.y = 0.04; this.energyBar.renderOrder = 3; this.energyBar.visible = false;
    scene.add(this.energyBar);
    // Pulse ring: flashes under whoever ends up with the ball on a pass (team-colored), so it's clear who caught it.
    this.pulse = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    this.pulse.rotation.x = -Math.PI / 2;
    this.pulse.position.y = 0.035;
    this.pulse.renderOrder = 3;
    scene.add(this.pulse);
    // Where a kick will come down, for a human on the receiving team (decide early: field it, or let it bounce).
    this.landMark = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
    this.landMark.rotation.x = -Math.PI / 2;
    this.landMark.position.y = 0.04;
    this.landMark.renderOrder = 3;
    this.landMark.material.opacity = 0; // stays in the scene (shader compiled up front), shown by opacity
    scene.add(this.landMark);
    this.pulseT = 0;
    this.pulseId = -1;
    // Pose crossfades (per player index): the pose an animation change starts from, and the last drawn pose.
    this.fromPose = []; this.lastPose = []; this.lastAnim = []; this.fadeT = []; this.poseSim = null;
    this.fall = []; this.fallAnim = []; this.wrap = []; this.gang = [];
    this.limpS = []; // per-player spring state for the limp-limb layer (see limp())

    this._m = new THREE.Matrix4();
    this._s = new THREE.Matrix4();
    this._col = new THREE.Color();
    this._v = new THREE.Vector3();
    this.gait = new Gait();
    this.colorsKey = '';
    this.handPos = [];
    this.hands = []; this.cradle = []; this.foreQ = []; // per player: [left, right]
  }

  /**
   * The face inside the helmet: skin colored (instance color), or the player's photo (ui/faces.js) from an 8 × 8 atlas
   * (cell = instance), projected onto the front and faded into the skin tone toward the edges so the background of
   * the picture never shows.
   */
  faceMaterial(m) {
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = this.faceCanvas.height = 1024; // 128 px cells (close-ups show the fitted photo face); a 4 MB re-upload, only when faces change
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    BODY_UNIFORMS.faceTex.value = this.faceTex; // the body shader paints photos on the MakeHuman face from the same atlas
    this.faceAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.faceRev = 0; this.faceCells = [];
    const tex = this.faceTex;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.tFace = { value: tex };
      sh.vertexShader = 'attribute float aFace;\nvarying float vFace;\nvarying vec3 vObj;\nflat varying float vCell;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace; vObj = position; vCell = float(gl_InstanceID);');
      sh.fragmentShader = 'uniform sampler2D tFace;\nvarying float vFace;\nvarying vec3 vObj;\nflat varying float vCell;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
        if (vFace > 0.5 && vObj.z > 0.0) {
          vec2 q = vObj.xy / vec2(0.0808, 0.0978);
          vec2 cell = vec2(mod(vCell, 8.0), floor(vCell / 8.0));
          vec2 st = q * 0.42 + 0.5;
          vec3 photo = texture2D(tFace, vec2((cell.x + st.x) / 8.0, 1.0 - (cell.y + 1.0 - st.y) / 8.0)).rgb;
          float k = smoothstep(1.0, 0.55, length(q)) * smoothstep(0.0, 0.035, vObj.z);
          diffuseColor.rgb = mix(diffuseColor.rgb, photo, k);
        }`);
    };
    return m;
  }

  /**
   * Paint player i's photo into his atlas cell. A photo the face fitter has warped onto our head's layout (ui/faces.js,
   * render/faceFit.js) is drawn straight in; otherwise a square crop from the top-middle, like the menus.
   */
  paintFace(i, img) {
    const g = this.faceCanvas.getContext('2d');
    const C = 128, x = (i % 8) * C, y = Math.floor(i / 8) * C;
    if (img.warped) { g.drawImage(img, x, y, C, C); return; }
    const s = Math.min(img.width, img.height);
    g.drawImage(img, (img.width - s) / 2, Math.max(0, (img.height - s) * 0.2), s, s, x, y, C, C);
  }

  /**
   * Switch to the MakeHuman body (src/assets/human.json, CC0; built by tools/buildhuman.mjs): its skeleton becomes BIND
   * (so posing, the gait's IK and the bone texture all follow), its mesh replaces the procedural one. Called at boot;
   * until it resolves (or if it fails) the procedural body draws.
   */
  async loadHuman() {
    try {
      // The player model (tools/blender/export_game_body.py → human_b.json). The old MakeHuman body (human.json, ?model=a) was
      // dropped Dec 14 2026 to save ~1 MB; tools/buildhuman.mjs can still rebuild it.
      const useB = true;
      const h = (await import('../assets/human_b.json')).default;
      this.modelB = useB;
      if (useB) {
        for (const k of ['shoe', 'shoeL']) if (this.parts[k]) this.parts[k].visible = false; // its cleats are in the mesh
        BODY_UNIFORMS.takeIn.value = 0; // its hips / thighs are already the right shape (the take-in made the legs sticks)
        for (const m of [this.body.material, this.bodyLod?.material]) if (m?.userData.layer) { m.userData.layer.uShell.value = 0; m.userData.layer.uUnder.value = 0; }
      }
      applySkeleton({ ...h.skeleton, torso: h.skeleton.headY - 0.2, helmY: 0.072, helmZ: 0.028 });
      const old = this.body.geometry;
      this.body.geometry = buildHumanGeometry(h);
      old.dispose();
      if (h.lodIndex) {
        const oldLod = this.bodyLod.geometry; this.bodyLod.geometry = buildHumanLodGeometry(this.body.geometry, h); oldLod.dispose(); this.lodReady = true;
        const lg = this.bodyLod.geometry, sg = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(lg.attributes)) sg.setAttribute(k, a);
        sg.setIndex(lg.index); sg.setDrawRange(0, 0);
        this.shadowBody.geometry.dispose(); this.shadowBody.geometry = sg; this.shadowBody.visible = true;
        this.body.castShadow = false; this.shell.castShadow = false;
        this.bodyLod.castShadow = false; // sideline figures stand outside the ball-centered shadow box (their shadows blinked in and out); a contact blob grounds them
      }
      if (h.shellIndex) { const oldS = this.shell.geometry; this.shell.geometry = buildHumanShellGeometry(this.body.geometry, h); oldS.dispose(); this.shell.visible = true; }
      this.human = true;
      // The sole's heel / toe (relative to the foot bone, along +z) for groundFeet: from the shoe region's lowest points.
      {
        const bin = atob(h.position), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        const P = new Float32Array(u.buffer), rb = atob(h.region);
        let heel = 9, toe = -9;
        for (let k = 0; k < h.count; k++) if (rb.charCodeAt(k) === 8 && P[k * 3 + 1] < 0.02) { heel = Math.min(heel, P[k * 3 + 2]); toe = Math.max(toe, P[k * 3 + 2]); }
        const fz = h.skeleton.footZ ?? 0.06;
        if (toe > heel) this.sole = { heel: heel - fz, toe: toe - fz };
      }
      this.colorsKey = '';
      // Uniform edges from the body's own heights, and the printed numbers / name plate as their own patches.
      const sk = h.skeleton;
      if (sk.waistY) { BODY_UNIFORMS.regionY.value.set(sk.waistY, sk.sleeveY, sk.wristY, sk.sockY); BODY_UNIFORMS.shoeY.value = sk.shoeY; if (sk.collarY) BODY_UNIFORMS.collarY.value = sk.collarY; if (sk.shY && sk.upper) BODY_UNIFORMS.elbowY.value = sk.hipH + sk.shY - sk.upper; }
      if (h.decals?.count) {
        const printed = part(buildDecalGeometry(h), decalMaterial(this.envMap, useB ? 0 : 1.25), MAX, false); // the new body has no shell layer to ride on
        this.scene.add(printed);
        this.parts.printed = printed;
        BODY_UNIFORMS.decals.value = 1;
      }
      setClips((await import('../assets/clips.json')).default); // CMU motion capture (tools/mocap.mjs)
    } catch (e) { console.warn('[Gridiron 27] human body not loaded, using the procedural one', e); }
  }

  /** Snow settling on the players' cloth (0 none .. 1 heavy), body shader. */
  setSnow(k) { BODY_UNIFORMS.snow.value = k; }
  /** Sweat sheen on skin and jerseys, 0..1 (main.js: game progress, rain). */
  setSweat(k) { BODY_UNIFORMS.sweat.value = k; }
  /** AQ9: the chain crew's bibs glow a little after dark (under the bloom threshold). */
  setNight(k) { this.night = k; BODY_UNIFORMS.night.value = k; }
  /** Wet uniforms (plan J12): 0 dry .. 1 soaked; main.js sets it in rain. */
  setWet(k) { BODY_UNIFORMS.wet.value = k; }

  /** Body texel helpers: region color, number, flags (row i of the bone texture). */
  texel(i, col, x, y, z, w) { const o = (i * TEX_W + col) * 4, d = this.boneData; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = w; }
  region(i, r, color) { const c = this._col.set(color); this.texel(i, COL_COLORS + r, c.r, c.g, c.b, 1); }
  regionC(i, r, c) { this.texel(i, COL_COLORS + r, c.r, c.g, c.b, 1); }
  number(i, n, color, nameRow = -1, team = -1, captain = false) {
    const show = n !== null && n !== undefined && n >= 0;
    this.texel(i, COL_NUMBER, show ? n % 10 : 0, show ? Math.floor(n / 10) : 0, nameRow, show ? 1 : 0);
    const c = this._col.set(color || '#ffffff'); this.texel(i, COL_NUMCOL, c.r, c.g, c.b, team < 0 ? 0 : team + 1 + (captain ? 2 : 0)); // w: 0 official, 1 team 0, 2 team 1, +2 for a captain
  }

  /** Assign per-instance colors from team uniforms (once per play setup). */
  setColors(sim, teams) {
    const wear = this.wear || ['home', 'away'];
    const unis = teams.map((t, k) => uniformFor(t, wear[k]));
    const helm = teams.map((t) => logoFor(t, 'helmetLogo')); // the helmet's own logo when the team has one
    const logoSig = (l) => [l.shape, l.text, l.bg, l.fg, l.border, l._img ? (l._img.src || '').length + (l._img.src || '').slice(-24) : ''].join('/');
    const logoKey = helm.map(logoSig).join('|'); // a new logo repaints even when nothing else about the lineup changed
    const key = logoKey + sim.players.map((p) => `${p.team}:${p.number}:${p.captain ? 'C' : ''}:${p.skin}:${p.skinColor || ''}:${p.photo ? p.photo.length + p.photo.slice(-24) : ''}:${p.look?.sleeves || ''}`).join(',') + ':f' + this.faceRev + JSON.stringify(unis) + ':' + (this.extra?.length || 0) + (this.extra || []).map((b) => (b.photo ? b.photo.length + b.photo.slice(-16) : '')).join('') + ':' + Math.round((this.dirt || 0) * 10) + (this.mud ? 'm' : '');
    if (key === this.colorsKey) return;
    this.colorsKey = key;
    const P = this.parts;
    const c = this._col;
    // Logo atlas: home in the left half, away in the right.
    // Texture uploads hitch the frame: repaint / re-upload an atlas only when what's in it changed (logos per matchup,
    // a name row or a face cell per player), not on every play's new lineup.
    if (logoKey !== this._logoKey) {
      this._logoKey = logoKey;
      const lg = this.logoCanvas.getContext('2d');
      lg.clearRect(0, 0, 512, 256);
      helm.forEach((l, k) => drawLogo(lg, l, 128 + k * 256, 128, 118));
      this.logoTex.needsUpdate = true;
    }
    // Fonts per team (uniform: number_font / name_font / patch_font). Load the ones in use; until they are ready the
    // atlases are drawn in a fallback and repainted when the fonts arrive.
    const numFonts = unis.map((u) => fontOf(u.numberFont)?.id || NUMBER_FONT), nameFonts = unis.map((u) => fontOf(u.nameFont)?.id || NUMBER_FONT), patchFonts = unis.map((u) => fontOf(u.patchFont)?.id || DEFAULT_FONT);
    const usedFonts = [...numFonts, ...nameFonts, ...patchFonts];
    const fontsReady = usedFonts.every((id) => { const f = fontOf(id); return !document.fonts || document.fonts.check(`${f.weight} 40px "${f.family}"`); });
    if (!fontsReady && this._fontWait !== usedFonts.join()) {
      this._fontWait = usedFonts.join();
      ensureFonts(usedFonts).then(() => { this.colorsKey = ''; this._names = []; this._patchKey = null; this.numAtlas.forEach((t) => { t.userData.font = null; }); });
    }
    teams.forEach((t, k) => { const a = this.numAtlas[k]; if (a && a.userData.font !== numFonts[k]) paintNumberAtlas(a, numFonts[k]); });
    // Patch atlas: 5 cells (left chest, right chest, left sleeve, right sleeve, under the V-neck) per team.
    const patchSets = unis.map((u) => ({ ...resolvePatches(u.patches), captain: resolveCaptainPatch(u) }));
    const patchKey = JSON.stringify(patchSets) + patchFonts.join() + teams.map((t) => JSON.stringify(t.colors) + (t.logo._img ? 'i' : '')).join() + (LEAGUE.logo._img ? 'L' : '') + patchSets.map((ps) => Object.values(ps).map((p) => (p._img ? 'i' : '')).join('')).join() + (fontsReady ? 'r' : 'w');
    if (patchKey !== this._patchKey) {
      this._patchKey = patchKey;
      const pg = this.patchCanvas.getContext('2d');
      pg.clearRect(0, 0, 768, 256);
      teams.forEach((t, k) => [...PATCH_SLOTS.slice(0, 5), 'captain'].forEach((slot, si) => {
        const p = patchSets[k]?.[slot];
        if (!p) return;
        const logo = p.logo === 'league_logo' ? LEAGUE.logo : p.logo === 'team_logo' ? t.logo
          : p.image ? { _img: p._img }
          : { shape: p.shape === 'square' || p.shape === 'rounded' ? 'circle' : p.shape, bg: p.bg || t.colors.secondary, fg: p.fg || t.colors.primary, border: p.border || t.colors.accent, text: p.text || '', font: patchFonts[k], box: p.shape === 'square' ? 'square' : p.shape === 'rounded' ? 'rounded' : null };
        if (p.image && !p._img) return; // still loading
        drawLogo(pg, logo, si * 128 + 64, k * 128 + 64, 54);
      }));
      this.patchTex.needsUpdate = true;
    }
    const ng = this.nameCanvas.getContext('2d');
    this._names ||= [];
    let namesDirty = false;
    ng.textAlign = 'center'; ng.textBaseline = 'middle'; ng.fillStyle = '#fff';
    const paintName = (i, name, font) => {
      if (i >= MAX || !name) return false;
      if (this._names[i] === name + '|' + font) return true;
      this._names[i] = name + '|' + font; namesDirty = true;
      ng.font = cssFont(font, 29);
      ng.clearRect(0, i * 32, 512, 32);
      const last = name.replace(/^\S+\.\s*/, '').toUpperCase();
      // The name patch is ~4.5:1 but a row is 16:1, so stretch the text across (less for long names, to fit).
      const sx = Math.min(16 / 3.6, 492 / Math.max(1, ng.measureText(last).width));
      ng.save(); ng.translate(256, i * 32 + 17); ng.scale(sx, 1); ng.fillText(last, 0, 0); ng.restore();
      return true;
    };
    const named = sim.players.map((p, i) => paintName(i, p.name, nameFonts[p.team]));
    if (namesDirty) this.nameTex.needsUpdate = true;
    this._facesDirty = false;
    const pick = (team, which) => (which === 'white' ? '#f4f4f4' : which === 'secondary' ? team.colors.secondary : which === 'accent' ? team.colors.accent : team.colors.primary);
    // Flags: officials' stripes, lineman build (MakeHuman bulk delta), shoulder pads, face photo.
    const flags = (i, stripes, bulk = 0, pads = 1, photo = 0) => { this.texel(i, COL_FLAGS, stripes ? 1 : 0, bulk, pads, photo); this.texel(i, COL_GEAR, 0, 0, 0, 0); this.texel(i, COL_LOOK, 0, 0, 0, 0); this.texel(i, COL_STYLE, 0, 0, 0, 0); this.texel(i, COL_STYLE2, 0, 0, 0, 0); this.texel(i, COL_STYLE3, 0, 0, 0, 0); this.texel(i, COL_STYLE4, 0, 0, 0, 0); this.texel(i, COL_STYLE5, 0, 0, 0, 0); this.texel(i, COL_STYLE6, 0, 0, 0, 0); this.texel(i, COL_GLOVE, 0, 0, 0, 0); };
    sim.players.forEach((p, i) => {
      const team = teams[p.team];
      const u = team.uniform;
      // Home / away (white, like on TV) / alternate sets from data/uniforms.js (editable per team).
      const uni = unis[p.team];
      const jersey = uni.jersey;
      const helmet = uni.helmet || pick(team, u.helmet);
      const pants = uni.pants;
      // A face photo: on the 3D face, and (once) the source of his skin tone (kept on the roster player too).
      const img = p.photo ? faceImage({ face: p.photo }, () => { this.faceRev++; }, { fit: true }) : null;
      if (img && !p.skinColor) {
        const tone = skinToneFromImage(img);
        const rp = tone && teams[p.team]?.roster?.find((q) => q.id === p.rid);
        if (tone) { p.skinColor = tone; if (rp && !rp.skinManual && !rp.skinColor) { rp.skinColor = tone; rp.skin = nearestSkin(tone); } }
      }
      this.faceAttr.setX(i, img ? 1 : 0);
      const fk = img ? p.photo + (img.warped ? '#w' : '') : null; // repaint when the warped face replaces the crop
      if (img && this._faceCell?.[i] !== fk) { this.paintFace(i, img); (this._faceCell ||= [])[i] = fk; this._facesDirty = true; }
      const skin = p.skinColor || SKIN[p.skin % SKIN.length];
      // Mud / grass stains build up over the game (this.dirt 0..1, set from the weather and the clock).
      const dirt = (this.dirt || 0) * (p.id % 3 === 0 ? 0.22 : 0.14);
      const mud = (col, k = 1) => c.set(col).lerp(MUD, dirt * k);
      this.regionC(i, REGION.jersey, mud(jersey));
      this.regionC(i, REGION.sleeve, mud(uni.sleeves || uni.shoulders || jersey));
      this.regionC(i, REGION.pants, mud(pants, 1.4));
      const stripe = uni.stripe === 'none' ? pants : (uni.stripe || (isDark(pants) ? team.colors.secondary : team.colors.primary));
      this.regionC(i, REGION.stripe, mud(stripe, 1.2));
      this.region(i, REGION.socks, uni.socks || (!isDark(pants) ? team.colors.primary : '#f2f2f2'));
      this.region(i, REGION.skin, skin);
      // Arm sleeves (roster editor): white / black / team color, else bare forearms.
      // Most players wear a long undershirt sleeve under the short jersey sleeve (white, black or the team color), some stay bare.
      const sh = (p.id * 2654435761 >>> 0) % 10;
      const sl = p.look?.sleeves || (sh < 3 ? null : sh < 6 ? 'white' : sh < 8 ? 'black' : 'team');
      this.region(i, REGION.forearm, sl === 'white' ? '#f2f2f2' : sl === 'black' ? '#141414' : sl === 'team' ? team.colors.primary : skin);
      // Bare hands match the skin; gloves only when the uniform sets a glove color (Team editor → uniform details).
      // Gloves: the uniform's, else what most players wear: skill players and backers white (dark on a white uniform),
      // linemen the dark team color, quarterbacks and kickers bare-handed.
      const bare = ['QB', 'K', 'P'].includes(p.pos), line = ['T', 'G', 'C', 'DT', 'DE'].includes(p.pos);
      const lightJersey = !isDark(jersey);
      this.region(i, REGION.gloves, uni.gloves || (bare ? skin : line ? (isDark(team.colors.primary) ? team.colors.primary : '#1c1c1c') : lightJersey ? (isDark(team.colors.primary) ? team.colors.primary : '#1c1c1c') : '#f2f2f2'));
      this.number(i, p.number, uni.number, named[i] ? i : -1, p.team, !!p.captain);
      flags(i, false, Math.min(1, p.bulk), 1.3, img ? 1 : 0); // build: 0 slim receiver .. 1 ~320 lb lineman (buildhuman.mjs `mass`)
      // Glove details: skill players' gloves get a palm patch (the team's other color, else gray) ~80% of the time; about half the
      // linemen tape their fingers. Bare hands get neither.
      {
        const gc = this._col2 || (this._col2 = new THREE.Color());
        const gh = (p.id * 2654435789 >>> 0) % 100;
        const gloveCol = new THREE.Color().fromArray(this.boneData, (i * TEX_W + COL_COLORS + REGION.gloves) * 4);
        const palm = !bare && !line && gh < 80, tape = line && gh < 50;
        if (palm || tape) {
          const cands = [team.colors.secondary, team.colors.primary, '#8f9196'];
          gc.set(cands.find((cc) => { const t = new THREE.Color(cc); return Math.abs(t.r + t.g + t.b - gloveCol.r - gloveCol.g - gloveCol.b) > 0.6; }) || '#8f9196');
          this.texel(i, COL_GLOVE, gc.r, gc.g, gc.b, (palm ? 1 : 0) + (tape ? 2 : 0));
        }
      }
      // Eye black: about a third of the players (more at the skill spots), never kickers; p.look.eyeBlack (true / false) overrides.
      const ebh = (p.id * 3266489917 >>> 0) % 100;
      const eyeBlack = p.look?.eyeBlack ?? (ebh < (['WR', 'HB', 'CB', 'FS', 'SS', 'TE'].includes(p.pos) ? 45 : ['K', 'P'].includes(p.pos) ? 0 : 25));
      // Stains (body shader, COL_LOOK.y / .z): linemen and backs get dirtiest, kickers and QBs least; mud in rain / snow.
      const role = ['T', 'G', 'C', 'DT', 'DE', 'HB', 'FB', 'LB', 'MLB', 'OLB', 'TE'].includes(p.pos) ? 1 : ['K', 'P', 'QB'].includes(p.pos) ? 0.25 : 0.7;
      const stain = Math.min(1, (this.dirt || 0) * role * (0.7 + ((p.id * 2246822519 >>> 0) % 100) / 166));
      (this._stain ||= [])[i] = stain;
      // Variants (plan J10): a smear (most), two thin stripes under each eye, or (not listed) none; p.look.eyeBlack 'stripes' forces the stripes.
      const eyeVar = !eyeBlack ? 0 : p.look?.eyeBlack === 'stripes' || (p.look?.eyeBlack !== true && ebh % 10 < 4 && (p.id * 2246822519 >>> 0) % 7 < 3) ? 2 : 1;
      this.texel(i, COL_LOOK, eyeVar, stain, this.mud ? 1 : 0, 0); // update() adds what his falls did (downs)
      // Printed arm-sleeve pattern (plan J7): ~40% of the players in a colored sleeve (not bare, not a plain skin-tone one): rings or a
      // length stripe in a team color that contrasts with the sleeve.
      if (sl) {
        const ph = (p.id * 1597334677 >>> 0) % 100;
        const want = p.look?.sleevePattern ? p.look.sleevePattern !== 'none' : ph < 40;
        if (want) {
          const sc = new THREE.Color(sl === 'white' ? '#f2f2f2' : sl === 'black' ? '#141414' : team.colors.primary);
          const cands = [team.colors.secondary, team.colors.primary, team.colors.accent, '#c8c8c8'].filter(Boolean);
          const pc = new THREE.Color(cands.find((cc) => { const t = new THREE.Color(cc); return Math.abs(t.r + t.g + t.b - sc.r - sc.g - sc.b) > 0.7; }) || (sl === 'black' ? '#ffffff' : '#141414'));
          this.texel(i, COL_STYLE, pc.r, pc.g, pc.b, p.look?.sleevePattern === 'stripe' ? 2 : p.look?.sleevePattern === 'rings' ? 1 : ph < 22 ? 1 : 2);
        }
      }
      // Elbow pads (2016-look plan step 2): linemen mostly wear them, skill players and backers sometimes, QBs / kickers never.
      // Usually the arm sleeve's color, else black / white / the team color. p.look.elbow ('none' | color word) overrides.
      {
        const eh = (p.id * 2246822519 >>> 0) % 100;
        const chance = line ? 70 : bare ? 0 : ['WR', 'CB', 'FS', 'SS'].includes(p.pos) ? 25 : 40;
        const want = p.look?.elbow ? p.look.elbow !== "none" : eh < chance;
        if (want) {
          const pick = p.look?.elbow && p.look.elbow !== 'none' ? p.look.elbow : sl && eh % 3 ? sl : ['black', 'white', 'team'][eh % 3];
          const ec = this._col.set(pick === 'white' ? '#ececec' : pick === 'team' ? team.colors.primary : pick === 'black' ? '#161616' : pick);
          this.texel(i, COL_GEAR, ec.r, ec.g, ec.b, 1);
        }
      }
      this.region(i, REGION.shoe, uni.cleats || (i % 3 ? '#151515' : '#f0f0f0'));
      // Cleat variety (plan J4): ~55% get a second accent color (a team color that isn't the shoe's), some linemen tape their ankles;
      // hand-warmer pouch (plan J6, shown only in snow games by the shader) for QBs and centers.
      {
        const ch = (p.id * 2654435761 >>> 0) % 100, shoeC = new THREE.Color().fromArray(this.boneData, (i * TEX_W + COL_COLORS + REGION.shoe) * 4);
        const ac = this._col2 || (this._col2 = new THREE.Color());
        const cands = [team.colors.secondary, team.colors.accent, team.colors.primary, '#f0f0f0'].filter(Boolean);
        let any = false;
        if (ch < 55) { ac.set(cands[ch % cands.length]); any = Math.abs(ac.r + ac.g + ac.b - shoeC.r - shoeC.g - shoeC.b) > 0.45; }
        const tape = line && ch >= 55 && ch < 85;
        this.texel(i, COL_STYLE3, any ? ac.r : 0, any ? ac.g : 0, any ? ac.b : 0, (tape ? 1 : 0) + (p.pos === 'QB' || p.pos === 'C' ? 2 : 0));
      }
      // Extras (plan U4 / U6 / U8 / U9 / U10; body.js COL_STYLE4): sagging socks, neck roll, knee braces, rib protector, wrist tape pattern.
      {
        const xh = (n) => ((p.id * n) >>> 0) % 100, lk = p.look || {};
        const backer = ['LB', 'OLB', 'MLB'].includes(p.pos), skillPos = ['WR', 'HB', 'TE', 'CB', 'FS', 'SS'].includes(p.pos);
        const sag = lk.socks ? lk.socks === 'sag' : xh(2891336453) < (skillPos ? 30 : 10);
        const roll = lk.neckRoll ?? ((line || backer) && xh(1911520717) < (line ? 20 : 30));
        const brace = lk.kneeBrace ?? (line && xh(2654435769) < 25);
        const rib = lk.ribs ?? (p.pos === 'QB' ? xh(1540483477) < 50 : ['HB', 'FB'].includes(p.pos) && xh(1540483477) < 30);
        const tp = lk.tape ?? (xh(3039177861) < 55 ? 0 : 1 + xh(668265263) % 3);
        // Bicep band (plan AH6): ~12% of the players wear a team-colored band on the upper arm; p.look.bicep ('none' | color) overrides.
        const bw = lk.bicep ? lk.bicep !== 'none' : xh(3323198485) < 12;
        if (bw) {
          const bc = this._col.set(lk.bicep && lk.bicep !== 'none' ? lk.bicep : [team.colors.secondary, team.colors.accent, '#f2f2f2'][xh(374761393) % 3] || '#f2f2f2');
          this.texel(i, COL_STYLE5, Math.max(bc.r, 0.01), Math.max(bc.g, 0.01), Math.max(bc.b, 0.01), 0);
        }
        this.texel(i, COL_STYLE4, (sag ? 1 : 0) + (roll ? 2 : 0) + (brace ? 4 : 0) + (rib ? 8 : 0) + (!sag && (lk.cuff ?? xh(3266489917) < 15) ? 16 : 0), xh(2246822519) < 50 ? -1 : 1, tp, 0);
      }
      P.face.setColorAt(i, c.set(skin));
      P.helmet.setColorAt(i, c.set(helmet));
      const hstripe = uni.stripe === 'none' ? helmet : uni.stripe || (u.helmetStripe ? team.colors.secondary : helmet);
      // Facemask: the uniform's, else the team's secondary color when it stands out from the shell (most teams), else gray.
      const sec = team.colors.secondary, hc = new THREE.Color(helmet), scc = new THREE.Color(sec);
      const contrast = Math.abs((hc.r + hc.g + hc.b) - (scc.r + scc.g + scc.b)) > 0.45 || Math.hypot(hc.r - scc.r, hc.g - scc.g, hc.b - scc.b) > 0.5;
      const facemask = uni.facemask || (contrast ? sec : isDark(helmet) ? '#cfcfcf' : '#333333');
      P.chin.setColorAt(i, c.set('#f2f2f2'));
      P.stripe.setColorAt(i, c.set(hstripe));
      P.mask.setColorAt(i, c.set(facemask));
      const vl = p.look?.visor;
      P.visor.setColorAt(i, c.set(VISOR_COLORS[vl] || (p.number % 3 === 0 ? VISOR_COLORS.dark : p.number % 3 === 1 ? VISOR_COLORS.clear : VISOR_COLORS.gold)));
      P.towel.setColorAt(i, c.set('#f4f4f4')); P.capC.setColorAt(i, c.set('#f4f4f4')); P.capB.setColorAt(i, c.set('#f4f4f4'));
      for (let k = 0; k < 2; k++) {
        this.decalAttr.setXY(i * 2 + k, p.team, k);
        (k ? P.shoe : P.shoeL).setColorAt(i, c.set(uni.cleats || (i % 3 ? '#151515' : '#f0f0f0')));
      }
    });
    for (let i = sim.players.length; i < MAX; i++) this.faceAttr.setX(i, 0); // sideline faces are painted unless a coach has a photo (below)
    // Officials after the players: striped shirt, black pants, black cap (the referee wears white).
    for (let r = 0; r < 7; r++) {
      const i = sim.players.length + r;
      if (i >= MAX) break;
      const cap = r === 0 ? '#e4e3dc' : '#141414', skin = SKIN[(r * 2 + 1) % SKIN.length];
      this.region(i, REGION.jersey, '#f2f2f2'); this.region(i, REGION.sleeve, '#f2f2f2');
      for (const g of [REGION.pants, REGION.stripe, REGION.socks]) this.region(i, g, '#1a1a1a');
      this.region(i, REGION.skin, skin); this.region(i, REGION.forearm, skin); this.region(i, REGION.gloves, skin);
      this.number(i, (r * 13 + 7) % 100, '#111111');
      flags(i, true, 0.15, 0);
      this.region(i, REGION.shoe, '#0e0e0e');
      P.face.setColorAt(i, c.set(skin)); P.neck.setColorAt(i, c.set(skin).multiplyScalar(0.88)); P.helmet.setColorAt(i, c.set(skin)); P.towel.setColorAt(i, c.set(cap)); P.capC.setColorAt(i, c.set(cap)); P.capB.setColorAt(i, c.set(r === 0 ? '#141414' : cap)); P.stripe.setColorAt(i, c.set(cap)); P.mask.setColorAt(i, c.set(cap)); P.chin.setColorAt(i, c.set(cap));
      for (let k = 0; k < 2; k++) (k ? P.shoe : P.shoeL).setColorAt(i, c.set('#0e0e0e'));
    }
    // Sideline players and coaches (Presentation.bench) after the officials.
    const base = sim.players.length + 7;
    (this.extra || []).forEach((b, k) => {
      const i = base + k, team = teams[b.team];
      if (!team || i >= MAX) return;
      if (b.crew) {
        // Chain crew: orange bib over a dark shirt, dark pants, black cap, no number.
        const skin = SKIN[b.skin % SKIN.length];
        this.regionC(i, REGION.jersey, this._col.set('#f07a1e').multiplyScalar(1 + 0.6 * (this.night || 0))); this.region(i, REGION.sleeve, '#26282c');
        for (const g of [REGION.pants, REGION.stripe, REGION.socks]) this.region(i, g, '#26282c');
        this.region(i, REGION.skin, skin); this.region(i, REGION.forearm, skin); this.region(i, REGION.gloves, skin);
        this.number(i, -1, '#111111');
        flags(i, false, 0.3, 0);
        this.region(i, REGION.shoe, '#151515');
        P.face.setColorAt(i, c.set(skin)); P.neck.setColorAt(i, c.set(skin).multiplyScalar(0.88)); P.helmet.setColorAt(i, c.set(skin)); P.stripe.setColorAt(i, c.set('#141414'));
        P.towel.setColorAt(i, c.set('#141414')); P.capC.setColorAt(i, c.set('#141414')); P.capB.setColorAt(i, c.set('#141414'));
        P.visor.setColorAt(i, c.set('#1a1f2a')); P.mask.setColorAt(i, c.set('#141414')); P.chin.setColorAt(i, c.set('#141414'));
        for (let s2 = 0; s2 < 2; s2++) { this.decalAttr.setXY(i * 2 + s2, 0, s2); (s2 ? P.shoe : P.shoeL).setColorAt(i, c.set('#151515')); }
        return;
      }
      const u = team.uniform;
      const jersey = b.team === 1 ? '#f4f4f4' : pick(team, u.jersey), helmet = pick(team, u.helmet), pants = pick(team, u.pants);
      const skin = SKIN[b.skin % SKIN.length];
      const tr = !!b.trainer || !!b.staff; // athletic trainers: white polo, khaki pants, white cap (E10); staff: a team polo, dark slacks
      const st = b.staff ? (b.skin % 3 === 0 ? team.colors.secondary : team.colors.primary) : null;
      const top = st || (tr ? '#f6f6f2' : b.coach ? team.colors.primary : jersey), bottom = b.staff ? '#2a2c31' : b.coach || tr ? '#b9a77c' : pants;
      const numColor = isDark(top) ? (isDark(team.colors.secondary) ? '#ffffff' : team.colors.secondary) : (isDark(team.colors.primary) ? team.colors.primary : '#111111');
      this.region(i, REGION.jersey, top); this.region(i, REGION.sleeve, top); this.region(i, REGION.pants, bottom); this.region(i, REGION.stripe, bottom);
      this.region(i, REGION.socks, b.staff ? '#2a2c31' : b.coach || tr ? '#b9a77c' : u.pants === 'white' ? team.colors.primary : '#f2f2f2');
      this.region(i, REGION.skin, skin); this.region(i, REGION.forearm, skin); this.region(i, REGION.gloves, skin);
      this.number(i, b.coach || tr ? -1 : b.number, numColor);
      // A coach's photo (coaches.csv `face`): on his 3D face like a player's (atlas cells stop at 64; coaches sit right after the officials).
      const img = b.photo && i < 64 ? faceImage({ face: b.photo }, () => { this.faceRev++; }, { fit: true }) : null;
      if (img) { this.faceAttr.setX(i, 1); const fk = b.photo + (img.warped ? '#w' : ''); if (this._faceCell?.[i] !== fk) { this.paintFace(i, img); (this._faceCell ||= [])[i] = fk; this._facesDirty = true; } }
      flags(i, false, b.coach || tr ? 0.35 : 0.3, b.coach || tr ? 0 : 1.3, img ? 1 : 0);
      this.region(i, REGION.shoe, '#151515');
      P.face.setColorAt(i, c.set(skin)); P.neck.setColorAt(i, c.set(skin).multiplyScalar(0.88));
      P.helmet.setColorAt(i, c.set(b.coach || tr ? skin : helmet)); P.stripe.setColorAt(i, c.set(tr ? '#f6f6f2' : b.coach ? team.colors.primary : u.helmetStripe ? team.colors.secondary : helmet));
      P.towel.setColorAt(i, c.set(b.coach ? '#d8d5ca' : '#f4f4f4')); P.sheet.setColorAt(i, c.set('#ffffff')); P.headset.setColorAt(i, c.set('#1d1e22')); const cap = st ? team.colors.primary : tr ? '#e4e3dc' : b.coach ? team.colors.primary : '#e4e3dc'; P.capC.setColorAt(i, c.set(cap)); P.capB.setColorAt(i, c.set(cap)); P.visor.setColorAt(i, c.set('#1a1f2a')); // off-white caps: pure white bloomed
      P.mask.setColorAt(i, c.set(isDark(helmet) ? '#cfcfcf' : '#333333')); P.chin.setColorAt(i, c.set('#f2f2f2'));
      for (let s2 = 0; s2 < 2; s2++) { this.decalAttr.setXY(i * 2 + s2, b.team, s2); (s2 ? P.shoe : P.shoeL).setColorAt(i, c.set('#151515')); }
    });
    this.faceAttr.needsUpdate = true;
    if (this._facesDirty) this.faceTex.needsUpdate = true;
    this.decalAttr.needsUpdate = true;
    this.boneTex.needsUpdate = true;
    for (const m of Object.values(P)) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /**
   * Each full-body figure's two nearest neighbours (within 2.4 yd) as occluder spheres for the body shader's contact
   * darkening: their chest and hips in world space, read back from the posed bone matrices (bone = world frame applied to
   * the bind pose, so a bind-space point (0, y, 0) maps to column 1 * y + column 3).
   */
  /**
   * A pose that came out NaN / infinite for a frame (a 0/0 somewhere in the posing) used to make that player vanish for
   * a frame; with the contact shading it also poisoned his neighbours' pixels, and bloom spread those into a black frame
   * (the user's flashes, Dec 2026). Such a player keeps his last good bones instead. `nanFixes` counts them.
   */
  guardBones(n, sim, refs) {
    const d = this.boneData, W = TEX_W * 4, B = COL_PARAMS * 4;
    const good = this._goodBones && this._goodBones.length === d.length ? this._goodBones : (this._goodBones = new Float32Array(d.length));
    const ok = this._goodOk || (this._goodOk = new Uint8Array(MAX));
    for (let i = 0; i < n; i++) {
      const o = i * W;
      let fine = true;
      for (let k = 0; k < B; k++) if (!Number.isFinite(d[o + k])) { fine = false; break; }
      if (fine) { good.set(d.subarray(o, o + B), o); ok[i] = 1; continue; }
      this.nanFixes = (this.nanFixes || 0) + 1;
      if (ok[i]) d.set(good.subarray(o, o + B), o);
      else for (let k = 0; k < B; k++) d[o + k] = 0; // no good pose yet: collapse him to a point (invisible) for this frame
      if (import.meta.env?.DEV && (this._nanSeen ||= new Set()).size < 20) {
        const p = i < sim.players.length ? sim.players[i] : refs?.[i - sim.players.length];
        const key = `${p?.anim}`;
        if (!this._nanSeen.has(key)) { this._nanSeen.add(key); console.warn('[Gridiron 27] NaN pose fixed:', p?.anim, p?.pos, p?.state); }
      }
    }
  }

  /**
   * Dirt progression (Dec 2026, plan F11): every time a player goes to the ground (falling / tackled / diving / down) his count
   * goes up (`downs`, by player id, cleared when a game starts; main.js sets `countDowns` off for replays, practice and menus).
   * His stain amount (COL_LOOK.y) grows by a little per fall on top of the game-clock dirt and COL_LOOK.w (0..1, saturating at
   * ~7 falls) makes the smears bigger and spreads them to the elbows, back, shoulders and hips (body shader).
   */
  /** Halftime: everyone tucks his jersey back in (plan J9; the fall counts themselves keep growing the stains). */
  tuckAll() { this.tuckAt = new Map(this.downs); }

  updateStains(sim) {
    const downs = this.downs, slides = this.slides || (this.slides = new Map()), was = this._wasDown || (this._wasDown = new Map());
    const n = Math.min(MAX, sim.players.length), d = this.boneData;
    for (let i = 0; i < n; i++) {
      const p = sim.players[i];
      const on = p.anim === 'falling' || p.anim === 'down' || p.anim === 'tackle_dive' || p.anim === 'tackle' || p.state === 'tackled';
      if (on && !was.get(p.id) && this.countDowns) downs.set(p.id, (downs.get(p.id) || 0) + 1);
      was.set(p.id, on);
      // Slides and dives (plan J14): a grass streak down one side of the thigh / hip, growing with each one this game.
      if (p.anim === 'slide' || p.anim === 'tackle_dive' || p.anim === 'dive' || p.diving || p.slideSpot) {
        if (!(this._slid ||= new Map()).get(p.id) && this.countDowns) slides.set(p.id, (slides.get(p.id) || 0) + 1);
        this._slid.set(p.id, true);
      } else if (this._slid) this._slid.set(p.id, false);
      const sc = slides.get(p.id) || 0, so = (i * TEX_W + COL_STYLE2) * 4;
      if (sc || d[so] > 0) { d[so] = Math.min(1, sc * 0.45); d[so + 1] = (p.id * 2654435761 >>> 0) % 2 ? 1 : -1; }
      const c = downs.get(p.id) || 0, o = (i * TEX_W + COL_LOOK) * 4;
      // Untucked hem (plan J9): the jersey tail works loose after ~3-8 falls; snow stuck on his back (plan J13): after he lies in the snow.
      // Both reset with the game's counts (a new game / halftime clears `downs`).
      d[so + 2] = Math.min(1, Math.max(0, (c - (this.tuckAt?.get(p.id) || 0) - 2) / 5));
      d[so + 3] = BODY_UNIFORMS.snow.value > 0 ? Math.min(0.85, c / 5) : 0;
      // Torn sleeve edge (plan AH8): rare (~1 in 4), after 9+ falls this game, tearing a bit more with each.
      d[(i * TEX_W + COL_STYLE5) * 4 + 3] = (p.id * 2246822519 >>> 0) % 4 === 0 ? Math.min(1, Math.max(0, (c - 8) / 4)) : 0;
      if (!c && !this._stainDirty?.[i]) continue;
      (this._stainDirty ||= [])[i] = c > 0;
      const base = this._stain?.[i] ?? 0;
      // Halftime rub-off (plan AR6): the dirt he wore at the half (what `tuckAt` counted) is half gone.
      const t = this.tuckAt?.get(p.id) || 0, k = this.mud ? 1.25 : 1;
      d[o + 1] = Math.min(1, base + c * 0.07 * k - (t ? 0.5 * (base * 0.5 + t * 0.07 * k) : 0));
      d[o + 3] = Math.min(1, (c - t * 0.5) / 7);
    }
  }

  occluders(n) {
    const d = this.boneData, W = TEX_W * 4, pts = this._occ || (this._occ = new Float32Array(MAX * 6));
    const at = (i, b, y, o) => { const c = i * W + b * 16; pts[o] = d[c + 4] * y + d[c + 12]; pts[o + 1] = d[c + 5] * y + d[c + 13]; pts[o + 2] = d[c + 6] * y + d[c + 14]; };
    for (let i = 0; i < n; i++) { at(i, BONE.hips, BIND.hipH, i * 6); at(i, BONE.chest, BIND.hipH + 0.42, i * 6 + 3); }
    for (let i = 0; i < n; i++) {
      let a = -1, b = -1, da = 5.76, db = 5.76; // 2.4 yd, squared
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const dx = pts[j * 6] - pts[i * 6], dz = pts[j * 6 + 2] - pts[i * 6 + 2], q = dx * dx + dz * dz;
        if (q < da) { b = a; db = da; a = j; da = q; } else if (q < db) { b = j; db = q; }
      }
      const put = (k, j, off, r) => (j < 0 || !Number.isFinite(pts[j * 6 + off] + pts[j * 6 + off + 1] + pts[j * 6 + off + 2]) ? this.texel(i, COL_OCC + k, 0, 0, 0, 0) : this.texel(i, COL_OCC + k, pts[j * 6 + off], pts[j * 6 + off + 1], pts[j * 6 + off + 2], r));
      put(0, a, 3, 0.3); put(1, a, 0, 0.27); put(2, b, 3, 0.3); put(3, b, 0, 0.27);
    }
  }

  /** Update all instance matrices. alpha interpolates between the previous and current sim tick. */
  update(sim, alpha, time, controlledId, refs = null) {
    const P = this.parts;
    this.frameNo = (this.frameNo || 0) + 1;
    CADENCE.atLine = this.atLine ?? null; CADENCE.snapIn = this.snapIn ?? null;
    const n = Math.min(MAX, sim.players.length + (refs ? refs.length : 0));
    for (const m of Object.values(P)) m.count = this.pairs.has(m) ? n * 2 : n;
    // The first 22 + 7 rows (players, officials) and the coaches right after them (close-up cuts) use the full body; the rest of the
    // sideline uses the light copy.
    let nc = 0; while (refs?.[7 + nc]?.coach) nc++;
    const nMain = this.lodReady ? Math.min(n, sim.players.length + (refs ? Math.min(7, refs.length) + nc : 0)) : n;
    P.body.count = nMain; P.bodyLod.count = n - nMain; this.rowOff.value = nMain;
    if (P.printed) P.printed.count = nMain;
    P.shell.count = nMain;
    P.shadowBody.count = nMain;
    // A new play: poses start fresh (no crossfade from the last play's players).
    this._refAt ||= [];
    if (sim !== this.poseSim) { this.poseSim = sim; this._refAt.length = 0; this.lastAnim.length = 0; this.fadeT.length = 0; this.fallAnim.length = 0; }
    const dt = Math.min(0.1, Math.max(0, time - (this.lastTime ?? time)));
    this.lastTime = time;
    for (let i = 0; i < sim.players.length; i++) this.drawPlayer(sim, this.display?.[i] || sim.players[i], i, alpha, time, dt);
    this.updateStains(sim);
    if (refs) for (let r = 0; r < refs.length && sim.players.length + r < MAX; r++) {
      const q = refs[r], la = (this._refAt[r] ||= { x: NaN, z: NaN, f: -9 });
      // Frame time: a sideline figure standing still (bench, staff) is re-posed every 3rd frame; its last bones stay in the texture.
      if (r >= 7 && this.frameNo - la.f < 3 && Math.abs(q.x - la.x) + Math.abs(q.z - la.z) < 0.03) continue;
      la.x = q.x; la.z = q.z; la.f = this.frameNo;
      this.drawPlayer(sim, q, sim.players.length + r, alpha, time, dt, r < 7 || !!q.coach || !!q.crew || !!q.trainer || !!q.staff);
    }
    // Catch / interception pulse under the player with the ball.
    if (this.pulseT > 0) {
      this.pulseT -= dt;
      const cp = sim.players[this.pulseId];
      const k = 1 - Math.max(0, this.pulseT) / 1.1;
      if (cp) { this.pulse.position.x = cp.px + (cp.x - cp.px) * alpha; this.pulse.position.z = cp.pz + (cp.z - cp.pz) * alpha; }
      this.pulse.scale.setScalar(0.8 + k * 1.8);
      this.pulse.material.opacity = Math.max(0, 0.95 * (1 - k));
    } else this.pulse.material.opacity = 0;
    this.guardBones(n, sim, refs);
    this.occluders(nMain);
    for (const m of Object.values(P)) m.instanceMatrix.needsUpdate = true;
    this.contact.count = n; this.contact.instanceMatrix.needsUpdate = true;
    this.boneTex.needsUpdate = true;
    const b = sim.ball;
    const kickMark = b && b.state === 'kick' && !b.bounces && b.target && b.kind !== 'fg' && sim.humanTeam !== null && sim.humanTeam === sim.defIdx;
    const passMark = b && b.state === 'air' && b.target && b.kind !== 'throwaway' && sim.humanTeam != null && !sim.replay; // the reference: where the pass comes down, for both sides
    const mark = kickMark || passMark;
    this.landMark.material.opacity = mark ? (passMark ? 0.6 : 0.85) : 0;
    if (mark) {
      this.landMark.position.x = b.target.x; this.landMark.position.z = b.target.z;
      this.landMark.scale.setScalar((passMark ? 0.45 : 1) * (1 + 0.12 * Math.sin(time * 8)));
    }
    const ids = Array.isArray(controlledId) ? controlledId : [controlledId];
    [this.ring, this.ring2].forEach((ring, i) => {
      const cp = (ids[i] >= 0 && this.display?.[ids[i]]) || sim.players[ids[i]];
      ring.visible = !!cp;
      if (!cp) return;
      const at = this.drawnAt?.[ids[i]];
      // The body can be drawn off its sim spot (a tackler wrapped onto the pile, a gang tackler): the ring sits under the body.
      if (at && at.frame === this.frameNo) { ring.position.x = at.x; ring.position.z = at.z; }
      else { ring.position.x = cp.px + (cp.x - cp.px) * alpha; ring.position.z = cp.pz + (cp.z - cp.pz) * alpha; }
      ring.material.opacity = sim.players[ids[i]]?.engagement ? 0.45 : 1; // II5: dimmer while he's tied up in a block
      if (i === 0) {
        const spr = sim._spr?.id === ids[0] ? sim._spr : null; // DH7: a long sprint drains the bar (CH9 sprint stamina)
        const wind = spr ? (spr.tired ? 0.15 : 1 - Math.min(1, spr.run / 4) * 0.85) : 1;
        const e = Math.min(sim.players[ids[0]]?.energy ?? 1, wind), bar = this.energyBar;
        bar.visible = e < 0.85;
        if (bar.visible) {
          bar.position.set(ring.position.x + 1.1, 0.04, ring.position.z + 0.6); bar.scale.y = Math.max(0.05, e);
          bar.material.color.setHSL(Math.max(0, e - 0.2) * 0.4, 1, 0.5);
        }
      }
    });
    if (!ids.length || !(ids[0] >= 0)) this.energyBar.visible = false;
  }

  /** Flash a team-colored ring under player `id` (catch = offense color, interception = defense color). */
  flash(id, color) { this.pulseId = id; this.pulseT = 1.1; this.pulse.material.color.set(color); }
  /** A short render-only gesture on a live player (arms only, faded in / out), so a play's outcome reads without text:
   *  'nope' = a defender who broke up a pass waves it off (arms crossing, like the incomplete signal); 'hands' = a receiver
   *  who dropped it throws his hands up. Cleared on a new play (`sim` changes). */
  gesture(id, kind, sim, delay = 0.3, dur = 1.4, ang = 0, tgt = -1) { (this.gestures ||= new Map()).set(id, { kind, sim, t: 0, delay, dur, ang, tgt }); }

  drawPlayer(sim, p, i, alpha, time, dt = 1 / 60, official = false) {
    const P = this.parts;
    // Gang tackles (render only): a defender who arrives while the runner is going down joins the tackle: drawn as a
    // second tackler (wraps, falls with the pile and lands on it) through a proxy, so the sim never sees it.
    // (Only the sim's own players: once the between-play proxies take over they walk off to the huddle; Dec 2026 fix, they
    // used to stay drawn on the pile.)
    if (!official && sim?.players && sim.ball && sim.ball.carrier >= 0 && p === sim.players[i]) {
      const c = sim.players[sim.ball.carrier], g = (this.gang[i] ||= { t: 0, on: false });
      const going = c && c !== p && c.team !== p.team && (c.state === 'tackled' || c.state === 'down' || c.anim === 'falling');
      const free = p.state === 'active' && !p.engagement && p.anim !== 'tackle' && p.anim !== 'tackle_dive' && !p.kneeling;
      const d = going ? Math.hypot(p.x - c.x, p.z - c.z) : 9;
      if (going && free && (g.on || (d < 1.7 && c.state !== 'down'))) {
        g.on = true; g.t += dt;
        const pp = Object.create(p); pp.anim = 'tackle'; pp.animT = g.t; pp.gang = true;
        p = pp;
      } else { g.on = false; g.t = 0; }
    } else if (this.gang[i]) { this.gang[i].on = false; this.gang[i].t = 0; }
    // Render-only pose overrides through a proxy (like the gang tackle above).
    if (!official && sim?.players && p === sim.players[i]) {
      // Hurdle (plan K11): a runner at speed with a defender diving low right in front of him sometimes hops it (about 1 in 3 such dives,
      // picked from the two ids so a replay of the play does the same; the sim knows nothing: he is still tackled or not as before).
      const h = (this.hurdles ||= [])[i] ||= { t: -1, cd: 0, seen: -1 };
      h.cd = Math.max(0, h.cd - dt);
      if (h.t >= 0) { h.t += dt; if (h.t > 0.6 || (h.goal && p.anim !== 'run')) { h.t = -1; h.cd = 3; h.goal = false; } }
      else if (p.hurdleT != null && p.hurdleT !== h.seen && sim.t - p.hurdleT < 0.15) { h.seen = p.hurdleT; h.t = 0; } // DA2: the sim's own hop (tackling.js c.hurdleT)
      else if (h.cd <= 0 && sim.ball?.carrier === p.id && p.anim === 'run' && Math.hypot(p.vx || 0, p.vz || 0) > 5) {
        const sp = Math.hypot(p.vx, p.vz);
        for (const q of sim.players) {
          if (q.team === p.team || q.anim !== 'tackle_dive' || q.state === 'down') continue;
          const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
          if (d > 0.5 && d < 2.4 && (dx * p.vx + dz * p.vz) / (d * sp) > 0.8 && (p.id * 7 + q.id * 13) % 3 === 0) { h.t = 0; break; }
        }
      }
      // Goal-line leap (AC9): a runner inside 2 yd of the goal line with two or more defenders packed right in front goes over the top, ball out.
      if (h.t < 0 && h.cd <= 0 && sim.ball?.carrier === p.id && sim.ball.state === 'held' && p.anim === 'run' && p.team === sim.offIdx && !sim.kick) {
        const gd = ((sim.dir || 1) * 50 - p.x) * (sim.dir || 1);
        if (gd > 0.3 && gd < 2) {
          let n = 0;
          for (const q of sim.players) if (q.team !== p.team && q.state === 'active' && (q.x - p.x) * sim.dir > 0 && (q.x - p.x) * sim.dir < 2.4 && Math.abs(q.z - p.z) < 1.6) n++;
          if (n >= 2) { h.t = 0; h.goal = true; }
        }
      }
      if (h.t >= 0) { const pp = Object.create(p); pp.anim = h.goal ? 'goalleap' : 'hurdle'; pp.animT = h.t; p = pp; }
      // Chip and release (plan K15): the punch of a back / tight end who shoves a rusher before releasing (offense.js sets chipT).
      else if (p.chipT !== undefined && sim.t - p.chipT >= 0 && sim.t - p.chipT < 0.32) { const pp = Object.create(p); pp.anim = 'chip'; pp.animT = sim.t - p.chipT; p = pp; }
    }
    let x = p.px + (p.x - p.px) * alpha;
    let z = p.pz + (p.z - p.pz) * alpha;
    let f = p.pfacing + angDiff(p.facing, p.pfacing) * alpha;
    { // TG1: a blocker squaring up to his man turns at most 9 rad/s on screen (the sim turns him at once; at speed the hands popped)
      const fp = (this._fPrev ||= [])[i] ||= { sim: null, f: 0, fr: -9 };
      // TC7: running fast the other way from his facing (a deep zone bail, a receiver under a deep ball): the body turns to the run
      // (anim.js only says 'run' then); turns ease at 11 rad/s for 0.35 s after, so the flip back isn't a pop either.
      const sp = Math.hypot(p.vx || 0, p.vz || 0), vh = Math.atan2(p.vz || 0, p.vx || 0);
      if (!official && p.anim === 'run' && sp > 5.5 && Math.abs(angDiff(vh, f)) > 1.2) { f = vh; fp.ovT = 0.35; } // the gait already turns the head toward the ball
      else { fp.ovT = Math.max(0, (fp.ovT || 0) - dt); }
      const lim = p.anim === 'block' ? 9 : fp.ovT > 0 ? 11 : 0;
      if (!official && lim && fp.sim === sim && fp.fr === (this.frameNo || 0) - 1) { const d = angDiff(f, fp.f), m = lim * Math.max(dt, 1 / 120); if (Math.abs(d) > m) f = fp.f + Math.sign(d) * m; }
      fp.sim = sim; fp.f = f; fp.fr = this.frameNo || 0;
    }
    // Contact: a tackler wraps the runner he hits and stays with him to the ground: he closes to wrap distance during
    // the hit, then lands on top of him (across his legs / hips, facing the way the pile fell) and stays there until he
    // gets up, easing back to his own spot. The sim keeps the two a little apart for collisions; this is render-only.
    let pileLift = 0, pileFall = null;
    if (!official && sim?.players) {
      let w = this.wrap[i];
      if ((p.anim === 'tackle' || p.anim === 'tackle_dive') && !(w && w.id >= 0)) {
        const c0 = this.wrapTarget(sim, p, x, z);
        if (c0) w = this.wrap[i] = { id: c0.id, k: 0, side: ((i % 3) - 1) * 0.22 + (i % 2 ? 0.06 : -0.06), lift: p.gang ? 0.12 : 0 }; // gang tacklers land beside and on top of the first
        if (c0 && (p.gang || p.tstyle === 'gang')) { // TA2: a second man lands on the side he came from (the index-picked side swung him through the runner)
          const ux = Math.cos(c0.facing), uz = Math.sin(c0.facing), rx = x - c0.x, rz = z - c0.z, b = -rx * uz + rz * ux;
          w.side = (b < 0 ? -1 : 1) * (0.26 + (i % 3) * 0.06); w.front = rx * ux + rz * uz > 0.25;
        }
      }
      if (w && w.id >= 0) {
        const c = sim.players[w.id];
        const on = !!c && (p.anim === 'tackle' || p.anim === 'tackle_dive' || p.anim === 'down') && (c.anim === 'falling' || c.anim === 'down' || c.state === 'tackled');
        w.k = on ? Math.min(1, w.k + dt * 10) : Math.max(0, w.k - dt * 3.5);
        if (!c || (!on && w.k === 0)) w.id = -1;
        else {
          const cx = c.px + (c.x - c.px) * alpha, cz = c.pz + (c.z - c.pz) * alpha;
          const k = w.k * w.k * (3 - 2 * w.k);
          if (p.anim === 'down' || (p.anim === 'tackle' && (p.animT || 0) > 0.55)) {
            // On the ground: over the runner's legs, lying the way he fell.
            const back = !!(this.fall[w.id] && this.fall[w.id].fwd < -0.25), cf = c.facing + (back ? Math.PI : 0);
            const ux = Math.cos(cf), uz = Math.sin(cf);
            const side = w.front != null && back ? -w.side : w.side, head = w.front != null && w.front !== back; // TA2: he came from the end the runner fell toward
            const al = (head ? -0.15 : 0.55) * (p.height / 2.06);
            const tx = cx - ux * al - uz * side, tz = cz - uz * al + ux * side;
            x += (tx - x) * k; z += (tz - z) * k;
            f += angDiff(head ? cf + Math.PI : cf, f) * k;
            pileLift = (0.14 + (w.lift || 0)) * k; pileFall = { fwd: 1, side: 0 };
          } else {
            const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1;
            const want = 0.38 * (p.height / 2.06); // close enough that the reaching arms land on him (0.5 left the hands ~0.2 yd short)
            if (d > want) { x += (dx / d) * (d - want) * k; z += (dz / d) * (d - want) * k; }
            f += angDiff(Math.atan2(dz, dx), f) * k;
          }
        }
      }
    }
    // Skid (Dec 2026, render only): a diving tackler who comes down on the turf at speed slides on along his line for up to
    // ~0.9 yd (eased in over ~0.3 s), stays there while he's down and eases back onto his sim spot as he gets up.
    if (!official) {
      const sk = ((this.skid ||= [])[i] ||= { ox: 0, oz: 0, tx: 0, tz: 0, vx: 0, vz: 0, was: null });
      if (p.anim === 'tackle_dive' || p.anim === 'dive') { sk.vx = p.vx || 0; sk.vz = p.vz || 0; sk.dv = true; } // NF7: a diving catch (dive, then falling) slides too
      else if (p.anim !== 'falling' && p.anim !== 'down') sk.dv = false;
      if (p.anim === 'down' && sk.was !== 'down' && sk.dv) {
        const sp = Math.hypot(sk.vx, sk.vz), wet = sim?.weather?.type === 'rain' ? 1.6 : sim?.weather?.type === 'snow' ? 1.9 : 1, len = Math.min(0.9 * wet, sp * 0.11 * wet); // AC6: wet turf slides further
        if (sp > 3) { sk.tx = (sk.vx / sp) * len; sk.tz = (sk.vz / sp) * len; }
      }
      if (p.anim !== 'down') { sk.tx = 0; sk.tz = 0; }
      sk.was = p.anim;
      const rate = sk.tx || sk.tz ? 9 : 4;
      sk.ox += (sk.tx - sk.ox) * Math.min(1, dt * rate); sk.oz += (sk.tz - sk.oz) * Math.min(1, dt * rate);
      if (Math.abs(sk.ox) + Math.abs(sk.oz) > 0.002) { x += sk.ox; z += sk.oz; }
    }
    (this.drawnAt ||= [])[i] = { x, z, frame: this.frameNo }; // where the body is actually drawn (the hexagon follows it)
    const sc = p.height / 2.06;
    const wide = 1 + p.bulk * 0.28;
    const limb = 0.88 + p.bulk * 0.42; // linemen are thick through the arms and legs, receivers and DBs lean
    // Falls go the way the player is moving at the moment he goes down (forward, sideways, or onto his back on
    // a big hit), measured once in his own frame and kept through the time he lies on the turf.
    const falling = p.anim === 'falling' || p.anim === 'tackle' || p.anim === 'down' || p.anim === 'getup';
    if (falling && this.fallAnim[i] !== true) {
      // His momentum plus the shove from whoever hit him: a runner hit head-on goes over backward, one wrapped
      // from the side falls away from the tackler, one dragged down from behind falls forward.
      let vx = p.vx, vz = p.vz;
      const tk = p.anim === 'falling' && sim?.stats?.tackler !== null && sim?.stats?.tackler !== undefined ? sim.players[sim.stats.tackler] : null;
      if (tk && tk !== p) {
        const dx = p.x - tk.x, dz = p.z - tk.z, d = Math.hypot(dx, dz) || 1;
        const hit = Math.max(2, Math.hypot(tk.vx, tk.vz) * 0.6);
        vx += (dx / d) * hit; vz += (dz / d) * hit;
      }
      const sp = Math.hypot(vx, vz);
      const a = sp > 0.6 ? Math.atan2(vz, vx) - p.facing : 0;
      (this.fall[i] ||= { fwd: 1, side: 0 });
      this.fall[i].fwd = Math.cos(a); this.fall[i].side = Math.sin(a);
      // The ball carrier's fall is decided by the sim (PlaySim.tackleCarrier) so the spot matches what's drawn.
      if (p.fallDir && p.state !== 'active') { this.fall[i].fwd = p.fallDir.fwd; this.fall[i].side = p.fallDir.side; }
      this.fallAnim[i] = true;
    } else if (!falling) this.fallAnim[i] = false;
    FALL = pileFall || (falling ? this.fall[i] : null);
    TSTYLE = p.anim === 'tackle' ? this.tackleStyle(i, p, sim) : null;
    IMP = official ? null : this.impactFor(i, p, sim);
    KICKKIND = sim?.kick?.type || null;
    // Interceptions are high-pointed only when the ball was high: remember the ball's last height in the air.
    if (sim?.ball?.state === 'air') this.airY = sim.ball.y;
    if (p.anim === 'pick') { const pk = (this.pickH ||= []); if (!pk[i] || p.animT < pk[i].t - 0.02) pk[i] = { h: this.airY ?? 1.5, t: p.animT }; else pk[i].t = p.animT; PICKH = Math.max(0, Math.min(1, (pk[i].h - 1.55) / 0.75)); }
    ONFIELD = !!sim && i < sim.players.length; // officials, coaches and the bench keep a plain stand
    GAIT_PH = this.gait?.s?.[i]?.w > 0.3 ? this.gait.s[i].ph : -1; // TB10: the stride phase (last frame's) for the ball-arm switch
    const pose = this.blend(i, holdingKick(p, sim) ? 'hold' : p.anim, computePose(p, time, sim), dt);
    const gs = !official && this.gestures?.get(p.id);
    if (gs) {
      gs.t += dt;
      if (gs.sim !== sim || gs.t > gs.delay + gs.dur) this.gestures.delete(p.id);
      else if (gs.t > gs.delay && !LIMP_ANIMS.has(p.anim) && p.state === 'active') {
        applyGesture(pose, gs.kind, gs.t - gs.delay, gs.dur, gs.ang, p.facing);
        const q = gs.tgt >= 0 && sim.players[gs.tgt];
        if (q) {
          const qx = q.px + (q.x - q.px) * alpha - x, qz = q.pz + (q.z - q.pz) * alpha - z, sn = Math.sin(f), cs = Math.cos(f);
          holdGesture(pose, gs.kind, gs.t - gs.delay, gs.dur, (qx * sn - qz * cs) / sc, (qx * cs + qz * sn) / sc);
        }
      }
    }
    if (!official) this.brace(i, p, sim, pose, x, z);
    (this.ballHand ||= [])[i] = pose.ballHand ?? -1; // a QB reaching the ball out (handoff / fake): it rides in that hand
    if (!official) kickWindup(p, sim, pose);
    if (!official) this.limp(i, p, pose, dt);
    if (pileLift) pose.rootY += pileLift; // on top of the pile
    // Planted feet, lean into cuts and a head that follows the ball (render/gait.js).
    const b = sim?.ball;
    const look = b && b.state !== 'presnap' && !(b.state === 'held' && b.carrier === p.id) ? b : null;
    this._fwSim = sim;
    const fw = official ? null : this.footwork(i, p, dt, pose);
    this.gait.apply(p, i, pose, x, z, f, sc, official ? 1 : wide, dt, look);
    const g1 = this.gait.s[i];
    if (g1) pose._ph = g1.ph;
    if (fw) footworkPost(pose, fw);
    if (!official) this.locoPost(i, p, sim, pose, time);
    if (!official) offensePost(pose, p, sim, time);
    if (!official) offenseCues(pose, p, sim, time, false); // K7 / K9 / K10 / K16 / K17: shoulders, arms, head
    if (!official && !p.coach) backCues(pose, p, sim, time, false); // AK / AL: backs and receivers, upper body
    if (!official && !p.coach) passCues(pose, p, sim, time); // BA / BB: quarterbacks and pass catchers II
    if (p.glove > 0.02) gloveFix(pose, p.glove, p.animT, p.id);
    // A jump ball: a pass with a man from each side within 1.5 yd of where it comes down (both go up for it).
    const jump = b && b.state === 'air' && b.target && !b.resolved && b.kind !== 'throwaway' && sim.players[b.intended]
      && Math.hypot(p.x - b.target.x, p.z - b.target.z) < 1.5 && sim.players.some((q) => q.team !== p.team && q.state === 'active' && Math.hypot(q.x - b.target.x, q.z - b.target.z) < 1.5);
    if (b && REACH_ANIMS.has(p.anim) && (p.anim !== 'dive' || p.diving) && (b.state === 'air' || b.state === 'kick')) { reachForBall(pose, p, b, x, z, f, sc, wide, alpha, null, jump); this.ballHand[i] = pose.ballHand ?? -1; }
    else if (b && b.state === 'air' && b.target && !b.resolved && b.kind !== 'throwaway' && b.T - b.t < (sim.offPlay?.hail ? 1.1 : 0.55) && p.state === 'active' && !p.engagement
      && Math.hypot(p.x - b.target.x, p.z - b.target.z) < (sim.offPlay?.hail ? 5.5 : 2.2) && sim.players[b.intended]) {
      // R13: a Hail Mary draws the whole crowd in the end zone, everyone near the landing spot leaps (not just the pair).
      if (sim.offPlay?.hail) { const air = Math.sin(Math.min(1, Math.max(0, 1 - (b.T - b.t) / 1.1)) * Math.PI) * 0.22; pose.rootY += air; pose.legs[0].knee += 0.5 * air * 4; pose.legs[1].knee += 0.5 * air * 4; }
      // A contested ball: everyone at the catch point goes up for it, not just the man the sim picked to reach. Teammates of the
      // intended receiver reach with both hands; defenders play through the receiver with one arm (the nearer one).
      reachForBall(pose, p, b, x, z, f, sc, wide, alpha, p.team === sim.players[b.intended].team ? 'catch' : 'swat', jump || !!sim.offPlay?.hail);
    }
    if (!official && p.anim === 'catch' && (p.animT || 0) < 0.45) catchStyle(pose, p, sim, x, z, alpha);
    // Stiff-arm (Dec 2026): the punching arm finds the nearest tackler in front and locks out on his shoulder pad (two-bone IK;
    // bent when he's inside arm's length), instead of punching the air at a fixed angle.
    if (!official && p.anim === 'stiffarm') stiffArmAim(pose, p, sim, x, z, f, sc, wide, alpha);
    else if (!official && p.state !== 'down' && !p.engagement && !BRACE_NO.has(p.anim)) stiffArmed(pose, p, sim, x, z, alpha);
    else if (!official && (p.anim === 'falling' || p.anim === 'down') && (p.animT || 0) < 0.8) {
      // W8: a man put on the ground by a stiff arm goes down backwards (head back, arms flung up), read from the runner's anim.
      const c = sim.players.find((q) => q.team !== p.team && q.anim === 'stiffarm' && Math.hypot(q.x - p.x, q.z - p.z) < 2.2);
      if (c) { const w = Math.max(0, 1 - (p.animT || 0) / 0.8); pose.rootPitch = (pose.rootPitch || 0) - 0.35 * w; pose.head += -0.5 * w; for (const a of pose.arms) { lerpTo(a, 'pitch', 2.2, w); lerpTo(a, 'out', 0.8, w * 0.6); } }
    }
    // Blocks: hands on the other man's chest. Arms straighten or fold with the distance between them, both sides square up.
    const eg = p.engagement;
    if (!official && eg && p.anim === 'block' && eg.b && eg.d) {
      const helper = !!eg.helpers && eg.helpers.includes(p); // K18: the second man of a double team works the DEFENDER, not his partner
      const o = eg.b === p || helper ? eg.d : eg.b;
      const ox = o.px + (o.x - o.px) * alpha, oz = o.pz + (o.z - o.pz) * alpha;
      const d = Math.hypot(ox - x, oz - z) / sc;
      const reach = Math.max(0.05, d - 0.34), L = B.upper + B.fore;
      const bend = Math.min(1.9, Math.max(0.12, 2 * Math.acos(Math.min(1, reach / L))));
      // Hand fighting: each hand works on its own (re-fits, a punch, a swipe at the other man's hands), so engaged blocks are
      // never two frozen arms. The man losing the rep fights harder (bigger, faster resets).
      const lose = eg.bal ? Math.max(0, Math.min(1, (eg.d === p ? -eg.bal : eg.bal) / 12)) : 0;
      for (const [k, a] of pose.arms.entries()) {
        const q = time * (6.5 + k * 1.3 + lose * 3) + i * 1.7 + k * 2.2;
        const reset = Math.max(0, Math.sin(q)) ** 3; // a hand comes off and fires back in
        a.pitch = 1.32 + Math.sin(q * 0.6) * 0.1 + reset * 0.12;
        a.elbow = Math.min(2.2, bend + reset * (0.55 + 0.3 * lose));
        a.out = -0.12 + Math.sin(q * 0.45 + k) * 0.08 * (k ? 1 : -1);
        a.twist = 0;
      }
      // Hand-fight beats (render only): the defender throws a chop, a two-hand swipe or a long arm every ~1.2-1.7 s; the
      // blocker's arm on that side gets knocked down or he gets stood up, then re-fits. A real rush move (moveVis) wins.
      const rusher = eg.d, bt = handBeat(rusher, time, sim);
      if (bt) {
        const { kind, k, f: u, side } = bt, sm = (a, b, t) => Math.max(0, Math.min(1, (t - a) / (b - a)));
        const blend = (a, key, v, w) => { a[key] += (v - a[key]) * w; };
        if (rusher === p) {
          const a = pose.arms[side], o2 = pose.arms[1 - side];
          if (kind === 'chop') { // up, then down hard across his arm
            blend(a, 'pitch', 2.05 - 1.55 * sm(0.3, 0.65, u), k); blend(a, 'elbow', 0.9 - 0.5 * sm(0.3, 0.65, u), k); blend(a, 'out', -0.3, k);
            pose.twist += (side ? -0.25 : 0.25) * k;
          } else if (kind === 'swipe') { // both hands slap his hands off to one side
            const sw = (side ? 1 : -1) * (sm(0.15, 0.7, u) * 2 - 1);
            for (const q of pose.arms) { blend(q, 'pitch', pose.lean + 0.45, k); blend(q, 'elbow', 0.5, k); }
            blend(pose.arms[1], 'out', -0.2 + 0.45 * sw, k); blend(pose.arms[0], 'out', -0.2 - 0.45 * sw, k);
            pose.twist += sw * 0.3 * k;
          } else { // long arm: one arm locked out into his chest, the other cocked back
            blend(a, 'pitch', pose.lean + 0.62, k); blend(a, 'elbow', 0.04, k); blend(a, 'out', -0.12, k);
            blend(o2, 'pitch', 0.35, k); blend(o2, 'elbow', 1.7, k);
            pose.lean += 0.12 * k;
          }
        } else {
          const hit = pose.arms[1 - side]; // his arm facing the rusher's striking arm
          if (kind === 'chop') { const w = k * sm(0.45, 0.7, u); blend(hit, 'pitch', 0.35, w); blend(hit, 'elbow', 1.5, w); }
          else if (kind === 'swipe') { const w = k * sm(0.3, 0.6, u); for (const q of pose.arms) { blend(q, 'out', (side ? -1 : 1) * 0.35, w); blend(q, 'elbow', 1.2, w); } }
          else { pose.lean -= 0.14 * k; pose.crouch += 0.04 * k; for (const q of pose.arms) blend(q, 'elbow', 1.45, k * 0.6); }
        }
      }
      // K18: a double team: the two linemen stand hip to hip (about a body-width apart, side by side facing the man), both squared up
      // on him with the inside hands on his pads and driving: each is eased toward its partner's side of the line to the defender.
      const partner = helper ? eg.b : eg.b === p && eg.helpers?.length ? eg.helpers[0] : null;
      if (partner && partner.state === 'active' && partner.engagement === eg && eg.d.state === 'active') {
        const qx = partner.px + (partner.x - partner.px) * alpha, qz = partner.pz + (partner.z - partner.pz) * alpha;
        let ux = ox - qx, uz = oz - qz; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
        const nx = -uz, nz = ux, side = Math.sign((x - qx) * nx + (z - qz) * nz) || (i % 2 ? 1 : -1);
        const gap = 0.62 * (p.height / 2.06);
        const tx = qx + nx * side * gap, tz = qz + nz * side * gap;
        const e = Math.min(0.5, eg.t * 3) * 0.5;
        x += Math.max(-0.4, Math.min(0.4, tx - x)) * e; z += Math.max(-0.4, Math.min(0.4, tz - z)) * e;
        const inside = Math.cos(f) * (qz - z) - Math.sin(f) * (qx - x) > 0 ? 1 : 0; // the arm toward his partner (1 = right)
        const w = Math.min(1, eg.t * 4), drive = Math.sin(time * 5 + i) * 0.04;
        pose.crouch -= 0.06 * w; pose.lean += 0.1 * w;
        pose.arms[inside].pitch += 0.12 * w; pose.arms[inside].elbow = Math.max(0.1, pose.arms[inside].elbow - 0.25 * w); pose.arms[inside].out += 0.1 * w; // inside hand on his pads, driving
        pose.arms[1 - inside].elbow = Math.max(0.1, pose.arms[1 - inside].elbow - 0.1 * w);
        pose.legs[0].hip += drive; pose.legs[1].hip -= drive; pose.legs[0].out = pose.legs[1].out = 0.22; // staggered, feet driving
        pose.twist += (inside ? -1 : 1) * 0.08 * w;
      }
      f += angDiff(Math.atan2(oz - z, ox - x), f) * 0.8;
    }
    if (!official) defenseOverlays(pose, p, sim, x, z, f, sc, alpha, time);
    if (!official) groundFeet(pose, p, this.sole); // cleats on the turf, not in it (the user, Dec 3)
    if (this.onPose) this.onPose(i, p, pose); // dev / measurement hook (tools/shots/arm-motion.mjs)
    const yaw = Math.PI / 2 - f;

    poolI = 0;
    const root = M().makeRotationY(yaw);
    root.setPosition(x, pose.rootY * sc, z);
    if (pose.rootPitch) root.multiply(rotX(pose.rootPitch));
    if (pose.rootRoll) root.multiply(rotZ(pose.rootRoll));
    if (pose.rootYaw) root.multiply(rotY(pose.rootYaw));
    root.multiply(scaleM(sc, sc, sc));
    // Contact shadow: centered between the feet, smaller and darker when he's up on his toes, wider when he's down.
    const lying = p.anim === 'down' || p.anim === 'falling' || p.anim === 'tackle';
    const cs = (lying ? 1.9 : 0.95 + 0.25 * (official ? 0 : p.bulk)) * sc * Math.max(0.55, 1 - pose.rootY * 1.5);
    this.contact.setMatrixAt(i, this._m.makeScale(cs, 1, lying ? cs * 0.7 : cs).setPosition(x, 0.012, z));

    // Bones (render/body.js): hips (upright), chest (leans and twists through the waist), head, arms, legs.
    const w = official || this.human ? 1 : wide; // the MakeHuman body's joints don't move with build (bulk is a shape delta)
    const hips = cl(root).multiply(trans(0, B.hipH + pose.crouch, 0));
    // The torso bends at the lower spine (spineY above the hips: the MakeHuman body's), not at the hip joints.
    { // FG6: the trunk can't snap either (run -> block flipped lean / twist and the hands rode along: the worst pops left)
      const tp = (this._trunkPrev ||= [])[i], ap = this._armPrev?.[i];
      if (tp && ap && ap.sim === sim && ap.f === this.frameNo - 1 && dt > 0 && !ARM_FAST.has(p.anim)) {
        const lim = ARM_RATE * Math.max(dt, 1 / 60);
        pose.lean = tp[0] + Math.max(-lim, Math.min(lim, pose.lean - tp[0])); pose.twist = tp[1] + Math.max(-lim, Math.min(lim, (pose.twist || 0) - tp[1]));
      }
      this._trunkPrev[i] = [pose.lean, pose.twist || 0];
    }
    const pel = B.spineY ? cl(hips).multiply(trans(0, B.spineY, 0)).multiply(rotX(pose.lean)).multiply(rotY(pose.twist)).multiply(trans(0, -B.spineY, 0)) : cl(hips).multiply(rotX(pose.lean)).multiply(rotY(pose.twist));
    const head = cl(pel).multiply(trans(0, B.headY, B.headZ)).multiply(rotY(-(pose.headYaw || 0))).multiply(rotX(pose.head));
    this._low = Infinity; // floor check (see floorLift): the lowest body surface point this frame
    this.bone(i, BONE.hips, hips, w);
    this.bone(i, BONE.chest, pel, w);
    this.bone(i, BONE.head, head, w);
    // Build: width, limb thickness, chest depth (linemen are deep through the chest), shoulder pads (none on officials).
    this.texel(i, COL_PARAMS, w, official ? 0.92 : limb, w * (official ? 0.95 : 1 + p.bulk * 0.22), official ? 0.72 : 1);
    // Gear sits on the skull (the MakeHuman head bone pivots at the top of the neck: helmY / helmZ up to the skull center).
    const hg = B.helmY || B.helmZ ? cl(head).multiply(trans(0, B.helmY, B.helmZ)) : head;
    if (official) {
      // Officials and coaches: a bare head (the helmet part, skin-colored) under a cap: the towel part is the
      // crown, the helmet stripe the brim.
      P.helmet.setMatrixAt(i, this.human ? ZERO : cl(head).multiply(trans(0, 0.01, 0.01)).multiply(scaleM(0.23, 0.27, 0.25)));
      P.towel.setMatrixAt(i, ZERO); P.stripe.setMatrixAt(i, ZERO); P.sheet.setMatrixAt(i, ZERO);
      const cy = this.human ? CAP.y : 0.1, cz = this.human ? CAP.z : 0;
      P.capC.setMatrixAt(i, cl(hg).multiply(trans(0, cy, cz)).multiply(scaleM(CAP.rx, CAP.ry, CAP.rz)));
      P.capB.setMatrixAt(i, cl(hg).multiply(trans(0, cy + 0.004, cz + CAP.bz)).multiply(rotX(CAP.tilt)).multiply(scaleM(CAP.bw, 0.008, CAP.bl)));
      P.headset.setMatrixAt(i, p.coach ? cl(hg).multiply(trans(0, cy - 0.012, cz - 0.01)) : ZERO);
      if (this.human) { const o = bindOrigin(BONE.chest, w, this._nv ||= new THREE.Vector3()); P.neck.setMatrixAt(i, cl(pel).multiply(trans(-o.x, 1.8 - o.y, 0.02 - o.z)).multiply(scaleM(0.062, 0.12, 0.058))); } else P.neck.setMatrixAt(i, ZERO);
      P.mask.setMatrixAt(i, ZERO); P.chin.setMatrixAt(i, ZERO); P.face.setMatrixAt(i, ZERO);
      P.decal.setMatrixAt(i * 2, ZERO); P.decal.setMatrixAt(i * 2 + 1, ZERO);
      P.visor.setMatrixAt(i, ZERO);
    } else {
      P.capC.setMatrixAt(i, ZERO); P.capB.setMatrixAt(i, ZERO); P.headset.setMatrixAt(i, ZERO); P.neck.setMatrixAt(i, ZERO);
      // The whole helmet assembly (shell, mask, chin strap, decals, visor) a touch smaller and sitting a little lower and
      // further forward on the skull: a real helmet is ~10 in wide on ~23 in of shoulder pads, not a bobblehead.
      hgS.copy(hg).multiply(trans(0, -0.01, 0.0)).multiply(scaleM(HELM_K, HELM_K, HELM_K));
      const hg2 = hgS;
      P.helmet.setMatrixAt(i, hg2);
      P.face.setMatrixAt(i, this.human ? ZERO : cl(head).multiply(trans(0, -0.04, 0.075)));
      const g = gearOf(p);
      P.visor.setMatrixAt(i, g.visor ? cl(hg2).multiply(scaleM(0.33 * 0.97, 0.33 * 0.97, 0.33 * 1.1)) : ZERO);
      // Towel (plan J5): tucked in the belt at the front of the hip, hanging down the thigh; it streams back and flutters with speed and swings
      // out when he turns (facing change this tick).
      let tw = ZERO;
      if (g.towel) {
        const spd = Math.min(9, Math.hypot(p.vx || 0, p.vz || 0)), dtn = Math.atan2(Math.sin(p.facing - (p.pfacing ?? p.facing)), Math.cos(p.facing - (p.pfacing ?? p.facing)));
        tw = cl(hips).multiply(trans(-0.13 * wide, 0.04, 0.165 * wide)).multiply(rotY(-0.55)).multiply(rotZ(-0.12 + Math.max(-0.7, Math.min(0.7, dtn * 6)) + Math.sin(time * 11 + i) * spd * 0.012))
          .multiply(rotX(0.08 - spd * 0.05 + Math.sin(time * 9 + i * 2) * spd * 0.02)).multiply(scaleM(0.85, 1.05, 1)); // on the front of the hip, not across the fly
      }
      // Hand towel hanging from the back of the belt (plan U7): about a third of the linemen; sways a little with speed.
      else if ((p.look?.backTowel ?? (['T', 'G', 'C', 'DT', 'DE'].includes(p.pos) && ((p.id * 2654435761) >>> 0) % 100 < 35))) {
        const spd = Math.min(9, Math.hypot(p.vx || 0, p.vz || 0));
        tw = cl(hips).multiply(trans(0.07 * wide, 0.03, -0.2 * wide)).multiply(rotX(-0.12 - spd * 0.04 + Math.sin(time * 9 + i) * spd * 0.01)).multiply(rotY(Math.PI)).multiply(scaleM(1.0, 1.3, 1));
      }
      P.towel.setMatrixAt(i, tw); P.sheet.setMatrixAt(i, ZERO);
      // Decals on both sides (the left one mirrored through x), a little behind the ear hole.
      P.decal.setMatrixAt(i * 2, hg2);
      P.decal.setMatrixAt(i * 2 + 1, cl(hg2).multiply(scaleM(-1, 1, 1)));
      P.stripe.setMatrixAt(i, ZERO); // no crown stripe on player helmets
      P.mask.setMatrixAt(i, hg2);
      P.chin.setMatrixAt(i, hg2);
    }

    // EH3: arm angles can't snap: each one moves at most ARM_RATE rad/s from the last drawn frame (a pose overlay switching
    // on or off used to pop the arm half a yard in one frame). Fresh after a new play, a gap in frames or a replay seek.
    {
      const ap = (this._armPrev ||= [])[i], live = ap && ap.sim === sim && ap.f === this.frameNo - 1 && dt > 0 && !ARM_FAST.has(p.anim);
      const lim = ARM_RATE * Math.max(dt, 1 / 60), v = ap?.v || new Float32Array(8);
      for (let s = 0, k = 0; s < 2; s++) for (const key of ARM_KEYS) {
        const a = pose.arms[s], x = a[key] || 0;
        if (live) a[key] = v[k] + Math.max(-lim, Math.min(lim, x - v[k]));
        v[k++] = a[key] || 0;
      }
      if (ap) { ap.sim = sim; ap.f = this.frameNo; ap.v = v; } else this._armPrev[i] = { sim, f: this.frameNo, v }; // reused: no garbage per frame
    }
    // Arms.
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1; // -1 = left
      const a = pose.arms[s];
      if (s === 0) this._torsoLow = Math.min(this._low, Math.min(shoulderY(pel, -B.shX * w, B.shY, B.shZ), shoulderY(pel, B.shX * w, B.shY, B.shZ)) - FLOOR_R[BONE.shL]);
      if (this._torsoLow < B.upper + B.fore + 0.12) fixLimb(a, FLOOR_ARM, (q) => armLow(pel, side, q, B, w), -Math.min(0, this._torsoLow)); // (shoulders higher than the arm is long: it can't reach the turf) // an arm through the turf bends instead of lifting him
      const sh = cl(pel).multiply(trans(side * B.shX * w, B.shY, B.shZ)).multiply(rotX(-a.pitch)).multiply(rotZ(side * a.out)).multiply(rotY(side * (a.twist || 0)));
      const el = cl(sh).multiply(trans(0, -B.upper, 0)).multiply(rotX(-a.elbow));
      this.bone(i, s ? BONE.shR : BONE.shL, sh, w);
      this.bone(i, s ? BONE.elR : BONE.elL, el, w);
      // Both hands, and where a ball sits when this arm cradles it (along the forearm, tucked toward the chest), with the
      // forearm's rotation so the carried ball lies along it.
      const hd = (this.hands[i] ||= [new THREE.Vector3(), new THREE.Vector3()]);
      hd[s].setFromMatrixPosition(cl(el).multiply(trans(0, -B.fore - 0.05, 0)));
      const cr = (this.cradle[i] ||= [new THREE.Vector3(), new THREE.Vector3()]), fq = (this.foreQ[i] ||= [new THREE.Quaternion(), new THREE.Quaternion()]);
      const cm = cl(el).multiply(trans(-side * 0.035, -B.fore * 0.62, 0.045));
      cr[s].setFromMatrixPosition(cm);
      fq[s].setFromRotationMatrix(cm);
      if (s === 1) (this.handPos[i] ||= new THREE.Vector3()).copy(hd[1]);
      // A head coach holds his laminated play sheet in his right hand (the towel part, which coaches don't otherwise use).
      if (s === 1 && p.coach) {
        // Calling the play (over his mouth) or reading it (at the chest): held by its outer edge in the right hand and turned to
        // his eyes, so the hand is always on the sheet (it used to hang off the head and the hand went through it); else down at his side.
        if (p.anim === 'playsheet' || p.anim === 'readsheet') {
          _shP.setFromMatrixPosition(cl(el).multiply(trans(0, -B.fore - 0.06, 0)));
          if (p.anim === 'playsheet') { // square to his face, between the hand and the mouth
            _shH.setFromMatrixPosition(cl(hg).multiply(trans(0, -0.16, 0.17))); _shM.extractRotation(hg);
            _shP.lerp(_shH, 0.4);
            // Beside the hand, not over it: the sheet's outer edge in his fingers (at the hand's depth, its edge 1.5 cm into the hand),
            // the sheet itself over his mouth. Over the hand the open fingers either poked through it or it floated off them.
            _shH.copy(hd[1]).sub(_shP);
            _shX.setFromMatrixColumn(hg, 2).normalize(); _shP.addScaledVector(_shX, _shX.dot(_shH));
            _shX.setFromMatrixColumn(hg, 0).normalize();
            const hx = _shX.dot(_shH), sx = _shX.dot(_shH.copy(hd[1]).sub(_shUp.setFromMatrixPosition(hg))) >= 0 ? 1 : -1;
            _shP.addScaledVector(_shX, hx - sx * 0.147);
          } else { // reading: turned to his eyes, from the hand toward the other hand
            _shH.setFromMatrixPosition(hg); _shUp.set(Math.cos(p.facing), 0, Math.sin(p.facing)); _shM.lookAt(_shP, _shH, _shUp); _shX.setFromMatrixColumn(_shM, 0); // up = his facing: with up = Y and his eyes above the sheet the basis was degenerate
            _shP.addScaledVector(_shX, _shX.dot(_shH.copy(hd[0]).sub(_shP)) < 0 ? -0.13 : 0.13);
          }
          _shM.setPosition(_shP);
          P.sheet.setMatrixAt(i, cl(_shM).multiply(trans(0, 0.162, 0)).multiply(scaleM(2.4, 1.35, 1)));
        } else P.sheet.setMatrixAt(i, cl(el).multiply(trans(0, -B.fore - 0.1, 0.05)).multiply(rotX(-1.4)).multiply(scaleM(2.4, 1.35, 1)));
      }
    }
    // Legs.
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1;
      const l = pose.legs[s];
      if (this._torsoLow < B.thigh + B.shin * 0.6 && !(this.gait.s[i]?.w > 0.5)) fixLimb(l, FLOOR_LEG, (q) => legLow(root, side, q, B, w, pose.crouch, this.sole), -Math.min(0, this._torsoLow)); // same for a leg (hips high = upright: groundFeet keeps his soles on the turf; TG2: not while the gait plants the feet, the nudge dragged planted feet on runs)
      const hip = cl(root).multiply(trans(side * B.hipX * w, B.hipH + pose.crouch, 0)).multiply(rotX(-l.hip)).multiply(rotZ(side * (l.out || 0)));
      const kz = B.kneeZ ?? 0; // the new model's knee / ankle sit behind the hip joint: bend where its mesh bends
      const knee = cl(hip).multiply(trans(0, -B.thigh, kz)).multiply(rotX(l.knee));
      // The ankle: the foot is kept near level with the ground, but only within a real ankle's range (about 30 deg up, 50 down
      // against the shin). Beyond that the shin / foot skinning collapsed and the rigid cleat sat beside the sock.
      const ankle = Math.max(-0.9, Math.min(0.5, -l.knee + l.hip * (l.flat ?? 0.6)));
      const foot = cl(knee).multiply(trans(0, -B.shin - 0.01, (B.footZ ?? 0.06) - kz)).multiply(rotX(ankle));
      this.bone(i, s ? BONE.hipR : BONE.hipL, hip, w);
      this.bone(i, s ? BONE.kneeR : BONE.kneeL, knee, w);
      this.bone(i, s ? BONE.footR : BONE.footL, foot, w);
      if (this.onFoot) this.onFoot(i, s, foot, p, w); // dev / measurement hook (tools/shots/feet.mjs)
      (s ? P.shoe : P.shoeL).setMatrixAt(i, foot); // covers the MakeHuman foot (shoe region), which is a touch smaller
      if (this.sole) { // heel and toe of the sole (the foot frame sits at the ankle, ankH above the sole in the bind pose)
        const e = foot.elements, ankH = B.hipH - B.thigh - B.shin - 0.01;
        for (const zz of [this.sole.heel, this.sole.toe]) { const y = -e[5] * ankH + e[9] * zz + e[13]; if (y < this._low) this._low = y; }
      }
    }
    // Per-frame cloth / face bits (COL_STYLE6): hem flap by speed on skill players (AH1), a ~0.12 s blink every ~4 s (AA1).
    {
      const sp = Math.hypot(p.vx || 0, p.vz || 0), skill = ['WR', 'HB', 'TE', 'CB', 'FS', 'SS', 'QB', 'FB'].includes(p.pos);
      this.texel(i, COL_STYLE6, skill ? Math.min(1, Math.max(0, (sp - 2.5) / 6)) : 0, (time + (p.id || i) * 1.37) % 4.1 < 0.12 ? 1 : 0, 0, time);
    }
    this.flex(i);
    this.floorLift(i, this.stackLift(sim, p, i, dt));
  }

  /**
   * Joint bends for the body shader's cloth wrinkles (plan F3): the angle between a bone's long (y) axis and its parent's, read from
   * the posed bone matrices (so every animation, replays and the gait IK are covered), mapped to 0..1 past a resting bend.
   * COL_FLEX: (elbow L, R, knee L, R), (hip L, R, chest lean, -), (arm raise L, R, -, -).
   */
  flex(i) {
    const d = this.boneData, o = i * TEX_W * 4, f = this._flex || (this._flex = new Float32Array(12));
    const ang = (a, b) => {
      const x = o + a * 16 + 4, y = o + b * 16 + 4;
      const la = Math.hypot(d[x], d[x + 1], d[x + 2]), lb = Math.hypot(d[y], d[y + 1], d[y + 2]);
      if (!(la > 1e-4 && lb > 1e-4)) return 0;
      return Math.acos(Math.max(-1, Math.min(1, (d[x] * d[y] + d[x + 1] * d[y + 1] + d[x + 2] * d[y + 2]) / (la * lb))));
    };
    const k = (a, rest, span) => { const v = (a - rest) / span; return v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v); };
    f[0] = k(ang(BONE.shL, BONE.elL), 0.6, 1.3); f[1] = k(ang(BONE.shR, BONE.elR), 0.6, 1.3);
    f[2] = k(ang(BONE.hipL, BONE.kneeL), 0.35, 1.1); f[3] = k(ang(BONE.hipR, BONE.kneeR), 0.35, 1.1);
    f[4] = k(ang(BONE.hips, BONE.hipL), 0.15, 0.9); f[5] = k(ang(BONE.hips, BONE.hipR), 0.15, 0.9);
    f[6] = k(ang(BONE.hips, BONE.chest), 0.12, 0.45);
    f[8] = k(ang(BONE.chest, BONE.shL), 0.6, 0.9); f[9] = k(ang(BONE.chest, BONE.shR), 0.6, 0.9);
    d.set(f, (i * TEX_W + COL_FLEX) * 4);
  }

  /** Write bone b of instance i: the posed frame times the inverse bind (a translation back to the origin). */
  /** Swap the players' environment map (renderer.js loads an HDRI after start-up). */
  setEnvMap(env) {
    this.envMap = env;
    for (const mesh of Object.values(this.parts)) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) if (m && 'envMap' in m) { m.envMap = env; m.needsUpdate = true; }
    }
  }

  bone(i, b, m, w) {
    const o = bindOrigin(b, w, this._v), e = m.elements, k = this._s.elements;
    // m x T(-o) without the full 4x4 multiply (LF1): the rotation columns copy over, the translation becomes m * (-o, 1)
    for (let j = 0; j < 12; j++) k[j] = e[j];
    for (let j = 0; j < 4; j++) k[12 + j] = e[12 + j] - (e[j] * o.x + e[4 + j] * o.y + e[8 + j] * o.z);
    this.boneData.set(k, (i * TEX_W + b * 4) * 4);
    const r = FLOOR_R[b];
    if (r !== undefined) { const y = m.elements[13] - r; if (y < this._low) this._low = y; }
    if (b >= BONE.footL) { const e = m.elements, ft = ((this._ft ||= [])[i] ||= [[0, 0, 0], [0, 0, 0]])[b - BONE.footL]; ft[0] = e[12]; ft[1] = e[13]; ft[2] = e[14]; } // ankle joints, read by tools/shots/anim-qa.mjs
    if (b <= BONE.head) { const e = m.elements, jt = ((this._jt ||= [])[i] ||= [[0, 0, 0], [0, 0, 0], [0, 0, 0]])[b]; jt[0] = e[12]; jt[1] = e[13]; jt[2] = e[14]; }
  }

  /**
   * Nobody goes through the turf (Dec 11 2026, the owner: "make sure players don't go below the field"): after the bones are
   * written, if any joint (less the body's thickness around it) or a sole point is under the ground, lift the whole player by
   * that much: every bone row, his rigid parts (helmet, mask, cleats, ...) and the hand / cradle points the ball reads.
   */
  floorLift(i, stack = 0) {
    const dy = Math.max(-this._low, stack);
    this._low = Infinity;
    if (dy > 0.004 && this._jt?.[i]) for (const j of this._jt[i]) j[1] += dy;
    if (!(dy > 0.004)) return 0;
    const d = this.boneData;
    for (let b = 0; b < BONES; b++) d[(i * TEX_W + b * 4) * 4 + 13] += dy;
    const P = this.parts;
    for (const k of RIGID_PARTS) {
      const mesh = P[k];
      if (!mesh) continue;
      const idx = mesh === P.decal ? [i * 2, i * 2 + 1] : [i];
      for (const j of idx) {
        if (j >= mesh.count) continue;
        const e = mesh.instanceMatrix.array, o = j * 16;
        if (e[o] === 0 && e[o + 5] === 0 && e[o + 10] === 0) continue; // hidden (ZERO)
        e[o + 13] += dy;
      }
    }
    for (const v of [...(this.hands[i] || []), ...(this.cradle[i] || []), this.handPos[i]]) if (v) v.y += dy;
    this.lifted = (this.lifted || 0) + 1;
    return dy;
  }

  /**
   * Piles (plan A10, Dec 11 2026): bodies on the ground land on top of each other, not through each other. The ball carrier is the
   * bottom of the pile; anyone else lying / falling / tackling whose torso (hips, chest, head) overlaps the torso of a man drawn
   * before him (or the carrier) is raised until it rests on top, eased so nobody pops. Returns the lift for floorLift.
   */
  stackLift(sim, p, i, dt) {
    const sk = (this._stk ||= []);
    (this._ja ||= [])[i] = STACK_ANIMS.has(p.anim) ? (p.id === sim?.ball?.carrier ? -1 : i) : null; // rank in the pile, null = not lying
    let want = 0;
    const rank = this._ja[i], me = this._jt?.[i];
    if (rank !== null && me && i < 22) {
      for (let j = 0; j < 22; j++) {
        const rj = this._ja[j], them = this._jt[j];
        if (j === i || rj == null || rj >= rank || !them) continue;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
          const A = me[a], B = them[b], r = STACK_R[a] + STACK_R[b], h = Math.hypot(A[0] - B[0], A[2] - B[2]);
          if (h >= r) continue;
          const need = B[1] + Math.sqrt(r * r - h * h) - A[1]; // how far his joint must come up (joints are recorded before any lift)
          if (need > want) want = need;
        }
      }
    }
    want = Math.min(want, 0.45);
    const cur = sk[i] || 0, k = Math.min(1, dt || 1 / 60);
    sk[i] = want > cur ? Math.min(want, cur + 4 * k) : Math.max(want, cur - 1.2 * k);
    // AC5: a body that has just come to rest on the pile bounces a little (damped, 0.3 s), fading with how long since it landed.
    const bn = (this._bnc ||= []);
    if (want > cur + 0.02) bn[i] = 0.3; else if (bn[i] > 0) bn[i] = Math.max(0, bn[i] - k);
    const bt = 0.3 - (bn[i] || 0.3);
    return sk[i] + (bn[i] > 0 && sk[i] > 0.03 ? 0.04 * Math.exp(-bt * 9) * Math.abs(Math.sin(bt * 20)) : 0);
  }

  /**
   * Crossfade between animations: when a player's animation changes, blend from the pose he was in toward
   * the new one over ~0.2 s (falls and dives a bit faster), so moves flow instead of snapping.
   */
  blend(i, anim, target, dt) {
    const last = (this.lastPose[i] ||= new Float32Array(POSE_N));
    if (this.lastAnim[i] === undefined) { this.lastAnim[i] = anim; this.fadeT[i] = 1; packPose(target, last); return target; }
    if (anim !== this.lastAnim[i]) {
      (this.fromPose[i] ||= new Float32Array(POSE_N)).set(last);
      this.lastAnim[i] = anim;
      this.fadeT[i] = 0;
    }
    const dur = FAST_FADE.has(anim) ? 0.12 : 0.22;
    if (this.fadeT[i] < 1) {
      this.fadeT[i] = Math.min(1, this.fadeT[i] + dt / dur);
      const k = this.fadeT[i] * this.fadeT[i] * (3 - 2 * this.fadeT[i]);
      packPose(target, TMP);
      const from = this.fromPose[i];
      for (let j = 0; j < POSE_N; j++) TMP[j] = from[j] + (TMP[j] - from[j]) * k;
      unpackPose(TMP, target);
    }
    packPose(target, last);
    return target;
  }

  /**
   * Limp limbs (render only, a cheap stand-in for a ragdoll): while a player is being tackled, falling or lying on the
   * turf, arms, legs and head follow the keyframed pose through damped springs, so they swing, overshoot and settle
   * instead of being posed rigidly. A kick on impact (scaled by his speed) starts the swing; the layer fades in and
   * out so normal animations are untouched.
   */
  /**
   * The hit on a player (render only, read from motion so replays get it too): when a runner starts to fall or a tackler
   * starts his tackle, remember how hard the two closed (relative speed over the last tick), from which side the hit came
   * and the tackler's style. The poses use it for the torso snap, the hop, the legs driving and the landing, so a big hit
   * looks different from a drag-down. Cached until he is up again.
   */
  impactFor(i, p, sim) {
    const a = p.anim;
    const mine = a === 'falling' || a === 'tackle' || a === 'tackle_dive' || (a === 'down' && p.state === 'tackled');
    const im = (this.imp ||= [])[i];
    if (!mine && a !== 'down' && a !== 'getup') { if (im) this.imp[i] = null; return null; }
    if (im && (a === 'down' || a === 'getup' || im.a === a)) return im;
    if (!sim?.players) return null;
    const runner = a === 'falling';
    let src = null, bd = 2.6;
    for (let k = 0; k < sim.players.length; k++) {
      const o = sim.players[k];
      if (o === p || o.team === p.team) continue;
      const ok = runner ? (o.anim === 'tackle' || o.anim === 'tackle_dive' || o.anim === 'hitstick' || o.state === 'down' || (o.state === 'active' && !o.engagement)) : (o.anim === 'falling' || o.state === 'tackled');
      if (!ok) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < bd) { bd = d; src = o; }
    }
    if (!src) { this.imp[i] = { a, power: 0.25, front: 0, right: 0, style: 'form' }; return this.imp[i]; }
    const inv = 1 / STEP_R;
    const rvx = ((src.x - (src.px ?? src.x)) - (p.x - (p.px ?? p.x))) * inv, rvz = ((src.z - (src.pz ?? src.z)) - (p.z - (p.pz ?? p.z))) * inv;
    const rel = Math.hypot(rvx, rvz);
    const dx = src.x - p.x, dz = src.z - p.z, d = Math.hypot(dx, dz) || 1;
    const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
    const sk = sim.players.indexOf(src);
    const style = runner ? ((src.tstyle && TSTYLE_RENDER[src.tstyle]) || this.tst?.[sk]?.style || (src.anim === 'tackle_dive' ? 'low' : 'form')) : (this.tst?.[i]?.style || 'form');
    this.imp[i] = { a, power: Math.max(0, Math.min(1, (rel - 2.5) / 8)), front: (fx * dx + fz * dz) / d, right: (-fz * dx + fx * dz) / d, style };
    return this.imp[i];
  }

  /**
   * Gathering for the tackle (render only): a defender closing on the runner inside ~2.6 yd squats, drops his hips, opens
   * his arms and puts his eyes on the runner's belt, the way a real tackler breaks down before he hits instead of running
   * upright into him. Blended by closeness; nothing for a defender who is blocked, tackling already or covering a receiver.
   */
  brace(i, p, sim, pose, x, z) {
    const bs = sim?.ball;
    if (!bs || bs.state !== 'held' || bs.carrier < 0) return;
    const c = sim.players[bs.carrier];
    if (!c || c.team === p.team || c.state !== 'active' || p.state !== 'active' || p.engagement || BRACE_NO.has(p.anim)) return;
    const d = Math.hypot(c.x - x, c.z - z);
    if (d > 2.6) return;
    const closing = ((x - (p.px ?? x)) * (c.x - x) + (z - (p.pz ?? z)) * (c.z - z)) / (d || 1) / STEP_R;
    if (closing < 1.5) return;
    const k0 = Math.min(1, (2.6 - d) / 1.6), k = k0 * k0 * (3 - 2 * k0);
    pose.crouch -= 0.11 * k; pose.lean += 0.38 * k; pose.head -= 0.35 * k;
    for (const a of pose.arms) { a.pitch += (1.15 - a.pitch) * k * 0.85; a.elbow += (0.75 - a.elbow) * k * 0.85; a.out += (0.38 - a.out) * k; }
  }

  /**
   * How a tackler takes the runner down (render-only, picked when the tackle starts and kept through the fall): from
   * behind he drags him down by the shoulders, a fast head-on hit is a shoulder, some go low at the legs, the rest wrap up.
   */
  tackleStyle(i, p, sim) {
    const st = (this.tst ||= [])[i];
    if (st && p.animT >= st.t - 0.02) { st.t = p.animT; return st.style; }
    let style = 'form';
    // The sim picks the style (sim/tackleStyle.js, plan A0); the guess below is only for old replays / proxies.
    const sty = p.tstyle && TSTYLE_RENDER[p.tstyle];
    if (sty) { this.tst[i] = { style: sty, t: p.animT }; return sty; }
    const c = sim?.ball?.carrier >= 0 ? sim.players[sim.ball.carrier] : null;
    const h = ((p.id || 0) * 2654435761 + Math.floor((sim?.t || 0) * 7)) >>> 0;
    if (p.gang) style = h % 2 ? 'low' : 'form';
    else if (c && c !== p) {
      const fx = Math.cos(p.facing), fz = Math.sin(p.facing), cs = Math.hypot(c.vx, c.vz);
      const along = cs > 1.5 ? (fx * c.vx + fz * c.vz) / cs : 0; // > 0: he is running away from the tackler (from behind)
      const rel = Math.hypot(p.vx - c.vx, p.vz - c.vz);
      if (along > 0.45) style = 'drag';
      else if (along < -0.3 && rel > 7) style = 'shoulder';
      else style = h % 10 < 3 ? 'low' : 'form';
    }
    this.tst[i] = { style, t: p.animT };
    return style;
  }

  limp(i, p, pose, dt) {
    const st = (this.limpS[i] ||= { x: new Float32Array(POSE_N), v: new Float32Array(POSE_N), w: 0, on: false, init: false });
    const on = LIMP_ANIMS.has(p.anim);
    packPose(pose, TMP);
    if (!st.init) { st.x.set(TMP); st.init = true; }
    dt = Math.min(dt, 0.05);
    if (on && !st.on) { // impact: a kick scaled by how fast he was going, different per player
      const m = Math.max(0.35, Math.min(1.4, Math.hypot(p.vx || 0, p.vz || 0) / 6));
      const h1 = Math.sin((p.id || 0) * 12.9898) * 0.5, h2 = Math.sin((p.id || 0) * 78.233) * 0.5;
      const v = st.v;
      // A tackler keeps his arms wrapped (his kick is in the legs and head only); a runner's arms fling.
      const wrapper = p.anim === 'tackle' || p.anim === 'tackle_dive';
      for (let s2 = 0; s2 < 2 && !wrapper; s2++) {
        const sg = s2 ? 1 : -1, base = LIMB_AT + s2 * ARM_KEYS.length;
        v[base] += (-1.7 + h1 * 1.2) * m;         // arms jolt back / up (not a ragdoll fling over the head)
        v[base + 1] += (2.0 + h2 * 1.2) * m;     // and out
        v[base + 2] += sg * 2.5 * m * (0.5 + h1); // elbows whip
      }
      for (let s2 = 0; s2 < 2; s2++) {
        const base = LIMB_AT + 2 * ARM_KEYS.length + s2 * LEG_KEYS.length;
        v[base] += (s2 ? -2.6 : 2.6) * m * (0.7 + h2); // legs kick apart
        v[base + 1] += (s2 ? 2.2 : -1.2) * m;
      }
      v[HEAD_AT] += -2.0 * m;                    // head snaps back
    }
    // Landing: the body hits the turf (falling / tackle -> down): a second, smaller jolt through legs, arms and head so he
    // doesn't just stop; a hard hit lands harder. (A tackler's arms stay wrapped.)
    if (on && p.anim === 'down' && st.prev && st.prev !== 'down' && st.prev !== 'getup') {
      const m = 0.45 + 0.9 * (IMP ? IMP.power : 0.3), v = st.v, h1 = Math.sin((p.id || 0) * 4.37), wrapper = st.prev === 'tackle' || st.prev === 'tackle_dive';
      for (let s2 = 0; s2 < 2 && !wrapper; s2++) { const base = LIMB_AT + s2 * ARM_KEYS.length; v[base] += (0.9 + h1 * 0.4) * m; v[base + 1] += 1.1 * m; }
      for (let s2 = 0; s2 < 2; s2++) { const base = LIMB_AT + 2 * ARM_KEYS.length + s2 * LEG_KEYS.length; v[base] += (s2 ? 1.4 : -1.1) * m; v[base + 1] += 1.2 * m; }
      v[HEAD_AT] += 1.4 * m;
    }
    st.prev = p.anim;
    st.on = on;
    st.w = on ? Math.min(1, st.w + dt * 10) : Math.max(0, st.w - dt * 5);
    const down = p.anim === 'down';
    const K = down ? 70 : 46, C = down ? 9 : 5.5; // underdamped: ~30% overshoot while falling, settling on the ground
    // The ball arm (both when he protects it) keeps its cradle: the ball rides on it.
    const carry = pose.carryArm;
    for (let j = HEAD_AT; j < POSE_N; j++) {
      const arm = j >= LIMB_AT && j < LIMB_AT + 2 * ARM_KEYS.length ? Math.floor((j - LIMB_AT) / ARM_KEYS.length) : -1;
      const keep = (arm >= 0 && (carry === 2 || carry === arm)) || (arm >= 0 && (j - LIMB_AT) % ARM_KEYS.length === 3); // and no twist springs
      if ((st.w <= 0 && !on) || keep) { st.x[j] = TMP[j]; st.v[j] = 0; continue; }
      st.v[j] += (K * (TMP[j] - st.x[j]) - C * st.v[j]) * dt;
      st.x[j] += st.v[j] * dt;
      const d = st.x[j] - TMP[j];
      if (d > 0.9) st.x[j] = TMP[j] + 0.9; else if (d < -0.9) st.x[j] = TMP[j] - 0.9; // joints can't fold through the body
      TMP[j] += (st.x[j] - TMP[j]) * st.w;
    }
    // Joint limits: elbows and knees only bend one way (and not past ~150 degrees).
    for (let s2 = 0; s2 < 2 && st.w > 0; s2++) {
      const e = LIMB_AT + s2 * ARM_KEYS.length + 2, kn = LIMB_AT + 2 * ARM_KEYS.length + s2 * LEG_KEYS.length + 1;
      TMP[e] = Math.max(0.04, Math.min(2.6, TMP[e]));
      TMP[kn] = Math.max(0, Math.min(2.6, TMP[kn]));
    }
    unpackPose(TMP, pose);
    // the leg kick must not stand a lying man's legs up in the air (face down: behind him; on his back: over him)
    if (st.w > 0 && pose.rootPitch > 0.6) flatLegs(pose, 1.45);
    else if (st.w > 0 && pose.rootPitch < -0.6) for (const l of pose.legs) l.hip = Math.min(l.hip, 2.2 + pose.rootPitch);
  }

  /** The runner a tackler is wrapping: the nearest opponent going down within 2.2 yd (the carrier, usually). */
  wrapTarget(sim, p, x, z) {
    let best = null, bd = 2.2;
    for (const o of sim.players) {
      if (o.team === p.team || !(o.anim === 'falling' || o.anim === 'down' || o.state === 'tackled')) continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  /**
   * World position for the ball when player i holds it, and (in `quat`, when given) its rotation. A runner carries it in
   * the cradle of his ball arm (along the forearm, tucked to the chest), also while he is tackled and on the ground; a
   * passer holds it in both hands at the chest, then in the throwing hand; a catcher holds it in his hands.
   */
  /** Where a ball being caught goes: the one reaching hand, else between both hands. */
  gripPoint(i, out) {
    const hs = this.hands[i], bh = this.ballHand?.[i] ?? -1;
    return bh >= 0 ? out.copy(hs[bh]) : out.copy(hs[0]).add(hs[1]).multiplyScalar(0.5);
  }

  carryPoint(sim, i, alpha, out, quat = null) {
    const p = sim.players[i];
    const hs = this.hands[i], cr = this.cradle[i];
    const pumping = pumpPhase(p, sim) != null, scr = isScrambling(p, sim);
    const twoHands = !scr && (p.anim === 'stance_qb' || p.anim === 'passset' || p.anim === 'reach' || p.anim === 'catch' || p.anim === 'pick'
      || ((p.task?.type === 'qb_pass' || p.task?.type === 'qb_handoff') && !sim.passThrown && p.anim !== 'throw'));
    const k = sim.kick;
    if (hs && k && !k.launched) {
      // M2 / M3: a punter holds the ball out and lets it fall onto his foot; a field-goal holder catches the snap, spins the
      // laces to the front and sets it point down on the turf. (Render only: the sim's ball is where it always was.)
      const f = p.facing;
      if (k.type === 'punt' && p.task?.type === 'kicker' && p.state === 'active') {
        out.copy(hs[0]).add(hs[1]).multiplyScalar(0.5);
        const h = k.heldT || 0, dr = Math.max(0, Math.min(1, (h - 0.92) / 0.2));
        const qa = quat || TMPQ; qa.setFromAxisAngle(Y_AXIS, -f).multiply(TMPQ2.setFromAxisAngle(Z_AXIS, -0.1 - 0.8 * dr));
        if (dr > 0) { out.x += Math.cos(f) * 0.12 * dr - Math.sin(f) * 0.1 * dr; out.z += Math.sin(f) * 0.12 * dr + Math.cos(f) * 0.1 * dr; out.y += (0.62 - out.y) * dr * dr; }
        return out;
      }
      if (k.type === 'fg' && p.slot === 'H' && p.team === sim.offIdx) {
        out.copy(hs[0]).add(hs[1]).multiplyScalar(0.5);
        const h = k.heldT || 0, sp = Math.max(0, Math.min(1, h / 0.32)), pl = Math.max(0, Math.min(1, (h - 0.2) / 0.25));
        const qa = quat || TMPQ;
        // laces roll about the long axis while he spins it (two turns), the nose tips down as it is set on the spot
        qa.setFromAxisAngle(Y_AXIS, -f).multiply(TMPQ2.setFromAxisAngle(Z_AXIS, -1.35 * pl * pl)).multiply(TMPQ2.setFromAxisAngle(X_AXIS, (1 - sp) * 0 + sp * Math.PI * 4 * (1 - pl)));
        const e = pl * pl * (3 - 2 * pl);
        out.x += (p.x + Math.cos(f) * 0.42 - out.x) * e; out.z += (p.z + Math.sin(f) * 0.42 - out.z) * e; out.y += (0.3 - out.y) * e;
        return out;
      }
    }
    if (hs && p.anim === 'throw' && !pumping) { if (quat) quat.copy(this.foreQ[i][1]).multiply(Q_ALONG); return out.copy(hs[1]); }
    const bh = this.ballHand?.[i] ?? -1;
    if (hs && bh >= 0) { if (quat) quat.setFromAxisAngle(Y_AXIS, -p.facing); return out.copy(hs[bh]); }
    if (hs && p.anim === 'catch' && p.oneHandArm >= 0 && (p.animT || 0) < 0.45) { if (quat) quat.setFromAxisAngle(Y_AXIS, -p.facing); return out.copy(hs[p.oneHandArm]); } // CD4: in the catching hand
    if (hs && (twoHands || this.display?.[i]?.anim === 'cel_slide')) { // UA3: the touchdown slider keeps it in both hands, held up on his back
      // Between the hands, the ball crosswise to the body (as a passer holds it at the chest, or a catcher secures it).
      // Between the hands; with the hands spread (a pick's arms flung up) it stays in the higher hand instead of the air between them.
      const sp = hs[0].distanceTo(hs[1]);
      if (sp > 0.5) { const hi = hs[0].y >= hs[1].y ? 0 : 1; out.copy(hs[1 - hi]).sub(hs[hi]).multiplyScalar(0.15 / sp).add(hs[hi]); }
      else out.copy(hs[0]).add(hs[1]).multiplyScalar(0.5);
      if (quat) quat.setFromAxisAngle(Y_AXIS, -p.facing);
      return out;
    }
    if (hs && ((p.reachOut && (p.anim === 'falling' || p.anim === 'down')) || p.anim === 'goalleap') && sim.ball?.carrier === p.id) { const arm = p.ballArm === -1 ? 0 : 1; if (quat) quat.copy(this.foreQ[i][arm]).multiply(Q_ALONG); return out.copy(hs[arm]); } // stretched out (A8)
    if (hs && p.taunting) { const arm = p.ballArm === -1 ? 0 : 1; if (quat) quat.copy(this.foreQ[i][arm]).multiply(Q_ALONG); return out.copy(hs[arm]); } // held out in the hand
    if (cr) {
      const st = CST.get(p), moving = st && st.s < 1 && sim.ball?.carrier === p.id;
      const arm = moving || (st && sim.ball?.carrier === p.id) ? st.arm : p.ballArm === -1 ? 0 : 1; // the picture's arm (AB7 may hold the switch back)
      if (quat) quat.copy(this.foreQ[i][moving && st.s < 0.5 ? st.from : arm]).multiply(Q_ALONG);
      if (moving) { const e = smooth01(0.15, 0.85, st.s); out.copy(cr[st.from]).lerp(cr[st.arm], e); out.y += 0.05 * Math.sin(Math.PI * e); return out; } // K13: across the chest
      return out.copy(cr[arm]);
    }
    // Before the first pose (no arm yet): a fixed spot under the right arm.
    const x = p.px + (p.x - p.px) * alpha, z = p.pz + (p.z - p.pz) * alpha, f = p.facing, sc = p.height / 2.06;
    const arm = p.ballArm === -1 ? -1 : 1;
    const rx = -Math.sin(f) * arm, rz = Math.cos(f) * arm;
    return out.set(x + Math.cos(f) * 0.12 + rx * 0.2 * sc, 1.25 * sc, z + Math.sin(f) * 0.12 + rz * 0.2 * sc);
  }
}
const _shUp = new THREE.Vector3(), _shH = new THREE.Vector3(), _shP = new THREE.Vector3(), _shX = new THREE.Vector3(), _shM = new THREE.Matrix4(); // the coach's play sheet
const Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1), X_AXIS = new THREE.Vector3(1, 0, 0);
const TMPQ = new THREE.Quaternion(), TMPQ2 = new THREE.Quaternion();
const Q_ALONG = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); // the ball's long axis (x) along the forearm (y)

// ---------- Arm IK: hands go to the ball ----------
const ARM_RATE = 14, ARM_FAST = new Set(['throw', 'swat', 'stiffarm', 'kick', 'pump', 'spike']);
const REACH_ANIMS = new Set(['reach', 'swat', 'pick', 'catch', 'fair_catch', 'dive']);
/** Aim both arms (one for a swat) from the shoulders at the ball, more as it arrives; elbows nearly straight. */
function reachForBall(pose, p, b, x, z, f, sc, w, alpha, mode = null, contested = false) {
  const swat = mode ? mode === 'swat' : p.anim === 'swat';
  const bx = b.px + (b.x - b.px) * alpha, by = b.py + (b.y - b.py) * alpha, bz = b.pz + (b.z - b.pz) * alpha;
  const dist = Math.hypot(bx - x, bz - z);
  // EF3: the intended receiver gets his hands out ~0.45 s before the ball arrives, not in the last few frames.
  const tl0 = b.state === 'air' && b.intended === p.id ? (b.T ?? 0) - (b.t ?? 0) : 9, early = tl0 < 0.45 ? 1 - tl0 / 0.45 : 0;
  if (dist > 4.5 && !early) return;
  const k = Math.max(Math.min(1, Math.max(0, 4.5 - dist) / 3), early) * (p.anim === 'catch' ? Math.max(0, 1 - p.animT / 0.18) : 1);
  const sin = Math.sin(f), cos = Math.cos(f);
  const dxw = bx - x, dzw = bz - z;
  const lx = (dxw * sin - dzw * cos) / sc, lz = (dxw * cos + dzw * sin) / sc;
  let shY = B.hipH + pose.crouch + pose.rootY + B.shY;
  // How high the ball arrives relative to his shoulders: high-point it (go up for it), or bend for a low one.
  const rel = by / sc - shY;
  const near = Math.max(0, 1 - dist / 2.4);
  if (contested && rel > 0.05 && near > 0) {
    // A jump ball (Dec 2026): receiver and defender both go up, highest as the ball arrives (b.T - b.t = time to the catch).
    const tl = (b.T ?? 0) - (b.t ?? 0), tj = Math.max(0, Math.min(1, 1 - Math.abs(tl - 0.04) / 0.42));
    const j = Math.min(1, (rel - 0.05) / 0.4) * near * tj;
    pose.rootY += 0.4 * j;
    // TB3: a two-footed jump: both legs blend to the same tuck (adding to the gait's stride left one foot on the turf a beat longer)
    for (const [s, l] of pose.legs.entries()) { l.hip += (0.55 - 0.08 * s - l.hip) * j; l.knee += (1.0 - 0.1 * s - l.knee) * j; }
    pose.lean -= 0.12 * j; // chest up, reaching
    shY += 0.4 * j;
  } else if (!swat && rel > 0.4 && near > 0) {
    const j = Math.min(1, (rel - 0.4) / 0.45) * k * near;
    pose.rootY += 0.3 * j; pose.legs[0].hip += 0.75 * j; pose.legs[0].knee += 1.05 * j; pose.legs[1].knee += 0.45 * j;
    shY += 0.3 * j;
  } else if (rel < -0.5) {
    const j = Math.min(1, (-rel - 0.5) / 0.45) * k;
    pose.crouch -= 0.16 * j; pose.lean += 0.45 * j; pose.legs[0].knee += 0.35 * j; pose.legs[1].knee += 0.35 * j;
    shY -= 0.16 * j;
  }
  // A ball thrown wide of him: lean the body toward it (same roll convention as a fall to that side) and stretch.
  if (!swat && Math.abs(lx) > 0.7 && near > 0) {
    const j = Math.min(1, (Math.abs(lx) - 0.7) / 0.9) * k * near;
    pose.rootRoll += Math.sign(lx) * 0.38 * j; pose.lean += 0.15 * j;
  }
  // Catch variety (UPDATE 5.0). A ball well wide of a receiver at speed: a one-handed grab at full stretch (the other arm
  // keeps pumping). A deep ball dropping in over his shoulder from behind: a basket catch, hands out in front at the
  // chest, shoulders turned back toward it.
  const vv = Math.hypot(b.vx || 0, b.vz || 0);
  const fromBehind = !swat && !mode && vv > 1 && ((b.vx * cos + b.vz * sin) / vv) > 0.55 && lz < 0.6 && Math.hypot(p.vx, p.vz) > 3;
  const oneHand = !swat && !mode && !fromBehind && Math.abs(lx) > 1.15 && near > 0 && Math.hypot(p.vx, p.vz) > 2.5;
  // AD5 back-shoulder: the ball comes down behind and outside him, he turns late and reaches over that shoulder with one arm.
  const back = !swat && !mode && !fromBehind && lz < -0.35 && Math.abs(lx) > 0.35 && near > 0 && Math.hypot(p.vx, p.vz) > 2;
  if (back) pose.twist += (lx >= 0 ? -0.45 : 0.45) * k;
  let tx = lx, ty = by / sc, tz = lz;
  if (oneHand || back) pose.ballHand = lx >= 0 ? 1 : 0; // the ball goes to that hand (carryPoint / the arriving ball)
  if (fromBehind) {
    tx = lx * 0.25; ty = Math.min(by / sc, shY - 0.22); tz = 0.42;
    pose.twist += (lx >= 0 ? -0.35 : 0.35) * k; pose.head += -0.25 * k;
  }
  for (let s = 0; s < 2; s++) {
    if ((swat || oneHand || back) && (s ? 1 : -1) !== (lx >= 0 ? 1 : -1)) continue; // a swat / one-hander: only the arm on the ball's side
    // Two-bone IK: each hand to its side of the ball (they meet there, thumbs together). The upper arm aims at the hand
    // target minus the shoulder angle of the bend, so a ball inside arm's length is met with bent elbows, not overreached.
    const side = s ? 1 : -1, a = pose.arms[s];
    const dx = tx + side * (swat || oneHand ? 0 : 0.07) - side * B.shX * w, dy = ty - shY, dz = tz;
    const U = B.upper, F = B.fore + 0.05;
    const len = Math.max(Math.abs(U - F) + 0.02, Math.min(U + F - 0.005, Math.hypot(dx, dy, dz) || 1));
    const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (U * U + F * F - len * len) / (2 * U * F))));
    const atShoulder = Math.acos(Math.max(-1, Math.min(1, (U * U + len * len - F * F) / (2 * U * len))));
    const pitch = Math.atan2(dz, -dy) - pose.lean - atShoulder;
    const out = Math.asin(Math.max(-0.9, Math.min(0.9, (dx * side) / (Math.hypot(dx, dy, dz) || 1))));
    a.pitch += (pitch - a.pitch) * k;
    a.out += (out - a.out) * k;
    a.elbow += (Math.max(0.12, bend) - a.elbow) * k;
  }
  // Eyes on the ball.
  pose.head += (-Math.max(-0.6, Math.min(0.9, Math.atan2(by / sc - shY - 0.2, Math.hypot(lx, lz)))) - pose.head) * k; // negative = up
}

/** CD4 / CD5 / CD6 (render only, the first ~0.4 s after a catch): a one-handed grab keeps one arm out and up; a body catch traps the
 *  ball against the chest (arms low and in, folded over it); a catch with a defender within 2 yd tucks in and brings a knee up. */
function catchStyle(pose, p, sim, x, z, alpha) {
  const w = Math.max(0, 1 - (p.animT || 0) / 0.45);
  if (p.oneHandArm >= 0) {
    const a = pose.arms[p.oneHandArm];
    a.pitch += (-2.5 - a.pitch) * w; a.out += ((p.oneHandArm ? 0.45 : -0.45) - a.out) * w; a.elbow += (0.15 - a.elbow) * w;
  } else if (p.bodyCatch) {
    for (const a of pose.arms) { a.pitch += (0.75 - a.pitch) * w; a.out += (0 - a.out) * w; a.elbow += (1.9 - a.elbow) * w; }
    pose.lean += 0.22 * w; pose.head += 0.2 * w; // chest folds over the ball
  }
  if (p.toeTap) return;
  for (const q of sim.players) {
    if (q.team === p.team || q.state === 'down') continue;
    if (Math.hypot(q.x - p.x, q.z - p.z) >= 2) continue;
    pose.lean += 0.12 * w; pose.legs[1].hip += 0.9 * w; pose.legs[1].knee += 1.3 * w; // knee up, shoulders tucked
    for (const a of pose.arms) a.elbow += (1.6 - a.elbow) * w * 0.6;
    break;
  }
}

/** Stiff-arm aim: the free arm's hand onto the nearest opponent's near shoulder pad (render only). */
function stiffArmAim(pose, p, sim, x, z, f, sc, w, alpha) {
  const t = p.animT || 0, punch = Math.min(1, Math.max(0, (t - 0.08) / 0.12));
  if (punch <= 0) return;
  const sin = Math.sin(f), cos = Math.cos(f);
  let best = null, bd = 1.9;
  for (const q of sim.players) {
    if (q.team === p.team || q.state === 'down' || q.anim === 'down') continue;
    const qx = q.px + (q.x - q.px) * alpha, qz = q.pz + (q.z - q.pz) * alpha;
    const dx = qx - x, dz = qz - z, d = Math.hypot(dx, dz);
    if (d >= bd || (dx * cos + dz * sin) / (d || 1) < -0.2) continue; // in front or to the side, not behind
    bd = d; best = { dx, dz, d };
  }
  if (!best) return;
  const free = p.ballArm === -1 ? 1 : 0, side = free ? 1 : -1, a = pose.arms[free];
  // Hand on the near side of his pads: pull the target back toward the runner by his torso's half depth.
  const pull = Math.max(0, best.d - 0.24) / (best.d || 1);
  const dxw = best.dx * pull, dzw = best.dz * pull;
  const lx = (dxw * sin - dzw * cos) / sc, lz = (dxw * cos + dzw * sin) / sc;
  const shY = B.hipH + pose.crouch + pose.rootY + B.shY;
  const ty = Math.min(shY + 0.12, 1.6 / sc); // his shoulder pad / facemask (a low tackler meets it a little lower)
  const dx = lx - side * B.shX * w, dy = ty - shY, dz = lz;
  const U = B.upper, F = B.fore + 0.05;
  const len = Math.max(Math.abs(U - F) + 0.02, Math.min(U + F - 0.005, Math.hypot(dx, dy, dz) || 1));
  const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (U * U + F * F - len * len) / (2 * U * F))));
  const atShoulder = Math.acos(Math.max(-1, Math.min(1, (U * U + len * len - F * F) / (2 * U * len))));
  const pitch = Math.atan2(dz, -dy) - atShoulder; // world-aimed: the gait / lean leave the stiff-arm runner's chest near upright
  const out = Math.asin(Math.max(-0.9, Math.min(0.9, (dx * side) / (Math.hypot(dx, dy, dz) || 1))));
  const k = punch * Math.min(1, (1.9 - best.d) / 0.5);
  a.pitch += (pitch - a.pitch) * k; a.out += (out - a.out) * k; a.elbow += (Math.max(0.05, bend) - a.elbow) * k; a.twist = 0;
  pose.head += (0.25 - pose.head) * k * 0.5; // eyes down the field past him, chin tucked
}

/** D12: the man being stiff-armed (render only, read from the carrier's anim and the distance): the head snaps back, the chest is
 *  pushed up and back, the arms flail forward reaching. Same range test as stiffArmAim (the nearest opponent in front within 1.9). */
function stiffArmed(pose, p, sim, x, z, alpha) {
  for (const c of sim.players) {
    if (c.team === p.team || c.anim !== 'stiffarm') continue;
    const t = c.animT || 0, punch = Math.min(1, Math.max(0, (t - 0.08) / 0.12));
    if (punch <= 0) continue;
    const cx = c.px + (c.x - c.px) * alpha, cz = c.pz + (c.z - c.pz) * alpha, dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d >= 1.9 || (dx * Math.cos(c.facing) + dz * Math.sin(c.facing)) / (d || 1) < -0.2) continue;
    // Only the one stiffArmAim picked: nobody else is closer in front of him.
    let nearer = false;
    for (const q of sim.players) {
      if (q === p || q.team === c.team || q.state === 'down' || q.anim === 'down') continue;
      const qx = q.px + (q.x - q.px) * alpha, qz = q.pz + (q.z - q.pz) * alpha, qd = Math.hypot(qx - cx, qz - cz);
      if (qd < d && (qx - cx) * Math.cos(c.facing) + (qz - cz) * Math.sin(c.facing) >= -0.2 * qd) { nearer = true; break; }
    }
    if (nearer) continue;
    const k = punch * Math.min(1, (1.9 - d) / 0.5), u = Math.max(0, t - 0.12);
    const snap = k * (1 + 0.6 * Math.exp(-u * 14)); // the head whips past and settles
    const flail = Math.sin(u * 17 + (p.id ?? 0)) * 0.3 * k;
    pose.lean += (-0.4 - pose.lean) * k; pose.head += (-0.7 - pose.head) * Math.min(1, snap);
    pose.crouch += 0.04 * k; pose.rootPitch = (pose.rootPitch || 0) - 0.08 * k;
    for (const [i, a] of pose.arms.entries()) {
      a.pitch += (1.35 + flail - a.pitch) * k; a.elbow += (0.3 + 0.2 * (1 - k) - a.elbow) * k;
      a.out += ((i ? 0.5 : -0.5) * 0.8 - flail * (i ? 1 : -1) * 0.5 - a.out) * k; a.twist = 0;
    }
    return;
  }
}

// ---------- Gestures (render only, over the live pose) ----------
function applyGesture(pose, kind, t, dur, ang = 0, facing = 0) {
  const w = Math.min(1, t / 0.15, (dur - t) / 0.2);
  if (w <= 0) return;
  const mix = (a, k, v) => { a[k] += (v - a[k]) * w; };
  if (kind === 'nope') {
    // Waving it off: both arms out straight at chest height, crossing back and forth; head shaking.
    const sw = Math.sin(t * 8);
    for (const a of pose.arms) { mix(a, 'pitch', 1.4); mix(a, 'elbow', 0.05); mix(a, 'out', -0.35 + sw * 0.95); mix(a, 'twist', 0); }
    pose.lean += (0.05 - pose.lean) * w;
  } else if (kind === 'fist') {
    // M10: a fist pump after a long field goal: one arm cocked up and pumping, the other fist at the hip, a hop.
    const pump = Math.sin(t * 11) * 0.35;
    mix(pose.arms[1], 'pitch', 2.55 + pump); mix(pose.arms[1], 'elbow', 1.5 + pump * 0.8); mix(pose.arms[1], 'out', 0.3);
    mix(pose.arms[0], 'pitch', 0.5); mix(pose.arms[0], 'elbow', 1.4); mix(pose.arms[0], 'out', 0.2);
    pose.rootY += Math.max(0, Math.sin(t * 9)) * 0.06 * w; pose.head += (-0.35 - pose.head) * w; pose.lean += (-0.08 - pose.lean) * w;
  } else if (kind === 'hands') {
    // Hands up to the helmet after a drop.
    for (const a of pose.arms) { mix(a, 'pitch', 2.7); mix(a, 'elbow', 2.0); mix(a, 'out', 0.35); }
    pose.head += (0.25 - pose.head) * w;
  } else if (kind === 'clap') {
    // AB8: one frustrated clap after a drop: hands out in front, snapping together once, then the head drops.
    const c = Math.max(0, Math.sin(Math.min(1, t / 0.35) * Math.PI)); // 0 -> 1 -> 0 over the clap
    for (const a of pose.arms) { mix(a, 'pitch', 1.35); mix(a, 'elbow', 1.2 - 0.25 * c); mix(a, 'out', 0.5 - 0.62 * c); }
    pose.head += (0.3 - pose.head) * w; pose.lean += (0.06 - pose.lean) * w;
  } else if (kind === 'jolt') {
    // R1 / R3: yanked or shoved late: the chest snaps back, head back, arms flung out.
    const k = Math.sin(Math.min(1, t / 0.35) * Math.PI) * w;
    pose.lean += -0.4 * k; pose.head += -0.3 * k; pose.rootY += 0.03 * k;
    for (const a of pose.arms) { mix(a, 'out', 0.7); a.pitch += 0.4 * k; }
  } else if (kind === 'lunge') {
    // R4: the offsides jumper, caught across the line: pitched forward onto the front foot, arms reaching.
    pose.lean += 0.45 * w; pose.crouch -= 0.1 * w; pose.legs[0].hip += 0.5 * w; pose.legs[1].knee += 0.4 * w;
    for (const a of pose.arms) mix(a, 'pitch', 1.9);
  } else if (kind === 'dismay') {
    // R8: hands on the helmet, head down (a failed try for the offense, a made one for the defense).
    for (const a of pose.arms) { mix(a, 'pitch', 2.7); mix(a, 'elbow', 2.0); mix(a, 'out', 0.35); }
    pose.head += (0.35 - pose.head) * w; pose.lean += (0.12 - pose.lean) * w;
  } else if (kind === 'cheer') {
    // R8: both arms thrown up, a hop.
    const hop = Math.max(0, Math.sin(t * 9)) * 0.1 * w;
    for (const a of pose.arms) { mix(a, 'pitch', 2.9); mix(a, 'elbow', 0.2); mix(a, 'out', 0.45); }
    pose.rootY += hop; pose.head += (-0.3 - pose.head) * w;
  } else if (kind === 'point') {
    // L11: turnover! the arm on the side of the new direction points that way (world angle `ang`), a little up, the chest and
    // eyes turned with it; a man facing away from it twists round as far as the body allows.
    let rel = ang - facing; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
    const lx = -Math.sin(rel), lz = Math.cos(rel), s = lx >= 0 ? 1 : 0, a = pose.arms[s];
    const bob = Math.sin(t * 9) * 0.06 * w;
    mix(a, 'pitch', 1.5 + bob); mix(a, 'elbow', 0.06);
    mix(a, 'out', Math.max(-0.2, Math.min(1.25, Math.abs(lx) * 1.35 + (lz < 0 ? 0.35 : 0))));
    const o = pose.arms[1 - s]; mix(o, 'pitch', 0.5); mix(o, 'elbow', 1.5);
    pose.twist += (-Math.sign(lx || 1) * Math.min(0.6, Math.abs(rel) * 0.4) - pose.twist) * w * 0.5;
    pose.headYaw = (pose.headYaw || 0) + Math.sign(lx || 1) * Math.min(0.7, Math.abs(rel) * 0.5) * w;
  }
}

/** R1 / R2 / R3: a foul's arms on the other man, (lx, lz) = him in the fouler's body frame: 'grab' (pass interference: one hand
 *  hooked on his arm, tugging), 'wrap' (holding: both arms round him), 'shove' (roughing: a late two-hand push). */
function holdGesture(pose, kind, t, dur, lx, lz) {
  const w = Math.min(1, t / 0.15, (dur - t) / 0.2);
  if (w <= 0 || !(kind === 'grab' || kind === 'wrap' || kind === 'shove' || kind === 'mask')) return;
  const s = lx >= 0 ? 1 : 0, z = Math.max(0.25, lz);
  if (kind === 'grab') {
    pointArm(pose, s, lx, -0.25, z, 0.35 + Math.sin(t * 14) * 0.2, w);
    pose.lean += 0.15 * w; pose.twist += -Math.sign(lx || 1) * 0.2 * w;
  } else if (kind === 'mask') { // W13: a hand hooks his face mask (head height), then yanks it down and back
    const yank = Math.min(1, Math.max(0, (t - 0.25) / 0.3));
    pointArm(pose, s, lx, 0.45 - 0.75 * yank, z - 0.45 * yank, 0.3 + 0.8 * yank, w);
    pose.lean += (0.2 - 0.5 * yank) * w; pose.head += 0.25 * yank * w;
  } else if (kind === 'wrap') {
    for (let k = 0; k < 2; k++) pointArm(pose, k, lx + (k ? 0.3 : -0.3), -0.35, z * 0.8, 0.9, w);
    pose.lean += 0.18 * w; pose.crouch -= 0.05 * w;
  } else {
    const push = 0.15 + 0.15 * Math.sin(Math.min(1, t / 0.3) * Math.PI * 0.5);
    for (let k = 0; k < 2; k++) pointArm(pose, k, lx + (k ? 0.2 : -0.2), -0.15, z + push, 0.05, w);
    pose.lean += 0.3 * w;
  }
}

/** Aim arm `s` (1 = +lateral side) at a point (lx, ly above the shoulder, lz ahead) in his body frame; bend 0..1 = folded elbow. */
function pointArm(pose, s, lx, ly, lz, bend = 0.1, w = 1) {
  const a = pose.arms[s], side = s ? 1 : -1, L = Math.hypot(lx, ly, lz) || 1;
  const pitch = Math.atan2(lz, -ly) - pose.lean, out = Math.asin(Math.max(-0.9, Math.min(0.9, (lx * side) / L)));
  a.pitch += (pitch - a.pitch) * w; a.out += (out - a.out) * w; a.elbow += (bend - a.elbow) * w;
}

const PRESS_SLOTS = new Set(['LCB', 'RCB', 'NB', 'DB']);
/**
 * Defense overlays (render only, Dec 2026, plan L4 / L6 / L9 / L12), arms and body over the live pose:
 *  L4  a rusher / lineman near the QB throws both arms up as the ball is released; one who actually batted it (anim swat from
 *      batAtLine) leaps, hands high.
 *  L6  press corner: a two-hand jam on the receiver's chest at the snap, then he turns and runs hip to hip, the inside arm on
 *      the receiver's hip.
 *  L9  breakup: the swatting arm whips across the receiver's hands (sweep over animT).
 *  L12 a second defender next to a wrapped-up runner (`c.wrap`, tackler `wrapOn`) punches down at the ball in the arms.
 */
function defenseOverlays(pose, p, sim, x, z, f, sc, alpha, time) {
  if (!sim?.players || p !== sim.players[p.id] || p.state !== 'active') return;
  const b = sim.ball, sin = Math.sin(f), cos = Math.cos(f);
  const loc = (q) => { const qx = q.px + (q.x - q.px) * alpha - x, qz = q.pz + (q.z - q.pz) * alpha - z; return [(qx * sin - qz * cos) / sc, (qx * cos + qz * sin) / sc, Math.hypot(qx, qz)]; };
  const defending = sim.possTeam !== undefined && p.team !== sim.possTeam;
  // L4
  if (b && b.state === 'air' && b.thrower != null && b.thrower >= 0 && sim.players[b.thrower] && p.team !== sim.players[b.thrower].team && !sim.isKick) {
    const qb = sim.players[b.thrower], dq = Math.hypot(p.x - qb.x, p.z - qb.z);
    const batted = p.anim === 'swat' && b.batted;
    const rusher = p.task?.type === 'rush' || (p.engagement && p.engagement.d === p) || batted;
    if (rusher && dq < 8 && (b.t < 0.75 || batted)) {
      const k = Math.min(1, b.t / 0.08, Math.max(0, (0.75 - b.t) / 0.25)) * (batted ? 1 : 0.85);
      const kk = batted ? 1 : k;
      if (kk > 0) {
        for (const a of pose.arms) { a.pitch += (2.85 - a.pitch) * kk; a.elbow += (0.2 - a.elbow) * kk; a.out += (0.16 - a.out) * kk; }
        pose.head += (-0.35 - pose.head) * kk; pose.lean += (-0.12 - pose.lean) * kk * 0.5;
        if (batted) { const j = Math.sin(Math.min(1, p.animT / 0.5) * Math.PI); pose.rootY += 0.34 * j; pose.legs[0].knee += 0.7 * j; pose.legs[1].knee += 0.5 * j; pose.legs[0].hip += 0.35 * j; }
        else if (b.t < 0.4) { const j = Math.sin(Math.min(1, b.t / 0.4) * Math.PI) * 0.12; pose.rootY += j; }
      }
    }
  }
  // AE6: the QB's arm starts forward (before the ball is out): rushers within 8 yd get their hands up
  if (defending && !sim.isKick && b?.state !== 'air' && p.task?.type === 'rush') {
    const qb = sim.players.find((q) => q.team === sim.offIdx && q.slot === 'QB'); // (the replay ghost has no bySlot)
    if (qb && qb.anim === 'throw' && Math.hypot(p.x - qb.x, p.z - qb.z) < 8) {
      const k = Math.min(1, (qb.animT || 0) / 0.08) * 0.7;
      for (const a of pose.arms) { a.pitch += (2.85 - a.pitch) * k; a.elbow += (0.2 - a.elbow) * k; a.out += (0.16 - a.out) * k; }
      pose.head += (-0.35 - pose.head) * k;
    }
  }
  // AD7: a coverage man breaks on the ball the moment it leaves the QB's hand (within ~8 yd of the target): pitched forward, arms pumping
  if (defending && b?.state === 'air' && b.target && b.t < 0.7 && !sim.isKick && !p.engagement && p.anim !== 'swat'
      && ['zone', 'man'].includes(p.task?.type) && Math.hypot(p.x - b.target.x, p.z - b.target.z) < 8) {
    const k = Math.min(1, b.t / 0.12), q = time * 13 + p.id;
    pose.lean += (0.3 - pose.lean) * k; pose.crouch -= 0.04 * k; pose.head += (-0.12 - pose.head) * k;
    for (let s = 0; s < 2; s++) { const a = pose.arms[s], sw = Math.sin(q + s * Math.PI); a.pitch += (0.9 + 0.7 * sw - a.pitch) * k * 0.8; a.elbow += (1.5 - a.elbow) * k * 0.8; a.out += (-0.1 - a.out) * k * 0.8; }
  }
  // L9: the swat sweeps across the receiver's hands
  if (p.anim === 'swat' && !(b?.batted) && b && (b.state === 'air' || b.tipped || p.animT < 0.5)) {
    const t = p.animT || 0, sw = Math.min(1, t / 0.22), fade = Math.max(0, Math.min(1, (0.7 - t) / 0.2));
    const [lx] = loc(b), s = lx >= 0 ? 1 : 0, a = pose.arms[s], side = s ? 1 : -1;
    a.out += (0.5 - 1.0 * sw) * fade; // cocked out wide, then whipped across the ball's line
    a.pitch += 0.3 * Math.sin(sw * Math.PI) * fade; a.elbow = Math.max(0.1, a.elbow * (1 - 0.5 * sw));
    pose.twist += side * 0.3 * Math.sin(sw * Math.PI * 0.9) * fade;
  }
  // LF3: the receiver fights the press: a swipe at the corner's hands with one arm, then the other
  if (!defending && p.task?.type === 'route' && sim.state === 'live' && sim.t < 0.6 && sim.defAdj?.cover === 'press' && !sim.isKick) {
    for (const q of sim.players) if (q.team !== p.team && PRESS_SLOTS.has(q.slot)) {
      const [lx, lz, d] = loc(q);
      if (d < 1.8 && lz > 0) { const k = Math.min(1, sim.t / 0.08) * Math.min(1, (0.6 - sim.t) / 0.15), s = sim.t < 0.3 ? 1 : 0, sw = (sim.t % 0.3) / 0.3;
        pointArm(pose, s, lx + (s ? 0.3 : -0.3) * (1 - 2 * sw), 0.1 - 0.4 * sw, Math.max(0.3, lz), 0.2, k); pose.lean += 0.08 * k; break; }
    }
  }
  // L6 press jam + hip to hip
  if (defending && PRESS_SLOTS.has(p.slot) && sim.state === 'live' && sim.t < 1.7 && sim.defAdj?.cover === 'press' && !sim.isKick) {
    let r = null, rd = 3;
    if (p.task?.type === 'man') r = sim.players[p.task.target];
    if (!r || r.team === p.team) { r = null; for (const o of sim.players) if (o.team !== p.team && o.task?.type === 'route') { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < rd) { rd = d; r = o; } } }
    if (r) {
      const [lx, lz, d] = loc(r);
      if (sim.t < 0.55 && d < 2.4) {
        const punch = Math.min(1, sim.t / 0.1) * Math.max(0, Math.min(1, (0.55 - sim.t) / 0.2)); // hands shoot out at the snap, hold, release
        for (let s = 0; s < 2; s++) pointArm(pose, s, lx + (s ? 0.16 : -0.16), -0.2, Math.max(0.35, lz), 0.18, punch);
        pose.lean += 0.14 * punch; pose.crouch -= 0.05 * punch; pose.head += 0.2 * punch;
      } else if (sim.t >= 0.45 && d < 3 && lz > -1.5) {
        // Turned and running with him: hips and head to the receiver, the inside arm hooked on his hip / pads.
        const k = Math.min(1, (sim.t - 0.45) / 0.25) * Math.max(0, Math.min(1, (1.7 - sim.t) / 0.4)) * Math.min(1, Math.max(0, (3 - d) / 1.5));
        const s = lx >= 0 ? 1 : 0;
        pose.headYaw = (pose.headYaw || 0) + Math.sign(lx || 1) * 0.5 * k;
        pose.twist += -Math.sign(lx || 1) * 0.3 * k;
        pointArm(pose, s, lx, -0.55, Math.max(0.15, lz), 0.5, k * 0.85);
        pose.lean += 0.06 * k;
      }
    }
  }
  // L12 strip attempt
  const c = b && b.state === 'held' && b.carrier >= 0 ? sim.players[b.carrier] : null;
  if (c && c.wrap && c.team !== p.team && p.wrapOn == null && p.id !== c.wrap.by && p.anim !== 'tackle' && p.anim !== 'tackle_dive') {
    const [lx, lz, d] = loc(c);
    if (d < 1.7 && lz > -0.4) {
      const per = 0.38, u = ((time + p.id * 0.37) % per) / per, punch = Math.sin(Math.min(1, u / 0.45) * Math.PI * 0.5) * (u < 0.55 ? 1 : Math.max(0, 1 - (u - 0.55) / 0.3));
      const s = lx >= 0 ? 1 : 0, w = Math.min(1, (1.7 - d) / 0.5);
      pointArm(pose, s, lx * 0.8, -0.35 + 0.25 * punch, Math.max(0.25, lz) * 0.9, 1.5 - 1.35 * punch, w);
      pose.lean += 0.22 * w; pose.crouch -= 0.06 * w; pose.twist += -Math.sign(lx || 1) * 0.25 * w * punch; pose.head += 0.25 * w;
    }
  }
  dbCues(pose, p, sim, loc, time, defending, c);
}

const BACK_SLOTS = new Set(['LCB', 'RCB', 'NB', 'DB']);
const LEAD_SLOTS = new Set(['FB', 'HB', 'RB', 'TE', 'Y']);
/**
 * Defensive backs and linebackers (render only, plan AM2-AM7 / AM9), small layers over the live pose: corner bail, LB read steps,
 * zone heads on the QB, trail technique, a robber on a crosser, a backer taking on a lead blocker, pointing out motion.
 */
function dbCues(pose, p, sim, loc, time, defending, carrier) {
  if (!defending || sim.isKick || BRACE_NO.has(p.anim)) return;
  const live = sim.state === 'live', t = sim.t || 0, tt = p.task?.type, b = sim.ball, eg = p.engagement;
  const side = Math.sign(p.z) || 1, vdown = -(p.vx || 0) * (sim.dir || 1); // vdown > 0 = coming up toward the line
  const isLB = LB_SLOTS.has(p.slot), isDB = BACK_SLOTS.has(p.slot), isS = SAFE_SLOTS.has(p.slot);
  // AM9: the middle backer / a safety points out the man in motion before the snap
  if (sim.state === 'presnap' && sim.motion && (p.slot === 'MLB' || isS)) {
    const m = sim.players[sim.motion.id];
    if (m && m.team !== p.team) { const [lx, lz] = loc(m); pointArm(pose, lx >= 0 ? 1 : 0, lx, 0.05, Math.max(0.3, lz), 0.1, 0.9); pose.headYaw = (pose.headYaw || 0) + Math.sign(lx || 1) * 0.45; }
  }
  if (!live) return;
  // AM2: a corner or nickel who bails (running back off the line) opens his hips toward the sideline and turns his head to the receiver
  if (isDB && t < 0.9 && vdown < -1.2 && !eg) {
    const w = Math.min(1, t / 0.15) * Math.min(1, (0.9 - t) / 0.3);
    pose.twist += side * 0.45 * w; pose.rootRoll += side * 0.05 * w; pose.crouch -= 0.05 * w; pose.headYaw = (pose.headYaw || 0) - side * 0.35 * w;
  }
  // AM3: linebacker read steps: a short step up (run) or a settling drop (pass) in the first half second
  if (isLB && t < 0.5 && !eg && tt !== 'rush' && tt !== 'blitz') {
    const w = Math.min(1, t / 0.1) * Math.min(1, (0.5 - t) / 0.2), run = sim.offPlay?.type === 'run';
    pose.lean += (run ? 0.12 : -0.05) * w; pose.crouch += (run ? -0.04 : 0.02) * w; pose.head += (run ? 0.05 : -0.05) * w;
  }
  const qb = b?.state === 'held' && sim.players[b.carrier];
  // AM4: a zone defender keeps his eyes on the QB while his feet work to the landmark
  if (tt === 'zone' && !eg && qb && qb.team !== p.team && qb.slot === 'QB') {
    const [lx, lz] = loc(qb);
    pose.headYaw = (pose.headYaw || 0) + Math.max(-0.7, Math.min(0.7, Math.atan2(lx, Math.abs(lz) + 0.5))) * Math.min(1, t / 0.4);
    // TC6: a backer dropping to a hook / curl landmark opens his hips toward it (the chest stays square-ish to the QB)
    const sp = Math.hypot(p.vx || 0, p.vz || 0);
    if (isLB && sp > 1.5) {
      const sn = Math.sin(p.facing), cs = Math.cos(p.facing), a = Math.atan2(-((p.vx || 0) * sn - (p.vz || 0) * cs), (p.vx || 0) * cs + (p.vz || 0) * sn); // sim angle of his run off his facing
      const o = Math.sign(a) * 0.6 * Math.abs(Math.sin(a)) * Math.min(1, (sp - 1.5) / 2) * Math.min(1, t / 0.25);
      pose.rootYaw = (pose.rootYaw || 0) - o; pose.twist += o * 0.65; // render yaw turns the opposite way to sim angles
    }
  }
  // LF6: a deep ball already over his head and going away: arms up, flapping (he lost it)
  if (isDB && b?.state === 'air' && b.y > 2.6 && !eg) {
    const [, lz, d] = loc(b);
    if (d < 4 && lz < -0.5) { const w = Math.min(1, (4 - d) / 1.5); pose.arms.forEach((a, i) => { lerpTo(a, 'pitch', 2.5, w); lerpTo(a, 'elbow', 0.4, w); lerpTo(a, 'out', 0.45 + Math.sin(time * 11 + i * 2) * 0.2, w); }); pose.head -= 0.35 * w; }
  }
  // AM5: trail technique: a man defender a step behind his receiver, head and near hand on the receiver's hands
  if (tt === 'man' && !eg && b?.state === 'held' && t > 0.6) {
    const r = sim.players[p.task.target];
    if (r && r.team !== p.team) {
      const [lx, lz, d] = loc(r);
      if (lz > 0.3 && d < 3) {
        const w = Math.min(1, (3 - d) / 1.2) * 0.8, s = lx >= 0 ? 1 : 0;
        pose.headYaw = (pose.headYaw || 0) + Math.sign(lx || 1) * 0.4 * w; pose.head -= 0.1 * w; pose.lean += 0.06 * w;
        pointArm(pose, s, lx * 0.6, 0, Math.max(0.5, lz), 0.5, w * 0.6);
      }
    }
  }
  // AM6: a robber: a safety coming downhill on a receiver crossing in front of him, chest forward, arms wide to wrap
  if (isS && vdown > 2 && !eg && qb) {
    for (const q of sim.players) {
      if (q.team === p.team || q.state !== 'active' || q.task?.type !== 'route' || Math.abs(q.vz || 0) < 3) continue;
      const [, lz, d] = loc(q);
      if (lz > 0 && d < 6) {
        const w = Math.min(1, (6 - d) / 3);
        pose.lean += 0.25 * w; pose.crouch -= 0.08 * w; pose.head -= 0.1 * w;
        for (const a of pose.arms) { lerpTo(a, 'out', 0.55, w); lerpTo(a, 'elbow', 0.7, w); lerpTo(a, 'pitch', 0.8, w); }
        break;
      }
    }
  }
  // AM7: a linebacker meeting a lead blocker (back / tight end) takes him on with the outside shoulder, inside arm free to fill
  if (isLB && eg && eg.d === p && eg.b && LEAD_SLOTS.has(eg.b.slot) && sim.offPlay?.type === 'run') {
    const w = Math.min(1, (eg.t || 0) * 5);
    pose.twist += side * 0.35 * w; pose.lean += 0.1 * w; pose.crouch -= 0.05 * w;
  }
}

// ---------- Pose packing (for crossfades) ----------
const POSE_KEYS = ['rootY', 'rootPitch', 'rootRoll', 'rootYaw', 'crouch', 'lean', 'twist', 'head'];
const ARM_KEYS = ['pitch', 'out', 'elbow', 'twist'];
const LEG_KEYS = ['hip', 'knee', 'out'];
const POSE_N = POSE_KEYS.length + 2 * ARM_KEYS.length + 2 * LEG_KEYS.length;
const HEAD_AT = POSE_KEYS.indexOf('head'); // the springs start at the head, then the arms and legs follow in packPose order
const LIMB_AT = POSE_KEYS.length;
const LIMP_ANIMS = new Set(['falling', 'tackle', 'tackle_dive', 'down']);
const TMP = new Float32Array(POSE_N);
const FAST_FADE = new Set(['drop', 'tackle', 'falling', 'dive', 'tackle_dive', 'hitstick', 'juke', 'spin', 'catch', 'throw', 'swat', 'kick']);
function packPose(p, a) {
  let j = 0;
  for (const k of POSE_KEYS) a[j++] = p[k] || 0;
  for (const arm of p.arms) for (const k of ARM_KEYS) a[j++] = arm[k] || 0;
  for (const leg of p.legs) for (const k of LEG_KEYS) a[j++] = leg[k] || 0;
}
function unpackPose(a, p) {
  let j = 0;
  for (const k of POSE_KEYS) p[k] = a[j++];
  for (const arm of p.arms) for (const k of ARM_KEYS) arm[k] = a[j++];
  for (const leg of p.legs) for (const k of LEG_KEYS) leg[k] = a[j++];
}

// ---------- Procedural poses ----------
const STEP_R = 1 / 60; // sim step (core/constants STEP), for speeds from per-tick position changes
const BRACE_NO = new Set(['trip', 'stagger', 'shove', 'block', 'tackle', 'tackle_dive', 'falling', 'down', 'getup', 'hitstick', 'stiffarm', 'truck', 'smother', 'slide', 'dive', 'stumble']);
let FALL = null; // fall direction of the player being posed (set by drawPlayer)
let PICKH = 1; // how high the intercepted ball was (0 = chest height or lower, 1 = well overhead)
let TSTYLE = null;
const TSTYLE_RENDER = Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, v.render]));
const HS = (t) => (t < 0.055 ? t * 0.2 : 0.011 + (t - 0.055)); // impact freeze: the hit lands, the first 55 ms barely move, then it goes
let IMP = null; // the hit on the player being posed (PlayerRenderer.impactFor): { power 0..1, front, right, style }
let KICKKIND = null; // the kick type for the kick pose (kickoff | punt | fg)
// Cap fit on the MakeHuman skull (helmet space `hg`: the skull centre): crown radii, height, brim width / length / tilt.
// A sideline headset (PG6) in the skull frame, yards: a band over the cap from ear to ear, two ear cups, a mic boom to the mouth.
function headsetGeometry() {
  const cup = (x) => new THREE.CylinderGeometry(0.032, 0.032, 0.024, 14).rotateZ(Math.PI / 2).translate(x, 0, 0);
  const band = new THREE.TorusGeometry(0.109, 0.006, 6, 24, Math.PI);
  const a = new THREE.Vector3(0.117, -0.005, 0.015), b = new THREE.Vector3(0.045, -0.085, 0.105), d = b.clone().sub(a);
  const boom = new THREE.CylinderGeometry(0.0035, 0.0035, d.length(), 6).translate(0, d.length() / 2, 0);
  boom.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(a.x, a.y, a.z);
  const mic = new THREE.SphereGeometry(0.011, 8, 6).translate(b.x, b.y, b.z);
  return mergeGeometries([cup(0.109), cup(-0.109), band, boom, mic].map((g) => g.toNonIndexed()));
}
const CAP = { y: 0.02, z: -0.014, rx: 0.1, ry: 0.097, rz: 0.156, bz: 0.144, bw: 0.088, bl: 0.09, tilt: 0.2 }; // worn up off the eyes (it sat on the nose bridge: faces read blank) // the tackler's style for this tackle (PlayerRenderer.tackleStyle): form | low | drag | shoulder
/**
 * The wind-up before a kick (render only): the sim launches the ball the moment the kick starts, so the last steps of the
 * approach carry the kicking leg back, the plant and the arms out. Kickoff: by the distance to the ball on the tee; field
 * goal: to the holder; punt: the punter holds the ball out in both hands, then drops it and draws the leg back.
 */
function kickWindup(p, sim, pose) {
  const k = sim?.kick;
  if (sim && snapperPose(p, sim, pose)) return;
  if (!k || k.launched || p.task?.type !== 'kicker' || p.state !== 'active') return;
  let w = 0, punt = false, ko = false, d = 9;
  if (k.type === 'kickoff') { const b = sim.ball; d = Math.hypot(b.x - p.x, b.z - p.z); w = 1 - Math.min(1, Math.max(0, (d - 0.4) / 1.6)); ko = true; }
  else if (k.type === 'fg') { const h = sim.bySlot?.(sim.offIdx, 'H'); if (h && sim.ball.carrier === h.id) w = 1 - Math.min(1, Math.max(0, (Math.hypot(h.x - p.x, h.z - p.z) - 0.6) / 1.4)); }
  else if (k.type === 'punt' && sim.ball.carrier === p.id) { punt = true; w = Math.min(1, (k.heldT || 0) / 0.9); }
  if (ko && d < 3.4 && d >= 0.4) {
    // M1: the run-up. Short quick strides, then the long last one: the plant foot (left) reaches out beside the ball, the
    // kicking leg trails, the chest leans back and the arms open. `ph` = 0 at 3.4 yd out, 1 on the tee.
    const ph = 1 - (d - 0.4) / 3.0, st = Math.sin(ph * Math.PI * 3.2) * (1 - ph) * 0.5;
    const longK = Math.max(0, (ph - 0.62) / 0.38), le = longK * longK * (3 - 2 * longK);
    pose.legs[0].hip += st * 0.5 + (1.0 - st * 0.5 - pose.legs[0].hip) * le * 0.6; pose.legs[0].knee += (0.25 - pose.legs[0].knee) * le;
    pose.legs[1].hip += -st * 0.5 + (-0.55 - pose.legs[1].hip) * le; pose.legs[1].knee += (1.25 - pose.legs[1].knee) * le;
    pose.lean += (-0.12 - pose.lean) * le; pose.crouch -= 0.07 * le;
    pose.arms[0].out += (1.0 - pose.arms[0].out) * le; pose.arms[0].pitch += (0.35 - pose.arms[0].pitch) * le;
    pose.arms[1].pitch += (0.9 - pose.arms[1].pitch) * le; pose.arms[1].out += (0.2 - pose.arms[1].out) * le;
    pose.head += (0.3 - pose.head) * le;
    pose.noGait = pose.noGait || le > 0.15;
    return;
  }
  if (w <= 0) return;
  const e = w * w * (3 - 2 * w), mix = (a, b) => a + (b - a) * e;
  if (punt) { // M2: two steps (left, then right) with the ball held out over the kicking leg, then the leg draws back
    const h = k.heldT || 0, bump = (a, z) => (h > a && h < z ? Math.sin(((h - a) / (z - a)) * Math.PI) : 0);
    pose.arms[0].pitch = mix(pose.arms[0].pitch, 1.35); pose.arms[1].pitch = mix(pose.arms[1].pitch, 1.35);
    pose.arms[0].elbow = mix(pose.arms[0].elbow, 0.35); pose.arms[1].elbow = mix(pose.arms[1].elbow, 0.35);
    pose.arms[0].out = mix(pose.arms[0].out, -0.15); pose.arms[1].out = mix(pose.arms[1].out, -0.15);
    const rel = Math.max(0, Math.min(1, (h - 0.92) / 0.14)); // hands open as the ball goes
    if (rel > 0) { pose.arms[0].out += 0.35 * rel; pose.arms[1].out -= 0.35 * rel; pose.arms[0].pitch -= 0.25 * rel; pose.arms[1].pitch -= 0.25 * rel; }
    const s1 = bump(0.05, 0.45), s2 = bump(0.45, 0.8);
    pose.legs[0].hip = 0.15 + 0.5 * s1; pose.legs[0].knee = 0.25 + 0.35 * s1;
    pose.legs[1].hip = 0.1 + 0.55 * s2; pose.legs[1].knee = 0.3 + 0.4 * s2;
    pose.noGait = true;
    const back = Math.max(0, (w - 0.9) / 0.1);
    pose.legs[1].hip = pose.legs[1].hip + (-0.5 - pose.legs[1].hip) * back; pose.legs[1].knee = pose.legs[1].knee + (1.2 - pose.legs[1].knee) * back;
    pose.legs[0].hip = pose.legs[0].hip + (0.3 - pose.legs[0].hip) * back;
    pose.lean = mix(pose.lean, 0.05); pose.head = mix(pose.head, 0.3);
  } else { // last stride: plant leg forward, kicking leg cocked back, opposite arm out
    pose.legs[0].hip = mix(pose.legs[0].hip, 0.35); pose.legs[0].knee = mix(pose.legs[0].knee, 0.4);
    pose.legs[1].hip = mix(pose.legs[1].hip, -0.75); pose.legs[1].knee = mix(pose.legs[1].knee, 1.5);
    pose.arms[0].pitch = mix(pose.arms[0].pitch, 0.3); pose.arms[0].out = mix(pose.arms[0].out, 0.9);
    pose.lean = mix(pose.lean, -0.05); pose.head = mix(pose.head, 0.3);
    pose.noGait = pose.noGait || e > 0.6;
  }
}

/**
 * M4: the long snapper (the offense's C on a punt / field goal): bent over the ball with his head down, looking back between
 * his legs; at the snap the ball goes back through them (arms swing back, the head stays down), then he comes up to block.
 * Returns true when it set the pose.
 */
function snapperPose(p, sim, pose) {
  const t = sim.offPlay?.type;
  if ((t !== 'punt' && t !== 'fg') || p.team !== sim.offIdx || p.slot !== 'C' || p.state !== 'active') return false;
  const b = sim.ball;
  const snapping = b.state === 'snap' && b.from && Math.hypot(b.from.x - p.x, b.from.z - p.z) < 1.2 && b.t < 0.5;
  if (!(sim.state === 'presnap' || snapping)) return false;
  pose.crouch = -0.34; pose.lean = 1.28; pose.head = 0.95; // eyes down and back, between the knees
  pose.legs[0].hip = pose.legs[1].hip = 0.95; pose.legs[0].knee = pose.legs[1].knee = 1.4; pose.legs[0].out = pose.legs[1].out = 0.34;
  pose.noGait = true;
  const u = snapping ? Math.min(1, b.t / 0.28) : 0, up = snapping ? Math.max(0, (b.t - 0.28) / 0.22) : 0, e = u * u * (3 - 2 * u);
  for (const a of pose.arms) { a.pitch = 1.5 - 1.55 * e + 1.0 * up; a.elbow = 0.1 + 0.15 * e; a.out = 0.08; }
  pose.head += -0.25 * up; pose.lean -= 0.4 * up;
  return true;
}

/** The holder on a field goal / PAT kneels from the set until the kick (render-only; standing still, so not while jogging to the line). */
function holdingKick(p, sim) {
  if (!sim || p.slot !== 'H' || p.team !== sim.offIdx || (sim.offPlay?.type !== 'fg' && !(sim.offPlay?.fake === 'fg' && sim.state === 'presnap'))) return false; // R16: a fake FG kneels like the real one until the snap, then he's up
  if (sim.state === 'presnap' && Math.hypot(p.vx || 0, p.vz || 0) > 0.6) return false;
  const b = sim.ball;
  // TD5: still down on the knee a beat after the kick, while he hasn't started to move
  const k = sim.kick, after = k?.type === 'fg' && k.launched && sim.t - (k.launchT ?? sim.t) < 0.4 && Math.hypot(p.vx || 0, p.vz || 0) < 1;
  return sim.state === 'presnap' || b.state === 'snap' || (b.state === 'held' && b.carrier === p.id) || after;
}

// ---- Pre-snap stances (UPDATE 5.0) ----
// Keyed to the position and where he lined up, never to the play call (2 players share a screen: no tells).
// Angles: lean bends the chest forward from the lower spine (the pelvis stays upright), so an arm points straight
// down at pitch ≈ lean; leg `hip` swings the thigh forward from the upright pelvis; crouch lowers the hips.
const OL_POS = new Set(['T', 'G', 'C']);
const stanceLoc = (p, sim) => (sim && sim.toLocal ? sim.toLocal(p.x, p.z) : { down: 0, lat: 0 });
const breathe = (time, p) => Math.sin(time * 1.6 + p.id * 0.7) * 0.012; // a little life while he waits

/** Two-point rush stance (edge rusher on the line): staggered, outside foot back, hips sunk, hands up. */
function twoPointEdge(pose, L) {
  const out = L.lat > 0 ? 0 : 1; // the outside foot drops
  pose.crouch = -0.26; pose.lean = 0.85; pose.head = -0.6;
  pose.legs[1 - out].hip = 0.85; pose.legs[1 - out].knee = 1.15; pose.legs[out].hip = 0.2; pose.legs[out].knee = 0.95;
  pose.legs[0].out = pose.legs[1].out = 0.16;
  pose.arms[0].pitch = pose.arms[1].pitch = 1.05; pose.arms[0].elbow = pose.arms[1].elbow = 1.35;
  pose.arms[0].out = pose.arms[1].out = -0.05;
}

/** Three- (and four-) point stances: linemen, inline tight ends. */
function stance3(pose, p, sim, time) {
  const L = stanceLoc(p, sim);
  const front = L.lat > 0 ? 1 : 0, back = 1 - front; // the outside foot is back (a right tackle drops his right foot)
  const hand = L.lat > 0 ? 1 : 0; // the down hand is on the side of the back foot
  if (p.pos === 'C' || p.slot === 'C') {
    // Center: feet square and wide, hips high, both hands on the ball (the snap hand reaching furthest).
    pose.crouch = -0.36; pose.lean = 1.2; pose.head = -0.75;
    pose.legs[0].hip = pose.legs[1].hip = 0.95; pose.legs[0].knee = pose.legs[1].knee = 1.45;
    pose.legs[0].out = pose.legs[1].out = 0.32;
    pose.arms[1].pitch = 1.5; pose.arms[1].elbow = 0.05; pose.arms[1].out = 0.02;
    pose.arms[0].pitch = 1.3; pose.arms[0].elbow = 0.5; pose.arms[0].out = 0.08;
    pose.arms[1].twist = 0.5; pose.arms[0].twist = -0.25; // AB10: snap hand turned over the laces, the off hand along the side (fingers are part of the rigid glove)
    pose.rootY = breathe(time, p);
    return;
  }
  const dl = p.side === 'D';
  if (dl && p.pos === 'DE' && p.id % 4 === 0) { twoPointEdge(pose, L); return; } // AE1: some ends stand up in a two-point stance
  if (dl && (p.pos === 'DT' || p.slot === 'NT') && Math.abs(L.lat) < 0.8 && L.down > -2.5) {
    // AE9: a nose tackle over the center: square two-gap stance, feet wide and even, hands up on the center's pads
    pose.crouch = -0.3; pose.lean = 1.05; pose.head = -0.8;
    pose.legs[0].hip = pose.legs[1].hip = 0.95; pose.legs[0].knee = pose.legs[1].knee = 1.45; pose.legs[0].out = pose.legs[1].out = 0.34;
    for (const a of pose.arms) { a.pitch = 1.35; a.elbow = 0.55; a.out = 0.1; }
    pose.rootY = breathe(time, p);
    return;
  }
  const four = dl && (p.slot === 'NT' || (p.pos === 'DT' && (p.id % 3) === 0)); // some interior linemen get in a four-point
  // Offensive linemen sit back a little (they may pass set), defensive linemen load up with the hips above the shoulders.
  pose.crouch = dl ? -0.33 : -0.37;
  pose.lean = dl ? 1.3 : 1.12;
  pose.head = dl ? -0.95 : -0.85; // eyes up at the man across from him
  pose.legs[front].hip = dl ? 1.05 : 1.0; pose.legs[front].knee = dl ? 1.5 : 1.6;
  pose.legs[back].hip = dl ? 0.55 : 0.62; pose.legs[back].knee = dl ? 1.35 : 1.4;
  pose.legs[0].out = pose.legs[1].out = dl ? 0.24 : 0.2;
  // The down hand: straight arm to the turf just inside the front foot; the other forearm rests on his thigh.
  pose.arms[hand].pitch = pose.lean + 0.12; pose.arms[hand].elbow = 0.06; pose.arms[hand].out = 0.06;
  if (four) {
    pose.arms[1 - hand].pitch = pose.lean + 0.12; pose.arms[1 - hand].elbow = 0.06; pose.arms[1 - hand].out = 0.06;
    pose.crouch -= 0.03; pose.lean += 0.08;
  } else {
    pose.arms[1 - hand].pitch = 0.62; pose.arms[1 - hand].elbow = 1.55; pose.arms[1 - hand].out = 0.12;
  }
  pose.rootY = breathe(time, p);
  if (dl && sim?.state === 'presnap') {
    pose.rootY += Math.max(0, Math.sin(time * 0.9 + p.id)) * 0.01; // coiled, rocking
    // D8: just set, he shifts his weight (a roll over the hips, the hand and feet adjusting) and settles over ~1.6 s into the stance.
    const at = Math.max(0, p.animT || 0), shift = Math.exp(-at * 1.5);
    pose.rootRoll += Math.sin(at * 4.2 + p.id) * 0.05 * shift;
    pose.legs[front].hip += Math.sin(at * 5 + p.id * 0.7) * 0.07 * shift;
    pose.legs[back].knee += Math.sin(at * 3.6 + p.id) * 0.1 * shift;
    if (!four) pose.arms[1 - hand].elbow += Math.sin(at * 4 + p.id * 2) * 0.12 * shift; // the free hand finds his thigh
    pose.head += Math.sin(at * 2.4 + p.id) * 0.06 * shift;
  }
}

/** Two-point stances by position. Returns false to fall back to the generic stance. */
function stance2(pose, p, sim, time) {
  const L = stanceLoc(p, sim);
  const front = L.lat > 0 ? 0 : 1, back = 1 - front; // receivers: inside foot up
  const presnap = sim?.state === 'presnap';
  if (p.side !== 'D' && (p.pos === 'WR' || (p.pos === 'TE' && Math.abs(L.lat) > 5))) {
    // Receiver: staggered sprinter's stance, weight on the front foot, front arm cocked, back hand loose.
    pose.crouch = -0.16; pose.lean = 0.62; pose.head = -0.45;
    pose.legs[front].hip = 0.62; pose.legs[front].knee = 0.85;
    pose.legs[back].hip = -0.28; pose.legs[back].knee = 0.55;
    pose.legs[0].out = pose.legs[1].out = 0.06;
    pose.arms[back].pitch = 0.95; pose.arms[back].elbow = 1.45; // opposite arm to the front foot
    pose.arms[front].pitch = -0.25; pose.arms[front].elbow = 1.1;
    pose.rootY = breathe(time, p) * 0.5;
    return true;
  }
  if (p.side !== 'D' && (p.pos === 'HB' || p.pos === 'FB')) {
    // Back: square, hands resting on the thighs just above the knees, eyes up.
    pose.crouch = -0.2; pose.lean = 0.78; pose.head = -0.55;
    pose.legs[0].hip = pose.legs[1].hip = 0.62; pose.legs[0].knee = pose.legs[1].knee = 0.92;
    pose.legs[0].out = pose.legs[1].out = 0.16;
    pose.arms[0].pitch = pose.arms[1].pitch = 0.88; pose.arms[0].elbow = pose.arms[1].elbow = 0.32;
    pose.arms[0].out = pose.arms[1].out = 0.16;
    pose.rootY = breathe(time, p) * 0.5;
    return true;
  }
  if (p.side === 'D' && p.pos === 'CB') {
    // Corner: low, staggered, weight forward, hands loose in front, eyes in on the receiver / quarterback.
    pose.crouch = -0.24; pose.lean = 0.72; pose.head = -0.5;
    pose.legs[0].hip = 0.78; pose.legs[0].knee = 1.05; pose.legs[1].hip = 0.15; pose.legs[1].knee = 0.85;
    pose.legs[0].out = pose.legs[1].out = 0.12;
    pose.arms[0].pitch = pose.arms[1].pitch = 0.75; pose.arms[0].elbow = pose.arms[1].elbow = 0.9;
    pose.arms[0].out = pose.arms[1].out = 0.08;
    pose.rootY = presnap ? Math.abs(Math.sin(time * 2.4 + p.id)) * 0.02 : 0; // feet alive
    return true;
  }
  if (p.side === 'D' && (p.pos === 'OLB' || p.pos === 'MLB')) {
    const edge = p.pos === 'OLB' && Math.abs(L.lat) > 3.5 && Math.abs(L.down) < 2; // a standing edge rusher on the line
    if (edge && p.id % 3 === 0 && sim?.state === 'presnap') { stance3(pose, p, sim, time); return true; } // AE1: some edge backers put a hand down
    if (edge) { twoPointEdge(pose, L); return true; }
    // Linebacker: square, hips down, hands up in front ready to take on a block, reading the backfield.
    pose.crouch = -0.22; pose.lean = 0.7; pose.head = -0.5;
    pose.legs[0].hip = pose.legs[1].hip = 0.7; pose.legs[0].knee = pose.legs[1].knee = 1.0;
    pose.legs[0].out = pose.legs[1].out = 0.22;
    pose.arms[0].pitch = pose.arms[1].pitch = 0.9; pose.arms[0].elbow = pose.arms[1].elbow = 1.2;
    pose.arms[0].out = pose.arms[1].out = 0.02;
    if (presnap) {
      const ph = time * 1.7 + p.id * 1.3;
      pose.rootY = Math.abs(Math.sin(ph * 2.2)) * 0.025;
      if (p.pos !== 'MLB' && (ph % 6) < 0.9) { pose.arms[1].pitch = 1.6; pose.arms[1].elbow = 0.1; pose.arms[1].out = Math.sin(p.id) * 0.5; pose.lean = 0.35; pose.head = -0.05; }
      defLineIdle(pose, p, sim, time);
    }
    return true;
  }
  if (p.side === 'D' && (p.pos === 'FS' || p.pos === 'SS')) {
    // Safety: taller, hands on the knees between looks, weight on the balls of his feet.
    pose.crouch = -0.14; pose.lean = 0.62; pose.head = -0.5;
    pose.legs[0].hip = 0.55; pose.legs[0].knee = 0.75; pose.legs[1].hip = 0.3; pose.legs[1].knee = 0.65;
    pose.legs[0].out = pose.legs[1].out = 0.16;
    pose.arms[0].pitch = pose.arms[1].pitch = 0.72; pose.arms[0].elbow = pose.arms[1].elbow = 0.35;
    pose.arms[0].out = pose.arms[1].out = 0.18;
    if (presnap && ((time * 1.7 + p.id * 1.3) % 6) < 0.9) { pose.arms[1].pitch = 1.6; pose.arms[1].elbow = 0.1; pose.arms[1].out = Math.sin(p.id) * 0.5; pose.lean = 0.25; pose.head = 0; }
    defLineIdle(pose, p, sim, time);
    return true;
  }
  return false;
}

/** Hands never freeze at the line (the user, Dec 3): small, out-of-step movements of each forearm while waiting for the snap. */
// Feet on the turf (Dec 3, the user: "the cleats are in the ground"): forward kinematics of each leg in the side plane (the same
// chain as drawPlayer's leg bones: hip rotX(-hip), knee rotX(knee), ankle) to the heel and the toe of the sole; the whole body
// moves up when either is under the turf, and down a little when a standing pose floats. Not for jumps, dives, falls or kicks.
const GROUND_SKIP = new Set(['sit', 'cel_slide', 'falling', 'tackle', 'tackle_dive', 'down', 'dive', 'slide', 'smother', 'hurdle', 'goalleap', 'pick', 'kick', 'celebrate', 'getup', 'kneel', 'tend', 'hold', 'juke', 'spin']);
const GROUND_PULL = new Set(['idle', 'stance2', 'stance3', 'stance_qb', 'huddle', 'huddle_stand', 'callplay', 'callsignal', 'passset', 'block', 'shuffle', 'walk_hips', 'tired', 'clap', 'helpup', 'hi5', 'chestbump', 'slap', 'frustrated', 'playsheet', 'assist', 'hobble', 'coinflip', 'coinwait']);
function groundFeet(pose, p, sole) {
  if (!sole || GROUND_SKIP.has(p.anim) || Math.abs(pose.rootPitch) > 0.25 || p.state === 'down' || p.state === 'tackled') return;
  const B = BIND, kz = B.kneeZ ?? 0, fz = (B.footZ ?? 0.06) - kz, ankH = B.hipH - B.thigh - B.shin - 0.01;
  let low = Infinity;
  for (const l of pose.legs) {
    const co = Math.cos(l.out || 0);
    // hip frame angle a1 = -hip; knee at a1 of (0, -thigh, kz)
    let a = -l.hip, y = -B.thigh * Math.cos(a) - kz * Math.sin(a);
    a += l.knee; y += (-(B.shin + 0.01)) * Math.cos(a) - fz * Math.sin(a);
    a += Math.max(-0.9, Math.min(0.5, -l.knee + l.hip * (l.flat ?? 0.6)));
    for (const z of [sole.heel, sole.toe]) low = Math.min(low, (y + (-ankH) * Math.cos(a) - z * Math.sin(a)) * co + (1 - co) * 0);
  }
  const ground = B.hipH + pose.crouch + pose.rootY + low; // height of the lowest sole point
  if (typeof window !== 'undefined' && window.__gfDbg) window.__gfDbg.push([p.anim, +ground.toFixed(3)]);
  if (ground < 0) pose.rootY -= ground;
  else if (GROUND_PULL.has(p.anim) && ground < 0.08) pose.rootY -= ground;
}

let ONFIELD = true; // drawPlayer: this instance is one of the 22 (not an official / coach / bench player)
let GAIT_PH = -1; // drawPlayer: this instance's stride phase (0 / 0.5 = a foot coming down), -1 when not striding
function presnapHands(pose, p, sim, time) {
  if (sim?.state !== 'presnap' || !ONFIELD) return;
  const hp = time * 2.4 + p.id * 2.1;
  for (const [k, a] of pose.arms.entries()) {
    a.elbow += Math.sin(hp * (1 + 0.3 * k) + k * 2) * 0.14;
    a.pitch += Math.sin(hp * 0.7 + k * 1.4) * 0.07;
  }
}

// Throw variety (D2, render only, read from the passer's motion and the nearest rusher when the throw starts, then kept):
//   run  - on the move (> ~3 yd/s): shoulders stay square to the target, no planted stride, the legs keep running under the arm.
//   fade - backing away or a man on top of him: weight on the back foot, leaning away, the front leg kicked out, short follow-through.
//   side - a rusher within ~1.2 yd in front: the arm comes through low and wide (a side-arm slot) with the body tilted away.
const _tv = new WeakMap();
function throwStyle(p, sim, t) {
  let st = _tv.get(p);
  if (st && t > 0.05 && st.id === p.id) return st;
  const sp = Math.hypot(p.vx || 0, p.vz || 0), fx = Math.cos(p.facing), fz = Math.sin(p.facing);
  const along = sp > 0.3 ? (p.vx * fx + p.vz * fz) / sp : 0;
  let near = 99, front = 0;
  for (const q of sim?.players || []) {
    if (q.team === p.team || q.state === 'down' || q.state === 'tackled' || q.side !== 'D') continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
    if (d < near) { near = d; front = (dx * fx + dz * fz) / (d || 1); }
  }
  const run = Math.max(0, Math.min(1, (sp - 3) / 2.5));
  const back = Math.max(0, Math.min(1, (-along * sp - 1) / 2));
  const close = near < 2.2 ? Math.max(0, Math.min(1, (2.2 - near) / 1.2)) : 0;
  const side = near < 1.2 && front > 0.3 ? Math.min(1, (1.2 - near) / 0.4 + 0.4) : 0;
  const fade = Math.max(back, close * (1 - side) * 0.8);
  st = { id: p.id, run: run * (1 - fade * 0.7), fade, side };
  _tv.set(p, st);
  return st;
}
function throwVariety(pose, p, sim, t, e, fol, sw, cyc) {
  if (!sim) return;
  const { run, fade, side } = throwStyle(p, sim, t);
  const mix = (a, b, k) => a + (b - a) * k;
  if (run > 0) {
    pose.twist *= 1 - 0.6 * run; // shoulders stay square to the target
    const amp = 0.8 * Math.min(1, run + 0.2), drive = (x) => (x > 0 ? x * 1.25 : x * 0.75) * amp;
    pose.legs[0].hip = mix(pose.legs[0].hip, drive(sw), run); pose.legs[1].hip = mix(pose.legs[1].hip, drive(-sw), run);
    pose.legs[0].knee = mix(pose.legs[0].knee, 0.25 + Math.max(0, -Math.cos(cyc)) * amp * 1.75, run);
    pose.legs[1].knee = mix(pose.legs[1].knee, 0.25 + Math.max(0, Math.cos(cyc)) * amp * 1.75, run);
    pose.arms[0].pitch = mix(pose.arms[0].pitch, 0.5 - sw * 0.5, run * 0.7); // the off arm pumps instead of pointing
    pose.lean = mix(pose.lean, 0.2 + 0.1 * e, run);
    pose.rootY += Math.abs(Math.cos(cyc)) * 0.05 * run;
  }
  if (fade > 0) {
    pose.lean = mix(pose.lean, -0.2 + 0.1 * (1 - e), fade); // away from the target, falling back
    pose.crouch -= 0.07 * fade;
    pose.legs[0].hip = mix(pose.legs[0].hip, 0.95, fade); pose.legs[0].knee = mix(pose.legs[0].knee, 0.9, fade); // front leg kicked out, no stride
    pose.legs[1].hip = mix(pose.legs[1].hip, -0.35, fade); pose.legs[1].knee = mix(pose.legs[1].knee, 0.75, fade); // weight on the back foot
    pose.arms[1].pitch -= 0.5 * fol * fade; // the arm falls off short
    pose.head = mix(pose.head, -0.3, fade);
  }
  if (sim.ball?.kind === 'throwaway' && sim.ball.thrower === p.id) { // AD3: a flat fling, the arm stops short, no follow-through look
    const k = Math.min(1, t / 0.1), a = pose.arms[1];
    a.pitch = mix(a.pitch, 1.55 + 0.1 * e, k); a.elbow = mix(a.elbow, 0.9 - 0.4 * e, k); a.out = mix(a.out, 0.5, k);
    pose.lean = mix(pose.lean, 0.05, k); pose.head = mix(pose.head, 0.1, k); pose.twist *= 1 - 0.4 * k; // eyes off the target
  }
  if (side > 0) {
    const a = pose.arms[1], k = side * (1 - fol * 0.6);
    a.pitch = mix(a.pitch, 1.5 - 0.35 * fol, k); a.out = mix(a.out, 1.35, k); a.elbow = mix(a.elbow, 0.5, k);
    pose.twist += 0.3 * e * side;
    pose.rootRoll += 0.22 * side * e; pose.lean *= 1 - 0.4 * side;
    pose.crouch -= 0.05 * side;
  }
}

/** Release off the line (D3, render only): in the first ~0.6 s of a route against a defender within ~1.5 yd, the receiver
 *  chops the near hand down across the corner's reach while the other arm rips through, with a hip turn away. */
function releaseMove(pose, p, sim) {
  if (!sim || sim.state !== 'live' || p.side === 'D' || p.task?.type !== 'route' || typeof sim.t !== 'number' || sim.t > 0.62) return;
  let q = null, best = 1.5;
  for (const o of sim.players) {
    if (o.team === p.team || o.state === 'down' || o.state === 'tackled') continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < best) { best = d; q = o; }
  }
  if (!q) return;
  const near = Math.max(0, Math.min(1, (1.5 - best) / 0.7 + 0.35));
  const k = near * Math.sin(Math.PI * Math.min(1, sim.t / 0.62)) ** 0.7; // in and out over the release
  const s = sideOf(p, q.x, q.z), a = pose.arms[s], o = pose.arms[1 - s];
  const beat = 0.5 + 0.5 * Math.sin(sim.t * 17); // the chop pumps
  const mixp = (c, key, v, w) => { c[key] = c[key] + (v - c[key]) * w; };
  mixp(a, 'pitch', 1.3 + 0.35 * beat, k); mixp(a, 'elbow', 0.7, k); mixp(a, 'out', -0.45, k); // near hand chops down across the corner's reach
  mixp(o, 'pitch', 2.05, k); mixp(o, 'elbow', 0.9, k); mixp(o, 'out', 0.55, k); // far arm rips up and through
  const away = s === 1 ? 1 : -1;
  pose.twist += away * 0.45 * k; pose.rootRoll = (pose.rootRoll || 0) - away * 0.12 * k; // hips turn off him, shoulder drops in
  pose.lean += 0.12 * k; pose.crouch -= 0.04 * k; pose.headYaw = (pose.headYaw || 0) + away * 0.2 * k;
  pose.carryArm = 2; // the mocap sprint arms leave this beat alone
}

// Smooth 0..1..0 bump over [a, b] (zero outside).
function bump(t, a, b) { return t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI) ** 2; }

/**
 * Idle at the line (D8, render only, from the presnap state): a defender shifts his weight (a slow roll over the hips with the knees
 * trading bend), safeties rock side to side a little more, the middle linebacker now and then throws an arm out toward the offense
 * and turns his head along it ("Mike is 54!"). Called on top of a stance2 pose, only while sim.state is presnap.
 */
function defLineIdle(pose, p, sim, time) {
  if (sim?.state !== 'presnap' || !ONFIELD || p.side !== 'D') return;
  const ph = time * 1.3 + p.id * 1.9;
  const safety = p.pos === 'FS' || p.pos === 'SS', mike = p.pos === 'MLB';
  const sway = Math.sin(ph) * (safety ? 0.07 : 0.045);
  pose.rootRoll += sway; pose.twist += Math.sin(ph * 0.5 + 1) * 0.05;
  pose.legs[0].knee += sway * 2.4; pose.legs[1].knee -= sway * 2.4; // the bent knee follows the weight
  pose.legs[0].out += Math.max(0, -sway) * 1.5; pose.legs[1].out += Math.max(0, sway) * 1.5;
  if (mike) {
    const w = (time * 0.8 + p.id * 0.9) % 5.5, k = bump(w, 0.1, 2.2); // a call out about every 5 s, ~2 s long
    if (k > 0) {
      const sweep = Math.sin(w * 2.6);
      pose.arms[1].pitch += (1.75 - pose.arms[1].pitch) * k; pose.arms[1].elbow *= 1 - k * 0.95; pose.arms[1].out += (0.12 + sweep * 0.3 - pose.arms[1].out) * k;
      pose.arms[0].pitch += (0.5 - pose.arms[0].pitch) * k * 0.6; pose.arms[0].elbow += (1.0 - pose.arms[0].elbow) * k * 0.6; // the other hand on his thigh
      pose.lean = Math.max(0.3, pose.lean - 0.3 * k); pose.head = -0.2 * k + pose.head * (1 - k);
      pose.headYaw = (pose.headYaw || 0) + sweep * 0.6 * k;
    }
  }
}

/** Pass-set kick-slide (render only): null unless a lineman is pass blocking in the first KS_T s after the snap. Tackles kick the most,
 *  guards less, the center barely; the outside foot is the left leg for LT / LG, the right for RT / RG (the center alternates by id). */
const KS_T = 0.62;
function kickSlide(p, sim) {
  if (!sim || sim.state !== 'live' || typeof sim.t !== 'number' || sim.t > KS_T || p.side !== 'O') return null;
  const k = { LT: 1, RT: 1, LG: 0.6, RG: 0.6, C: 0.3 }[p.slot];
  if (!k) return null;
  const t = sim.t;
  const out = p.slot === 'LT' || p.slot === 'LG' ? 0 : p.slot === 'C' ? (p.id || 0) % 2 : 1;
  const w = Math.min(1, (KS_T - t) / 0.12); // fades back into the normal set
  return { out, k, w, a: bump(t, 0, 0.3), b: bump(t, 0.12, 0.5), punch: bump(t, 0.28, 0.62) };
}

/** 0..1 explosion out of the stance for a defender who is rushing, strongest at the snap (render only). */
function getOff(p, sim) {
  if (!sim || sim.state !== 'live' || typeof sim.t !== 'number' || sim.t > 0.35) return 0;
  const dl = p.side === 'D' ? (['LE', 'RE', 'LDT', 'RDT', 'DT', 'NT'].includes(p.slot) || p.task?.type === 'rush') : p.pos !== 'QB'; // offense: run blockers / routes, lighter
  if (!dl) return 0;
  const k = sim.t / 0.35;
  // GD5: on the goal line (los inside the 3) both lines fire out at full pad level.
  const gl = typeof sim.losX === 'number' && 50 - sim.losX * (sim.dir || 1) < 3;
  return Math.min(1, sim.t / 0.04) * (1 - k * k) * (p.side === 'D' || gl ? 1 : 0.7) * (gl ? 1.3 : 1);
}

// The QB's cadence (set each frame from the session by PlayerRenderer.update): time at the line, time to a CPU snap.
const CADENCE = { atLine: null, snapIn: null };

function computePose(p, time, sim) {
  const sp = Math.hypot(p.vx, p.vz);
  const run = Math.min(1, sp / 8);
  const cyc = p.cycle;
  const sw = Math.sin(cyc);
  const pose = {
    rootY: 0, rootPitch: 0, rootRoll: 0, rootYaw: 0, crouch: 0, lean: 0.08 + run * 0.3, twist: 0, head: 0,
    arms: [{ pitch: 0, out: 0.24, elbow: 0.4 }, { pitch: 0, out: 0.24, elbow: 0.4 }], // arms hang clear of the pads
    legs: [{ hip: 0, knee: 0.05 }, { hip: 0, knee: 0.05 }],
  };
  const t = p.animT;
  const runLegs = (amp) => {
    // Sprint mechanics: the thigh drives further forward than back, the knee folds through the swing,
    // arms pump opposite the legs with the hands coming up, shoulders counter-rotate, two bounces per cycle.
    const drive = (x) => (x > 0 ? x * 1.25 : x * 0.75) * amp;
    pose.legs[0].hip = drive(sw); pose.legs[1].hip = drive(-sw);
    pose.legs[0].knee = 0.25 + Math.max(0, -Math.cos(cyc)) * amp * 1.75;
    pose.legs[1].knee = 0.25 + Math.max(0, Math.cos(cyc)) * amp * 1.75;
    pose.arms[0].pitch = -sw * amp * 1.15 + 0.15 * amp; pose.arms[1].pitch = sw * amp * 1.15 + 0.15 * amp;
    pose.arms[0].elbow = 1.25 + Math.max(0, -sw) * 0.35 * amp; pose.arms[1].elbow = 1.25 + Math.max(0, sw) * 0.35 * amp;
    pose.twist = sw * 0.14 * amp;
    pose.rootY = Math.abs(Math.cos(cyc)) * 0.06 * amp;
    pose.crouch = -0.06 * amp;
    pose.head = -pose.lean * 0.55; // eyes up the field, not at the turf
  };
  switch (holdingKick(p, sim) ? 'hold' : p.anim) {
    case 'stance3':
      stance3(pose, p, sim, time);
      break;
    case 'stance2':
      if (stance2(pose, p, sim, time)) { presnapHands(pose, p, sim, time); break; }
      pose.crouch = -0.2; pose.lean = 0.5; pose.head = -0.35;
      pose.legs[0].hip = 0.6; pose.legs[0].knee = 0.9; pose.legs[1].hip = 0.15; pose.legs[1].knee = 0.6;
      pose.arms[0].pitch = 0.5; pose.arms[1].pitch = 0.5; pose.arms[0].elbow = pose.arms[1].elbow = 1.0;
      // Linebackers and safeties waiting on the snap: on their toes, and now and then pointing out a receiver.
      presnapHands(pose, p, sim, time);
      if (sim?.state === 'presnap' && p.side === 'D') {
        const ph = time * 1.7 + p.id * 1.3;
        pose.rootY = Math.abs(Math.sin(ph * 2.2)) * 0.03;
        for (const [k, a] of pose.arms.entries()) a.pitch += Math.sin(ph * 2.2 + k * Math.PI) * 0.08; // hands loose with the bounce
        if ((ph % 6) < 0.9 && ['MLB', 'OLB', 'FS', 'SS'].includes(p.pos)) { pose.arms[1].pitch = 1.6; pose.arms[1].elbow = 0.1; pose.arms[1].out = Math.sin(p.id) * 0.5; pose.lean = 0.25; pose.head = 0; }
      }
      break;
    case 'stance_qb': {
      const gun = sim && sim.toLocal(p.x, p.z).down < -2;
      // Reading the defense before the snap: his shoulders scan side to side; in the gun he points out the
      // middle linebacker now and then.
      const scan = sim?.state === 'presnap' ? time * 0.9 + p.id : 0;
      pose.crouch = gun ? -0.12 : -0.2; pose.lean = gun ? 0.35 : 0.55;
      pose.legs[0].hip = 0.35; pose.legs[0].knee = 0.6; pose.legs[1].hip = 0.35; pose.legs[1].knee = 0.6;
      pose.legs[0].out = pose.legs[1].out = 0.15;
      pose.arms[0].pitch = pose.arms[1].pitch = gun ? 0.6 : 1.1; pose.arms[0].elbow = pose.arms[1].elbow = gun ? 1.2 : 0.5;
      pose.arms[0].out = pose.arms[1].out = -0.1;
      if (scan) {
        pose.twist = Math.sin(scan) * (gun ? 0.3 : 0.1); // hands stay under center
        if (gun && (scan % 7) < 0.8) { pose.arms[1].pitch = 1.7; pose.arms[1].elbow = 0.05; pose.arms[1].out = 0.1; }
      }
      // Cadence (Dec 2026): right after the line is set he points out the middle linebacker ("Mike is 54!"); in the gun the
      // last half second before a CPU snap he lifts his heel and claps for the ball (the snap count everyone knows).
      if (sim?.state === 'presnap' && CADENCE.atLine != null) {
        const a = CADENCE.atLine - 3.3; // LINEUP_T (session.js) + 0.1: the team has just set
        if (a > 0 && a < 0.9) {
          const k = Math.sin((a / 0.9) * Math.PI);
          pose.arms[1].pitch += (1.65 - pose.arms[1].pitch) * k; pose.arms[1].elbow *= 1 - k; pose.arms[1].out += (0.25 - pose.arms[1].out) * k;
          pose.twist *= 1 - k; pose.head = -0.1 * k;
        }
        const s = CADENCE.snapIn;
        if (gun && s != null && s > 0 && s < 0.6) {
          const k = Math.sin(((0.6 - s) / 0.6) * Math.PI); // up and down once
          pose.legs[1].hip += 0.4 * k; pose.legs[1].knee += 0.7 * k; // the heel kick
          const clap = Math.abs(Math.sin(((0.6 - s) / 0.6) * Math.PI * 2)); // hands meet twice
          for (const [i, arm] of pose.arms.entries()) { arm.pitch = 0.85; arm.elbow = 1.25; arm.out = -0.25 - 0.2 * (1 - clap) * (i ? 1 : 1); }
          pose.twist = 0;
        }
      }
      break;
    }
    case 'idle': {
      // Animation pass (Dec 3, the user: "the players' hands aside from the QB really don't move"): a live-play idle was half of
      // all frames (zone defenders settling, receivers sitting in a route, blockers waiting) with dead-still arms. Now: in a live
      // play an athletic ready stance whose hands keep working (reading, adjusting, a hand pointing a man out now and then);
      // between plays a relaxed stand that breathes and sways. Each player has his own rhythm (p.id).
      const live = sim?.state === 'live' && ONFIELD;
      const ph = time + (p.id ?? 0) * 0.77;
      if (live) {
        pose.crouch = -0.11 + Math.sin(ph * 3.1) * 0.012; pose.lean = 0.3; pose.head = -0.15;
        pose.legs[0].hip = pose.legs[1].hip = 0.32; pose.legs[0].knee = pose.legs[1].knee = 0.55;
        pose.legs[0].out = pose.legs[1].out = 0.14;
        // Upper arms stay near the body and the elbows do the work (raising the upper arm read as a zombie reach, the user):
        // defenders carry their hands at the chest, everyone else around the belt.
        const hi = p.side === 'D' ? 1 : 0;
        for (const [k, a] of pose.arms.entries()) {
          const q = ph * (2.1 + 0.4 * k) + k * 1.9;
          a.pitch = 0.08 + 0.05 * hi + Math.sin(q) * 0.14 + Math.sin(q * 2.7) * 0.04;
          a.elbow = 0.95 + 0.3 * hi + Math.sin(q * 1.3 + 0.6) * 0.3;
          a.out = 0.16 + Math.sin(q * 0.8) * 0.05;
        }
        // now and then one hand comes up to point or signal (defenders call out routes, receivers ask for the ball)
        const cyc = (ph * 0.55) % 5;
        if (cyc < 0.7) {
          const k = p.id % 2, e = Math.sin((cyc / 0.7) * Math.PI);
          const a = pose.arms[k];
          a.pitch += (1.45 - a.pitch) * e; a.elbow += (0.15 - a.elbow) * e; a.out += (0.35 - a.out) * e;
        }
        pose.rootY = Math.abs(Math.sin(ph * 4.2)) * 0.012; // on the balls of his feet
      } else {
        pose.lean = 0.12;
        const br = Math.sin(ph * 1.6); // breathing
        pose.rootY = br * 0.006; pose.head = br * 0.02;
        for (const [k, a] of pose.arms.entries()) {
          a.elbow = 0.3 + Math.sin(ph * 0.9 + k * 2) * 0.12;
          a.pitch = Math.sin(ph * 0.7 + k * 1.3) * 0.08;
          a.out = 0.24 + br * 0.03;
        }
      }
      break;
    }
    case 'passset':
      // Pass set: sitting down in a wide base (knees bent, chest up, not leaning over his feet), hands cocked at the chest
      // ready to punch, a short kick-slide when he moves and a little bounce while he waits.
      runLegs(Math.min(0.35, run * 0.45));
      pose.crouch = -0.2 + Math.sin(time * 7 + p.id) * 0.008; pose.lean = 0.24; pose.head = -0.12;
      pose.legs[0].out = pose.legs[1].out = 0.32;
      pose.legs[0].knee += 0.85; pose.legs[1].knee += 0.85;
      pose.legs[0].hip += 0.55; pose.legs[1].hip += 0.55;
      // Kick-slide (D5): the first ~0.6 s after the snap a pass-blocking lineman kicks his outside foot back and out, slides
      // the inside foot after it, hips low and square, and punches both hands at ~0.4 s before the loop re-fits them.
      const ks = kickSlide(p, sim);
      if (ks) {
        const o = ks.out, i = 1 - ks.out;
        pose.crouch -= 0.06 * ks.k * ks.w; pose.lean = 0.2; pose.twist *= 1 - ks.w; // square to the line, not turned
        pose.legs[o].hip -= 0.55 * ks.a * ks.k; pose.legs[o].knee += 0.25 * ks.a * ks.k; pose.legs[o].out += 0.4 * ks.a * ks.k;
        pose.legs[i].hip += 0.15 * ks.b * ks.k; pose.legs[i].out += 0.3 * ks.b * ks.k - 0.1 * ks.a * ks.k;
        pose.rootY += 0.012 * ks.a; // stays low through the slide
      }
      // hands cocked and punching: each hand fires out and resets on its own beat (the user: hands that move)
      for (const [k, a] of pose.arms.entries()) {
        const q = time * (4.3 + k * 0.7) + p.id * 1.3 + k * 2.4;
        let punch = Math.max(0, Math.sin(q)) ** 2;
        if (ks) punch = punch * (1 - ks.w) + ks.punch * ks.w; // both hands fire together at ~0.4 s
        // hands cocked at the chest (elbows in, forearms up), the punch extends them out and back
        a.pitch = 0.12 + 0.55 * punch + Math.sin(q * 0.5) * 0.04;
        a.elbow = 1.75 - 1.0 * punch;
        a.out = 0.05 + Math.sin(q * 0.7) * 0.04;
      }
      break;
    case 'block': {
      // Engaged (UPDATE 5.0): chest to chest, hands inside on the other man's pads, hips low, feet choppy. Who is winning
      // (engagement balance) shows: the winner sinks and drives with straight arms, the loser stands up, leans back on his
      // heels and his arms bend as he gets walked back.
      const e = p.engagement;
      const bal = e ? Math.max(-1, Math.min(1, (e.bal || 0) / 12)) : 0; // > 0: the defender is winning
      const win = e ? (e.d === p ? bal : -bal) : 0;
      runLegs(Math.min(0.5, run * 0.6));
      pose.legs[0].hip *= 0.6; pose.legs[1].hip *= 0.6;
      const chop = Math.sin(time * 11 + p.id) * 0.06; // short choppy steps in place
      pose.crouch = -0.24 - 0.06 * Math.max(0, win) + 0.08 * Math.max(0, -win);
      pose.lean = 0.62 + 0.25 * win;
      pose.head = -0.35 - 0.15 * win; // eyes up through the man in front
      pose.legs[0].out = pose.legs[1].out = 0.27;
      pose.legs[0].knee += 0.55 + chop; pose.legs[1].knee += 0.55 - chop;
      pose.legs[0].hip += 0.4 + chop * 0.5; pose.legs[1].hip += 0.4 - chop * 0.5;
      const punch = Math.sin(time * 8 + p.id * 1.7) * 0.08;
      for (const [s, a] of pose.arms.entries()) {
        a.pitch = pose.lean + 0.62 + (s ? punch : -punch); // forearms up to his chest height
        a.elbow = 0.35 + 0.65 * Math.max(0, -win) + (s ? -punch : punch);
        a.out = -0.16; // hands inside
      }
      pose.twist = Math.sin(time * 3 + p.id) * 0.06 + (e && e.d === p ? 0.12 * bal * (p.id % 2 ? 1 : -1) : 0); // rusher works an edge
      break;
    }
    case 'backpedal':
      // A defensive back's pedal: low (hips sunk, knees bent), chest over his toes, eyes up on the quarterback, arms
      // bent and pumping short.
      runLegs(0.5 * Math.min(1, sp / 5));
      pose.lean = 0.42; pose.crouch = -0.3; pose.head = -0.35;
      pose.legs[0].hip *= -0.6; pose.legs[1].hip *= -0.6;
      pose.arms[0].elbow = 1.35 + Math.max(0, sw) * 0.3; pose.arms[1].elbow = 1.35 + Math.max(0, -sw) * 0.3;
      pose.arms[0].pitch = 0.35 + sw * 0.5; pose.arms[1].pitch = 0.35 - sw * 0.5; // a short, quick pump with the feet
      break;
    case 'shuffle':
      // Shuffle (linebackers / DBs moving sideways): a low athletic base, chest up, hands ready in front.
      pose.crouch = -0.3; pose.lean = 0.4; pose.head = -0.3;
      pose.legs[0].out = 0.2 + Math.max(0, sw) * 0.35; pose.legs[1].out = 0.2 + Math.max(0, -sw) * 0.35;
      pose.legs[0].knee = pose.legs[1].knee = 0.9; pose.legs[0].hip = pose.legs[1].hip = 0.45;
      // hands ready in front, moving with the steps (they were frozen)
      pose.arms[0].pitch = 0.2 + sw * 0.18; pose.arms[1].pitch = 0.2 - sw * 0.18;
      pose.arms[0].elbow = 1.45 + Math.cos(cyc) * 0.15; pose.arms[1].elbow = 1.45 - Math.cos(cyc) * 0.15;
      pose.arms[0].out = pose.arms[1].out = 0.18;
      break;
    case 'kick': {
      // The kick (right foot, legs[1]): the ball leaves at animT 0, so the pose starts at contact (leg nearly straight
      // through the ball), whips up into the follow-through (higher on a punt), the body leans back up onto the plant
      // toe with the left arm out for balance, then the leg comes down. A punter's hands have just dropped the ball.
      const punt = KICKKIND === 'punt';
      const up = Math.min(1, t / 0.22), down = Math.max(0, Math.min(1, (t - 0.38) / 0.3));
      const ue = 1 - (1 - up) * (1 - up), de = down * down * (3 - 2 * down);
      const top = punt ? 2.35 : 1.95;
      pose.legs[1].hip = (1.15 + (top - 1.15) * ue) * (1 - de) + 0.25 * de; pose.legs[1].knee = 0.25 * (1 - ue) + 0.05 + 0.5 * de;
      pose.legs[0].hip = 0.25 - 0.15 * ue; pose.legs[0].knee = 0.35 - 0.2 * ue; // plant leg straightens, up on the toe
      pose.rootY = 0.04 * ue * (1 - de);
      pose.lean = -0.08 - 0.32 * ue * (1 - de) + 0.15 * de; pose.twist = -0.25 * ue * (1 - de);
      pose.arms[0].pitch = 0.35 + 0.2 * ue; pose.arms[0].out = 1.25 * (1 - de) + 0.2; pose.arms[0].elbow = 0.3; // flung out to the side
      pose.arms[1].pitch = punt ? 0.9 * (1 - ue) + 0.2 : -0.35 * ue; pose.arms[1].out = 0.45 * ue; pose.arms[1].elbow = 0.3;
      pose.head = 0.25 * (1 - ue) - 0.1; // eyes down on the ball through contact
      pose.noGait = true;
      break;
    }
    case 'throw': {
      { // K6: a pitch is a two-handed underhand toss toward the back; K2: a pump fake never lets go.
        const to = pitchPhase(p, sim);
        if (to) { pitchPose(pose, p, to, t); break; }
        const pu = pumpPhase(p, sim);
        if (pu != null) { pumpPose(pose, p, pu); break; }
      }
      // Load (ball back by the ear, front shoulder closed, weight on the back foot), stride and whip (hips open
      // first, then the shoulders, the arm comes over the top), then follow through across the body.
      // Timed to the sim: the ball leaves at 0.2 s (passing.js WINDUP), so the whip runs 0.1-0.24 s and the arm is forward
      // and high at release (it used to still be cocked behind the helmet when the ball came out).
      const load = Math.min(1, t / 0.1), rel = Math.max(0, Math.min(1, (t - 0.1) / 0.14)), fol = Math.max(0, Math.min(1, (t - 0.24) / 0.2));
      const e = rel * rel * (3 - 2 * rel);
      pose.twist = -0.75 * load + 1.3 * e - 0.15 * fol;
      pose.arms[1].pitch = 2.25 + 0.45 * load - 0.6 * e - 1.4 * fol; // high and forward at release, down across the body after
      pose.arms[1].out = 0.85 - 0.35 * e - 0.8 * fol; pose.arms[1].elbow = 1.7 - 1.45 * e + 0.5 * fol; // IG5: the hand finishes across at the other hip
      pose.arms[0].pitch = 1.45 - 1.0 * e; pose.arms[0].out = 0.25 + 0.2 * e; pose.arms[0].elbow = 1.1 + 0.4 * e;
      pose.legs[0].hip = 0.15 + 0.4 * load - 0.1 * e; pose.legs[0].knee = 0.25 + 0.15 * e; // front foot strides at the target
      pose.legs[1].hip = -0.1 - 0.3 * e; pose.legs[1].knee = 0.35 + 0.35 * e; // back foot pushes off
      pose.lean = 0.05 + 0.4 * e + 0.12 * fol; pose.crouch = -0.06 * e;
      pose.head = -0.15;
      throwVariety(pose, p, sim, t, e, fol, sw, cyc);
      break;
    }
    case 'fair_catch': { // M5: one arm straight overhead, the whole forearm sweeping side to side; the other tucked, chest up, eyes on the ball
      if (sp > 1) runLegs(Math.min(0.6, run));
      const wv = Math.sin(time * 8.5), a = pose.arms[1];
      a.pitch = 3.1; a.elbow = 0.35 + 0.3 * Math.abs(wv); a.out = 0.2 + wv * 0.6; a.twist = 0;
      pose.arms[0].pitch = 0.5; pose.arms[0].elbow = 1.0; pose.carryArm = 2;
      pose.lean = -0.05; pose.head = -0.45; pose.twist += wv * 0.08;
      break;
    }
    case 'reach':
    case 'swat':
      if (sp > 1) runLegs(Math.min(0.8, run));
      pose.arms[0].pitch = pose.arms[1].pitch = 2.6; pose.arms[0].elbow = pose.arms[1].elbow = 0.3;
      pose.arms[0].out = pose.arms[1].out = 0.25;
      if (p.anim === 'swat') { pose.rootY = Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.35; pose.arms[1].pitch = 3.0; }
      pose.head = -0.3;
      break;
    case 'catch': {
      // Hands on the ball (they absorb it: a small give back toward the body), then it comes down and is tucked
      // high and tight on the carrying side while he turns upfield; the eyes go from the ball to the field.
      if (sp > 1) runLegs(Math.min(0.85, run));
      const give = Math.min(1, t / 0.08), k = Math.max(0, Math.min(1, (t - 0.06) / 0.26)), e = k * k * (3 - 2 * k);
      pose.arms[0].pitch = 2.3 - give * 0.25 - e * 1.4; pose.arms[1].pitch = 2.3 - give * 0.25 - e * 1.55;
      pose.arms[0].elbow = 0.32 + give * 0.25 + e * 1.0; pose.arms[1].elbow = 0.32 + give * 0.25 + e * 1.6;
      pose.arms[0].out = 0.05 - e * 0.05; pose.arms[1].out = 0.05 - e * 0.2;
      pose.head = -0.3 + e * 0.45; pose.lean = 0.12 + e * 0.25; pose.crouch = -0.05 * give * (1 - e);
      // AD9: a catch in the end zone within 1.5 yd of the sideline / end line drags the back toe in (the sim only flags sideline taps).
      if (Math.abs(p.x) > 50 && (26.67 - Math.abs(p.z) < 1.5 || 60 - Math.abs(p.x) < 1.5)) {
        const d = Math.sin(Math.min(1, t / 0.3) * Math.PI);
        pose.noGait = true; pose.legs[1].hip = -0.1 + 0.15 * d; pose.legs[1].knee = 0.3 + 0.8 * d; pose.legs[1].flat = 0;
      }
      break;
    }
    case 'toetap': {
      // Sideline catch (B3): ball secured high at the chest, upper body leaning out toward the line, one foot then the other
      // dragged in with the toes pointed down (flat 0 = plantar-flexed) and the knee bent behind him.
      const give = Math.min(1, t / 0.08), e = Math.min(1, t / 0.2);
      const out = p.z >= 0 ? 1 : -1; // world z toward the sideline he is at
      const lxs = -out * Math.cos(p.facing); // his lateral component of that direction (reachForBall's convention)
      pose.noGait = true;
      pose.rootRoll = -Math.sign(lxs || 1) * 0.3 * e * Math.min(1, Math.abs(lxs) * 2 + 0.2); pose.lean = 0.2 + 0.1 * e;
      pose.arms[0].pitch = 1.65 - give * 0.1; pose.arms[1].pitch = 1.8 - give * 0.1; pose.arms[0].elbow = pose.arms[1].elbow = 1.2 + 0.3 * e;
      pose.arms[0].out = pose.arms[1].out = 0.0; pose.head = -0.25 + 0.55 * smooth01(0.25, 0.5, t); // AL9: then eyes down at his feet

      const d1 = Math.sin(Math.min(1, t / 0.28) * Math.PI), d2 = Math.sin(Math.min(1, Math.max(0, (t - 0.22) / 0.28)) * Math.PI);
      pose.legs[0].hip = 0.05 + 0.1 * d1; pose.legs[0].knee = 0.15 + 0.9 * d1; pose.legs[0].flat = 0;
      pose.legs[1].hip = -0.05 + 0.1 * d2; pose.legs[1].knee = 0.25 + 0.9 * d2; pose.legs[1].flat = 0;
      break;
    }
    case 'drop': {
      // A drop: the ball pops off his hands (arms jolt up and apart, head snaps after it), he lunges once for it, then the
      // hands come down and slap the thighs.
      if (sp > 1) runLegs(Math.min(0.7, run));
      const pop = Math.min(1, t / 0.1), lunge = Math.sin(Math.min(1, Math.max(0, (t - 0.1) / 0.3)) * Math.PI), down = Math.min(1, Math.max(0, (t - 0.42) / 0.25));
      const de = down * down * (3 - 2 * down);
      // DF7: three kinds by player: through the hands (high), off the chest (arms low, eyes down), bobbled (hands juggle it).
      const kind = p.id % 3, base = kind === 1 ? 1.25 : 2.1, jug = kind === 2 ? Math.sin(t * 26) * 0.35 * (1 - de) * Math.min(1, t / 0.15) : 0;
      pose.arms[0].pitch = (base + 0.5 * pop + 0.25 * lunge + jug) * (1 - de) + 0.7 * de; pose.arms[1].pitch = (base + 0.6 * pop - jug) * (1 - de) + 0.7 * de; // IG4: then the hands come up in front of him
      pose.arms[0].out = (0.25 + 0.35 * pop) * (1 - de) + 0.12 * de; pose.arms[1].out = (0.3 + 0.4 * pop) * (1 - de) + 0.12 * de;
      pose.arms[0].elbow = pose.arms[1].elbow = (0.2 + 0.35 * pop) * (1 - de) + 1.5 * de;
      pose.head = ((kind === 1 ? 0.45 : -0.55) * pop - 0.2 * lunge) * (1 - de) + 0.65 * de; pose.lean = 0.1 + 0.25 * lunge + 0.15 * de;
      pose.crouch = -0.06 * lunge;
      break;
    }
    case 'pick': {
      // Interception, high-pointed: up off one leg with the other knee driven high, both arms locked straight overhead at
      // the top of the jump, then the ball pulled down into the chest and a bent-knee landing.
      const air = Math.min(1, t / 0.5), top = Math.min(1, t / 0.22), pull = Math.min(1, Math.max(0, (t - 0.26) / 0.24));
      const pe = pull * pull * (3 - 2 * pull), land = Math.sin(Math.min(1, Math.max(0, (t - 0.42) / 0.3)) * Math.PI);
      const hi = PICKH; // a low ball is scooped in front, no leap
      pose.rootY = Math.sin(air * Math.PI) * 0.55 * hi;
      pose.arms[0].pitch = pose.arms[1].pitch = ((1.6 + 1.45 * hi) * top + (1 - top) * 1.2) * (1 - pe) + 0.9 * pe;
      pose.arms[0].elbow = pose.arms[1].elbow = 0.08 + pe * 1.85;
      pose.arms[0].out = pose.arms[1].out = 0.12 * (1 - pe) - 0.1 * pe;
      const up = Math.sin(air * Math.PI);
      pose.legs[0].hip = 1.15 * up * hi; pose.legs[0].knee = 1.5 * up * hi + land * 0.5;
      pose.legs[1].hip = -0.15 * up * hi + land * 0.45; pose.legs[1].knee = 0.5 * up * hi + land * 0.7;
      pose.crouch = -0.16 * land - 0.12 * (1 - hi) * (1 - pe); pose.lean = 0.1 * pe + 0.3 * (1 - hi) * (1 - pe);
      pose.head = (-0.6 * hi) * (1 - pe) + 0.15 * pe; // eyes up on a high ball, then down at the tuck
      // B8: the undercut: a low ball is stepped in front of and scooped, a long stride into it, one hand reaching low across
      // the lane, then tucked and off running.
      const lo = 1 - hi, stride = Math.sin(Math.min(1, t / 0.32) * Math.PI) * lo;
      if (lo > 0.01) {
        pose.legs[0].hip += 0.8 * stride; pose.legs[0].knee += 0.4 * stride; pose.legs[1].hip -= 0.55 * stride;
        pose.lean += 0.25 * stride; pose.crouch -= 0.1 * stride;
        pose.arms[0].pitch -= 0.5 * stride * (1 - pe); pose.arms[1].out += 0.18 * stride * (1 - pe);
      }
      break;
    }
    case 'falling': {
      // A tackled runner going down: the legs buckle first (knees, a jolt at the hips), then he pitches over onto his knees
      // and hip and reaches down with the free arm to break the fall, the ball arm tucked; knees stay bent (no plank).
      // On his back after a big hit: knees come up, arms out.
      const f = FALL || { fwd: 1, side: 0 };
      const im = IMP || { power: 0.25, front: 0, right: 0, style: 'form' }, tt = HS(t);
      const k = Math.min(1, tt / 0.55), e = k * k * (3 - 2 * k);
      const buckle = Math.min(1, tt / 0.18), bk = buckle * (2 - buckle);
      const back = f.fwd < -0.25;
      pose.rootPitch = e * (back ? -1.3 : 1.35 * Math.max(0.35, f.fwd)) + (back ? 0 : 0.18 * bk * (1 - e));
      pose.rootRoll = -e * f.side * 1.1;
      pose.rootY = -0.1 * bk * (1 - e) - e * 0.1; pose.crouch = -0.18 * bk * (1 - e);
      pose.lean = back ? -0.25 : 0.25 + 0.2 * bk;
      if (back) {
        pose.arms[0].pitch = pose.arms[1].pitch = 1.2 + 1.2 * e; pose.arms[0].elbow = pose.arms[1].elbow = 0.6;
        pose.arms[0].out = pose.arms[1].out = 0.4 + e * 0.5;
        pose.legs[0].hip = 0.6 * e + 0.15; pose.legs[1].hip = 0.35 * e + 0.1; pose.legs[0].knee = 0.9 + 0.5 * e; pose.legs[1].knee = 0.6 + 0.4 * e;
        pose.head = 0.45;
      } else {
        // free arm (left unless the ball is in the left arm) reaches down and forward to catch himself
        const fa = pose.arms[0];
        fa.pitch = 0.9 + 0.35 * e; fa.elbow = 0.4 + 0.9 * e * e; fa.out = 0.3 + 0.35 * e; // gives as he lands (no locked arm)
        pose.arms[1].pitch = 0.8 + 0.6 * e; pose.arms[1].elbow = 1.2; pose.arms[1].out = 0.15;
        pose.legs[0].hip = 0.35 * bk + 0.25 * e; pose.legs[0].knee = 0.9 * bk + 0.3 * e; // knees hit first
        pose.legs[1].hip = 0.15 * bk - 0.1 * e; pose.legs[1].knee = 0.6 * bk + 0.4 * e;
        pose.head = -0.25 + 0.35 * e; // chin up as he lands
      }
      // The hit itself: the torso and head snap with the blow, a harder hit lifts him off his feet for a beat, his legs fly
      // out, a hit from the side twists him, and a tackle at the ankles trips him into a forward dive with the legs trailing.
      const snap = im.power * Math.exp(-tt * 8), air = Math.sin(Math.PI * Math.min(1, tt / 0.5));
      pose.lean += (im.front > 0.2 ? -0.55 : -0.2) * snap; pose.head += 0.6 * snap;
      if (im.front > 0.5) pose.head -= 1.5 * snap; // AC4: head-on, the helmet snaps back
      if (im.style === 'drag' && !back) { // A4 (look only): hauled back by the shoulder pads, chest and head snap back, arms flung out
        const y = Math.sin(Math.min(1, tt / 0.3) * Math.PI);
        pose.lean -= 0.5 * y; pose.head -= 0.35 * y;
        pose.arms.forEach((q, a) => { if (pose.carryArm !== 2 && pose.carryArm !== a) { q.out += 0.5 * y; q.pitch += 0.3 * y; } }); // the ball arm keeps its cradle
      }
      pose.twist += -im.right * 0.7 * snap;
      if (!back) { pose.legs[0].hip += 0.55 * snap; pose.legs[1].hip -= 0.45 * snap; } // on his back that kick stood the legs straight up
      pose.rootY += (0.04 + 0.34 * im.power) * air * (im.style === 'low' ? 0.5 : 1);
      if (im.style === 'low' && !back) {
        const tr = Math.min(1, tt / 0.3);
        pose.rootPitch += 0.35 * tr; pose.rootY += 0.14 * air;
        pose.legs[0].hip -= 1.0 * tr; pose.legs[1].hip -= 0.8 * tr; pose.legs[0].knee += 0.4 * tr; pose.legs[1].knee += 0.7 * tr;
        pose.arms.forEach((ar, a) => { // EB6: the free hand shoots down to break the fall; the ball arm just swings forward
          if (pose.carryArm === 2 || pose.carryArm === a) { ar.pitch += 0.9 * tr; ar.out += 0.1 * tr; }
          else { ar.pitch += (1.05 - ar.pitch) * tr; ar.elbow *= 1 - 0.85 * tr; ar.out += 0.25 * tr; }
        });
      }
      if (p.tstyle === 'collar') { // EB7: yanked by the back of the pads, shoulders and head go back first, feet still running out ahead
        const y = Math.sin(Math.PI * Math.min(1, tt / 0.45));
        pose.lean -= 0.6 * y; pose.head -= 0.45 * y; pose.legs[0].hip += 0.35 * y; pose.legs[1].hip += 0.2 * y;
        pose.arms.forEach((q, a) => { if (pose.carryArm !== 2 && pose.carryArm !== a) { q.out += 0.6 * y; q.pitch += 0.5 * y; } });
      }
      if (p.tstyle === 'lift') { // CA6: up off his feet for a beat, legs dangling, then dropped back
        const y = Math.sin(Math.PI * Math.min(1, tt / 0.55));
        pose.rootY += 0.32 * y; pose.lean -= 0.3 * y;
        const kk = Math.sin(time * 15 + (p.id || 0)) * 0.35 * y; // EB5: legs kicking in the air
        pose.legs[0].knee += 0.7 * y + kk; pose.legs[1].knee += 0.5 * y - kk; pose.legs[0].hip += 0.3 * y - kk * 0.6; pose.legs[1].hip += 0.2 * y + kk * 0.6;
      } else if (p.tstyle === 'sandwich' && !back) { // CA2: hit from both sides, he folds at the waist, arms flung up
        const y = Math.min(1, tt / 0.25);
        pose.lean += 0.75 * y; pose.head += 0.3 * y; pose.twist *= 1 - y;
        pose.arms.forEach((q, a) => { if (pose.carryArm !== 2 && pose.carryArm !== a) { q.pitch += 0.8 * y; q.out += 0.4 * y; } });
      }
      if (!back) flatLegs(pose, 1.45);
      break;
    }
    case 'tackle': {
      const f = FALL || { fwd: 1, side: 0 };
      const style = TSTYLE || 'form';
      const im = IMP || { power: 0.25 }, tt = HS(t), churn = Math.max(0, 1 - tt / 0.42) * (0.55 + 0.6 * im.power);
      const ss = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
      const stepL = Math.sin(time * 21 + (p.id || 0));
      if (style === 'low') {
        // At the legs: dives low, arms around the knees, head up and to the side, legs trailing out behind.
        const k = Math.min(1, t / 0.32), e = k * k * (3 - 2 * k);
        pose.rootPitch = e * 1.5; pose.rootRoll = -e * f.side * 0.4; pose.rootY = -e * 0.3; pose.lean = 0.6;
        pose.arms[0].pitch = pose.arms[1].pitch = 2.3; pose.arms[0].elbow = pose.arms[1].elbow = 0.9;
        pose.arms[0].out = pose.arms[1].out = -0.25;
        pose.arms[0].pitch = 2.75; pose.arms[0].elbow = 0.2; pose.arms[0].out = 0.05; // AC7: one hand reaches down for the foot
        pose.legs[0].hip = -0.7 + 0.6 * e; pose.legs[1].hip = -0.45 + 0.5 * e; pose.legs[0].knee = 0.25; pose.legs[1].knee = 0.5; // laid out flat: a negative hip held face down lifts the legs up behind him
        pose.head = 0.1;
      } else if (style === 'drag') {
        // From behind: grabs the shoulder pads, sits back to pull him over, then falls on top of him.
        const k = Math.min(1, t / 0.6), e = k * k * (3 - 2 * k), pull = Math.sin(Math.min(1, t / 0.35) * Math.PI);
        // (leaning into him, hands at his pads: sitting back with the arms over his head read as two men standing in a hug)
        pose.rootPitch = 0.22 + e * 1.03 - pull * 0.1; pose.rootRoll = -e * f.side * 0.5; pose.rootY = -0.04 - e * 0.1 - pull * 0.06; pose.lean = 0.4;
        pose.arms[0].pitch = pose.arms[1].pitch = 1.95 + 0.4 * e; pose.arms[0].elbow = pose.arms[1].elbow = 1.1;
        pose.arms[0].out = pose.arms[1].out = -0.15;
        pose.legs[0].hip = -0.3 + 0.15 * pull; pose.legs[1].hip = 0.1 * pull; pose.legs[0].knee = 0.6 + 0.25 * pull; pose.legs[1].knee = 0.8; // legs driving behind him
        pose.head = -0.2;
        if ((p.id || 0) % 3 === 0) { // GA1: an arm tackle that doesn't hold the pads: his hands slide down the runner to the ankles as he goes flat
          const sl = ss((t - 0.15) / 0.55);
          pose.rootPitch += (1.5 - pose.rootPitch) * sl; pose.rootY -= 0.18 * sl; pose.lean += (0.1 - pose.lean) * sl;
          for (const a of pose.arms) { a.pitch += (2.75 - a.pitch) * sl; a.elbow += (0.25 - a.elbow) * sl; a.out += (0.02 - a.out) * sl; }
          pose.legs[0].hip += (-0.25 - pose.legs[0].hip) * sl; pose.legs[1].hip += (-0.1 - pose.legs[1].hip) * sl;
          pose.legs[0].knee += (0.3 - pose.legs[0].knee) * sl; pose.legs[1].knee += (0.5 - pose.legs[1].knee) * sl;
          pose.head += (0.15 - pose.head) * sl; // chin up, eyes on the feet he's holding
        }
      } else if (style === 'shoulder') {
        // A head-on hit: shoulder leads (twisted into it), one arm wraps, the other drives; drives him back and down.
        // TA3: the feet keep driving a beat through contact (pads stay over the knees ~0.2 s), then he goes down with him.
        const e = ss((tt - 0.18) / 0.42), hit = Math.sin(Math.min(1, t / 0.2) * Math.PI), dr = Math.max(0, 1 - tt / 0.62) * (0.7 + 0.5 * im.power);
        const sd = (p.id || 0) % 2 ? 1 : -1;
        pose.rootPitch = e * 1.2 + hit * 0.15; pose.rootRoll = -e * f.side * 0.6; pose.rootY = -e * 0.15; pose.lean = 0.7;
        pose.twist = sd * 0.45 * (1 - e * 0.5);
        pose.arms[0].pitch = 1.5; pose.arms[1].pitch = 1.1; pose.arms[0].elbow = 1.35; pose.arms[1].elbow = 1.7;
        pose.arms[0].out = -0.4; pose.arms[1].out = -0.1;
        pose.rootPitch = Math.max(pose.rootPitch, 0.3 * ss(tt / 0.12)); // pads down into the hit from the first frame
        pose.legs[0].hip = -0.55 + stepL * 0.5 * dr; pose.legs[1].hip = 0.35 - stepL * 0.5 * dr; pose.legs[0].knee = 0.5 + Math.max(0, -stepL) * 0.45 * dr; pose.legs[1].knee = 1.0 + Math.max(0, stepL) * 0.45 * dr;
        pose.head = -0.5;
      } else {
        // Form tackle: head up, eyes on the target, drive the legs and squeeze with the arms (the runner is carried a
        // step), then roll over onto the pile as the runner hits the turf: two beats, not an instant pitch onto his face.
        const drive = ss(tt / 0.2), fall = ss((tt - 0.28) / 0.45);
        pose.rootPitch = 0.28 + drive * 0.24 + fall * 0.85; pose.rootRoll = -fall * f.side * 0.6; pose.rootY = -0.05 - drive * 0.06 - fall * 0.07; pose.lean = 0.5 + 0.05 * drive; // pads already down at contact: he came in low, he doesn't stand up into the hit
        pose.arms[0].pitch = pose.arms[1].pitch = 1.5 + 0.2 * drive; pose.arms[0].elbow = pose.arms[1].elbow = 1.15 + 0.3 * fall;
        pose.arms[0].out = pose.arms[1].out = -0.15 - 0.25 * drive; // wrapped around the ball carrier
        pose.legs[0].hip = -0.3 + 0.55 * fall + stepL * 0.5 * churn; pose.legs[1].hip = 0.25 + 0.4 * fall - stepL * 0.5 * churn;
        pose.legs[0].knee = 0.75 + 0.45 * fall + Math.max(0, -stepL) * 0.5 * churn; pose.legs[1].knee = 0.85 + 0.5 * fall + Math.max(0, stepL) * 0.5 * churn; // driving, then knees down
        pose.head = -0.55 + 0.25 * fall;
        pose.headYaw = (pose.headYaw || 0) + ((p.id || 0) % 2 ? 0.42 : -0.42) * drive; // EB3: head across the body to one side, never helmet to helmet
        pose.twist += ((p.id || 0) % 2 ? -0.18 : 0.18) * drive; // the far shoulder leads into him
      }
      // Lying out on the pile his legs trail behind him: face down, a bent knee stood his shins up in the air.
      const prone = Math.max(0, Math.min(1, (pose.rootPitch - 0.85) / 0.45));
      for (const l of pose.legs) if (l.knee > 0.5) l.knee += (0.5 - l.knee) * prone;
      // face down, a thigh swung back past flat (rootPitch - hip > 1.5) put his feet in the air: keep thigh and shin near the turf
      flatLegs(pose, 1.35);
      break;
    }
    case 'down': {
      // On the turf: not spread-eagled. Face down he's rolled a little onto the shoulder he fell toward, one knee drawn
      // up, a forearm under him and the ball arm tucked; on his back his knees come up. A slow breath, and the head lifts.
      const f = FALL || { fwd: 1, side: 0 };
      const back = f.fwd < -0.25;
      const roll = (f.side >= 0 ? 1 : -1) * (0.35 + Math.abs(f.side) * 0.3);
      const breath = Math.sin(time * 2.4 + (p.id || 0)) * 0.02;
      const hasBall = sim?.ball?.state === 'held' && sim.ball.carrier === p.id;
      pose.rootPitch = (back ? -1.42 : 1.42) + breath; pose.rootRoll = -roll; pose.rootY = -0.03;
      if (back) {
        pose.arms[0].pitch = 2.2; pose.arms[1].pitch = hasBall ? 0.9 : 1.6; pose.arms[0].elbow = 0.9; pose.arms[1].elbow = hasBall ? 1.9 : 1.1;
        pose.arms[0].out = 0.55; pose.arms[1].out = hasBall ? -0.1 : 0.45;
        pose.legs[0].hip = 0.9; pose.legs[0].knee = 1.4; pose.legs[1].hip = 0.35; pose.legs[1].knee = 0.5;
        pose.head = 0.35;
      } else {
        pose.arms[0].pitch = 2.1; pose.arms[0].elbow = 1.4; pose.arms[0].out = 0.35; // forearm under him
        pose.arms[1].pitch = hasBall ? 0.7 : 1.9; pose.arms[1].elbow = hasBall ? 2.0 : 1.2; pose.arms[1].out = hasBall ? -0.15 : 0.5;
        // one knee drawn up along the turf: out to the side, not forward (forward pushed it ~0.35 yd into the ground)
        // (knees kept small: face down, knee flexion lifts the shin into the air, and the out swing only partly lays it flat)
        pose.legs[0].hip = 0.35; pose.legs[0].knee = 0.6; pose.legs[0].out = 0.85;
        pose.legs[1].hip = -0.05; pose.legs[1].knee = 0.18;
        pose.head = -0.55 + Math.min(0.3, t * 0.25);
      }
      pose.lean = 0;
      break;
    }
    case 'getup': {
      // Up off the turf in two beats, not a plank swinging upright: face down he pushes up on both hands and brings
      // one knee under him (0-45%), then drives up off that leg to standing; on his back he sits up, rolls onto that
      // knee and rises. Smoothstep in each beat so it starts and lands softly.
      const k = Math.min(1, t / 0.6);
      const back = FALL && FALL.fwd < -0.25;
      const ss = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
      const a = ss(k / 0.45), b = ss((k - 0.45) / 0.55);
      pose.noGait = true;
      if (back) {
        pose.rootPitch = -1.45 * (1 - a) + 0.55 * a * (1 - b); // sit up, lean over the knee, stand
        pose.arms[0].pitch = pose.arms[1].pitch = 0.6 * (1 - b); pose.arms[0].elbow = pose.arms[1].elbow = 0.5 * (1 - b);
      } else {
        pose.rootPitch = 1.5 - 0.75 * a - 0.75 * b; // chest comes up on the push, then upright
        for (const s2 of pose.arms) { // OF6: the knee-side hand comes up off the turf, he pushes off the other one
          const push = s2 === pose.arms[0] ? (1 - b) * (1 - 0.75 * a) : 1 - b;
          s2.pitch = 1.5 * push; s2.elbow = (1.3 - 1.1 * a) * push; s2.out = 0.2 * push;
        }
        const push = 1 - b;
        pose.head = -0.3 * push;
      }
      pose.crouch = -0.35 * (1 - b);
      pose.legs[0].hip = (0.4 + 1.1 * a) * (1 - b); pose.legs[0].knee = (0.6 + 1.3 * a) * (1 - b); // the knee he stands up from
      pose.legs[1].hip = (0.3 + 0.3 * a) * (1 - b); pose.legs[1].knee = (0.5 + 0.9 * a) * (1 - b);
      break;
    }
    case 'stumble':
      runLegs(0.5);
      pose.lean = 0.7; pose.arms[0].out = pose.arms[1].out = 0.9; pose.rootRoll = Math.sin(t * 12) * 0.15;
      break;
    case 'trip': {
      // A2 shoestring trip (sim: tackling.js startTrip): his trailing foot is clipped, so each step lands further out in front
      // of him: he pitches forward a little more every stride, the trailing leg kicks up behind, the free arm flings out ahead
      // to break the fall (the ball arm keeps it covered). The fall itself is 'falling' (forward).
      const k = Math.min(1, t / 0.25); // the trip lasts 0.18-0.32 s before the fall: the whole stumble has to show in that
      runLegs(0.55 - 0.2 * k);
      const back = Math.sin(p.cycle || 0) > 0 ? 0 : 1; // the leg that was behind him when his foot was caught
      pose.legs[back].hip -= 0.35 + 0.45 * k; pose.legs[back].knee += 0.5 + 0.7 * k;
      pose.lean = 0.5 + 0.5 * k; pose.rootPitch = 0.12 + 0.3 * k; pose.crouch = -0.14 * k; pose.head = -0.25 * k;
      const free = p.ballArm === -1 ? 1 : 0, a = pose.arms[free];
      const wm = Math.sin(t * 17) * (1 - 0.6 * k); // EB1: windmilling for balance first, then reaching out to break the fall
      a.pitch = 1.1 + 0.7 * k + 0.8 * wm; a.elbow = 0.35; a.out = 0.3 + 0.35 * Math.abs(wm);
      pose.head -= 0.3 * (1 - k); // head up while he fights it (negative = up)
      pose.noGait = k > 0.6;
      break;
    }
    case 'stagger': {
      // A6: a glancing arm tackle he ran through knocks him off balance: he lurches away from the hit, the hip drops and the
      // near hand touches the turf at the low point (~0.25 s), then he comes back up and runs on. p.stag = side (+1 right).
      const sd = p.stag || ((p.id ?? 0) % 2 ? 1 : -1), u = Math.min(1, t / 0.6), k = Math.sin(u * Math.PI);
      runLegs(0.55);
      pose.rootRoll = -sd * 0.55 * k; pose.crouch = -0.42 * k; pose.lean = 0.3 + 0.5 * k; pose.head = -0.15 * k;
      let hand = sd > 0 ? 1 : 0;
      if ((p.ballArm === -1 ? 0 : 1) === hand) hand = 1 - hand; // never the ball arm: the other hand goes down
      const a = pose.arms[hand];
      a.pitch = 0.55 * k; a.elbow = 0.1; a.out = 0.3 * k;
      break;
    }
    case 'juke': {
      // A hard plant: the outside foot jabs wide, the hips drop and the shoulders snap the other way, arms out for balance.
      // D11: first beat (0-0.22 s) the plant: outside leg wide, hips dropped, shoulders leaning hard the wrong way; second beat the cut back.
      runLegs(0.3);
      const d = p.move?.dir || 1, k = Math.sin(Math.min(1, t / 0.45) * Math.PI);
      const pl = Math.min(1, t / 0.2), cut = Math.min(1, Math.max(0, (t - 0.22) / 0.2));
      const plant = d > 0 ? 0 : 1; // the leg on the side he cuts away from takes the plant
      pose.legs[plant].out = (pose.legs[plant].out || 0) + 0.62 * k; pose.legs[plant].hip += 0.25 * k; pose.legs[plant].knee += 0.6 * k; pose.legs[1 - plant].knee += 0.35 * k;
      const lean = -d * 0.5 * pl * (1 - cut) + d * 0.35 * cut * k; // shoulders over the plant, then snapped the other way
      pose.rootRoll = lean; pose.twist = -lean * 0.8; pose.crouch = -0.3 * k; pose.lean = 0.3;
      pose.arms[0].out = 0.6 * k; pose.arms[1].out = 0.6 * k; pose.head = -0.12;
      { const fa = pose.arms[p.ballArm === -1 ? 1 : 0]; fa.out = 0.9 * k; fa.pitch = 0.5 * k; }
      break;
    }
    case 'spin': {
      // Arms in tight to the chest so nothing is there to grab; low and turning.
      // D11: the sim turns him 360 degrees (anim.js facing); here the ball is tucked and the free arm whips out as he comes round.
      runLegs(0.45);
      pose.arms[0].out = pose.arms[1].out = -0.2; pose.arms[0].elbow = pose.arms[1].elbow = 1.9; pose.arms[0].pitch = pose.arms[1].pitch = 0.7;
      pose.crouch = -0.2; pose.lean = 0.3; pose.legs[0].knee += 0.3; pose.legs[1].knee += 0.3;
      const fr = p.ballArm === -1 ? 1 : 0, sw = Math.sin(Math.min(1, t / ((p.move && p.move.dur) || 0.5)) * Math.PI);
      const fa = pose.arms[fr]; fa.pitch = 0.5 + 0.5 * sw; fa.elbow = 1.9 - 1.7 * sw; fa.out = -0.2 + 1.3 * sw; // swings out, ball arm stays tucked
      pose.rootRoll = (fr ? -1 : 1) * 0.15 * sw;
      pose.rootYaw = (pose.rootYaw || 0) + (fr ? -1 : 1) * 0.3 * sw; // W9: wraps a touch further round the man he's spinning off
      break;
    }
    case 'drive': {
      // Wrapped up but still going: short, fast, choppy steps, pads low and leaning into the tackler, the ball covered with both arms.
      const c = time * 10.5 + p.id * 1.7, s = Math.sin(c), k = Math.min(1, t / 0.15);
      pose.legs[0].hip = 0.2 + s * 0.5; pose.legs[1].hip = 0.2 - s * 0.5;
      pose.legs[0].knee = 0.55 + Math.max(0, -Math.cos(c)) * 1.1; pose.legs[1].knee = 0.55 + Math.max(0, Math.cos(c)) * 1.1;
      pose.lean = 0.45 + 0.65 * k; pose.crouch = -0.3 * k; pose.head = -pose.lean * 0.5; pose.twist = s * 0.08;
      pose.rootY = Math.abs(Math.cos(c)) * 0.03;
      const free = p.ballArm === -1 ? 1 : 0, a = pose.arms[free];
      a.pitch = 0.95; a.elbow = 1.95; a.out = -0.28; a.twist = 0;
      const ba = pose.arms[1 - free], rch = 0.5 + 0.5 * Math.sin(c * 0.5); // AC3: the ball arm stretches out ahead, then pulls back
      ba.pitch += 0.7 * rch; ba.elbow = Math.max(0.5, ba.elbow - 1.2 * rch); pose.lean += 0.12 * rch;
      break;
    }
    case 'wrap': {
      // Hanging on: arms locked around the runner's hips, head across his body, legs trailing and pumping to drag him down.
      const c = time * 13 + p.id * 2.3, s = Math.sin(c), k = Math.min(1, t / 0.12), sink = Math.min(1, t / 0.7); // AC2: quick churning feet
      pose.lean = 0.6 + 0.7 * k; pose.crouch = -0.32 - 0.16 * sink; pose.head = 0.15;
      for (const [i, a] of pose.arms.entries()) { a.pitch = 0.75 + 0.25 * k; a.elbow = 1.75; a.out = -0.45; a.twist = i ? 0.2 : -0.2; }
      pose.legs[0].hip = -0.25 + s * 0.3; pose.legs[1].hip = -0.25 - s * 0.3;
      pose.legs[0].knee = 0.7 + Math.max(0, -Math.cos(c)) * 0.6; pose.legs[1].knee = 0.7 + Math.max(0, Math.cos(c)) * 0.6;
      pose.rootRoll = 0.1 * Math.sin(c * 0.5);
      break;
    }
    case 'stiffarm': {
      // The free arm (not the ball arm) cocks, then punches out and locks; he leans away from it with his head down.
      runLegs(Math.min(1, run));
      const free = p.ballArm === -1 ? 1 : 0, a = pose.arms[free], side = free ? 1 : -1;
      const cock = Math.min(1, t / 0.1), punch = Math.min(1, Math.max(0, (t - 0.08) / 0.12));
      a.pitch = 0.9 + 0.6 * punch; a.elbow = 1.7 * cock * (1 - punch) + 0.05; a.out = 0.35; a.twist = 0;
      pose.twist = side * 0.35 * punch; pose.rootRoll = -side * 0.22 * punch; pose.lean = 0.35; pose.head = -0.2; pose.crouch = -0.08;
      break;
    }
    case 'shove': {
      // A9: a pursuer drives both hands into the runner's near side to push him out (chest up, arms punching out and locking).
      runLegs(Math.min(1, run));
      const k = Math.min(1, t / 0.12);
      for (const a of pose.arms) { a.pitch = 0.7 + 0.75 * k; a.elbow = 1.5 * (1 - k) + 0.15; a.out = 0.2; a.twist = 0; }
      pose.lean = 0.45 * k; pose.crouch = -0.1; pose.head = -0.1;
      break;
    }
    case 'truck': {
      // Shoulder dropped into the hit, the free forearm up as a shield (a shiver), low pad level.
      runLegs(Math.min(1, run));
      const free = p.ballArm === -1 ? 1 : 0, a = pose.arms[free], side = free ? 1 : -1;
      pose.lean = 0.85; pose.crouch = -0.2; pose.head = -0.35; pose.twist = side * 0.3;
      a.pitch = 1.25; a.elbow = 1.85; a.out = -0.3; a.twist = 0;
      break;
    }
    case 'chip': {
      // Both hands punch at the rusher's pads (fast out, a slower recoil), pads over the knees, a short step into it.
      const k = t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / 0.2), e = k * k * (3 - 2 * k);
      pose.noGait = true; pose.lean = 0.3 + 0.15 * e; pose.crouch = 0.12; pose.head = -0.3;
      for (const a of pose.arms) { a.pitch = 1.0 + 0.55 * e; a.elbow = 1.5 - 1.25 * e; a.out = 0.18 - 0.08 * e; }
      pose.legs[0].hip = 0.45 * e; pose.legs[0].knee = 0.45; pose.legs[1].hip = -0.3 * e; pose.legs[1].knee = 0.3;
      break;
    }
    case 'goalleap': { // AC9: up and over the pile, ball stretched out ahead (the arm: players.js carry block), legs tucked
      const k = Math.min(1, t / 0.6), e = Math.sin(k * Math.PI);
      pose.noGait = true; pose.rootY = e * 0.6; pose.lean = 0.5 * e; pose.head = -0.3 * e;
      pose.legs[0].hip = 1.5 * e; pose.legs[0].knee = 1.6 * e; pose.legs[1].hip = 0.9 * e; pose.legs[1].knee = 1.2 * e;
      break;
    }
    case 'hurdle': {
      const k = Math.min(1, t / 0.6);
      pose.rootY = Math.sin(k * Math.PI) * 0.75;
      pose.legs[0].hip = 1.3; pose.legs[0].knee = 0.2; pose.legs[1].hip = -0.6; pose.legs[1].knee = 1.4;
      pose.arms[0].pitch = 1.2; pose.arms[1].pitch = -0.5;
      break;
    }
    case 'dive':
      if (p.diving || p.pos === 'QB') { // a receiver laying out for the ball (B4) / a QB diving for the sticks (K4, head first): flat out, landing on the belly
        const k = Math.min(1, t / 0.3), e = k * k * (3 - 2 * k);
        pose.noGait = true;
        if (!p.diving) { // the QB keeps the ball: both hands on it, pushed out ahead of him, chin up
          pose.carryArm = 2;
          pose.rootPitch = 1.4 * e; pose.rootY = Math.sin(k * Math.PI) * 0.35 - e * 0.25; pose.lean = 0; pose.head = -0.45 * e;
          for (const a of pose.arms) { a.pitch = 2.2; a.elbow = 0.55; a.out = -0.12; }
          pose.legs[0].hip = -0.3; pose.legs[0].knee = 0.5 + 0.5 * e; pose.legs[1].hip = -0.4; pose.legs[1].knee = 0.3;
          break;
        }
        pose.rootPitch = 1.45 * e; pose.rootY = Math.sin(k * Math.PI) * 0.3 - e * 0.25; pose.lean = 0; pose.head = -0.5 * e;
        for (const a of pose.arms) { a.pitch = 2.55; a.elbow = 0.1 + 0.15 * (1 - e); a.out = 0.12; }
        pose.legs[0].hip = -0.25; pose.legs[0].knee = 0.5 + 0.5 * e; pose.legs[1].hip = -0.35; pose.legs[1].knee = 0.25;
        break;
      }
    // falls through
    case 'tackle_dive':
    case 'hitstick': {
      const k = Math.min(1, t / 0.35);
      pose.rootPitch = (p.anim === 'hitstick' ? 0.6 : 1.4) * k; pose.rootY = (p.anim === 'hitstick' ? 0 : Math.sin(k * Math.PI) * 0.25) - k * 0.2;
      // Arms out at the target, then they close (wrap) as he lands; knees bent, not a stiff board.
      pose.arms[0].pitch = pose.arms[1].pitch = 2.0 - 0.5 * k; pose.arms[0].elbow = pose.arms[1].elbow = 0.3 + 0.9 * k;
      pose.arms[0].out = pose.arms[1].out = 0.2 - 0.45 * k;
      pose.legs[0].hip = -0.4; pose.legs[1].hip = -0.15; pose.legs[0].knee = 0.5 + 0.4 * k; pose.legs[1].knee = 0.9;
      break;
    }
    case 'smother': {
      // Falling on a loose ball: a short dive, chest down onto it, then curled around it on his side (both forearms
      // wrapped under him, knees drawn up) so it reads as "he's got it" without any text.
      const k = Math.min(1, t / 0.32), e = k * k * (3 - 2 * k);
      pose.noGait = true;
      pose.carryArm = 2;
      pose.rootPitch = 1.42 * e; pose.rootRoll = 0.3 * e; pose.rootY = Math.sin(k * Math.PI) * 0.12 - 0.03 * e; pose.lean = 0;
      for (const a of pose.arms) { a.pitch = 1.6 - 0.75 * e; a.elbow = 0.4 + 1.75 * e; a.out = 0.25 - 0.45 * e; }
      // Prone: a big hip bend would drive the thighs into the turf, so one knee comes up beside him (like 'down').
      pose.legs[0].hip = 0.25 + 0.5 * e; pose.legs[0].knee = 0.4 + 0.85 * e; pose.legs[0].out = 0.3 * e;
      pose.legs[1].hip = 0.15 - 0.05 * e; pose.legs[1].knee = 0.3 + 0.1 * e;
      pose.head = -0.2 - 0.25 * e; // tucked over the ball
      break;
    }
    case 'slide': {
      // Feet-first QB slide: hips drop to the turf, the body leans back, the lead leg shoots out straight in front, the
      // other folds under him (knee bent, foot under the hip); the ball clutched in both hands at the chest, chin tucked.
      const k = Math.min(1, t / 0.28), e = k * k * (3 - 2 * k);
      pose.noGait = true;
      pose.carryArm = 2;
      // Sat back ~40 deg (not flat on his back), lead leg along the turf, trail knee bent under, ball low at the chest.
      pose.rootY = -0.58 * e; pose.rootPitch = -0.62 * e; pose.lean = 0.05 * e; pose.crouch = 0;
      pose.legs[0].hip = 0.25 + 0.42 * e; pose.legs[0].knee = 0.5 * (1 - e) + 0.08;
      pose.legs[1].hip = 0.2 + 0.1 * e; pose.legs[1].knee = 0.5 + 1.5 * e; pose.legs[1].out = 0.2 * e;
      for (const a of pose.arms) { a.pitch = 0.45; a.elbow = 1.95; a.out = -0.18; }
      pose.head = 0.3 * e;
      break;
    }
    case 'cel_slide': {
      // UA3 touchdown slide (presentation.js, a clear runner ~1 in 4): feet first into the end zone like the QB slide with the ball
      // at the chest, then down flat on his back with the ball held up in both hands, the legs kicking; at the end (p.slideUp) he
      // sits up over one knee and stands, like the getup from his back.
      const ss = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
      const a = ss(t / 0.28), b = ss((t - 0.45) / 0.45), c = ss((t - 0.8) / 0.4);
      const u = p.slideUp || 0, u1 = ss(u / 0.5), u2 = ss((u - 0.5) / 0.5), up = 1 - u2;
      const kick = c * Math.max(0, 1 - Math.max(0, t - 2.6) / 0.8), s1 = Math.sin(t * 11), s2 = Math.sin(t * 11 + 2.4);
      pose.noGait = true;
      const lie = -0.62 * a - 0.8 * b;
      pose.rootPitch = lie * (1 - u1) + 0.55 * u1 * up; pose.rootY = (-0.58 * a + 0.55 * b) * (1 - u1); pose.lean = 0; pose.crouch = -0.35 * u1 * up;
      const L = pose.legs;
      L[0].hip = ((0.25 + 0.42 * a) * (1 - b) + (0.55 + 0.4 * kick * s1) * b) * (1 - u1) + (0.4 + 1.1 * u1) * u1 * up;
      L[0].knee = ((0.5 * (1 - a) + 0.08) * (1 - b) + (0.7 + 0.6 * kick * Math.max(0, s1)) * b) * (1 - u1) + (0.6 + 1.3 * u1) * u1 * up;
      L[1].hip = ((0.2 + 0.1 * a) * (1 - b) + (0.4 + 0.4 * kick * s2) * b) * (1 - u1) + (0.3 + 0.3 * u1) * u1 * up;
      L[1].knee = ((0.5 + 1.5 * a) * (1 - b) + (0.6 + 0.6 * kick * Math.max(0, s2)) * b) * (1 - u1) + (0.5 + 0.9 * u1) * u1 * up;
      L[1].out = 0.2 * a * (1 - b) * (1 - u1);
      const pump = 0.12 * Math.sin(t * 5) * c * (1 - u1);
      for (const ar of pose.arms) {
        ar.pitch = ((0.45 * (1 - c) + 1.45 * c + pump) * (1 - u1) + 0.6 * u1) * up;
        ar.elbow = ((1.95 * (1 - c) + 0.3 * c) * (1 - u1) + 0.5 * u1) * up;
        ar.out = -0.15 * (1 - u1);
      }
      pose.head = (0.3 * a * (1 - b) + 0.15 * b) * (1 - u1);
      break;
    }
    case 'strip':
      runLegs(Math.min(1, run));
      pose.arms[1].pitch = 2.2; pose.arms[1].elbow = 0.2;
      break;
    case 'celebrate': {
      // Teammates around the scorer (and the scorer before he picks a celebration): each on his own beat and with his own arms
      // (they used to bounce in perfect sync, both arms straight up).
      const id = p.id ?? 0, q = time * (5.2 + (id % 5) * 0.5) + id * 1.9;
      const hop = Math.max(0, Math.sin(q));
      pose.rootY = hop * (0.06 + (id % 3) * 0.04); pose.crouch = -0.05 * (1 - hop);
      pose.legs[0].knee = pose.legs[1].knee = 0.25 * (1 - hop); pose.legs[0].hip = pose.legs[1].hip = 0.15 * (1 - hop);
      pose.lean = -0.08 + Math.sin(q * 0.5) * 0.05;
      const style = id % 4;
      for (const [k, a] of pose.arms.entries()) {
        const w = Math.sin(q + k * (style === 1 ? Math.PI : 0.4));
        if (style === 2 && k === 0) { a.pitch = 0.4; a.elbow = 1.4; a.out = 0.3; continue; } // one fist pumping, the other down
        a.pitch = 2.5 + w * 0.35; a.elbow = 0.3 + Math.max(0, -w) * 0.6; a.out = 0.25 + (style === 3 ? 0.5 : 0) + w * 0.05;
      }
      break;
    }
    // ---- touchdown celebrations (scorer) ----
    case 'cel_spike': {
      // Wind up and spike the ball, then arms out.
      const k = Math.min(1, t / 0.55);
      pose.lean = k < 0.6 ? -0.15 : 0.35 * (1 - (k - 0.6) / 0.4) + 0.05;
      pose.arms[1].pitch = k < 0.6 ? 2.9 : 2.9 - (k - 0.6) / 0.4 * 2.6; pose.arms[1].elbow = 0.3;
      if (t > 0.8) { pose.arms[0].pitch = pose.arms[1].pitch = 2.5; pose.arms[0].out = pose.arms[1].out = 0.7; pose.lean = -0.1; }
      break;
    }
    case 'cel_point':
      // Point to the sky with both hands.
      pose.lean = -0.2; pose.head = -0.45;
      pose.arms[0].pitch = 2.7; pose.arms[1].pitch = 2.95; pose.arms[0].elbow = 0.35; pose.arms[1].elbow = 0.05; pose.arms[0].out = 0.25; pose.arms[1].out = 0.1;
      break;
    case 'cel_flex':
      // Wide stance, both arms flexed.
      pose.crouch = -0.08; pose.legs[0].out = pose.legs[1].out = 0.28; pose.legs[0].knee = pose.legs[1].knee = 0.3;
      pose.arms[0].pitch = pose.arms[1].pitch = 1.5; pose.arms[0].out = pose.arms[1].out = 0.85 + Math.sin(t * 7) * 0.06; pose.arms[0].elbow = pose.arms[1].elbow = 1.75;
      break;
    case 'cel_leap': {
      // Jump with arms up, every 1.1 s: a squat, the jump (about a foot off the turf, it used to be two), a give at the landing.
      const c = (t % 1.1) / 1.1;
      const air = c >= 0.2 && c < 0.62 ? Math.sin(((c - 0.2) / 0.42) * Math.PI) : 0;
      const squat = c < 0.2 ? Math.sin((c / 0.2) * Math.PI * 0.5) : c >= 0.62 && c < 0.8 ? Math.sin(((c - 0.62) / 0.18) * Math.PI) * 0.7 : c >= 0.8 ? 1 - (c - 0.8) / 0.2 : 0;
      pose.rootY = air * 0.38; pose.crouch = -0.16 * squat;
      pose.legs[0].hip = pose.legs[1].hip = 0.5 * squat + air * 0.35; pose.legs[0].knee = pose.legs[1].knee = 0.9 * squat + air * 0.6;
      pose.lean = 0.2 * squat - 0.08 * air;
      pose.arms[0].pitch = pose.arms[1].pitch = 2.6 + air * 0.4 - squat * 1.6; pose.arms[0].out = pose.arms[1].out = 0.35;
      break;
    }
    case 'cel_dance': {
      // Side to side with the arms swinging (the celebration wheel's "Dance").
      const w = Math.sin(t * 7);
      pose.rootRoll = w * 0.12; pose.twist = w * 0.35; pose.rootY = Math.abs(Math.cos(t * 7)) * 0.12;
      pose.legs[0].out = 0.2 + Math.max(0, w) * 0.3; pose.legs[1].out = 0.2 + Math.max(0, -w) * 0.3; pose.legs[0].knee = pose.legs[1].knee = 0.45;
      pose.arms[0].pitch = 1.9 + w * 0.6; pose.arms[1].pitch = 1.9 - w * 0.6; pose.arms[0].out = pose.arms[1].out = 0.55; pose.arms[0].elbow = pose.arms[1].elbow = 0.9;
      break;
    }
    case 'cel_first':
      // First down: the runner pops up and points the way the offense is going.
      pose.lean = 0.05; pose.arms[1].pitch = 1.6; pose.arms[1].elbow = 0.02; pose.arms[1].out = 0.05; pose.arms[0].pitch = 0.3; pose.arms[0].elbow = 1.2;
      break;
    case 'cel_sack':
      // Sack: arms out wide, chest up, a little shimmy.
      pose.lean = -0.18; pose.head = -0.3; pose.rootY = Math.abs(Math.sin(t * 5)) * 0.08;
      pose.arms[0].pitch = pose.arms[1].pitch = 1.4; pose.arms[0].out = pose.arms[1].out = 1.25 + Math.sin(t * 9) * 0.1; pose.arms[0].elbow = pose.arms[1].elbow = 0.25;
      pose.legs[0].out = pose.legs[1].out = 0.25;
      break;
    case 'cel_pick':
      // Interception: the ball held up high in one hand.
      pose.lean = -0.1; pose.head = -0.35; pose.arms[1].pitch = 3.0; pose.arms[1].elbow = 0.05; pose.arms[0].pitch = 0.9; pose.arms[0].elbow = 1.3;
      pose.rootY = Math.abs(Math.sin(t * 4)) * 0.05;
      break;
    // ---- more celebrations (D7): our own, picked per player / play count in presentation.js ----
    case 'cel_flexsky': {
      // Sack: both arms flexed, then both pointing to the sky.
      const k = Math.min(1, Math.max(0, (t - 0.7) / 0.35)); // 0 flexed -> 1 pointing
      pose.crouch = -0.08 * (1 - k); pose.legs[0].out = pose.legs[1].out = 0.28 * (1 - k) + 0.12; pose.legs[0].knee = pose.legs[1].knee = 0.3;
      pose.lean = -0.1 - 0.15 * k; pose.head = -0.2 - 0.3 * k;
      for (const a of pose.arms) {
        a.pitch = 1.5 + (2.95 - 1.5) * k; a.elbow = 1.75 + (0.05 - 1.75) * k;
        a.out = 0.85 + Math.sin(t * 7) * 0.06 * (1 - k) + (0.14 - 0.85) * k;
      }
      pose.rootY = k * Math.abs(Math.sin(t * 6)) * 0.04;
      break;
    }
    case 'cel_spin': {
      // A slow spin with the arms out (one full turn over ~1.6 s).
      const u = Math.min(1, t / 1.6), e = u * u * (3 - 2 * u);
      pose.rootYaw = e * Math.PI * 2; pose.crouch = -0.05; pose.legs[0].knee = pose.legs[1].knee = 0.3; pose.legs[0].out = pose.legs[1].out = 0.14;
      pose.lean = -0.05; pose.head = -0.25; pose.rootRoll = Math.sin(e * Math.PI) * 0.06;
      pose.arms[0].pitch = pose.arms[1].pitch = 1.45; pose.arms[0].out = pose.arms[1].out = 1.3; pose.arms[0].elbow = pose.arms[1].elbow = 0.15;
      break;
    }
    case 'cel_ballup': {
      // Interception: the ball held up high in one hand, backpedalling away from the play (presentation.js walks him back).
      const sw = Math.sin(t * 8);
      pose.lean = -0.18; pose.head = -0.4;
      pose.arms[1].pitch = 3.0; pose.arms[1].elbow = 0.05; pose.arms[1].out = 0.2;
      pose.arms[0].pitch = 0.5 + sw * 0.35; pose.arms[0].elbow = 1.2; pose.arms[0].out = 0.35;
      pose.legs[0].hip = -0.2 + sw * 0.4; pose.legs[1].hip = -0.2 - sw * 0.4;
      pose.legs[0].knee = 0.35 + Math.max(0, -sw) * 0.8; pose.legs[1].knee = 0.35 + Math.max(0, sw) * 0.8;
      pose.rootY = Math.abs(Math.cos(t * 8)) * 0.04;
      break;
    }
    case 'cel_bow': {
      // Touchdown: a bow. One hand sweeps across the belly, the other behind his back; down, a hold, back up.
      const dn = Math.min(1, Math.max(0, (t - 0.3) / 0.45)), up = Math.min(1, Math.max(0, (t - 1.3) / 0.5)), k = dn * (1 - up);
      const e = k * k * (3 - 2 * k);
      pose.lean = 0.95 * e; pose.head = -0.55 * e + -0.1; pose.crouch = -0.04 * e;
      pose.legs[0].out = pose.legs[1].out = 0.05; pose.legs[0].hip = pose.legs[1].hip = 0.1 * e; pose.legs[0].knee = pose.legs[1].knee = 0.1 + 0.1 * e;
      pose.arms[1].pitch = 0.9 + 0.2 * e; pose.arms[1].elbow = 1.7; pose.arms[1].out = -0.25;
      pose.arms[0].pitch = -0.7; pose.arms[0].elbow = 1.4; pose.arms[0].out = 0.12;
      break;
    }
    case 'cel_heel': {
      // Touchdown: a jump with a heel click (legs wide on the way up, together with the heels kicked back at the top).
      const c = (t % 1.0), air = c >= 0.15 && c < 0.7 ? Math.sin(((c - 0.15) / 0.55) * Math.PI) : 0;
      const squat = c < 0.15 ? Math.sin((c / 0.15) * Math.PI * 0.5) : c >= 0.7 && c < 0.85 ? Math.sin(((c - 0.7) / 0.15) * Math.PI) * 0.7 : 0;
      const click = Math.max(0, (air - 0.75) / 0.25); // 1 at the top of the jump
      pose.rootY = air * 0.4; pose.crouch = -0.14 * squat;
      pose.legs[0].hip = pose.legs[1].hip = 0.4 * squat - 0.15 * air; pose.legs[0].knee = pose.legs[1].knee = 0.8 * squat + air * (0.4 + 1.1 * click);
      pose.legs[0].out = pose.legs[1].out = 0.45 * air * (1 - click) + 0.08;
      pose.arms[0].pitch = pose.arms[1].pitch = 1.3 + 0.8 * air; pose.arms[0].out = pose.arms[1].out = 0.9; pose.arms[0].elbow = pose.arms[1].elbow = 0.3;
      pose.lean = 0.05 * squat - 0.1 * air;
      break;
    }
    case 'cel_salute': {
      // Touchdown: a salute to the crowd (hand to the brow), then both arms up and swaying to the stands.
      const w = Math.min(1, Math.max(0, (t - 0.9) / 0.4));
      pose.lean = -0.08; pose.head = -0.25 * w - 0.05; pose.rootRoll = Math.sin(t * 3.2) * 0.05 * w;
      pose.legs[0].out = pose.legs[1].out = 0.1;
      pose.arms[1].pitch = 1.55 + (2.3 - 1.55) * w; pose.arms[1].out = 0.85 + (0.7 - 0.85) * w; pose.arms[1].elbow = 2.3 + (0.15 - 2.3) * w;
      pose.arms[0].pitch = 0.1 + (2.3 - 0.1) * w; pose.arms[0].out = 0.2 + (0.7 - 0.2) * w; pose.arms[0].elbow = 0.3 + (0.15 - 0.3) * w;
      if (w > 0.9) { const sw = Math.sin(t * 3.2); pose.arms[0].out += sw * 0.15; pose.arms[1].out -= sw * 0.15; }
      break;
    }
    case 'cel_chest': {
      // Touchdown: a leap chest first, elbows back, timed on the game clock so a teammate's jump meets his.
      const c = (time % 1.1) / 1.1, air = c >= 0.2 && c < 0.62 ? Math.sin(((c - 0.2) / 0.42) * Math.PI) : 0;
      const squat = c < 0.2 ? Math.sin((c / 0.2) * Math.PI * 0.5) : c >= 0.62 && c < 0.8 ? Math.sin(((c - 0.62) / 0.18) * Math.PI) * 0.7 : c >= 0.8 ? 1 - (c - 0.8) / 0.2 : 0;
      pose.rootY = air * 0.38; pose.crouch = -0.16 * squat;
      pose.legs[0].hip = pose.legs[1].hip = 0.5 * squat + air * 0.3; pose.legs[0].knee = pose.legs[1].knee = 0.9 * squat + air * 0.7;
      pose.lean = 0.1 * squat - 0.3 * air; pose.head = -0.2 * air;
      pose.arms[0].pitch = pose.arms[1].pitch = -0.2 - air * 0.7 + squat * 0.3; pose.arms[0].elbow = pose.arms[1].elbow = 1.3; pose.arms[0].out = pose.arms[1].out = 0.55 + air * 0.35;
      break;
    }
    case 'hold':
      // Field-goal holder: down on his right knee, leaning in, hands out low and forward for the snap, then the spot.
      pose.crouch = -0.48; pose.lean = 0.42; pose.head = 0.1;
      pose.legs[0].hip = 1.35; pose.legs[0].knee = 1.55; pose.legs[0].out = 0.12;
      pose.legs[1].hip = -0.1; pose.legs[1].knee = 1.6; pose.legs[1].out = 0.05; pose.legs[1].flat = 0;
      pose.arms[0].pitch = pose.arms[1].pitch = 1.0; pose.arms[0].elbow = pose.arms[1].elbow = 0.45; pose.arms[0].out = pose.arms[1].out = -0.05;
      pose.noGait = true; // the planted-feet IK would stand him up
      // GH2: a high snap: he comes up off the knee and reaches over his head for it.
      if (sim?.kick?.badSnap && sim.ball.state === 'snap') {
        const u = Math.sin(Math.PI * Math.min(1, sim.ball.t / (sim.ball.T || 0.7)));
        pose.lean -= 0.5 * u; pose.crouch += 0.2 * u; pose.head -= 0.5 * u;
        for (const a of pose.arms) { a.pitch += 1.6 * u; a.elbow *= 1 - 0.6 * u; }
      }
      if (sim?.kick?.launched) { // TD5: the hands come off the ball as the foot arrives: pulled back up to the chest
        const u = Math.min(1, Math.max(0, (sim.t - (sim.kick.launchT ?? sim.t)) / 0.12));
        for (const a of pose.arms) { a.pitch += (0.45 - a.pitch) * u; a.elbow += (1.5 - a.elbow) * u; a.out += (0.15 - a.out) * u; }
        pose.head += (-0.15 - pose.head) * u; // eyes up after the ball
      }
      break;
    case 'kneel':
      // Victory formation: down on the right knee, left foot planted, ball tucked; hips drop straight down, no lunge.
      // the back knee on the turf whatever the body's leg length (a fixed -0.5 left the new body's knee 9 cm up)
      pose.crouch = 0.035 + BIND.thigh * Math.cos(0.08) - BIND.hipH; pose.lean = 0.12; pose.head = -0.15;
      pose.legs[0].hip = 1.45; pose.legs[0].knee = 1.5; pose.legs[0].out = 0.08;
      pose.legs[1].hip = -0.08; pose.legs[1].knee = 1.55; pose.legs[1].out = 0.05; pose.legs[1].flat = 0;
      pose.arms[1].pitch = 0.55; pose.arms[1].elbow = 1.9; pose.arms[1].out = -0.3;
      pose.arms[0].pitch = 0.6; pose.arms[0].elbow = 1.75; pose.arms[0].out = 0.3; // EF9: the other hand covers the ball too
      break;
    case 'huddle':
      // Hands on knees in the huddle, listening for the call.
      // (a deeper bend than before: ~30 degrees read as straight legs on the new padded pants; feet stay on the turf: groundFeet)
      pose.crouch = -0.2; pose.lean = 0.62; pose.head = -0.12;
      pose.legs[0].hip = pose.legs[1].hip = 0.6; pose.legs[0].knee = pose.legs[1].knee = 0.95; pose.legs[0].out = pose.legs[1].out = 0.14;
      pose.arms[0].pitch = pose.arms[1].pitch = 0.95; pose.arms[0].elbow = pose.arms[1].elbow = 0.3; pose.arms[0].out = pose.arms[1].out = 0.2;
      {
        // Alive in the huddle (the user: hands that move): breathing, the hands shift on the knees, now and then one comes off
        // to wipe / adjust and goes back; each player on his own beat.
        const hq = time * 1.1 + (p.id ?? 0) * 1.37;
        pose.lean += Math.sin(hq * 1.7) * 0.025; pose.rootY = Math.sin(hq * 1.7) * 0.004;
        for (const [k, a] of pose.arms.entries()) { a.pitch += Math.sin(hq + k * 2.1) * 0.05; a.elbow += Math.max(0, Math.sin(hq * 0.8 + k)) * 0.15; }
        const off = (hq * 0.4 + (p.id ?? 0)) % 4;
        if (off < 0.8) {
          const e = Math.sin((off / 0.8) * Math.PI), a = pose.arms[(p.id ?? 0) % 2];
          a.pitch += (1.0 - a.pitch) * e; a.elbow += (1.6 - a.elbow) * e; a.out += (0.05 - a.out) * e;
        }
      }
      break;
    case 'sit':
      // A reserve on the bench (Dec 2026): hips on the seat (bench top 0.48 yd), thighs level, shins down, forearms on the
      // thighs, leaning in to watch; a slow breath and now and then a look along the bench.
      {
        const sq = time * 0.5 + (p.id ?? 0) * 1.9;
        pose.crouch = 0.53 - BIND.hipH; pose.lean = 0.32 + Math.sin(sq) * 0.03; pose.head = -0.25;
        pose.legs[0].hip = pose.legs[1].hip = 1.75; pose.legs[0].knee = pose.legs[1].knee = 1.65; // knees a touch up: level thighs put the soles ~0.1 yd in the turf
        pose.legs[0].out = 0.16; pose.legs[1].out = 0.2; pose.legs[0].flat = pose.legs[1].flat = 1;
        pose.arms[0].pitch = pose.arms[1].pitch = 0.75; pose.arms[0].elbow = pose.arms[1].elbow = 1.1; pose.arms[0].out = pose.arms[1].out = 0.08;
        pose.headYaw = Math.sin(sq * 0.37) > 0.8 ? Math.sin(sq * 2) * 0.5 : 0;
        pose.noGait = true;
      }
      break;
    case 'playsheet':
      // Head coach calling the play: the sheet up over his mouth in the right hand (forearm folded up), the left arm hanging.
      pose.lean = 0.06; pose.head = 0.12;
      pose.arms[1].pitch = 0.45; pose.arms[1].elbow = 2.45; pose.arms[1].out = -0.45;
      pose.arms[0].pitch = 0.15; pose.arms[0].elbow = 0.35; pose.arms[0].out = 0.05;
      break;
    case 'readsheet': {
      // Walking the sideline reading the call sheet (coordinators, coaches on the move): both hands on it at the chest, eyes down
      // on it, a look up at the field now and then.
      runLegs(0.35);
      const up = smooth01(0.55, 0.8, Math.sin(t * 0.9 + (p.id || 0)));
      pose.lean = 0.06; pose.head = 0.42 - 0.5 * up;
      pose.arms[1].pitch = 0.55; pose.arms[1].elbow = 1.45; pose.arms[1].out = -0.38;
      pose.arms[0].pitch = 0.5; pose.arms[0].elbow = 1.5; pose.arms[0].out = -0.42;
      break;
    }
    case 'clap':
      // Breaking the huddle.
      pose.lean = 0.25; pose.arms[0].pitch = pose.arms[1].pitch = 1.4 + Math.sin(t * 14) * 0.15; pose.arms[0].elbow = pose.arms[1].elbow = 0.6;
      pose.arms[0].out = pose.arms[1].out = -0.25 + Math.max(0, Math.sin(t * 14)) * 0.2;
      break;
    // ---- officials' signals ----
    case 'sig_safety':
      // R11: palms together over the head (arms up, elbows bent in so the hands meet above the helmet).
      pose.lean = 0; pose.arms[0].pitch = pose.arms[1].pitch = 2.9; pose.arms[0].elbow = pose.arms[1].elbow = 1.1; pose.arms[0].out = pose.arms[1].out = 0.45; pose.arms[0].twist = pose.arms[1].twist = -1.3;
      break;
    case 'sig_td':
      pose.lean = 0; pose.arms[0].pitch = pose.arms[1].pitch = 3.1; pose.arms[0].elbow = pose.arms[1].elbow = 0; pose.arms[0].out = pose.arms[1].out = 0.08;
      break;
    case 'sig_incomplete': {
      // Arms crossing back and forth at waist height.
      const w = Math.sin(t * 9);
      pose.lean = 0; pose.arms[0].pitch = pose.arms[1].pitch = 0.9; pose.arms[0].elbow = pose.arms[1].elbow = 0;
      pose.arms[0].out = pose.arms[1].out = -0.25 + w * 0.7;
      break;
    }
    case 'sig_side':
      // EK4: the referee points straight out to his right at the side that fouled (presentation turns him so his right faces it).
      pose.lean = 0; pose.arms[1].pitch = 0.15; pose.arms[1].elbow = 0; pose.arms[1].out = 1.5; pose.head = 0;
      break;
    case 'sig_first':
      // Point downfield with the right arm.
      pose.lean = 0; pose.arms[1].pitch = 1.55; pose.arms[1].elbow = 0; pose.arms[1].out = 0.05;
      break;
    case 'sig_short':
      // Short at the measurement: both hands out in front, a few inches apart.
      pose.lean = 0.05; pose.arms[0].pitch = pose.arms[1].pitch = 1.45; pose.arms[0].elbow = pose.arms[1].elbow = 0.35;
      pose.arms[0].out = pose.arms[1].out = -0.32;
      break;
    case 'sig_flag':
      // Throwing the flag.
      runLegs(Math.min(0.6, run)); pose.arms[1].pitch = 2.6 - Math.min(1, t / 0.3) * 1.2; pose.arms[1].elbow = 0.3;
      break;
    case 'sig_holding':
      pose.lean = 0; pose.arms[0].pitch = pose.arms[1].pitch = 1.3; pose.arms[0].elbow = 0.9; pose.arms[1].elbow = 0.5;
      pose.arms[0].out = -0.45; pose.arms[1].out = -0.2; // one hand grips the other wrist
      break;
    case 'sig_offside':
      pose.lean = 0; pose.arms[0].pitch = pose.arms[1].pitch = 0.25; pose.arms[0].elbow = pose.arms[1].elbow = 1.7; pose.arms[0].out = pose.arms[1].out = 0.75; // hands on hips
      break;
    case 'sig_pi':
      pose.lean = 0.05; pose.arms[0].pitch = pose.arms[1].pitch = 1.55 + Math.sin(t * 6) * 0.1; pose.arms[0].elbow = pose.arms[1].elbow = 0.1; pose.arms[0].out = pose.arms[1].out = -0.05; // push
      break;
    case 'sig_false_start': {
      const w = Math.sin(t * 10);
      pose.lean = 0; pose.arms[0].pitch = 1.3 + w * 0.3; pose.arms[1].pitch = 1.3 - w * 0.3; pose.arms[0].elbow = pose.arms[1].elbow = 1.6; pose.arms[0].out = pose.arms[1].out = -0.2; // rolling forearms
      break;
    }
    case 'sig_personal':
      pose.lean = 0; pose.arms[0].pitch = 0.9; pose.arms[0].elbow = 1.6; pose.arms[1].pitch = 2.9; pose.arms[1].elbow = 1.4; pose.arms[1].out = 0.3; // chop at the wrist overhead
      break;
    case 'sig_formation':
      // Forearms folded across the chest.
      pose.lean = 0; pose.arms[0].pitch = pose.arms[1].pitch = 1.2; pose.arms[0].elbow = pose.arms[1].elbow = 1.9; pose.arms[0].out = pose.arms[1].out = -0.55;
      break;
    case 'sig_motion':
      // One flat hand sweeping sideways at shoulder height.
      pose.lean = 0; pose.arms[1].pitch = 1.5; pose.arms[1].elbow = 0.1; pose.arms[1].out = 0.2 + Math.sin(t * 5) * 0.6;
      break;
    case 'sig_contact':
      // One open hand pushed forward, the other at the side.
      pose.lean = 0.05; pose.arms[1].pitch = 1.5 + Math.sin(t * 7) * 0.08; pose.arms[1].elbow = 0.2 + Math.max(0, Math.sin(t * 7)) * 0.4; pose.arms[1].out = 0;
      break;
    case 'sig_grounding':
      // Both palms pushed down and out, toward the ground.
      pose.lean = 0.1; pose.arms[0].pitch = pose.arms[1].pitch = 0.7 + Math.sin(t * 6) * 0.15; pose.arms[0].elbow = pose.arms[1].elbow = 0.2; pose.arms[0].out = pose.arms[1].out = 0.35;
      break;
    case 'sig_kicker':
      // Personal-foul chop, then a kicking swing of the arm.
      pose.lean = 0; pose.arms[0].pitch = 0.9; pose.arms[0].elbow = 1.6;
      pose.arms[1].pitch = (t % 2) < 1 ? 2.9 : 0.4 + Math.sin(t * 7) * 0.9; pose.arms[1].elbow = (t % 2) < 1 ? 1.4 : 0.1; pose.arms[1].out = 0.25;
      break;
    case 'callplay': {
      // The quarterback calling the play to the huddle: upright, leaning in a little, one hand working with the call (a chop,
      // a point to a receiver), the other at his side; a nod on the snap count.
      const q = t * 2.6 + (p.id ?? 0);
      pose.lean = 0.18 + Math.sin(q * 0.5) * 0.04; pose.head = 0.05 + Math.max(0, Math.sin(q * 1.3)) * 0.08;
      const a = pose.arms[1], b = pose.arms[0];
      const beat = (t % 2.4) / 2.4;
      if (beat < 0.55) { a.pitch = 0.9 + Math.sin(q * 2) * 0.25; a.elbow = 1.35 + Math.sin(q * 2 + 1) * 0.3; a.out = 0.05; } // talking hand
      else { const e = Math.sin(((beat - 0.55) / 0.45) * Math.PI); a.pitch = 0.9 + 0.6 * e; a.elbow = 1.35 - 1.1 * e; a.out = 0.05 + 0.4 * e; } // a point
      b.pitch = 0.2 + Math.sin(q * 0.7) * 0.05; b.elbow = 0.6 + Math.sin(q) * 0.1; b.out = 0.24;
      break;
    }
    case 'callsignal': {
      // The defensive signal caller relaying the call: both hands up giving signs, changing every half second or so.
      const q = t * 1.9 + (p.id ?? 0), sgn = Math.floor(q) % 4;
      pose.lean = 0.12; pose.head = 0.05;
      const shapes = [[1.6, 0.3, 0.3, 0.9, 1.6, 0.2], [0.9, 1.6, 0.15, 1.6, 0.3, 0.35], [1.25, 1.1, 0.25, 1.25, 1.1, 0.25], [2.2, 0.4, 0.5, 0.5, 1.2, 0.2]][sgn];
      const f = q - Math.floor(q), blend = Math.min(1, f * 4); // snap into each sign
      const prev = [[2.2, 0.4, 0.5, 0.5, 1.2, 0.2], [1.6, 0.3, 0.3, 0.9, 1.6, 0.2], [0.9, 1.6, 0.15, 1.6, 0.3, 0.35], [1.25, 1.1, 0.25, 1.25, 1.1, 0.25]][sgn];
      const v = shapes.map((x, k) => prev[k] + (x - prev[k]) * blend);
      pose.arms[1].pitch = v[0]; pose.arms[1].elbow = v[1]; pose.arms[1].out = v[2];
      pose.arms[0].pitch = v[3]; pose.arms[0].elbow = v[4]; pose.arms[0].out = v[5];
      break;
    }
    case 'huddle_stand': {
      // The back row of the huddle: standing tall, hands on the hips, listening; shifting weight now and then.
      const q = t * 1.2 + (p.id ?? 0) * 1.7;
      pose.lean = 0.08 + Math.sin(q * 0.6) * 0.03; pose.head = -0.02 + Math.sin(q * 0.9) * 0.03;
      pose.rootRoll = Math.sin(q * 0.4) * 0.03;
      for (const [k, a] of pose.arms.entries()) { a.pitch = -0.15 + Math.sin(q + k) * 0.04; a.out = 0.62; a.elbow = 1.75 + Math.sin(q * 0.8 + k * 2) * 0.08; }
      break;
    }
    case 'walk_hips':
      // Walking back after the play, hands on the hips (presentation.js).
      runLegs(0.35);
      pose.lean = 0.02; pose.head = 0.05;
      for (const a of pose.arms) { a.pitch = -0.15; a.out = 0.62; a.elbow = 1.75; }
      break;
    case 'tend': {
      // A trainer down on one knee beside an injured player (E10): leaning in, one hand on his shoulder, the other on his leg.
      pose.crouch = 0.035 + BIND.thigh * Math.cos(0.08) - BIND.hipH; pose.lean = 0.42; pose.head = -0.3;
      pose.legs[0].hip = 1.45; pose.legs[0].knee = 1.5; pose.legs[0].out = 0.08;
      pose.legs[1].hip = -0.08; pose.legs[1].knee = 1.55; pose.legs[1].out = 0.05; pose.legs[1].flat = 0;
      pose.arms[0].pitch = 1.15 + Math.sin(t * 1.6) * 0.04; pose.arms[0].elbow = 0.5; pose.arms[0].out = 0.1;
      pose.arms[1].pitch = 1.0; pose.arms[1].elbow = 0.7; pose.arms[1].out = 0.18;
      pose.noGait = true;
      break;
    }
    case 'assist':
      // A trainer walking an injured player off (E10): the arm next to him reaches across his back, the other swings a little.
      runLegs(0.3);
      pose.lean = 0.04; pose.head = 0.05;
      pose.arms[p.assistSide > 0 ? 1 : 0].pitch = 0.5; pose.arms[p.assistSide > 0 ? 1 : 0].out = 0.2; pose.arms[p.assistSide > 0 ? 1 : 0].elbow = 1.0;
      break;
    case 'hobble': {
      // The injured player on his feet between two trainers (E10): an arm over each one's shoulders, weight on them, head down,
      // short stiff steps with the bad leg barely loaded.
      runLegs(0.18);
      const bad = (p.id ?? 0) % 2;
      pose.lean = 0.12; pose.head = 0.42; pose.twist = 0; pose.rootY = -0.01;
      for (const a of pose.arms) { a.pitch = 0.1; a.out = 1.32; a.elbow = 0.35; }
      pose.legs[bad].hip *= 0.4; pose.legs[bad].knee = 0.3;
      break;
    }
    case 'coinwait':
      // The referee holding the coin (E10): right hand out, palm up, at the belt.
      pose.lean = 0.0; pose.head = 0.12;
      pose.arms[1].pitch = 0.6; pose.arms[1].elbow = 1.1; pose.arms[1].out = 0.12;
      pose.arms[0].pitch = 0.1; pose.arms[0].elbow = 0.5; pose.arms[0].out = 0.3;
      break;
    case 'coinflip': {
      // The toss (E10): the hand cocks in, flicks up (t 0.2-0.35), follows the coin up, then comes back down open to catch it.
      const up = Math.max(0, Math.min(1, (t - 0.2) / 0.15)), down = Math.max(0, Math.min(1, (t - 0.9) / 0.5));
      pose.lean = -0.04 * up; pose.head = -0.35 * Math.sin(Math.min(1, t / 0.9) * Math.PI);
      pose.arms[1].pitch = 0.6 + up * 0.5 - down * 0.5; pose.arms[1].elbow = 1.1 - up * 0.7 + down * 0.7; pose.arms[1].out = 0.12;
      pose.arms[0].pitch = 0.1; pose.arms[0].elbow = 0.5; pose.arms[0].out = 0.3;
      break;
    }
    case 'slap': {
      // CI3: after a big stop the defender drops to a knee-bend and slaps the turf with an open hand, twice, then straightens.
      const d = Math.max(0, Math.min(1, t / 0.25)), hit = Math.max(0, Math.sin(t * 11)) * (t < 0.9 ? 1 : 0);
      // down on one knee like the kneel pose, chest over the front thigh
      pose.crouch = (0.035 + BIND.thigh * Math.cos(0.08) - BIND.hipH) * d; pose.lean = 0.75 * d; pose.head = -0.35;
      pose.legs[0].hip = 1.45 * d; pose.legs[0].knee = 1.5 * d; pose.legs[1].hip = -0.08 * d; pose.legs[1].knee = 1.55 * d; pose.legs[1].flat = 0;
      pose.arms[1].pitch = (0.9 + hit * 0.5) * d; pose.arms[1].elbow = 0.3 - hit * 0.2; pose.arms[1].out = 0.2;
      pose.arms[0].pitch = 0.6; pose.arms[0].elbow = 0.9; pose.arms[0].out = 0.3;
      break;
    }
    case 'chestbump': {
      // CI5: two teammates, a short hop in and a shoulder / chest bump at t ~0.3, fists up beside the chest, then back.
      const hop = Math.sin(Math.min(1, t / 0.45) * Math.PI), bump = Math.exp(-(((t - 0.32) / 0.07) ** 2));
      pose.rootY = hop * 0.1; pose.lean = -0.1 + 0.3 * bump; pose.head = -0.15;
      for (const a of pose.arms) { a.pitch = 0.9; a.elbow = 1.9; a.out = 0.35 - 0.2 * bump; }
      break;
    }
    case 'frustrated':
      // Hands on the helmet after a pass he couldn't get.
      pose.lean = -0.04; pose.head = 0.12 + Math.sin(t * 3) * 0.04;
      for (const a of pose.arms) { a.pitch = 2.55; a.out = 0.55; a.elbow = 2.15; }
      break;
    case 'hi5': {
      // A high five: the right hand goes up and slaps (t 0.25), then comes down.
      const up = Math.min(1, t / 0.22) * (t > 0.55 ? Math.max(0, 1 - (t - 0.55) / 0.25) : 1);
      pose.arms[1].pitch = 0.2 + up * 2.65; pose.arms[1].elbow = 0.5 - up * 0.3; pose.arms[1].out = 0.2;
      pose.lean = -0.05 * up;
      break;
    }
    case 'helpup': {
      // Helping a teammate up (presentation.js): bend and reach the right hand down to him, then sit back and pull.
      // A staggered base, knees bent (not a stiff bow at the waist): reach, then sit the hips back and pull with the arm.
      const pull = Math.min(1, Math.max(0, (t - 0.3) / 0.55)), up = Math.max(0, Math.min(1, (t - 0.85) / 0.4));
      pose.crouch = -0.16 - 0.06 * pull + 0.18 * up; pose.lean = 0.5 - pull * 0.55 + up * 0.1; pose.head = -0.35 + pull * 0.3;
      pose.arms[1].pitch = 1.3 - pull * 0.5; pose.arms[1].elbow = 0.1 + pull * 0.9; pose.arms[1].out = 0.06;
      pose.arms[0].pitch = 0.3 - pull * 0.4; pose.arms[0].elbow = 0.7; pose.arms[0].out = 0.3; // the free arm out for balance
      pose.legs[1].hip = 0.55 * (1 - up) + 0.1; pose.legs[1].knee = 0.75 * (1 - up) + 0.1; // front leg
      pose.legs[0].hip = -0.1 + 0.4 * (1 - up) * (1 - pull); pose.legs[0].knee = 0.6 * (1 - up) + 0.1; // back leg
      break;
    }
    case 'tired':
      // Spent: half the players (by id) stand with hands on hips, chest heaving, the rest bend over with hands on knees (G7).
      if ((p.id ?? 0) % 2 === 1) {
        const br = Math.sin(t * 5 + p.id);
        pose.crouch = -0.04; pose.lean = -0.06 + br * 0.03; pose.head = 0.12 + br * 0.04; // head back, gulping air
        for (const a of pose.arms) { a.pitch = -0.15; a.out = 0.62; a.elbow = 1.75; }
        pose.rootY = br * 0.008;
        break;
      }
      // Hands on knees, breathing hard.
      pose.crouch = -0.12; pose.lean = 0.75 + Math.sin(t * 5) * 0.04; pose.head = -0.3; // (crouch was +0.22: a raised, stiff-legged bow)
      pose.arms[0].pitch = pose.arms[1].pitch = 1.05; pose.arms[0].elbow = pose.arms[1].elbow = 0.25;
      pose.arms[0].out = pose.arms[1].out = 0.12;
      break;
    case 'sig_timeout':
      // Timeout: both arms overhead, hands crossing back and forth.
      pose.lean = 0; pose.arms[0].pitch = pose.arms[1].pitch = 2.9; pose.arms[0].elbow = pose.arms[1].elbow = 0.15;
      pose.arms[0].out = pose.arms[1].out = -0.35 + Math.sin(t * 8) * 0.3;
      break;
    case 'sig_spot':
      // Spotting the ball / waving the play dead.
      pose.lean = 0.1; pose.arms[1].pitch = 2.8; pose.arms[1].elbow = 0.2; pose.arms[1].out = 0.4 + Math.sin(t * 8) * 0.25;
      break;
    default: // run
      runLegs(Math.min(1.05, 0.25 + run * 0.85));
      {
        // Get-off (D6): a rusher fires out of his stance in the first ~0.35 s: pad level low, a long first step, arms ripping forward.
        const g = getOff(p, sim);
        if (g > 0) {
          pose.crouch -= 0.2 * g; pose.lean += 0.4 * g; pose.head = -0.2 * g + pose.head * (1 - g);
          pose.legs[0].hip += 0.45 * g; pose.legs[1].hip -= 0.15 * g; // lead leg drives out, the back leg pushes
          pose.arms[0].pitch += 1.1 * g; pose.arms[1].pitch += 1.0 * g; // hands ripping up into the blocker
          pose.arms[0].elbow *= 1 - 0.55 * g; pose.arms[1].elbow *= 1 - 0.55 * g;
        }
      }
  }
  // Quarterback before the throw / handoff (UPDATE 5.0): the ball rides high at the chest in both hands; on a drop his
  // shoulders turn side-on (throwing shoulder back); a play-action fake reaches the ball out toward the back and pulls it
  // back; on a handoff the arm on the back's side extends the ball into his belly. The back forms a pocket at the mesh.
  const qbDone = qbCarriage(pose, p, sim, time);
  { const pu = pumpPhase(p, sim); if (pu != null) pumpPose(pose, p, pu); } // K2
  if (!p.coach) offenseCues(pose, p, sim, time, true); // K9 / K10 / K16 / K17: lower body (before the planted-feet IK)
  if (!p.coach) backCues(pose, p, sim, time, true); // AK / AL: backs and receivers, lower body
  rushMoveOverlay(pose, p, sim);
  accents(pose, p, sim, time);
  lineCues(pose, p, sim, time);
  lineCues2(pose, p, sim, time); // AO1-AO10
  defCues3(pose, p, sim, time); // BC1 / BC3 / BC4 / BC7 / BC8 / BC10
  polishCues(pose, p, sim, time); // BH6-BH10, CI1, CI8
  qbCues2(pose, p, sim, time); // CF4 / CF6 / CF7 / CF8, CI9
  eventCues(pose, p, sim, time); // DA1-DA10, DI6-DI8
  cuesD2(pose, p, sim, time); // DF6 / DF8 / DG4 / DG8 / DG9
  releaseMove(pose, p, sim);
  looseChase(pose, p, sim);
  // Sacked: a passer who goes down with the ball clutches it in both hands at his chest (ball security), arms off the springs.
  const sb = sim?.ball;
  if (sb && sb.carrier === p.id && sb.state === 'held' && p.task?.type === 'qb_pass' && !sim.passThrown && (p.anim === 'falling' || p.anim === 'down' || p.anim === 'getup')) {
    for (const a of pose.arms) { a.pitch = 0.95; a.elbow = 2.05; a.out = -0.32; a.twist = 0; }
    pose.carryArm = 2;
  }
  // An official carrying the ball to the next spot (presentation.js spotStep) cradles it in his right arm.
  if (p.refBall) { const a = pose.arms[1]; a.pitch = 0.55; a.elbow = 2.0; a.out = -0.2; a.twist = 0; pose.carryArm = 1; }
  // A ball carrier cradles it in the right arm (both arms when protecting it) instead of pumping that arm.
  const b = sim?.ball;
  if (!qbDone && b && b.carrier === p.id && !p.noBall && b.state === 'held' && CARRY_ANIMS.has(p.anim) && p.anim !== 'slide' && p.anim !== 'smother' && p.slot !== undefined && (!(p.task?.type === 'qb_pass' && !sim.passThrown) || isScrambling(p, sim))) {
    // K13: the picture's ball arm follows the sim's after a short, visible move across the chest.
    const bs = ballArmState(p, time, p.anim === 'run' || p.anim === 'idle', sim && ((to) => armShut(p, sim, to)));
    const left = bs.arm === 0;
    const a = pose.arms[left ? 0 : 1];
    a.pitch = 0.55; a.elbow = 2.0; a.out = -0.2; a.twist = 0;
    pose.carryArm = bs.s < 1 ? -1 : left ? 0 : 1; // the gait's mocap leaves this arm alone (both swing while the ball moves across: offensePost)
    if (p.protect) { const l = pose.arms[left ? 1 : 0]; l.pitch = 0.75; l.elbow = 1.9; l.out = -0.35; pose.carryArm = 2; }
    // Reach (A8, sim play.js tackleCarrier): going down at the goal line / the sticks, the ball arm stretches out ahead of his head.
    if ((p.reachOut && (p.anim === 'falling' || p.anim === 'down')) || p.anim === 'goalleap') { const k = p.anim === 'down' ? 1 : Math.min(1, (p.animT || 0) / 0.3); a.pitch = 0.55 + 2.35 * k; a.elbow = 2.0 - 1.85 * k; a.out = -0.2 + 0.3 * k; }
    // Taunting (LT): the ball held out at arm's length to the side, the other arm pointing back at the defense, chest up.
    if (p.taunting) {
      a.pitch = 1.05; a.elbow = 0.25; a.out = 0.75;
      const o = pose.arms[left ? 1 : 0]; o.pitch = -0.7; o.elbow = 0.1; o.out = 0.25;
      pose.carryArm = 2; pose.lean -= 0.12; pose.head += 0.1;
    }
  }
  return pose;
}
/**
 * Pass-rush moves on top of the block / run pose for a short beat (sim marks `p.moveVis` when a rusher tries a move or
 * sheds a block): swim = the arm on the far side whips over the blocker's shoulder; rip = an uppercut from under his
 * arm; spin = the whole body turns through; bull = straight arms, low drive.
 */
/**
 * Footwork (render only, UPDATE 5.0 slice 6). Reads each player's animation and velocity history and plays short accents
 * on top of the pose:
 *   flip  - a pedaling defensive back opens his hips to run with a receiver: hips turn first, the chest and eyes lag a beat.
 *   drive - a pedaling back breaks downhill on the ball: a T-step plant, hips sink, both arms rip back, chest drives forward.
 *   plant - a hard cut at speed: hips drop on the plant, the head and chest lead into the new direction, the outside arm
 *           swings out for balance.
 *   cross - a linebacker shuffling sideways turns and runs: a crossover step, shoulders turn with it.
 * The lower body (crouch / lean) is set before the planted-feet IK runs; twist, arms and head after it.
 */
export const FW_COUNT = { flip: 0, drive: 0, plant: 0, cross: 0 }; // dev: how often each accent fires (renderer.players.fwCount)
PlayerRenderer.prototype.footwork = function (i, p, dt, pose) {
  const st = ((this.fw ||= [])[i] ||= { anim: '', h: 0, hPed: 0, fPed: 0, sp: 0, kind: null, t: 0, dir: 0, cool: 0 });
  const sp = Math.hypot(p.vx || 0, p.vz || 0), h = Math.atan2(p.vz || 0, p.vx || 0);
  let dh = h - st.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
  const yawRate = dt > 0 && sp > 2 && st.sp > 2 ? dh / dt : 0;
  st.cool -= dt;
  const prev = st.anim;
  if (prev !== p.anim) {
    if (p.anim === 'run' && (prev === 'backpedal' || prev === 'shuffle') && sp > 1.2 && st.cool <= 0) {
      // Against the way he was pedaling: coming back downhill = drive; anything else = opening the hips (flip), turned the
      // short way from where he faced.
      const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
      const fromPedal = prev === 'backpedal';
      st.kind = fromPedal ? (Math.abs(wrap(h - st.hPed)) > 2.3 ? 'drive' : 'flip') : 'cross';
      st.dir = Math.sign(wrap(h - st.fPed)) || (p.id % 2 ? 1 : -1); st.t = 0; st.cool = 0.5; FW_COUNT[st.kind]++;
    }
    st.anim = p.anim;
  }
  // L7: the ball is thrown while he pedals: he breaks on it (plant and drive toward the throw) at once, even though the sim
  // keeps his anim a backpedal / shuffle for a beat. Once per throw, within ~14 yd of where it comes down.
  const sm = this._fwSim, bl = sm?.ball;
  if (bl && bl.state === 'air' && bl.target && !bl.resolved && bl.t < 0.45 && !st.kind && st.thrown !== Math.round((sm.t - bl.t) * 100) && st.cool <= 0
      && (p.anim === 'backpedal' || p.anim === 'shuffle') && sp > 0.8 && sm.players[bl.thrower] && sm.players[bl.thrower].team !== p.team
      && Math.hypot(p.x - bl.target.x, p.z - bl.target.z) < 14) {
    let da = Math.atan2(bl.target.z - p.z, bl.target.x - p.x) - p.facing; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    st.thrown = Math.round((sm.t - bl.t) * 100); st.kind = 'drive'; st.dir = Math.sign(da) || 1; st.t = 0; st.cool = 0.5; st.hold = true; FW_COUNT.drive++;
  }
  // A hard cut: lateral acceleration (speed x turn rate) well past a jog's.
  if (!st.kind && p.anim === 'run' && Math.abs(yawRate) * sp > 16 && st.cool <= 0) { st.kind = 'plant'; st.dir = Math.sign(yawRate); st.t = 0; st.cool = 0.45; FW_COUNT.plant++; }
  // V1 start from a stance, V2 two-step stop (hard braking at speed), V11 burst out of the cut.
  if (!st.kind && p.anim === 'run' && st.cool <= 0) {
    const decel = dt > 0 ? (st.sp - sp) / dt : 0;
    if (st.sp < 1.2 && sp > st.sp + 0.02 && sp < 4) { st.kind = 'start'; st.dir = 1; st.t = 0; st.cool = 0.6; }
    else if (st.sp > 4.5 && decel > 11) { st.kind = 'stop'; st.dir = 1; st.t = 0; st.cool = 0.5; }
  }
  if ((p.anim === 'backpedal' || p.anim === 'shuffle') && sp > 0.8) { st.hPed = h; st.fPed = p.facing; }
  st.h = sp > 0.5 ? h : st.h; st.sp = sp;
  if (!st.kind) return null;
  const DUR = { flip: 0.38, drive: 0.32, plant: 0.28, cross: 0.3, start: 0.55, stop: 0.4, burst: 0.32 };
  st.t += dt;
  const u = st.t / DUR[st.kind];
  if (u >= 1 || (p.anim !== 'run' && !(st.hold && (p.anim === 'backpedal' || p.anim === 'shuffle'))) || p.state !== 'active') {
    const chain = u >= 1 && st.kind === 'plant' && p.anim === 'run' && sp > 4 && p.state === 'active'; // V11: the cut pays off in a burst
    st.kind = chain ? 'burst' : null; st.t = 0; st.hold = false;
    return chain ? { kind: 'burst', k: 0, u: 0, dir: st.dir } : null;
  }
  const k = Math.sin(Math.PI * Math.min(1, u)); // in and out
  // Lower body now (the IK plants the feet under it).
  if (st.kind === 'drive') { pose.crouch -= 0.2 * k; pose.lean += 0.42 * k; pose.rootRoll += st.dir * 0.1 * k; }
  else if (st.kind === 'flip') { pose.crouch -= 0.09 * k; pose.lean += 0.08 * k; }
  else if (st.kind === 'plant') { pose.crouch -= 0.1 * k; pose.rootRoll += st.dir * -0.12 * k; }
  else if (st.kind === 'start') { const e = 1 - u; pose.crouch -= 0.07 * e; pose.lean += 0.3 * e; } // short, powerful first steps, pads over the feet
  else if (st.kind === 'stop') { pose.crouch -= 0.13 * k; pose.lean -= 0.12 * k; } // hips sink, weight back: the feet stay planted
  else if (st.kind === 'burst') pose.lean += 0.06 * k;
  else pose.crouch -= 0.06 * k;
  return { kind: st.kind, k, u, dir: st.dir };
};

/** D9: a runner breaking the huddle fixes a glove: the left hand comes across to the right wrist and tugs it (k 0..1). */
function gloveFix(pose, k, t, id) {
  const tug = Math.sin(t * 11 + id) * 0.08;
  const a = pose.arms[1], b = pose.arms[0];
  a.pitch += (0.95 - a.pitch) * k; a.elbow += (1.45 - a.elbow) * k; a.out += (0.02 - a.out) * k;
  b.pitch += (1.0 + tug - b.pitch) * k; b.elbow += (1.5 - b.elbow) * k; b.out += (-0.2 - b.out) * k;
  pose.carryArm = 2; // the mocap arm swing stays off these two
  pose.lean += 0.04 * k; pose.head += 0.25 * k; // eyes on the glove
}

function footworkPost(pose, fw) {
  const { kind, k, u, dir } = fw;
  const out = dir > 0 ? 0 : 1; // the arm on the outside of the turn (a turn to his right swings the left arm out)
  const blend = (a, key, v, w) => { a[key] += (v - a[key]) * w; };
  if (kind === 'flip') {
    // Hips are already through (the sim's facing); the chest lags, then catches up. The lead arm drives across.
    pose.twist += dir * 0.5 * k * (1 - u * 0.5); // (render twist turns the opposite way to sim angles)
    pose.headYaw = (pose.headYaw || 0) - dir * 0.25 * k;
    blend(pose.arms[1 - out], 'pitch', 1.1, k); blend(pose.arms[1 - out], 'elbow', 1.5, k);
    blend(pose.arms[out], 'pitch', -0.45, k); blend(pose.arms[out], 'elbow', 1.2, k);
  } else if (kind === 'drive') {
    // Both arms rip back on the plant, then the first big pump.
    const rip = u < 0.45 ? k : k * 0.4;
    for (const a of pose.arms) { blend(a, 'pitch', -0.7, rip); blend(a, 'elbow', 1.45, rip); blend(a, 'out', 0.12, rip); }
  } else if (kind === 'plant') {
    pose.twist -= dir * 0.22 * k;
    pose.headYaw = (pose.headYaw || 0) + dir * 0.3 * k;
    if (pose.carryArm !== out && pose.carryArm !== 2) { blend(pose.arms[out], 'out', 0.55, k); blend(pose.arms[out], 'pitch', 0.6, k * 0.6); blend(pose.arms[out], 'elbow', 0.7, k); }
  } else if (kind === 'start' || kind === 'burst') {
    // Arms drive hard with the elbows tight; the mocap swing is kept and widened.
    const w = kind === 'start' ? 1 - u : k, sw = Math.sin((pose._ph || 0) * 2 * Math.PI) * 0.45 * w;
    if (pose.carryArm !== 0 && pose.carryArm !== 2) { blend(pose.arms[0], 'elbow', 1.6, w * 0.6); pose.arms[0].pitch += sw; }
    if (pose.carryArm !== 1 && pose.carryArm !== 2) { blend(pose.arms[1], 'elbow', 1.6, w * 0.6); pose.arms[1].pitch -= sw; }
  } else if (kind === 'stop') {
    if (pose.carryArm !== 2) for (const a of pose.arms) { blend(a, 'out', 0.45, k); blend(a, 'pitch', 0.5, k); } // arms out for balance as he sits down
  } else {
    pose.twist -= dir * 0.3 * k;
    blend(pose.arms[1 - out], 'pitch', 0.9, k * 0.7);
  }
}

/**
 * Locomotion touches after the gait (render only, plan V5 / V6 / V7 / V9): a spent player jogs heavier (head down, arms low),
 * linemen walk to the line with a rolling hip sway, receivers jogging back look to the sideline for the call, and a runner on a
 * sideline run glances back over his shoulder at the nearest pursuer.
 */
const OL_WALK = new Set(['LT', 'LG', 'C', 'RG', 'RT']);
PlayerRenderer.prototype.locoPost = function (i, p, sim, pose, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || p.anim !== 'run' || p.engagement) return;
  const sp = Math.hypot(p.vx || 0, p.vz || 0), g = this.gait.s[i], live = sim.state === 'live';
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  if (!live && sim.state !== 'presnap' && sp > 0.8 && (p.slot === 'X' || p.slot === 'Z' || p.slot === 'H')) { // V7
    const da = wrap(Math.atan2(Math.sign(p.z || 1) * 30 - p.z, 0) - p.facing);
    pose.headYaw = (pose.headYaw || 0) + Math.max(-0.9, Math.min(0.9, da)) * 0.7;
  } else if (OL_WALK.has(p.slot) && !live && sp > 0.5 && sp < 3.2 && g) { // V6: weight shifts hip to hip with each step
    pose.rootRoll += Math.sin(g.ph * 2 * Math.PI) * 0.06; pose.crouch -= 0.02;
  }
  if (live && (p.energy ?? 1) < 0.5 && sp > 1.5 && sp < 6.5) { // V5: a heavy jog
    const w = Math.min(1, (0.5 - p.energy) * 4);
    pose.crouch -= 0.03 * w; pose.lean += 0.05 * w; pose.head += 0.12 * w;
    for (const a of pose.arms) a.pitch -= 0.15 * w;
  }
  if (sp > 1.2) { // a man lying on the turf in his path: high knees over him instead of legs through the body
    let near = 9;
    for (const q of sim.players) if (q !== p && (q.state === 'down' || q.state === 'tackled')) near = Math.min(near, Math.hypot(q.x - p.x, q.z - p.z));
    if (near < 1.0) {
      const w = Math.min(1, (1.0 - near) / 0.45), c = Math.sin((g ? g.ph * 2 * Math.PI : time * 14 + p.id));
      pose.legs[0].hip += 0.55 * w * Math.max(0, c); pose.legs[0].knee += 0.85 * w * Math.max(0, c); // only the swinging leg comes up
      pose.legs[1].hip += 0.55 * w * Math.max(0, -c); pose.legs[1].knee += 0.85 * w * Math.max(0, -c);
      pose.lean += 0.08 * w;
    }
  }
  const b = sim.ball; // V9
  if (live && sp > 6) pose.lean += 0.12 * Math.min(1, (sp - 6) / 3.5); // DD2: the faster he runs the more he leans into it
  if (live && b?.state === 'held' && b.carrier === p.id && sp > 5.5 && !p.diving) { // DD4: any open-field run now, not just the sideline
    let best = null, bd = 9;
    for (const q of sim.players) if (q.team !== p.team && q.state === 'active') {
      const d = Math.hypot(q.x - p.x, q.z - p.z), da = wrap(Math.atan2(q.z - p.z, q.x - p.x) - p.facing);
      if (d < bd && Math.abs(da) > 1.4) { bd = d; best = da; } // behind him
    }
    if (best != null) pose.headYaw = (pose.headYaw || 0) + Math.sign(best) * 0.95 * Math.min(1, (9 - bd) / 3);
  }
  if (live && b?.state === 'held' && b.carrier === p.id) {
    let near = 99, nx = 0, nz = 0, ahead = 99;
    for (const q of sim.players) if (q.team !== p.team && q.state === 'active') {
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < near) { near = d; nx = dx; nz = dz; }
      if (dx * (sim.dir || 1) > -2 && d < ahead) ahead = d;
    }
    if (sp > 7.5 && (pose.carryArm === 0 || pose.carryArm === 1)) { // EF1: at top speed the free arm pumps harder (the clip's own swing, scaled)
      const a = pose.arms[1 - pose.carryArm], w = Math.min(1, (sp - 7.5) / 2);
      a.pitch *= 1 + 0.55 * w; a.elbow += (1.45 - a.elbow) * 0.4 * w;
    }
    const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
    const sEdge = Math.abs(p.z) - (26.67 - 1.6);
    if (sEdge > 0 && sp > 6 && Math.abs(fx) > 0.85 && !p.diving) { // FB5: tight-roping the sideline: leans back toward the field, free arm out for balance
      const w = Math.min(1, sEdge / 1.1);
      pose.rootRoll += 0.16 * w * Math.sign(fx * Math.sign(p.z)); // same sign as the gait's bank into a turn toward the field
      if (pose.carryArm === 0 || pose.carryArm === 1) { const a = pose.arms[1 - pose.carryArm]; a.out += 0.55 * w; a.pitch *= 1 - 0.4 * w; }
      pose.head -= 0.12 * w; // eyes down at the line
    }
    if (near < 1.4 && near > 0.3 && sp > 3 && (nx * fx + nz * fz) / near > 0.5) { // AC1: drops the shoulder (on the side of the hit) into contact
      const w = Math.min(1, (1.4 - near) / 0.9), side = Math.sign(-fz * nx + fx * nz) || 1;
      pose.lean += 0.3 * w; pose.crouch -= 0.07 * w; pose.twist = (pose.twist || 0) + side * 0.3 * w; pose.head -= 0.15 * w;
    }
    const goal = 50 - p.x * (sim.dir || 1); // yards to the goal line he is running at
    if (goal > 0 && goal < 15 && ahead > 6 && sp > 6 && !p.diving) { // AC10: breakaway near the end zone, checks over his shoulder
      pose.headYaw = (pose.headYaw || 0) + (p.z >= 0 ? -1 : 1) * 0.8 * Math.sin(Math.min(1, (15 - goal) / 4) * Math.PI / 2) * (0.5 + 0.5 * Math.sin(time * 3 + p.id));
    }
    if (goal > 0 && goal < 2.2 && Math.abs(p.z) > 21 && near < 2.5 && (pose.carryArm === 0 || pose.carryArm === 1)) { // DD8: at the corner with a man closing, the ball goes out toward the pylon
      const w = Math.min(1, (2.2 - goal) / 1.2), a = pose.arms[pose.carryArm];
      a.pitch += (2.4 - a.pitch) * w; a.elbow += (0.25 - a.elbow) * w; a.out += (0.35 - a.out) * w; pose.lean += 0.25 * w;
    }
    if (goal > -1 && goal < 4 && ahead > 8 && sp > 4 && !p.diving && (pose.carryArm === 0 || pose.carryArm === 1)) { // DD5: clear at the goal line, he holds the ball up as he crosses
      const a = pose.arms[pose.carryArm], w = Math.min(1, (4 - goal) / 2);
      a.pitch += (2.6 - a.pitch) * w; a.elbow += (0.35 - a.elbow) * w; a.out += (0.25 - a.out) * w;
    }
    const edge = 26.67 - Math.abs(p.z), outward = p.vz * Math.sign(p.z) > 0.5;
    if (edge < 1.2 && outward && sp > 1) { // AC8: steps out: high steps over the line, head and shoulders turning back to the field
      const w = Math.min(1, (1.2 - edge) / 1.2), c = Math.sin(time * 14 + p.id);
      pose.legs[0].hip += (0.5 + 0.4 * c) * w; pose.legs[0].knee += 0.7 * w * Math.max(0, c); pose.legs[1].hip += (0.5 - 0.4 * c) * w; pose.legs[1].knee += 0.7 * w * Math.max(0, -c);
      pose.lean -= 0.2 * w; pose.headYaw = (pose.headYaw || 0) + Math.sign(p.z) * 0.6 * w; pose.rootRoll += Math.sign(p.z) * 0.1 * w;
    }
  }
};

/** A defender's hand-fight beat at this moment, or null: { kind: chop | swipe | longarm, k (in / out), f (0..1), side }. */
function handBeat(d, time, sim) {
  if (d.moveVis && sim && sim.t - d.moveVis.t >= 0 && sim.t - d.moveVis.t < 0.6) return null; // a real move is showing
  const per = 1.2 + (d.id % 5) * 0.12, len = 0.42;
  const u = (time + d.id * 0.73) / per, n = Math.floor(u), t = (u - n) * per;
  if (t > len) return null;
  const f = t / len;
  return { kind: ['chop', 'swipe', 'longarm', 'chop', 'swipe'][(n + d.id) % 5], k: Math.sin(Math.PI * f), f, side: (n + d.id) % 2 };
}

/**
 * Chasing a loose ball (Dec 2026, render only): a man running at a fumble inside ~3.5 yds bends deep at the waist, eyes down, both
 * arms reaching low in front to scoop it (scaled by how close he is), the way players go after a ball on the turf.
 */
function looseChase(pose, p, sim) {
  const b = sim?.ball;
  if (!b || b.state !== 'loose' || p.anim !== 'run' || p.state !== 'active') return;
  const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
  if (d > 3.5 || d < 0.05) return;
  const toward = (p.vx * dx + p.vz * dz) / d; // speed toward the ball
  if (toward < 1) return;
  const k = Math.min(1, (3.5 - d) / 2.2) * Math.min(1, toward / 3);
  pose.lean += 0.6 * k; pose.crouch -= 0.12 * k; pose.head = (pose.head || 0) + 0.35 * k;
  for (const a of pose.arms) { a.pitch += (0.75 - a.pitch) * k; a.elbow += (0.25 - a.elbow) * k; a.out += (0.12 - a.out) * k; }
}

function rushMoveOverlay(pose, p, sim) {
  const mv = p.moveVis;
  if (!mv || !sim) return;
  const dt = sim.t - mv.t;
  if (dt < 0 || dt > 0.5) return;
  const k = Math.sin(Math.PI * Math.min(1, dt / 0.5)); // in and out
  const s = mv.side > 0 ? 1 : 0, a = pose.arms[s], o = pose.arms[1 - s], sg = s ? -1 : 1;
  switch (mv.kind) {
    case 'swim': // L2: one arm hooks high over his shoulder while the shoulder dips under and the hips step through
      a.pitch = a.pitch + (2.9 - a.pitch) * k; a.elbow = a.elbow + (0.5 + 0.9 * Math.min(1, dt / 0.25) - a.elbow) * k; a.out = a.out + (-0.35 - a.out) * k;
      o.pitch = o.pitch + (0.2 - o.pitch) * k; o.elbow = o.elbow + (0.3 - o.elbow) * k; o.out = 0.45; // the other hand clubs his arm down and away
      pose.twist += sg * 0.75 * k; pose.lean += 0.3 * k; pose.rootRoll += sg * 0.16 * k; pose.crouch -= 0.05 * k; pose.legs[s].hip += 0.35 * k;
      break;
    case 'rip': // L2: low and under: the arm drives up through his armpit, the hips sink, the shoulder follows
      a.pitch = a.pitch + (0.1 + 1.9 * Math.min(1, dt / 0.28) - a.pitch) * k; a.elbow = a.elbow + (1.9 - a.elbow) * k; a.out = -0.3;
      o.pitch = o.pitch + (-0.3 - o.pitch) * k; o.elbow = o.elbow + (0.6 - o.elbow) * k; o.out = 0.4; // free arm swept back out of the way
      pose.twist += sg * 0.7 * k; pose.lean += 0.55 * k; pose.crouch -= 0.16 * k; pose.rootRoll += sg * 0.75 * k; pose.head += 0.2 * k; // W5: dip under the tackle's arm, torso ~45 deg inside
      break;
    case 'spin': { // L2: plant, turn the back to him, coil tight (arms folded in), then uncoil out of it
      pose.rootYaw += (s ? -1 : 1) * Math.PI * 2 * Math.min(1, dt / 0.42) * (dt < 0.42 ? 1 : 0);
      for (const q of pose.arms) { q.pitch = q.pitch + (1.1 - q.pitch) * k; q.elbow = q.elbow + (1.95 - q.elbow) * k; q.out = q.out + (-0.1 - q.out) * k; }
      pose.crouch -= 0.18 * k; pose.lean += 0.22 * k; pose.legs[0].out += 0.25 * k; pose.legs[1].out += 0.25 * k;
      break;
    }
    case 'club': // the outside arm swings down hard across his arms, the shoulder turns through
      a.pitch = a.pitch + (2.2 - 1.8 * Math.min(1, dt / 0.25) - a.pitch) * k; a.elbow = a.elbow + (0.3 - a.elbow) * k; a.out = a.out + (-0.5 - a.out) * k;
      pose.twist += sg * 0.6 * k; pose.lean += 0.35 * k; pose.crouch -= 0.08 * k; pose.legs[s].hip += 0.3 * k;
      break;
    case 'longarm': // one arm locked straight into his chest, the other free, driving with the hips
      a.pitch = a.pitch + (pose.lean + 0.75 - a.pitch) * k; a.elbow = a.elbow * (1 - k); a.out = -0.15;
      o.pitch = o.pitch + (0.4 - o.pitch) * k; o.elbow = o.elbow + (1.2 - o.elbow) * k;
      pose.twist -= sg * 0.3 * k; pose.lean += 0.3 * k; pose.crouch -= 0.12 * k;
      break;
    case 'disengage': // both hands shove off his pads and the body steps out to the side
      for (const q of pose.arms) { q.pitch = q.pitch + (pose.lean + 0.6 - q.pitch) * k; q.elbow = q.elbow * (1 - k) + 0.2 * k; }
      pose.twist += sg * 0.45 * k; pose.rootRoll += sg * 0.1 * k;
      break;
    case 'bull': // L2 / L3: straight, locked arms into his chest, hips low, short choppy driving steps, head up
      for (const q of pose.arms) { q.pitch = q.pitch + (pose.lean + 0.7 - q.pitch) * k; q.elbow = q.elbow * (1 - k) + 0.04 * k; q.out = -0.1; }
      pose.lean += 0.38 * k; pose.crouch -= 0.17 * k; pose.head -= 0.3 * k;
      pose.legs[0].hip += (0.5 + Math.sin(sim.t * 22) * 0.2) * k; pose.legs[1].hip += (0.5 - Math.sin(sim.t * 22) * 0.2) * k;
      pose.legs[0].knee += 0.5 * k; pose.legs[1].knee += 0.5 * k;
      // CE8: push-pull: after the shove the hands yank him forward off balance, arms bent back, hips rocking away
      { const pl = Math.max(0, Math.min(1, (dt - 0.22) / 0.12)) * k;
        for (const q of pose.arms) { q.pitch -= 0.9 * pl; q.elbow += 1.1 * pl; }
        pose.lean -= 0.35 * pl; pose.twist += sg * 0.25 * pl; }
      break;
  }
}

// Quarterback and line touches II (render only): CF4 step-up hitch, CF6 jump pass at the goal line, CF7 look-off, CF8 tuck before a
// sack, CI9 post-whistle shove between linemen. Over the live pose, before the planted-feet IK.
// DA / DI (plan next100g): what the sim's new tackle / block / catch outcomes look like. sim.events are gone after a tick, so each cue is read from
// the fields the sim leaves on the players (c.move, c.stiffLost, c.ezTried, task.stunt, state / anim) plus a small per-player latch (EVS).
const EVS = new WeakMap();
const ss01 = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
/** Plan DF6 / DF8 / DG4 / DG8 / DG9 (render only): shield the catch, look back for a deep ball, punchy squib swing,
 *  gunners hand-fighting the vise, onside leaps (DD8, the pylon reach, is in locoPost: the carry arm is set after these). */
function cuesD2(pose, p, sim, time) {
  if (!sim?.players || !ONFIELD || p !== sim.players[p.id] || p.coach) return;
  const b = sim.ball, k = sim.kick, live = sim.state === 'live';
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let near = null, nd = 99;
  for (const q of sim.players) if (q.team !== p.team && q.state === 'active') { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < nd) { nd = d; near = q; } }
  // EF8: a spike: the throwing arm whips straight down at the turf and he bends over it.
  if (sim.stats?.spike && p.slot === 'QB' && p.team === sim.offIdx && sim.stats.spikeT != null) {
    // TB8: on the sim's clock, not the throw anim's: the arm is down as the ball hits (~0.1 s), held, then eased off (no pop at the anim change)
    const st = sim.t - sim.stats.spikeT, w = st < 0 ? 0 : st < 0.1 ? st / 0.1 : st < 0.5 ? 1 : Math.max(0, 1 - (st - 0.5) / 0.4);
    mixArm(pose.arms[1], 0.25, 0.1, 0.05, w); pose.lean += 0.35 * w; pose.head += 0.25 * w;
  }
  // EG9: closing on the ball carrier from the side, the near arm reaches out for him.
  const bc = b?.state === 'held' && sim.players[b.carrier];
  if (live && bc && bc.team !== p.team && p.anim === 'run' && !p.engagement) {
    const dd = Math.hypot(bc.x - p.x, bc.z - p.z);
    if (dd < 2.4 && dd > 0.9) {
      const da = wrapA(Math.atan2(bc.z - p.z, bc.x - p.x) - p.facing);
      if (Math.abs(da) > 0.3 && Math.abs(da) < 1.4) mixArm(pose.arms[da > 0 ? 1 : 0], 1.35, 0.25, 0.25, 0.7 * (1 - (dd - 0.9) / 1.5));
    }
  }
  // DF8: a deep ball coming over his shoulder: he runs on, head turned back to find it.
  if (live && b?.state === 'air' && b.intended === p.id && b.T - b.t < 1.3 && b.T - b.t > 0.2 && b.T > 1.4 && p.anim === 'run') {
    const da = wrapA(Math.atan2(b.z - p.z, b.x - p.x) - p.facing);
    if (Math.abs(da) > 1.2) pose.headYaw = (pose.headYaw || 0) + Math.sign(da) * Math.min(1.5, Math.abs(da) - 0.4);
  }
  // IG8: the pitch man on an option keeps his eyes on the QB for the pitch.
  if (live && p.task?.type === 'pitch_trail' && b?.state === 'held' && b.carrier !== p.id && sim.players[b.carrier]) {
    const q = sim.players[b.carrier];
    pose.headYaw = (pose.headYaw || 0) + Math.max(-1.4, Math.min(1.4, wrapA(Math.atan2(q.z - p.z, q.x - p.x) - p.facing))) * 0.8;
  }
  // DF6: just caught it with a man on him: turns his body between the defender and the ball.
  if (p.anim === 'catch' && (p.animT || 0) < 0.5 && near && nd < 1.6) {
    const side = Math.sign(wrapA(Math.atan2(near.z - p.z, near.x - p.x) - p.facing)) || 1, w = 1 - nd / 1.6;
    pose.twist = (pose.twist || 0) - side * 0.4 * w; pose.lean += 0.15 * w; pose.rootRoll += side * 0.08 * w;
  }
  // DE7: an engaged block: the man winning has his hands inside (elbows in), the loser's are outside, wide.
  const eg = p.engagement;
  if (live && eg && p.anim === 'block' && Math.abs(eg.bal || 0) > 5) {
    const win = eg.b === p ? (eg.bal < 0) : (eg.bal > 0), w = Math.min(1, (Math.abs(eg.bal) - 5) / 5);
    for (const [i, a] of pose.arms.entries()) a.out += (win ? -0.18 : 0.22) * w * (i ? 1 : -1); // + = wider for either arm
  }
  // DE10: the QB stepping up past a rusher locked on a blocker: the rusher's near hand goes up to bat at the ball.
  const qb = sim.bySlot?.(sim.offIdx, 'QB');
  if (live && eg && eg.d === p && qb?.pocketStep && !sim.passThrown && Math.hypot(qb.x - p.x, qb.z - p.z) < 2.6) {
    const side = Math.sign(wrapA(Math.atan2(qb.z - p.z, qb.x - p.x) - p.facing)) || 1;
    mixArm(pose.arms[side > 0 ? 1 : 0], 2.7, 0.3, 0.1, 0.8);
  }
  // DF5: a receiver and the man covering him inside a yard at the top of the route: both swipe at each other's hands.
  if (live && !sim.passThrown && sim.t > 0.5 && near && nd < 1.05 && p.anim === 'run'
    && ((p.task?.type === 'route' && near.task?.type === 'man') || (p.task?.type === 'man' && near.task?.type === 'route'))) {
    const c = Math.sin(time * 9 + p.id * 1.7), w = (1.05 - nd) / 1.05, side = Math.sign(wrapA(Math.atan2(near.z - p.z, near.x - p.x) - p.facing)) || 1;
    mixArm(pose.arms[side > 0 ? 1 : 0], 1.2 + 0.4 * c, 0.7, 0.15 * side, w);
  }
  // DG4: a squib is a short punchy swing: less leg through, the body stays over the ball.
  if (p.anim === 'kick' && k?.type === 'kickoff' && k.style === 'squib') { pose.legs[1].hip *= 0.6; pose.lean += 0.12; }
  // HG8: the follow-through rises with how hard he hit it (b.pow, live only).
  else if (p.anim === 'kick' && sim.ball?.kicker === p.id && sim.ball.pow != null) pose.legs[1].hip *= 0.8 + 0.25 * Math.min(1, sim.ball.pow);
  // DG8: a gunner fighting the vise before the punt: hands swiping at the jammer's arms.
  if (live && k?.type === 'punt' && !k.launched && (p.slot === 'GL' || p.slot === 'GR') && near && nd < 1.4) {
    const c = Math.sin(time * 11 + p.id), w = 1 - nd / 1.4;
    mixArm(pose.arms[0], 1.3 + 0.5 * c, 0.6, -0.3 * c, w); mixArm(pose.arms[1], 1.3 - 0.5 * c, 0.6, 0.3 * c, w); pose.lean += 0.2 * w;
  }
  // DG9: an onside pop-up: everyone close to it goes up for it, arms high.
  if (live && k?.style === 'onside' && b?.state === 'kick' && b.y > 1 && b.y < 3.4 && p.state === 'active' && Math.hypot(b.x - p.x, b.z - p.z) < 2) {
    const w = Math.min(1, (b.y - 1) / 0.8);
    pose.rootY = (pose.rootY || 0) + 0.32 * w; for (const a of pose.arms) mixArm(a, 2.9, 0.3, 0.15, w);
    pose.legs[0].knee += 0.6 * w; pose.legs[1].knee += 0.3 * w;
  }

}

function eventCues(pose, p, sim, time) {
  if (!sim?.players || !ONFIELD || p !== sim.players[p.id] || p.coach) return;
  const st = EVS.get(p) || (EVS.set(p, { sp: 0, blk: -9 }), EVS.get(p)), t = sim.t, live = sim.state === 'live';
  const sp = Math.hypot(p.vx || 0, p.vz || 0), fa = p.ballArm === -1 ? 0 : 1; // fa = his free (stiff-arm) arm
  if (p.state === 'active') { st.sp = sp; st.vic = st.bd = null; st.roll = null; if (p.anim === 'block' && p.engagement) st.blk = t; }
  const c = sim.ball?.carrier >= 0 && sim.ball.state === 'held' ? sim.players[sim.ball.carrier] : null;
  if (p.state === 'tackled' && p.anim === 'falling') { // NA1: going down, his helmet turns to the man who has him
    let tk = null, td = 2;
    for (const q of sim.players) if (q.team !== p.team && (q.anim === 'tackle' || q.anim === 'tackle_dive' || q.anim === 'wrap')) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < td) { td = d; tk = q; } }
    if (tk) { const rel = Math.atan2(Math.sin(Math.atan2(tk.z - p.z, tk.x - p.x) - p.facing), Math.cos(Math.atan2(tk.z - p.z, tk.x - p.x) - p.facing)); pose.headYaw = (pose.headYaw || 0) + Math.max(-0.8, Math.min(0.8, rel)) * 0.6; }
  }
  if (p.state === 'down' && p.anim === 'down' && (p.animT || 0) < 0.4 && st.vic == null && st.bd == null) {
    // DA1 / DA4: knocked down by a truck / stiff-arm that won (the runner's move is still running); DA5: an engaged blocker beaten badly goes down at once.
    const m = c && c.team !== p.team && Math.hypot(c.x - p.x, c.z - p.z) < 3 ? c.move?.type : null;
    if (m === 'truck' || m === 'stiffarm') st.vic = m; else if (t - st.blk < 0.4) st.bd = 1; else { st.vic = 0; st.bd = 0; }
  }
  const back = st.vic === 'truck' || st.vic === 'stiffarm' || st.bd === 1;
  if (back && p.state === 'down' && p.anim === 'down') {
    const u = p.animT || 0, k = ss01(u / (st.vic === 'truck' ? 0.28 : 0.35)), fl = st.vic === 'truck' ? 1 : 0.6; // thrown onto his back; a stiff-arm shove stumbles more gently
    pose.noGait = true; pose.rootPitch = -1.42 * k; pose.rootY = Math.sin(Math.min(1, u / 0.4) * Math.PI) * 0.3 * fl; pose.head = 0.45 * k;
    for (const a of pose.arms) { a.pitch = 2.3 * k; a.elbow = 0.4; a.out = 0.7 * k; a.twist = 0; }
    pose.legs[0].hip = 0.9 * k; pose.legs[0].knee = 1.2 * k; pose.legs[1].hip = 0.4 * k; pose.legs[1].knee = 0.6 * k;
  }
  // EB9: the man at the bottom of a pile: his free arm sticks out from under it along the turf.
  if (sim.ball?.carrier === p.id && p.anim === 'down' && pose.carryArm !== 2 && sim.players.some((q) => q !== p && q.team !== p.team && (q.anim === 'down' || q.anim === 'tackle') && Math.hypot(q.x - p.x, q.z - p.z) < 1.3)) {
    const w = ss01(Math.min(1, (p.animT || 0) / 0.5)), a = pose.arms[fa === pose.carryArm ? 1 - fa : fa];
    mixArm(a, 0.4, 0.25, 1.35, 0.8 * w);
  }
  // EF5: a pancake's follow-through: he goes down on top of it, hips dropping to a knee and leaning over the man he put down.
  if (p.pancakeT != null && t - p.pancakeT >= 0 && t - p.pancakeT < 0.8 && p.state === 'active') {
    const u = t - p.pancakeT, w = Math.sin(Math.min(1, u / 0.8) * Math.PI);
    pose.crouch -= 0.32 * w; pose.lean += 0.4 * w; pose.head += 0.15 * w;
    for (const a of pose.arms) mixArm(a, 1.3, 0.5, 0.15, 0.7 * w);
  }
  // DA3: the stiff-arm lost: the swatted arm drops and he is jolted toward the side it was on.
  if (p.stiffLost != null && t - p.stiffLost >= 0 && t - p.stiffLost < 0.35 && p.state !== 'down') {
    const w = 1 - (t - p.stiffLost) / 0.35, a = pose.arms[fa], side = fa ? 1 : -1;
    mixArm(a, 0.1, 0.3, 0.35, w); pose.twist += side * 0.5 * w; pose.rootRoll += side * 0.12 * w; pose.lean += 0.1 * w;
  }
  // DA6: caught at his own goal line, the runner twists and heaves against the safety's wrap (first ~0.7 s once it shows).
  if (c === p && p.ezTried && p.state === 'active' && p.anim !== 'drive') {
    if (st.wr == null) st.wr = t;
    const u = t - st.wr;
    if (u < 0.7) { const w = Math.sin(u / 0.7 * Math.PI), sw = Math.sin(u * 20); pose.twist += sw * 0.5 * w; pose.rootRoll += sw * 0.14 * w; pose.crouch -= 0.1 * w; for (const a of pose.arms) mixArm(a, 1.0, 1.0, 0.55, 0.6 * w); }
  } else if (c !== p) st.wr = null;
  // DA8: a well-timed dive (human, 0.8-1.4 yd out) is square: shoulders level, arms wide then closing, less of a flat-out layout.
  if (p.move?.timed && p.anim === 'tackle_dive') {
    const u = Math.min(1, (p.animT || 0) / 0.35); pose.rootPitch *= 0.75; pose.rootRoll *= 0.3; pose.twist *= 0.3;
    for (const a of pose.arms) { a.out += 0.35 * (1 - u); a.elbow += 0.25 * u; }
  }
  // DA10: a kicker / punter diving at the returner: ungainly, arms flung wide, legs splayed.
  if ((p.pos === 'K' || p.pos === 'P') && p.anim === 'tackle_dive') {
    const u = ss01((p.animT || 0) / 0.3);
    pose.rootRoll += 0.25 * u * (p.id % 2 ? 1 : -1); pose.rootPitch *= 0.85;
    for (const a of pose.arms) { a.pitch = 2.2; a.out = 0.9 * u; a.elbow = 0.1; }
    pose.legs[0].out = 0.5 * u; pose.legs[1].out = -0.5 * u; pose.legs[0].knee += 0.4 * u;
  }
  // DA9: a stunting end / tackle drives into the partner's lane, shoulders dipped that way; the looper then cuts back around.
  const sn = p.task?.stunt;
  if (live && sn && t < 0.8 && p.state === 'active') {
    const w = sim.toWorld(0.8, sn.lat), r = relTo(p, w.x, w.z), k = sn.crash ? 1 : Math.sin(Math.min(1, t / 0.6) * Math.PI);
    pose.twist += -r * 0.4 * k; pose.rootRoll += r * 0.1 * k; pose.crouch -= 0.06 * k; pose.headYaw = (pose.headYaw || 0) + r * 0.3 * k;
  }
  // DI6: a runner put down hard at speed (7+ yd/s) rolls once over his shoulder as he lands.
  if (p.state === 'down' && p.anim === 'down' && st.sp > 7 && c === p) { const u = (p.animT || 0) / 0.9; if (u < 1) pose.rootRoll += 6.28 * ss01(u) * (p.id % 2 ? 1 : -1) * (p.fallDir?.fwd < -0.25 ? 0 : 1); }
  // DI7: linemen in a three-point stance shift their weight side to side before the snap.
  if (p.anim === 'stance3' && sim.state === 'presnap') { const w = Math.sin(time * 1.7 + p.id * 1.3); pose.rootRoll += 0.03 * w; pose.legs[0].knee += 0.05 * w; pose.legs[1].knee -= 0.05 * w; }
  // DI8: a defender backpedalling in coverage keeps his head on the QB until the ball is thrown.
  if (live && p.anim === 'backpedal' && sim.offIdx != null && p.team !== sim.offIdx && sim.ball?.carrier !== p.id && !sim.passThrown && p.state === 'active') {
    const q = sim.players[sim.ball?.carrier];
    if (q && q.team !== p.team) pose.headYaw = (pose.headYaw || 0) * 0.4 + Math.max(-0.9, Math.min(0.9, relTo(p, q.x, q.z))) * 0.8;
  }
}
function qbCues2(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || !ONFIELD || sim.isKick) return;
  const b = sim.ball, live = sim.state === 'live';
  if (live && p.slot === 'QB' && p.team === sim.offIdx && b) {
    const st = cueState(p, time);
    if (p.anim === 'throw') {
      const t = p.animT || 0;
      // CF6: a throw on the move inside the 3: he hops up off the plant as the ball leaves
      if (50 - p.x * (sim.dir || 1) < 3 && Math.hypot(p.vx || 0, p.vz || 0) > 2) { const w = pulse(t, 0.05, 0.4); pose.rootY += 0.14 * w; pose.legs[0].knee += 0.5 * w; pose.legs[1].knee += 0.6 * w; }
    } else if (!sim.passThrown && b.carrier === p.id && b.state === 'held') {
      // CF4: stepping up in the pocket: a quick hitch (a short bounce, the knees trade) every ~0.35 s
      if (p.pocketStep && Math.hypot(p.vx || 0, p.vz || 0) > 0.8) {
        const h = Math.abs(Math.sin(time * 9 + p.id)); pose.rootY += 0.04 * h; pose.legs[0].knee += 0.3 * h; pose.legs[1].knee += 0.3 * (1 - h); pose.lean += 0.08;
      }
      // CF8: a rusher inside a yard and closing: both arms wrap the ball into his chest and he curls around it
      let w = 0;
      for (const q of sim.players) {
        if (q.team === p.team || q.state !== 'active') continue;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (d < 1 && (q.vx * -dx + q.vz * -dz) / (d || 1) > 1) { w = 1; break; }
      }
      st.tuck = (st.tuck || 0) + (w - (st.tuck || 0)) * Math.min(1, (st.dt || 0.016) * 14);
      if (st.tuck > 0.02) { for (const a of pose.arms) mixArm(a, 1.2, 1.9, -0.1, st.tuck); pose.lean += 0.3 * st.tuck; pose.crouch -= 0.08 * st.tuck; pose.head += 0.2 * st.tuck; pose.carryArm = 2; }
    }
    // CF7: the windup (0.2 s) starts with the eyes on the far side of the field, then they snap to the target at the release
    const pt = sim.pendingThrow;
    if (pt && pt.qb === p.id && sim.players[pt.rec] && (pt.rec + p.id) % 3 === 0) {
      const rel = wrapAng(Math.atan2(sim.players[pt.rec].z - p.z, sim.players[pt.rec].x - p.x) - p.facing);
      pose.headYaw = (pose.headYaw || 0) - Math.sign(rel || 1) * 0.55;
    }
  }
  // CI9: after the whistle two opposing linemen who are tangled up give each other one shove (about one pair in three)
  if (sim.state === 'dead' && LINE_SLOTS.has(p.slot) && (sim.deadT || 0) > 0.15 && (sim.deadT || 0) < 0.75) {
    let q = null, bd = 1.6;
    for (const o of sim.players) if (o.team !== p.team && LINE_SLOTS.has(o.slot) && o.state === 'active') { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; q = o; } }
    if (q && (p.id + q.id) % 3 === 0) {
      const w = pulse(sim.deadT, 0.15, 0.75);
      for (const a of pose.arms) mixArm(a, 1.5, 0.15, 0.15, w * 0.9);
      pose.lean += 0.25 * w; pose.twist += 0.15 * w;
    }
  }
}

// AE2 / AE3 / AE4 / AE10 (render only, plan AE): line and blitzer touches over the live pose.
const LC = new WeakMap(); // per player: motion side seen last frame, when he re-set
function lookAt(pose, p, q, k, max = 0.7) { // turn the head toward q (same sign convention as K17)
  const rel = wrapAng(Math.atan2(q.z - p.z, q.x - p.x) - p.facing);
  pose.headYaw = (pose.headYaw || 0) + Math.max(-max, Math.min(max, rel * 0.6)) * k;
}
function lineCues(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || sim.isKick || !ONFIELD) return;
  const st = LC.get(p) || (LC.set(p, {}), LC.get(p));
  const eg = p.engagement;
  // AE2: a man in motion crosses a lineman's spot: the lineman glances over, rises a touch, then sets again (~0.8 s)
  const mo = sim.state === 'presnap' && p.side === 'O' && sim.motion && sim.players[sim.motion.id];
  if (mo && LINE_SLOTS.has(p.slot)) {
    const sg = Math.sign(sim.toLocal(mo.x, mo.z).lat - sim.toLocal(p.x, p.z).lat);
    if (st.sg && sg && sg !== st.sg && Math.abs(mo.x - p.x) < 8) st.t0 = time;
    st.sg = sg || st.sg; st.mo = mo;
  } else st.sg = 0;
  const r = st.t0 === undefined ? 9 : time - st.t0;
  if (r >= 0 && r < 0.8 && sim.state === 'presnap') {
    const u = r / 0.8, k = Math.sin(Math.PI * u);
    if (st.mo) lookAt(pose, p, st.mo, k * (u < 0.5 ? 1 : 0.4));
    pose.rootY += 0.025 * k; pose.crouch += 0.05 * k; pose.legs[0].hip -= 0.08 * k; pose.legs[1].hip -= 0.08 * k; // a settle: up a bit, then back down into the stance
  }
  if (sim.state === 'live' && p.team === sim.offIdx && p.task?.type === 'run_block') {
    // AE3: a puller who has come through the hole turns up looking for the first defender
    if (p.task.pull && p.task.pulled && !eg && sim.t < 2.2) {
      let q = null, bd = 7;
      for (const d of sim.players) if (d.team !== p.team && d.state === 'active') { const dd = Math.hypot(d.x - p.x, d.z - p.z); if (dd < bd) { bd = dd; q = d; } }
      if (q) { lookAt(pose, p, q, 1, 0.8); pose.lean += 0.1; pose.crouch -= 0.04; }
    }
    // AE4: combo block: the second man of a double team starts to climb, shoulders and eyes to the nearest backer
    if (eg && eg.helpers?.length && eg.helpers[0] === p && sim.offPlay?.type === 'run' && eg.t > 0.4) {
      let q = null, bd = 7;
      for (const d of sim.players) if (d.team !== p.team && d.state === 'active' && LB_SLOTS.has(d.slot)) { const dd = Math.hypot(d.x - p.x, d.z - p.z); if (dd < bd) { bd = dd; q = d; } }
      if (q) { const k = Math.min(1, (eg.t - 0.4) / 0.3); lookAt(pose, p, q, k, 0.8); pose.twist += Math.sign(wrapAng(Math.atan2(q.z - p.z, q.x - p.x) - p.facing) || 1) * -0.25 * k; }
    }
  }
  // AE10: a blitzing backer times the snap: weight rocks on the balls of his feet, then he cheats forward at the snap
  if (p.team !== sim.offIdx && LB_SLOTS.has(p.slot) && p.task?.type === 'rush' && p.task.blitz) {
    if (sim.state === 'presnap' && (p.animT || 0) > 0.4) {
      const ph = time * 3.4 + p.id; // quicker rock than the usual LB bounce
      pose.rootY += Math.abs(Math.sin(ph)) * 0.03; pose.lean += 0.12 + Math.sin(ph) * 0.05; pose.crouch -= 0.03;
      const sw = Math.sin(ph * 1.3) * 0.12; pose.legs[0].hip += sw; pose.legs[1].hip -= sw;
    } else if (sim.state === 'live' && sim.t < 0.25) {
      const w = 1 - sim.t / 0.25; pose.lean += 0.22 * w; pose.crouch -= 0.05 * w; // jumps the count
    }
  }
}


// AO (render only, plan AO): linemen II, over the live pose before the planted-feet IK.
const pulse = (t, a, b) => Math.sin(Math.PI * Math.max(0, Math.min(1, (t - a) / (b - a)))); // 0 outside a..b, 1 mid
function lineCues2(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || sim.isKick || !ONFIELD || !LINE_SLOTS.has(p.slot)) return;
  const live = sim.state === 'live', pre = sim.state === 'presnap', off = p.side === 'O', t = sim.t || 0;
  const sp = Math.hypot(p.vx || 0, p.vz || 0), pass = sim.offPlay?.type === 'pass';
  // AO1: in the stance the weight settles now and then: a slow rock onto the hand, hips a touch higher, then back
  if (pre && p.anim === 'stance3') {
    const u = pulse((time * 0.3 + p.id * 0.37) % 1, 0.1, 0.45);
    pose.lean += 0.05 * u; pose.crouch += 0.015 * u; pose.legs[0].hip += 0.04 * u; pose.legs[1].hip += 0.04 * u;
  }
  // AO10: goal-line stance: inside the 3 everyone sinks lower, shoulders over the hand
  if (pre && p.anim === 'stance3' && 50 - p.x * (sim.dir || 1) < 3) { pose.crouch -= 0.06; pose.lean += 0.1; pose.head -= 0.05; }
  // AO8: the center snaps and gets his head up in one quick move, eyes to the man across
  if (live && off && p.slot === 'C' && t < 0.35) { const w = pulse(t, 0, 0.35); pose.head -= 0.4 * w; pose.lean -= 0.12 * w; }
  // AO9: after an incompletion the linemen stand at the line and look back toward the ball
  if (sim.state === 'dead' && sim.result?.incomplete && sp < 1.2 && sim.ball && (sim.deadT || 0) > 0.3) {
    const w = Math.min(1, ((sim.deadT || 0) - 0.3) / 0.4);
    lookAt(pose, p, sim.ball, w, 0.9); pose.lean -= 0.1 * w;
  }
  if (!live) return;
  const dl = p.side === 'D', loc = off && pass && p.task?.type === 'pass_block' ? sim.toLocal(p.x, p.z) : null;
  // AO2: a tackle with a wide rusher outside him kicks deeper (sits lower, longer first slide)
  if (loc && (p.slot === 'LT' || p.slot === 'RT') && t < 0.6) {
    const sg = p.slot === 'LT' ? -1 : 1; let wide = 0;
    for (const d of sim.players) if (d.team !== p.team && d.state === 'active' && d.task?.type === 'rush') { const q = sim.toLocal(d.x, d.z); if ((q.lat - loc.lat) * sg > 1.2 && Math.abs(q.down - loc.down) < 4) wide = 1; }
    const o = p.slot === 'LT' ? 0 : 1, w = wide * pulse(t, 0, 0.6);
    pose.legs[o].hip -= 0.25 * w; pose.legs[o].out += 0.15 * w; pose.crouch -= 0.03 * w;
  }
  // AO5: a pass blocker whose man has gone past him lunges back and looks over his shoulder
  if (loc && !p.engagement && t > 0.5) {
    for (const d of sim.players) if (d.team !== p.team && d.state === 'active' && d.task?.type === 'rush') {
      const q = sim.toLocal(d.x, d.z);
      if (loc.down - q.down > 0.4 && Math.hypot(q.lat - loc.lat, q.down - loc.down) < 2) {
        pose.lean += 0.3; pose.head += 0.1; lookAt(pose, p, d, 1, 0.9);
        for (const a of pose.arms) { a.pitch = 1.0; a.elbow = 0.4; }
        break;
      }
    }
  }
  // AO3: an interior rusher running a gap turns his shoulders to squeeze through it, hands up and narrow
  if (dl && !p.engagement && pass && sp > 3 && ['LDT', 'RDT', 'DT', 'NT', 'DT1', 'DT2'].includes(p.slot) && p.task?.type === 'rush') {
    const lat = sim.toLocal(p.x + (p.vx || 0), p.z + (p.vz || 0)).lat - sim.toLocal(p.x, p.z).lat;
    pose.twist += Math.sign(lat || 1) * 0.35; pose.rootRoll += Math.sign(lat || 1) * 0.08;
    for (const a of pose.arms) { a.out = 0.04; a.elbow = 1.0; }
  }
  // AO4: an interior rusher's swim reads as a club: one arm chops down across, the other hand up
  const mv = p.moveVis;
  if (dl && mv?.kind === 'swim' && ['LDT', 'RDT', 'DT', 'NT', 'DT1', 'DT2'].includes(p.slot)) {
    const dt = t - mv.t;
    if (dt >= 0 && dt < 0.5) {
      const k = pulse(dt, 0, 0.5), a = pose.arms[mv.side > 0 ? 1 : 0], o = pose.arms[mv.side > 0 ? 0 : 1];
      a.pitch += (2.6 - 2.2 * Math.min(1, dt / 0.25) - a.pitch) * k; a.elbow += (0.2 - a.elbow) * k; a.out += (-0.2 - a.out) * k;
      o.pitch += (1.5 - o.pitch) * k; o.elbow += (0.9 - o.elbow) * k;
    }
  }
}

// ---------- Plan L / M accents (Dec 12 2026, render only, all in the lower body / arms before the planted-feet IK) ----------
const LINE_SLOTS = new Set(['LT', 'LG', 'C', 'RG', 'RT', 'LE', 'LDT', 'RDT', 'RE', 'NT', 'DT', 'DT1', 'DT2']);
const LB_SLOTS = new Set(['LOLB', 'MLB', 'ROLB']);
const SAFE_SLOTS = new Set(['FS', 'SS']);
const ACC = new WeakMap(); // per player: when he last scraped
const wrapAng = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const lerpTo = (o, key, v, k) => { o[key] += (v - o[key]) * k; };
function accents(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id]) return;
  const b = sim.ball, live = sim.state === 'live', sp = Math.hypot(p.vx || 0, p.vz || 0), eg = p.engagement;
  const dirv = sim.dir || 1, down = -(p.vx || 0) * dirv, lat = Math.abs(p.vz || 0); // `down` > 0 = coming up toward the line
  const defending = sim.possTeam !== undefined && p.team !== sim.possTeam;
  const k = sim.kick, st = ACC.get(p) || (ACC.set(p, { scrape: -9 }), ACC.get(p));
  // UA8: linemen locked up when the whistle blows on a run keep driving their feet for ~0.5 s (short fast steps, pads low).
  if (live && eg) { st.engSim = sim; st.engAt = sim.t; }
  if (sim.state === 'dead' && st.engSim === sim && sim.deadT < 0.55 && sim.t - sim.deadT - st.engAt < 0.05 && sim.offPlay?.type === 'run' && LINE_SLOTS.has(p.slot)) {
    const w = Math.min(1, (0.55 - sim.deadT) / 0.2), q = time * 15 + p.id * 1.3;
    for (let j = 0; j < 2; j++) { const ph = q + j * Math.PI; pose.legs[j].hip += 0.45 * w * Math.sin(ph); pose.legs[j].knee += (0.55 * Math.max(0, Math.sin(ph + 1)) + 0.25) * w; }
    pose.lean += 0.25 * w; pose.crouch -= 0.06 * w;
  }
  // L3: a blocker losing to a bull rush is walked back: torso bent back, legs stiff and out in front, feet skidding.
  if (eg && eg.b === p && eg.d?.moveVis?.kind === 'bull' && p.anim === 'block') {
    const dt = sim.t - eg.d.moveVis.t, w = dt >= 0 && dt < 1 ? Math.min(1, dt / 0.12) * Math.min(1, (1 - dt) / 0.3) : 0, lose = Math.max(0, Math.min(1, (eg.bal || 0) / 10 + 0.35));
    const kk = w * lose;
    if (kk > 0) {
      const sk = Math.sin(time * 17 + p.id) * 0.07;
      pose.lean -= 0.34 * kk; pose.crouch += 0.07 * kk; pose.head -= 0.2 * kk;
      pose.legs[0].hip += (0.55 + sk) * kk; pose.legs[1].hip += (0.4 - sk) * kk; pose.legs[0].knee = Math.max(0.05, pose.legs[0].knee * (1 - 0.7 * kk)); pose.legs[1].knee = Math.max(0.05, pose.legs[1].knee * (1 - 0.6 * kk));
      pose.legs[0].out += 0.28 * kk; pose.legs[1].out += 0.28 * kk;
      for (const a of pose.arms) { lerpTo(a, 'elbow', 1.25, kk); lerpTo(a, 'pitch', 1.05, kk); }
    }
  }
  // W2 / W3: run blocks that win big or go low (upper body only: the planted-feet IK owns the legs).
  if (eg && p.anim === 'block' && eg.b && eg.d && eg.mode !== 'pass' && sim.offPlay?.type === 'run') {
    const win = eg.d === p ? Math.max(0, Math.min(1, ((eg.bal || 0) - 5) / 4)) : eg.b === p ? Math.max(0, Math.min(1, ((eg.bal || 0) - 5) / 4)) : 0;
    if (win > 0) { // W2 pancake: the beaten man is driven flat onto his back, the winner leans over him
      const sgn = eg.d === p ? -1 : 1;
      pose.lean += (sgn < 0 ? -0.6 : 0.35) * win; pose.head += (sgn < 0 ? -0.5 : 0.2) * win; pose.rootPitch = (pose.rootPitch || 0) + (sgn < 0 ? -0.2 : 0.12) * win;
      if (sgn < 0) for (const [k, a] of pose.arms.entries()) { lerpTo(a, 'pitch', 2.3, win); lerpTo(a, 'out', k ? 0.9 : -0.9, win); lerpTo(a, 'elbow', 0.3, win); }
    } else if (eg.b === p && p.id % 3 === 0) {
      // W3 cut block: a backside blocker on an outside run dives low at the knees (deterministic from his id)
      const c = sim.players[sim.ball?.carrier];
      if (c && Math.abs(c.z - p.z) > 2.5 && Math.abs(sim.offPlay.run?.aim?.[1] ?? 0) >= 2) {
        pose.lean += 0.55; pose.crouch += 0.18; pose.head += 0.25; pose.rootPitch = (pose.rootPitch || 0) + 0.16;
        for (const a of pose.arms) { lerpTo(a, 'pitch', 1.9, 0.9); lerpTo(a, 'elbow', 0.2, 0.9); }
      }
    }
  }
  // W1: both lines fire out at the snap: pitched forward, hands punching into the man across (upper body only).
  if (live && sim.t < 0.3 && !sim.isKick && LINE_SLOTS.has(p.slot)) {
    const w = Math.min(1, sim.t / 0.07) * Math.min(1, (0.3 - sim.t) / 0.1), pu = Math.min(1, sim.t / 0.18);
    pose.lean += 0.4 * w; pose.head -= 0.2 * w; pose.rootPitch = (pose.rootPitch || 0) + 0.1 * w;
    for (const a of pose.arms) { lerpTo(a, 'pitch', pose.lean + 0.8 + 0.5 * pu, w); lerpTo(a, 'elbow', 0.9 - 0.8 * pu, w); lerpTo(a, 'out', 0.12, w); }
  }
  // W4: a defender in a double team squeezes: shoulders turned, one arm driving between the two blockers.
  if (eg && eg.d === p && eg.helpers?.length && live) {
    const h = eg.helpers[0], sgn = Math.sign((h.z - eg.b.z) * dirv) || 1, s = sgn > 0 ? 1 : 0;
    pose.twist += sgn * 0.5; pose.lean += 0.12; pose.crouch -= 0.04;
    lerpTo(pose.arms[s], 'pitch', pose.lean + 1.0, 0.85); lerpTo(pose.arms[s], 'elbow', 0.15, 0.85); lerpTo(pose.arms[s], 'out', -0.12, 0.85);
    lerpTo(pose.arms[1 - s], 'elbow', 1.3, 0.7);
    if (/DT|NT/.test(p.slot || '')) { pose.crouch -= 0.07; pose.legs[0].out = (pose.legs[0].out || 0) + 0.12; pose.legs[1].out = (pose.legs[1].out || 0) + 0.12; pose.legs[0].knee += 0.25; pose.legs[1].knee += 0.25; } // EG6: the nose anchors, hips sunk, feet wide
  }
  // W7: a defender who just shed his block: the arm swings over the beaten man, then a forward burst lean (~0.3 s).
  if (live && p.team !== sim.offIdx) {
    if (eg && eg.d === p) st.engT = sim.t;
    else if (!eg && st.engT !== undefined && sim.t >= st.engT && sim.t - st.engT < 0.2) { st.shedT = sim.t; st.engT = undefined; }
    const dt = sim.t - (st.shedT ?? -9);
    if (dt >= 0 && dt < 0.3 && !BRACE_NO.has(p.anim)) {
      const w = Math.min(1, dt / 0.06) * Math.min(1, (0.3 - dt) / 0.1), a = pose.arms[p.id % 2];
      pose.lean += 0.35 * w; pose.crouch -= 0.05 * w; pose.head -= 0.15 * w;
      lerpTo(a, 'pitch', 2.4 - 1.2 * (dt / 0.3), w); lerpTo(a, 'out', 0.55, w); lerpTo(a, 'elbow', 0.5, w);
    }
  } else if (!live) { st.engT = undefined; st.shedT = undefined; }
  // L5: a linebacker scrapes along the line (square, hips low, quick chop), then triggers downhill on the runner.
  if (live && defending && LB_SLOTS.has(p.slot) && !eg && b?.state === 'held' && sim.offPlay?.type === 'run' && !BRACE_NO.has(p.anim)) {
    const c = sim.players[b.carrier];
    if (c && c.team !== p.team && sp > 1.2) {
      const dc = Math.hypot(c.x - p.x, c.z - p.z);
      if (lat > 1.1 * Math.max(0.5, Math.abs(down)) && dc > 2.5) {
        st.scrape = time; const w = Math.min(1, lat / 4);
        pose.crouch -= 0.1 * w; pose.lean += 0.04 * w; pose.twist *= 1 - 0.7 * w; pose.head -= 0.1 * w; // eyes in the backfield
        for (const a of pose.arms) { lerpTo(a, 'out', 0.5, w); lerpTo(a, 'elbow', 0.9, w); lerpTo(a, 'pitch', 0.5, w); }
        pose.carryArm = 2;
      } else if (time - st.scrape < 0.9 && down > 1.5 && dc < 6) {
        const w = Math.min(1, (6 - dc) / 3) * Math.min(1, down / 4); // the trigger: pads over the toes, arms out ahead to wrap
        pose.lean += 0.42 * w; pose.crouch -= 0.12 * w; pose.head -= 0.15 * w;
        for (const a of pose.arms) { lerpTo(a, 'pitch', 1.5, w); lerpTo(a, 'out', 0.3, w); lerpTo(a, 'elbow', 0.5, w); }
        pose.carryArm = 2;
      }
    }
  }
  // L8: a disguised safety. Before the snap he creeps in place, hips cocked toward the shell he is showing and head on a swivel;
  // at the snap he bails (hips turned, pedaling deep) or rotates down (leans into the run / flat).
  if (SAFE_SLOTS.has(p.slot) && p.disguised && !sim.isKick && p.team !== sim.offIdx) {
    const side = Math.sign(p.z) || 1;
    if (sim.state === 'presnap') {
      const sw = Math.sin(time * 1.6 + p.id * 2);
      pose.headYaw = (pose.headYaw || 0) + sw * 0.7; pose.twist += side * 0.18; pose.crouch -= 0.03;
      const cr = Math.sin(time * 5 + p.id) * 0.22; pose.legs[0].hip += cr; pose.legs[1].hip -= cr; // the little creeping steps
    } else if (live && sim.t < 1.1) {
      const w = Math.min(1, sim.t / 0.15) * Math.max(0, Math.min(1, (1.1 - sim.t) / 0.4));
      if (-down > 1.2) { pose.twist += side * 0.55 * w; pose.headYaw = (pose.headYaw || 0) + side * -0.4 * w; pose.crouch -= 0.07 * w; pose.lean -= 0.06 * w; pose.rootRoll += side * 0.06 * w; } // bail
      else if (down > 1.2) { pose.lean += 0.3 * w; pose.crouch -= 0.1 * w; pose.head -= 0.1 * w; } // rotate down
    }
  }
  // L10: once the whistle blows the chasers ease up, arms dropping and swinging loose, chest coming up.
  if (sim.state === 'dead' && sp > 1.5 && (p.anim === 'run' || p.anim === 'shuffle') && !BRACE_NO.has(p.anim)) {
    const w = Math.min(1, ((sim.deadT || 0) + 0.15) / 0.3) || 1;
    pose.lean -= 0.14 * w; pose.crouch += 0.03 * w; pose.head += 0.08 * w;
    const sw = Math.sin(time * 5 + p.id) * 0.22;
    pose.arms[0].pitch = 0.1 + sw; pose.arms[1].pitch = 0.1 - sw;
    for (const a of pose.arms) { a.elbow = 0.55; a.out = 0.14; }
    pose.carryArm = 2;
  }
  kickCues(pose, p, sim, time);
  kickCues3(pose, p, sim, time); // BD3 / BD7 / BD10
  if (!k || !sim.isKick) return;
  const me = sim.players[b?.carrier];
  // M6: a gunner with a jammer on him fights through: shoulder dipped into the vise, one arm swimming / ripping, then the other.
  if ((p.slot === 'GL' || p.slot === 'GR') && p.team === sim.offIdx && k.type === 'punt' && (!k.launched || sim.t - (k.launchT ?? 0) < 1.6)) {
    let jam = null, jd = 2.2;
    for (const q of sim.players) if (q.team !== p.team && q.state === 'active') { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < jd) { jd = d; jam = q; } }
    if (jam) {
      const w = Math.min(1, (2.2 - jd) / 1), ph = (time * 3.2 + p.id * 0.7) % 2, s = ph < 1 ? 1 : 0, u = ph % 1, sg = s ? -1 : 1, mvk = Math.sin(Math.PI * u);
      pose.crouch -= 0.1 * w; pose.lean += 0.2 * w; pose.rootRoll += sg * 0.16 * mvk * w; pose.twist += sg * 0.35 * mvk * w;
      lerpTo(pose.arms[s], 'pitch', 2.4, mvk * w); lerpTo(pose.arms[s], 'elbow', 1.0, mvk * w);
      lerpTo(pose.arms[1 - s], 'pitch', 0.5, w); lerpTo(pose.arms[1 - s], 'out', 0.45, w);
      pose.carryArm = 2;
    }
  }
  // M7: coverage men squeeze the returner: inside ~7 yd they break down (hips low, short choppy strides, arms wide).
  if (p.team === sim.offIdx && p.task?.type === 'cover' && me && me.team !== p.team && b.state === 'held' && sp > 1) {
    const d = Math.hypot(me.x - p.x, me.z - p.z);
    if (d < 7) {
      const w = Math.min(1, (7 - d) / 3.5);
      pose.crouch -= 0.13 * w; pose.lean += 0.1 * w; pose.head -= 0.1 * w;
      const ch = Math.sin(time * 24 + p.id) * 0.18 * w; pose.legs[0].hip += ch; pose.legs[1].hip -= ch; pose.legs[0].out += 0.12 * w; pose.legs[1].out += 0.12 * w;
      for (const a of pose.arms) { lerpTo(a, 'out', 0.55, w); lerpTo(a, 'elbow', 0.8, w); lerpTo(a, 'pitch', 0.9, w); }
      pose.carryArm = 2;
    }
  }
  // M8: the man who got a hand on a kick keeps both arms up and jumps into the block.
  if (k.blocked && k.blockedBy === p.id && sim.t - (k.blockedAt ?? sim.t) < 1.0) {
    const u = (sim.t - (k.blockedAt ?? sim.t)) / 1.0, w = Math.min(1, u / 0.1) * Math.max(0, 1 - Math.max(0, u - 0.55) / 0.45);
    for (const a of pose.arms) { lerpTo(a, 'pitch', 3.0, w); lerpTo(a, 'elbow', 0.1, w); lerpTo(a, 'out', 0.18, w); }
    pose.rootY += 0.3 * Math.sin(Math.min(1, u / 0.55) * Math.PI) * w; pose.lean -= 0.2 * w; pose.head -= 0.35 * w;
    pose.legs[0].knee += 0.6 * w; pose.legs[1].knee += 0.4 * w; pose.carryArm = 2;
  }
  // M9: an onside kick: everyone near the loose ball goes low for it; two or more at once make a scrum (flat out, reaching, piling).
  if (k.style === 'onside' && b && (b.state === 'loose' || (b.state === 'kick' && (b.bounces > 0 || b.y < 0.8)))) {
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d < 2.4) {
      let n = 0; for (const q of sim.players) if (q.state === 'active' && Math.hypot(b.x - q.x, b.z - q.z) < 2.4) n++;
      const w = Math.min(1, (2.4 - d) / 1.2), sc = n >= 2 ? 1 : 0.6;
      pose.lean += 0.75 * w * sc; pose.crouch -= 0.28 * w * sc; pose.head -= 0.3 * w;
      const jit = Math.sin(time * 13 + p.id * 3) * 0.2 * (n >= 2 ? 1 : 0) * w;
      for (const [i, a] of pose.arms.entries()) { lerpTo(a, 'pitch', 1.9 + (i ? jit : -jit), w); lerpTo(a, 'elbow', 0.3 + 0.2 * (n >= 2 ? 1 : 0), w); lerpTo(a, 'out', 0.2, w); }
      pose.twist += jit * 0.8; pose.carryArm = 2;
    }
  }
}


/**
 * Special-teams cues (render only, plan AN1 / AN10): the returner signals the up man before the kick (hand up, a beat at a time),
 * and a deep kick coming down behind him is taken over the shoulder (head and chest turned to it, both hands reaching).
 */
function kickCues(pose, p, sim, time) {
  if (!sim.isKick || p.task?.type !== 'returner') return;
  const b = sim.ball;
  if (sim.state === 'presnap') {
    const u = (time * 0.5 + p.id * 0.13) % 1, w = smooth01(0, 0.15, u) * smooth01(0.5, 0.35, u); // hand up ~0.7 s of every 2
    lerpTo(pose.arms[p.id % 2], 'pitch', 2.7, w); lerpTo(pose.arms[p.id % 2], 'elbow', 0.25, w); lerpTo(pose.arms[p.id % 2], 'out', 0.2, w);
    return;
  }
  // IG9: while the kick is still going up he points his blockers to their men (one arm out, ahead and to a side).
  if (b?.state === 'kick' && !b.bounces && b.vy > 0 && b.y > 3) {
    const w = Math.min(1, (b.y - 3) / 3), s = p.id % 2, u = Math.sin(time * 3 + p.id);
    pointArm(pose, s, (s ? 1 : -1) * (0.6 + 0.3 * u), 0.15, 1, 0.1, w); pose.headYaw = (pose.headYaw || 0) + (s ? 1 : -1) * 0.3 * w;
    return;
  }
  if (b?.state !== 'kick' || b.y < 1.5) return;
  const f = p.facing || 0, qx = b.x - p.x, qz = b.z - p.z, lx = qx * Math.sin(f) - qz * Math.cos(f), lz = qx * Math.cos(f) + qz * Math.sin(f);
  if (lz > -0.5 || Math.hypot(qx, qz) > 30) return;
  const w = Math.min(1, -lz / 3), sg = Math.sign(lx || 1);
  pose.headYaw = (pose.headYaw || 0) + sg * 1.0 * w; pose.twist += sg * 0.45 * w; pose.head -= 0.25 * w;
  for (const a of pose.arms) { lerpTo(a, 'pitch', 1.7, w); lerpTo(a, 'elbow', 0.3, w); lerpTo(a, 'out', 0.2, w); }
}

// ---------- Offense cues (Dec 12 2026, plan K): pump fake, pitch, scramble, ball security, ball switch ----------
const PUMP_DUR = 0.6;
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 0..1 through a QB's pump fake (sim human.js pumpFake stamps sim._pumpT), else null. */
function pumpPhase(p, sim) {
  if (!sim || sim._pumpT == null || p.slot !== 'QB' || sim.passThrown || sim.ball?.carrier !== p.id || sim.ball.state !== 'held') return null;
  const u = (sim.t - sim._pumpT) / PUMP_DUR;
  return u >= 0 && u < 1 ? u : null;
}
/** The QB who just pitched (ball in flight to the back, `ball.pitch`), with how long ago: null for anyone else. */
function pitchPhase(p, sim) {
  const b = sim?.ball;
  if (!b || !b.pitch || b.state !== 'snap' || p.anim !== 'throw' || p.id === b.carrier) return null;
  const to = sim.players[b.carrier];
  if (!to || to.team !== p.team) return null;
  return to;
}
/** A QB scrambling with the ball before he throws it (CPU phase 'scramble', or he took off past the pocket). */
function isScrambling(p, sim) {
  if (!sim || sim.state !== 'live' || p.slot !== 'QB' || p.team !== sim.offIdx || sim.passThrown) return false;
  const b = sim.ball;
  if (!b || b.carrier !== p.id || b.state !== 'held' || p.state !== 'active' || p.anim !== 'run') return false;
  if (Math.hypot(p.vx, p.vz) < 2.5 || sim.offPlay?.type !== 'pass') return false;
  return !!(sim.scramble || p.task?.phase === 'scramble' || sim.qbCrossed);
}
// Per-runner smoothed state for the cues that need a ramp (and the visible ball-arm switch).
const CST = new WeakMap();
function cueState(p, time) {
  let st = CST.get(p);
  if (!st) { st = { arm: p.ballArm === -1 ? 0 : 1, from: 0, s: 1, last: time, dt: 0, wantT: 0, prot: 0, open: 0, scr: 0 }; CST.set(p, st); }
  if (time !== st.last) { st.dt = Math.min(0.1, Math.max(0, time - st.last)); st.last = time; } // (a second look in the same frame keeps dt)
  return st;
}
/** AB7: the ball only crosses the chest in the open field: not with a defender close (1.8 yd) and never toward the side one is on (4 yd). */
function armShut(p, sim, toArm) {
  const s = toArm === 1 ? 1 : -1, c = Math.cos(p.facing), n = Math.sin(p.facing);
  for (const q of sim.players) {
    if (q.team === p.team || q.state !== 'active') continue;
    const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz;
    if (d2 < 3.3 || (d2 < 16 && s * (c * dz - n * dx) > 0 && c * dx + n * dz > -1)) return true;
  }
  return false;
}
/** K13: the arm the ball is visibly in. The sim flips `ballArm` instantly (outside arm, away from the sideline traffic): the picture
 *  waits until the flip has held 0.25 s, then takes 0.45 s to move the ball across the chest (st.s 0..1, st.from -> st.arm). */
// TB10: the switch starts on a footfall (stride phase 0 / 0.5), never mid-stride (a cap of 0.7 s keeps it from waiting forever).
function ballArmState(p, time, carrying, shut) {
  const st = cueState(p, time), want = p.ballArm === -1 ? 0 : 1;
  if (!carrying) { st.arm = want; st.s = 1; st.wantT = 0; return st; }
  if (st.s < 1) st.s = Math.min(1, st.s + st.dt / 0.45);
  else if (want !== st.arm) { st.wantT = shut && shut(want) ? 0 : st.wantT + st.dt; if (st.wantT > 0.25 && (GAIT_PH < 0 || GAIT_PH % 0.5 < 0.14 || st.wantT > 0.7)) { st.from = st.arm; st.arm = want; st.s = 0; st.wantT = 0; } }
  else st.wantT = 0;
  return st;
}
const CRADLE = { pitch: 0.55, elbow: 2.0, out: -0.2 };
const mixArm = (a, pitch, elbow, out, k) => { a.pitch += (pitch - a.pitch) * k; a.elbow += (elbow - a.elbow) * k; a.out += (out - a.out) * k; a.twist = (a.twist || 0) * (1 - k); };

/**
 * After the gait (it has written the mocap arms): cues that blend over whatever the arms are doing.
 *  K3  a scrambling QB's free arm points / waves downfield at his most open receiver;
 *  K8  a receiver whose route is done raises the hand nearest the QB while he extends the play;
 *  K12 a runner with a defender within ~1.5 yd covers the ball with the other arm too;
 *  K13 the ball moves across the chest to the other arm instead of popping.
 */
function offensePost(pose, p, sim, time) {
  if (!sim || sim.state !== 'live' || p.state !== 'active') return;
  // R15: behind a QB sneak / tush push the offense drives the pile: pads low, legs churning in short fast steps.
  { const hc = sim.ball?.state === 'held' ? sim.players[sim.ball.carrier] : null;
    if (hc && hc !== p && hc.task?.sneak && p.team === hc.team && p.anim === 'block' && Math.hypot(p.x - hc.x, p.z - hc.z) < 5) {
      const q = time * 15 + p.id * 1.3;
      for (let k = 0; k < 2; k++) { const ph = q + k * Math.PI; pose.legs[k].hip += 0.5 * Math.sin(ph); pose.legs[k].knee += 0.6 * Math.max(0, Math.sin(ph + 1)) + 0.3; }
      pose.lean += 0.22; pose.crouch -= 0.07;
    } }
  const st = cueState(p, time), b = sim.ball, dt = st.dt || 0;
  const holder = b && b.state === 'held' && b.carrier === p.id;
  // --- K3 scramble
  // The free arm points in short bursts (~1 s in 3), not held out the whole scramble.
  // Only while he can still throw (behind the line; past it he just runs, ball tucked).
  const scr = isScrambling(p, sim) && !sim.qbCrossed && (p.x - sim.losX) * (sim.dir || 1) < -0.5 && Math.sin(time * 2.1 + p.id * 1.3) > 0.35;
  st.scr += ((scr ? 1 : 0) - st.scr) * Math.min(1, dt * 8);
  if (st.scr > 0.02) {
    const free = st.arm === 0 ? 1 : 0, fs = free ? 1 : -1;
    let tgt = null, best = -1e9;
    const dir = sim.dir || 1;
    for (const q of sim.players) {
      if (q.team !== p.team || q === p || q.slot === 'QB' || q.state !== 'active' || !['WR', 'TE', 'HB', 'FB'].includes(q.pos)) continue;
      const dd = Math.hypot(q.x - p.x, q.z - p.z);
      if (dd > 32 || dd < 2) continue;
      const sc = (q.x - p.x) * dir + (q.task?.drill ? 6 : 0) - dd * 0.2;
      if (sc > best) { best = sc; tgt = q; }
    }
    const fwd = tgt ? (Math.cos(p.facing) * (tgt.x - p.x) + Math.sin(p.facing) * (tgt.z - p.z)) : 1;
    const lat = tgt ? (Math.cos(p.facing) * (tgt.z - p.z) - Math.sin(p.facing) * (tgt.x - p.x)) : 0;
    const ang = Math.atan2(lat, Math.max(0.5, fwd)); // + = to his right
    const wave = Math.sin(time * 9 + p.id) * 0.16;
    const a = pose.arms[free];
    mixArm(a, 1.95 + wave * 0.5, 0.3 + Math.abs(wave) * 0.4, Math.max(-0.45, Math.min(1.25, fs * ang * 1.1 + 0.15)), st.scr);
    pose.twist += -fs * 0.12 * st.scr; pose.head -= 0.05 * st.scr; pose.lean -= 0.05 * st.scr;
    pose.headYaw = (pose.headYaw || 0) + Math.max(-0.5, Math.min(0.5, ang)) * 0.5 * st.scr; // eyes downfield
    pose.carryArm = pose.carryArm; // (the ball arm already keeps its cradle)
  }
  // --- K8 receivers: "I'm open"
  let qbX = null;
  if (b && b.state === 'held' && !holder && p.team === sim.offIdx && p.task && (p.task.drill || p.task.done) && ['WR', 'TE', 'HB', 'FB'].includes(p.pos)) {
    const q = sim.players[b.carrier];
    if (q && q.team === p.team && isScrambling(q, sim) && Math.hypot(q.x - p.x, q.z - p.z) < 38 && (p.anim === 'run' || p.anim === 'idle' || p.anim === 'shuffle')) qbX = q;
  }
  st.open += ((qbX ? 1 : 0) - st.open) * Math.min(1, dt * 7);
  if (st.open > 0.02) {
    const q = qbX || st.lastQb;
    if (qbX) st.lastQb = qbX;
    const s = q ? sideOf(p, q.x, q.z) : 1, a = pose.arms[s], fs = s ? 1 : -1;
    const wave = Math.sin(time * 7.5 + p.id * 1.7);
    mixArm(a, 2.85, 0.2 + 0.1 * (wave + 1), fs * (0.35 + wave * 0.28), st.open);
    pose.head -= 0.12 * st.open; // eyes on the QB, chin up
  }
  // --- K12 ball security in traffic
  let prot = 0;
  if (holder && !p.protect && !p.move && p.task?.type !== 'qb_pass' && !(p.slot === 'QB' && !sim.qbCrossed) && p.anim !== 'celebrate' && !sim.passThrown) {
    for (const d of sim.players) {
      if (d.team === p.team || d.state !== 'active' || d.engagement) continue;
      const dd = Math.hypot(d.x - p.x, d.z - p.z);
      if (dd < 1.6) { prot = 1; break; }
      if (dd < 2.4) prot = Math.max(prot, (2.4 - dd) / 0.8 * 0.6);
    }
  }
  st.prot += (prot - st.prot) * Math.min(1, dt * 9);
  if (holder && st.prot > 0.02) {
    const free = pose.arms[st.arm === 0 ? 1 : 0], own = pose.arms[st.arm];
    mixArm(free, 0.82, 1.95, -0.4, st.prot); // across the front of the ball
    mixArm(own, 0.62, 2.1, -0.28, st.prot * 0.8); // pulled in tight
    pose.lean += 0.06 * st.prot; pose.crouch -= 0.03 * st.prot;
  }
  // --- K13 the switch
  if (holder && st.s < 1) {
    const s = st.s, nw = pose.arms[st.arm], ol = pose.arms[st.from];
    const wnew = s < 0.5 ? smooth01(0, 0.5, s) : 1 - smooth01(0.5, 1, s); // reach across to the ball, then settle into the cradle
    if (s < 0.5) mixArm(nw, 1.15, 1.35, -0.62, wnew); else { mixArm(nw, 1.15, 1.35, -0.62, wnew); const c = smooth01(0.5, 1, s); mixArm(nw, CRADLE.pitch, CRADLE.elbow, CRADLE.out, c); }
    const hold = 1 - smooth01(0.3, 0.9, s); // the old arm lets go and goes back to swinging
    mixArm(ol, CRADLE.pitch, CRADLE.elbow, CRADLE.out, hold);
    pose.twist += (st.arm ? 1 : -1) * -0.08 * Math.sin(Math.PI * s);
  }
}

/** K2: pump fake. The ball goes back by the ear (shoulders close), the arm comes forward and STOPS short while the shoulders open
 *  toward the target, then it comes back to the chest. The ball stays in the throwing hand throughout. */
function pumpPose(pose, p, u) {
  const a = smooth01(0, 0.3, u), b = smooth01(0.3, 0.52, u), c = smooth01(0.6, 1, u);
  const th = pose.arms[1], gd = pose.arms[0];
  th.pitch = 0.62 + 1.83 * a - 0.45 * b - 1.38 * c; th.elbow = 1.95 - 0.4 * a - 1.05 * b + 1.5 * c; th.out = -0.3 + 1.0 * a - 0.5 * b - 0.2 * c; th.twist = 0;
  gd.pitch = 0.62 + 0.7 * a + 0.2 * b - 0.9 * c; gd.elbow = 1.95 - 0.8 * a - 0.25 * b + 1.05 * c; gd.out = -0.3 + 0.55 * a - 0.15 * b - 0.4 * c; gd.twist = 0; // MF2: the guide hand rides along with the pump and meets the ball coming back
  pose.carryArm = 2;
  pose.twist += -0.7 * a + 1.45 * b - 0.75 * c;
  pose.lean += 0.04 + 0.2 * b * (1 - c); pose.head = -0.12;
  pose.crouch -= 0.05 * (a - c);
  pose.legs[0].hip = 0.1 + 0.3 * (b - c); pose.legs[0].knee = 0.2 + 0.2 * (b - c);
  pose.legs[1].hip = -0.06 - 0.2 * (b - c); pose.legs[1].knee = 0.25 + 0.2 * (b - c);
  pose.ballHand = u > 0.08 && u < 0.85 ? 1 : -1;
  if (pose.ballHand < 0) delete pose.ballHand;
}
/** K6: pitch. Both hands swing the ball underhand from the hip toward the back, the near foot steps at him, the chest follows. */
function pitchPose(pose, p, to, t) {
  const s = sideOf(p, to.x, to.z), fs = s ? 1 : -1;
  const e = smooth01(0, 0.3, t), fol = smooth01(0.3, 0.55, t);
  for (const [i, a] of pose.arms.entries()) {
    const near = i === s;
    a.pitch = 0.15 + 1.25 * e - 0.55 * fol; a.elbow = 0.95 - 0.7 * e + 0.2 * fol; a.out = (near ? 0.12 : -0.42) + (near ? 0.12 : 0.3) * e; a.twist = 0;
  }
  pose.carryArm = 2;
  pose.twist += -fs * (0.2 + 0.45 * e - 0.25 * fol); pose.lean += 0.14 + 0.12 * e; pose.head = -0.1; pose.headYaw = (pose.headYaw || 0) + fs * 0.1;
  pose.crouch -= 0.07;
  pose.legs[s].hip = 0.35 * e + 0.1; pose.legs[s].knee = 0.45 - 0.15 * e; pose.legs[s].out = 0.18 * e; // the stride toward the back
  pose.legs[1 - s].hip = -0.2 * e; pose.legs[1 - s].knee = 0.3 + 0.15 * e;
}

// ---- Offense cues, plan K (K1 head / K7 / K9 / K10 / K16 / K17) -----------------------------------------------------------------
// Render only: everything reads the sim's tasks (route points, the stalk target, the pull flag) and positions. Turn direction
// convention below: lat > 0 = a turn toward his right; twist < 0 / headYaw > 0 = shoulders / eyes toward his right.
const SHAKE_ROUTES = new Set(['in', 'out', 'quick_out', 'deep_out', 'slant', 'dig', 'post', 'skinny_post', 'corner', 'whip', 'zig', 'out_up']);
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** K7: where a route runner is relative to a sharp break: { k 0..1, pre, turn (+1 right / -1 left) } or null. */
function routeBreak(p, sim) {
  const tk = p.task;
  if (tk?.type !== 'route' || !tk.pts || !tk.name || tk.settled) return null;
  const name = String(tk.name).replace(/_(l|r)$/, '');
  if (!SHAKE_ROUTES.has(name)) return null;
  const pts = tk.pts, i = tk.idx | 0, dir = sim.dir || 1;
  let best = null;
  const test = (bi, pre) => {
    const B = pts[bi], nx = pts[bi + 1], pv = bi > 0 ? pts[bi - 1] : null;
    if (!B || !nx) return;
    const ix = pv ? B.x - pv.x : dir, iz = pv ? B.z - pv.z : 0, ox = nx.x - B.x, oz = nx.z - B.z;
    const il = Math.hypot(ix, iz), ol = Math.hypot(ox, oz);
    if (il < 0.3 || ol < 0.3) return;
    const cos = (ix * ox + iz * oz) / (il * ol), lat = (ix * oz - iz * ox) / (il * ol);
    if (Math.acos(Math.max(-1, Math.min(1, cos))) < 0.5) return;
    const d = Math.hypot(p.x - B.x, p.z - B.z);
    const k = pre ? smooth01(1.7, 0.35, d) : 1 - smooth01(0.1, 1.1, d);
    if (k > 0.02 && (!best || k > best.k)) best = { k, pre, turn: Math.sign(lat) || 1 };
  };
  test(i, true); // the break ahead (pts[i] is the corner he is running to)
  if (i >= 1) test(i - 1, false); // the one he just made
  return best;
}

/** K1: the quarterback's play-action fake phase (matches the arms in qbCarriage), or null. */
function fakePhase(p, sim) {
  const tk = p.task, b = sim.ball;
  if (tk?.type !== 'qb_pass' || !tk.fake || b.state !== 'held' || b.carrier !== p.id || sim.passThrown || sim.t >= tk.fake.until + 0.35) return null;
  const u = Math.max(0, sim.t) / (tk.fake.until + 0.35), s = sideOf(p, tk.fake.x, tk.fake.z);
  const rel = wrapA(Math.atan2(tk.fake.z - p.z, tk.fake.x - p.x) - p.facing); // + = the back is to his right
  return { u, s, T: Math.max(0.35, Math.min(1.05, Math.abs(rel) * 0.85)), ext: smooth01(0, 0.28, u) * (1 - smooth01(0.56, 0.78, u)), hip: smooth01(0.56, 0.78, u) * (1 - smooth01(0.84, 1, u)) };
}

/** The defender a blocker is working: the stalk / run-block target, else the nearest defender in front within `r`. */
function blockTarget(p, sim, r) {
  const t = p.task?.target;
  const d = t !== undefined && t >= 0 ? sim.players[t] : null;
  if (d && d.team !== p.team && d.state !== 'down') return d;
  let best = null, bd = r;
  for (const q of sim.players) {
    if (q.team === p.team || q.state !== 'active') continue;
    const dd = Math.hypot(q.x - p.x, q.z - p.z);
    if (dd < bd) { bd = dd; best = q; }
  }
  return best;
}

/**
 * stage lower (computePose, before the gait's planted-feet IK): hips / pads.   stage upper (after it): shoulders, arms, head.
 *  K1  QB play fake: shoulders turn to the back while the head stays downfield.
 *  K7  receivers: a head / shoulder jab the other way at the top of in / out / slant / dig breaks, then the whip through.
 *  K9  stalk blocking: knees bent, hands up at the defender's chest, a sway as he mirrors him.
 *  K10 back's cut-back: a hard plant when his direction turns sharply (sinks, leans against the new line, outside arm out).
 *  K16 fullback lead block: pads low, one shoulder on the defender, the near arm driving.
 *  K17 pulling guard: hips open and a drop step, then he runs along the line with his shoulders still square to it.
 */
function offenseCues(pose, p, sim, time, lower) {
  if (!sim || sim.state !== 'live' || p.state !== 'active' || !p.task) return;
  const tk = p.task, st = cueState(p, time), dt = st.dt || 0, dir = sim.dir || 1, b = sim.ball;
  const run = sim.offPlay?.type === 'run';
  const sp = Math.hypot(p.vx, p.vz), engaged = !!p.engagement;
  const k1 = Math.min(1, dt * 9);
  // --- K1 (upper only; the arms are in qbCarriage)
  if (!lower && p.slot === 'QB') {
    const fk = fakePhase(p, sim), fs = fk && fk.s ? 1 : -1;
    if (fk) st.fT = fk.T;
    st.fk = (st.fk || 0) + ((fk ? fk.ext : 0) - (st.fk || 0)) * k1;
    st.fh = (st.fh || 0) + ((fk ? fk.hip : 0) - (st.fh || 0)) * k1;
    if (st.fk > 0.01 || st.fh > 0.01) {
      const sg = fk ? fs : st.fs || 1, T = st.fT || 0.6;
      pose.twist += -sg * T * st.fk + sg * 0.12 * st.fh; // chest turned to the back
      pose.headYaw = (pose.headYaw || 0) - sg * T * 0.9 * st.fk; // eyes stay downfield
      if (fk) st.fs = fs;
    }
  }
  // --- K7 route breaks (upper)
  if (!lower && !engaged) {
    const rb = routeBreak(p, sim);
    const want = rb ? rb.k : 0;
    if (rb) { st.rbTurn = rb.turn; st.rbPre = rb.pre; }
    st.rb = (st.rb || 0) + (want - (st.rb || 0)) * Math.min(1, dt * 14);
    if (st.rb > 0.02) {
      const jab = st.rbPre ? -1 : 0.45; // before the break he sells the other way, after it the shoulders whip through
      pose.twist += -(st.rbTurn || 1) * jab * 0.55 * st.rb;
      pose.headYaw = (pose.headYaw || 0) + (st.rbTurn || 1) * jab * 0.6 * st.rb;
      pose.rootRoll = (pose.rootRoll || 0) + (st.rbTurn || 1) * jab * 0.1 * st.rb; // the far shoulder dips
    }
  }
  // --- K9 stalk blocking
  let stalkK = 0, sd = null;
  if (tk.type === 'stalk' && !engaged) {
    sd = blockTarget(p, sim, 4);
    if (sd) stalkK = smooth01(3.6, 1.9, Math.hypot(sd.x - p.x, sd.z - p.z));
  }
  st.stalk = (st.stalk || 0) + (stalkK - (st.stalk || 0)) * Math.min(1, dt * 8);
  if (st.stalk > 0.02) {
    const k = st.stalk, sway = Math.sin(time * 7.5 + p.id * 1.3);
    const drive = sim.offPlay?.screen && b?.state === 'held' && sim.players[b.carrier]?.team === p.team ? 1 : 0; // W12: screen caught: drive, don't wait
    if (lower) { pose.crouch -= 0.13 * k; pose.lean += ((0.48 + 0.3 * drive) - pose.lean) * 0.6 * k; pose.legs[0].knee += 0.3 * k; pose.legs[1].knee += 0.3 * k; }
    else {
      for (const [i, a] of pose.arms.entries()) mixArm(a, pose.lean + 0.7 + 0.5 * drive + (i ? sway : -sway) * 0.08 * (1 - drive), 0.55 - 0.3 * drive + 0.1 * (i ? -sway : sway), -0.14, k); // hands up at his chest
      pose.rootRoll = (pose.rootRoll || 0) + sway * 0.05 * k; pose.twist += sway * 0.07 * k; pose.head = -0.25 * k + pose.head * (1 - k);
    }
  }
  // --- K16 fullback lead block
  let leadK = 0, ld = null, lSide = 0;
  if (p.pos === 'FB' && run && (tk.type === 'run_block' || tk.type === 'escort')) {
    const c = b.state === 'held' ? sim.players[b.carrier] : null;
    if (c && c !== p && (p.x - c.x) * dir > -0.4 && Math.hypot(c.x - p.x, c.z - p.z) < 9) {
      ld = blockTarget(p, sim, 4.5);
      if (ld) { leadK = engaged ? 1 : smooth01(4.4, 1.6, Math.hypot(ld.x - p.x, ld.z - p.z)); lSide = Math.cos(p.facing) * (ld.z - p.z) - Math.sin(p.facing) * (ld.x - p.x) > 0 ? 1 : 0; }
    }
  }
  st.lead = (st.lead || 0) + (leadK - (st.lead || 0)) * Math.min(1, dt * 9);
  if (st.lead > 0.02) {
    const k = st.lead, fs = lSide ? 1 : -1;
    if (lower) { pose.crouch -= 0.12 * k; pose.lean += 0.3 * k; }
    else {
      pose.twist += -fs * 0.3 * k; pose.head = -0.3 * k + pose.head * (1 - k); // the lead shoulder turns into him, eyes on his chest
      if (!engaged) {
        mixArm(pose.arms[lSide], pose.lean + 0.95, 0.35, -0.1, k); // the near arm drives through him
        mixArm(pose.arms[1 - lSide], 0.2, 1.4, 0.05, k); // the other is tucked low
      }
    }
  }
  // --- K17 pulling guard
  const pullOn = tk.type === 'run_block' && tk.pull && !tk.pulled && !engaged;
  st.pull = (st.pull || 0) + ((pullOn ? 1 : 0) - (st.pull || 0)) * Math.min(1, dt * 7);
  if (st.pull > 0.02) {
    const k = st.pull, drop = 1 - smooth01(0.05, 0.38, sim.t);
    if (lower) { pose.lean += (0.42 - pose.lean) * k - 0.18 * drop * k; pose.crouch -= (0.12 + 0.06 * drop) * k; }
    else {
      const down = dir > 0 ? 0 : Math.PI, rel = wrapA(down - p.facing);
      pose.twist += -Math.max(-0.85, Math.min(0.85, rel * 0.75)) * k; // hips run along the line, shoulders stay square to it
      pose.headYaw = (pose.headYaw || 0) + Math.max(-0.6, Math.min(0.6, rel * 0.5)) * k; // eyes to the hole
      for (const a of pose.arms) { a.elbow = Math.min(a.elbow, 1.45); a.pitch += 0.12 * k; } // fists up, tight
      pose.rootRoll = (pose.rootRoll || 0) + Math.sign(rel || 1) * 0.1 * k * drop; // the drop step opens the hips
    }
  }
  // --- K10 cut-back plant
  if (!engaged && run && (p.pos === 'HB' || p.pos === 'FB') && (tk.type === 'carrier' || tk.type === 'run_path') && b.state === 'held' && b.carrier === p.id) {
    const h = Math.atan2(p.vz, p.vx);
    if (st.hRef === undefined || sp < 2) st.hRef = h;
    const turn = wrapA(h - st.hRef);
    if (sp > 3.4 && Math.abs(turn) > 0.62 && (st.cb || 0) < 0.15) { st.cb = 1; st.cbDir = Math.sign(Math.sin(turn)) || 1; CUTBACKS.n++; }
    st.hRef += wrapA(h - st.hRef) * Math.min(1, dt * 4.5);
  } else if (st.hRef !== undefined && !(p.pos === 'HB' || p.pos === 'FB')) st.hRef = undefined;
  if ((st.cb || 0) > 0.01) {
    const k = st.cb < 0.5 ? Math.sqrt(st.cb * 2) : 1, cd = st.cbDir || 1;
    if (lower) { pose.crouch -= 0.12 * k; pose.lean += 0.22 * k; pose.rootRoll = (pose.rootRoll || 0) + cd * 0.26 * k; }
    else {
      pose.twist += -cd * 0.3 * k; pose.headYaw = (pose.headYaw || 0) + cd * 0.3 * k;
      const out = pose.arms[cd > 0 ? 0 : 1]; out.out += 0.5 * k; out.pitch += 0.25 * k; // the outside arm flares for balance
    }
    if (!lower) st.cb = Math.max(0, st.cb - dt / 0.45);
  }
}
// ---- Backs and receivers, plan AK / AL (render only, reads tasks and positions) -------------------------------------------
// AK1 patience  AK2 jump cut  AK3 lowered shoulder  AK4 eyes on the hole  AK6 dead-leg  AK7 loose ball arm in the open  AK8 churning fall
// AK9 low pass-protect  AK10 checkdown turn  AL1 press swipe  AL3 comeback sink  AL6 seam look  AL7 crack block  AL9 (toetap case)  AL10 non-target turns.
// (Skipped, already there: AK5 spin arm, AL2 K7 head jab, AL4 reach window 0.55 s, AL5 stiffArmAim, AL8 locoPost / drop gesture.)
const DEF_LB = new Set(['OLB', 'MLB']);
const relTo = (p, x, z) => wrapA(Math.atan2(z - p.z, x - p.x) - p.facing); // + = toward his right
function nearestFoe(p, sim, r) {
  let best = null, bd = r;
  for (const q of sim.players) {
    if (q.team === p.team || q.state !== 'active') continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < bd) { bd = d; best = q; }
  }
  return best ? { q: best, d: bd } : null;
}
function backCues(pose, p, sim, time, lower) {
  if (!sim || p.state === 'down') return;
  const st = cueState(p, time), dt = st.dt || 0, dir = sim.dir || 1, b = sim.ball, tk = p.task;
  const lerp = (key, want, rate = 9) => (st[key] = (st[key] || 0) + (want - (st[key] || 0)) * Math.min(1, dt * rate));
  const back = p.pos === 'HB' || p.pos === 'FB';
  // AK8: a back going down forward on short yardage keeps his legs driving into the pile
  if (lower && (p.anim === 'falling' || p.anim === 'down') && p.animT < 0.9 && p.fallDir?.fwd > 0.3 && back && (p.x - sim.losX) * dir < 4) {
    const q = time * 17 + p.id;
    for (let i = 0; i < 2; i++) { const ph = q + i * Math.PI; pose.legs[i].hip += 0.35 * Math.sin(ph); pose.legs[i].knee += 0.3 + 0.35 * Math.max(0, Math.sin(ph + 1)); }
  }
  if (sim.state !== 'live' || p.state !== 'active') return;
  const sp = Math.hypot(p.vx, p.vz), holder = b?.state === 'held' && b.carrier === p.id;
  const run = sim.offPlay?.type === 'run', engaged = !!p.engagement;
  if (holder && back && run && tk?.type === 'carrier') {
    const crowd = nearestFoe(p, sim, 6), pre = (p.x - sim.losX) * dir < 1.2 && sim.handedOff;
    // AK1: gap runs: choppy feet and a low body while the hole opens;  AK4: eyes on the aim point through the mesh
    lerp('pat', pre && sim.offPlay.run?.scheme === 'gap' && sp < 5.5 ? 1 : 0);
    if (lower && st.pat > 0.02) {
      const q = time * 19 + p.id;
      pose.crouch -= 0.05 * st.pat; pose.rootY += Math.abs(Math.sin(q)) * 0.025 * st.pat;
      for (let i = 0; i < 2; i++) pose.legs[i].knee += 0.25 * Math.max(0, Math.sin(q + i * Math.PI)) * st.pat;
    }
    const aim = sim.offPlay.run?.aim;
    lerp('eye', pre && aim ? 1 : 0, 7);
    if (!lower && st.eye > 0.02) { const w = sim.toWorld(aim[0], aim[1]); pose.headYaw = (pose.headYaw || 0) + Math.max(-0.7, Math.min(0.7, relTo(p, w.x, w.z))) * 0.8 * st.eye; }
    // AK2: some hard cut-back plants become a jump cut: both feet off the turf, down a step to the side
    if (st.cb > 0.9 && !(st.jc > 0) && sp > 5.5 && p.id % 2 === 0) st.jc = 1;
    if (lower && st.jc > 0) {
      const h = Math.sin((1 - st.jc) * Math.PI);
      pose.rootY += 0.13 * h; for (const l of pose.legs) { l.knee += 0.7 * h; l.hip += 0.3 * h; }
      st.jc = Math.max(0, st.jc - dt / 0.3);
    }
    // AK3: near the sideline with a tackler closing: pads down, the near shoulder lowered into him
    lerp('sh', Math.abs(p.z) > 23.3 && crowd && crowd.d < 3 && sp > 3.5 ? 1 : 0);
    if (st.sh > 0.02) {
      if (crowd) st.shS = relTo(p, crowd.q.x, crowd.q.z) > 0 ? 1 : -1;
      if (lower) { pose.crouch -= 0.1 * st.sh; pose.lean += 0.2 * st.sh; } else { pose.twist += -(st.shS || 1) * 0.3 * st.sh; pose.head += 0.2 * st.sh; }
    }
    // AK6: dead-leg: one planted half step as a closing defender arrives, once a play
    if (st.dlSim !== sim) { st.dlSim = sim; st.dl = 0; st.dlDone = false; }
    if (!st.dlDone && crowd && crowd.d < 3.2 && crowd.d > 1.8 && sp > 4 && p.id % 3 === 0) { st.dl = 1; st.dlDone = true; }
    if (lower && st.dl > 0) {
      const h = Math.sin((1 - st.dl) * Math.PI);
      pose.legs[1].hip += 0.5 * h; pose.legs[1].knee += 0.4 * h; pose.rootRoll = (pose.rootRoll || 0) + 0.1 * h; pose.crouch -= 0.04 * h;
      st.dl = Math.max(0, st.dl - dt / 0.28);
    }
    // AK7: in the open the ball arm hangs a little looser, in a crowd it stays tight (K12)
    lerp('loose', !crowd && sp > 6 ? 1 : 0, 4);
    if (!lower && st.loose > 0.02 && pose.carryArm !== 2) { const a = pose.arms[st.arm]; a.elbow += 0.18 * st.loose; a.out += 0.08 * st.loose; }
  } else { st.pat = st.eye = st.sh = st.loose = 0; }
  // AK9: a back picking up a linebacker / defensive back who comes in: hips sunk, hands low
  if (back && tk?.type === 'pass_block' && !holder) {
    const t = blockTarget(p, sim, 1.7);
    lerp('cut', t && !['DE', 'DT'].includes(t.pos) ? 1 : 0, 10);
    if (st.cut > 0.02) { if (lower) { pose.crouch -= 0.2 * st.cut; pose.lean += 0.35 * st.cut; } else for (const a of pose.arms) mixArm(a, 0.7, 0.9, 0.25, st.cut * 0.7); }
    // EF7: no one yet: his set, knees bent, hands up at the chest, eyes inside on the backers
    lerp('pset', !t && sim.state === 'live' && Math.hypot(p.vx, p.vz) < 2 ? 1 : 0, 6);
    if (st.pset > 0.02) {
      if (lower) { pose.crouch -= 0.12 * st.pset; pose.lean += 0.12 * st.pset; }
      else { for (const a of pose.arms) mixArm(a, 0.95, 1.6, 0.1, st.pset * 0.8); pose.headYaw = (pose.headYaw || 0) - Math.sign(relTo(p, sim.ball.x, sim.ball.z) || 1) * 0.25 * st.pset; } // headYaw + = his left (lx = -sin(rel))
    }
  } else if (st.pset) st.pset = 0;
  // AK10: a checkdown caught and turned upfield: the plant foot digs in, hips swing round
  if (holder && back && sim.passThrown) { if (st.ckT === undefined) st.ckT = time; } else if (!holder) st.ckT = undefined;
  const ck = st.ckT !== undefined ? 1 - smooth01(0.1, 0.4, time - st.ckT) : 0;
  if (ck > 0.02) {
    const s = relTo(p, p.x, -Math.sign(p.z || 1) * 9) > 0 ? 1 : -1; // toward the middle of the field
    if (lower) { pose.crouch -= 0.1 * ck; pose.lean += 0.15 * ck; pose.rootRoll = (pose.rootRoll || 0) + s * 0.2 * ck; pose.legs[s > 0 ? 1 : 0].out += 0.3 * ck; }
    else pose.twist += -s * 0.25 * ck;
  }
  // --- receivers
  if (p.pos !== 'WR' && p.pos !== 'TE' && !back) return;
  const aloft = b?.state === 'air' && !b.resolved ? b : null, q0 = b?.state === 'held' ? sim.players[b.carrier] : null;
  const rt = tk?.type === 'route' && tk.name ? String(tk.name).replace(/_(l|r)$/, '') : '';
  // AL1: against a press defender in the first second the near hand swipes his hands off
  const pr = sim.t < 0.9 && rt && !engaged ? nearestFoe(p, sim, 1.5) : null;
  lerp('rel', pr && (Math.cos(p.facing) * (pr.q.x - p.x) + Math.sin(p.facing) * (pr.q.z - p.z)) > -0.2 ? 1 : 0, 12);
  if (!lower && st.rel > 0.02) {
    if (pr) st.rs = relTo(p, pr.q.x, pr.q.z) > 0 ? 1 : 0;
    const s = st.rs || 0, sw = Math.sin(time * 16 + p.id);
    mixArm(pose.arms[s], 1.5 + 0.3 * sw, 1.1, 0.05 + 0.2 * (s ? -sw : sw), st.rel);
    pose.twist += (s ? 1 : -1) * 0.18 * st.rel;
  }
  // AL3: comeback / curl / hitch: hips sink at the top, shoulders and eyes turn to the passer, a lean back toward the ball
  let c3 = 0;
  if (['comeback', 'curl', 'hitch'].includes(rt) && tk.pts && !tk.settled && !engaged) {
    const i = tk.idx | 0, c = tk.pts[i], pv = tk.pts[i - 1];
    c3 = Math.max(c ? smooth01(1.5, 0.3, Math.hypot(p.x - c.x, p.z - c.z)) : 0, pv && i >= 1 ? 1 - smooth01(0.1, 1.0, Math.hypot(p.x - pv.x, p.z - pv.z)) : 0);
  }
  lerp('cbk', c3, 12);
  if (st.cbk > 0.02) {
    const tgt = q0 || b;
    if (lower) { pose.crouch -= 0.12 * st.cbk; pose.lean -= 0.12 * st.cbk; }
    else if (tgt) { const r = Math.max(-1, Math.min(1, relTo(p, tgt.x, tgt.z))); pose.twist += -r * 0.35 * st.cbk; pose.headYaw = (pose.headYaw || 0) + r * 0.6 * st.cbk; }
  }
  // AL6: a seam runner looks back toward the ball once it is in the air to him
  lerp('seam', rt === 'seam' && aloft && aloft.intended === p.id && !lower ? 1 : 0, 8);
  if (!lower && st.seam > 0.02 && aloft?.target) { const r = Math.max(-1.2, Math.min(1.2, relTo(p, aloft.target.x, aloft.target.z))); pose.headYaw = (pose.headYaw || 0) + r * 0.7 * st.seam; pose.twist += -r * 0.25 * st.seam; }
  // AL7: crack block on a backer on a run: pads down, shoulder into him
  const crack = run && tk?.type === 'stalk' && !engaged ? blockTarget(p, sim, 3) : null;
  lerp('crack', crack && DEF_LB.has(crack.pos) ? smooth01(3, 1.2, Math.hypot(crack.x - p.x, crack.z - p.z)) : 0, 10);
  if (st.crack > 0.02) {
    if (lower) { pose.crouch -= 0.08 * st.crack; pose.lean += 0.15 * st.crack; }
    else { if (crack) st.crS = relTo(p, crack.x, crack.z) > 0 ? 1 : -1; pose.twist += -(st.crS || 1) * 0.22 * st.crack; }
  }
  // AL10: not the target: at the end of his route he eases up and turns to watch the ball, hands open
  lerp('watch', (tk?.done || tk?.settled) && aloft && aloft.intended !== p.id && sp < 3 ? 1 : 0, 6);
  if (st.watch > 0.02 && aloft?.target) {
    if (lower) pose.lean -= 0.08 * st.watch;
    else { const r = Math.max(-1.2, Math.min(1.2, relTo(p, aloft.target.x, aloft.target.z))); pose.twist += -r * 0.3 * st.watch; pose.headYaw = (pose.headYaw || 0) + r * 0.6 * st.watch; for (const a of pose.arms) mixArm(a, 0.45, 0.8, 0.3, st.watch * 0.6); }
  }
}
/**
 * Quarterbacks II / pass catching II (plan BA / BB, render only, upper body + a little crouch). BA1 / BA10 the QB's head sweeps the
 * defense before the snap (small under center, wide in the shotgun), BA2 shotgun hands come out for the snap now and then, BA3 the free
 * hand drops to the hip after a play-action fake, BA8 a slide's free hand goes up. BB3 low balls are scooped (knees bent, hands under),
 * BB6 a quick look upfield after the catch, BB7 a tight end braces his shoulders for the hit, BB8 a catch past the sticks gets a point.
 */
function passCues(pose, p, sim, time) {
  if (!sim || p.state === 'down') return;
  const st = cueState(p, time), dt = st.dt || 0, b = sim.ball, dir = sim.dir || 1;
  const lerp = (key, want, rate = 9) => (st[key] = (st[key] || 0) + (want - (st[key] || 0)) * Math.min(1, dt * rate));
  if (p.slot === 'QB' && p.team === sim.offIdx && b) {
    if (sim.state === 'presnap' && b.carrier !== p.id) {
      const gun = Math.abs(p.x - b.x) > 2, u = (time * 0.3 + p.id * 0.17) % 1;
      pose.headYaw = (pose.headYaw || 0) + Math.sin(time * (gun ? 0.9 : 1.3) + p.id) * (gun ? 0.55 : 0.28); // BA1 / BA10
      lerp('hands', gun ? smooth01(0.7, 0.8, u) * smooth01(1, 0.92, u) : 0, 10); // BA2: hands out a beat
      if (st.hands > 0.02) { for (const a of pose.arms) mixArm(a, 1.35, 0.45, 0.12, st.hands * 0.8); pose.twist += Math.sin(time * 6) * 0.05 * st.hands; }
    } else st.hands = 0;
    const fk = sim.players.find((q) => q.team === p.team && q.task?.fake);
    const faked = fk && sim.state === 'live' && !sim.passThrown && b.carrier === p.id && sim.t > fk.task.fake.until && sim.t < fk.task.fake.until + 0.6;
    lerp('hip', faked ? 1 : 0, 8); // BA3
    if (st.hip > 0.02) mixArm(pose.arms[0], -0.1, 1.5, 0.55, st.hip * 0.9);
    if (p.anim === 'slide' && p.slideSpot) mixArm(pose.arms[0], 2.7, 0.2, 0.15, Math.min(1, p.animT / 0.2)); // BA8
  } else st.hands = st.hip = 0;
  if (p.pos !== 'WR' && p.pos !== 'TE' && p.pos !== 'HB') return;
  const aloft = b?.state === 'air' && !b.resolved && b.intended === p.id ? b : null;
  // BB3: a ball coming in low to him: knees bent, hands under it
  lerp('low', aloft && aloft.y < 0.8 && Math.hypot(aloft.x - p.x, aloft.z - p.z) < 3 ? 1 : 0, 10);
  if (st.low > 0.02) { pose.crouch -= 0.15 * st.low; pose.lean += 0.15 * st.low; for (const a of pose.arms) mixArm(a, 0.5, 0.35, 0.2, st.low * 0.7); }
  if (b?.state !== 'held' || b.carrier !== p.id || !sim.passThrown || sim.state !== 'live') { st.cat = undefined; return; }
  if (st.cat === undefined) st.cat = time;
  const t = time - st.cat;
  pose.head -= 0.18 * (1 - smooth01(0.1, 0.55, t)); // BB6: eyes up and upfield before he runs
  const foe = nearestFoe(p, sim, 2.5);
  if (p.pos === 'TE' && foe && t < 0.6) { pose.twist += -Math.sign(relTo(p, foe.q.x, foe.q.z) || 1) * 0.3; pose.lean += 0.12; } // BB7
  if (sim.firstDownX != null && (p.x - sim.firstDownX) * dir > 0 && (sim.firstDownX - sim.losX) * dir > 0 && t > 0.5 && t < 1.4 && !foe) mixArm(pose.arms[p.ballArm === -1 ? 1 : 0], 1.55, 0.1, 0.1, 0.9); // BB8
}
export const CUTBACKS = { n: 0 }; // dev: how many cut-back plants fired
const QB_CARRY = new Set(['run', 'backpedal', 'shuffle', 'idle', 'passset']);
const sideOf = (p, x, z) => { // which arm is nearer a point: 0 = left, 1 = right (facing +x, +z is his right)
  const dx = x - p.x, dz = z - p.z;
  return Math.cos(p.facing) * dz - Math.sin(p.facing) * dx > 0 ? 1 : 0;
};
/** Returns true when it set the arms for a quarterback holding the ball (or a back taking a handoff). */
function qbCarriage(pose, p, sim, time) {
  if (!sim || sim.state !== 'live') return false;
  const b = sim.ball, tk = p.task;
  if (b.state === 'snap' && b.carrier === p.id && !b.pitch && p.slot === 'QB') { // OF8: eyes on the shotgun snap, hands out to take it
    for (const a of pose.arms) { a.pitch = 1.25; a.elbow = 0.7; a.out = -0.15; a.twist = 0; }
    pose.head += 0.3; pose.headYaw = 0;
    return true;
  }
  // The back at the mesh: inside arm up across the chest, outside arm under it.
  const faking = tk?.type === 'pa_fake' && sim.players[b.carrier]?.task?.fake; // K1: the back takes the fake like a handoff
  if ((tk?.type === 'run_path' && !sim.handedOff || faking) && b.state === 'held') {
    const qb = sim.players[b.carrier];
    if (qb && qb.slot === 'QB' && Math.hypot(qb.x - p.x, qb.z - p.z) < 2.6) {
      const inside = sideOf(p, qb.x, qb.z);
      const up = pose.arms[inside], low = pose.arms[1 - inside];
      // K5: the pocket opens as he nears the QB: the inside forearm across his chest (high), the outside arm low and wide beneath it,
      // eyes on the ball, shoulders dipped toward the handoff.
      const k = smooth01(2.6, 1.0, Math.hypot(qb.x - p.x, qb.z - p.z));
      up.pitch = 1.2 + 0.4 * k; up.elbow = 1.95 - 0.35 * k; up.out = -0.3 - 0.2 * k; up.twist = 0;
      low.pitch = 0.45 - 0.15 * k; low.elbow = 1.7 - 0.35 * k; low.out = -0.35 + 0.5 * k; low.twist = 0;
      pose.carryArm = 2;
      pose.lean += 0.1 * k; pose.head += 0.2 * k; pose.twist += (inside ? 1 : -1) * 0.12 * k;
      return true;
    }
    return false;
  }
  if (b.carrier !== p.id || b.state !== 'held' || sim.passThrown || !QB_CARRY.has(p.anim)) return false;
  if (isScrambling(p, sim)) return false; // one hand on the ball, the other pointing (K3: computePose carry block + offensePost)
  if (tk?.type !== 'qb_pass' && tk?.type !== 'qb_handoff') return false;
  for (const a of pose.arms) { a.pitch = 0.62; a.elbow = 1.95; a.out = -0.3; a.twist = 0; }
  pose.carryArm = 2;
  if (tk.type === 'qb_pass') {
    const sp = Math.hypot(p.vx, p.vz);
    const along = sp > 0.3 ? (p.vx * Math.cos(p.facing) + p.vz * Math.sin(p.facing)) / sp : 0;
    // Dropping back: side-on, throwing shoulder away from the line (more on a straight drop than on a rollout).
    if (tk.phase === 'drop' && along < -0.2) pose.twist += -0.55 * Math.min(1, sp / 3);
    else if (tk.phase === 'set') pose.rootY += Math.abs(Math.sin(time * 6.5 + p.id)) * 0.012; // light feet in the pocket
    // AD2: stepping up in the pocket (set, moving) the ball rides high at the chest in both hands.
    if (tk.phase === 'set') {
      const st = cueState(p, time), up = Math.min(1, Math.max(0, (Math.hypot(p.vx, p.vz) - 0.6) / 1.2));
      st.up = (st.up || 0) + (up - (st.up || 0)) * Math.min(1, (st.dt || 0) * 10);
      for (const a of pose.arms) { a.pitch += 0.3 * st.up; a.elbow -= 0.3 * st.up; }
      // AD1: the eyes snap from receiver to receiver in the play's read order, ~0.45 s on each, before the throw.
      const rd = (sim.offPlay?.read || []).map((sl) => sim.bySlot?.(p.team, sl)).filter((r) => r && r !== p);
      let want = 0;
      if (rd.length > 1 && tk.setT != null && sim.t >= tk.setT) {
        const r = rd[Math.floor((sim.t - tk.setT) / 0.45) % rd.length];
        const fwd = Math.cos(p.facing) * (r.x - p.x) + Math.sin(p.facing) * (r.z - p.z), lat = Math.cos(p.facing) * (r.z - p.z) - Math.sin(p.facing) * (r.x - p.x);
        want = Math.max(-0.9, Math.min(0.9, Math.atan2(lat, Math.max(0.5, fwd)) * 0.8));
      }
      st.hy = (st.hy || 0) + (want - (st.hy || 0)) * Math.min(1, (st.dt || 0) * 22); // a quick snap, not a slide
      pose.headYaw = (pose.headYaw || 0) + st.hy;
    }
    // Drop steps (D1): crossover-style, hips and shoulders swing with each step, the hips sunk a little on the plant.
    if (tk.phase === 'drop' && along < -0.2) {
      const kk = Math.min(1, sp / 3);
      pose.twist += Math.sin(p.cycle) * 0.1 * kk; pose.crouch -= 0.03 * kk; pose.rootY += Math.abs(Math.cos(p.cycle)) * 0.012 * kk;
    }
    // The hitch (D1): as the drop ends he gathers, a short knee bend with the ball up at the chest, then he's set.
    if (tk.phase === 'set' && tk.setT != null && sim.t - tk.setT < 0.4 && sim.t - tk.setT >= 0 && tk.drop !== 0) {
      const h = bump(sim.t - tk.setT, 0, 0.4);
      pose.crouch -= 0.08 * h; pose.lean += 0.05 * h;
      pose.legs[0].knee += 0.3 * h; pose.legs[1].knee += 0.3 * h;
      for (const a of pose.arms) { a.pitch += 0.15 * h; a.elbow -= 0.15 * h; } // ball up to the chest
    }
    if (tk.fake && sim.t < tk.fake.until + 0.35) {
      // K1 play-action fake: BOTH hands put the ball out into the back's belly (shoulders turned to him, eyes still downfield),
      // ride it a beat as the back's arms close over it, then pull it out and hide it on the far hip while the back runs on.
      const u = Math.max(0, sim.t) / (tk.fake.until + 0.35);
      const s = sideOf(p, tk.fake.x, tk.fake.z), fs = s ? 1 : -1;
      const reach = smooth01(0, 0.28, u), pull = smooth01(0.56, 0.78, u), home = smooth01(0.84, 1, u);
      const ext = reach * (1 - pull), hip = pull * (1 - home), L = (a, b, k) => a + (b - a) * k;
      const near = pose.arms[s], far = pose.arms[1 - s];
      near.pitch = L(L(0.62, 1.42, ext), 0.28, hip); near.elbow = L(L(1.95, 0.3, ext), 0.9, hip); near.out = L(L(-0.3, 0.12, ext), 0.22, hip); // out to the belly, then trailing back like an empty hand
      far.pitch = L(L(0.62, 1.3, ext), 0.05, hip); far.elbow = L(L(1.95, 0.45, ext), 1.5, hip); far.out = L(L(-0.3, -0.12, ext), 0.0, hip); // the ball arm: in, then tucked to the hip
      pose.ballHand = u > 0.12 && u < 0.97 ? (u < 0.62 ? s : 1 - s) : undefined; if (pose.ballHand === undefined) delete pose.ballHand;
      pose.lean += 0.12 * ext; pose.crouch -= 0.04 * ext;
    }
  } else {
    // Handoff: extend the ball into the back's belly as he arrives (K5: the arm reaches out straight, the other hand comes off the
    // ball, shoulders turn to the back, a short step toward him).
    const rb = sim.players.find((q) => q.team === p.team && q.task?.type === 'run_path');
    if (rb) {
      const d = Math.hypot(rb.x - p.x, rb.z - p.z), k = Math.max(0, Math.min(1, (2.6 - d) / 1.4));
      const s = sideOf(p, rb.x, rb.z), a = pose.arms[s], o = pose.arms[1 - s], fs = s ? 1 : -1;
      a.pitch = 0.62 + 0.85 * k; a.elbow = 1.95 - 1.75 * k; a.out = -0.3 + 0.4 * k;
      o.pitch = 0.62 + 0.15 * k; o.elbow = 1.95 - 0.5 * k; o.out = -0.3 + 0.1 * k; // the off hand lets go and trails
      pose.twist += -fs * 0.35 * k; pose.lean += 0.06 * k; pose.head += 0.1 * k;
      if (k > 0.35) pose.ballHand = s;
    } else if (sim.offPlay?.run?.style === 'pitch') {
      // Toss: the ball held low at the hip on the back's side, both hands, before it goes.
      const to = sim.players.find((q) => q.team === p.team && q.slot === sim.offPlay.run.carrier);
      if (to) {
        const s = sideOf(p, to.x, to.z), fs = s ? 1 : -1;
        for (const a of pose.arms) { a.pitch = 0.95; a.elbow = 1.0; a.out = 0.05; }
        pose.twist += -fs * 0.3; pose.lean += 0.08;
      }
    }
  }
  return true;
}

// Includes going down and getting up: a tackled runner keeps the ball cradled (drawn in his hand), so it never looks loose.
const CARRY_ANIMS = new Set(['smother', 'drive', 'trip', 'stagger', 'run', 'idle', 'juke', 'spin', 'truck', 'stiffarm', 'stumble', 'hurdle', 'goalleap', 'backpedal', 'falling', 'down', 'getup', 'dive', 'slide']);

/** Per-player gear, stable by number: visors on ~35% (more for skill players), towels on QBs and some skill players. */
function gearOf(p) {
  const k = ((p.number || 0) * 37 + (p.skin || 0) * 11) % 100;
  const skill = ['QB', 'HB', 'WR', 'CB', 'FS', 'SS'].includes(p.pos);
  const look = p.look || {};
  // The roster editor's appearance choices win over the automatic gear.
  const visor = look.visor && look.visor !== 'auto' ? look.visor !== 'none' : k < (skill ? 45 : 22);
  const towel = look.towel && look.towel !== 'auto' ? look.towel === 'yes' : p.pos === 'QB' || (skill && k % 3 === 0);
  return { visor, towel };
}
export const VISOR_COLORS = { dark: '#0d1016', gold: '#3a2a10', clear: '#56636e' }; // the clear one a cool grey: brighter read as a milky band over the eyes

// ---------- matrix helpers ----------
/** A BufferGeometry from one helmet.json part (position / normal / optional color / uv, indexed; yards, helmet space). */
function helmetPart(d, { color = false, uv = false } = {}) {
  const b64 = (str, T) => { const bin = atob(str), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b64(d.position, Float32Array), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(b64(d.normal, Float32Array), 3));
  if (color) g.setAttribute('color', new THREE.BufferAttribute(b64(d.color, Float32Array), 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(b64(d.uv, Float32Array), 2));
  g.setIndex(new THREE.BufferAttribute(b64(d.index, Uint16Array), 1));
  return g;
}

const HELM_K = 1.0; // helmet assembly scale (see the gear block in posePlayer)
const hgS = new THREE.Matrix4();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
// floorLift: how thick the body is around each joint (yards), so the surface, not the joint, stays on the turf. Feet use the sole.
const FLOOR_R = { [BONE.hips]: 0.1, [BONE.chest]: 0.11, [BONE.head]: 0.12, [BONE.shL]: 0.08, [BONE.shR]: 0.08, [BONE.elL]: 0.045, [BONE.elR]: 0.045, [BONE.kneeL]: 0.05, [BONE.kneeR]: 0.05 };
const STACK_ANIMS = new Set(['tackle', 'tackle_dive', 'falling', 'down', 'smother', 'trip']);
const STACK_R = [0.12, 0.13, 0.12]; // hips, chest, head: how thick a body is there, for stacking (stackLift)
const RIGID_PARTS = ['shoe', 'shoeL', 'helmet', 'face', 'stripe', 'mask', 'chin', 'decal', 'visor', 'towel', 'sheet', 'capC', 'capB', 'headset', 'neck'];
// Limbs under the turf (floorLift's helpers): forward kinematics of one arm / leg on scratch matrices (drawPlayer's own chain), the
// lowest surface point it reaches, and a small search over its joint angles that brings it back up to the turf, so a knee or a
// forearm that goes through the ground bends out of it instead of lifting the whole body off the turf.
const _fa = new THREE.Matrix4(), _fb = new THREE.Matrix4(), _fc = new THREE.Matrix4(), _ft = new THREE.Matrix4();
const FLOOR_ARM = [['pitch', -0.5, 3.4], ['elbow', 0, 2.6], ['out', -0.3, 1.6]];
const FLOOR_LEG = [['hip', -0.8, 2.4], ['knee', 0, 2.6]];
function shoulderY(pel, x, y, z) { const e = pel.elements; return e[1] * x + e[5] * y + e[9] * z + e[13]; }
function armLow(pel, side, a, B, w) {
  _fa.copy(pel).multiply(_ft.makeTranslation(side * B.shX * w, B.shY, B.shZ)).multiply(_ft.makeRotationX(-a.pitch)).multiply(_ft.makeRotationZ(side * a.out)).multiply(_ft.makeRotationY(side * (a.twist || 0)));
  _fb.copy(_fa).multiply(_ft.makeTranslation(0, -B.upper, 0)).multiply(_ft.makeRotationX(-a.elbow));
  const e = _fb.elements;
  return Math.min(e[13] - FLOOR_R[BONE.elL], e[5] * (-B.fore - 0.05) + e[13] - 0.03);
}
function legLow(root, side, l, B, w, crouch, sole) {
  const kz = B.kneeZ ?? 0;
  _fa.copy(root).multiply(_ft.makeTranslation(side * B.hipX * w, B.hipH + crouch, 0)).multiply(_ft.makeRotationX(-l.hip)).multiply(_ft.makeRotationZ(side * (l.out || 0)));
  _fb.copy(_fa).multiply(_ft.makeTranslation(0, -B.thigh, kz)).multiply(_ft.makeRotationX(l.knee));
  let low = _fb.elements[13] - FLOOR_R[BONE.kneeL];
  if (sole) {
    const ankle = Math.max(-0.9, Math.min(0.5, -l.knee + l.hip * (l.flat ?? 0.6)));
    _fc.copy(_fb).multiply(_ft.makeTranslation(0, -B.shin - 0.01, (B.footZ ?? 0.06) - kz)).multiply(_ft.makeRotationX(ankle));
    const e = _fc.elements, ankH = B.hipH - B.thigh - B.shin - 0.01;
    for (const z of [sole.heel, sole.toe]) low = Math.min(low, -e[5] * ankH + e[9] * z + e[13]);
  }
  return low;
}
function fixLimb(q, keys, lowOf, lift) {
  let low = lowOf(q) + lift;
  if (low > -0.005) return;
  for (let it = 0; it < 14 && low < -0.005; it++) {
    let best = null;
    for (const [k, lo, hi] of keys) for (const d of [0.14, -0.14]) {
      const v0 = q[k], v = Math.max(lo, Math.min(hi, v0 + d));
      if (v === v0) continue;
      q[k] = v; const t = lowOf(q) + lift; q[k] = v0;
      if (t > low + 1e-4 && (!best || t > best.t)) best = { k, v, t };
    }
    if (!best) break;
    q[best.k] = best.v; low = best.t;
  }
}
// Preallocated pool so per-frame posing allocates nothing (no GC hitches).
const POOL = Array.from({ length: 200 }, () => new THREE.Matrix4());
let poolI = 0;
const M = () => POOL[poolI++];
const cl = (m) => M().copy(m);
function rotX(a) { return M().makeRotationX(a); }
function rotY(a) { return M().makeRotationY(a); }
function rotZ(a) { return M().makeRotationZ(a); }
function trans(x, y, z) { return M().makeTranslation(x, y, z); }
function scaleM(x, y, z) { return M().makeScale(x, y, z); }

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function isDark(hex) {
  const c = new THREE.Color(hex);
  return c.r * 0.299 + c.g * 0.587 + c.b * 0.114 < 0.45;
}

// ---------- gear geometry ----------
/**
 * Helmet shell in the old unit-sphere space (radius 0.5, scaled 0.33 per player so the decal still sits on it): a
 * rounded crown, jaw flaps that come down and forward at the sides, a lower back, and an open face below the brow.
 */
function helmetGeometry() {
  // A modern shell (helmet unit space: radius ~0.5, scaled 0.33 per player so the decals still sit on it): longer front to
  // back, a raised center ridge, a front bumper over the brow, jaw guards that wrap forward along the cheeks, a lower
  // back, and darker vent recesses (vertex color; the instance color is the shell color).
  const NU = 44, NV = 24, VMAX = Math.PI * 0.9;
  const pos = [], col = [], idx = [];
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let j = 0; j <= NV; j++) {
    const v = (j / NV) * VMAX;
    for (let k = 0; k <= NU; k++) {
      const u = (k / NU) * Math.PI * 2;
      const f = Math.cos(u), sd = Math.sin(u);
      let r = 0.5 * (1 + Math.max(0, v - Math.PI * 0.62) * 0.1);
      const x0 = Math.sin(v) * sd, y0 = Math.cos(v), z0 = Math.sin(v) * f;
      // Center ridge running front to back over the crown.
      r += 0.022 * (1 - sm(0.03, 0.09, Math.abs(x0))) * (1 - sm(0.55, 0.7, v / Math.PI)) * (f > -0.85 ? 1 : 0.5);
      // Front bumper above the face opening.
      r += 0.03 * sm(0.45, 0.75, f) * sm(0.24, 0.32, v / Math.PI) * (1 - sm(0.38, 0.43, v / Math.PI));
      let x = x0 * r * 0.95, y = y0 * r * 0.95, z = z0 * r * 1.1;
      // Jaw guards: the lower sides sweep forward and in toward the chin.
      if (v > Math.PI * 0.5 && Math.abs(sd) > 0.3 && f > -0.15) {
        const k2 = (v - Math.PI * 0.5) * Math.abs(sd);
        z += k2 * 0.42; x *= 1 - k2 * 0.12;
      }
      pos.push(x, y, z);
      // Vents: two slots each side of the ridge toward the front, and a pair at the back.
      const vent = (Math.abs(x0) > 0.1 && Math.abs(x0) < 0.2 && v > Math.PI * 0.14 && v < Math.PI * 0.3 && f > 0.3)
        || (Math.abs(x0) > 0.12 && Math.abs(x0) < 0.26 && v > Math.PI * 0.3 && v < Math.PI * 0.42 && f < -0.5);
      // Ear opening: a dark oval on each side behind the jaw guard, so the shell reads as a helmet with a head inside.
      const em = Math.max(0, 1 - Math.hypot((f - 0.02) / 0.34, (v / Math.PI - 0.5) / 0.1)) * (Math.abs(sd) > 0.8 ? 1 : 0);
      const c = vent ? 0.18 : 1 - 0.85 * Math.min(1, em * 2.2);
      col.push(c, c, c);
    }
  }
  const keep = (u, v) => {
    const f = Math.cos(u), sd = Math.abs(Math.sin(u));
    if (f > 0.5) return v < Math.PI * 0.43; // the face opening below the brow
    if (f < -0.55) return v < Math.PI * 0.74; // the back sits above the neck
    return v < Math.PI * (0.9 - Math.max(0, 0.35 - f) * 0.15 * (1 - sd * 0.3));
  };
  for (let j = 0; j < NV; j++) for (let k = 0; k < NU; k++) {
    const u = ((k + 0.5) / NU) * Math.PI * 2, v = ((j + 0.5) / NV) * VMAX;
    if (!keep(u, v)) continue;
    const a = j * (NU + 1) + k, b = a + 1, c = a + NU + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Facemask in head space (yards): thick bars across the face, a nose bar pair, side struts down the jaw guards. */
function facemaskGeometry() {
  const geos = [];
  const bar = (pts, r = 0.0062) => geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), 20, r, 7, false));
  const arc = (y, rad, a0, a1, fwd = 0) => {
    const pts = [];
    for (let k = 0; k <= 10; k++) { const a = a0 + (a1 - a0) * (k / 10); pts.push([Math.sin(a) * rad, y, Math.cos(a) * rad * 1.05 + fwd]); }
    return pts;
  };
  bar(arc(-0.01, 0.168, -1.3, 1.3));
  bar(arc(-0.064, 0.184, -1.1, 1.1));
  bar(arc(-0.122, 0.174, -0.9, 0.9, -0.004));
  for (const s of [-1, 1]) {
    bar([[s * 0.036, -0.01, 0.176], [s * 0.04, -0.064, 0.193], [s * 0.034, -0.122, 0.182]], 0.0075); // nose bars
    bar([[s * 0.158, -0.01, 0.065], [s * 0.168, -0.064, 0.085], [s * 0.14, -0.122, 0.115]]); // struts along the jaw guards
  }
  const g = mergeGeometries(geos);
  geos.forEach((x) => x.dispose());
  return g;
}

/** Chin cup and straps (head space), white. */
function chinGeometry() {
  const cup = new THREE.SphereGeometry(0.038, 12, 8).scale(1.25, 0.8, 0.75).translate(0, -0.172, 0.125);
  const strap = (s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.04, -0.17, 0.12), new THREE.Vector3(s * 0.11, -0.15, 0.08), new THREE.Vector3(s * 0.155, -0.11, 0.035)]), 10, 0.007, 5, false);
  const g = mergeGeometries([cup.toNonIndexed(), strap(-1).toNonIndexed(), strap(1).toNonIndexed()]);
  g.computeVertexNormals();
  return g;
}

/** A low-cut cleat: flat sole, rounded toe, higher heel counter (foot-bone space, toe toward +z). */
function cleatGeometry(mirror) {
  const b64 = (str, T) => { const bin = atob(str), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
  const pos = b64(cleatData.position, Float32Array), nor = b64(cleatData.normal, Float32Array), idx = b64(cleatData.index, Uint16Array);
  const g = new THREE.BufferGeometry();
  const sx = mirror ? -1 : 1;
  for (let i = 0; i < pos.length; i += 3) { pos[i] *= sx; nor[i] *= sx; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (mirror) for (let t = 0; t < idx.length; t += 3) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; } // keep the faces outward
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** The helmet's center stripe: a ribbon over the crown from the back rim to the brow (helmet unit space). */
function helmetStripeGeometry() {
  const pos = [], idx = [], N = 24, R = 0.508, hw = 0.05;
  for (let k = 0; k <= N; k++) {
    const t = -Math.PI * 0.62 + (k / N) * Math.PI * 1.04; // back rim → brow
    for (const sx of [-1, 1]) {
      const x = sx * hw, c = Math.sqrt(Math.max(0, R * R - x * x));
      pos.push(x * 0.95, Math.cos(t) * c * 0.95, Math.sin(t) * c * 1.08);
    }
    if (k < N) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// BC / BD (render only, plan next100e): defense II and kicking game II, small layers over the live pose.
const bodyLoc = (p, q) => { const dx = q.x - p.x, dz = q.z - p.z, f = p.facing || 0; return [dx * Math.sin(f) - dz * Math.cos(f), dx * Math.cos(f) + dz * Math.sin(f), Math.hypot(dx, dz)]; };
// BH6-BH10 / CI1 / CI8 (render only): small idle life over the live pose, between plays and at the line.
const PCS = new Map(); // player id -> { f: facing last frame, t: clock then, turn: how much he is turning, hurt: limp seed }
function polishCues(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || !ONFIELD || p.coach || sim.isKick) return;
  const a = p.anim, id = p.id ?? 0, live = sim.state === 'live', pre = sim.state === 'presnap';
  const st = PCS.get(id) || { f: p.facing, t: time, turn: 0 }; PCS.set(id, st);
  const dt = time - st.t; st.t = time;
  if (dt > 0 && dt < 0.2) st.turn += (Math.abs(wrapAng(p.facing - st.f)) / dt - st.turn) * Math.min(1, dt * 8);
  st.f = p.facing;
  const still = a === 'idle' || a === 'huddle_stand' || a === 'tired' || a === 'huddle';
  const sp = Math.hypot(p.vx || 0, p.vz || 0);
  // BH6: turning on the spot: the feet step round (alternate knee lifts) instead of the body spinning on planted soles
  if (!live && sp < 0.4 && st.turn > 0.7 && (a === 'idle' || a === 'huddle_stand' || a === 'huddle')) {
    const k = Math.min(1, st.turn / 2.5), sw = Math.sin(time * 9);
    pose.legs[0].knee += Math.max(0, sw) * 0.35 * k; pose.legs[1].knee += Math.max(0, -sw) * 0.35 * k;
    pose.legs[0].hip += Math.max(0, sw) * 0.18 * k; pose.legs[1].hip += Math.max(0, -sw) * 0.18 * k;
  }
  if (live || pre) {
    // CI1: a receiver set on the line glances in at his quarterback
    if (pre && p.side === 'O' && (p.pos === 'WR' || p.pos === 'TE') && (a === 'stance2' || a === 'idle')) {
      const qb = sim.players.find((q) => q.team === p.team && q.slot === 'QB');
      if (qb) lookAt(pose, p, qb, 1, 0.9);
    }
    return;
  }
  // DI3: defenders jogging back after the play sneak a look up at the nearest video board (the replay is on).
  if (p.side === 'D' && sp > 0.8 && sp < 5.5) {
    const w = bump(((time * 0.45 + id * 0.37) % 1) / 0.35, 0, 1);
    if (w > 0) { lookAt(pose, p, { x: p.x > 0 ? 80 : -80, z: 0 }, w, 1.1); pose.head -= 0.18 * w; }
  }
  if (!still && a !== 'walk_hips') return;
  const e = p.energy ?? 1;
  const yds = Math.abs(sim.result?.yards || 0);
  if (still) {
    // BH8: breathing: harder and faster the more tired he is or the longer the last play went
    const k = Math.max(0, Math.min(1, Math.max(0.9 - e, yds / 45)));
    const br = Math.sin(time * (3.5 + 6 * k) + id);
    pose.lean += br * 0.035 * k; pose.rootY += br * 0.012 * k;
    for (const q of pose.arms) q.out += br * 0.04 * k;
    // BH7: now and then he shifts his weight onto the other foot
    if (a === 'idle' || a === 'huddle_stand') {
      const w = bump(((time + id * 2.3) % 5.5) / 1.4, 0, 1), s = id % 2 ? 1 : -1;
      pose.rootRoll += s * 0.05 * w; pose.legs[0].hip += s * 0.07 * w; pose.legs[1].hip -= s * 0.07 * w; pose.head += 0.03 * w;
    }
    // BH10: a gassed lineman's hands slip off his knees; he catches himself and puts them back
    if (a === 'tired' && id % 2 === 0) {
      const w = bump(((time * 0.33 + id * 0.41) % 1) / 0.12, 0, 1);
      for (const q of pose.arms) { q.pitch -= 0.8 * w; q.elbow += 0.5 * w; }
      pose.lean -= 0.12 * w; pose.crouch -= 0.04 * w;
    }
    // BH9: after the whistle everyone's eyes follow the ball until the huddle forms
    if (sim.ball && (a === 'idle' || a === 'tired')) lookAt(pose, p, sim.ball, 1, 0.9);
  }
  // CI8: a runner who took a hard shot (shoulder / dive tackle) limps his first steps back
  const lg = sim.tackleLog?.[sim.tackleLog.length - 1];
  if ((a === 'walk_hips' || a === 'run') && lg && lg.carrier === id && (lg.style === 'shoulder' || lg.style === 'dive') && (p.animT || 0) < 2.2 && sp < 4.5) {
    const bad = id % 2, w = 1 - (p.animT || 0) / 2.2;
    pose.legs[bad].hip *= 1 - 0.5 * w; pose.legs[bad].knee *= 1 - 0.4 * w;
    pose.rootRoll += (bad ? -1 : 1) * 0.06 * w * Math.sin(time * 6); pose.lean += 0.06 * w; pose.head += 0.12 * w;
  }
}

function defCues3(pose, p, sim, time) {
  if (!sim?.players || p.state !== 'active' || p !== sim.players[p.id] || sim.isKick || !ONFIELD || BRACE_NO.has(p.anim)) return;
  const pre = sim.state === 'presnap', live = sim.state === 'live', dfn = p.team !== sim.offIdx, t = sim.t || 0, b = sim.ball;
  if (dfn && pre && LB_SLOTS.has(p.slot) && p.anim !== 'walk_hips') { // BC1: a backer points to the strong side (the tight end's), a beat at a time
    const te = sim.players.find((q) => q.team === sim.offIdx && q.state === 'active' && (q.slot === 'Y' || q.slot === 'TE'));
    if (te) { const [lx, lz] = bodyLoc(p, te), w = pulse((time * 0.35 + p.id * 0.31) % 1, 0.05, 0.4); pointArm(pose, lx >= 0 ? 1 : 0, lx, 0.1, Math.max(0.5, lz), 0.1, w); pose.headYaw = (pose.headYaw || 0) + Math.sign(lx || 1) * 0.3 * w; }
  }
  if (dfn && pre && (p.slot === 'LE' || p.slot === 'RE') && p.anim === 'stance3') { // BC4: now and then he twitches at the count, then resets
    const w = pulse(((time + p.id * 1.9) % 8) / 8, 0, 0.04); pose.lean += 0.14 * w; pose.crouch += 0.03 * w; pose.legs[0].hip += 0.1 * w;
  }
  if ((pre || sim.state === 'dead') && p.side === 'D' && LINE_SLOTS.has(p.slot) && (p.energy ?? 1) < 0.5 && (p.anim === 'idle' || p.anim === 'tired' || p.anim === 'stance2')) { // BC10: gassed linemen bend over, hands on knees
    const w = Math.min(1, (0.5 - (p.energy ?? 1)) * 5); pose.lean += 0.45 * w; pose.crouch -= 0.1 * w; pose.head += 0.2 * w;
    for (const a of pose.arms) { lerpTo(a, 'pitch', 0.9, w); lerpTo(a, 'elbow', 0.15, w); lerpTo(a, 'out', 0.25, w); }
  }
  if (!live || !dfn || !b) return;
  const c = b.state === 'held' ? sim.players[b.carrier] : null;
  if (c && c.team !== p.team && c.task?.type === 'qb_pass' && !sim.passThrown && p.task?.type === 'rush' && !p.engagement) { // BC7: a rusher on the QB chops at the ball
    const [lx, , d] = bodyLoc(p, c);
    if (d < 1.9) { const s = lx >= 0 ? 1 : 0, u = pulse((time * 3 + p.id * 0.2) % 1, 0, 1); pointArm(pose, s, lx, 0.2 - 0.5 * u, 0.7, 0.2, 0.9); }
  }
  if (c && c.team === p.team && !sim.isKick && c.team !== sim.offIdx && p.id === c.id && Math.hypot(c.vx || 0, c.vz || 0) > 1.5) { // BC8: the picker scans for a lane
    pose.headYaw = (pose.headYaw || 0) + Math.sin(time * 3.2) * 0.5;
  }
}
function kickCues3(pose, p, sim, time) {
  const k = sim?.kick;
  if (!sim?.isKick || !k || p.state !== 'active' || p !== sim.players[p.id] || !ONFIELD) return;
  if (k.type === 'fg' && sim.state === 'presnap' && p.team === sim.offIdx && LINE_SLOTS.has(p.slot) && p.anim === 'stance3') { pose.crouch -= 0.05; pose.lean += 0.08; } // BD3: the wall sits low
  // TD9: after the snap the wall stays down (low, chest over the knees) until the kick is away, not up in a pass set
  if (k.type === 'fg' && sim.state === 'live' && p.team === sim.offIdx && p.task?.type === 'pass_block' && (!k.launched || sim.t - (k.launchT ?? 0) < 0.15)) {
    pose.crouch = Math.min(pose.crouch, -0.2); pose.lean = Math.max(pose.lean, 0.55); pose.head = Math.min(pose.head, -0.2); // eyes up on the rush
  }
  if (k.type === 'fg' && k.fgGood && p.slot === 'H' && p.team === sim.offIdx && k.launched) { // BD7: the holder's hand goes up for the make
    const w = smooth01(0, 0.2, Math.max(0, (sim.t || 0) - (k.launchT ?? 0) - 0.6)); lerpTo(pose.arms[1], 'pitch', 2.7, w); lerpTo(pose.arms[1], 'elbow', 0.2, w);
  }
  if (k.type === 'punt' && sim.state === 'presnap' && p.slot === 'PP' && p.team === sim.offIdx) { // FH9: the personal protector points out the rushers, one after another
    const rush = sim.players.filter((q) => q.team !== p.team && Math.abs(q.z - p.z) < 9 && Math.abs(q.x - p.x) < 12);
    const q = rush[Math.floor((time + p.id) / 0.9) % (rush.length || 1)];
    if (q) {
      const rel = Math.atan2(q.z - p.z, q.x - p.x) - p.facing, lx = -Math.sin(rel), lz = Math.cos(rel), w = Math.sin(Math.min(1, ((time + p.id) % 0.9) / 0.9) * Math.PI);
      pointArm(pose, lx >= 0 ? 1 : 0, lx * 3, 0.1, Math.max(0.4, lz * 3), 0.1, w); pose.headYaw = (pose.headYaw || 0) + Math.max(-0.7, Math.min(0.7, -rel)) * w;
    }
  }
  if (p.id === k.kickerId && k.launched && sim.ball.state === 'air' && p.anim !== 'kick') { // KF6: the kicker's eyes stay on the ball in flight
    const b = sim.ball, d = Math.hypot(b.x - p.x, b.z - p.z) + 0.5;
    pose.head -= Math.min(0.9, Math.atan2(b.y - 1.7, d)) * 0.8; pose.headYaw = (pose.headYaw || 0) + Math.max(-0.8, Math.min(0.8, wrapA(Math.atan2(b.z - p.z, b.x - p.x) - p.facing))) * 0.6;
  }
  if (p.slot === 'LS' && k.launched && p.team === sim.offIdx && (k.type === 'punt' || k.type === 'fg')) { // BD10: after the snap he looks up and sets to block
    const w = smooth01(0, 0.25, (sim.t || 0) - (k.launchT ?? 0)); pose.head -= 0.3 * w; pose.lean -= 0.1 * w; for (const a of pose.arms) { lerpTo(a, 'pitch', 0.9, w); lerpTo(a, 'elbow', 0.7, w); lerpTo(a, 'out', 0.35, w); }
  }
}
