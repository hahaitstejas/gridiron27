import { describe, it, expect } from 'vitest';
import { momentScene } from '../src/render/presentation.js';

const sim = (o = {}) => ({ offIdx: 0, down: 1, isKick: false, result: {}, fouls: [], players: [{ rid: 'qb' }], ball: { thrower: 0 }, ...o });

describe('the scene fits the moment', () => {
  it('the man who gave it away gets the tablet', () => {
    expect(momentScene(sim({ result: { interception: true } }), 1)).toEqual({ kind: 'tablet', team: 0, blame: 'qb' });
    expect(momentScene(sim(), 1, { team: 0, rid: 'rb' })).toEqual({ kind: 'tablet', team: 0, blame: 'rb' });
    expect(momentScene(sim(), 0, { team: 0, rid: 'rb' })).toBe(null); // his own side fell on it
  });
  it('the head coach after a stop on fourth down or a miss; the punt team after a short drive', () => {
    expect(momentScene(sim({ down: 4 }), 1)).toEqual({ kind: 'hc', team: 0 });
    expect(momentScene(sim({ isKick: true, kick: { type: 'fg' } }), 1)).toEqual({ kind: 'hc', team: 0 });
    expect(momentScene(sim({ isKick: true, kick: { type: 'punt' } }), 1, null, { plays: 4 })).toEqual({ kind: 'talk', team: 0 });
    expect(momentScene(sim({ isKick: true, kick: { type: 'punt' } }), 1, null, { plays: 11 })).toBe(null);
  });
  it('shows nothing when nothing fits', () => {
    expect(momentScene(sim(), 0)).toBe(null);
    expect(momentScene(sim({ isKick: true, kick: { type: 'kickoff' } }), 1)).toBe(null);
    expect(momentScene(sim({ result: { touchdown: 0, interception: true } }), 1)).toBe(null);
  });
});
