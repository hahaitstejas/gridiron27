// Lighting check from the game's own broadcast camera at the line, one shot per time of day:
// node tools/shots/light-times.mjs <outdir> [url]
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const out = process.argv[2] || 'shots-out', url = process.argv[3] || 'http://localhost:5193/?play&side=home&seed=4';
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ intro: false })));
pg.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text()); });
await pg.goto(url); await pg.waitForTimeout(6000);
for (let i = 0; i < 6; i++) { await pg.keyboard.press('k'); await pg.waitForTimeout(900); } // through kickoff / play call
await pg.waitForTimeout(4000);
for (const time of (process.env.TIMES || 'day,dusk,night').split(',')) {
  await pg.evaluate(([t, w]) => window.__g27.renderer.setConditions({ type: w, time: t, wind: { x: 0, z: 0 } }), [time, process.env.W || 'clear']);
  await pg.waitForTimeout(2500);
  await pg.screenshot({ path: `${out}/${time}.png` });
}
await b.close();
