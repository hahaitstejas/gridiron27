import { getDefFormation, motionVia, playFormation } from '../data/playbook.js';
import { ROUTES, ROUTE_TAIL } from '../data/routes.js';
import { ZONES } from '../ai/zones.js';

// Draws play diagrams for the play-call screen from the JSON playbook data.
const OL = new Set(['LT', 'LG', 'C', 'RG', 'RT']);
const cache = new Map();
// Scrolling the book draws thousands of these and each is about a megabyte: the oldest go first.
function keep(key, c) { cache.set(key, c); if (cache.size > 120) cache.delete(cache.keys().next().value); return cloneCanvas(c); }

function setup(w, h, dark = false) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * dpr; c.height = h * dpr;
  c.style.width = w + 'px'; c.style.height = h + 'px';
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  const sy = h / 34;
  const losY = h * 0.72;
  if (dark) {
    // Play-call style: dark field, faint yard lines with sideways numbers, gold line of scrimmage.
    const grd = g.createLinearGradient(0, 0, 0, h);
    // Translucent: the field and the huddle show through the play-call overlay (UPDATE 3.1 slide 3).
    grd.addColorStop(0, 'rgba(21,25,31,0.62)'); grd.addColorStop(1, 'rgba(11,14,18,0.78)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 1;
    for (let d = -10; d <= 30; d += 5) { const y = losY - d * sy; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.font = `800 ${Math.round(sy * 3.2)}px "Saira Condensed", sans-serif`;
    g.textAlign = 'center';
    for (const [d, n] of [[10, '30'], [20, '20']]) {
      for (const x of [w * 0.12, w * 0.88]) { g.save(); g.translate(x, losY - d * sy); g.rotate(x < w / 2 ? Math.PI / 2 : -Math.PI / 2); g.fillText(n, 0, sy * 1.1); g.restore(); }
    }
    g.strokeStyle = 'rgba(255,214,80,0.75)';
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

const ROUTE = '#f0c828', FIRST = '#f5222a'; // the same colors as the art on the field (game/playArt.js): the first read is red

/** Offensive play (or formation when routes are missing) diagram. Returns a canvas. */
export function offenseArt(play, w = 210, h = 120, dark = false) {
  const key = `o:${play.id || play.formation}:${play.rev || 0}:${w}x${h}:${dark}`;
  if (cache.has(key)) return cloneCanvas(cache.get(key));
  const f = playFormation(play);
  const { c, g, P } = setup(w, h, dark);
  const routes = play.routes || {};

  const mo = play.motion;
  for (const p0 of f.players) {
    let p = p0;
    if (mo && mo.slot === p0.s) {
      // Pre-snap motion in light blue (same end spot as PlaySim.motionTarget); his route / run starts where it ends.
      const [d, l] = p0.at, side = Math.abs(l) < 1 ? 1 : Math.sign(l);
      const end = [mo.depth ?? Math.min(d, -1), mo.to ?? (mo.across !== false ? -side * Math.max(3, Math.abs(l) * 0.6) : l + side * 6)];
      const qb = f.players.find((q) => q.s === 'QB'), back = f.players.find((q) => ['RB', 'FB', 'F'].includes(q.s) && Math.abs(q.at[1]) < 2.5);
      const via = motionVia(p0.at, end, qb ? qb.at[0] : -5, /orbit/.test(play.id), back ? back.at[0] : qb ? qb.at[0] : -5);
      g.save(); g.strokeStyle = '#7fd8ff'; g.lineWidth = 2; g.beginPath();
      for (const [i, q] of [p0.at, ...(via ? [via] : []), end].entries()) g[i ? 'lineTo' : 'moveTo'](...P(q[0], q[1]));
      g.stroke(); g.restore();
      p = { ...p0, at: end };
    }
    const [x, y] = P(p.at[0], p.at[1]);
    const a = routes[p.s];
    if (play.run && play.run.carrier === p.s) {
      const mesh = play.run.mesh ? P(play.run.mesh[0], play.run.mesh[1]) : [x, y];
      const aim = P(play.run.aim[0], play.run.aim[1]);
      const beyond = P(play.run.aim[0] + 6, play.run.aim[1] + (play.run.aim[1] > 0 ? 1 : -1) * 1.5);
      arrow(g, [[x, y], mesh, aim, beyond], FIRST, play.run.style === 'pitch');
    } else if (a && ROUTES[a.replace(/_(l|r)$/, '')]) {
      const tpl = ROUTES[a.replace(/_(l|r)$/, '')];
      const side = a.endsWith('_l') ? -1 : a.endsWith('_r') ? 1 : Math.abs(p.at[1]) < 0.5 ? 1 : Math.sign(p.at[1]);
      const pts = [[x, y], ...tpl.pts.map(([d, o]) => P(p.at[0] + d, p.at[1] + o * side))];
      if (tpl.option) {
        // Option route: stem plus a three-way fork.
        const col = p.s === play.read?.[0] ? FIRST : ROUTE;
        const [sd] = tpl.pts[0];
        arrow(g, pts, col);
        for (const [dd, ll] of [[-0.5, 3.5], [-1.3, 0.01], [0.5, -4]]) arrow(g, [pts[1], P(p.at[0] + sd + dd, p.at[1] + ll * side)], col, ll === 0.01);
        continue;
      }
      if (tpl.end === 'continue' && tpl.pts.length) {
        const [d1, o1] = tpl.pts.length > 1 ? tpl.pts[tpl.pts.length - 2] : [0, 0];
        const [d2, o2] = tpl.pts[tpl.pts.length - 1];
        const dd = Math.max(0, d2 - d1), L = Math.hypot(dd, o2 - o1) || 1; // never on backward (PlaySim.makeRoute)
        pts.push(P(p.at[0] + d2 + (dd / L) * ROUTE_TAIL, p.at[1] + (o2 + ((o2 - o1) / L) * ROUTE_TAIL) * side));
      }
      arrow(g, pts, p.s === play.read?.[0] ? FIRST : ROUTE);
    } else if (play.run?.slice?.[p.s] !== undefined) { // crosses behind the line, kicks out the other end
      const [ex, ey] = P(-0.4, play.run.slice[p.s]);
      g.save(); g.strokeStyle = '#aab2c0'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); g.restore();
      tBlock(g, ex, ey);
    } else if (!OL.has(p.s) && p.s !== 'QB' && play.routes) {
      tBlock(g, x, y);
    } else if (OL.has(p.s) && play.type) tBlock(g, x, y);
  }
  if (play.run && play.run.carrier === 'QB') { const q = f.players.find((p) => p.s === 'QB'); const [x, y] = P(q.at[0], q.at[1]); arrow(g, [[x, y], P(play.run.aim[0] + 3, play.run.aim[1])], FIRST); }
  // Players on top.
  for (const p of f.players) {
    const [x, y] = P(p.at[0], p.at[1]);
    g.fillStyle = OL.has(p.s) ? '#d8dde6' : p.s === 'QB' ? '#ffffff' : '#ffffff';
    g.strokeStyle = '#0b1530';
    g.lineWidth = 1.5;
    g.beginPath();
    if (OL.has(p.s)) g.rect(x - 4, y - 4, 8, 8); else g.arc(x, y, 4.5, 0, Math.PI * 2);
    g.fill(); g.stroke();
  }
  return keep(key, c);
}

/** Defensive play diagram: zones, man assignments, rushers and blitzers. */
/** `pressure` (hold on the play-call screen): rushers / blitzers bold red, zone drops and man shells faded. Its own cache key. */
export function defenseArt(play, w = 210, h = 120, dark = false, pressure = false) {
  const key = `d:${play.id || play.formation}:${w}x${h}:${dark}${pressure ? ':p' : ''}`;
  if (cache.has(key)) return cloneCanvas(cache.get(key));
  const f = getDefFormation(play.formation);
  const { c, g, P, sx, sy } = setup(w, h, dark);
  const assign = play.assign || {};
  for (const p of f.players) {
    const [x, y] = P(p.at[0], p.at[1]);
    const a = assign[p.s] || '';
    g.globalAlpha = pressure && !(a === 'rush' || a === 'blitz' || a === 'contain') ? 0.22 : 1;
    if (a.startsWith('zone:')) {
      const z = ZONES[a.slice(5)];
      if (z) {
        const [zx, zy] = P(z.down, z.lat);
        g.fillStyle = z.deep ? 'rgba(70,120,255,0.42)' : /curl/.test(a) ? 'rgba(201,139,255,0.42)' : /flat/.test(a) ? 'rgba(47,211,196,0.42)' : 'rgba(155,227,60,0.38)';
        g.beginPath(); g.ellipse(zx, zy, z.r * sx * 0.8, z.r * sy * 0.45, 0, 0, Math.PI * 2); g.fill();
        arrow(g, [[x, y], [zx, zy]], 'rgba(255,255,255,0.55)', true, false);
      }
    } else if (a === 'rush' || a === 'blitz') {
      const tip = P(Math.min(-3, p.at[0] - 5), p.at[1] * 0.5);
      if (pressure) arrow(g, [[x, y], tip], a === 'blitz' ? '#ff2a2a' : '#ff5a5a', false, true, a === 'blitz' ? 5 : 4);
      else arrow(g, [[x, y], tip], a === 'blitz' ? '#ff3b3b' : '#ff9b9b');
    } else if (a === 'contain') { // around the edge, then in on the quarterback
      const out = p.at[1] + (p.at[1] < 0 ? -2.5 : 2.5);
      arrow(g, [[x, y], P(-1.5, out), P(-4.5, out * 0.7)], '#a45cff', false, true, pressure ? 4 : 2);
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
  return keep(key, c);
}

/**
 * The formation as small numbered dots (svg): jersey numbers of the men who line up, the line as plain squares, `keys` (roster
 * players) in gold. `men` = { slot: roster player }. Dots that would touch are eased apart, so a tight end keeps his number.
 */
export function formationDots(f, men, keys = [], defense = false) {
  const W = 240, H = 62, R = 7.5;
  const dots = f.players.map((p) => {
    const line = OL.has(p.s), d = p.s === 'QB' ? Math.max(3.4, -p.at[0]) : Math.abs(p.at[0]);
    return { line, man: men[p.s], x: W / 2 + p.at[1] * 5.6, y: defense ? Math.max(R + 1, H - 10 - d * 3) : 10 + (line ? 0 : d * 5) };
  });
  for (let k = 0; k < 30; k++) for (const a of dots) for (const b of dots) {
    if (a === b || a.line) continue;
    const dx = a.x - b.x, dy = a.y - b.y, L = Math.hypot(dx, dy), gap = b.line ? R + 5 : 2 * R + 1;
    if (L >= gap) continue;
    const push = (gap - L) * (b.line ? 1 : 0.5), ux = L > 0.01 ? dx / L : 1, uy = L > 0.01 ? dy / L : 0;
    a.x += ux * push; a.y += uy * push;
  }
  const mark = (o) => (o.line ? `<rect x="${(o.x - 3).toFixed(1)}" y="${o.y - 3}" width="6" height="6" class="ln"/>`
    : `<g${keys.includes(o.man) ? ' class="key"' : ''}><circle cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="${R}"/><text x="${o.x.toFixed(1)}" y="${(o.y + 3.4).toFixed(1)}">${o.man ? +o.man.number : ''}</text></g>`);
  return `<svg viewBox="0 0 ${W} ${H}" class="pc2-dots">${dots.map(mark).join('')}</svg>`;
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
