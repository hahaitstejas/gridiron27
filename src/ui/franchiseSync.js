// Franchises and careers follow the account: each is kept in the hidden private cloud save "_fr-<id>". Only the side that
// changed since the last sync is copied. Whatever a copy replaces is first kept on this device as a "spare copy".
import { rosterMove } from './online.js';
import { franchiseInfo } from '../data/storage.js';

export const CLOUD_MAX = 19 * 1024 * 1024; // the private bucket takes 20 MB

const hash = (d) => {
  if (!d) return null;
  const s = JSON.stringify([d.name, d.teams, d.franchise, d.info, d.book]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length}.${h}`;
};
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
/** A spare copy nobody has played since it was set aside stays on this device. */
export const isSpare = (d) => !!d?.franchise?.spare && d.franchise.spare === d.savedAt;

/**
 * One pass. `io`: listLocal() → [{ slot }] franchise saves, read(slot), write(slot, data), freeSlot(),
 * listCloud() → [{ slot, updated_at }], pull(slot), push(slot, name, data), stamps (object, changed in place),
 * active() → { slot, franchise } of the franchise in memory or null (never written over), canAsk(),
 * ask(mine, theirs) → 'pull' | 'push' | null. Returns the franchises that failed, [{ name, why }]: one never stops the rest.
 */
export async function syncFranchises(io) {
  const local = new Map(); // id → { slot, data }
  const found = [];
  for (const { slot } of await io.listLocal()) {
    const data = await io.read(slot);
    if (data?.franchise && !isSpare(data)) found.push({ slot, data });
  }
  // Newest first, but the slot that synced last keeps its id ("Save as new" copies one).
  const home = (s) => io.stamps[s.data.franchise.id]?.slot === s.slot;
  found.sort((a, b) => home(b) - home(a) || ((b.data.savedAt || '') > (a.data.savedAt || '') ? 1 : -1));
  for (const s of found) {
    let id = s.data.franchise.id;
    if (!id || local.has(id)) {
      id = s.data.franchise.id = newId();
      const a = io.active();
      if (a?.slot === s.slot) a.franchise.id = id;
      await io.write(s.slot, s.data);
    }
    local.set(id, s);
  }

  const cloud = new Map((await io.listCloud()).filter((c) => String(c.slot).startsWith('_fr-')).map((c) => [c.slot.slice(4), c]));
  const spare = async (slot, data) => {
    const d = JSON.parse(JSON.stringify(data));
    delete d.franchise.id;
    d.franchise.spare = d.savedAt = new Date().toISOString();
    await io.write(slot, d);
  };
  const failed = [];
  for (const id of new Set([...local.keys(), ...cloud.keys()])) {
    try {
      const here = local.get(id), row = cloud.get(id), stamp = io.stamps[id] || null;
      if (!here && stamp) continue; // deleted on this device: stays deleted here
      let theirs = null;
      const pull = async () => (theirs ||= await io.pull(`_fr-${id}`));
      const l = hash(here?.data);
      const r = !row ? null : stamp?.at === row.updated_at ? stamp.r : hash(await pull());
      let move = rosterMove(l, r, stamp);
      let asked = false;
      if (move === 'ask') {
        if (io.active()?.slot === here.slot || !io.canAsk()) continue;
        move = await io.ask(here.data, await pull());
        if (!move) continue; // ask again another time
        asked = true;
      }
      if (move === 'none') continue;
      const slot = here?.slot ?? await io.freeSlot();
      let at = row?.updated_at, nl = l, nr = r;
      if (move === 'pull') {
        await pull();
        // The download took a while: the franchise may have been opened or played since. Then leave it for the next pass.
        if (io.active()?.slot === slot || (here && hash(await io.read(slot)) !== l)) continue;
        // Always one spare: the last thing replaced (asked), or the version this device had before catching up.
        if (here) await spare(asked ? await io.freeSlot() : `before-${id}`, here.data);
        await io.write(slot, theirs);
        nl = nr = hash(theirs);
      } else if (move === 'push') {
        if (JSON.stringify(here.data).length > CLOUD_MAX) throw new Error('too big');
        if (asked) await spare(await io.freeSlot(), theirs);
        await io.push(`_fr-${id}`, here.data.name || 'Franchise', here.data);
        at = (await io.listCloud()).find((c) => c.slot === `_fr-${id}`)?.updated_at;
        nr = l;
      }
      io.stamps[id] = { slot, l: nl, r: nr, at };
    } catch (e) {
      failed.push({ name: local.get(id)?.data.name || cloud.get(id)?.name || 'Franchise', why: e.message });
    }
  }
  return failed;
}

/** What the player sees when choosing: where each version is in its season and when it was last saved. */
export const describe = (d) => {
  const f = franchiseInfo(d);
  return `${f.year} ${f.when}, saved ${d.savedAt ? new Date(d.savedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '?'}`;
};
