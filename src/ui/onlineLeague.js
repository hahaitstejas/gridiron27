// Online franchise with friends (UPDATE 7.0): Online → Leagues. One shared league in the cloud (supabase/leagues.sql),
// each friend runs a team. The owner creates it from their current league, invites friends and advances the week; games
// between two friends are played online (the usual lockstep game, ui/onlineGame.js, with the league's teams, injuries and
// weather), every other game is simmed when the owner advances. The league logic itself is franchise/onlineLeague.js.
import { boardValue } from '../data/positions.js';
import { el } from './nav.js';
import { ICONS } from './screens.js';
import { notice, confirmBox, ask, choose } from './dialog.js';
import { logoCanvas } from '../render/logo.js';
import { serializeLeague, deserializeLeague } from '../data/league.js';
import { leagueInfoJSON, setLeagueInfo } from '../data/leagueInfo.js';
import { CONFERENCES, DIVISIONS } from '../data/teams.js';
import { standings, rank } from '../franchise/season.js';
import { currentGames, unavailableFor, gameConditions } from '../franchise/franchise.js';
import { inSeasonAsk } from '../franchise/freeAgents.js';
import { payroll } from '../franchise/contracts.js';
import { needs } from '../franchise/offseason.js';
import { scoutView } from '../franchise/extras.js';
import { canExtend } from '../franchise/negotiation.js';
import { officeMove, inDraft, runDraft, extendTerms, weekStamp, MAX_OFFICE, createOnlineLeague, weekStatus, weekLabel, gameKey, advanceOnline, applyMoves, depthMove, isHuman } from '../franchise/onlineLeague.js';
import { depthChartScreen } from './depthEditor.js';
import { teamsToWire } from './onlineGame.js';
import { attachLogos } from './league.js';
import {
  currentUser, listLeagues, createLeague, leagueMembers, inviteToLeague, joinLeague, leaveLeague, removeFromLeague, deleteLeague,
  downloadLeague, uploadLeague, leagueResults, clearLeagueResults, saveLeagueMove, leagueMoves, listFriends, listChallenges, watchLeague,
} from '../online/backend.js';

// The league file carries its own league name / conference names: read and write it without touching the player's own.
function withInfo(info, fn) {
  const prev = leagueInfoJSON();
  try { if (info) setLeagueInfo(info); return fn(); } finally { setLeagueInfo(prev); }
}
const unpack = (data) => withInfo(null, () => deserializeLeague(data));
const pack = (teams, f, info, name) => withInfo(info, () => serializeLeague(teams, { name, franchise: f }));
const seedOf = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h % 1e9; };
const teamName = (t) => (t ? `${t.city} ${t.name}` : '?');

export class OnlineLeagueUI {
  /** ctx: { screens, teams (your own league), onExit, challengeWith(user, setup, back) } */
  constructor(ctx) { this.ctx = ctx; this.cur = null; }
  get S() { return this.ctx.screens; }

  tile(label, sub, icon, fn, cls = '') {
    const t = el(`div.rx-tile${cls}`, {}, el('div.rx-title', { text: label }), el('div.rx-sub', { text: sub }), el('div.rx-ico', { html: ICONS[icon] || '' }));
    t.activate = fn;
    return t;
  }
  busy(text) { this.S.frame('mono-screen rx-screen', el('h1', { text: 'Online Leagues' }), el('div.rx-status', { text })); this.S.nav.set([], {}); }
  async fail(e, back) { await notice(e?.message || String(e), { title: 'Online league' }); back(); }

  /** Online → Leagues: yours (owned, joined, invites) and Create a League. */
  async list(focus = 0) {
    const S = this.S;
    S.extraButtons = null;
    if (!currentUser()) { await notice('Sign in first (Online → Account): leagues belong to accounts.'); this.ctx.onExit(); return; }
    this.busy('Loading your leagues…');
    let rows = [];
    try { rows = await listLeagues(); } catch (e) { await this.fail(e, this.ctx.onExit); return; }
    const tiles = [
      this.tile('Create a League', 'From your current league: you pick your team, then invite friends', 'people', () => this.create()),
      ...rows.map((L) => this.tile(L.name, `${L.role === 'owner' ? 'Your league' : `${L.ownerName}'s league`} · ${L.role === 'invited' ? 'YOU ARE INVITED' : L.status || ''}`,
        L.role === 'invited' ? 'shield' : 'trophy', () => (L.role === 'invited' ? this.join(L) : this.open(L)))),
    ];
    S.frame('mono-screen rx-screen', el('h1', { text: 'Online Leagues' }),
      el('div.rx-status', { text: 'One league, each friend runs a team. Friend vs friend games are played online; the rest are simmed when the owner advances the week.' }),
      el('div.rx-grid', {}, tiles),
      el('div.mm2-bar', { html: '<span><b class="btn A">A</b> SELECT</span><span><b class="btn B">B</b> BACK</span>' }));
    S.nav.set(tiles, { spatial: true, index: Math.min(focus, tiles.length - 1), onBack: this.ctx.onExit });
  }

  /** Create: a name, your team, then the league file goes up (a copy of your current league; yours is untouched). */
  async create() {
    const name = await ask('League name:', `${currentUser().username}'s League`, { max: 40 });
    if (!name?.trim()) { this.list(); return; }
    const own = this.ctx.teams;
    this.S.teamPicker(own, 0, {
      title: `${name.trim()}: pick your team`,
      onBack: () => this.list(),
      onPick: async (ti) => {
        if (!await confirmBox(`Create "${name.trim()}" with you as the ${teamName(own[ti])}? It starts from a copy of your current league (rosters, logos, uniforms).`, { yes: 'Create League' })) { this.list(); return; }
        this.busy('Creating the league…');
        try {
          const info = leagueInfoJSON();
          const copy = unpack(JSON.parse(JSON.stringify(serializeLeague(own, { name: name.trim() }))));
          const f = createOnlineLeague(copy.teams, { name: name.trim(), humans: [ti], seed: Date.now() % 100000, quarterMinutes: 5 });
          const L = await createLeague({ name: name.trim(), data: pack(copy.teams, f, info, name.trim()), team: ti, status: weekLabel(f) });
          await notice(`"${L.name}" is ready. Invite friends from its page (they need to be your friends in Online → Friends first).`, { title: 'League created' });
          this.open(L);
        } catch (e) { await this.fail(e, () => this.list()); }
      },
    });
  }

  /** An invite: pick a team nobody runs yet, then you're in. */
  async join(L) {
    this.busy(`Opening ${L.name}…`);
    let d, members;
    try { d = await this.load(L); members = await leagueMembers(L); } catch (e) { await this.fail(e, () => this.list()); return; }
    const taken = new Set(members.filter((m) => m.team != null).map((m) => m.team));
    const choice = await choose(`${L.ownerName} invited you to "${L.name}" (${d.f ? weekLabel(d.f) : ''}). Join and pick a team nobody runs yet?`, [['Pick My Team', 'join'], ['Not Now', 'later'], ['Decline', 'no']], { title: 'League invite' });
    if (choice === 'no') { try { await leaveLeague(L); } catch { /* gone */ } this.list(); return; }
    if (choice !== 'join') { this.list(); return; }
    this.S.teamPicker(d.teams, 0, {
      title: `${L.name}: pick your team (${taken.size} taken)`,
      onBack: () => this.list(),
      onPick: async (ti) => {
        if (taken.has(ti)) { await notice(`Someone already runs the ${teamName(d.teams[ti])}. Pick another.`); return; }
        try { await joinLeague(L, ti); } catch (e) { await this.fail(e, () => this.list()); return; }
        await notice(`You run the ${teamName(d.teams[ti])} now. Games against other friends are played online (Play on the league page); the rest are simmed when ${L.ownerName} advances the week.`, { title: 'Joined' });
        this.open({ ...L, role: 'member', myTeam: ti });
      },
    });
  }

  /** The league file (teams + franchise) as live objects, with its own logos loaded. */
  async load(L) {
    const { data, version, status } = await downloadLeague(L);
    const u = unpack(data);
    await attachLogos(u.teams);
    return { teams: u.teams, f: u.franchise, info: data.info, name: u.name, version, status };
  }

  /** A league's page: this week, members, and what you can do. */
  async open(L, focus = 0) {
    const S = this.S;
    S.extraButtons = null;
    this.busy(`Opening ${L.name}…`);
    let d, members, results, moves, challenges = [];
    try {
      [d, members, results, moves] = await Promise.all([this.load(L), leagueMembers(L), leagueResults(L), leagueMoves(L)]);
      challenges = await listChallenges().catch(() => []);
    } catch (e) { await this.fail(e, () => this.list()); return; }
    const me = currentUser();
    const mine = members.find((m) => m.user_id === me.id);
    const myTeam = mine?.team ?? null;
    const owner = L.role === 'owner' || L.owner === me.id;
    // Who runs which team: the league file's list follows the joined members (the owner fixes it when advancing).
    const joined = members.filter((m) => m.status === 'joined' && m.team != null);
    const byTeam = new Map(joined.map((m) => [m.team, m]));
    this.cur = { L, d, members, results, moves, myTeam, owner, byTeam };
    const f = d.f;
    const onClock = inDraft(f) ? this.drafted() : null;
    const st = weekStatus(f, results);
    const myGame = myTeam == null ? null : currentGames(f).find((g) => g.home === myTeam || g.away === myTeam) || null;
    const myFriend = myGame && byTeam.has(myGame.home) && byTeam.has(myGame.away) ? myGame : null;
    const myKey = myGame ? gameKey(f, myGame) : null;
    const done = myKey && (myGame.score || results[myKey]);
    const opp = myFriend ? byTeam.get(myFriend.home === myTeam ? myFriend.away : myFriend.home) : null;
    const incoming = challenges.find((c) => c.incoming && c.status === 'pending' && c.settings?.league?.id === L.id && c.settings?.league?.key === myKey);

    const tiles = [];
    if (myFriend && !done) {
      tiles.push(incoming
        ? this.tile(`Play ${opp.username} Now`, `${opp.username} is waiting in the game room: ${teamName(d.teams[myFriend.away])} at ${teamName(d.teams[myFriend.home])}`, 'play', () => this.ctx.joinGame(incoming))
        : this.tile(`Play ${opp.username}`, `Your game this week: ${teamName(d.teams[myFriend.away])} at ${teamName(d.teams[myFriend.home])}. They get a challenge.`, 'play', () => this.play(myFriend, opp)));
    }
    if (inDraft(f)) {
      tiles.push(this.tile('The Draft', !onClock ? `Every pick is in: ${owner ? 'finish the draft' : 'waiting for the owner'}`
        : onClock.team === myTeam ? 'YOU ARE ON THE CLOCK' : `${byTeam.get(onClock.team)?.username || d.teams[onClock.team].abbr} is on the clock`, 'clipboard', () => this.draft()));
    }
    tiles.push(this.tile('This Week', `${st.label}: every game${st.friend.length ? `, ${st.friend.length - st.waiting.length}/${st.friend.length} friend games played` : ''}`, 'list', () => this.week(), ''));
    tiles.push(this.tile('Standings', 'Division by division', 'chart', () => this.standingsScreen()));
    if (myTeam != null) tiles.push(this.tile('My Depth Chart', `${teamName(d.teams[myTeam])}: your starters (used in every game)`, 'people', () => this.depth()));
    if (myTeam != null && f.phase !== 'offseason') tiles.push(this.tile('Front Office', 'Sign, release and extend players; who to keep after the season', 'chart', () => this.office()));
    tiles.push(this.tile('Members', `${joined.length} running a team${members.length > joined.length ? `, ${members.length - joined.length} invited` : ''}`, 'people', () => this.membersScreen()));
    if (owner) {
      tiles.push(this.tile('Invite a Friend', 'They pick a team nobody runs', 'user', () => this.invite()));
      tiles.push(inDraft(f) ? this.tile('Finish the Draft', onClock ? 'The CPU picks for anyone still to choose' : 'On to next season', 'clock', () => this.advance())
        : this.tile('Advance the Week', st.waiting.length ? `${st.waiting.length} friend game${st.waiting.length > 1 ? 's' : ''} still to play` : 'Sim the rest and move on', 'clock', () => this.advance()));
      tiles.push(this.tile('Delete League', 'For everyone: it can\'t be undone', 'shield', () => this.remove()));
    } else tiles.push(this.tile('Leave League', 'Your team goes back to the CPU', 'shield', () => this.leave()));
    const banner = myTeam == null ? 'You are not running a team here.'
      : inDraft(f) ? (onClock?.team === myTeam ? 'You are on the clock: open The Draft and make your pick.' : 'The draft is on. Make your picks in The Draft when your turn comes.')
      : !myGame ? `Your ${teamName(d.teams[myTeam])} have no game this ${f.phase === 'playoffs' ? 'round' : 'week'}.`
        : done ? `Your game is done: ${(myGame.score || results[myKey].score).join(' - ')}. ${owner ? (st.waiting.length ? `${st.waiting.length} friend game${st.waiting.length > 1 ? 's' : ''} still to play, then advance the week.` : 'Advance the week when you are ready.') : `Waiting for ${L.ownerName || 'the owner'} to advance the week.`}`
          : myFriend ? `This week you play ${opp.username} (${teamName(d.teams[opp.team])}).` : 'Your game this week is against a CPU team: it is simmed when the week advances.';
    S.frame('mono-screen rx-screen ol-screen', el('h1', { text: L.name }),
      el('div.ol-head', {}, myTeam != null ? el('div.ol-logo', {}, logoCanvas(d.teams[myTeam].logo, 64)) : null,
        el('div', {}, el('b', { text: st.label }), el('div', { text: banner }))),
      el('div.rx-grid', {}, tiles),
      el('div.mm2-bar', { html: '<span><b class="btn A">A</b> SELECT</span><span><b class="btn B">B</b> BACK</span>' }));
    S.nav.set(tiles, { spatial: true, index: Math.min(focus, tiles.length - 1), onBack: () => { this.unwatch(); this.list(); } });
    // Live: a new week or a posted result redraws this page (only while it's the screen up, never mid-dialog).
    this.unwatch();
    const page = S.root.firstChild; // gone once another screen is drawn
    this.stopWatch = watchLeague(L, () => {
      clearTimeout(this.redraw);
      this.redraw = setTimeout(() => { if (page.isConnected && !document.querySelector('.dlg')) this.open(this.cur?.L || L, S.nav.index); }, 800);
    });
  }

  unwatch() { this.stopWatch?.(); this.stopWatch = null; clearTimeout(this.redraw); clearInterval(this.poll); }

  back(focus = 0) { if (this.cur) this.open(this.cur.L, focus); else this.list(); }

  /** Play your friend game: the league's two teams (with both players' depth charts), injuries and weather. */
  async play(g, opp) {
    this.unwatch();
    const { L, d, moves, members } = this.cur;
    const f = d.f;
    applyMoves(f, d.teams, movesByTeam(moves, members));
    const key = gameKey(f, g);
    const me = g.home === this.cur.myTeam ? 0 : 1;
    const home = d.teams[g.home], away = d.teams[g.away];
    const setup = {
      // Every setting that shapes the game, spelled out (each computer fills the rest from its own preferences).
      p: { home: g.home, away: g.away, quarterMinutes: f.settings.quarterMinutes || 5, accelClock: true, difficulty: f.settings.difficulty || 'pro', penalties: true,
        weather: 'random', time: 'random', gameDay: 'auto', stadium: 'home', styles: null, coin: null, uniforms: ['home', 'away'], sliders: null },
      opts: { unavailable: unavailableFor(d.teams, g), conditions: gameConditions(f, g), noTies: f.phase === 'playoffs', neutral: !!g.neutral || !!g.venue, gameDay: { short: g.short || [], prime: false, slot: null } },
      teams: teamsToWire(home, away), seed: seedOf(`${L.id}|${key}`), hostTeam: me, host: currentUser()?.username,
      summary: `${L.name}: ${teamName(away)} at ${teamName(home)} · ${weekLabel(f)}`,
      league: { id: L.id, key, name: L.name },
    };
    this.ctx.challengeWith({ id: opp.user_id, username: opp.username }, setup, () => this.back());
  }

  /** The owner's "pick for them" list (only the owner's counts). */
  skips() {
    const { L, moves, d } = this.cur;
    const data = moves.find((m) => m.user_id === L.owner && m.kind === 'draft')?.data;
    return data?.year === d.f.year ? data.skip || [] : [];
  }

  /** Run the draft up to the friend who is on the clock (null: every pick is in). */
  drafted() {
    const { d, moves, members } = this.cur;
    d.f.online.humans = members.filter((m) => m.status === 'joined' && m.team != null).map((m) => m.team);
    return runDraft(d.f, d.teams, movesByTeam(moves, members), this.skips());
  }

  /** The draft: who is on the clock, the best prospects left, and the last picks. Others' picks are polled in. */
  draft(focus = 0) {
    this.unwatch();
    const { L, d, members, moves, myTeam, owner, byTeam } = this.cur;
    const f = d.f, onClock = this.drafted(), dr = f.offseason.draft, me = currentUser();
    const mine = onClock?.team === myTeam && myTeam != null;
    const who = (ti) => (byTeam.has(ti) ? `${d.teams[ti].abbr} (${byTeam.get(ti).username})` : d.teams[ti].abbr);
    const line = (left, right, fn) => { const r = el('div.ol-row', {}, el('span', { text: left }), el('b', { text: right })); if (fn) r.activate = fn; return r; };
    // My row of moves for this year; the owner's also carries the picks handed to the CPU.
    const save = async (change) => {
      const was = moves.find((m) => m.user_id === me.id && m.kind === 'draft')?.data;
      const data = was?.year === f.year ? structuredClone(was) : { year: f.year, picks: {}, skip: [] };
      change(data);
      try {
        await saveLeagueMove(L, 'draft', data);
        this.cur.moves = await leagueMoves(L);
      } catch (e) { await notice(`Couldn't save the pick: ${e.message}`); }
      this.draft();
    };
    const rows = [];
    if (onClock) rows.push(line(`Round ${onClock.round}, pick ${onClock.pick}: ${mine ? 'you are on the clock' : `${who(onClock.team)} is on the clock`}`, ''));
    else rows.push(line('Every pick is in.', owner ? 'Finish the Draft on the league page' : 'The owner finishes the draft'));
    if (owner && onClock && !mine) rows.push(line('Away? Let the CPU make this pick', 'PICK FOR THEM', async () => {
      if (await confirmBox(`Let the CPU pick for ${who(onClock.team)}?`, { yes: 'Pick for Them' })) save((m) => m.skip.push(dr.at)); else this.draft();
    }));
    const last = dr.picks.slice(Math.max(0, dr.at - 5), dr.at).reverse();
    rows.push(...last.map((p) => line(`R${p.round} #${p.pick} ${who(p.team)}`, `${p.player.pos} ${p.player.name}`)));
    if (myTeam != null) {
      const short = Object.entries(needs(d.teams[myTeam])).filter(([, n]) => n > 0).map(([pos]) => pos);
      const yours = dr.picks.filter((p) => p.team === myTeam && p.player).map((p) => `${p.player.pos} ${p.player.name}`);
      rows.push(line(`Your picks: ${yours.join(', ') || 'none yet'}`, short.length ? `NEEDS ${short.join(' ')}` : ''));
      // shortcut: scouting ranges only, no scouting points online; add a shared scout list if friends ask.
      const board = dr.cls.map((p) => ({ p, v: scoutView(p) })).sort((a, b) => b.v.rank - a.v.rank).slice(0, 60);
      rows.push(...board.map(({ p, v }) => line(`${p.pos}  ${p.first} ${p.last}  ·  age ${p.age}`, `OVR ${v.ovr}`, mine ? async () => {
        if (await confirmBox(`Draft ${p.pos} ${p.first} ${p.last}?`, { yes: 'Draft Him' })) save((m) => { m.picks[dr.at] = p.id; }); else this.draft();
      } : null)));
    }
    this.page('The Draft', rows, mine ? '<b class="btn A">A</b> DRAFT' : 'New picks show up by themselves');
    this.S.nav.set(rows.filter((r) => r.activate), { columns: 1, index: focus, onBack: () => { this.unwatch(); this.back(); } });
    if (!onClock) return;
    // The database only pushes new league files and results, so picks are asked for.
    const page = this.S.root.firstChild;
    this.poll = setInterval(async () => {
      if (!page.isConnected) { clearInterval(this.poll); return; }
      try {
        const [fresh, v] = await Promise.all([leagueMoves(L), listLeagues()]);
        if (!page.isConnected || document.querySelector('.dlg')) return;
        if (v.find((x) => x.id === L.id)?.version !== d.version) { this.unwatch(); this.back(); return; }
        if (JSON.stringify(fresh) !== JSON.stringify(this.cur.moves)) { this.cur.moves = fresh; this.draft(this.S.nav.index); }
      } catch { /* offline for a moment: ask again */ }
    }, 6000);
  }

  /** Every game this week / round with scores, friend games marked. */
  week() {
    const { d, results, byTeam } = this.cur;
    const f = d.f;
    const rows = currentGames(f).map((g) => {
      const r = g.score || results[gameKey(f, g)]?.score;
      const friend = byTeam.has(g.home) && byTeam.has(g.away);
      const who = (ti) => `${d.teams[ti].abbr}${byTeam.has(ti) ? ` (${byTeam.get(ti).username})` : ''}`;
      return el(`div.ol-row${friend ? '.friend' : ''}`, {}, el('span', { text: `${who(g.away)} at ${who(g.home)}` }),
        el('b', { text: r ? `${r[1]} - ${r[0]}` : friend ? 'TO PLAY ONLINE' : 'SIM' }));
    });
    this.page(`${weekLabel(f)}`, rows.length ? rows : [el('div.ol-row', { text: 'No games right now.' })]);
  }

  standingsScreen() {
    const { d, byTeam } = this.cur;
    const rows = standings(d.teams, d.f.schedule);
    const confs = withInfo(d.info, () => [...CONFERENCES]); // the league file's own conference names
    const cols = [];
    for (let c = 0; c < 2; c++) for (let v = 0; v < 4; v++) {
      const div = rank(rows.filter((r) => r.conf === c && r.div === v));
      cols.push(el('div.ol-div', {}, el('div.ol-divh', { text: `${confs[c] || ''} ${DIVISIONS[v] || ''}` }),
        div.map((r) => el(`div.ol-row${byTeam.has(r.team) ? '.friend' : ''}`, {}, el('span', { text: `${d.teams[r.team].abbr}${byTeam.has(r.team) ? ` · ${byTeam.get(r.team).username}` : ''}` }),
          el('b', { text: `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}` })))));
    }
    this.page('Standings', [el('div.ol-divs', {}, cols)]);
  }

  membersScreen() {
    const { members, d, owner, L } = this.cur;
    const me = currentUser();
    const rows = members.map((m) => {
      const r = el('div.ol-row', {}, el('span', { text: `${m.username}${m.user_id === L.owner ? ' (owner)' : ''}` }),
        el('b', { text: m.status === 'joined' && m.team != null ? teamName(d.teams[m.team]) : 'INVITED' }));
      if (owner && m.user_id !== me.id) r.activate = async () => {
        if (!await confirmBox(`Remove ${m.username} from "${L.name}"? Their team goes back to the CPU.`, { yes: 'Remove', danger: true })) return;
        try { await removeFromLeague(L, m.user_id); } catch (e) { await notice(e.message); }
        this.back();
      };
      return r;
    });
    this.page('Members', rows, owner ? 'A on a member removes them' : '');
  }

  /** A simple list page (B goes back to the league). */
  page(title, rows, hint = '', back = () => this.back()) {
    const S = this.S;
    const items = rows.filter((r) => r.activate);
    S.frame('mono-screen rx-screen ol-screen', el('h1', { text: `${this.cur.L.name} · ${title}` }), el('div.ol-list', {}, rows),
      el('div.mm2-bar', { html: `${hint ? `<span>${hint}</span>` : ''}<span><b class="btn B">B</b> BACK</span>` }));
    S.nav.set(items, { columns: 1, onBack: back });
  }

  /** Your team's depth chart: edited on a copy, saved as your move (the owner's advance and every game use it). */
  depth() {
    const { d, myTeam, L, moves, members } = this.cur;
    applyMoves(d.f, d.teams, movesByTeam(moves, members));
    const team = d.teams[myTeam];
    let t = null;
    const send = () => { clearTimeout(t); t = setTimeout(() => saveLeagueMove(L, 'depth', depthMove(team)).catch((e) => notice(`Couldn't save your depth chart: ${e.message}`)), 600); };
    depthChartScreen(this.S, team, { onChange: send, onDone: () => { clearTimeout(t); saveLeagueMove(L, 'depth', depthMove(team)).catch(() => {}).finally(() => this.back()); } });
  }

  /**
   * Your front office: a list of moves for this week, tried on a copy right away and made for real when the owner advances (the worst record goes
   * first, so a free agent two of you want goes there). The keep list is used when the season ends.
   */
  async office() {
    const { L } = this.cur;
    this.busy('Opening your front office…');
    let d, moves;
    try { [d, moves] = await Promise.all([this.load(L), leagueMoves(L)]); } catch (e) { await this.fail(e, () => this.back()); return; }
    const { myTeam, members } = this.cur, f = d.f, team = d.teams[myTeam], all = movesByTeam(moves, members), was = all[myTeam]?.office;
    const names = new Map([...d.teams.flatMap((t) => t.roster), ...(f.freeAgents || [])].map((p) => [p.id, `${p.pos} ${p.first} ${p.last}`]));
    const mine = { stamp: weekStamp(f), year: f.year, list: was?.stamp === weekStamp(f) ? was.list : [], keep: was?.year === f.year ? was.keep || [] : [] };
    applyMoves(f, d.teams, { [myTeam]: { depth: all[myTeam]?.depth, office: mine } });
    const send = async () => { try { await saveLeagueMove(L, 'office', mine); } catch (e) { await notice(`Couldn't save your moves: ${e.message}`); } this.office(); };
    const make = async (a) => {
      if (mine.list.length >= MAX_OFFICE) { await notice(`${MAX_OFFICE} moves a week is the most.`); this.office(); return; }
      const r = officeMove(f, d.teams, myTeam, a);
      if (!r.ok) { await notice(r.reason); this.office(); return; }
      mine.list.push(a); await send();
    };
    const line = (p, right, fn) => { const r = el('div.ol-row', {}, el('span', { text: `${p.pos}  ${p.first} ${p.last}  ·  ${p.ovr}  ·  age ${p.age}` }), el('b', { text: right })); r.activate = fn; return r; };
    const pick = (title, list, right, fn) => this.page(title, list.length ? list.map((p) => line(p, right(p), () => fn(p))) : [el('div.ol-row', {}, el('span', { text: 'Nobody right now.' }))], '<b class="btn A">A</b> PICK', () => this.office());
    const roster = [...team.roster].sort((a, b) => a.ovr - b.ovr), money = (v) => `$${v.toFixed(1)}M`;
    const go = (text, right, fn) => { const r = el('div.ol-row', {}, el('span', { text }), el('b', { text: right })); r.activate = fn; return r; };
    const rows = [
      go('Sign a free agent', `cap room ${money(Math.max(0, (f.cap || 0) - payroll(team)))}`, () => pick('Free agents', [...(f.freeAgents || [])].sort((a, b) => boardValue(b) - boardValue(a)).slice(0, 80), (p) => money(inSeasonAsk(p)), (p) => {
        if (team.roster.filter((q) => !q.injury?.ir && !q.practiceSquad).length < 53) { make({ do: 'sign', id: p.id }); return; }
        pick(`Release who for ${p.last}?`, roster.slice(0, 40), (q) => money(q.salary || 0), (q) => make({ do: 'sign', id: p.id, drop: q.id }));
      })),
      go('Release a player', `${team.roster.length} on the roster`, () => pick('Release a player', roster, (p) => money(p.salary || 0), async (p) => {
        if (await confirmBox(`Release ${p.first} ${p.last}?`, { yes: 'Release', danger: true })) make({ do: 'release', id: p.id }); else this.office();
      })),
      go('Extend a player', 'last year of his deal', () => pick('Extend a player', roster.filter((p) => canExtend(f, p)).reverse(), (p) => { const o = extendTerms(p); return `${money(o.salary)} x ${o.years}`; }, (p) => make({ do: 'extend', id: p.id }))),
      go('Keep after the season', `${mine.keep.length} on the list`, () => pick('Keep who when his deal runs out? (first in line for the money)', roster.filter((p) => (p.years ?? 0) <= 1 && !p.ext).reverse(), (p) => (mine.keep.includes(p.id) ? 'KEEP' : 'the GM decides'), (p) => {
        mine.keep = mine.keep.includes(p.id) ? mine.keep.filter((id) => id !== p.id) : [...mine.keep, p.id]; send();
      })),
      ...mine.list.map((a, i) => go(`${{ sign: 'Signing', release: 'Releasing', extend: 'Extending' }[a.do]} ${names.get(a.id) || '?'}${a.drop != null ? `, releasing ${names.get(a.drop) || '?'}` : ''}`, 'A to take back', () => { mine.list.splice(i, 1); send(); })),
    ];
    this.page('Front Office', rows, 'Moves happen when the week advances');
  }

  async invite() {
    const { L, members } = this.cur;
    let friends = [];
    try { friends = (await listFriends()).filter((x) => x.status === 'accepted' && !members.some((m) => m.user_id === x.user.id)); } catch (e) { await this.fail(e, () => this.back()); return; }
    if (!friends.length) { await notice('Everyone on your friends list is already in (or invited). Add friends in Online → Friends.'); this.back(); return; }
    const pick = await choose('Invite which friend? They pick a team nobody runs.', [...friends.slice(0, 8).map((x) => [x.user.username, x.user]), ['Cancel', null]], { title: 'Invite a friend' });
    if (!pick) { this.back(); return; }
    try { await inviteToLeague(L, pick); await notice(`${pick.username} is invited. They see it in Online → Leagues.`); } catch (e) { await notice(e.message); }
    this.back();
  }

  /**
   * Owner: fold in the posted results and members' depth charts, sim everything else, move the week / round on (an
   * offseason runs by itself), and upload the new league file. Unplayed friend games: sim them, or wait.
   */
  async advance() {
    const { L } = this.cur;
    this.busy('Getting the latest results…');
    let d, members, results, moves;
    try { [d, members, results, moves] = await Promise.all([this.load(L), leagueMembers(L), leagueResults(L), leagueMoves(L)]); } catch (e) { await this.fail(e, () => this.back()); return; }
    const f = d.f;
    // The friends who run teams right now (joins and leaves since last week).
    f.online.humans = members.filter((m) => m.status === 'joined' && m.team != null).map((m) => m.team);
    const st = weekStatus(f, results);
    let sim = false, autoDraft = false, skips = [];
    const drafting = inDraft(f);
    if (inDraft(f)) {
      this.cur = { ...this.cur, d, members, moves };
      skips = this.skips();
      const look = unpack(JSON.parse(JSON.stringify(pack(d.teams, f, d.info, d.name || L.name)))); // a copy: just to see who is up
      const onClock = runDraft(look.franchise, look.teams, movesByTeam(moves, members), skips);
      autoDraft = !!onClock;
      if (!await confirmBox(onClock ? `${d.teams[onClock.team].abbr} is still on the clock. Let the CPU make every pick left, for them and anyone else, and start next season?` : 'Finish the draft and start next season?', { yes: 'Finish the Draft' })) { this.back(); return; }
    } else if (st.waiting.length) {
      const names = st.waiting.map((x) => `${d.teams[x.g.away].abbr} at ${d.teams[x.g.home].abbr}`).join(', ');
      sim = await confirmBox(`${st.waiting.length} friend game${st.waiting.length > 1 ? 's haven\'t' : ' hasn\'t'} been played yet (${names}). Sim ${st.waiting.length > 1 ? 'them' : 'it'} and advance anyway?`, { yes: 'Sim and Advance', no: 'Wait' });
      if (!sim) { this.back(); return; }
    } else if (!await confirmBox(`Advance ${L.name} past ${weekLabel(f)}? Every other game is simmed.`, { yes: 'Advance' })) { this.back(); return; }
    this.busy(drafting ? 'Finishing the draft…' : 'Simming the week…');
    const keys = Object.keys(results);
    const out = advanceOnline(f, d.teams, results, { simFriendGames: sim, moves: movesByTeam(moves, members), skips, autoDraft });
    if (!out.ok) { await notice("Some friend games still haven't been played."); this.back(); return; }
    try {
      const v = await uploadLeague(L, pack(d.teams, f, d.info, d.name || L.name), { status: weekLabel(f), expect: d.version });
      await clearLeagueResults(L, keys).catch(() => {});
      await notice(`${L.name} is on to ${weekLabel(f)}${inDraft(f) ? ': the draft is open. Everyone picks from the league page.' : drafting ? '.' : ` (${out.played} friend game${out.played === 1 ? '' : 's'} from results, ${out.simmed} simmed).`}`, { title: drafting ? 'Draft finished' : 'Week advanced' });
      this.open({ ...L, version: v, status: weekLabel(f) });
    } catch (e) { await this.fail(e, () => this.back()); }
  }

  async remove() {
    const { L } = this.cur;
    if (!await confirmBox(`Delete "${L.name}" for every member? It can't be undone.`, { yes: 'Delete League', danger: true })) return;
    try { await deleteLeague(L); } catch (e) { await notice(e.message); }
    this.list();
  }

  async leave() {
    const { L } = this.cur;
    if (!await confirmBox(`Leave "${L.name}"? Your team goes back to the CPU.`, { yes: 'Leave League', danger: true })) return;
    try { await leaveLeague(L); } catch (e) { await notice(e.message); }
    this.list();
  }
}

/** league_moves rows → { [team]: data } for the teams their authors run. */
export function movesByTeam(moves, members) {
  const teamOf = new Map(members.filter((m) => m.status === 'joined' && m.team != null).map((m) => [m.user_id, m.team]));
  const out = {};
  for (const m of moves || []) {
    if (!teamOf.has(m.user_id)) continue;
    const o = (out[teamOf.get(m.user_id)] ||= {});
    if (m.kind === 'depth') o.depth = m.data?.depth; else if (m.kind === 'office') o.office = m.data; else if (m.kind === 'draft') o.draft = m.data;
  }
  return out;
}

export { isHuman };
