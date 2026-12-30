// Browser storage for league saves: IndexedDB (room for rosters and logo images), falling back to
// localStorage. Slots are named; the active slot loads at startup. Browser-only.
const DB = 'gridiron27';
const STORE = 'saves';
const ACTIVE_KEY = 'g27.activeSave';

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('no indexedDB')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const req = fn(store);
    t.oncomplete = () => resolve(req?.result);
    t.onabort = t.onerror = () => reject(t.error); // a full disk fails at commit, which only aborts
  });
}

const lsKey = (slot) => `g27.save.${slot}`;

/** A save that couldn't reach IndexedDB went to localStorage: whichever copy is newer is the real one. */
export const newerSave = (a, b) => (!a || (b && (b.savedAt || '') > (a.savedAt || '')) ? b || a || null : a);

export async function writeSave(slot, data) {
  try { await tx('readwrite', (s) => s.put(data, slot)); try { localStorage.removeItem(lsKey(slot)); } catch { /* ignore */ } }
  catch { localStorage.setItem(lsKey(slot), JSON.stringify(data)); }
}

/** The page is leaving: localStorage is the only write that is sure to finish. False if it didn't fit. */
export function writeSaveNow(slot, data) {
  try { localStorage.setItem(lsKey(slot), JSON.stringify(data)); return true; } catch { return false; }
}

export async function readSave(slot) {
  let v = null, ls = null;
  try { v = await tx('readonly', (s) => s.get(slot)); } catch { /* no indexedDB */ }
  try { ls = JSON.parse(localStorage.getItem(lsKey(slot)) || 'null'); } catch { /* ignore */ }
  return newerSave(v, ls);
}

export async function deleteSave(slot) {
  try { await tx('readwrite', (s) => s.delete(slot)); } catch { /* ignore */ }
  try { localStorage.removeItem(lsKey(slot)); } catch { /* ignore */ }
  if (activeSlot() === slot) setActiveSlot(null);
}

/** Short description of a save's franchise (or null). */
export function franchiseInfo(v) {
  const f = v?.franchise;
  if (!f) return null;
  const t = v.teams?.[f.userTeam];
  const when = f.phase === 'regular' ? `Week ${f.week + 1}` : f.phase === 'playoffs' ? 'Playoffs' : f.phase === 'done' ? 'Season over' : 'Offseason';
  const draft = f.fantasy && !f.fantasy.done ? ' · fantasy draft' : '';
  const spare = f.spare && f.spare === v.savedAt ? ' · spare copy' : ''; // set aside by the account sync
  return { team: t ? `${t.city} ${t.name}` : '?', year: f.year, when: when + draft + spare, mode: f.career ? 'career' : f.mode || 'franchise' };
}

/** [{ slot, name, savedAt, franchise }] newest first. */
export async function listSaves() {
  const out = new Map();
  try {
    const db = await openDB();
    await new Promise((resolve) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) { resolve(); return; }
        out.set(c.key, { slot: c.key, name: c.value?.name || c.key, savedAt: c.value?.savedAt || '', franchise: franchiseInfo(c.value) });
        c.continue();
      };
      req.onerror = () => resolve();
    });
  } catch { /* no indexedDB */ }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith('g27.save.')) continue;
      const v = JSON.parse(localStorage.getItem(k) || 'null');
      const slot = k.slice('g27.save.'.length);
      if (!out.has(slot)) out.set(slot, { slot, name: v?.name || slot, savedAt: v?.savedAt || '', franchise: franchiseInfo(v) });
    }
  } catch { /* no localStorage */ }
  return [...out.values()].sort((a, b) => (b.savedAt > a.savedAt ? 1 : -1));
}

export function activeSlot() { try { return localStorage.getItem(ACTIVE_KEY); } catch { return null; } }
export function setActiveSlot(slot) {
  try { if (slot) localStorage.setItem(ACTIVE_KEY, slot); else localStorage.removeItem(ACTIVE_KEY); } catch { /* ignore */ }
}

/** Offer a download of `text` as a file. */
export function downloadFile(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Ask for a file and resolve with its text (or null if cancelled). */
export function pickFile(accept = '.json', asDataUrl = false) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept;
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) { resolve(null); return; }
      const r = new FileReader();
      r.onload = () => resolve({ name: f.name, data: r.result });
      r.onerror = () => resolve(null);
      if (asDataUrl) r.readAsDataURL(f); else r.readAsText(f);
    };
    input.click();
  });
}

/** Load an image (data URL or path) as an HTMLImageElement, or null. */
/**
 * A web image's address as the game should load it: through the game's own server (/remote, tools/remote-images.cjs) when
 * there is one (dev server), so hosts that don't allow cross-site use still work. Other addresses unchanged.
 */
// The /remote relay exists only on the dev server; the web build (GitHub Pages, itch) and the offline
// file have none, so links go straight to their host there (a menu <img> always works; a 3D texture needs the host's CORS).
const NO_RELAY = typeof import.meta !== 'undefined' && ['web', 'offline'].includes(import.meta.env?.MODE);
export function viaRelay(src) {
  if (NO_RELAY) return src;
  if (!src || !/^https?:\/\//i.test(src) || typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return src;
  if (src.startsWith(location.origin)) return src;
  return `/remote?u=${encodeURIComponent(src)}`;
}

export function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    // Logos from the web (a URL in teams.csv / league.csv): ask for CORS so they can be drawn into textures; a site
    // that doesn't allow it just falls back to the generated logo.
    const url = viaRelay(src);
    if (/^https?:/i.test(url)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
