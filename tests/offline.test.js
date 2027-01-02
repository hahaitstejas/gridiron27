// The website's offline copy (tools/sw.js): iPhone sound asks for pieces of a file, and the page still opens with no network.
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const load = (saved, fetch) => {
  const on = {}, self = { location: { origin: 'https://g' }, addEventListener: (k, f) => { on[k] = f; } };
  const caches = { match: async (k) => saved[typeof k === 'string' ? k : new URL(k.url).pathname]?.clone() };
  new Function('VERSION', 'FILES', 'self', 'caches', 'fetch', readFileSync('tools/sw.js', 'utf8'))('1', [], self, caches, fetch);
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
});

describe('offline notice', () => {
  it('a progress message that arrives late does not cover "Ready"', async () => {
    let note, onMessage;
    const navigator = { serviceWorker: { addEventListener: (_, f) => { onMessage = f; }, startMessages() {}, register: async () => ({ active: {} }) } };
    const document = { createElement: () => (note = { style: {}, remove() {} }), body: { append() {} } };
    new Function('navigator', 'document', 'window', 'setTimeout', readFileSync('site/offline.js', 'utf8'))(navigator, document, {}, () => 0);
    await new Promise((r) => setTimeout(r));
    onMessage({ data: { offline: 99 } });
    expect(note.textContent).toBe('Ready to play offline');
  });
});
