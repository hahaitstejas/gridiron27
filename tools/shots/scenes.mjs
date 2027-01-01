// The sideline scenes on film, through the real camera: one row of moments per scene.
//   node tools/shots/scenes.mjs [out.png] [--only <regex>] [--team 0|1] [--n 5] [--w 420] [--time night]     (dev server; URL env to change)
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { toLineup } from './ready.mjs';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg('--n', 5), W = +arg('--w', 420), H = Math.round(W * 0.56), ONLY = new RegExp(arg('--only', '.')), team = +arg('--team', 0);
const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/tmp/g27scenes.png', dir = mkdtempSync('/tmp/scenes-');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: W, height: H } });
let bad = 0;
pg.on('pageerror', (e) => { bad++; console.log('PAGEERR', e.message); });
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ controls: 'pad', graphics: 'high', intro: false, stats: false, autoReplay: false })));
await toLineup(pg, { time: arg('--time', 'day') });
const kinds = await pg.evaluate(async () => {
  const s = __g27.session, r = __g27.renderer, L = (window.__lab = {});
  s.tick = () => {}; s.state = 'film'; // (main.js ends a scene at the line)
  L.args = await new Promise((ok) => { const f = r.render; r.render = function (...a) { r.render = () => {}; L.render = f.bind(r); ok(a); }; });
  L.sim = await new Promise((ok) => { const f = r.drawSim; r.drawSim = function (...a) { r.drawSim = () => {}; L.drawSim = f.bind(r); ok(a); }; });
  L.draw = r.draw; r.draw = () => {}; L.time = L.sim[2];
  document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas')) e.style.visibility = 'hidden'; });
  return Object.keys((await import('/src/render/sceneLibrary.js')).SCENES);
});
let f = 0, row = 0;
for (const kind of kinds.filter((k) => ONLY.test(k))) {
  await pg.evaluate(([team, kind, n]) => __g27.renderer.sceneShot(team, kind, n, 3.2), [team, kind, row++]);
  for (let k = 0; k < N; k++) {
    await pg.evaluate((n) => { const L = __lab, r = __g27.renderer; for (let k = 0; k < n; k++) { L.time += 1 / 60; r._whip = 0; r._fx = null; r.draw = k === n - 1 ? L.draw : (c, dt) => r.rig.glide(dt); L.drawSim(__g27.session.sim, 1, L.time, ...L.sim.slice(3)); L.render(1 / 60, ...L.args.slice(1)); } r.draw = () => {}; }, k ? Math.round(180 / N) : 150);
    await pg.waitForTimeout(60);
    await pg.screenshot({ path: `${dir}/${String(f++).padStart(3, '0')}.png` });
  }
  console.log(kind);
}
await b.close();
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${dir}/%03d.png`, '-vf', `tile=${N}x${f / N}`, '-frames:v', '1', out]);
rmSync(dir, { recursive: true });
process.exit(bad ? 1 : 0);
