import { describe, it, expect } from 'vitest';
import { pressureOf } from '../src/data/pressure.js';
import { listDefPlays } from '../src/data/playbook.js';

const get = (id) => listDefPlays().find((p) => p.id === id);

describe('pressureOf', () => {
  it('Cover 3 is a 4-man rush with no blitzers', () => {
    const r = pressureOf(get('4_3_over__cover_3_sky'));
    expect(r.rushers).toBe(4);
    expect(r.blitzers).toEqual([]);
    expect(r.label).toBe('4-MAN RUSH · COVER 3 SKY');
  });
  it('Cover 0 Blitz sends more, and names the blitzers', () => {
    const r = pressureOf(get('nickel_over__edge_blitz_0'));
    expect(r.rushers).toBe(6);
    expect(r.blitzers.sort()).toEqual(['MLB', 'NB']);
    expect(r.label).toMatch(/^6-MAN PRESSURE · /);
    expect(r.gaps.length).toBeGreaterThan(0);
  });
  it('every defensive play yields a sane count', () => {
    for (const p of listDefPlays()) {
      const r = pressureOf(p);
      expect(r.rushers).toBeGreaterThanOrEqual(r.blitzers.length);
      expect(r.label.length).toBeGreaterThan(5);
    }
  });
});
