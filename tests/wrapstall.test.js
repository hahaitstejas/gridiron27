import { it, expect } from 'vitest';
import { SCENARIOS, makeScene } from '../tools/contact-scenes.js';

// A held runner going nowhere must go down or break free soon: two men stood locked upright looked frozen.
it('a lone man hanging on from behind finishes it quickly', () => {
  for (const seed of [1, 2, 3, 4]) {
    const s = makeScene(SCENARIOS.behind, seed);
    let held = 0;
    for (let i = 0; i < 360; i++) { s.step(); if (s.c.wrap) held++; }
    expect(held / 60).toBeLessThan(2.1);
  }
});
