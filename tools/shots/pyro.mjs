// Pyro check (T4-T6): node tools/shots/pyro.mjs <outdir> [url]. Night game, flame cannons at the +x end, then fireworks.
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const out = process.argv[2] || 'shots-out', url = process.argv[3] || 'http://localhost:5173/?auto&speed=1&q=2&seed=8';
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text()); });
await pg.goto(url); await pg.waitForTimeout(3000);
for (let i = 0; i < 4; i++) { await pg.keyboard.press('k'); await pg.waitForTimeout(700); }
await pg.addStyleTag({ content: '#hud{visibility:hidden}' });
const ev = (f, a) => pg.evaluate(f, a);
await ev(() => window.__g27.renderer.setConditions({ type: 'clear', time: 'night', wind: { x: 1.5, z: 0 } }));
await ev(() => { window.__g27.renderer.rig.debug = { p: [20, 10, 30], l: [60, 8, 0] }; });
await pg.waitForTimeout(800);
await ev(() => window.__g27.renderer.pyro.flames(1));
for (const t of [400, 900, 1600, 3500]) { await pg.waitForTimeout(t === 400 ? 400 : t - 400); await pg.screenshot({ path: `${out}/flames-${t}.png` }); }
await ev(() => { window.__g27.renderer.rig.debug = { p: [60, 42, 59], l: [0, 2, 0] }; window.__g27.renderer.pyro.fireworks(['#b01020', '#f0c040', '#ffffff'], 6); });
for (const t of [1500, 3000, 4500]) { await pg.waitForTimeout(1500); await pg.screenshot({ path: `${out}/fw-${t}.png` }); }
await b.close();
