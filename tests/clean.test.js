import { test, expect } from 'vitest';
import { clean } from '../src/online/clean.js';

test('other players\' text loses its markup, image data keeps no way out of src=""', () => {
  const v = clean({ a: '<img onerror=x>', logo: { dataUrl: 'data:image/png;x"><script>' }, b: ['<b>'], dataUrl: '"><svg>', n: 3, z: null });
  expect(v.a).toBe('img onerror=x');
  expect(v.logo.dataUrl).not.toMatch(/[<>"]/);
  expect(v.b).toEqual(['b']);
  expect(v.dataUrl).not.toMatch(/[<>]/);
  expect([v.n, v.z]).toEqual([3, null]);
});
