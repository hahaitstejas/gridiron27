// Falls on real human runs (dev server): a scripted human sprints every run into the pile, 60 frames a second on a virtual clock.
// Prints how high the physics falls go (hips, yards: median / 90% / worst), time off the ground, flips. Hits by a human trigger slow
// motion, which CPU-only games never show. Dec 22: before the speed limits the worst was 3.9-4.3 yd up; now ~1.2.
// node tools/shots/fall-check.mjs [url?sd=seed] [ms per frame] [frames]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [url = 'http://localhost:5173/', dtMs = '16.7', frames = '9000'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 320, height: 240 } });
pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.addInitScript(() => { let t = 0; const q = []; performance.now = () => t; window.requestAnimationFrame = (f) => q.push(f); window.__step = (ms) => { t += ms; for (const f of q.splice(0)) f(t); }; });
await pg.goto(url);
for (let i = 0; i < 1200 && !(await pg.evaluate(() => !!window.__g27)); i++) { await pg.waitForTimeout(100); await pg.evaluate(() => window.__step(33)); } // the game builds itself over frames: they have to be stepped
for (let i = 0; i < 30; i++) { await pg.waitForTimeout(150); await pg.evaluate(() => __step(33)); }
await pg.evaluate(() => { const R = __g27.renderer; R.adapt = () => {}; for (const o of [R.renderer, R.composer]) if (o) o.render = () => {};
  __g27.startGame({ ...__g27.prefs, side: 'home', quarterMinutes: 15 }, { seed: +(new URLSearchParams(location.search).get('sd') || 7) }); });
await pg.waitForTimeout(3000);
await pg.evaluate(async () => { const m = await import('/src/data/playbook.js'); window.__runs = m.listOffPlays().filter((p) => p.type === 'run' && !/keep|option|sneak/.test(p.run?.style || '')).slice(0, 400); });
const res = { plays: 0, dolls: 0, high: 0, launches: 0, ex: [] }, seen = new Set();
for (let done = 0; done < +frames; done += 100) {
  const r = await pg.evaluate(([dt]) => {
    const out = [];
    for (let k = 0; k < 100; k++) {
      __step(dt);
      const ss = __g27.session, H = window.__H ||= { n: 0, plays: null };
      H.n++;
      const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
      if (!H.up) { H.up = 1; }
      const hold = ss?.state === 'live';
      if (hold !== H.hold) { H.hold = hold; key(hold ? 'keydown' : 'keyup', 'KeyP'); key(hold ? 'keydown' : 'keyup', 'ArrowUp'); }
      if (!hold && H.n % 20 === 0) key('keydown', 'KeyK'); if (!hold && H.n % 20 === 4) key('keyup', 'KeyK');
      if (ss?.state === 'playcall' && ss.needsHumanCall && window.__runs && ss.match.phase === 'scrimmage' && ss.match.possession === 0) ss.humanChoose(window.__runs[H.n % window.__runs.length]);
      if (ss?.state === 'live' && ss.sim !== H.sim) { H.sim = ss.sim; out.push({ play: 1 }); }
      const P = __g27.renderer.players;
      for (const [i, d] of P.rag.dolls) {
        const y = d.bodies[0].translation().y, q = d.bodies[0].rotation(), up = 1 - 2 * (q.x * q.x + q.z * q.z);
        let low = 9; for (const bb of d.bodies) low = Math.min(low, bb.translation().y);
        const m = d._m ||= (window.__all ||= [], window.__all.push({ top: 0, air: 0, flip: 0 }), window.__all.at(-1));
        m.anim ||= __g27.session.sim?.players[i]?.anim;
        m.top = Math.max(m.top, y); if (low > 0.45) m.air += dt / 1000; if (up < -0.3 && y > 0.7) m.flip += dt / 1000;
      }
    }
    return out;
  }, [+dtMs]);
  for (const e of r) { if (e.play) res.plays++; else if (e.new) res.dolls++; else { res.launches++; res.high = Math.max(res.high, e.up); if (res.ex.length < 14) res.ex.push(e); } }
}
const all = await pg.evaluate(() => window.__all || []), q = (k, u) => { const v = all.map((m) => m[k]).sort((x, y) => x - y); return +v[Math.min(v.length - 1, v.length * u | 0)]?.toFixed(2); };
console.log(JSON.stringify({ plays: res.plays, falls: all.length, top: [q('top', .5), q('top', .9), q('top', 1)], air: [q('air', .5), q('air', .9), q('air', 1)], flipped: all.filter((m) => m.flip > 0.08).length, airborne: all.filter((m) => m.air > 0.25).length }));
await b.close();
