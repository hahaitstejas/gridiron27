// Online game flow (UPDATE 6.0): challenge a friend (pick the teams on Team Select → an invite with the whole setup:
// both teams' data, the settings and the seed), the waiting room, accepting, and the hand-off to main.js, which runs the
// game in lockstep (online/netplay.js). Both computers build the same two teams from the invite, so their own leagues
// never have to match.
import { el } from './nav.js';
import { notice } from './dialog.js';
import { shareText, SITE } from './share.js';
import { serializeLeague } from '../data/league.js';
import { overall } from '../data/positions.js';
import { generateLeagueRosters } from '../data/generator.js';
import { defaultTeams } from '../data/teams.js';
import { RNG } from '../core/rng.js';
import { sendChallenge, quickMatch, quickCancel, answerChallenge, openRoom, openLinkRoom, currentUser, listChallenges, setPlaying } from '../online/backend.js';
import { clean } from '../online/clean.js';
import { Lockstep, connect } from '../online/netplay.js';

// Settings that shape the game itself (the same on both computers). Everything else stays each player's own.
const GAME_KEYS = ['home', 'away', 'quarterMinutes', 'accelClock', 'difficulty', 'penalties', 'weather', 'time', 'gameDay', 'stadium', 'styles', 'coin', 'uniforms', 'sliders'];

/** Both teams as plain data, minus big embedded photos (links stay; a 160 px photo per player would be ~1 MB). */
export function teamsToWire(home, away) {
  const data = serializeLeague([home, away], { name: 'Online game' });
  for (const t of data.teams) {
    for (const p of [...(t.roster || []), ...(t.ps || [])]) if (typeof p.photo === 'string' && p.photo.startsWith('data:')) delete p.photo;
    if (t.logo?.dataUrl && t.logo.dataUrl.length > 150000) delete t.logo.dataUrl;
    for (const k of ['helmetLogo', 'fieldLogo']) if (t[k]?.dataUrl && t[k].dataUrl.length > 150000) delete t[k];
  }
  return data.teams;
}

/** The invite's teams back into game teams (no league-wide side effects: player ids / league info stay as they are). */
export function teamsFromWire(list) {
  return list.map((t, i) => {
    const roster = (t.roster || []).map((p) => { const q = { ...p, ratings: { ...p.ratings } }; q.ovr = overall(q); return q; });
    const depth = {};
    for (const [k, v] of Object.entries(t.depth || {})) depth[k] = [...v];
    return { ...JSON.parse(JSON.stringify(t)), id: t.id ?? i, roster, depth, ps: [] };
  });
}

// Two different versions of the game would play out differently from the first hit on (vite.config.js simId).
const SIM_ID = typeof __SIM_ID__ === 'undefined' ? 'dev' : __SIM_ID__;
const OTHER_VERSION = 'The two of you have different versions of the game. Both reload the page (or get the newest download), then try again.';

/**
 * Quick match: the whole game from the server's seed. Both computers build it themselves from the built-in teams, so
 * nothing a stranger typed (team or player names, pictures) ever arrives, and both get the same settings.
 */
export function quickSetup(seed) {
  const rng = new RNG(seed);
  const league = generateLeagueRosters(defaultTeams(), 2027);
  // Player ids come from a counter that differs between computers: number them the same way on both.
  let id = 900000;
  for (const t of league) {
    const ids = new Map(t.roster.map((p) => [p.id, id++]));
    for (const p of t.roster) p.id = ids.get(p.id);
    for (const k of Object.keys(t.depth)) t.depth[k] = t.depth[k].map((x) => ids.get(x));
  }
  const h = rng.int(0, league.length - 1), a = (h + rng.int(1, league.length - 1)) % league.length;
  const home = league[h], away = league[a];
  return {
    quick: true, seed, hostTeam: rng.int(0, 1), simId: SIM_ID, teams: [home, away],
    // Every setting that shapes the game, spelled out: a missing one would come from each player's own preferences.
    p: { home: 0, away: 1, quarterMinutes: 5, accelClock: 20, difficulty: 'pro', penalties: true, weather: 'random', time: 'random',
      gameDay: 'auto', stadium: 'home', styles: ['balanced', 'balanced'], coin: 'receive', uniforms: ['home', 'away'], sliders: null },
  };
}

/** Play by link: the whole game comes from the link's code, so nothing but inputs has to be sent. */
export const linkSetup = (code) => ({ ...quickSetup(parseInt(code.slice(0, 7), 16)), quick: false, link: true });
// A link opened from a test server points back at it; anything else (itch, the offline file) at the website.
const linkURL = (code) => `${/^(localhost|127\.|192\.168\.)/.test(location.hostname) ? location.origin + location.pathname : SITE}?join=${code}`;

export const SEARCH_S = 30;
const POLL_MS = 2000;

const screen = (screens, title, text, onBack, sub = '', buttons = []) => {
  screens.extraButtons = null;
  screens.frame('mono-screen rx-screen', el('h1', { text: title }), el('div.rx-status', { text }), sub ? el('div.rx-status.og-sub', { text: sub }) : null, buttons.length ? el('div.dr-btns', {}, buttons) : null,
    el('div.mm2-bar', { html: '<span><b class="btn B">B</b> CANCEL</span>' }));
  screens.nav.set(buttons, { onBack });
};

/**
 * ctx: { screens, teams, prefs, playNow(onStart, onBack), mirrorTeam, start(setup, me, link), back() }
 * `start` begins the game in main.js with the lockstep link { ls, conn, me, other, challenge }.
 */
export class OnlineGameFlow {
  constructor(ctx) { this.ctx = ctx; this.link = null; this.quick = false; }

  /** Quick match: look for another player for SEARCH_S seconds, then play them. */
  async quickMatch() {
    const S = this.ctx.screens;
    this.quick = true;
    this.byLink = false;
    let stop = false;
    const leave = () => { stop = true; quickCancel(); this.ctx.back(); };
    screen(S, 'Quick Match', 'Looking for another player…', leave, `Up to ${SEARCH_S} seconds. They see only your username.`);
    const until = Date.now() + SEARCH_S * 1000;
    let m = null;
    try {
      while (!stop && !(m = await quickMatch(SIM_ID)) && Date.now() < until) await new Promise((r) => setTimeout(r, POLL_MS));
    } catch (e) {
      if (!stop) { await notice(e.message, { title: 'Quick match' }); this.ctx.back(); }
      return;
    }
    if (stop) { if (m) answerChallenge(m, 'cancelled').catch(() => {}); return; }
    if (!m) { quickCancel(); await notice('No one found right now, try again later.', { title: 'Quick match' }); this.ctx.back(); return; }
    this.room(m, quickSetup(m.seed), m.host, m.other);
  }

  /** Play by link, the sender: make a code, show the link, wait in its room. */
  linkHost() {
    this.quick = false;
    this.byLink = true;
    const code = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    this.room({ room: code, link: true }, { ...linkSetup(code), simId: SIM_ID }, true, 'your friend');
  }

  /** Play by link, the friend: the link's code is all it takes. */
  linkJoin(code) {
    this.quick = false;
    this.byLink = true;
    if (!/^[0-9a-f]{32}$/.test(code)) { notice('That link is broken. Ask your friend to send it again.').then(() => this.ctx.back()); return; }
    this.room({ room: code, link: true }, linkSetup(code), false, 'your friend');
  }

  /** Friends → Challenge: Team Select, then the invite. Your side on Team Select is your team (default home). */
  challenge(user) {
    const { teams } = this.ctx;
    this.quick = false;
    this.byLink = false;
    this.ctx.playNow(async (p) => {
      const me = p.side === 'away' ? 1 : 0;
      const home = teams[p.home], away = p.home === p.away ? this.ctx.mirrorTeam(teams[p.away]) : teams[p.away];
      const setup = {
        p: Object.fromEntries(GAME_KEYS.filter((k) => p[k] !== undefined).map((k) => [k, p[k]])),
        teams: teamsToWire(home, away), seed: Date.now() % 1e9, hostTeam: me, host: currentUser()?.username,
        summary: `${away.city} ${away.name} at ${home.city} ${home.name} · ${p.quarterMinutes} min quarters · you'd be the ${me === 0 ? 'away' : 'home'} team`,
      };
      this.challengeWith(user, setup);
    }, () => this.ctx.back());
  }

  /** Send a ready-made game (an online league's game: ui/onlineLeague.js) to `user` and wait for them in the room. */
  async challengeWith(user, setup, back = () => this.ctx.back()) {
    this.quick = false;
    this.byLink = false;
    setup.simId = SIM_ID;
    screen(this.ctx.screens, 'Online Game', `Sending your challenge to ${user.username}…`, back);
    let c;
    try { c = await sendChallenge(user.id, setup); } catch (e) { await notice(e.message, { title: "Couldn't send the challenge" }); back(); return; }
    this.room(c, setup, true, user.username);
  }

  /** Friends → a challenge for you → Accept and Play. */
  async join(c) {
    this.quick = false;
    this.byLink = false;
    let full = c;
    if (!c.settings?.teams) {
      try { full = (await listChallenges()).find((x) => x.id === c.id) || c; } catch { /* use what we have */ }
    }
    if (!full.settings?.teams) { await notice('That challenge has no game in it any more.'); this.ctx.back(); return; }
    if (full.settings.simId !== SIM_ID) {
      // Tell the challenger too, or they sit on "Waiting..." for good.
      try { const r = openRoom(full.room); await r.ready; await r.send({ t: 'ready', v: SIM_ID }); r.close(); } catch { /* they can still cancel */ }
      await notice(OTHER_VERSION, { title: 'Different versions' }); this.ctx.back(); return;
    }
    this.room(full, full.settings, false, full.other);
  }

  /** The waiting room: both join the challenge's room; the challenger starts the game once the other side says ready. */
  async room(c, setup, host, otherName) {
    const S = this.ctx.screens;
    const me = host ? setup.hostTeam : 1 - setup.hostTeam;
    let cancelled = false, started = false, timer = null, peer = null;
    const n = Math.random().toString(36).slice(2); // tells a reloaded page from the one we started with
    const cancel = async () => {
      cancelled = true; clearInterval(timer);
      link?.conn.close();
      if (host && !started && !c.link) answerChallenge(c, 'cancelled').catch(() => {});
      this.link = null;
      this.ctx.back();
    };
    const send = [];
    if (c.link && host) {
      const btn = el('div.start-btn', { text: 'Send Link' });
      btn.activate = () => shareText(linkURL(c.room), btn);
      send.push(btn);
    }
    screen(S, c.link ? 'Play by Link' : 'Online Game', host ? (c.link ? 'Send this link to a friend and stay here.' : `Waiting for ${otherName} to accept…`) : `Joining ${otherName}'s game…`, cancel,
      !host ? '' : c.link ? linkURL(c.room) : 'They see your challenge in Online → Friends (and get a pop-up if they are in the menus).', send);
    let room;
    try { room = c.link ? openLinkRoom(c.room) : openRoom(c.room); await room.ready; } catch (e) {
      if (cancelled) return;
      await notice(c.link ? "Couldn't open the link's game room. Check your internet and try again." : e.message, { title: "Couldn't reach the game room" }); this.ctx.back(); return;
    }
    if (cancelled) { room.close(); return; }
    let link = null;
    const begin = () => {
      if (started || cancelled) return;
      started = true; clearInterval(timer);
      this.link = link;
      this.ctx.start(setup, me, link);
    };
    const conn = connect(room, {
      host,
      relay: !!setup.quick || !!setup.link, // strangers may hold the link: no direct connection (it shows addresses)
      onPeer: (count) => { if (!host && count > 0) conn.send({ t: 'ready', v: SIM_ID, n }); },
      onMessage: (m) => {
        if (m.t === 'f' || m.t === 'h' || m.t === 'need') {
          // Each game (round) has its own lockstep: a rematch's first frames can beat our own start of it.
          if ((m.r || 0) === link.round) link.ls.receive(m);
          else if ((m.r || 0) > link.round) (link.early ||= []).push(m);
          return;
        }
        if (m.t === 'rematch') { this.onRematch(link, m); return; }
        if (m.t === 'ready' && host && m.v !== SIM_ID) { if (!cancelled && !started) { room.send({ t: 'oldver' }); cancel(); notice(OTHER_VERSION, { title: 'Different versions' }); } return; }
        if (m.t === 'oldver' && !host && c.link && !started) { cancel(); notice(OTHER_VERSION, { title: 'Different versions' }); return; }
        if (m.t === 'ready' && host) {
          // The other side reloaded mid-game: their new page has none of the game and can't catch up.
          if (started && m.n !== peer) { room.send({ t: 'late', n: m.n }); if (!c.link && !link.bye) { link.bye = true; link.onBye?.(); } return; }
          peer = m.n; conn.send({ t: 'start' }); begin(); return;
        }
        if (m.t === 'late' && !host && !started && m.n === n) {
          cancel(); if (!c.link) answerChallenge(c, 'done').catch(() => {});
          notice(c.link ? 'That link was already used. Ask your friend for a new one.' : `That game can't be rejoined after a reload. Challenge ${otherName} again.`, { title: 'Game over' }); return;
        }
        if (m.t === 'start' && !host) { begin(); return; }
        if (m.t === 'st') { link.peer = m.s; link.ls.lastHeard = performance.now(); return; }
        if (m.t === 'watch') { if (host && started) this.addWatcher(link, m); return; }
        if (/^spec/.test(m.t || '')) return; // meant for spectators
        if (m.t === 'bye') { link.bye = true; link.onBye?.(); }
        if (m.t === 'declined' && host && !started) { notice(`${otherName} said no this time.`).then(cancel); }
      },
    });
    link = { conn, room, host, me, other: otherName, challenge: c, setup, round: 0, ls: null, log: [], watchers: new Map() };
    link.ls = this.lockstep(link, me);
    // The joiner keeps saying ready until the challenger starts (the first message can beat the challenger into the room).
    if (!host) { conn.send({ t: 'ready', v: SIM_ID, n }); timer = setInterval(() => { if (!started) conn.send({ t: 'ready', v: SIM_ID, n }); }, 1000); }
    // A stranger who closed the game right after being matched never shows up.
    if (setup.quick) setTimeout(() => { if (!started && !cancelled) { cancel(); notice('No one found right now, try again later.', { title: 'Quick match' }); } }, 15000);
  }

  lockstep(link, me) { return new Lockstep({ me, send: (m) => link.conn.send({ ...m, r: link.round }) }); }

  /**
   * Spectators (Dec 2026): a friend joins the game room and says `watch`; the host (the challenger) sends the game setup
   * (in pieces: it can be a few hundred KB) and the input log so far, then streams the log as the game goes (main.js
   * `streamToWatchers`). The game is deterministic, so the watcher runs the same game from the same inputs. All of it goes
   * over the room (broadcast), never the players' direct channel.
   */
  addWatcher(link, m) {
    if (link.watchers.has(m.id)) return; // asked again before the setup arrived: it's on its way
    link.watchers.set(m.id, m.name || 'A friend');
    const text = JSON.stringify(link.setup);
    const CH = 60000, n = Math.ceil(text.length / CH);
    for (let i = 0; i < n; i++) link.room.send({ t: 'specSetup', to: m.id, r: link.round, i, n, s: text.slice(i * CH, (i + 1) * CH) });
    for (let i = 0; i < link.log.length; i += 900) link.room.send({ t: 'specLog', to: m.id, r: link.round, e: packLog(link.log.slice(i, i + 900)) });
    link.onWatcher?.(m.name || 'A friend');
  }

  /** Watch a friend's online game: join its room, ask the host for the game, then main.js runs it (`ctx.startWatch`). */
  async watch(game, name, back = () => this.ctx.back()) {
    this.quick = false;
    const S = this.ctx.screens;
    const me = currentUser();
    let room = null, done = false, timer = null;
    const cancel = () => { done = true; clearInterval(timer); room?.close(); back(); };
    screen(S, 'Watch', `Joining ${name}'s game…`, cancel, game.vs || '');
    try { room = openRoom(game.room); await room.ready; } catch (e) { await notice(e.message, { title: "Couldn't reach the game" }); back(); return; }
    if (done) { room.close(); return; }
    const parts = [];
    const w = { room, log: new Map(), round: null, setup: null, ended: false, lastHeard: performance.now() };
    room.on((m) => {
      if (!m || done) return;
      w.lastHeard = performance.now();
      if (m.t === 'specSetup' && m.to === me.id) {
        parts[m.i] = m.s;
        if (!w.setup && parts.filter((x) => x != null).length === m.n) {
          w.setup = clean(JSON.parse(parts.join(''))); w.round = m.r || 0;
          clearInterval(timer);
          if (w.setup.simId !== SIM_ID) { cancel(); notice(OTHER_VERSION, { title: 'Different versions' }); return; }
          this.ctx.startWatch(w.setup, w, name);
        }
      } else if (m.t === 'specLog' && (!m.to || m.to === me.id) && (w.round == null || (m.r || 0) === w.round)) {
        for (const e of unpackLog(m.e)) if (!w.log.has(e[0])) w.log.set(e[0], e);
      } else if (m.t === 'bye' || m.t === 'over') w.ended = true;
    });
    const ask = () => room.send({ t: 'watch', id: me.id, name: me.username });
    ask(); timer = setInterval(() => { if (!w.setup) ask(); }, 2000);
    setTimeout(() => { if (!w.setup && !done) { cancel(); notice(`${name}'s game didn't answer (it may have just ended).`, { title: 'Watch' }); } }, 20000);
  }

  /**
   * Rematch (UPDATE 6.1): the final screen's Rematch asks the other side over the same room; when both have asked, both
   * start the next game: the same teams with home and away swapped and a new seed (worked out the same way on both).
   */
  requestRematch() {
    const l = this.link;
    if (!l) return false;
    const r = l.wantRematch = l.round + 1;
    l.conn.send({ t: 'rematch', r });
    // A message sent while either internet is out is lost: keep asking until the rematch starts or the game is closed.
    clearInterval(l.asking);
    l.asking = setInterval(() => {
      if (this.link !== l || l.wantRematch !== r) clearInterval(l.asking);
      else l.conn.send({ t: 'rematch', r, again: true });
    }, 2000);
    this.checkRematch();
    return true;
  }
  onRematch(link, m) {
    // They are still asking for a round I have already started: my ask never reached them.
    if ((m.r || 0) <= link.round) { if (!m.reply) link.conn.send({ t: 'rematch', r: m.r, reply: true }); return; }
    link.peerRematch = m.r;
    this.checkRematch();
    // A repeat only asks me if the question never made it to my screen.
    if (link.wantRematch !== link.round + 1 && (!m.again || link.asked !== m.r)) link.onRematchAsk?.();
  }
  checkRematch() {
    const l = this.link;
    if (!l || l.wantRematch !== l.round + 1 || l.peerRematch !== l.round + 1) return;
    l.round++;
    const s = l.setup;
    const next = { ...s, p: { ...s.p, home: s.p.away, away: s.p.home, uniforms: s.p.uniforms ? [...s.p.uniforms].reverse() : s.p.uniforms },
      teams: [s.teams[1], s.teams[0]], seed: (s.seed + 7919 * l.round) % 1e9, hostTeam: 1 - s.hostTeam };
    l.setup = next;
    l.me = 1 - l.me;
    l.ls = this.lockstep(l, l.me);
    for (const m of (l.early || []).filter((x) => x.r === l.round)) l.ls.receive(m);
    l.early = (l.early || []).filter((x) => x.r > l.round);
    l.wantRematch = l.peerRematch = null;
    this.ctx.start(next, l.me, l, true);
  }

  /** End of an online game (either way): tell the other side and close the room. */
  close(reason = 'bye') {
    const l = this.link;
    if (!l) return;
    this.link = null;
    setPlaying(null);
    try { l.ls.flush(); l.conn.send({ t: reason }); if (l.watchers?.size) l.room.send({ t: 'bye' }); } catch { /* closed */ }
    setTimeout(() => l.conn.close(), 400);
    if (!l.challenge.link) answerChallenge(l.challenge, 'done').catch(() => {});
  }
}

/** Input log entries [tick, a0, c0, a1, c1] → a message: a frame the same as the one before it (same team) goes as 0. */
export function packLog(entries) {
  let p0, p1;
  return entries.map(([t, a0, c0, a1, c1]) => {
    const k0 = JSON.stringify(a0), k1 = JSON.stringify(a1);
    const e = [t, k0 === p0 ? 0 : a0, c0?.length ? c0 : 0, k1 === p1 ? 0 : a1, c1?.length ? c1 : 0];
    p0 = k0; p1 = k1;
    return e;
  });
}
export function unpackLog(packed) {
  let a0 = null, a1 = null;
  return packed.map(([t, x0, c0, x1, c1]) => {
    if (x0 !== 0) a0 = x0;
    if (x1 !== 0) a1 = x1;
    return [t, a0, c0 || [], a1, c1 || []];
  });
}
