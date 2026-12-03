// The offline file (opened from disk) and the public web build have no local league folder: skip those reads.
const NO_LOCAL = typeof location !== 'undefined' && (location.protocol === 'file:' || import.meta.env?.MODE === 'web');
import { viaRelay } from './storage.js';
import { parseCSV, importRosterRows, importTeamsRows, importDepthRows } from './csv.js';
import { importRetired, importCoaches, importUniforms, importStadiums } from './extraCSV.js';
import { LEAGUE } from './leagueInfo.js';
import { isLeagueBook, importLeagueBook, splitLeagueBook, BOOK, setBook } from './leagueBook.js';
import { freeAgentsFromRows } from './csv.js';
import { scheduleFromRows } from './extraCSV.js';

/** The league file's free agents / schedule (the shared store in leagueBook.js; the old name is kept). */
export const localBook = BOOK;

// Browser-only: loads the optional, git-ignored league files from public/local/ at startup.
//   teams.csv  -> names, colors, logos, which team you play as
//   roster.csv -> full or partial rosters
//   depth.csv  -> depth charts by jersey number
//   logos/*    -> optional logo images referenced from teams.csv (logo_image column)
// Files are applied in that order. Run `npm run export-league` to create editable copies.

async function fetchCSV(path, firstCol) {
  // The offline single-file build opens from disk, where fetch can't read files: saves/imports cover that case.
  if (NO_LOCAL) return null;
  try {
    const res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) return null;
    const text = await res.text();
    // The dev server answers unknown paths with index.html, so make sure it's really our CSV.
    if (!new RegExp(`^\\s*${firstCol}\\s*,`, 'i').test(text)) return null;
    return parseCSV(text);
  } catch {
    return null;
  }
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = viaRelay(src); // a web URL in logo_image goes through the game's own server (storage.js)
    if (/^https?:/i.test(url)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function fetchText(path) {
  if (NO_LOCAL) return null;
  try { const res = await fetch(path, { cache: 'no-store' }); if (!res.ok) return null; const t = await res.text(); return /<html/i.test(t.slice(0, 200)) ? null : t; } catch { return null; }
}

export async function loadLocalLeague(teams) {
  setBook(null); // a fresh league: only what this folder's league.csv has
  const summary = { loaded: [], playAs: null, rosterTeams: [], problems: [] };
  // One file for everything (league.csv, see leagueBook.js): used instead of the separate files when it's there.
  const book = await fetchText('/local/league.csv');
  if (book && isLeagueBook(book)) {
    const r = importLeagueBook(teams, book, { league: LEAGUE });
    summary.loaded.push(`league.csv (${r.lines.join(', ')})`);
    summary.playAs = r.playAs;
    summary.problems.push(...r.problems);
    await Promise.all(r.logoImages.map(async ({ team, file, slot }) => {
      const img = await loadImage(/^(https?:|data:)/i.test(file) ? file : `/local/logos/${file}`);
      if (img) (slot ? team[slot] : team.logo)._img = img; else summary.problems.push(`${slot ? 'helmet / midfield ' : ''}logo image not found: logos/${file}`);
    }));
    await Promise.all(r.leagueImages.map(async ({ target, file }) => {
      const img = await loadImage(/^(https?:|data:)/i.test(file) ? file : `/local/logos/${file}`);
      if (!img) { summary.problems.push(`league logo image not found: ${file}`); return; }
      if (target === 'league') LEAGUE.logo._img = img; else if (LEAGUE.confLogos?.[target]) LEAGUE.confLogos[target]._img = img;
    }));
    setBook({ freeAgents: r.freeAgents, schedule: r.schedule });
    console.info('[Gridiron 27] Local league book:', summary.loaded.join(', '), summary.problems);
    return summary;
  }
  const teamRows = await fetchCSV('/local/teams.csv', 'id');
  if (teamRows) {
    const r = importTeamsRows(teams, teamRows);
    summary.loaded.push('teams');
    summary.playAs = r.playAs;
    summary.problems.push(...r.skipped);
    await Promise.all(r.logoImages.map(async ({ team, file, slot }) => {
      const img = await loadImage(/^(https?:|data:)/i.test(file) ? file : `/local/logos/${file}`);
      if (img) (slot ? team[slot] : team.logo)._img = img; else summary.problems.push(`${slot ? 'helmet / midfield ' : ''}logo image not found: logos/${file}`);
    }));
  }
  const rosterRows = await fetchCSV('/local/roster.csv', 'team');
  if (rosterRows) {
    const r = importRosterRows(teams, rosterRows);
    summary.loaded.push(`roster (${r.imported} players)`);
    summary.rosterTeams = r.teams;
    summary.problems.push(...r.skipped);
  }
  const depthRows = await fetchCSV('/local/depth.csv', 'team');
  if (depthRows) {
    summary.problems.push(...importDepthRows(teams, depthRows));
    summary.loaded.push('depth charts');
  }
  // The extra spreadsheets (extraCSV.js), if they're there.
  for (const [file, first, fn, label] of [['retired_numbers.csv', 'team', importRetired, 'retired numbers'], ['coaches.csv', 'team', importCoaches, 'coaches'],
    ['uniforms.csv', 'team', importUniforms, 'uniforms'], ['stadiums.csv', 'team', (t, r) => importStadiums(t, r, LEAGUE), 'stadiums']]) {
    const rows = await fetchCSV(`/local/${file}`, first);
    if (rows) { const r = fn(teams, rows); summary.loaded.push(label); summary.problems.push(...r.skipped); }
  }
  if (!summary.loaded.length) return null;
  console.info('[Gridiron 27] Local league files:', summary.loaded.join(', '), summary.problems);
  return summary;
}

/**
 * A saved league from before the league file's free agents / schedule were saved with it: read just those two sections from
 * public/local/league.csv (the teams come from the save). Nothing there = the store stays empty.
 */
export async function loadBookExtras(teams) {
  const text = await fetchText('/local/league.csv');
  if (!text || !isLeagueBook(text)) return false;
  const secs = splitLeagueBook(text);
  const fa = secs.FREE_AGENTS ? freeAgentsFromRows(parseCSV(secs.FREE_AGENTS)).players : null;
  const sc = secs.SCHEDULE ? scheduleFromRows(teams, parseCSV(secs.SCHEDULE)).weeks : null;
  setBook({ freeAgents: fa, schedule: sc });
  return !!(fa?.length || sc?.length);
}

/**
 * This Week's Games / diagnostics: what the league folder's league.csv says about its schedule.
 * Returns { file: bool, rows, weeks, unknown: [abbr…] } (weeks = parsed against `teams`, null when none match).
 */
export async function folderSchedule(teams) {
  const text = await fetchText('/local/league.csv');
  if (!text || !isLeagueBook(text)) return { file: false, rows: 0, weeks: null, unknown: [] };
  const sec = splitLeagueBook(text).SCHEDULE || '';
  const rows = sec ? parseCSV(sec) : [];
  const known = new Set(teams.map((t) => t.abbr.toUpperCase()));
  const unknown = [...new Set(rows.flatMap((r) => [r.away, r.home]).map((a) => (a || '').toUpperCase()).filter((a) => a && !known.has(a)))];
  const weeks = rows.length ? scheduleFromRows(teams, rows).weeks : null;
  return { file: true, rows: rows.length, weeks: weeks?.length ? weeks : null, unknown };
}
