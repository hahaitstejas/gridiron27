// node tools/shots/playart-grow.mjs [side=offense|defense] : a practice snap at the line, hold RT (P) and photograph the
// play art growing in (plan C8) at a few moments. Env OUT (dir).
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.env.OUT || '/tmp/g27shots') + '/';
const side = process.argv[2] || 'offense';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false, time: 'day', weather: 'clear', stats: false })));
await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(3500);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(600);
await pg.evaluate((side) => __g27.startGame({ ...__g27.prefs, side: 'home', home: 0, away: 5 }, { practice: { side, yardLine: 35, down: 1, toGo: 10, after: 'reset' }, noIntro: true }), side);
// Pick the first play on the call screen, then wait at the line.
for (let i = 0; i < 60; i++) {
  const st = await pg.evaluate(() => __g27.session?.state);
  if (st === 'presnap') break;
  if (st === 'playcall') await pg.keyboard.press('k');
  await pg.waitForTimeout(500);
}
await pg.waitForTimeout(2600); // line-up window
await pg.evaluate(() => { __g27.speed = 0.15; });
await pg.keyboard.down('p');
for (const [k, ms] of [[0, 120], [1, 250], [2, 500], [3, 2500]]) {
  await pg.waitForTimeout(ms);
  await pg.screenshot({ path: `${out}art_${side}_${k}.png` });
}
await pg.keyboard.up('p');
await b.close();
