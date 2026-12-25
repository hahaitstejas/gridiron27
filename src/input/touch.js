// Touch controls for phones and tablets (Dec 25): a stick bottom left, controller buttons bottom right, a swipe on the field
// is the right stick, and while the QB can throw a touch on the field is the mouse throw (tap = lob, hold = bullet).
// It reads like one more controller (input.js merges it in).
import { BUTTONS } from './actions.js';

export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const R = 90; // px the stick / a swipe travels to full (layout px: a phone lays out 1400 wide)
const clamp1 = (v) => Math.max(-1, Math.min(1, v));
const NAMES = { RT: 'SPRINT<small>RT</small>', Menu: 'II', View: 'TIME<small>OUT</small>' };
const PADS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'LS', 'RS', 'View', 'Menu'];

export class TouchPad {
  constructor() {
    this.held = new Map(); // pointerId -> { kind: 'btn' | 'stick' | 'swipe' | 'aim', ... }
    this.tapped = new Set(); // as in keyboard.js: a tap shorter than a frame still counts
    this.passing = false; // main.js: the human QB can throw right now
    this.onAim = null;
    const root = this.root = document.createElement('div');
    root.id = 'touch';
    root.className = 'hidden';
    root.innerHTML = `<div class="t-stick"><i></i></div>${PADS.map((b) => `<div class="t-btn t-${b}" data-b="${b}">${NAMES[b] || b}</div>`).join('')}<div class="t-rotate">Turn your phone sideways</div>`;
    document.body.append(root);
    this.stick = root.querySelector('.t-stick');
    addEventListener('pointerdown', (e) => this.down(e), { passive: false });
    addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => this.up(e));
    addEventListener('blur', () => this.clear());
    // A touch on the controls or the field must not also arrive as a mouse click (keyboard.js would throw the ball).
    addEventListener('touchend', (e) => { if (e.cancelable && e.target.closest?.('#touch, #game')) e.preventDefault(); }, { passive: false });
    addEventListener('contextmenu', (e) => e.preventDefault()); // a long press
  }

  /** `show`: a game is on screen. `calls`: the play-call panel is up (only pause, timeout and back stay). */
  set(show, calls) {
    if (!show && !this.root.classList.contains('hidden')) this.clear();
    this.root.classList.toggle('hidden', !show);
    this.root.classList.toggle('calls', !!calls);
  }

  down(e) {
    if (e.pointerType !== 'touch') return;
    const t = e.target;
    // A button written in a hint or panel ("A Snap"), or a receiver's letter over his head, presses that button.
    const hint = t.closest?.('b.btn, #icons .icon');
    if (hint && !hint.closest('.nav-item, .pc2-row, .pc2-card')) {
      const b = BUTTONS.find((n) => hint.classList.contains(n) || hint.textContent === n) || (hint.classList.contains('view') && 'View');
      if (b) { this.tapped.add(b); e.preventDefault(); } // and no mouse click after it (that is a throw)
      return;
    }
    const b = t.closest?.('#touch .t-btn')?.dataset.b;
    let p = null;
    if (b) { p = { kind: 'btn', b, el: t.closest('.t-btn') }; this.tapped.add(b); p.el.classList.add('on'); }
    else if (t.closest?.('#touch .t-stick')) {
      const r = this.stick.getBoundingClientRect();
      p = { kind: 'stick', x0: r.x + r.width / 2, y0: r.y + r.height / 2 };
    } else if (t.closest?.('#game') && !this.root.classList.contains('hidden')) {
      if (this.passing) { p = { kind: 'aim' }; this.tapped.add('ML'); this.onAim?.(e.clientX, e.clientY); }
      else p = { kind: 'swipe', x0: e.clientX, y0: e.clientY };
    }
    if (!p) return;
    e.preventDefault();
    p.x = e.clientX; p.y = e.clientY;
    this.held.set(e.pointerId, p);
    this.knob(p);
  }

  move(e) {
    const p = this.held.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (p.kind === 'aim') this.onAim?.(p.x, p.y);
    this.knob(p);
  }

  up(e) {
    const p = this.held.get(e.pointerId);
    if (!p) return;
    this.held.delete(e.pointerId);
    p.el?.classList.remove('on');
    if (p.kind === 'stick') this.stick.firstChild.style.transform = '';
  }

  knob(p) {
    if (p.kind !== 'stick') return;
    const dx = p.x - p.x0, dy = p.y - p.y0, k = Math.min(1, R / (Math.hypot(dx, dy) || 1));
    this.stick.firstChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }

  clear() {
    this.held.clear(); this.tapped.clear();
    this.root.querySelectorAll('.on').forEach((n) => n.classList.remove('on'));
    this.stick.firstChild.style.transform = '';
  }

  read() {
    const buttons = {};
    for (const b of this.tapped) buttons[b] = true;
    this.tapped.clear();
    const out = { lx: 0, ly: 0, rx: 0, ry: 0, buttons };
    let far = false;
    for (const p of this.held.values()) {
      if (p.kind === 'btn') buttons[p.b] = true;
      else if (p.kind === 'aim') buttons.ML = true;
      else {
        const x = (p.x - p.x0) / R, y = (p.y - p.y0) / R, m = Math.hypot(x, y);
        if (p.kind === 'swipe') { out.rx = clamp1(x); out.ry = clamp1(y); }
        else { const k = m > 1 ? 1 / m : m < 0.15 ? 0 : 1; out.lx = x * k; out.ly = y * k; far = m > 1.6; }
      }
    }
    if (far) buttons.RT = true; // the thumb pushed well past the stick sprints too: two thumbs can't hold SPRINT and press a move
    out.lt = buttons.LT ? 1 : 0; out.rt = buttons.RT ? 1 : 0;
    return out;
  }
}
