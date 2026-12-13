import { getOffFormation, getDefFormation } from '../data/playbook.js';
import { ROUTES } from '../data/routes.js';
import { ZONES } from '../ai/zones.js';

// Draws play diagrams for the play-call screen from the JSON playbook data.
const OL = new Set(['LT', 'LG', 'C', 'RG', 'RT']);
const cache = new Map();

function setup(w, h, dark = false, los = 0.64) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * dpr; c.height = h * dpr;
  c.style.width = w + 'px'; c.style.height = h + 'px';
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const sy = dark ? w / 50 : h / 34; // dark (play-call) cards: same yards across and up, ~20 yds in view
  const losY = h * (dark ? los : 0.72);
  if (dark) {
    // Play-call look (EK8, the owner's picture): near-black field, white yard lines with hash ticks, big sideways
    // numbers, a light striped line of scrimmage and a yellow striped line to gain.
    g.fillStyle = 'rgba(8,9,11,0.86)';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.4;
    for (let d = -10; d <= 30; d += 5) { const y = losY - d * sy; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,0.42)'; g.lineWidth = 1;
    for (let d = -10; d <= 30; d++) {
      if (d % 5 === 0) continue;
      const y = losY - d * sy;
      g.beginPath();
      for (const x of [w * 0.02, w * 0.4, w * 0.6, w * 0.98]) { g.moveTo(x - w * 0.012, y); g.lineTo(x + w * 0.012, y); }
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.82)';
    g.font = `700 ${Math.round(sy * 3.4)}px "Oswald", "Saira Condensed", sans-serif`;
    g.textAlign = 'center';
    for (const [d, n] of [[-5, '50'], [5, '40'], [15, '30']]) {
      for (const x of [w * 0.11, w * 0.89]) { g.save(); g.translate(x, losY - d * sy); g.rotate(x < w / 2 ? Math.PI / 2 : -Math.PI / 2); g.fillText(n, 0, sy * 1.2); g.restore(); }
    }
    g.lineWidth = 3;
    const stripe = (y, a, c) => { g.setLineDash([5, 4]); g.strokeStyle = a; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.lineDashOffset = 4.5; g.strokeStyle = c; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0; };
    stripe(losY - 10 * sy, 'rgba(242,214,60,0.9)', 'rgba(120,100,20,0.6)');
    stripe(losY, 'rgba(225,228,235,0.85)', 'rgba(90,95,105,0.7)');
    const sx = w / 50;
    return { c, g, P: (down, lat) => [w / 2 + lat * sx, losY - down * sy], sx, sy, w, h };
  } else {
    // Turf with yard lines.
    g.fillStyle = '#1f5a2a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 1;
    for (let d = -10; d <= 30; d += 5) { const y = losY - d * sy; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = 'rgba(80,150,255,0.85)';
  }
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, losY); g.lineTo(w, losY); g.stroke();
  const sx = w / 50;
  return { c, g, P: (down, lat) => [w / 2 + lat * sx, losY - down * sy], sx, sy, w, h };
}

function arrow(g, pts, color, dashed = false, head = true, lw = 2) {
  g.lineJoin = 'round';
  if (pts.length < 2) return;
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = lw;
  g.setLineDash(dashed ? [4, 3] : []);
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
  g.stroke();
  g.setLineDash([]);
  if (!head) return;
  const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]];
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  g.beginPath();
  g.moveTo(b[0], b[1]);
  g.lineTo(b[0] - Math.cos(ang - 0.5) * 7, b[1] - Math.sin(ang - 0.5) * 7);
  g.lineTo(b[0] - Math.cos(ang + 0.5) * 7, b[1] - Math.sin(ang + 0.5) * 7);
  g.closePath();
  g.fill();
}

function tBlock(g, x, y, up = true) {
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = 2;
  const d = up ? -1 : 1;
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + d * 7); g.moveTo(x - 4, y + d * 7); g.lineTo(x + 4, y + d * 7); g.stroke();
}

const ROUTE_COLORS = ['#ffd84d', '#ff6b6b', '#5ec8ff', '#9cff6b', '#ff9df5'];

/** Offensive play (or formation when routes are missing) diagram. Returns a canvas. */
export function offenseArt(play, w = 210, h = 120, dark = false) {
  const key = `o:${play.id || play.formation}:${play.rev || 0}:${w}x${h}:${dark}`;
  if (cache.has(key)) return cloneCanvas(cache.get(key));
  const f = getOffFormation(play.formation);
  const { c, g, P } = setup(w, h, dark);
  const routes = play.routes || {};
  let ci = 0;
  // Dark (play-call) cards: the first read red, backs blue, everyone else yellow; thicker lines.
  const col = (s) => !dark ? ROUTE_COLORS[ci++ % ROUTE_COLORS.length] : s === play.read?.[0] ? '#ec3346' : /^(RB|FB|HB)$/.test(s) ? '#3d8bff' : '#f3e23b';
  const LW = dark ? 3.2 : 2;
  for (const p of f.players) {
    const [x, y] = P(p.at[0], p.at[1]);
    const a = routes[p.s];
    if (play.run && play.run.carrier === p.s) {
      const mesh = play.run.mesh ? P(play.run.mesh[0], play.run.mesh[1]) : [x, y];
      const aim = P(play.run.aim[0], play.run.aim[1]);
      const beyond = P(play.run.aim[0] + 6, play.run.aim[1] + (play.run.aim[1] > 0 ? 1 : -1) * 1.5);
      arrow(g, [[x, y], mesh, aim, beyond], '#ff4d4d', play.run.style === 'pitch', true, LW);
    } else if (a && ROUTES[a.replace(/_(l|r)$/, '')]) {
      const tpl = ROUTES[a.replace(/_(l|r)$/, '')];
      const side = a.endsWith('_l') ? -1 : a.endsWith('_r') ? 1 : Math.abs(p.at[1]) < 0.5 ? 1 : Math.sign(p.at[1]);
      const pts = [[x, y], ...tpl.pts.map(([d, o]) => P(p.at[0] + d, p.at[1] + o * side))];
      if (tpl.option) {
        // Option route: stem plus a three-way fork.
        const cl = col(p.s);
        const [sd] = tpl.pts[0];
        arrow(g, pts, cl, false, true, LW);
        for (const [dd, ll] of [[-0.5, 3.5], [-1.3, 0.01], [0.5, -4]]) arrow(g, [pts[1], P(p.at[0] + sd + dd, p.at[1] + ll * side)], cl, ll === 0.01, true, LW);
        continue;
      }
      if (tpl.end === 'continue' && tpl.pts.length) {
        const [d1, o1] = tpl.pts.length > 1 ? tpl.pts[tpl.pts.length - 2] : [0, 0];
        const [d2, o2] = tpl.pts[tpl.pts.length - 1];
        const L = Math.hypot(d2 - d1, o2 - o1) || 1;
        pts.push(P(p.at[0] + d2 + ((d2 - d1) / L) * 5, p.at[1] + (o2 + ((o2 - o1) / L) * 5) * side));
      }
      arrow(g, pts, col(p.s), false, true, LW);
    } else if (!OL.has(p.s) && p.s !== 'QB' && play.routes) {
      tBlock(g, x, y);
    } else if (OL.has(p.s) && play.type) tBlock(g, x, y);
  }
  if (play.run && play.run.carrier === 'QB') { const q = f.players.find((p) => p.s === 'QB'); const [x, y] = P(q.at[0], q.at[1]); arrow(g, [[x, y], P(play.run.aim[0] + 3, play.run.aim[1])], '#ff4d4d'); }
  // Players on top.
  for (const p of f.players) {
    const [x, y] = P(p.at[0], p.at[1]);
    if (dark && !OL.has(p.s)) {
      // Skill players: a small white x (the QB a dot), linemen white blocks, as in the picture.
      g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 2.2; g.beginPath();
      if (p.s === 'QB') { g.arc(x, y, 3.6, 0, Math.PI * 2); g.fill(); }
      else { g.moveTo(x - 3.5, y - 3.5); g.lineTo(x + 3.5, y + 3.5); g.moveTo(x + 3.5, y - 3.5); g.lineTo(x - 3.5, y + 3.5); g.stroke(); }
      continue;
    }
    g.fillStyle = OL.has(p.s) ? '#d8dde6' : p.s === 'QB' ? '#ffffff' : '#ffffff';
    g.strokeStyle = '#0b1530';
    g.lineWidth = 1.5;
    g.beginPath();
    if (OL.has(p.s)) g.rect(x - 4, y - 4, 8, 8); else g.arc(x, y, 4.5, 0, Math.PI * 2);
    g.fill(); g.stroke();
  }
  cache.set(key, c);
  return cloneCanvas(c);
}

/** Defensive play diagram: zones, man assignments, rushers and blitzers. */
/** `pressure` (hold on the play-call screen): rushers / blitzers bold red, zone drops and man shells faded. Its own cache key. */
export function defenseArt(play, w = 210, h = 120, dark = false, pressure = false) {
  const key = `d:${play.id || play.formation}:${w}x${h}:${dark}${pressure ? ':p' : ''}`;
  if (cache.has(key)) return cloneCanvas(cache.get(key));
  const f = getDefFormation(play.formation);
  const { c, g, P, sx, sy } = setup(w, h, dark, 0.84); // defense: the deep shells in view
  const assign = play.assign || {};
  for (const p of f.players) {
    const [x, y] = P(p.at[0], p.at[1]);
    const a = assign[p.s] || '';
    g.globalAlpha = pressure && !(a === 'rush' || a === 'blitz') ? 0.22 : 1;
    if (a.startsWith('zone:')) {
      const z = ZONES[a.slice(5)];
      if (z) {
        const [zx, zy] = P(z.down, z.lat);
        g.fillStyle = z.deep ? 'rgba(70,140,255,0.35)' : 'rgba(255,215,60,0.35)';
        g.beginPath(); g.ellipse(zx, zy, z.r * sx * 0.8, z.r * sy * 0.45, 0, 0, Math.PI * 2); g.fill();
        arrow(g, [[x, y], [zx, zy]], 'rgba(255,255,255,0.55)', true, false);
      }
    } else if (a === 'rush' || a === 'blitz') {
      const tip = P(Math.min(-3, p.at[0] - 5), p.at[1] * 0.5);
      if (pressure) arrow(g, [[x, y], tip], a === 'blitz' ? '#ff2a2a' : '#ff5a5a', false, true, a === 'blitz' ? 5 : 4);
      else arrow(g, [[x, y], tip], a === 'blitz' ? '#ff3b3b' : '#ff9b9b');
    } else if (a.startsWith('man:')) {
      const rule = a.slice(4);
      const lat = { L1: -18, L2: -9, L3: -5, R1: 18, R2: 9, R3: 5, RB: -1.5, TE: 3.9 }[rule] ?? 0;
      const down = rule === 'RB' ? -5 : -0.8;
      arrow(g, [[x, y], P(down + 2, lat)], '#c08cff', true);
    } else if (a === 'spy') {
      arrow(g, [[x, y], P(2, 0)], '#ff9df5', true);
    }
  }
  g.globalAlpha = 1;
  for (const p of f.players) {
    const [x, y] = P(p.at[0], p.at[1]);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4); g.moveTo(x + 4, y - 4); g.lineTo(x - 4, y + 4); g.stroke();
  }
  cache.set(key, c);
  return cloneCanvas(c);
}

/** Special teams icon art (no diagram data needed). */
export function specialArt(label, w = 210, h = 120, dark = false) {
  const { c, g } = setup(w, h, dark);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.font = '700 24px "Saira Condensed", sans-serif';
  g.textAlign = 'center';
  g.fillText(label, w / 2, h / 2 + 8);
  return c;
}

function cloneCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.style.width = src.style.width; c.style.height = src.style.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}
