#!/usr/bin/env node
// Browser smoke test (optional, needs Playwright: `npm i -D playwright && npx playwright install chromium`).
// Drives the menus, plays a stretch of a human game, opens the pause menu, and runs a full CPU-vs-CPU
// game with 1-minute quarters. Fails on console errors.
//   node tools/smoke.mjs [baseUrl] [outDir]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Playwright not installed; skipping smoke test.'); process.exit(0); }

const base = process.argv[2] || 'http://localhost:5173/';
const out = process.argv[3] || 'test-output';
const fs = await import('fs');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${query}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${query}: ${e.message}`));
  await page.goto(base + query);
  await page.waitForFunction(() => window.__g27, null, { timeout: 120000 }); // boot can take several seconds on a loaded machine
  await page.waitForTimeout(1500);
  return page;
}
const state = (page) => page.evaluate(() => {
  const s = window.__g27.session;
  if (!s) return { app: window.__g27.app };
  const m = s.match;
  return { app: window.__g27.app, state: s.state, side: s.humanSide, needs: s.needsHumanCall, phase: m.phase, q: m.quarter, clock: Math.round(m.clock), score: m.score.join('-'), plays: s.plays, meter: s.sim?.meter?.phase };
});

// 1) Menus -> Play Now -> a stretch of a human game.
let page = await open('');
// A first visit goes straight from the title into a real drive. Then go the long way round, as somebody who has been here.
await page.keyboard.press('Enter'); await page.waitForTimeout(4000); // title
const first = await page.evaluate(() => { const x = window.__g27.session; return x && !x.drill ? x.state : x?.drill?.id ?? null; });
console.log('first visit:', first);
if (!['playcall', 'presnap'].includes(first)) errors.push('a first visit did not start the first drive');
if (first === 'playcall') { await page.keyboard.press('Space'); await page.waitForTimeout(2500); }
await page.screenshot({ path: `${out}/first-visit.png` });
if (!(await page.locator('#hint .snapbtn').count())) errors.push('the first drive does not say how to snap');
await page.evaluate(() => localStorage.setItem(Object.keys(localStorage).find((k) => /settings|prefs/i.test(k)), JSON.stringify({ toured: true })));
await page.close();
page = await open('');
await page.keyboard.press('Enter'); await page.waitForTimeout(1500); // title
await page.keyboard.press('KeyK'); await page.waitForTimeout(800); // keyboard + mouse
await page.screenshot({ path: `${out}/menu.png` });
await page.keyboard.press('KeyK'); await page.waitForTimeout(800); // menu music
await page.keyboard.press('KeyK'); await page.waitForTimeout(1800); // Play Now (Team Select is slow to build under software GL)
await page.screenshot({ path: `${out}/setup.png` });
// Team Select (side menu → READY) → Game Settings (Start Game). Software GL is slow: keep pressing A until the game starts.
for (let i = 0; i < 8 && (await state(page)).app === 'menu'; i++) { await page.keyboard.press('KeyK'); await page.waitForTimeout(1100); }
await page.screenshot({ path: `${out}/intro.png` });
for (let i = 0; i < 10 && ['intro', 'toss'].includes((await state(page)).app); i++) { await page.keyboard.press('KeyK'); await page.waitForTimeout(600); } // skip the pregame intro and the coin toss
for (let i = 0; i < 40; i++) {
  const s = await state(page);
  if (s.app !== 'game') break;
  if (s.needs) { await page.keyboard.press('KeyK'); await page.waitForTimeout(400); continue; }
  if (s.state === 'presnap' && s.side === 'offense') {
    await page.keyboard.press('KeyK'); // snap (or start the kick meter)
    if (s.meter !== undefined) {
      await page.waitForFunction(() => window.__g27.session.sim?.meter?.value > 0.85 || window.__g27.session.state !== 'live', null, { timeout: 20000 }).catch(() => {});
      await page.keyboard.press('KeyK');
      await page.waitForTimeout(250);
      await page.keyboard.press('KeyK');
    } else {
      await page.waitForTimeout(1500);
      await page.keyboard.down('KeyL'); await page.waitForTimeout(250); await page.keyboard.up('KeyL'); // throw to B (L) on pass plays
    }
  }
  await page.waitForTimeout(1200);
  if (i === 12) await page.screenshot({ path: `${out}/game.png` });
}
console.log('human game:', JSON.stringify(await state(page)));
// Pause menu (close an automatic replay first: Menu there just ends the replay).
// An automatic replay can start at any moment (Menu then only ends it), so press until the pause menu is up.
for (let i = 0; i < 4 && (await state(page)).app !== 'paused'; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(500); }
const paused = await state(page);
await page.screenshot({ path: `${out}/pause.png` });
await page.keyboard.press('KeyL');
await page.waitForFunction(() => window.__g27.app !== 'paused', null, { timeout: 5000 }).catch(() => {});
const resumed = await state(page);
console.log('pause:', paused.app, '-> resume:', resumed.app);
if (paused.app !== 'paused' || resumed.app !== 'game') errors.push('pause menu did not open/resume');
await page.close();

// 2) Full CPU-vs-CPU game with 1-minute quarters at 10x.
page = await open('?auto&speed=10&q=1&seed=11');
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(5000);
  const s = await state(page);
  if (s.app === 'over') break;
}
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/final.png` });
console.log('auto game:', JSON.stringify(await state(page)));
await page.close();

// 3) Other menus (Z7): drills, scenarios, franchise, league editor; each opened straight through the dev hooks, then a screenshot.
page = await open('');
await page.keyboard.press('Enter'); await page.waitForTimeout(600);
for (const [name, fn] of [['drills', 'g.showDrills(g.prefs)'], ['scenarios', 'g.showScenarios(g.prefs)'], ['franchise', 'g.franchiseUI.open()'], ['league', 'g.league.menu()']]) {
  await page.evaluate((f) => { const g = window.__g27; return new Function('g', `return ${f}`)(g); }, fn).catch((e) => errors.push(`${name}: ${e.message}`));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/menu-${name}.png` });
  await page.evaluate(() => window.__g27.toMenu());
  await page.waitForTimeout(500);
}
console.log('menus: drills, scenarios, franchise, league opened');
await browser.close();
if (errors.length) { console.log('ERRORS:\n' + errors.slice(0, 20).join('\n')); process.exit(1); }
console.log('No console errors.');
