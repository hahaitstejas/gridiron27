#!/usr/bin/env node
// Writes the whole league to editable spreadsheets in public/local/ (git-ignored):
//   teams.csv, roster.csv, depth.csv, and league.csv (all of them, plus coaches / uniforms / stadiums, in one file)
// Any edits already in those files are loaded first and kept; the old files are backed up.
//   npm run export-league
import fs from 'fs';
import path from 'path';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { exportLeagueBook, importLeagueBook } from '../src/data/leagueBook.js';
import { ensureCoaches } from '../src/data/extraCSV.js';
import { LEAGUE } from '../src/data/leagueInfo.js';
import { parseCSV, importRosterRows, importTeamsRows, importDepthRows, exportRosterCSV, exportTeamsCSV, exportDepthCSV } from '../src/data/csv.js';

const dir = path.resolve('public/local');
fs.mkdirSync(path.join(dir, 'logos'), { recursive: true });
const read = (f) => (fs.existsSync(path.join(dir, f)) ? parseCSV(fs.readFileSync(path.join(dir, f), 'utf8')) : null);

const teams = generateLeagueRosters(defaultTeams(), 2027);
let playAs = null;
const t = read('teams.csv');
if (t) playAs = importTeamsRows(teams, t).playAs;
const r = read('roster.csv');
if (r) {
  const s = importRosterRows(teams, r);
  if (playAs === null && s.teams.length === 1) playAs = teams.find((x) => x.abbr === s.teams[0]).id;
}
const d = read('depth.csv');
if (d) importDepthRows(teams, d);
let book = null;
// league.csv edits win over the separate files (it's the newer, all-in-one format).
if (fs.existsSync(path.join(dir, 'league.csv'))) {
  // { league: LEAGUE } keeps the stadium sites; the free agents / schedule sections are written back below (they used to be
  // dropped: the export wrote them empty).
  book = importLeagueBook(teams, fs.readFileSync(path.join(dir, 'league.csv'), 'utf8'), { league: LEAGUE });
  if (book.playAs !== null) playAs = book.playAs;
}
ensureCoaches(teams, 1);

const existing = ['teams.csv', 'roster.csv', 'depth.csv', 'league.csv'].filter((f) => fs.existsSync(path.join(dir, f)));
if (existing.length) {
  const bk = path.join(dir, 'backup-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
  fs.mkdirSync(bk);
  for (const f of existing) fs.copyFileSync(path.join(dir, f), path.join(bk, f));
  console.log(`Backed up your current files to ${path.relative(process.cwd(), bk)}/`);
}
fs.writeFileSync(path.join(dir, 'teams.csv'), exportTeamsCSV(teams, playAs));
fs.writeFileSync(path.join(dir, 'roster.csv'), exportRosterCSV(teams));
fs.writeFileSync(path.join(dir, 'depth.csv'), exportDepthCSV(teams));
fs.writeFileSync(path.join(dir, 'league.csv'), exportLeagueBook(teams, { playAs, sites: LEAGUE.sites || null, schedule: book?.schedule || null, freeAgents: book?.freeAgents || null }));
console.log('Wrote public/local/league.csv (every sheet in one file; it is loaded instead of the separate files when present)');
console.log(`Wrote public/local/teams.csv (32 teams), roster.csv (${teams.reduce((a, x) => a + x.roster.length, 0)} players), depth.csv`);
console.log(playAs !== null ? `You play as: ${teams[playAs].city} ${teams[playAs].name} (play_as column in teams.csv)` : 'Set play_as = Y on a row in teams.csv to choose your team.');
