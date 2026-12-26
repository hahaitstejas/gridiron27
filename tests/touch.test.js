import { describe, it, expect } from 'vitest';
import { TouchPad } from '../src/input/touch.js';

const pad = (...held) => Object.assign(Object.create(TouchPad.prototype), { held: new Map(held.map((p, i) => [i, p])), tapped: new Set() });
const stick = (x, y) => ({ kind: 'stick', x0: 0, y0: 0, x, y });

describe('touch controls', () => {
  it('reads the stick, and sprints when the thumb goes well past it', () => {
    expect(pad(stick(90, 0)).read()).toMatchObject({ lx: 1, ly: 0, rt: 0 });
    expect(pad(stick(0, -200)).read()).toMatchObject({ ly: -1, rt: 1 });
    expect(pad(stick(5, 5)).read().lx).toBe(0);
  });
  it('a finger that has not moved is not yet a swipe', () => {
    expect(pad({ kind: 'swipe', x0: 0, y0: 0, x: 0, y: -20, far: false }).read()).toMatchObject({ ry: 0 });
  });
  it('keeps a tap for one read, a swipe is the right stick, a held field touch is the mouse button', () => {
    const t = pad({ kind: 'swipe', x0: 0, y0: 0, x: 0, y: -200, far: true }, { kind: 'aim' });
    t.tapped.add('A');
    expect(t.read()).toMatchObject({ ry: -1, buttons: { A: true, ML: true } });
    expect(t.read().buttons.A).toBeUndefined();
  });
});

describe('phone move buttons', () => {
  it('TRUCK is one flick of the right stick; DIVE stays held for a moment', () => {
    const t = pad();
    t.tapped.add('truck');
    expect(t.read()).toMatchObject({ ry: -1 });
    expect(t.read()).toMatchObject({ ry: 0 });
    t.diveUntil = performance.now() + 1000;
    expect(t.read().buttons.X).toBe(true);
  });
});
