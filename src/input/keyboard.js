// Keyboard fallback for testing without a controller. See KEY_HELP for the layout.
// UPDATE 5.8 layout (the user's): arrows move (left stick), WASD = right stick, face buttons on I J K L (Y X A B), bumpers /
// triggers on U O Y P, G = timeout (View), Shift = LS click, E = RS click, Enter / Esc = Menu, 1-4 = D-pad.
export const DEFAULT_KEYMAP = {
  KeyK: 'A', KeyL: 'B', KeyJ: 'X', KeyI: 'Y', KeyO: 'RB', KeyU: 'LB', KeyP: 'RT', KeyY: 'LT',
  KeyG: 'View', Enter: 'Menu', Escape: 'Menu', ShiftLeft: 'LS', ShiftRight: 'LS', KeyE: 'RS',
  Digit1: 'Up', Digit2: 'Down', Digit3: 'Left', Digit4: 'Right',
};
// Sticks: which keys drive the left stick (move) and the right stick (juke / truck / hit stick).
const LEFT = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const RIGHT = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' };
// The live key map: the defaults, or the player's own bindings (Settings → Button Mapping, prefs.keys = { code: button }).
let KEYMAP = { ...DEFAULT_KEYMAP };
export function setKeymap(map) { KEYMAP = map && Object.keys(map).length ? { ...map } : { ...DEFAULT_KEYMAP }; }
export const keymap = () => KEYMAP;
/** The key(s) bound to a button, for help text ("J / Space"). */
export function keysFor(button) { return Object.entries(KEYMAP).filter(([, b]) => b === button).map(([c]) => c.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('ShiftRight', 'R-Shift')); }

export const KEY_HELP = [
  ['Move (left stick)', 'Arrow keys'],
  ['Right stick (juke / truck / hit stick)', 'W A S D'],
  ['A', 'K'], ['B', 'L'], ['X', 'J'], ['Y', 'I'], ['RB', 'O'], ['LB', 'U'],
  ['RT (sprint)', 'P'], ['LT', 'Y'], ['View (timeout)', 'G'], ['Menu', 'Enter / Esc'], ['LS click', 'Shift'], ['RS click (throw away)', 'E'],
];

export class Keyboard {
  constructor() {
    this.keys = new Set();
    this.tapped = new Set(); // keys pressed since the last read, so very short taps still register
    this.any = false;
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      this.tapped.add(e.code);
      this.any = true;
      if (KEYMAP[e.code] || e.code.startsWith('Arrow') || Object.values(RIGHT).includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }
  read() {
    const k = new Set([...this.keys, ...this.tapped]);
    this.tapped.clear();
    const ax = (neg, pos) => (k.has(pos) ? 1 : 0) - (k.has(neg) ? 1 : 0);
    let lx = ax(LEFT.left, LEFT.right), ly = ax(LEFT.up, LEFT.down);
    const m = Math.hypot(lx, ly);
    if (m > 1) { lx /= m; ly /= m; }
    const buttons = {};
    for (const [code, b] of Object.entries(KEYMAP)) if (k.has(code)) buttons[b] = true;
    return {
      lx, ly,
      rx: ax(RIGHT.left, RIGHT.right), ry: ax(RIGHT.up, RIGHT.down),
      lt: buttons.LT ? 1 : 0, rt: buttons.RT ? 1 : 0,
      buttons,
    };
  }
}
