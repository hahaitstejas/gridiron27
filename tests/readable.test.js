import { it, expect } from 'vitest';
import { biggerType, solidInk } from '../src/ui/readable.js';
it('grows small type only and makes faded light text solid', () => {
  expect(biggerType('600 13px/1.3 var(--fb)')).toBe('600 15.5px/1.3 var(--fb)');
  expect(biggerType('40px')).toBe('40px');
  expect(solidInk('rgba(255, 255, 255, 0.5)')).toBe('rgba(255, 255, 255, 0.95)');
  expect(solidInk('rgba(0, 0, 0, 0.5)')).toBe('rgba(0, 0, 0, 0.5)');
});
