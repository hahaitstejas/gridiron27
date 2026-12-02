#!/usr/bin/env node
// Writes the whole league to ONE editable spreadsheet, league.csv, in your league folder (public/local/, git-ignored; or a
// folder given as the first argument, e.g. the Mac app's ~/Documents/Gridiron27).
//   npm run export-league
//   npm run export-league -- ~/Documents/Gridiron27
// Everything already in the folder is loaded first and kept: league.csv itself, and any older separate sheets (teams, roster,
// depth, coaches, uniforms, stadiums, retired_numbers, free_agents, schedule), which are folded into league.csv and then moved
// into the backup folder, so only league.csv is left to edit. The old files are always backed up first.
import fs from 'fs';
import path from 'path';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { exportLeagueBook, importLeagueBook } from '../src/data/leagueBook.js';
import { ensureCoaches, importRetired, importCoaches, importUniforms, importStadiums, scheduleFromRows } from '../src/data/extraCSV.js';
import { LEAGUE } from '../src/data/leagueInfo.js';
import { parseCSV, importRosterRows, importTeamsRows, importDepthRows, freeAgentsFromRows } from '../src/data/csv.js';

const dir = path.resolve((process.argv[2] || 'public/local').replace(/^~(?=\/|$)/, process.env.HOME || '~'));
fs.mkdirSync(path.join(dir, 'logos'), { recursive: true });
const has = (f) => fs.existsSync(path.join(dir, f));
const read = (f) => (has(f) ? parseCSV(fs.readFileSync(path.join(dir, f), 'utf8')) : null);

const teams = generateLeagueRosters(defaultTeams(), 2027);
let playAs = null, freeAgents = null, schedule = null;
// Older separate sheets first (league.csv, the newer all-in-one file, wins over them below).
const t = read('teams.csv');
if (t) playAs = importTeamsRows(teams, t).playAs;
const r = read('roster.csv');
if (r) {
  const s = importRosterRows(teams, r);
  if (playAs === null && s.teams.length === 1) playAs = teams.find((x) => x.abbr === s.teams[0]).id;
}
const d = read('depth.csv');
if (d) importDepthRows(teams, d);
for (const [f, fn] of [['retired_numbers.csv', importRetired], ['coaches.csv', importCoaches], ['uniforms.csv', importUniforms], ['stadiums.csv', (tm, rw) => importStadiums(tm, rw, LEAGUE)]]) {
  const rows = read(f);
  if (rows) fn(teams, rows);
}
const fa = read('free_agents.csv');
if (fa) freeAgents = freeAgentsFromRows(fa).players;
const sc = read('schedule.csv');
if (sc) schedule = scheduleFromRows(teams, sc).weeks;
if (has('league.csv')) {
  const b = importLeagueBook(teams, fs.readFileSync(path.join(dir, 'league.csv'), 'utf8'), { league: LEAGUE });
  if (b.playAs !== null) playAs = b.playAs;
  if (b.freeAgents) freeAgents = b.freeAgents;
  if (b.schedule) schedule = b.schedule;
}
ensureCoaches(teams, 1);

const OLD = ['teams.csv', 'roster.csv', 'depth.csv', 'retired_numbers.csv', 'coaches.csv', 'uniforms.csv', 'stadiums.csv', 'free_agents.csv', 'schedule.csv'];
const existing = ['league.csv', ...OLD].filter(has);
if (existing.length) {
  const base = path.join(dir, 'backup-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
  let bk = base;
  for (let k = 2; fs.existsSync(bk); k++) bk = `${base}-${k}`; // two runs in the same second
  fs.mkdirSync(bk);
  for (const f of existing) fs.copyFileSync(path.join(dir, f), path.join(bk, f));
  // The separate sheets are now inside league.csv: move them out of the way (they stay in the backup).
  const moved = existing.filter((f) => f !== 'league.csv');
  for (const f of moved) fs.unlinkSync(path.join(dir, f));
  console.log(`Backed up your current files to ${path.relative(process.cwd(), bk) || bk}/`);
  if (moved.length) console.log(`Folded ${moved.join(', ')} into league.csv (the originals are in that backup folder).`);
}
fs.writeFileSync(path.join(dir, 'league.csv'), exportLeagueBook(teams, { playAs, sites: LEAGUE.sites || null, schedule, freeAgents }));
const players = teams.reduce((a, x) => a + x.roster.length, 0);
console.log(`Wrote ${path.join(path.relative(process.cwd(), dir) || '.', 'league.csv')}: 32 teams, ${players} players, depth charts, coaches, uniforms, stadiums, retired numbers, ` +
  `${freeAgents?.length || 0} free agents, ${schedule?.length || 0} schedule weeks.`);
console.log(playAs !== null ? `You play as: ${teams[playAs].city} ${teams[playAs].name} (play_as column in [TEAMS])` : 'Set play_as = Y on a row in [TEAMS] to choose your team.');
