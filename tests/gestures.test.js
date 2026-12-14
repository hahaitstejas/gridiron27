import { describe, it, expect } from 'vitest';
import { ControllerState } from '../src/input/actions.js';

// Right-stick gestures (the owner's controller layout): eight flick directions and a half turn = spin.
function play(path) {
  const c = new ControllerState(), got = [];
  for (const [rx, ry] of path) {
    c.update({ lx: 0, ly: 0, rx, ry, lt: 0, rt: 0, buttons: {} }, 1 / 60);
    for (const [k, v] of Object.entries(c.frame.flick)) if (v) got.push(k);
    c.consumeEdges();
  }
  return got;
}
const hold = (x, y, n) => Array(n).fill([x, y]);

describe('right-stick gestures', () => {
  it('reads the four flicks and the diagonals', () => {
    expect(play([...hold(0, -1, 3), [0, 0]])).toEqual(['up']);
    expect(play([...hold(1, 0, 10)])).toEqual(['right']);
    expect(play([...hold(-0.7, 0.7, 3), [0, 0]])).toEqual(['downLeft']);
    expect(play([...hold(0.7, -0.7, 10)])).toEqual(['upRight']);
  });
  it('a quick half turn is a spin, not a flick', () => {
    const turn = Array.from({ length: 12 }, (_, i) => { const a = (i / 11) * Math.PI * 1.2; return [Math.sin(a), -Math.cos(a)]; }); // up, right, down (clockwise)
    expect(play([...turn, [0, 0]])).toEqual(['spinR']);
    expect(play([...turn.map(([x, y]) => [-x, y]), [0, 0]])).toEqual(['spinL']);
  });
});
