import { runnerOut } from '../sim/human.js';
import { scenarioById } from '../game/scenarios.js';
import { bestRush } from '../sim/blocking.js';
import { faceImg } from './faces.js';
import { fgDistance } from '../sim/kicking.js';
import { drillDef } from '../game/drills.js';
import { crowdNoise } from '../game/penalties.js';
import { TOUCH } from '../input/touch.js';
import { keyHelp, keysFor, mouseMode, padText } from '../input/keyboard.js';
import { REC_COLORS } from '../input/touch.js';
import { logoDataURL, logoTop } from '../render/logo.js';
import { LEAGUE } from '../data/leagueInfo.js';
import { downText, clockText } from '../game/match.js';
import { clamp } from '../core/math.js';
const CM_SPAN = 0.45, CM_LATE = 0.07; // UB8: the catch bar shows from 0.45 s before the ball arrives (the 'good' grade) to a 0.07 s late tail
import { METER } from '../sim/kicking.js';
import { TRAITS } from '../data/traits.js';
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const ICON_COLORS = { A: '#3fbf3f', B: '#e0403a', X: '#3a7be0', Y: '#e8c32c', RB: '#9aa0a8' };
const Q = ['', '1st', '2nd', '3rd', '4th', 'OT'];

/** In-game overlays: score bug, banners, penalty flags, ticker, receiver icons, kick meter, help, FPS. */
/** A stat both teams have, picked by how many plays have been run (the scorebug's between-play comparison). */
// Kick meter (the user's reference video): a "J" bar beside the ball: a flat run along the turf from the start (where the
// accuracy press belongs), bending up into a short vertical end (full power, a red cap). Blue to cyan along its length; a white
// needle rides it up for power and back down for accuracy. u = 0..1 along the bar.
// Shape from the owner's kickoff-meter picture: a fat band, a short flat run, a long sweep (a quarter ellipse) into a short upright end.
const JW = 32, JL = 92, JRX = 136, JRY = 104, JV = 30;
const J = `M 0 0 H ${JL} A ${JRX} ${JRY} 0 0 0 ${JL + JRX} ${-JRY} V ${-JRY - JV}`;
// Arc-length table along the bar (the ellipse has no closed form): [x, y, cumulative length].
const JLUT = (() => {
  const pts = [[0, 0], [JL, 0]];
  for (let i = 1; i <= 120; i++) { const a = (i / 120) * Math.PI / 2; pts.push([JL + Math.sin(a) * JRX, -JRY + Math.cos(a) * JRY]); }
  pts.push([JL + JRX, -JRY - JV]);
  let d = 0; return pts.map((q, i) => { if (i) d += Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]); return [q[0], q[1], d]; });
})();
const JT = JLUT[JLUT.length - 1][2];
/** Point and unit tangent at u along the bar. */
function jPt(u) {
  const d = Math.max(0, Math.min(1, u)) * JT;
  let i = 1; while (i < JLUT.length - 1 && JLUT[i][2] < d) i++;
  const [x0, y0, d0] = JLUT[i - 1], [x1, y1, d1] = JLUT[i], L = d1 - d0 || 1, k = (d - d0) / L;
  return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, tx: (x1 - x0) / L, ty: (y1 - y0) / L };
}
const meterU = (v) => (v - METER.floor) / (METER.top - METER.floor);
/** A line across the bar at u (half-length h). */
function setTick(el, u, h) { const p = jPt(u); const nx = -p.ty, ny = p.tx; el.setAttribute('x1', p.x - nx * h); el.setAttribute('y1', p.y - ny * h); el.setAttribute('x2', p.x + nx * h); el.setAttribute('y2', p.y + ny * h); }
/** Move a group to u, `off` across the bar (+ = the outside: right of the upright end, below the flat run). */
function setAt(el, u, off = 0) { const p = jPt(u); el.setAttribute('transform', `translate(${p.x - p.ty * off} ${p.y + p.tx * off})`); }

function bugStat(m) {
  const S = m.stats?.team; if (!S) return null;
  const opts = [['TOTAL YARDS', (x) => Math.round(x.yards)], ['FIRST DOWNS', (x) => x.firstDowns], ['3RD DOWN', (x) => `${x.thirdConv}/${x.thirdAtt}`],
    ['PASSING YARDS', (x) => Math.round(x.passYds)], ['RUSHING YARDS', (x) => Math.round(x.rushYds)], ['TURNOVERS', (x) => x.turnovers],
    ['SACKS ALLOWED', (x) => x.sacks], ['PENALTIES', (x) => `${x.penalties}-${x.penYds}`]];
  const o = opts[Math.floor(m.playLog.length / 3) % opts.length];
  return { label: o[0], v: [o[1](S[0]), o[1](S[1])] };
}

/** Milestone watch: players closing in on a big game (300 passing, 100 rushing / receiving, 3 TDs, 2 sacks). */
const MILESTONES = [['PASSING YARDS', (s) => s.passYds, 300, 0.5], ['RUSHING YARDS', (s) => s.rushYds, 100, 0.5], ['RECEIVING YARDS', (s) => s.recYds, 100, 0.5],
  ['TOUCHDOWNS', (s) => (s.passTD || 0) + (s.rushTD || 0) + (s.recTD || 0), 3, 0.6], ['SACKS', (s) => s.sacks, 2, 0.5]];
function milestone(m) {
  const list = [];
  for (const s of Object.values(m.stats?.players || {})) {
    for (const [label, f, goal, from] of MILESTONES) {
      const v = Math.round(f(s) || 0);
      if (v >= goal * from && v < goal) {
        const p = m.teams[s.team]?.roster.find((x) => x.id === s.rid);
        if (p) list.push({ label, v, goal, team: s.team, name: `${p.first[0]}. ${p.last}`, pos: p.pos, k: v / goal });
      }
    }
  }
  list.sort((a, b) => b.k - a.k);
  return list.length ? list[Math.floor(m.playLog.length / 4) % list.length] : null;
}

/**
 * The prime-time scorebugs (the user's reference pictures; our own slot marks, no real broadcasters' names or logos). Type is
 * Oswald (big numbers, team letters) and Saira Condensed (everything else); sizes are in vw, authored for a 1280-wide screen.
 *   box    - Sunday night and the big games: two framed team panels (logo, timeout dots, letters, score in a team-color box)
 *            around a framed center (possession arrow + down & distance over quarter / clock / play clock / spot).
 *   slim   - Monday night: one full-width bar, the slot mark in neon outline, team-color bands holding logo / record / letters,
 *            hatched slanted score panels around a possession wedge in the team-with-the-ball's color, then the situation.
 *   shield - Thursday night (also openers, international): solid team-color logo panels at the ends, letters / record and big
 *            scores either side of a metal shield, the situation on a black strip underneath, and the passer's line on a tab.
 */
function primeBug(lay, pk, { m, recs, flag, stat, note, blink, hasBall, logo, strips = { L: '', R: '' } }) {
  const T = m.teams, tc = (i) => `--tc:${T[i].colors.primary};--tc2:${T[i].colors.secondary}`;
  const ORD = ['', 'ST', 'ND', 'RD', 'TH'];
  const q = m.over ? 'FINAL' : m.quarter > 4 ? 'OT' : `${m.quarter}<i>${ORD[m.quarter]}</i>`;
  const clk = m.over ? '' : clockText(m.clock);
  const pc = m.over || m.phase !== 'scrimmage' ? '' : `:${String(Math.ceil(m.playClock)).padStart(2, '0')}`;
  const low = m.playClock <= 10 ? ' low' : '';
  // The spot: the yard line, the arrow pointing up in your own half and down in the other team's.
  const yl = m.yardLine, own = yl < 50;
  const spot = m.phase === 'scrimmage' && !m.over ? `<span class="pk-tri">${own ? '▲' : '▼'}</span>${Math.round(own ? yl : 100 - yl)}` : '';
  const goal = m.phase === 'scrimmage' && m.toGo >= 100 - m.yardLine - 0.01;
  const dd = m.over ? 'FINAL' : flag ? '<b class="pk-flag">FLAG</b>' : note ? `<b class="pk-note" style="--tc:${m.teams[note.team].colors.primary}">${note.text}</b>` : stat ? `<span class="pk-stat">${stat.label} <b>${stat.v[1]}</b>-<b>${stat.v[0]}</b></span>`
    : m.measuring ? 'MEASURING' : m.phase === 'scrimmage' ? `${m.down}<i>${ORD[m.down]}</i> &amp; ${goal ? 'GOAL' : m.toGoText.toUpperCase()}` : m.phase === 'try' ? (m.twoPt ? '2-PT TRY' : 'PAT') : 'KICKOFF';
  const tos = (i, cls) => `<span class="${cls}">${[0, 1, 2].map((k) => `<i class="${k < m.timeouts[i] ? 'on' : blink === i && k === m.timeouts[i] ? 'used' : ''}"></i>`).join('')}</span>`;
  const img = (i) => `<img src="${logo(i)}" alt=""/>`;
  const rec = (i) => `(${recs[i].replace('-', ' - ')})`;
  const words = pk.label.split(' ');
  const mark = pk.mark || words.map((w) => w[0]).join('').slice(0, 3);
  const ball = hasBall(1) ? 1 : hasBall(0) ? 0 : -1;
  if (lay === 'box') {
    const side = (i, right) => `<div class="bx-team${right ? ' right' : ''}" style="${tc(i)}"><div class="bx-logo">${img(i)}</div>
      ${tos(i, 'bx-to')}<b class="bx-ab">${T[i].abbr}</b><div class="bx-sc">${m.score[i]}</div></div>`;
    return `<div class="pk pk-box" style="--pk:${pk.color}">${strips.L}${side(1, false)}
      <div class="bx-mid"><div class="bx-dd">${ball >= 0 ? `<span class="bx-arrow">${ball === 1 ? '◀︎' : '▶︎'}</span>` : ''}<span>${dd}</span></div>
      <div class="bx-row"><span class="bx-q">${q}</span><b>${clk}</b><span class="bx-pc${low}">${pc}</span><span>${spot}</span></div></div>${side(0, true)}${strips.R}</div>`;
  }
  if (lay === 'slim') {
    const band = (i, right) => `<div class="sl-band${right ? ' right' : ''}" style="${tc(i)}"><div class="sl-logo">${img(i)}</div>
      <span class="sl-rec"><small>${rec(i)}</small>${tos(i, 'sl-to')}</span><b class="sl-ab">${T[i].abbr}</b></div>`;
    return `<div class="pk pk-slim" style="--pk:${pk.color}"><div class="sl-mark">${mark}</div>${strips.L}${band(1, false)}
      <div class="sl-sc"><b>${m.score[1]}</b></div><div class="sl-pos"${ball >= 0 ? ` style="${tc(ball)}"` : ''}>${ball === 1 ? '◀︎' : ball === 0 ? '▶︎' : ''}</div><div class="sl-sc right"><b>${m.score[0]}</b></div>
      ${band(0, true)}${strips.R}<div class="sl-clock"><span class="sl-q">${q}</span><b>${clk}</b>${pc ? `<span class="sl-pc${low}">${pc}</span>` : ''}</div>
      <div class="sl-cut"></div><div class="sl-dd">${dd}</div><div class="sl-cut"></div><div class="sl-spot">${spot}</div></div>`;
  }
  const end = (i, right) => `<div class="sh-end${right ? ' right' : ''}" style="${tc(i)}"><div class="sh-logo">${img(i)}</div>${tos(i, 'sh-to')}</div>`;
  const half = (i, right) => `<div class="sh-half${right ? ' right' : ''}" style="${tc(i)}"><div class="sh-ab"><b>${ball === i && !right ? '<i>➤</i>' : ''}${T[i].abbr}</b><small>${rec(i)}</small></div><b class="sh-sc">${m.score[i]}</b></div>`;
  const shield = `<div class="sh-shield"><svg viewBox="0 0 80 92"><defs><linearGradient id="shm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3f4f6"/><stop offset="0.48" stop-color="#a9adb5"/><stop offset="0.55" stop-color="#dfe1e5"/><stop offset="1" stop-color="#7f848d"/></linearGradient></defs>
    <path d="M40 2 L76 12 L76 56 Q72 76 40 90 Q8 76 4 56 L4 12 Z" fill="url(#shm)" stroke="#4d5159" stroke-width="2.5"/>
    <text x="40" y="20" text-anchor="middle" font-family="Saira Condensed, sans-serif" font-weight="700" font-size="7.5" fill="#33363c" letter-spacing="0.5">GRIDIRON</text>
    <text x="40" y="66" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="700" font-size="40" fill="#15171b" textLength="${mark.length > 2 ? 56 : 42}" lengthAdjust="spacingAndGlyphs">${mark}</text></svg></div>`;
  return `<div class="pk pk-shield" style="--pk:${pk.color}">${strips.L}${end(1, false)}<div class="sh-mid"><div class="sh-top">${half(1, false)}${shield}${half(0, true)}</div>
    <div class="sh-row"><span class="sh-dd">${dd}</span><span class="sh-q">${q}</span><b>${clk}</b><span class="sh-pc${low}">${pc}</span><span class="sh-spot">${spot}</span></div></div>${end(0, true)}${strips.R}</div>`;
}

/**
 * Stat strips on top of the scorebug (UPDATE 5.6, the user's Scorebugs slides + note: "not just for passers, what used to pop
 * up in the top left, in a nicer place, symmetrical, team colors"). Each team gets at most one strip, over its own end of the
 * bug: the away team's starts at the left edge of its panel, the home team's ends at the right edge of its panel. After a play:
 * that team's line from the post-play stat lines (what the old top-left card showed: the runner, receiver, passer, tackler);
 * between plays otherwise: the offense's passer once he has thrown ("First Last 24/35 276 YDS 3 TD 1 INT"). Never in a live play.
 */
function bugStrips(m, state, post) {
  const none = { L: '', R: '', key: '' };
  if (m.over || state === 'live' || !post) return none;
  // UPDATE 5.7: every line of the play shows (stacked over that team's end), not just one; nothing between plays otherwise.
  const lines = [[], []];
  for (const l of post) if (lines[l.team].length < 3) lines[l.team].push([l.name.toUpperCase(), l.line.replace(/ · /g, '   ')]);
  const strip = (team, right) => {
    if (!lines[team].length) return '';
    const c = m.teams[team].colors;
    const rows = lines[team].map(([n, t]) => `<span class="bug-pass${right ? ' right' : ''}" style="--tc:${c.primary};--tc2:${c.secondary}"><b>${n}</b>${t}</span>`).join('');
    return `<span class="bug-anchor${right ? ' right' : ''}"><span class="bug-stack${right ? ' right' : ''}">${rows}</span></span>`;
  };
  return { L: strip(1, false), R: strip(0, true), key: lines.map((ls) => ls.map((l) => l.join(' ')).join(',')).join('|') };
}

/** ": the 12 (48 yd)", ": out at the 9 (50 yd)" or ": end zone (66 yd)" for the spot a human's punt / kickoff is aimed at. */
const spotText = (sim) => {
  const s = sim.kickSpot, f = sim.kickFrom; if (!s || !f) return '';
  const yl = Math.round(50 - s.x * sim.dir), far = Math.round(Math.hypot(s.x - (sim.offPlay.type === 'kickoff' ? f.x : sim.losX), s.z));
  return `: <b>${yl <= 0 ? 'end zone' : `${Math.abs(s.z) > 26.6 ? 'out at ' : ''}the ${yl > 50 ? `own ${100 - yl}` : yl}`} (${far} yd)</b>`;
};
const lastName = (p) => (p.name || '').split(' ').filter((w) => !/^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(w)).pop() || '';
const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1) && n % 10] || 'th'}`;

/** What a foul means, in plain words (the announcement box, while the referee gives the signal). */
const FOUL_WHY = {
  false_start: 'A man on offense moved before the snap.', delay_of_game: 'The play clock ran out before the snap.',
  offsides: 'A defender was across the line before the snap.', offsides_live: 'A defender was across the line at the snap.',
  holding_off: 'A blocker grabbed and held a defender.', holding_def: 'A defender grabbed a receiver who did not have the ball.',
  dpi: 'A defender hit or held the receiver before the ball got there.', opi: 'The receiver pushed the defender away to get open.',
  roughing: 'The quarterback was hit after the ball was gone.', facemask_def: 'The tackler grabbed the face mask.', facemask_off: 'The runner grabbed a face mask.',
  horse_collar: 'The runner was pulled down by the back of his collar.', grounding: 'The quarterback threw it away with no receiver near to escape a sack.',
  illegal_formation: 'The offense was not lined up right.', illegal_motion: 'A man was moving the wrong way at the snap.',
  illegal_contact: 'A defender hit a receiver more than 5 yards past the line.', unr_def: 'A late hit after the play was over.', unr_off: 'A late hit after the play was over.',
  running_into_kicker: 'A rusher bumped the kicker.', roughing_kicker: 'A rusher hit the kicker hard.', ibb: 'A blocker pushed a man in the back.', fc_interference: 'The returner was not given room to make the fair catch.',
};

// A phone's six routes, each drawn as seen by a man split to the right (up = upfield, left = inside).
const PHONE_ROUTES = [['go', 'Go', 'M20 36V4M14 11l6-7 6 7'], ['slant', 'Slant', 'M28 36V26L9 11M10 20l-1-9 9 1'], ['quick_out', 'Out', 'M12 36V18H34M27 11l7 7-7 7'],
  ['in', 'In', 'M28 36V14H6M13 7l-7 7 7 7'], ['curl', 'Curl', 'M22 36V8L13 19M13 11v8h8'], ['block', 'Block', 'M20 36V16M9 16h22']];

// Engaged: name the one move that works best on this blocker, not all seven.
const RUSH_KEYS = { disengage: '<b class="btn A">A</b> Get off the block', bull: 'RS ↑ Bull rush', rip: 'RS ←→ Rip', longarm: 'RS ↓ Long arm', club: 'RS ↗︎ Club', swim: 'RS ↘︎ Swim', spin: 'Rotate RS Spin' };
function rushHint(sim, d) {
  // The runner long gone past a blocked man: shedding is no use, another man is.
  if (runnerOut(sim, d)) return (sim.carrier().x - d.x) * sim.dir > 4 ? '<b class="btn B">B</b> Switch to a man who can still get there' : '<b class="btn A">A</b> Shed him and go to the ball';
  const e = d.engagement, miss = d.rushFail;
  const line = !e.tried ? `Best on this man: &nbsp; ${RUSH_KEYS[bestRush(sim, d)]}` : miss ? `Counter with: &nbsp; ${RUSH_KEYS[bestRush(sim, d, miss.type)]}` : 'Move used. Keep pushing';
  return `${line} &nbsp; <b class="btn Y">Y</b> Swat`;
}

export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
      <div id="scorebug" class="hidden"></div>
      <div id="scoreticker" class="hidden"><div class="stk-label">AROUND THE LEAGUE</div><div class="stk-track"><div class="stk-run"></div></div></div>
      <div id="playname" class="hidden"></div>
      <div id="hint" class="hidden"></div>
      <div id="icons"></div>
      <div id="tags"><div class="tag me"></div><div class="tag other"></div></div>
      <div id="banner" class="hidden"><div class="big"></div><div class="small"></div></div>
      <div id="intro" class="hidden"></div><div id="halfcard" class="hidden"></div><div id="pbp" class="hidden"><span class="pb-tag"></span><span class="pb-text"></span></div><div id="flagbox" class="hidden"><div class="fb-head"><span class="fb-chip">FLAG</span><span class="fb-ref">REFEREE ANNOUNCEMENT</span></div><div class="fb-foul"></div><div class="flagtext"></div><div class="fb-why"></div></div>
      <div id="ticker"></div><div id="pill" class="hidden"></div><div id="kickchip" class="hidden"></div>
      <div id="callout"></div>
      <div id="statcard" class="hidden"></div><div id="spotlight" class="hidden"></div><div id="drivecard" class="hidden"></div>
      <div id="audible" class="hidden"></div>
      <div id="penaltybox" class="hidden"></div><div id="penaltyfoul" class="hidden"></div>
      <div id="reviewbox" class="hidden"></div>
      <div id="injurybox" class="hidden"></div>
      <div id="drillbar" class="hidden"></div>
      <div id="noise" class="hidden"></div><div id="milestone" class="hidden"></div>
      <div id="replay" class="hidden"><div class="rp-badge">REPLAY</div><div class="rp-bar"><div class="rp-fill"></div></div><div class="rp-help"></div><button class="rp-clip">Make Clip</button></div>
      <div id="celwheel" class="hidden"></div>
      <div id="moveprompt" class="hidden"><div class="mp-row"><b class="mp-btn"></b><span class="mp-word"></span></div><div class="mp-bar"><i></i></div></div>
      <div id="catchmeter" class="hidden"><div class="cm-bar"><i class="cm-y"></i><i class="cm-g"></i><i class="cm-r"></i><div class="cm-needle"></div></div></div>
      <div id="pushmeter" class="hidden"><div class="pm-bar"><div class="pm-needle"></div></div><div class="pm-label"><b class="btn A">A</b> Snap in the green</div></div>
      <div id="kickmeter" class="hidden"><svg class="km-arc" viewBox="-38 -150 316 172"><defs><linearGradient id="kmg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${JL + JRX}" y2="${-JRY - JV}"><stop offset="0" stop-color="#213d86"/><stop offset="0.42" stop-color="#22409a"/><stop offset="0.62" stop-color="#2a6ad4"/><stop offset="0.78" stop-color="#3796e6"/><stop offset="0.92" stop-color="#55c6dc"/><stop offset="1" stop-color="#76dcc8"/></linearGradient>
        <linearGradient id="kmglow" gradientUnits="objectBoundingBox" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3f8cff" stop-opacity="0"/><stop offset="0.42" stop-color="#4f98ff" stop-opacity="0.8"/><stop offset="0.5" stop-color="#4f98ff" stop-opacity="0"/><stop offset="0.58" stop-color="#4f98ff" stop-opacity="0.85"/><stop offset="1" stop-color="#3f8cff" stop-opacity="0"/></linearGradient></defs>
        <path class="km-track" d="M -2 0 H ${JL} A ${JRX} ${JRY} 0 0 0 ${JL + JRX} ${-JRY} V ${-JRY - JV - 2}"/><path class="km-fill" d="${J}" stroke="url(#kmg)"/><rect class="km-glow" x="0" y="${-JW / 2}" width="0" height="${JW}" fill="url(#kmglow)"/><path class="km-cap" d="${J}" pathLength="100"/>
        <line class="km-start" x1="0" y1="0" x2="0" y2="0"/><line class="km-start km-100" x1="0" y1="0" x2="0" y2="0"/><line class="km-zone" x1="0" y1="0" x2="0" y2="0"/><g class="km-tri"><path class="t1" d="M -6 0 L 6 0 L 0 8 Z"/><path class="t2" d="M -6 0 L 6 0 L 0 -8 Z"/></g><line class="km-set" x1="0" y1="0" x2="0" y2="0"/><line class="km-needle" x1="0" y1="0" x2="0" y2="0"/>
        <g class="km-ptr"><path d="M 0 0 L 9 -6 L 9 6 Z"/><text x="12" y="6">100</text></g>
        <g class="km-btn"><circle r="12"/><text y="5" text-anchor="middle">A</text></g></svg><div class="km-label">KICK</div></div>
      <div id="help" class="hidden"></div>
      <div id="quickstart" class="hidden"></div>
      <div id="fps"></div>
      <div id="playcall" class="hidden"></div>
      <div id="playcall2" class="hidden"></div>`;
    this.$ = (id) => root.querySelector('#' + id);
    this.icons = {};
    for (const b of Object.keys(ICON_COLORS)) {
      const d = document.createElement('div');
      d.className = 'icon';
      d.textContent = b;
      d.dataset.b = b;
      d.style.background = ICON_COLORS[b]; d.style.setProperty('--c', ICON_COLORS[b]);
      this.$('icons').appendChild(d);
      this.icons[b] = d;
    }
    this.buildHelp();
    this.fpsAcc = 0; this.fpsN = 0; this.fpsShow = false;
    this.bannerT = 0; this.flagT = 0; this.statT = 0;
    this._logos = new Map();
    this._tops = new Map();
  }

  /** The help panel for the controls in use (main.js calls it again when they change). */
  buildHelp() {
    const pad = [
      ['Preplay offense', 'A snap · B switch player · X audible · Y hot route · RB fake snap · LB custom adjustments · LT pass protection · RT play art · hold LS motion · LS twice player lock · RS click pre-play menu (spike) · D-pad ▲▼ zoom, ◀︎ coach vision, ▶︎ subs · View timeout'],
      ['Play call', 'LB/RB tabs · X A Y pick a card · RT flip play · View timeout'],
      ['Passing', 'Receivers A B X Y RB · tap = lob, hold = bullet · double tap = pump fake · LB high · LT + LS free form · LS + RT scramble · LT + RS playmaker · RT + RS QB moves · RS click throw away'],
      ['Ball in air', 'A possession / play receiver · X RAC / swat · Y aggressive / ball hawk · LB spectacular / defensive assist · B switch · LT strafe · RT sprint'],
      ['Running', 'RT sprint · A stiff arm · B spin · X slide / give up (tap), dive (hold; inside the 4 any X dives) · Y hurdle · LB pitch · RB protect · RS ↑ truck · RS ↓ dead leg · RS ←→ juke · rotate RS spin · LT + RS ↑ effort reach · LT + RT + A celebrate'],
      ['Blocking', 'LS move / block on collision · B switch · RT effort · RS ↑ impact block · RS ↓ cut block'],
      ['Preplay defense', 'A hot route · B switch · X audible · Y coverage audibles · RB defensive keys · LB custom adjustments · LT global coverage · RT play art · RS ←→ DL / LB shift · RS click pre-play menu · D-pad ▲▼ zoom, ◀︎ coach vision, ▶︎ subs'],
      ['Defense engaged', 'A disengage · Y swat · RS ↑ bull rush · RS ↑◀︎▶︎ club · RS ←→ rip · rotate RS spin · RS ↓◀︎▶︎ swim · RS ↓ long arm'],
      ['Defense pursuit', 'RT sprint · LT strafe · LB assist · RB strip · X dive tackle · A breakdown tackle · RS ↑ hit stick · RS ↓ cut stick · RS flick blow up blocker · coverage: Y swat / pick, A + LS chuck'],
      ['Kicking', 'A start meter · A set power · A set accuracy (near the line) · left stick aims'],
      ['Kick block', 'Beat the protection to a spot just in front of the holder (punter), then A jump / X lay out as the ball comes off the foot'],
      ['Returns', 'Y fair catch (punts) · X kneel in the end zone'],
      ['Instant replay', 'RS click between plays (or pause menu) · LT rewind · A play/pause · RT forward · left stick move · right stick rotate · X / Y zoom · D-pad camera · LB / RB depth of field · RS click hide the bar · B exit'],
    ];
    this.$('help').innerHTML = `<h2>Controls</h2>
      ${mouseMode() ? '' : `<table>${pad.map(([a, b]) => `<tr><th>${a}</th><td>${padText(b.replace('A B X Y RB', 'A / B / X / Y / RB'))}</td></tr>`).join('')}</table>`}
      <h3>Keyboard</h3><table>${keyHelp().map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('')}</table>
      <p class="tiny">H toggles this panel · \` toggles FPS</p>`;
    if (this.$('quickstart') && !this.$('quickstart').classList.contains('hidden')) this.quickstart(true); // the player changed device under it
  }

  /** Halftime: the two teams side by side (yards, passing, rushing, first downs, third downs, turnovers, possession). */
  halfCard(session) {
    const m = session.match, [h, a] = m.teams, S = m.stats.team;
    const top = (t) => clockText(S[t].top || 0);
    const rows = [['Total yards', (s) => Math.round(s.yards)], ['Passing', (s) => `${s.passCmp}/${s.passAtt}, ${Math.round(s.passYds)}`], ['Rushing', (s) => `${s.rushAtt}-${Math.round(s.rushYds)}`],
      ['First downs', (s) => s.firstDowns], ['Third downs', (s) => `${s.thirdConv}/${s.thirdAtt}`], ['Turnovers', (s) => s.turnovers], ['Penalties', (s) => `${s.penalties}-${s.penYds}`]];
    const el = this.$('halfcard');
    el.innerHTML = `<div class="hc-head"><span style="--tc:${a.colors.primary}"><img src="${this.logoFor(a)}" alt="">${a.abbr} <b>${m.score[1]}</b></span><em>HALFTIME</em><span style="--tc:${h.colors.primary}"><b>${m.score[0]}</b> ${h.abbr}<img src="${this.logoFor(h)}" alt=""></span></div>` +
      rows.map(([l, f]) => `<div class="hc-row"><b>${f(S[1])}</b><span>${l}</span><b>${f(S[0])}</b></div>`).join('') +
      (S[0].top !== undefined ? `<div class="hc-row"><b>${top(1)}</b><span>Possession</span><b>${top(0)}</b></div>` : '');
    el.classList.remove('hidden');
    this.halfT = 7;
  }

  /** Play-by-play strip above the scorebug (tag: PLAY / DRIVE). A drive summary isn't replaced by the next play line. */
  pbp(tag, text, secs = 4, drive = false) {
    if (!drive && this.pbpDrive > 0) return;
    const el = this.$('pbp');
    el.querySelector('.pb-tag').textContent = tag;
    el.querySelector('.pb-text').textContent = text;
    el.classList.toggle('drive', drive);
    el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    this.pbpT = secs;
    this.pbpDrive = drive ? secs : 0;
  }

  /** Pregame lower-third: matchup, records, league, conditions (null hides it). */
  intro(info) {
    const el = this.$('intro');
    if (!info) { el.classList.add('hidden'); this._lc?.classList.add('hidden'); return; }
    const team = (t, rec) => `<div class="in-team" style="--tc:${t.colors.primary}"><img src="${this.logoFor(t)}" alt=""><div><small>${t.city}</small><b>${t.name}</b>${rec ? `<i>${rec}</i>` : ''}</div></div>`;
    el.style.setProperty('--gold', this.pkg?.color || '#ffd34d');
    // Time-slot package (main.js broadcastPackage): a shield badge over the lower third, our own design.
    const pk = this.pkg, words = pk ? pk.label.split(' ') : [];
    const shield = pk ? `<svg class="in-shield" viewBox="0 0 120 140"><defs><linearGradient id="shg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pk.color}"/><stop offset="1" stop-color="#0b0f1c"/></linearGradient></defs>
      <path d="M60 4 L112 20 L106 84 Q98 116 60 136 Q22 116 14 84 L8 20 Z" fill="url(#shg)" stroke="#fff" stroke-width="4"/>
      <path d="M60 16 L100 28 L95 82 Q88 106 60 122 Q32 106 25 82 L20 28 Z" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
      <text x="60" y="${words.length > 1 ? 66 : 78}" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="700" font-size="${words[0]?.length > 8 ? 15 : 19}" fill="#fff" letter-spacing="1">${words[0] || ''}</text>
      ${words.length > 1 ? `<text x="60" y="92" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="700" font-size="${words.slice(1).join(' ').length > 8 ? 15 : 19}" fill="#fff" letter-spacing="1">${words.slice(1).join(' ')}</text>` : ''}</svg>` : '';
    el.innerHTML = `${shield}<div class="in-top">${info.title}</div><div class="in-row">${team(info.away, info.recs?.[1])}<div class="in-at">AT</div>${team(info.home, info.recs?.[0])}</div>
      <div class="in-sub">${info.sub}</div><div class="in-skip">${TOUCH ? 'Tap to skip' : '<b class="btn A">A</b> Skip'}</div>`;
    el.classList.remove('hidden');
  }

  /** Lower-third line during the intro shots (run-out, coach, crowd). */
  introCaption(text) {
    const el = this.$('intro');
    let c = el.querySelector('.in-cap');
    if (!c) { c = document.createElement('div'); c.className = 'in-cap'; el.appendChild(c); }
    c.textContent = text || '';
    c.style.display = text ? 'block' : 'none';
  }

  /** Pregame lower-third cards over the intro shots (Game Play 9 reference, our own design): the home head coach (name,
   *  seasons, record) and the starting quarterback (photo, bio, a few ratings). null hides it. */
  introCard(kind, team, info = {}) {
    const el = this.$('intro');
    let c = el.querySelector('.in-card');
    if (!c) { c = document.createElement('div'); c.className = 'in-card'; el.appendChild(c); }
    el.classList.toggle('carded', !!kind);
    if (!kind) { c.style.display = 'none'; return; }
    c.style.setProperty('--tc', team.colors.primary);
    c.innerHTML = '';
    const logo = document.createElement('img'); logo.src = this.logoFor(team); logo.className = 'ic-logo'; logo.alt = '';
    const txt = document.createElement('div'); txt.className = 'ic-txt';
    const line = (tag, text) => { const e = document.createElement(tag); e.textContent = text; txt.append(e); };
    if (kind === 'weather') { // X7: the conditions before kickoff (info = { venue, sky, temp, wind })
      line('small', `${info.venue || `${team.city} Stadium`} · GAME TIME`.toUpperCase());
      line('b', `${info.temp}°  ${info.sky}`.toUpperCase());
      line('span', info.wind);
      c.append(logo, txt);
    } else if (kind === 'coach') {
      line('small', `${team.city} ${team.name} · HEAD COACH`.toUpperCase());
      line('b', (info.name || 'Head Coach').toUpperCase());
      line('span', [info.seasons ? `${ordinal(info.seasons)} season as head coach` : '', info.record ? `Record ${info.record}` : ''].filter(Boolean).join(' · '));
      c.append(logo, txt);
    } else {
      const p = info.p, face = p && faceImg(p, 'ic-face');
      line('small', `${team.name} · STARTING QUARTERBACK`.toUpperCase());
      line('b', p ? `${p.first} ${p.last}`.toUpperCase() : 'QUARTERBACK');
      line('span', p ? [`#${p.number}`, p.age ? `Age ${p.age}` : '', p.college || ''].filter(Boolean).join(' · ') : '');
      const nums = document.createElement('div'); nums.className = 'ic-nums';
      for (const [k, v] of info.nums || []) { const d = document.createElement('div'); d.innerHTML = `<b>${v}</b><small>${k}</small>`; nums.append(d); }
      txt.append(nums);
      const ph = document.createElement('div'); ph.className = 'ic-photo'; if (face) ph.append(face);
      c.append(ph, txt, logo);
    }
    c.style.display = 'flex';
  }

  /** First game in a browser: a small quick-start card (the essentials, for the controls in use). */
  quickstart(on) {
    const el = this.$('quickstart');
    const k = (b) => keysFor(b)[0] || '—';
    if (TOUCH) on = false; // unreadably small over the field on a phone; How to Play teaches instead
    // Only what a first game needs (a new player said "to many keys"): every other move is on the controls screen.
    const rows = mouseMode() ? [['Move', 'WASD / arrows'], ['Sprint', k('RT')], ['Snap', k('A')], ['Throw', "Receiver's number"]]
      : [['Move', 'Left stick'], ['Sprint', padText('press RT')], ['Snap', padText('press A')], ['Throw', "Receiver's button"]].map(([a, b]) => [a, b.replace('press ', '')]);
    if (on) el.innerHTML = `<b>QUICK START</b><table>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>
      <small>All controls: H · this card hides after a few plays</small>`;
    el.classList.toggle('hidden', !on);
  }

  toggleHelp(force) { this.$('help').classList.toggle('hidden', force === undefined ? undefined : !force); }
  /**
   * UB13 (Settings → Move prompts, default On): over the human's ball carrier, the move that fits right now with its button (held
   * 0.7 s so it doesn't flicker) and a small sprint bar under it (CH9: full = fresh, empties over 4 s of sprint, red once tired).
   */
  movePrompt(sim, renderer) {
    const el = this.$('moveprompt'), c = sim?.players[sim.controlledId], b = sim?.ball;
    // Not in a first game (the lessons, then while the quick-start card is up): more keys is what lost him.
    const on = !TOUCH && this.$('quickstart').classList.contains('hidden') && this.prefs?.movePrompts !== false && c && sim.state === 'live' && !sim.kick && b.state === 'held' && b.carrier === c.id && !(c.slot === 'QB' && !sim.qbCrossed) && c.state === 'active' && !c.wrap && !['falling', 'drive', 'down', 'tackled'].includes(c.anim);
    if (!on) { el.classList.add('hidden'); this._mp = null; return; }
    const now = performance.now();
    if (!this._mp || now > this._mp.until) {
      let near = null, nd = 1e9;
      for (const d of sim.players) {
        if (d.team === c.team || d.state !== 'active' || d.engagement) continue;
        const dist = Math.hypot(d.x - c.x, d.z - c.z);
        if (dist < nd) { nd = dist; near = d; }
      }
      const ahead = near ? (near.x - c.x) * sim.dir : 0, side = near ? Math.abs(near.z - c.z) : 0;
      let mv = null;
      const toGoal = 50 - c.x * (c.team === sim.offIdx ? sim.dir : -sim.dir); // UB14: inside 4 yds any X dives for the plane
      if (toGoal > 0.4 && toGoal < 4 && !(c.slot === 'QB' && !sim.qbCrossed)) mv = ['X', 'DIVE'];
      else if (near && nd < 4.5 && ahead > -0.5) {
        if (near.anim === 'tackle_dive' && nd < 3) mv = ['Y', 'HURDLE'];
        else if (nd < 1.7) mv = ['A', 'STIFF ARM'];
        else if (side > ahead * 0.8) mv = ['B', 'SPIN'];
        else mv = c.bulk > 0.45 ? ['RS ↑', 'TRUCK'] : ['RS ←→', 'JUKE'];
      } else if (nd > 7 && !(sim._spr?.id === c.id && sim._spr.run > 0)) mv = ['RT', 'SPRINT'];
      this._mp = { mv, until: now + 700 };
    }
    const s = renderer.project(c.x, c.height + 0.12, c.z);
    el.classList.toggle('hidden', !s.visible);
    if (!s.visible) return;
    const mv = this._mp.mv, row = el.querySelector('.mp-row');
    row.style.visibility = mv ? 'visible' : 'hidden';
    if (mv) { const bt = el.querySelector('.mp-btn'); bt.textContent = padText(mv[0]); bt.style.background = ICON_COLORS[mv[0]] || '#2b2f36'; el.querySelector('.mp-word').textContent = mv[1]; }
    const sp = sim._spr?.id === c.id ? sim._spr : null, left = sp?.tired ? 0 : 1 - Math.min(1, (sp?.run || 0) / 4);
    const bar = el.querySelector('.mp-bar i'); bar.style.width = `${Math.round(left * 100)}%`; bar.classList.toggle('tired', !!sp?.tired);
    el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(-50%, -100%)`;
  }

  hideAll() { for (const id of ['scorebug', 'playname', 'hint', 'banner', 'flagbox', 'intro', 'pbp', 'halfcard', 'kickmeter', 'pushmeter', 'catchmeter', 'moveprompt', 'celwheel', 'kickchip', 'statcard', 'audible', 'penaltybox', 'penaltyfoul', 'reviewbox', 'injurybox', 'drillbar', 'noise', 'milestone', 'spotlight', 'drivecard', 'scoreticker']) this.$(id).classList.add('hidden'); for (const i of Object.values(this.icons)) i.style.display = 'none'; for (const t of this.root.querySelectorAll('.tag')) t.style.display = 'none'; this.$('ticker').innerHTML = ''; for (const e of [this._tdg, this._lc, this._sbn, this._crd, this._lu]) e?.classList.add('hidden'); this.abilityPanel(null); this.skipCard(null); if (this._art) this._art.box.style.display = 'none'; clearTimeout(this._hcT); this.zoneLabels(null); }

  leagueLogo() {
    const l = LEAGUE.logo;
    const key = ['league', l.shape, l.text, l.bg, l.fg, l.border, l._img ? l._img.src.length + l._img.src.slice(-16) : ''].join('|');
    if (!this._logos.has(key)) this._logos.set(key, logoDataURL(l, 48, false));
    return this._logos.get(key);
  }

  logoFor(team) {
    const l = team.logo;
    const key = [team.id, l.shape, l.text, l.bg, l.fg, l.border, l._img ? l._img.src.length + l._img.src.slice(-16) : ''].join('|');
    if (!this._logos.has(key)) this._logos.set(key, logoDataURL(team.logo, 64));
    return this._logos.get(key);
  }

  logoTopFor(team) {
    const url = this.logoFor(team);
    if (!this._tops.has(url)) this._tops.set(url, logoTop(team.logo));
    return this._tops.get(url);
  }

  /** Show a match/session message as banner, flag, or ticker line. */
  message(msg, session) {
    const k = msg.kind;
    if (k === 'score') {
      const what = session.match.lastScore?.what || 'Score';
      const big = /touchdown|pick six/i.test(what) ? (/pick six/i.test(what) ? 'PICK SIX!' : 'TOUCHDOWN!') : /field goal/i.test(what) ? 'FIELD GOAL' : /safety/i.test(what) ? 'SAFETY' : /PAT/.test(what) ? 'EXTRA POINT' : /2-point/.test(what) ? 'TWO-POINT CONVERSION' : what.toUpperCase();
      const st0 = session.match.lastScore?.team;
      if (/TOUCHDOWN|PICK SIX|SAFETY/.test(big) && session.teams[st0]) {
        // One bottom-third for every touchdown (either team), pick six and safety: the scorer over his team's colors.
        const sim = session.sim, c = sim && sim.ball.carrier >= 0 ? sim.players[sim.ball.carrier] : null;
        const tk = big === 'SAFETY' && sim?.stats?.tackler != null ? sim.players[sim.stats.tackler] : null;
        const who = big === 'SAFETY' ? tk : c;
        const rp = who && who.team === st0 ? session.teams[st0].roster?.find((q) => q.id === who.rid) : null;
        const shot = who && who.team === st0 ? this.renderer?.headshot(sim.players.indexOf(who), who.facing) : null;
        this.tdGraphic(session.teams[st0], rp, big.replace(/!$/, ''), shot);
      }
      // The scorebug's middle turns into the scoring team's TOUCHDOWN / FIELD GOAL bar for a few seconds (slide 6).
      const st = session.match.lastScore?.team;
      if (st !== undefined) { this.bugTake = { text: big.replace(/!$/, ''), team: st, until: performance.now() + 5000 }; this._bugKey = null; }
    } else if (k === 'turnover' && /downs/.test(msg.text)) this.banner('TURNOVER ON DOWNS', '', 2.4, 'turnover'); // picks / fumbles: the freeze, camera swing and crowd show it
    else if (k === 'penalty') this.flag(msg.text, null, msg.team, session);
    else if (k === 'miss') this.banner('NO GOOD', msg.text, 2, 'miss');
    else if (k === 'timeout') {
      // Timeouts are loud: a team-colored banner and that team's timeout bars blink on the scorebug.
      const t = session.teams[msg.team];
      this.banner('TIMEOUT', `${t ? `${t.city} ${t.name}` : ''} · ${msg.left} left`, 2.8, 'timeout');
      const b = this.$('banner');
      if (t) b.style.setProperty('--tc', t.colors.primary);
      this.toBlink = { team: msg.team, until: performance.now() + 4000 };
      this._bugKey = null;
    } else if (k === 'injury') this.stripNote(msg.team, 'INJURY', msg.text.replace(/^Injury: /, ''), 6); // by the scorebug, never over the players
    else if (k === 'final') this.banner('FINAL', msg.text, 99, 'final');
    else if (k === 'half' || k === 'twoMinute') {
      // Halftime: a human game gets the full halftime report screen (main.js); CPU-only games get the quick card.
      if (k === 'half' && /half/i.test(msg.text) && !session.practice) {
        if (session.humanTeam === null) this.halfCard(session); // (the END OF / HALFTIME score banner is gone: the owner's call)
        return;
      }
      if (k === 'half') this.banner(msg.text.split('!')[0].toUpperCase(), msg.text, 2.4, 'info'); // the two-minute warning sits by the score bar (main.js stripNote)
    } else if (k === 'quarter') {
      // End of a quarter: nothing on screen (the END OF score banner was removed, the owner's call).
    } else if (k !== 'drive') this.ticker(msg.text); // drive summaries live in Pause → Play History
  }

  /** Pre-snap read (offense, while RT play art is up): the QB's guess at the coverage and how sure he is. */
  /** Career: your own job before the snap, one line at the top. */
  job(text) {
    let e = this._job;
    if (!e) { if (!text) return; e = this._job = document.createElement('div'); e.id = 'job'; this.$('hint').parentNode.appendChild(e); }
    if (e.textContent !== (text || '')) e.textContent = text || '';
    e.classList.toggle('hidden', !text);
  }

  readout(read) {
    let e = this._read;
    if (!e) { e = this._read = document.createElement('div'); e.id = 'readout'; this.$('hint').parentNode.appendChild(e); }
    if (!read) { e.classList.add('hidden'); return; }
    const pct = Math.round(read.confidence * 100);
    const key = read.text + pct;
    if (e._key !== key) { e._key = key; e.innerHTML = `<small>QB READ</small><b>${read.text}</b><span class="rd-bar"><i style="width:${pct}%"></i></span><em>${pct}% sure</em>`; }
    e.classList.remove('hidden');
  }

  banner(big, small, secs = 2.2, cls = '') {
    const b = this.$('banner');
    b.className = cls;
    b.querySelector('.big').textContent = big;
    b.querySelector('.small').textContent = small || '';
    b.classList.remove('hidden');
    this.bannerT = secs;
  }

  /** The referee banner is only for a foul on you: not the other side's, and never while you are still choosing. */
  flag(text, type, team, session) {
    const mine = session.humanTeams;
    if (team >= 0 && mine.length && !mine.includes(team)) return;
    // "Holding, offense, #72. 10 yard penalty, repeat 3rd down" → foul name / who + enforcement, read out like the referee.
    const f = this.$('flagbox');
    const [first, ...rest] = text.split('. ');
    const [foul, ...who] = first.split(', ');
    f.querySelector('.fb-foul').textContent = foul;
    f.querySelector('.flagtext').textContent = [who.join(' '), rest.join('. ')].filter(Boolean).join(' · ');
    f.querySelector('.fb-why').textContent = FOUL_WHY[type] || '';
    f.classList.toggle('declined', /declined/.test(text));
    f.classList.remove('hidden');
    f.style.animation = 'none'; void f.offsetWidth; f.style.animation = '';
    this.flagT = type ? 6 : 4.2;
  }

  placeTag(el, p, renderer, session) {
    if (!p) { el.style.display = 'none'; return; }
    const s = renderer.project(p.x, 0, p.z);
    // A man off screen has no tag (it sat stuck on the edge).
    if (!s.visible || s.x < 0 || s.x > innerWidth || s.y > innerHeight) { el.style.display = 'none'; return; }
    const text = lastName(p);
    if (el.textContent !== text) el.textContent = text;
    el.style.display = 'block';
    // Never under the score bug at the bottom of the screen.
    // The score bug's top is measured once per HUD update (update()), not here: reading layout right after the
    // previous tag's style writes forced a full page layout for every tag, every frame.
    const bugTop = this._bugTop || innerHeight;
    const y = Math.min(s.y + 10, bugTop - 30);
    el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(y)}px) translateX(-50%)`;
  }

  /**
   * Hold-RT play art (slide 4): last names under your eleven and a down & distance / play clock badge by the ball.
   * Elements are pooled; text is only rewritten when it changes (no per-frame layout work).
   */
  artOverlay(sim, renderer, session, names = true) {
    if (!this._art) {
      const box = document.createElement('div');
      box.id = 'artlayer';
      this.root.append(box);
      this._art = { box, names: [], dd: Object.assign(document.createElement('div'), { className: 'art-dd' }) };
      box.append(this._art.dd);
    }
    const A = this._art;
    if (!sim) { A.box.style.display = 'none'; A.dd.classList.remove('ad-slide'); this.abilityPanel(null); return; }
    A.box.style.display = 'block';
    const team = session.humanTeam;
    // Skill players and the QB (linemen bunch up and their names would pile on each other).
    // On defense the zone names fill the field, so only your own man is named (his tag, below him).
    const mine = names && !session.coach && session.humanSide === 'offense' ? sim.players.filter((p) => p.team === team && p.id !== sim.controlledId && !['T', 'G', 'C'].includes(p.pos)) : [];
    while (A.names.length < mine.length) { const d = document.createElement('div'); d.className = 'art-name'; A.box.append(d); A.names.push(d); }
    const bugTop = this._bugTop || innerHeight;
    A.names.forEach((d, i) => {
      const p = mine[i];
      if (!p) { d.style.display = 'none'; return; }
      const s = p && renderer.project(p.x, 0, p.z);
      if (!p || !s.visible) { d.style.display = 'none'; return; }
      const last = lastName(p);
      if (d.textContent !== last) d.textContent = last;
      d.style.display = 'block';
      d.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(Math.min(s.y + 8, bugTop - 24))}px) translateX(-50%)`;
    });
    // Badge: just behind the ball on the side away from the camera's center line.
    const m = session.match;
    // AP1: the first scrimmage snap after a change of possession slides the tag in (the class is dropped when the layer hides).
    if (A.poss !== undefined && A.poss !== m.possession) A.dd.classList.add('ad-slide');
    A.poss = m.possession;
    const ord = ['', 'st', 'nd', 'rd', 'th'][m.down] || 'th';
    const html = `<div class="ad-dd">${m.down}<sup>${ord}</sup><small>&amp;</small>${m.toGoText.toUpperCase()}</div><div class="ad-pc">:${String(Math.ceil(m.playClock)).padStart(2, '0')}</div>`;
    if (A.dd._h !== html) { A.dd._h = html; A.dd.innerHTML = html; }
    A.dd.classList.toggle('ad-red', m.yardLine >= 80); // BF2: red-zone tint
    A.dd.classList.toggle('ad-late', m.playClock <= 5); // BF8: the play clock goes red under 5
    const s = renderer.project(sim.losX - sim.dir * 4.5, 0, sim.ballZ - sim.dir * 6);
    A.dd.style.display = s.visible ? 'block' : 'none';
    A.dd.style.transform = `translate(${Math.round(Math.max(s.x, 92))}px, ${Math.round(Math.min(s.y, bugTop - 90))}px) translate(-100%, -50%) skewX(-12deg)`;
    this.abilityPanel(names ? sim : null, session);
  }

  /** Career: the card shown while the snaps your player sits out are simmed (`#skipcard`, `.sk-*`; null hides it). */
  skipCard(session, head = 'ON THE SIDELINE', text = 'Simming to your next snap') {
    let el = document.getElementById('skipcard');
    if (!session) { if (el) el.style.display = 'none'; return; }
    if (!el) { el = document.createElement('div'); el.id = 'skipcard'; document.body.append(el); }
    const mine = session.lock == null ? -1 : session.teams.findIndex((t) => t.roster.some((p) => p.id === session.lock));
    if (mine >= 0 && !session.lockStarts(mine, session.lockPos)) text = `You are the backup. ${text}`; // or the flashing by looks like a bug
    const m = session.match, [h, a] = m.teams;
    const q = m.quarter > 4 ? 'OT' : ['1ST', '2ND', '3RD', '4TH'][m.quarter - 1];
    const html = `<div class="sk-box"><div class="sk-h">${head}</div><div class="sk-t">${text}</div>`
      + `<div class="sk-s"><span style="--tc:${a.colors.primary}">${esc(a.abbr)} <b>${m.score[1]}</b></span><em>${q} · ${clockText(m.clock)}</em>`
      + `<span style="--tc:${h.colors.primary}"><b>${m.score[0]}</b> ${esc(h.abbr)}</span></div><div class="sk-bar"><i></i></div></div>`;
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    el.style.display = 'grid';
  }

  /** Hold RT at the line: your stars on the field and their ability goals (`#abil`, `.ab-*`; session.goalFor). */
  abilityPanel(sim, session) {
    let el = document.getElementById('abil');
    const team = session?.humanTeam;
    const rows = sim && session.abilityGoals && team !== null && team !== undefined
      ? session.stars.filter((x) => x.team === team && sim.players.some((q) => q.team === team && q.rid === x.p.id))
        .flatMap((x) => x.ids.map((id) => ({ x, id, g: session.goalFor(team, x.p.id, id) })))
      : [];
    if (!rows.length) { if (el) el.style.display = 'none'; return; }
    if (!el) { el = document.createElement('div'); el.id = 'abil'; this.root.append(el); }
    const html = `<div class="ab-h">ABILITY GOALS</div>` + rows.slice(0, 6).map(({ x, id, g }) => `<div class="ab-row${g.done ? ' on' : ''}">`
      + `<span class="ab-star">★</span><span class="ab-name">${x.p.first[0]}. ${esc(x.p.last)}<b>${TRAITS[id]?.name || id}</b></span>`
      + `<span class="ab-goal">${g.done ? 'ACTIVE' : `${esc(g.label)}<i><em style="width:${Math.round((100 * g.have) / g.n)}%"></em></i>${g.have}/${g.n}`}</span></div>`).join('');
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    el.style.display = 'block';
  }

  /**
   * Replay bumper (slide 5): chevron stripes in the two teams' colors sweep in around a GRIDIRON 27 card and out again,
   * covering the cut into and out of an instant replay. Lives on <body> so hideAll() can't cut it short.
   */
  wipe(c1 = '#173a8a', c2 = '#c8102e') {
    let w = document.getElementById('wipe');
    if (!w) {
      w = document.createElement('div');
      w.id = 'wipe';
      w.innerHTML = `<div class="wp-top"></div><div class="wp-bot"></div><div class="wp-card"><span>GRIDIRON</span><img alt=""/><span>27</span></div>`;
      document.body.append(w);
    }
    w.querySelector('img').src = this.leagueLogo();
    w.style.setProperty('--c1', c1);
    w.style.setProperty('--c2', c2);
    w.classList.remove('go'); void w.offsetWidth; w.classList.add('go');
  }

  /** Instant replay overlay (null hides it). */
  replayView(r) {
    const el = this.$('replay');
    if (!r) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const clip = el.querySelector('.rp-clip');
    clip.classList.toggle('hidden', !r.canClip);
    clip.textContent = r.clipping ? 'Recording…' : 'Make Clip';
    el.querySelector('.rp-fill').style.width = `${(100 * r.t) / Math.max(0.01, r.duration)}%`;
    // One slim bar, two rows: what it does over its button (the owner's picture, Dec 27).
    const icon = (d) => `<svg viewBox="0 0 30 16" aria-hidden="true"><path d="${d}"/></svg>`;
    const cell = (what, ...keys) => `<span class="rp-cell"><em>${what}</em><i>${keys.map(([cls, text = cls]) => `<b class="btn ${cls}" data-b="${cls === 'R3' ? 'RS' : cls === 'dpad' ? 'Right' : cls}">${text}</b>`).join('')}</i></span>`;
    let cells;
    if (r.reel) cells = [cell('Next', ['A']), cell('Exit', ['B'])];
    else if (r.auto) cells = [cell('Skip replay', ['B'])];
    else {
      const rew = icon('M14 1 1 8l13 7zM29 1 16 8l13 7z'), ffw = icon('M1 1l13 7-13 7zM16 1l13 7-13 7z'), play = icon('M3 1l13 7-13 7zM19 1h3v14h-3zM25 1h3v14h-3z');
      cells = [cell(rew, ['LT']), cell(play, ['A']), cell(ffw, ['RT']),
        ...(TOUCH ? [cell('Camera', ['dpad', '✛'])] : [cell('Move', ['LS']), cell('Rotate', ['RS']), cell('+', ['X']), cell('−', ['Y']), cell('Camera', ['dpad', '✛']),
          ...(r.dof ? [cell('DOF +', ['LB']), cell('DOF −', ['RB'])] : []), cell('Hide', ['R3'])]),
        cell('Exit', ['B'])];
    }
    el.classList.toggle('bare', !!r.hide);
    const help = cells.join('');
    const h = el.querySelector('.rp-help');
    if (h.dataset.v !== help) { h.dataset.v = help; h.innerHTML = help; }
  }

  /** Post-play card: the players who made the play and their totals this game. */
  /** Player spotlight lower third (big plays): photo on the team color, POS #, name, this play's line. ~2.8 s. */
  spotlight(l, teams) {
    const el = this.$('spotlight'), t = teams[l.team];
    const face = faceImg(t.roster?.find((q) => q.id === l.rid));
    el.innerHTML = `<div class="sp-photo" style="--tc:${t.colors.primary}"></div><div class="sp-text"><small>${t.abbr} · ${l.pos} #${l.number}</small><b></b><span></span></div><div class="sp-logo" style="--tc:${t.colors.primary}"><img src="${this.logoFor(t)}" alt=""/></div>`;
    el.querySelector('b').textContent = l.name.toUpperCase();
    el.querySelector('span').textContent = l.line;
    if (face) el.querySelector('.sp-photo').appendChild(face);
    el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(this._spT); this._spT = setTimeout(() => el.classList.add('hidden'), 2800);
    this.$('statcard').classList.add('hidden'); // the spotlight carries the line this time
  }

  statCard(lines, teams) {
    const el = this.$('statcard');
    // UPDATE 5.6: the post-play lines ride on the scorebug's stat strips (bugStrips), not a card in the top-left corner.
    el.classList.add('hidden');
    this.postLines = lines?.length && this.prefs?.statCard !== false ? { lines, until: performance.now() + 6500 } : null;
    this._bugKey = null;
  }

  /** Big quick call-out of what just happened to a pass (CAUGHT / INTERCEPTED / DROPPED / INCOMPLETE ...). */
  callout(word, sub, color = '#ffffff', ms = 1600) {
    const c = this.$('callout');
    c.innerHTML = `<div class="co-word" style="--cc:${color}">${word}</div>${sub ? `<div class="co-sub">${sub}</div>` : ''}`;
    c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
    clearTimeout(this._coT);
    this._coT = setTimeout(() => c.classList.remove('show'), ms);
    this.calloutAt = performance.now();
  }

  /**
   * Scoring bottom-third (the user's reference picture, our own design): the scorer's photo (or drawn portrait) cut out over
   * angled team-color panels on the left, a dark name tag with running chevrons, and a huge chrome, grooved TOUCHDOWN (PICK SIX,
   * SAFETY) with a dark outline and a light sweep along its bottom. Slides in, holds ~3 s, wipes out. It sits right above
   * whichever scorebug layout is up (measured, so the prime-time bugs and the league ticker are covered); the stat strips and
   * scorebug notes stay hidden while it shows.
   */
  tdGraphic(team, p, word = 'TOUCHDOWN', shot = null) {
    const el = (this._tdg ||= (() => { const d = document.createElement('div'); d.id = 'tdgfx'; d.className = 'hidden'; this.root.append(d); return d; })());
    const logo = this.logoFor(team), tc = team.colors?.primary || '#1f3a8a', tc2 = team.colors?.secondary || '#111';
    el.style.setProperty('--tc', tc); el.style.setProperty('--tc2', tc2);
    el.innerHTML = `<div class="tg-panel"><i class="tg-p1"></i><i class="tg-p2"></i><i class="tg-p3"></i><img class="tg-logo" src="${logo}" alt=""/>
        <div class="tg-photo"></div></div>
      <div class="tg-tag"><span class="tg-name"></span><span class="tg-chev"><i></i><i></i><i></i><i></i></span></div>
      <div class="tg-word" data-w="${word}"><b>${word}</b><em>${word}</em></div>`;
    el.classList.toggle('long', word.length > 9);
    el.querySelector('.tg-name').textContent = p ? `${p.first || ''} ${p.last || ''}`.trim().toUpperCase() : `${team.city || ''} ${team.name || ''}`.trim().toUpperCase();
    let face = p && faceImg(p, 'tg-face', { portrait: false }); // a real photo first, then the man as he is in the game
    if (!face && shot) { face = document.createElement('img'); face.className = 'tg-face'; face.src = shot; face.alt = ''; }
    face ||= p && faceImg(p, 'tg-face');
    if (face) el.querySelector('.tg-photo').append(face);
    else el.querySelector('.tg-photo').innerHTML = `<img class="tg-face tg-teamlogo" src="${logo}" alt=""/>`;
    this.placeTd();
    this.bugNote = null; this._bugKey = null; this._tdCel = false;
    el.classList.remove('hidden', 'show', 'out'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this._tgA); clearTimeout(this._tgB);
    this._tgA = setTimeout(() => el.classList.add('out'), 3700);
    this._tgB = setTimeout(() => { el.classList.add('hidden'); el.classList.remove('show', 'out'); }, 4250);
  }

  /**
   * Coordinator lower-third (Dec 2026, the owner's reference, our own design): over the sideline cut to a coordinator, a team-color
   * band with the logo and the team name, his name big on white, OFFENSIVE / DEFENSIVE COORDINATOR on a dark strip. null hides it.
   */
  coordCard(team, name, role, secs = 2.8) {
    const el = (this._crd ||= (() => { const d = document.createElement('div'); d.id = 'coordlt'; d.className = 'hidden'; this.root.append(d); return d; })());
    clearTimeout(this._crA); clearTimeout(this._crB);
    if (!team) { el.classList.add('hidden'); el.classList.remove('show', 'out'); return; }
    el.style.setProperty('--tc', team.colors?.primary || '#1f3a8a'); el.style.setProperty('--tc2', team.colors?.secondary || '#111');
    const [first, ...rest] = String(name || 'Coordinator').split(' ');
    el.innerHTML = `<div class="cr-band"><img src="${this.logoFor(team)}" alt=""/><span>${`${team.city || ''} ${team.name || ''}`.trim().toUpperCase()}</span></div>
      <div class="cr-name"><small></small><b></b></div><div class="cr-role"><i></i><span>${role}</span></div>`;
    el.querySelector('.cr-name small').textContent = first.toUpperCase();
    el.querySelector('.cr-name b').textContent = rest.join(' ').toUpperCase() || first.toUpperCase();
    this.placeTd(el);
    el.classList.remove('hidden', 'show', 'out'); void el.offsetWidth; el.classList.add('show');
    this._crA = setTimeout(() => el.classList.add('out'), secs * 1000 - 350);
    this._crB = setTimeout(() => { el.classList.add('hidden'); el.classList.remove('show', 'out'); }, secs * 1000);
  }

  /** Keeps the scoring graphic (or the score banner) just above the scorebug (its height differs per layout and with the league ticker). */
  placeTd(el = this._tdg) {
    if (!el) return;
    const bug = this.$('scorebug');
    const r = bug && !bug.classList.contains('hidden') ? bug.getBoundingClientRect() : null;
    const inner = r && r.height ? [...bug.querySelectorAll('*')].filter((n) => !n.closest('.bug-stack')).reduce((t, n) => { const q = n.getBoundingClientRect(); return q.height && q.width ? Math.min(t, q.top) : t; }, r.top) : innerHeight;
    const off = Math.max(0, Math.round(innerHeight - Math.min(r ? r.top : innerHeight, inner)));
    el.style.setProperty('--bug', `${off}px`);
  }

  get tdUp() { return !!this._tdg && this._tdg.classList.contains('show'); }

  /** Pregame team card (Game Play 9 reference, our own design): a team-color wipe with the logo and the name, ~1.9 s, as the
   *  home team runs out. */
  logoCard(team) {
    const el = (this._lc ||= (() => { const d = document.createElement('div'); d.id = 'logocard'; d.className = 'hidden'; this.root.append(d); return d; })());
    el.style.setProperty('--tc', team.colors?.primary || '#1f3a8a'); el.style.setProperty('--tc2', team.colors?.secondary || '#111');
    el.innerHTML = `<div class="lc-bg"></div><img src="${this.logoFor(team)}" alt=""/><div class="lc-name"><small></small><b></b></div>`;
    el.querySelector('small').textContent = (team.city || '').toUpperCase();
    el.querySelector('b').textContent = (team.name || '').toUpperCase();
    el.classList.remove('hidden'); void el.offsetWidth;
    clearTimeout(this._lcT); this._lcT = setTimeout(() => el.classList.add('hidden'), 1900);
  }

  /** Zone names over the defensive play art (projected to the screen). */
  zoneLabels(zones, renderer) {
    const box = (this._zl ||= (() => { const d = document.createElement('div'); d.id = 'zonelabels'; this.root.append(d); return d; })());
    const list = zones || [];
    while (box.children.length < list.length) box.append(document.createElement('div'));
    [...box.children].forEach((d, i) => {
      const z = list[i];
      const s = z && renderer.project(z.lx ?? z.x, 0, z.lz ?? z.z);
      if (!z || !z.label || !s.visible) { d.style.display = 'none'; return; }
      if (d.textContent !== z.label) d.textContent = z.label;
      d.style.display = 'block';
      d.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(-50%, -50%)`;
    });
  }

  /** Top-right callout pill with the button that did it (catch type, going for the pick...). */
  pill(text, btn, color = '#2fbf5a', ms = 1500) {
    const p = this.$('pill');
    p.style.setProperty('--pc', color);
    p.innerHTML = `<span>${text}</span>${btn ? `<b class="btn ${btn}">${btn}</b>` : ''}`;
    p.classList.remove('hidden', 'show'); void p.offsetWidth; p.classList.add('show');
    clearTimeout(this._pillT); this._pillT = setTimeout(() => p.classList.add('hidden'), ms);
  }

  ticker(text) {
    const t = this.$('ticker');
    const d = document.createElement('div');
    d.className = 'tick';
    d.textContent = text;
    t.prepend(d);
    setTimeout(() => d.remove(), 3500);
    while (t.children.length > 3) t.lastChild.remove();
  }

  /** Update everything that depends on the game state. */
  update(session, renderer, dt, frameMs, playcallOpen) {
    this.renderer = renderer;
    // The card goes with the scorer's shot: a short celebration ended under it and it sat over the other team's huddle.
    if (this.tdUp && renderer.presentation.cel) this._tdCel = true;
    else if (this.tdUp && this._tdCel) { this._tdg.classList.add('hidden'); this._tdg.classList.remove('show'); }
    if (this.tdUp && !(this._tgPlace > performance.now())) { this._tgPlace = performance.now() + 250; this.placeTd(); }
    // Catch-type / go-for-the-pick confirmation pill (top right).
    const bl = session.sim?.ball;
    const ct = bl && bl.state === 'air' ? (bl.catchType || ([...(bl.pickT?.values() || [])].some((t) => t > 0) ? 'pick' : null)) : null;
    if (bl?.tap && bl.tap !== this._tap) this.pill(bl.tap.good ? 'GOOD TIMING!' : 'TOO EARLY', '', bl.tap.good ? '#2fbf5a' : '#e0a01a');
    this._tap = bl?.tap;
    if (ct && ct !== this._ct && !bl.tap) { // (a tapped CATCH keeps its own pill)
      const P = { aggressive: ['AGGRESSIVE CATCH!', 'Y', '#e0a01a'], rac: ['RUN AFTER CATCH!', 'X', '#2a7bff'], possession: ['POSSESSION CATCH!', 'A', '#2fbf5a'], spectacular: ['SPECTACULAR CATCH!', 'LB', '#c050e0'], pick: ['GOING FOR THE PICK!', 'Y', '#e04a3a'] }[ct];
      if (P) this.pill(P[0], P[1], P[2]);
    }
    this._ct = ct;
    // Field goal chip (bottom left) while lining up a kick: "ABR 42 YARD FG".
    const ks = session.sim;
    const fgOn = ks && ks.state === 'presnap' && session.state === 'presnap' && !playcallOpen && (ks.offPlay?.type === 'fg' || (ks.fakeLook && ks.offPlay?.fake === 'fg'));
    const kc = this.$('kickchip');
    kc.classList.toggle('hidden', !fgOn);
    if (fgOn) {
      const m = session.match, t = session.teams[m.possession];
      // Panel over the chip: kicker and the wind as the kicker sees it (arrow: up = toward the posts).
      const k = ks.players.find((p) => p.team === ks.offIdx && p.slot === 'K');
      const w = ks.wind || { x: 0, z: 0 };
      const mph = Math.round(Math.hypot(w.x, w.z) * 2.045);
      const deg = Math.round(Math.atan2(w.z * ks.dir, w.x * ks.dir) * 180 / Math.PI);
      const ln = k && m.stats.players[`${ks.offIdx}:${k.rid}`]; // X12: his kicks so far this game
      const today = ln && (ln.fgAtt || ln.xpAtt) ? `<div><small>TODAY</small><b>${ln.fgMade}/${ln.fgAtt}<small> FG</small>${ln.xpAtt ? ` ${ln.xpMade}/${ln.xpAtt}<small> XP</small>` : ''}</b></div>` : '';
      const wind = mph < 3 ? '<b>CALM</b>' : `<svg class="kc-arrow" viewBox="-10 -10 20 20" style="transform:rotate(${deg}deg)"><path d="M0 -8 L6 0 L2 0 L2 8 L-2 8 L-2 0 L-6 0 Z"/></svg><b>${mph}<small> MPH</small></b>`;
      const html = `<div class="kc-panel"><div class="kc-top">${m.phase === 'try' ? 'EXTRA POINT' : 'FIELD GOAL'}</div>
        <div class="kc-rows"><div><small>KICKER</small><b>${k ? `${k.name}` : '—'}</b></div>${today}<div class="kc-wind"><small>WIND</small><span>${wind}</span></div>${session.isHuman(m.possession) ? '<div class="kc-aim"><small>AIM KICK</small><b class="btn LS">LS</b></div>' : ''}</div></div>
        <div class="kc-chip"><span class="kc-abbr" style="--tc:${t?.colors?.primary || '#333'}">${t?.abbr || ''}</span>${fgDistance(m.phase === 'try' ? 85 : m.yardLine)} YARD ${m.phase === 'try' ? 'PAT' : 'FG'}</div>`;
      if (kc._h !== html) { kc._h = html; kc.innerHTML = html; }
    }
    this._bugTop = this.$('scorebug').getBoundingClientRect().top; // read layout before this frame's writes
    const m = session.match;
    const sim = session.sim;
    this.renderBug(session);
    // Scoring drive card (Game Play 9 reference): after a TD / FG, while the teams set up for the kickoff: team logo,
    // SCORING DRIVE, plays / yards / time, ~5 s.
    const dc = this.$('drivecard');
    // Only a drive from THIS game that put points up (a card left over from an earlier game used to show at the
    // opening kickoff).
    if (this.pendingDrive && (this.pendingDrive.match !== m || !(m.score[this.pendingDrive.team] > 0))) this.pendingDrive = null;
    if (this.pendingDrive && m.phase === 'kickoff' && (session.state === 'playcall' || session.state === 'presnap')) {
      const d = this.pendingDrive, t = m.teams[d.team];
      this.pendingDrive = null;
      dc.innerHTML = `<div class="dv-logo" style="--tc:${t.colors.primary}"><img src="${this.logoFor(t)}" alt=""/></div><div class="dv-body"><div class="dv-title" style="--tc:${t.colors.primary}">SCORING DRIVE</div>
        <div class="dv-stats"><div><small>PLAYS</small><b>${d.plays}</b></div><div><small>YARDS</small><b>${d.yards}</b></div><div><small>TIME</small><b>${clockText(d.secs)}</b></div></div></div>`;
      dc.classList.remove('hidden'); this.driveT = 5;
    }
    if (this.driveT > 0 && (this.driveT -= dt) <= 0) dc.classList.add('hidden');
    dc.classList.toggle('under-calls', TOUCH && playcallOpen); // on a phone it covered the kickoff card and TIMEOUT
    // Milestone watch over the scorebug: at the line on every fourth play (6 s), never with a kick or in practice.
    const ms = this.$('milestone');
    const msOn = session.state === 'presnap' && sim?.state === 'presnap' && !sim.kickLook && !session.practice && !playcallOpen
      && (m.playLog?.length || 0) >= 8 && m.playLog.length % 4 === 2 && performance.now() - (this._bugSince || 0) < 6000;
    const mi = msOn ? milestone(m) : null;
    ms.classList.toggle('hidden', !mi);
    if (mi) {
      ms.style.bottom = `${Math.round(innerHeight - (this._bugTop || innerHeight) + 8)}px`;
      const key = `${mi.name}|${mi.label}|${mi.v}`;
      if (ms.dataset.key !== key) {
        ms.dataset.key = key;
        const t = m.teams[mi.team];
        ms.innerHTML = `<span class="ms-tag">MILESTONE WATCH</span><span class="ms-team" style="--tc:${t.colors.primary}">${t.abbr}</span>
          <span class="ms-name">${mi.pos} ${mi.name}</span><span class="ms-what"><b>${mi.v}</b> / ${mi.goal} ${mi.label}</span>
          <span class="ms-bar"><i style="width:${Math.round(mi.k * 100)}%;--tc:${t.colors.primary}"></i></span>`;
      }
    }
    this.renderTicker(session);
    if ((this.bannerT -= dt) <= 0) this.$('banner').classList.add('hidden');
    if ((this.flagT -= dt) <= 0) this.$('flagbox').classList.add('hidden');
    this.pbpDrive = Math.max(0, (this.pbpDrive || 0) - dt);
    if (this.halfT > 0 && (this.halfT -= dt) <= 0) this.$('halfcard').classList.add('hidden');
    if (this.pbpT > 0 && (this.pbpT -= dt) <= 0) this.$('pbp').classList.add('hidden');
    // Hide the stat card once the next play is snapped (or after a few seconds).
    if ((this.statT -= dt) <= 0 || (sim && sim.state === 'live' && session.state === 'live')) this.$('statcard').classList.add('hidden');

    const pre = session.state === 'presnap' && sim && sim.state === 'presnap' && !playcallOpen;
    const pn = this.$('playname');
    // The user's call: the play name isn't shown on screen (it gave the play away and cluttered the broadcast look).
    pn.classList.add('hidden');
    if (false) {
      const human = session.humanSide;
      const play = human === 'offense' ? sim.offPlay : sim.defPlay;
      const hot = play.hot ? Object.entries(play.hot).map(([s, r]) => `${s} ${r.replace('_', ' ')}`).join(', ') : '';
      const html = `<small>${human === 'offense' ? play.concept || 'Offense' : 'Defense'}</small><b>${play.name}</b>${hot ? `<em>Hot: ${hot}</em>` : ''}`;
      if (pn._h !== html) { pn._h = html; pn.innerHTML = html; }
    }
    const hint = this.$('hint');
    let h = '';
    const timeout = session.match.phase === 'kickoff' || session.practice ? '' : '<b class="btn view">View</b> Timeout'; // a kickoff refuses one (match.js)
    const career = session.lock !== null && session.lock !== undefined && sim && sim.lockId >= 0 && !session.watching;
    if (session.coach) h = pre ? `Coach: your team runs the play &nbsp; ${timeout}` : '';
    else if (pre && career && !session.calls(session.humanSide === 'offense' ? session.offTeam : session.defTeam)) {
      const me = sim.players[sim.lockId];
      h = TOUCH ? '' : `Career: you're <b>#${me.number} ${me.name || ''}</b> (${me.pos}) &nbsp; the CPU calls and snaps &nbsp; ${timeout}`;
    } else if (pre && session.humanSide === 'offense') {
      const kickLook = sim.kickLook;
      const mp = sim.meter?.phase;
      if (kickLook && (mp === 'power' || mp === 'accuracy')) h = TOUCH ? '' : mp === 'power' ? '<b class="btn A">A</b> Set power at the 100 line' : `<b class="btn A">A</b> Set accuracy at the mark${sim.offPlay.type === 'kickoff' ? '' : ' &nbsp; (the snap follows)'}`;
      else h = kickLook ? `${TOUCH ? 'Tap KICK 3 times: start, power, aim.' : `${fgTag(session, sim)}<b class="btn A">A</b> Start kick meter`} &nbsp; ${TOUCH ? 'Stick' : 'Left stick'}: ${sim.offPlay.type === 'fg' || sim.offPlay.fake === 'fg' ? 'aim (▲▼ height)' : sim.offPlay.kick === 'onside' ? 'aim ◀︎▶︎' : `landing spot${spotText(sim)}`}${!TOUCH && (sim.offPlay.type === 'punt' || sim.offPlay.fake === 'punt') ? ` &nbsp; <b class="btn Up">▲</b><b class="btn Down">▼</b> Punt: <b>${{ normal: 'Normal', coffin: 'Coffin corner', pooch: 'Pooch' }[sim.kickStyle || 'normal']}</b>` : ''}${timeout ? ` &nbsp; ${timeout}` : ''}${windTag(sim)}`
        : ''; // no button row at the line (the owner): H and Settings show the controls
      if (!h && session.scenario) h = `Goal: ${scenarioById(session.scenario.id).desc}`;
      // A phone player reads nothing else: say what to do for the first few plays.
      if (!h && TOUCH && !kickLook && !sim.offPlay.fake && session.plays < 20 && !session.drill) h = sim.offPlay.type === 'run' ? 'Tap SNAP, then steer your runner with your left thumb' : 'Tap SNAP, then tap a number to throw to him';
    } else if (pre && session.humanSide === 'defense' && !sim.kickLook && session.plays < 20 && !session.twoPlayer && sim.players[sim.controlledId]) {
      h = `You're <b>#${sim.players[sim.controlledId].number}</b>, the man with the ring.${TOUCH ? ' Tackle whoever gets the ball.' : session.settings.noDelay ? ' Press <b class="btn X">X</b> to tackle when the ring turns gold.' : ' When the ring turns gold, press: <b class="btn X">X</b> tackle, <b class="btn A">A</b> beat a block, <b class="btn Y">Y</b> intercept.'}`;
    } else if (pre && session.humanSide === 'defense' && sim.kickLook) h = `${fgTag(session, sim)}${TOUCH ? '' : retTag(sim)}${sim.kickLook && !TOUCH && sim.offPlay.type !== 'kickoff' ? (sim.offPlay.type === 'fg' || sim.offPlay.fake === 'fg' ? 'Edge rush: come off the end, <b class="btn X">X</b> dive across the kick as it\'s struck (<b class="btn A">A</b> jump) &nbsp; ' : 'Block: beat the wall, <b class="btn A">A</b> jump / <b class="btn X">X</b> lay out at the kick &nbsp; ') : ''}${timeout}`;
    else if (sim && sim.state === 'live' && sim.kick && session.humanSide === 'defense' && sim.ball.state === 'kick' && sim.kick.type !== 'fg') h = sim.kick.type === 'punt' ? `<b class="btn Y">Y</b> Fair catch &nbsp; <b class="btn X">X</b> Kneel in end zone` : `<b class="btn X">X</b> Kneel in end zone (touchback)`;
    else if (sim && sim.state === 'live' && session.humanSide === 'defense' && sim.players[sim.controlledId]?.engagement?.d === sim.players[sim.controlledId]) h = !TOUCH ? rushHint(sim, sim.players[sim.controlledId]) : session.plays < 20 ? runnerOut(sim, sim.players[sim.controlledId]) ? 'Blocked: tap BREAK FREE to get to the ball' : session.settings.noDelay ? 'Blocked: tap the big button to get free' : 'Blocked: tap for power, or push the stick sideways first for speed' : '';
    else if (!TOUCH && sim && sim.state === 'live' && sim.ball.state === 'air' && !sim.kick && session.humanSide === 'offense' && sim.ball.intended === sim.controlledId) {
      const ct = sim.ball.catchType;
      const o = (btn, k, label) => `<b class="btn ${btn}">${btn}</b> ${ct === k ? `<u>${label}</u>` : label}`;
      // The keyboard has no catch types (the keys would do nothing): only say the catch is automatic.
      h = mouseMode() ? 'Your receiver catches it by himself' : `He catches it by himself. Your choice: &nbsp; ${o('A', 'possession', 'Possession')} &nbsp; ${o('X', 'rac', 'Run after catch')} &nbsp; ${o('Y', 'aggressive', 'Aggressive catch')} &nbsp; ${o('LB', 'spectacular', 'Spectacular')}`;
    } else if (sim && sim.state === 'live' && sim.ball.state === 'air' && !sim.kick && session.humanSide === 'defense') h = TOUCH ? '' : '<b class="btn Y">Y</b> Ball hawk &nbsp; <b class="btn X">X</b> Swat &nbsp; <b class="btn A">A</b> Play receiver &nbsp; <b class="btn B">B</b> Switch man';
    else if (!TOUCH && sim && sim.state === 'live' && session.humanSide === 'defense' && !sim.kick && session.plays < 20 && !session.twoPlayer && sim.ball.state === 'held' && !(sim.players[sim.ball.carrier]?.slot === 'QB' && !sim.passThrown && !sim.qbCrossed)) h = '<b class="btn X">X</b> Dive tackle &nbsp; <b class="btn A">A</b> Break down &nbsp; RS ↑ Hit stick &nbsp; <b class="btn B">B</b> Switch man';
    else if (sim && sim.meter && sim.state === 'live' && !sim.kick?.launched) h = sim.meter.phase === 'power' ? '<b class="btn A">A</b> Set power' : sim.meter.phase === 'accuracy' ? '<b class="btn A">A</b> Set accuracy — stop at the line!' : '';
    else if (TOUCH && sim && sim.state === 'live' && session.plays < 20 && session.humanSide === 'offense' && session.calls(session.offTeam) && sim.offPlay.type === 'pass' && !sim.kick && !sim.passThrown && sim.ball.state === 'held' && sim.players[sim.ball.carrier]?.slot === 'QB' && !session.drill) h = 'Tap a number to throw. Hold it for a harder throw';
    if (TOUCH && !h && sim?.state === 'live' && (sim.offPlay.type === 'kickoff' || sim.offPlay.type === 'punt') && sim.ball.carrier === sim.controlledId && session.plays < 20) h = 'Run it back: left thumb steers, SPRINT goes faster';
    // Computer lessons and the first drive: half of new players left inside lesson 1, so the one thing to do now is said big, by the players.
    const lesson = !TOUCH && sim && (session.drill ? drillDef(session.drill.id).tutorial : session.settings.noDelay && session.plays < 20) && session.humanSide === 'offense' && !sim.kickLook;
    if (lesson) {
      const run = sim.offPlay.type === 'run', keys = mouseMode();
      h = pre ? `<span class="snapbtn">${padText(keys ? 'Press SPACE to snap the ball (or click here)' : 'Press A (Space) to snap the ball')}</span>`
        : sim.state !== 'live' ? '' : run ? padText(keys ? 'Run with W A S D or the arrow keys. Hold SHIFT to go faster' : 'Steer with the left stick (WASD), hold RT (Shift) to go faster')
        : !sim.passThrown && sim.ball.state === 'held' ? (keys ? 'Press 1, 2, 3, 4 or 5 to throw to that man' : 'Press the button over a man to throw to him') : h;
    }
    hint.classList.toggle('lessonhint', !!lesson);
    if (TOUCH) h = chips(h);
    // Audible / hot route menus replace the hint.
    const au = this.$('audible');
    // Online: only your own pre-snap menus (the other player's audible would give their play away).
    const a = pre && (this.onlineTeam == null || session.audible?.team === this.onlineTeam) ? session.audible : null;
    au.classList.toggle('hidden', !a);
    // 2 players: the menu's choices are covered unless the player holds D-pad ▲ (the other player looks away).
    au.classList.remove('secret'); // 2 players: menus are visible (UPDATE 5.5: no look-away, the user's call)
    if (a) {
      const key = a.mode === 'menu' ? 'm' + a.options.map((o) => o.play.id).join() : a.mode === 'subs' ? `subs${a.step}${a.idx}` : a.mode + (a.title || '') + (a.slot || '');
      if (au.dataset.key !== key) {
        au.dataset.key = key;
        if (a.mode === 'menu') {
          au.innerHTML = `<div class="au-title">${a.title || (session.humanSide === 'offense' ? 'Audible' : 'Defensive audible')}</div>` +
            a.options.map((o) => `<div class="au-row"><b class="btn ${o.btn}">${o.btn}</b><span>${o.label}</span><small>${o.play.name}</small></div>`).join('') +
            `<div class="au-foot"><b class="btn LB">LB</b> cancel${session.twoPlayer ? ' &nbsp; hold ▲ to see' : ''}</div>` +
            (TOUCH && session.humanSide === 'offense' ? '<div class="au-tip">New route for one man: close this and tap him.</div>' : '');
        } else if (a.mode === 'subs') {
          // Substitutions at the line: the eleven with their legs, then the bench at that spot.
          const bar = (e) => `<i class="su-leg"><i style="width:${Math.round(e * 100)}%;background:${e > 0.75 ? '#3fd07a' : e > 0.5 ? '#f2c94c' : '#f0645a'}"></i></i>`;
          const rows = a.step === 'pick'
            ? a.rows.map((r, i) => `<div class="au-row su-row${i === a.idx ? ' on' : ''}"><b class="key">${r.slot}</b><span>${r.name}</span>${bar(r.energy)}</div>`)
            : a.bench.map((r, i) => `<div class="au-row su-row${i === a.idx ? ' on' : ''}"><b class="key">${r.ovr}</b><span>#${r.number} ${r.name}</span>${bar(r.energy)}</div>`);
          au.innerHTML = `<div class="au-title">${a.step === 'pick' ? 'Substitution' : `In for ${a.rows[a.pick].name}`}</div>` + rows.join('') +
            `<div class="au-foot"><b class="key">▲▼</b> pick &nbsp; <b class="btn A">A</b> ${a.step === 'pick' ? 'sub him out' : 'send him in'} &nbsp; <b class="btn B">B</b> back</div>`;
          if (TOUCH) {
            au.querySelector('.au-foot').outerHTML = '<div class="au-row" data-b="B"><span>Back</span></div>';
            au.querySelectorAll('.su-row').forEach((el, i) => el.addEventListener('click', () => { a.idx = i; session.subsInput(a, { pressed: { A: true } }); }));
          }
        } else if (TOUCH && a.mode === 'hot' && a.slot) {
          au.innerHTML = `<div class="au-title">${a.name}</div><div class="au-routes">${PHONE_ROUTES.map(([r, label, d]) => `<div class="au-route" data-route="${r}"><svg viewBox="0 0 40 40"><path d="${d}"/></svg>${label}</div>`).join('')}</div><div class="au-foot"><b class="btn LB">LB</b> cancel</div>`;
          for (const el of au.querySelectorAll('.au-route')) el.addEventListener('click', (e) => { e.stopPropagation(); session.hotPick = el.dataset.route; });
        } else if (a.mode === 'dhot') {
          au.innerHTML = `<div class="au-title">Hot route: ${a.name} (${a.slot})</div>` +
            a.options.map((o) => `<div class="au-row"><b class="btn ${o.btn}">${o.btn}</b><span>${o.label}</span></div>`).join('') +
            `<div class="au-foot"><b class="btn LB">LB</b> cancel</div>`;
        } else if (a.mode === 'adjust' || a.mode === 'protect' || a.mode === 'preplay') {
          au.innerHTML = `<div class="au-title">${a.mode === 'protect' ? 'Protection' : a.title || 'Coverage'}</div>` +
            a.options.map((o) => `<div class="au-row" data-b="${o.btn}"><b class="${o.glyph ? 'key' : `btn ${o.btn}`}">${o.glyph || o.btn}</b><span>${o.label}</span></div>`).join('') +
            `<div class="au-foot"><b class="btn LB">LB</b> cancel</div>`;
        } else if (a.mode === 'motion' && !a.slot) {
          au.innerHTML = `<div class="au-title">Motion</div><div class="au-row"><span>${TOUCH ? 'Tap the man on the field' : "Press a receiver's button"}</span></div><div class="au-foot"><b class="btn LB">LB</b> cancel</div>`;
        } else if (TOUCH && a.mode === 'motion') {
          au.innerHTML = `<div class="au-title">Motion: ${a.slot}</div><div class="au-row" data-b="Left"><span>Send him left</span></div><div class="au-row" data-b="Right"><span>Send him right</span></div><div class="au-foot"><b class="btn LB">LB</b> cancel</div>`;
        } else if (a.mode === 'motion') {
          au.innerHTML = `<div class="au-title">Motion: ${a.slot}</div><div class="au-row"><b class="key">◀︎▶︎</b><span>Toward the ball: across · away: wider</span></div><div class="au-foot"><b class="btn LB">LB</b> cancel</div>`;
        } else if (!a.slot) {
          au.innerHTML = `<div class="au-title">Hot route</div><div class="au-row"><span>${TOUCH ? 'Tap the receiver on the field' : "Press a receiver's button"}</span></div><div class="au-foot"><b class="btn LB">LB</b> cancel</div>`;
        } else {
          au.innerHTML = `<div class="au-title">Hot route: ${a.slot}</div>` +
            [['▲', 'Go'], ['▼', 'Hitch'], ['◀︎▶︎ in', 'Slant'], ['◀︎▶︎ out', 'Quick out']].map(([k, v]) => `<div class="au-row"><b class="key">${k}</b><span>${v}</span></div>`).join('') +
            `<div class="au-row"><b class="btn A">A</b><span>Block</span></div><div class="au-foot"><b class="btn LB">LB</b> cancel</div>`;
        }
      }
      h = '';
    } else au.dataset.key = '';
    h = padText(h);
    if (hint._h !== h) { hint._h = h; hint.innerHTML = h; } // unchanged text: no re-parse / relayout every frame
    hint.classList.toggle('hidden', !h || playcallOpen);
    this.$('pbp').style.visibility = playcallOpen ? 'hidden' : '';

    // Accept / decline a penalty against the CPU.
    const pb = this.$('penaltybox');
    const pen = session.state === 'penalty' ? session.pendingPenalty : null;
    pb.classList.toggle('hidden', !pen || session.penaltyHold > 0); // EK4: after the referee's announcement shot
    if (pen && pb.dataset.key !== pen.choice.name + pen.choice.accept) {
      pb.dataset.key = pen.choice.name + pen.choice.accept;
      const c = pen.choice, ti = session.humanTeam, me = session.teams[ti];
      // EK5 (the owner's picture): bottom corner on the choosing team's end of the scorebug (home right, visitors left)
      pb.classList.toggle('pb-r', ti === 0); pb.classList.toggle('pb-l', ti !== 0);
      pb.style.setProperty('--tc', me?.colors?.primary || me?.primary || '#2a6f80');
      const sub = (t) => String(t).replace(/ on ([A-Z]{2,4}) /, (m, ab) => ` on ${ab === me?.abbr ? 'own' : 'opp'} `);
      pb.innerHTML = `<div class="pb-head"><span>${c.name}</span><b>${c.yards} YDS</b></div>
        <div class="pb-body">
        <div class="pb-opt"><b class="btn A">A</b><div><div class="pb-label">Accept${pen.recommend ? ' <small>recommended</small>' : ''}</div><div class="pb-sub">${sub(c.accept)}</div></div></div>
        <div class="pb-opt"><b class="btn X">X</b><div><div class="pb-label">Decline${pen.recommend ? '' : ' <small>recommended</small>'}</div><div class="pb-sub">${sub(c.decline)}</div></div></div>
        </div>
        <div class="pb-foot"><span>Choose</span><i><img src="${this.logoFor(me)}" alt=""/></i></div>`;
      // The fouling team's card on the other side: who, the foul, the yards; "Waiting" while the other side picks.
      const fl = pen.foul || {}, ft = session.teams[1 - ti], fp = fl.player && ft?.roster?.find((q) => q.id === fl.player.rid);
      const pf = this.$('penaltyfoul');
      pf.classList.toggle('pb-r', ti !== 0); pf.classList.toggle('pb-l', ti === 0);
      pf.style.setProperty('--tc', ft?.colors?.primary || ft?.primary || '#2a2a2a');
      pf.innerHTML = `<div class="pf-head">PENALTY</div>
        <div class="pf-top"><img class="pf-logo" src="${this.logoFor(ft)}" alt=""/><div class="pf-ph"></div>${fp ? `<span class="pf-tag">${fp.pos} #${fp.number}</span>` : ''}</div>
        <div class="pf-name">${fp ? `${fp.first} ${fp.last}` : (ft?.name || '')}</div>
        <div class="pf-body"><span>${c.name}</span><b>${c.yards} YDS</b></div>
        <div class="pb-foot pf-foot"><i><img src="${this.logoFor(ft)}" alt=""/></i><span>Waiting</span></div>`;
      const face = fp && faceImg(fp, 'pf-face');
      if (face) pf.querySelector('.pf-ph').append(face);
    } else if (!pen) pb.dataset.key = '';
    this.$('penaltyfoul').classList.toggle('hidden', !pen || session.penaltyHold > 0);

    // A questionable player cleared to return: put him back in or not (shown with the re-injury risk).
    const ib = this.$('injurybox');
    const pi = session.state === 'injury' ? session.pendingInjury : null;
    ib.classList.toggle('hidden', !pi);
    if (pi && ib.dataset.key !== String(pi.rid)) {
      ib.dataset.key = String(pi.rid);
      const risk = (pi.risk || 'low').toUpperCase();
      const it = session.teams[pi.team], ip = it.roster.find((q) => q.id === pi.rid), bk = pi.backup;
      ib.style.setProperty('--tc', it.colors.primary);
      ib.innerHTML = `<div class="ib-head">Injury Report</div>
        <div class="ib-top"><div class="ib-pic"><img class="ib-logo" src="${this.logoFor(it)}" alt=""/></div>
        <div class="ib-info"><p>${pi.type || `Hurt ${pi.part || 'body'}`}, will return soon.</p><div>Risk of injury <b class="risk-${pi.risk || 'low'}">${risk}</b></div></div></div>
        <div class="ib-name">${pi.name}<small>${pi.pos} #${pi.number}</small></div>
        <div class="ib-opt"><b class="btn A">A</b><span>Keep</span><i>${pi.name}</i><b>${ip?.ovr ?? ''}</b></div>
        <div class="ib-opt"><b class="btn X">X</b><span>Substitute</span><i>${bk ? `${bk.first} ${bk.last}` : 'Next man up'}</i><b>${bk?.ovr ?? ''}</b></div>`;
      const face = ip && faceImg(ip, 'ib-face');
      if (face) ib.querySelector('.ib-pic').append(face);
    } else if (!pi) ib.dataset.key = '';

    // Crowd noise meter (the visitors at the line on a big down): a teal box top-left, big "dB" read-out over a
    // segmented bar. The dB number is display only (level 0.5..1 -> ~96..115 dB) with a small flicker.
    const nz = this.$('noise');
    const level = pre && !session.practice ? crowdNoise(session.match) : 0;
    const cardUp = !this.$('statcard').classList.contains('hidden');
    nz.classList.toggle('hidden', level < 0.5 || playcallOpen || cardUp);
    if (level >= 0.5) {
      this.nzT = (this.nzT || 0) + dt;
      if (this.nzT > 0.18 || !nz.firstChild) {
        this.nzT = 0;
        const db = Math.round(77 + level * 38 + (Math.sin(performance.now() * 0.011) + Math.sin(performance.now() * 0.0047)) * 1.2);
        const segs = 20, lit = Math.round(Math.min(1, (db - 70) / 45) * segs);
        const key = `${db}`;
        if (nz.dataset.key !== key) {
          nz.dataset.key = key;
          nz.innerHTML = `<small>CROWD NOISE</small><div class="nz-db"><b>${db}</b><span>dB</span></div>
            <div class="nz-bar">${Array.from({ length: segs }, (_, i) => `<i class="${i < lit ? (i >= segs - 4 ? 'on hot' : 'on') : ''}"></i>`).join('')}</div>`;
        }
      }
    }

    // Skills drill: name, rep and score.
    const db = this.$('drillbar');
    const dr = session.drill;
    db.classList.toggle('hidden', !dr || playcallOpen);
    if (dr) {
      db.classList.toggle('live', session.sim?.state === 'live'); // a phone's card would cover a receiver's number
      const key = `${dr.id}:${dr.rep}:${dr.score}`; // both first lessons start at 0:0
      if (db.dataset.key !== key) {
        db.dataset.key = key;
        const D = drillDef(dr.id);
        const last = dr.log[dr.log.length - 1];
        if (D.tutorial) {
          db.classList.add('lesson');
          // A phone gets the same short tips: the thumb hint alone never said tap SNAP or use the stick.
          const tips = (TOUCH ? D.touchTips : mouseMode() && D.mouseTips || D.tips).map((t) => `<li>${padText(t)}</li>`).join('');
          db.innerHTML = `<span>Lesson ${D.lesson}: ${D.name}</span><small>Try ${Math.min(dr.rep + 1, D.reps)}/${D.reps}</small>` +
            `<ol>${tips}</ol>${last && !last.pts ? `<em>${last.text}</em>` : ''}` +
            (TOUCH ? '<div class="lesson-btns"><button data-go="exit">Exit</button><button data-go="skip">Skip</button></div>' : '');
          db.onclick = (e) => { if (e.target.dataset.go) this.onLesson?.(e.target.dataset.go); };
        } else {
          db.classList.remove('lesson');
          db.innerHTML = `<span>${D.name}</span><small>Rep ${Math.min(dr.rep + 1, D.reps)}/${D.reps}</small><b>${dr.score}</b>${last ? `<small>${last.text} (${last.pts > 0 ? '+' : ''}${last.pts})</small>` : ''}`;
        }
      }
    }

    // Close call: challenge window for the human it went against, then "under review".
    const rb = this.$('reviewbox');
    const rv = session.state === 'review' ? session.review : null;
    rb.classList.toggle('hidden', !rv);
    if (rv) {
      const key = rv.phase + rv.booth + rv.by;
      if (rb.dataset.key !== key) {
        rb.dataset.key = key;
        const m = session.match;
        const left = (m.challenges || [2, 2])[rv.hurt];
        const head = rv.phase === 'call' ? 'Close call' : rv.booth ? 'Booth review' : `${session.teams[rv.by].abbr} challenge`;
        rb.innerHTML = `<div class="pb-head"><span>${head}</span><b>${rv.phase === 'call' ? '' : 'UNDER REVIEW'}</b></div>
          <div class="pb-opt"><div><div class="pb-label">${rv.text}</div>${rv.phase === 'call' ? `<div class="pb-sub">${left} challenge${left === 1 ? '' : 's'} left · a lost challenge costs a timeout</div>` : ''}</div></div>
          ${rv.phase === 'call' ? `<div class="pb-opt"><span class="tap-opt"><b class="btn Y">Y</b><div class="pb-label">Challenge</div></span><span class="tap-opt" style="margin-left:18px"><b class="btn A">A</b><div class="pb-label">Play on</div></span></div>` : ''}
          <div class="rb-bar"><i></i></div>`;
      }
      const T = rv.phase === 'call' ? 3.5 : 3.2;
      rb.querySelector('.rb-bar i').style.width = `${Math.min(100, (rv.t / T) * 100)}%`;
    } else rb.dataset.key = '';

    // Name tags under the player you control and, if it's someone else, the ball carrier.
    const [tagMe, tagOther] = this.root.querySelectorAll('.tag');
    const showTags = sim && sim.state !== 'dead' && !this.artOn && this.prefs?.nameTags !== false && session.humanTeam !== null && !playcallOpen && session.state !== 'playcall';
    const me = showTags ? sim.players[sim.controlledId] : null;
    const carrier = showTags && sim.state !== 'presnap' ? sim.carrier() : null;
    this.placeTag(tagMe, me && me.team === session.humanTeam ? me : null, renderer, session);
    this.placeTag(tagOther, carrier && carrier !== me ? carrier : null, renderer, session);

    // The slanted down & distance tag sits on the turf beside the ball before every scrimmage snap; holding RT adds the names.
    const tagOn = sim && !playcallOpen && !(renderer.boardT > 0) && sim.state === 'presnap' && session.state === 'presnap' && session.match.phase === 'scrimmage' && !sim.isKick && !sim.offPlay.fake; // (fakes stay off it: a real punt shows none)
    this.artOverlay((this.artOn || tagOn) && !playcallOpen ? sim : null, renderer, session, !!this.artOn);

    // Receiver icons while the human QB can still throw.
    // 2 players: every eligible man keeps a button before the snap and, on a run, until the handoff (play action / draws
    // look like passes); the buttons are the same ones a pass play gives (sim.computeIcons, 2P).
    const qbHas = sim && sim.ball.carrier >= 0 && sim.players[sim.ball.carrier]?.slot === 'QB' && sim.ball.state === 'held';
    const two = session.twoPlayer && sim && !sim.isKick && !sim.offPlay.fake && (sim.state === 'presnap' || (sim.offPlay.type !== 'pass' && qbHas && sim.t < 2.5));
    const showIcons = sim && !playcallOpen && (two || (sim.humanTeam === sim.offIdx && session.calls(session.offTeam) && (sim.offPlay.type === 'pass' || (sim.offPlay.rpo && !sim.handedOff)) && !sim.kickLook)) && !sim.passThrown && !sim.qbCrossed && sim.state !== 'dead';
    if (two && (!sim._allIcons || sim._allIconsKey !== sim.offPlay)) { sim._allIcons = sim.iconMap(true); sim._allIconsKey = sim.offPlay; }
    const iconSet = two ? sim._allIcons : sim?.icons;
    // While a human's pass is in the air the target keeps his button, smaller (the reference: you see who it's going to).
    const airTo = sim && !two && sim.humanTeam === sim.offIdx && sim.ball.state === 'air' && sim.ball.kind !== 'pitch' ? sim.ball.intended : -1;
    const mouse = mouseMode() || document.body.classList.contains('touch-on');
    for (const [btn, elx] of Object.entries(this.icons)) {
      // Keyboard + mouse: only while a pre-snap menu asks for a receiver's button (hot route, motion); the throw goes by the spot under the mouse.
      const n = this.nums?.[btn]; // phone receiver buttons: his number and color
      const id = mouse && n === undefined && !two && !(session.audible && sim?.state === 'presnap') ? undefined : iconSet?.[btn], air = airTo >= 0 && id === airTo && !this._cm; // the catch bar takes its place
      elx.classList.toggle('air', air);
      if (!(showIcons || air) || id === undefined) { elx.style.display = 'none'; continue; }
      elx.textContent = n !== undefined ? n + 1 : mouse ? keysFor(btn)[0] || btn : btn;
      elx.classList.toggle('num', n !== undefined);
      elx.style.background = REC_COLORS[n] || ICON_COLORS[btn]; elx.style.setProperty('--c', REC_COLORS[n] || ICON_COLORS[btn]);
      const p = sim.players[id];
      const s = renderer.project(p.x, p.height + 0.25, p.z);
      // The back stands behind the quarterback: his button moves aside, or it hides the passer (and the rush on him).
      const qb = sim.players.find((q) => q.slot === 'QB' && q.team === p.team);
      if (qb && qb !== p && (sim.state === 'presnap' || qbHas)) { const q = renderer.project(qb.x, qb.height + 0.25, qb.z); if (Math.hypot(s.x - q.x, s.y - q.y) < 60) s.x = q.x + (s.x < q.x ? -60 : 60); }
      elx.style.display = s.visible ? 'flex' : 'none';
      elx.style.transform = n !== undefined ? `translate(${s.x - 24}px, ${s.y - 50}px)` : `translate(${s.x - 14}px, ${s.y - 30}px)`;
    }
    // UB8: catch-timing bar over the human's receiver (Settings → Catch timing), the reference: yellow | green | red, the needle
    // sweeping to the ball's arrival; a press fills the bar with the zone it hit, then it fades. Zones match passing.js grades.
    const cmEl = this.$('catchmeter'), b = sim?.ball;
    if (sim?.cfg.catchTiming && !mouseMode() && b.state === 'air' && b.intended >= 0 && b.kind !== 'pitch' && b.kind !== 'throwaway' && sim.humanTeam === sim.offIdx) {
      const left = b.T - b.t, early = b.ctAt != null ? b.T - b.ctAt : null;
      if (left < CM_SPAN) this._cm = { id: b.intended, x: 1 - (left + CM_LATE) / (CM_SPAN + CM_LATE), fill: early == null ? null : early < 0.2 ? 'g' : early < 0.45 ? 'y' : 'r', fade: 0 };
    } else if (this._cm && !this._cm.fade) this._cm.fade = performance.now();
    const cm = this._cm, cmA = cm ? (cm.fade ? 1 - (performance.now() - cm.fade) / 600 : 1) : 0;
    if (cmA <= 0) this._cm = null;
    const cmP = cmA > 0 && sim?.players[cm.id], cmS = cmP && renderer.project(cmP.x, cmP.height + 0.55, cmP.z);
    cmEl.classList.toggle('hidden', !cmS?.visible);
    if (cmS?.visible) {
      cmEl.style.transform = `translate(${Math.round(cmS.x)}px, ${Math.round(cmS.y)}px) translate(-50%, -100%)`;
      cmEl.style.opacity = cmA;
      cmEl.dataset.fill = cm.fill || '';
      cmEl.querySelector('.cm-needle').style.left = `${clamp(cm.x, 0, 1) * 100}%`;
    }
    this.movePrompt(sim, renderer);
    // Tush push timing bar.
    const pm = this.$('pushmeter');
    // At the line before the snap (the reference video): over the middle of the line, the needle sweeping; the old in-play window too.
    const pushPre = sim?.offPlay?.push && sim.state === 'presnap' && session.state === 'presnap' && !playcallOpen && session.isHuman?.(sim.offIdx) && session.on?.(sim.offIdx) !== false;
    const pushOn = pushPre || (sim?.offPlay?.push && sim.state === 'live' && sim.push && sim.push.quality === null && session.isHuman?.(sim.offIdx) && !session.coach);
    pm.classList.toggle('hidden', !pushOn);
    if (pushOn) {
      pm.querySelector('.pm-needle').style.left = `${sim.pushNeedle() * 100}%`;
      const sp = renderer.project(sim.losX + sim.dir * 2, 1.9, sim.ballZ);
      if (sp.visible) { pm.style.left = `${Math.round(sp.x)}px`; pm.style.top = `${Math.round(sp.y)}px`; pm.style.bottom = 'auto'; }
    }
    // Kick meter.
    const km = this.$('kickmeter');
    const meter = sim?.meter;
    const showMeter = meter && ['presnap', 'live'].includes(session.state) && sim.kickLook && (sim.state === 'presnap' || !sim.kick?.launched) && !playcallOpen;
    km.classList.toggle('hidden', !showMeter);
    if (showMeter) {
      // On the turf just right of the ball (the holder's spot / the tee / the punter), like the reference; else the right side.
      const kp = sim.offPlay.type === 'punt' || sim.offPlay.fake === 'punt' ? sim.players.find((p) => p.team === sim.offIdx && p.slot === 'P') : null;
      const fgSpot = sim.offPlay.type === 'fg' || sim.offPlay.fake === 'fg' ? { x: sim.losX - sim.dir * 7, z: sim.ballZ } : null; // the holder's spot (before the snap the ball is at the center)
      const at = kp || fgSpot || sim.ball;
      const sp = at && renderer.project(at.x, 0, at.z);
      const near = sp && sp.visible && sp.x > 40 && sp.x < innerWidth - 330 && sp.y > 160 && sp.y < innerHeight - 40;
      km.classList.toggle('near', !!near);
      if (near) { km.style.left = `${Math.round(sp.x + 32 - 38)}px`; km.style.top = `${Math.round(sp.y + 4 - 150)}px`; } else { km.style.left = ''; km.style.top = ''; }
      const zu = meterU(METER.accLine), zp = jPt(zu);
      setTick(km.querySelector('.km-zone'), zu, JW / 2);
      setTick(km.querySelector('.km-start'), 3 / JT, JW / 2 - 4);
      const tri = km.querySelector('.km-tri');
      tri.querySelector('.t1').setAttribute('transform', `translate(${zp.x} ${zp.y - JW / 2 - 1})`);
      tri.querySelector('.t2').setAttribute('transform', `translate(${zp.x} ${zp.y + JW / 2 + 1})`);
      const glow = km.querySelector('.km-glow'); glow.setAttribute("x", zp.x - 28); glow.setAttribute("width", 56);
      const ph = meter.phase;
      const needle = ph === 'power' ? meter.value : ph === 'accuracy' ? meter.needle : ph === 'done' ? meter.accuracy + METER.accLine : -9;
      const nd = km.querySelector('.km-needle'), st = km.querySelector('.km-set'), ptr = km.querySelector('.km-ptr');
      nd.style.display = needle > -1 ? '' : 'none';
      if (needle > -1) setTick(nd, meterU(needle), JW / 2 + 2);
      // the owner's clip: a fixed white "100" line ~9% of the bar below the tip = where to set full power
      const u100 = meterU(1), pp = jPt(u100);
      setTick(km.querySelector('.km-100'), u100, JW / 2); setAt(ptr, u100, JW / 2 + 2);
      ptr.firstChild.setAttribute('transform', `rotate(${Math.atan2(pp.tx, -pp.ty) * 180 / Math.PI})`);
      st.style.display = ph === 'accuracy' || ph === 'done' ? '' : 'none';
      if (st.style.display === '') setTick(st, meterU(meter.power), JW / 2);
      km.classList.toggle('perfect', ph === 'done' && Math.abs(meter.accuracy) < 0.025); // P7: a press right on the line glows
      const btn = km.querySelector('.km-btn');
      btn.style.display = ph === 'done' ? 'none' : '';
      // beside the needle on the inside of the bar (the picture: left of the upright end)
      setAt(btn, ph === 'power' ? meterU(meter.value) : ph === 'accuracy' ? zu : 0, -(JW / 2 + 15));
      const fgYds = `FG ${Math.ceil(Math.abs(60 * sim.dir - sim.losX) + 7 - 1e-6)} yd`;
      km.querySelector('.km-label').textContent = sim.offPlay.type === 'fg' || sim.offPlay.fake === 'fg' ? fgYds : sim.offPlay.fake ? 'PUNT' : sim.offPlay.name.toUpperCase();
    }
    // FPS
    this.fpsAcc += frameMs; this.fpsN++;
    if (this.fpsAcc > 500) {
      const fps = 1000 / (this.fpsAcc / this.fpsN);
      this.$('fps').textContent = this.fpsShow ? `${fps.toFixed(0)} fps · ${renderer.renderer.info.render.calls} draws · px ${renderer.pixelRatio.toFixed(2)}` : '';
      this.fpsAcc = 0; this.fpsN = 0;
    }
  }

  /**
   * Scores from around the league (franchise games): the other games this week, revealed quarter by quarter as yours
   * goes on (session.ticker = [{ away, home, q: [[a1..a4], [h1..h4]], final }]).
   */
  /** The touchdown celebration wheel (see main.js). */
  /** Touchdown celebration picker: a list bottom-left (RS direction per row), a draining time bar, the pick lit. */
  celWheel(on, left = 1, picked = null) {
    const el = this.$('celwheel');
    el.classList.toggle('hidden', !on);
    if (!on) { el.dataset.key = ''; return; }
    const key = String(picked);
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      const rows = [['dance', '▲', 'Dance'], ['flex', '◀︎', 'Flex'], ['spike', '▶︎', 'Spike'], ['team', '▼', 'Team celebration']];
      const keys = mouseMode() ? { '▲': 'R', '◀︎': 'Q', '▶︎': 'E', '▼': 'F' } : null; // the right stick's keys (padText)
      el.innerHTML = `<div class="cl-head"><span>CELEBRATE</span>${keys || TOUCH ? '' : '<b class="btn RS">RS</b>'}</div>
        ${rows.map(([k, a, n]) => `<div class="cl-row${picked === k ? ' on' : picked ? ' off' : ''}" data-pick="${k}"><i>${TOUCH ? '' : keys?.[a] || a}</i><span>${n}</span></div>`).join('')}
        <div class="cl-time"><i></i></div>`;
    }
    el.querySelector('.cl-time i').style.width = `${Math.max(0, left) * 100}%`;
  }

  renderTicker(session) {
    const tk = this.$('scoreticker');
    const list = session.ticker;
    const show = !!list?.length && !session.practice;
    tk.classList.toggle('hidden', !show);
    this.root.classList.toggle('with-ticker', show);
    if (!show) return;
    const m = session.match;
    const q = m.over ? 5 : Math.min(5, m.quarter);
    const key = `${q}`;
    if (tk.dataset.key === key) return;
    tk.dataset.key = key;
    const sum = (arr, n) => arr.slice(0, n).reduce((a, b) => a + b, 0);
    const items = list.map((g) => {
      const done = q >= 5;
      const a = done ? g.final[1] : sum(g.q[0], q - 1), h = done ? g.final[0] : sum(g.q[1], q - 1);
      const st = done ? 'FINAL' : q === 1 ? 'Q1' : `END Q${q - 1}`;
      return `<span class="stk-g"><b>${g.away}</b> ${a} <b>${g.home}</b> ${h} <em>${st}</em></span>`;
    }).join('');
    tk.querySelector('.stk-run').innerHTML = items + items; // twice for a seamless loop
    tk.querySelector('.stk-run').style.animationDuration = `${Math.max(20, list.length * 5)}s`;
  }

  /** A stat strip over a team's end of the scorebug (same look as the post-play lines): name in bold, then the line. */
  stripNote(team, name, line, secs = 5) {
    (this._strips ||= []).push({ team, name, line, until: performance.now() + secs * 1000, rid: null });
    this._strips = this._strips.slice(-4); this._bugKey = null;
  }

  /** X1: starting lineup card (home / visitors, offense row over defense row) at the top of the pregame intro; null hides it. */
  lineupCard(team, off, def) {
    const el = (this._lu ||= (() => { const d = document.createElement('div'); d.id = 'lineup'; d.className = 'hidden'; this.root.append(d); return d; })());
    if (!team) { el.classList.add('hidden'); return; }
    el.style.setProperty('--tc', team.colors?.primary || '#1f3a8a'); el.style.setProperty('--tc2', team.colors?.secondary || '#111');
    el.innerHTML = `<div class="lu-head"><img src="${this.logoFor(team)}" alt=""/><b>${`${team.city || ''} ${team.name || ''}`.trim().toUpperCase()}</b><span>STARTING LINEUP</span></div>`;
    for (const [label, list] of [['OFFENSE', off], ['DEFENSE', def]]) {
      const row = document.createElement('div'); row.className = 'lu-row';
      const tag = document.createElement('i'); tag.textContent = label; row.append(tag);
      for (const p of list) {
        const c = document.createElement('div'); c.className = 'lu-p';
        const ph = document.createElement('div'); ph.className = 'lu-ph'; const f = faceImg(p, 'lu-face'); if (f) ph.append(f);
        const n = document.createElement('small'); n.textContent = `${p.pos} #${p.number ?? ''}`;
        const b = document.createElement('b'); b.textContent = String(p.last || '').toUpperCase();
        c.append(ph, n, b); row.append(c);
      }
      el.append(row);
    }
    el.classList.remove('hidden', 'show'); void el.offsetWidth; el.classList.add('show');
  }

  /** Short scorebug note in the down & distance cell ("PLAY FLIPPED", "HOT ROUTE"...), in the team's color. */
  note(text, team, secs = 2.6) { this.bugNote = { text, team, until: performance.now() + secs * 1000 }; this._bugKey = null; }

  renderBug(session) {
    const m = session.match;
    const bug = this.$('scorebug');
    bug.classList.remove('hidden');
    // P8: the possession mark pops for a moment when the ball changes hands (not the kickoff that opens a half).
    if (this._possWas !== undefined && m.possession !== this._possWas && !m.over) this._possAt = performance.now();
    this._possWas = m.possession;
    bug.classList.toggle('swap', performance.now() - (this._possAt || -9e9) < 1400);
    // A foul on the field shows right away (free play!); the call is explained after the whistle.
    const sim = session.sim;
    const flag = !m.over && (session.state === 'penalty' || ((session.state === 'live') && sim?.fouls?.length > 0));
    const recs = session.records || ['0-0', '0-0'];
    const blink = this.toBlink && performance.now() < this.toBlink.until ? this.toBlink.team : -1;
    const take = this.bugTake && performance.now() < this.bugTake.until ? this.bugTake : null;
    const note = this.bugNote && performance.now() < this.bugNote.until && !m.over && !this.tdUp ? this.bugNote : null;
    // Between plays the middle of the bar sometimes swaps to a stat comparison (every third play call, 6 s).
    if (session.state !== this._bugState) { this._bugState = session.state; this._bugSince = performance.now(); }
    const stat = !m.over && !take && (session.state === 'playcall' || session.state === 'post') && performance.now() - this._bugSince < 6000 && (m.playLog?.length || 0) >= 6
      && m.playLog.length % 3 === 0 ? bugStat(m) : null;
    // X2 / X3 / X4 / X10: extra strips (drive summary, third-down record, a player's second big play, two-minute warning) ride with the post-play lines.
    const now = performance.now();
    this._strips = (this._strips || []).filter((x) => now < x.until);
    const base = this.postLines && now < this.postLines.until ? this.postLines.lines : [];
    const post = base.length || this._strips.length ? [...base, ...this._strips] : null;
    const ps = bugStrips(m, session.state, post);
    const key = [ps.key, stat?.label, m.score, m.quarter, Math.ceil(m.clock), Math.ceil(m.playClock), m.down, Math.round(m.toGo), Math.round(m.yardLine), m.timeouts, m.possession, m.phase, m.over, m.measuring, m.kicker, flag, recs, blink, take?.text, note?.text, this.pkg?.id, this.holiday].join('|');
    if (key === this._bugKey) return;
    this._bugKey = key;
    // Full-width bar: brand | away logo | (rec) AWY • 0 × 0 HOM (rec) | home logo | quarter, clock, play clock | down & distance.
    const hasBall = (i) => (m.phase === 'kickoff' ? m.kicker !== i : m.possession === i) && !m.over;
    const logo = (i) => `<div class="sb3-logo" style="--tc:${m.teams[i].colors.primary};--tc2:${m.teams[i].colors.secondary}${this.holiday === 'christmas' ? `;--lt:${this.logoTopFor(m.teams[i])}` : ''}"><img src="${this.logoFor(m.teams[i])}" alt=""/></div>`;
    const name = (i, side) => {
      // The bar that was just used blinks for a few seconds after a timeout.
      const bars = [0, 1, 2].map((k) => `<i class="${k < m.timeouts[i] ? 'on' : blink === i && k === m.timeouts[i] ? 'used' : ''}"></i>`).join('');
      const rec = `<small>(${recs[i]})</small>`;
      const ab = `<span class="sb3-ab">${m.teams[i].abbr}<span class="sb3-to${blink === i ? ' blink' : ''}">${bars}</span></span>`;
      const dot = `<span class="sb3-dot${hasBall(i) ? ' on' : ''}">•</span>`;
      return side === 'away' ? `${rec}${ab}${dot}` : `${dot}${ab}${rec}`;
    };
    const ord = (q) => (q > 4 ? 'OT' : `${q}<sup>${['', 'st', 'nd', 'rd', 'th'][q]}</sup>`);
    const dd = m.over ? 'FINAL' : m.phase === 'scrimmage' ? downText(m).toUpperCase().replace(/(\d)(ST|ND|RD|TH)/, '$1<sup>$2</sup>') : downText(m).toUpperCase();
    const pc = m.over || m.phase !== 'scrimmage' ? '' : `<span class="sb3-pc${m.playClock <= 10 ? ' low' : ''}">:${String(Math.ceil(m.playClock)).padStart(2, '0')}</span>`;
    // Holidays keep the plain bar; the only dress-up is a hat on each logo or a few leaves (style.css).
    bug.classList.toggle('hol-christmas', this.holiday === 'christmas');
    bug.classList.toggle('hol-thanksgiving', this.holiday === 'thanksgiving');
    const pk = this.holiday || this.pkg?.id === 'holiday' ? null : this.pkg;
    // Prime-time slots get their own layout (the user's reference pictures; our own badges): boxed (Sunday night and the
    // big games), a slim slanted bar (Monday night), a centered box with a shield (Thursday night, openers, international).
    const lay = pk && !take ? ({ sun: 'box', night: 'box', title: 'box', mon: 'slim', thu: 'shield', open: 'shield', intl: 'shield' })[pk.id] : null;
    if (lay) {
      bug.innerHTML = primeBug(lay, pk, { m, recs, flag, stat, note, blink, hasBall, logo: (i) => this.logoFor(m.teams[i]), strips: ps });
      bug.classList.add('pkg-bug');
      return;
    }
    bug.classList.remove('pkg-bug');
    bug.innerHTML = `<div class="sb3${pk ? ` pkg pkg-${pk.id}` : ''}"${pk ? ` style="--pk:${pk.color}"` : ''}>
      <div class="sb3-brand">GRIDIRON<img class="sb3-lg" src="${this.leagueLogo()}" alt=""/>27</div>
      ${take ? `<div class="sb3-take" style="--tc:${m.teams[take.team].colors.primary}"><img src="${this.logoFor(m.teams[take.team])}" alt=""/><b>${take.text}</b></div>` : `${ps.L}${logo(1)}
      ${stat ? `<div class="sb3-mid sb3-stat"><b>${m.teams[1].abbr}</b><b class="sb3-sv">${stat.v[1]}</b><span>${stat.label}</span><b class="sb3-sv">${stat.v[0]}</b><b>${m.teams[0].abbr}</b></div>`
        : `<div class="sb3-mid">${name(1, 'away')}<b class="sb3-sc">${m.score[1]}</b><span class="sb3-x">×</span><b class="sb3-sc">${m.score[0]}</b>${name(0, 'home')}</div>`}
      ${logo(0)}${ps.R}`}
      <div class="sb3-clock">${m.over ? '' : `<span class="sb3-q">${ord(m.quarter)}</span><b>${clockText(m.clock)}</b>`}${pc}</div>
      <div class="sb3-dd${flag ? ' flag' : note ? ' note' : ''}"${note && !flag ? ` style="--tc:${m.teams[note.team].colors.primary}"` : ''}>${flag ? 'FLAG' : note ? note.text : dd}</div>
    </div>`;
  }
}

/** Small note of the defense's current coverage call, e.g. " · Press, inside". */
/** Wind for the kicker: speed and an arrow as seen from the camera. */
/** "53-yard attempt" before a field goal (whole yards, rounded up). */
/** Receiving a kickoff / punt: the return call buttons and what's called now. */
/** Phone: no controller letters. Each "button + words" becomes one chip you tap (the letter stays inside it, hidden). */
const chips = (h) => h.replace(/(<b class="btn[^"]*">[^<]*<\/b>)\s*((?:<u>)?[^<&]*(?:<\/u>)?)/g, '<span class="tap-opt">$1$2</span>');

function retTag(sim) {
  if (!sim.kickLook || sim.offPlay.type === 'fg' || sim.offPlay.fake === 'fg') return '';
  if (sim.offPlay.type === 'punt' || sim.offPlay.fake === 'punt') {
    const s = sim.returnScheme || 'return';
    const b = (btn, key, label) => `<b class="btn ${btn}">${btn}</b> ${s === key ? `<u>${label}</u>` : label}`;
    return `${b('X', 'block', 'Block')} &nbsp; ${b('Y', 'return', 'Return')} &nbsp; ${b('B', 'safe', 'Safe')} &nbsp; `;
  }
  if (sim.offPlay.kick === 'onside') return '';
  const side = sim.returnSide ? (sim.returnSide === -sim.camDir ? 'left' : 'right') : 'middle';
  const b = (btn, key, label) => `<b class="btn ${btn}">${btn}</b> ${side === key ? `<u>${label}</u>` : label}`;
  return `Return: ${b('X', 'left', 'Left')} &nbsp; ${b('Y', 'middle', 'Middle')} &nbsp; ${b('B', 'right', 'Right')} &nbsp; `;
}

function fgTag(session, sim) {
  if (!(sim.isKick && sim.offPlay.type === 'fg') && !(sim.fakeLook && sim.offPlay.fake === 'fg')) return '';
  const m = session.match;
  return `<b class="fg-att">${fgDistance(m.phase === 'try' ? 85 : m.yardLine)}-YARD ATTEMPT</b> &nbsp; `;
}

function windTag(sim) {
  const w = sim.wind;
  const mph = Math.round(Math.hypot(w.x, w.z) * 2.045);
  if (mph < 3) return '';
  const right = w.z * sim.camDir, up = w.x * sim.camDir;
  const arrows = ['→', '↗︎', '↑', '↖︎', '←', '↙︎', '↓', '↘︎'];
  const a = arrows[(Math.round(Math.atan2(up, right) / (Math.PI / 4)) + 8) % 8];
  return ` &nbsp; <b class="key" style="font-size:${(0.9 + Math.min(1, mph / 25) * 0.7).toFixed(2)}em">${a}</b> Wind ${mph} mph`; // II8: a stronger wind draws a bigger arrow
}
