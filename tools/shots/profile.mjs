// JS profile of a live CPU game (GPU draw stubbed out): node tools/shots/profile.mjs [url]
import { createRequire } from 'module';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const url = process.argv[2] || 'http://localhost:5173/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 640, height: 360 } });
await pg.addInitScript(() => { window.__nodraw = true; localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'high', intro: false, stats: false, replays: false, autoReplay: false })); });
await pg.goto(url + '?auto&speed=1&q=1&seed=4');
await pg.waitForFunction(() => window.__g27?.session, null, { timeout: 60000 });
await pg.evaluate(() => { const r = window.__g27.renderer; r.draw = () => {}; r.adapt = () => {}; });
await pg.waitForTimeout(8000);
const cdp = await pg.context().newCDPSession(pg);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await cdp.send('Profiler.start');
await pg.waitForTimeout(20000);
const { profile } = await cdp.send('Profiler.stop');
const dt = {}; const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
for (let i = 0; i < profile.samples.length; i++) { const n = nodes.get(profile.samples[i]); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`; dt[k] = (dt[k] || 0) + (profile.timeDeltas[i] || 0); }
const tot = Object.values(dt).reduce((a, b) => a + b, 0);
console.log('total ms', (tot / 1000).toFixed(0));
for (const [k, v] of Object.entries(dt).sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log((v / 1000).toFixed(0).padStart(6), (100 * v / tot).toFixed(1).padStart(5) + '%', k);
// inclusive time per function (each sample counted once per function on its stack)
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
const inc = {};
for (let i = 0; i < profile.samples.length; i++) {
  const seen = new Set(); let id = profile.samples[i];
  while (id !== undefined) { const n = nodes.get(id); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber}`; if (!seen.has(k)) { seen.add(k); inc[k] = (inc[k] || 0) + (profile.timeDeltas[i] || 0); } id = parent.get(id); }
}
console.log('--- inclusive');
for (const [k, v] of Object.entries(inc).sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log((v / 1000).toFixed(0).padStart(6), (100 * v / tot).toFixed(1).padStart(5) + '%', k);
await b.close();
