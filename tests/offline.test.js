// The website's offline copy (tools/sw.js): iPhone sound asks for pieces of a file, and the page still opens with no network.
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const load = (saved, fetch, Res = Response) => {
  const on = {}, self = { location: { origin: 'https://g' }, addEventListener: (k, f) => { on[k] = f; } };
  const caches = { match: async (k) => saved[typeof k === 'string' ? k : new URL(k.url).pathname]?.clone() };
  new Function('VERSION', 'FILES', 'self', 'caches', 'fetch', 'Response', readFileSync('tools/sw.js', 'utf8'))('1', [], self, caches, fetch, Res);
  return (path, { mode = 'cors', range } = {}) => {
    let out;
    on.fetch({ request: { method: 'GET', mode, url: `https://g${path}`, headers: new Headers(range ? { range } : {}) }, respondWith: (r) => { out = r; } });
    return out;
  };
};

describe('offline copy', () => {
  const offline = () => Promise.reject(new TypeError('offline'));
  it('answers a range request with that piece of the saved file', async () => {
    const res = await load({ '/a.mp3': new Response('0123456789') }, offline)('/a.mp3', { range: 'bytes=2-4' });
    expect([res.status, res.headers.get('Content-Range'), await res.text()]).toEqual([206, 'bytes 2-4/10', '234']);
  });
  it('opens the saved page with no network, and the network page when there is one', async () => {
    const saved = { '/play/': new Response('old') };
    expect(await (await load(saved, offline)('/play/', { mode: 'navigate' })).text()).toBe('old');
    expect(await (await load(saved, async () => new Response('new'))('/play/', { mode: 'navigate' })).text()).toBe('new');
  });
  it('sends any other address on the site to the saved game with no network', async () => {
    const res = await load({ '/play/': new Response('old') }, offline, { redirect: (to) => `to ${to}` })('/ig', { mode: 'navigate' });
    expect(res).toBe('to /play/');
  });
});

describe('offline saved check', () => {
  const check = async (answer) => {
    const on = {}, kept = new Set();
    const self = { location: { origin: 'https://g' }, addEventListener: (k, f) => { on[k] = f; } };
    const caches = { match: async () => undefined, open: async () => ({ match: async (u) => kept.has(u), put: async (u) => kept.add(u) }) };
    new Function('VERSION', 'FILES', 'self', 'caches', 'fetch', readFileSync('tools/sw.js', 'utf8'))('1', ['/play/assets/a.js'], self, caches, async () => answer);
    let said, done;
    on.message({ data: 'check', source: { postMessage: (m) => { said = m; } }, waitUntil: (p) => { done = p; } });
    await done;
    return said.saved;
  };
  it('fetches a missing file again, and never takes a web page for it', async () => {
    expect(await check(new Response('x', { headers: { 'content-type': 'application/javascript' } }))).toBe(true);
    expect(await check(new Response('<html>', { headers: { 'content-type': 'text/html' } }))).toBe(false);
  });
});

describe('offline notice', () => {
  it('with no network, a copy saved by an older worker is not called a failure', async () => {
    let note, onMessage;
    const old = { active: { postMessage: () => onMessage({ data: { saved: true } }) } };
    const navigator = { serviceWorker: { addEventListener: (_, f) => { onMessage = f; }, startMessages() {}, getRegistration: async () => old, register: () => Promise.reject(new TypeError('offline')) } };
    const document = { createElement: () => (note = { style: {}, remove() {} }), body: { append() {} } };
    new Function('navigator', 'document', 'window', 'setTimeout', readFileSync('site/offline.js', 'utf8'))(navigator, document, {}, () => 0);
    await new Promise((r) => setTimeout(r));
    expect(note.textContent).toBe('Ready to play offline');
  });
  it('a progress message that arrives late does not cover "Ready"', async () => {
    let note, onMessage;
    const navigator = { serviceWorker: { addEventListener: (_, f) => { onMessage = f; }, startMessages() {}, getRegistrations: async () => [], register: async () => ({ active: { postMessage: () => onMessage({ data: { saved: true } }) } }) } };
    const document = { createElement: () => (note = { style: {}, remove() {} }), body: { append() {} } };
    new Function('navigator', 'document', 'window', 'setTimeout', readFileSync('site/offline.js', 'utf8'))(navigator, document, {}, () => 0);
    await new Promise((r) => setTimeout(r));
    onMessage({ data: { offline: 99 } });
    expect(note.textContent).toBe('Ready to play offline');
  });
});
