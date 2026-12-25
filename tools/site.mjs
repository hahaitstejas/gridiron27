// The game's own website (`npm run build:site`, output dist-site/): the page in site/ at the top, the game under play/.
// The host runs this on every push to main.
import { execSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

process.chdir(new URL('..', import.meta.url).pathname);
rmSync('dist-site', { recursive: true, force: true });
execSync('npx vite build --mode web --outDir dist-site/play', { stdio: 'inherit' });
cpSync('site', 'dist-site', { recursive: true });
// One address per app for the bio links, so the visit counter can tell them apart.
for (const app of ['tt', 'ig', 'yt']) cpSync('site/index.html', `dist-site/${app}.html`);
for (const [from, to] of [['graduate/files/graduate-latin-400', 'graduate'], ['zilla-slab/files/zilla-slab-latin-500', 'zilla-500'], ['zilla-slab/files/zilla-slab-latin-700', 'zilla-700']]) cpSync(`node_modules/@fontsource/${from}-normal.woff2`, `dist-site/${to}.woff2`);
// Cloudflare Web Analytics, no cookies (the token is public). Only the website counts visits: not itch, not a local copy.
const beacon = `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "eda00b4d160942df91f29cabfe13ad58"}'></script>`;
for (const f of ['index.html', 'tt.html', 'ig.html', 'yt.html', 'play/index.html']) writeFileSync(`dist-site/${f}`, readFileSync(`dist-site/${f}`, 'utf8').replace('</body>', `${beacon}\n</body>`));
