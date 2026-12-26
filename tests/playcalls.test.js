import { describe, it, expect } from 'vitest';
import { chooseOffense, chooseDefense, suggestPlays, fourthDecision } from '../src/ai/playcaller.js';
import { listOffPlays } from '../src/data/playbook.js';
import { matchAt, offenseFlags, defenseFlags, suggestionFlags, kindOf } from '../tools/callcheck.mjs';
import { RNG } from '../src/core/rng.js';

const start = { quarter: 1, clock: 850, lead: 0, to: 3 }, dying = { quarter: 4, clock: 20, to: 0 };
// Where the calls used to go wrong (tools/callcheck.mjs runs the whole grid).
const SPOTS = [
  { ...start, down: 3, toGo: 15, yl: 50, lead: -10 }, { ...start, down: 3, toGo: 10, yl: 2 }, { ...start, down: 1, toGo: 10, yl: 50 },
  { ...start, down: 3, toGo: 1, yl: 50 }, { ...start, down: 4, toGo: 25, yl: 50, quarter: 4, clock: 60, lead: -4 }, { ...start, down: 4, toGo: 1, yl: 70 },
  { ...dying, down: 1, toGo: 10, yl: 20, lead: -4 }, { ...dying, down: 2, toGo: 10, yl: 50, lead: -4 }, { ...dying, down: 1, toGo: 2, yl: 98, lead: -4 },
  { ...start, down: 2, toGo: 3, yl: 20, quarter: 2, clock: 119, lead: 17 }, { ...start, down: 4, toGo: 6, yl: 92, quarter: 4, clock: 240, lead: -10 },
];

describe('play calling: nothing a coach would laugh at', () => {
  it('CPU offense and defense', () => {
    const rng = new RNG(4);
    for (const s of SPOTS) for (let i = 0; i < 40; i++) {
      const m = matchAt(s), p = chooseOffense(m, 0, rng);
      expect(offenseFlags(p, s), `${JSON.stringify(s)} ${p.id}`).toEqual([]);
      if (/^st_/.test(p.id)) continue;
      const d = chooseDefense(m, 1, rng, 0.2, p);
      expect(defenseFlags(d, s, p), `${JSON.stringify(s)} ${d.id} vs ${p.id}`).toEqual([]);
    }
  });
  it('fifteen different suggestions, both sides', () => {
    const rng = new RNG(4);
    for (const s of SPOTS) for (let i = 0; i < 8; i++) for (const [team, side] of [[0, 'offense'], [1, 'defense']]) {
      const list = suggestPlays(matchAt(s), team, rng);
      expect(suggestionFlags(list, s, side).filter((f) => f !== 'three times the same idea'), `${JSON.stringify(s)} ${list.map((p) => p.id)}`).toEqual([]);
      expect(list.length).toBe(15);
    }
  });
  it('suggestions bring back what worked for this team, and drop what lost yards', () => {
    const s = SPOTS[2], m = matchAt(s);
    const pass = listOffPlays().find((p) => kindOf(p) === 'dropback' && !offenseFlags(p, s).length && suggests(m, p, 14) > 5);
    expect(pass).toBeTruthy();
    expect(suggests(m, pass, -2)).toBe(0);
  });
  it('a skills drill filter keeps to its kind of play', () => {
    const list = suggestPlays(matchAt(SPOTS[2]), 0, new RNG(1), { keep: (p) => p.type === 'run' });
    expect(list.length).toBe(15);
    expect(list.every((p) => p.type === 'run')).toBe(true);
  });
  it('the CPU sneaks on 3rd and 1, and never on 3rd and 5', () => {
    const sneaks = (toGo) => { const rng = new RNG(9), m = matchAt({ down: 3, toGo, yl: 50, lead: 0, quarter: 2, clock: 600 }); let n = 0; for (let i = 0; i < 200; i++) { const p = chooseOffense(m, 0, rng); if (p.type === 'run' && /sneak/i.test(p.name)) n++; } return n; };
    expect(sneaks(1)).toBeGreaterThan(10);
    expect(sneaks(5)).toBe(0);
  });
  it('no punt from inside the 33 with the kick in range', () => {
    expect(fourthDecision(matchAt({ down: 4, toGo: 6, yl: 70, lead: 4, quarter: 4, clock: 240 }), 0).choice).toBe('fg');
  });
});

function suggests(m, p, avg) {
  const rng = new RNG(2);
  let n = 0;
  for (let i = 0; i < 30; i++) if (suggestPlays(m, 0, rng, { stats: { [p.id]: { n: 1, yds: avg } } }).includes(p)) n++;
  return n;
}

describe('CPU defense learns from today', () => {
  it('a shredded call comes up less', () => {
    const count = (stats) => {
      const rng = new RNG(7), n = {};
      for (let i = 0; i < 2000; i++) { const id = chooseDefense(matchAt({ quarter: 1, clock: 850, lead: 0, to: 3, down: 1, toGo: 10, yl: 50 }), 1, rng, 0.2, null, stats).id; n[id] = (n[id] || 0) + 1; }
      return n;
    };
    const base = count(null), top = Object.keys(base).sort((a, b) => base[b] - base[a])[0];
    expect(count({ [top]: { n: 3, yds: 45 } })[top] ?? 0).toBeLessThan(base[top] * 0.6);
  });
});
