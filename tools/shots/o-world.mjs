// Stadium / world checks (O2 mist, O3 glare, O6 pylons / pads, O7 banners, O16 cloud shadows): node tools/shots/o-world.mjs <outdir> [url]
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const out = process.argv[2] || 'shots-out', url = process.argv[3] || 'http://localhost:5183/?auto&speed=1&q=2&seed=8';
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text()); });
await pg.goto(url); await pg.waitForTimeout(3000);
for (let i = 0; i < 4; i++) { await pg.keyboard.press('k'); await pg.waitForTimeout(700); }
if (!process.env.HUD) await pg.addStyleTag({ content: '#hud{visibility:hidden}' });
const stats = async (tag) => console.log(tag, await pg.evaluate(() => { const r = window.__g27.renderer.renderer.info; return { calls: r.render.calls, tris: r.render.triangles }; }));
const cond = (c) => pg.evaluate((c) => window.__g27.renderer.setConditions(c), c);
const cam = (pos, look) => pg.evaluate(([p, l]) => { const r = window.__g27.renderer; r.rig.debug = { p, l }; }, [pos, look]);
const shot = async (n) => { await pg.waitForTimeout(1200); await pg.screenshot({ path: `${out}/${n}.png` }); await stats(n); };
await stats('baseline-live');
await cam([-20, 9, 30], [0, 0, 0]);
await cond({ type: 'clear', time: 'day', wind: { x: 0, z: 0 } }); await shot('day-clouds-a');
await pg.waitForTimeout(6000); await shot('day-clouds-b');
await cam([-30, 14, 34], [20, 8, -30]);
await cond({ type: 'clear', time: 'night', wind: { x: 0, z: 0 } }); await shot('night-glare-clear');
await cond({ type: 'rain', time: 'night', wind: { x: 1, z: 0 } }); await shot('night-rain-mist');
await cond({ type: 'snow', time: 'night', wind: { x: 1, z: 0 } }); await cam([-12, 3, 30], [20, 1, -10]); await shot('night-snow-mist-low');
await cond({ type: 'clear', time: 'night', wind: { x: 0, z: 0 } }); await cam([56, 2.5, 9], [60, 1.5, 0]); await shot('pylon-post-night');
await cond({ type: 'clear', time: 'day', wind: { x: 0, z: 0 } }); await cam([-10, 2.2, 22], [10, 1.2, -36]); await shot('banners-day');
await pg.addStyleTag({ content: '#hud{visibility:visible}' }); await pg.keyboard.press('`'); await pg.waitForTimeout(1500); await pg.screenshot({ path: `${out}/fps.png` });
console.log('fps overlay:', await pg.evaluate(() => document.getElementById('fps')?.innerText || [...document.querySelectorAll('div')].map((d) => d.innerText).find((t) => /fps/i.test(t || '') && t.length < 120)));
await b.close();
