import { describe, it, expect } from 'vitest';
import { newerSave } from '../src/data/storage.js';

describe('league saves', () => {
  it('loads the newer copy when a save had to go to localStorage', () => {
    const old = { savedAt: '2026-12-01T00:00:00Z' }, fresh = { savedAt: '2026-12-02T00:00:00Z' };
    expect(newerSave(old, fresh)).toBe(fresh);
    expect(newerSave(fresh, old)).toBe(fresh);
    expect(newerSave(old, null)).toBe(old);
    expect(newerSave(undefined, fresh)).toBe(fresh);
    expect(newerSave(undefined, null)).toBe(null);
  });
});
