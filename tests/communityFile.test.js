// Community files: plain JSON while it fits, gzip when a league full of photos doesn't; both open again.
import { describe, it, expect } from 'vitest';
import { packFile, unpackFile } from '../src/online/backend.js';

describe('community files', () => {
  it('a small file stays readable JSON for older versions of the game', async () => {
    const t = JSON.stringify({ a: 1 }), b = await packFile(t);
    expect(await b.text()).toBe(t); expect(await unpackFile(b)).toBe(t);
  });
  it('a big one is packed under the 10 MB bucket and comes back the same', async () => {
    let x = 1; const bytes = Buffer.alloc(9.1 * 1024 * 1024); // like photos: base64 of bytes that don't compress
    for (let i = 0; i < bytes.length; i++) bytes[i] = (x = (x * 48271) % 2147483647) >> 8;
    const t = bytes.toString('base64'), b = await packFile(t);
    expect(t.length).toBeGreaterThan(12 * 1024 * 1024); expect(b.size).toBeLessThan(10 * 1024 * 1024);
    expect(await unpackFile(b) === t).toBe(true);
  });
});
