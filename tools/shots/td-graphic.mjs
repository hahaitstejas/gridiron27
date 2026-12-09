// Photographs the scoring bottom-third (hud.tdGraphic) over every scorebug layout, with and without the league ticker,
// and reports overlaps with the scorebug. Usage: node tools/shots/td-graphic.mjs [outDir] [WxH ...]
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const out = (process.argv[2] || '/tmp/g27td') + '/';
const sizes = (process.argv.slice(3).length ? process.argv.slice(3) : ['1280x720', '1920x1080']).map((s) => s.split('x').map(Number));
const PKGS = [null, { id: 'night', label: 'PRIME TIME', color: '#ffd34d' }, { id: 'mon', label: 'MONDAY NIGHT', color: '#ff8a2f', mark: 'MNG' },
  { id: 'thu', label: 'THURSDAY NIGHT', color: '#8f6bff', mark: 'TNG' }];
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const fails = [];
for (const [w, h] of sizes) {
  const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.addInitScript(() => localStorage.setItem('g27.settings', JSON.stringify({ graphics: 'low', intro: false, time: 'day', weather: 'clear' })));
  await pg.goto('http://localhost:5173/'); await pg.waitForTimeout(4000);
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
  await pg.evaluate(() => __g27.startGame({ ...__g27.prefs, side: 'cpu', quarterMinutes: 5, time: 'day', weather: 'clear' }, { seed: 7, speed: 4 }));
  for (let i = 0; i < 3000; i++) {
    await pg.waitForTimeout(100);
    if (await pg.evaluate(() => { const s = __g27.session; return s.match.phase === 'scrimmage' && s.state === 'presnap'; })) break;
  }
  await pg.evaluate(() => { __g27.speed = 0; });
  for (const pk of PKGS) for (const ticker of [false, true]) for (const word of ['TOUCHDOWN', 'PICK SIX', 'SAFETY']) {
    if (word !== 'TOUCHDOWN' && (pk || ticker || w !== 1280)) continue;
    const r = await pg.evaluate(({ pk, ticker, word }) => {
      const s = __g27.session, hud = __g27.hud;
      hud.pkg = pk; hud.bugTake = null; hud._bugKey = null;
      s.ticker = ticker ? [{ away: 'BOS', home: 'CHI', q: [[7, 7, 0, 0], [3, 7, 7, 0]], final: [17, 21] }, { away: 'NYK', home: 'DAL', q: [[0, 3, 0, 0], [7, 3, 0, 0]], final: [10, 3] }] : null; document.querySelector('#scoreticker').dataset.key = '';
      hud.renderTicker?.(s); hud.renderBug(s);
      const t = s.teams[0], p = word === 'SAFETY' ? null : t.roster.find((q) => q.pos === 'WR');
      hud.tdGraphic(t, p, word);
      return true;
    }, { pk, ticker, word });
    await pg.waitForTimeout(600);
    // the software renderer is too slow for the page's animation clock to move: jump the entrance to its end
    await pg.evaluate(() => document.getAnimations().filter((a) => /^tg(Panel|Photo|Tag|Word)$/.test(a.animationName)).forEach((a) => a.finish()));
    await pg.waitForTimeout(600);
    const box = await pg.evaluate(() => {
      const g = document.querySelector('#tdgfx').getBoundingClientRect();
      const bug = document.querySelector('#scorebug'), els = [...bug.querySelectorAll('*')].filter((n) => !n.closest('.bug-stack'));
      const top = els.reduce((t, n) => { const q = n.getBoundingClientRect(); return q.width && q.height ? Math.min(t, q.top) : t; }, bug.getBoundingClientRect().top);
      const word = document.querySelector('#tdgfx .tg-word b').getBoundingClientRect();
      return { gBottom: Math.round(g.bottom), bugTop: Math.round(top), wordRight: Math.round(word.right), w: innerWidth, gTop: Math.round(g.top) };
    });
    const name = `${w}x${h}-${pk ? pk.id : 'std'}${ticker ? '-ticker' : ''}-${word.replace(' ', '')}`;
    const bad = box.gBottom > box.bugTop + 1 || box.wordRight > box.w;
    if (bad) fails.push(name);
    console.log(name, JSON.stringify(box), bad ? 'OVERLAP' : 'ok');
    await pg.screenshot({ path: out + name + '.png' });
  }
  await pg.close();
}
await b.close();
console.log(fails.length ? 'FAILS ' + fails.join(' ') : 'all clear');
