// Online (UPDATE 6.0): the home screen's Online mode: Account (sign up / in / out, optional: only online features need
// it), Cloud Saves (your leagues and franchises on any computer) and Community Files (league files other players made:
// name, username, downloads, likes; download one to play it, like, report, upload your own). Data: src/online/backend.js.
import { el } from './nav.js';
import { ICONS } from './screens.js';
import { ask, confirmBox, notice, choose } from './dialog.js';
import {
  newRecoveryCode, resetPassword, onlineReady, currentUser, signIn, signUp, signOut, deleteAccount, dropFaces, COMMUNITY, listCloudSaves, pushCloudSave, pullCloudSave, deleteCloudSave,
  listCommunity, uploadCommunity, downloadCommunity, toggleLike, reportFile, deleteCommunity, MAX_FILE_MB, sendFeedback,
  submitScore, topScores, listFriends, addFriend, acceptFriend, removeFriend, listChallenges, sendChallenge, answerChallenge, watchSocial, touchSeen,
} from '../online/backend.js';
import { DRILLS, DRILL_IDS } from '../game/drills.js';
import { starredData, mergeStarred, onStarred } from '../data/starred.js';
import { playbookPack, packCount, applyPlaybookPack, teamLookPack, applyTeamLook } from './sharePacks.js';
import { draftClassesScreen, saveDraftClass } from './draftClasses.js';
import { badDraftPack, packSummary } from '../franchise/draftPacks.js';
import { onUserChange } from '../online/backend.js';
import { PLAY_BY_LINK } from '../online/config.js';
import { SCENARIOS } from '../game/scenarios.js';
import { GAME_VERSION } from '../online/bugReports.js';
import { serializeLeague, deserializeLeague } from '../data/league.js';
import { bookJSON, isLeagueBook, importLeagueBook } from '../data/leagueBook.js';
import { LEAGUE, leagueInfoJSON, setLeagueInfo } from '../data/leagueInfo.js';
import { overall } from '../data/positions.js';
import { sortHead, sortKeys, sortRows } from './sortable.js';
import { listSaves, writeSave, readSave, pickFile } from '../data/storage.js';
import { syncFranchises, describe } from './franchiseSync.js';
import { clean } from '../online/clean.js';

/** Community Files hold only complete leagues: every team with a real roster and a depth chart. Returns why not, or ''. */
export function notFull(data) {
  const teams = data?.teams;
  if (!Array.isArray(teams) || teams.length < 2) return 'it has no teams';
  for (const t of teams) {
    const name = t?.abbr || t?.name || 'a team';
    if (!Array.isArray(t?.roster) || t.roster.length < 40) return `${name} has only ${t?.roster?.length || 0} players`;
    if (!t.depth || Object.keys(t.depth).length < 10) return `${name} has no depth chart`;
  }
  return '';
}

/** The preview list of a shared file: [label, value] rows. Pure (tests/preview.test.js). */
export function previewRows(kind, raw) {
  const ovr = (p) => Math.round(p.ovr ?? overall({ ...p, ratings: p.ratings || {} })), who = (p, at = '') => [`${p.pos}  ${p.first} ${p.last}${at}`, `${ovr(p)}`];
  const best = (list, n) => [...list].sort((a, b) => ovr(b) - ovr(a)).slice(0, n);
  if (kind === 'playbook') {
    const named = [...(raw.plays || []), ...(raw.defs || [])].map((p) => [p.name || p.id || 'A play', p.formation || '']);
    return [['Plays', `${raw.plays?.length || 0}`], ['Routes', `${raw.routes?.length || 0}`], ['Defenses', `${raw.defs?.length || 0}`], ...named.slice(0, 40)];
  }
  if (kind === 'look') { raw = raw.look || {}; return [['Look of', `${raw.city || ''} ${raw.name || raw.abbr || ''}`.trim() || 'a team'], ['Colors', Object.values(raw.colors || {}).filter((c) => typeof c === 'string').join('  ')],
    ['Uniforms', Object.keys(raw.uniforms || {}).join(', ') || 'the defaults'], ['Own logo picture', raw.logo?.dataUrl || raw.logo?.image ? 'yes' : 'no'], ['Stadium', raw.stadium ? 'yes' : 'no']]; }
  if (kind === 'draft') return [['Prospects', `${raw.players?.length || 0}`], ...best(raw.players || [], 25).map((p) => who(p, `, ${p.age}`))];
  const bad = notFull(raw);
  if (bad) return [['Not a full league', bad]];
  const all = raw.teams.flatMap((t) => t.roster.map((p) => ({ p, t }))), top = all.filter(({ p }) => !['K', 'P', 'LS'].includes(p.pos)).sort((a, b) => ovr(b.p) - ovr(a.p)).slice(0, 12);
  const team = (t) => best(t.roster, 22).reduce((s, p) => s + ovr(p), 0) / 22;
  return [['Teams', `${raw.teams.length}`], ['Players', all.length.toLocaleString('en-US')], ['Own logos', `${raw.teams.filter((t) => t.logo?.dataUrl || t.logo?.image).length} teams`],
    ['Player photos', `${all.filter(({ p }) => p.face).length}`], ['— Best players —', ''], ...top.map(({ p, t }) => who(p, `, ${t.abbr}`)),
    ['— Teams (their best 22) —', ''], ...[...raw.teams].sort((a, b) => team(b) - team(a)).map((t) => [`${t.city} ${t.name}`, team(t).toFixed(1)])];
}

// Leaderboards (UPDATE 6.0): every skills drill (its score) and scenario (only wins count: 1000 + 10 x the margin + time left).
export const BOARDS = [...DRILL_IDS.map((id) => ({ kind: 'drill', item: id, name: DRILLS[id].name })), ...SCENARIOS.map((sc) => ({ kind: 'scenario', item: sc.id, name: sc.name }))];
export const scenarioPoints = (m) => 1000 + 10 * (m.score[0] - m.score[1]) + Math.round(Math.max(0, m.clock || 0));

/** Post a score when signed in. Resolves { best, rank, total } or null (offline / signed out / failed). */
export async function postScore(kind, item, score, detail = null) {
  if (!onlineReady() || !currentUser()) return null;
  try {
    const best = await submitScore(kind, item, score, detail);
    const { mine } = await topScores(kind, item, 100);
    return { best, rank: mine?.rank ?? null };
  } catch (e) { console.warn('score not posted:', e?.message || e); return null; }
}
/** The result screens' online line: posts the score and says where it landed. */
export function postScoreLine(node, kind, item, score, detail) {
  if (!node) return;
  if (!onlineReady()) return;
  if (!currentUser()) { node.textContent = 'Sign in (Online → Account) to post your scores to the online leaderboard.'; return; }
  node.textContent = 'Posting to the online leaderboard…';
  postScore(kind, item, score, detail).then((r) => {
    node.textContent = r ? `Online leaderboard: your best ${Math.round(r.best)}${r.rank ? ` · #${r.rank} of everyone` : ''}` : "Couldn't reach the leaderboard (your score is still saved here).";
  });
}

// Community Files tabs (the owner's call): by type, All first; the columns sort the list (◀▶ + X), Type included.
const SORTS = [['all', 'All'], ['league', 'Rosters'], ['playbook', 'Playbooks'], ['draft', 'Draft Classes'], ['look', 'Team Looks'], ['mine', 'My Uploads']];
const TYPE_NAME = { league: 'Roster', playbook: 'Playbook', draft: 'Draft class', look: 'Team look' };
const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const dateOf = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
const ago = (iso) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!(s >= 0)) return '';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
// A loading / working line while a request is out.
// The actions panel (same look as the roster editor's), without importing the editors.
function actionsPanelLite(screens, title, list, back) {
  screens.root.querySelector('.rx-actions')?.remove();
  const items = list.filter(Boolean).map(([label, fn, note]) => { const it = el('div.rx-act', {}, el('span', { text: label }), note ? el('small', { text: note }) : null); it.activate = fn; return it; });
  screens.root.append(el('div.rx-actions', {}, el('div.rx-acth', { text: title }), el('div.rx-actlist', {}, items)));
  screens.extraButtons = null;
  screens.nav.set(items, { columns: 1, onBack: back });
}
// Logos and photos go inside a shared league (files in public/local/ and relayed web links don't exist on other computers or on
// the web build: the owner's itch download had names but no pictures). ui/embedImages.js.
async function packImages(screens, data) {
  dropFaces(data); // shared leagues are public
  busy(screens, 'Packing logos and photos into the file…');
  const st = document.querySelector('.rx-status');
  const { embedLeagueImages } = await import('./embedImages.js');
  return embedLeagueImages(data, { onProgress: (i, n) => { if (st && (i % 20 === 0 || i === n)) st.textContent = `Packing logos and photos into the file… ${i} / ${n}`; } });
}
const busy = (screens, text) => { screens.frame('mono-screen rx-screen', el('h1', { text: 'Online' }), el('div.rx-status', { text })); screens.nav.set([], {}); };

export class OnlineUI {
  /** ctx: { screens, league (LeagueUI), onExit } */
  constructor(ctx) { this.ctx = ctx; this.sort = 0; this.q = ''; }

  get screens() { return this.ctx.screens; }

  tile(label, sub, icon, fn, testing = false) {
    const t = el('div.rx-tile', {}, el('div.rx-title', { text: label }), el('div.rx-sub', { text: sub }), el('div.rx-ico', { html: ICONS[icon] || '' }),
      testing && el('div.testing-tag', { text: testing === true ? 'Still in testing' : testing }));
    if (typeof testing === 'string') t.style.opacity = 0.45; // off: looks it
    t.activate = fn;
    return t;
  }

  /** Online hub: Account, Cloud Saves, friends and leagues. */
  hub(focus = 0) {
    if (this.ctx.locked?.()) { this.ctx.onExit(); return; } // phones: only sign-in is open
    const S = this.screens;
    S.extraButtons = null;
    if (!onlineReady()) {
      S.frame('mono-screen rx-screen', el('h1', { text: 'Online' }),
        el('div.rx-status', { text: "Online isn't switched on in this copy of the game yet. Everything else works offline as usual." }),
        el('div.rx-grid', {}),
        el('div.mm2-bar', { html: '<span><b class="btn B">B</b> BACK</span>' }));
      S.nav.set([], { onBack: this.ctx.onExit });
      return;
    }
    const u = currentUser();
    const tiles = [
      COMMUNITY && this.tile('Community Files', 'Leagues other players made: download, like, share yours', 'people', () => this.community()),
      this.tile('Cloud Saves', u ? 'Your leagues and franchises on any computer' : 'Sign in to keep saves online', 'disk', () => (u ? this.cloud() : this.account(() => this.cloud()))),
      this.tile('Leaderboards', 'The best scores in every skills drill and scenario', 'clock', () => this.leaderboards()),
      PLAY_BY_LINK ? this.tile('Play by Link', 'Send a friend a link. When they open it, you play. No account needed.', 'ball', () => this.ctx.onLink(), true)
        : this.tile('Play by Link', 'Not switched on yet.', 'ball', () => notice("Play by Link isn't switched on yet.", { title: 'Play by Link' }), 'Not available yet'),
      this.tile('Quick Match', u ? 'Play a random person' : 'Sign in to play a random person', 'ball', () => this.quickMatch(), true),
      this.tile('Friends', u ? 'Add friends, see who is online, challenge them' : 'Sign in to add friends', 'people', () => (u ? this.friends() : this.account(() => this.friends())), true),
      this.tile('Leagues', u ? 'Online franchise with friends: each runs a team in one league' : 'Sign in to play a league with friends', 'trophy', () => (u ? this.ctx.onLeagues?.() : this.account(() => this.ctx.onLeagues?.())), true),
      this.tile(u ? `Account · ${u.username}` : 'Sign In / Create Account', u ? 'Signed in · sign out' : 'Optional: only online features need it', 'shield', () => this.account()),
    ].filter(Boolean);
    S.frame('mono-screen rx-screen', el('h1', { text: 'Online' }),
      el('div.rx-status', { text: u ? `Signed in as ${u.username}` : 'Not signed in' }),
      el('div.rx-grid', {}, tiles),
      el('div.mm2-bar', { html: '<span><b class="btn A">A</b> SELECT</span><span><b class="btn B">B</b> BACK</span>' }));
    S.nav.set(tiles, { spatial: true, index: COMMUNITY ? focus : Math.max(0, focus - 1), onBack: this.ctx.onExit }); // callers count the Community tile
  }

  quickMatch() {
    if (!onlineReady()) this.hub();
    else if (currentUser()) this.ctx.onQuickMatch();
    else this.account(() => this.quickMatch());
  }

  /** Sign in / create an account (username + password), or the signed-in player's page. `then` runs after a sign-in. */
  account(then = null) {
    const S = this.screens;
    S.extraButtons = null;
    const u = currentUser();
    const back = () => this.hub(6);
    if (u) {
      const tiles = [
        this.tile('Cloud Saves', 'Back up or download your leagues', 'disk', () => this.cloud()),
        COMMUNITY && this.tile('My Uploads', 'Files you shared with the community', 'people', () => { this.sort = SORTS.length - 1; this.community(); }),
        this.tile('Recovery Code', 'A new code that lets you back in if you forget your password', 'clock', async () => { await this.showRecovery(); this.account(); }),
        this.tile('Sign Out', `Signed in as ${u.username}`, 'shield', async () => {
          if (!await confirmBox(`Sign out of ${u.username}? Your saves on this computer stay here.`, { yes: 'Sign Out' })) return;
          await signOut(); this.hub(6);
        }),
        this.tile('Delete Account', 'Removes your account and everything you stored online', 'shield', async () => {
          if (!await confirmBox(`Delete the account ${u.username}? Your cloud saves, uploads, friends, scores and the leagues you own are removed for good. Saves on this computer stay.`, { yes: 'Delete', danger: true })) return;
          busy(S, 'Deleting your account…');
          try { await deleteAccount(); await notice('Your account is gone.', { title: 'Deleted' }); this.hub(6); }
          catch (e) { await notice(e.message, { title: "Couldn't delete the account" }); this.account(); }
        }),
      ].filter(Boolean);
      S.frame('mono-screen rx-screen', el('h1', { text: u.username }), el('div.rx-status', { text: 'Your Gridiron 27 account' }), el('div.rx-grid', {}, tiles),
        el('div.mm2-bar', { html: '<span><b class="btn A">A</b> SELECT</span><span><b class="btn B">B</b> BACK</span>' }));
      S.nav.set(tiles, { spatial: true, onBack: back });
      return;
    }
    const form = { username: this.lastName || '', password: '' };
    const row = (label, get, fn) => {
      const val = el('span.opt-val');
      const r = el('div.opt-row', {}, el('span.opt-label', { text: label }), val);
      r.draw = () => { val.textContent = get(); };
      r.activate = async () => { await fn(); r.draw(); };
      r.draw();
      return r;
    };
    const go = async (create) => {
      if (!form.username || !form.password) { notice('Enter a username and a password first.'); return; }
      this.lastName = form.username;
      busy(S, create ? 'Creating your account…' : 'Signing in…');
      try {
        await (create ? signUp : signIn)(form.username, form.password);
        if (create) { await notice(`Welcome, ${form.username}! Your account works on any computer: sign in there with the same username and password.`, { title: 'Account created' }); await this.showRecovery(true); }
        if (then) then(); else this.hub(6);
      } catch (e) { await notice(e.message, { title: create ? "Couldn't create the account" : "Couldn't sign in" }); this.account(then); }
    };
    const rows = [
      row('Username', () => form.username || '—', async () => { const v = await ask('Username (3-20 letters, numbers or _)', form.username, { max: 20 }); if (v !== null) form.username = v.trim(); }),
      row('Password', () => (form.password ? '•'.repeat(form.password.length) : '—'), async () => { const v = await ask('Password (6+ characters)', '', { secret: true, max: 64 }); if (v !== null) form.password = v; }),
    ];
    const signInBtn = Object.assign(el('div.start-btn', { text: 'Sign In' }), { activate: () => go(false) });
    const createBtn = Object.assign(el('div.start-btn', { text: 'Create Account' }), { activate: () => go(true) });
    const forgotBtn = Object.assign(el('div.start-btn.secondary', { text: 'Forgot Password' }), { activate: async () => {
      const name = await ask('Username', form.username, { max: 20 }); if (!name?.trim()) return;
      const code = await ask('Your recovery code (from when you made the account)', '', { max: 40 }); if (!code?.trim()) return;
      const pw = await ask('New password (6+ characters)', '', { secret: true, max: 64 }); if (!pw) return;
      busy(S, 'Setting your new password…');
      try { await resetPassword(name.trim(), code, pw); await notice('Your new password works now. That code is used up, so here comes a new one.', { title: 'Welcome back' }); await this.showRecovery(true); if (then) then(); else this.hub(6); }
      catch (e) { await notice(e.message, { title: "Couldn't reset the password" }); this.account(then); }
    } });
    S.frame('setup-screen', el('h1', { text: 'Account' }),
      el('div.league-status', { text: 'Optional: cloud saves and online play. Ages 13 and up. Privacy: gridiron27.pages.dev/privacy' }),
      el('div.setup-opts', {}, ...rows, signInBtn, createBtn, forgotBtn),
      el('div.setup-help', { html: '<b class="btn A">A</b> edit / select &nbsp; <b class="btn B">B</b> back' }));
    S.nav.set([...rows, signInBtn, createBtn, forgotBtn], { columns: 1, onBack: back });
  }

  /** Show a fresh recovery code. `quiet`: say nothing when the project doesn't have them yet (supabase/security.sql). */
  async showRecovery(quiet = false) {
    try { await notice('Write this down or take a picture: it is the only way back in if you forget your password. It is shown once.', { title: 'Your recovery code', code: await newRecoveryCode() }); }
    catch (e) { if (!quiet) await notice(e.message, { title: 'Recovery code' }); }
  }

  // ---------- cloud saves ----------
  async cloud(focus = 0) {
    const S = this.screens;
    const L = this.ctx.league;
    busy(S, 'Loading your cloud saves…');
    let list;
    try { list = (await listCloudSaves()).filter((c) => !String(c.slot).startsWith('_')); } catch (e) { await notice(e.message); this.hub(1); return; }
    const local = new Map((await listSaves()).map((s) => [s.slot, s]));
    const tiles = [];
    tiles.push(this.tile('Back Up This League', `"${L.name}"${L.franchise ? ' (franchise)' : ''} → the cloud`, 'disk', async () => {
      busy(S, 'Uploading…');
      try {
        if (!L.slot) await L.saveNow();
        await pushCloudSave(L.slot, L.name, serializeLeague(L.teams, { name: L.name, playAs: L.prefs.home, franchise: L.franchise, book: bookJSON() }));
        await notice(`"${L.name}" is saved online. Sign in on another computer and open Cloud Saves to play it there.`, { title: 'Backed up' });
      } catch (e) { await notice(e.message, { title: "Couldn't upload" }); }
      this.cloud(0);
    }));
    for (const c of list) {
      const t = this.tile(c.name || c.slot, `${size(c.size)} · saved ${ago(c.updated_at)}${local.has(c.slot) ? ' · also on this computer' : ''}`, 'disk', async () => {
        const here = local.get(c.slot);
        if (!await confirmBox(here ? `Download "${c.name}" and load it? It replaces this computer's copy of that save.` : `Download "${c.name}" and load it?`, { yes: 'Download & Load' })) return;
        busy(S, 'Downloading…');
        try {
          const data = await pullCloudSave(c.slot);
          await writeSave(c.slot, data);
          await L.loadSlot(c.slot);
          await notice(`Loaded "${c.name}".${data.franchise ? ' Its franchise is under Franchise → Create / Load.' : ''}`);
        } catch (e) { await notice(e.message, { title: "Couldn't download" }); }
        this.cloud(tiles.indexOf(t));
      });
      t.del = async () => {
        if (!await confirmBox(`Delete the cloud copy of "${c.name}"? Copies on your computers stay.`, { yes: 'Delete', danger: true })) return;
        try { await deleteCloudSave(c.slot); } catch (e) { await notice(e.message); }
        this.cloud(0);
      };
      tiles.push(t);
    }
    S.frame('mono-screen rx-screen', el('h1', { text: 'Cloud Saves' }),
      el('div.rx-status', { text: list.length ? `${list.length} save${list.length > 1 ? 's' : ''} online · leagues you save while signed in back up by themselves` : 'Nothing online yet: back up a league, or just keep playing (saves back up while you\'re signed in)' }),
      el('div.rx-grid', {}, tiles),
      el('div.mm2-bar', { html: '<span><b class="btn A">A</b> SELECT</span><span><b class="btn X">X</b> DELETE</span><span><b class="btn B">B</b> BACK</span>' }));
    S.nav.set(tiles, { spatial: true, index: Math.min(focus, tiles.length - 1), onBack: () => this.hub(1) });
    S.extraButtons = (f) => { if (f.pressed.X) S.nav.current?.del?.(); };
  }

  // ---------- community files ----------
  async community(focus = 0, cached = null) {
    const S = this.screens;
    const [sortKey] = SORTS[this.sort];
    let files = cached;
    if (!files) {
      busy(S, 'Loading community files…');
      try {
        if (sortKey === 'mine' && !currentUser()) files = [];
        else files = await listCommunity({ sort: sortKey === 'mine' ? 'mine' : 'new', kind: sortKey === 'all' || sortKey === 'mine' ? null : sortKey, q: this.q });
      } catch (e) { await notice(e.message, { title: "Couldn't load community files" }); this.hub(0); return; }
      this.colSort = { col: null, asc: false, cur: this.colSort?.cur ?? 0 }; // a fresh list starts in the tab's own order
    }
    const COLS = ['File', 'Type', 'By', 'Date', 'Downloads', 'Likes', 'Size'];
    const all = files;
    files = sortRows(files, this.colSort, [(f) => f.title.toLowerCase(), (f) => TYPE_NAME[f.kind] || 'Roster', (f) => f.username.toLowerCase(), (f) => +new Date(f.created_at), (f) => f.downloads, (f) => f.likes, (f) => f.size]);
    const head = el('div.cf-head');
    const show = (f) => {
      head.innerHTML = '';
      if (!f) { head.append(el('div.cf-title', { text: sortKey === 'mine' && !currentUser() ? 'Sign in to see your uploads' : 'No files here yet' }), el('div.cf-desc', { text: 'Press Menu (☰ / Enter) to share your league with everyone.' })); return; }
      head.append(el('div.cf-title', { text: f.title }), el('div.cf-by', { text: `by ${f.username} · ${ago(f.created_at)} · ${size(f.size)}` }),
        el('div.cf-desc', { text: f.description || 'No description.' }),
        el('div.cf-stats', {}, el('span', { html: `<b>${f.downloads}</b> downloads` }), el('span', { html: `<b>${f.likes}</b> ${f.liked ? 'likes · you like it' : 'likes'}` })));
    };
    const items = files.map((f) => {
      const it = el(`div.rt-row${f.mine ? '.mine' : ''}`, {}, [f.title, TYPE_NAME[f.kind] || 'Roster', f.username, dateOf(f.created_at), f.downloads, `${f.liked ? '♥︎ ' : ''}${f.likes}`, size(f.size)].map((c, i) => el(`span.rt-c${i === 0 ? '.name' : ''}`, { text: String(c) })));
      it.onfocusitem = () => show(f);
      it.activate = () => this.fileActions(f, files.indexOf(f));
      return it;
    });
    S.frame('mono-screen rt-screen cf-screen', head,
      el('div.rt-filters', {}, el('div.rt-title', { text: 'Community Files' }),
        SORTS.map(([, n], i) => el(`div.rt-chip${i === this.sort ? '.on' : ''}`, { text: n })),
        this.q ? el('div.rt-chip.on', { text: `"${this.q}"` }) : null,
        el('div.rt-count', { text: `${files.length} file${files.length === 1 ? '' : 's'}` })),
      el('div.rt-table', {}, el('div.rt-row.rt-head', {}, sortHead(COLS, this.colSort, 'span.rt-c').map((h, i) => { if (i === 0) h.classList.add('name'); return h; })),
        el('div.rt-body', {}, items.length ? items : el('div.rt-empty', { text: 'No files.' }))),
      el('div.mm2-bar', { html: `<span><b class="btn A">A</b> OPEN</span><span><b class="btn LB">LB</b><b class="btn RB">RB</b> TYPE</span><span>◀︎▶︎ <b class="btn X">X</b> SORT</span><span><b class="btn Menu">☰</b> SHARE</span><span><b class="btn Y">Y</b> SEARCH</span><span><b class="btn B">B</b> BACK</span>` }));
    S.nav.set(items.length ? items : [el('div')], { columns: 1, index: Math.min(focus, Math.max(0, items.length - 1)), onBack: () => { S.extraButtons = null; this.hub(0); },
      onTab: (d) => { this.sort = (this.sort + d + SORTS.length) % SORTS.length; this.community(0); } });
    if (!items.length) show(null);
    S.extraButtons = async (f) => {
      if (sortKeys(f, this.colSort, COLS.length, () => this.community(S.nav.index, all))) return;
      if (f.pressed.Menu) { S.extraButtons = null; await this.share(); }
      else if (f.pressed.Y) {
        S.extraButtons = null;
        const v = await ask('Search files (title or username)', this.q, { max: 40 });
        if (v !== null) this.q = v.trim();
        this.community(0);
      }
    };
  }

  /** Leaderboards: LB / RB pick the drill or scenario; your row is marked, and your rank shows even when you're not in the top 25. */
  async leaderboards(bi = 0, back = null) {
    const S = this.screens;
    S.extraButtons = null;
    this.boardBack = back || this.boardBack || (() => this.hub(2));
    if (!onlineReady()) { this.hub(); return; }
    const b = BOARDS[(bi + BOARDS.length) % BOARDS.length];
    busy(S, `Loading the ${b.name} leaderboard…`);
    let data;
    try { data = await topScores(b.kind, b.item, 25); } catch (e) { await notice(e.message, { title: "Couldn't load the leaderboard" }); this.boardBack(); return; }
    const me = currentUser();
    const rows = data.rows.map((r, i) => el(`div.rt-row${me && r.user_id === me.id ? '.mine' : ''}`, {},
      [`${i + 1}`, r.username, Math.round(r.score), dateOf(r.updated_at)].map((c, k) => el(`span.rt-c${k === 1 ? '.name' : ''}`, { text: String(c) }))));
    const mine = data.mine && !data.rows.some((r) => r.user_id === data.mine.user_id)
      ? el('div.rt-row.mine', {}, [`${data.mine.rank}`, data.mine.username, Math.round(data.mine.score), dateOf(data.mine.updated_at)].map((c, k) => el(`span.rt-c${k === 1 ? '.name' : ''}`, { text: String(c) }))) : null;
    S.frame('mono-screen rt-screen lb-screen',
      el('div.cf-head', {}, el('div.cf-title', { text: b.name }),
        el('div.cf-by', { text: `${b.kind === 'drill' ? 'Skills drill · your best score' : 'Scenario · wins only: 1000 + 10 × the final margin + seconds left'}` }),
        el('div.cf-desc', { text: me ? (data.mine ? `You: #${data.mine.rank ?? data.rows.findIndex((r) => r.user_id === me.id) + 1} with ${Math.round(data.mine.score)}` : 'You have no score here yet: play it from Practice.') : 'Sign in to post your scores (they post when you finish a drill or win a scenario).' })),
      el('div.rt-filters', {}, el('div.rt-title', { text: 'Leaderboards' }), el('div.rt-chip.on', { text: `${(bi % BOARDS.length + BOARDS.length) % BOARDS.length + 1} / ${BOARDS.length}` }),
        el('div.rt-count', { text: `${data.rows.length} player${data.rows.length === 1 ? '' : 's'}` })),
      el('div.rt-table', {}, el('div.rt-row.rt-head', {}, ['#', 'Player', 'Score', 'Date'].map((h, k) => el(`span.rt-c${k === 1 ? '.name' : ''}`, { text: h }))),
        el('div.rt-body', {}, rows.length ? rows : el('div.rt-empty', { text: 'No scores yet. Be the first!' }), mine ? el('div.rt-empty', { text: '···' }) : null, mine)),
      el('div.mm2-bar', { html: '<span><b class="btn LB">LB</b><b class="btn RB">RB</b> DRILL / SCENARIO</span><span><b class="btn B">B</b> BACK</span>' }));
    S.nav.set(rows.length ? rows : [el('div')], { columns: 1, onBack: () => { const f = this.boardBack; this.boardBack = null; f(); }, onTab: (d) => this.leaderboards(bi + d) });
  }

  /**
   * Friends (UPDATE 6.0): requests waiting for you, your friends (online now from Realtime presence, else "seen 5 min ago"),
   * requests you sent, and challenges. A = actions (accept / challenge / remove), Menu = add a friend by username.
   */
  async friends(focus = 0, back = null) {
    const S = this.screens;
    S.extraButtons = null;
    if (back) this.friendsBack = back;
    const out = () => { this.stopSocial?.(); this.stopSocial = null; const f = this.friendsBack || (() => this.hub(4)); this.friendsBack = null; f(); };
    if (!currentUser()) { this.account(() => this.friends()); return; }
    busy(S, 'Loading your friends…');
    let fr, ch;
    try { [fr, ch] = await Promise.all([listFriends(), listChallenges()]); } catch (e) { await notice(e.message, { title: "Couldn't load friends" }); out(); return; }
    touchSeen();
    const online = social.online;
    // Live: someone comes online / a request or challenge arrives → redraw (only while this screen is up).
    this.stopSocial?.();
    this.stopSocial = onSocial(() => { if (S.root.querySelector('.fr-screen') && !S.root.querySelector('.rx-actions')) this.friends(S.nav.index); });
    const playing = (f) => social.playing.get(f.user.id) || null;
    const status = (f) => (playing(f) ? `IN A GAME${playing(f).vs ? ` · ${playing(f).vs}` : ''}` : online.has(f.user.id) ? 'ONLINE NOW' : f.user.last_seen ? `seen ${ago(f.user.last_seen)}` : 'offline');
    const row = (cells, cls, act) => { const r = el(`div.rt-row${cls}`, {}, cells.map((c, k) => el(`span.rt-c${k === 0 ? '.name' : ''}`, { text: String(c) }))); r.activate = act; return r; };
    const rows = [];
    const sect = (title) => rows.push(Object.assign(el('div.fr-sect', { text: title }), { skip: true }));
    const incomingCh = ch.filter((c) => c.incoming && c.status === 'pending');
    const myCh = ch.filter((c) => !c.incoming && c.status === 'pending');
    if (incomingCh.length) { sect('CHALLENGES FOR YOU'); for (const c of incomingCh) rows.push(row([c.other, 'wants to play', ago(c.created_at)], '.fr-hot', () => this.challengeActions(c))); }
    const reqs = fr.filter((f) => f.status === 'pending' && f.incoming);
    if (reqs.length) { sect('FRIEND REQUESTS'); for (const f of reqs) rows.push(row([f.user.username, 'wants to be friends', ''], '.fr-hot', () => this.friendActions(f))); }
    const mates = fr.filter((f) => f.status === 'accepted').sort((a, b) => (online.has(b.user.id) - online.has(a.user.id)) || a.user.username.localeCompare(b.user.username));
    sect(`FRIENDS (${mates.length})`);
    const h2h = headToHead();
    const rec = (name) => { const r = h2h[name]; return r ? `you ${r.w}-${r.l}${r.t ? `-${r.t}` : ''} vs them` : ''; };
    for (const f of mates) rows.push(row([f.user.username, status(f), myCh.some((c) => c.to_user === f.user.id) ? 'challenge sent' : rec(f.user.username)], online.has(f.user.id) ? '.fr-on' : '', () => this.friendActions(f, myCh.find((c) => c.to_user === f.user.id))));
    const sent = fr.filter((f) => f.status === 'pending' && !f.incoming);
    if (sent.length) { sect('REQUESTS YOU SENT'); for (const f of sent) rows.push(row([f.user.username, 'waiting for them', ''], '.fr-dim', () => this.friendActions(f))); }
    const items = rows.filter((r) => !r.skip);
    S.frame('mono-screen rt-screen fr-screen',
      el('div.cf-head', {}, el('div.cf-title', { text: 'Friends' }), el('div.cf-by', { text: `Signed in as ${currentUser().username}` }),
        el('div.cf-desc', { text: mates.length ? 'Challenge a friend to an online game: they get it right away if they are in the game.' : 'Add a friend by their username. Once they accept, you can see when they are online and challenge them.' })),
      el('div.rt-table', {}, el('div.rt-body', {}, rows.length ? rows : el('div.rt-empty', { text: 'No friends yet.' }))),
      el('div.mm2-bar', { html: '<span><b class="btn A">A</b> OPTIONS</span><span><b class="btn Menu">☰</b> ADD FRIEND</span><span><b class="btn Y">Y</b> REFRESH</span><span><b class="btn B">B</b> BACK</span>' }));
    S.nav.set(items.length ? items : [el('div')], { columns: 1, index: Math.min(focus, Math.max(0, items.length - 1)), onBack: out });
    S.extraButtons = async (f) => {
      if (f.pressed.Y) { S.extraButtons = null; this.friends(S.nav.index); }
      else if (f.pressed.Menu) {
        S.extraButtons = null;
        const name = await ask("Your friend's username", '', { max: 20 });
        if (name) {
          try { const o = await addFriend(name); await notice(`Friend request sent to ${o.username}. They see it next time they open Friends.`, { title: 'Request sent' }); }
          catch (e) { await notice(e.message, { title: "Couldn't add them" }); }
        }
        this.friends(S.nav.index);
      }
    };
  }

  friendActions(f, sentCh = null) {
    const S = this.screens;
    const back = () => this.friends(S.nav.index);
    const name = f.user.username;
    const list = [];
    if (f.status === 'pending' && f.incoming) {
      list.push(['Accept', async () => { try { await acceptFriend(f); } catch (e) { await notice(e.message); } back(); }, `${name} becomes your friend`]);
      list.push(['Decline', async () => { try { await removeFriend(f); } catch (e) { await notice(e.message); } back(); }]);
    } else if (f.status === 'accepted') {
      if (sentCh) list.push(['Cancel Challenge', async () => { try { await answerChallenge(sentCh, 'cancelled'); } catch (e) { await notice(e.message); } back(); }]);
      else list.push(['Challenge', () => this.ctx.onChallenge?.(f.user), 'Pick the teams and send an online game invite']);
      const rec = headToHead()[name];
      if (rec?.games?.length) list.push(['Recent Games', () => notice(rec.games.map((g) => `${g.mine > g.theirs ? 'W' : g.mine < g.theirs ? 'L' : 'T'} ${g.mine}-${g.theirs} · ${dateOf(g.at)}`).join('\n'),
        { title: `You vs ${name}: ${rec.w}-${rec.l}${rec.t ? `-${rec.t}` : ''}` }).then(back), `You ${rec.w}-${rec.l}${rec.t ? `-${rec.t}` : ''} vs ${name}: the last ${rec.games.length}`]);
      const game = social.playing.get(f.user.id);
      if (game?.room) list.unshift(['Watch Their Game', () => this.ctx.onWatch?.(game, name), game.vs ? `Live: ${game.vs}` : 'Follow their online game live']);
      list.push(['Remove Friend', async () => {
        if (!await confirmBox(`Remove ${name} from your friends?`, { yes: 'Remove', danger: true })) { back(); return; }
        try { await removeFriend(f); } catch (e) { await notice(e.message); }
        back();
      }]);
    } else list.push(['Cancel Request', async () => { try { await removeFriend(f); } catch (e) { await notice(e.message); } back(); }]);
    list.push(['Back', back]);
    actionsPanelLite(S, name, list, back);
  }

  challengeActions(c) {
    const S = this.screens;
    const back = () => this.friends(S.nav.index);
    actionsPanelLite(S, `${c.other} challenges you`, [
      ['Accept and Play', async () => { try { await answerChallenge(c, 'accepted'); } catch (e) { await notice(e.message); back(); return; } this.stopSocial?.(); this.stopSocial = null; this.ctx.onJoinGame?.(c); }, c.settings?.summary || 'An online game'],
      ['Decline', async () => { try { await answerChallenge(c, 'declined'); } catch (e) { await notice(e.message); } back(); }],
      ['Back', back],
    ], back);
  }

  /** Share a playbook pack (custom plays / routes / defenses / stars) or one team's look (colors, logo, uniforms, stadium). */
  async sharePack(kind) {
    const L = this.ctx.league;
    let data, label;
    if (kind === 'playbook') {
      data = playbookPack();
      if (!packCount(data)) { await notice('Your playbook has no custom plays, routes or defenses yet. Make some in Edit League → Playbook first.', { title: 'Nothing to share' }); this.community(0); return; }
      label = `${data.plays.length} plays, ${data.routes.length} routes, ${data.defs.length} defenses`;
    } else {
      const t = L.teams[L.prefs.home] || L.teams[0];
      data = teamLookPack(t);
      label = `the ${t.city} ${t.name}'s colors, logo, uniforms and stadium (your team: change it in Teams & League)`;
    }
    const title = await ask('File name (what players see in the list)', kind === 'playbook' ? `${currentUser().username}'s playbook` : `${data.look.city} ${data.look.name} look`, { max: 60 });
    if (title === null || !title.trim()) { this.community(0); return; }
    const desc = await ask('Description (optional)', kind === 'playbook' ? label[0].toUpperCase() + label.slice(1) : `Colors, logo, uniforms and stadium of the ${data.look.city} ${data.look.name}`, { max: 300 });
    if (desc === null) { this.community(0); return; }
    if (!await confirmBox(`Share ${label} as "${title.trim()}"?`, { yes: 'Share' })) { this.community(0); return; }
    busy(this.screens, 'Uploading…');
    try {
      await uploadCommunity({ title, description: desc, kind, data: JSON.stringify(data) });
      await notice('Shared! It\'s at the top of the list.', { title: 'Uploaded' });
      this.sort = 0;
    } catch (e) {
      const old = /check constraint|kind/i.test(e.message) && kind === 'look';
      await notice(old ? 'Team looks need a small database update first: run supabase/extras2.sql in the Supabase SQL editor (see supabase/README.md).' : e.message, { title: "Couldn't upload" });
    }
    this.community(0);
  }

  /**
   * Share a league.csv straight from disk (the owner's request): the file is applied to a copy of the current league (the same
   * way Edit League → Spreadsheets → Import does, so a file with only some sections fills the rest from this league) and the
   * result goes up as a league. Your own league and its info are left as they were.
   */
  async shareCsv() {
    const L = this.ctx.league;
    const f = await pickFile('.csv,text/csv');
    if (!f) { this.community(0); return; }
    if (!isLeagueBook(f.data)) {
      await notice('That file isn\'t a league.csv (it needs the [TEAMS], [ROSTER]… section rows: Edit League → Spreadsheets → Export league.csv shows the layout). A draft class CSV goes through A Draft Class (Y imports a CSV).', { title: 'Not a league file' });
      this.community(0); return;
    }
    const info = leagueInfoJSON(), img = LEAGUE.logo?._img, cimg = (LEAGUE.confLogos || []).map((c) => c?._img); // [LEAGUE] rows write the league info: put yours back after
    let data, r;
    try {
      const { teams } = deserializeLeague(serializeLeague(L.teams));
      r = importLeagueBook(teams, f.data, { league: LEAGUE });
      const book = { freeAgents: r.freeAgents ?? bookJSON()?.freeAgents ?? null, schedule: r.schedule ?? bookJSON()?.schedule ?? null };
      data = serializeLeague(teams, { name: f.name.replace(/\.csv$/i, ''), playAs: r.playAs ?? L.prefs.home, book: book.freeAgents || book.schedule ? book : undefined });
    } catch (e) {
      await notice(`Couldn't read it: ${e.message}`, { title: 'Not a league file' }); this.community(0); return;
    } finally {
      setLeagueInfo(info);
      if (img) LEAGUE.logo._img = img;
      cimg.forEach((m, i) => { if (m && LEAGUE.confLogos[i]) LEAGUE.confLogos[i]._img = m; });
    }
    const bad = notFull(data);
    if (bad) { await notice(`Only full leagues can be shared: ${bad}.`, { title: "Can't share this" }); this.community(0); return; }
    const title = await ask('File name (what players see in the list)', data.name, { max: 60 });
    if (title === null || !title.trim()) { this.community(0); return; }
    data.name = title.trim();
    const players = data.teams.reduce((n, t) => n + t.roster.length, 0);
    const desc = await ask('Description (optional): what makes it special?', `${data.teams.length} teams · ${players.toLocaleString('en-US')} players · from league.csv`, { max: 300 });
    if (desc === null) { this.community(0); return; }
    await packImages(this.screens, data);
    const text = JSON.stringify(data);
    const probs = r.problems.length ? ` The file had ${r.problems.length} problem${r.problems.length > 1 ? 's' : ''} (rows skipped).` : '';
    if (!await confirmBox(`Share "${data.name}" (${size(text.length)}, ${data.teams.length} teams) with everyone as ${currentUser().username}?${probs}`, { yes: 'Share' })) { this.community(0); return; }
    busy(this.screens, 'Uploading…');
    try {
      await uploadCommunity({ title, description: desc, kind: 'league', data: text });
      await notice('Shared! It\'s at the top of the list.', { title: 'Uploaded' });
      this.sort = 0;
    } catch (e) { await notice(`${e.message}${/limit|large|size/i.test(e.message) ? ` (max ${MAX_FILE_MB} MB)` : ''}`, { title: "Couldn't upload" }); }
    this.community(0);
  }

  /** Pick one of My Draft Classes and share it. */
  shareDraft() {
    draftClassesScreen(this.screens, {
      title: 'SHARE A DRAFT CLASS', note: 'Pick a class to share (A). Make one from a CSV here, or save one from a franchise (its Draft Class screen, Y).',
      onBack: () => this.community(0),
      onShare: async (c) => {
        const title = await ask('File name (what players see in the list)', c.pack.name, { max: 60 });
        if (title === null || !title.trim()) return;
        const desc = await ask('Description (optional)', packSummary(c.pack), { max: 300 });
        if (desc === null) return;
        busy(this.screens, 'Uploading…');
        try {
          const file = { title, description: desc, kind: 'draft', tag: 'draft', data: JSON.stringify({ ...c.pack, name: title.trim() }) };
          // A database without supabase/extras3.sql refuses kind 'draft': store it as kind 'league' with a draft- file name, which
          // the list reads back as a draft class (backend.js listFiles), so sharing works either way.
          try { await uploadCommunity(file); } catch (e) { if (/check constraint|kind/i.test(e.message)) await uploadCommunity({ ...file, kind: 'league' }); else throw e; }
          await notice('Shared! It\'s at the top of the list.', { title: 'Uploaded' });
          this.sort = 0;
        } catch (e) {
          await notice(e.message, { title: "Couldn't upload" });
        }
        this.community(0);
      },
    });
  }

  /** A file's text; the one just previewed isn't downloaded again. */
  async fetchFile(f) {
    if (this._got?.id !== f.id) this._got = { id: f.id, text: await downloadCommunity(f) };
    return this._got.text;
  }

  /** What's inside, before it touches anything of yours. */
  async preview(f, back) {
    const S = this.screens;
    busy(S, 'Opening a preview…');
    let rows;
    try { rows = previewRows(f.kind, clean(JSON.parse(await this.fetchFile(f)))); } catch (e) { await notice(`It can't be read (${e.message}).`, { title: 'Preview' }); back(); return; }
    const els = rows.map(([a, b]) => el('div.ol-row', {}, el('span', { text: a }), el('b', { text: b })));
    for (const r of els) r.activate = back;
    S.frame('mono-screen rx-screen ol-screen', el('h1', { text: `Preview · ${f.title}` }), el('div.ol-list', {}, els),
      el('div.mm2-bar', { html: '<span>▲▼ SCROLL</span><span><b class="btn B">B</b> BACK</span>' }));
    S.nav.set(els, { columns: 1, onBack: back });
  }

  /** Download a playbook / team look / draft class and use it. */
  async usePack(f) {
    if (f.kind === 'draft') {
      busy(this.screens, 'Downloading…');
      try {
        const raw = clean(JSON.parse(await this.fetchFile(f)));
        const why = badDraftPack(raw);
        if (why) throw new Error(`This isn't a usable draft class (${why}).`);
        raw.name = f.title;
        saveDraftClass(raw, f.username);
        await notice(`"${f.title}" is in My Draft Classes (${packSummary(raw)}). Use it in a franchise (Draft Class screen, Y) or pick it as the first draft class when you start a New Franchise.`, { title: 'Draft class saved' });
      } catch (e) { await notice(e.message, { title: "Couldn't use that file" }); }
      return;
    }
    const L = this.ctx.league;
    const t = L.teams[L.prefs.home] || L.teams[0];
    const ask1 = f.kind === 'playbook' ? `Add the plays in "${f.title}" by ${f.username} to your playbook? Plays you already have stay as they are.`
      : `Put "${f.title}" by ${f.username} on the ${t.city} ${t.name} (your team)? Their colors, logo, uniforms and stadium change; the name and roster stay.`;
    if (!await confirmBox(ask1, { yes: f.kind === 'playbook' ? 'Add Plays' : 'Apply Look' })) return;
    busy(this.screens, 'Downloading…');
    try {
      const raw = clean(JSON.parse(await this.fetchFile(f)));
      if (f.kind === 'playbook') {
        const n = applyPlaybookPack(raw);
        await notice(n ? `Added ${n} new plays / routes / defenses. Find them in the "My Plays" tab when you call a play.` : 'You already had everything in it.', { title: 'Playbook added' });
      } else {
        applyTeamLook(t, raw, { names: false }); // two teams with one abbreviation would confuse the spreadsheets
        await (await import('./league.js')).attachLogos([t]); // its uploaded logo pictures show right away
        L.changed?.();
        await notice(`The ${t.city} ${t.name} have their new look. Undo it from Teams & League (or load an older save).`, { title: 'Look applied' });
      }
    } catch (e) { await notice(e.message, { title: "Couldn't use that file" }); }
  }

  /** A on a file: download & play, like, report / delete. */
  fileActions(f, index) {
    const S = this.screens;
    const back = () => this.community(index);
    const u = currentUser();
    const pack = f.kind === 'playbook' || f.kind === 'look' || f.kind === 'draft';
    const items = [
      ['Preview', () => this.preview(f, back), 'See what is inside first'],
      pack && [f.kind === 'playbook' ? 'Add to My Playbook' : f.kind === 'draft' ? 'Save to My Draft Classes' : 'Use on My Team', async () => { await this.usePack(f); back(); }],
      !pack && ['Download & Play', async () => {
        if (!await confirmBox(`Download "${f.title}" by ${f.username} and load it? It becomes a new save; your current league stays in its own save.`, { yes: 'Download' })) return;
        busy(S, 'Downloading…');
        try {
          const text = await this.fetchFile(f);
          const raw = clean(JSON.parse(text));
          const bad = notFull(raw);
          if (bad) throw new Error(`This isn't a full league file (${bad}).`);
          const L = deserializeLeague(raw);
          L.franchise = null; // a shared league starts clean
          await this.ctx.league.adoptLeague(L, `${f.title}`);
          await notice(`"${f.title}" is your league now. Play Now, Franchise and the editors all use it; your old league is still under Saves.`, { title: 'Downloaded' });
        } catch (e) { await notice(e.message, { title: "Couldn't use that file" }); }
        back();
      }],
      u && ['Like', async () => {
        try { f.liked = await toggleLike(f); } catch (e) { await notice(e.message); }
        back();
      }, f.liked ? 'You like it: A to unlike' : 'Show the maker some love'],
      u && !f.mine && ['Report', async () => {
        if (!await confirmBox(`Report "${f.title}"? Use this for files that are broken, offensive or not a league. Five reports hide a file.`, { yes: 'Report', danger: true })) return;
        try { await reportFile(f); await notice('Thanks, it\'s reported.'); } catch (e) { await notice(e.message); }
        back();
      }],
      f.mine && ['Delete', async () => {
        if (!await confirmBox(`Delete "${f.title}" from the community? It can't be undone.`, { yes: 'Delete', danger: true })) return;
        try { await deleteCommunity(f); } catch (e) { await notice(e.message); }
        this.community(0);
      }],
      !u && ['Sign in to like or report', () => this.account(() => this.community(index))],
    ].filter(Boolean);
    S.root.querySelector('.rx-actions')?.remove();
    const els = items.map(([label, fn, note]) => { const it = el('div.rx-act', {}, el('span', { text: label }), note ? el('small', { text: note }) : null); it.activate = fn; return it; });
    S.root.append(el('div.rx-actions', {}, el('div.rx-acth', { text: f.title }), el('div.rx-actlist', {}, els)));
    S.extraButtons = null;
    S.nav.set(els, { columns: 1, onBack: back });
  }

  /** X on Community Files: share the current league (title + description). */
  async share() {
    if (!currentUser()) { await notice('Sign in to share files (it shows your username on them).', { title: 'Sign in first' }); this.account(() => this.community(0)); return; }
    const L = this.ctx.league;
    const what = await choose('What do you want to share?', [['This League', 'league'], ['A league.csv File', 'csv'], ['My Playbook', 'playbook'], ['A Team Look', 'look'], ['A Draft Class', 'draft']], { title: 'Share' });
    if (!what) { this.community(0); return; }
    if (what === 'draft') { this.shareDraft(); return; }
    if (what === 'csv') { await this.shareCsv(); return; }
    if (what !== 'league') { await this.sharePack(what); return; }
    const title = await ask('File name (what players see in the list)', L.name, { max: 60 });
    if (title === null || !title.trim()) { this.community(0); return; }
    // Prefilled with what's inside (the owner wanted to see a file's contents before downloading); editable.
    const players = L.teams.reduce((n, t) => n + t.roster.length, 0), hurt = L.teams.reduce((n, t) => n + t.roster.filter((p) => p.injury?.weeks > 0).length, 0);
    const book = bookJSON() || {};
    const inside = [`${L.teams.length} teams`, `${players.toLocaleString('en-US')} players`, 'rosters + depth charts', hurt ? `${hurt} injured` : null,
      book.freeAgents?.length ? `${book.freeAgents.length} free agents` : null, book.schedule?.length ? 'schedule' : null].filter(Boolean).join(' · ');
    const desc = await ask('Description (optional): what makes it special?', inside, { max: 300 });
    if (desc === null) { this.community(0); return; }
    const data = serializeLeague(L.teams, { name: title.trim(), playAs: L.prefs.home, book: bookJSON() }); // the league only: no franchise
    const bad = notFull(data);
    if (bad) { await notice(`Only full leagues can be shared: ${bad}. Fill out every team's roster and depth chart first.`, { title: "Can't share this" }); this.community(0); return; }
    await packImages(this.screens, data);
    const text = JSON.stringify(data);
    if (!await confirmBox(`Share "${title.trim()}" (${size(text.length)}, ${L.teams.length} teams) with everyone as ${currentUser().username}?`, { yes: 'Share' })) { this.community(0); return; }
    busy(this.screens, 'Uploading…');
    try {
      await uploadCommunity({ title, description: desc, kind: 'league', data: text });
      await notice('Shared! It\'s at the top of the list.', { title: 'Uploaded' });
      this.sort = 0;
    } catch (e) { await notice(`${e.message}${/limit|large|size/i.test(e.message) ? ` (max ${MAX_FILE_MB} MB)` : ''}`, { title: "Couldn't upload" }); }
    this.community(0);
  }
}

/** League autosaves back up to the cloud while signed in (at most once every 20 s per save). */
// The social hub (one Realtime channel per signed-in player): who is online now, and changes to friendships / challenges.
const social = { online: new Set(), playing: new Map(), fns: new Set(), stop: null };
const emitSocial = (kind, row) => { for (const fn of social.fns) { try { fn(kind, row); } catch { /* a screen gone */ } } };
export function onSocial(fn) { social.fns.add(fn); return () => social.fns.delete(fn); }
/** Start at boot: follows sign-in / sign-out; `onChallenge(row)` fires when a friend challenges you. Heartbeat = last_seen. */
export function startSocial(onChallenge) {
  onUserChange((u) => {
    social.stop?.(); social.stop = null; social.online = new Set();
    if (!u) return;
    touchSeen();
    social.stop = watchSocial({
      onOnline: (ids, playing) => {
        const key = (set, map) => [...set].sort().map((k) => `${k}:${map?.get(k)?.room || ''}`).join();
        const was = key(social.online, social.playing);
        social.online = ids; social.playing = playing || new Map();
        if (was !== key(ids, social.playing)) emitSocial('online');
      },
      onChange: (kind, row) => { emitSocial(kind, row); if (kind === 'challenges' && row?.to_user === u.id && row.status === 'pending') onChallenge?.(row); },
    });
  });
  setInterval(() => touchSeen(), 60000);
}

/**
 * Head-to-head against each friend (UPDATE 7.0): wins / losses / ties and the last 10 games, kept per browser (localStorage
 * g27.h2h) and, signed in, in the hidden cloud save "_h2h" so it follows the account to any computer. Merging keeps, per
 * friend, the record with more games played and the union of the recent games (by time).
 */
const H2H_KEY = 'g27.h2h';
export function headToHead() { try { return JSON.parse(localStorage.getItem(H2H_KEY) || '{}') || {}; } catch { return {}; } }
const saveH2H = (all) => { try { localStorage.setItem(H2H_KEY, JSON.stringify(all)); } catch { /* no storage */ } };
let h2hDue = null;
const pushH2H = () => { if (!currentUser()) return; clearTimeout(h2hDue); h2hDue = setTimeout(() => pushCloudSave('_h2h', 'Head to head', headToHead()).catch(() => {}), 3000); };
export function mergeHeadToHead(mine, theirs) {
  const out = { ...mine };
  for (const [name, r] of Object.entries(theirs || {})) {
    const m = out[name];
    const n = (x) => (x ? (x.w || 0) + (x.l || 0) + (x.t || 0) : -1);
    const base = n(r) > n(m) ? r : m;
    const games = [...(m?.games || []), ...(r.games || [])].filter((g, i, a) => a.findIndex((x) => x.at === g.at) === i)
      .sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 10);
    out[name] = { w: base.w || 0, l: base.l || 0, t: base.t || 0, games };
  }
  return out;
}
/** A finished online game against `other`: add it to the record (and the cloud copy). */
export function noteHeadToHead(other, score, me) {
  const all = headToHead();
  const r = all[other] ||= { w: 0, l: 0, t: 0, games: [] };
  const mine = score[me], theirs = score[1 - me];
  if (mine > theirs) r.w++; else if (mine < theirs) r.l++; else r.t++;
  r.games.unshift({ at: new Date().toISOString(), mine, theirs });
  r.games.length = Math.min(r.games.length, 10);
  saveH2H(all);
  pushH2H();
}
export function h2hSync() {
  onUserChange(async (u) => {
    if (!u) return;
    try { saveH2H(mergeHeadToHead(headToHead(), await pullCloudSave('_h2h'))); } catch { /* none yet */ }
    pushH2H();
  });
}

/** Starred plays follow the account: pulled and merged on sign-in, pushed (hidden save "_starred") a few seconds after a change. */
export function starSync() {
  let due = null;
  const push = () => { if (!currentUser()) return; clearTimeout(due); due = setTimeout(() => pushCloudSave('_starred', 'Starred plays', starredData()).catch(() => {}), 4000); };
  onStarred(push);
  onUserChange(async (u) => {
    if (!u) return;
    try { mergeStarred(await pullCloudSave('_starred')); } catch { /* none yet */ }
    push();
  });
}

export function cloudAutoBackup(league) {
  const due = new Map();
  league.onSaved = (slot, name, data) => {
    // Franchises and careers have their own sync below: slot names repeat between devices.
    if (!currentUser() || !slot || data.franchise) return;
    clearTimeout(due.get(slot));
    due.set(slot, setTimeout(() => { due.delete(slot); pushCloudSave(slot, name, data).catch((e) => console.warn('cloud backup:', e.message)); }, 20000));
  };
}

/**
 * Your roster follows your account (the owner, Dec 27): the current league (not a franchise) is kept in the hidden cloud
 * save "_roster", private like every cloud save, and another device signed in to the account picks it up. `stamp` is what
 * the two sides looked like at the last sync ({ l: this device, r: the account }), so only the side that changed is copied.
 */
export function rosterMove(local, remote, stamp) {
  if (!remote) return local ? 'push' : 'none';
  if (!local) return 'pull';
  if (local === remote) return 'same';
  const mine = !stamp || local !== stamp.l, theirs = !stamp || remote !== stamp.r;
  return mine && theirs ? 'ask' : theirs ? 'pull' : mine ? 'push' : 'same';
}
// What makes two rosters the same one: the teams, names, logos and the league file extras (not when it was saved).
const rosterHash = (d) => {
  if (!d) return null;
  const s = JSON.stringify([d.name, d.teams, d.info, d.book]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length}.${h}`;
};
const ROSTER_MAX = 15 * 1024 * 1024; // the private bucket takes 20 MB
/** `canAsk()`: true while the home menus are up (a roster never changes under a game). `onTaken()`: redraw after one arrives. */
export function rosterSync(league, { canAsk, onTaken }) {
  let due = null, busy = false, warned = false;
  const later = (ms = 5000) => { if (!currentUser()) return; clearTimeout(due); due = setTimeout(run, ms); };
  async function run() {
    const u = currentUser();
    if (!u || league.franchise) return;
    if (busy || !canAsk()) return later(20000);
    busy = true;
    try {
      const key = `g27.rosterSync.${u.id}`;
      let stamp = null;
      try { stamp = JSON.parse(localStorage.getItem(key)); } catch { /* first time */ }
      // A list first: "no roster yet" and "couldn't reach the account" must not look the same.
      const has = (await listCloudSaves()).some((c) => c.slot === '_roster');
      const remote = has ? await pullCloudSave('_roster') : null;
      let local = league.slot ? league.snapshot() : null; // an untouched default league is nobody's roster
      let move = rosterMove(rosterHash(local), rosterHash(remote), stamp);
      if (move === 'ask') {
        const pick = await choose('Your account has a different roster from this device. Which one do you want to use?',
          [['Account roster', 'pull'], ['This device', 'push']], { title: 'Two rosters', column: true });
        if (!pick) return; // ask again next time
        move = pick;
      }
      if (move === 'pull') {
        const L = deserializeLeague(remote);
        // Unchanged here: update the same save. Otherwise a new one, so the roster on this device is kept.
        if (stamp && local && rosterHash(local) === stamp.l) await league.takeLeague(L); else await league.adoptLeague(L, L.name);
        local = league.snapshot();
        onTaken();
      }
      if (move === 'push') {
        if (JSON.stringify(local).length > ROSTER_MAX) {
          if (!warned) { warned = true; await notice('This roster is too big to keep in your account, mostly because of its photos. It stays on this device.', { title: 'Roster not synced' }); }
          return;
        }
        await pushCloudSave('_roster', 'My roster', local);
      }
      if (move !== 'none') localStorage.setItem(key, JSON.stringify({ l: rosterHash(local), r: rosterHash(move === 'push' ? local : remote) }));
    } catch (e) { console.warn('roster sync:', e.message); } finally { busy = false; }
  }
  const saved = league.onSaved;
  league.onSaved = (...a) => { saved?.(...a); later(); };
  onUserChange(() => later(500));
}

/** Franchises and careers follow your account (ui/franchiseSync.js). Runs after saves, on sign-in and on coming back to the tab. */
export function franchiseSync(league, { canAsk }) {
  let due = null, busy = false, again = false, warned = false;
  const later = (ms) => { if (!currentUser()) return; clearTimeout(due); due = setTimeout(run, ms); };
  async function run() {
    clearTimeout(due);
    const u = currentUser();
    if (!u) return;
    if (busy) { again = true; return; }
    busy = true;
    const key = `g27.frSync.${u.id}`;
    let stamps = {};
    try { stamps = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* first time */ }
    let waiting = false;
    try {
      const failed = await syncFranchises({
        stamps,
        listLocal: async () => (await listSaves()).filter((s) => s.franchise),
        read: readSave, write: writeSave,
        freeSlot: () => league.newSlotName(),
        listCloud: listCloudSaves, pull: pullCloudSave, push: pushCloudSave,
        active: () => (league.franchise ? { slot: league.slot, franchise: league.franchise } : null),
        canAsk: () => { const ok = canAsk(); waiting ||= !ok; return ok; },
        ask: (mine, theirs) => {
          const options = [[`This device: ${describe(mine)}`, 'push'], [`Your account: ${describe(theirs)}`, 'pull']];
          if ((theirs.savedAt || '') > (mine.savedAt || '')) options.reverse(); // the newer one first
          return choose(`"${mine.name}" was played here and on another device. Which one do you want to keep playing? The other one stays on this device as a spare copy.`,
            options, { title: 'Two versions', column: true });
        },
      });
      if (failed.length) {
        console.warn('franchise sync:', failed.map((f) => `${f.name}: ${f.why}`).join('; '));
        // Once a visit, and only from a menu.
        if (!warned && canAsk()) {
          warned = true;
          const why = failed.some((f) => f.why === 'too big') ? 'It is too big for your account, mostly because of its photos.'
            : failed.some((f) => /quota|storage/i.test(f.why)) ? 'The storage on this device may be full.' : 'The game will try again later.';
          await notice(`"${failed[0].name}" could not be synced with your account. ${why}`, { title: 'Not synced' });
        }
      }
    } catch (e) { console.warn('franchise sync:', e.message); } // offline or the account is unreachable: next time
    try { localStorage.setItem(key, JSON.stringify(stamps)); } catch { /* no storage */ }
    busy = false;
    if (again || waiting) { again = false; later(waiting ? 10000 : 1000); }
  }
  const saved = league.onSaved;
  league.onSaved = (...a) => { saved?.(...a); if (a[2]?.franchise) later(15000); else if (due) later(5000); };
  onUserChange(() => later(1000));
  // Deleted here, so deleted in the account too, or it comes back on the next new device.
  league.onDeleted = (d) => { const id = d?.franchise?.id; if (id && !d.franchise.spare && currentUser()) deleteCloudSave(`_fr-${id}`).catch((e) => console.warn('franchise delete:', e.message)); };
  // Coming back to an open tab picks up the other device; leaving it sends this one's progress at once.
  globalThis.document?.addEventListener('visibilitychange', () => { later(document.hidden ? 0 : 1000); });
}

/**
 * Send feedback (pause menu, home → Settings): kind, then the message with the on-screen keyboard. Goes to the Supabase
 * `feedback` table (read in the dashboard). `context` = a small snapshot (screen, game situation). Resolves when done.
 */
export async function feedbackFlow(context = {}) {
  if (!onlineReady()) { await notice("Feedback needs the online features, which aren't on in this copy of the game."); return; }
  const kind = await choose('What kind of feedback?', [['Bug', 'bug'], ['Idea', 'idea'], ['Other', 'other']], { title: 'Send Feedback' });
  if (!kind) return;
  const msg = await ask(kind === 'bug' ? 'What went wrong? (what you did, what happened)' : kind === 'idea' ? 'Your idea' : 'Your message', '', { max: 2000 });
  if (msg === null || !msg.trim()) return;
  try {
    await sendFeedback({ kind, message: msg, version: GAME_VERSION, build: import.meta.env?.MODE || 'web', context });
    await notice('Thanks! It went straight to the developer.', { title: 'Feedback sent' });
  } catch (e) { await notice(e.message, { title: "Couldn't send it" }); }
}
