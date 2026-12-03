// node tools/shots/huddle-break.mjs [frames] [step] : watch a CPU game until a scrimmage play's line-up starts, then photograph
// the huddle break (the clap, players running out to the formation) from above and behind the offense, `step` s apart.
// Env: OUT (dir, default /tmp/g27shots), SEED, Q (extra URL query).
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.env.OUT || '/tmp/g27shots') + '/';
const [frames = '8', step = '0.3'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 960, height: 540 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false, stats: false, replays: false, autoReplay: false })));
await pg.goto('http://localhost:5173/' + (process.env.Q || '')); await pg.waitForTimeout(3500);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(600);
await pg.evaluate((seed) => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5 }, { seed, speed: 1 }), +(process.env.SEED || 7));
// wait for a scrimmage play to go live, slow the game down once it's over, then catch the next line-up from its start
for (let i = 0; i < 6000; i++) {
  await pg.waitForTimeout(80);
  if (await pg.evaluate(() => { const s = __g27.session; return s.state === 'live' && s.match.phase === 'scrimmage' && !s.sim?.isKick; })) break;
}
for (let i = 0; i < 6000; i++) { await pg.waitForTimeout(40); if (await pg.evaluate(() => __g27.session.state !== 'live')) break; }
await pg.evaluate((slow) => { __g27.speed = slow; }, +(process.env.SLOW || 0.12));
for (let i = 0; i < 6000; i++) {
  await pg.waitForTimeout(40);
  if (await pg.evaluate(() => { const s = __g27.session; return s.state === 'presnap' && !s.sim?.isKick; })) break;
}
await pg.evaluate(() => {
  const s = __g27.session, sim = s.sim, r = __g27.renderer.rig;
  const bx = sim.ball.x, bz = sim.ball.z, dir = sim.dir;
  r.debug = { p: [bx - dir * 16, 9, bz + 0.01], l: [bx - dir * 2, 0, bz] };
});
for (let f = 0; f < +frames; f++) {
  await pg.screenshot({ path: `${out}brk_${String(f).padStart(2, '0')}.png` });
  console.log(f, await pg.evaluate(() => __g27.session.presnapT.toFixed(2)));
  await pg.evaluate((ms) => new Promise((r) => { const t0 = __g27.session.presnapT; const tick = () => (__g27.session.presnapT - t0 >= ms / 1000 || __g27.session.state !== 'presnap' ? r() : setTimeout(tick, 20)); tick(); }), +step * 1000);
}
await b.close();
