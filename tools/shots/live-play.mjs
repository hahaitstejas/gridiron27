// A CPU game from the broadcast camera: one frame at the line and frames 0.8 / 1.8 / 2.8 s after the snap of the Nth scrimmage play.
// node tools/shots/live-play.mjs <outdir> [nth=2]   env SEED, TIME (day|dusk|night), HUD=1 to keep the HUD
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const out = process.argv[2] || '/tmp/g27shots', nth = +(process.argv[3] || 2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('pageerror', (e) => console.log('ERR', e.message));
const time = process.env.TIME || 'day';
await pg.addInitScript((t) => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'high', intro: false, time: t, weather: 'clear' })), time);
await pg.goto('http://localhost:5173/'); await pg.waitForFunction(() => window.__g27?.startGame, null, { timeout: 60000 }); await pg.waitForTimeout(1500);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(([t, seed]) => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: t, weather: 'clear' }, { seed, speed: 3 }), [time, +(process.env.SEED || 7)]);
if (!process.env.HUD) await pg.addStyleTag({ content: '#hud{visibility:hidden}' });
let seen = 0, last = null;
for (let i = 0; i < 6000; i++) {
  await pg.waitForTimeout(50);
  const st = await pg.evaluate(() => { const s = __g27.session; return s?.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap' ? s.sim.id ?? s.match.playLog?.length : null; });
  if (st != null && st !== last) { last = st; if (++seen >= nth) break; }
}
await pg.evaluate(() => { __g27.speed = 1; });
await pg.waitForTimeout(2500); await pg.screenshot({ path: `${out}/0-line.png` });
for (let i = 0; i < 400; i++) { await pg.waitForTimeout(25); if (await pg.evaluate(() => __g27.session.sim?.state === 'live')) break; }
const t0 = await pg.evaluate(() => __g27.session.sim.t);
for (const dt of [0.8, 1.8, 2.8]) {
  for (let i = 0; i < 400; i++) { await pg.waitForTimeout(20); if (await pg.evaluate((x) => __g27.session.sim.t >= x, t0 + dt)) break; }
  await pg.evaluate(() => { __g27.speed = 0; }); await pg.waitForTimeout(700);
  await pg.screenshot({ path: `${out}/${dt}.png` }); await pg.evaluate(() => { __g27.speed = 1; });
}
await b.close();
