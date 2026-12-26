// Celebrations, hand-keyed by us (Dec 23 2026, the owner: "awful ... make a bunch of different ones"). Render only, nothing from outside.
// A clip = poses at times, like keys in an animation tool. Each channel holds or eases between the keys that name it:
//   y hop, pitch (whole body, + = face down), roll, yaw, flip (turn about the hips), crouch, lean, twist, head (+ = down), look (+ = his right)
//   B ball arm / F free arm: [pitch 0 down .. 3.1 overhead, elbow, out 1.5 = sideways]   P ball-side leg / Q other leg: [hip, knee, out]
// Written for a right-handed man; left-handed ones are mirrored. `e` on a key = how he gets there: 'x' speeds up into it (a hit), 'o' = eases out.
//   ball: [time, kind] = when the ball leaves his hand (presentation.js releaseBall)   two: he holds it in both hands   feet: false = off his feet
//   beat(t, pose, A) adds a rhythm   move: [forward, left] yd/s   big: false = not for big men   dur: seconds
//   team: teammates' places [forward, left, anim, start second], in his own frame (side on: left = the far side from the camera); side: he turns across the field so the camera sees it side on   wide: how far ahead of him the camera looks
import { BIND } from './body.js';
const TAU = Math.PI * 2, sin = Math.sin, abs = Math.abs, max = Math.max;
const ramp = (a, b, t) => { const u = Math.min(1, max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
const STAND = [0, { y: 0, pitch: 0, roll: 0, yaw: 0, flip: 0, crouch: 0, lean: 0.03, twist: 0, head: 0, look: 0, B: [0.5, 1.3, 0.15], F: [0.1, 0.4, 0.25], P: [0, 0.06, 0.12], Q: [0, 0.06, 0.12] }];
const LIE = { pitch: -1.44, y: 0.13, lean: 0, crouch: 0, head: 0.15 };
const all = (n, f) => Array.from({ length: n }, (_, k) => f(k));

export const CLIPS = {
  // ---- the ball ----
  cel_spike: { ball: [0.93, 'spike'], dur: 3, keys: [ // a long step in, the arm all the way back, up on the toes, then everything goes down through the ball
    [0.3, { crouch: -0.14, lean: 0.22, twist: -0.3, B: [0.2, 0.9, 0.35], F: [0.7, 0.8, 0.3], P: [0.25, 0.55], Q: [0.25, 0.55] }],
    [0.68, { y: 0.22, crouch: 0, lean: -0.38, twist: -0.6, head: -0.25, B: [3.5, 1.25, 0.35], F: [2.0, 0.25, 0.25], P: [-0.35, 0.8], Q: [0.75, 0.7] }],
    [0.78, { y: 0.26, lean: -0.42, B: [3.65, 1.35, 0.35] }],
    [0.93, { y: 0.05, lean: 0.25, twist: 0.3, B: [2.0, 0.25, 0.1], F: [0.4, 0.6, 0.4], P: [0, 0.35], Q: [0.55, 0.6], e: 'x' }],
    [1.06, { y: 0, crouch: -0.26, lean: 0.85, twist: 0.6, head: 0.1, B: [0.25, 0.1, -0.1], F: [-0.5, 0.6, 0.4], P: [0.1, 0.7], Q: [1.0, 1.15], e: 'o' }],
    [1.4, { crouch: -0.24, lean: 0.8, twist: 0.5, B: [0.1, 0.25, 0] }],
    [1.75, { crouch: -0.1, lean: -0.22, twist: 0, head: -0.4, B: [1.45, 1.75, 1.2], F: [1.45, 1.75, 1.2], P: [0.1, 0.25, 0.26], Q: [0.1, 0.25, 0.26], e: 'o' }]],
    beat: (t, p) => { const r = ramp(1.75, 1.9, t); p.lean += r * sin(t * 26) * 0.03; for (const a of p.arms) a.elbow += r * sin(t * 26) * 0.05; } },
  cel_slam: { ball: [0.9, 'slam'], two: true, dur: 2.9, keys: [ // both hands, a big hop, slammed between his feet
    [0.35, { crouch: -0.3, lean: 0.4, B: [0.5, 0.9, 0.05], F: [0.5, 0.9, 0.05], P: [0.65, 1.2], Q: [0.65, 1.2] }],
    [0.65, { y: 0.42, crouch: 0, lean: -0.4, head: -0.3, B: [3.3, 0.9, 0.05], F: [3.3, 0.9, 0.05], P: [-0.3, 1.1], Q: [-0.3, 1.1], e: 'o' }],
    [0.76, { y: 0.4, lean: -0.45, B: [3.45, 1.1, 0.05], F: [3.45, 1.1, 0.05] }],
    [0.9, { y: 0.1, lean: 0.35, B: [1.7, 0.2, 0], F: [1.7, 0.2, 0], P: [0.2, 0.3], Q: [0.2, 0.3], e: 'x' }],
    [1.0, { y: 0, crouch: -0.36, lean: 0.9, head: 0.2, B: [0.4, 0.1, 0.1], F: [0.4, 0.1, 0.1], P: [0.8, 1.45, 0.3], Q: [0.8, 1.45, 0.3], e: 'o' }],
    [1.5, { crouch: -0.34, lean: 0.8, B: [0.2, 0.3, 0.3], F: [0.2, 0.3, 0.3] }],
    [1.95, { crouch: 0, lean: -0.25, head: -0.45, B: [2.5, 0.15, 0.5], F: [2.5, 0.15, 0.5], P: [0, 0.1, 0.3], Q: [0, 0.1, 0.3], e: 'o' }]] },
  cel_shot: { ball: [1.0, 'shot'], dur: 3, team: [[5.2, 0, 'cel_hoop'], [5.6, 1.6, 'celebrate'], [4.2, 1.9, 'celebrate']], side: true, wide: 2.4, keys: [ // a jump shot into a teammate's arms
    [0.35, { crouch: -0.28, lean: 0.2, B: [0.9, 1.7, 0.1], F: [0.9, 1.6, 0.05], P: [0.55, 1.05], Q: [0.55, 1.05] }],
    [0.8, { y: 0.3, crouch: 0, lean: -0.08, head: -0.25, B: [2.35, 1.6, 0.1], F: [2.1, 1.3, 0.1], P: [0.05, 0.35], Q: [0.05, 0.35], e: 'o' }],
    [1.0, { y: 0.34, B: [2.85, 0.1, 0.05], F: [2.0, 1.1, 0.35], e: 'x' }],
    [1.3, { y: 0, crouch: -0.08, P: [0.15, 0.3], Q: [0.15, 0.3] }],
    [2.0, { crouch: 0, B: [2.85, 0.1, 0.05], F: [0.2, 0.4, 0.25], head: -0.2 }],
    [2.25, { lean: -0.15, twist: 0.3, B: [1.2, 2.3, 0.3], F: [0.1, 0.3, 0.3], head: -0.1, e: 'x' }]] },
  cel_putt: { ball: [0.45, 'set'], dur: 3.6, putt: 2.0, keys: [ // sets it down, lines it up, putts it, waits for it... and drops the fist
    [0.45, { crouch: -0.42, lean: 0.75, head: 0.1, B: [0.75, 0.1, 0.05], F: [0.2, 0.7, 0.3], P: [1.0, 1.7], Q: [1.0, 1.7] }],
    [1.0, { crouch: -0.1, lean: 0.55, head: 0.35, twist: 0, B: [0.75, 0.15, -0.12], F: [0.75, 0.15, -0.12], P: [0.3, 0.45, 0.2], Q: [0.3, 0.45, 0.2] }],
    [1.3, { look: -0.8, twist: 0.1 }], [1.55, { look: 0 }], [1.85, { twist: -0.45, B: [0.75, 0.15, 0.25], F: [0.75, 0.15, -0.4] }],
    [2.05, { twist: 0.35, B: [0.75, 0.15, -0.35], F: [0.75, 0.15, 0.2] }],
    [2.7, { twist: 0.4, look: -0.9, lean: 0.4, head: 0.1 }],
    [2.95, { twist: -0.2, look: -0.4, lean: 0.1, crouch: -0.18, B: [1.6, 1.8, 0.25], F: [0.2, 0.6, 0.3], P: [1.0, 1.1], Q: [0.2, 0.4] }],
    [3.12, { lean: 0.3, B: [0.4, 1.7, 0.1], P: [0.4, 0.6], e: 'x' }]] },
  cel_call: { hold: 'hand', dur: 3.2, keys: [ // the ball rings, he takes the call, tells them to keep it down
    [0.35, { lean: 0.15, head: 0.35, B: [0.9, 1.3, 0], F: [0.1, 0.3, 0.2] }], [0.6, { B: [1.0, 1.2, 0.05] }],
    [1.05, { lean: -0.05, head: -0.05, look: 0.25, roll: 0.05, B: [1.35, 2.35, 0.75], F: [0.9, 1.7, 0.1], P: [0.1, 0.3], Q: [-0.05, 0.05] }],
    [1.8, { F: [1.4, 1.0, 0.7], look: -0.2 }], [2.4, { F: [1.5, 0.35, 1.1], twist: 0.2, look: -0.3 }]],
    beat: (t, p) => { const r = ramp(1.05, 1.3, t); p.head += r * 0.12 * sin(t * 7); p.arms[p.F].elbow += r * 0.3 * sin(t * 9); if (t < 0.8) p.arms[p.B].out += 0.07 * sin(t * 70); } },
  cel_baby: { two: true, dur: 3.2, keys: [ // rocks the ball to sleep, a kiss, a shush
    [0.4, { lean: 0.12, head: 0.4, B: [0.75, 1.75, -0.3], F: [0.65, 1.7, -0.3] }], [2.3, { head: 0.45 }], [2.6, { lean: 0.25, head: 0.6, B: [1.1, 2.1, -0.3] }], [2.9, { lean: 0.05, head: 0.2, B: [0.75, 1.75, -0.3] }]],
    beat: (t, p) => { const w = sin(t * 4.4) * ramp(0.3, 0.6, t); p.twist += w * 0.42; p.roll += w * 0.09; p.legs[0].knee += max(0, w) * 0.3; p.legs[1].knee += max(0, -w) * 0.3; p.legs[0].hip += max(0, w) * 0.15; p.legs[1].hip += max(0, -w) * 0.15; } },
  // ---- moving his body ----
  cel_flip: { big: false, flick: true, dur: 2.6, feet: false, keys: [ // a standing backflip
    [0.45, { crouch: -0.34, lean: 0.55, B: [-0.7, 0.2, 0.15], F: [-0.7, 0.2, 0.15], P: [0.8, 1.45], Q: [0.8, 1.45] }],
    [0.66, { y: 0.12, crouch: 0, lean: -0.3, head: -0.3, flip: -0.25, B: [3.0, 0.1, 0.1], F: [3.0, 0.1, 0.1], P: [-0.2, 0.15], Q: [-0.2, 0.15], e: 'x' }],
    [0.92, { y: 0.8, flip: -Math.PI, lean: 0.45, head: 0.3, B: [1.2, 1.5, 0.1], F: [1.2, 1.5, 0.1], P: [1.9, 2.1], Q: [1.9, 2.1], e: 'o' }],
    [1.2, { y: 0.1, flip: -TAU + 0.12, lean: 0.35, B: [0.9, 0.3, 0.7], F: [0.9, 0.3, 0.7], P: [0.5, 0.5], Q: [0.5, 0.5], e: 'x' }],
    [1.32, { y: 0, flip: -TAU, crouch: -0.36, lean: 0.6, P: [0.85, 1.5, 0.2], Q: [0.85, 1.5, 0.2], e: 'o' }],
    [1.8, { crouch: 0, lean: -0.15, head: -0.3, B: [2.6, 0.1, 0.65], F: [2.6, 0.1, 0.65], P: [0, 0.08, 0.2], Q: [0, 0.08, 0.2] }]] },
  cel_plane: { flick: true, dur: 3, move: [3.6, 0], big: false, keys: [[0.4, { lean: 0.35, head: -0.3, B: [1.45, 0.05, 1.5], F: [1.45, 0.05, 1.5] }]], // arms out, banking round in a curve
    beat: (t, p) => { const w = sin(t * 2.6 + 0.4), s = sin(t * 13), k = ramp(0.1, 0.4, t); p.roll += w * 0.3 * k; p.look -= w * 0.4; for (const [i, l] of p.legs.entries()) { const u = i ? s : -s; l.hip = 0.35 + 0.75 * u; l.knee = 0.45 + 0.8 * max(0, -Math.cos(t * 13) * (i ? 1 : -1)); } p.y += abs(Math.cos(t * 13)) * 0.05; },
    turn: (t) => sin(t * 2.6 + 0.4) * 1.5 },
  cel_moonwalk: { flick: true, dur: 3, move: [-1.1, 0], keys: [[0.5, { lean: 0.14, head: 0.3, B: [1.0, 2.2, 0.2], F: [0.15, 0.25, 0.2] }], [2.3, { B: [1.0, 2.2, 0.2] }], [2.5, { head: -0.1, B: [1.55, 0.1, 1.2], F: [0.6, 1.9, 0.6], e: 'x' }]], // slides backward, one heel up at a time
    beat: (t, p) => { const u = (t * 1.35) % 2, a = u < 1 ? 0 : 1, k = u % 1, g = p.legs[a], o = p.legs[1 - a], e = ramp(0, 0.3, k); g.hip = 0.42 - 0.62 * k; g.knee = 0.3 - 0.26 * e; o.hip = -0.2 + 0.7 * e - 0.08 * k; o.knee = 0.04 + 0.96 * e - 0.7 * k * k; p.arms[p.F].pitch += sin(t * 8.5) * 0.3; } },
  cel_angel: { flick: true, dur: 3.4, feet: false, keys: [ // flat on his back, sweeping arms and legs
    [0.35, { crouch: -0.5, lean: 0.3, P: [1.4, 2.1], Q: [1.4, 2.1], B: [0.2, 0.3, 0.8], F: [0.2, 0.3, 0.8] }],
    [0.75, { ...LIE, P: [0.05, 0.1, 0.15], Q: [0.05, 0.1, 0.15], B: [0, 0.05, 1.0], F: [0, 0.05, 1.0], e: 'x' }]],
    beat: (t, p) => { const w = (0.5 - 0.5 * Math.cos((t - 0.75) * 6)) * ramp(0.75, 0.8, t); for (const a of p.arms) a.out += w * 1.35; for (const l of p.legs) l.out += w * 0.42; } },
  cel_pushup: { flick: true, dur: 3.4, feet: false, team: all(4, (k) => [1.7 * Math.cos(1.4 + k * 1.16), 1.7 * sin(1.4 + k * 1.16), 'cel_count']), keys: [ // three push-ups, the last with a clap, teammates counting
    [0.4, { crouch: -0.5, lean: 0.9, head: -0.2, B: [1.3, 0.1, 0.15], F: [1.3, 0.1, 0.15], P: [1.6, 1.7], Q: [1.6, 1.7] }],
    [0.7, { pitch: 1.22, y: 0.1, crouch: 0, lean: 0, head: -0.45, B: [1.3, 0.05, 0.2], F: [1.3, 0.05, 0.2], P: [0, 0.03, 0.05], Q: [0, 0.03, 0.05] }],
    ...[1.0, 1.55, 2.1].flatMap((t, k) => [[t, { pitch: 1.44, y: 0.05, B: [1.0, 1.75, 0.55], F: [1.0, 1.75, 0.55] }], [t + 0.25, { pitch: k === 2 ? 1.12 : 1.22, y: k === 2 ? 0.2 : 0.1, B: k === 2 ? [1.45, 0.5, -0.2] : [1.3, 0.05, 0.2], F: k === 2 ? [1.45, 0.5, -0.2] : [1.3, 0.05, 0.2], e: 'x' }]]),
    [2.6, { pitch: 1.24, y: 0.08, B: [1.3, 0.1, 0.2], F: [1.3, 0.1, 0.2] }]] },
  cel_nap: { hold: 'pillow', dur: 3.4, feet: false, team: all(4, (k) => [0.5 + 1.5 * Math.cos(1.5 + k * 1.1) * 1.4, 1.5 * sin(1.5 + k * 1.1), 'cel_shush']), keys: [ // a yawn, then down with the ball for a pillow while the others shush the crowd
    [0.5, { lean: -0.2, head: -0.4, twist: 0.2, B: [0.6, 1.4, 0.2], F: [2.9, 0.9, 0.4] }],
    [0.95, { crouch: -0.5, lean: 0.3, twist: 0, head: 0.1, P: [1.4, 2.1], Q: [1.4, 2.1], B: [0.6, 1.5, 0.1], F: [0.5, 0.6, 0.4] }],
    [1.45, { ...LIE, head: 0.3, P: [0.1, 0.15, 0.1], Q: [0.9, 1.5, 0.1], B: [2.4, 2.2, 0.75], F: [2.4, 2.2, 0.75] }]],
    beat: (t, p) => { p.lean += ramp(1.5, 1.8, t) * 0.04 * sin(t * 4); } },
  // ---- music and jokes ----
  cel_guitar: { flick: true, dur: 3.2, keys: [[0.45, { crouch: -0.12, lean: -0.25, head: 0.2, twist: 0.25, B: [0.55, 1.25, 0], F: [0.95, 1.0, 0.75], P: [0.5, 0.75, 0.25], Q: [-0.1, 0.3, 0.3] }], // strums, then full windmills
    [1.5, { lean: 0.35, head: 0.4 }], [1.9, { lean: -0.35, head: -0.35 }]],
    beat: (t, p) => { const b = p.arms[p.B]; if (t > 1.9) { const w = (t - 1.9) * 9, k = ramp(1.9, 2.05, t); b.pitch += k * (1.5 + 1.6 * sin(w - 1.2) - b.pitch); b.elbow += k * (0.2 - b.elbow); b.out += k * (0.35 + 0.4 * Math.cos(w - 1.2) - b.out); } else b.pitch += ramp(0.45, 0.6, t) * 0.32 * sin(t * 22); p.head += 0.22 * sin(t * 11) * ramp(0.45, 0.7, t); p.arms[p.F].elbow += 0.12 * sin(t * 6); } },
  cel_drums: { flick: true, dur: 3.1, keys: [[0.4, { crouch: -0.3, lean: 0.22, head: 0.1, B: [1.0, 1.0, 0.2], F: [1.0, 1.0, 0.2], P: [0.85, 1.35, 0.35], Q: [0.85, 1.35, 0.35] }], // a roll across the kit and two big crashes
    [2.0, { twist: -0.5 }], [2.2, { crouch: -0.1, twist: 0, lean: -0.2, head: -0.3, B: [2.7, 0.7, 0.5], F: [2.7, 0.7, 0.5] }], [2.38, { crouch: -0.3, lean: 0.45, head: 0.2, B: [0.9, 0.2, 0.5], F: [0.9, 0.2, 0.5], e: 'x' }]],
    beat: (t, p) => { const k = ramp(0.4, 0.5, t) * (1 - ramp(1.95, 2.1, t)), w = t * (t < 1.1 ? 16 : 30); p.arms[0].pitch += k * 0.4 * sin(w); p.arms[1].pitch -= k * 0.4 * sin(w); p.twist += k * 0.5 * Math.cos((t - 0.4) * 2); p.head += k * 0.12 * sin(t * 16); } },
  cel_lift: { hold: 'both', dur: 3.2, keys: [ // the ball as a very heavy barbell: grip, strain, clean, press, drop the arms and flex
    [0.45, { crouch: -0.45, lean: 0.85, head: -0.4, B: [0.75, 0.05, 0.2], F: [0.75, 0.05, 0.2], P: [1.15, 1.8, 0.25], Q: [1.15, 1.8, 0.25] }], [1.1, { crouch: -0.43 }],
    [1.35, { crouch: -0.12, lean: -0.05, B: [0.9, 2.2, 0.2], F: [0.9, 2.2, 0.2], P: [0.35, 0.6], Q: [0.35, 0.6], e: 'x' }], [1.7, { crouch: -0.2 }],
    [2.0, { crouch: 0, lean: -0.12, head: -0.35, B: [3.05, 0.1, 0.12], F: [3.05, 0.1, 0.12], P: [0.45, 0.45], Q: [-0.35, 0.3], e: 'x' }]],
    beat: (t, p) => { const s = (t > 0.5 && t < 1.15) || t > 2 ? 0.035 * sin(t * 45) : 0; p.lean += s; p.arms[0].elbow += abs(s); p.roll += s * 0.5; } },
  // ---- with the team ----
  cel_bowl: { ball: [1.25, 'bowl'], dur: 4.6, side: true, wide: 4.2, far: true, keys: [ // the approach, the slide, and the pins go down
    [0.3, { lean: 0.15, head: 0.05, B: [1.0, 1.9, 0], F: [0.9, 1.8, 0], P: [0.05, 0.15], Q: [0.05, 0.15] }], [0.6, { lean: 0.2 }],
    [0.95, { crouch: -0.16, lean: 0.55, twist: -0.4, B: [-1.15, 0.05, 0.1], F: [1.0, 0.3, 0.9], P: [0.5, 0.7], Q: [-0.2, 0.5] }],
    [1.25, { crouch: -0.42, lean: 0.95, twist: 0.1, head: -0.45, B: [0.75, 0.02, 0], F: [0.2, 0.2, 1.3], P: [-0.75, 0.75, -0.15], Q: [1.3, 1.55], e: 'x' }],
    [1.5, { lean: 0.75, B: [2.3, 0.5, 0.05], e: 'o' }], [2.35, { crouch: -0.3, lean: 0.6, B: [1.9, 0.9, 0.1], F: [0.4, 0.6, 0.8] }],
    [2.6, { crouch: 0, y: 0.2, lean: -0.2, head: -0.35, twist: 0, B: [2.9, 0.2, 0.4], F: [2.9, 0.2, 0.4], P: [0, 0.6, 0.2], Q: [0, 0.6, 0.2], e: 'x' }],
    [2.85, { y: 0, P: [0.2, 0.4], Q: [0.2, 0.4] }], [3.1, { crouch: -0.2, lean: 0.3, B: [0.6, 1.7, 0.15], P: [0.5, 0.9], Q: [0.2, 0.6], e: 'x' }], [3.4, { crouch: 0, lean: -0.15, B: [1.5, 1.8, 1.2], F: [1.5, 1.8, 1.2] }]],
    team: [[5.6, 0, 'cel_pin', 2.05], [6.9, 1.1, 'cel_pin', 2.2], [6.9, -1.1, 'cel_pin', 2.17], [7.9, 2.1, 'cel_pin', 2.36], [8.5, 0, 'cel_pin', 2.3], [7.9, -2.1, 'cel_pin', 2.4]] },
  cel_row: { flick: true, dur: 4, feet: false, side: true, wide: -1.6, keys: [[0.5, { crouch: -0.92, lean: 0.1, P: [1.35, 0.55, 0.25], Q: [1.35, 0.55, 0.25], B: [1.3, 0.3, 0.1], F: [1.3, 0.3, 0.1] }]], // everybody in the boat
    beat: (t, p) => { const w = ramp(0.6, 0.9, t) * Math.cos((t - 0.6) * 5); p.lean += 0.45 * w; for (const a of p.arms) { a.elbow += 0.65 - 0.65 * w; a.pitch -= 0.25 - 0.25 * w; } p.head -= 0.2 * w; },
    team: all(4, (k) => [-0.95 * (k + 1), 0, 'cel_row']) },
  cel_boxer: { flick: true, dur: 4, side: true, wide: 0.6, keys: [ // bobs, two jabs, the uppercut; his man goes down and gets counted out
    [0.4, { crouch: -0.14, lean: 0.2, twist: -0.25, B: [1.0, 2.1, 0.15], F: [1.25, 1.9, 0.1], P: [-0.15, 0.4], Q: [0.35, 0.45] }],
    [0.8, { F: [1.25, 1.9, 0.1] }], [0.9, { twist: -0.5, F: [1.55, 0.1, 0], e: 'x' }], [1.02, { twist: -0.25, F: [1.25, 1.9, 0.1] }], [1.12, { twist: -0.5, F: [1.55, 0.1, 0], e: 'x' }], [1.25, { twist: -0.45, F: [1.25, 1.9, 0.1] }],
    [1.45, { crouch: -0.32, lean: 0.35, twist: -0.7, B: [0.1, 1.6, 0.2], P: [0.1, 0.95], Q: [0.7, 0.95] }],
    [1.6, { crouch: 0, y: 0.08, lean: -0.15, twist: 0.7, head: -0.3, B: [2.3, 1.3, 0], P: [-0.3, 0.3], Q: [0.2, 0.2], e: 'x' }],
    [2.1, { y: 0, twist: 0.4, B: [2.5, 0.9, 0.1] }], [2.6, { twist: 0, lean: -0.18, B: [2.7, 0.3, 0.45], F: [2.7, 0.3, 0.45], head: -0.35 }]],
    beat: (t, p) => { const k = t < 1.3 ? 1 : ramp(2.6, 2.8, t); p.y += k * abs(sin(t * 9)) * 0.05; p.roll += (t < 1.3 ? 1 : 0) * sin(t * 6) * 0.08; },
    team: [[1.35, 0, 'cel_ko', 1.56], [2.0, 1.3, 'cel_count10', 2.2], [0.9, 2.2, 'celebrate'], [-0.3, 1.9, 'celebrate']] },
  cel_fish: { flick: true, dur: 4.2, side: true, wide: 2.2, keys: [ // casts, a bite, reels him in
    [0.35, { lean: 0.05, B: [1.1, 1.3, 0.05], F: [1.0, 1.4, 0] }], [0.7, { lean: -0.2, twist: -0.3, B: [2.8, 1.3, 0.2], F: [2.5, 1.5, 0], P: [-0.2, 0.3], Q: [0.35, 0.4] }],
    [0.88, { lean: 0.3, twist: 0.1, B: [1.4, 0.3, 0.05], F: [1.2, 0.6, 0], e: 'x' }], [1.3, { lean: 0.05, twist: 0, head: 0.1 }],
    [1.5, { lean: -0.45, crouch: -0.2, head: -0.1, B: [1.7, 1.2, 0.05], F: [1.0, 1.5, 0.1], P: [0.75, 0.8], Q: [0.35, 0.85], e: 'x' }], [3.5, { lean: -0.5 }], [3.8, { lean: -0.1, crouch: 0, head: -0.3, B: [2.8, 0.2, 0.4], F: [2.8, 0.2, 0.4], P: [0, 0.1], Q: [0, 0.1] }]],
    beat: (t, p) => { const k = ramp(1.5, 1.6, t) * (1 - ramp(3.4, 3.6, t)), f = p.arms[p.F]; f.elbow += k * 0.35 * sin(t * 17); f.pitch += k * 0.25 * Math.cos(t * 17); p.lean += k * 0.12 * sin(t * 4); },
    team: [[5.4, 0, 'cel_hooked', 1.45], [1.0, 1.7, 'cel_count'], [-0.6, 1.8, 'celebrate'], [2.4, 2.2, 'celebrate']] },
  cel_photo: { hold: 'hand', dur: 3.6, team: [[-0.7, 0.9, 'cel_poseA'], [-0.7, -0.9, 'cel_poseB'], [-1.1, 0, 'cel_poseC'], [0.15, 1.5, 'cel_poseD'], [0.15, -1.5, 'cel_poseA']], keys: [ // everyone in, hold it... and hold it
    [0.5, { crouch: -0.46, lean: 0.05, head: -0.1, P: [-0.05, 1.6, 0.05], Q: [1.35, 1.55, 0.1], B: [1.3, 0.25, 0.25], F: [0.6, 1.0, 0.1] }], [1.5, { roll: 0 }], [1.7, { roll: 0.1, B: [1.5, 0.15, 0.3], look: -0.2 }], [2.6, { roll: -0.08, F: [1.5, 1.8, 1.2], look: 0.2 }]] },
  cel_train: { flick: true, dur: 3.8, move: [2.1, 0], side: true, wide: -1.5, keys: [[0.3, { crouch: -0.12, lean: 0.25, B: [0.6, 1.5, 0.2], F: [0.6, 1.5, 0.2] }]], beat: chug, team: all(5, (k) => [-1.05 * (k + 1), 0, 'cel_wagon']) }, // the whole line leaves the station
  // ---- sacks ----
  cel_stomp: { sack: true, dur: 2.7, keys: [ // a wrestler's stomp: leg high, down hard, twice, then stares them down
    [0.25, { crouch: -0.2, lean: 0.3, B: [0.5, 0.5, 0.35], F: [0.5, 0.5, 0.35], P: [0.6, 1.0, 0.35], Q: [0.6, 1.0, 0.35] }],
    [0.6, { crouch: -0.02, lean: 0.1, roll: -0.32, P: [0.9, 1.3, 0.95], Q: [0.05, 0.12, 0.3] }], [0.76, { crouch: -0.26, roll: 0, lean: 0.4, P: [0.7, 1.2, 0.45], Q: [0.7, 1.2, 0.45], e: 'x' }],
    [1.2, { crouch: -0.02, lean: 0.1, roll: 0.32, Q: [0.9, 1.3, 0.95], P: [0.05, 0.12, 0.3] }], [1.36, { crouch: -0.3, roll: 0, lean: 0.45, P: [0.75, 1.3, 0.45], Q: [0.75, 1.3, 0.45], e: 'x' }],
    [1.75, { crouch: -0.24, lean: 0.35, head: -0.4, B: [0.9, 1.3, 0.9], F: [0.9, 1.3, 0.9] }]] },
  cel_ripcord: { sack: true, dur: 2.7, keys: [ // pulls the cord twice, it starts, he shakes with it
    [0.3, { crouch: -0.18, lean: 0.5, twist: 0.35, B: [0.9, 0.3, -0.1], F: [0.5, 0.4, 0.1], P: [0.4, 0.7, 0.2], Q: [0.5, 0.7, 0.2] }], [0.48, { lean: 0.15, twist: -0.6, B: [0.2, 2.2, 0.7], e: 'x' }],
    [0.8, { lean: 0.5, twist: 0.35, B: [0.9, 0.3, -0.1] }], [0.98, { lean: 0.05, twist: -0.65, B: [0.2, 2.2, 0.8], e: 'x' }], [1.3, { crouch: -0.2, lean: 0.1, twist: 0, head: -0.2, B: [1.2, 1.0, 0.1], F: [1.2, 1.0, 0.1] }], [1.8, { twist: 0.6 }], [2.4, { twist: -0.6 }]],
    beat: (t, p) => { const k = ramp(1.3, 1.4, t); for (const a of p.arms) a.elbow += k * 0.12 * sin(t * 60); p.lean += k * 0.04 * sin(t * 50); } },
  cel_bull: { sack: true, dur: 2.7, keys: [ // horns down, paws the ground, tosses his head
    [0.35, { crouch: -0.16, lean: 0.7, head: 0.1, B: [2.2, 2.2, 0.45], F: [2.2, 2.2, 0.45], P: [0.3, 0.6], Q: [0.45, 0.7] }], [1.6, { lean: 0.75, head: 0.3 }], [1.8, { lean: -0.25, crouch: 0, head: -0.6, B: [1.45, 1.6, 1.2], F: [1.45, 1.6, 1.2], P: [0.05, 0.1, 0.25], Q: [0.05, 0.1, 0.25], e: 'x' }]],
    beat: (t, p) => { const k = ramp(0.4, 0.5, t) * (1 - ramp(1.5, 1.65, t)), w = (t * 2.2) % 1, l = p.legs[p.B]; l.hip += k * 0.5 * Math.cos(TAU * w); l.knee += k * 0.9 * sin(Math.PI * w); p.roll += k * 0.1 * sin(t * 5); } },
  cel_swatfly: { sack: true, dur: 2.6, keys: [ // tracks a fly, claps it, flicks it off his shoulder
    [0.3, { lean: 0.1, look: 0.7, head: -0.3, B: [0.8, 1.6, 0.6], F: [0.8, 1.6, 0.6] }], [0.75, { look: -0.7, head: -0.1 }], [1.0, { look: 0, head: 0, B: [1.45, 0.4, 0.85], F: [1.45, 0.4, 0.85] }], [1.1, { lean: 0.25, B: [1.45, 0.5, -0.3], F: [1.45, 0.5, -0.3], e: 'x' }],
    [1.5, { lean: 0.1, head: 0.3 }], [1.85, { head: 0.1, look: -0.5, B: [1.2, 2.3, -0.2], F: [0.1, 0.3, 0.25] }], [1.97, { B: [1.5, 1.2, 0.5], e: 'x' }], [2.15, { B: [1.2, 2.3, -0.2] }], [2.27, { B: [1.5, 1.0, 0.7], e: 'x' }]] },
  cel_belt: { sack: true, dur: 2.6, keys: [ // buckles on the champion's belt and shows it to the crowd
    [0.35, { lean: 0.05, head: 0.35, B: [0.15, 1.5, 0.45], F: [0.15, 1.5, 0.45] }], [0.7, { B: [0.35, 1.55, -0.25], F: [0.35, 1.55, -0.25], e: 'x' }], [1.0, { B: [0.35, 1.55, -0.25] }], [1.25, { lean: -0.22, head: -0.35, B: [0.2, 1.7, 0.75], F: [0.2, 1.7, 0.75], P: [0, 0.08, 0.28], Q: [0, 0.08, 0.28] }], [1.8, { twist: 0.5 }], [2.4, { twist: -0.5 }]] },
  cel_roar: { sack: true, dur: 2.5, keys: [ // winds up from his toes and lets it out
    [0.4, { crouch: -0.32, lean: 0.75, head: 0.4, twist: 0.2, B: [0.7, 1.9, -0.2], F: [0.7, 1.9, -0.2], P: [0.75, 1.3, 0.25], Q: [0.75, 1.3, 0.25] }], [0.6, { crouch: -0.35 }], [0.82, { crouch: -0.1, lean: -0.32, twist: 0, head: -0.6, B: [0.35, 0.9, 0.85], F: [0.35, 0.9, 0.85], P: [0.2, 0.35, 0.3], Q: [0.2, 0.35, 0.3], e: 'x' }]],
    beat: (t, p) => { const k = ramp(0.8, 0.9, t); p.lean += k * 0.04 * sin(t * 30); for (const a of p.arms) a.elbow += k * 0.08 * sin(t * 30); } },
  cel_hammer: { sack: true, dur: 2.8, keys: [ // a sledgehammer over the head, twice; the second one shakes the ground
    [0.35, { crouch: -0.05, lean: -0.3, twist: 0.35, head: -0.2, B: [3.0, 1.5, 0.15], F: [2.8, 1.4, -0.05], P: [-0.1, 0.35, 0.25], Q: [0.35, 0.4, 0.25] }], [0.62, { crouch: -0.34, lean: 0.85, twist: 0, head: 0.1, B: [0.95, 0.1, -0.05], F: [0.95, 0.15, -0.1], P: [0.75, 1.3, 0.3], Q: [0.75, 1.3, 0.3], e: 'x' }],
    [0.9, { crouch: -0.32 }], [1.3, { crouch: 0, lean: -0.35, twist: 0.35, head: -0.25, B: [3.1, 1.6, 0.15], F: [2.9, 1.5, -0.05], P: [-0.1, 0.35, 0.25], Q: [0.35, 0.4, 0.25] }], [1.56, { crouch: -0.4, lean: 0.95, twist: 0, B: [0.85, 0.1, -0.05], F: [0.85, 0.15, -0.1], P: [0.95, 1.6, 0.3], Q: [0.95, 1.6, 0.3], e: 'x' }],
    [1.95, { crouch: -0.38 }], [2.3, { crouch: 0, lean: -0.2, head: -0.4, B: [1.5, 1.9, 1.2], F: [1.5, 1.9, 1.2], P: [0, 0.1, 0.28], Q: [0, 0.1, 0.28] }]] },
  cel_muscle: { sack: true, dur: 2.9, keys: [ // a bodybuilder's three poses: front, side, and a kiss for the arm
    [0.4, { lean: -0.12, head: -0.1, B: [1.5, 1.95, 1.4], F: [1.5, 1.95, 1.4], P: [0, 0.1, 0.25], Q: [0, 0.1, 0.25] }], [0.95, { lean: -0.12 }],
    [1.25, { twist: 0.75, lean: 0.05, crouch: -0.08, B: [0.5, 1.5, -0.35], F: [0.55, 1.35, -0.4], P: [0.35, 0.6], Q: [0, 0.15], e: 'x' }], [1.75, { twist: 0.75 }],
    [2.05, { twist: 0, crouch: 0, lean: -0.08, look: 0, B: [1.5, 2.1, 1.35], F: [0.1, 1.4, 0.75], P: [0, 0.1, 0.25], Q: [0, 0.1, 0.25], e: 'x' }], [2.3, { look: 0.95, head: 0.1 }]],
    beat: (t, p) => { const s = 0.03 * sin(t * 42) * ramp(0.4, 0.5, t); for (const a of p.arms) a.elbow += s; } },
  cel_sprinkler: { sack: true, dur: 3, keys: [[0.4, { crouch: -0.1, lean: 0.08, B: [2.5, 2.4, 0.7], F: [1.5, 0.05, 0.5], P: [0.2, 0.4, 0.2], Q: [0.2, 0.4, 0.2] }], [2.8, { crouch: -0.1 }]], // hand behind the head, the other arm waters the lawn
    beat: (t, p) => { const k = ramp(0.4, 0.55, t), u = ((t - 0.4) / 1.2) % 1, s = u < 0.75 ? u / 0.75 : (1 - u) / 0.25; p.twist += k * (0.6 - 1.2 * s) + (u < 0.75 ? k * 0.05 * sin(t * 40) : 0); p.y += k * 0.02 * abs(sin(t * 10)); for (const [i, l] of p.legs.entries()) l.knee += k * 0.2 * max(0, sin(t * 10) * (i ? 1 : -1)); } },
  cel_stir: { sack: true, dur: 3, keys: [ // stirs the pot, has a taste, that's good
    [0.4, { crouch: -0.12, lean: 0.35, head: 0.3, B: [0.95, 0.9, -0.15], F: [0.7, 1.3, 0.1], P: [0.3, 0.55, 0.22], Q: [0.3, 0.55, 0.22] }], [1.55, { lean: 0.35, head: 0.3 }],
    [1.85, { lean: 0.1, head: 0.1, B: [1.15, 2.2, -0.3] }], [2.1, { head: 0.1 }], [2.35, { lean: -0.2, crouch: 0, head: -0.4, B: [1.4, 1.2, 0.9], F: [1.4, 1.2, 0.9], P: [0, 0.1, 0.2], Q: [0, 0.1, 0.2], e: 'x' }]],
    beat: (t, p) => { const k = ramp(0.4, 0.6, t) * (1 - ramp(1.4, 1.6, t)), a = p.arms[p.B]; a.out += k * 0.28 * sin(t * 9); a.pitch += k * 0.2 * Math.cos(t * 9); p.twist += k * 0.14 * sin(t * 9); } },
  cel_bow: { sack: true, dur: 3, keys: [ // the show is over: a deep bow each way
    [0.35, { lean: -0.05, head: -0.15, B: [1.3, 0.2, 1.3], F: [1.3, 0.2, 1.3] }], [0.75, { twist: 0.5, lean: 0.95, crouch: -0.05, head: 0.3, B: [0.7, 1.5, -0.35], F: [0.2, 0.3, 1.0], P: [0.35, 0.3], Q: [0.2, 0.4] }], [1.15, { lean: 0.95 }],
    [1.5, { twist: 0, lean: -0.05, head: -0.15, B: [1.3, 0.2, 1.3], F: [1.3, 0.2, 1.3] }], [1.9, { twist: -0.5, lean: 0.95, head: 0.3, F: [0.7, 1.5, -0.35], B: [0.2, 0.3, 1.0] }], [2.3, { lean: 0.95 }], [2.65, { twist: 0, lean: -0.1, head: -0.35, B: [2.6, 0.15, 0.6], F: [2.6, 0.15, 0.6], P: [0, 0.1, 0.2], Q: [0, 0.1, 0.2] }]] },
  cel_dust: { sack: true, dur: 2.7, keys: [ // brushes off one shoulder, then the other, and shrugs
    [0.35, { lean: 0.02, look: -0.6, B: [1.25, 2.2, -0.35], F: [0.05, 0.3, 0.25] }], [1.05, { look: -0.6, B: [1.25, 2.2, -0.35] }], [1.35, { look: 0.6, B: [0.05, 0.3, 0.25], F: [1.25, 2.2, -0.35] }], [2.0, { look: 0.6, F: [1.25, 2.2, -0.35] }],
    [2.3, { look: 0, head: -0.1, lean: -0.1, B: [0.6, 1.6, 0.9], F: [0.6, 1.6, 0.9], e: 'x' }]],
    beat: (t, p) => { const k = ramp(0.35, 0.45, t) * (1 - ramp(0.95, 1.05, t)), q = ramp(1.35, 1.45, t) * (1 - ramp(1.9, 2.0, t)); p.arms[p.B].elbow -= k * 0.4 * abs(sin(t * 11)); p.arms[p.F].elbow -= q * 0.4 * abs(sin(t * 11)); } },
  cel_night: { sack: true, dur: 2.8, keys: [ // checks his watch, hands under the cheek: good night
    [0.35, { lean: 0.1, head: 0.35, look: 0.2, B: [0.95, 1.5, -0.3], F: [0.1, 0.3, 0.2] }], [0.85, { head: 0.35 }], [1.2, { lean: 0.05, roll: 0.14, head: 0.1, look: 0.3, B: [1.3, 2.3, -0.1], F: [1.25, 2.2, -0.45], P: [0.1, 0.3], Q: [0, 0.1] }], [2.2, { roll: 0.14 }], [2.4, { roll: 0, look: 0, head: -0.2, B: [1.5, 0.2, 0.2], e: 'x' }]],
    beat: (t, p) => { p.roll += 0.05 * sin(t * 4) * ramp(1.2, 1.5, t) * (1 - ramp(2.1, 2.3, t)); } },
  cel_timber: { sack: true, dur: 3.2, team: [[1.5, 0, 'cel_ko', 1.75]], keys: [ // three swings of the axe and his teammate comes down like a tree
    ...[0.3, 0.8, 1.3].flatMap((t) => [[t, { crouch: -0.1, lean: 0.15, twist: -0.75, B: [1.3, 1.0, 0.7], F: [1.3, 0.9, -0.5], P: [0.2, 0.4, 0.25], Q: [0.3, 0.5, 0.25] }], [t + 0.2, { crouch: -0.2, lean: 0.35, twist: 0.45, B: [1.05, 0.15, 0], F: [1.0, 0.25, 0.05], P: [0.35, 0.65, 0.25], Q: [0.3, 0.6, 0.25], e: 'x' }]]),
    [1.9, { crouch: 0, lean: -0.15, twist: 0, head: -0.1, B: [1.5, 2.3, 0.6], F: [1.5, 2.3, 0.6], P: [0, 0.1, 0.2], Q: [0, 0.1, 0.2] }], [2.5, { lean: -0.25, head: -0.35, B: [2.7, 0.2, 0.5], F: [2.7, 0.2, 0.5], e: 'x' }]] },
  cel_lasso: { sack: true, dur: 3.4, team: [[4.4, 0, 'cel_hooked', 1.4]], keys: [ // swings the rope, throws it, pulls his man in
    [0.35, { lean: -0.05, crouch: -0.06, head: -0.2, B: [2.8, 0.7, 0.3], F: [0.4, 1.0, 0.5], P: [0.1, 0.3, 0.25], Q: [0.1, 0.3, 0.25] }], [1.05, { lean: -0.15 }], [1.3, { lean: 0.4, crouch: -0.1, B: [1.5, 0.05, 0], P: [-0.2, 0.4], Q: [0.5, 0.6], e: 'x' }],
    [1.55, { lean: -0.35, crouch: -0.24, B: [1.2, 1.2, 0], F: [1.3, 0.9, 0], P: [0.7, 0.9], Q: [0.5, 1.0] }], [2.7, { lean: -0.4 }], [3.0, { lean: -0.1, crouch: 0, head: -0.3, B: [2.8, 0.2, 0.4], F: [0.2, 1.4, 0.8], P: [0, 0.1, 0.2], Q: [0, 0.1, 0.2] }]],
    beat: (t, p) => { const k = ramp(0.35, 0.5, t) * (1 - ramp(1.0, 1.15, t)), a = p.arms[p.B], f = p.arms[p.F], r = ramp(1.55, 1.65, t) * (1 - ramp(2.6, 2.75, t)); a.out += k * 0.4 * sin(t * 14); a.pitch += k * 0.3 * Math.cos(t * 14); a.elbow += r * 0.6 * sin(t * 8); f.elbow -= r * 0.6 * sin(t * 8); p.twist += r * 0.2 * sin(t * 8); } },
  cel_lineflex: { sack: true, dur: 3, team: [[-0.35, 1.25, 'cel_poseA'], [-0.35, -1.25, 'cel_poseA']], keys: [ // the whole front flexes for the camera, him in the middle
    [0.5, { lean: 0.35, crouch: -0.16, head: 0.1, B: [0.6, 1.5, -0.3], F: [0.6, 1.5, -0.3], P: [0.35, 0.6, 0.25], Q: [0.35, 0.6, 0.25] }], [0.85, { lean: -0.2, crouch: 0, head: -0.3, B: [1.5, 1.95, 1.35], F: [1.5, 1.95, 1.35], P: [0, 0.1, 0.3], Q: [0, 0.1, 0.3], e: 'x' }], [1.6, { lean: -0.2 }], [1.85, { lean: 0.45, crouch: -0.18, head: -0.2, B: [0.75, 1.5, -0.35], F: [0.75, 1.5, -0.35], P: [0.4, 0.75, 0.3], Q: [0.4, 0.75, 0.3], e: 'x' }]],
    beat: (t, p) => { const s = 0.035 * sin(t * 45) * ramp(0.85, 0.95, t); for (const a of p.arms) a.elbow += s; p.lean += s * 0.4; } },
  cel_circle: { sack: true, dur: 3.2, team: all(3, (k) => [1.6 * Math.cos(1.7 + k * 1.45), 1.6 * sin(1.7 + k * 1.45), 'cel_count']), keys: [ // he dances, the others beat time around him
    [0.4, { crouch: -0.14, lean: 0.15, B: [1.2, 1.5, 0.4], F: [1.2, 1.5, 0.4], P: [0.3, 0.55, 0.2], Q: [0.3, 0.55, 0.2] }], [2.5, { crouch: -0.14 }], [2.75, { y: 0.3, crouch: 0, lean: -0.2, head: -0.3, B: [2.8, 0.2, 0.5], F: [2.8, 0.2, 0.5], P: [0.1, 0.8, 0.2], Q: [0.1, 0.8, 0.2], e: 'o' }], [3.0, { y: 0, P: [0.2, 0.4, 0.2], Q: [0.2, 0.4, 0.2], e: 'x' }]],
    beat: (t, p) => { const k = ramp(0.4, 0.6, t) * (1 - ramp(2.4, 2.6, t)), w = sin(t * 7.5); p.twist += k * 0.4 * w; p.roll += k * 0.12 * w; p.y += k * 0.05 * abs(w); p.arms[0].pitch += k * 0.6 * w; p.arms[1].pitch -= k * 0.6 * w; for (const [i, l] of p.legs.entries()) { const u = max(0, i ? w : -w); l.hip += k * 0.5 * u; l.knee += k * 0.7 * u; } } },
  // ---- first downs ----
  cel_fdchop: { first: true, hold: 'hand', dur: 2.1, keys: [[0.35, { lean: -0.08, twist: -0.25, B: [0.5, 1.8, 0.1], F: [2.9, 0.5, 0.2], Q: [0.5, 0.6] }], [0.6, { lean: 0.3, twist: 0.2, crouch: -0.12, F: [1.5, 0.02, 0], P: [-0.1, 0.4], Q: [0.55, 0.6], e: 'x' }], [1.7, { lean: 0.25, F: [1.5, 0.02, 0] }]] }, // winds up and chops the way they are going
  cel_fdball: { first: true, hold: 'hand', dur: 2.1, keys: [[0.35, { lean: 0.05, B: [1.0, 1.9, 0.1], F: [0.2, 0.5, 0.3] }], [0.6, { lean: 0.2, crouch: -0.1, B: [1.55, 0.05, 0], P: [0.5, 0.6], Q: [-0.1, 0.4], e: 'x' }], [1.2, { B: [1.55, 0.05, 0] }], [1.5, { lean: -0.12, crouch: 0, head: -0.3, B: [2.95, 0.1, 0.1], P: [0, 0.1], Q: [0, 0.1] }]] }, // the ball points the way, then goes up
  cel_fdsign: { first: true, hold: 'hand', dur: 2.2, keys: [[0.3, { lean: 0.1, B: [0.5, 1.8, 0.1], F: [1.3, 1.5, 0.3] }], [0.55, { F: [1.5, 0.05, 0.1], twist: 0.15, e: 'x' }], [0.8, { F: [1.3, 1.5, 0.3], twist: 0 }], [1.05, { F: [1.5, 0.05, 0.1], twist: 0.15, e: 'x' }], [1.5, { F: [1.5, 0.05, 0.1] }], [1.75, { twist: 0, lean: -0.1, F: [1.5, 1.9, 1.2], head: -0.2 }]] }, // move them back, and again; a flex
  cel_fdstrut: { first: true, hold: 'hand', dur: 2.2, keys: [[0.4, { lean: -0.12, head: -0.15, B: [0.5, 1.8, 0.1], F: [0.9, 1.6, 0.9], P: [0.2, 0.4], Q: [0.2, 0.4] }], [2.0, { lean: -0.12 }]], move: [0.7, 0], // a few high steps, nodding
    beat: (t, p) => { const k = ramp(0.3, 0.5, t), w = sin(t * 7); for (const [i, l] of p.legs.entries()) { const u = max(0, i ? w : -w); l.hip += k * 0.75 * u; l.knee += k * 0.9 * u; } p.head += k * 0.15 * sin(t * 7); p.roll += k * 0.07 * w; } },
  // ---- interceptions ----
  cel_nofly: { pick: true, hold: 'hand', dur: 2.6, keys: [[0.35, { lean: 0.05, head: -0.05, B: [0.6, 1.7, 0.15], F: [1.35, 1.6, 0.25] }], [2.0, { twist: 0.15 }]], // wags the finger: not over here
    beat: (t, p) => { const w = sin(t * 11), k = ramp(0.35, 0.5, t); p.arms[p.F].out += 0.32 * w * k; p.look += 0.35 * sin(t * 5.5) * k; } },
  cel_lookout: { pick: true, hold: 'hand', dur: 2.6, keys: [[0.4, { crouch: -0.12, lean: 0.25, look: 0.8, twist: -0.3, B: [0.5, 1.7, 0.15], F: [1.75, 2.1, 0.4], P: [0.5, 0.7], Q: [0.0, 0.3] }], [1.1, { look: 0.8, twist: -0.3 }], [1.5, { look: -0.8, twist: 0.3 }], [1.9, { look: -0.8 }], [2.1, { crouch: 0, lean: -0.1, look: 0, twist: 0, B: [2.95, 0.1, 0.15], F: [0.3, 1.7, 0.7], P: [0, 0.1], Q: [0, 0.1], e: 'x' }]] }, // a hand over the eyes, looks both ways, there it is
  cel_shush: { pick: true, hold: 'hand', dur: 2.4, keys: [[0.4, { crouch: -0.08, lean: 0.2, head: 0.05, B: [0.6, 1.7, 0.15], F: [1.35, 2.15, -0.3], P: [0.2, 0.3], Q: [0.05, 0.25] }], [1.2, { look: 0.5 }], [2.0, { look: -0.5 }]] },
  cel_chestpound: { pick: true, hold: 'hand', dur: 2.4, keys: [[0.35, { lean: -0.1, head: -0.35, B: [2.95, 0.1, 0.2], F: [0.7, 1.9, -0.1], P: [0, 0.1, 0.2], Q: [0, 0.1, 0.2] }]], beat: (t, p) => { const w = abs(sin(t * 7)); p.arms[p.F].out += 0.55 * w; p.arms[p.F].elbow -= 0.4 * w; p.y += 0.02 * w; } }, // ball to the sky, fist on his chest
  cel_mine: { pick: true, hold: 'hand', dur: 2.7, keys: [[0.35, { lean: 0.1, B: [1.5, 0.1, 0.1], F: [0.3, 0.6, 0.4] }], [0.9, { B: [1.5, 0.1, 0.1] }], [1.2, { lean: 0.25, crouch: -0.1, twist: 0.45, look: -0.4, B: [0.75, 1.9, -0.35], F: [0.85, 1.8, -0.45], P: [0.3, 0.5], Q: [0.2, 0.4], e: 'x' }], [2.3, { twist: 0.45 }]], beat: (t, p) => { const k = ramp(1.3, 1.5, t); p.look += k * 0.35 * sin(t * 7); p.roll += k * 0.05 * sin(t * 3.5); } }, // shows it, then hugs it: that's mine
  cel_wave: { pick: true, hold: 'hand', dur: 2.6, keys: [[0.35, { lean: 0.05, B: [0.55, 1.8, 0.1], F: [2.3, 0.9, 0.4] }], [2.2, { lean: 0.05 }]], beat: (t, p) => { const k = ramp(0.35, 0.5, t); p.arms[p.F].out += k * 0.4 * sin(t * 10); p.twist += k * 0.12 * sin(t * 5); } }, // bye bye
  // ---- teammates' parts ----
  cel_wagon: { part: true, keys: [[0.3, { crouch: -0.1, lean: 0.25, B: [1.35, 0.5, 0.1], F: [1.35, 0.5, 0.1] }]], beat: (t, p) => { const a = p.arms.map((x) => ({ ...x })); chug(t, p); a.forEach((x, k) => Object.assign(p.arms[k], x)); } },
  cel_pin: { part: true, start: true, feet: false, face: [4.4, 0], /* each falls away from where the ball hit, so they fan out */ keys: [[-0.2, { B: [0, 0.05, 0.02], F: [0, 0.05, 0.02], P: [0, 0, 0], Q: [0, 0, 0], lean: 0 }], [0, { pitch: 0, roll: 0 }], [0.16, { pitch: -0.25, roll: 0.12, e: 'x' }], [0.5, { pitch: -1.44, y: 0.13, roll: 0.05, B: [0.3, 0.1, 0.9], F: [0.5, 0.2, 1.1], P: [0.35, 0.2, 0.15], Q: [0.7, 0.6, 0.1], e: 'x' }], [0.66, { P: [0.1, 0.1, 0.2], Q: [0.05, 0.15, 0.15], B: [0, 0.1, 1.0], F: [0, 0.1, 1.1] }]] },
  cel_ko: { part: true, start: true, feet: false, keys: [[-0.8, { crouch: -0.1, lean: 0.12, B: [1.1, 2.0, 0.15], F: [1.2, 1.9, 0.1], P: [-0.1, 0.35], Q: [0.3, 0.4] }], [0, { head: 0 }], [0.1, { y: 0.12, lean: -0.3, head: -0.7, B: [0.6, 0.5, 0.9], F: [0.6, 0.5, 0.9], e: 'o' }], [0.55, { ...LIE, head: -0.1, B: [0.4, 0.1, 1.3], F: [0.2, 0.2, 1.2], P: [0.8, 0.5, 0.2], Q: [0.6, 0.4, 0.3], e: 'x' }], [0.75, { P: [0.1, 0.1, 0.3], Q: [0.5, 1.0, 0.2] }]] },
  cel_hooked: { part: true, start: true, feet: false, keys: [[-0.3, { head: -0.1 }], [0, { lean: 0.1, look: 0.4 }], [0.15, { lean: 0.6, head: 0.4, B: [1.3, 2.3, 0.1], F: [0.2, 0.3, 0.8], e: 'x' }], [0.6, { pitch: 1.42, y: 0.14, lean: -0.1, head: -0.5, B: [0.1, 0.2, 0.25], F: [0.1, 0.2, 0.25], P: [0, 0.2, 0], Q: [0, 0.2, 0], e: 'x' }]], move: [(t) => (t > 0.5 && t < 2 ? 2.0 : 0), 0], // pulled in on his belly, flopping
    beat: (t, p) => { const k = ramp(0.6, 0.7, t), w = sin(t * 15) * k; p.lean -= 0.22 * abs(w); for (const l of p.legs) { l.hip -= 0.1 * abs(w); l.knee += 0.5 * abs(w); } p.roll += 0.12 * w; } },
  cel_hoop: { part: true, keys: [[0.4, { lean: 0.05, head: -0.35, B: [2.0, 0.75, 0.55], F: [2.0, 0.75, 0.55], P: [0, 0.1, 0.25], Q: [0, 0.1, 0.25] }], [1.55, { crouch: 0 }], [1.7, { crouch: -0.1 }], [1.95, { crouch: 0 }], [2.2, { B: [2.7, 0.2, 0.4], F: [2.7, 0.2, 0.4], e: 'x' }]], beat: (t, p) => { p.y += ramp(2.2, 2.3, t) * abs(sin(t * 9)) * 0.12; } },
  cel_count: { part: true, keys: [[0.4, { crouch: -0.15, lean: 0.6, head: -0.1, P: [0.4, 0.6, 0.2], Q: [0.4, 0.6, 0.2], F: [0.3, 1.0, 0.2] }]], beat: (t, p) => { const w = 0.5 + 0.5 * Math.cos((t - 1.25) * 11.4); p.arms[p.B].pitch = 1.0 + 0.9 * w; p.arms[p.B].elbow = 1.2 - 0.8 * w; p.head += 0.12 * w; } },
  cel_count10: { part: true, start: true, face: [2.6, 0], keys: [[-0.3, { lean: 0 }], [0.25, { crouch: -0.48, lean: 0.75, head: -0.1, P: [-0.05, 1.6, 0.1], Q: [1.35, 1.55, 0.1], F: [0.4, 0.9, 0.3] }]], beat: (t, p) => { const w = 0.5 + 0.5 * Math.cos(t * 10), k = ramp(0.1, 0.3, t), a = p.arms[p.B]; a.pitch += k * (0.9 + 1.4 * w - a.pitch); a.elbow += k * (0.15 + 0.6 * w - a.elbow); } },
  cel_poseA: { part: true, keys: [[0.5, { lean: -0.12, head: -0.15, B: [1.5, 1.85, 1.35], F: [0.1, 1.5, 0.8], P: [0, 0.08, 0.25], Q: [0, 0.08, 0.25] }], [1.6, { B: [1.5, 1.85, 1.35] }], [1.8, { F: [1.5, 1.85, 1.35], look: 0.3 }]] },
  cel_poseB: { part: true, keys: [[0.5, { lean: 0.05, twist: 0.4, B: [0.75, 1.7, -0.25], F: [0.8, 1.7, -0.3], head: -0.1 }], [1.9, { twist: -0.3, look: 0.3 }]] },
  cel_poseC: { part: true, keys: [[0.5, { lean: -0.1, head: -0.25, B: [2.75, 0.15, 0.4], F: [2.75, 0.15, 0.4] }], [2, { roll: 0.1 }]] },
  cel_poseD: { part: true, keys: [[0.5, { crouch: -0.2, lean: 0.35, head: -0.2, B: [0.9, 0.3, 0.7], F: [0.9, 0.3, 0.7], P: [0.6, 0.9, 0.3], Q: [0.5, 0.9, 0.3] }], [2.2, { twist: 0.3 }]] },
  // ---- sideline scenes (sceneLibrary.js; they go on until the scene is over; the seated ones sit on the bench) ----
  sc_tablet: { part: true, feet: false, seat: true, keys: [[0.3, { head: 0.42, lean: 0.3, B: [0.62, 1.25, -0.12], F: [0.62, 1.25, -0.12] }]], beat: (t, p) => { const w = max(0, sin(t * 1.9)), up = ramp(0.75, 0.95, sin(t * 0.8)); p.arms[p.F].elbow += 0.25 * w * (1 - up); p.head -= 0.4 * up; p.look -= 0.75 * up; } }, // swipes through the pictures, a look at his coach now and then
  sc_point: { part: true, feet: false, seat: true, keys: [[0.3, { lean: 0.42, twist: 0.3, head: 0.25, look: 0.5, B: [0.75, 1.1, 0.05], F: [1.0, 0.75, -0.35] }]], beat: (t, p) => { const f = p.arms[p.F], w = sin(t * 2.6), o = ramp(0.2, 0.6, sin(t * 0.9 + 1)); f.pitch += 0.12 * w; f.elbow += 0.2 * max(0, sin(t * 5)); f.out += o * 0.6; p.head -= 0.25 * o; } }, // leans in: look here, and here
  sc_talk: { part: true, feet: false, seat: true, keys: [[0.3, { lean: 0.2, twist: 0.3, look: 0.6, head: 0, B: [0.8, 1.3, 0.1], F: [0.8, 1.3, 0.1] }]], beat: (t, p) => { const w = sin(t * 3.1), u = sin(t * 1.7 + 1); p.arms[p.B].pitch += 0.35 * max(0, u) + 0.1 * w; p.arms[p.B].out += 0.4 * max(0, u); p.arms[p.F].pitch += 0.3 * max(0, -u); p.arms[p.F].out += 0.3 * max(0, -u); p.head += 0.08 * w; p.lean += 0.06 * u; } }, // tells the story with his hands
  sc_listen: { part: true, feet: false, seat: true, keys: [[0.3, { lean: 0.35, twist: -0.25, look: -0.65, B: [0.75, 1.1, 0.08], F: [0.75, 1.1, 0.08] }]], beat: (t, p) => { const k = max(0, sin(t * 0.9)); p.head += 0.16 * k * sin(t * 6); const l = ramp(0.6, 0.9, sin(t * 0.7 + 2)); p.lean -= 0.35 * l; p.head -= 0.25 * l; } }, // nods along, leans back laughing
  sc_rest: { part: true, feet: false, seat: true, keys: [[0.3, { lean: 0.55, head: -0.35, B: [0.95, 1.0, 0.1], F: [0.95, 1.0, 0.1] }]], beat: (t, p) => { p.lean += 0.05 * sin(t * 2.4); p.look += 0.2 * sin(t * 0.8); p.head += 0.1 * max(0, sin(t * 1.3)) * sin(t * 6); } }, // elbows on his knees, breathing, listening
  sc_coach: { part: true, keys: [[0.3, { lean: 0.12, head: 0, B: [0.9, 1.3, 0.2], F: [1.35, 0.35, 0.05], P: [0.05, 0.1, 0.12], Q: [0, 0.06, 0.12] }]], beat: (t, p) => { const w = sin(t * 3.4), u = ramp(-0.2, 0.4, sin(t * 1.1)); const b = p.arms[p.B]; b.pitch += 0.25 * w * u + 0.2 * u; b.elbow += 0.35 * w * u; b.out += 0.3 * sin(t * 1.9) * u; p.head += 0.06 * w; p.lean += 0.05 * sin(t * 1.6); } }, // a hand on his shoulder, the other one explains
  sc_nod: { part: true, keys: [[0.3, { lean: 0.08, head: 0.08, B: [0.05, 1.5, 0.75], F: [0.05, 1.5, 0.75], P: [0, 0.06, 0.16], Q: [0.08, 0.2, 0.16] }]], beat: (t, p) => { p.head += 0.15 * max(0, sin(t * 0.8)) * sin(t * 6.5); p.look += 0.3 * ramp(0.7, 0.95, sin(t * 0.6)); p.lean += 0.015 * sin(t * 2); } }, // hands on his hips: yes coach
  sc_pour: { part: true, keys: [[0.3, { lean: 0.1, head: -0.1, B: [0.5, 1.2, 0.1], F: [0.1, 0.4, 0.25], P: [0.05, 0.12, 0.18], Q: [0.05, 0.12, 0.18] }]], beat: (t, p) => { const u = t % 5.5, k = ramp(0.6, 1.2, u) * (1 - ramp(3.2, 3.7, u)), s = ramp(3.7, 3.9, u) * (1 - ramp(4.5, 4.8, u)), b = p.arms[p.B]; b.pitch += k * 2.1; b.elbow += k * 0.35; b.out -= k * 0.2; p.lean += k * 0.5; p.head += k * 0.4; p.look += s * 0.7 * sin(u * 24); } }, // cold water over his head, and shakes it off
  sc_board: { part: true, keys: [[0.3, { crouch: -0.44, lean: 0.35, head: -0.1, P: [-0.05, 1.6, 0.05], Q: [1.35, 1.55, 0.1], B: [0.85, 1.15, 0.05], F: [0.9, 1.1, -0.2] }]], beat: (t, p) => { const f = p.arms[p.F], u = ramp(0, 0.5, sin(t * 1.3)); f.pitch += 0.14 * sin(t * 4) + 0.35 * u; f.elbow -= 0.6 * u; f.out += 0.35 * u; p.head += 0.3 * (1 - u); p.look += 0.4 * sin(t * 0.9) * u; } }, // down on a knee with the board, draws, points at his men
  sc_hype: { part: true, keys: [[0.3, { lean: -0.05, head: -0.2, B: [2.1, 0.7, 0.6], F: [2.1, 0.7, 0.6], P: [0.15, 0.3, 0.2], Q: [0.15, 0.3, 0.2] }]], beat: (t, p) => { const w = sin(t * 7); for (const a of p.arms) { a.pitch += 0.6 * w; a.elbow -= 0.3 * w; } p.y += 0.06 * max(0, sin(t * 7 + 0.6)); p.twist += 0.3 * sin(t * 1.4); } }, // louder! louder!
};
// The train's legs and arms.
function chug(t, p) { const s = sin(t * 9); for (const [i, l] of p.legs.entries()) { const u = i ? s : -s; l.hip = 0.3 + 0.4 * u; l.knee = 0.5 + 0.5 * max(0, u); } for (const [i, a] of p.arms.entries()) a.pitch += (i ? -s : s) * 0.6; p.y += 0.04 * abs(Math.cos(t * 9)); }

const names = (f) => Object.keys(CLIPS).filter((k) => !CLIPS[k].part && f(CLIPS[k]));
export const SACKS = names((c) => c.sack), PICKS = names((c) => c.pick), FIRSTS = names((c) => c.first),
  TEAM_CELS = names((c) => c.team && !c.sack), SOLO_CELS = names((c) => !c.team && !c.sack && !c.pick && !c.first);

// Tracks per channel, built once: { crouch: [[t, value, ease], ...], 'B0': ... }.
const tracks = new Map();
const LIMBS = { B: ['pitch', 'elbow', 'out'], F: ['pitch', 'elbow', 'out'], P: ['hip', 'knee', 'out'], Q: ['hip', 'knee', 'out'] };
function tracksOf(name) {
  let tr = tracks.get(name);
  if (tr) return tr;
  tr = {};
  const first = CLIPS[name].start ? Math.min(-0.4, CLIPS[name].keys[0][0] - 0.3) : 0; // a part that waits for its cue stands ready before 0
  for (const [t, k] of [[first, STAND[1]], ...CLIPS[name].keys]) for (const [ch, v] of Object.entries(k)) {
    if (ch === 'e') continue;
    if (LIMBS[ch]) v.forEach((x, i) => (tr[ch + i] ||= []).push([t, x, k.e])); else (tr[ch] ||= []).push([t, v, k.e]);
  }
  tracks.set(name, tr);
  return tr;
}
const at = (ks, t) => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) {
    const [t0, v0] = ks[i - 1], [t1, v1, e] = ks[i], u = (t - t0) / (t1 - t0);
    return v0 + (v1 - v0) * (e === 'x' ? u * u : e === 'o' ? 1 - (1 - u) * (1 - u) : u * u * (3 - 2 * u));
  }
  return ks[ks.length - 1][1];
};

/** Pose a player from his clip. `lefty` = the ball is in his left arm: everything mirrored. */
export function poseClip(pose, name, t, lefty) {
  const c = CLIPS[name], tr = tracksOf(name), m = lefty ? -1 : 1, B = lefty ? 1 : 0;
  pose.B = B; pose.F = 1 - B;
  for (const ch of ['y', 'pitch', 'roll', 'yaw', 'flip', 'crouch', 'lean', 'twist', 'head', 'look']) pose[ch] = at(tr[ch], t);
  for (const [k, part] of Object.entries(LIMBS)) { const o = k === 'B' || k === 'F' ? pose.arms[k === 'B' ? B : 1 - B] : pose.legs[k === 'P' ? B : 1 - B]; part.forEach((f, i) => { o[f] = at(tr[k + i], t); }); }
  if (c.seat) { pose.crouch += 0.53 - BIND.hipH; for (const l of pose.legs) { l.hip = 1.75; l.knee = 1.65; l.out = 0.18; l.flat = 1; } } // as players.js 'sit'
  c.beat?.(t, pose);
  pose.rootY = pose.y; pose.rootPitch = pose.pitch; pose.rootRoll = pose.roll * m; pose.rootYaw = pose.yaw * m; pose.twist *= m; pose.headYaw = pose.look * m;
  pose.noGait = true;
}
