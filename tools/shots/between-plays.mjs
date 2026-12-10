// Films the time between plays in a CPU game (cut-scenes, Dec 2026): the official spotting the ball, staggered get-ups, the
// chain crew. Runs fast to the end of a scrimmage play, then real speed, and grabs frames. Logs the spotter's phases.
// Usage: node tools/shots/between-plays.mjs [outDir] [plays]
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.argv[2] || '/tmp/g27bp') + '/';
const plays = Number(process.argv[3] || 2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'medium', intro: false, autoReplay: false })));
await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
// A human side (home): its play-call screen keeps the huddle going for a few seconds, as in a real game. CPU-only games
// go straight to the next play (0.7 s), so there is no time for any of this.
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'home', quarterMinutes: 4, time: 'day' }, { seed: 7 }));
let done = 0;
const st = () => pg.evaluate(() => {
  const s = __g27.session, sim = s.sim;
  return { state: s.state, scrim: !!sim && !sim.isKick && s.match.phase === 'scrimmage', needs: s.state === 'playcall' && s.needsCallFrom(s.humanTeam), td: !!sim?.result?.touchdown };
});
for (let guard = 0; guard < 400 && done < plays; guard++) {
  const s = await st();
  if (s.state === 'playcall' && s.needs && s.scrim && !s.td) {
    const log = [];
    // The carry: a hook in the page freezes the game (speed 0 also stops the presentation clock) half a second into the
    // official's carry; then the ball is measured against him and photographed side-on.
    await pg.evaluate(() => {
      const pr = __g27.renderer.presentation, proto = Object.getPrototypeOf(pr);
      if (proto._orig) return;
      proto._orig = proto.spotStep;
      proto.spotStep = function (sp, ...a) {
        const out = proto._orig.call(this, sp, ...a);
        if (sp.phase === 'carry') { sp.carryT ??= sp.t; if (!window.__froze && sp.t - sp.carryT > 0.5) { window.__froze = true; __g27.speed = 0; } }
        return out;
      };
    });
    for (let w = 0; w < 80 && !(await pg.evaluate(() => !!window.__froze)); w++) await pg.waitForTimeout(100);
    if (await pg.evaluate(() => !!window.__froze)) {
      log.push('carry: ' + await pg.evaluate(() => {
        const pr = __g27.renderer.presentation, r = pr.refs[pr.spotting.i], bm = __g27.renderer.ball.position, f = r.facing;
        __g27.renderer.rig.debug = { p: [r.x - Math.sin(f) * 4, 1.5, r.z + Math.cos(f) * 4], l: [r.x, 1.0, r.z] };
        document.querySelectorAll('#playcall, #quickstart').forEach((e) => (e.style.visibility = 'hidden'));
        return `ball ${bm.y.toFixed(2)} yd up, ${Math.hypot(bm.x - r.x, bm.z - r.z).toFixed(2)} from ${r.name}`;
      }));
      await pg.waitForTimeout(1500);
      await pg.screenshot({ path: `${out}carry-${done}.png` });
      await pg.evaluate(() => { window.__froze = 'done'; __g27.speed = 1; __g27.renderer.rig.debug = null; document.querySelectorAll('#playcall, #quickstart').forEach((e) => (e.style.visibility = '')); });
    }
    for (let k = 0; k < 14; k++) {
      log.push(await pg.evaluate(() => {
        const pr = __g27.renderer.presentation, sp = pr.spotting, r = sp && pr.refs[sp.i];
        const downs = pr.disp.filter((d) => d && d.anim === 'down').length;
        const crew = (pr.bench || []).filter((p) => p.crew).map((p) => `${p.crew}:${p.x.toFixed(1)}`).join(' ');
        return (sp ? `${sp.phase} ${r.name} (${r.x.toFixed(1)},${r.z.toFixed(1)}) t ${sp.t.toFixed(2)}` : 'no spot') + ` down ${downs} | ${crew}`;
      }));
      if (k % 2 === 0) {
        // CLOSE=1: hide the play-call screen and put the camera beside the official spotting the ball.
        if (process.env.CLOSE) await pg.evaluate(() => {
          const pr = __g27.renderer.presentation, sp = pr.spotting, r = sp && pr.refs[sp.i], rig = __g27.renderer.rig;
          document.querySelectorAll('#playcall, #quickstart, .quickstart').forEach((e) => (e.style.visibility = 'hidden'));
          if (r) rig.debug = { p: [r.x + 2, 2.6, r.z - 8], l: [r.x, 0.9, r.z] };
        });
        await pg.waitForTimeout(150);
        await pg.screenshot({ path: `${out}bp-${done}-${String(k).padStart(2, '0')}.png` });
        if (process.env.CLOSE) await pg.evaluate(() => { __g27.renderer.rig.debug = null; document.querySelectorAll('#playcall, #quickstart, .quickstart').forEach((e) => (e.style.visibility = '')); });
      }
      await pg.waitForTimeout(300);
    }
    console.log(`play ${done}:\n  ` + log.join('\n  '));
    done++;
  }
  if (s.needs || s.state === 'presnap' || s.state === 'penalty' || s.state === 'injury') { await pg.keyboard.press('KeyK'); await pg.waitForTimeout(400); continue; }
  await pg.waitForTimeout(250);
}
console.log('errors', errs.slice(0, 5));
await b.close();
