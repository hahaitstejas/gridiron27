// (defense overlay scenes, plan L) based on pose-live.mjs
// node tools/shots/pose-live.mjs <prefix> anim[:t[:slot[:view]]] ... : like poses.mjs, but the game keeps animating (session.tick stubbed,
// sim.state 'live'), so live-only poses and moving hands show; logs each pose's arm / leg angles and the foot bone's spot.
// Env: PROPS (JSON fields set on him, e.g. '{"reachOut":true}'), CARRIER=1 (he has the ball), URL (e.g. http://localhost:5173/?model=a for the old body), OUT, HOLD (ms before the shot), PATCHES=1 (chest / sleeve patches on).
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.env.OUT || '/tmp/g27shots') + '/';
const prefix = process.argv[2] || 'K';
const list = process.argv.slice(3);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 520, height: 520 } });
pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.addInitScript(([pr, ca]) => { window.__props = pr ? JSON.parse(pr) : null; window.__carrier = !!ca; }, [process.env.PROPS || '', process.env.CARRIER || '']);
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'high', intro: false, time: 'day', weather: 'clear' })));
await pg.goto(process.env.URL || 'http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed: 7, speed: 4 }));
for (let i = 0; i < 3000; i++) {
  await pg.waitForTimeout(100);
  if (await pg.evaluate(() => { const s = __g27.session; return s.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap'; })) break;
}
await pg.waitForTimeout(1500);
// PATCHES=1: every uniform gets chest / sleeve patches too (the collar's league logo and the captain's C are always on).
if (process.env.PATCHES) await pg.evaluate(() => { for (const t of __g27.session.teams) for (const k of ['home', 'away', 'alt']) {
  t.uniforms ||= {}; t.uniforms[k] = { ...(t.uniforms[k] || {}), patches: { left_chest: { logo: 'team_logo' }, left_sleeve: { logo: 'team_logo' }, right_sleeve: { logo: 'league_logo' } } }; }
  const pr = __g27.renderer.players; pr.colorsKey = ''; pr._patchKey = null; pr.setColors(__g27.session.sim, __g27.session.teams); });
// SNOW=0..1: snow settled on the players.
if (process.env.SNOW) await pg.evaluate((k) => __g27.renderer.players.setSnow(k), +process.env.SNOW);
// DIRT=0..1 (MUD=1 for mud): uniforms stained as late in a game (grass / mud stain check).
if (process.env.DIRT) await pg.evaluate(([d, m]) => { const pr = __g27.renderer.players; pr.dirt = d; pr.mud = m; pr.colorsKey = ''; pr.setColors(__g27.session.sim, __g27.session.teams); }, [+process.env.DIRT, !!process.env.MUD]);
await pg.evaluate(() => { const s = __g27.session; s.tick = () => {}; s.update && (s.update = () => {}); __g27.speed = 1; s.sim.state = 'live'; });
if (process.env.OPP) await pg.evaluate((o) => { const a = o.split(','); window.__opp = [+a[0], +a[1], a[2]]; }, process.env.OPP);

// Scenes: node tools/shots/l-defense.mjs PREFIX scene[:view] ...   scenes: batted dlhands press hip swat point strip backpedal
const SCENES = {
  dlhands: 'L4', batted: 'L4', press: 'L6', hip: 'L6', backpedal: 'L7', swat: 'L9', point: 'L11', strip: 'L12',
};
for (const item of list) {
  const [scene, view = 'side'] = item.split(':');
  await pg.evaluate(([scene, view]) => {
    const sim = __g27.session.sim, P = sim.players, b = sim.ball;
    const off = P.filter((q) => q.team === sim.offIdx), def = P.filter((q) => q.team !== sim.offIdx);
    for (const q of P) { q.x = q.px = -40 + (q.id % 11) * 3; q.z = q.pz = -20; q.vx = q.vz = 0; q.anim = 'idle'; q.animT = 0; q.state = 'active'; q.engagement = null; q.task = null; q.wrap = null; q.wrapOn = null; }
    const put = (q, x, z, face = 0, anim = 'idle', t = 0) => { q.x = q.px = x; q.z = q.pz = 20 + z; q.facing = q.pfacing = face; q.anim = anim; q.animT = t; q.vx = q.vz = 0; };
    const qb = off.find((q) => q.slot === 'QB') || off[0], wr = off.find((q) => q.slot === 'X') || off[1];
    const dl = def[0], cb = def.find((q) => q.slot === 'LCB') || def[5];
    const air = (x, y, z, t, T) => { Object.assign(b, { state: 'air', x, y, z, px: x, py: y, pz: z, vx: 5, vy: 0, vz: 0, target: { x: x + 10, z: 20 }, T, t, thrower: qb.id, intended: wr.id, resolved: false, batted: false, kind: 'bullet' }); };
    window.__scene = scene; sim.state = 'live'; sim.t = 0.2;
    window.__sc = { qb, wr, dl, cb };
    let cam = { p: [0.01, 1.3, 24.5], l: [0, 1.0, 20] };
    if (scene === 'dlhands' || scene === 'batted') {
      put(qb, -3, 0, 0, 'qb_pass'); put(dl, 0, 0, Math.PI, 'run'); dl.task = { type: 'rush' };
      air(-2, 1.9, 0, 0.12, 1.2);
      if (scene === 'batted') { dl.anim = 'swat'; dl.animT = 0.25; b.batted = true; b.x = b.px = 0.2; b.y = b.py = 2.4; }
      cam = view === 'front' ? { p: [-3, 1.5, 22.8], l: [0, 1.5, 20] } : { p: [-0.1, 1.6, 24.5], l: [0, 1.5, 20] };
    } else if (scene === 'press' || scene === 'hip') {
      sim.defAdj = { ...(sim.defAdj || {}), cover: 'press' };
      put(cb, 0, 0, Math.PI, 'idle'); put(wr, -0.9, 0.2, 0, 'run'); wr.task = { type: 'route' }; cb.task = { type: 'man', target: wr.id }; cb.slot = 'LCB';
      if (scene === 'press') sim.t = 0.2; else { sim.t = 0.9; put(cb, 0, 0, 0, 'run'); put(wr, 0.4, -0.7, 0, 'run'); cb.vx = wr.vx = 8; }
      cam = { p: [-0.1, 1.5, 24.5], l: [-0.4, 1.1, 20] };
      if (view === 'front') cam = { p: [-3.5, 1.6, 22.6], l: [-0.4, 1.1, 20] };
    } else if (scene === 'backpedal') {
      put(qb, -20, 0, 0, 'idle'); put(cb, 0, 0, Math.PI, 'backpedal'); cb.vx = -4; cb.pvx = -4; air(-12, 2, 0, 0.1, 1.5); b.target = { x: 8, z: 22 };
      cam = { p: [0.01, 1.3, 24.5], l: [0, 1.0, 20] };
    } else if (scene === 'swat') {
      put(wr, 0, 0, 0, 'idle'); put(cb, 0.9, 0.3, Math.PI, 'swat', 0.1); air(0.4, 1.9, 0.5, 1.0, 1.1);
      cam = { p: [0.01, 1.4, 24.0], l: [0.4, 1.4, 20] };
    } else if (scene === 'point') {
      const rec = def[0]; put(rec, 0, 0, Math.PI, 'pick', 0.4);
      for (let k = 1; k < 4; k++) put(def[k], 2 + k, (k - 2) * 3, k === 2 ? 0 : 1.2, 'run');
      for (const q of def.slice(1, 4)) __g27.renderer.players.gesture(q.id, 'point', sim, 0, 5, 0);
      cam = view === 'top' ? { p: [3, 14, 20.5], l: [3, 0, 20] } : { p: [3, 2.2, 28], l: [3, 1.2, 20] }; window.__hold = true;
    } else if (scene === 'strip') {
      const c = wr; put(c, 0, 0, 0, 'drive'); put(cb, 0.3, 0.2, 0, 'tackle'); put(dl, 1.1, 0.7, Math.PI * 1.2, 'run');
      b.state = 'held'; b.carrier = c.id; c.wrap = { by: cb.id, t: 0.1, dur: 0.8, dx: 1, dz: 0 }; cb.wrapOn = c.id; cb.state = 'down';
      cam = view === 'front' ? { p: [3.5, 1.4, 21.5], l: [0.5, 1.1, 20.2] } : { p: [0.5, 1.4, 24.0], l: [0.5, 1.0, 20.3] };
    }
    __g27.renderer.rig.debug = cam;
  }, [scene, view]);
  await pg.waitForTimeout(1200);
  await pg.screenshot({ path: `${out}${prefix}_${scene}_${view}.png` });
}
await b.close();
