// Films the breakaway camera (main.js `breakaway`, camera.js phase 'breakaway') in a CPU game: runs fast until a ball carrier
// gets 10+ yds past the line, then real speed, and grabs frames while the low chase shot is up.
// Usage: node tools/shots/breakaway-cam.mjs [outDir] [shots]
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.argv[2] || '/tmp/g27bk') + '/', want = Number(process.argv[3] || 4);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'medium', intro: false, autoReplay: false })));
await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 6, time: 'day' }, { seed: 11, speed: 8 }));
let shots = 0;
for (let i = 0; i < 9000 && shots < want; i++) {
  await pg.waitForTimeout(120);
  const st = await pg.evaluate(() => {
    const s = __g27.session, sim = s.sim, cam = __g27.renderer.rig.camera.position;
    const c = sim && sim.state === 'live' && !sim.isKick && sim.ball.state === 'held' && sim.ball.carrier >= 0 ? sim.players[sim.ball.carrier] : null;
    const past = c ? (c.x - sim.losX) * sim.dir : -99;
    if (past > 8) __g27.speed = 1; else if (!sim || sim.state !== 'live' && sim.state !== 'dead') __g27.speed = 8;
    return { low: !!c && cam.y < 3.4, past: past.toFixed(1), y: cam.y.toFixed(2) };
  });
  if (st.low) { await pg.screenshot({ path: `${out}bk-${shots++}.png` }); console.log('shot', shots, 'carrier', st.past, 'yds past the line, camera', st.y, 'up'); await pg.waitForTimeout(500); }
}
console.log('shots', shots, 'errors', errs.slice(0, 3));
await b.close();
