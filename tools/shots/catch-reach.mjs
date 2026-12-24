// node tools/shots/catch-reach.mjs [passes=30] [--seed 3]    (dev server on :5173; URL env to change)
// Passes of a CPU game as drawn (bones only): `out` = how long before the ball the target's hands are out in front of him (s), `hand` = hands
// to the ball as it gets there (yd); for every knocked-down ball: `touch` = the nearest hand of the man who hit it to the drawn ball, and
// `turn` = how much the ball's path changes (deg).
import { createRequire } from 'module';
import { toLineup } from './ready.mjs';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 64, height: 48 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await toLineup(pg, { seed: +arg('--seed', 3) });
await pg.evaluate(() => {
  const s = __g27.session, r = __g27.renderer, L = (window.__lab = { rows: [], knocks: [], time: 100 });
  L.tick = s.tick.bind(s); s.tick = () => {}; r.draw = () => {}; L.draw = r.drawSim.bind(r); r.drawSim = () => {};
  L.step = () => {
    L.tick(1 / 60, null); const sim = s.sim, b = sim?.ball; L.time += 1 / 60;
    if (!sim || sim.isKick || sim.state !== 'live' && sim.state !== 'dead') { L.cur = null; return; }
    if (b.state !== 'air' && !L.cur) return;
    L.draw(sim, 1, L.time, null);
    const P = r.players, bp = r.ball.position, H = (i) => P.hands[i], near = (i) => Math.min(H(i)[0].distanceTo(bp), H(i)[1].distanceTo(bp));
    if (b.state === 'air' && !L.cur && b.intended >= 0 && b.kind !== 'throwaway') L.cur = { sim, i: b.intended, log: [], v: null, lob: b.kind, k: 0 };
    const c = L.cur; if (!c) return;
    const p = sim.players[c.i], sh = [p.x, p.z], ev = sim.events.filter((e) => ['catch', 'interception', 'drop', 'fingertips', 'deflection', 'batted', 'jarred', 'incomplete'].includes(e.type));
    if (!c.end) {
      const h = H(c.i), ahead = Math.max(...h.map((v) => Math.hypot(v.x - sh[0], v.z - sh[1]) + Math.max(0, v.y - 1.6))); // from his middle, or up over his shoulders
      c.log.push(ahead); 
      const kn = ev.find((e) => e.type === 'deflection');
      if (kn) L.knocks.push({ how: ev.map((e) => e.type).join('+'), touch: near(kn.player), v0: c.v, sp: Math.hypot(b.vx, b.vz), turn: Math.abs(Math.atan2(Math.sin(Math.atan2(b.vz, b.vx) - c.v[0]), Math.cos(Math.atan2(b.vz, b.vx) - c.v[0]))) * 57.3, up: b.vy });
      if (ev.length || b.state !== 'air') { c.end = 1; let n = 0; for (let k = c.log.length - 2; k >= 0 && c.log[k] > 0.5; k--) n++; L.rows.push({ how: ev[0]?.type || b.state, out: n / 60, hand: c.last ?? near(c.i), T: c.log.length / 60, d: Math.hypot(p.x - b.x, p.z - b.z) }); }
      c.last = near(c.i); c.v = [Math.atan2(b.vz, b.vx), Math.hypot(b.vx, b.vz)];
    } else if (b.state !== 'air' || ++c.k > 60) L.cur = null;
  };
});
const N = +(process.argv[2] > 0 ? process.argv[2] : 30);
for (let i = 0; i < 60; i++) if (await pg.evaluate((n) => { const L = window.__lab, t0 = performance.now(); while (performance.now() - t0 < 1500 && L.rows.length < n && __g27.session.state !== 'over') L.step(); return L.rows.length >= n || __g27.session.state === 'over'; }, N)) break;
const { rows, knocks } = await pg.evaluate(() => ({ rows: window.__lab.rows, knocks: window.__lab.knocks }));
const mid = (a, k = 0.5) => ([...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0).toFixed(2);
const by = {}; for (const q of rows) (by[q.how] ||= []).push(q);
for (const [k, a] of Object.entries(by)) console.log(`${k.padEnd(13)} n ${String(a.length).padStart(3)}  hands out ${mid(a.map((q) => q.out))} s before (10%: ${mid(a.map((q) => q.out), 0.1)})  hand to ball ${mid(a.map((q) => q.hand))} (90%: ${mid(a.map((q) => q.hand), 0.9)})  flight ${mid(a.map((q) => q.T))}`);
for (const q of knocks) console.log(`  ${q.how.padEnd(32)} touch ${q.touch.toFixed(2)}  turn ${q.turn.toFixed(0)} deg  speed ${q.v0[1].toFixed(0)} -> ${q.sp.toFixed(0)}  up ${q.up.toFixed(1)}`);
await b.close();
