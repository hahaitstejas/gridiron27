import { el } from './nav.js';
import { starredIds, isStarred, toggleStar } from '../data/starred.js';
import { offenseArt, defenseArt, specialArt } from './playart.js';
import { listOffPlays, listDefPlays, getOffFormation, getDefFormation, getOffPlay, mirrorOffPlay } from '../data/playbook.js';
import { hurryUp, chooseOffense, chooseDefense } from '../ai/playcaller.js';
import { downText, yardLineText, clockText } from '../game/match.js';
import { fgDistance } from '../sim/kicking.js';
import { bothTriggers, personnelOf, DEF_CALL_T } from '../game/session.js';
import { pressureOf } from '../data/pressure.js';
import { RNG } from '../core/rng.js';

// Console-style play call: tabs (LB/RB) -> formation -> play. X flips (offense), View = timeout.
export class PlayCallScreen {
  constructor(root, nav) {
    this.root = root;
    this.nav = nav;
    this.open = false;
    this.rng = new RNG(Date.now() % 1e9);
  }

  situationKey(session) {
    const m = session.match;
    return [session.plays, m.phase, m.possession, m.down, Math.round(m.yardLine), this.sideFor(session)].join('|');
  }

  /** The team this panel calls for: fixed in 2-player split screen (`team` given to show), else the session's human. */
  get team() { return this.fixedTeam ?? this.session.humanTeam; }
  sideFor(session) { const t = this.fixedTeam ?? session.humanTeam; return t === null || t === undefined ? null : t === session.offTeam ? 'offense' : 'defense'; }

  show(session, onPick, team = null, opts = {}) {
    this.session = session;
    this.fixedTeam = team;
    this.waiting = !!opts.waiting; // 2 players: the defense waits for the offense's call
    this.full = !!opts.full; // online: one player's panel on the whole screen (no split)
    if (!opts.full) { this.onTimeout = null; this.onNoHuddle = null; }
    this.key = this.situationKey(session);
    this.onPick = onPick;
    this.side = this.sideFor(session);
    this.flipped = false;
    this.pressure = false;
    this.tabs = this.buildTabs();
    this.list = this.groups();
    this.g = 0;
    this.page = 0;
    // On 4th down / kickoffs / tries, start on special teams.
    const m = session.match;
    const special = this.list.findIndex((g) => g.special);
    if (special >= 0 && (m.phase !== 'scrimmage' || (m.down === 4 && this.side === 'offense'))) this.g = special;
    this.open = true;
    this.root.classList.remove('hidden');
    this.render();
  }

  hide() {
    this.open = false;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
    this.nav.clear();
  }

  buildTabs() {
    const m = this.session.match;
    const tabs = [];
    const keep = this.session.playFilter; // skills drills you call yourself: only runs / only passes
    if (this.side === 'offense' && keep) {
      const fams = new Map();
      for (const p of listOffPlays().filter(keep)) {
        const fam = p.custom ? 'My Plays' : getOffFormation(p.formation).family;
        if (!fams.has(fam)) fams.set(fam, new Map());
        const fm = fams.get(fam);
        if (!fm.has(p.formation)) fm.set(p.formation, []);
        fm.get(p.formation).push(p);
      }
      const sugg = this.suggestions().filter(keep);
      if (sugg.length) tabs.push({ name: 'Suggested', plays: sugg });
      for (const [name, forms] of fams) tabs.push({ name, formations: forms });
      return tabs;
    }
    if (this.side === 'offense') {
      if (m.phase === 'kickoff') return [{ name: 'Kickoff', special: true, plays: ['st_kickoff', 'st_squib', 'st_onside'].map(getOffPlay) }];
      const sugg = this.suggestions();
      tabs.push({ name: 'Suggested', plays: sugg });
      tabs.push({ name: '★ Starred', plays: this.starred() });
      // Recent: the last plays you called this game (newest first).
      const recent = (this.session.recentOff?.[this.team] || []).filter((p) => p && !/^st_/.test(p.id));
      if (recent.length) tabs.push({ name: 'Recent', plays: recent.slice(0, 9) });
      tabs.push(...offenseGroups(listOffPlays()));
      const fams = new Map();
      if (listOffPlays().some((p) => p.custom)) fams.set('My Plays', new Map()); // the user's plays, right after Suggested
      for (const p of listOffPlays()) {
        const f = getOffFormation(p.formation);
        const fam = p.custom ? 'My Plays' : f.family;
        if (!fams.has(fam)) fams.set(fam, new Map());
        const fm = fams.get(fam);
        if (!fm.has(p.formation)) fm.set(p.formation, []);
        fm.get(p.formation).push(p);
      }
      for (const [name, forms] of fams) tabs.push({ name, formations: forms });
      const st = [];
      if (m.phase === 'try') st.push(getOffPlay('st_fg'));
      else {
        st.push(getOffPlay('st_punt'));
        if (fgDistance(m.yardLine) <= 66) st.push(getOffPlay('st_fg'));
        st.push(getOffPlay('st_fake_punt'), getOffPlay('st_fake_punt_pass'));
        if (fgDistance(m.yardLine) <= 55) st.push(getOffPlay('st_fake_fg'));
        st.push(getOffPlay('st_kneel'), getOffPlay('st_spike'));
      }
      tabs.push({ name: m.phase === 'try' ? 'Extra Point' : 'Special Teams', special: true, plays: st });
    } else if (this.session.ndDef && this.session.choice?.def) {
      // No-huddle: no substitutions, so only calls from the same defensive formation (personnel).
      const f = this.session.choice.def.formation;
      tabs.push({ name: `${getDefFormation(f).name} (no huddle)`, plays: listDefPlays().filter((p) => p.formation === f) });
    } else {
      tabs.push({ name: 'Suggested', plays: this.suggestions() });
      tabs.push({ name: '★ Starred', plays: this.starred() });
      const recent = (this.session.recentDef?.[this.team] || []).filter((p) => p && !/^st_/.test(p.id));
      if (recent.length) tabs.push({ name: 'Recent', plays: recent.slice(0, 9) });
      tabs.push(...defenseGroups(listDefPlays()));
      const fams = new Map();
      if (listDefPlays().some((p) => p.custom)) fams.set('My Plays', new Map()); // the user's defenses first
      for (const p of listDefPlays()) {
        const f = getDefFormation(p.formation);
        const fam = p.custom ? 'My Plays' : f.family;
        if (!fams.has(fam)) fams.set(fam, new Map());
        const fm = fams.get(fam);
        if (!fm.has(p.formation)) fm.set(p.formation, []);
        fm.get(p.formation).push(p);
      }
      for (const [name, forms] of fams) tabs.push({ name, formations: forms });
    }
    return tabs;
  }

  /** Starred plays that exist in this playbook (a mod pack or a deleted custom play may be gone). */
  starred() {
    const all = this.side === 'offense' ? listOffPlays() : listDefPlays();
    const by = new Map(all.map((p) => [p.id, p]));
    return starredIds(this.side).map((id) => by.get(id)).filter(Boolean);
  }

  suggestions() {
    const m = this.session.match;
    const team = this.team;
    const out = [];
    // With the clock running out and no timeouts, the staff doesn't suggest runs (or trick plays).
    const noRuns = this.side === 'offense' && hurryUp(m, team) && m.timeouts[team] === 0;
    for (let i = 0; i < 60 && out.length < 6; i++) {
      const p = this.side === 'offense' ? chooseOffense(m, team, this.rng) : chooseDefense(m, team, this.rng, 0.2);
      if (!p || out.some((q) => q.name === p.name) || /^st_/.test(p.id) || p.trick) continue; // one of each play name: the same call from another formation isn't a new idea
      if (noRuns && p.type === 'run') continue;
      out.push(p);
    }
    return out;
  }

  /** Flatten tabs into the formation strip: Suggested, My Plays, every formation (grouped by family), special teams. */
  groups() {
    const out = [];
    for (const t of this.tabs) {
      if (t.plays) out.push({ name: t.name, family: t.family || t.name, plays: t.plays, special: !!t.special });
      else if (t.name === 'My Plays') out.push({ name: 'My Plays', family: 'My Plays', plays: [...t.formations.values()].flat() });
      else for (const [fid, plays] of t.formations) {
        const f = this.side === 'offense' ? getOffFormation(fid) : getDefFormation(fid);
        out.push({ name: f.name, family: t.name, plays });
      }
    }
    return out.filter((g) => g.plays.length);
  }

  render() {
    const s = this.session;
    const m = s.match;
    this.list ||= this.groups();
    const groups = this.list;
    this.g = Math.max(0, Math.min(groups.length - 1, this.g ?? 0));
    const grp = groups[this.g];
    const pages = Math.max(1, Math.ceil(grp.plays.length / 3));
    this.page = ((this.page ?? 0) % pages + pages) % pages;
    this.root.innerHTML = '';
    const sideLabel = this.side === 'offense' ? 'OFFENSE' : 'DEFENSE';
    const situation = m.phase === 'scrimmage' ? `${downText(m)} · ${yardLineText(m)}` : downText(m);
    const top = el('div.pc2-top', {}, el('div.pc2-side', { text: sideLabel }), el('div.pc2-sit', { text: situation }),
      el('div.pc-clock#pc-clock', { text: `${Math.ceil(m.playClock)}` }));
    this.root.classList.toggle('pc-split', this.fixedTeam !== null && !this.full);
    if (this.waiting) {
      // 2 players: the offense calls first; the defense then sees its personnel (not the play) and gets DEF_CALL_T seconds.
      this.root.append(el('div.pc-wait', {},
        el('div.pc-wait-t', { text: 'WAITING FOR THE OFFENSE' }),
        el('div.pc-wait-s', { text: `${(m.teams[this.team]?.abbr || '')} DEFENSE · ${situation}`.toUpperCase() }),
        el('div.pc-wait-h', { text: `Then you'll see their personnel and have ${DEF_CALL_T} seconds to call your play.` })));
      this.nav.clear();
      return;
    }
    // 2 players, defense: what the offense put on the field (never the play) and the call clock.
    let scout = null;
    if (this.side === 'defense' && s.twoPlayer && s.choice?.off) {
      const per = personnelOf(s.choice.off);
      scout = el('div.pc-scout', {}, el('span.pc-scout-k', { text: s.ndDef ? 'NO HUDDLE · SAME PERSONNEL' : 'OFFENSE' }),
        el('span.pc-scout-v', { text: per?.text || '' }), el('span.pc-scout-c#pc-defclock', { text: s.defClock != null ? `:${String(Math.ceil(s.defClock)).padStart(2, '0')}` : '' }));
    }
    // Formation strip (LB / RB), the selected one highlighted and kept in view.
    const pills = groups.map((g, i) => {
      const pill = el(`div.pc2-pill${i === this.g ? '.on' : ''}`, { text: g.name });
      pill.onclick = () => { this.g = i; this.page = 0; this.render(); };
      return pill;
    });
    const strip = el('div.pc2-strip', {}, el('b.btn.LB', { text: 'LB' }), el('div.pc2-pills', {}, pills), el('b.btn.RB', { text: 'RB' }),
      el('div.pc2-count', { text: `${grp.plays.length} PLAYS` }));
    // Three play cards: X / A / Y pick them.
    const W = this.root.clientWidth || window.innerWidth;
    // Split screen (2 players): each half runs the full width, cards as big as the half's height allows.
    const split = this.fixedTeam !== null && !this.full;
    const cw = split ? Math.max(200, Math.min(Math.floor((W - 120) / 3), Math.floor(((window.innerHeight || 720) * 0.5 - 200) / 0.36)))
      : Math.max(200, Math.min(560, Math.floor((W - 140) / 3)));
    const ch = Math.round(cw * (split ? 0.36 : 0.46)); // split halves: flatter diagrams so a whole half fits above the scorebug
    const cards = grp.plays.slice(this.page * 3, this.page * 3 + 3).map((p, i) => this.playCard(p, ['X', 'A', 'Y'][i], cw, ch));
    this.cards = cards;
    const crumb = el('div.pc2-crumb', { text: `${m.teams[this.team]?.abbr || sideLabel} / SELECT A PLAY`.toUpperCase() });
    const pager = el('div.pc2-pager', { html: pages > 1 ? `◀ ${this.page + 1} / ${pages} ▶` : '' });
    const help = el('div.pc-help', { html:
      `<b class="btn LB">LB</b>/<b class="btn RB">RB</b> formation &nbsp; ◀▶ more plays &nbsp; ▲▼ group &nbsp; <b class="btn X">X</b> <b class="btn A">A</b> <b class="btn Y">Y</b> call play &nbsp; <b class="btn LT">LT</b>+<b class="btn A">A</b> star` +
      (this.side === 'offense' ? ` &nbsp; <b class="btn RT">RT</b> flip${this.flipped ? ' (on)' : ''}` : '') +
      (this.side === 'offense' && this.session.lastOffPlay && m.phase === 'scrimmage' && !m.justWarned ? ` &nbsp; <b class="btn LB L3">LS</b> no huddle${s.twoPlayer ? '' : ` (${this.session.lastOffPlay.name})`}` : '') +
      (this.side === 'defense' ? ` &nbsp; hold <b class="btn RT">RT</b> pressure` : '') +
      ` &nbsp; <b class="btn view">View</b> / <b class="btn LT">LT</b>+<b class="btn RT">RT</b> timeout (${m.timeouts[this.team]})` });
    // 2 players: split screen (UPDATE 5.5, the user's call): each player's panel is always fully visible, away on top,
    // home at the bottom, both calling at once; no cover / look-away.
    this.root.append(top, ...(scout ? [scout] : []), strip, el('div.pc2-body', {}, crumb, el('div.pc2-cards', {}, cards)), pager, help);
    this.root.querySelector('.pc2-pill.on')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
    this.nav.clear();
  }

  playCard(p0, btn, cw = 400, ch = 180) {
    const flip = this.side === 'offense' && this.flipped && !/^st_/.test(p0.id);
    const p = flip ? mirrorOffPlay(p0) : p0;
    let art;
    if (/^st_/.test(p.id) && !p.fake) art = specialArt(p.name, cw, ch, true);
    else art = this.side === 'offense' ? offenseArt(p, cw, ch, true) : defenseArt(p, cw, ch, true, !!this.pressure);
    const kind = this.side === 'defense' ? (p.coverage === 'man' ? 'MAN' : 'ZONE') : p.type === 'pass' ? 'PASS' : p.type === 'run' ? 'RUN' : 'KICK';
    const cs = this.session.callStats?.[p0.id.replace(/__flip$/, '')];
    const stats = `${cs?.n || 0} CALLS | ${cs?.n ? (cs.yds / cs.n).toFixed(1) : '0.0'} AVG YDS`;
    const sub = /^st_/.test(p.id) ? (p.type === 'fg' ? `${fgDistance(this.session.match.phase === 'try' ? 85 : this.session.match.yardLine)} yd attempt` : 'Special teams')
      : this.side === 'offense' ? getOffFormation(p.formation).name : getDefFormation(p.formation).name;
    const pr = this.pressure && this.side === 'defense' && !/^st_/.test(p.id) ? pressureOf(p) : null;
    const card = el('div.pc2-card', { style: { width: cw + 'px' } },
      el('div.pc2-art', {}, art, pr ? el('div.pc2-pressure', { text: pr.label }) : null, el('div.pc2-meta', {}, el(`span.pc2-kind.${kind.toLowerCase()}`, { text: kind }), el('span.pc2-stats', { text: stats }))),
      el('div.pc2-label', {}, el(`b.btn.${btn}`, { text: btn }), el('div', {}, el('div.pc2-name', { text: p.name.toUpperCase() }), el('div.pc2-sub', { text: sub.toUpperCase() })),
        /^st_/.test(p0.id) ? null : el(`span.pc2-star${isStarred(this.side, p0.id) ? '.on' : ''}`, { text: isStarred(this.side, p0.id) ? '★' : '☆' })));
    card.play = p0;
    card.activate = () => { const cb = this.onPick; this.hide(); cb(p); };
    card.onclick = card.activate;
    return card;
  }

  /** Per frame while open: formation strip, paging, X/A/Y calls, flip, no huddle, timeout, live play clock. */
  update(f, dt) {
    if (!this.open) return;
    if (this.waiting) return; // nothing to pick yet (main.js reopens the panel once the offense has called)
    const dc = this.root.querySelector('#pc-defclock');
    if (dc) { const v = this.session.defClock; dc.textContent = v != null ? `:${String(Math.max(0, Math.ceil(v))).padStart(2, '0')}` : ''; dc.classList.toggle('low', v != null && v <= 5); }
    // The situation changed underneath us (e.g. a penalty or timeout re-opened the call): rebuild.
    if (this.situationKey(this.session) !== this.key) { this.show(this.session, this.onPick, this.fixedTeam); return; }
    const n = this.list.length;
    if (f.pressed.LB || f.pressed.RB) { this.g = (this.g + (f.pressed.LB ? -1 : 1) + n) % n; this.page = 0; this.render(); return; }
    // Stick / d-pad with repeat: left/right page, up/down jump to the next family of formations.
    let dir = null;
    if (f.down.Left || f.lx < -0.6) dir = 'l'; else if (f.down.Right || f.lx > 0.6) dir = 'r';
    else if (f.down.Up || f.ly < -0.6) dir = 'u'; else if (f.down.Down || f.ly > 0.6) dir = 'd';
    if (dir !== this.held) { this.held = dir; this.repT = 0.38; if (dir) this.step(dir); }
    else if (dir && (this.repT -= dt) <= 0) { this.repT = 0.14; this.step(dir); }
    for (const [i, b] of ['X', 'A', 'Y'].entries()) {
      if (!f.pressed[b] || !this.cards?.[i]) continue;
      // Hold LT + X / A / Y: star or unstar that play (the Starred tab keeps your favourites at the front).
      if (f.down?.LT || f.lt > 0.6) {
        const p = this.cards[i].play;
        if (!p || /^st_/.test(p.id)) return;
        const on = toggleStar(this.side, p.id);
        this.hud?.note?.(on ? 'PLAY STARRED' : 'STAR REMOVED', this.team);
        const keepG = this.list[this.g]?.name, keepPage = this.page;
        const tab = this.tabs.find((t) => t.name === '★ Starred');
        if (tab) tab.plays = this.starred();
        this.list = this.groups();
        const gi = this.list.findIndex((g) => g.name === keepG);
        this.g = gi >= 0 ? gi : Math.min(this.g, this.list.length - 1); this.page = keepPage;
        this.render();
        return;
      }
      this.cards[i].activate(); return;
    }
    if (f.pressed.View || bothTriggers(f)) { this.rtHeld = true; if (this.onTimeout) this.onTimeout(this.team); else this.session.callTimeout(this.team); this.render(); return; }
    const rt = f.rt > 0.6;
    if (rt && !this.rtHeld && this.side === 'offense' && !f.down?.LT) { this.flipped = !this.flipped; this.render(); } // LT held: that's the timeout combo
    // Defense: hold RT = show each card's pressure (rushers / blitzers bold red, drops faded); release = the normal diagram.
    if (this.side === 'defense') {
      const want = rt && !f.down?.LT && f.lt <= 0.6;
      if (want !== !!this.pressure) { this.pressure = want; this.render(); }
    }
    this.rtHeld = rt;
    if (f.pressed.LS && this.side === 'offense' && this.onNoHuddle) {
      // Online: the no-huddle goes out as a command (both computers run it on the same tick).
      const s = this.session;
      if (s.lastOffPlay && s.match.phase === 'scrimmage' && !s.match.justWarned) { this.onNoHuddle(); this.hide(); }
      return;
    }
    if (f.pressed.LS && this.side === 'offense' && this.session.noHuddle()) { this.hud?.note?.('NO HUDDLE', this.session.match.possession); this.hide(); return; }
    const c = this.root.querySelector('#pc-clock');
    if (c) {
      const pc = Math.ceil(this.session.match.playClock);
      c.textContent = String(pc);
      c.classList.toggle('low', pc <= 10);
    }
  }

  step(dir) {
    if (dir === 'l' || dir === 'r') { this.page += dir === 'l' ? -1 : 1; this.render(); return; }
    // Up / down: first formation of the previous / next family.
    const fam = this.list[this.g].family;
    const n = this.list.length;
    let i = this.g;
    for (let k = 0; k < n; k++) { i = (i + (dir === 'u' ? -1 : 1) + n) % n; if (this.list[i].family !== fam) break; }
    if (dir === 'u') while (i > 0 && this.list[i - 1].family === this.list[i].family) i--;
    this.g = i; this.page = 0; this.render();
  }
}

// Play-call groups by type and by concept (Dec 2026, the owner's reference, our own grouping): next to the formation strip, so a
// call can be found by what it does. Trick plays and custom plays stay in their own groups.
const INSIDE = new Set(['Inside Zone', 'Power', 'Dive', 'Counter', 'Iso', 'Draw', 'Sneak']);
const OUTSIDE = new Set(['Outside Zone', 'Toss']);
export function offenseGroups(plays) {
  const pool = plays.filter((p) => !p.trick && !p.custom && !p.hail);
  const type = (p) => {
    if (p.type === 'run') {
      if (p.rpo || ['read', 'speed_option'].includes(p.run?.style) || /option|QB|RPO|Read/i.test(p.concept)) return 'Options & RPO';
      if (INSIDE.has(p.concept)) return 'Inside Runs';
      if (OUTSIDE.has(p.concept) || ['pitch', 'jet'].includes(p.run?.style)) return 'Outside Runs';
      return 'Inside Runs';
    }
    if (p.screen || /Screen/.test(p.concept)) return 'Screens';
    if (p.pa || p.boot) return 'Play Action';
    return (p.dropback ?? 5) <= 3 ? 'Quick Pass' : 'Dropback';
  };
  const out = [];
  for (const name of ['Quick Pass', 'Dropback', 'Play Action', 'Screens', 'Inside Runs', 'Outside Runs', 'Options & RPO']) {
    const ps = pool.filter((p) => type(p) === name);
    if (ps.length) out.push({ name, family: 'Play Type', plays: ps });
  }
  const by = new Map();
  for (const p of pool) if (p.type === 'pass' && !p.screen) { if (!by.has(p.concept)) by.set(p.concept, []); by.get(p.concept).push(p); }
  for (const [name, ps] of [...by].sort((a, b) => a[0].localeCompare(b[0]))) if (ps.length >= 3 && name !== 'Play Action') out.push({ name, family: 'Concept', plays: ps });
  return out;
}

/** The coverage shell a defense plays, read from its name and assignments (Cover 0 ... Cover 6, Prevent). */
export function shellName(p) {
  const n = p.name;
  if (/prevent/i.test(n)) return 'Prevent';
  if (/tampa/i.test(n)) return 'Tampa 2';
  if (/quarters|cover 4/i.test(n)) return 'Quarters';
  const m = n.match(/(?:cover|blitz|zone|pressure|fire)\s*([0-6])/i);
  if (m) return m[1] === '4' ? 'Quarters' : `Cover ${m[1]}`;
  const deep = Object.values(p.assign || {}).filter((a) => /^zone:deep/.test(a)).length;
  return p.coverage === 'man' ? (deep ? 'Cover 1' : 'Cover 0') : deep >= 3 ? 'Cover 3' : deep === 2 ? 'Cover 2' : 'Cover 3';
}
export function defenseGroups(plays) {
  const pool = plays.filter((p) => !p.custom);
  const rushers = (p) => Object.values(p.assign || {}).filter((a) => a === 'rush' || a === 'blitz' || a === 'contain').length;
  const type = (p) => (rushers(p) >= 5 || p.blitz) ? (p.coverage === 'man' ? 'Man Blitz' : 'Zone Blitz') : p.coverage === 'man' ? 'Man' : 'Zone';
  const out = [];
  for (const name of ['Zone', 'Man', 'Zone Blitz', 'Man Blitz']) {
    const ps = pool.filter((p) => type(p) === name);
    if (ps.length) out.push({ name, family: 'Play Type', plays: ps });
  }
  for (const name of ['Cover 0', 'Cover 1', 'Cover 2', 'Tampa 2', 'Cover 3', 'Quarters', 'Cover 6', 'Prevent']) {
    const ps = pool.filter((p) => shellName(p) === name);
    if (ps.length) out.push({ name, family: 'Coverage', plays: ps });
  }
  return out;
}

