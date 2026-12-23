// node tools/shots/pose-live.mjs <prefix> anim[:t[:slot[:view]]] ... : like poses.mjs, but the game keeps animating (session.tick stubbed,
// sim.state 'live'), so live-only poses and moving hands show; logs each pose's arm / leg angles and the foot bone's spot.
// Env: TIME (day | night ...), PROPS (JSON fields set on him, e.g. '{"reachOut":true}'), CARRIER=1 (he has the ball), URL (e.g. http://localhost:5173/?model=a for the old body), OUT, HOLD (ms before the shot), PATCHES=1 (chest / sleeve patches on).
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.env.OUT || '/tmp/g27shots') + '/';
const prefix = process.argv[2] || 'K';
const list = process.argv.slice(3);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 520, height: 520 } });
pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.addInitScript(([pr, ca]) => { window.__props = pr ? JSON.parse(pr) : null; window.__carrier = !!ca; }, [process.env.PROPS || '', process.env.CARRIER || '']);
await pg.addInitScript((time) => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'high', intro: false, time, weather: 'clear' })), process.env.TIME || 'day');
await pg.goto(process.env.URL || 'http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate((time) => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time, weather: 'clear' }, { seed: 7, speed: 4 }), process.env.TIME || 'day');
for (let i = 0; i < 3000; i++) {
  await pg.waitForTimeout(100);
  if (await pg.evaluate(() => { const s = __g27.session; return s.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap'; })) break;
}
await pg.waitForTimeout(1500);
// PATCHES=1: every uniform gets chest / sleeve patches too (the collar's league logo and the captain's C are always on).
if (process.env.PATCHES) await pg.evaluate(() => { for (const t of __g27.session.teams) for (const k of ['home', 'away', 'alt']) {
  t.uniforms ||= {}; t.uniforms[k] = { ...(t.uniforms[k] || {}), patches: { left_chest: { logo: 'team_logo' }, left_sleeve: { logo: 'team_logo' }, right_sleeve: { logo: 'league_logo' } } }; }
  const pr = __g27.renderer.players; pr.colorsKey = ''; pr._patchKey = null; pr.setColors(__g27.session.sim, __g27.session.teams); });
// SNOW=0..1: snow settled on the players.
if (process.env.SNOW) await pg.evaluate((k) => __g27.renderer.players.setSnow(k), +process.env.SNOW);
// WET=0..1: soaked uniforms (rain).
if (process.env.WET) await pg.evaluate((k) => __g27.renderer.players.setWet(k), +process.env.WET);
// SLIDES=n: every player has slid / dove n times (grass streak on the thigh and hip).
if (process.env.SLIDES) await pg.evaluate((n) => { const pr = __g27.renderer.players; for (const p of __g27.session.sim.players) pr.slides.set(p.id, n); pr.countDowns = true; }, +process.env.SLIDES);
// DIRT=0..1 (MUD=1 for mud): uniforms stained as late in a game (grass / mud stain check).
if (process.env.DIRT) await pg.evaluate(([d, m]) => { const pr = __g27.renderer.players; pr.dirt = d; pr.mud = m; pr.colorsKey = ''; pr.setColors(__g27.session.sim, __g27.session.teams); }, [+process.env.DIRT, !!process.env.MUD]);
await pg.evaluate(() => { const s = __g27.session; s.tick = () => {}; s.update && (s.update = () => {}); __g27.speed = 1; s.sim.state = 'live'; });
if (process.env.OPP) await pg.evaluate((o) => { const a = o.split(','); window.__opp = [+a[0], +a[1], a[2]]; }, process.env.OPP);
for (const item of list) {
  const [anim, t, slot = 'X', view = 'side'] = item.split(':');
  // Put the man alone on an open spot (the other players moved away) so nothing hides him.
  await pg.evaluate(([anim, t, slot, view]) => {
    const sim = __g27.session.sim; const p = sim.players.find((q) => q.slot === slot) || sim.players[0];
    p.x = p.px = 0; p.z = p.pz = 20; p.vx = p.vz = 0; p.facing = p.pfacing = 0;
    p.anim = anim; p.animT = +t || 0; p.state = anim === 'down' ? 'down' : 'active';
    window.__poseP = p;
    // PROPS='{"reachOut":true}' sets fields on him; CARRIER=1 gives him the ball.
    if (window.__props) { Object.assign(p, window.__props); if (window.__props.look) { const pr = __g27.renderer.players; pr.colorsKey = ''; pr.setColors(sim, __g27.session.teams); } }
    if (window.__carrier) { sim.ball.state = 'held'; sim.ball.carrier = p.id; }
    // OPP=dx,dz[,anim]: an opponent placed that far from him (yards, world x / z), facing him (stiff-arm / contact checks).
    if (window.__opp) { const [ox, oz, oa] = window.__opp; const q = sim.players.find((o) => o.team !== p.team);
      q.x = q.px = ox; q.z = q.pz = 20 + oz; q.vx = q.vz = 0; q.facing = q.pfacing = Math.atan2(-oz, -ox); q.anim = oa || 'idle'; q.animT = 0; if (oa === 'down') q.state = 'down'; }
    const r = __g27.renderer.rig;
    // close views for patches / prints: chest, back2 (upper back), sleeves (sleeveL / sleeveR = the wearer's left / right)
    const CLOSE = { chest: { p: [1.45, 1.5, 20.02], l: [0, 1.42, 20] }, back2: { p: [-1.45, 1.5, 20.02], l: [0, 1.42, 20] },
      sleeveL: { p: [0.35, 1.48, 18.6], l: [0, 1.4, 20] }, sleeveR: { p: [0.35, 1.48, 21.4], l: [0, 1.4, 20] }, face: { p: [0.95, 1.86, 20.0], l: [0, 1.84, 20] }, hands: { p: [1.2, 1.05, 20.6], l: [0, 0.95, 20] }, belt: { p: [0.75, 1.12, 20.15], l: [0, 1.08, 20] }, arms: { p: [2.1, 1.3, 20.01], l: [0, 1.22, 20] },
      neckS: { p: [0.05, 1.78, 21.4], l: [0, 1.72, 20] }, neckB: { p: [-0.9, 1.95, 20.9], l: [0, 1.72, 20] }, neckF: { p: [0.9, 1.95, 20.7], l: [0, 1.72, 20] }, neckH: { p: [-1.1, 2.7, 21.0], l: [0, 1.7, 20] }, neckL: { p: [-0.8, 2.1, 19.3], l: [0, 1.72, 20] }, legs: { p: [2.0, 1.0, 20.6], l: [0, 0.85, 20] }, over: { p: [0.4, 3.2, 22.6], l: [0.6, 1.2, 20.1] }, armpit: { p: [1.3, 1.35, 20.75], l: [0.05, 1.42, 20.22] }, armpitB: { p: [-1.2, 1.35, 20.75], l: [0, 1.42, 20.22] }, armC: { p: [0.8, 1.3, 20.62], l: [0, 1.26, 20.3] }, armA: { p: [1.1, 1.3, 19.3], l: [0, 1.27, 19.72] }, armB: { p: [1.1, 1.3, 20.7], l: [0, 1.27, 20.28] }, shoe: { p: [1.0, 0.45, 20.7], l: [0, 0.05, 20.05] }, socks: { p: [1.1, 0.36, 20.55], l: [0, 0.3, 20] }, socksB: { p: [-1.1, 0.36, 20.55], l: [0, 0.3, 20] }, thighL: { p: [0.01, 0.9, 22.3], l: [0, 0.85, 20] }, thighR: { p: [0.01, 0.9, 17.7], l: [0, 0.85, 20] }, legsB: { p: [-2.0, 1.0, 20.6], l: [0, 0.85, 20] }, neckR: { p: [-0.8, 2.1, 20.7], l: [0, 1.72, 20] } };
    r.debug = CLOSE[view] || (view === 'front' ? { p: [4.5, 1.1, 20.01], l: [0, 0.95, 20] } : view === 'back' ? { p: [-4.5, 1.1, 20.01], l: [0, 0.95, 20] } : { p: [0.01, 1.1, 24.5], l: [0, 0.95, 20] });
  }, [anim, t, slot, view]);
  await pg.waitForTimeout(900);
  await pg.evaluate(([anim, t]) => { const p = window.__poseP; p.anim = anim; p.animT = +t || 0; window.__holdT = +t || 0; }, [anim, t]);
  await pg.waitForTimeout(+(process.env.HOLD || 2500));
  if (process.env.HIDE) await pg.evaluate((h) => { const P = __g27.renderer.players; for (const k of h.split(',')) { const m = P.parts?.[k] || P[k]; if (m) m.visible = false; } }, process.env.HIDE); // HIDE=printed,shell: find which part draws something
  console.log(item, await pg.evaluate(() => { const P = __g27.renderer.players; let out = null; P.onFoot = (i, s, foot, p) => { if (p === window.__poseP) { const e = foot.elements; window.__ft = [+(e[12] - p.x).toFixed(3), +e[13].toFixed(3), +(e[14] - p.z).toFixed(3), +p.facing.toFixed(2)]; } }; P.onPose = (i, p, pose) => { if (p === window.__poseP) out = JSON.stringify({ foot: window.__ft, anim: p.anim, arms: pose.arms.map((a) => [a.pitch, a.elbow, a.out].map((v) => +v.toFixed(2))), legs: pose.legs.map((l) => [l.hip, l.knee].map((v) => +v.toFixed(2))), crouch: +pose.crouch.toFixed(2), rp: +(pose.rootPitch || 0).toFixed(2), lean: +(pose.lean || 0).toFixed(2), t: +(p.animT || 0).toFixed(2) }); }; return new Promise((r) => setTimeout(() => r(out), 300)); }));
  if (process.env.OPP) console.log(await pg.evaluate(() => { const p = window.__poseP; return __g27.session.sim.players.filter((q) => q.team !== p.team && Math.hypot(q.x - p.x, q.z - p.z) < 3).map((q) => [q.x, q.z, q.state, q.anim, q.team, p.team]); }));
  await pg.screenshot({ path: `${out}${prefix}_${anim}_${t || 0}_${slot}_${view}.png` });
  await pg.evaluate(() => { const p = window.__poseP; p.x = p.px = -40; p.z = p.pz = -20; });
}
await b.close();
