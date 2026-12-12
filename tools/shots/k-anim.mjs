// node tools/shots/k-anim.mjs <scenario...> : offense animation cues (plan K): pump, scramble, handoff, pitch, protect, switch,
// fake:u (K1, u 0..1 through the play-action fake) route:d (K7, d = yards before the break, negative = after) stalk (K9) cutback:ms (K10) snap:u (K14, under center)
// shotgun:t (K14) fb (K16) pull:t (K17) double (K18).  Views: front / back / top / side after the arg, e.g. fake:0.3:front.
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
    put(q, d, l, f = 0) { const sim = __g27.session.sim; const w = sim.toWorld(d, l); const face = sim.dir < 0 ? Math.PI : 0; q.x = q.px = w.x; q.z = q.pz = w.z; q.vx = q.vz = 0; q.facing = q.pfacing = f === 0 ? face : f; q.state = 'active'; q.anim = 'idle'; q.animT = 0; q.engagement = null; q.move = null; K.pins.push([q, w.x, w.z]); return q; },
    camL(p, l) { const sim = __g27.session.sim; const a = sim.toWorld(p[0], p[1]), b = sim.toWorld(l[0], l[1]); __g27.renderer.rig.debug = { p: [a.x, p[2], a.z], l: [b.x, l[2], b.z] }; },
  };
  setInterval(() => { for (const [p, x, z] of K.pins) { p.x = p.px = x; p.z = p.pz = z; } }, 4);
});
const SC = {
  // mask:u (W13, u = seconds into the face-mask yank): a defender takes a runner's mask, the runner jolts back
  mask: async (u) => pg.evaluate((u) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (a, l) => sim.toWorld(a, l);
    const rb = sim.players.find((q) => q.team === off && q.slot === 'RB'), d = sim.players.find((q) => q.team !== off && q.slot === 'MLB');
    K.put(rb, 3, 0, 0); K.put(d, 4.2, 0, Math.PI); d.facing = d.pfacing = sim.dir > 0 ? Math.PI : 0; rb.anim = 'run'; d.anim = 'idle'; sim.state = 'live';
    const G = (id, kind, tgt = -1) => { __g27.renderer.players.gesture(id, kind, sim, 0, 99, 0, tgt); __g27.renderer.players.gestures.get(id).t = u + 0.01; };
    G(d.id, 'mask', rb.id); G(rb.id, 'jolt'); K.camL([4.7, 2.4, 1.6], [3.6, 0, 1.4]); }, u),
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
  // ---- plan K, second batch. Local helpers: W(down, lat) = world point in the offense frame, put(player, down, lat, facing).
  fake: async (u) => pg.evaluate((u) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (d, l) => sim.toWorld(d, l);
    const ps = sim.players.filter((q) => q.team === off); const qb = ps.find((q) => q.slot === 'QB'), rb = ps.find((q) => q.slot === 'RB' || q.pos === 'HB');
    K.put(qb, -2.3, -0.1, 0); const f = W(-2.6, 0.8); qb.task = { type: 'qb_pass', phase: 'set', drop: 0, fake: { x: f.x, z: f.z, until: 0.65 } }; qb.anim = 'run';
    K.put(rb, -2.7, 1.0, 0); rb.task = { type: 'pa_fake', to: W(-3.2, 0.2) }; rb.anim = 'run'; rb.vx = 0.3;
    sim.ball.state = 'held'; sim.ball.carrier = qb.id; sim.passThrown = false; sim.t = u * 1.0; sim.offPlay = { ...sim.offPlay, type: 'pass', pa: true };
    K.camL([-0.6, 3.6, 1.8], [-2.5, 0.4, 1.3]); }, u),
  route: async (d) => pg.evaluate((d) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (a, l) => sim.toWorld(a, l);
    const w = sim.players.find((q) => q.team === off && q.slot === 'X'); w.pos = 'WR'; const B = W(8, 9), N = W(8, 2);
    w.task = { type: 'route', name: 'in', pts: [B, N, W(12, 2)], idx: d > 0 ? 0 : 1, end: 'settle' };
    if (d > 0) { K.put(w, 8 - d, 9, 0); w.vx = 1.2 * sim.dir; w.vz = 0; } else { K.put(w, 8, 9 + d, 0); w.vx = 0; w.vz = -1.2; w.facing = w.pfacing = Math.atan2(N.z - B.z, N.x - B.x); }
    w.anim = 'run'; sim.state = 'live'; sim.offPlay = { ...sim.offPlay, type: 'pass' }; sim.ball.state = 'held'; sim.t = 1.5; const lx = d > 0 ? 8 - d : 8, lz = d > 0 ? 9 : 9 + d; K.camL([lx - 3.2, lz + 3.2, 1.8], [lx, lz, 1.2]); }, d),
  stalk: async () => pg.evaluate(() => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (a, l) => sim.toWorld(a, l);
    const ps = sim.players.filter((q) => q.team === off), w = ps.find((q) => q.slot === 'Z'); w.pos = 'WR'; const dfn = sim.players.find((q) => q.team !== off);
    K.put(dfn, 10, 9, Math.PI); dfn.anim = 'run'; K.put(w, 8.6, 10, 0); w.facing = w.pfacing = Math.atan2(dfn.z - w.z, dfn.x - w.x); w.anim = 'shuffle'; w.task = { type: 'stalk', target: dfn.id }; w.vx = 1;
    const c = ps.find((q) => q.slot === 'QB'); K.put(c, 12, 4, 0); sim.ball.state = 'held'; sim.ball.carrier = c.id; sim.offPlay = { ...sim.offPlay, type: 'pass' }; sim.t = 2; K.camL([7.8, 13.5, 1.6], [9.3, 9.5, 1.2]); }),
  fb: async () => pg.evaluate(() => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (a, l) => sim.toWorld(a, l);
    const ps = sim.players.filter((q) => q.team === off), fb = ps.find((q) => q.slot === 'Y' || q.slot === 'TE'), rb = ps.find((q) => q.slot === 'RB' || q.pos === 'HB') || ps[7], dfn = sim.players.find((q) => q.team !== off);
    fb.pos = 'FB'; K.put(dfn, 3.5, 1.4, Math.PI); dfn.anim = 'run'; K.put(fb, 1.6, 0.4, 0); fb.facing = fb.pfacing = Math.atan2(dfn.z - fb.z, dfn.x - fb.x); fb.anim = 'run'; fb.vx = 5 * sim.dir; fb.task = { type: 'run_block', target: dfn.id };
    K.put(rb, -2.8, 0.2, 0); rb.anim = 'run'; sim.ball.state = 'held'; sim.ball.carrier = rb.id; sim.offPlay = { ...sim.offPlay, type: 'run' }; sim.t = 0.8; K.camL([2.0, 6.0, 1.8], [2.0, 0.6, 1.1]); }),
  pull: async (t) => pg.evaluate((t) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (a, l) => sim.toWorld(a, l);
    const g = sim.players.find((q) => q.team === off && q.slot === 'RG'); K.put(g, -0.3, 2 - t * 4, 0); g.facing = g.pfacing = Math.PI / 2 * -1; g.vx = 0; g.vz = -6; g.anim = 'run'; g.task = { type: 'run_block', pull: true, pullPt: W(-1.2, -3) };
    g.cycle = 1.3; sim.ball.state = 'held'; sim.offPlay = { ...sim.offPlay, type: 'run', run: { ...(sim.offPlay.run || {}), pull: ['RG'], aim: [1, -3] } }; sim.t = 0.1 + t * 0.9; K.camL([-3.0, 7.5, 2.2], [-0.3, 0.5, 1.0]); }, t),
  double: async () => pg.evaluate(() => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (a, l) => sim.toWorld(a, l);
    const ol = sim.players.filter((q) => q.team === off && ['LG', 'C'].includes(q.slot)), dfn = sim.players.find((q) => q.team !== off && q.slot === 'MLB') || sim.players.find((q) => q.team !== off);
    K.put(dfn, 1.0, 0, Math.PI); dfn.anim = 'block'; K.put(ol[0], 0.1, -0.5, 0); K.put(ol[1], 0.1, 1.3, 0);
    const e = { b: ol[0], d: dfn, t: 1, mode: 'run', helpers: [ol[1]], bal: 0 }; ol[0].engagement = dfn.engagement = ol[1].engagement = e; for (const q of [ol[0], ol[1]]) q.anim = 'block';
    sim.t = 1; sim.ball.state = 'held'; K.camL([-2.5, 5.5, 2.0], [0.5, 0.4, 1.0]); }),
  snap: async (u) => { await pg.evaluate(() => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (a, l) => sim.toWorld(a, l);
      const c = sim.players.find((q) => q.team === off && q.slot === 'C'), qb = sim.players.find((q) => q.team === off && q.slot === 'QB'); K.put(c, 0, 0, 0); K.put(qb, -0.9, 0, 0); qb.anim = 'run'; qb.task = { type: 'qb_pass', phase: 'set', drop: 3 };
      const w = W(0.3, 0); sim.state = 'presnap'; sim.ball.state = 'presnap'; sim.ball.carrier = c.id; sim.ball.x = w.x; sim.ball.z = w.z; sim.ball.y = 0.12; K.camL([-0.5, 3.4, 1.4], [-0.5, 0.2, 0.9]); });
    await pg.waitForTimeout(400); await pg.evaluate((u) => { const sim = __g27.session.sim; const qb = sim.players.find((q) => q.team === sim.offIdx && q.slot === 'QB'); sim.state = 'live'; sim.ball.state = 'held'; sim.ball.carrier = qb.id; sim.t = u * 0.2; }, u); },
  shotgun: async (t) => pg.evaluate((t) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const W = (a, l) => sim.toWorld(a, l);
    const c = sim.players.find((q) => q.team === off && q.slot === 'C'), qb = sim.players.find((q) => q.team === off && q.slot === 'QB'); K.put(c, 0, 0, 0); K.put(qb, -5, 0, 0); qb.anim = 'run';
    sim.state = 'live'; const a = W(0, 0); sim.ball.state = 'snap'; sim.ball.carrier = qb.id; sim.ball.from = { x: a.x, y: 0.4, z: a.z }; sim.ball.T = 0.4; sim.ball.t = t * 0.4; sim.t = 0.05;
    const k = t, bx = a.x + (qb.x - a.x) * k, bz = a.z + (qb.z - a.z) * k; sim.ball.x = sim.ball.px = bx; sim.ball.z = sim.ball.pz = bz; sim.ball.y = sim.ball.py = 0.4 + 0.5 * k + Math.sin(k * Math.PI) * 0.3; K.camL([-2.5, 3.2, 1.2], [-2.5, 0, 1.0]); }, t),
  // pancake:bal (W2, run block won by the blocker, bal 9) / cutblock (W3: backside blocker dives low)
  pancake: async (bal) => pg.evaluate((bal) => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const g = sim.players.find((q) => q.team === off && q.slot === 'RG'), d = sim.players.find((q) => q.team !== off && q.slot === 'MLB');
    K.put(g, 0.2, 1, 0); K.put(d, 1.1, 1, Math.PI); g.anim = d.anim = 'block'; const e = { b: g, d, helpers: [], mode: 'run', bal: bal || 9, t: 1 }; g.engagement = d.engagement = e; sim.offPlay = { ...sim.offPlay, type: 'run' }; sim.state = 'live'; K.camL([0.65, 5, 1.6], [0.65, 1, 1.0]); }, bal),
  cutblock: async () => pg.evaluate(() => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const g = sim.players.find((q) => q.team === off && q.slot === 'LG'); g.id -= g.id % 3; const d = sim.players.find((q) => q.team !== off && q.slot === 'MLB'), c = sim.players.find((q) => q.team === off && q.slot === 'RB');
    K.put(g, 0.2, 1, 0); K.put(d, 1.1, 1, Math.PI); K.put(c, -3, -5, 0); g.anim = d.anim = 'block'; const e = { b: g, d, helpers: [], mode: 'run', bal: 0, t: 1 }; g.engagement = d.engagement = e; sim.ball.state = 'held'; sim.ball.carrier = c.id; sim.offPlay = { ...sim.offPlay, type: 'run', run: { aim: [1, 4] } }; sim.state = 'live'; K.camL([0.65, 5, 1.6], [0.65, 1, 1.0]); }),
  cutback: async (ms) => { await pg.evaluate(() => { const sim = __g27.session.sim; K.park(); const off = sim.offIdx; const rb = sim.players.find((q) => q.team === off && (q.slot === 'RB' || q.pos === 'HB'));
      K.pins.length = 0; K.put(rb, -2, 3, 0); K.pins.length = 0; rb.pos = 'HB'; rb.anim = 'run'; rb.task = { type: 'carrier' }; rb.ballArm = 1; sim.ball.state = 'held'; sim.ball.carrier = rb.id; sim.offPlay = { ...sim.offPlay, type: 'run' }; sim.state = 'live'; sim.t = 1; window.__rb = rb; window.__cb = 0;
      rb.vx = 7 * sim.dir; rb.vz = 0; K.camL([4, 9, 2.4], [4, 1, 1.0]);
      window.__mv = setInterval(() => { rb.px = rb.x; rb.pz = rb.z; rb.pfacing = rb.facing; rb.x += rb.vx * 0.016; rb.z += rb.vz * 0.016; rb.cycle += 0.016 * (2.2 + 7 * 1.05); rb.facing += (Math.atan2(rb.vz, rb.vx) - rb.facing) * 0.3; window.__cb++; __g27.renderer.rig.debug = { p: [rb.x - 2, 2.4, rb.z + 7], l: [rb.x, 1, rb.z] }; }, 16); });
    await pg.waitForTimeout(700); await pg.evaluate(() => { __rb.vz = -6.5; __rb.vx = 2 * __g27.session.sim.dir; }); await pg.waitForTimeout(ms); },
};
for (const item of list) {
  const [name, arg = '0', view = ''] = item.split(':');
  await SC[name](+arg);
  // view: front / back / top = a camera on the QB's side of the ball (x = along the field) instead of the scenario's own
  if (view) await pg.evaluate((v) => { const r = __g27.renderer.rig.debug, l = r.l, D = __g27.session.sim.dir; const P = { front: [l[0] + D * 3.4, 1.7, l[2] + 0.4], back: [l[0] - D * 3.4, 1.7, l[2] + 0.4], top: [l[0] + D * 0.3, 5.2, l[2] + 1.2], side: [l[0] + D * 0.1, 1.5, l[2] + 3.6] }[v]; __g27.renderer.rig.debug = { p: P, l }; }, view);
  await pg.waitForTimeout(name === 'switch' || name === 'cutback' ? 0 : name === 'snap' ? 120 : 2400);
  await pg.screenshot({ path: `${out}${name}_${arg}${view ? '_' + view : ''}.png` });
  console.log('shot', name, arg, await pg.evaluate(() => { if (window.__rb) console.log('RB', __rb.x.toFixed(1), __rb.z.toFixed(1), __rb.anim); const P = __g27.renderer.players; const q = __g27.session.sim.players.find((o) => o.slot === 'QB' && o.team === __g27.session.sim.offIdx); return JSON.stringify({ rb: window.__rb && [__rb.x, __rb.z, __rb.slot, __rb.team, __rb.anim, __g27.session.sim.offIdx], nan: P.nanFixes, qb: [q.x, q.z, q.anim, q.state, q.vx] }); }));
}
await b.close();
