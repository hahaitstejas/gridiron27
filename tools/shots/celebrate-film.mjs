// Every celebration on film, through the real presentation code and camera: one row of moments each.
//   node tools/shots/celebrate-film.mjs [dir] [--only <regex>] [--n 7] [--w 300]     (dev server; URL env to change)
// Writes sheet_<k>.png (6 rows a sheet, names printed in order) and prints for each: when the ball left, how long from the whistle until he's done.
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { mkdirSync, rmSync } from 'fs';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = new RegExp(arg('--only', '.')), N = +arg('--n', 7), W = +arg('--w', 300), H = Math.round(W * 0.7);
const out = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/tmp/g27cel') + '/';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: W, height: H } });
const errors = [];
pg.on('pageerror', (e) => errors.push(e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ controls: 'pad', graphics: 'high', intro: false, stats: false, autoReplay: false })));
await pg.goto(process.env.URL || 'http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed: 7, speed: 4 }));
await pg.waitForFunction(() => { const s = __g27.session; return s?.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap'; }, null, { timeout: 300000 });
const names = await pg.evaluate(async () => {
  const C = await import('/src/render/celebrations.js'), s = __g27.session, r = __g27.renderer, L = (window.__lab = { C });
  s.tick = () => {};
  L.args = await new Promise((ok) => { const f = r.render; r.render = function (...a) { r.render = () => {}; L.render = f.bind(r); ok(a); }; });
  L.sim = await new Promise((ok) => { const f = r.drawSim; r.drawSim = function (...a) { r.drawSim = () => {}; L.drawSim = f.bind(r); ok(a); }; });
  L.draw = r.draw; r.draw = () => {};
  document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas')) e.style.visibility = 'hidden'; });
  const td = [...C.SOLO_CELS, ...C.TEAM_CELS, 'cel_spinball', 'cel_robot'];
  return [...td.map((n) => [n, 'td']), ...C.SACKS.map((n) => [n, 'sack']), ...C.PICKS.map((n) => [n, 'pick'])];
});
const list = names.filter(([n]) => ONLY.test(n));
let row = 0;
for (const [name, kind] of list) {
  const info = await pg.evaluate(([name, kind]) => {
    const L = window.__lab, s = __g27.session, r = __g27.renderer, P = r.presentation, sim = s.sim, m = s.match;
    const dir = m.dirOf(m.possession), off = m.possession;
    s.state = 'presnap'; sim.state = 'presnap'; P.mode = null; P.cel = P.moment = P.spot = P.tdBall = P.tdHand = null;
    const mine = sim.players.filter((p) => p.team === (kind === 'td' ? off : 1 - off)), star = mine.find((p) => (kind === 'sack' ? /DE|DT|LB/ : /HB|WR|CB/).test(p.pos));
    const cx = kind === 'td' ? dir * 52 : 0;
    sim.players.forEach((p, i) => { const a = i * 2.4, q = 3 + (i * 5.3) % 13; Object.assign(p, { x: cx - dir * Math.abs(Math.cos(a)) * q, z: Math.sin(a) * q + 4, vx: 0, vz: 0, state: 'active', anim: 'idle', animT: 0, facing: dir > 0 ? 0 : Math.PI, task: null, engagement: null, wrapOn: null, wrap: null }); p.px = p.x; p.pz = p.z; });
    Object.assign(star, { x: cx, z: 4, px: cx, pz: 4 });
    if (kind === 'sack') Object.assign(star, { state: 'down', anim: 'down' });
    const i = sim.players.indexOf(star);
    Object.assign(sim.ball, { state: 'held', carrier: kind === 'sack' ? sim.players.findIndex((p) => p.pos === 'QB') : i, x: star.x, z: star.z });
    L.step = (n, show) => { for (let k = 0; k < n; k++) { L.time = (L.time ?? L.sim[2]) + 1 / 60; r.draw = show && k === n - 1 ? L.draw : () => {}; L.drawSim(sim, 1, L.time, ...L.sim.slice(3)); L.render(1 / 60, ...L.args.slice(1)); } r.draw = () => {}; };
    L.i = i; L.kind = kind; L.name = name;
    L.step(3);
    sim.state = 'dead'; s.state = 'post';
    if (kind === 'td') P.cel = { idx: i, team: star.team, t: 0, st: 0, style: name, x: star.x, z: star.z, dir };
    else { P.moment = { idx: i, style: name, t: 0 }; P.spotlight(i, 4.2); }
    // run until the act starts
    let n = 0; const on = () => (kind === 'td' ? P.cel?.act != null : P.moment?.t > 0);
    while (!on() && n < 400) { L.step(1); n++; }
    return { wait: n / 60, dur: L.C.CLIPS[name]?.dur || 2.8 };
  }, [name, kind]);
  let ball = null, t = 0;
  for (let k = 0; k < N; k++) {
    const to = info.dur * (k + 0.6) / N;
    const got = await pg.evaluate(([n]) => { const L = window.__lab, P = __g27.renderer.presentation; let rel = null; for (let k = 0; k < n; k++) { L.step(1, k === n - 1); if (rel == null && P.tdBall) rel = k; } return rel; }, [Math.max(1, Math.round((to - t) * 60))]);
    if (ball == null && got != null) ball = t + got / 60;
    t = to;
    await pg.waitForTimeout(60);
    await pg.screenshot({ path: `${out}f_${String((row % 6) * N + k).padStart(3, '0')}.png` });
  }
  console.log(`${Math.floor(row / 6)}.${row % 6} ${name.padEnd(16)} starts ${info.wait.toFixed(1)} s, lasts ${info.dur}${ball != null ? `, ball out ${ball.toFixed(2)}` : ''}`);
  row++;
  if (row % 6 === 0 || row === list.length) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${out}f_%03d.png`, '-vf', `tile=${N}x${((row - 1) % 6) + 1}`, '-frames:v', '1', `${out}sheet_${Math.floor((row - 1) / 6)}.png`]);
    for (let k = 0; k < 6 * N; k++) rmSync(`${out}f_${String(k).padStart(3, '0')}.png`, { force: true });
  }
}
await b.close();
if (errors.length) { console.log('PAGE ERRORS', [...new Set(errors)].slice(0, 5)); process.exit(1); }
