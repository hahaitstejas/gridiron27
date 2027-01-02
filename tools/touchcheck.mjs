#!/usr/bin/env node
// Every phone control, pressed with real touches in a live play: fails when one does nothing, is covered by something
// else, or lands on the wrong thing. Chromium phone emulation, not a real iPhone.
//   node tools/touchcheck.mjs [baseUrl] [folder for screenshots]     (dev server running)
// HOMESCREEN=1: the size of the Home Screen icon (no browser bars, notch and home bar kept clear). ONLY=<regex> for some scenes.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const base = process.argv[2] || 'http://localhost:5173/';
const shots = process.argv[3];
const bad = [], seen = new Set();

const browser = await chromium.launch();
const full = !!process.env.HOMESCREEN;
const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'], deviceScaleFactor: 1, ...(full && { viewport: { width: 844, height: 390 } }) });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
page.on('pageerror', (e) => bad.push(`page error: ${e.message}`));
await page.addInitScript(() => { localStorage.setItem('g27.settings', JSON.stringify({ toured: true })); localStorage.setItem('g27.notme', '1'); });
await page.goto(base);
await page.waitForFunction(() => window.__g27, null, { timeout: 150000 });
await page.evaluate(async () => {
  const g = window.__g27, r = g.renderer;
  r.draw = (c, dt) => r.rig.glide(dt); // 1 fps drawing would starve the input
  window.__pb = await import('/src/data/playbook.js');
});
const cdp = await ctx.newCDPSession(page);
if (full) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 47, right: 47, bottom: 21 } }).catch((e) => console.log(`no safe-area emulation: ${e.message}`));

// ---- fingers ----
const fingers = new Map();
const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.values()] });
const down = async (id, x, y) => { fingers.set(id, { id, x, y }); await send('touchStart'); };
const slide = async (id, x, y) => { fingers.set(id, { id, x, y }); await send('touchMove'); };
// touchEnd names the finger that lifts, not the ones that stay.
const up = async (id) => { const p = fingers.get(id); fingers.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: p ? [p] : [] }); };
const sleep = (ms) => page.waitForTimeout(ms);
/** Centre of a control, and whether a finger there really reaches it. */
const spot = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return { why: 'missing' };
  const r = el.getBoundingClientRect();
  if (!r.width || getComputedStyle(el).visibility === 'hidden') return { why: 'not shown' };
  const x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
  return el === top || el.contains(top) ? { x, y } : { why: `covered by ${top?.id || top?.className}`, x, y };
}, sel);
async function tap(sel, ms = 60, id = 9) {
  const p = await spot(sel);
  if (p.why) return p.why;
  await down(id, p.x, p.y); await sleep(ms); await up(id);
  return null;
}
async function swipe(x, y, dx, dy, ms = 90, id = 9) {
  await down(id, x, y);
  for (let k = 1; k <= 5; k++) { await sleep(ms / 5); await slide(id, x + dx * k / 5, y + dy * k / 5); }
  await sleep(120); await up(id);
}

// ---- the game ----
const ev = (fn, arg) => page.evaluate(fn, arg);
const until = (fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 30 }).then(() => true, () => false);
/** A practice snap: `side` offense / defense, `play` picks the call. Events and input are recorded from here on. */
async function start({ side = 'offense', play = 'pass', yardLine = 30, down = 1, special = null, settings = {} } = {}) {
  fingers.clear(); await send('touchCancel').catch(() => {});
  await ev(([side, yardLine, settings, down]) => {
    const g = window.__g27;
    g.speed = 1;
    Object.assign(g.prefs, { dragThrow: false, snapHints: 9 }, settings);
    g.startGame({ ...g.prefs, side: 'home' }, { practice: { side, yardLine, down, toGo: 10, after: 'reset' }, seed: 5, noIntro: true });
    const s = g.session, t = s.tick.bind(s);
    window.__ev = [];
    s.tick = (dt, inp) => { t(dt, inp); window.__ev.push(...s.events.map((e) => ({ ...e })), ...(s.sim?.events || []).map((e) => ({ ...e }))); };
    if (!g.input.__consume) { g.input.__consume = g.input.consume.bind(g.input); g.input.consume = () => { for (const [k, v] of Object.entries(g.input.frame.flick)) if (v) window.__in.push(k); for (const [k, v] of Object.entries(g.input.frame.pressed)) if (v) window.__in.push(k); g.input.__consume(); }; }
    window.__in = [];
  }, [side, yardLine, settings, down]);
  const ok = await until(([play, side, special]) => {
    const g = window.__g27, s = g.session;
    if (g.app !== 'game') return false;
    if (s.needsHumanCall) {
      const list = side === 'offense' ? window.__pb.listOffPlays() : window.__pb.listDefPlays();
      s.humanChoose(special ? window.__pb.getOffPlay(special) : side === 'offense' ? list.find((p) => p.type === play) : list.find((p) => p.coverage === 'man'));
    }
    return s.state === 'presnap' && s.sim?.state === 'presnap' && s.presnapT > 2.5;
  }, [play, side, special]);
  if (!ok) throw new Error(`could not reach a ${side} ${play} snap: ` + await ev(() => { const g = window.__g27, s = g.session; return JSON.stringify([g.app, s?.state, s?.needsHumanCall, s?.sim?.state, s?.presnapT, s?.offTeam, s?.humanTeam, document.querySelector("#screen")?.className]); }));
  await sleep(150);
}
const got = (type) => ev((t) => window.__ev.some((e) => e.type === t), type);
const clear = () => ev(() => { window.__ev = []; window.__in = []; });
function check(name, ok, why = '') {
  seen.add(name);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${why ? `: ${why}` : ''}`);
  if (!ok) bad.push(`${name}${why ? `: ${why}` : ''}`);
}
const shot = (name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
/** Controls on screen that sit on each other. */
const overlaps = () => ev(() => {
  const els = [...document.querySelectorAll('#touch > div, #touch .t-quick > div, #back-btn, #kickchip, #hud button, #hud .chip')].filter((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width && c.visibility !== 'hidden' && c.pointerEvents !== 'none' && !e.matches('.t-hint, .t-pre'); });
  const out = [];
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    const round = (e) => parseFloat(getComputedStyle(e).borderRadius) >= 50, c = (r) => [r.x + r.width / 2, r.y + r.height / 2];
    if (round(els[i]) && round(els[j]) && Math.hypot(c(a)[0] - c(b)[0], c(a)[1] - c(b)[1]) > (a.width + b.width) / 2) continue; // boxes touch, circles don't
    if (w > 6 && h > 6 && !els[i].contains(els[j])) out.push(`${els[i].className || els[i].id} + ${els[j].className || els[j].id} (${Math.round(w)}x${Math.round(h)})`);
  }
  return out;
});
export const T = { page, ev, until, start, tap, swipe, down, slide, up, sleep, spot, got, clear, check, shot, overlaps };

const only = process.env.ONLY && new RegExp(process.env.ONLY);
const { default: scenes } = await import('./touchcheck-scenes.mjs');
for (const [name, fn] of scenes) {
  if (only && !only.test(name)) continue;
  // A busy machine can miss one swipe: a scene with a failure runs again, and only what fails twice counts.
  for (let go = 1, had = bad.length; go <= 2; go++) {
    console.log(`--- ${name}${go > 1 ? ' (again)' : ''}`);
    bad.length = had;
    try { await fn(T); } catch (e) { check(name, false, e.message.split('\n')[0]); }
    if (bad.length === had) break;
  }
}
await browser.close();
console.log(bad.length ? `\n${bad.length} FAILED\n${bad.join('\n')}` : `\nall ${seen.size} phone controls work`);
process.exit(bad.length ? 1 : 0);
