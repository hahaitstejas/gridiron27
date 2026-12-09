// Frames of the scoring bottom-third's slide in / hold / wipe out. Usage: node tools/shots/td-film.mjs [outDir]
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.argv[2] || '/tmp/g27td') + '/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false })));
await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5 }, { seed: 7, speed: 4 }));
for (let i = 0; i < 3000; i++) { await pg.waitForTimeout(100); if (await pg.evaluate(() => __g27.session.state === 'presnap' && __g27.session.match.phase === 'scrimmage')) break; }
await pg.evaluate(() => { __g27.speed = 0; });
// slow every CSS animation 10x (the software renderer is too slow to film the real speed)
await pg.evaluate(() => { const s = __g27.session; __g27.hud.tdGraphic(s.teams[1], s.teams[1].roster.find((q) => q.pos === 'HB'), 'TOUCHDOWN'); window.__slow = () => document.getAnimations().forEach((a) => { a.playbackRate = 0.1; }); __slow(); clearTimeout(__g27.hud._tgA); clearTimeout(__g27.hud._tgB); });
const t0 = Date.now();
for (const t of [0.1, 0.25, 0.5, 1.4, 3.7, 3.95]) {
  // the hold / wipe timers are real setTimeouts: trigger the wipe by hand at the slowed time
  while (Date.now() - t0 < t * 10000) await pg.waitForTimeout(50);
  if (t >= 3.7 && !(await pg.evaluate(() => document.querySelector('#tdgfx').classList.contains('out')))) await pg.evaluate(() => { clearTimeout(__g27.hud._tgA); clearTimeout(__g27.hud._tgB); document.querySelector('#tdgfx').classList.add('out'); __slow(); clearTimeout(__g27.hud._tgA); clearTimeout(__g27.hud._tgB); });
  await pg.screenshot({ path: `${out}film-${t.toFixed(2)}.png`, clip: { x: 0, y: 420, width: 1280, height: 300 } });
}
await b.close();
