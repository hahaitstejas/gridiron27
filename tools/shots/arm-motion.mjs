// node tools/shots/arm-motion.mjs [seconds] : how much do players' arms move? (the user's note: "the players' hands aside
// from the QB really don't move"). Watches a CPU-vs-CPU game in the real renderer and, through PlayerRenderer.onPose, records
// each player's final arm angles every frame during live plays. Per animation it prints the share of frames and the typical
// arm motion: the swing range of the arm (pitch, radians) over each 1-second window, median across players.
// Env: SPEED (default 1), SEED. Needs the dev server (npm run dev).
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const secs = +(process.argv[2] || 90);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 640, height: 360 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false, time: 'day', weather: 'clear', stats: false, replays: false, autoReplay: false })));
await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(3500);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(600);
await pg.evaluate(([speed, seed, STATE]) => {
  const r = __g27.renderer, P = r.players;
  // per player: a ring of the last ~1 s of samples; per anim: the windows' swing ranges
  const M = (window.__arm = { frames: {}, ranges: {}, elbow: {}, live: 0 });
  const hist = new Map();
  let simRef = null;
  P.onPose = (i, p, pose) => {
    const sim = simRef;
    const want = STATE;
    if (!sim || (want !== 'any' && sim.state !== want) || p.side === undefined) return;
    if (p.task?.type === 'qb_pass') return; // the QB is fine (the user)
    const now = performance.now();
    const h = hist.get(i) || { t0: now, n: 0, anim: p.anim, lo: [9, 9], hi: [-9, -9], elo: [9, 9], ehi: [-9, -9] };
    h.n++;
    for (const s of [0, 1]) {
      h.lo[s] = Math.min(h.lo[s], pose.arms[s].pitch); h.hi[s] = Math.max(h.hi[s], pose.arms[s].pitch);
      h.elo[s] = Math.min(h.elo[s], pose.arms[s].elbow); h.ehi[s] = Math.max(h.ehi[s], pose.arms[s].elbow);
    }
    M.frames[p.anim] = (M.frames[p.anim] || 0) + 1;
    if (p.anim !== h.anim) { hist.set(i, { t0: now, n: 0, anim: p.anim, lo: [9, 9], hi: [-9, -9], elo: [9, 9], ehi: [-9, -9] }); return; }
    if (h.n >= 5 && now - h.t0 > 3000) { // (the software renderer here draws ~1 frame / s per player: a window needs samples)
      const range = Math.max(h.hi[0] - h.lo[0], h.hi[1] - h.lo[1]);
      const er = Math.max(h.ehi[0] - h.elo[0], h.ehi[1] - h.elo[1]);
      (M.ranges[h.anim] ||= []).push(+range.toFixed(3)); (M.elbow[h.anim] ||= []).push(+er.toFixed(3));
      hist.set(i, { t0: now, n: 0, anim: p.anim, lo: [9, 9], hi: [-9, -9], elo: [9, 9], ehi: [-9, -9] });
    } else hist.set(i, h);
  };
  const orig = r.drawSim.bind(r);
  r.drawSim = (sim, alpha, time, session) => { simRef = sim; return orig(sim, alpha, time, session); };
  __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5 }, { seed, speed });
}, [+(process.env.SPEED || 1), +(process.env.SEED || 7), process.env.STATE || 'live']); // STATE: live | presnap | dead | any
await pg.waitForTimeout(secs * 1000);
const m = await pg.evaluate(() => window.__arm);
await b.close();
const tot = Object.values(m.frames).reduce((a, b2) => a + b2, 0);
const med = (a) => { if (!a?.length) return '  -  '; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)].toFixed(2); };
console.log(`live frames (all players but the passer): ${tot}`);
console.log('anim        share   arm swing (rad, median 3 s window)   elbow range');
for (const [k, v] of Object.entries(m.frames).sort((a, b2) => b2[1] - a[1])) {
  if (v / tot < 0.005) continue;
  console.log(`${k.padEnd(11)} ${(100 * v / tot).toFixed(1).padStart(5)}%   ${med(m.ranges[k]).padStart(5)}  (n=${m.ranges[k]?.length || 0})              ${med(m.elbow[k])}`);
}
const all = Object.values(m.ranges).flat();
console.log(`all windows: median swing ${med(all)}, share under 0.15 rad: ${(100 * all.filter((x) => x < 0.15).length / Math.max(1, all.length)).toFixed(0)}%`);
