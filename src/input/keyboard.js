import { BUTTONS } from './actions.js';

// One key layout (the owner, Dec 25): WASD or arrows move, Shift sprints, Space is A, the mouse throws. The other moves sit
// around the left hand; I J K L O stay as receiver keys.
export const DEFAULT_KEYMAP = {
  Space: 'A', KeyV: 'B', KeyC: 'X', KeyX: 'Y', Tab: 'LB', KeyB: 'RB', KeyZ: 'LT', ShiftLeft: 'RT', ShiftRight: 'RT',
  KeyG: 'View', Escape: 'Menu', Enter: 'Menu', KeyT: 'RS', KeyN: 'LS', Digit1: 'Up', Digit2: 'Down', Digit3: 'Left', Digit4: 'Right',
  KeyK: 'A', KeyL: 'B', KeyJ: 'X', KeyI: 'Y', KeyU: 'LB', KeyO: 'RB', KeyY: 'LT', KeyP: 'RT',
};
// Sticks: which keys drive the left stick (move) and the right stick (juke / truck / hit stick).
const ARROWS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const WASD = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' };
const QERF = { up: 'KeyR', down: 'KeyF', left: 'KeyQ', right: 'KeyE' };
const THROW = ['A', 'B', 'X', 'Y', 'RB'];
let MOUSE = false;
// The live key map: the layout's defaults, or the player's own bindings (Settings → Button Mapping, { code: button }).
let KEYMAP = { ...DEFAULT_KEYMAP };
export function setKeymap(map) { KEYMAP = map && Object.keys(map).length ? { ...map } : { ...DEFAULT_KEYMAP }; showKeys(); }
export const keymap = () => KEYMAP;
export const mouseMode = () => MOUSE;
/** Use the controls the player picked (prefs.controls: 'mouse' = key names in hints and mouse throwing). `mouseKeys` = bindings saved before there was one layout. */
export function applyControls(prefs) { MOUSE = prefs.controls === 'mouse'; setKeymap(prefs.mouseKeys || prefs.keys); }
export const keyName = (code) => code.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('ShiftRight', 'R-Shift').replace('Escape', 'Esc');
/** The key(s) bound to a button, for help text ("J / Space"). With the mouse layout only the main one. */
export function keysFor(button) { const k = Object.entries(KEYMAP).filter(([, b]) => b === button).map(([c]) => keyName(c)); return MOUSE ? k.slice(0, 1) : k; }

/** Controller words in a hint → the keys, with the mouse layout ("RS ↑ Bull" → "R Bull"); unchanged otherwise. */
export function padText(t) {
  if (!MOUSE) return t;
  const key = (b) => keysFor(b)[0] || '—';
  if (/^[ABXY]$|^[LR][BT]$/.test(t)) return key(t);
  return t.replace(/left stick( \(WASD\))?/gi, 'W A S D').replace(/right stick/gi, 'Q E R F').replace(/\b([ABXY]|[LR][BT]) \([A-Za-z]+\)/g, (_, b) => key(b)).replace('LT/RT', () => `${key('LT')}/${key('RT')}`)
    .replace('Rotate RS', 'Q R E').replace('RS ←→', 'Q / E').replace('RS ↗', 'R + E').replace('RS ↘', 'F + E').replace('RS ↑', 'R').replace('RS ↓', 'F');
}

// Every button hint (<b class="btn A">) shows its key with the mouse layout: style.css prints these variables over the letter.
function showKeys() {
  if (typeof document === 'undefined') return;
  document.body.classList.toggle('km', MOUSE);
  for (const b of BUTTONS) document.body.style.setProperty(`--k-${b}`, JSON.stringify(keysFor(b)[0] || '—'));
}

/** What each button does, in the words of someone who has never held the controller (mouse layout: help panel, Button Mapping). */
export const KEY_ACTIONS = { A: 'Snap / pick / stiff arm', B: 'Spin / switch player / back', X: 'Slide / dive', Y: 'Hurdle / go for the pick', RT: 'Sprint', LT: 'Strafe', RB: 'Protect ball / strip', LB: 'Pitch / assist / high pass',
  RS: 'Throw away', LS: 'No huddle', View: 'Timeout', Menu: 'Menu', Up: 'Zoom in', Down: 'Zoom out', Left: 'Coach vision', Right: 'Subs' };

/** The help panel's key list. */
export const keyHelp = () => [
  ['Move', 'W A S D or arrows'], ['Sprint', keysFor('RT')[0] || '—'], ['Throw (click = lob, hold = bullet)', 'Left click'], ['Pump fake', 'Right click'], ['Juke', 'Q / E'], ['Truck', 'R'], ['Dead leg', 'F'],
  ...Object.entries(KEY_ACTIONS).filter(([b]) => b !== 'RT').map(([b, t]) => [t, keysFor(b)[0] || '—']),
];

export class Keyboard {
  constructor() {
    this.keys = new Set();
    this.tapped = new Set(); // keys pressed since the last read, so very short taps still register
    this.any = false;
    this.passing = false; // main.js: the human QB can throw right now
    this.menu = false; // main.js: a menu is up
    const typing = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
    const press = (k) => { this.keys.add(k); this.tapped.add(k); this.any = true; };
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      // In menus Enter picks and Esc goes back (mouse layout). Decided as the key goes down: held into a game it must not turn into Menu.
      if (!e.repeat) press(MOUSE && this.menu && KEYMAP[e.code] === 'Menu' ? (e.code === 'Escape' ? 'menuBack' : 'menuPick') : e.code);
      if (KEYMAP[e.code] || e.code.startsWith('Arrow') || Object.values(WASD).includes(e.code) || Object.values(QERF).includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Escape') this.keys.delete('menuBack'); if (e.code === 'Enter') this.keys.delete('menuPick'); });
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousedown', (e) => { if (!typing(e)) press(`Mouse${e.button}`); });
    window.addEventListener('mouseup', (e) => this.keys.delete(`Mouse${e.button}`));
    window.addEventListener('contextmenu', (e) => { if (MOUSE && !typing(e)) e.preventDefault(); }); // right click = pump fake
  }
  read() {
    const k = new Set([...this.keys, ...this.tapped]);
    this.tapped.clear();
    const ax = (map, neg, pos) => (k.has(map[pos]) ? 1 : 0) - (k.has(map[neg]) ? 1 : 0);
    let lx = ax(ARROWS, 'left', 'right'), ly = ax(ARROWS, 'up', 'down');
    lx = lx || ax(WASD, 'left', 'right'); ly = ly || ax(WASD, 'up', 'down');
    const m = Math.hypot(lx, ly);
    if (m > 1) { lx /= m; ly /= m; }
        const buttons = { ML: k.has('Mouse0'), MR: k.has('Mouse2') };
    if (k.has('menuPick')) buttons.A = true;
    if (k.has('menuBack')) buttons.B = true;
    for (const [code, b] of Object.entries(KEYMAP)) {
      // The action keys are receiver buttons to a QB: a nervous second tap of Space at the snap must not throw blind. The right-hand letters still do.
      if (MOUSE && this.passing && THROW.includes(b) && !/^Key[IJKLO]$/.test(code)) continue;
      if (k.has(code)) buttons[b] = true;
    }
    return {
      lx, ly,
      rx: ax(QERF, 'left', 'right'), ry: ax(QERF, 'up', 'down'),
      lt: buttons.LT ? 1 : 0, rt: buttons.RT ? 1 : 0,
      buttons,
    };
  }
}
