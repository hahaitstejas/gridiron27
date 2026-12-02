// "Undo your changes?" on the way out of an editor (UPDATE 6.0, the user's ask for big edits: a confirm that starts on No).
// The editors save as you go, so the question is whether to put things back: the object is snapshotted when the editor
// opens and, if anything changed by the time you back out, B asks "Undo your changes to …?" with No (keep) selected.
import { confirmBox } from './dialog.js';

const snaps = new Map(); // key -> JSON snapshot taken when the editor opened

/** Remember `obj` (only `keys`, or all of it) under `key` unless a snapshot for it is already open. */
export function snapOnce(key, obj, keys = null) {
  if (!snaps.has(key)) snaps.set(key, JSON.stringify(pick(obj, keys)));
}

/** B handler: if `obj` changed since snapOnce, offer to undo; then `done()`. `onUndo()` saves after a revert. */
export async function guardedBack(key, obj, keys, label, done, onUndo) {
  const was = snaps.get(key);
  snaps.delete(key);
  if (was && was !== JSON.stringify(pick(obj, keys))) {
    if (await confirmBox(`Undo your changes to ${label}? Everything goes back to how it was when you opened it.`, { yes: 'Undo Changes', no: 'Keep Changes', title: 'Unsaved changes?' })) {
      const old = JSON.parse(was);
      for (const k of keys || Object.keys(obj)) if (!(k in old)) delete obj[k];
      Object.assign(obj, old);
      onUndo?.();
    }
  }
  done();
}

/** Leave without asking (the editor was left another way, e.g. switching team with LB / RB). */
export const dropSnap = (key) => snaps.delete(key);

function pick(obj, keys) {
  if (!keys) return obj;
  const o = {};
  for (const k of keys) if (obj[k] !== undefined) o[k] = obj[k];
  return o;
}
