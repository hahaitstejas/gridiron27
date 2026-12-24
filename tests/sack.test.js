// Dec 24, the owner: a hit stick went through the quarterback and he still threw a completion.
import { it, expect } from 'vitest';
import { makeScene } from '../tools/contact-scenes.js';

it('a hit stick, dive or run into a standing passer puts him down', () => {
  for (const move of ['hitstick', 'tackle_dive', undefined]) for (const at of [0, 60, 120, 180]) for (let seed = 1; seed <= 15; seed++) {
    const { c, step } = makeScene({ still: true, tacklers: [{ at, speed: 5, dist: 3, bulk: 0.35, move }] }, seed);
    for (let i = 0; i < 120 && c.state !== 'tackled'; i++) step();
    expect(c.state, `${move} from ${at}, seed ${seed}`).toBe('tackled');
  }
});
