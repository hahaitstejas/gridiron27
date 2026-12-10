// Films one player moving in a given animation (backpedal, shuffle, run...) at a set speed, the camera riding along, to check
// locomotion (render/gait.js: planted feet, mocap, the backpedal / shuffle clip texture). The game's tick is stubbed; the page
// moves the man itself. Usage: node tools/shots/move-film.mjs <out.png> <anim> <forward yd/s> <right yd/s> [slot] [view] [frames]
// view: front (from in front of him), side (from his left). Writes a strip of frames ~0.12 s apart.
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const [outPng, anim = 'backpedal', fwd = '-5', right = '0', slot = 'LCB', view = 'front', nf = '8'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 420, height: 520 } });
pg.on('pageerror', (e) => console.log('ERR', e.message));
await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'medium', intro: false, time: 'day', weather: 'clear' })));
await pg.goto(process.env.URL || 'http://localhost:5173/'); await pg.waitForTimeout(4000);
await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed: 7, speed: 4 }));
for (let i = 0; i < 3000; i++) {
  await pg.waitForTimeout(100);
  if (await pg.evaluate(() => { const s = __g27.session; return s.match.phase === 'scrimmage' && s.sim?.state === 'presnap' && s.state === 'presnap'; })) break;
}
await pg.waitForTimeout(1000);
await pg.evaluate(([anim, fwd, right, slot, view]) => {
  const s = __g27.session; s.tick = () => {}; s.update && (s.update = () => {}); __g27.speed = 1; s.sim.state = 'live';
  const sim = s.sim, p = sim.players.find((q) => q.slot === slot) || sim.players[0];
  for (const q of sim.players) if (q !== p) { q.x = q.px = 45; q.z = q.pz = -20; }
  // facing +x: forward = +x, his right = -z (render/gait.js: right = (sin f, -cos f))
  p.x = p.px = -10; p.z = p.pz = 12; p.facing = p.pfacing = 0; p.anim = anim; p.animT = 0; p.state = 'active'; p.task = { type: 'zone' };
  const vx = +fwd, vz = -right;
  let last = performance.now();
  const step = () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    p.px = p.x; p.pz = p.z; p.x += vx * dt; p.z += vz * dt; p.vx = vx; p.vz = vz; p.anim = anim; p.animT += dt; p.facing = p.pfacing = 0;
    const r = __g27.renderer.rig;
    r.debug = view === 'side' ? { p: [p.x, 1.2, p.z + 5], l: [p.x, 0.9, p.z] } : { p: [p.x + 5, 1.3, p.z + 0.6], l: [p.x, 0.9, p.z] };
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}, [anim, fwd, right, slot, view]);
await pg.waitForTimeout(2500);
const shots = [];
for (let k = 0; k < +nf; k++) { shots.push(await pg.screenshot()); await pg.waitForTimeout(120); }
await b.close();
const { execFileSync } = await import('node:child_process');
const fs = await import('node:fs');
const dir = fs.mkdtempSync('/tmp/mvf-');
shots.forEach((s, k) => fs.writeFileSync(`${dir}/${k}.png`, s));
execFileSync('python3', ['-c', `
import sys
from PIL import Image
ims=[Image.open('${dir}/%d.png'%k).convert('RGB') for k in range(${+nf})]
w,h=ims[0].size; s=Image.new('RGB',(w*len(ims)//2, h*2))
for k,im in enumerate(ims): s.paste(im,((k%(len(ims)//2))*w,(k//(len(ims)//2))*h))
s.save('${outPng}')`]);
console.log('wrote', outPng);
