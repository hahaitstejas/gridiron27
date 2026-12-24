import { describe, it, expect } from 'vitest';
import { listOffPlays, playFormation, mirrorOffPlay, getOffFormation } from '../src/data/playbook.js';

describe('per-play spots', () => {
  const play = listOffPlays().find((p) => !p.align);
  const slot = getOffFormation(play.formation).players.find((q) => q.s !== 'QB').s;
  it("swaps in the play's own spot and mirrors it", () => {
    const p = { ...play, align: { [slot]: [-1, 9] } };
    expect(playFormation(p).players.find((q) => q.s === slot).at).toEqual([-1, 9]);
    expect(playFormation(play)).toBe(getOffFormation(play.formation));
    expect(mirrorOffPlay(p).align[slot]).toEqual([-1, -9]);
  });
});
