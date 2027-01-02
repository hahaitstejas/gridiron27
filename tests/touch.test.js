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
  it('keeps a tap for one read, a swipe is the right stick, a finger aiming holds no button', () => {
    const t = pad({ kind: 'swipe', x0: 0, y0: 0, x: 0, y: -200, far: true }, { kind: 'aim' });
    t.tapped.add('A');
    expect(t.read()).toMatchObject({ ry: -1, buttons: { A: true } });
    expect(t.read().buttons.ML).toBeUndefined();
    expect(t.read().buttons.A).toBeUndefined();
  });
});

describe('phone move buttons', () => {
  it('DIVE stays held for a moment', () => {
    const t = pad();
    t.diveUntil = performance.now() + 1000;
    expect(t.read().buttons.X).toBe(true);
  });
});

describe('phone throwing', () => {
  const lift = (p, bullet) => {
    const t = Object.assign(pad({ t0: 0, far: false, kind: 'aim', ...p }), { passing: true, bullet });
    t.up({ pointerId: 0, type: 'pointerup', clientX: 10, clientY: 20 });
    return t;
  };
  it('lifting the finger throws: one frame for a lob, held on for a bullet', () => {
    const lob = lift({ far: true }, false);
    expect(lob.read().buttons.ML).toBe(true);
    expect(lob.read().buttons.ML).toBeUndefined();
    const hard = lift({ far: true }, true);
    hard.read();
    expect(hard.read().buttons.ML).toBe(true);
  });
  it('a stray quick tap throws nothing', () => {
    expect(lift({ t0: performance.now() }, false).read().buttons.ML).toBeUndefined();
  });
});

describe('phone receiver buttons', () => {
  it('the stick is ignored around a throw, so it cannot push the ball off its man', () => {
    const t = pad(stick(90, 0));
    t.stillUntil = performance.now() + 1000;
    expect(t.read()).toMatchObject({ lx: 0, ly: 0 });
  });
});

describe('thumbs that miss or come early', () => {
  const withStick = (t, width = 200) => Object.assign(t, { stick: { getBoundingClientRect: () => ({ x: 0, y: 0, width, height: width }), firstChild: { style: {} } }, root: { classList: { contains: () => false } } });
  it('a finger resting where the stick will be becomes the stick when it shows', () => {
    const t = withStick(pad({ kind: 'rest', x: 190, y: 100 }), 0);
    expect(t.read().lx).toBe(0);
    withStick(t);
    expect(t.read().lx).toBe(1);
  });
  it('only near the stick counts as the stick', () => {
    const t = withStick(pad());
    expect(t.onStick({ clientX: 280, clientY: 100 }, 90)).toMatchObject({ kind: 'stick', x0: 100 });
    expect(t.onStick({ clientX: 400, clientY: 100 }, 90)).toBeNull();
  });
});
