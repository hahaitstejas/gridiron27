import { chromium } from 'playwright';
const out = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage();
const player = (x, y, s, jersey, helmet, rot) => `<g transform="translate(${x} ${y}) scale(${s}) rotate(${rot})">
<rect x="-34" y="70" width="28" height="80" rx="4" fill="#2a2d36" transform="rotate(24 -20 70)"/><rect x="6" y="70" width="28" height="80" rx="4" fill="#2a2d36" transform="rotate(-30 20 70)"/>
<rect x="-70" y="-30" width="140" height="38" rx="10" fill="${jersey}"/><rect x="-42" y="-20" width="84" height="100" rx="8" fill="${jersey}"/>
<rect x="-84" y="0" width="26" height="72" rx="6" fill="#c99672" transform="rotate(35 -70 0)"/><rect x="58" y="0" width="26" height="72" rx="6" fill="#c99672" transform="rotate(-50 70 0)"/>
<circle cx="0" cy="-68" r="42" fill="${helmet}"/><rect x="6" y="-62" width="46" height="8" rx="4" fill="#0e1a30"/><rect x="10" y="-46" width="40" height="8" rx="4" fill="#0e1a30"/></g>`;
const art = (w, h, body) => `<body style="margin:0"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Impact, 'Arial Black', sans-serif" font-weight="900">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1730"/><stop offset="1" stop-color="#2c5a9a"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#s)"/>${body}</svg>`;
const field = (w, y, h) => `<rect x="0" y="${y}" width="${w}" height="${h}" fill="#3a7d40"/>` + [...Array(9)].map((_, i) => `<rect x="${i * w / 8 - 4}" y="${y}" width="8" height="${h}" fill="#e8e8e8" transform="skewX(-20)" transform-origin="${i * w / 8} ${y}"/>`).join('');
const text = (x, y, size, t, fill) => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" fill="${fill}" stroke="#08101f" stroke-width="${size / 9}" paint-order="stroke">${t}</text>`;
const burst = (x, y, r) => `<path fill="#ffc428" d="${[...Array(24)].map((_, i) => { const a = i / 24 * 6.283, k = i % 2 ? r * 0.55 : r; return (i ? 'L' : 'M') + (x + Math.cos(a) * k) + ' ' + (y + Math.sin(a) * k); }).join('')}Z"/>`;
for (const [name, w, h, body] of [
  ['icon', 512, 512, field(512, 330, 182) + burst(290, 250, 150) + player(190, 260, 1.45, '#ffc428', '#ffc428', 14) + player(390, 280, 1.2, '#eeeeee', '#aa1e28', -38) + text(256, 92, 70, 'GRIDIRON', '#fff') + text(256, 490, 150, '27', '#ffc428')],
  ['thumbnail', 1920, 1080, field(1920, 720, 360) + burst(1150, 620, 330) + player(820, 640, 2.9, '#142a4a', '#ffc428', 16) + player(1380, 690, 2.5, '#eeeeee', '#aa1e28', -42) + player(1700, 660, 1.7, '#eeeeee', '#aa1e28', -10) + text(960, 190, 170, 'GRIDIRON 27', '#fff') + text(960, 320, 92, 'BREAK TACKLES. SCORE.', '#ffc428')],
]) {
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(art(w, h, body));
  await p.screenshot({ path: `${out}/${name}.png` });
}
await b.close();
