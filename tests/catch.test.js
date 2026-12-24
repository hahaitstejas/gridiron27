// Catches in traffic (sim/passing.js): one receiver, one defender, all ratings 75 (tools/catchlab.mjs).
import { describe, it, expect } from 'vitest';
import { rep, share } from '../tools/catchlab.mjs';

const hit = (speed, time, more) => ({ def: { at: 0, speed, time, blind: true, ...more } });

describe('catches in traffic', () => {
  it('a defender with his back to the ball never picks it off; the same man looking does', () => {
    const at = { at: 180 };
    expect(share({ def: { ...at, blind: true } }, 400, 'int')).toBe(0);
    expect(share({ def: at }, 400, 'int')).toBeGreaterThan(0.04);
    expect(share({ def: { at: 90, blind: true } })).toBeGreaterThan(share({ def: { at: 90 } }) + 0.08);
  });
  it('tapping Y in front of the receiver is a pick about half the time (Dec 24)', () => {
    const at = { def: { at: 180 } };
    expect(share({ ...at, mash: true }, 400, 'int')).toBeGreaterThan(0.42);
    expect(share({ ...at, mash: true }, 400, 'int')).toBeGreaterThan(share(at, 400, 'int') + 0.25);
  });
  it('a harder hit knocks more balls loose, and one long after the catch none', () => {
    const soft = share(hit(3, 0), 400, 'jarred'), hard = share(hit(9, 0), 400, 'jarred');
    expect(hard).toBeGreaterThan(soft + 0.1);
    expect(share(hit(9, 0.1), 400, 'jarred')).toBeGreaterThan(share(hit(9, 0.22), 400, 'jarred'));
    expect(share(hit(9, 0.45), 400, 'jarred')).toBe(0);
    expect(rep(hit(9, 0), 5).force).toBeGreaterThan(rep(hit(3, 0), 5).force); // the sound and buzz follow it
  });
  it('strong sure hands hold on through it', () => {
    const r = (v) => ({ ...hit(9, 0), rec: { r: { catching: v, strength: v } } });
    expect(share(r(60), 400, 'jarred')).toBeGreaterThan(share(r(95), 400, 'jarred') + 0.05);
  });
  it('the man between him and the ball, and the taller man on a high ball, win it more often', () => {
    expect(share({ def: { at: 180 } })).toBeLessThan(share({ def: { at: 0 } }) - 0.2);
    expect(share({ high: true, def: { at: 90, height: 2.14 } })).toBeLessThan(share({ high: true, def: { at: 90, height: 1.92 } }) - 0.1);
  });
  it('through him before the ball is interference, as it arrives is not', () => {
    expect(share({ ...hit(9, -0.25), flags: 1 }, 400, 'dpi')).toBeGreaterThan(0.1);
    expect(share({ ...hit(9, 0), flags: 1 }, 400, 'dpi')).toBe(0);
  });
  it('a ball knocked out right after the catch is incomplete, and the same seed plays out the same', () => {
    let seen = 0;
    for (let s = 1; s < 80; s++) {
      const a = rep(hit(9, 0.12), s), b = rep(hit(9, 0.12), s);
      expect(b).toEqual(a);
      if (a.events.includes('catch') && a.jarred && a.events.includes('incomplete')) seen++;
    }
    expect(seen).toBeGreaterThan(3);
  });
});
