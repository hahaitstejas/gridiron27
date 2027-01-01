import { BUTTONS } from './actions.js';

// One key layout (the owner, Dec 25): WASD or arrows move, Shift sprints, Space is A. The other moves sit around the left
// hand. Passes go by number, as on the phone (the owner, Dec 27): 1-5, or a click on a man's number. I J K L O also throw.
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
// The pad in use. A PlayStation pad gets its own names; a pad the browser can't place gets the Xbox ones (the same positions).
let PS = false;
export const isPS = (id) => /054c|dualsense|dualshock|playstation/i.test(id) || /^wireless controller/i.test(id);
export function setPad(id) { PS = isPS(id); showKeys(); }
const PS_NAMES = { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', LS: 'L3', RS: 'R3', View: 'Create', Menu: 'Options' };
/** Use the controls the player picked (prefs.controls: 'mouse' = key names in hints and number throwing). `mouseKeys` = bindings saved before there was one layout. */
export function applyControls(prefs) { MOUSE = prefs.controls === 'mouse'; setKeymap(prefs.mouseKeys || prefs.keys); }
export const keyName = (code) => code.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('ShiftRight', 'R-Shift').replace('Escape', 'Esc');
/** The key(s) bound to a button, for help text ("J / Space"). With the mouse layout only the main one. */
export function keysFor(button) { const k = Object.entries(KEYMAP).filter(([, b]) => b === button).map(([c]) => keyName(c)); return MOUSE ? k.slice(0, 1) : k; }

/** Words about buttons → what the player holds: the keys ("RS ↑ Bull" → "R Bull"), or PlayStation names. Only for text about controls. */
export function padText(t) {
  if (!MOUSE) {
    t = t.replace(/ \((Space|Shift|WASD|C)\)/g, ''); // key names mean nothing to a pad
    if (!PS) return t;
    return t.replace(/\bRS click\b/g, 'R3').replace(/\bLS( click)?(?= |$)(?! dir)/g, (m, click) => (click || /twice/.test(t) ? 'L3' : 'left stick')).replace(/\bRS\b/g, 'right stick')
      .replace(/\b(LB|RB|LT|RT|View|Menu)\b/g, (b) => PS_NAMES[b])
      .replace(/(^|· |\+ |\/ |\b[Pp]ress |\b[Hh]old |\b[Tt]ap |\bthen )([ABXY])(?=$| |,|\))/g, (_, pre, b) => pre + PS_NAMES[b]);
  }
  const key = (b) => keysFor(b)[0] || '—';
  if (/^[ABXY]$|^[LR][BT]$/.test(t)) return key(t);
  return t.replace(/left stick( \(WASD\))?/gi, 'W A S D').replace(/right stick/gi, 'Q E R F').replace(/\b([ABXY]|[LR][BT]) \([A-Za-z]+\)/g, (_, b) => key(b)).replace('LT/RT', () => `${key('LT')}/${key('RT')}`)
    .replace('Rotate RS', 'Q R E').replace('RS ←→', 'Q / E').replace('RS ↗︎', 'R + E').replace('RS ↘︎', 'F + E').replace('RS ↑', 'R').replace('RS ↓', 'F');
}

// Every button hint (<b class="btn A">) shows its key with the mouse layout: style.css prints these variables over the letter.
function showKeys() {
  if (typeof document === 'undefined') return;
  const ps = PS && !MOUSE;
  document.body.classList.toggle('km', MOUSE || ps); // the same swap of the letter on every button hint
  document.body.classList.toggle('ps', ps);
  for (const b of BUTTONS) document.body.style.setProperty(`--k-${b}`, JSON.stringify((ps ? PS_NAMES[b] : keysFor(b)[0]) || '—'));
}

/** What each button does, in the words of someone who has never held the controller (mouse layout: help panel, Button Mapping). */
export const KEY_ACTIONS = { A: 'Snap / pick / stiff arm', B: 'Spin / switch player / back', X: 'Slide / dive', Y: 'Hurdle / go for the pick', RT: 'Sprint', LT: 'Strafe', RB: 'Protect ball / strip', LB: 'Pitch / assist / high pass',
  RS: 'Throw away', LS: 'No huddle', View: 'Timeout', Menu: 'Menu', Up: 'Zoom in', Down: 'Zoom out', Left: 'Coach vision', Right: 'Subs' };

/** The help panel's key list. */
export const keyHelp = () => [
  ['Move', 'W A S D or arrows'], ['Sprint', keysFor('RT')[0] || '—'], ['Throw (tap = lob, hold = bullet)', '1-5 or click his number'], ['Juke', 'Q / E'], ['Truck', 'R'], ['Dead leg', 'F'],
  ...Object.entries(KEY_ACTIONS).filter(([b]) => b !== 'RT').map(([b, t]) => [t, keysFor(b)[0] || '—']),
];

export class Keyboard {
  constructor() {
    this.keys = new Set();
    this.tapped = new Set(); // keys pressed since the last read, so very short taps still register
    this.any = false;
    this.passing = false; // main.js: the human QB can throw right now
    this.menu = false; // main.js: a menu is up
    this.nums = null; // main.js: { button: 0..4 } while receivers carry numbers
    this.thrown = new Set();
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
    // A click on a receiver's number is that number's key, held as long as the mouse is.
    window.addEventListener('mousedown', (e) => {
      const n = e.button === 0 && e.target.closest?.('#icons .icon.num');
      if (n) press(`Digit${n.textContent}`);
      if (e.button === 0 && e.target.closest?.('#hint .snapbtn')) press('Space');
    });
    window.addEventListener('mouseup', () => { for (let i = 1; i <= 5; i++) this.keys.delete(`Digit${i}`); });
  }
  read() {
    const k = new Set([...this.keys, ...this.tapped]);
    this.tapped.clear();
    const ax = (map, neg, pos) => (k.has(map[pos]) ? 1 : 0) - (k.has(map[neg]) ? 1 : 0);
    let lx = ax(ARROWS, 'left', 'right'), ly = ax(ARROWS, 'up', 'down');
    lx = lx || ax(WASD, 'left', 'right'); ly = ly || ax(WASD, 'up', 'down');
    const m = Math.hypot(lx, ly);
    if (m > 1) { lx /= m; ly /= m; }
        const buttons = { SIMPLE: MOUSE };
    const taken = new Set(); // number keys that are throws right now, not zoom / coach vision
    if (MOUSE && this.nums) for (const [b, n] of Object.entries(this.nums)) { taken.add(`Digit${n + 1}`); if (k.has(`Digit${n + 1}`)) buttons[b] = true; }
    for (const c of this.thrown) if (k.has(c)) taken.add(c); else this.thrown.delete(c); // still held after the throw: not a zoom yet
    for (const c of taken) if (k.has(c)) this.thrown.add(c);
    if (k.has('menuPick')) buttons.A = true;
    if (k.has('menuBack')) buttons.B = true;
    for (const [code, b] of Object.entries(KEYMAP)) {
      if (taken.has(code)) continue;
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
