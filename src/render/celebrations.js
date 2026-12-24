// Celebrations, hand-keyed by us (Dec 23 2026, the owner: "awful ... make a bunch of different ones"). Render only, nothing from outside.
// A clip = poses at times, like keys in an animation tool. Each channel holds or eases between the keys that name it:
//   y hop, pitch (whole body, + = face down), roll, yaw, flip (turn about the hips), crouch, lean, twist, head (+ = down), look (+ = his right)
//   B ball arm / F free arm: [pitch 0 down .. 3.1 overhead, elbow, out 1.5 = sideways]   P ball-side leg / Q other leg: [hip, knee, out]
// Written for a right-handed man; left-handed ones are mirrored. `e` on a key = how he gets there: 'x' speeds up into it (a hit), 'o' = eases out.
//   ball: [time, kind] = when the ball leaves his hand (presentation.js releaseBall)   two: he holds it in both hands   feet: false = off his feet
//   beat(t, pose, A) adds a rhythm   move: [forward, left] yd/s   big: false = not for big men   dur: seconds
//   team: teammates' places [forward, left, anim, start second], in his own frame (side on: left = the far side from the camera); side: he turns across the field so the camera sees it side on   wide: how far ahead of him the camera looks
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
    team: [[5.6, 0, 'cel_pin', 2.05], [6.4, 0.5, 'cel_pin', 2.2], [6.4, -0.5, 'cel_pin', 2.17], [7.2, 0.95, 'cel_pin', 2.36], [7.2, 0, 'cel_pin', 2.3], [7.2, -0.95, 'cel_pin', 2.4]] },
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
  // ---- interceptions ----
  cel_nofly: { pick: true, hold: 'hand', dur: 2.6, keys: [[0.35, { lean: 0.05, head: -0.05, B: [0.6, 1.7, 0.15], F: [1.35, 1.6, 0.25] }], [2.0, { twist: 0.15 }]], // wags the finger: not over here
    beat: (t, p) => { const w = sin(t * 11), k = ramp(0.35, 0.5, t); p.arms[p.F].out += 0.32 * w * k; p.look += 0.35 * sin(t * 5.5) * k; } },
  cel_lookout: { pick: true, hold: 'hand', dur: 2.6, keys: [[0.4, { crouch: -0.12, lean: 0.25, look: 0.8, twist: -0.3, B: [0.5, 1.7, 0.15], F: [1.75, 2.1, 0.4], P: [0.5, 0.7], Q: [0.0, 0.3] }], [1.1, { look: 0.8, twist: -0.3 }], [1.5, { look: -0.8, twist: 0.3 }], [1.9, { look: -0.8 }], [2.1, { crouch: 0, lean: -0.1, look: 0, twist: 0, B: [2.95, 0.1, 0.15], F: [0.3, 1.7, 0.7], P: [0, 0.1], Q: [0, 0.1], e: 'x' }]] }, // a hand over the eyes, looks both ways, there it is
  cel_shush: { pick: true, hold: 'hand', dur: 2.4, keys: [[0.4, { crouch: -0.08, lean: 0.2, head: 0.05, B: [0.6, 1.7, 0.15], F: [1.35, 2.15, -0.3], P: [0.2, 0.3], Q: [0.05, 0.25] }], [1.2, { look: 0.5 }], [2.0, { look: -0.5 }]] },
  cel_chestpound: { pick: true, hold: 'hand', dur: 2.4, keys: [[0.35, { lean: -0.1, head: -0.35, B: [2.95, 0.1, 0.2], F: [0.7, 1.9, -0.1], P: [0, 0.1, 0.2], Q: [0, 0.1, 0.2] }]], beat: (t, p) => { const w = abs(sin(t * 7)); p.arms[p.F].out += 0.55 * w; p.arms[p.F].elbow -= 0.4 * w; p.y += 0.02 * w; } }, // ball to the sky, fist on his chest
  // ---- teammates' parts ----
  cel_wagon: { part: true, keys: [[0.3, { crouch: -0.1, lean: 0.25, B: [1.35, 0.5, 0.1], F: [1.35, 0.5, 0.1] }]], beat: (t, p) => { const a = p.arms.map((x) => ({ ...x })); chug(t, p); a.forEach((x, k) => Object.assign(p.arms[k], x)); } },
  cel_pin: { part: true, start: true, feet: false, keys: [[-0.2, { B: [0, 0.05, 0.02], F: [0, 0.05, 0.02], P: [0, 0, 0], Q: [0, 0, 0], lean: 0 }], [0, { pitch: 0, roll: 0 }], [0.16, { pitch: -0.25, roll: 0.12, e: 'x' }], [0.5, { pitch: -1.44, y: 0.13, roll: 0.05, B: [0.3, 0.1, 0.9], F: [0.5, 0.2, 1.1], P: [0.35, 0.2, 0.15], Q: [0.7, 0.6, 0.1], e: 'x' }], [0.66, { P: [0.1, 0.1, 0.2], Q: [0.05, 0.15, 0.15], B: [0, 0.1, 1.0], F: [0, 0.1, 1.1] }]] },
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
};
// The train's legs and arms.
function chug(t, p) { const s = sin(t * 9); for (const [i, l] of p.legs.entries()) { const u = i ? s : -s; l.hip = 0.3 + 0.4 * u; l.knee = 0.5 + 0.5 * max(0, u); } for (const [i, a] of p.arms.entries()) a.pitch += (i ? -s : s) * 0.6; p.y += 0.04 * abs(Math.cos(t * 9)); }

const names = (f) => Object.keys(CLIPS).filter((k) => !CLIPS[k].part && f(CLIPS[k]));
export const SACKS = names((c) => c.sack), PICKS = names((c) => c.pick), TEAM_CELS = names((c) => c.team), SOLO_CELS = names((c) => !c.team && !c.sack && !c.pick);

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
  c.beat?.(t, pose);
  pose.rootY = pose.y; pose.rootPitch = pose.pitch; pose.rootRoll = pose.roll * m; pose.rootYaw = pose.yaw * m; pose.twist *= m; pose.headYaw = pose.look * m;
  pose.noGait = true;
}
