#!/usr/bin/env node
// Measures how exploitable the CPU defense is against simple scripted "human" strategies.
//   node tools/humanbot.js [--plays 200] [--difficulty pro] [--league public/local] [--team CHI]
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';
import { difficultyConfig } from '../src/ai/difficulty.js';
import { parseCSV, importTeamsRows, importRosterRows, importDepthRows } from '../src/data/csv.js';
import fs from 'fs';

const di = process.argv.indexOf('--difficulty');
const DIFF = difficultyConfig(di > 0 ? process.argv[di + 1] : 'pro', 0);

const pi = process.argv.indexOf('--plays');
const N = pi > 0 ? +process.argv[pi + 1] : 200;
const teams = generateLeagueRosters(defaultTeams(), 2027);
// Optional: play with a local league's spreadsheets (teams.csv, roster.csv, depth.csv).
const li = process.argv.indexOf('--league');
if (li > 0) {
  const read = (f) => { const p = `${process.argv[li + 1]}/${f}`; return fs.existsSync(p) ? parseCSV(fs.readFileSync(p, 'utf8')) : null; };
  const t = read('teams.csv'), r = read('roster.csv'), d = read('depth.csv');
  if (t) importTeamsRows(teams, t);
  if (r) importRosterRows(teams, r);
  if (d) importDepthRows(teams, d);
}
// Optional: the human's team (default: rotate through the league).
const ti = process.argv.indexOf('--team');
const humanTeamIdx = ti > 0 ? teams.findIndex((t) => t.abbr === process.argv[ti + 1].toUpperCase()) : -1;

// Each strategy returns an input frame for time t.
const strategies = {
  qbScramble: { plays: (p) => p.type === 'pass', input: (t) => ({ ly: t > 0.5 ? -1 : 0, rt: 1 }) },
  qbScrambleWide: { plays: (p) => p.type === 'pass', input: (t) => ({ ly: t > 0.5 ? -0.7 : 0, lx: t > 0.5 ? 0.7 : 0, rt: 1 }) },
  quickThrowA: { plays: (p) => p.type === 'pass', input: (t) => ({ press: t > 1.1 && t < 1.12 ? 'A' : null, hold: t > 1.1 && t < 1.4 ? 'A' : null }) },
  quickThrowB: { plays: (p) => p.type === 'pass', input: (t) => ({ press: t > 1.3 && t < 1.32 ? 'B' : null, hold: t > 1.3 && t < 1.6 ? 'B' : null }) },
  smartThrow: { plays: (p) => p.type === 'pass', smart: true, input: () => ({}) },
  smartTap: { plays: (p) => p.type === 'pass', smart: true, tap: true, input: () => ({}) },
  smartTapHigh: { plays: (p) => p.type === 'pass', smart: true, tap: true, place: 'high', input: () => ({}) },
  smartTapLow: { plays: (p) => p.type === 'pass', smart: true, tap: true, place: 'low', input: () => ({}) },
  smartTapOnRun: { plays: (p) => p.type === 'pass', smart: true, tap: true, input: (t) => ({ lx: t > 0.6 ? 1 : 0, rt: 1 }) }, // EL1: stick held through the throw
  smartTapStick: { plays: (p) => p.type === 'pass', smart: true, tap: true, input: (t) => (t > 1.95 ? { lx: Math.sin(t * 9), ly: -0.8, rt: 1 } : {}) }, // stick pushed around after the throw: must match smartTap's cmp
  smartTapAggressive: { plays: (p) => p.type === 'pass', smart: true, tap: true, catchBtn: 'Y', input: () => ({}) },
  smartTapRAC: { plays: (p) => p.type === 'pass', smart: true, tap: true, catchBtn: 'X', input: () => ({}) },
  smartTapPossession: { plays: (p) => p.type === 'pass', smart: true, tap: true, catchBtn: 'A', input: () => ({}) },
  // Bad throws, which should be punished: the man with the most defenders on and in front of him; and a deep heave to him.
  badThrow: { plays: (p) => p.type === 'pass' && !p.screen, smart: true, bad: 1, input: () => ({}) },
  badTap: { plays: (p) => p.type === 'pass' && !p.screen, smart: true, bad: 1, tap: true, input: () => ({}) },
  badBomb: { plays: (p) => p.type === 'pass' && !p.screen, smart: true, bad: 2, tap: true, input: () => ({}) },
  holdBall: { plays: (p) => p.type === 'pass', input: () => ({}) },
  // Retreat and zig-zag in the backfield holding the ball (time-wasting exploit): should end in a sack quickly.
  qbRetreat: { plays: (p) => p.type === 'pass', input: (t) => ({ ly: t > 0.4 ? 0.8 : 0, lx: t > 0.4 ? Math.sin(t * 0.9) : 0, rt: 1 }) },
  // Smarter: always run away from the nearest defender (stays in bounds), never throw.
  qbEvade: { plays: (p) => p.type === 'pass', evade: true, input: () => ({}) },
  // Run straight back 15 yds to pull the defense up, then a bullet to whoever is deepest and open (the owner, Dec 24).
  qbBackBomb: { plays: (p) => p.type === 'pass' && !p.screen, bomb: true, input: (t) => ({ ly: t > 0.4 ? 1 : 0, rt: 1 }) },
  runUpfield: { plays: (p) => p.type === 'run', input: (t) => ({ ly: t > 0.9 ? -1 : 0, rt: 1 }) },
};

let holdT = 0;
for (const [name, st] of Object.entries(strategies)) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) continue; // ONLY=<regex>: just those strategies
  const ops = listOffPlays().filter(st.plays);
  let yds = 0, n = 0, td = 0, big = 0, cmp = 0, att = 0, yac = 0, air = 0, ints = 0, sep = 0, sepN = 0;
  for (let i = 0; i < N; i++) {
    const at = st.smart ? i * 37 : i; // the throwers sample the whole book: the first 200 plays are only its first few formations
    const rng = new RNG(1000 + i);
    const sim = new PlaySim({ rng, teams: [teams[humanTeamIdx >= 0 ? humanTeamIdx : i % 32], teams[humanTeamIdx >= 0 && (i + 7) % 32 === humanTeamIdx ? (i + 8) % 32 : (i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
      offPlay: ops[at % ops.length], defPlay: listDefPlays()[at % listDefPlays().length], humanTeam: 0, ...DIFF });
    sim.snap();
    const f = emptyFrame();
    let k = 0, catchSent = false;
    while (!sim.finished && k < 3000) {
      const s = st.input(sim.t);
      if (st.evade && sim.t > 0.4) {
        const qb = sim.bySlot(0, 'QB');
        let nx = 0, nz = 0, nd = 99;
        for (const d of sim.players) if (d.team !== 0 && d.state === 'active') { const dd = Math.hypot(d.x - qb.x, d.z - qb.z); if (dd < nd) { nd = dd; nx = d.x; nz = d.z; } }
        let ax = qb.x - nx, az = qb.z - nz; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
        az -= Math.max(0, Math.abs(qb.z) - 20) * Math.sign(qb.z) * 0.3; // stay off the sideline
        if (qb.x < -55) ax = Math.abs(ax); // and out of his own end zone
        s.ly = -ax; s.lx = az; s.rt = 1;
      }
      if (st.bomb && !sim.passThrown) {
        const qb = sim.bySlot(0, 'QB');
        if (k === 0) st._at = 0;
        if (!st._at && qb && sim.losX - qb.x > 15) {
          let best = -99;
          for (const [btn, id] of Object.entries(sim.icons)) {
            const r = sim.players[id];
            let md = 99; for (const d of sim.players) if (d.team !== 0 && d.x > r.x - 4) md = Math.min(md, Math.hypot(d.x - r.x, d.z - r.z));
            const v = Math.min(md, 10) + (r.x - sim.losX) * 0.3;
            if (v > best) { best = v; st._btn = btn; }
          }
          st._at = sim.t; s.press = st._btn;
        }
        if (st._at && sim.t < st._at + 0.3) s.hold = st._btn;
      }
      if (st.catchBtn && sim.ball.state === 'air' && sim.ball.intended === sim.controlledId && !catchSent) { s.press = st.catchBtn; catchSent = true; }
      if (st.smart && sim.t > 1.7 && sim.t < 1.72) {
        let bestBtn = null, best = -1e9;
        const qb = sim.bySlot(0, 'QB');
        for (const [btn, id] of Object.entries(sim.icons)) {
          const r = sim.players[id];
          let md = 99; for (const d of sim.players) if (d.team !== 0) md = Math.min(md, Math.hypot(d.x - r.x, d.z - r.z));
          // What a person sees: open, close, and done with his break. Separation alone picked men 25-30 yds off who were
          // still running into coverage; the lob hung 1.4 s and the 6 yds of room were gone when it came down.
          const dist = Math.hypot(r.x - qb.x, r.z - qb.z);
          let mess = 0; // defenders near him or in the lane
          for (const d of sim.players) if (d.team !== 0 && d.state === 'active' && !d.engagement) {
            const u = Math.max(0, Math.min(1, ((d.x - qb.x) * (r.x - qb.x) + (d.z - qb.z) * (r.z - qb.z)) / (dist * dist)));
            mess += Math.max(0, 4 - Math.hypot(d.x - qb.x - (r.x - qb.x) * u, d.z - qb.z - (r.z - qb.z) * u));
          }
          const look = st.bad ? mess + (st.bad === 2 ? dist * 0.5 : 0) : Math.min(md, 6) - Math.hypot(r.x - qb.x, r.z - qb.z) * 0.2 + (r.task?.settled || r.task?.idx >= 1 ? 1.5 : 0);
          if (look > best) { best = look; bestBtn = btn; }
        }
        s.press = bestBtn; st._btn = bestBtn;
      }
      if (st.smart && sim.t > 1.7 && sim.t < (st.tap ? 1.72 : 2.0)) s.hold = st._btn; // tap = lob, hold = bullet
      f.lx = s.lx || 0; f.ly = s.ly || 0; f.rt = s.rt || 0;
      for (const b in f.pressed) { f.pressed[b] = false; f.down[b] = false; }
      if (s.press) f.pressed[s.press] = true;
      if (s.hold) f.down[s.hold] = true;
      if (st.place === 'high') f.down.LB = true;
      if (st.place === 'low' && !sim.passThrown && !sim.pendingThrow) f.ly = 0.7; // the stick pulled back = a low ball
      const wasAir = sim.ball.state === 'air';
      sim.tick(STEP, f);
      k++;
      if (wasAir && sim.ball.state !== 'air' && sim.ball.intended >= 0) {
        const r = sim.players[sim.ball.intended];
        let md = 99; for (const d of sim.players) if (d.team !== 0) md = Math.min(md, Math.hypot(d.x - r.x, d.z - r.z));
        sep += md; sepN++;
      }
    }
    const r = sim.result;
    if (r.passAttempt) att++; if (r.complete) { cmp++; yac += r.spotX - r.catchX; air += r.catchX - r.losX; } if (r.interception) ints++;
    if (name === 'holdBall' || name === 'qbRetreat' || name === 'qbEvade') { holdT = (holdT || 0) + r.duration; st._max = Math.max(st._max || 0, r.duration); st._minY = Math.min(st._minY ?? 0, r.yards); }
    n++; yds += r.yards; if (r.touchdown === 0) td++; if (r.yards >= 20) big++;
  }
  if (name === 'holdBall' || name === 'qbRetreat' || name === 'qbEvade') { console.log(`${name}: avg time until play ends ${(holdT / n).toFixed(2)}s (longest ${st._max.toFixed(1)}s, worst ${st._minY.toFixed(0)} yds)`); holdT = 0; }
  console.log(`${name.padEnd(16)} avg ${(yds / n).toFixed(1)} yds  20+ yd plays ${(100 * big / n).toFixed(0)}%  TD ${td}/${n}` + (att ? `  cmp ${cmp}/${att} air ${(air / Math.max(1, cmp)).toFixed(1)} yac ${(yac / Math.max(1, cmp)).toFixed(1)} int ${ints} sep@arrival ${(sep / Math.max(1, sepN)).toFixed(1)}` : ''));
}

// User-controlled linebacker blitzing straight at the QB (defense exploit check).
{
  let sacks = 0, pres = 0, n = 0, yds = 0;
  for (let i = 0; i < N; i++) {
    const ops = listOffPlays().filter((p) => p.type === 'pass');
    const sim = new PlaySim({ rng: new RNG(3000 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
      offPlay: ops[i % ops.length], defPlay: listDefPlays()[i % listDefPlays().length], humanTeam: 1, camDir: 1 });
    sim.controlledId = sim.bySlot(1, 'MLB').id;
    sim.snap();
    const f = emptyFrame();
    let k = 0, pressured = false;
    while (!sim.finished && k < 3000) {
      const me = sim.players[sim.controlledId];
      const qb = sim.bySlot(0, 'QB');
      // Steer straight at the QB (stick is camera-relative; camDir = 1 so up = +x).
      const dx = qb.x - me.x, dz = qb.z - me.z, l = Math.hypot(dx, dz) || 1;
      f.ly = -dx / l; f.lx = dz / l; f.rt = 1;
      sim.tick(STEP, f); k++;
      if (!sim.passThrown && l < 2.5) pressured = true;
    }
    n++; yds += sim.result.yards; if (sim.result.sack) sacks++; if (pressured) pres++;
  }
  console.log(`userLBBlitz      avg ${(yds / n).toFixed(1)} yds allowed  pressure ${(100 * pres / n).toFixed(0)}%  sacks ${(100 * sacks / n).toFixed(0)}%`);
}

// User-controlled edge rusher: stick at the QB only, vs. also using pass-rush moves when engaged.
for (const moves of [false, true]) {
  let sacks = 0, pres = 0, n = 0, wins = 0;
  for (let i = 0; i < N; i++) {
    const ops = listOffPlays().filter((p) => p.type === 'pass');
    const sim = new PlaySim({ rng: new RNG(4000 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
      offPlay: ops[i % ops.length], defPlay: listDefPlays()[i % listDefPlays().length], humanTeam: 1, camDir: 1, ...DIFF });
    const edge = sim.defense().find((p) => p.pos === 'DE') || sim.defense().find((p) => p.pos === 'OLB');
    sim.controlledId = edge.id;
    sim.snap();
    const f = emptyFrame();
    let k = 0, pressured = false;
    const flicks = ['up', 'right', 'downLeft']; // bull, rip, swim (RS)
    while (!sim.finished && k < 3000) {
      const me = sim.players[sim.controlledId];
      const qb = sim.bySlot(0, 'QB');
      const dx = qb.x - me.x, dz = qb.z - me.z, l = Math.hypot(dx, dz) || 1;
      f.ly = -dx / l; f.lx = dz / l; f.rt = 1;
      for (const b in f.flick) f.flick[b] = false;
      if (moves && me.engagement && k % 20 === 0) f.flick[flicks[(k / 20) % 3]] = true;
      sim.tick(STEP, f); k++;
      for (const e of sim.events) if (e.type === 'rushWin') wins++;
      if (!sim.passThrown && l < 2.5) pressured = true;
    }
    n++; if (sim.result.sack) sacks++; if (pressured) pres++;
  }
  console.log(`userEdge${moves ? 'Moves' : 'Stick'}`.padEnd(17) + `pressure ${(100 * pres / n).toFixed(0)}%  sacks ${(100 * sacks / n).toFixed(0)}%  move wins ${wins}`);
}

// User-controlled rusher looping very wide first (exploit: a free run at the QB around the edge). DE, DT and MLB.
for (const pos of ['DE', 'DT', 'MLB']) {
  let sacks = 0, pres = 0, n = 0, tSack = 0;
  for (let i = 0; i < N; i++) {
    const ops = listOffPlays().filter((p) => p.type === 'pass');
    const sim = new PlaySim({ rng: new RNG(5000 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
      offPlay: ops[i % ops.length], defPlay: listDefPlays()[i % listDefPlays().length], humanTeam: 1, camDir: 1, ...DIFF });
    const me0 = sim.defense().find((p) => p.pos === pos) || sim.defense()[0];
    sim.controlledId = me0.id;
    sim.snap();
    const f = emptyFrame();
    const side = me0.z >= 0 ? 1 : -1;
    let k = 0, pressured = false, phase = 0;
    while (!sim.finished && k < 3000) {
      const me = sim.players[sim.controlledId];
      const qb = sim.bySlot(0, 'QB');
      // Phase 0: sprint for a spot 9 yds outside the tackle box and 2 yds into the backfield; then straight at the QB.
      const wx = sim.losX - 2, wz = side * 11;
      if (phase === 0 && Math.hypot(wx - me.x, wz - me.z) < 1.2) phase = 1;
      const tx = phase ? qb.x : wx, tz = phase ? qb.z : wz;
      const dx = tx - me.x, dz = tz - me.z, l = Math.hypot(dx, dz) || 1;
      f.ly = -dx / l; f.lx = dz / l; f.rt = 1;
      sim.tick(STEP, f); k++;
      if (!sim.passThrown && Math.hypot(qb.x - me.x, qb.z - me.z) < 2.5) pressured = true;
    }
    n++; if (sim.result.sack) { sacks++; tSack += sim.result.duration; } if (pressured) pres++;
  }
  console.log(`userWide${pos}`.padEnd(17) + `pressure ${(100 * pres / n).toFixed(0)}%  sacks ${(100 * sacks / n).toFixed(0)}%  avg sack time ${(tSack / Math.max(1, sacks)).toFixed(1)}s`);
}

// User walks his rusher way outside before the snap (LS), then rushes the QB.
for (const pos of ['DE', 'DT', 'MLB']) {
  let sacks = 0, pres = 0, n = 0, unblocked = 0;
  for (let i = 0; i < N; i++) {
    const ops = listOffPlays().filter((p) => p.type === 'pass');
    const sim = new PlaySim({ rng: new RNG(6000 + i), teams: [teams[i % 32], teams[(i + 7) % 32]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
      offPlay: ops[i % ops.length], defPlay: listDefPlays()[i % listDefPlays().length], humanTeam: 1, camDir: 1, ...DIFF });
    const me0 = sim.defense().find((p) => p.pos === pos) || sim.defense()[0];
    sim.controlledId = me0.id;
    const side = me0.z >= 0 ? 1 : -1;
    me0.x = me0.px = sim.losX + 1.2; me0.z = me0.pz = side * 9; me0.userMoved = true;
    sim.snap();
    const f = emptyFrame();
    let k = 0, pressured = false, touched = false;
    while (!sim.finished && k < 3000) {
      const me = sim.players[sim.controlledId];
      const qb = sim.bySlot(0, 'QB');
      const dx = qb.x - me.x, dz = qb.z - me.z, l = Math.hypot(dx, dz) || 1;
      f.ly = -dx / l; f.lx = dz / l; f.rt = 1;
      sim.tick(STEP, f); k++;
      if (me.engagement) touched = true;
      if (!sim.passThrown && Math.hypot(qb.x - me.x, qb.z - me.z) < 2.5) pressured = true;
    }
    n++; if (sim.result.sack) sacks++; if (pressured) pres++; if (!touched) unblocked++;
  }
  console.log(`userSplit${pos}`.padEnd(17) + `pressure ${(100 * pres / n).toFixed(0)}%  sacks ${(100 * sacks / n).toFixed(0)}%  never blocked ${(100 * unblocked / n).toFixed(0)}%`);
}

