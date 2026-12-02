import { el } from './nav.js';
import { ICONS } from './screens.js';
import { parseCSV, importRosterRows, importTeamsRows, importDepthRows } from '../data/csv.js';
import { loadLocalLeague } from '../data/localLeague.js';
import { downloadFile, pickFile } from '../data/storage.js';
import { attachLogos } from './league.js';
import { LEAGUE } from '../data/leagueInfo.js';
import { isLeagueBook, importLeagueBook, exportLeagueBook, BOOK, setBook } from '../data/leagueBook.js';
import { extraKind, importRetired, importCoaches, importUniforms, importStadiums } from '../data/extraCSV.js';

// The web build and the offline file have no league folder to read from.
const NO_FOLDER = typeof location !== 'undefined' && (location.protocol === 'file:' || ['web', 'offline'].includes(import.meta.env?.MODE));

/** Which old single spreadsheet a set of parsed rows is (by its columns): still accepted on import. */
export function csvKind(rows) {
  const cols = new Set(Object.keys(rows[0] || {}));
  if (cols.has('slot') && cols.has('players')) return 'depth';
  if (cols.has('id') && cols.has('city')) return 'teams';
  if (cols.has('first') && cols.has('pos')) return 'roster';
  return null;
}

/** What the league file holds right now, section by section (the same sections exportLeagueBook writes). */
export function bookContents(teams) {
  const n = (x) => x.toLocaleString('en-US');
  const pl = (k, w) => `${n(k)} ${w}${k === 1 ? '' : 's'}`;
  const players = teams.reduce((a, t) => a + t.roster.length, 0);
  const has = (f) => teams.filter(f).length;
  const sites = LEAGUE.sites ? Object.keys(LEAGUE.sites.championship || {}).length + (LEAGUE.sites.international || []).length : 0;
  const games = (BOOK.schedule || []).reduce((a, wk) => a + (wk?.length || 0), 0);
  const retired = teams.reduce((a, t) => a + (t.retired?.length || 0), 0);
  return [
    ['League', `${LEAGUE.name} · ${LEAGUE.championship}`],
    ['Teams & logos', `${teams.length} teams${has((t) => t.helmetLogo || t.fieldLogo) ? ` · ${has((t) => t.helmetLogo || t.fieldLogo)} with helmet / midfield logos` : ''}`],
    ['Rosters', `${n(players)} players`],
    ['Depth charts', `${has((t) => Object.keys(t.depth || {}).length)} teams`],
    ['Coaches', `${has((t) => t.coaches)} teams`],
    ['Uniforms', `${has((t) => t.uniforms && Object.keys(t.uniforms).length)} teams with their own sets`],
    ['Stadiums', `${has((t) => t.stadium)} teams${sites ? ` + ${sites} neutral sites` : ''}`],
    ['Retired numbers', retired ? `${retired}` : 'none'],
    ['Free agents', BOOK.freeAgents?.length ? `${pl(BOOK.freeAgents.length, 'player')} (used when a franchise starts)` : 'none (franchises make their own)'],
    ['Schedule', games ? `${pl(BOOK.schedule.length, 'week')} · ${pl(games, 'game')} (This Week's Games, new franchises)` : 'none (franchises make their own)'],
  ];
}

/**
 * Edit League → Spreadsheets: the whole league is ONE file, league.csv (data/leagueBook.js: every sheet as a [SECTION],
 * a README on top). Export it, import it back, or reload the league folder's copy. ctx = { screens, teams, prefs, onBack, onChange }.
 */
export function spreadsheetScreen(ctx, report = [], focus = 0) {
  const { screens, teams, prefs } = ctx;
  screens.extraButtons = null;
  const again = (lines, i) => spreadsheetScreen(ctx, lines, i);
  const tile = (label, sub, icon, fn) => {
    const t = el('div.rx-tile.ss-tile', {}, el('div.rx-title', { text: label }), el('div.rx-sub', { text: sub }), el('div.rx-ico', { html: ICONS[icon] || '' }));
    t.activate = fn;
    return t;
  };
  const tiles = [
    tile('Export league.csv', 'Download the whole league as one spreadsheet', 'chart', () => {
      downloadFile('league.csv', exportLeagueBook(teams, { playAs: prefs.home, sites: LEAGUE.sites, schedule: BOOK.schedule, freeAgents: BOOK.freeAgents }), 'text/csv');
      again(['Downloaded league.csv: every section below is in it.'], 0);
    }),
    tile('Import league.csv', 'Load an edited league.csv into this league', 'list', async () => {
      const f = await pickFile('.csv,text/csv');
      if (!f) return;
      again(await importCSV(ctx, f.name, f.data), 1);
    }),
  ];
  if (!NO_FOLDER) tiles.push(tile('Reload league folder', 'Read your folder\'s league.csv again (public/local, or the app\'s Gridiron27 folder)', 'swap', async () => {
    const r = await loadLocalLeague(teams);
    if (!r) { again(['No league.csv found in your league folder.'], 2); return; }
    if (r.playAs !== null && r.playAs !== undefined) prefs.home = r.playAs;
    await attachLogos(teams);
    ctx.onChange();
    again([`Loaded: ${r.loaded.join(', ')}`, ...summarizeProblems(r.problems)], 2);
  }));
  const contents = el('div.ss-contents', {}, el('div.ss-head', { text: "What's in league.csv" }),
    bookContents(teams).map(([k, v]) => el('div.ss-row', {}, el('b', { text: k }), el('span', { text: v }))));
  screens.frame('mono-screen rx-screen ss-screen', el('h1', { text: 'Spreadsheets' }),
    report.length ? el('div.ss-report', {}, report.map((l) => el('div', { text: l }))) : null,
    el('div.ss-layout', {}, el('div.ss-tiles', {}, tiles), contents),
    el('div.ss-help', { text: 'One file holds the whole league. Open it in Numbers, Excel or Google Sheets, edit, and save it as CSV. Each part starts with a [NAME] row; the README part at the top lists every column and allowed value.' }),
    el('div.mm2-bar', { html: '<span><b class="btn A">A</b> SELECT</span><span><b class="btn B">B</b> BACK</span>' }));
  screens.nav.set(tiles, { spatial: true, index: Math.min(focus, tiles.length - 1), onBack: ctx.onBack });
}

function summarizeProblems(problems) {
  if (!problems?.length) return ['No problems.'];
  return [`${problems.length} problem${problems.length > 1 ? 's' : ''}:`, ...problems.slice(0, 8), ...(problems.length > 8 ? [`…and ${problems.length - 8} more`] : [])];
}

async function importCSV(ctx, name, text) {
  const { teams, prefs } = ctx;
  if (isLeagueBook(text)) {
    const r = importLeagueBook(teams, text, { league: LEAGUE });
    if (r.playAs !== null) prefs.home = r.playAs;
    setBook({ freeAgents: r.freeAgents, schedule: r.schedule }); // the file is the truth: an empty section empties it
    await attachLogos(teams);
    ctx.onChange();
    return [`${name}: the whole league`, ...r.lines, ...summarizeProblems(r.problems)];
  }
  // An older single sheet (teams / roster / depth / coaches / uniforms / stadiums / retired numbers) still works.
  let rows;
  try { rows = parseCSV(text); } catch (e) { return [`${name}: couldn't read it (${e.message})`]; }
  const extra = extraKind(rows);
  if (extra === 'schedule') return [`${name}: a schedule on its own. Put it in league.csv's [SCHEDULE] part and import that.`];
  if (extra) {
    const fn = { retired: importRetired, coaches: importCoaches, uniforms: importUniforms, stadiums: (t, r) => importStadiums(t, r, LEAGUE) }[extra];
    const r = fn(teams, rows);
    ctx.onChange();
    return [`${name}: ${extra}, ${r.count} rows applied.`, ...summarizeProblems(r.skipped)];
  }
  const kind = csvKind(rows);
  if (!kind) return [`${name}: not a league file (it needs the [TEAMS], [ROSTER]… section rows; export one to see the layout).`];
  const lines = [];
  if (kind === 'teams') {
    const r = importTeamsRows(teams, rows);
    if (r.playAs !== null) prefs.home = r.playAs;
    await attachLogos(teams);
    lines.push(`${name}: updated ${rows.length} teams.`, ...summarizeProblems(r.skipped));
  } else if (kind === 'roster') {
    const r = importRosterRows(teams, rows);
    lines.push(`${name}: imported ${r.imported} players for ${r.teams.length} team${r.teams.length === 1 ? '' : 's'}.`, ...summarizeProblems(r.skipped));
  } else {
    const problems = importDepthRows(teams, rows);
    lines.push(`${name}: applied ${rows.length} depth chart rows.`, ...summarizeProblems(problems));
  }
  ctx.onChange();
  return lines;
}
