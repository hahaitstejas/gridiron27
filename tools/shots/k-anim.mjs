// node tools/shots/k-anim.mjs <scenario...> : offense animation cues (plan K): pump, scramble, handoff, pitch, protect, switch.
// Env: URL (default http://localhost:5180/), OUT. Each scenario sets up live sim state by hand (session.tick stubbed) and shoots.
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.env.OUT || '/tmp/g27shots') + '/';
const list = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 640, height: 520 } });
pg.on('pageerror', (e) => console.log('ERR', e.message));
pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CON', m.text().slice(0, 300)); });
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'high', intro: false, time: 'day', weather: 'clear' })));
await pg.goto(process.env.URL || 'http://localhost:5180/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed: 7, speed: 4 }));
for (let i = 0; i < 3000; i++) {
  await pg.waitForTimeout(100);
  if (await pg.evaluate(() => { const s = __g27.session; return s.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap'; })) break;
}
await pg.waitForTimeout(1500);
await pg.evaluate(() => { const s = __g27.session; s.tick = () => {}; s.update && (s.update = () => {}); __g27.speed = 1; s.sim.state = 'live'; });
// helpers inside the page
await pg.evaluate(() => {
  window.K = {
    at(slot, x, z, f = 0, team) { const sim = __g27.session.sim; if (f === 0 && sim.dir < 0) f = Math.PI; const p = sim.players.find((q) => q.slot === slot && (team === undefined || q.team === team)); p.x = p.px = x; p.z = p.pz = z; p.vx = p.vz = 0; p.facing = p.pfacing = f; p.state = 'active'; p.anim = 'idle'; p.animT = 0; p.engagement = null; p.move = null; K.pins.push([p, x, z]); return p; },
    pins: [],
    park() { K.pins.length = 0; const sim = __g27.session.sim; sim.dir = 1; sim.players.forEach((q, i) => { q.x = q.px = -40 + (i % 11) * 3; q.z = q.pz = -23 + ((i / 11) | 0) * 2; q.vx = q.vz = 0; q.task = null; q.anim = 'idle'; q.engagement = null; }); },
    cam(p, l) { __g27.renderer.rig.debug = { p, l }; },
  };
  setInterval(() => { for (const [p, x, z] of K.pins) { p.x = p.px = x; p.z = p.pz = z; } }, 4);
});
const SC = {
  // pump: u = progress through the 0.6 s fake
  pump: async (u) => pg.evaluate((u) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const qb = K.at('QB', 0, 20, 0, off); qb.task = { type: 'qb_pass', phase: 'set' };
    sim.ball.state = 'held'; sim.ball.carrier = qb.id; sim.passThrown = false; sim._pumpT = sim.t - u * 0.6; qb.anim = 'throw'; qb.animT = 0.12 + u * 0.6; K.cam([2.2, 1.7, 22.6], [0, 1.4, 20]); }, u),
  scramble: async (close) => pg.evaluate((close) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const qb = K.at('QB', 0, 20, 0, off); qb.task = { type: 'qb_pass', phase: 'scramble' };
    qb.vx = 5.5 * sim.dir; qb.vz = 0; qb.facing = qb.pfacing = sim.dir > 0 ? 0 : Math.PI; qb.anim = 'run'; sim.ball.state = 'held'; sim.ball.carrier = qb.id; sim.passThrown = false; sim.scramble = true; sim.offPlay = { ...sim.offPlay, type: 'pass' };
    const w = K.at('X', 4, 15.2, 0, off); w.task = { type: 'route', drill: true }; w.vx = 1.5; w.facing = w.pfacing = Math.atan2(20 - 15.2, -4); w.anim = 'run'; w.pos = 'WR';
    K.cam(...(close ? [[3.4, 1.7, 22.4], [0.2, 1.4, 20]] : [[-0.4, 2.2, 25.5], [-0.4, 1.3, 17.5]])); }, close),
  handoff: async (d) => pg.evaluate((d) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const qb = K.at('QB', 0, 20, 0, off); qb.task = { type: 'qb_handoff' };
    const rb = K.at('RB', 0.6, 20 - 0.5 - d, 0, off); rb.task = { type: 'run_path' }; sim.handedOff = false; sim.ball.state = 'held'; sim.ball.carrier = qb.id; sim.passThrown = false; sim.offPlay = { ...sim.offPlay, type: 'run' };
    qb.facing = qb.pfacing = Math.atan2(rb.z - qb.z, rb.x - qb.x); qb.anim = 'run'; rb.anim = 'run'; rb.vx = 2; rb.facing = rb.pfacing = 0.3; K.cam([1.5, 2.6, 25], [0.3, 1.2, 19.4]); }, d),
  pitch: async (t) => pg.evaluate((t) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const qb = K.at('QB', 0, 20, 0, off); const rb = K.at('RB', -1.5, 24, 0, off);
    qb.facing = qb.pfacing = 0; sim.ball.state = 'snap'; sim.ball.pitch = true; sim.ball.t = 0.1; sim.ball.T = 0.38; sim.ball.from = { x: 0, y: 1.1, z: 20 }; sim.ball.carrier = rb.id; qb.anim = 'throw'; qb.animT = t; K.cam([2.8, 1.8, 22.8], [0, 1.3, 20.2]); }, t),
  protect: async (near) => pg.evaluate((near) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const rb = K.at('RB', 0, 20, 0, off); rb.vx = 6 * sim.dir; rb.facing = rb.pfacing = sim.dir > 0 ? 0 : Math.PI; rb.anim = 'run'; rb.task = { type: 'carrier' }; rb.ballArm = 1; rb.armLocked = true; sim.ball.state = 'held'; sim.ball.carrier = rb.id; sim.passThrown = false;
    const d = sim.players.find((q) => q.team !== off && q.slot === 'MLB') || sim.players.find((q) => q.team !== off); d.x = d.px = 1.2 * sim.dir * (near ? 1 : 6) + 0; d.z = d.pz = 19.1 - (near ? 0 : 3); d.vx = d.vz = 0; d.state = 'active'; K.pins.push([d, d.x, d.z]); d.anim = 'run'; d.facing = d.pfacing = sim.dir > 0 ? Math.PI : 0; K.cam([2.4, 1.6, 22.6], [0, 1.2, 20]); }, near),
  switch: async (wait) => { await pg.evaluate(() => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const rb = K.at('RB', 0, 20, 0, off); rb.vx = 6 * sim.dir; rb.facing = rb.pfacing = sim.dir > 0 ? 0 : Math.PI; rb.anim = 'run'; rb.task = { type: 'carrier' }; rb.ballArm = 1; rb.armLocked = true; sim.ball.state = 'held'; sim.ball.carrier = rb.id; sim.passThrown = false; K.cam([2.4, 1.6, 22.6], [0, 1.2, 20]); window.__rb = rb; });
    await pg.waitForTimeout(800); await pg.evaluate(() => { __rb.ballArm = -1; }); await pg.waitForTimeout(wait); },
};
for (const item of list) {
  const [name, arg = '0', view = ''] = item.split(':');
  await SC[name](+arg);
  // view: front / back / top = a camera on the QB's side of the ball (x = along the field) instead of the scenario's own
  if (view) await pg.evaluate((v) => { const r = __g27.renderer.rig.debug, l = r.l, D = __g27.session.sim.dir; const P = { front: [l[0] + D * 3.4, 1.7, l[2] + 0.4], back: [l[0] - D * 3.4, 1.7, l[2] + 0.4], top: [l[0] + D * 0.3, 5.2, l[2] + 1.2], side: [l[0] + D * 0.1, 1.5, l[2] + 3.6] }[v]; __g27.renderer.rig.debug = { p: P, l }; }, view);
  await pg.waitForTimeout(name === 'switch' ? 0 : 2400);
  await pg.screenshot({ path: `${out}${name}_${arg}${view ? '_' + view : ''}.png` });
  console.log('shot', name, arg, await pg.evaluate(() => { const P = __g27.renderer.players; const q = __g27.session.sim.players.find((o) => o.slot === 'QB' && o.team === __g27.session.sim.offIdx); return JSON.stringify({ nan: P.nanFixes, qb: [q.x, q.z, q.anim, q.state, q.vx] }); }));
}
await b.close();
