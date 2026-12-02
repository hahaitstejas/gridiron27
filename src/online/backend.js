// Online services (UPDATE 6.0): accounts (username + password), cloud saves and the Community Files tab, on Supabase
// (supabase/schema.sql sets the project up). UI side only: the sim never sees any of this, and the game works the same
// without it (offline, the offline file, no keys yet). One interface, two implementations:
//   - Supabase (src/online/config.js has the project URL + public anon key; the rows are guarded by row-level security)
//   - a mock kept in localStorage (`?mockOnline`, tests and development before a project exists).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
export const MAX_FILE_MB = 10;
export const FILE_KINDS = { league: 'League (teams + rosters)', playbook: 'Playbook' };
// Supabase logins are email based: a username maps to a fixed address that never receives mail (email confirmation is
// off in the project, see supabase/README.md).
const emailOf = (u) => `${u.toLowerCase()}@players.gridiron27.app`;

const listeners = new Set();
const state = { user: null, backend: null, ready: false };

/** The signed-in player ({ id, username }) or null. */
export const currentUser = () => state.user;
export const onlineReady = () => !!state.backend;
export function onUserChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const setUser = (u) => { state.user = u; for (const fn of listeners) { try { fn(u); } catch { /* a screen gone */ } } };

const mockWanted = () => {
  try { return typeof location !== 'undefined' && (new URLSearchParams(location.search).has('mockOnline') || localStorage.getItem('g27.mockOnline') === '1'); } catch { return false; }
};

/** Start the online layer (once, at boot). Never throws: no keys / offline file = online stays off. */
export async function initOnline() {
  if (state.ready) return state.backend;
  state.ready = true;
  try {
    if (mockWanted()) state.backend = mockBackend();
    else if (SUPABASE_URL && SUPABASE_ANON_KEY && import.meta.env?.MODE !== 'offline') state.backend = await supabaseBackend();
    if (state.backend) setUser(await state.backend.restore());
  } catch (e) { console.warn('online off:', e?.message || e); state.backend = null; }
  return state.backend;
}

const need = () => { if (!state.backend) throw new Error("Online isn't set up yet."); return state.backend; };
const needUser = () => { if (!state.user) throw new Error('Sign in first (Online → Account).'); return need(); };

// ---- accounts ----
export async function signUp(username, password) {
  if (!USERNAME_RE.test(username || '')) throw new Error('Usernames are 3-20 letters, numbers or _.');
  if ((password || '').length < 6) throw new Error('Passwords need at least 6 characters.');
  setUser(await need().signUp(username, password));
  return state.user;
}
export async function signIn(username, password) { setUser(await need().signIn(username, password)); return state.user; }
export async function signOut() { await state.backend?.signOut(); setUser(null); }

// ---- cloud saves (league / franchise save slots) ----
export const listCloudSaves = () => needUser().listSaves(state.user);
export const pushCloudSave = (slot, name, data) => needUser().pushSave(state.user, slot, name, data);
export const pullCloudSave = (slot) => needUser().pullSave(state.user, slot);
export const deleteCloudSave = (slot) => needUser().deleteSave(state.user, slot);

// ---- community files ----
/** sort: 'new' | 'downloads' | 'likes' | 'mine'; q: words in the title / username. */
export const listCommunity = (opts = {}) => need().listFiles(state.user, opts);
export async function uploadCommunity({ title, description = '', kind = 'league', data }) {
  const text = typeof data === 'string' ? data : JSON.stringify(data);
  if (!title?.trim()) throw new Error('Give the file a name.');
  if (text.length > MAX_FILE_MB * 1024 * 1024) throw new Error(`Files are limited to ${MAX_FILE_MB} MB.`);
  return needUser().uploadFile(state.user, { title: title.trim().slice(0, 60), description: description.trim().slice(0, 300), kind, text });
}
export const downloadCommunity = (file) => need().downloadFile(file);
export const toggleLike = (file) => needUser().toggleLike(state.user, file);
export const reportFile = (file) => needUser().reportFile(state.user, file);
export const deleteCommunity = (file) => needUser().deleteFile(state.user, file);

// ---- bug reports + feedback (anyone, signed in or not; write-only: only the project owner reads them) ----
export const sendErrorReport = (row) => (state.backend ? state.backend.insertRow('error_reports', row) : Promise.resolve());
export async function sendFeedback({ kind = 'idea', message, version, build, context }) {
  if (!message?.trim()) throw new Error('Write something first.');
  return need().insertRow('feedback', { kind, message: message.trim().slice(0, 2000), version, build, context, username: state.user?.username ?? null });
}

// Leaderboards (UPDATE 6.0, supabase/extras.sql): each player's best per skills drill / scenario.
export const submitScore = (kind, item, score, detail = null) => needUser().submitScore(state.user, kind, String(item).slice(0, 40), Number(score), detail);
export const topScores = (kind, item, limit = 25) => need().topScores(state.user, kind, String(item), limit);

// Friends, online status and challenges (UPDATE 6.0, supabase/friends.sql).
export const listFriends = () => needUser().listFriends(state.user);
export async function addFriend(username) {
  const name = String(username || '').trim();
  if (!USERNAME_RE.test(name)) throw new Error('Usernames are 3-20 letters, numbers or _.');
  if (name.toLowerCase() === state.user?.username?.toLowerCase()) throw new Error("That's you.");
  return needUser().addFriend(state.user, name);
}
export const acceptFriend = (f) => needUser().acceptFriend(state.user, f);
export const removeFriend = (f) => needUser().removeFriend(state.user, f);
export const touchSeen = () => (state.user && state.backend ? state.backend.touchSeen(state.user).catch(() => {}) : Promise.resolve());
export const listChallenges = () => needUser().listChallenges(state.user);
export const sendChallenge = (toId, settings = {}) => needUser().sendChallenge(state.user, toId, settings);
export const answerChallenge = (c, status) => needUser().answerChallenge(state.user, c, status);
/** Live: who is online now (Set of user ids) and changes to friendships / challenges. Returns a stop function. */
export function watchSocial({ onOnline = null, onChange = null } = {}) {
  if (!state.backend || !state.user) return () => {};
  return state.backend.watchSocial(state.user, { onOnline, onChange });
}
/** A room for one online game: `send(msg)` to the other player, `on(fn)` to hear them. Realtime broadcast (WebRTC signaling + fallback). */
export const openRoom = (room) => needUser().openRoom(state.user, room);

// ===================================================================================================================
// Supabase
async function supabaseBackend() {
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, storageKey: 'g27.auth', autoRefreshToken: true } });
  const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
  const profile = async (uid) => ok(await sb.from('profiles').select('id, username').eq('id', uid).single());
  return {
    async restore() {
      const { data } = await sb.auth.getSession();
      return data?.session ? profile(data.session.user.id).catch(() => null) : null;
    },
    async signUp(username, password) {
      const taken = ok(await sb.from('profiles').select('id').ilike('username', username).limit(1));
      if (taken.length) throw new Error(`${username} is taken.`);
      const r = ok(await sb.auth.signUp({ email: emailOf(username), password, options: { data: { username } } }));
      if (!r.session) throw new Error('Account made, but the project still asks for email confirmation: turn "Confirm email" off (supabase/README.md).');
      return profile(r.user.id);
    },
    async signIn(username, password) {
      const r = await sb.auth.signInWithPassword({ email: emailOf(username), password });
      if (r.error) throw new Error(/invalid/i.test(r.error.message) ? 'Wrong username or password.' : r.error.message);
      return profile(r.data.user.id);
    },
    async signOut() { await sb.auth.signOut(); },

    async listSaves(u) {
      return ok(await sb.from('cloud_saves').select('slot, name, size, updated_at').eq('user_id', u.id).order('updated_at', { ascending: false }));
    },
    async pushSave(u, slot, name, data) {
      const text = JSON.stringify(data);
      ok(await sb.storage.from('saves').upload(`${u.id}/${slot}.json`, new Blob([text], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '0' }));
      ok(await sb.from('cloud_saves').upsert({ user_id: u.id, slot, name, size: text.length, updated_at: new Date().toISOString() }));
    },
    async pullSave(u, slot) {
      const blob = ok(await sb.storage.from('saves').download(`${u.id}/${slot}.json`));
      return JSON.parse(await blob.text());
    },
    async deleteSave(u, slot) {
      await sb.storage.from('saves').remove([`${u.id}/${slot}.json`]);
      ok(await sb.from('cloud_saves').delete().eq('user_id', u.id).eq('slot', slot));
    },

    async listFiles(u, { sort = 'new', q = '', kind = null } = {}) {
      let r = sb.from('community_files').select('id, user_id, username, title, description, kind, size, downloads, likes, created_at, path').eq('hidden', false);
      if (kind) r = r.eq('kind', kind);
      if (sort === 'mine') r = r.eq('user_id', u?.id || '00000000-0000-0000-0000-000000000000');
      for (const w of q.trim().split(/\s+/).filter(Boolean).slice(0, 3)) r = r.or(`title.ilike.%${w.replace(/[%,()]/g, '')}%,username.ilike.%${w.replace(/[%,()]/g, '')}%`);
      r = r.order(sort === 'downloads' ? 'downloads' : sort === 'likes' ? 'likes' : 'created_at', { ascending: false }).limit(100);
      const rows = ok(await r);
      if (u && rows.length) {
        const liked = ok(await sb.from('community_likes').select('file_id').eq('user_id', u.id).in('file_id', rows.map((x) => x.id)));
        const set = new Set(liked.map((x) => x.file_id));
        for (const x of rows) x.liked = set.has(x.id);
      }
      for (const x of rows) x.mine = !!u && x.user_id === u.id;
      return rows;
    },
    async uploadFile(u, { title, description, kind, text }) {
      const path = `${u.id}/${Date.now().toString(36)}.json`;
      ok(await sb.storage.from('community').upload(path, new Blob([text], { type: 'application/json' }), { contentType: 'application/json' }));
      return ok(await sb.from('community_files').insert({ user_id: u.id, username: u.username, title, description, kind, size: text.length, path }).select().single());
    },
    async downloadFile(file) {
      const blob = ok(await sb.storage.from('community').download(file.path));
      sb.rpc('count_download', { fid: file.id }).then(() => {}, () => {}); // best effort
      return blob.text();
    },
    async toggleLike(u, file) {
      if (file.liked) ok(await sb.from('community_likes').delete().eq('file_id', file.id).eq('user_id', u.id));
      else ok(await sb.from('community_likes').insert({ file_id: file.id, user_id: u.id }));
      return !file.liked;
    },
    async reportFile(u, file) { ok(await sb.rpc('report_file', { fid: file.id })); },
    async insertRow(table, row) { ok(await sb.from(table).insert(row)); },
    async submitScore(u, kind, item, score, detail) { return ok(await sb.rpc('submit_score', { p_kind: kind, p_item: item, p_score: score, p_detail: detail })); },
    async topScores(u, kind, item, limit) {
      const rows = ok(await sb.from('scores').select('user_id, username, score, detail, updated_at').eq('kind', kind).eq('item', item).order('score', { ascending: false }).order('updated_at').limit(limit));
      let mine = u ? rows.find((r) => r.user_id === u.id) || null : null;
      if (u && !mine) mine = ok(await sb.from('scores').select('user_id, username, score, detail, updated_at').eq('kind', kind).eq('item', item).eq('user_id', u.id).maybeSingle());
      if (mine && !rows.includes(mine)) {
        const { count } = await sb.from('scores').select('user_id', { count: 'exact', head: true }).eq('kind', kind).eq('item', item).gt('score', mine.score);
        mine.rank = (count ?? 0) + 1;
      }
      return { rows, mine };
    },
    async listFriends(u) {
      const rows = ok(await sb.from('friendships').select('id, requester, addressee, status, created_at').or(`requester.eq.${u.id},addressee.eq.${u.id}`));
      const ids = rows.map((r) => (r.requester === u.id ? r.addressee : r.requester));
      const profs = ids.length ? ok(await sb.from('profiles').select('id, username, last_seen').in('id', ids)) : [];
      const by = new Map(profs.map((x) => [x.id, x]));
      return rows.map((r) => { const other = r.requester === u.id ? r.addressee : r.requester; return { id: r.id, status: r.status, incoming: r.addressee === u.id, user: by.get(other) || { id: other, username: '?' } }; });
    },
    async addFriend(u, name) {
      const found = ok(await sb.from('profiles').select('id, username').ilike('username', name.replace(/[%_]/g, (c) => `\\${c}`)).limit(1));
      if (!found.length) throw new Error(`No player called ${name}.`);
      const r = await sb.from('friendships').insert({ requester: u.id, addressee: found[0].id });
      if (r.error) throw new Error(/duplicate|unique/i.test(r.error.message) ? `You and ${found[0].username} are already friends (or a request is waiting).` : r.error.message);
      return found[0];
    },
    async acceptFriend(u, f) { ok(await sb.from('friendships').update({ status: 'accepted' }).eq('id', f.id)); },
    async removeFriend(u, f) { ok(await sb.from('friendships').delete().eq('id', f.id)); },
    async touchSeen(u) { ok(await sb.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', u.id)); },
    async listChallenges(u) {
      const rows = ok(await sb.from('challenges').select('*').or(`from_user.eq.${u.id},to_user.eq.${u.id}`).in('status', ['pending', 'accepted']).order('created_at', { ascending: false }).limit(30));
      const ids = [...new Set(rows.map((c) => (c.from_user === u.id ? c.to_user : c.from_user)))];
      const profs = ids.length ? ok(await sb.from('profiles').select('id, username').in('id', ids)) : [];
      const by = new Map(profs.map((x) => [x.id, x.username]));
      return rows.map((c) => ({ ...c, incoming: c.to_user === u.id, other: by.get(c.from_user === u.id ? c.to_user : c.from_user) || '?' }));
    },
    async sendChallenge(u, toId, settings) {
      const r = await sb.from('challenges').insert({ from_user: u.id, to_user: toId, settings }).select().single();
      if (r.error) throw new Error(/row-level|policy/i.test(r.error.message) ? 'You can only challenge friends.' : r.error.message);
      return r.data;
    },
    async answerChallenge(u, c, status) { ok(await sb.from('challenges').update({ status }).eq('id', c.id)); },
    watchSocial(u, { onOnline, onChange }) {
      const ch = sb.channel('g27-online', { config: { presence: { key: u.id } } });
      ch.on('presence', { event: 'sync' }, () => onOnline?.(new Set(Object.keys(ch.presenceState()))));
      if (onChange) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => onChange('friends'));
        ch.on('postgres_changes', { event: '*', schema: 'public', table: 'challenges' }, (e) => onChange('challenges', e.new || e.old));
      }
      ch.subscribe((st) => { if (st === 'SUBSCRIBED') ch.track({ username: u.username, at: Date.now() }); });
      return () => { sb.removeChannel(ch); };
    },
    openRoom(u, room) {
      const ch = sb.channel(`g27-room-${room}`, { config: { broadcast: { self: false, ack: false }, presence: { key: u.id } } });
      const fns = new Set(), peers = new Set();
      ch.on('broadcast', { event: 'm' }, ({ payload }) => { for (const fn of fns) fn(payload); });
      ch.on('presence', { event: 'sync' }, () => { peers.clear(); for (const k of Object.keys(ch.presenceState())) if (k !== u.id) peers.add(k); for (const fn of fns) fn({ t: 'peers', n: peers.size }); });
      const ready = new Promise((res, rej) => ch.subscribe((st) => { if (st === 'SUBSCRIBED') { ch.track({ at: Date.now() }); res(); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') rej(new Error('Could not reach the game room.')); }));
      return { ready, peers: () => peers.size, send: (msg) => ch.send({ type: 'broadcast', event: 'm', payload: msg }), on: (fn) => { fns.add(fn); return () => fns.delete(fn); }, close: () => sb.removeChannel(ch) };
    },

    async deleteFile(u, file) {
      await sb.storage.from('community').remove([file.path]);
      ok(await sb.from('community_files').delete().eq('id', file.id).eq('user_id', u.id));
    },
  };
}

// ===================================================================================================================
// Mock (localStorage): the same behaviour without a server, for tests and for trying the screens before a project exists.
function mockBackend() {
  const KEY = 'g27.mockOnline.db';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
  const db = load() || { users: [], saves: {}, files: [], likes: [], reports: [], session: null, nextId: 1 };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* full: memory only */ } };
  const pub = (u) => (u ? { id: u.id, username: u.username } : null);
  const fail = (m) => { throw new Error(m); };
  return {
    async restore() { return pub(db.users.find((u) => u.id === db.session)); },
    async signUp(username, password) {
      if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) fail(`${username} is taken.`);
      const u = { id: `u${db.nextId++}`, username, password };
      db.users.push(u); db.session = u.id; save();
      return pub(u);
    },
    async signIn(username, password) {
      const u = db.users.find((x) => x.username.toLowerCase() === username.toLowerCase());
      if (!u || u.password !== password) fail('Wrong username or password.');
      db.session = u.id; save();
      return pub(u);
    },
    async signOut() { db.session = null; save(); },
    async listSaves(u) {
      return Object.values(db.saves[u.id] || {}).map(({ slot, name, size, updated_at }) => ({ slot, name, size, updated_at })).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
    },
    async pushSave(u, slot, name, data) {
      const text = JSON.stringify(data);
      (db.saves[u.id] ||= {})[slot] = { slot, name, size: text.length, updated_at: new Date().toISOString(), text };
      save();
    },
    async pullSave(u, slot) { const s = db.saves[u.id]?.[slot]; if (!s) fail('That save is gone.'); return JSON.parse(s.text); },
    async deleteSave(u, slot) { delete db.saves[u.id]?.[slot]; save(); },
    async listFiles(u, { sort = 'new', q = '', kind = null } = {}) {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      let rows = db.files.filter((f) => !f.hidden && (!kind || f.kind === kind) && (sort !== 'mine' || f.user_id === u?.id)
        && words.every((w) => f.title.toLowerCase().includes(w) || f.username.toLowerCase().includes(w)));
      const by = sort === 'downloads' ? 'downloads' : sort === 'likes' ? 'likes' : 'created_at';
      rows = rows.slice().sort((a, b) => (a[by] < b[by] ? 1 : a[by] > b[by] ? -1 : 0));
      return rows.map(({ text, ...f }) => ({ ...f, liked: !!u && db.likes.some((l) => l.file_id === f.id && l.user_id === u.id), mine: !!u && f.user_id === u.id }));
    },
    async uploadFile(u, { title, description, kind, text }) {
      const f = { id: db.nextId++, user_id: u.id, username: u.username, title, description, kind, size: text.length, downloads: 0, likes: 0, created_at: new Date().toISOString(), hidden: false, text };
      db.files.push(f); save();
      return f;
    },
    async downloadFile(file) { const f = db.files.find((x) => x.id === file.id); if (!f) fail('That file is gone.'); f.downloads++; save(); return f.text; },
    async toggleLike(u, file) {
      const f = db.files.find((x) => x.id === file.id);
      const i = db.likes.findIndex((l) => l.file_id === file.id && l.user_id === u.id);
      if (i >= 0) { db.likes.splice(i, 1); f.likes--; } else { db.likes.push({ file_id: file.id, user_id: u.id }); f.likes++; }
      save();
      return i < 0;
    },
    async reportFile(u, file) {
      if (!db.reports.some((r) => r.file_id === file.id && r.user_id === u.id)) db.reports.push({ file_id: file.id, user_id: u.id });
      const f = db.files.find((x) => x.id === file.id);
      if (f && db.reports.filter((r) => r.file_id === file.id).length >= 5) f.hidden = true;
      save();
    },
    async deleteFile(u, file) { db.files = db.files.filter((f) => !(f.id === file.id && f.user_id === u.id)); save(); },
    async insertRow(table, row) { ((db.rows ||= {})[table] ||= []).push({ ...row, created_at: new Date().toISOString() }); save(); },
    async submitScore(u, kind, item, score, detail) {
      const rows = (db.scores ||= []);
      let r = rows.find((x) => x.user_id === u.id && x.kind === kind && x.item === item);
      if (!r) { r = { user_id: u.id, username: u.username, kind, item, score, detail, updated_at: new Date().toISOString() }; rows.push(r); }
      else if (score > r.score) Object.assign(r, { score, detail, updated_at: new Date().toISOString() });
      save();
      return r.score;
    },
    async topScores(u, kind, item, limit) {
      const all = (db.scores || []).filter((x) => x.kind === kind && x.item === item).sort((a, b) => b.score - a.score || (a.updated_at < b.updated_at ? -1 : 1));
      const rows = all.slice(0, limit);
      const i = u ? all.findIndex((x) => x.user_id === u.id) : -1;
      return { rows, mine: i >= 0 ? { ...all[i], rank: i + 1 } : null };
    },
    async listFriends(u) {
      return (db.friends || []).filter((f) => f.requester === u.id || f.addressee === u.id).map((f) => {
        const other = db.users.find((x) => x.id === (f.requester === u.id ? f.addressee : f.requester));
        return { id: f.id, status: f.status, incoming: f.addressee === u.id, user: { id: other?.id, username: other?.username || '?', last_seen: other?.last_seen || null } };
      });
    },
    async addFriend(u, name) {
      const o = db.users.find((x) => x.username.toLowerCase() === name.toLowerCase());
      if (!o) fail(`No player called ${name}.`);
      if ((db.friends ||= []).some((f) => [f.requester, f.addressee].includes(u.id) && [f.requester, f.addressee].includes(o.id))) fail(`You and ${o.username} are already friends (or a request is waiting).`);
      db.friends.push({ id: db.nextId++, requester: u.id, addressee: o.id, status: 'pending' }); save();
      return pub(o);
    },
    async acceptFriend(u, f) { const x = (db.friends || []).find((y) => y.id === f.id && y.addressee === u.id); if (x) x.status = 'accepted'; save(); },
    async removeFriend(u, f) { db.friends = (db.friends || []).filter((y) => y.id !== f.id); save(); },
    async touchSeen(u) { const x = db.users.find((y) => y.id === u.id); if (x) x.last_seen = new Date().toISOString(); save(); },
    async listChallenges(u) {
      return (db.challenges || []).filter((c) => [c.from_user, c.to_user].includes(u.id) && ['pending', 'accepted'].includes(c.status))
        .map((c) => ({ ...c, incoming: c.to_user === u.id, other: db.users.find((x) => x.id === (c.from_user === u.id ? c.to_user : c.from_user))?.username || '?' }));
    },
    async sendChallenge(u, toId, settings) {
      if (!(db.friends || []).some((f) => f.status === 'accepted' && [f.requester, f.addressee].includes(u.id) && [f.requester, f.addressee].includes(toId))) fail('You can only challenge friends.');
      const c = { id: db.nextId++, from_user: u.id, to_user: toId, status: 'pending', settings, room: `r${Date.now().toString(36)}`, created_at: new Date().toISOString() };
      (db.challenges ||= []).push(c); save();
      return c;
    },
    async answerChallenge(u, c, status) { const x = (db.challenges || []).find((y) => y.id === c.id); if (x) x.status = status; save(); },
    watchSocial(u, { onOnline }) { onOnline?.(new Set([u.id])); return () => {}; },
    openRoom(u, room) {
      // Two tabs of the same browser talk through a BroadcastChannel (enough to try an online game locally).
      const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(`g27-room-${room}`) : null;
      const fns = new Set(); let n = 0;
      if (bc) bc.onmessage = (e) => { if (e.data?.t === 'hello') { if (!n) { n = 1; bc.postMessage({ t: 'hello' }); } for (const fn of fns) fn({ t: 'peers', n: 1 }); return; } for (const fn of fns) fn(e.data); };
      bc?.postMessage({ t: 'hello' });
      return { local: true, ready: Promise.resolve(), peers: () => n, send: (m) => bc?.postMessage(m), on: (fn) => { fns.add(fn); return () => fns.delete(fn); }, close: () => bc?.close() };
    },

  };
}
