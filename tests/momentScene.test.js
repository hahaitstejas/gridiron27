import { describe, it, expect } from 'vitest';
import { momentScene } from '../src/render/presentation.js';
import { SCENES, SEASON_MAX, sceneLedger, byMood } from '../src/render/sceneLibrary.js';

const sim = (o) => ({ offIdx: 0, down: 2, isKick: false, result: {}, players: [{ rid: 'qb' }], ball: { thrower: 0 }, ...o });

describe('what a play calls for on the sideline', () => {
  it('knows the mistake, the big moment and a plain change of possession', () => {
    expect(momentScene(sim({ result: { interception: true } }), 1)).toEqual({ mood: 'bad', team: 0, blame: 'qb' });
    expect(momentScene(sim(), 1, { team: 0, rid: 'rb' })).toEqual({ mood: 'bad', team: 0, blame: 'rb' });
    expect(momentScene(sim({ down: 4 }), 1)).toEqual({ mood: 'bad', team: 0, coach: true });
    expect(momentScene(sim({ isKick: true, kick: { type: 'punt' } }), 1)).toEqual({ mood: 'calm', team: 0 });
    expect(momentScene(sim({ result: { sack: true } }), 0)).toEqual({ mood: 'good', team: 1 });
    expect(momentScene(sim(), 0)).toBe(null);
    expect(momentScene(sim({ result: { touchdown: 0 } }), 1)).toBe(null);
  });
});

describe('no cutscene twice', () => {
  it('has something for every mood and never repeats in a game', () => {
    for (const mood of ['calm', 'bad', 'good', 'score']) {
      const l = sceneLedger(), ids = byMood(mood), got = ids.map(() => l.take(ids));
      expect(ids.length).toBeGreaterThanOrEqual(5);
      expect(new Set(got).size).toBe(ids.length);
      expect(l.take(ids)).toBe(null);
    }
    for (const s of Object.values(SCENES)) expect(s.men.length).toBeGreaterThan(0);
  });
  it('shows none more than the season limit, least seen first', () => {
    const season = { a: SEASON_MAX, b: 2 };
    expect(sceneLedger(season).take(['a', 'b', 'c'])).toBe('c');
    for (let g = 0; g < 30; g++) sceneLedger(season).take(['a', 'b', 'c']);
    expect(Math.max(season.a, season.b, season.c)).toBe(SEASON_MAX);
  });
  it('spreads them over the game, except the scorer on the bench', () => {
    const l = sceneLedger({}, 17);
    l.at = 0;
    expect(l.take(['a'])).toBe('a');
    expect(l.take(['b'])).toBe(null);
    expect(l.take(['c'], true)).toBe('c');
  });
});
