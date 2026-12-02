// Starred plays (UPDATE 6.0, the user's ask): favourite offensive / defensive plays, shown first in the play-call screen's
// "Starred" tab. One list per browser (localStorage g27.starred), across every league and franchise; when signed in it
// also rides along in the cloud (ui/online.js `starSync`: the hidden cloud save "_starred", merged on sign-in).
const KEY = 'g27.starred';
const listeners = new Set();
let cache = null;

function load() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { cache = null; }
  if (!cache || typeof cache !== 'object') cache = { offense: [], defense: [] };
  cache.offense ||= []; cache.defense ||= [];
  return cache;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* private mode: this session only */ }
  for (const fn of listeners) { try { fn(cache); } catch { /* gone */ } }
}

/** Play ids starred on this side ('offense' | 'defense'), in the order they were starred. */
export const starredIds = (side) => [...load()[side]];
export const isStarred = (side, id) => load()[side].includes(id);
/** Star / unstar; returns the new state. */
export function toggleStar(side, id) {
  const list = load()[side];
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1); else list.push(id);
  save();
  return i < 0;
}
/** The whole list (for the cloud) and a merge of a list from elsewhere (union, keeping this browser's order first). */
export const starredData = () => JSON.parse(JSON.stringify(load()));
export function mergeStarred(other) {
  const c = load();
  let changed = false;
  for (const side of ['offense', 'defense']) for (const id of other?.[side] || []) if (typeof id === 'string' && !c[side].includes(id)) { c[side].push(id); changed = true; }
  if (changed) save();
  return changed;
}
export function onStarred(fn) { listeners.add(fn); return () => listeners.delete(fn); }
