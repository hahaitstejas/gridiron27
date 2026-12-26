// Procedural team logos drawn on a 2D canvas (used on the field, in menus and the score bug, and as uniform patches).
import { cssFont } from '../data/design.js';
export const LOGO_SHAPES = ['circle', 'shield', 'diamond', 'hex', 'star', 'triangle'];

// Team emblems, each one path in a 24x24 box (drawn by us). Filled with the letter color.
const ICONS = {
  anchor: 'M12 2a3 3 0 011 5.8V9h4v3h-4v7c3-.4 5-2.3 5.6-4.5L17 15l3-5 3 5h-1.5C20.500 19.500 16.500 22 12 22S3.500 19.500 2.500 15H1l3-5 3 5-1.600-.500C6 16.700 8 18.600 11 19v-7H7V9h4V7.800A3 3 0 0112 2z',
  tower: 'M11 1h2v4l3 3v5l3 2v8h-5v-5h-4v5H5v-8l3-2V8l3-3z',
  bell: 'M12 2a2 2 0 012 2c3 1 4 4 4 8l2 5H4l2-5c0-4 1-7 4-8a2 2 0 012-2zm-2.500 17h5a2.500 2.500 0 01-5 0z',
  flame: 'M13 1c1 5 7 7 7 13a8 8 0 01-16 0c0-3 2-5 3-7 0 2 1 3 2 3 0-4 2-6 4-9zM12 13c-2 2-3 3-3 5a3 3 0 006 0c0-2-2-3-3-5z',
  hammer: 'M3 7l5-5h6l4 4-3 3-2-2-2 2 11 11-3 3L8 12l-2 2-4-4z',
  gear: 'M10 1h4l.6 3 2.400 1 2.600-1.800 2.800 2.800L20.600 8.600l1 2.400 3 .6v.8l-3 .6-1 2.400 1.800 2.600-2.800 2.800-2.600-1.800-2.400 1-.6 3h-4l-.6-3-2.400-1-2.600 1.800-2.800-2.800L3.400 15.400l-1-2.400-2.400-1 2.400-1 1-2.400L1.600 6l2.800-2.800L7 5l2.400-1zM12 8a4 4 0 100 8 4 4 0 000-8z',
  snow: 'M11 1h2v7l3-3 1.400 1.400L13 10.800v.2l5.500-3.200-1.400-4 1.900-.6 1 3 3-.8.5 1.900-3 .8 2 2.400-1.500 1.300-2.700-3.200L13 12l4.300 2.500 4-.9.5 2-3.100.7.8 3-1.900.5-.8-3-2.900.9-.6-1.900 4-1.300L13 13v.2l4.400 4.400L16 19l-3-3v7h-2v-7l-3 3-1.400-1.400L11 13.2V13l-4.300 2.500 1.200 4-1.900.6-.8-3-3 .8-.5-1.9 3-.8-2-2.400 1.500-1.3 2.700 3.200L11 12 6.700 9.500l-4 .9-.5-2 3.100-.7-.8-3 1.900-.5.8 3 2.900-.9.6 1.9-4 1.3L11 11v-.2L6.600 6.400 8 5l3 3z',
  wave: 'M1 15C3 7 9 4 15 5c4 1 6 4 6 6-3-2-7-1-7 2 0 2 2 4 5 3 2-.5 3-1 4-2v6c-6 3-10 1-13-1s-6-1-9 1z',
  comet: 'M16 2l1.800 4.200L22 8l-4.200 1.800L16 14l-1.800-4.2L10 8l4.200-1.8zM9 11l2 2-9 9-1-1zM6 7l1 2-5 3v-1zM15 16l1 1-5 6h-1z',
  star: 'M12 1l3 7.600 8 .5-6.200 5.2 2 7.800L12 17.8 5.200 22.100l2-7.8L1 9.100l8-.5z',
  bolt: 'M14 1L4 14h6l-2 9 12-14h-7z',
  wing: 'M2 3c8 0 16 4 21 12-3-1-5-1-6-1l2 4c-3-1-5-1-6-1l1 4c-6-2-10-7-12-18z',
  peak: 'M1 21L9 5l4 7 3-4 7 13zM9 9l-2 4 2-1 2 2z',
  chip: 'M12 1a11 11 0 110 22 11 11 0 010-22zm0 5l-5 6 5 6 5-6zM11 1.500h2V5h-2zM11 19h2v3.500h-2zM1.500 11H5v2H1.500zM19 11h3.500v2H19z',
  wheel: 'M12 1a11 11 0 110 22 11 11 0 010-22zm0 3a8 8 0 100 16 8 8 0 000-16zm-1 0h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  sting: 'M17 2c5 3 6 10 2 15s-12 6-17 3c5 0 10-1 12-4s2-7-1-9l-3 3-1-7 9-1z',
  crown: 'M2 7l5 4 5-8 5 8 5-4-2 12H4zM4 20h16v3H4z',
  fox: 'M2 2l6 5h8l6-5-1 11-9 10-9-10zM7 12l3 3-1-4zm10 0l-3 3 1-4z',
  helm: 'M12 2c6 0 9 4 9 9v11l-6-3v-6h4v-2H5v2h4v6l-6 3V11c0-5 3-9 9-9z',
  gust: 'M2 7h11a2.500 2.500 0 10-2.500-2.500h-2.500a5 5 0 115 5.500H2zM2 12h17a3.500 3.500 0 11-3.500 3.500h2.500a1 1 0 101-1H2zM2 17h9a3 3 0 11-3 3h2a1 1 0 101-1H2z',
  mug: 'M4 7a4 4 0 017-3 4 4 0 016 3h1a4 4 0 014 4v3a4 4 0 01-4 4h-1v4H4zm13 3v5h1a1 1 0 001-1v-3a1 1 0 00-1-1z',
  cannon: 'M3 9l18-6 2 6-16 7zM8 13a5 5 0 110 10 5 5 0 010-10zm0 3.500a1.500 1.500 0 100 3 1.500 1.500 0 000-3z',
  derrick: 'M11 1h2l6 21h-3l-4-5-4 5H5zm1 6l-1.500 6h3zm-2.300 8L9 18l3-3.500 3 3.500-.7-3z',
  horns: 'M1 4c1 5 4 6 7 6h8c3 0 6-1 7-6 1 7-2 11-6 11l-2 7h-6l-2-7C3 15 0 11 1 4z',
  hat: 'M12 4c3 0 4 3 4.500 9 3 0 5-2 6.500-3 0 5-5 8-11 8S1 15 1 10c1.500 1 3.500 3 6.500 3C8 7 9 4 12 4z',
  mask: 'M1 6c4 2 7 1 11 1s7 1 11-1c0 8-3 12-7 12-2 0-3-2-4-2s-2 2-4 2c-4 0-7-4-7-12zm4 5c1 3 4 3 5 0zm9 0c1 3 4 3 5 0z',
  fog: 'M3 6h14v3H3zM7 11h15v3H7zM2 16h13v3H2zM17 16h5v3h-5zM19 6h3v3h-3zM2 11h3v3H2z',
  fin: 'M2 18c3-9 9-15 18-16-4 4-4 9-1 16-6-3-11-3-17 0zM1 20h22v2H1z',
  tree: 'M12 1l6 8h-3l5 7h-6v7h-4v-7H4l5-7H6z',
};
export const LOGO_ICONS = ['none', ...Object.keys(ICONS)];

function shapePath(ctx, shape, cx, cy, r, box = null) {
  ctx.beginPath();
  if (box === 'square') { ctx.rect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8); return; }
  if (box === 'rounded') { const k = r * 0.9, rr = r * 0.4; ctx.moveTo(cx - k + rr, cy - k); ctx.arcTo(cx + k, cy - k, cx + k, cy + k, rr); ctx.arcTo(cx + k, cy + k, cx - k, cy + k, rr); ctx.arcTo(cx - k, cy + k, cx - k, cy - k, rr); ctx.arcTo(cx - k, cy - k, cx + k, cy - k, rr); ctx.closePath(); return; }
  switch (shape) {
    case 'shield':
      ctx.moveTo(cx - r * 0.85, cy - r * 0.8);
      ctx.lineTo(cx + r * 0.85, cy - r * 0.8);
      ctx.lineTo(cx + r * 0.85, cy + r * 0.05);
      ctx.quadraticCurveTo(cx + r * 0.8, cy + r * 0.7, cx, cy + r);
      ctx.quadraticCurveTo(cx - r * 0.8, cy + r * 0.7, cx - r * 0.85, cy + r * 0.05);
      ctx.closePath();
      break;
    case 'diamond':
      ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath();
      break;
    case 'hex':
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i * Math.PI) / 3;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      break;
    case 'star':
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.5 : r;
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      break;
    case 'triangle':
      ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.95, cy + r * 0.75); ctx.lineTo(cx - r * 0.95, cy + r * 0.75); ctx.closePath();
      break;
    default:
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
}

/** Draw a logo centered at (cx, cy) with radius r. */
export function drawLogo(ctx, logo, cx, cy, r) {
  // A custom image (from public/local/logos, see teams.csv) replaces the generated logo.
  if (logo._img) {
    const img = logo._img, k = Math.min((2 * r) / img.width, (2 * r) / img.height);
    ctx.drawImage(img, cx - (img.width * k) / 2, cy - (img.height * k) / 2, img.width * k, img.height * k);
    return;
  }
  ctx.save();
  shapePath(ctx, logo.shape, cx, cy, r, logo.box);
  ctx.fillStyle = logo.border;
  ctx.fill();
  shapePath(ctx, logo.shape, cx, cy, r * 0.86, logo.box);
  ctx.fillStyle = logo.bg;
  ctx.fill();
  const icon = ICONS[logo.icon], text = logo.text || '';
  const size = r * (text.length <= 2 ? 0.9 : text.length === 3 ? 0.68 : 0.5) * (logo.shape === 'star' ? 0.7 : 1) * (icon ? 0.6 : 1);
  if (icon) { // the emblem takes the middle, the letters drop under it
    const d = r * (logo.shape === 'star' || logo.shape === 'triangle' || logo.shape === 'diamond' ? 0.72 : 0.96), path = new Path2D(icon);
    ctx.save();
    ctx.translate(cx - d / 2, cy - d / 2 - r * (logo.shape === 'triangle' ? 0 : 0.17)); ctx.scale(d / 24, d / 24);
    ctx.lineJoin = 'round'; ctx.lineWidth = 2.6; ctx.strokeStyle = logo.border; ctx.stroke(path);
    ctx.fillStyle = logo.fg; ctx.fill(path, 'evenodd');
    ctx.restore();
  }
  ctx.font = logo.font ? cssFont(logo.font, size) : `800 ${size}px "Saira Condensed", "Arial Narrow", sans-serif`; // logo.font: an id from data/design.js (patches)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.12;
  ctx.strokeStyle = logo.border;
  const ty = cy + (icon ? r * (logo.shape === 'triangle' ? 0.52 : 0.45) : logo.shape === 'triangle' ? r * 0.2 : logo.shape === 'shield' ? -r * 0.05 : 0);
  ctx.strokeText(text, cx, ty);
  ctx.fillStyle = logo.fg;
  ctx.fillText(text, cx, ty);
  ctx.restore();
}

export function logoCanvas(logo, size = 128, gloss = true) {
  const c = document.createElement('canvas');
  // Draw at 2x for crisp edges, then the gloss pass.
  const k = 2;
  c.width = c.height = size * k;
  c.style.width = c.style.height = `${size}px`;
  const g = c.getContext('2d');
  g.scale(k, k);
  if (gloss) {
    // A soft drop shadow lifts it off the page.
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = size * 0.06; g.shadowOffsetY = size * 0.03;
  }
  drawLogo(g, logo, size / 2, size / 2, size * 0.44);
  if (gloss) glossOver(g, size);
  return c;
}

/**
 * Make a flat logo look like a glossy 3D badge: a light sweep over the top half and a darker rim at the bottom,
 * applied only where the logo has paint (source-atop), so it follows any shape or uploaded image.
 */
function glossOver(g, size) {
  g.save();
  g.shadowColor = 'transparent';
  g.globalCompositeOperation = 'source-atop';
  const top = g.createLinearGradient(0, 0, 0, size);
  top.addColorStop(0, 'rgba(255,255,255,0.42)');
  top.addColorStop(0.45, 'rgba(255,255,255,0.08)');
  top.addColorStop(0.5, 'rgba(255,255,255,0)');
  top.addColorStop(1, 'rgba(0,0,0,0.28)');
  g.fillStyle = top;
  g.fillRect(0, 0, size, size);
  // A specular arc across the upper third.
  const spec = g.createRadialGradient(size * 0.38, size * 0.2, 0, size * 0.38, size * 0.2, size * 0.42);
  spec.addColorStop(0, 'rgba(255,255,255,0.35)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = spec;
  g.fillRect(0, 0, size, size);
  g.restore();
}

/** Where the logo's highest paint is in its square picture (0 = the top edge): shapes and uploaded images all differ. */
export function logoTop(logo, size = 64) {
  const c = logoCanvas(logo, size, false), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 128) return Math.floor(i / 4 / c.width) / c.height;
  return 0;
}

export function logoDataURL(logo, size = 128, gloss = true) {
  return logoCanvas(logo, size, gloss).toDataURL();
}
