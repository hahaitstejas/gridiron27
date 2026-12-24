// The contact lab's hits on screen, same cameras every time, plus how solid they look.
//   node tools/shots/contact-film.mjs [dir] [--only <regex>] [--numbers]     (dev server on :5173; URL env to change; --numbers = no pictures)
// Writes one sheet per hit (6 moments) and prints: overlap = how far the two bodies sit inside each other (yd, median / worst
// while they touch); bent = the worst degrees any elbow, knee or neck goes past its limit; slide = share of grounded
// foot frames where a man's foot skates (on his feet, or hanging on a runner); pop = the biggest one-tick hip jump while getting up (yd);
// gap = air between the runner and the nearest tackler, as drawn, on the tick he is brought down (yd; 0 = they touch).
// shortcut: shoulders and hips have no limit yet; add them with the ragdoll limits.
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const i = process.argv.indexOf('--only'), ONLY = i > 0 ? process.argv[i + 1] : '';
const out = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/tmp/g27film') + '/';
const NUMBERS = process.argv.includes('--numbers');
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: NUMBERS ? { width: 64, height: 48 } : { width: 480, height: 360 } });
const errors = [];
pg.on('pageerror', (e) => errors.push(e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ controls: 'pad', graphics: 'high', intro: false, time: 'day', weather: 'clear', stats: false })));
await pg.goto(process.env.URL || 'http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed: 7, speed: 4 }));
await pg.waitForFunction(() => { const s = __g27.session; return s?.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap'; }, null, { timeout: 300000 });
const names = await pg.evaluate(async () => {
  const L = window.__lab = { ...(await import('/tools/contact-scenes.js')), ...(await import('/src/render/body.js')), separate: (await import('/src/render/presentation.js')).separate };
  L.STEP = (await import('/src/core/constants.js')).STEP;
  const s = __g27.session, r = __g27.renderer;
  s.tick = () => {}; __g27.speed = 1;
  L.draw = r.drawSim.bind(r); r.drawSim = () => {}; // the main loop keeps rendering; only we move the players
  L.time = 100;
  document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas')) e.style.visibility = 'hidden'; });
  Object.assign(L.SCENES = {}, L.SCENARIOS, L.DOWN_MEN, L.SACKS);
  return Object.keys(L.SCENES);
});

const rows = [];
for (const name of names.filter((n) => !ONLY || new RegExp(ONLY).test(n))) {
  const slug = name.replace(/\W+/g, '-');
  await pg.evaluate((name) => {
    const L = window.__lab, s = __g27.session, r = __g27.renderer, T = r.players;
    const sc = L.makeScene(L.SCENES[name], 1);
    for (const p of sc.sim.players) if (p !== sc.c && !sc.ds.includes(p)) { p.x = p.px = -55; p.z = p.pz = 40 + p.id; }
    s.sim = sc.sim; T.setColors(sc.sim, s.teams);
    const men = [sc.c, ...sc.ds].map((p) => sc.sim.players.indexOf(p));
    // They come in at a run: no stance to stand up out of (the legs' 0.4 s blend from it used to count as skating).
    for (const i of men) { sc.sim.players[i].anim = 'run'; T.lastAnim[i] = undefined; T.gait.s[i] = undefined; T.gait.state(i).w = 1; }
    const spawn = L.spawn ||= T.rag.spawn; T.rag.spawn = (i, ...a) => (men.includes(i) ? spawn.call(T.rag, i, ...a) : null); // the parked men lie down too: keep the physics for ours
    const B = L.BIND, BONE = L.BONE;
    // [bone, the point its limb ends at (bone frame), radius]
    const LIMBS = [[BONE.hips, [0, B.spineY || 0.1, 0], 0.14], [BONE.chest, [0, B.shY, 0], 0.17], [BONE.head, [0, 0.14, 0], 0.14],
      ...[BONE.shL, BONE.shR].map((k) => [k, [0, -B.upper, 0], 0.065]), ...[BONE.elL, BONE.elR].map((k) => [k, [0, -B.fore, 0], 0.055]),
      ...[BONE.hipL, BONE.hipR].map((k) => [k, [0, -B.thigh, 0], 0.085]), ...[BONE.kneeL, BONE.kneeR].map((k) => [k, [0, -B.shin, 0], 0.065])];
    const at = (m, v) => { const e = m.elements; return [e[12] + e[0] * v[0] + e[4] * v[1] + e[8] * v[2], e[13] + e[1] * v[0] + e[5] * v[1] + e[9] * v[2], e[14] + e[2] * v[0] + e[6] * v[1] + e[10] * v[2]]; };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
    const segDist = (p1, q1, p2, q2) => { // closest points of two segments
      const d1 = sub(q1, p1), d2 = sub(q2, p2), rr = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, rr), c = dot(d1, rr), bb = dot(d1, d2), den = a * e - bb * bb;
      const cl = (x) => Math.max(0, Math.min(1, x));
      let u = den > 1e-9 ? cl((bb * f - c * e) / den) : 0, v = e > 1e-9 ? (bb * u + f) / e : 0;
      if (v < 0 || v > 1) { v = cl(v); u = a > 1e-9 ? cl((bb * v - c) / a) : 0; }
      return len(sub([p1[0] + d1[0] * u, p1[1] + d1[1] * u, p1[2] + d1[2] * u], [p2[0] + d2[0] * v, p2[1] + d2[1] * v, p2[2] + d2[2] * v]));
    };
    const deg = 180 / Math.PI;
    const M = L.M = { sc, men, overlap: [], bent: 0, bentAt: '', slide: 0, feet: 0, pop: 0, ticks: 0, prev: [], contact: null, focus: null };
    M.tick = (getup) => {
      sc.step(); L.time += L.STEP; L.draw(sc.sim, 1, L.time, null); M.ticks++;
      const men3 = men.map((i) => ({ i, p: sc.sim.players[i], A: T.boneFrames(i) }));
      const segs = men3.map(({ A }) => LIMBS.map(([k, end, rad]) => ({ a: at(A[k], [0, 0, 0]), b: at(A[k], end), r: rad * len([A[k].elements[0], A[k].elements[1], A[k].elements[2]]) })));
      let worst = 0, where = '', near = 99;
      for (let x = 0; x < segs.length; x++) for (let y = x + 1; y < segs.length; y++) segs[x].forEach((s1, k1) => segs[y].forEach((s2, k2) => {
        const o = s1.r + s2.r - segDist(s1.a, s1.b, s2.a, s2.b);
        if (x === 0) near = Math.min(near, -o);
        if (o > worst) { worst = o; where = `${Object.keys(BONE).find((k) => BONE[k] === LIMBS[k1][0])}-${Object.keys(BONE).find((k) => BONE[k] === LIMBS[k2][0])} ${men3[x].p.anim}${T.rag.get(men3[x].i) ? '*' : ''}/${men3[y].p.anim}${T.rag.get(men3[y].i) ? '*' : ''}`; }
      }));
      if (M.gap == null && sc.c.state !== 'active') M.gap = Math.max(0, near);
      if (worst > 0) { M.overlap.push(worst); if (worst >= Math.max(...M.overlap)) M.overAt = `${where} t${M.ticks - (M.contact || M.ticks)}`; (M.log ||= []).push([M.ticks, worst, where]); if (!M.contact) M.contact = M.ticks; }
      for (const [n, { i, p, A }] of men3.entries()) {
        const dir = (k) => { const s = segs[n][LIMBS.findIndex((q) => q[0] === k)]; return sub(s.b, s.a); };
        const ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (len(u) * len(v) || 1)))) * deg;
        // elbows / knees bend up to 2.6 rad; the neck 60 degrees off the chest
        for (const [k, parent, max, label] of [[BONE.elL, BONE.shL, 149, 'elbow'], [BONE.elR, BONE.shR, 149, 'elbow'], [BONE.kneeL, BONE.hipL, 149, 'knee'], [BONE.kneeR, BONE.hipR, 149, 'knee'], [BONE.head, BONE.chest, 60, 'neck']]) {
          const over = ang(dir(k), dir(parent)) - max;
          if (over > M.bent) { M.bent = over; M.bentAt = label; M.bentWhen = `${p.anim}${T.rag.get(i) ? '*' : ''} t${M.ticks - (M.contact || 0)}`; }
        }
        const hips = at(A[BONE.hips], [0, 0, 0]), feet = [BONE.footL, BONE.footR].map((k) => at(A[k], [0, 0, 0]));
        const was = M.prev[n];
        if (was && getup && p.anim === 'getup') { const j = len(sub(hips, was.hips)); if (j > M.pop) { M.pop = j; M.popAt = `${n} ${p.animT.toFixed(2)}s [${sub(hips, was.hips).map((v) => v.toFixed(2))}]`; } }
        if (was && !getup && (p.state === 'active' || p.anim === 'wrap') && !['falling', 'down', 'tackle', 'tackle_dive'].includes(p.anim)) feet.forEach((f, k) => {
          if (f[1] > 0.14 || f[1] > feet[1 - k][1]) return; // the stance foot: the lower of the two
          M.feet++; if (Math.hypot(f[0] - was.feet[k][0], f[2] - was.feet[k][2]) / L.STEP > 1.5) M.slide++;
        });
        M.prev[n] = { hips, feet };
      }
    };
    M.cam = () => { const c = sc.c; M.focus = M.focus || { x: c.x, z: c.z }; M.focus.x += (c.x - M.focus.x) * 0.5; M.focus.z += (c.z - M.focus.z) * 0.5;
      r.rig.debug = { p: [M.focus.x + 0.6, 1.9, M.focus.z + 4.6], l: [M.focus.x, 0.8, M.focus.z] }; };
  }, name);
  // Run to just before contact, then photograph at fixed times after it. Contact = first body overlap (or 1.5 s).
  const shot = async (k) => { await pg.evaluate(() => window.__lab.M.cam()); await pg.waitForTimeout(350); await pg.screenshot({ path: `${out}${slug}_${k}.png` }); };
  await pg.evaluate(() => { const M = window.__lab.M; for (let k = 0; k < 90 && !M.contact; k++) M.tick(); });
  let done = 0;
  for (const [k, after] of [0, 6, 15, 30, 54, 120].entries()) {
    await pg.evaluate((n) => { for (let k = 0; k < n; k++) window.__lab.M.tick(); }, after - done);
    done = after;
    if (!NUMBERS) await shot(k);
  }
  rows.push(await pg.evaluate((name) => {
    const L = window.__lab, M = L.M;
    const ps = M.men.map((i) => M.sc.sim.players[i]), da = __g27.renderer.players.drawnAt, dead = M.sc.sim.state !== 'live', n = ps.length - 1;
    for (let k = 0; k < 60; k++) { if (dead) L.separate(ps, null, da); M.tick(); }
    M.prev = [];
    const at = new Map(ps.map((p, k) => [p, k ? Math.round((n - k) * 84 / n) : 93])); // off the pile from the top, the runner last: presentation.js startHuddle
    for (let k = 0; k < 170; k++) {
      for (const [p, t] of at) if (k === t && (p.state === 'down' || p.state === 'tackled')) { p.state = 'active'; p.anim = 'getup'; p.animT = 0; p.upT = 1.05; p.wrapOn = null; p.wrap = null; }
      for (const [p, t] of at) if (p.upT && k > t && k <= t + 62) { p.anim = 'getup'; p.animT = (k - t) / 60; }
      L.separate(ps, null, da); M.tick(true);
    }
    const o = [...M.overlap].sort((a, c) => a - c);
    return { name, gap: M.gap, med: o[o.length >> 1] || 0, max: o[o.length - 1] || 0, bent: M.bent, bentAt: M.bentAt, bentWhen: M.bentWhen || '', overAt: M.overAt || '', popAt: M.popAt || '', log: M.log || [], slide: M.feet ? M.slide / M.feet : 0, pop: M.pop };
  }, name));
  if (NUMBERS) continue;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${out}${slug}_%d.png`, '-vf', 'tile=3x2', '-frames:v', '1', `${out}${slug}.png`]);
  for (let k = 0; k < 6; k++) rmSync(`${out}${slug}_${k}.png`);
}
await b.close();
console.log('hit                    overlap med / worst   bent        slide    pop   gap   worst overlap (parts, anims, * = physics body, ticks after contact) | worst bend | biggest pop (man, s into getting up, [x,y,z])');
if (process.env.LOG) writeFileSync(process.env.LOG, JSON.stringify(rows));
for (const r of rows) console.log(`${r.name.padEnd(23)}${r.med.toFixed(3)} / ${r.max.toFixed(3)}        ${(r.bent.toFixed(0) + ' ' + r.bentAt).padEnd(12)}${(100 * r.slide).toFixed(0).padStart(4)}%  ${r.pop.toFixed(2).padStart(5)}  ${(r.gap?.toFixed(2) ?? '-').padStart(4)}   ${r.overAt} | ${r.bentWhen} | ${r.popAt}`);
if (errors.length) { console.log('PAGE ERRORS', errors); process.exit(1); }
