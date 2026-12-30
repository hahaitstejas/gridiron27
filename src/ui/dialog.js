// In-game dialogs (UPDATE 6.0): confirm boxes, notices and text entry with an on-screen keyboard, all driven by the
// controller like every other menu. They replace the browser's prompt / confirm / alert, which need a mouse and a
// keyboard (no good on a TV across the room). Each call returns a Promise; main.js feeds input to `modalUpdate`
// before the screen's own Nav while one is open.
import { TOUCH } from '../input/touch.js';
import { Nav, el } from './nav.js';
import { uiTick } from '../audio/audio.js';

const stack = []; // open dialogs, newest last: { nav, root, extra(f) }

/** main.js: give the input frame to the open dialog. True = a dialog is open (the screen underneath gets nothing). */
export function modalUpdate(f, dt) {
  const top = stack[stack.length - 1];
  if (!top) return false;
  if (top.extra?.(f)) return true;
  top.nav.update(f, dt);
  return true;
}
export const modalOpen = () => stack.length > 0;

export function open(build) {
  return new Promise((resolve) => {
    const nav = new Nav(), was = Nav.live;
    const root = el('div.dlg-back', {}, el('div.dlg', { role: 'dialog', 'aria-modal': 'true' }));
    const box = root.firstChild;
    const d = { nav, root, extra: null };
    const close = (v) => {
      const i = stack.indexOf(d);
      if (i >= 0) stack.splice(i, 1);
      root.remove();
      if (!stack.length) Nav.live = was; // or the screen's tabs ignore every tap after a box closes
      resolve(v);
    };
    build(box, d, close);
    // Phones: the second half of a double tap must not answer the box it just opened.
    const born = performance.now();
    if (TOUCH) root.addEventListener('click', (e) => { if (performance.now() - born < 350) e.stopPropagation(); }, true);
    document.body.append(root);
    stack.push(d);
    d.start?.();
  });
}

export const buttons = (opts) => el('div.dlg-btns', {}, opts.map(([label, fn, cls]) => {
  const b = el(`div.dlg-btn${cls ? '.' + cls : ''}`, { text: label });
  b.activate = fn;
  return b;
}));

/** Yes / no. Always starts on No (the user's rule: you move to Yes on purpose); `danger` paints Yes red. Resolves true / false. */
export function confirmBox(text, { yes = 'Confirm', no = 'Cancel', title = '', danger = false, startYes = false } = {}) {
  return open((box, d, close) => {
    const btns = buttons([[yes, () => close(true), danger ? 'danger' : ''], [no, () => close(false)]]);
    box.append(...(title ? [el('div.dlg-title', { text: title })] : []), el('div.dlg-text', { text }), btns,
      el('div.dlg-help', { html: '<b class="btn A">A</b> select &nbsp; <b class="btn B">B</b> cancel' }));
    d.start = () => d.nav.set([...btns.children], { columns: 2, index: startYes ? 0 : 1, onBack: () => close(false) });
  });
}

/** Pick one of several options (buttons in a row). Resolves the chosen value, or null on B. */
export function choose(text, options, { title = '', column = false, index = 0 } = {}) {
  if (TOUCH && options.length > 2 && !options.some(([, v]) => v === null)) options = [...options, ['Cancel', null]]; // no B on a phone
  return open((box, d, close) => {
    const btns = buttons(options.map(([label, value]) => [label, () => close(value)]));
    if (column) btns.classList.add('col');
    box.append(...(title ? [el('div.dlg-title', { text: title })] : []), el('div.dlg-text', { text }), btns,
      el('div.dlg-help', { html: '<b class="btn A">A</b> select &nbsp; <b class="btn B">B</b> cancel' }));
    d.start = () => d.nav.set([...btns.children], { columns: column ? 1 : options.length, index, onBack: () => close(null) });
  });
}

/** A message with OK. `code` shows a block of selectable text (share codes). */
export function notice(text, { title = '', code = null } = {}) {
  return open((box, d, close) => {
    const btns = buttons([['OK', () => close()]]);
    const kids = [];
    if (title) kids.push(el('div.dlg-title', { text: title }));
    kids.push(el('div.dlg-text', { text }));
    if (code) kids.push(el('textarea.dlg-code', { readonly: 'readonly', spellcheck: 'false', text: code }));
    box.append(...kids, btns, el('div.dlg-help', { html: '<b class="btn A">A</b> OK' }));
    d.start = () => d.nav.set([...btns.children], { onBack: () => close() });
  });
}

const LETTERS = ['1234567890', 'qwertyuiop', "asdfghjkl'", 'zxcvbnm-.#', '&/()!?,:@_'];
const DIGITS = ['789', '456', '123', '-0.'];

/**
 * Text (or number) entry. Type on a physical keyboard into the box, or use the on-screen keys with the controller:
 * A types the focused key, X deletes, Y space, Menu / Done accepts, B cancels. Resolves the text, or null on cancel.
 */
export function ask(label, value = '', { type = 'text', max = 60, title = '', secret = false } = {}) {
  return open((box, d, close) => {
    const num = type === 'number';
    const input = el('input.dlg-input', { type: secret ? 'password' : 'text', spellcheck: 'false', autocomplete: secret ? 'current-password' : 'off' });
    input.value = value == null ? '' : String(value);
    input.maxLength = max;
    let caps = !num && !input.value; // first letter capitalised
    const keys = [];
    const grid = el('div.dlg-keys' + (num ? '.num' : ''));
    let fresh = !!input.value; // the first key replaces the old value (like a selected field)
    const put = (s) => {
      if (fresh) { input.value = ''; fresh = false; }
      if (input.value.length >= max) return;
      input.value += caps && /[a-z]/.test(s) ? s.toUpperCase() : s;
      if (caps && s !== ' ') { caps = false; paint(); }
    };
    const del = () => { fresh = false; input.value = input.value.slice(0, -1); };
    const done = () => close(input.value);
    const paint = () => { for (const k of keys) if (k.ch && /[a-z]/.test(k.ch)) k.textContent = caps ? k.ch.toUpperCase() : k.ch; shiftKey?.classList.toggle('on', caps); };
    const key = (label2, fn, cls = '') => { const k = el(`div.dlg-key${cls ? '.' + cls.split(' ').join('.') : ''}`, { text: label2 }); k.activate = fn; keys.push(k); grid.append(k); return k; };
    const rows = num ? DIGITS : LETTERS;
    const cols = rows[0].length;
    for (const r of rows) for (const ch of r) { const k = key(ch, () => put(ch)); k.ch = ch; }
    let shiftKey = null;
    if (num) { key('⌫', del, 'wide'); key('Clear', () => { input.value = ''; }, 'wide'); key('Done', done, 'go wide'); }
    else {
      shiftKey = key('⇧ Shift', () => { caps = !caps; paint(); }, 'wide2');
      key('Space', () => put(' '), 'wide4');
      key('⌫', del, 'wide2');
      key('Done', done, 'go wide2');
    }
    grid.style.setProperty('--cols', cols);
    paint();
    input.addEventListener('input', () => { fresh = false; });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); done(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(null); }
    });
    box.classList.add('dlg-wide');
    // A phone types on its own keyboard: a Done button, not the grid of little keys.
    const phoneDone = TOUCH && el('div.dlg-key.go.dlg-done', { text: 'Done', onclick: done });
    box.append(...(title ? [el('div.dlg-title', { text: title })] : []), el('div.dlg-label', { text: label }), input, grid, ...(phoneDone ? [phoneDone] : []),
      el('div.dlg-help', { html: `<b class="btn A">A</b> type &nbsp; <b class="btn X">X</b> delete &nbsp;${num ? '' : ' <b class="btn Y">Y</b> space &nbsp;'} <b class="btn Menu">☰</b> done &nbsp; <b class="btn B">B</b> cancel &nbsp; · keyboard: just type, Enter` }));
    d.extra = (f) => {
      if (f.pressed.X) { uiTick('back'); del(); return true; }
      if (f.pressed.Y && !num) { uiTick('select'); put(' '); return true; }
      if (f.pressed.Menu) { uiTick('select'); done(); return true; }
      return false;
    };
    d.start = () => {
      // Custom grid nav: rows of `cols` keys, then the wide keys along the bottom.
      d.nav.set(keys, { spatial: true, onBack: () => close(null) });
      // A keyboard user can type straight away; the game's key controls ignore a focused text box.
      setTimeout(() => { if (matchMedia?.('(pointer: fine)').matches) { input.focus({ preventScroll: true }); input.select(); } }, 0);
    };
  });
}
