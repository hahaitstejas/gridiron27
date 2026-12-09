// node tools/shots/pose-live.mjs <prefix> anim[:t[:slot[:view]]] ... : like poses.mjs, but the game keeps animating (session.tick stubbed,
// sim.state 'live'), so live-only poses and moving hands show; logs each pose's arm / leg angles and the foot bone's spot.
// Env: URL (e.g. http://localhost:5173/?model=a for the old body), OUT, HOLD (ms before the shot).
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.env.OUT || '/tmp/g27shots') + '/';
const prefix = process.argv[2] || 'K';
const list = process.argv.slice(3);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 520, height: 520 } });
pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'high', intro: false, time: 'day', weather: 'clear' })));
await pg.goto(process.env.URL || 'http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed: 7, speed: 4 }));
for (let i = 0; i < 3000; i++) {
  await pg.waitForTimeout(100);
  if (await pg.evaluate(() => { const s = __g27.session; return s.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap'; })) break;
}
await pg.waitForTimeout(1500);
await pg.evaluate(() => { const s = __g27.session; s.tick = () => {}; s.update && (s.update = () => {}); __g27.speed = 1; s.sim.state = 'live'; });
for (const item of list) {
  const [anim, t, slot = 'X', view = 'side'] = item.split(':');
  // Put the man alone on an open spot (the other players moved away) so nothing hides him.
  await pg.evaluate(([anim, t, slot, view]) => {
    const sim = __g27.session.sim; const p = sim.players.find((q) => q.slot === slot) || sim.players[0];
    p.x = p.px = 0; p.z = p.pz = 20; p.vx = p.vz = 0; p.facing = p.pfacing = 0;
    p.anim = anim; p.animT = +t || 0; p.state = anim === 'down' ? 'down' : 'active';
    window.__poseP = p;
    const r = __g27.renderer.rig;
    r.debug = view === 'front' ? { p: [4.5, 1.1, 20.01], l: [0, 0.95, 20] } : view === 'back' ? { p: [-4.5, 1.1, 20.01], l: [0, 0.95, 20] } : { p: [0.01, 1.1, 24.5], l: [0, 0.95, 20] };
  }, [anim, t, slot, view]);
  await pg.waitForTimeout(900);
  await pg.evaluate(([anim, t]) => { const p = window.__poseP; p.anim = anim; p.animT = +t || 0; window.__holdT = +t || 0; }, [anim, t]);
  await pg.waitForTimeout(+(process.env.HOLD || 2500));
  console.log(item, await pg.evaluate(() => { const P = __g27.renderer.players; let out = null; P.onFoot = (i, s, foot, p) => { if (p === window.__poseP) { const e = foot.elements; window.__ft = [+(e[12] - p.x).toFixed(3), +e[13].toFixed(3), +(e[14] - p.z).toFixed(3), +p.facing.toFixed(2)]; } }; P.onPose = (i, p, pose) => { if (p === window.__poseP) out = JSON.stringify({ foot: window.__ft, anim: p.anim, arms: pose.arms.map((a) => [a.pitch, a.elbow, a.out].map((v) => +v.toFixed(2))), legs: pose.legs.map((l) => [l.hip, l.knee].map((v) => +v.toFixed(2))), crouch: +pose.crouch.toFixed(2) }); }; return new Promise((r) => setTimeout(() => r(out), 300)); }));
  await pg.screenshot({ path: `${out}${prefix}_${anim}_${t || 0}_${slot}_${view}.png` });
  await pg.evaluate(() => { const p = window.__poseP; p.x = p.px = -40; p.z = p.pz = -20; });
}
await b.close();
