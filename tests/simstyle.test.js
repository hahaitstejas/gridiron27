import { describe, it, expect } from 'vitest';
import { downText } from '../src/game/match.js';
import { momentScene } from '../src/render/presentation.js';

describe('Simulation style and the chain measurement', () => {
  it('hides the down while the chains are out', () => {
    expect(downText({ measuring: true, phase: 'scrimmage' })).toBe('Measuring');
  });
  it('looks at the bench on a change of possession only when counting scenes (Simulation)', () => {
    const sim = { offIdx: 0, down: 2, isKick: false, result: {}, players: [], ball: {} };
    expect(momentScene(sim, 1)).toBeNull();
    expect(momentScene(sim, 1, null, null, 0)).toEqual({ kind: 'water', team: 0 });
    expect(momentScene(sim, 0, null, null, 0)).toBeNull();
  });
});
