// node tools/shots/tackle-gap.mjs [plays=60] [--seed 3]    (dev server on :5173; URL env to change)
// Real tackles of a CPU game, as drawn: how much air is between the runner and the nearest tackler on the tick he starts to go down (`down`)
// and at the closest in the 0.3 s after it (`best`), yd, by tackle style; `air` = share with more than 0.12 yd left on the first tick.
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PLAYS = +(process.argv[2] > 0 ? process.argv[2] : 60), SEED = +arg('--seed', 3);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 64, height: 48 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ controls: 'pad', graphics: 'medium', intro: false, stats: false, autoReplay: false })));
await pg.goto(process.env.URL || 'http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate((seed) => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed, speed: 1 }), SEED);
await pg.waitForFunction(() => __g27.session?.sim, null, { timeout: 60000 });
await pg.evaluate(async () => {
  const L = (window.__lab = { ...(await import('/src/render/bodyLines.js')), ...(await import('/src/render/body.js')) }), s = __g27.session, r = __g27.renderer;
  L.tick = s.tick.bind(s); s.tick = () => {}; r.draw = () => {}; L.draw = r.drawSim.bind(r); r.drawSim = () => {};
  document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas')) e.style.visibility = 'hidden'; });
  L.rows = []; L.time = 100; L.n = 0; L.play = 0; L.was = null; L.LIMBS = L.limbsOf(L.BIND, L.BONE);
  /** One sim tick; drawn (bones only) once somebody is near the runner. Returns the tackle that just started, if one did. */
  L.step = () => {
    const T = r.players; L.tick(1 / 60, null); L.n++;
    const sim = s.sim; if (!sim || (sim.state !== 'live' && sim.state !== 'dead')) { L.cur = null; return null; }
    if (sim !== L.was) { L.was = sim; L.play++; L.cur = null; L.seen = null; }
    const c = sim.players[sim.ball.carrier] || L.cur?.c;
    L.time += 1 / 60;
    if (!c || (!L.cur && !sim.players.some((d) => d.team !== c.team && Math.hypot(d.x - c.x, d.z - c.z) < 3.5))) return null;
    L.draw(sim, 1, L.time, null);
    const caps = (p) => L.capsules(T.boneFrames(sim.players.indexOf(p)), L.LIMBS), me = caps(c);
    const gap = () => Math.min(...sim.players.filter((d) => d.team !== c.team && Math.hypot(d.x - c.x, d.z - c.z) < 3).map((d) => L.airGap(me, caps(d))), 9);
    if (L.cur) { const q = L.cur; q.k++; if (q.k <= 18) q.best = Math.min(q.best, gap()); return null; }
    if (c.state === 'tackled' && L.seen !== c && !['slide', 'smother', 'dive', 'kneel'].includes(c.anim)) {
      L.seen = c; const g = gap(), d = sim.players[sim.result?.tackler] || sim.players.filter((q) => q.team !== c.team).sort((x, y) => Math.hypot(x.x - c.x, x.z - c.z) - Math.hypot(y.x - c.x, y.z - c.z))[0];
      L.cur = { c, k: 0, play: L.play, n: L.n, style: c.tstyle || d.tstyle || c.anim, t: d.anim, sim: Math.hypot(d.x - c.x, d.z - c.z), down: g, best: g }; L.rows.push(L.cur); return L.cur;
    }
    return null;
  };
});
for (let i = 0; i < 400; i++) if (await pg.evaluate((n) => { const L = window.__lab, t0 = performance.now(); while (performance.now() - t0 < 1500 && L.play <= n && __g27.session.state !== 'over') L.step(); return L.play > n || __g27.session.state === 'over'; }, PLAYS)) break;
const rows = await pg.evaluate(() => window.__lab.rows.map(({ c, ...q }) => q));
const by = { ALL: rows }; for (const q of rows) (by[q.style] ||= []).push(q);
const mid = (a, k = 0.5) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0;
for (const [k, a] of Object.entries(by)) console.log(`${k.padEnd(10)} n ${String(a.length).padStart(3)}  down ${mid(a.map((q) => q.down)).toFixed(2)} (90%: ${mid(a.map((q) => q.down), 0.9).toFixed(2)})  best ${mid(a.map((q) => q.best)).toFixed(2)} (90%: ${mid(a.map((q) => q.best), 0.9).toFixed(2)})  air ${(100 * a.filter((q) => q.down > 0.12).length / a.length).toFixed(0)}%  never touch ${(100 * a.filter((q) => q.best > 0.05).length / a.length).toFixed(0)}%`);
console.log('worst:', [...rows].sort((x, y) => y.best - x.best).slice(0, 8).map((q) => `play ${q.play} ${q.style}/${q.t} sim ${q.sim.toFixed(2)} down ${q.down.toFixed(2)} best ${q.best.toFixed(2)}`).join(' | '));
await b.close();
