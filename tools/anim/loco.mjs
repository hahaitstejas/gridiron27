// Writes src/assets/clips.json:  node tools/anim/loco.mjs
// Running (jog and up) is real motion capture from the CMU Motion Capture Database (mocap.cs.cmu.edu, free to use; cgspeed's BVH
// conversion, fetched once into the temp folder). Walking, backpedal and shuffle are our own hand-keyed curves.
// One cycle = two steps; phase 0 = the left foot lands. Hand curves are 8 keys an eighth of a cycle apart, keyed for the LEFT
// side; the right is the same curve half a cycle later. Angles in radians (render/players.js): lean + = chest forward, arm
// pitch + = hand forward, elbow / knee + = bent, hip + = thigh forward, twist + = left shoulder forward. The game plants the feet.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { readBVH } from './bvh.mjs';

const N = 32;
const LAYOUT = ['rootY', 'lean', 'twist', 'head', 'aL.pitch', 'aL.out', 'aL.elbow', 'aL.twist', 'aR.pitch', 'aR.out', 'aR.elbow', 'aR.twist',
  'lL.hip', 'lL.knee', 'lL.out', 'lR.hip', 'lR.knee', 'lR.out'];

/** Catmull-Rom through periodic keys, at phase ph (0..1). */
function curve(keys, ph) {
  const n = keys.length, f = (((ph % 1) + 1) % 1) * n, i = Math.floor(f), t = f - i, k = (j) => keys[(i + j + n) % n];
  const a = k(-1), b = k(0), c = k(1), d = k(2);
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

//                 land   sink   under  push   heel   knee   reach  down
//                                              up     through
const LEGS = {
  walk: { hip: [0.48, 0.34, 0.08, -0.24, -0.42, -0.08, 0.34, 0.52], knee: [0.08, 0.28, 0.16, 0.08, 0.48, 1.05, 0.85, 0.22] },
};

// Each gait: legs, how far the arms swing (from, to), the elbow (at the back, in front), trunk twist, lean, and the bob over one
// step (land, sink, push, float).
const GAITS = [
  { name: 'walk', speed: 1.65, legs: 'walk', swing: [-0.35, 0.3], elbow: [0.25, 0.65], twist: 0.11, lean: 0.03, bob: [-0.03, -0.008, 0.022, -0.008] },
  { name: 'walk_brisk', speed: 1.98, legs: 'walk', swing: [-0.45, 0.4], elbow: [0.45, 0.95], twist: 0.13, lean: 0.06, bob: [-0.034, -0.01, 0.026, -0.01] },
];

// The arm's swing through the cycle, 0 = all the way back (as the left foot lands), 1 = all the way forward. The elbow lags a beat.
const SWING = [0, 0.14, 0.5, 0.86, 1, 0.86, 0.5, 0.14];
const BEND = [0.06, 0, 0.3, 0.7, 0.96, 1, 0.66, 0.3];
const TWIST = [-0.75, -1, -0.45, 0.35, 0.75, 1, 0.45, -0.35]; // the shoulder turns with the arm that comes forward

function forward(g) {
  const L = LEGS[g.legs], mix = ([a, b], u) => a + (b - a) * u;
  const arm = (ph) => {
    const u = curve(SWING, ph), in_ = Math.max(0, u - 0.5) * 2;
    return [mix(g.swing, u), 0.13 - 0.1 * in_, mix(g.elbow, curve(BEND, ph)), -0.12 * in_]; // hands cross in a little in front
  };
  const leg = (ph) => [curve(L.hip, ph), Math.max(0, curve(L.knee, ph)), 0];
  return Array.from({ length: N }, (_, i) => {
    const p = i / N, bob = curve(g.bob, (p * 2) % 1);
    return [bob, g.lean - 0.02 * bob / 0.05, g.twist * curve(TWIST, p), -g.lean * 0.7, ...arm(p), ...arm(p + 0.5), ...leg(p), ...leg(p + 0.5)];
  });
}

// Backpedal and shuffle: the game keeps its own low stance and adds only how these move around their average.
function low({ bob, lean, twist, pump, elbow, out }) {
  return Array.from({ length: N }, (_, i) => {
    const p = i / N, s = Math.cos(2 * Math.PI * p), b = curve(bob, (p * 2) % 1);
    return [b, lean * b, twist * s, -0.3 * lean * b, -pump * s, 0.3 + out * s, 1.2 - elbow * s, 0, pump * s, 0.3 - out * s, 1.2 + elbow * s, 0, 0, 0.6, 0, 0, 0.6, 0];
  });
}

// ---------- motion capture: one stride of a real run, as the same 18 numbers plus the path of the swinging foot ----------
const RUNS = [['jog', '35_17'], ['run', '09_11']];
const LEG_YD = 0.95; // our thigh + shin
const CACHE = path.join(os.tmpdir(), 'g27-mocap');

async function trial(id) {
  const file = path.join(CACHE, `${id}.bvh`);
  if (!fs.existsSync(file)) {
    const res = await fetch(`https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/${id.split('_')[0].padStart(3, '0')}/${id}.bvh`);
    assert(res.ok, `${id}: ${res.status}`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return readBVH(file);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
const unit = (a) => a.map((x) => x / (len(a) || 1));
const flat = (a) => unit([a[0], 0, a[2]]);
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b)))));

async function stride(name, id) {
  const { dt, frames } = await trial(id), q = frames.slice(1), n = q.length; // the first frame is a T pose
  const leg = len(sub(q[0].LeftLeg, q[0].LeftUpLeg)) + len(sub(q[0].LeftFoot, q[0].LeftLeg));
  const k = LEG_YD / leg; // source units -> yards on our legs
  // Which way he runs, over a quarter second either side.
  const heading = (i) => flat(sub(q[Math.min(n - 1, i + 30)].Hips, q[Math.max(0, i - 30)].Hips));
  // A left foot lands where it comes down and stops: low, and hardly moving over the ground.
  const low = Math.min(...q.map((f) => f.LeftFoot[1]));
  const vel = (i, joint) => { const a = q[Math.max(0, i - 2)][joint], b = q[Math.min(n - 1, i + 2)][joint]; return Math.hypot(b[0] - a[0], b[2] - a[2]) / ((Math.min(n - 1, i + 2) - Math.max(0, i - 2)) * dt); };
  const down = q.map((f, i) => f.LeftFoot[1] - low < leg * 0.14 && vel(i, 'LeftFoot') < vel(i, 'Hips') * 0.55);
  const lands = down.map((d, i) => (d && i > 0 && !down[i - 1] ? i : -1)).filter((i) => i >= 0)
    .filter((i, j, all) => j === 0 || (i - all[j - 1]) * dt > 0.3);
  assert(lands.length >= 2, `${name} (${id}): no whole stride, lands at ${lands}`);
  const a = lands[0], b = lands[1], T = b - a;
  let off = a; while (off < b && down[off]) off++;
  const at = (ph, joint) => { const x = a + ph * T, i = Math.floor(x), t = x - i; return q[i][joint].map((v, c) => v + (q[Math.min(n - 1, i + 1)][joint][c] - v) * t); };
  const meanY = Array.from({ length: N }, (_, i) => at(i / N, 'Hips')[1]).reduce((s, y) => s + y, 0) / N;
  const samples = Array.from({ length: N }, (_, i) => {
    const ph = i / N, J = (name_) => at(ph, name_), f = heading(Math.round(a + ph * T)), up = [0, 1, 0];
    const trunk = unit(sub(J('Neck'), J('Hips')));
    const shR = unit(sub(J('RightArm'), J('LeftArm'))), hipR = unit(sub(J('RightUpLeg'), J('LeftUpLeg')));
    const lean = Math.atan2(dot(trunk, f), trunk[1]);
    const twist = Math.asin(-dot(shR, f)) - Math.asin(-dot(hipR, f)); // + = left shoulder forward
    // The chest's own frame for the arms: c up the spine, r to his right, c x r or r x c ahead (whichever points forward).
    const c = trunk, r = unit(sub(shR, c.map((v) => v * dot(shR, c))));
    let ahead = [c[1] * r[2] - c[2] * r[1], c[2] * r[0] - c[0] * r[2], c[0] * r[1] - c[1] * r[0]];
    if (dot(ahead, f) < 0) ahead = ahead.map((v) => -v);
    const arm = (S, side) => {
      const upper = sub(J(`${S}ForeArm`), J(`${S}Arm`)), fore = sub(J(`${S}Hand`), J(`${S}ForeArm`));
      return [Math.atan2(dot(upper, ahead), -dot(upper, c)), Math.max(0.06, Math.asin(side * dot(unit(upper), r))), angle(upper, fore), 0];
    };
    const legs = (S, side) => {
      const thigh = sub(J(`${S}Leg`), J(`${S}UpLeg`)), shin = sub(J(`${S}Foot`), J(`${S}Leg`));
      return [Math.atan2(dot(thigh, f), -dot(thigh, up)), angle(thigh, shin), Math.asin(side * dot(unit(thigh), hipR)) * 0.5];
    };
    return [(J('Hips')[1] - meanY) * k, lean, twist, -lean * 0.7, ...arm('Left', -1), ...arm('Right', 1), ...legs('Left', -1), ...legs('Right', 1)];
  });
  // The swinging foot, from the toe leaving the turf to landing: how far along it is (0..1) and how high (yards).
  const f = heading(a), ankle = at(0, 'LeftFoot')[1];
  const along = (ph) => dot(sub(at(ph, 'LeftFoot'), at(0, 'LeftFoot')), f);
  const d = (off - a) / T, x0 = along(d), x1 = along(1);
  const swing = Array.from({ length: 17 }, (_, i) => {
    const ph = d + (i / 16) * (1 - d);
    return [(along(ph) - x0) / (x1 - x0), Math.max(0, (at(ph, 'LeftFoot')[1] - ankle) * k)];
  });
  swing[0][0] = 0; swing[16] = [1, 0];
  const speed = Math.hypot(...sub(at(1, 'Hips'), at(0, 'Hips')).filter((_, c) => c !== 1)) * k / (T * dt);
  return { name, kind: 'cycle', speed: +speed.toFixed(2), samples, swing: swing.map((r) => r.map((v) => +v.toFixed(3))) };
}
const runs = [];
for (const [name, id] of RUNS) runs.push(await stride(name, id));

const clips = [
  ...GAITS.map((g) => ({ name: g.name, kind: 'cycle', speed: g.speed, samples: forward(g) })),
  ...runs,
  { name: 'backpedal', kind: 'cycle', dir: 'back', speed: 1.07, samples: low({ bob: [-0.012, -0.03, 0.006, 0.022], lean: 0.6, twist: 0.08, pump: 0.3, elbow: 0.22, out: 0 }) },
  { name: 'shuffle', kind: 'cycle', dir: 'side', right: 1, speed: 1.26, samples: low({ bob: [-0.01, -0.032, 0.008, 0.028], lean: 0.3, twist: 0.04, pump: 0.08, elbow: 0.1, out: 0.14 }) },
];

// Self-check: a whole, smooth, left / right matched cycle.
for (const c of clips) {
  assert.equal(c.samples.length, N);
  for (let i = 0; i < N; i++) {
    const a = c.samples[i], b = c.samples[(i + 1) % N];
    a.forEach((v, j) => assert(Number.isFinite(v) && Math.abs(v - b[j]) < 0.75, `${c.name} ${LAYOUT[j]} jumps at ${i}`));
    if (!c.dir && !c.swing) assert(Math.abs(a[12] - c.samples[(i + N / 2) % N][15]) < 1e-9, `${c.name}: legs not matched`);
  }
}
for (const c of clips) c.samples = c.samples.map((r) => r.map((v) => +v.toFixed(3)));
fs.writeFileSync(new URL('../../src/assets/clips.json', import.meta.url), JSON.stringify({ layout: LAYOUT, clips }));
console.log(clips.map((c) => `${c.name} ${c.speed}`).join(', '));
for (const c of runs) console.log(c.name, 'swing', c.swing.map((r) => r[1]).join(' '), '| lean', Math.min(...c.samples.map((r) => r[1])), Math.max(...c.samples.map((r) => r[1])), '| armL', Math.min(...c.samples.map((r) => r[4])), Math.max(...c.samples.map((r) => r[4])), 'elbow', Math.min(...c.samples.map((r) => r[6])), Math.max(...c.samples.map((r) => r[6])), '| twist', Math.max(...c.samples.map((r) => r[2])));
