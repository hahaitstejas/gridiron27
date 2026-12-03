// node tools/shots/feet.mjs [seconds] : do the cleats go into the turf? Watches a CPU game in the real renderer and, through
// PlayerRenderer.onFoot, puts the lowest shoe vertices (the lower foot) of the body (human_b / human.json, shoe region) through each foot's bone
// matrix every frame: the lowest point's height (yards) by animation. Negative = under the turf. Needs npm run dev.
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const secs = +(process.argv[2] || 60);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 480, height: 270 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false, stats: false, replays: false, autoReplay: false })));
await pg.goto('http://localhost:5173/' + (process.env.Q || '')); await pg.waitForTimeout(3500);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(600);
await pg.evaluate(async () => {
  const h = (await import(window.__g27.renderer.players.modelB ? '/src/assets/human_b.json' : '/src/assets/human.json')).default;
  const dec = (s, T) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
  const P = dec(h.position, Float32Array), R = dec(h.region, Uint8Array);
  const { bindOrigin, BONE } = await import('/src/render/body.js');
  const T = window.THREE_V || (await import('/node_modules/.vite/deps/three.js')).Vector3;
  const sides = [[], []];
  for (let i = 0; i < h.count; i++) if (R[i] === 8 && P[i * 3 + 1] < 0.08) sides[P[i * 3] < 0 ? 0 : 1].push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  const o = new T(), v = new T();
  const M = (window.__feet = { by: {}, worst: [] });
  window.__g27.renderer.players.onFoot = (i, s, foot, p) => {
    if (i >= 22) return;
    bindOrigin(s ? BONE.footR : BONE.footL, 1, o);
    let lo = 9;
    for (const q of sides[s]) { v.set(q[0] - o.x, q[1] - o.y, q[2] - o.z).applyMatrix4(foot); if (v.y < lo) lo = v.y; }
    if (s === 0) { M.left = lo; return; }
    lo = Math.min(lo, M.left); // the lower of the two feet: the one that should be on the turf
    (M.by[p.anim] ||= []).push(+lo.toFixed(3));
    if (lo < -0.03 && M.worst.length < 30) M.worst.push([p.anim, +lo.toFixed(3)]);
  };
  __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5 }, { seed: 7, speed: 1 });
});
await pg.waitForTimeout(secs * 1000);
const m = await pg.evaluate(() => window.__feet);
await b.close();
const q = (a, k) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(k * (s.length - 1))].toFixed(3); };
console.log('anim        n      p5     median   share < -0.02 yd (under the turf)');
for (const [k, a] of Object.entries(m.by).sort((x, y) => y[1].length - x[1].length)) {
  if (a.length < 20) continue;
  console.log(`${k.padEnd(11)} ${String(a.length).padStart(5)}  ${q(a, 0.05).padStart(6)}  ${q(a, 0.5).padStart(6)}   ${(100 * a.filter((x) => x < -0.02).length / a.length).toFixed(0)}%`);
}
