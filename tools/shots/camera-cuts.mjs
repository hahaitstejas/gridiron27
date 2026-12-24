// node tools/shots/camera-cuts.mjs [secs] [--seed n] [--time night] [--weather snow] [--side home|away|cpu]   (dev server on URL, default http://localhost:5173/)
// Plays a human game in real time without drawing it and watches the camera on every frame: prints each flight and fails on any jump.
import { createRequire } from 'module';
const { chromium } = createRequire(process.cwd() + '/package.json')('playwright');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const secs = +process.argv[2] || 300, seed = +arg('--seed', 3);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 640, height: 360 } });
let bad = 0;
pg.on('pageerror', (e) => { bad++; console.log('PAGEERR', e.message); });
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ controls: 'pad', graphics: 'low' })));
await pg.goto(process.env.URL || 'http://localhost:5173/');
await pg.waitForFunction(() => window.__g27?.startGame, null, { timeout: 60000 });
await pg.evaluate(([seed, time, weather, side]) => {
  const r = __g27.renderer, rig = r.rig, c = rig.camera, o = (window.__cam = { frames: 0, flights: [], jumps: [], secs: 0, fly: 0 });
  const where = () => `${__g27.app}/${__g27.session?.state || '-'}${r.boardT > 0 ? ' ' + r.boardKind : ''}${r.presentation.cel ? ' cel' : ''}${__g27.replay ? ' angle ' + __g27.replay.angle : ''} ${rig._lastPhase || ''}`;
  let last = null, fl = null;
  r.draw = (cam, dt = 0) => {
    rig.glide(dt);
    const d = c.getWorldDirection(new c.position.constructor()), now = { p: c.position.clone(), d };
    if (rig.flight !== fl) { if (rig.flight) o.flights.push(`${o.secs.toFixed(1)}s ${where()}: ${rig.flight.dur.toFixed(2)} s, ${Math.hypot(rig.wanted.px - rig.flight.a.px, rig.wanted.pz - rig.flight.a.pz).toFixed(0)} yd`); fl = rig.flight; }
    o.frames++; o.secs += dt; if (fl) o.fly += dt;
    if (last) { // more than any flight or follow shot moves in one frame of this length
      const step = now.p.distanceTo(last.p), turn = now.d.angleTo(last.d) * 57.3;
      if (step > 0.8 + 170 * dt || turn > 5 + 270 * dt) o.jumps.push(`${o.secs.toFixed(1)}s ${where()}: ${step.toFixed(1)} yd, ${turn.toFixed(0)} deg in ${(dt * 1000).toFixed(0)} ms`);
    }
    last = now;
  };
  __g27.startGame({ ...__g27.prefs, side, quarterMinutes: 5, time, weather }, { seed, speed: 1 });
}, [seed, arg('--time', 'night'), arg('--weather', 'clear'), arg('--side', 'home')]);
const key = async (k, ms = 60) => { await pg.keyboard.down(k); await pg.waitForTimeout(ms); await pg.keyboard.up(k); };
for (const end = Date.now() + secs * 1000; Date.now() < end;) {
  const s = await pg.evaluate(() => { const s = __g27.session; return { app: __g27.app, state: s?.state, needs: s?.needsHumanCall, side: s?.humanSide, plays: s?.plays, man: __g27.replay && !__g27.replay.auto }; });
  if (s.app === 'paused' || s.app === 'halftime') await key('KeyK');
  else if (s.app === 'replay') { if (s.man) await key('KeyO'); } // step through the angles
  else if (s.app === 'game' && s.needs) await key('KeyK');
  else if (s.app === 'game' && (s.state === 'presnap' || s.state === 'penalty' || s.state === 'review')) await key('KeyK');
  else if (s.app === 'game' && s.state === 'live' && s.side === 'offense') { await pg.waitForTimeout(1100); await key('KeyL'); }
  if (s.app === 'game' && s.state === 'playcall' && s.plays % 6 === 5 && !globalThis['r' + s.plays]) { // now and then a replay by hand, every angle
    globalThis['r' + s.plays] = 1; await pg.evaluate(() => __g27.session.lastReplay && __g27.startReplay());
    for (let i = 0; i < 11; i++) { await pg.waitForTimeout(700); await key('KeyO'); }
    await key('KeyL');
  }
  await pg.waitForTimeout(500);
}
const o = await pg.evaluate(() => ({ ...__cam, score: __g27.session.match.score, q: __g27.session.match.quarter, plays: __g27.session.plays }));
await b.close();
if (process.argv.includes('-v')) console.log(o.flights.join('\n'));
console.log(`${o.frames} frames, ${o.secs.toFixed(0)} s, ${o.plays} plays, Q${o.q}, ${o.flights.length} flights (${(o.fly / o.secs * 100).toFixed(0)}% of the time), ${o.jumps.length} jumps`);
console.log(o.jumps.slice(0, 40).join('\n'));
process.exit(o.jumps.length || bad ? 1 : 0);
