// Small 2D helpers on the ground plane. Vectors are plain {x, z} objects.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export function wrapAngle(a) {
  // Modulo rather than loops: a huge or infinite angle can't hang the game (non-finite -> 0).
  if (!Number.isFinite(a)) return 0;
  const t = 2 * Math.PI;
  return ((((a + Math.PI) % t) + t) % t) - Math.PI;
}
