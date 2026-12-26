import { describe, it, expect } from 'vitest';
import { cpuUniform, uniformFor, uniformsClash } from '../src/data/uniforms.js';
import { defaultTeams } from '../src/data/teams.js';

describe('jerseys that look close', () => {
  const [home, away] = defaultTeams(), picks = ['away', 'away']; // both in white
  it('keeps what people picked and changes only the computer\'s set', () => {
    expect(cpuUniform(home, away, picks, [true, true])).toEqual(picks);
    for (const theirs of [[true, false], [false, true], [false, false]]) {
      const out = cpuUniform(home, away, picks, theirs);
      theirs.forEach((mine, i) => { if (mine) expect(out[i]).toBe(picks[i]); });
      expect(uniformsClash(uniformFor(home, out[0]), uniformFor(away, out[1]))).toBe(false);
    }
  });
});
