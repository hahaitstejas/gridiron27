// Touch controls for phones and tablets: a stick, SPRINT, and SNAP (or KICK) where SPRINT sits until the play starts. While the QB can throw, a numbered button
// per receiver: tap = lob, hold = bullet (Dec 26). Settings can swap them for drag
// to aim: a finger on the field aims, lifting it throws, the LOB / BULLET button picks the ball. Otherwise a tap is A
// (before the snap a tap picks a receiver for a new route instead; after it on defense main.js sends the spot too, sim/human.js) and a swipe is the right stick. While you run with
// the ball the move buttons come up beside SPRINT.
// It reads like one more controller (input.js merges it in).
import { BUTTONS } from './actions.js';

export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
// TikTok, Instagram and the like open links in their own browser, which can stay upright however the phone is held.
const linkOut = () => {
  const url = new URL(location.href);
  let from = null;
  try { from = localStorage.getItem('g27.from'); } catch { /* no storage */ }
  if (from) url.searchParams.set('from', from);
  return url.href;
};
export const IN_APP = typeof navigator !== 'undefined' && /Instagram|FBAN|FBAV|musical_ly|BytedanceWebview|TikTok|Snapchat/i.test(navigator.userAgent);
const R = 90; // px the stick / a swipe travels to full (layout px: a phone lays out 1400 wide)
const clamp1 = (v) => Math.max(-1, Math.min(1, v));
// Each is a controller button. Fewer than a pad has on purpose (the owner, Dec 26: nothing too complex).
const NAMES = { RT: 'SPRINT', snap: 'SNAP', aud: 'PRE-PLAY', A: 'STIFF<br>ARM', B: 'SPIN', X: 'DIVE', Y: 'HURDLE', RB: 'COVER<br>BALL', ctx: '', PUMP: 'PUMP<br>FAKE', tackle: 'HIT', rush: 'RUSH', sw: 'SWITCH', Menu: 'II' };
// As soon as a play is dead (main.js quickCalls): the calls a controller has on Y, B and View.
const QUICK = { Y: 'NO HUDDLE', B: 'SPIKE', View: 'TIMEOUT' };
// Over a receiver's head and on his button: the number's color (ui/hud.js uses it too).
export const REC_COLORS = ['#e0403a', '#3a7be0', '#2f9e44', '#d9a400', '#9b59d0'];
const SLOP = 30; // px a finger may wander and still be a tap
const NEAR = 90; // px round the stick that are still the stick: a thumb that just missed it used to swipe (a juke nobody asked for)
const LIFT = 90; // px the aimed spot sits above the finger, so the thumb doesn't hide it
const TAP_MS = 500; // a finger down longer than this before the snap was resting, not choosing a man
const AIM_MS = 200; // a touch shorter than this that didn't move throws nothing (a stray tap)

export class TouchPad {
  constructor() {
    this.held = new Map(); // pointerId -> { kind: 'btn' | 'stick' | 'swipe' | 'aim', ... }
    this.tapped = new Set(); // as in keyboard.js: a tap shorter than a frame still counts
    this.passing = false; // main.js: the human QB can throw right now
    this.onAim = null;
    this.tapNow = false; // main.js: nothing to swipe at (between plays, a kick meter): a tap acts as it lands
    this.tapAt = null; // where the last field tap was, for main.js
    this.drag = false; // main.js: Settings → Throwing = drag to aim
    this.stillUntil = 0; // a throw by button: the stick under the other thumb must not push the ball off its man
    this.carry = null; // 'run' | 'qb' while the human has the ball and isn't looking to throw
    this.diveUntil = 0; // DIVE is X held (a tap of X gives himself up), so a press holds it for a moment
    const root = this.root = document.createElement('div');
    root.id = 'touch';
    root.className = 'hidden';
    root.innerHTML = `<div class="t-stick"><i></i></div>${Object.entries(NAMES).map(([b, t]) => `<div class="t-btn t-${b}" data-b="${b}">${t}</div>`).join('')}${REC_COLORS.map((c, i) => `<div class="t-btn t-rec" style="--i:${i};--c:${c}">${i + 1}</div>`).join('')}<div class="t-kind">LOB</div><div class="t-quick">${Object.entries(QUICK).map(([b, t]) => `<div class="t-btn" data-b="${b}">${t}</div>`).join('')}</div><div class="t-hint hidden"><i></i><b></b></div><div class="t-pre hidden"></div>`;
    // Upright shows too little field (the owner, Dec 26): a cover over everything, menus too, and a game in play pauses.
    const turn = document.createElement('div');
    const canTurn = !!(document.documentElement.requestFullscreen && screen.orientation?.lock);
    turn.id = 'turn';
    turn.innerHTML = `<div>↻<br>Turn your phone sideways<br><small>${IN_APP
      ? 'Will not turn? This app can keep its browser upright.<br>Open the menu here and choose Open in browser.<br><button>Copy link</button>'
      : `Nothing happens? Turn off rotation lock.${canTurn ? '<br><button>Turn it for me</button>' : ''}`}</small></div>`;
    // Android can turn the screen for a player whose rotation is locked, from full screen only. iPhones have no such call.
    if (!IN_APP) turn.querySelector('button')?.addEventListener('click', () => document.documentElement.requestFullscreen().then(() => screen.orientation.lock('landscape')).catch(() => {}));
    else turn.querySelector('button').addEventListener('click', (e) => navigator.clipboard?.writeText(linkOut()).then(() => { e.target.textContent = 'Copied. Paste it in your browser'; }, () => { e.target.textContent = location.host; })); // no clipboard: show the address to type
    document.body.append(root, turn);
    matchMedia('(orientation: portrait)').addEventListener('change', (e) => { if (e.matches && !root.classList.contains('hidden')) this.tapped.add('Menu'); });
    this.stick = root.querySelector('.t-stick');
    this.recs = [...root.querySelectorAll('.t-rec')];
    // Menus have no B button on glass: one Back button, always in the same corner (the owner, Dec 26). It is a controller's B.
    const back = this.backBtn = document.createElement('div');
    back.id = 'back-btn';
    back.className = 'hidden';
    back.textContent = '‹ BACK';
    back.addEventListener('pointerdown', (e) => { e.preventDefault(); this.tapped.add('B'); });
    back.addEventListener('click', (e) => e.stopPropagation());
    document.body.append(back);
    new MutationObserver(() => this.footers()).observe(document.body, { childList: true, subtree: true });
    addEventListener('pointerdown', (e) => this.down(e), { passive: false });
    addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => this.up(e));
    addEventListener('blur', () => this.clear());
    // A touch on the controls or the field must not also arrive as a mouse click (keyboard.js would throw the ball).
    addEventListener('touchend', (e) => { if (e.cancelable && e.target.closest?.('#touch, #game')) e.preventDefault(); }, { passive: false });
    addEventListener('contextmenu', (e) => e.preventDefault()); // a long press
  }

  /** Which of NO HUDDLE / SPIKE / TIMEOUT can be called right now. */
  quick(list) {
    const key = list.join();
    if (key === this.quickKey) return;
    this.quickKey = key;
    for (const el of this.root.querySelectorAll('.t-quick > div')) el.classList.toggle('none', !list.includes(el.dataset.b));
  }

  /** PRE-PLAY: every call at the line in one panel. `list` = [[controller button | 'shiftL' | 'shiftR' | 'motion', words]], main.js preCalls. */
  preList(list) {
    const el = this.root.querySelector('.t-pre');
    el.innerHTML = `<header>PRE-PLAY<div data-pre="close">CLOSE</div></header>${list.map(([b, t]) => `<div data-pre="${b}">${t}</div>`).join('')}`;
    el.classList.remove('hidden');
  }

  preClose() { this.root.querySelector('.t-pre').classList.add('hidden'); }

  pre(key) {
    this.preClose();
    if (key === 'motion') this.onMotion?.();
    else if (key.startsWith('shift')) { this.flickX = key === 'shiftL' ? -1 : 1; this.flickUntil = performance.now() + 60; } // a right-stick flick
    else if (key !== 'close') this.tapped.add(key);
  }

  /** The one extra button, up only while its call can be made: [controller button, words] or null (main.js ctxButton). */
  ctx(c) {
    const el = this.root.querySelector('.t-ctx'), key = String(c);
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.classList.toggle('on-now', !!c);
    if (c) { el.dataset.b = c[0]; el.innerHTML = c[1]; }
  }

  /** Before the play: `snap` = 'SNAP' | 'KICK' | null (the button that starts it), `aud` = the AUDIBLE button, `hold` = a field tap must not be A. */
  prePlay(snap, aud, hold, tappable) {
    this.noTap = !!((snap && !tappable) || hold);
    this.snapKey = tappable ? 'GO' : 'A'; // (A on defense opens the pre-play menu)
    this.root.classList.toggle('snap', !!snap);
    this.root.classList.toggle('aud', !!aud);
    if (!aud) this.preClose(); // the snap (or a menu it opened) shuts the panel
    this.root.classList.toggle('pre', !!(snap || hold)); // no SPRINT before the play, nor under the audible panel
    this.root.classList.toggle('kick', snap === 'KICK');
    if (snap) this.root.querySelector('.t-snap').textContent = snap;
  }

  /** `show`: a game is on screen. `calls`: the play-call panel is up (only pause stays). */
  set(show, calls, carry = null, defend = null, rush = null) {
    this.root.classList.toggle('def', defend === 'hit' || defend === 'pick');
    if (defend === 'hit' || defend === 'pick') this.root.querySelector('.t-tackle').textContent = defend.toUpperCase();
    this.root.classList.toggle('rush', defend === 'rush');
    const label = rush?.run ? 'BREAK<br>FREE' : rush ? `${rush.kind === 'swim' ? 'SPEED' : 'POWER'}${rush.best ? '<small>BEST</small>' : ''}` : 'RUSH';
    if (label !== this.rushLabel) this.root.querySelector('.t-rush').innerHTML = this.rushLabel = label;
    if (!show && !this.root.classList.contains('hidden')) this.clear();
    this.root.classList.toggle('hidden', !show);
    this.root.classList.toggle('calls', !!calls);
    this.root.classList.toggle('carry', !!carry);
    if (carry !== this.carry) { this.carry = carry; this.root.querySelector('.t-X').textContent = carry === 'qb' ? 'SLIDE' : 'DIVE'; }
    document.body.classList.toggle('touch-on', !!show); // hud.js: no receiver letters, as with the mouse
  }

  /** The hint bars under menus speak controller ("X Delete"): each action becomes a button; A and B go (tap, BACK). */
  footers() {
    for (const bar of document.querySelectorAll('.setup-help, .hub-foot, .mm2-bar, .dr-help, .fh-help, .tp-help, .ss-help, .pc2-help, .dr-foot')) {
      if (!bar.querySelector('b.btn') || bar.closest('.ts-screen')) continue;
      const parts = [];
      // On the play call the tabs, cards and star are tapped directly (and a phone has no Flip or Pressure): the clock calls remain.
      // Tabs on the screen are tapped by name: no second pair of buttons to step through them.
      const tabbed = bar.parentElement?.querySelector('.fh-tabs, .ct-tabs, .pg-tabs, .pc-tabs');
      const skip = bar.matches('.pc2-help') ? ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT'] : tabbed ? ['A', 'B', 'LB', 'RB'] : ['A', 'B'];
      let part = null;
      const read = (node) => {
        if (node.matches?.('b.btn')) {
          if (!part || part.text.replace(/[\s/]/g, '')) parts.push(part = { codes: [], text: '' });
          part.codes.push(BUTTONS.find((n) => node.classList.contains(n)) || node.textContent);
        } else if (node.childNodes.length) { if (node.tagName === 'SPAN') part = null; node.childNodes.forEach(read); }
        else if (part) part.text += node.textContent;
      };
      bar.childNodes.forEach(read);
      bar.replaceChildren(...parts.flatMap((p) => p.codes.filter((c) => !skip.includes(c)).map((c, i, all) => {
        const label = p.text.split(/[·▲▼◀︎▶︎]/)[0].replace(/^[\s/]+|[\s/]+$/g, '') || c;
        const el = document.createElement('div');
        el.className = 'tbtn';
        el.textContent = all.length > 1 ? (i ? `${label} ›` : `‹ ${label}`) : label;
        el.addEventListener('click', (e) => { e.stopPropagation(); this.tapped.add(c); });
        return el;
      })));
    }
  }

  /** main.js: a menu, dialog or replay that B leaves is up. */
  back(show) { this.backBtn.classList.toggle('hidden', !show); }

  /** main.js: { sim button: 0..4 } while the QB can throw by button, else null. */
  receivers(nums) {
    const key = nums ? JSON.stringify(nums) : '';
    if (key === this.recKey) return;
    this.recKey = key;
    this.root.classList.toggle('recs', !!nums);
    const bySlot = Object.fromEntries(Object.entries(nums || {}).map(([b, i]) => [i, b]));
    this.recs.forEach((el, i) => { el.dataset.b = bySlot[i] || ''; el.classList.toggle('none', !bySlot[i]); });
  }

  /** A lesson's "put your thumb here": `at` = stick | field | swipe | moves; null hides it. */
  hint(at, text) {
    const key = at ? `${at}:${text}` : '';
    if (key === this.hintKey) return;
    this.hintKey = key;
    const h = this.root.querySelector('.t-hint');
    h.className = `t-hint ${at ? `at-${at}` : 'hidden'}`;
    h.lastChild.textContent = text || '';
  }

  down(e) {
    if (e.pointerType !== 'touch') return;
    const t = e.target;
    // The celebration list: a tap on a row picks it (it used to fall through to the field and skip the celebration).
    const row = t.closest?.('#celwheel .cl-row');
    if (row) { this.celPick = row.dataset.pick; return void e.preventDefault(); }
    const call = t.closest?.('#touch .t-pre');
    if (call) { const k = t.closest('[data-pre]')?.dataset.pre; if (k) this.pre(k); return void e.preventDefault(); }
    // A letter in a hint or over a receiver's head, or a row of a panel with one letter, presses that button.
    let hint = t.closest?.('b.btn, #icons .icon, .tap-opt, .au-row, .au-foot, .pb-opt, .ib-opt, .rp-cell');
    // A receiver's number is a button only while you can throw (or set a hot route): before the snap it must not call anything.
    if (hint?.matches('.icon.num') && !this.passing && !document.querySelector('#audible:not(.hidden)')) hint = null;
    if (hint && !hint.closest('.nav-item, .pc2-row, .pc2-card')) {
      if (hint.matches('.au-row[data-b]')) { this.tapped.add(hint.dataset.b); return void e.preventDefault(); } // arrow rows have no letter chip
      const all = hint.matches('b.btn, .icon') ? [hint] : hint.querySelectorAll('b.btn');
      const el = all.length === 1 ? all[0] : null;
      const b = el && (el.dataset.b || (BUTTONS.includes(el.textContent) ? el.textContent : BUTTONS.find((n) => el.classList.contains(n))));
      if (el?.dataset.b) this.stillUntil = performance.now() + 400;
      if (b) {
        this.tapped.add(b); e.preventDefault(); // and no mouse click after it (that is a throw)
        // The replay bar's buttons stay down while the finger does: rewind and fast forward run for as long as you hold them.
        if (hint.matches('.rp-cell')) { this.held.set(e.pointerId, { kind: 'btn', b, el: hint, x: e.clientX, y: e.clientY }); hint.classList.add('on'); }
      }
      return;
    }
    if (t.closest?.('#touch .t-kind')) { this.kind(!this.bullet); e.preventDefault(); return; }
    let b = t.closest?.('#touch .t-btn')?.dataset.b;
    // Defense: one button, go get the ball (sim/human.js GO): HIT, PICK while it is in the air, RUSH off a blocker.
    if (b === 'tackle' || b === 'rush') b = 'GO';
    else if (b === 'sw') b = 'B';
    // SNAP is a tap only: a thumb left on it would be a throw at the man on A.
    else if (b === 'snap') { this.tapped.add(this.snapKey || 'A'); this.snappedAt = performance.now(); return void e.preventDefault(); }
    else if (b === 'aud') { this.onPrePlay?.(); return void e.preventDefault(); }
    if (b === 'RT' && performance.now() < (this.snappedAt ?? -1e9) + 500) return void e.preventDefault(); // SPRINT comes up under SNAP: a double tap isn't a sprint
    let p = null;
    // A second tap of the same number would be a controller's pump fake: a hurried double tap must still throw.
    if (b && b === this.lastRec && performance.now() < this.stillUntil && t.closest('#touch .t-rec')) return void e.preventDefault();
    if (b === 'taunt') { this.tauntUntil = performance.now() + 2500; this.tapped.add('A'); return void e.preventDefault(); } // LT + RT + A, LT kept down
    if (b) {
      p = { kind: 'btn', b, el: t.closest('.t-btn') }; this.tapped.add(b); p.el.classList.add('on');
      if (b === 'X' && this.carry === 'run') this.diveUntil = performance.now() + 450;
      if (p.el.classList.contains('t-rec')) { p.rec = true; this.lastRec = b; this.stillUntil = performance.now() + 400; }
    }
    else if (t.closest?.('#touch .t-stick')) p = this.onStick(e);
    else if (t.closest?.('#game') && !this.root.classList.contains('calls') && (p = this.onStick(e, NEAR))) p.tapIfStill = !this.noTap && !this.passing;
    else if (t.closest?.('#game') && !this.root.classList.contains('hidden') && !this.root.classList.contains('calls')) {
      if (this.noTap) { // a quick tap picks a receiver (on the lift); a thumb left down is waiting for the stick
        this.held.set(e.pointerId, { kind: 'rest', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t0: performance.now() });
        return void e.preventDefault();
      }
      if (this.passing && !this.drag) return void e.preventDefault(); // the numbers throw: a stray tap on the field does nothing
      if (this.passing) { p = { kind: 'aim', x0: e.clientX, y0: e.clientY, t0: performance.now(), far: false }; this.onAim?.(e.clientX, e.clientY - LIFT); }
      else if (this.tapNow) { p = { kind: 'hold' }; this.tap(e.clientX, e.clientY); }
      else p = { kind: 'swipe', x0: e.clientX, y0: e.clientY, far: false };
    }
    if (!p) return;
    e.preventDefault();
    p.x = p.sx = e.clientX; p.y = p.sy = e.clientY;
    this.held.set(e.pointerId, p);
    this.knob(p);
  }

  /** The stick, if this finger is on it (or within `slack` of it) while it shows. */
  onStick(at, slack = 0) {
    const r = this.stick.getBoundingClientRect(), x0 = r.x + r.width / 2, y0 = r.y + r.height / 2;
    return r.width && (!slack || Math.hypot(at.clientX - x0, at.clientY - y0) < r.width / 2 + slack) ? { kind: 'stick', x0, y0 } : null;
  }

  move(e) {
    const p = this.held.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (p.tapIfStill && Math.hypot(p.x - p.sx, p.y - p.sy) > SLOP) p.moved = true;
    if ((p.kind === 'swipe' || p.kind === 'aim') && Math.hypot(p.x - p.x0, p.y - p.y0) > SLOP) p.far = true;
    if (p.kind === 'aim') this.onAim?.(p.x, p.y - LIFT);
    this.knob(p);
  }

  up(e) {
    const p = this.held.get(e.pointerId);
    if (!p) return;
    this.held.delete(e.pointerId);
    p.el?.classList.remove('on');
    if (p.kind === 'rest' && e.type === 'pointerup' && performance.now() - p.t0 < TAP_MS && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) <= SLOP) this.tapAt = { x: e.clientX, y: e.clientY };
    if (p.rec) this.stillUntil = performance.now() + 400;
    // Let go to throw: one frame of the mouse button is a lob, held past sim/human.js BULLET_HOLD a bullet.
    if (p.kind === 'aim' && this.passing && e.type === 'pointerup' && (p.far || performance.now() - p.t0 >= AIM_MS)) {
      this.onAim?.(e.clientX, e.clientY - LIFT);
      this.tapped.add('ML');
      if (this.bullet) this.mlUntil = performance.now() + 450;
    }
    if (p.kind === 'swipe' && !p.far && e.type === 'pointerup') this.tap(p.x0, p.y0);
    if (p.kind === 'stick') {
      this.stick.firstChild.style.transform = '';
      if (p.tapIfStill && e.type === 'pointerup' && !p.moved) this.tap(e.clientX, e.clientY); // a tap on a man down in that corner
    }
  }

  kind(bullet) {
    this.bullet = bullet;
    this.root.querySelector('.t-kind').textContent = bullet ? 'BULLET' : 'LOB';
  }

  get aiming() { return [...this.held.values()].some((p) => p.kind === 'aim'); }

  /** main.js, every frame: the QB can throw. A new chance to throw starts on LOB. */
  pass(on) {
    if (on && !this.passing) this.kind(false);
    this.passing = on;
    this.root.classList.toggle('pass', on);
    this.root.classList.toggle('drag', this.drag);
  }

  /** A tap on the field. A penalty / injury / review box is answered on its own rows, never by a stray tap. */
  tap(x, y) {
    if (this.carry) return; // the buttons do the moves
    if (document.querySelector('#penaltybox:not(.hidden), #injurybox:not(.hidden), #reviewbox:not(.hidden)')) return;
    this.tapAt = { x, y };
    this.tapped.add('A');
  }

  knob(p) {
    if (p.kind !== 'stick') return;
    const dx = p.x - p.x0, dy = p.y - p.y0, k = Math.min(1, R / (Math.hypot(dx, dy) || 1));
    this.stick.firstChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }

  clear() {
    this.held.clear(); this.tapped.clear(); this.diveUntil = 0; this.mlUntil = 0; this.tauntUntil = 0;
    this.root.querySelectorAll('.on').forEach((n) => n.classList.remove('on'));
    this.stick.firstChild.style.transform = '';
  }

  read() {
    const buttons = {};
    const out = { lx: 0, ly: 0, rx: 0, ry: 0, buttons };
    for (const b of this.tapped) buttons[b] = true;
    this.tapped.clear();
    if (!this.root?.classList.contains('hidden')) buttons.SIMPLE = true;
    if (this.root?.classList.contains('def') || this.root?.classList.contains('rush')) buttons.AUTO = true;
    if (performance.now() < this.diveUntil) buttons.X = true;
    if (performance.now() < this.mlUntil) buttons.ML = true;
    if (performance.now() < this.tauntUntil) { buttons.LT = true; if (buttons.A) buttons.RT = true; }
    let far = false;
    for (const [id, q] of this.held) {
      let p = q;
      if (p.kind === 'rest') {
        const on = this.onStick({ clientX: p.x, clientY: p.y }, NEAR);
        if (!on) continue;
        this.held.set(id, p = Object.assign(p, on));
        this.knob(p);
      }
      if (p.kind === 'btn') { if (!(p.b === 'X' && this.carry === 'run')) buttons[p.b] = true; }
      else if (p.kind === 'aim') continue;
      else if (p.kind === 'hold') buttons.A = true; // held: a rush move's disengage times the hold
      else if (p.kind === 'swipe' && !p.far) continue;
      else {
        const x = (p.x - p.x0) / R, y = (p.y - p.y0) / R, m = Math.hypot(x, y);
        if (p.kind === 'swipe') { out.rx = clamp1(x); out.ry = clamp1(y); }
        else { const k = m > 1 ? 1 / m : m < 0.15 ? 0 : 1; out.lx = x * k; out.ly = y * k; far = m > 1.6; }
      }
    }
    if (far) buttons.RT = true; // the thumb pushed well past the stick sprints too: two thumbs can't hold SPRINT and press a move
    if (performance.now() < this.flickUntil) out.rx = this.flickX;
    if (performance.now() < this.stillUntil) out.lx = out.ly = 0;
    out.lt = buttons.LT ? 1 : 0; out.rt = buttons.RT ? 1 : 0;
    return out;
  }
}
