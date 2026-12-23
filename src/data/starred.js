// Starred plays (UPDATE 6.0, the user's ask): favourite offensive / defensive plays, shown first in the play-call screen's
// "Starred" tab. One list per browser (localStorage g27.starred) across leagues; when signed in it also rides along in the
// cloud (ui/online.js `starSync`: the hidden cloud save "_starred", merged on sign-in). A franchise keeps its OWN list
// (`franchise.starred`, saved with the franchise, started as a copy of the browser's list): `setStarScope(() => franchise)`.
// The cloud sync and playbook packs always use the browser's list (`starredData` / `mergeStarred`).
import { defPlayId } from './playbook.js';

const KEY = 'g27.starred';
const listeners = new Set();
let cache = null;

let scopeOf = null, onScopeSave = null;
/** `getFranchise()` returns the active franchise (or null); `onSave()` runs after a franchise's list changes (save it). */
export function setStarScope(getFranchise, onSave = null) { scopeOf = getFranchise; onScopeSave = onSave; }
const fresh = (o) => { const c = o && typeof o === 'object' ? o : {}; c.offense ||= []; c.defense = [...new Set((c.defense || []).map(defPlayId))]; return c; };

function load() {
  const f = scopeOf?.();
  if (f) return (f.starred = fresh(f.starred || JSON.parse(JSON.stringify(loadGlobal()))));
  return loadGlobal();
}
function loadGlobal() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { cache = null; }
  return (cache = fresh(cache));
}
function save() {
  if (scopeOf?.()) { onScopeSave?.(); return; } // a franchise's own list: saved with the franchise, not synced
  saveGlobal();
}
function saveGlobal() {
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
export const starredData = () => JSON.parse(JSON.stringify(loadGlobal()));
export function mergeStarred(other) {
  const c = loadGlobal();
  let changed = false;
  for (const side of ['offense', 'defense']) for (const raw of other?.[side] || []) {
    const id = side === 'defense' ? defPlayId(raw) : raw;
    if (typeof id === 'string' && !c[side].includes(id)) { c[side].push(id); changed = true; }
  }
  if (changed) saveGlobal();
  return changed;
}
export function onStarred(fn) { listeners.add(fn); return () => listeners.delete(fn); }
