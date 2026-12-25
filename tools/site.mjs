// The game's own website (`npm run build:site`, output dist-site/): the page in site/ at the top, the game under play/.
// The host runs this on every push to main. Nothing here may name the owner or link to GitHub or itch.
import { execSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';

process.chdir(new URL('..', import.meta.url).pathname);
rmSync('dist-site', { recursive: true, force: true });
execSync('npx vite build --mode web --outDir dist-site/play', { stdio: 'inherit' });
cpSync('site', 'dist-site', { recursive: true });
for (const f of ['day', 'snow', 'night']) cpSync(`docs/screens/${f}.jpg`, `dist-site/${f}.jpg`);
cpSync('node_modules/@fontsource/oswald/files/oswald-latin-700-normal.woff2', 'dist-site/oswald.woff2'); // the game's own title font
