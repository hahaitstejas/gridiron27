#!/usr/bin/env node
// I5: every home card opened (and one level inside it), then backed out; fails on console errors.
//   node tools/shots/menu-crawl.mjs [baseUrl] [outDir]
// Each card: home -> activate the card -> screenshot -> ▼ ▼ A (one row inside) -> screenshot -> B x4 -> home.
// Uses ?mockOnline so the Online cards have a backend. Dialogs opened by A are closed by B (they start on No / Cancel).
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://localhost:5173/';
const out = process.argv[3] || 'test-output/crawl';
const fs = await import('fs');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
let where = 'boot';
page.on('console', (m) => { if (m.type() === 'error') errors.push(`${where}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`${where}: ${e.message}`));
await page.goto(base + '?mockOnline');
await page.waitForFunction(() => window.__g27, null, { timeout: 120000 });
await page.waitForTimeout(1500);
await page.keyboard.press('Enter'); await page.waitForTimeout(800);

// Card labels per rail mode, read from the live menu.
// Leaving the franchise menu reloads the base league (a page reload): wait for the game to boot again and pass the title.
const home = async () => {
  for (let t = 0; t < 3; t++) {
    try {
      await page.waitForFunction(() => window.__g27, null, { timeout: 120000 });
      await page.evaluate(() => { const g = window.__g27; if (g.dialog.modalOpen()) document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })); g.toMenu(); });
      await page.waitForFunction(() => document.querySelector('.mm2-card') && window.__g27.app === 'menu', null, { timeout: 20000 });
      await page.waitForTimeout(300);
      return;
    } catch { await page.waitForTimeout(1500); await page.keyboard.press('Enter').catch(() => {}); }
  }
  throw new Error('could not get back to the home menu');
};
await home();
const modes = await page.evaluate(() => [...document.querySelectorAll('.mm2-ico')].length);
let n = 0;
for (let r = 0; r < modes; r++) {
  await home();
  let labels = [];
  for (let t = 0; t < 6 && !labels.length; t++) { if (t) { await page.waitForTimeout(800); await home(); }
    labels = await page.evaluate((r) => { const s = window.__g27.screens; s.nav.focus(r); return [...document.querySelectorAll('.mm2-card .mm2-lbl')].map((e) => e.textContent); }, r).catch(() => []); }
  console.log(labels.join(' / '));
  for (const label of labels) {
    if (label === 'Play Now') continue; // covered by tools/smoke.mjs (starts a game)
    await home();
    where = label;
    try {
      await page.evaluate(({ r, label }) => {
        const s = window.__g27.screens; s.nav.focus(r);
        const c = [...document.querySelectorAll('.mm2-card')].find((e) => e.querySelector('.mm2-lbl').textContent === label);
        if (!c) throw new Error('card not found: ' + label);
        c.activate();
      }, { r, label });
      await page.waitForTimeout(1500);
      const slug = label.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      await page.screenshot({ path: `${out}/${slug}.png` });
      if (await page.evaluate(() => window.__g27?.app) === 'menu') {
        where = label + ' > row';
        for (const k of ['ArrowDown', 'ArrowDown', 'KeyK']) { await page.keyboard.press(k); await page.waitForTimeout(400); }
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${out}/${slug}-in.png` });
        for (let i = 0; i < 4; i++) { await page.keyboard.press('KeyL'); await page.waitForTimeout(350); }
      }
    } catch (e) { if (!/context was destroyed|navigation/.test(e.message)) throw e; console.log('  (page reloaded inside ' + label + ')'); }
    n++;
  }
}
await browser.close();
console.log(`cards opened: ${n}`);
if (errors.length) { console.log('ERRORS:\n' + [...new Set(errors)].slice(0, 30).join('\n')); process.exit(1); }
console.log('No console errors.');
