import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const { remoteImages } = createRequire(import.meta.url)('./tools/remote-images.cjs');
// Dev server: /remote?u=<image url> relays web logos / face photos (see tools/remote-images.cjs).
const relay = () => ({ name: 'g27-remote-images', configureServer(server) { const h = remoteImages('node_modules/.cache/g27-remote'); server.middlewares.use((req, res, next) => { if (!h(req, res)) next(); }); } });

// The offline file inlines every asset as base64: the stadium light maps use half-size copies there (tools/halfhdr.py;
// ~0.4 MB each instead of ~1.5 MB). The other builds keep the full 1k maps.
const halfEnvMaps = () => ({
  name: 'g27-half-env',
  enforce: 'pre',
  async resolveId(source, importer) {
    const m = /^(.*\/assets\/env\/.*)_1k\.hdr(\?url)?$/.exec(source);
    if (!m) return null;
    const r = await this.resolve(`${m[1]}_512.hdr${m[2] || ''}`, importer, { skipSelf: true });
    return r || null;
  },
  // @fontsource lists a .woff fallback after every .woff2; every browser we support reads woff2, so the offline file drops
  // the fallbacks (each font was inlined twice: ~1 MB).
  transform(code, id) {
    if (!/@fontsource\/.*\.css($|\?)/.test(id)) return null;
    return code.replace(/,\s*url\([^)]*\.woff\)\s*format\(["']woff["']\)/g, '');
  },
});

// The player body is float32 arrays whose last bits are noise that gzip can't pack: keep 13 of 23 (under 0.3 mm on a player)
// and the download is ~140 KB smaller. The file in the repo stays exact for the Blender tools.
const smallBody = () => ({
  name: 'g27-small-body',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/assets/human_b.json')) return null;
    const h = JSON.parse(code), round = (o, k) => {
      const u = new Uint32Array(new Uint8Array(Buffer.from(o[k], 'base64')).buffer);
      for (let i = 0; i < u.length; i++) u[i] = (u[i] + 512) & ~1023;
      o[k] = Buffer.from(u.buffer).toString('base64');
    };
    for (const k of ['position', 'body', 'skinWeight']) round(h, k);
    if (h.decals) for (const k of ['position', 'uv', 'skinWeight']) round(h.decals, k);
    return JSON.stringify(h);
  },
});

// Hosted builds: a browser-enforced rule that only the game's own scripts run, so text from another player's file can never
// become code, and the page can only talk to itself and Supabase. The offline file is all inline script, so it goes without.
const csp = () => ({
  name: 'g27-csp',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler(html) {
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n/g, '\n')).digest('base64')}'`);
    const rule = [`default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com ${inline.join(' ')}`, `style-src 'self' 'unsafe-inline'`,
      `img-src 'self' data: blob: https:`, `media-src 'self' data: blob:`, `font-src 'self' data:`, `worker-src 'self' blob:`,
      `connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co https://cloudflareinsights.com`, `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`].join('; ');
    return html.replace('<meta charset="UTF-8" />', `$&\n    <meta http-equiv="Content-Security-Policy" content="${rule}">`);
  } },
});

// A fingerprint of everything that decides a play. Online games run on both computers, so both must have the same one.
const simId = () => {
  const h = createHash('sha1');
  for (const d of ['core', 'data', 'sim', 'ai', 'game']) for (const f of fs.readdirSync(`src/${d}`, { recursive: true }).sort()) {
    const p = path.join('src', d, f);
    if (fs.statSync(p).isFile()) h.update(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  }
  h.update(fs.readFileSync('src/online/netplay.js', 'utf8').replace(/\r\n/g, '\n')); // the wire format: two versions of it can't play each other
  return h.digest('hex').slice(0, 10);
};

// `npm run build:offline` (mode "offline") inlines everything (JS, CSS, fonts) into one HTML file that opens from disk.
export default defineConfig(({ mode }) => ({
  define: { __SIM_ID__: JSON.stringify(simId()) },
  // "web" (GitHub Pages, .github/workflows/pages.yml): served from https://<user>.github.io/gridiron27/, so a relative base.
  base: mode === 'offline' || mode === 'web' ? './' : '/',
  // The offline file never copies public/ (personal league files stay out of it; use League → Saves & Files instead).
  // The public web build never copies public/ either: personal league files must never be published.
  publicDir: mode === 'offline' || mode === 'web' ? false : 'public',
  server: { port: 5173, open: false },
  build: mode === 'offline'
    ? { target: 'es2022', chunkSizeWarningLimit: 4000, outDir: 'dist-offline', assetsInlineLimit: 1e8, emptyOutDir: true }
    : mode === 'web' ? { target: 'es2022', chunkSizeWarningLimit: 2000, outDir: 'dist-web', emptyOutDir: true }
    : { target: 'es2022', chunkSizeWarningLimit: 2000 },
  plugins: mode === 'offline' ? [halfEnvMaps(), smallBody(), viteSingleFile()] : [relay(), smallBody(), csp()],
  test: { testTimeout: 180000, include: ['tests/**/*.test.js'], environment: 'node' },
}));
