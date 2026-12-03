// Quick Play → Play Now (UPDATE 6.0, the user's ask): Custom Game (the normal team select) or This Week's Games, the
// league's real schedule (league book [SCHEDULE] or public/local/schedule.csv: week, away, home, day, date, time). The
// week shown is the first one whose games haven't all passed by today's date; a schedule without dates remembers the
// last week you looked at (localStorage g27.weekGames). A on a game = team select with both teams and its game day set.
import { el } from './nav.js';
import { logoCanvas } from '../render/logo.js';
import { teamRatings } from '../data/positions.js';
import { localBook } from '../data/localLeague.js';
import { scheduleFromRows } from '../data/extraCSV.js';
import { parseCSV } from '../data/csv.js';

const KEY = 'g27.weekGames';
let cache = null;

/** The league schedule as weeks of { home, away, day?, date?, time? } (team indexes), or null. */
export async function loadWeekSchedule(teams) {
  if (localBook.schedule?.length) return localBook.schedule;
  if (cache) return cache;
  if (import.meta.env?.MODE === 'web' || import.meta.env?.MODE === 'offline') return null;
  try {
    const res = await fetch('local/schedule.csv', { cache: 'no-store' });
    if (!res.ok) return null;
    const text = await res.text();
    if (/^\s*</.test(text)) return null; // the dev server's index.html for a missing file
    cache = scheduleFromRows(teams, parseCSV(text)).weeks;
    return cache;
  } catch { return null; }
}

/** Which week to open: by date when the games have dates (the first week not over yet), else the remembered one. */
export function currentWeek(weeks, now = new Date()) {
  const day = (d) => { const t = Date.parse(/^\d{4}-\d\d-\d\d$/.test(d) ? `${d}T23:59:59` : d); return Number.isFinite(t) ? t : null; };
  const dated = weeks.some((wk) => wk.some((g) => g.date && day(g.date) !== null));
  if (dated) {
    for (let k = 0; k < weeks.length; k++) {
      const last = Math.max(...weeks[k].map((g) => day(g.date) ?? -Infinity));
      if (last >= now.getTime()) return k;
    }
    return weeks.length - 1; // the season is over: show the last week
  }
  let saved = 0;
  try { saved = parseInt(localStorage.getItem(KEY), 10) || 0; } catch {}
  return Math.min(Math.max(0, saved), weeks.length - 1);
}

/** The Play Now game-day option for a scheduled game (broadcast package, holiday look). */
export function gameDayOf(g, week) {
  const day = (g.day || '').toLowerCase().slice(0, 3);
  const [, mo, da] = (g.date || '').split('-').map(Number);
  const pm = /pm/i.test(g.time || '') ? (parseInt(g.time, 10) % 12) + 12 : parseInt(g.time, 10) || 13;
  if (mo === 12 && da === 25) return 'christmas';
  if (mo === 11 && day === 'thu' && da >= 22 && da <= 28) return 'thanksgiving';
  if (week === 0 && day === 'thu') return 'opener';
  if (day === 'thu') return 'thu';
  if (day === 'mon') return 'mon';
  if (day === 'sat') return 'sat';
  if (day === 'sun') return pm >= 19 ? 'sun_night' : 'sun';
  return 'auto';
}

const dateText = (g) => {
  if (!g.date) return [g.day, g.time].filter(Boolean).join(' · ');
  const t = new Date(`${g.date}T12:00:00`);
  const d = Number.isFinite(t.getTime()) ? t.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : g.date;
  return [d, g.time].filter(Boolean).join(' · ');
};

/** The two-tile chooser: Custom Game / This Week's Games. */
export function playNowChooser(screens, { onCustom, onWeek, onBack }) {
  screens.extraButtons = null;
  const custom = screens.menuItem('Custom Game', 'Pick any two teams, sides, uniforms and settings', onCustom);
  const week = screens.menuItem("This Week's Games", 'Play a game from the league schedule: the week that is on right now', onWeek);
  screens.frame('menu-screen', el('div.logo-small', { html: 'PLAY NOW' }), el('div.menu-list', {}, [custom, week]),
    el('div.setup-help', { html: '<b class="btn A">A</b> select &nbsp; <b class="btn B">B</b> back' }));
  screens.nav.set([custom, week], { onBack });
}

/** One week's matchups as cards; LB / RB or ◀▶ change the week, A picks a game. */
export async function weekGamesScreen(screens, teams, { onPick, onBack }, wk = null) {
  const weeks = await loadWeekSchedule(teams);
  if (!weeks?.length) {
    const back = screens.menuItem('Back', '', onBack);
    screens.frame('menu-screen', el('div.logo-small', { html: "THIS WEEK'S GAMES" }),
      el('div.league-status', { text: 'No schedule in this league yet. Put your games in the [SCHEDULE] part of league.csv (columns: week, away, home, day, date, time), then load it: Edit League → Spreadsheets → Import league.csv (or Reload league folder).' }),
      el('div.menu-list', {}, [back]));
    screens.nav.set([back], { onBack });
    return;
  }
  const k = wk ?? currentWeek(weeks);
  const auto = wk === null ? k : currentWeek(weeks);
  try { localStorage.setItem(KEY, String(k)); } catch {}
  const games = weeks[k] || [];
  const go = (d) => weekGamesScreen(screens, teams, { onPick, onBack }, (k + d + weeks.length) % weeks.length);
  const cards = games.map((g) => {
    const a = teams[g.away], h = teams[g.home];
    if (!a || !h) return null;
    const side = (t, tag) => el('div.wg-team', { style: { '--tc': t.colors?.primary || '#333' } }, el('div.wg-logo', {}, logoCanvas(t.logo, 90)),
      el('div.wg-name', {}, el('small', { text: t.city.toUpperCase() }), el('b', { text: t.name.toUpperCase() })), el('div.wg-ovr', { text: `${tag} · OVR ${teamRatings(t).ovr}` }));
    const c = el('div.wg-card', {}, side(a, 'AWAY'), el('div.wg-at', { text: '@' }), side(h, 'HOME'), el('div.wg-when', { text: dateText(g) || ' ' }));
    c.activate = () => { screens.extraButtons = null; onPick({ home: g.home, away: g.away, gameDay: gameDayOf(g, k) }); };
    return c;
  }).filter(Boolean);
  screens.frame('menu-screen wg-screen', el('div.logo-small', { html: "THIS WEEK'S GAMES" }),
    el('div.wg-week', {}, el('span', { text: '◀' }), el('b', { text: `WEEK ${k + 1}` }), el('span', { text: '▶' }),
      el('small', { text: k === auto ? 'this week' : `this week is week ${auto + 1} · Y goes back` })),
    el('div.wg-grid', {}, cards.length ? cards : el('div.st-empty', { text: 'No games this week (a bye week).' })),
    el('div.setup-help', { html: '<b class="btn A">A</b> play this game &nbsp; <b class="btn LB">LB</b> <b class="btn RB">RB</b> change week &nbsp; <b class="btn Y">Y</b> this week &nbsp; <b class="btn B">B</b> back' }));
  const items = cards.length ? cards : [el('div')];
  screens.nav.set(items, { spatial: true, onBack, onTab: (d) => go(d) });
  screens.extraButtons = (f) => { if (f.pressed.Y && k !== auto) weekGamesScreen(screens, teams, { onPick, onBack }, auto); };
}
