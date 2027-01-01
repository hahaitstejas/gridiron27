// node tools/shots/anim-qa.mjs [seconds=60] [url=http://localhost:5193/]   (needs `npx vite --port 5193 --strictPort` running)
// Animation / frame QA over a CPU-vs-CPU game in the real renderer (plan Q1-Q4). Exits 1 if a hard threshold fails.
//   Q1 frames   median / p95 frame ms, draw calls, triangles            no threshold (swiftshader is slow): printed only
//   Q2 slide    planted-foot ankle moving > 3 cm (0.033 yd) in xz between frames, per 1000 foot-frames   FAIL: > SLIDE_MAX
//   Q5 pops     a hand moving 0.3+ yd against the drawn body in 1/60 s of animation time (report only)
//   Q3 clip     hips / chest joints of two players closer than 70% of their radii, neither in a pile / fall anim   FAIL: > CLIP_MAX per 1000 pair-frames
//   Q4 hand     rendered ball to nearest hand (the cradle point is where the ball is drawn, so it would read 0) while carried, live and in replays (a replay of each play is opened)   FAIL: p95 > HAND_P95 yd
// NODRAW=1 skips the GPU draw (software GL renders ~1 frame/s, so a 60 s run sees one play): Q2-Q4 then get ~10x the frames, Q1 is pose cost only.
// Thresholds sit just above what the current build measures; tighten them as fixes land. Env: SLIDE_MAX CLIP_MAX HAND_P95.
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const secs = +(process.argv[2] || 60), url = process.argv[3] || 'http://localhost:5193/';
const T = { SLIDE_MAX: +(process.env.SLIDE_MAX || 100), CLIP_MAX: +(process.env.CLIP_MAX || 3), HAND_P95: +(process.env.HAND_P95 || 0.45) };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 320, height: 180 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript((nd) => { window.__nodraw = nd; localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false, time: 'day', weather: 'clear', stats: false, replays: false, autoReplay: false })); }, !!process.env.NODRAW);
await pg.goto(url + '?auto&speed=2&q=1&seed=3'); await pg.waitForFunction(() => window.__g27?.session, null, { timeout: 60000 });
await pg.evaluate(() => {
  const g = __g27, r = g.renderer, P = r.players;
  const M = (window.__m = { ms: [], calls: [], tris: [], slide: {}, slideN: 0, clip: {}, clipN: 0, hand: { live: [], replay: [] }, replays: 0, pop: {}, popN: 0 });
  let prevHand = [];
  let last = performance.now(), lastSim = null, prevFoot = [], lastFrame = -1, lastReplay = null;
  const gait = P.gait;
  const FALLS = new Set(['tackle', 'tackle_dive', 'falling', 'down', 'smother', 'trip', 'slide', 'wrap', 'drive']);
  if (window.__nodraw) { r.draw = () => {}; r.adapt = () => {}; }
  const orig = r.drawSim.bind(r);
  r.drawSim = (sim, alpha, time, session) => {
    orig(sim, alpha, time, session);
    const now = performance.now(); M.ms.push(now - last); last = now;
    const inf = r.renderer?.info || r.gl?.info; if (inf) { M.calls.push(inf.render.calls); M.tris.push(inf.render.triangles); }
    const rep = g.app === 'replay', fr = P.frameNo;
    if (sim !== lastSim) { lastSim = sim; prevFoot = []; prevHand = []; }
    if (fr === lastFrame) return; lastFrame = fr;
    const n = Math.min(22, sim.players.length);
    for (let i = 0; i < n; i++) {
      const p = sim.players[i], gs = gait.s[i], ft = P._ft?.[i];
      if (gs && ft && gs.w > 0.9 && !FALLS.has(p.anim)) for (let s = 0; s < 2; s++) {
        const pr = prevFoot[i * 2 + s], cur = ft[s], pl = gs.feet[s].planted && !gs.feet[s].off; // (a foot easing to a new spot is not planted)
        if (pr && pl && pr.pl) {
          const d = Math.hypot(cur[0] - pr.x, cur[2] - pr.z);
          if (d < 0.5) { M.slideN++; if (d > 0.033) { const k = p.anim + (rep ? ' [replay]' : ''); M.slide[k] = (M.slide[k] || 0) + 1; } }
        }
        prevFoot[i * 2 + s] = { x: cur[0], z: cur[2], pl };
      } else { prevFoot[i * 2] = prevFoot[i * 2 + 1] = null; }
      // Q5 (EH6): a hand jumping 0.3+ yd against the hips in one drawn frame = a pose pop, counted by anim (prev>now).
      const hs = P.hands?.[i], da = P.drawnAt?.[i], hip = da && da.frame === fr ? [da.x, 0, da.z] : null;
      if (hs && hip && !rep && sim.state === 'live') {
        const cur = [hs[0].x - hip[0], hs[0].y - hip[1], hs[0].z - hip[2], hs[1].x - hip[0], hs[1].y - hip[1], hs[1].z - hip[2]], pv = prevHand[i];
        if (pv) { M.popN++; const j = Math.max(Math.hypot(cur[0] - pv.c[0], cur[1] - pv.c[1], cur[2] - pv.c[2]), Math.hypot(cur[3] - pv.c[3], cur[4] - pv.c[4], cur[5] - pv.c[5])); const jn = j * (1 / 60) / Math.max(1 / 240, time - (pv.tt ?? time - 1 / 60)); if (jn > 0.3) { (M.popEx ||= []).length < 8 && M.popEx.push([+j.toFixed(2), P._jt?.[i] && pv.ch ? +Math.hypot(P._jt[i][1][0] - hip[0] - pv.ch[0], P._jt[i][1][2] - hip[2] - pv.ch[1]).toFixed(2) : -1, pv.a, p.anim, p.task?.type, +(((p.facing - (pv.fa ?? p.facing) + 9 * Math.PI) % (2 * Math.PI)) - Math.PI).toFixed(2),  +(now - pv.t).toFixed(1), +Math.hypot(p.vx, p.vz).toFixed(1)]); const k = pv.a === p.anim ? p.anim : pv.a + '>' + p.anim; M.pop[k] = (M.pop[k] || 0) + 1; } }
        prevHand[i] = { c: cur, a: p.anim, t: now, tt: time, fa: p.facing, ch: P._jt?.[i] ? [P._jt[i][1][0] - hip[0], P._jt[i][1][2] - hip[2]] : null };
      }
      const me = P._jt?.[i];
      if (me && !FALLS.has(p.anim)) for (let j = i + 1; j < n; j++) {
        const q = sim.players[j], th = P._jt?.[j];
        if (!th || FALLS.has(q.anim)) continue;
        M.clipN++;
        for (const [a, ra] of [[0, 0.1], [1, 0.11]]) for (const [c, rc] of [[0, 0.1], [1, 0.11]]) {
          const A = me[a], B = th[c];
          if (Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) < 0.7 * (ra + rc)) { const k = [p.anim, q.anim].sort().join('+'); M.clip[k] = (M.clip[k] || 0) + 1; }
        }
      }
    }
    // Q6 contact: a tackler's nearest hand / chest to the runner's hips / chest while the tackle is drawn (render positions)
    for (let i = 0; i < n; i++) {
      const d = sim.players[i];
      if (!['tackle', 'tackle_dive', 'wrap'].includes(d.anim) || !P._jt?.[i] || !P.hands?.[i]) continue;
      let best = null, bd = 9;
      for (let j = 0; j < n; j++) { const c = sim.players[j]; if (c.team === d.team || !P._jt?.[j]) continue; const cd = Math.hypot(c.x - d.x, c.z - d.z); if ((c.state === 'tackled' || ['falling', 'drive', 'trip'].includes(c.anim)) && cd < bd) { bd = cd; best = j; } }
      if (best === null) continue;
      const pts = [P.hands[i][0], P.hands[i][1]].map((v) => [v.x, v.y, v.z]).concat([P._jt[i][1]]), h0 = P._jt[best][0], tg = [h0, P._jt[best][1], [h0[0], Math.max(0.12, h0[1] - 0.5), h0[2]]]; // hips, chest, knees (about)
      let g = 9; for (const a of pts) for (const b of tg) g = Math.min(g, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) - 0.22);
      const e = ((M.ct ||= {})[i + ':' + best + ':' + (rep ? 'R' : 'L') + (sim.id ?? '')] ||= { min: 9, anim: d.anim, sty: d.tstyle, rep, f: 0, sum: 0 });
      e.min = Math.min(e.min, g); if ((d.animT || 0) < 0.4) { e.f++; e.sum += Math.max(0, g); const A = P.drawnAt?.[i], B = P.drawnAt?.[best]; if (A && B) (M.cd ||= []).push(+Math.hypot(A.x - B.x, A.z - B.z).toFixed(2), d.anim, sim.players[best].anim, +(d.animT || 0).toFixed(2), +g.toFixed(2)); }
    }
    const bl = sim.ball;
    if (bl.state === 'held' && bl.carrier >= 0) {
      const c = sim.players[bl.carrier], hs = P.hands[bl.carrier];
      if (hs && !(c.state === 'tackled' || c.state === 'down') && !(c.task?.type === 'qb_pass' && !sim.passThrown)) {
        const bp = r.ball.position;
        const dd = Math.min(hs[0].distanceTo(bp), hs[1].distanceTo(bp));
        M.hand[rep ? 'replay' : 'live'].push(dd);
        if (dd > 0.45) { const k = (rep ? 'R:' : '') + c.anim; (M.far ||= {})[k] = (M.far[k] || 0) + 1; } // which poses hold the ball away from the hands
      }
    }
  };
  // open a replay of each finished play once (an auto replay ends by itself)
  setInterval(() => {
    const s = g.session;
    if (g.app === 'game' && s && s.lastReplay && s.lastReplay !== lastReplay && s.state !== 'live' && s.state !== 'presnap' && M.replays < 40) { lastReplay = s.lastReplay; M.replays++; g.startReplay(true); }
  }, 300);
});
await pg.waitForTimeout(secs * 1000);
const m = await pg.evaluate(() => window.__m);
await b.close();
const q = (a, k) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(k * s.length))] : NaN; };
const top = (o, n = 6) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join(', ');
const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);
const ms = m.ms.slice(5);
console.log(`Q1 frames ${ms.length}: median ${q(ms, 0.5).toFixed(1)} ms, p95 ${q(ms, 0.95).toFixed(1)} ms, draw calls ${q(m.calls, 0.5)}, triangles ${(q(m.tris, 0.5) / 1e6).toFixed(2)}M ${process.env.NODRAW ? '(NODRAW: pose cost only)' : '(swiftshader 320x180: relative only)'}`);
const slide = sum(m.slide) / Math.max(1, m.slideN) * 1000, clip = sum(m.clip) / Math.max(1, m.clipN) * 1000;
console.log(`Q2 foot slide: ${sum(m.slide)} / ${m.slideN} planted foot-frames = ${slide.toFixed(1)} per 1000 (max ${T.SLIDE_MAX}); worst: ${top(m.slide)}`);
console.log(`Q3 clipping: ${sum(m.clip)} / ${m.clipN} pair-frames = ${clip.toFixed(1)} per 1000 (max ${T.CLIP_MAX}); worst: ${top(m.clip)}`);
const st = (a) => (a.length ? `n=${a.length} median ${q(a, 0.5).toFixed(3)} p95 ${q(a, 0.95).toFixed(3)} max ${Math.max(...a).toFixed(3)}` : 'n=0');
console.log(`Q5 pose pops (a hand 0.3+ yd in one frame vs where the body is drawn, live): ${sum(m.pop)} / ${m.popN} = ${(1000 * sum(m.pop) / (m.popN || 1)).toFixed(2)} per 1000; worst: ${top(m.pop, 8)}`);
console.log('Q5 examples [jump, chest move, anim before, now, task, turn, ms, speed]:', JSON.stringify(m.popEx || []));
console.log('Q4 far from hand by anim:', JSON.stringify(m.far || {}));
console.log(`Q4 ball to hand, live:   ${st(m.hand.live)}\nQ4 ball to hand, replay: ${st(m.hand.replay)} (${m.replays} replays opened; p95 max ${T.HAND_P95} yd)`);
{ const ct = Object.values(m.ct || {}); const by = {}; for (const e of ct) { const k = (e.rep ? 'R:' : '') + (e.sty || e.anim); (by[k] ||= []).push(e.min); if (e.f) ((m.eb ||= {})[k] ||= []).push(e.sum / e.f); }
  console.log(`Q6 contact gap (closest hand / chest to runner, minus 0.22 body), per tackle: ${st(ct.map((e) => e.min))}`);
  for (const [k, a] of Object.entries(by)) console.log(`  ${k.padEnd(12)} ${st(a)}  early ${m.eb?.[k] ? st(m.eb[k]) : '-'}`);
  console.log('  early samples [center dist, tackler anim, runner anim, animT, gap]:', JSON.stringify((m.cd || []).slice(0, 100)));
  const early = ct.filter((e) => e.f); console.log(`  mean gap in the first 0.4 s: ${(early.reduce((a, e) => a + e.sum / e.f, 0) / (early.length || 1)).toFixed(3)} yd`); }
const fails = [];
if (slide > T.SLIDE_MAX) fails.push('foot slide');
if (clip > T.CLIP_MAX) fails.push('clipping');
for (const k of ['live', 'replay']) if (m.hand[k].length < 20) fails.push(`no ${k} ball samples`); else if (q(m.hand[k], 0.95) > T.HAND_P95) fails.push(`ball-hand ${k}`);
console.log(fails.length ? 'FAIL: ' + fails.join(', ') : 'PASS');
process.exit(fails.length ? 1 : 0);
