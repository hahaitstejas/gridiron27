import { describe, it, expect } from 'vitest';
import { listDefPlays, mirrorDefPlay, getDefFormation } from '../src/data/playbook.js';

describe('defense flips with the offense', () => {
  it('mirrors zones, man sides and alignment; twice = the original', () => {
    for (const p of listDefPlays()) {
      const m = mirrorDefPlay(p);
      expect(mirrorDefPlay(m)).toBe(p);
      const f = getDefFormation(p.formation), mf = getDefFormation(m.formation);
      f.players.forEach((q, i) => expect(mf.players[i].at[1]).toBe(-q.at[1]));
      for (const [k, v] of Object.entries(p.assign)) {
        if (v === 'man:RB' || v === 'man:TE' || !/_(l|r|ll|rr|lm|rm)$|man:[LR]\d/.test(v)) expect(m.assign[k]).toBe(v);
        else expect(m.assign[k]).not.toBe(v);
      }
    }
  });
});
