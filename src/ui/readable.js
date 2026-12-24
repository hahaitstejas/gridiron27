// Easier to read (Settings → Text size / High contrast): instead of a second style sheet, walk the rules of the one we have. Small type grows a fifth,
// and faded text goes to full strength. The original values are kept so switching back needs no reload.
let rules = null;

/** Every `<n>px` type size of a rule under 20px, a fifth larger. Pure (tests/readable.test.js). */
export const biggerType = (css) => css.replace(/(\d+(?:\.\d+)?)px/, (m, n) => (+n < 20 ? `${Math.round(n * 1.2 * 2) / 2}px` : m));
/** A see-through white / grey text color made solid. */
export const solidInk = (css) => css.replace(/rgba\((\d+), (\d+), (\d+), (0?\.\d+)\)/, (m, r, g, b, a) => (Math.min(r, g, b) > 150 && a < 0.92 ? `rgba(${r}, ${g}, ${b}, 0.95)` : m));

function collect(list, out) {
  for (const r of list) {
    if (r.cssRules?.length) collect(r.cssRules, out); // @media
    const s = r.style;
    if (!s || r.type !== 1) continue;
    const size = s.getPropertyValue('font') ? 'font' : s.getPropertyValue('font-size') ? 'font-size' : null;
    const color = s.getPropertyValue('color'), op = s.getPropertyValue('opacity');
    if (size || color) out.push({ s, size, was: size && s.getPropertyValue(size), color, op: size && +op >= 0.4 && +op < 1 ? op : null });
  }
  return out;
}

export function applyReadable({ textSize = 'normal', contrast = false } = {}) {
  if (!rules && textSize === 'normal' && !contrast) return;
  rules ||= [...document.styleSheets].flatMap((sh) => { try { return collect(sh.cssRules, []); } catch { return []; } });
  const set = (s, k, v) => s.setProperty(k, v, s.getPropertyPriority(k));
  for (const r of rules) {
    if (r.size) set(r.s, r.size, textSize === 'large' ? biggerType(r.was) : r.was);
    if (r.color) set(r.s, 'color', contrast ? solidInk(r.color) : r.color);
    if (r.op) set(r.s, 'opacity', contrast ? '1' : r.op);
  }
  document.body.classList.toggle('hi-con', contrast);
}
