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
  };
}
