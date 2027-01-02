// The website's offline copy (tools/site.mjs writes this to dist-site/sw.js with FILES and VERSION on top, and to
// play/sw.js so a copy saved by the first version, which only covered /play/, moves on).
// Install saves every file the game needs. The page itself comes from the network when there is one, so nobody
// stays on an old version; with no network (or one that doesn't answer) it comes from the saved copy.
const CACHE = `g27-${VERSION}`;
const tell = async (msg) => (await self.clients.matchAll({ includeUncontrolled: true })).forEach((c) => c.postMessage(msg));

// The host answers a file it no longer has (a newer deploy) with its front page, status 200: never save that as the file.
const good = (url, res) => !!res?.ok && (url === '/play/' || !/text\/html/.test(res.headers.get('content-type') || ''));
const keep = async (cache, url) => {
  // A file under assets/ has its content in its name: one saved by the last version is still right.
  let res = url.includes('/assets/') ? await caches.match(url) : null;
  if (!good(url, res)) res = await fetch(url, { cache: 'no-cache' });
  if (!good(url, res)) throw new Error(`${res.status} ${url}`);
  // Safari refuses to open a page from a redirected response.
  await cache.put(url, res.redirected ? new Response(res.body, res) : res);
};

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), todo = [...FILES];
  let done = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let url; (url = todo.shift());) {
      await keep(cache, url);
      tell({ offline: Math.floor((++done / FILES.length) * 100) });
    }
  }));
})()));

// "Saved" is only said after looking: a phone can throw saved files away. Anything missing is fetched again.
self.addEventListener('message', (e) => {
  if (e.data !== 'check') return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    let saved = true;
    for (const url of FILES) if (!(await cache.match(url, { ignoreVary: true }))) await keep(cache, url).catch(() => { saved = false; });
    e.source.postMessage({ saved });
  })());
});

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('g27-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

// Any address on the site opens the game with no network: an icon or a typed address need not be exactly /play/.
const page = async (req) => {
  const net = fetch(req), game = new URL(req.url).pathname === '/play/';
  try {
    const res = await (game ? Promise.race([net, new Promise((_, no) => setTimeout(no, 4000))]) : net);
    if (res.status < 500) return res;
  } catch { /* no network, or one that never answers */ }
  const saved = await caches.match('/play/');
  if (!saved) return net;
  return game ? saved : Response.redirect('/play/'); // the game's files are found relative to /play/
};

const file = async (req) => {
  const hit = await caches.match(req, { ignoreSearch: true, ignoreVary: true });
  if (!hit) return fetch(req);
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!range) return hit;
  // iPhones only play sound that answers a range request with that piece.
  const all = await hit.blob(), from = +range[1], to = Math.min(range[2] ? +range[2] : all.size - 1, all.size - 1);
  return new Response(all.slice(from, to + 1), { status: 206, headers: { 'Content-Type': hit.headers.get('Content-Type') || '', 'Content-Range': `bytes ${from}-${to}/${all.size}`, 'Content-Length': to - from + 1 } });
};

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(req.mode === 'navigate' ? page(req) : file(req));
});
