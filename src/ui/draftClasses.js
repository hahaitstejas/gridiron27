// My Draft Classes (Dec 2026): draft class packs kept in this browser (localStorage `g27.draftClasses`), from Community Files,
// a CSV, or saved out of a franchise. Used for a franchise's coming draft (scouting screen Y) or a new franchise's first draft.
import { el } from './nav.js';
import { notice, confirmBox, ask } from './dialog.js';
import { pickFile } from '../data/storage.js';
import { parseCSV, freeAgentsFromRows } from '../data/csv.js';
import { draftPack, badDraftPack, packSummary } from '../franchise/draftPacks.js';

const KEY = 'g27.draftClasses';
export const LIBRARY_MAX = 15;

export function loadDraftLibrary() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((c) => c && c.pack && !badDraftPack(c.pack)) : []; } catch { return []; }
}
function store(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); }
  catch { throw new Error('Not enough browser storage for another draft class: delete one in Franchise → My Draft Classes first.'); }
}

/** Keep a pack (a class with the same name and size replaces the old copy). Returns the entry. */
export function saveDraftClass(pack, by = '') {
  const why = badDraftPack(pack);
  if (why) throw new Error(`That isn't a usable draft class: ${why}.`);
  const list = loadDraftLibrary().filter((c) => !(c.pack.name === pack.name && c.pack.players.length === pack.players.length));
  if (list.length >= LIBRARY_MAX) throw new Error(`You can keep ${LIBRARY_MAX} draft classes: delete one in Franchise → My Draft Classes first.`);
  const entry = { id: `dc${Date.now().toString(36)}${list.length}`, by, saved: new Date().toISOString().slice(0, 10), pack };
  store([entry, ...list]);
  return entry;
}
export function removeDraftClass(id) { store(loadDraftLibrary().filter((c) => c.id !== id)); }
export const draftClassById = (id) => loadDraftLibrary().find((c) => c.id === id) || null;

/** A roster-format CSV (first, last, pos, ratings...; optional POT) → a saved class. */
export async function importDraftCSV() {
  const file = await pickFile('.csv,text/csv');
  if (!file) return null;
  const rows = parseCSV(file.data);
  const { players } = freeAgentsFromRows(rows);
  if (!players.length) { await notice('No prospects found (roster.csv format: first, last, pos, ratings...; optional POT column 0-100 or high / avg / low).'); return null; }
  players.forEach((p, i) => {
    const pot = String(rows[i]?.pot ?? rows[i]?.POT ?? '').toLowerCase();
    if (/high/.test(pot)) p.pot = 0.85; else if (/low/.test(pot)) p.pot = 0.35; else if (/avg|mid/.test(pot)) p.pot = 0.6;
    else if (Number.isFinite(parseFloat(pot))) p.pot = Math.max(0, Math.min(1, parseFloat(pot) / 100));
  });
  const name = await ask('Name this draft class', (file.name || 'Draft class').replace(/\.csv$/i, ''), { max: 60 });
  if (name === null || !name.trim()) return null;
  return saveDraftClass(draftPack(players, name.trim()));
}

/**
 * The list screen. `onPick(entry)` (optional) = use a class (A); otherwise A shows its actions. `onShare(entry)` (optional)
 * adds a Share action. X deletes, Y imports a CSV.
 */
export function draftClassesScreen(screens, { title = 'MY DRAFT CLASSES', note = '', onPick = null, onShare = null, onBack, focus = 0 } = {}) {
  const again = (f = focus) => draftClassesScreen(screens, { title, note, onPick, onShare, onBack, focus: f });
  const list = loadDraftLibrary();
  const rows = list.map((c, i) => {
    const r = screens.menuItem(c.pack.name, `${packSummary(c.pack)}${c.by ? ` · by ${c.by}` : ''} · saved ${c.saved}`, async () => {
      if (onPick) { onPick(c); return; }
      if (onShare) { if (await confirmBox(`Share "${c.pack.name}" in Community Files?`, { yes: 'Share' })) await onShare(c); else again(i); return; }
      else await notice(`${c.pack.name}: ${packSummary(c.pack)}. Use it from a franchise's Draft Class screen (Y) or when you start a New Franchise.`);
    });
    r.del = async () => {
      if (!await confirmBox(`Delete the draft class "${c.pack.name}" from this browser?`, { yes: 'Delete', danger: true })) return;
      removeDraftClass(c.id); again(Math.max(0, i - 1));
    };
    return r;
  });
  const imp = screens.menuItem('Import a CSV…', 'Make a class from a spreadsheet (roster.csv format, optional POT column)', async () => {
    try { const e = await importDraftCSV(); if (e) await notice(`Saved "${e.pack.name}" (${e.pack.players.length} prospects).`); } catch (e) { await notice(e.message); }
    again(0);
  });
  const items = [...rows, imp];
  screens.frame('menu-screen', el('div.logo-small', { html: title }),
    el('div.league-status', { text: note || (list.length ? `${list.length} of ${LIBRARY_MAX} draft classes in this browser · get more in Online → Community Files` : 'No draft classes yet: download one in Online → Community Files, import a CSV, or save one from a franchise (Draft Class screen, Y)') }),
    el('div.menu-list', {}, items),
    el('div.setup-help', { html: `<b class="btn A">A</b> ${onPick ? 'use' : onShare ? 'share' : 'details'} &nbsp; <b class="btn X">X</b> delete &nbsp; <b class="btn B">B</b> back` }));
  screens.nav.set(items, { onBack, index: Math.min(focus, items.length - 1) });
  screens.extraButtons = (fr) => { if (fr.pressed.X) screens.nav.items[screens.nav.index]?.del?.(); };
}
