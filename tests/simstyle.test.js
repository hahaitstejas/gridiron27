import { describe, it, expect } from 'vitest';
import { downText } from '../src/game/match.js';

describe('Simulation style and the chain measurement', () => {
  it('hides the down while the chains are out', () => {
    expect(downText({ measuring: true, phase: 'scrimmage' })).toBe('Measuring');
  });
});
