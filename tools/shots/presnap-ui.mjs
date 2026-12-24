// node tools/shots/presnap-ui.mjs <out.png> [offense|defense] : what a human sees at the line (a CPU game handed to a human there). URL env as in ready.mjs.
import { createRequire } from 'module';
import { toLineup } from './ready.mjs';
const require = createRequire(process.cwd() + '/package.json');
const { chromium } = require('playwright');
const [out = 'presnap.png', want = 'offense'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
await pg.addInitScript(() => { localStorage.setItem('g27.settings', JSON.stringify({ controls: 'pad', intro: false })); localStorage.setItem('g27.seenHelp', '9'); });
await toLineup(pg, { seed: 7 });
await pg.evaluate((want) => {
  const s = __g27.session, t = want === 'offense' ? s.offTeam : s.defTeam;
  s.humanTeams = [t]; s.sim.humanTeam = t; s.rebuildPresnap?.(); s.cpuSnapAt = 1e9; s.sim.camDir = want === 'offense' ? s.sim.dir : s.sim.dir;
}, want);
for (let i = 0; i < 3; i++) { await pg.keyboard.press('k'); await pg.waitForTimeout(1500); if (await pg.evaluate(() => __g27.app === 'game')) break; }
await pg.waitForTimeout(7000);
await pg.screenshot({ path: out });
console.log(await pg.evaluate(() => `${__g27.app} ${__g27.session.state} ${__g27.session.humanSide} hint: ${document.getElementById('hint')?.innerText}`));
await b.close();
