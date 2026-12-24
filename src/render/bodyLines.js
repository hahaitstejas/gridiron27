// A drawn player as 11 capsules, read from his bones: how close two men really are (players.js closing on a hit; tools/shots/contact-film.mjs, tackle-gap.mjs).
const at = (m, v) => { const e = m.elements; return [e[12] + e[0] * v[0] + e[4] * v[1] + e[8] * v[2], e[13] + e[1] * v[0] + e[5] * v[1] + e[9] * v[2], e[14] + e[2] * v[0] + e[6] * v[1] + e[10] * v[2]]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
/** Closest distance of two segments. */
export function segDist(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), rr = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, rr), c = dot(d1, rr), bb = dot(d1, d2), den = a * e - bb * bb;
  const cl = (x) => Math.max(0, Math.min(1, x));
  let u = den > 1e-9 ? cl((bb * f - c * e) / den) : 0, v = e > 1e-9 ? (bb * u + f) / e : 0;
  if (v < 0 || v > 1) { v = cl(v); u = a > 1e-9 ? cl((bb * v - c) / a) : 0; }
  return len(sub([p1[0] + d1[0] * u, p1[1] + d1[1] * u, p1[2] + d1[2] * u], [p2[0] + d2[0] * v, p2[1] + d2[1] * v, p2[2] + d2[2] * v]));
}
/** [bone, the point its limb ends at (bone frame), radius] (BIND, BONE from render/body.js). */
export const limbsOf = (B, BONE) => [[BONE.hips, [0, B.spineY || 0.1, 0], 0.14], [BONE.chest, [0, B.shY, 0], 0.17], [BONE.head, [0, 0.14, 0], 0.14],
  ...[BONE.shL, BONE.shR].map((k) => [k, [0, -B.upper, 0], 0.065]), ...[BONE.elL, BONE.elR].map((k) => [k, [0, -B.fore, 0], 0.055]),
  ...[BONE.hipL, BONE.hipR].map((k) => [k, [0, -B.thigh, 0], 0.085]), ...[BONE.kneeL, BONE.kneeR].map((k) => [k, [0, -B.shin, 0], 0.065])];
/** The capsules of a man from his bone matrices A. */
export const capsules = (A, LIMBS) => LIMBS.map(([k, end, rad]) => ({ a: at(A[k], [0, 0, 0]), b: at(A[k], end), r: rad * len([A[k].elements[0], A[k].elements[1], A[k].elements[2]]) }));
/** Air between two men (yd; under 0 = they overlap). */
export const airGap = (x, y) => { let g = 99; for (const s of x) for (const q of y) g = Math.min(g, segDist(s.a, s.b, q.a, q.b) - s.r - q.r); return g; };
export { at, sub, dot, len };
