// Pregame intro (render-only), skippable with A: a broadcast open before the kickoff.
//   1. a high sweep around the lit stadium
//   2. the run-out: the teams come out of their tunnels at the end lines and jog to their sidelines (low camera)
//   3. the home head coach on his sideline (close-up, name on the lower third)
//   4. the crowd: a low shot up into the stands
//   5. a crane down behind the kicking team that hands off to the game camera
export const INTRO_T = 13;
export const SHOTS = [
  { until: 3.0, caption: null },
  { until: 6.4, caption: 'runout' },
  { until: 8.6, caption: 'coach' },
  { until: 10.4, caption: 'crowd' },
  { until: INTRO_T, caption: 'kickoff' },
];
export const shotAt = (t) => SHOTS.findIndex((s) => t < s.until);

const ease = (k) => k * k * (3 - 2 * k);
const lerp = (a, b, k) => a + (b - a) * k;

/** Camera at intro time t (seconds). kickX/dir: where the kickoff is and which way it goes; coach = {x, z} on the sideline. */
export function introShot(t, kickX = 0, dir = 1, coach = null) {
  if (t < 3.0) {
    const k = ease(t / 3.0);
    const a = lerp(-0.9, -2.2, k); // ends above the tunnel the teams come out of
    return { pos: [Math.cos(a) * 100, lerp(52, 34, k), Math.sin(a) * 70], look: [0, 0, 0] };
  }
  if (t < 6.4) {
    // Run-out: low behind the home team coming out of the tunnel at the -x end, tracking them up the field.
    const k = ease((t - 3.0) / 3.4);
    return { pos: [lerp(-63, -46, k), lerp(2.2, 3.4, k), lerp(-6, -12, k)], look: [lerp(-48, -22, k), 1.2, lerp(-4, -14, k)] };
  }
  if (t < 8.6) {
    // The head coach: a slow push-in from the field side.
    const k = ease((t - 6.4) / 2.2);
    const cx = coach?.x ?? 0, cz = coach?.z ?? -30;
    const s = Math.sign(cz) || -1;
    return { pos: [cx + lerp(4, 2.2, k), 1.9, cz - s * lerp(6, 3.6, k)], look: [cx, 1.6, cz] };
  }
  if (t < 10.4) {
    // The crowd: from the coach, tilting up at the stands behind him (the camera flies between shots, it never cuts).
    const k = ease((t - 8.6) / 1.8);
    return { pos: [lerp(2, 12, k), 1.6, -24], look: [lerp(4, 18, k), 12, -60] };
  }
  const k = ease(Math.min(1, (t - 10.4) / (INTRO_T - 10.4)));
  return { pos: [lerp(kickX + dir * 10, kickX - dir * 15, k), lerp(34, 7.2, k), lerp(-30, 0, k)], look: [kickX + dir * lerp(25, 8, k), 0.5, 0] };
}

// Coin toss (E9, after the intro or alone when it is off): midfield, the referee between a captain of each team, a low camera.
export const TOSS_T = 5.8; // long enough to read the result
export const TOSS_FLIP = 1.25; // the referee's hand flicks (the coin leaves ~0.3 s later and is back in his hand TOSS_LAND)
export const TOSS_UP = TOSS_FLIP + 0.28;
export const TOSS_LAND = TOSS_UP + 1.05;
export function tossShot(t, ot = false) {
  const k = ease(Math.min(1, t / TOSS_T));
  // follow the coin up a little while it is in the air
  const air = t > TOSS_UP && t < TOSS_LAND ? Math.sin(((t - TOSS_UP) / (TOSS_LAND - TOSS_UP)) * Math.PI) : 0;
  // looking low keeps the three of them above the lower-third card
  const pos = [lerp(-1.4, 0.6, k), 1.35 + air * 0.25, lerp(-7.6, -6.0, k)], look = [0, 0.15 + air * 0.9, 0];
  if (!ot) return { pos, look };
  // AF5: overtime opens on a slow crane high over midfield that sinks into the toss before the coin goes up
  const c = ease(Math.min(1, t / 1.6)), hi = [-16 + t * 3, 13, -18];
  return { pos: pos.map((v, i) => lerp(hi[i], v, c)), look };
}
