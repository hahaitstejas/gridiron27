// Online services (UPDATE 6.0): accounts (username + password), cloud saves and the Community Files tab, on Supabase
// (supabase/schema.sql sets the project up). UI side only: the sim never sees any of this, and the game works the same
// without it (offline, the offline file, no keys yet). One interface, two implementations:
//   - Supabase (src/online/config.js has the project URL + public anon key; the rows are guarded by row-level security)
//   - a mock kept in localStorage (`?mockOnline`, tests and development before a project exists).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { clean } from './clean.js';

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
export const MAX_FILE_MB = 10;
export const FILE_KINDS = { league: 'League (teams + rosters)', playbook: 'Playbook' };
/** Longest file text to aim for: photos in it are base64, which gzip packs back to ~3/4, so this much still fits the 10 MB bucket. */
export const maxFileText = () => (typeof CompressionStream === 'undefined' ? 9.4 : 12.2) * 1024 * 1024;
/** The bytes to store: plain JSON while it fits (every version of the game reads it), gzip when it doesn't. */
export async function packFile(text) {
  const plain = new Blob([text], { type: 'application/json' });
  if (plain.size <= 9.6 * 1024 * 1024 || typeof CompressionStream === 'undefined') return plain;
  return new Blob([await new Response(plain.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()], { type: 'application/json' });
}
export async function unpackFile(blob) {
  const [a, b] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  return a === 0x1f && b === 0x8b ? new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text() : blob.text();
}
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
/** A new recovery code for the signed-in player (the old one stops working). Shown once: only its hash is kept. */
export const newRecoveryCode = () => needUser().newRecoveryCode(state.user);
/** Forgot the password: the code sets a new one and signs in. */
export async function resetPassword(username, code, password) {
  if ((password || '').length < 6) throw new Error('Passwords need at least 6 characters.');
  if (!await need().resetPassword(username, code, password)) throw new Error('That username and recovery code don\'t match.');
  return signIn(username, password);
}
/** Removes the account and everything stored under it online. Saves on this computer stay. */
export async function deleteAccount() { await needUser().deleteAccount(state.user); setUser(null); }
export async function signOut() { await state.backend?.signOut(); setUser(null); }

// ---- cloud saves (league / franchise save slots) ----
export const listCloudSaves = () => needUser().listSaves(state.user);
export const pushCloudSave = (slot, name, data) => needUser().pushSave(state.user, slot, name, data);
export const pullCloudSave = (slot) => needUser().pullSave(state.user, slot);
export const deleteCloudSave = (slot) => needUser().deleteSave(state.user, slot);

// ---- community files ----
/** Public file sharing is off for now (the owner, Dec 25): no way in from the menus, and database part 6 closes the server side. */
export const COMMUNITY = false;
/** Public files never carry players' or coaches' face pictures (a `face` elsewhere is not a string). Changes nothing you own: pass a copy. */
export const dropFaces = (data) => {
  if (data && typeof data === 'object') for (const [k, v] of Object.entries(data)) {
    if ((k === 'face' || k === 'photo') && typeof v === 'string') delete data[k]; else dropFaces(v);
  }
  return data;
};
/** sort: 'new' | 'downloads' | 'likes' | 'mine'; q: words in the title / username. */
export const listCommunity = (opts = {}) => need().listFiles(state.user, opts);
export async function uploadCommunity({ title, description = '', kind = 'league', data, tag = null }) {
  const text = JSON.stringify(dropFaces(JSON.parse(typeof data === 'string' ? data : JSON.stringify(data))));
  if (!title?.trim()) throw new Error('Give the file a name.');
  const blob = await packFile(text);
  if (blob.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`Files are limited to ${MAX_FILE_MB} MB.`);
  return needUser().uploadFile(state.user, { title: title.trim().slice(0, 60), description: description.trim().slice(0, 300), kind, text, blob, tag });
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
export const listChallenges = async () => clean(await needUser().listChallenges(state.user));
export const sendChallenge = (toId, settings = {}) => needUser().sendChallenge(state.user, toId, settings);
export const answerChallenge = (c, status) => needUser().answerChallenge(state.user, c, status);
// Quick match (supabase/quickmatch.sql): a game against whoever else is looking. Null while nobody is; else the game room.
export const quickMatch = async (v) => clean(await needUser().quickMatch(state.user, v));
export const quickCancel = () => (state.user && state.backend ? state.backend.quickCancel(state.user).catch(() => {}) : Promise.resolve());
/** Live: who is online now (Set of user ids) and changes to friendships / challenges. Returns a stop function. */
export function watchSocial({ onOnline = null, onChange = null } = {}) {
  if (!state.backend || !state.user) return () => {};
  return state.backend.watchSocial(state.user, { onOnline, onChange });
}
/** In an online game (friends see IN A GAME and can watch: { room, vs }) or not (null). Rides on the social channel's presence. */
export function setPlaying(info) { state.playing = info || null; state.backend?.retrack?.(state.playing); }
/** A room for one online game: `send(msg)` to the other player, `on(fn)` to hear them. Realtime broadcast (WebRTC signaling + fallback). */
export const openRoom = (room) => {
  const r = needUser().openRoom(state.user, room);
  return { ...r, on: (fn) => r.on((m) => fn(clean(m))) };
};

// A game room for "play by link" (supabase/linkgames.sql): no account; whoever has the link's random code can join.
export const openLinkRoom = (code) => {
  const r = need().openLink(code);
  return { ...r, on: (fn) => r.on((m) => fn(clean(m))) };
};

// Online leagues (UPDATE 7.0, supabase/leagues.sql): one shared franchise, each friend runs a team. The league file lives in
// the cloud (only the owner writes it); members post friend-game results and their own depth charts.
export const listLeagues = () => needUser().listLeagues(state.user);
export async function createLeague({ name, data, team, status = '' }) {
  const n = String(name || '').trim().slice(0, 40);
  if (!n) throw new Error('Give the league a name.');
  return needUser().createLeague(state.user, { name: n, data, team, status });
}
export const leagueMembers = async (league) => clean(await needUser().leagueMembers(state.user, league));
export const inviteToLeague = (league, user) => needUser().inviteToLeague(state.user, league, user);
export const joinLeague = (league, team) => needUser().joinLeague(state.user, league, team);
export const leaveLeague = (league) => needUser().leaveLeague(state.user, league);
export const removeFromLeague = (league, userId) => needUser().removeFromLeague(state.user, league, userId);
export const deleteLeague = (league) => needUser().deleteLeague(state.user, league);
export const downloadLeague = async (league) => clean(await needUser().downloadLeague(state.user, league));
/** Owner only. `expect` = the version this upload was built on: if someone else moved the league since, it refuses. */
export const uploadLeague = (league, data, { status, expect }) => needUser().uploadLeague(state.user, league, data, { status, expect });
export const postLeagueResult = (league, key, result) => needUser().postLeagueResult(state.user, league, key, result);
export const leagueResults = async (league) => clean(await needUser().leagueResults(state.user, league));
export const clearLeagueResults = (league, keys) => needUser().clearLeagueResults(state.user, league, keys);
export const saveLeagueMove = (league, kind, data) => needUser().saveLeagueMove(state.user, league, kind, data);
export const leagueMoves = async (league) => clean(await needUser().leagueMoves(state.user, league));
/** Live: the league moved on (a new week) or a result was posted. Returns a stop function. */
export function watchLeague(league, onChange) {
  if (!state.backend || !state.user || !state.backend.watchLeague) return () => {};
  return state.backend.watchLeague(state.user, league, onChange);
}

// ===================================================================================================================
// Supabase
async function supabaseBackend() {
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, storageKey: 'g27.auth', autoRefreshToken: true } });
  const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
  const missing = (r) => r.error?.code === 'PGRST202' || /could not find the function/i.test(r.error?.message || ''); // that .sql file hasn't been run yet
  const rpc = (r) => { if (missing(r)) throw new Error('Recovery codes are not switched on for this server yet.'); return ok(r); };
  // True once part 6 of the database setup has run: rooms are then private channels and accounts can be deleted.
  let part6 = false;
  const profile = async (uid) => {
    if (!part6) part6 = !(await sb.rpc('private_rooms')).error;
    if (part6) await sb.realtime.setAuth();
    return ok(await sb.from('profiles').select('id, username').eq('id', uid).single());
  };
  let retrack = null; // re-send this player's presence (setPlaying)
  return {
    retrack: () => retrack?.(),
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
    async deleteAccount(u) {
      if (!part6) throw new Error("Deleting accounts isn't switched on yet. Try again soon.");
      const wipe = async (bucket, folder) => {
        for (;;) {
          const files = ok(await sb.storage.from(bucket).list(folder, { limit: 100 }));
          if (!files.length) return;
          if (!ok(await sb.storage.from(bucket).remove(files.map((f) => `${folder}/${f.name}`))).length) throw new Error("Couldn't remove your files. Nothing else was deleted.");
        }
      };
      for (const l of ok(await sb.from('online_leagues').select('id').eq('owner', u.id))) await wipe('leagues', l.id);
      await wipe('saves', u.id);
      await wipe('community', u.id);
      ok(await sb.rpc('delete_account'));
      await sb.auth.signOut({ scope: 'local' });
    },
    // supabase/security.sql
    async newRecoveryCode() { return rpc(await sb.rpc('new_recovery_code')); },
    async resetPassword(username, code, password) { return rpc(await sb.rpc('reset_password', { name: username, code, new_password: password })); },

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
      // Draft classes saved before the database allowed kind 'draft' (supabase/extras3.sql) are kind 'league' with a draft- file name.
      if (kind === 'draft') r = r.or('kind.eq.draft,path.like.*/draft-*');
      else if (kind === 'league') r = r.eq('kind', 'league').not('path', 'like', '%/draft-%');
      else if (kind) r = r.eq('kind', kind);
      if (sort === 'mine') r = r.eq('user_id', u?.id || '00000000-0000-0000-0000-000000000000');
      for (const w of q.trim().split(/\s+/).filter(Boolean).slice(0, 3)) r = r.or(`title.ilike.%${w.replace(/[%,()]/g, '')}%,username.ilike.%${w.replace(/[%,()]/g, '')}%`);
      r = r.order(sort === 'downloads' ? 'downloads' : sort === 'likes' ? 'likes' : 'created_at', { ascending: false }).limit(100);
      const rows = ok(await r);
      if (u && rows.length) {
        const liked = ok(await sb.from('community_likes').select('file_id').eq('user_id', u.id).in('file_id', rows.map((x) => x.id)));
        const set = new Set(liked.map((x) => x.file_id));
        for (const x of rows) x.liked = set.has(x.id);
      }
      for (const x of rows) { x.mine = !!u && x.user_id === u.id; if (x.kind === 'league' && /\/draft-/.test(x.path || '')) x.kind = 'draft'; }
      return rows;
    },
    async uploadFile(u, { title, description, kind, blob, tag }) {
      const path = `${u.id}/${tag ? `${tag}-` : ''}${Date.now().toString(36)}.json`;
      ok(await sb.storage.from('community').upload(path, blob, { contentType: 'application/json' }));
      return ok(await sb.from('community_files').insert({ user_id: u.id, username: u.username, title, description, kind, size: blob.size, path }).select().single());
    },
    async downloadFile(file) {
      const blob = ok(await sb.storage.from('community').download(file.path));
      sb.rpc('count_download', { fid: file.id }).then(() => {}, () => {}); // best effort
      return unpackFile(blob);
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
    async quickMatch(u, v) {
      const r = await sb.rpc('quick_match', { v });
      if (missing(r)) throw new Error("Quick match isn't switched on yet. Try again soon.");
      return ok(r);
    },
    async quickCancel() { await sb.rpc('quick_cancel'); },
    watchSocial(u, { onOnline, onChange }) {
      const ch = sb.channel('g27-online', { config: { private: part6, presence: { key: u.id } } });
      // Presence carries what each player is doing: `playing` = { room, vs } while in an online game (spectators join that room).
      ch.on('presence', { event: 'sync' }, () => {
        const ps = ch.presenceState();
        onOnline?.(new Set(Object.keys(ps)), new Map(Object.entries(ps).map(([k, v]) => [k, v?.[v.length - 1]?.playing || null])));
      });
      if (onChange) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => onChange('friends'));
        ch.on('postgres_changes', { event: '*', schema: 'public', table: 'challenges' }, (e) => onChange('challenges', e.new || e.old));
      }
      const track = () => ch.track({ username: u.username, at: Date.now(), playing: state.playing || null });
      ch.subscribe((st) => { if (st === 'SUBSCRIBED') track(); });
      retrack = () => track().catch?.(() => {});
      return () => { retrack = null; sb.removeChannel(ch); };
    },
    openLink(code) {
      return this.openRoom({ id: crypto.randomUUID() }, code, 'g27-link-', true);
    },
    openRoom(u, room, prefix = 'g27-room-', priv = part6) {
      const ch = sb.channel(prefix + room, { config: { private: priv, broadcast: { self: false, ack: false }, presence: { key: u.id } } });
      const fns = new Set(), peers = new Set();
      ch.on('broadcast', { event: 'm' }, ({ payload }) => { for (const fn of fns) fn(payload); });
      ch.on('presence', { event: 'sync' }, () => { peers.clear(); for (const k of Object.keys(ch.presenceState())) if (k !== u.id) peers.add(k); for (const fn of fns) fn({ t: 'peers', n: peers.size }); });
      const ready = new Promise((res, rej) => ch.subscribe((st) => { if (st === 'SUBSCRIBED') { ch.track({ at: Date.now() }); res(); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') rej(new Error('Could not reach the game room.')); }));
      return { ready, peers: () => peers.size, send: (msg) => ch.send({ type: 'broadcast', event: 'm', payload: msg }), on: (fn) => { fns.add(fn); return () => fns.delete(fn); }, close: () => sb.removeChannel(ch) };
    },

    // ---- online leagues (supabase/leagues.sql) ----
    async listLeagues(u) {
      const mine = ok(await sb.from('league_members').select('league_id, team, status').eq('user_id', u.id));
      const owned = ok(await sb.from('online_leagues').select('id').eq('owner', u.id));
      const ids = [...new Set([...mine.map((m) => m.league_id), ...owned.map((l) => l.id)])];
      if (!ids.length) return [];
      const rows = ok(await sb.from('online_leagues').select('*').in('id', ids).order('updated_at', { ascending: false }));
      const owners = ok(await sb.from('profiles').select('id, username').in('id', [...new Set(rows.map((r) => r.owner))]));
      const by = new Map(owners.map((x) => [x.id, x.username]));
      return rows.map((l) => { const m = mine.find((x) => x.league_id === l.id); return { ...l, ownerName: by.get(l.owner) || '?', role: l.owner === u.id ? 'owner' : m?.status === 'joined' ? 'member' : 'invited', myTeam: m?.team ?? null }; });
    },
    async createLeague(u, { name, data, team, status }) {
      const l = ok(await sb.from('online_leagues').insert({ owner: u.id, name, status, version: 1 }).select().single());
      try {
        ok(await sb.storage.from('leagues').upload(`${l.id}/league.json`, new Blob([JSON.stringify(data)], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '0' }));
        ok(await sb.from('league_members').insert({ league_id: l.id, user_id: u.id, username: u.username, team, status: 'joined' }));
      } catch (e) { await sb.from('online_leagues').delete().eq('id', l.id); throw e; }
      return { ...l, role: 'owner', myTeam: team, ownerName: u.username };
    },
    async leagueMembers(u, league) {
      return ok(await sb.from('league_members').select('user_id, username, team, status, created_at').eq('league_id', league.id).order('created_at'));
    },
    async inviteToLeague(u, league, user) {
      const r = await sb.from('league_members').insert({ league_id: league.id, user_id: user.id, username: user.username, status: 'invited' });
      if (r.error) throw new Error(/duplicate|unique/i.test(r.error.message) ? `${user.username} is already in this league (or invited).` : /row-level|policy/i.test(r.error.message) ? 'You can only invite friends.' : r.error.message);
    },
    async joinLeague(u, league, team) {
      const r = await sb.from('league_members').update({ team, status: 'joined', username: u.username }).eq('league_id', league.id).eq('user_id', u.id);
      if (r.error) throw new Error(/unique|duplicate/i.test(r.error.message) ? 'Someone already runs that team: pick another.' : r.error.message);
    },
    async leaveLeague(u, league) { ok(await sb.from('league_members').delete().eq('league_id', league.id).eq('user_id', u.id)); },
    async removeFromLeague(u, league, userId) { ok(await sb.from('league_members').delete().eq('league_id', league.id).eq('user_id', userId)); },
    async deleteLeague(u, league) {
      await sb.storage.from('leagues').remove([`${league.id}/league.json`]);
      ok(await sb.from('online_leagues').delete().eq('id', league.id).eq('owner', u.id));
    },
    async downloadLeague(u, league) {
      const meta = ok(await sb.from('online_leagues').select('version, status').eq('id', league.id).maybeSingle());
      if (!meta) throw new Error('That league was deleted, or you are no longer in it.');
      // The version in the address: the storage CDN can't hand back the file from before the last advance.
      const blob = ok(await sb.storage.from('leagues').download(`${league.id}/league.json`, { cacheNonce: String(meta.version) }));
      return { data: JSON.parse(await blob.text()), version: meta.version, status: meta.status };
    },
    async uploadLeague(u, league, data, { status, expect }) {
      const meta = ok(await sb.from('online_leagues').select('version').eq('id', league.id).single());
      if (expect != null && meta.version !== expect) throw new Error('The league moved on while you were working: open it again.');
      ok(await sb.storage.from('leagues').upload(`${league.id}/league.json`, new Blob([JSON.stringify(data)], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '0' }));
      const v = meta.version + 1;
      ok(await sb.from('online_leagues').update({ version: v, status: status ?? league.status, updated_at: new Date().toISOString() }).eq('id', league.id));
      return v;
    },
    async postLeagueResult(u, league, key, result) {
      const p = await sb.rpc('post_league_result', { lid: league.id, k: key, r: result }); // the server compares both computers' scores
      if (!missing(p)) return ok(p);
      const r = await sb.from('league_results').insert({ league_id: league.id, game_key: key, result, reported_by: u.id });
      if (r.error && !/duplicate|unique/i.test(r.error.message)) throw new Error(r.error.message); // the other side posted it first: same result
    },
    async leagueResults(u, league) {
      const rows = ok(await sb.from('league_results').select('*').eq('league_id', league.id));
      return Object.fromEntries(rows.filter((r) => !r.disputed).map((r) => [r.game_key, r.result]));
    },
    async clearLeagueResults(u, league, keys) { if (keys.length) ok(await sb.from('league_results').delete().eq('league_id', league.id).in('game_key', keys)); },
    async saveLeagueMove(u, league, kind, data) {
      ok(await sb.from('league_moves').upsert({ league_id: league.id, user_id: u.id, kind, data, updated_at: new Date().toISOString() }));
    },
    async leagueMoves(u, league) { return ok(await sb.from('league_moves').select('user_id, kind, data').eq('league_id', league.id)); },
    watchLeague(u, league, onChange) {
      const ch = sb.channel(`g27-league-${league.id}`, { config: { private: part6 } });
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'online_leagues', filter: `id=eq.${league.id}` }, () => onChange('league'));
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'league_results', filter: `league_id=eq.${league.id}` }, () => onChange('result'));
      ch.subscribe();
      return () => { sb.removeChannel(ch); };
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
  globalThis.addEventListener?.('storage', (e) => { if (e.key === KEY) Object.assign(db, load()); }); // two players in two tabs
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
    async deleteAccount(u) {
      const not = (k) => (x) => x[k] !== u.id;
      db.users = db.users.filter(not('id'));
      delete db.saves[u.id];
      for (const [list, key] of [['files', 'user_id'], ['likes', 'user_id'], ['reports', 'user_id'], ['scores', 'user_id'], ['leagueMembers', 'user_id'], ['leagueMoves', 'user_id'], ['leagueResults', 'reported_by'], ['leagues', 'owner'], ['friends', 'requester'], ['friends', 'addressee'], ['challenges', 'from_user'], ['challenges', 'to_user']]) if (db[list]) db[list] = db[list].filter(not(key));
      db.session = null; save();
    },
    async newRecoveryCode(u) { const x = db.users.find((y) => y.id === u.id); x.code = `CODE-${db.nextId++}`; save(); return x.code; },
    async resetPassword(username, code, password) {
      const x = db.users.find((y) => y.username.toLowerCase() === username.toLowerCase());
      if (!x?.code || x.code !== code.trim().toUpperCase()) return false;
      x.password = password; delete x.code; save(); return true;
    },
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
      const mates = (db.leagueMembers || []).some((a) => a.user_id === u.id && a.status === 'joined' && (db.leagueMembers || []).some((b) => b.league_id === a.league_id && b.user_id === toId && b.status === 'joined'));
      if (!mates && !(db.friends || []).some((f) => f.status === 'accepted' && [f.requester, f.addressee].includes(u.id) && [f.requester, f.addressee].includes(toId))) fail('You can only challenge friends.');
      const c = { id: db.nextId++, from_user: u.id, to_user: toId, status: 'pending', settings, room: `r${Date.now().toString(36)}`, created_at: new Date().toISOString() };
      (db.challenges ||= []).push(c); save();
      return c;
    },
    async answerChallenge(u, c, status) { const x = (db.challenges || []).find((y) => y.id === c.id); if (x) x.status = status; save(); },
    async quickMatch(u, v) { // the same rules as supabase/quickmatch.sql
      const now = Date.now();
      db.quick = (db.quick || []).filter((q) => now - q.seen < 10000);
      const mine = db.quick.find((q) => q.id === u.id);
      if (mine?.match) { db.quick = db.quick.filter((q) => q !== mine); save(); return mine.match; }
      const them = db.quick.find((q) => q.id !== u.id && !q.match && q.v === v && now - q.seen < 6000);
      db.quick = db.quick.filter((q) => q.id !== u.id);
      if (!them) { db.quick.push({ id: u.id, v, seen: now }); save(); return null; }
      const c = { id: db.nextId++, from_user: u.id, to_user: them.id, status: 'accepted', settings: {}, room: `q${now.toString(36)}`, created_at: new Date().toISOString() };
      (db.challenges ||= []).push(c);
      const m = { id: c.id, room: c.room, seed: now % 1e9 };
      them.match = { ...m, host: false, other: u.username };
      save();
      return { ...m, host: true, other: db.users.find((x) => x.id === them.id).username };
    },
    async quickCancel(u) {
      const mine = (db.quick || []).find((q) => q.id === u.id);
      const c = mine?.match && (db.challenges || []).find((x) => x.id === mine.match.id);
      if (c) c.status = 'cancelled';
      db.quick = (db.quick || []).filter((q) => q.id !== u.id);
      save();
    },
    watchSocial(u, { onOnline }) { onOnline?.(new Set([u.id])); return () => {}; },
    openLink(code) { return this.openRoom(null, `link-${code}`); },
    openRoom(u, room) {
      // Two tabs of the same browser talk through a BroadcastChannel (enough to try an online game locally).
      const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(`g27-room-${room}`) : null;
      const fns = new Set(); let n = 0;
      if (bc) bc.onmessage = (e) => { if (e.data?.t === 'hello') { if (!n) { n = 1; bc.postMessage({ t: 'hello' }); } for (const fn of fns) fn({ t: 'peers', n: 1 }); return; } for (const fn of fns) fn(e.data); };
      bc?.postMessage({ t: 'hello' });
      return { local: true, ready: Promise.resolve(), peers: () => n, send: (m) => bc?.postMessage(m), on: (fn) => { fns.add(fn); return () => fns.delete(fn); }, close: () => bc?.close() };
    },

    // ---- online leagues (the same rules as supabase/leagues.sql) ----
    async listLeagues(u) {
      const L = (db.leagues ||= []);
      return L.filter((l) => l.owner === u.id || (db.leagueMembers || []).some((m) => m.league_id === l.id && m.user_id === u.id))
        .map(({ file, ...l }) => { const m = (db.leagueMembers || []).find((x) => x.league_id === l.id && x.user_id === u.id); return { ...l, ownerName: db.users.find((x) => x.id === l.owner)?.username || '?', role: l.owner === u.id ? 'owner' : m?.status === 'joined' ? 'member' : 'invited', myTeam: m?.team ?? null }; })
        .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
    },
    async createLeague(u, { name, data, team, status }) {
      const l = { id: `L${db.nextId++}`, owner: u.id, name, status, version: 1, updated_at: new Date().toISOString(), created_at: new Date().toISOString(), file: JSON.stringify(data) };
      (db.leagues ||= []).push(l);
      (db.leagueMembers ||= []).push({ league_id: l.id, user_id: u.id, username: u.username, team, status: 'joined', created_at: l.created_at });
      save();
      const { file, ...meta } = l;
      return { ...meta, role: 'owner', myTeam: team, ownerName: u.username };
    },
    async leagueMembers(u, league) { return (db.leagueMembers || []).filter((m) => m.league_id === league.id).map((m) => ({ ...m })); },
    async inviteToLeague(u, league, user) {
      const l = (db.leagues || []).find((x) => x.id === league.id);
      if (!l || l.owner !== u.id) fail('Only the league owner can invite.');
      if (!(db.friends || []).some((f) => f.status === 'accepted' && [f.requester, f.addressee].includes(u.id) && [f.requester, f.addressee].includes(user.id))) fail('You can only invite friends.');
      if ((db.leagueMembers ||= []).some((m) => m.league_id === league.id && m.user_id === user.id)) fail(`${user.username} is already in this league (or invited).`);
      db.leagueMembers.push({ league_id: league.id, user_id: user.id, username: user.username, team: null, status: 'invited', created_at: new Date().toISOString() });
      save();
    },
    async joinLeague(u, league, team) {
      const ms = (db.leagueMembers || []).filter((m) => m.league_id === league.id);
      if (ms.some((m) => m.team === team && m.user_id !== u.id)) fail('Someone already runs that team: pick another.');
      const m = ms.find((x) => x.user_id === u.id);
      if (!m) fail("You aren't invited to that league.");
      Object.assign(m, { team, status: 'joined', username: u.username }); save();
    },
    async leaveLeague(u, league) { db.leagueMembers = (db.leagueMembers || []).filter((m) => !(m.league_id === league.id && m.user_id === u.id)); save(); },
    async removeFromLeague(u, league, userId) { db.leagueMembers = (db.leagueMembers || []).filter((m) => !(m.league_id === league.id && m.user_id === userId)); save(); },
    async deleteLeague(u, league) {
      db.leagues = (db.leagues || []).filter((l) => !(l.id === league.id && l.owner === u.id));
      db.leagueMembers = (db.leagueMembers || []).filter((m) => m.league_id !== league.id || db.leagues.some((l) => l.id === league.id));
      save();
    },
    async downloadLeague(u, league) { const l = (db.leagues || []).find((x) => x.id === league.id); if (!l) fail('That league is gone.'); return { data: JSON.parse(l.file), version: l.version, status: l.status }; },
    async uploadLeague(u, league, data, { status, expect }) {
      const l = (db.leagues || []).find((x) => x.id === league.id);
      if (!l || l.owner !== u.id) fail('Only the league owner can do that.');
      if (expect != null && l.version !== expect) fail('The league moved on while you were working: open it again.');
      Object.assign(l, { file: JSON.stringify(data), version: l.version + 1, status: status ?? l.status, updated_at: new Date().toISOString() });
      save();
      return l.version;
    },
    async postLeagueResult(u, league, key, result) {
      const r = (db.leagueResults ||= []);
      const old = r.find((x) => x.league_id === league.id && x.game_key === key);
      const same = old && !old.disputed && old.reported_by !== u.id && String(old.result.score) === String(result.score);
      if (!old) r.push({ league_id: league.id, game_key: key, result, reported_by: u.id });
      else if (old.disputed) Object.assign(old, { result, reported_by: u.id, disputed: false });
      else if (old.reported_by !== u.id && !same) old.disputed = true;
      save();
      return !old || !old.disputed ? (same ? 'confirmed' : 'posted') : 'disputed';
    },
    async leagueResults(u, league) { return Object.fromEntries((db.leagueResults || []).filter((x) => x.league_id === league.id && !x.disputed).map((x) => [x.game_key, x.result])); },
    async clearLeagueResults(u, league, keys) { db.leagueResults = (db.leagueResults || []).filter((x) => !(x.league_id === league.id && keys.includes(x.game_key))); save(); },
    async saveLeagueMove(u, league, kind, data) {
      const r = (db.leagueMoves ||= []);
      const x = r.find((y) => y.league_id === league.id && y.user_id === u.id && y.kind === kind);
      if (x) x.data = data; else r.push({ league_id: league.id, user_id: u.id, kind, data });
      save();
    },
    async leagueMoves(u, league) { return (db.leagueMoves || []).filter((x) => x.league_id === league.id).map(({ user_id, kind, data }) => ({ user_id, kind, data })); },

  };
}
