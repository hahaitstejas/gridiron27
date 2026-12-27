import { it, expect } from 'vitest';
import { rosterMove } from '../src/ui/online.js';

it('the account roster: copy only the side that changed, ask when both did, never overwrite blindly', () => {
  const synced = { l: 'a', r: 'a' };
  expect(rosterMove(null, null, null)).toBe('none');
  expect(rosterMove('a', null, null)).toBe('push'); // first device
  expect(rosterMove(null, 'a', null)).toBe('pull'); // a fresh device
  expect(rosterMove('a', 'b', synced)).toBe('pull'); // the other device changed it
  expect(rosterMove('b', 'a', synced)).toBe('push'); // this one did
  expect(rosterMove('b', 'c', synced)).toBe('ask');
  expect(rosterMove('b', 'c', null)).toBe('ask'); // never synced here: both are somebody's work
  expect(rosterMove('a2', 'a', { l: 'a2', r: 'a' })).toBe('same'); // loading changed a detail: no ping-pong
});
