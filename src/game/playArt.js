// Pre-snap play art on the field (hold RT at the line in a one-player game): the human side's routes, run path
// and blocks on offense; zones, man matchups, rushers and blitzers on defense. Pure: returns world-space shapes
// for the renderer (render/playArt.js), read from the play the sim will actually run (audibles and hot routes
// included, receivers where they stand now).
import { ROUTES } from '../data/routes.js';
import { ZONES } from '../ai/zones.js';
import { matchMan } from '../ai/defense.js';

// Receiver colors follow their button icons.
export const ART_COLORS = { A: '#3ddc5a', B: '#ff4a4a', X: '#3d8bff', Y: '#ffd23d', RB: '#e6e6e6', run: '#ff6a3d', block: '#c9d2e0',
  deepZone: '#3f6cff', zone: '#9be33c', flat: '#2fd3c4', man: '#c08cff', rush: '#ff7d62', blitz: '#ff3b3b', spy: '#ff9df5', contain: '#a45cff', motion: '#7fd8ff' };
const OL = new Set(['LT', 'LG', 'C', 'RG', 'RT']);
const TAIL = 7; // yards a "keep running" route is drawn past its last break

/**
 * Shapes for `team`'s side of the sim's play: { lines: [{ pts: [{x, z}], color, dashed, head, width }],
 * zones: [{ x, z, rx, rz, color }] }.
 */
export function playArt(sim, team) {
  const out = { lines: [], zones: [] };
  if (team === sim.offIdx) offenseArt(sim, out); else defenseArt(sim, out);
  return out;
}

function offenseArt(sim, out) {
  const play = sim.offPlay;
  const routes = play.routes || {};
  const btnOf = {};
  for (const [btn, id] of Object.entries(sim.icons || {})) btnOf[id] = btn;
  const fwd = (p, d, lat = 0) => sim.toWorld(sim.toLocal(p.x, p.z).down + d, sim.toLocal(p.x, p.z).lat + lat);
  // Pre-snap motion (light blue): from where he stands to where he'll be at the snap; his route / run is drawn from there.
  const mo = play.motion, live = sim.motion && !sim.motion.done ? sim.players[sim.motion.id] : null;
  const mman = live || (mo && sim.state === 'presnap' && !sim.motion ? sim.offense().find((q) => q.slot === mo.slot) : null);
  const mEnd = live ? sim.motion.to : mman ? sim.motionTarget(mman, mo.across !== false, { depth: mo.depth ?? null, to: mo.to ?? null }) : null;
  if (mman) out.lines.push({ pts: [{ x: mman.x, z: mman.z }, ...(live ? sim.motion.path.slice(0, -1) : sim.motionVia(mman, mEnd)), mEnd], color: ART_COLORS.motion, head: !(routes[mman.slot] && ROUTES[routes[mman.slot].replace(/_(l|r)$/, '')]) && play.run?.carrier !== mman.slot, width: 0.4 });
  for (const p0 of sim.offense()) {
    // The motion man's art starts where the motion ends (makeRoute reads his spot).
    const p = p0 === mman ? Object.assign(Object.create(Object.getPrototypeOf(p0)), p0, mEnd) : p0;
    const a = routes[p.slot];
    const run = play.type === 'run' && play.run;
    if (run && run.carrier === p.slot) {
      const pts = [{ x: p.x, z: p.z }];
      if (run.mesh) pts.push(sim.toWorld(run.mesh[0], run.mesh[1]));
      const aim = sim.toWorld(run.aim[0], run.aim[1]);
      pts.push(aim, sim.toWorld(run.aim[0] + 6, run.aim[1] + Math.sign(run.aim[1] || 1) * 1.5));
      out.lines.push({ pts, color: ART_COLORS.run, head: true, width: 0.55, dashed: run.style === 'pitch' });
    } else if (p.slot === 'QB') {
      if (play.pa) out.lines.push({ pts: [{ x: p.x, z: p.z }, sim.toWorld(-3, 0.8)], color: ART_COLORS.block, dashed: true, width: 0.2 });
      if (play.boot) out.lines.push({ pts: [{ x: p.x, z: p.z }, sim.toWorld(-6, play.boot * 7)], color: '#ffffff', head: true, dashed: true, width: 0.22 });
    } else if (a && ROUTES[a.replace(/_(l|r)$/, '')]) {
      const r = sim.makeRoute(p, a);
      const color = ART_COLORS[btnOf[p.id]] || '#ffffff';
      const badge = btnOf[p.id] ? color : null;
      if (ROUTES[r.name].option) {
        // Option route: the stem, then a fork (out / sit / in) since the break depends on the defender.
        const top = r.pts[0], tl = sim.toLocal(top.x, top.z), side = Math.sign(tl.lat || 1);
        out.lines.push({ pts: [{ x: p.x, z: p.z }, top], color, width: 0.5, badge });
        for (const [dd, ll] of [[-0.5, side * 3.5], [-1.3, 0], [0.5, -side * 4]]) out.lines.push({ pts: [top, sim.toWorld(tl.down + dd, tl.lat + ll)], color, head: true, width: 0.22, dashed: ll === 0 });
        continue;
      }
      const pts = [{ x: p.x, z: p.z }, ...r.pts];
      if (ROUTES[r.name].end === 'continue' && pts.length > 2) trimTail(pts);
      out.lines.push({ pts, color, head: true, width: 0.5, badge });
    } else if (a === 'stalk' || OL.has(p.slot) || !a || a === 'block') {
      // Blocking (the reference): a flat grey chevron on the turf in front of him pointing the way he goes, upfield on runs, back
      // into his set on passes.
      const d = play.type === 'run' ? 1 : -1;
      if (play.run?.slice?.[p.slot] !== undefined) { out.lines.push({ pts: [{ x: p.x, z: p.z }, sim.toWorld(-0.4, play.run.slice[p.slot])], color: ART_COLORS.block, width: 0.2, alpha: 0.8, head: true }); continue; }
      const tip = fwd(p, d * 1.55), wl = fwd(p, d * 0.95, -0.62), wr = fwd(p, d * 0.95, 0.62);
      out.lines.push({ pts: [wl, tip, wr], color: ART_COLORS.block, width: 0.2, alpha: 0.8 });
    }
  }
}

/** Shorten a route's long "keep running" extension to a readable tail. */
function trimTail(pts) {
  const a = pts[pts.length - 2], b = pts[pts.length - 1];
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
  if (l > TAIL) pts[pts.length - 1] = { x: a.x + (dx / l) * TAIL, z: a.z + (dz / l) * TAIL };
}

function defenseArt(sim, out) {
  const assign = sim.defPlay.assign || {};
  const man = matchMan(sim);
  const qb = sim.bySlot(sim.offIdx, 'QB');
  const qbAt = qb ? { x: qb.x - sim.dir * 2, z: qb.z } : sim.toWorld(-6, 0);
  for (const d of sim.defense()) {
    const a = assign[d.slot] || '';
    const from = { x: d.x, z: d.z };
    if (a.startsWith('zone:')) {
      const z = ZONES[a.slice(5)];
      if (!z) continue;
      const c = sim.toWorld(z.down, z.lat);
      const name = a.slice(5).replace(/_[lrm]$/, '').replace(/_/g, ' ').toUpperCase();
      const color = z.deep ? ART_COLORS.deepZone : /FLAT/.test(name) ? ART_COLORS.flat : ART_COLORS.zone;
      const rx = z.r * 0.66, rz = z.r * 0.98;
      // label sits inside the ring toward its back (deep) side, clear of the defender
      out.zones.push({ x: c.x, z: c.z, rx, rz, color, label: name, lx: c.x + sim.dir * rx * 0.5, lz: c.z });
      // A solid bar from the defender to his zone's rim, brightening toward it (the reference's look).
      const dx = c.x - from.x, dz = c.z - from.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
      const rim = 1 / Math.hypot(ux / rx, uz / rz); // ellipse radius along the bar
      if (l > 1.2) out.lines.push({ pts: [from, { x: c.x - ux * Math.min(1.1, rim * 0.2), z: c.z - uz * Math.min(1.1, rim * 0.2) }], color, width: 0.24, fade: true });
    } else if (a.startsWith('man:')) {
      const r = man.get(d.id);
      if (r) out.lines.push({ pts: [from, { x: r.x, z: r.z }], color: ART_COLORS.man, dot: true, dotSize: 0.38, width: 0.14, alpha: 0.9 });
    } else if (a === 'rush' || a === 'blitz') {
      const dx = qbAt.x - d.x, dz = qbAt.z - d.z, l = Math.hypot(dx, dz) || 1;
      const reach = Math.min(l - 0.5, a === 'blitz' ? l : 2.6);
      out.lines.push({ pts: [from, { x: d.x + (dx / l) * reach, z: d.z + (dz / l) * reach }], color: a === 'blitz' ? ART_COLORS.blitz : ART_COLORS.rush, head: a === 'blitz', bigHead: a === 'blitz', width: a === 'blitz' ? 0.34 : 0.17 });
    } else if (a === 'contain') { // around the edge, then in on the quarterback
      const l = sim.toLocal(d.x, d.z), side = l.lat < sim.toLocal(qbAt.x, qbAt.z).lat ? -1 : 1;
      out.lines.push({ pts: [from, sim.toWorld(-1.5, l.lat + side * 2), sim.toWorld(-4, l.lat + side * 0.5)], color: ART_COLORS.contain, head: true, width: 0.24 });
    } else if (a === 'spy') {
      out.lines.push({ pts: [from, sim.toWorld(3, sim.toLocal(qbAt.x, qbAt.z).lat)], color: ART_COLORS.spy, dashed: true, head: true, width: 0.22 });
    }
  }
}
