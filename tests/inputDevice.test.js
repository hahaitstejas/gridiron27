import { describe, it, expect, vi, afterAll } from 'vitest';
import { InputManager } from '../src/input/input.js';

const pad = { id: 'x', index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
const on = {};
vi.stubGlobal('window', { addEventListener: (k, fn) => { on[k] = fn; } });
vi.stubGlobal('navigator', { getGamepads: () => [pad] });
afterAll(() => vi.unstubAllGlobals());

describe('touching the pad', () => {
  it('any button connects and says so once; stick drift and keys say nothing', () => {
    const input = new InputManager(), seen = [];
    input.onPad = () => seen.push('pad');
    pad.axes[0] = 0.3; input.poll(0.016);
    expect(seen).toEqual([]);
    expect(input.connected).toBe(false);
    pad.buttons[9] = { pressed: true, value: 1 }; input.poll(0.016); input.poll(0.016); // held: said once
    expect(input.connected).toBe(true);
    pad.buttons[9] = { pressed: false, value: 0 };
    on.keydown({ code: 'KeyK', preventDefault() {} }); input.poll(0.016);
    expect(seen).toEqual(['pad']);
  });
});
