// Online game flow (UPDATE 6.0): challenge a friend (pick the teams on Team Select → an invite with the whole setup:
// both teams' data, the settings and the seed), the waiting room, accepting, and the hand-off to main.js, which runs the
// game in lockstep (online/netplay.js). Both computers build the same two teams from the invite, so their own leagues
// never have to match.
import { el } from './nav.js';
import { notice } from './dialog.js';
import { serializeLeague } from '../data/league.js';
import { overall } from '../data/positions.js';
import { sendChallenge, answerChallenge, openRoom, currentUser, listChallenges } from '../online/backend.js';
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

const screen = (screens, title, text, onBack, sub = '') => {
  screens.extraButtons = null;
  screens.frame('mono-screen rx-screen', el('h1', { text: title }), el('div.rx-status', { text }), sub ? el('div.rx-status.og-sub', { text: sub }) : null,
    el('div.mm2-bar', { html: '<span><b class="btn B">B</b> CANCEL</span>' }));
  screens.nav.set([], { onBack });
};

/**
 * ctx: { screens, teams, prefs, playNow(onStart, onBack), mirrorTeam, start(setup, me, link), back() }
 * `start` begins the game in main.js with the lockstep link { ls, conn, me, other, challenge }.
 */
export class OnlineGameFlow {
  constructor(ctx) { this.ctx = ctx; this.link = null; }

  /** Friends → Challenge: Team Select, then the invite. Your side on Team Select is your team (default home). */
  challenge(user) {
    const { teams } = this.ctx;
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
    screen(this.ctx.screens, 'Online Game', `Sending your challenge to ${user.username}…`, back);
    let c;
    try { c = await sendChallenge(user.id, setup); } catch (e) { await notice(e.message, { title: "Couldn't send the challenge" }); back(); return; }
    this.room(c, setup, true, user.username);
  }

  /** Friends → a challenge for you → Accept and Play. */
  async join(c) {
    let full = c;
    if (!c.settings?.teams) {
      try { full = (await listChallenges()).find((x) => x.id === c.id) || c; } catch { /* use what we have */ }
    }
    if (!full.settings?.teams) { await notice('That challenge has no game in it any more.'); this.ctx.back(); return; }
    this.room(full, full.settings, false, full.other);
  }

  /** The waiting room: both join the challenge's room; the challenger starts the game once the other side says ready. */
  async room(c, setup, host, otherName) {
    const S = this.ctx.screens;
    const me = host ? setup.hostTeam : 1 - setup.hostTeam;
    let cancelled = false, started = false, timer = null;
    const cancel = async () => {
      cancelled = true; clearInterval(timer);
      link?.conn.close();
      if (host && !started) answerChallenge(c, 'cancelled').catch(() => {});
      this.link = null;
      this.ctx.back();
    };
    screen(S, 'Online Game', host ? `Waiting for ${otherName} to accept…` : `Joining ${otherName}'s game…`, cancel,
      host ? 'They see your challenge in Online → Friends (and get a pop-up if they are in the menus).' : '');
    let room;
    try { room = openRoom(c.room); await room.ready; } catch (e) { await notice(e.message, { title: "Couldn't reach the game room" }); this.ctx.back(); return; }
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
      onPeer: (n) => { if (!host && n > 0) conn.send({ t: 'ready' }); },
      onMessage: (m) => {
        if (m.t === 'f' || m.t === 'h' || m.t === 'need') {
          // Each game (round) has its own lockstep: a rematch's first frames can beat our own start of it.
          if ((m.r || 0) === link.round) link.ls.receive(m);
          else if ((m.r || 0) > link.round) (link.early ||= []).push(m);
          return;
        }
        if (m.t === 'rematch') { link.peerRematch = (m.r || 0); this.checkRematch(); if (link.wantRematch !== link.round + 1) link.onRematchAsk?.(); return; }
        if (m.t === 'ready' && host) { conn.send({ t: 'start' }); begin(); return; }
        if (m.t === 'start' && !host) { begin(); return; }
        if (m.t === 'st') { link.peer = m.s; link.ls.lastHeard = performance.now(); return; }
        if (m.t === 'bye') { link.bye = true; link.onBye?.(); }
        if (m.t === 'declined' && host && !started) { notice(`${otherName} said no this time.`).then(cancel); }
      },
    });
    link = { conn, me, other: otherName, challenge: c, setup, round: 0, ls: null };
    link.ls = this.lockstep(link, me);
    // The joiner keeps saying ready until the challenger starts (the first message can beat the challenger into the room).
    if (!host) { conn.send({ t: 'ready' }); timer = setInterval(() => { if (!started) conn.send({ t: 'ready' }); }, 1000); }
  }

  lockstep(link, me) { return new Lockstep({ me, send: (m) => link.conn.send({ ...m, r: link.round }) }); }

  /**
   * Rematch (UPDATE 6.1): the final screen's Rematch asks the other side over the same room; when both have asked, both
   * start the next game: the same teams with home and away swapped and a new seed (worked out the same way on both).
   */
  requestRematch() {
    const l = this.link;
    if (!l) return false;
    l.wantRematch = l.round + 1;
    l.conn.send({ t: 'rematch', r: l.round + 1 });
    this.checkRematch();
    return true;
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
    try { l.ls.flush(); l.conn.send({ t: reason }); } catch { /* closed */ }
    setTimeout(() => l.conn.close(), 400);
    answerChallenge(l.challenge, 'done').catch(() => {});
  }
}
