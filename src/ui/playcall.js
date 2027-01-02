import { TOUCH } from '../input/touch.js';
import { el } from './nav.js';
import { starredIds, isStarred, toggleStar } from '../data/starred.js';
import { offenseArt, defenseArt, specialArt, formationDots } from './playart.js';
import { bookTabs, byKind, playerRows, keyPlayers, lineup, useOf, baseId, shortRows } from './playgroups.js';
import { listOffPlays, listDefPlays, getOffFormation, getDefFormation, getOffPlay, mirrorOffPlay, playFormation } from '../data/playbook.js';
import { suggestPlays, easyPlays, fgZone, fourthDecision } from '../ai/playcaller.js';
import { fgMake, convRate, puntResult } from '../game/winprob.js';
import { downText, yardLineText, MISS_WHY } from '../game/match.js';
import { fgDistance } from '../sim/kicking.js';
import { bothTriggers, personnelOf, DEF_CALL_T } from '../game/session.js';
import { pressureOf } from '../data/pressure.js';
import { RNG } from '../core/rng.js';
import { scenarioById } from '../game/scenarios.js';

const PICK = ['X', 'A', 'Y'];
const special = (p) => /^st_/.test(p.id);

/** 4th down: the coach's call ('go' | 'punt' | 'fg'). Space presses A = the middle card, so the sensible play sits there. */
export const fourthChoice = (m, team) => (m.phase === 'scrimmage' && m.down === 4 ? fourthDecision(m, team).choice : null);

/** The beginner's line over the three cards: what just happened, then what has to happen now. */
export function coachLine(m, last, team, offense) {
  const n = m.toGoShown, goal = m.firstYL >= 100 ? 'the end zone' : 'the yellow line', yds = m.toGoText === 'Inches' ? 'just inches' : `${n} ${n === 1 ? 'yard' : 'yards'}`;
  if (m.phase === 'try' && offense) return 'Touchdown! Kick for 1 point, or go for 2.';
  let was = '';
  if (last?.touchdown != null) was = last.touchdown === team ? 'Touchdown! ' : 'They scored. ';
  else if (last?.interception) was = offense ? 'You caught their pass! ' : 'They caught your pass. ';
  else if (last?.turnover) was = offense ? 'You took the ball away! ' : 'They got the ball from you. ';
  else if (offense && last?.offTeam === team && !last.kickType) {
    was = last.sack ? 'Your QB was tackled with the ball. Throw sooner. ' : last.incomplete ? (last.stats?.missWhy ? `Incomplete, ${MISS_WHY[last.stats.missWhy]}. ` : 'Nobody caught it, so no yards. ')
      : last.yards < 0.5 ? 'Stopped for no gain. ' : `You gained ${Math.round(last.yards)}. `;
  }
  if (!offense) return `${was}Stop them before ${goal}: try ${m.down} of 4, ${yds} to go. Your man has the ring.`;
  if (m.down === 4) return `${was}Last try: ${yds} to ${goal}. About ${Math.round(convRate(m.toGo, m.yardLine) * 100)}% make it.`;
  return `${was || (last ? '' : `You are the ${m.teams[team].name}. `)}Try ${m.down} of 4: ${yds} to ${goal}${last ? '' : '. The blue line is where you start'}.`;
}

/** Special-team ids for this spot: no field goal (real or faked) past the kicker's range, the coach's kick in the middle. */
export function specialIds(m, team, choice) {
  if (m.phase === 'try') return ['st_fg'];
  const dist = fgDistance(m.yardLine), reach = dist <= fgZone(m.teams[team], m, team).max;
  const ids = ['st_punt', ...(reach ? ['st_fg'] : []), 'st_fake_punt', 'st_fake_punt_pass', ...(reach && dist <= 55 ? ['st_fake_fg'] : []), 'st_kneel', 'st_spike'];
  const best = choice === 'punt' || choice === 'fg' ? `st_${choice}` : null;
  if (best && ids.includes(best)) { ids.splice(ids.indexOf(best), 1); ids.splice(1, 0, best); }
  return ids;
}

// The play call: tabs along the top (LB / RB), a list on the left (up / down), three play cards (left / right pages, X / A / Y
// picks). What each tab lists is playgroups.js. RT flips (offense) or shows the pressure (defense), View = timeout.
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
    if (session !== this.session) this.at = {}; // the row you were on in each tab, for this game
    this.session = session;
    this.fixedTeam = team;
    this.opts = opts;
    this.waiting = !!opts.waiting; // 2 players: the defense waits for the offense's call
    this.full = !!opts.full; // online: one player's panel on the whole screen (no split)
    if (!opts.full) { this.onTimeout = null; this.onNoHuddle = null; }
    this.key = this.situationKey(session);
    this.onPick = onPick;
    this.side = this.sideFor(session);
    this.flipped = false;
    this.pressure = false;
    this.lineups = new Map();
    this.tabs = this.buildTabs();
    this.t = 0;
    this.listEl = null;
    delete this.at.Suggested; // new suggestions every time: from the top
    // Beginners (Settings → Easy play menu): three plain-word cards first; LB / RB still reach every play.
    const easy = this.easy?.() && !opts.full && !session.playFilter && (session.match.phase === 'scrimmage' || (session.match.phase === 'try' && this.side === 'offense')) && !(!(this.side === 'offense') && session.ndDef);
    if (easy) this.tabs.unshift(this.easyTab());
    // On 4th down / kickoffs / tries, start on special teams.
    const m = session.match;
    const st = this.tabs.findIndex((t) => t.special);
    const goFor = this.side === 'offense' && fourthChoice(m, this.team) === 'go'; // going for it: open on the suggested plays
    if (st >= 0 && !goFor && !easy && (m.phase !== 'scrimmage' || (m.down === 4 && this.side === 'offense'))) { this.t = st; delete this.at[this.tabs[st].name]; }
    this.page = 0;
    // The second tap of a double tap (Start Practice) landed on a card and called it (phone tester, Dec 27).
    this.openedAt = performance.now();
    if (!this.tapGuard) this.root.addEventListener('click', this.tapGuard = (e) => { if (performance.now() - this.openedAt < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
    this.open = true;
    this.root.classList.remove('hidden');
    this.render();
  }

  hide() {
    this.open = false;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
    this.listEl = null;
    this.nav.clear();
  }

  /** The tabs for this call: { name, rows() }, plus `empty` (what to say when it lists nothing) and `special`. */
  buildTabs() {
    const s = this.session, m = s.match, off = this.side === 'offense';
    const keep = off ? s.playFilter : null; // skills drills you call yourself: only runs / only passes
    const kinds = (name, title, plays, more = {}) => ({ name, rows: () => byKind(title, plays()), ...more });
    if (off && !keep && m.phase === 'kickoff') return [kinds('Kickoff', 'Kickoff', () => ['st_squib', 'st_kickoff', 'st_onside'].map(getOffPlay), { special: true })];
    if (!off && s.ndDef && s.choice?.def) {
      // No-huddle: no substitutions, so only calls from the same defensive formation (personnel).
      const f = s.choice.def.formation;
      return [kinds('No huddle', getDefFormation(f).name, () => listDefPlays().filter((p) => p.formation === f))];
    }
    const all = off ? listOffPlays() : listDefPlays(), ok = (ps) => (keep ? ps.filter(keep) : ps);
    const sugg = ok(this.suggestions());
    // Games show a short book; practice (and Settings → Playbook in games) shows every play.
    const cut = s.practice || this.fullBook?.() ? (rows) => rows : (rows) => shortRows(rows, new Set(starredIds(this.side)));
    const tabs = [
      kinds('Suggested', 'All', () => sugg, { empty: 'Nothing to suggest here. Try another tab.' }),
      ...Object.entries(bookTabs(this.side, keep)).map(([name, rows]) => ({ name, rows: () => cut(rows()) })),
      kinds('Favorites', 'All', () => { const by = new Map(all.map((p) => [p.id, p])); return ok(starredIds(this.side).map((id) => by.get(id)).filter(Boolean)); },
        { empty: TOUCH ? 'No favorites yet. Tap the ☆ on a play to star it.' : 'No favorites yet. Hold <b class="btn LT">LT</b> and press a play\'s button to star it.' }),
      kinds('Recent', 'All', () => ok(((off ? s.recentOff : s.recentDef)?.[this.team] || []).filter((p) => p && !special(p))), { empty: 'The plays you call this game show up here.' }),
    ];
    if (off) tabs.splice(4, 0, { name: 'Player', rows: () => cut(playerRows(ok(all), (id) => this.lineupOf(id))) });
    if (all.some((p) => p.custom)) tabs.push(kinds('My Plays', 'All', () => ok(all.filter((p) => p.custom)), { empty: 'None of your plays fit this drill.' }));
    if (off && !keep) {
      const ids = specialIds(m, this.team, fourthChoice(m, this.team));
      tabs.push(kinds(m.phase === 'try' ? 'Extra Point' : 'Special Teams', 'All', () => ids.map(getOffPlay), { special: true }));
    }
    return tabs;
  }

  easyTab() {
    const s = this.session, m = s.match, picks = easyPlays(m, this.team, this.rng).filter((x) => x[0]);
    const pat = m.phase === 'try' && this.side === 'offense'; // the other two cards go for two: they say so
    if (pat) for (const x of picks) { x[1] = `2 points: ${x[1].toLowerCase()}`; x[2] = 'Go for two'; }
    const kick = pat ? 'fg' : this.side === 'offense' && fourthChoice(m, this.team);
    // 4th down and the coach would kick: the kick takes the middle card, Space.
    if (kick === 'punt') picks.splice(1, 1, [getOffPlay('st_punt'), 'Punt', 'Kick it away']);
    if (kick === 'fg') picks.splice(1, 1, [getOffPlay('st_fg'), pat ? 'Extra point' : 'Field goal', `Kick for ${pat ? '1 point' : '3 points'}`]);
    const plays = picks.map((x) => x[0]), pick = this.side === 'offense' && !kick?.match(/punt|fg/) && m.toGo <= 3 ? 0 : 1;
    const note = coachLine(m, s.lastPlay, this.team, this.side === 'offense');
    return { name: 'Easy', pick: plays[pick]?.id, plain: new Map(picks.map(([p, ...words]) => [p.id, words])), rows: () => [{ name: 'All', title: 'Pick one', note, plays }] };
  }

  /** Who lines up where in a formation: { slot: roster player }, worked out once per call. */
  lineupOf(id) {
    if (!this.lineups.has(id)) {
      const s = this.session, f = this.side === 'offense' ? getOffFormation(id) : getDefFormation(id);
      this.lineups.set(id, lineup(s.teams[this.team], this.side, f, s.outOf(this.team), s.match));
    }
    return this.lineups.get(id);
  }

  suggestions() {
    const s = this.session;
    return suggestPlays(s.match, this.team, this.rng, { stats: this.stats, offPlay: s.twoPlayer ? s.choice?.off : null, keep: s.playFilter });
  }

  get tab() { return this.tabs[this.t]; }
  get rows() { return (this.tab.list ||= this.tab.rows()); }
  get r() { return Math.max(0, Math.min(this.rows.length - 1, this.at[this.tab.name] ?? 0)); }
  set r(v) { this.at[this.tab.name] = v; }
  get row() { return this.rows[this.r] || { name: 'All', plays: [] }; }
  /** Split screen (2 players on this computer): half the height, no header or hints. */
  get split() { return this.fixedTeam !== null && !this.full; }

  goTab(t) { const n = this.tabs.length; this.t = (t + n) % n; this.page = 0; this.listEl = null; this.render(); }
  goRow(r) { const n = this.rows.length; if (!n) return; this.r = (r + n) % n; this.page = 0; this.render(); }
  goPage(d) { this.page += d; this.render(); }
  /** The first row under the next (or this / the previous) heading. */
  goHead(d) {
    const rows = this.rows, starts = rows.map((_, i) => i).filter((i) => !i || rows[i].head !== rows[i - 1].head);
    if (starts.length < 2) return;
    const k = starts.findLastIndex((i) => i <= this.r);
    this.goRow(starts[d < 0 && this.r > starts[k] ? k : (k + d + starts.length) % starts.length]);
  }

  /** Where the panel sits and how big the cards are (reading the page's layout is slow, so once per call or tab). */
  measure() {
    // Sit on whichever scorebug is up (--bug). The everyday bar's logos stick out of it, so that one is measured by itself.
    this.hud?.placeTd?.(this.root);
    const bar = document.querySelector('#scorebug:not(.hidden) .sb3, #scorebug.pkg-bug:not(.hidden) > *')?.getBoundingClientRect();
    // (the bar is not up yet on a game's very first call: leave its room anyway, or the cards cover the score)
    this.root.style.setProperty('--bug', bar?.height ? `${Math.round(window.innerHeight - bar.top)}px` : '58px');
    // Card size: what the window leaves next to the list, and under the quick-start card when it's up.
    const W = this.root.clientWidth || window.innerWidth, H = window.innerHeight || 720;
    const listW = Math.round(Math.max(210, Math.min(380, W * 0.2)));
    const bug = parseFloat(this.root.style.getPropertyValue('--bug')) || 58;
    const qs = document.getElementById('quickstart')?.getBoundingClientRect().bottom || 0;
    const room = this.split ? H / 2 - bug - 124 - (this.side === 'defense' ? 40 : 0) : H - bug - Math.max(qs + 8, H * 0.3) - 216;
    const cw = Math.max(130, Math.min(560, Math.floor((W - 100 - listW - 32) / 3)));
    const ch = Math.round(Math.max(64, Math.min(cw * 0.46, room)));
    this.size = { listW, cw, ch, W: window.innerWidth, H: window.innerHeight };
  }

  render() {
    const s = this.session, m = s.match, split = this.split;
    this.root.classList.toggle('pc-split', split);
    this.nav.clear();
    const fresh = !this.listEl?.isConnected; // a new call or tab; otherwise the list stays and only the cards change
    if (fresh) this.measure();
    if (this.waiting) {
      // 2 players: the offense calls first; the defense then sees its personnel (not the play) and gets DEF_CALL_T seconds.
      const situation = m.phase === 'scrimmage' ? `${downText(m)} · ${yardLineText(m)}` : downText(m);
      this.root.replaceChildren(el('div.pc-wait', {},
        el('div.pc-wait-t', { text: 'WAITING FOR THE OFFENSE' }),
        el('div.pc-wait-s', { text: `${(m.teams[this.team]?.abbr || '')} DEFENSE · ${situation}`.toUpperCase() }),
        el('div.pc-wait-h', { text: `Then you'll see their personnel and have ${DEF_CALL_T} seconds to call your play.` })));
      return;
    }
    // 2 players, defense: what the offense put on the field (never the play) and the call clock.
    let scout = null;
    if (this.side === 'defense' && s.twoPlayer && s.choice?.off) {
      scout = el('div.pc-scout', {}, el('span.pc-scout-k', { text: s.ndDef ? 'NO HUDDLE · SAME PERSONNEL' : 'OFFENSE' }),
        el('span.pc-scout-v', { text: personnelOf(s.choice.off)?.text || '' }), el('span.pc-scout-c#pc-defclock', { text: '' }));
    }
    const row = this.row, pages = Math.max(1, Math.ceil(row.plays.length / 3));
    this.page = (this.page % pages + pages) % pages;
    this.shown = row.plays.slice(this.page * 3, this.page * 3 + 3);
    this.focus = 0;

    const { listW, cw, ch } = this.size;
    this.cards = this.shown.map((p, i) => this.playCard(p, i, cw, ch));

    this.root.classList.toggle('pc-easy', !!this.tab.plain);
    const tabs = (this.tab.plain ? this.tabs.slice(0, 2) : this.tabs).map((t, i) => el(`div.pc2-tab${i === this.t ? '.on' : ''}`, { text: this.tab.plain && i ? 'All plays' : t.name, onclick: () => this.goTab(i) }));
    const pager = el('div.pc2-pager', {}, pages > 1 ? [el('i', { text: '◀︎', onclick: () => this.goPage(-1) }), `${this.page + 1} / ${pages}`, el('i', { text: '▶︎', onclick: () => this.goPage(1) })] : '');
    this.headEl = split ? null : this.header();
    const main = el('div.pc2-main', { style: { minHeight: `${ch + (split ? 52 : 126)}px` } }, this.headEl,
      this.cards.length ? el('div.pc2-cards', {}, this.cards) : el('div.pc2-empty', { html: this.tab.empty || '' }));
    const help = split ? null : this.hints();
    if (!fresh) {
      // Laying out the list's 420 rows again on every step was the slow part.
      this.els.main.replaceWith(main); this.els.pager.replaceWith(pager); this.els.help?.replaceWith(help);
    } else {
      this.listEl = this.buildList();
      this.root.replaceChildren(...[scout,
        el('div.pc2-strip', {}, el('b.btn.LB', { text: 'LB' }), el('div.pc2-tabs', {}, tabs), el('b.btn.RB', { text: 'RB' }), pager),
        el('div.pc2-body', {}, el('div.pc2-rail', { text: 'SELECT A PLAY' }), el('div.pc2-side', { style: { width: listW + 'px' } }, this.listEl), main),
        help].filter(Boolean));
      this.root.querySelector('.pc2-tab.on').scrollIntoView?.({ inline: 'center', block: 'nearest' });
    }
    this.els = { main, pager, help };
    for (const n of this.listEl.children) if (n.row !== undefined) n.classList.toggle('on', n.row === this.r);
    this.listEl.querySelector('.on')?.scrollIntoView?.({ block: this.r ? 'nearest' : 'end' });
  }

  /** The whole list of this tab, built once per tab (Formation has 420 rows); render() only moves the highlight. */
  buildList() {
    const mine = this.stats, total = Object.values(mine).reduce((t, x) => t + x.n, 0);
    const out = [];
    this.rows.forEach((row, i) => {
      if (row.head && row.head !== this.rows[i - 1]?.head) out.push(el('div.pc2-lhead', { text: row.head }));
      const use = useOf(row.plays, mine, total);
      const line = el('div.pc2-row', { onclick: () => this.goRow(i) },
        el('span.pc2-rname', {}, row.name, row.sub ? el('small', { text: row.sub }) : null),
        use ? el('span.pc2-ruse', {}, el('b', { text: `${Math.round(use.share * 100)}%` }), ` ${use.avg.toFixed(1)} YDS`) : null,
        el('span.pc2-rn', { text: row.plays.length }));
      line.row = i;
      out.push(line);
    });
    return el('div.pc2-list', {}, out);
  }

  get stats() { return this.session.callStats?.[`${this.team}:${this.side}`] || {}; }
  /** The play as this card runs it (flipped or not). */
  played(p) { return this.side === 'offense' && this.flipped && !special(p) ? mirrorOffPlay(p) : p; }

  /** Over the cards: what the list row is, the pointed-at card's formation (the first one's otherwise) as numbered dots, and the men these plays are for. */
  header() {
    const { row, side } = this, n = row.plays.length, p0 = this.shown[this.focus];
    const p = p0 && this.played(p0), off = side === 'offense';
    const f = p && !special(p) ? (off ? playFormation(p) : getDefFormation(p.formation)) : null;
    const at = f ? this.lineupOf(p.formation) : null;
    const men = keyPlayers(side, this.shown, (id) => this.lineupOf(id));
    const title = row.title || (row.name === 'All' ? this.tab.name : row.name), form = f?.name.replace(' (Flip)', '');
    return el('div.pc2-head', {},
      el('div.pc2-title', {}, el('b', { text: title }), el('span', { text: (this.session.scenario && `Goal: ${scenarioById(this.session.scenario.id).desc}`) || row.note || `${n} ${n === 1 ? 'PLAY' : 'PLAYS'}${this.fourthOdds()}` })),
      row.note ? null : f ? el('div.pc2-form', {}, el('span', { html: formationDots(f, at, keyPlayers(side, [p], (id) => this.lineupOf(id)), !off) }), form === title ? null : el('small', { text: form })) : el('i'),
      this.opts.onSkipDefense && !off ? el('button.pc2-skip', { onclick: () => this.opts.onSkipDefense() }, el('b', { text: 'SKIP TO MY OFFENSE' })) : men.length && !row.note ? el('div.pc2-men', {}, el('small', { text: 'KEY PLAYERS' }), el('div', {}, men.map((x, i) => el('span.pc2-man', {}, i ? null : el('i', { text: '★' }), el('b', { text: `#${x.number}` }), `${x.first[0]}. ${x.last}`, el('em', { text: x.ovr }))))) : null);
  }

  hints() {
    const s = this.session, m = s.match, off = this.side === 'offense';
    const b = (...k) => k.map((x) => `<b class="btn ${x}">${x}</b>`).join('');
    const plays = this.shown.some((p) => !special(p)); // kicks can't be starred or flipped
    const parts = [this.tabs.length > 1 && `${b('LB')}/${b('RB')} tab`, this.rows.length > 1 && '▲▼ list',
      this.rows.some((r) => r.head) && `${b('LT')}+▲▼ next group`, this.row.plays.length > 3 && '◀︎▶︎ more plays', `${b(...PICK)} call play`,
      plays && `${b('LT')}+${b('A')} star`, plays && (off ? `${b('RT')} flip${this.flipped ? ' (on)' : ''}` : `hold ${b('RT')} pressure`)].filter(Boolean);
    if (off && s.lastOffPlay && m.phase === 'scrimmage' && !m.justWarned) {
      parts.push('<b class="btn L3 LS">LS</b> no huddle');
      if (TOUCH && !s.practice && !s.online) parts.push('<b class="btn RS">RS</b> spike'); // a phone has no B to hit in the second before this screen
    }
    if (m.timeouts[this.team] > 0 && m.phase !== 'kickoff' && !s.practice) parts.push(`<b class="btn view">View</b> timeout (${m.timeouts[this.team]})`);
    // Easy play calling on a computer shows the one key that matters; the rest still work.
    if (this.tab.plain && !TOUCH) parts.splice(0, parts.length, `${b(...PICK)} call play`);
    return el('div.pc2-help', { html: parts.map((t) => `<span>${t}</span>`).join('') });
  }

  playCard(p0, i, cw, ch) {
    const p = this.played(p0), off = this.side === 'offense', st = special(p), btn = this.shown.length === 1 ? 'A' : PICK[i];
    const art = st && !p.fake ? specialArt(p.name, cw, ch, true) : off ? offenseArt(p, cw, ch, true) : defenseArt(p, cw, ch, true, !!this.pressure);
    const kind = !off ? (p.coverage === 'man' ? 'MAN' : 'ZONE') : p.type === 'pass' ? 'PASS' : p.type === 'run' ? 'RUN' : 'KICK';
    const use = useOf([p0], this.stats);
    const words = this.tab.plain?.get(p0.id);
    const sub = (words && ((st && this.risk(p)) || words[1])) || (off && this.risk(p)) || (st ? 'Special teams' : (off ? getOffFormation(p.formation) : getDefFormation(p.formation)).name);
    const on = isStarred(this.side, baseId(p0));
    const card = el(`div.pc2-card${this.tab.pick === p0.id ? '.pick' : ''}`, { style: { width: cw + 'px' } },
      el('div.pc2-art', {}, art, this.pressure && !off && !st ? el('div.pc2-pressure', { text: pressureOf(p).label }) : null,),
      el('div.pc2-label', {}, el(`b.btn.${btn}`, { text: btn }), el('div.pc2-txt', {}, el('div.pc2-name', { text: words?.[0] || (p.id === 'st_fg' && this.session.match.phase === 'try' ? 'Extra point' : p.name) }), 
        el('div.pc2-sub', {}, el(`b.pc2-kind.${kind.toLowerCase()}`, { text: kind }), el('span', { text: sub }), use ? el('i', { text: `${use.n}× · ${use.avg.toFixed(1)} YDS` }) : null)),
        st ? null : el(`span.pc2-star${on ? '.on' : ''}`, { text: on ? '★' : '☆', title: 'Favorite', role: 'button', 'aria-label': 'Favorite', 'aria-pressed': String(!!on), onclick: (e) => { e.stopPropagation(); this.star(p0); } })));
    card.activate = () => { const cb = this.onPick; this.hide(); cb(p); };
    card.onclick = card.activate;
    card.onmouseenter = () => { if (this.focus === i || !this.headEl) return; this.focus = i; const h = this.header(); this.headEl.replaceWith(h); this.headEl = h; };
    return card;
  }

  fourthOdds() {
    const m = this.session.match;
    if (this.side !== 'offense' || m.down !== 4 || m.phase !== 'scrimmage') return '';
    return ` · 4th down: about ${Math.round(convRate(m.toGo, m.yardLine) * 100)}% make ${m.toGoText === 'Inches' ? 'the inches' : `the ${m.toGoShown} ${m.toGoShown === 1 ? 'yard' : 'yards'}`}`;
  }

  /** What a kick (or a fake) costs you: its distance and chance, or where a punt leaves them. */
  risk(p) {
    const m = this.session.match, yl = m.yardLine;
    if (p.id === 'st_fg') {
      const d = fgDistance(m.phase === 'try' ? 85 : yl);
      return `${d} yd kick · ${Math.round(fgMake(d, fgZone(m.teams[this.team], m, this.team).comfort) * 100)}% good`;
    }
    if (m.phase !== 'scrimmage') return null;
    if (p.id === 'st_punt') return `They start near their ${Math.round(puntResult(yl))}`;
    return p.fake ? 'Trick play, risky' : null; // 4th down's odds are the same for every play: the header says them once
  }

  /** Star or unstar a play (the Favorites tab). */
  star(p) {
    if (special(p)) return;
    this.hud?.note?.(toggleStar(this.side, baseId(p)) ? 'PLAY STARRED' : 'STAR REMOVED', this.team);
    const fav = this.tabs.find((t) => t.name === 'Favorites');
    if (fav) fav.list = null;
    if (this.tab === fav) this.listEl = null;
    this.render();
  }

  /** Per frame while open: tabs, list, paging, X/A/Y calls, flip, no huddle, timeout. */
  update(f, dt) {
    if (!this.open) return;
    if (this.waiting) return; // nothing to pick yet (main.js reopens the panel once the offense has called)
    const dc = this.root.querySelector('#pc-defclock');
    if (dc) { const v = this.session.defClock; dc.textContent = v != null ? `:${String(Math.max(0, Math.ceil(v))).padStart(2, '0')}` : ''; dc.classList.toggle('low', v != null && v <= 5); }
    // The situation changed underneath us (e.g. a penalty or timeout re-opened the call): rebuild.
    if (this.situationKey(this.session) !== this.key) { this.show(this.session, this.onPick, this.fixedTeam, this.opts); return; }
    if (window.innerWidth !== this.size.W || window.innerHeight !== this.size.H) { this.listEl = null; this.render(); }
    if (f.pressed.LB || f.pressed.RB) { this.goTab(this.t + (f.pressed.LB ? -1 : 1)); return; }
    const lt = f.down?.LT || f.lt > 0.6;
    // Stick / d-pad with repeat (a long hold runs faster: 420 formations): up / down the list, left / right the pages.
    let dir = null;
    if (f.down.Left || f.lx < -0.6) dir = 'l'; else if (f.down.Right || f.lx > 0.6) dir = 'r';
    else if (f.down.Up || f.ly < -0.6) dir = 'u'; else if (f.down.Down || f.ly > 0.6) dir = 'd';
    if (dir !== this.held) { this.held = dir; this.repT = 0.38; this.reps = 0; if (dir) this.step(dir, lt); }
    else if (dir && (this.repT -= dt) <= 0) { this.repT = ++this.reps > 8 && !lt ? 0.06 : 0.14; this.step(dir, lt); }
    for (const [i, b] of PICK.entries()) {
      if (!(f.pressed[b] || (b === 'X' && this.cards?.length === 1 && f.pressed.A)) || !this.cards?.[i]) continue;
      if (lt) this.star(this.shown[i]); else this.cards[i].activate(); // LT + X / A / Y: star that play
      return;
    }
    if (f.pressed.View || bothTriggers(f)) { this.rtHeld = true; if (this.onTimeout) this.onTimeout(this.team); else this.session.callTimeout(this.team); this.render(); return; }
    const rt = f.rt > 0.6;
    if (rt && !this.rtHeld && this.side === 'offense' && !f.down?.LT) { this.flipped = !this.flipped; this.render(); } // LT held: that's the timeout combo
    // Defense: hold RT = show each card's pressure (rushers / blitzers bold red, drops faded); release = the normal diagram.
    if (this.side === 'defense') {
      const want = rt && !lt;
      if (want !== !!this.pressure) { this.pressure = want; this.render(); }
    }
    this.rtHeld = rt;
    if (f.pressed.LS && this.side === 'offense' && this.onNoHuddle) {
      // Online: the no-huddle goes out as a command (both computers run it on the same tick).
      const s = this.session;
      if (s.lastOffPlay && s.match.phase === 'scrimmage' && !s.match.justWarned) { this.onNoHuddle(); this.hide(); }
      return;
    }
    if (TOUCH && f.pressed.RS && this.side === 'offense') {
      const s = this.session;
      if (s.lastOffPlay && s.match.phase === 'scrimmage' && !s.match.justWarned && !s.practice && !s.online) { s.quick = { kind: 'spike' }; s.applyQuick(); this.hud?.note?.('SPIKE', s.match.possession); this.hide(); }
      return;
    }
    if (f.pressed.LS && this.side === 'offense' && this.session.noHuddle()) { this.hud?.note?.('NO HUDDLE', this.session.match.possession); this.hide(); }
  }

  step(dir, lt) {
    const d = dir === 'l' || dir === 'u' ? -1 : 1;
    if (dir === 'l' || dir === 'r') this.goPage(d); else if (lt) this.goHead(d); else this.goRow(this.r + d);
  }
}
