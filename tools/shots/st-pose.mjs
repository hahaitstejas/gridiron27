// node tools/shots/st-pose.mjs <prefix> scenario:value[:view] ... : special-teams poses on a lone player (like pose-live.mjs, the sim frozen).
// Scenarios: snapper:0 (set at the ball) / snapper:0.15 (seconds into the snap), holder:<heldT s>, punter:<heldT s>, kickoff:<yards to the tee>,
// kick:<animT> (the kick pose; KIND=punt|fg|kickoff), fair:0 (fair-catch wave), fist / hands:<seconds> (kicker reactions).
// Env: URL, OUT, HOLD ms. Views: side (default), front, over.
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.env.OUT || '/tmp/g27st') + '/';
const prefix = process.argv[2] || 'S';
const list = process.argv.slice(3);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 520, height: 520 } });
pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'high', intro: false, time: 'day', weather: 'clear' })));
await pg.goto(process.env.URL || 'http://localhost:5190/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed: 7, speed: 4 }));
for (let i = 0; i < 3000; i++) {
  await pg.waitForTimeout(100);
  if (await pg.evaluate(() => { const s = __g27.session; return s.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap'; })) break;
}
await pg.waitForTimeout(1000);
await pg.evaluate(() => { const s = __g27.session; s.tick = () => {}; __g27.speed = 1; });
for (const item of list) {
  const [sc, v = '0', view = 'side'] = item.split(':');
  await pg.evaluate(([sc, v, view, kind]) => {
    const s = __g27.session, sim = s.sim, o = sim.offIdx, V = +v;
    const slotOf = { snapper: 'C', holder: 'H', punter: 'P', kickoff: 'K', kick: 'K', fair: 'WR', fist: 'K', hands: 'K' }[sc];
    for (const q of sim.players) { q.x = q.px = -40; q.z = q.pz = -20; q.vx = q.vz = 0; }
    const pick = (slot) => sim.players.find((q) => q.team === o && (q.slot === slot || q.pos === slot)) || sim.players.find((q) => q.team === o);
    const p = sc === 'fair' ? sim.players.find((q) => q.team !== o) : pick(slotOf);
    p.x = p.px = 0; p.z = p.pz = 20; p.vx = p.vz = 0; p.facing = p.pfacing = 0; p.state = 'active'; p.face = null;
    window.__poseP = p;
    const b = sim.ball; b.px = b.x; b.state = 'held'; b.carrier = p.id; b.y = 0.5;
    sim.kick = null; sim.offPlay = { ...(sim.offPlay || {}), type: 'run' }; sim.state = 'live';
    if (sc === 'snapper') {
      p.slot = 'C'; sim.offPlay.type = 'fg'; sim.state = v === '0' ? 'presnap' : 'live';
      if (V > 0) { b.state = 'snap'; b.from = { x: p.x, y: 0.4, z: p.z }; b.t = V; b.T = 0.42; b.carrier = -1; } else { b.state = 'tee'; b.x = p.x - 0.5; b.z = p.z; }
      p.anim = 'stance3';
    } else if (sc === 'holder') {
      p.slot = 'H'; sim.offPlay.type = 'fg'; sim.kick = { type: 'fg', launched: false, heldT: V }; p.anim = 'idle'; sim.state = 'live';
    } else if (sc === 'punter') {
      sim.offPlay.type = 'punt'; sim.kick = { type: 'punt', launched: false, heldT: V, kickerId: p.id }; p.task = { type: 'kicker' }; p.anim = 'idle';
    } else if (sc === 'kickoff') {
      sim.offPlay.type = 'kickoff'; sim.kick = { type: 'kickoff', launched: false, kickerId: p.id }; p.task = { type: 'kicker' }; b.state = 'tee'; b.carrier = -1; b.x = p.x + V; b.z = p.z; p.anim = 'run'; p.vx = 5.5;
    } else if (sc === 'kick') {
      sim.kick = { type: kind || 'punt', launched: true, kickerId: p.id }; p.anim = 'kick'; p.animT = V; b.carrier = -1; b.state = 'air';
    } else if (sc === 'fair') {
      p.anim = 'fair_catch'; p.animT = 0.3; p.fairCatch = true; b.state = 'kick'; b.carrier = -1; b.x = 12; b.z = 20; b.y = 18; b.t = 0.5; b.T = 3;
    } else if (sc === 'fist' || sc === 'hands') {
      p.anim = 'idle'; sim.kick = { type: 'fg', launched: true, kickerId: p.id }; b.carrier = -1; b.state = 'air'; b.x = 30; b.y = 8; b.z = 20;
      __g27.renderer.players.gesture(p.id, sc, sim, 0, 99); __g27.renderer.players.gestures.get(p.id).t = V + 0.01;
    }
    const r = __g27.renderer.rig;
    r.debug = view === 'front' ? { p: [4.5, 1.2, 20.01], l: [0, 0.95, 20] } : view === 'over' ? { p: [-1.5, 4.5, 24.5], l: [0, 0.8, 20] } : { p: [0.01, 1.2, 24.5], l: [0, 0.95, 20] };
  }, [sc, v, view, process.env.KIND || '']);
  await pg.waitForTimeout(+(process.env.HOLD || 1800));
  await pg.screenshot({ path: `${out}${prefix}_${sc}_${v}_${view}.png` });
}
await b.close();
