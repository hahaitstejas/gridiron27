// Our own running motions, hand-keyed (the owner, Dec 22: nothing taken from anywhere else). Writes src/assets/clips.json:
//   node tools/anim/loco.mjs
// One cycle = two steps; phase 0 = the left foot lands. Each curve below is 8 keys an eighth of a cycle apart, joined by a
// smooth periodic spline. Legs and arms are keyed for the LEFT side; the right is the same curve half a cycle later.
// Angles in radians (render/players.js): lean + = chest forward, arm pitch + = hand forward, elbow / knee + = bent,
// hip + = thigh forward, twist + = left shoulder forward. The game plants the feet itself; these legs carry the look of the stride.
import fs from 'node:fs';
import assert from 'node:assert';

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
  jog: { hip: [0.45, 0.24, -0.1, -0.45, -0.3, 0.15, 0.62, 0.62], knee: [0.32, 0.65, 0.48, 0.25, 0.95, 1.5, 1.25, 0.55] },
  run: { hip: [0.52, 0.22, -0.2, -0.6, -0.36, 0.28, 0.88, 0.78], knee: [0.38, 0.72, 0.52, 0.25, 1.25, 2.0, 1.65, 0.72] },
  sprint: { hip: [0.58, 0.22, -0.3, -0.72, -0.32, 0.48, 1.18, 0.98], knee: [0.42, 0.78, 0.55, 0.32, 1.6, 2.35, 1.92, 0.82] },
};

// Each gait: legs, how far the arms swing (from, to), the elbow (at the back, in front), trunk twist, lean, and the bob over one
// step (land, sink, push, float).
const GAITS = [
  { name: 'walk', speed: 1.65, legs: 'walk', swing: [-0.35, 0.3], elbow: [0.25, 0.65], twist: 0.11, lean: 0.03, bob: [-0.03, -0.008, 0.022, -0.008] },
  { name: 'walk_brisk', speed: 1.98, legs: 'walk', swing: [-0.45, 0.4], elbow: [0.45, 0.95], twist: 0.13, lean: 0.06, bob: [-0.034, -0.01, 0.026, -0.01] },
  { name: 'jog', speed: 3.07, legs: 'jog', swing: [-0.65, 0.35], elbow: [1.35, 1.75], twist: 0.15, lean: 0.14, bob: [-0.01, -0.045, 0.004, 0.038] },
  { name: 'run', speed: 4.14, legs: 'run', swing: [-0.8, 0.42], elbow: [1.45, 1.75], twist: 0.18, lean: 0.22, bob: [-0.012, -0.055, 0.002, 0.048] },
  { name: 'run_fast', speed: 4.88, legs: 'run', swing: [-0.95, 0.48], elbow: [1.4, 1.75], twist: 0.2, lean: 0.26, bob: [-0.012, -0.055, 0.004, 0.052] },
  { name: 'run_straight', speed: 5.72, legs: 'sprint', swing: [-1.1, 0.52], elbow: [1.25, 1.75], twist: 0.22, lean: 0.3, bob: [-0.01, -0.05, 0.004, 0.05] },
  { name: 'run_open', speed: 5.77, legs: 'sprint', swing: [-1.18, 0.55], elbow: [1.2, 1.75], twist: 0.24, lean: 0.27, bob: [-0.01, -0.048, 0.006, 0.052] },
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

const clips = [
  ...GAITS.map((g) => ({ name: g.name, kind: 'cycle', speed: g.speed, samples: forward(g) })),
  { name: 'backpedal', kind: 'cycle', dir: 'back', speed: 1.07, samples: low({ bob: [-0.012, -0.03, 0.006, 0.022], lean: 0.6, twist: 0.08, pump: 0.3, elbow: 0.22, out: 0 }) },
  { name: 'shuffle', kind: 'cycle', dir: 'side', right: 1, speed: 1.26, samples: low({ bob: [-0.01, -0.032, 0.008, 0.028], lean: 0.3, twist: 0.04, pump: 0.08, elbow: 0.1, out: 0.14 }) },
];

// Self-check: a whole, smooth, left / right matched cycle.
for (const c of clips) {
  assert.equal(c.samples.length, N);
  for (let i = 0; i < N; i++) {
    const a = c.samples[i], b = c.samples[(i + 1) % N];
    a.forEach((v, j) => assert(Number.isFinite(v) && Math.abs(v - b[j]) < 0.75, `${c.name} ${LAYOUT[j]} jumps at ${i}`));
    if (!c.dir) assert(Math.abs(a[12] - c.samples[(i + N / 2) % N][15]) < 1e-9, `${c.name}: legs not matched`);
  }
}
for (const c of clips) c.samples = c.samples.map((r) => r.map((v) => +v.toFixed(3)));
fs.writeFileSync(new URL('../../src/assets/clips.json', import.meta.url), JSON.stringify({ layout: LAYOUT, clips }));
console.log(clips.map((c) => `${c.name} ${c.speed}`).join(', '));
