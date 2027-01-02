// Unified controller state used by the game. Both the Xbox pad and the keyboard feed this.
// ML / MR = the left / right mouse button (the mouse throw, sim/human.js); no pad button or key maps to them.
export const BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'Up', 'Down', 'Left', 'Right', 'ML', 'GO', 'AUTO', 'SIMPLE', 'PUMP']; // no key or pad button makes the last five. PUMP: the phone's pump fake button. ML: phone drag throw; GO / AUTO: phone defense (one button, switch for me); SIMPLE, held by phone and keyboard: no catch types, a throw goes on release
/** The controller buttons that can be swapped in Settings → Button Mapping (triggers stay analog, menus stay standard). */
export const REMAPPABLE = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LS', 'RS'];

// Right-stick gestures: the four flicks, the four diagonals and a half turn either way (spin).
export const FLICKS = ['left', 'right', 'up', 'down', 'upLeft', 'upRight', 'downLeft', 'downRight', 'spinL', 'spinR'];
const NO_FLICK = Object.fromEntries(FLICKS.map((k) => [k, false]));
const SECTORS = ['up', 'upRight', 'right', 'downRight', 'down', 'downLeft', 'left', 'upLeft'];

/** `aim` = { x, z }: the field spot under the mouse while the human QB can throw (main.js), else null. */
export function emptyFrame() {
  const f = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, down: {}, pressed: {}, released: {}, held: {}, flick: { ...NO_FLICK }, aim: null };
  for (const b of BUTTONS) { f.down[b] = false; f.pressed[b] = false; f.released[b] = false; f.held[b] = 0; }
  return f;
}

/**
 * Tracks edges (pressed/released this frame) and latches them until the simulation consumes
 * them, so a quick tap is never lost even if no sim step runs during that render frame.
 */
export class ControllerState {
  constructor() {
    this.frame = emptyFrame();
    this.armed = true; this.gest = null;
  }
  update(raw, dt) {
    const f = this.frame;
    // Button remapping (Settings → Button Mapping): `remap` = { logical: physical } for the action buttons, applied in games
    // only (the session sets it; menus keep the standard layout so nobody can lock themselves out).
    if (this.remap) {
      const src = raw.buttons, out = { ...src };
      for (const [logical, physical] of Object.entries(this.remap)) out[logical] = !!src[physical];
      raw = { ...raw, buttons: out };
    }
    f.lx = raw.lx; f.ly = raw.ly; f.rx = raw.rx; f.ry = raw.ry; f.lt = raw.lt; f.rt = raw.rt;
    for (const b of BUTTONS) {
      const now = !!raw.buttons[b];
      if (now && !f.down[b]) f.pressed[b] = true;
      if (!now && f.down[b]) f.released[b] = true;
      f.down[b] = now;
      f.held[b] = now ? f.held[b] + dt : 0;
    }
    // Right-stick gestures: out of neutral past T, a flick goes on release or after 0.09 s (the direction then, so a two-key
    // diagonal on the keyboard counts); a sweep of 120+ degrees first is a spin instead.
    const T = 0.65, R = 0.35;
    const mag = Math.hypot(raw.rx, raw.ry), ang = Math.atan2(raw.rx, -raw.ry); // 0 = up, +pi/2 = right
    let g = this.gest;
    // Armed in neutral, not "neutral last frame": a thumb swiping on glass spends a frame or two between R and T.
    if (mag <= R) this.armed = true;
    if (!g && this.armed && mag > T) { this.armed = false; g = this.gest = { t: 0, a0: ang, a: ang, sweep: 0, done: false }; }
    if (g) {
      g.t += dt;
      if (mag > R) { let d = ang - g.a; d = Math.atan2(Math.sin(d), Math.cos(d)); g.sweep += d; g.a = ang; }
      const sector = (a) => SECTORS[(Math.round(a / (Math.PI / 4)) + 8) % 8];
      if (!g.done && Math.abs(g.sweep) > 2.1) { f.flick[g.sweep > 0 ? 'spinR' : 'spinL'] = true; g.done = true; }
      else if (!g.done && mag <= R) { f.flick[sector(g.a0)] = true; g.done = true; }
      else if (!g.done && ((g.t >= 0.09 && Math.abs(g.sweep) < 0.45) || g.t >= 0.35)) { f.flick[sector(g.a)] = true; g.done = true; }
      if (mag <= R) this.gest = null;
    }
  }
  consumeEdges() {
    const f = this.frame;
    for (const b of BUTTONS) { f.pressed[b] = false; f.released[b] = false; }
    for (const k of FLICKS) f.flick[k] = false;
  }
}
