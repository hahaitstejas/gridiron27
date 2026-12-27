#!/usr/bin/env node
// Walks the phone menus with a finger and fails if a tap does nothing or lands somewhere else.
// Every tab from every other tab, then every card and BACK. Chromium: the finger slides 3-10 px in each tap.
// WebKit (if installed: `playwright install --with-deps webkit`) taps without the slide. Neither is a real iPhone.
//   node tools/menuwalk.mjs [baseUrl]        (dev server running)
import { createRequire } from 'module';
import { existsSync } from 'fs';
const require = createRequire(import.meta.url);
const { chromium, webkit, devices } = require('playwright');
const base = process.argv[2] || 'http://localhost:5173/';
const bad = [];

async function walk(name, type, opts) {
  let browser;
  try { browser = await type.launch(opts); } catch (e) { console.log(`${name}: not installed, skipped`); return; }
  const ctx = await browser.newContext(devices['iPhone 13 landscape']);
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  // A kept game is the longest first tab (the one that once made Quick Play open Online).
  await p.addInitScript(() => {
    localStorage.setItem('g27.settings', JSON.stringify({ toured: true, controls: 'pad' }));
    localStorage.setItem('g27.notme', '1'); // the owner's switch: every mode open, so every screen gets walked
    localStorage.setItem('g27.resume', JSON.stringify({ label: 'Q2', opts: {}, snap: {} }));
  });
  const cdp = name === 'chromium' ? await ctx.newCDPSession(p) : null;
  let n = 0;
  const tap = async (sel, i = 0) => {
    const r = await p.locator(sel).nth(i).boundingBox({ timeout: 8000 }).catch(() => null);
    if (!r) { // the button to tap is not there: say where we are
      bad.push(`${name}: no ${sel} on ${await p.evaluate(() => document.querySelector('#screen')?.className)}`);
      return;
    }
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    // Playwright's WebKit takes screen pixels, the box is in page pixels (the game lays out wider than the phone).
    if (!cdp) { const k = await p.evaluate(() => visualViewport.scale); return p.touchscreen.tap(x * k, y * k); }
    const d = 3 + (n++ % 8);
    const send = (t, pts) => cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: pts });
    await send('touchStart', [{ x, y }]);
    await send('touchMove', [{ x: x + d * 0.7, y: y + d * 0.7 }]);
    await send('touchEnd', []);
  };
  const where = () => p.evaluate(() => {
    const s = document.querySelector('#screen'), on = [...document.querySelectorAll('.mm2-ico')].findIndex((e) => e.classList.contains('on'));
    return { menu: !!s && !s.classList.contains('hidden') && s.dataset.cls === 'mm2-screen', tab: on, html: document.body.innerText };
  });
  const menu = async () => {
    await p.goto(base);
    await p.waitForFunction(() => window.__g27, null, { timeout: 150000 });
    await p.evaluate(() => { const r = window.__g27.renderer; r.draw = (c, dt) => r.rig.glide(dt); }); // no 1 fps drawing
    await p.waitForTimeout(2000);
    await p.touchscreen.tap(400, 300);
    await p.waitForSelector('.mm2-ico');
    await p.waitForTimeout(1000);
  };
  const tabTo = async (z, note) => {
    await tap('.mm2-ico', z);
    await p.waitForTimeout(250);
    const w = await where();
    if (w.tab !== z) bad.push(`${name}: ${note}tap on tab ${z} shows tab ${w.tab}`);
  };

  await menu();
  for (let a = 0; a < 5; a++) for (let z = 0; z < 5; z++) if (a !== z) { await tabTo(a, ''); await tabTo(z, `from ${a}, `); }
  // Turned upright and back.
  const size = p.viewportSize();
  await p.setViewportSize({ width: size.height, height: size.width });
  await p.setViewportSize(size);
  await p.waitForTimeout(500);
  for (const z of [3, 0, 1]) await tabTo(z, 'after turning, ');

  for (let t = 0; t < 5; t++) {
    await tabTo(t, '');
    const labels = await p.locator('.mm2-card .mm2-lbl').allInnerTexts();
    for (const [i, label] of labels.entries()) {
      if (/^resume/i.test(label)) continue; // the made-up kept game cannot be played
      const before = (await where()).html;
      await tap('.mm2-card', i);
      await p.waitForTimeout(1500);
      let w = await where();
      // Daily goes straight onto the field: that tap worked, start over for the next one.
      if (await p.locator('#touch:not(.hidden)').count()) { await menu(); await tabTo(t, ''); continue; }
      if (w.menu && w.html === before) bad.push(`${name}: "${label}" does nothing`);
      for (let k = 0; k < 4 && !w.menu; k++) {
        if (await p.locator('#back-btn:visible').count()) await tap('#back-btn');
        await p.waitForTimeout(800);
        w = await where();
      }
      // A message box over the menu, or a screen BACK cannot leave: report it and start over.
      if (!w.menu) bad.push(`${name}: BACK does not leave "${label}"`);
      if (!w.menu || w.html.length !== before.length) await menu();
      await tabTo(t, `after "${label}", `);
    }
  }
  // A career from nothing to the field, typing a name: the hub's tabs, and a main button on screen at every step.
  const press = async (loc) => {
    await loc.scrollIntoViewIfNeeded();
    const r = await loc.boundingBox();
    const k = cdp ? 1 : await p.evaluate(() => visualViewport.scale);
    await p.touchscreen.tap((r.x + r.width / 2) * k, (r.y + r.height / 2) * k);
    await p.waitForTimeout(1500);
  };
  const mainButton = async (step) => {
    const seen = await p.locator('.start-btn').last().evaluate((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }).catch(() => false);
    if (!seen) bad.push(`${name}: career, ${step}: the main button is not on screen`);
  };
  await menu();
  await tabTo(1, 'career: ');
  await press(p.locator('.mm2-card').first());
  await press(p.getByText('New Career').first());
  await mainButton('new player');
  await press(p.locator('.opt-row').first());
  await p.locator('.dlg-input').fill('Testname');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1500);
  await mainButton('after typing');
  await press(p.locator('.start-btn').first());
  await p.waitForTimeout(3000);
  await mainButton('skill points');
  await press(p.locator('.start-btn').first());
  const tabs = await p.locator('.fh-tab').count();
  for (const i of [...Array(tabs).keys()].reverse()) {
    await press(p.locator('.fh-tab').nth(i));
    const on = await p.evaluate(() => [...document.querySelectorAll('.fh-tab')].findIndex((e) => e.classList.contains('on')));
    if (on !== i) bad.push(`${name}: career hub, tap on tab ${i} shows tab ${on}`);
  }
  await press(p.locator('.fh-tab').first());
  await press(p.getByText('Play Game').first());
  await p.waitForTimeout(6000);
  if (!(await p.locator('#touch:not(.hidden)').count())) bad.push(`${name}: career, Play Game did not start a game`);
  console.log(`${name}: done`);
  await browser.close();
}

await walk('chromium', chromium, existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
await walk('webkit', webkit, {});
console.log(bad.length ? bad.join('\n') : 'every tap did what it should');
process.exit(bad.length ? 1 : 0);
