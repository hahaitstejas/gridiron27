import { describe, it, expect } from 'vitest';
import { Nav } from '../src/ui/nav.js';

const row = (text) => ({ textContent: text, classList: { add() {}, toggle() {} }, closest: () => ({ className: 'screen', querySelector: () => null }), activate() {} });

// The owner (Dec 24): on the depth chart a man moved up to the first spot jumped back down: the list went to the row it remembered instead.
describe('menu lists', () => {
  it('an exact first row wins over the remembered row; without it the remembered row comes back', () => {
    const nav = new Nav(), rows = ['a', 'b', 'c'].map(row);
    nav.set(rows, { index: 2 }); nav.activate();
    nav.set(rows, { index: 0 }); expect(nav.index).toBe(2);
    nav.set(rows, { index: 0, exact: true }); expect(nav.index).toBe(0);
  });
});

// Depth chart (Dec 26): a held man follows the stick or keys, never a pointer that is only passing over.
describe('pointer or stick', () => {
  it('a click marks the focus as pointer-made, a step clears it', () => {
    const nav = new Nav(), rows = ['a', 'b'].map(row);
    nav.set(rows, { exact: true });
    rows[1].onclick({ stopPropagation() {} }); expect(nav.pointer).toBe(true);
    nav.step('up'); expect(nav.pointer).toBe(false);
  });
});
