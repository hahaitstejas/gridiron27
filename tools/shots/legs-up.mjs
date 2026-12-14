// node tools/shots/legs-up.mjs [secs]  (dev server on :5173): counts frames where a player's ankle is drawn 0.2+ yd above his hips, by anim (lying poses with the legs in the air)
import { createRequire } from 'module'; const { chromium } = createRequire('/home/user/gridiron27/package.json')('playwright');
const secs = +(process.argv[2] || 60);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 320, height: 180 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript(() => { localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false, time: 'day', weather: 'clear', autoReplay: false })); });
await pg.goto('http://localhost:5173/?auto&speed=2&q=1&seed=' + (process.env.SEED || 5)); await pg.waitForFunction(() => window.__g27?.session, null, { timeout: 60000 });
await pg.evaluate(() => {
  const g = __g27, r = g.renderer, P = r.players; r.draw = () => {}; r.adapt = () => {};
  const M = (window.__m = { n: 0, hit: {}, ex: [], c: {} }); const orig = r.drawSim.bind(r); let lf = -1;
  r.drawSim = (sim, alpha, time, session) => {
    orig(sim, alpha, time, session);
    if (P.frameNo === lf) return; lf = P.frameNo;
    const ps = P.display || sim.players;
    for (let i = 0; i < Math.min(22, sim.players.length); i++) {
      const ft = P._ft?.[i], jt = P._jt?.[i]; if (!ft || !jt) continue; M.n++;
      const hip = jt[0][1], hi = Math.max(ft[0][1], ft[1][1]);
      if (hi > hip + 0.2) { const p = ps[i] || sim.players[i]; const k = p.anim; M.hit[k] = (M.hit[k] || 0) + 1; if ((M.c[k] = (M.c[k] || 0) + 1) <= 6) M.ex.push([k, +(p.animT || 0).toFixed(2), p.state, +(hi - hip).toFixed(2), +hip.toFixed(2), p.fallDir ? +p.fallDir.fwd.toFixed(2) : null, p.tstyle || '', g.app, sim.state]); }
    }
  };
});
await pg.waitForTimeout(secs * 1000);
console.log(JSON.stringify(await pg.evaluate(() => window.__m)));
await b.close();
