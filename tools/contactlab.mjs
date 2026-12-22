#!/usr/bin/env node
// Contact lab: the same fixed hits with no game around them, so tackle rules can be compared before and after.
//   node tools/contactlab.mjs [--n 400] [--only <regex>]
// Every rating is 75 and both men are the same size unless the scenario says so. Columns: down = % he goes down,
// first = % down from the first contact alone (no wrap), wrap = % wrapped up, broke = % he gets away, kept = share of
// his speed 0.2 s after contact, yac = mean yards gained after contact (goal direction; negative = driven back).
// shortcut: no planted foot yet (the sim has none); add that scenario with the balance work.
import { SCENARIOS, makeScene } from './contact-scenes.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg('--n', 400), ONLY = arg('--only', '');

function run(sc, seed) {
  const { sim, c, ds, step } = makeScene(sc, seed);
  let contact = null, kept = null, wrapped = false, broke = false, first = false, x = 0;
  for (let i = 0; i < 240 && sim.state === 'live'; i++) {
    step();
    for (const e of sim.events) {
      if (e.type === 'wrap') wrapped = true;
      if (e.type === 'brokenTackle') broke = true;
    }
    if (!contact && ds.some((d) => d.tackleCd > 0)) {
      contact = { t: sim.t, x: c.x, v: 7 };
      first = !wrapped && c.state === 'tackled';
    }
    if (contact && kept === null && sim.t - contact.t >= 0.2) kept = Math.hypot(c.vx, c.vz) / contact.v;
    x = c.x;
    if (contact && !c.wrap && !c.trip && c.state === 'active' && sim.t - contact.t > 1) break; // he got away
  }
  const down = c.state === 'down' || c.state === 'tackled' || sim.state !== 'live';
  return { hit: !!contact, down, first, wrapped, broke: broke || (contact && !down), kept: kept ?? 0, yac: contact && down ? x - contact.x : null };
}

const same = (a) => JSON.stringify(run(SCENARIOS[a], 1));
if (same('head-on') !== same('head-on')) throw new Error('same seed gave a different result');

console.log(`${N} tries each`);
console.log('scenario                 down  first  wrap  broke  kept    yac   no-contact');
for (const [name, sc] of Object.entries(SCENARIOS)) {
  if (ONLY && !new RegExp(ONLY).test(name)) continue;
  const all = [];
  for (let i = 0; i < N; i++) all.push(run(sc, 1000 + i));
  const rs = all.filter((r) => r.hit), n = rs.length || 1;
  const pct = (f) => `${Math.round((100 * rs.filter(f).length) / n)}%`.padStart(5);
  const yac = rs.filter((r) => r.yac != null);
  console.log(`${name.padEnd(23)}${pct((r) => r.down)}  ${pct((r) => r.first)} ${pct((r) => r.wrapped)}  ${pct((r) => r.broke)}  ${(rs.reduce((a, r) => a + r.kept, 0) / n).toFixed(2)}  ${(yac.reduce((a, r) => a + r.yac, 0) / (yac.length || 1)).toFixed(2).padStart(5)}   ${all.length - rs.length}`);
}
