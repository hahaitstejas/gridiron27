// Keeps the user's own spreadsheets up to date when the game adds a column (pure text in, text out; no data touched).
// Today: the TEAMS sheet's alternate logo columns (helmet_logo, field_logo; UPDATE 6.1). The new columns go on the end of
// the header row, so every existing row keeps its cells exactly; a row without the cell reads as blank = the team logo.
import { ALT_LOGOS } from './altLogos.js';

const MARK = /^\s*"?\[([A-Za-z_ ]+)\]"?\s*(,.*)?$/;
const skip = (line) => !line.replace(/[,\s"]/g, '') || /^\s*"?#/.test(line); // blank / padding-only / comment rows

/** Add any missing team columns to a teams header line. Returns the new line, or null when nothing is missing. */
function upgradeHeader(line) {
  const cells = line.split(',');
  while (cells.length && !cells[cells.length - 1].trim()) cells.pop(); // padding commas after the last column name
  const have = new Set(cells.map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase()));
  const add = Object.values(ALT_LOGOS).filter((names) => !names.some((n) => have.has(n))).map((names) => names[0]);
  return add.length ? [...cells, ...add].join(',') : null;
}

/** teams.csv: the first real line is the header. Returns { text, added } (added = true when it changed). */
export function upgradeTeamsCSV(text) {
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex((l) => !skip(l));
  if (i < 0 || !/(^|,)\s*"?id"?\s*(,|$)/i.test(lines[i])) return { text, added: false };
  const h = upgradeHeader(lines[i]);
  if (!h) return { text, added: false };
  lines[i] = h;
  return { text: lines.join(text.includes('\r\n') ? '\r\n' : '\n'), added: true };
}

/** league.csv (the one-file league book): the header row of its [TEAMS] section. */
export function upgradeLeagueBook(text) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => { const m = MARK.exec(l); return m && m[1].trim().toUpperCase() === 'TEAMS'; });
  if (at < 0) return { text, added: false };
  let i = at + 1;
  while (i < lines.length && skip(lines[i]) && !MARK.test(lines[i])) i++;
  if (i >= lines.length || MARK.test(lines[i])) return { text, added: false };
  const h = upgradeHeader(lines[i]);
  if (!h) return { text, added: false };
  lines[i] = h;
  return { text: lines.join(text.includes('\r\n') ? '\r\n' : '\n'), added: true };
}
