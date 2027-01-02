// node tools/shots/live-film.mjs <event> <out.png> [--nth 1] [--seed 3] [--at -30,-18,-8,0,8,20] [--dist 6] [--wide] [--play '^BUBBLE SCREEN$'] (every snap runs one of those plays; --high = every pass is thrown high)
// The nth <event> (catch, drop, fingertips, deflection, batted, interception, tackle, sack ...) of a CPU game, filmed live, not from the
// replay: the game is played once without drawing to find it, then again up to it; `at` = ticks (1/60 s) from the event. --wide = the game's own camera.
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { toLineup } from './ready.mjs';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const [type, out] = process.argv.slice(2), seed = +arg('--seed', 3), at = arg('--at', '-30,-18,-8,0,8,20').split(',').map(Number), wide = process.argv.includes('--wide');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: wide ? { width: 640, height: 360 } : { width: 400, height: 320 } });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ controls: 'pad', graphics: 'medium', intro: false, stats: false, autoReplay: false, time: 'day' })));
const load = async () => { await toLineup(pg, { seed }); await pg.evaluate(() => { const s = __g27.session, r = __g27.renderer; window.__t = s.tick.bind(s); s.tick = () => {}; window.__d = r.draw; r.draw = () => {}; window.__ds = r.drawSim; window.__play = 0; window.__sim = null;
  window.__step = () => { __t(1 / 60, null); if (s.sim !== __sim) { __sim = s.sim; __play++; if (__calls.length && __sim.state === 'presnap' && !__sim.isKick) { s.choice.off = __calls[__play % __calls.length]; s.rebuildPresnap(); __sim = s.sim; } } if (window.__high && s.sim?.pendingThrow) s.sim.pendingThrow.place = 'high'; return s.sim; }; });
  await pg.evaluate((h) => { window.__high = h; }, process.argv.includes('--high')); // --high: every pass is thrown high
  await pg.evaluate(async (name) => { window.__calls = name ? (await import('/src/data/playbook.js')).listOffPlays().filter((p) => new RegExp(name).test(p.name)) : []; }, arg('--play', '')); // --play: every snap is one of these
};
await load();
const hit = await pg.evaluate(async ([type, nth]) => { let k = 0, t0 = performance.now(); for (let i = 0; i < 400000; i++) { const sim = __step(); const e = sim?.events.find((e) => e.type === type);
  if (e && sim.state !== 'presnap' && ++k >= nth) return { play: __play, t: sim.t, who: e.player ?? e.qb ?? e.to ?? e.tackler ?? sim.ball.intended }; if (performance.now() - t0 > 1500) { await new Promise((f) => setTimeout(f)); t0 = performance.now(); } if (__g27.session.state === 'over') return null; } }, [type, +arg('--nth', 1)]);
if (!hit) { console.log('no', type); process.exit(1); }
await load();
const dir = mkdtempSync(tmpdir() + '/live-');
await pg.evaluate(([hit, first]) => { const lead = Math.max(0, hit.t + first / 60 - 0.8); // drawn (bones only) from a bit before the first picture, so blends have settled
  while (__play < hit.play || (__sim.t ?? 0) < lead) __step(); window.__clock = 50; window.__o = __g27.renderer.players; }, [hit, at[0]]);
for (const [k, a] of at.entries()) {
  await pg.evaluate(([until, who, dist, wide]) => { const r = __g27.renderer;
    while (__sim.t < until - 1e-6) { __step(); __clock += 1 / 60; r.drawSim = __ds; __ds.call(r, __sim, 1, __clock, null); }
    const p = __sim.players[who], o = r.players.drawnAt?.[who] || p, bx = r.ball.position, dir = __sim.dir, x = p.x, z = p.z;
    if (!wide) r.rig.debug = { p: [x + dir * dist * 0.35, 2.0, z - Math.sign(z || 1) * dist * 0.94], l: [x, 1.25, z] };
    r.drawSim = () => {}; r.rig.shown = null; r.draw = __d; // the frame stands as drawn
    }, [hit.t + a / 60, hit.who, +arg('--dist', 6), wide]);
  await pg.waitForTimeout(700);
  await pg.screenshot({ path: `${dir}/${k}.png`, clip: wide ? { x: 0, y: 0, width: 640, height: 320 } : { x: 0, y: 0, width: 400, height: 270 } });
  await pg.evaluate(() => { __g27.renderer.draw = () => {}; });
}
await b.close();
const n = at.length, c = Math.min(3, n), W = wide ? 640 : 400, H = wide ? 320 : 270;
execFileSync('ffmpeg', ['-v', 'error', '-y', ...at.flatMap((_, k) => ['-i', `${dir}/${k}.png`]), '-filter_complex', at.map((_, k) => `[${k}]`).join('') + `xstack=inputs=${n}:fill=black:layout=${at.map((_, k) => `${(k % c) * W}_${Math.floor(k / c) * H}`).join('|')}`, out]);
rmSync(dir, { recursive: true }); console.log(type, 'play', hit.play, 't', hit.t.toFixed(2), 'player', hit.who);
