import { test, expect } from 'vitest';
import { pictureWatch } from '../src/render/pictureWatch.js';

test('a lost picture holds the game, then reloads, even if the browser hands a half picture back', () => {
  let lost = false;
  const watch = pictureWatch(() => lost, 700);
  expect(watch(0)).toBe('ok');
  lost = true;
  expect(watch(100)).toBe('wait');
  lost = false;
  expect(watch(500)).toBe('wait');
  expect(watch(900)).toBe('reload');
});
