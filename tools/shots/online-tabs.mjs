// Two-player online game in two tabs of one browser (mock backend: rooms over BroadcastChannel). Both tabs start the same
// game through OnlineGameFlow.room (the challenge / friends screens skipped), mash A / stick like players, and the script
// reports each side's tick, score and clock, the lockstep's desync tick (must stay null) and console errors.
// node tools/shots/online-tabs.mjs [seconds] [url]   (dev server: npm run dev)
import { createRequire } from 'module';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const secs = +(process.argv[2] || 120), url = process.argv[3] || 'http://localhost:5173/?mockOnline';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: +(process.env.W || 320), height: +(process.env.H || 200) } });
await ctx.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false })));
const errs = [];
const open = async (name) => {
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errs.push(`${name} PAGEERR ${e.message}`));
  pg.on('console', (m) => { if (m.type() === 'error' || /out of sync/.test(m.text())) errs.push(`${name} ${m.type()} ${m.text().slice(0, 200)}`); });
  await pg.goto(url); await pg.waitForFunction(() => window.__g27?.online, null, { timeout: 60000 }); await pg.waitForTimeout(1500);
  await pg.evaluate(async (n) => { await window.__g27.online.signUp(n + Date.now() % 1e5, 'pw12345'); }, name);
  return pg;
};
const A = await open('TabA'), B = await open('TabB');
const c = { id: 'c-tabs', room: `tabs-${Date.now()}` };
const setup = await A.evaluate(async () => {
  const { teamsToWire } = await import('/src/ui/onlineGame.js');
  const g = window.__g27, t = g.teams || g.screens?.teams;
  return { p: { home: 0, away: 1, quarterMinutes: 1, accelClock: 25, difficulty: 'pro', penalties: true, weather: 'clear', time: 'day' }, teams: teamsToWire(t[0], t[1]), seed: 1234, hostTeam: 0, host: 'TabA' };
});
await Promise.all([
  A.evaluate(([c, s]) => { window.__g27.onlineFlow.room(c, s, true, 'TabB'); }, [c, setup]),
  B.evaluate(([c, s]) => { window.__g27.onlineFlow.room(c, s, false, 'TabA'); }, [c, setup]),
]);
const state = (pg) => pg.evaluate(() => {
  const s = window.__g27.session, l = window.__g27.onlineFlow.link;
  return s ? { st: s.state, q: s.match.quarter, clock: Math.round(s.match.clock), score: s.match.score.join('-'), tick: l?.ls?.simTick ?? null, desync: l?.ls?.desync ?? null, hash: null } : null;
});
const keys = ['k', 'k', 'k', 'ArrowUp', 'l', 'j'];
const t0 = Date.now();
let i = 0;
while (Date.now() - t0 < secs * 1000) {
  for (const pg of [A, B]) { const k = keys[(i++) % keys.length]; await pg.keyboard.down(k); await pg.waitForTimeout(60); await pg.keyboard.up(k); }
  if (i % 40 === 0) console.log(Math.round((Date.now() - t0) / 1000) + 's', JSON.stringify(await state(A)), JSON.stringify(await state(B)));
  await A.waitForTimeout(400);
}
console.log('end', JSON.stringify(await state(A)), JSON.stringify(await state(B)));
console.log(errs.length ? errs.slice(0, 15).join('\n') : 'no errors');
await b.close();
