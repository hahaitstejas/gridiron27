// node tools/shots/huddle.mjs [frames] [step] : the huddle as a player sees it behind the play-call screen. A human game is
// set to a scrimmage down (human offense), one play runs (the CPU QB-less snap: the human holds, gets sacked), and while the
// play-call screen waits the huddle is photographed (menu hidden) every `step` s. Env: OUT, SEED, VIEW (off | def).
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.env.OUT || '/tmp/g27shots') + '/';
const [frames = '6', step = '0.8'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 960, height: 540 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false, stats: false, replays: false, autoReplay: false })));
await pg.goto('http://localhost:5173/'); await pg.evaluate((d) => { window.CAMD = d; }, process.env.CAMD || 5); await pg.waitForTimeout(3500);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(600);
await pg.evaluate((seed) => __g27.startGame({ ...__g27.prefs, side: 'home', quarterMinutes: 5 }, { seed, speed: 1 }), +(process.env.SEED || 7));
await pg.waitForTimeout(1500);
await pg.evaluate(async () => {
  const s = __g27.session, m = s.match;
  Object.assign(m, { phase: 'scrimmage', possession: s.humanTeam, yardLine: 35, down: 1, toGo: 10, firstYL: 45, ballZ: 0 });
  s.enterPlaycall();
  const { listOffPlays } = await import('/src/data/playbook.js');
  s.humanChoose(listOffPlays().find((p) => p.type === 'run'));
});
// snap (A = K) once lined up, then wait for the play to end and the next play call
for (let i = 0; i < 400; i++) {
  await pg.waitForTimeout(100);
  const st = await pg.evaluate(() => __g27.session.state);
  if (st === 'presnap' && i > 30) await pg.keyboard.press('k');
  if (st === 'live') break;
}
for (let i = 0; i < 600; i++) { await pg.waitForTimeout(100); if (await pg.evaluate(() => __g27.session.state === 'playcall')) break; }
await pg.addStyleTag({ content: '#playcall, #playcall2, .pc-screen, #hud .pc2-rail, #quickstart, .quickstart { display: none !important; }' });
await pg.waitForTimeout(+(process.env.WAIT || 0) * 1000);
const view = process.env.VIEW || 'off';
for (let f = 0; f < +frames; f++) {
  await pg.evaluate((view) => {
    const s = __g27.session, m = s.match, sim = s.sim, r = __g27.renderer.rig;
    const disp = __g27.renderer.presentation.disp || [];
    const team = view === 'off' ? m.possession : 1 - m.possession;
    const pts = sim.players.map((p, i) => (p.team === team && disp[i] ? disp[i] : null)).filter(Boolean);
    const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const cx = med(pts.map((d) => d.x)), cz = med(pts.map((d) => d.z));
    const dir = m.dirOf(m.possession) * (view === 'off' ? 1 : -1);
    r.debug = { p: [cx + dir * (+window.CAMD || 6.5), 2.6, cz + 2.2], l: [cx, 0.9, cz] };
  }, view);
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: `${out}hud_${view}_${String(f).padStart(2, '0')}.png` });
  console.log(f, await pg.evaluate(() => __g27.session.state));
  await pg.waitForTimeout(+step * 1000);
}
// BREAK=n: then pick a play and film n frames of the huddle break / line-up in slow motion
if (+process.env.BREAK) {
  await pg.evaluate(async () => {
    const { listOffPlays } = await import('/src/data/playbook.js');
    __g27.session.humanChoose(listOffPlays().find((p) => p.type === 'pass')); __g27.speed = 0.12;
  });
  for (let f = 0; f < +process.env.BREAK; f++) {
    await pg.evaluate(() => {
      const s = __g27.session, m = s.match, r = __g27.renderer.rig;
      const dir = m.dirOf(m.possession), los = m.xOf(m.possession, m.yardLine), z = m.ballZ || 0;
      r.debug = { p: [los - dir * 17, 7, z + 6], l: [los - dir * 3, 0.6, z] };
    });
    await pg.waitForTimeout(300);
    await pg.screenshot({ path: `${out}brk_${String(f).padStart(2, '0')}.png` });
    console.log('break', f, await pg.evaluate(() => [__g27.session.state, (__g27.session.presnapT || 0).toFixed(2)].join(' ')));
    await pg.waitForTimeout(2500);
  }
}
await b.close();
