// Community Files beyond leagues (UPDATE 6.1): a playbook pack (your custom plays, routes, defenses and starred plays) and
// a team look (one team's colors, logo, uniforms and stadium). Plain JSON; applying one never touches rosters.
import { loadSpecs, saveSpecs, registerCustomPlays } from '../data/customPlays.js';
import { loadRoutes, saveRoutes, registerCustomRoutes, loadDefSpecs, saveDefSpecs, registerCustomDefPlays } from '../data/customDesign.js';
import { starredData, mergeStarred } from '../data/starred.js';
import { ALT_LOGOS, altLogoJSON } from '../data/altLogos.js';

const copy = (o) => JSON.parse(JSON.stringify(o));

export function playbookPack() {
  return { pack: 'playbook', version: 1, plays: loadSpecs(), routes: loadRoutes(), defs: loadDefSpecs(), starred: starredData() };
}
export const packCount = (p) => (p.plays?.length || 0) + (p.routes?.length || 0) + (p.defs?.length || 0);

/** Add the pack's plays / routes / defenses you don't have yet (by id); returns how many were added. */
export function applyPlaybookPack(p) {
  if (p?.pack !== 'playbook') throw new Error("That isn't a playbook file.");
  let n = 0;
  const merge = (mine, theirs) => { const ids = new Set(mine.map((x) => x.id)); for (const x of theirs || []) if (x?.id && !ids.has(x.id)) { mine.push(x); ids.add(x.id); n++; } return mine; };
  const routes = merge(loadRoutes(), p.routes); saveRoutes(routes); registerCustomRoutes(routes);
  const defs = merge(loadDefSpecs(), p.defs); saveDefSpecs(defs); registerCustomDefPlays(defs);
  const plays = merge(loadSpecs(), p.plays); saveSpecs(plays); registerCustomPlays(plays);
  if (p.starred) mergeStarred(p.starred);
  return n;
}

const LOOK_KEYS = ['city', 'name', 'abbr', 'colors', 'logo', 'helmetLogo', 'fieldLogo', 'uniform', 'uniforms', 'stadium'];
export function teamLookPack(t) {
  const look = {};
  for (const k of LOOK_KEYS) if (t[k] !== undefined) look[k] = k === 'logo' ? (({ _img, ...l }) => copy(l))(t.logo) : ALT_LOGOS[k] ? altLogoJSON(t[k]) : copy(t[k]);
  return { pack: 'look', version: 1, look };
}
/** Put a team look on `t` (names too, if `names`): colors, logo, uniforms, stadium. */
export function applyTeamLook(t, p, { names = true } = {}) {
  if (p?.pack !== 'look' || !p.look) throw new Error("That isn't a team look file.");
  for (const k of LOOK_KEYS) {
    if (!names && (k === 'city' || k === 'name' || k === 'abbr')) continue;
    if (ALT_LOGOS[k]) { if (p.look[k]) t[k] = copy(p.look[k]); else delete t[k]; continue; } // a look without one = the team logo
    if (p.look[k] !== undefined) t[k] = copy(p.look[k]);
  }
  if (typeof t.abbr === 'string') t.abbr = t.abbr.slice(0, 4).toUpperCase();
  return t;
}
