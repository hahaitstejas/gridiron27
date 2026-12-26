import { describe, it, expect } from 'vitest';
import { listOffPlays } from '../src/data/playbook.js';

describe('QB sneaks', () => {
  it('every sneak has the timed push', () => {
    const sneaks = listOffPlays().filter((p) => p.type === 'run' && /sneak/i.test(p.name));
    expect(sneaks.length).toBeGreaterThan(0);
    for (const p of sneaks) expect(p.push, p.id).toBe(true);
  });
});
