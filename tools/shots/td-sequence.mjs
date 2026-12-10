// Films the touchdown sequence in a CPU game: runs fast until a ball carrier nears the goal line, then real speed, and grabs
// frames of the scorer close-up and the crowd cut-away (renderer.crowdShot). Usage: node tools/shots/td-sequence.mjs [outDir]
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.argv[2] || '/tmp/g27td') + '/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'medium', intro: false, autoReplay: false })));
await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 4, time: 'day' }, { seed: Number(new URLSearchParams(location.search).get('s') || 5), speed: 8 }));
let shots = 0, crowdShots = 0, last = '';
for (let i = 0; i < 6000 && crowdShots < 3; i++) {
  await pg.waitForTimeout(150);
  const st = await pg.evaluate(() => {
    const s = __g27.session, sim = s.sim, r = __g27.renderer;
    const c = sim && sim.state === 'live' && sim.ball.carrier >= 0 ? sim.players[sim.ball.carrier] : null;
    const near = c && !sim.isKick ? 50 - c.x * sim.dir : 99;
    if (s.state === 'live' && near < 16) __g27.speed = 1;
    else if (s.state === 'playcall' || s.state === 'presnap') __g27.speed = 8;
    return { state: s.state, crowd: r.boardKind === 'crowd' && r.boardT > 0, cel: !!r.presentation.cel, td: !!document.querySelector('#tdgfx.show') };
  });
  if (st.state === 'post' && st.td && !st.crowd && shots < 2 && st.cel) { await pg.screenshot({ path: `${out}seq-closeup-${shots++}.png` }); }
  if (st.crowd) { await pg.screenshot({ path: `${out}seq-crowd-${crowdShots++}.png` }); }
  const k = JSON.stringify(st); if (k !== last) { last = k; }
}
console.log('closeups', shots, 'crowd', crowdShots, 'errors', errs.slice(0, 3));
await b.close();
