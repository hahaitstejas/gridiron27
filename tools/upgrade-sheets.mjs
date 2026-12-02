#!/usr/bin/env node
// Runs before `npm run dev` (predev): adds any new columns the game understands to your own spreadsheets in public/local/
// (or a folder given as the first argument, e.g. the Mac app's ~/Documents/Gridiron27). Only header rows change; your rows
// stay exactly as they are, and the old file is copied to <name>.before-upgrade.csv first. Quiet when nothing is missing.
import fs from 'fs';
import path from 'path';
import { upgradeTeamsCSV, upgradeLeagueBook } from '../src/data/sheetUpgrade.js';

const dir = path.resolve(process.argv[2] || 'public/local');
for (const [file, fn] of [['league.csv', upgradeLeagueBook], ['teams.csv', upgradeTeamsCSV]]) {
  const p = path.join(dir, file);
  if (!fs.existsSync(p)) continue;
  try {
    const before = fs.readFileSync(p, 'utf8');
    const { text, added } = fn(before);
    if (!added) continue;
    fs.writeFileSync(p.replace(/\.csv$/, '.before-upgrade.csv'), before);
    fs.writeFileSync(p, text);
    console.log(`Gridiron 27: added the helmet_logo / field_logo columns to ${path.relative(process.cwd(), p)} (the old file is kept as ${file.replace(/\.csv$/, '.before-upgrade.csv')}).`);
  } catch (e) {
    console.warn(`Gridiron 27: couldn't update ${file}: ${e.message}`); // never stop the dev server over this
  }
}
