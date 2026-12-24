/** Boots the game page and runs a CPU game to a scrimmage line-up without drawing it (software GL draws ~1 frame/s): seconds instead of a minute. */
export async function toLineup(pg, { url = process.env.URL || 'http://localhost:5173/', seed = 7, time = 'day', weather = 'clear' } = {}) {
  await pg.goto(url);
  await pg.waitForFunction(() => window.__g27?.renderer && window.__g27.startGame, null, { timeout: 60000 });
  await pg.evaluate(() => { const r = __g27.renderer; window.__draw = r.draw; r.draw = () => {}; });
  await pg.waitForTimeout(1500);
  await pg.evaluate(([seed, time, weather]) => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time, weather }, { seed, speed: 1 }), [seed, time, weather]);
  await pg.waitForFunction(() => {
    const s = __g27.session; if (!s) return false;
    const ok = () => s.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap' && s.sim.t === 0 && (s.presnapT ?? 9) > 2.2;
    for (let k = 0; k < 4000 && !ok(); k++) s.tick(1 / 60, null);
    return ok();
  }, null, { timeout: 60000 });
  await pg.evaluate(() => { __g27.renderer.draw = window.__draw; __g27.renderer.rig.shown = null; /* start there, no flight */ });
}
