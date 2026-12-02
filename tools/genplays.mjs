// Grows the playbooks (UPDATE 6.0, the user's ask: ~300 offensive and ~300 defensive plays). Builds plays from concept
// tables onto every formation, by alignment (outside / slot / inside receivers on each side; front / backers / corners /
// safeties), and writes them INTO the JSON playbooks (ids start with "g_"), so the plays live in the JSON like the rest.
// Re-running replaces the generated plays (hand-made plays are never touched). node tools/genplays.mjs [--dry]
import { readFileSync, writeFileSync } from 'node:fs';

const DIR = new URL('../src/data/playbooks/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));
const forms = read('formations.json');
const offBook = read('offense.json'), defBook = read('defense.json');
const dry = process.argv.includes('--dry');

// ---------------------------------------------------------------- offense
const OL = new Set(['LT', 'LG', 'C', 'RG', 'RT', 'QB']);
const BACKS = new Set(['RB', 'F']);
// role -> route; o1 = outermost receiver on a side, o2 next, o3 the third. `back` = the tailback's job.
const PASS = [
  { key: 'curl_flat', name: 'Curl Flat', drop: 5, o1: 'curl', o2: 'flat', o3: 'sit', back: 'swing', read: ['o1', 'o2', 'o3', 'back'] },
  { key: 'spot', name: 'Spot', drop: 3, o1: 'corner', o2: 'sit', o3: 'flat', back: 'block', read: ['o2', 'o3', 'o1'] },
  { key: 'levels', name: 'Levels', drop: 5, o1: 'go', o2: 'dig', o3: 'drag', back: 'angle', read: ['o2', 'o3', 'back', 'o1'] },
  { key: 'shallow', name: 'Shallow Cross', drop: 5, o1: 'go', o2: 'dig', o3: 'shallow', back: 'swing', read: ['o3', 'o2', 'back', 'o1'] },
  { key: 'bench', name: 'Bench', drop: 5, o1: 'comeback', o2: 'out', o3: 'flat', back: 'block', read: ['o2', 'o1', 'o3'] },
  { key: 'hank', name: 'Hank', drop: 5, o1: 'curl', o2: 'curl', o3: 'sit', back: 'flat', read: ['o2', 'o1', 'o3', 'back'] },
  { key: 'sail', name: 'Sail', drop: 5, o1: 'go', o2: 'deep_out', o3: 'flat', back: 'block', read: ['o2', 'o3', 'o1'] },
  { key: 'dbl_post', name: 'Double Post', drop: 7, o1: 'post', o2: 'skinny_post', o3: 'drag', back: 'block', read: ['o2', 'o1', 'o3'] },
  { key: 'slant_flat', name: 'Slant Flat', drop: 3, o1: 'slant', o2: 'flat', o3: 'slant', back: 'block', read: ['o1', 'o2', 'o3'] },
  { key: 'double_move', name: 'Out and Up', drop: 7, o1: 'out_up', o2: 'whip', o3: 'seam', back: 'block', read: ['o1', 'o3', 'o2'] },
  { key: 'seam_bender', name: 'Seam Bender', drop: 5, o1: 'comeback', o2: 'seam', o3: 'drag', back: 'flat', read: ['o2', 'o1', 'o3', 'back'] },
  { key: 'corner_strike', name: 'Corner Strike', drop: 5, o1: 'skinny_post', o2: 'corner', o3: 'sit', back: 'block', read: ['o2', 'o1', 'o3'] },
  { key: 'pa_boot', name: 'PA Boot', drop: 5, o1: 'go', o2: 'corner', o3: 'drag', back: 'block', read: ['o3', 'o2', 'o1'], pa: true, boot: 1 },
  { key: 'pa_shot', name: 'PA Deep Shot', drop: 7, o1: 'post', o2: 'go', o3: 'dig', back: 'block', read: ['o1', 'o3', 'o2'], pa: true },
  { key: 'drive_hook', name: 'Drive', drop: 5, o1: 'dig', o2: 'shallow', o3: 'sit', back: 'swing', read: ['o2', 'o1', 'o3', 'back'] },
  { key: 'zig', name: 'Zig', drop: 5, o1: 'go', o2: 'zig', o3: 'flat', back: 'block', read: ['o2', 'o3', 'o1'] },
];
const RUNS = [
  { key: 'iz', name: 'Inside Zone', run: (m, s) => ({ aim: [1, 1.2 * s], scheme: 'zone' }) },
  { key: 'oz', name: 'Outside Zone', run: (m, s) => ({ aim: [0.5, 5 * s], scheme: 'zone' }) },
  { key: 'power', name: 'Power', run: (m, s) => ({ aim: [1, 3.2 * s], scheme: 'gap', pull: [s > 0 ? 'LG' : 'RG'] }) },
  { key: 'counter', name: 'Counter', run: (m, s) => ({ aim: [1, 2.6 * s], scheme: 'gap', pull: [s > 0 ? 'LG' : 'RG'] }) },
  { key: 'dive', name: 'Dive', run: (m, s) => ({ aim: [1, 0.8 * s], scheme: 'zone' }) },
  { key: 'toss', name: 'Toss', run: (m, s) => ({ aim: [0, 10 * s], scheme: 'zone', style: 'pitch' }), mesh: (m, s) => [-6, 4 * s] },
];

function offRoles(f) {
  const recs = f.players.filter((p) => !OL.has(p.s) && !BACKS.has(p.s));
  const backs = f.players.filter((p) => BACKS.has(p.s));
  const side = (sgn) => recs.filter((p) => Math.sign(p.at[1] || 0.01) === sgn).sort((a, b) => Math.abs(b.at[1]) - Math.abs(a.at[1]));
  return { L: side(-1), R: side(1), recs, back: backs.find((p) => p.s === 'RB') || backs[0], fb: backs.find((p) => p.s === 'F') };
}

function passPlay(fid, f, c, flip) {
  const r = offRoles(f);
  const routes = {}, roleOf = {};
  // The concept's side = the side with more receivers (flip = the other side); the other side runs a tag.
  const [main, weak] = r.R.length >= r.L.length !== flip ? [r.R, r.L] : [r.L, r.R];
  main.forEach((p, i) => { const role = ['o1', 'o2', 'o3'][Math.min(i, 2)]; routes[p.s] = c[role]; roleOf[role] ||= p.s; });
  const tag = { go: 'go', post: 'dig', corner: 'post', comeback: 'hitch', curl: 'curl', slant: 'slant', skinny_post: 'go', dig: 'post', out_up: 'go', zig: 'post' }[c.o1] || 'go';
  weak.forEach((p, i) => { routes[p.s] = i === 0 ? tag : 'drag'; if (i === 0) roleOf.w1 = p.s; });
  if (r.back) { routes[r.back.s] = c.back; if (c.back !== 'block') roleOf.back = r.back.s; }
  if (r.fb) routes[r.fb.s] = 'block';
  const read = [...new Set([...c.read.map((k) => roleOf[k]).filter(Boolean), roleOf.w1, ...Object.keys(routes).filter((k) => routes[k] !== 'block')].filter(Boolean))];
  if (read.length < 2) return null;
  const name = `${c.name}${flip ? ' Weak' : ''}`;
  return { id: `g_${fid}_${c.key}${flip ? '_wk' : ''}`, name, formation: fid, type: 'pass', concept: c.name, dropback: c.drop, routes, read, ...(c.pa ? { pa: true } : {}), ...(c.boot ? { boot: main === r.L ? -1 : 1 } : {}) };
}

function runPlay(fid, f, c, s, mesh) {
  const r = offRoles(f);
  if (!r.back) return null;
  const routes = {};
  for (const p of r.recs) routes[p.s] = Math.abs(p.at[1]) > 6 ? 'stalk' : 'block';
  if (r.fb) routes[r.fb.s] = 'block';
  const m = c.mesh ? c.mesh(mesh, s) : [mesh[0], Math.abs(mesh[1]) * s];
  return { id: `g_${fid}_${c.key}_${s > 0 ? 'r' : 'l'}`, name: `${c.name} ${s > 0 ? 'Right' : 'Left'}`, formation: fid, type: 'run', concept: c.name,
    run: { carrier: r.back.s, mesh: m, side: s, ...c.run(mesh, s) }, routes };
}

const handOff = offBook.plays.filter((p) => !p.id.startsWith('g_'));
const meshOf = {};
for (const p of handOff) if (p.type === 'run' && p.run?.mesh && !meshOf[p.formation] && !p.run.style) meshOf[p.formation] = p.run.mesh;
const genOff = [];
const OFF_TARGET = 300;
let budget = OFF_TARGET - handOff.length;
const offForms = Object.entries(forms.offense).filter(([id, f]) => id !== '_doc' && f.players && !/^trick|goal_line/.test(id));
// Round-robin over formations so every one grows evenly; each formation skips concepts it already has.
const queues = offForms.map(([fid, f], fi) => {
  const have = new Set(handOff.filter((p) => p.formation === fid).map((p) => p.concept));
  const q = [];
  // Each formation starts at a different concept, so the whole list shows up across the playbook.
  const order = PASS.map((_, i) => PASS[(i + fi * 5) % PASS.length]);
  for (const c of order) if (!have.has(c.name)) q.push(() => passPlay(fid, f, c, false));
  const mesh = meshOf[fid] || (/^gun|^pistol/.test(fid) ? [-4.8, 0.4] : [-4.2, 0.6]);
  for (const c of RUNS.map((_, i) => RUNS[(i + fi) % RUNS.length])) {
    const sides = handOff.filter((p) => p.formation === fid && p.concept === c.name).map((p) => p.run?.side);
    for (const s of [1, -1]) if (!sides.includes(s)) q.push(() => runPlay(fid, f, c, s, mesh));
  }
  for (const c of PASS.slice(0, 8)) q.push(() => passPlay(fid, f, c, true));
  // Interleave runs and passes.
  const np = order.filter((c) => !have.has(c.name)).length;
  const passes = q.slice(0, np), rest = q.slice(np);
  const out = [];
  while (passes.length || rest.length) { if (passes.length) out.push(passes.shift()); if (passes.length) out.push(passes.shift()); if (rest.length) out.push(rest.shift()); }
  return out;
});
while (budget > 0 && queues.some((q) => q.length)) {
  for (const q of queues) {
    if (budget <= 0) break;
    while (q.length) { const p = q.shift()(); if (p) { genOff.push(p); budget--; break; } }
  }
}

// ---------------------------------------------------------------- defense
const DL = new Set(['LE', 'LDT', 'RDT', 'RE', 'NT', 'LT2', 'RT2']);
function defRoles(f) {
  const P = f.players;
  const dl = P.filter((p) => DL.has(p.s));
  const cbs = P.filter((p) => /CB$/.test(p.s)).sort((a, b) => a.at[1] - b.at[1]);
  const saf = P.filter((p) => ['FS', 'SS', 'DC'].includes(p.s)).sort((a, b) => a.at[1] - b.at[1]);
  const nick = P.filter((p) => ['NB', 'DB'].includes(p.s)).sort((a, b) => a.at[1] - b.at[1]);
  const lbs = P.filter((p) => /LB$/.test(p.s)).sort((a, b) => a.at[1] - b.at[1]);
  // Outside backers who line up on the ball rush in a 3-4 (edges).
  return { dl, cbs, saf, nick, lbs, all: P };
}
// Shells: what the DBs / backers do; each returns assign for the coverage players (rushers handled by the pressure).
const SHELLS = {
  c1: { name: 'Cover 1', cov: 'man' }, c2: { name: 'Cover 2', cov: 'zone' }, c2m: { name: '2 Man', cov: 'man' }, c3: { name: 'Cover 3', cov: 'zone' },
  c4: { name: 'Quarters', cov: 'zone' }, c6: { name: 'Cover 6', cov: 'zone' }, t2: { name: 'Tampa 2', cov: 'zone' }, c0: { name: 'Cover 0', cov: 'man' },
};
const PRESSURES = [
  { key: 'base', name: '', n: 0 },
  { key: 'mike', name: 'Mike Blitz', pick: (r) => [r.lbs[Math.floor(r.lbs.length / 2)]] },
  { key: 'will', name: 'Will Blitz', pick: (r) => [r.lbs[0]] },
  { key: 'sam', name: 'Sam Blitz', pick: (r) => [r.lbs[r.lbs.length - 1]] },
  { key: 'dbl_a', name: 'Double A', pick: (r) => (r.lbs.length >= 2 ? [r.lbs[0], r.lbs[r.lbs.length - 1]] : r.lbs.slice(0, 1)) },
  { key: 'nickel', name: 'Nickel Blitz', pick: (r) => r.nick.slice(0, 1) },
  { key: 'safety', name: 'Safety Blitz', pick: (r) => r.saf.slice(-1) },
  { key: 'corner', name: 'Corner Blitz', pick: (r) => r.cbs.slice(0, 1) },
  { key: 'fire', name: 'Fire Zone', pick: (r) => r.lbs.slice(0, 2), drop: (r) => r.dl.slice(-1) }, // an end drops into the flat
  { key: 'sim', name: 'Sim Pressure', pick: (r) => r.lbs.slice(-1), drop: (r) => r.dl.slice(0, 1) },
];

function defPlay(fid, f, shellKey, pr) {
  const r = defRoles(f);
  const blitz = (pr.pick ? pr.pick(r) : []).filter(Boolean);
  const drops = (pr.drop ? pr.drop(r) : []).filter(Boolean);
  if (pr.pick && !blitz.length) return null;
  const shell = SHELLS[shellKey];
  // Cover 0 needs extra rushers; quarters / cover 6 / cover 2 need two safeties back; a safety blitz needs a safety to spare.
  const deepSafeties = { c1: 1, c2: 2, c2m: 2, c3: 1, c4: 2, c6: 2, t2: 2, c0: 0 }[shellKey];
  if (blitz.some((p) => r.saf.includes(p)) && r.saf.length - 1 < deepSafeties) return null;
  if (blitz.some((p) => r.cbs.includes(p)) && shellKey !== 'c3' && shellKey !== 'c1') return null;
  if (shellKey === 'c0' && pr.key === 'base') return null;
  const a = {};
  for (const p of r.dl) a[p.s] = 'rush';
  for (const p of blitz) a[p.s] = 'blitz';
  const left = r.all.filter((p) => !a[p.s]);
  const deep = r.saf.filter((p) => !a[p.s]);
  const cbs = r.cbs.filter((p) => !a[p.s]);
  const unders = left.filter((p) => !r.saf.includes(p) && !r.cbs.includes(p)).sort((x, y) => x.at[1] - y.at[1]);
  const zoneU = (list, zones) => list.forEach((p, i) => { a[p.s] = `zone:${zones[Math.min(i, zones.length - 1)]}`; });
  const lat = (p) => p.at[1];
  // Man: corners on the outside men; nickel / dime backs (then a spare safety in cover 0 / 1) on the slots; backers on
  // the TE and the back; a backer with nobody left to cover sits in the hole. (Backers on slot receivers gave up YAC.)
  const man = (spares = []) => {
    for (const c of cbs) a[c.s] = `man:${lat(c) < 0 ? 'L1' : 'R1'}`;
    const slots = ['R2', 'L2'], bigs = ['TE', 'RB'];
    const dbs = unders.filter((p) => r.nick.includes(p)), lbs = unders.filter((p) => !r.nick.includes(p));
    for (const p of [...dbs, ...spares]) a[p.s] = `man:${slots.shift() || bigs.shift() || 'RB'}`;
    for (const p of lbs) { const t = bigs.shift() || slots.shift(); a[p.s] = t ? `man:${t}` : 'zone:hook_middle'; }
  };
  switch (shellKey) {
    case 'c0': man(deep); break;
    case 'c1': { const [fs, ...rest] = deep; if (fs) a[fs.s] = 'zone:deep_middle'; man(rest); for (const p of rest) if (!a[p.s]) a[p.s] = 'zone:mid_robber'; break; }
    case 'c2m': { man(); deep.forEach((s, i) => { a[s.s] = i === 0 ? 'zone:deep_half_l' : 'zone:deep_half_r'; }); break; }
    case 'c2': case 't2': {
      cbs.forEach((c) => { a[c.s] = lat(c) < 0 ? 'zone:flat_l' : 'zone:flat_r'; });
      deep.forEach((s, i) => { a[s.s] = i === 0 ? 'zone:deep_half_l' : 'zone:deep_half_r'; });
      zoneU(unders, shellKey === 't2' ? ['hook_l', 'deep_hole', 'hook_r', 'curl_flat_r'] : ['hook_l', 'hook_middle', 'hook_r', 'curl_flat_r']);
      if (shellKey === 't2' && unders.length === 2) { a[unders[0].s] = 'zone:hook_l'; a[unders[1].s] = 'zone:deep_hole'; }
      break;
    }
    case 'c3': {
      cbs.forEach((c) => { a[c.s] = lat(c) < 0 ? 'zone:deep_third_l' : 'zone:deep_third_r'; });
      if (cbs.length < 2) deep.unshift(...[]); // a blitzing corner: the safeties rotate
      const thirds = cbs.length === 2 ? ['deep_third_m'] : cbs.length === 1 ? (lat(cbs[0]) < 0 ? ['deep_third_r', 'deep_third_m'] : ['deep_third_l', 'deep_third_m']) : ['deep_third_m'];
      const spare = [];
      deep.forEach((s, i) => { if (i < thirds.length) a[s.s] = `zone:${thirds[i]}`; else spare.push(s); });
      zoneU([...unders, ...spare].sort((x, y) => lat(x) - lat(y)), ['curl_flat_l', 'hook_l', 'hook_middle', 'hook_r', 'curl_flat_r']);
      break;
    }
    case 'c4': case 'c6': {
      if (shellKey === 'c4') { cbs.forEach((c) => { a[c.s] = lat(c) < 0 ? 'zone:deep_quarter_ll' : 'zone:deep_quarter_rr'; }); deep.forEach((s, i) => { a[s.s] = i === 0 ? 'zone:deep_quarter_lm' : 'zone:deep_quarter_rm'; }); }
      else { cbs.forEach((c) => { a[c.s] = lat(c) < 0 ? 'zone:deep_quarter_ll' : 'zone:flat_r'; }); deep.forEach((s, i) => { a[s.s] = i === 0 ? 'zone:deep_quarter_lm' : 'zone:deep_half_r'; }); }
      zoneU(unders, shellKey === 'c4' ? ['curl_flat_l', 'hook_l', 'hook_r', 'curl_flat_r'] : ['curl_flat_l', 'hook_l', 'hook_r', 'curl_flat_r']);
      break;
    }
  }
  // A shell short of deep players can't be played (e.g. quarters with one safety left).
  const deepCount = Object.values(a).filter((v) => /deep/.test(v)).length;
  if (['c2', 'c2m', 't2', 'c4', 'c6'].includes(shellKey) && deepCount < 2) return null;
  if (['c1', 'c3'].includes(shellKey) && deepCount < 1) return null;
  for (const p of drops) a[p.s] = `zone:${lat(p) < 0 ? 'flat_l' : 'flat_r'}`;
  if (Object.keys(a).length !== 11) return null;
  const rushers = Object.values(a).filter((v) => v === 'rush' || v === 'blitz').length;
  if (rushers < 3 || rushers > 7) return null;
  const fname = f.name.replace(/ Base$/, '');
  return { id: `g_${fid}_${shellKey}_${pr.key}`, name: `${pr.name ? `${pr.name} ${shellKey === 'c0' ? '0' : shell.name.replace('Cover ', '')}` : shell.name}`, formation: fid, coverage: shell.cov, assign: a, ...(rushers >= 5 ? { blitz: true } : {}) , family: fname };
}

const handDef = defBook.plays.filter((p) => !p.id.startsWith('g_'));
const genDef = [];
const DEF_TARGET = 300;
const defForms = Object.entries(forms.defense).filter(([id, f]) => id !== '_doc' && f.players);
const sig = (p) => p.formation + JSON.stringify(Object.entries(p.assign).sort());
const seen = new Set(handDef.map(sig));
const dq = defForms.map(([fid, f]) => {
  const q = [];
  for (const pr of PRESSURES) for (const sk of Object.keys(SHELLS)) q.push(() => defPlay(fid, f, sk, pr));
  return q;
});
let dbudget = DEF_TARGET - handDef.length;
while (dbudget > 0 && dq.some((q) => q.length)) {
  for (const q of dq) {
    if (dbudget <= 0) break;
    while (q.length) { const p = q.shift()(); if (p && !seen.has(sig(p))) { seen.add(sig(p)); delete p.family; genDef.push(p); dbudget--; break; } }
  }
}
// Names must be unique inside a formation.
for (const list of [genDef]) {
  const used = new Set(handDef.map((p) => p.formation + '|' + p.name));
  for (const p of list) { let n = p.name, k = 2; while (used.has(p.formation + '|' + n)) n = `${p.name} Alt${k++ > 2 ? ` ${k - 2}` : ''}`; p.name = n; used.add(p.formation + '|' + n); }
}

console.log(`offense: ${handOff.length} hand-made + ${genOff.length} generated = ${handOff.length + genOff.length}`);
console.log(`defense: ${handDef.length} hand-made + ${genDef.length} generated = ${handDef.length + genDef.length}`);
if (!dry) {
  offBook.plays = [...handOff, ...genOff];
  defBook.plays = [...handDef, ...genDef];
  writeFileSync(new URL('offense.json', DIR), JSON.stringify(offBook, null, 1) + '\n');
  writeFileSync(new URL('defense.json', DIR), JSON.stringify(defBook, null, 1) + '\n');
}
