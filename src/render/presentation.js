// Between-play presentation (render-only; the sim and replays never see it):
//  - after the whistle players get up and jog to their huddles (offense behind the new spot, defense across),
//  - when the next play is set they break the huddle and run to the line (the session waits LINEUP_T before
//    a human can snap),
//  - a seven-man officiating crew works every play: positions by the ball, signals (touchdown, incomplete,
//    first down, penalties) and the referee faces the camera to announce fouls.
import { STEP } from '../core/constants.js';
import { SCENES } from './sceneLibrary.js';
import { CLIPS, FIRSTS, PICKS, SACKS, SOLO_CELS, TEAM_CELS } from './celebrations.js';
import { LINEUP_T, MEASURE_T } from '../game/session.js';
import { HALF_WIDTH, GOAL_X } from '../core/constants.js';
import { TOSS_FLIP } from './intro.js';
import { MONITOR } from './sideline.js';

const BIG = new Set(['LT', 'LG', 'C', 'RG', 'RT', 'LE', 'LDT', 'RDT', 'RE', 'NT', 'DT', 'DT1', 'DT2']); // linemen's slots (AE7 / AE8)
const JOG = 4.2; // yd/s
const HUDDLE_IN = 3; // everyone tries to be in the huddle this long after the whistle (nobody faster than 7.5 yd/s)
const HUDDLE_FORM = 13; // a receiver 50 yds downfield needs about 10 s; the longest the snap waits for the last man to reach his huddle
const HUDDLE_WAIT = 1.5; // the longest the play-call screen waits for them (the owner, Dec 24: it was far too long); a scene that is on holds it by itself (main.js cutOn)
const HUDDLE_DELAY = 0.8; // seconds after the whistle before players head to the huddle
const M_CUT = 0.8; // seconds into a measurement when the camera cuts to the spot
const STRIDES = new Set(['run', 'backpedal', 'shuffle']);
const HUDDLE_T = 3; // N14: officials' huddle before the referee announces a foul
const CEL_T = 3.8; // the end-zone slide's whole clock
// Celebrations (celebrations.js): the last few used are skipped (`celRecent`), so a game rarely repeats one.
const CEL_STYLES = [...SOLO_CELS, ...TEAM_CELS, 'cel_spinball', 'cel_robot'];
const WHEEL = { spike: ['cel_spike', 'cel_slam'], dance: ['cel_moonwalk', 'cel_robot', 'cel_guitar', 'cel_drums', 'cel_plane'], flex: ['cel_lift', 'cel_call', 'cel_baby', 'cel_spinball', 'cel_putt'], team: TEAM_CELS };
const OLD = { cel_spinball: { ball: [0.52, 'top'], dur: 2.8 }, cel_robot: { flick: true, dur: 2.8 } };
const clipOf = (st) => CLIPS[st] || OLD[st] || {};
const relOf = (st) => clipOf(st).ball || (clipOf(st).flick ? [0.22, 'flick'] : null); // when the ball leaves his hands, and how
const SAME_WAY = /row|wagon|pose|shush/; // teammates who face the way he faces; the rest face him
const GATHER_T = 1.9; // the longest he waits for teammates to get to their places
const MOB_T = 0.9; // teammates mob him for a moment after his act
const celEnd = (c) => (c.style === 'cel_slide' ? CEL_T : c.act == null ? 9 : c.act + clipOf(c.style).dur + (clipOf(c.style).team ? 0.2 : MOB_T));
const momentOver = (mo) => mo.act != null && mo.t - mo.act > (CLIPS[mo.style]?.dur ?? 0);
const BALL_G = 10.7, BALL_R = 0.11; // yd/s^2; the ball's half-thickness lying on the turf
// D7: a sack / pick moment picks from its own list, by the player's id and the play count (deterministic, no RNG).
const pickStyle = (list, p, session, recent = null) => {
  const s = (p?.id ?? 0) + (p?.number ?? 0) + (session.match.playLog?.length ?? 0);
  for (let k = 0; k < list.length; k++) { const st = list[(s + k) % list.length]; if (!recent?.includes(st)) return st; }
  return list[s % list.length];
};

// The groups on the sideline before any scene is called for (sceneLibrary.js; `stage` re-casts them for a shot).
const AMBIENT = ['tablet', 'talk', 'board', 'water', 'hype', 'dap'];

/** What the play that just ended calls for on the sideline, or null: { mood (sceneLibrary.js), team, blame: the man at fault,
 *  coach: the head coach is a fair shot too }. */
export function momentScene(sim, possession, fumbler = null) {
  const r = sim.result || {}, off = sim.offIdx, lost = possession !== off;
  if (r.touchdown != null || sim.fouls?.length || sim.injuries?.length) return null;
  if (r.interception && lost) return { mood: 'bad', team: off, blame: sim.players[sim.ball.thrower]?.rid };
  if (fumbler && possession !== fumbler.team) return { mood: 'bad', team: fumbler.team, blame: fumbler.rid };
  if (r.safety) return { mood: 'bad', team: off, coach: true };
  if (!lost) return r.sack ? { mood: 'good', team: 1 - off } : null;
  if ((!sim.isKick && sim.down === 4) || sim.kick?.type === 'fg') return { mood: 'bad', team: off, coach: true };
  return { mood: 'calm', team: off };
}

// Officials: [name, downfield, lateral] from the ball in the offense frame (lateral 'S' = on the sideline).
const CREW = [
  ['R', -13, 7], // referee (white cap) behind the backfield, to the QB's arm side
  ['U', -9, -8.5], // umpire in the offensive backfield, wide enough that the camera at the line has no cap poking into it
  ['DJ', 0, 'S-'], // down judge on one sideline at the line
  ['LJ', 0, 'S+'], // line judge on the other
  ['SJ', 18, 'S+'], // side judge
  ['FJ', 18, 'S-'], // field judge
  ['BJ', 24, 0], // back judge deep in the middle
];

const SIGNAL = {
  ibb: 'sig_contact', holding_off: 'sig_holding', holding_def: 'sig_holding', dpi: 'sig_pi', offsides: 'sig_offside', offsides_live: 'sig_offside',
  false_start: 'sig_false_start', delay_of_game: 'sig_formation', roughing: 'sig_personal', facemask_def: 'sig_personal', horse_collar: 'sig_personal',
  facemask_off: 'sig_personal', grounding: 'sig_grounding', illegal_formation: 'sig_formation', illegal_motion: 'sig_motion',
  opi: 'sig_pi', illegal_contact: 'sig_contact', unr_def: 'sig_personal', unr_off: 'sig_personal',
  running_into_kicker: 'sig_kicker', roughing_kicker: 'sig_kicker', fc_interference: 'sig_personal',
};

function proxyOf(p) {
  return { id: p.id, rid: p.rid, team: p.team, number: p.number, skin: p.skin, height: p.height, bulk: p.bulk, slot: p.slot, pos: p.pos,
    state: 'active', move: null, x: p.x, z: p.z, px: p.x, pz: p.z, facing: p.facing, pfacing: p.facing, vx: 0, vz: 0, anim: 'idle', animT: 0, cycle: 0 };
}

// Between plays the figures walk on scripted paths with no physics: push upright ones apart (shoulder to shoulder at most) and
// keep walkers off men still lying on the turf, so nobody walks through anybody (the owner: "players go through each other").
const UP_T = 1.05; // s to get up between plays (in a live play it's 0.6: he hurries)
const SEP = 0.6, LYING = new Set(['down', 'getup', 'falling', 'tackle', 'tackle_dive', 'dive', 'smother', 'slide', 'cel_slide']);
export function separate(ds, help, drawn, offLying) { // offLying: only move upright men off bodies (the moment after the whistle)
  for (let i = 0; i < ds.length; i++) { // a man still down belongs where his body really lies (drawn = players.drawnAt), so he gets up from there, clear of the men beside him
    const a = ds[i], at = !offLying && a?.anim === 'down' && drawn?.[a.id]?.lie; if (!at) continue;
    const dx = at[0] - a.x, dz = at[1] - a.z, k = Math.min(1, 0.03 / (Math.hypot(dx, dz) || 1)); a.x += dx * k; a.z += dz * k;
  }
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < ds.length; i++) {
    const a = ds[i]; if (!a) continue;
    const la = a.down || LYING.has(a.anim);
    for (let j = i + 1; j < ds.length; j++) {
      const c = ds[j]; if (!c) continue;
      const lc = c.down || LYING.has(c.anim);
      if (offLying && la === lc) continue;
      if (help?.get(i)?.by === j || help?.get(j)?.by === i) continue; // a teammate reaching down to help him up
      let dx = c.x - a.x, dz = c.z - a.z, min = la && lc ? 0.95 : la || lc ? 0.75 : SEP;
      // A man flat on the turf is two yards of body, not a spot: walkers keep off all of it, head to feet.
      const flat = la !== lc && (la ? a : c), at = flat && flat.anim !== 'getup' && drawn?.[flat.id]; // a tackler or diver on the turf is just as long as a man who is `down`
      if (at?.along) {
        const w = la ? c : a, t = Math.max(-0.85, Math.min(0.85, (w.x - at.lie[0]) * at.along[0] + (w.z - at.lie[1]) * at.along[1]));
        const sg = la ? 1 : -1; dx = sg * (w.x - at.lie[0] - at.along[0] * t); dz = sg * (w.z - at.lie[1] - at.along[1] * t); min = 0.55;
      }
      const d = Math.hypot(dx, dz);
      if (d >= min) continue;
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
      if (la && lc) { // a pile stays a pile, but two men getting up out of it come up side by side
        const ua = a.anim === 'getup', uc = c.anim === 'getup'; // the man who is getting up steps off the one who isn't
        if (!ua && !uc) continue;
        const o = Math.min(ua && uc ? 0.01 : 0.022, min - d);
        if (ua) { a.x -= nx * o; a.z -= nz * o; } if (uc) { c.x += nx * o; c.z += nz * o; } continue;
      }
      const o = Math.min(0.07, min - d), ka = la ? 0 : lc ? 1 : 0.5, kc = 1 - ka; // the man on the ground doesn't move: the walker steps round him
      a.x -= nx * o * ka; a.z -= nz * o * ka; c.x += nx * o * kc; c.z += nz * o * kc;
      if (flat) { // ...and slides round him, or a man running square into a body would stand there pushing
        const w = la ? c : a, wx = la ? nx : -nx, wz = la ? nz : -nz, s = ((w.vx || 0) * -wz + (w.vz || 0) * wx) < 0 ? -o : o;
        w.x -= wz * s; w.z += wx * s;
      }
    }
  }
}

export class Presentation {
  constructor() {
    this.spots = new Map(); // `${team}:${k}` -> { x, z, f } last shown position (huddle -> line-up hand-off)
    this.disp = []; // per player index proxy
    this.refs = CREW.map(([name], i) => ({ id: 100 + i, name, team: -1, number: 0, skin: i, height: i === 0 ? 2.02 : 1.98, bulk: 0.15,
      state: 'active', move: null, x: 0, z: 0, px: 0, pz: 0, facing: 0, pfacing: 0, vx: 0, vz: 0, anim: 'idle', animT: 0, cycle: 0, sig: null, sigT: 0 }));
    this.refsPlaced = false;
    this.mode = null;
    this.modeT = 0;
    this.lastSim = null;
    this.announce = null; // { sig, until }
    this.bench = null; // sideline players and a head coach per team (built on the first frame)
  }

  /** A new game: nothing from the last one may hold the play menu (a game left mid-huddle froze these, and the menu waited for ever). */
  reset() {
    this.mode = this.lastSim = this.spot = this.cel = this.moment = this.inj = this.out = this.penWalk = this.walkT = null;
    this.modeT = 0;
  }

  /** The sim's men plus the little steps apart taken so far (`this.off`), for `separate` to add to. */
  unstack(sim) {
    this.off ||= [];
    return sim.players.map((p, i) => { const o = this.off[i] || { x: 0, z: 0 }; return { ...p, x: p.x + o.x, z: p.z + o.z, px: p.px + o.x, pz: p.pz + o.z }; });
  }

  /** Ten reserves and a coach on each team's sideline (home on one side, visitors across), facing the field. */
  makeBench(session) {
    const out = [];
    session.teams.forEach((t, team) => {
      const side = team === 0 ? -1 : 1;
      const reserves = [...t.roster].sort((a, b) => a.ovr - b.ovr).slice(0, globalThis.g27Phone ? 14 : this.lite ? 20 : 30);
      reserves.forEach((rp, k) => {
        // About four in ten sit on the benches (sideline.js: three 11-yd benches at x -14 / 0 / 14, z 8.8 off the sideline); the rest stand.
        // UB12: the 20 after the first 10 stand in a crowd along the front of the team area (x -24..24), never on the coach's spot.
        const sit = k < 10 && (k % 5 === 1 || k % 5 === 3);
        let x = -16 + k * 3.4 + (k % 2) * 0.8, z = side * (HALF_WIDTH + 4.2 + (k % 3) * 1.3);
        if (k >= 10) { x = -24 + (k - 10) * 2.5 + ((k * 7) % 3) * 0.4; z = side * (HALF_WIDTH + 3.1 + ((k * 7) % 4) * 0.85); if (Math.abs(x - 3 * side) < 2.6) z += side * 2.2; }
        if (sit) { x = [-16.4, -4.4, 3.8, 16.4][[1, 3, 6, 8].indexOf(k)]; z = side * (HALF_WIDTH + 8.75); }
        out.push({ id: 200 + out.length, team, sit, number: rp.number, skin: rp.skin ?? k, height: 1.95 + (rp.height ? (rp.height - 74) * 0.02 : 0), bulk: ['T', 'G', 'C', 'DT', 'DE'].includes(rp.pos) ? 0.8 : 0.25,
          state: 'active', move: null, x, z, px: x, pz: z, hx: x, hz: z, facing: -side * Math.PI / 2, pfacing: -side * Math.PI / 2, vx: 0, vz: 0, anim: sit ? 'sit' : 'idle', animT: k * 0.37, cycle: 0 });
      });
      // The scenes' men: reserves (from the back of the crowd) and two or three of the staff.
      const crowd = out.filter((p) => p.team === team && !p.sit).reverse(), qbs = (t.depth?.QB || []).map((rid) => t.roster.find((r) => r.id === rid)).filter(Boolean);
      (this.qbs ||= [])[team] = qbs.length ? qbs : null;
      for (const scene of AMBIENT) SCENES[scene].men.forEach((m, k, men) => {
        const mz = side * (HALF_WIDTH + m.z), o = men[m.at], f = o ? Math.atan2(side * (o.z - m.z), o.x - m.x) : -side * Math.PI / 2;
        let p = m.staff ? null : crowd.shift();
        if (!p && !m.staff) return; // a very short roster
        if (m.staff) out.push(p = { id: 200 + out.length, team, staff: true, number: 0, skin: team * 5 + k + men.length, height: 1.86, bulk: 0.25, state: 'active', move: null, vx: 0, vz: 0, cycle: 0 });
        Object.assign(p, { scene, star: m.star, mate: m.mate, act: m.act, seat: !!CLIPS[m.act]?.seat, cap: m.cap, qbs: m.qb && qbs.length ? qbs : null, x: m.x, z: mz, px: m.x, pz: mz, hx: m.x, hz: mz, facing: f, pfacing: f, face: f, anim: m.act, animT: k * 1.7 });
      });
      const x = 2 * side, z = side * (HALF_WIDTH + 3.4);
      out.push({ id: 200 + out.length, team, coach: true, photo: t.coaches?.hc?.face || null, number: 0, skin: team * 3 + 1, height: 1.9, bulk: 0.2, state: 'active', move: null,
        x, z, px: x, pz: z, hx: x, hz: z, facing: -side * Math.PI / 2, pfacing: -side * Math.PI / 2, vx: 0, vz: 0, anim: 'idle', animT: 0, cycle: 0 });
      // The coordinator (Dec 2026): a step behind the head coach's shoulder with his own play sheet (main.js coordinator cut).
      const cx = x + 2.2, cz = z - side * 0.5;
      out.push({ id: 200 + out.length, team, coach: true, coord: true, faces: { oc: t.coaches?.oc?.face || null, dc: t.coaches?.dc?.face || null }, photo: t.coaches?.oc?.face || null, number: 0, skin: team * 3 + 2, height: 1.88, bulk: 0.25, state: 'active', move: null,
        x: cx, z: cz, px: cx, pz: cz, hx: cx, hz: cz, facing: -side * Math.PI / 2, pfacing: -side * Math.PI / 2, vx: 0, vz: 0, anim: 'idle', animT: 0.6, cycle: 0 });
      // Team staff (Dec 2026): a few men in team polos behind the reserves, standing and watching (they were block figures).
      for (let k = 0; k < 2; k++) { // (three more are in the scenes)
        const sx = -17 + k * 24.6 + (k % 2) * 1.1, sz = side * (HALF_WIDTH + 7.4 + (k % 2) * 0.9);
        out.push({ id: 200 + out.length, team, staff: true, number: 0, skin: team * 5 + k * 2 + 1, height: 1.84 + (k % 3) * 0.04, bulk: 0.2 + (k % 3) * 0.12, state: 'active', move: null,
          x: sx, z: sz, px: sx, pz: sz, hx: sx, hz: sz, facing: -side * Math.PI / 2, pfacing: -side * Math.PI / 2, vx: 0, vz: 0, anim: 'idle', animT: k * 0.7, cycle: 0 });
      }
      // Two athletic trainers per team (E10: white polo, khaki pants): they follow the ball along the sideline and jog out to a
      // hurt player (`injury`). tk = how far from the ball's x they stand.
      [-7, -4.6].forEach((tk) => {
        const tx = tk, tz = side * (HALF_WIDTH + 2.6);
        out.push({ id: 200 + out.length, team, trainer: true, tk, number: 0, skin: team * 3 + 4 + (tk < -5 ? 1 : 0), height: 1.86, bulk: 0.22, state: 'active', move: null,
          x: tx, z: tz, px: tx, pz: tz, hx: tx, hz: tz, facing: -side * Math.PI / 2, pfacing: -side * Math.PI / 2, vx: 0, vz: 0, anim: 'idle', animT: tk, cycle: 0 });
      });
    });
    // The chain crew (Dec 2026): one man on each pole and one on the down box, on the home sideline (lines.js CHAIN_Z), walking
    // with the gear between plays (renderer.js hands over where the gear is: `chainAt`).
    ['back', 'front', 'box'].forEach((role, k) => {
      const x = k * 5 - 5, z = -(HALF_WIDTH + 2.75);
      out.push({ id: 200 + out.length, team: 0, crew: role, number: 0, skin: 2 + k * 3, height: 1.92, bulk: 0.2, state: 'active', move: null,
        x, z, px: x, pz: z, hx: x, hz: z, facing: Math.PI / 2, pfacing: Math.PI / 2, vx: 0, vz: 0, anim: 'idle', animT: k * 0.5, cycle: 0 });
    });
    // Nobody else in the standing crowd stands where a scene's man does (the pep talk is in the middle of them).
    for (const p of out) if (!p.scene && !p.sit && !p.coach && !p.trainer && !p.crew) {
      const side = Math.sign(p.z);
      while (out.some((q) => q !== p && !q.crew && Math.abs(q.z - p.z) < 0.6 && Math.abs(q.x - p.x) < (q.scene ? 2 : 0.9))) p.z = p.pz = p.hz = p.z + side * 0.6;
    }
    return out.sort((a, b) => !!b.coach - !!a.coach || !!b.qbs - !!a.qbs); // coaches first: players.js draws them with the full body (close-up cuts)
  }

  /** The sidelines: reserves drift a little and watch the ball; they celebrate their team's touchdowns. */
  sidelines(sim, dt) {
    const b = sim.ball;
    const bp = this.bigPlay;
    if (bp) { bp.t += dt; if (bp.t > 3) this.bigPlay = null; }
    if (this.penReact && (this.penReact.t += dt) > 2.2) this.penReact = null;
    // CI6: a deep pass in the air (25+ yds from where it left the hand): his offense's reserves lean in and throw their arms up
    if (b.state === 'air' && b.target && !b.resolved) {
      if (!this._air) this._air = { x: b.x, z: b.z, team: sim.offIdx };
      this._airTeam = Math.hypot(b.target.x - this._air.x, b.target.z - this._air.z) >= 25 ? this._air.team : -1;
    } else { this._air = null; this._airTeam = -1; }
    if (this.coordCut && (this.coordCut.t -= dt) <= 0) this.coordCut = null;
    for (const p of this.bench) {
      p.px = p.x; p.pz = p.z; p.pfacing = p.facing;
      p.animT += dt;
      if (p.crew) { this.chainMan(p, dt); if (this.scene?.kind) this.stepAside(p); continue; }
      if (p.scene) { this.sceneMan(p, dt); continue; }
      if (p.trainer) { this.trainerStep(p, dt, b); if (this.scene) this.stepAside(p); continue; }
      // UB12: a runner who went out of bounds into them knocks the men in his way back (`stagger`, 0.9 s), pushed along his path.
      const r = sim.state === 'dead' && sim.result?.outOfBounds ? sim.players.find((q) => q.id === sim.result.carrierId) : null;
      if (r && !p.sit && !p.coach && !(p.bumpT > -2) && Math.hypot(r.x - p.x, r.z - p.z) < 1.4) {
        p.bumpT = 0.9; p.bv = [r.vx * 0.5, r.vz * 0.5]; p.stag = (r.x - p.x) * Math.sign(p.z) > 0 ? 1 : -1;
      }
      if (p.bumpT > -3) p.bumpT -= dt; else p.bumpT = undefined;
      if (p.bumpT > 0) {
        const k = p.bumpT / 0.9; p.x += p.bv[0] * k * dt; p.z += p.bv[1] * k * dt;
        if (p.anim !== 'stagger') { p.anim = 'stagger'; p.animT = 0; }
        continue;
      }
      const react = this.sideReact(p);
      if (p.sit) {
        // On the bench facing the field; up on his feet (and cheering) for his team's touchdown.
        const party = (this.cel && this.cel.team === p.team) || react === 'celebrate';
        p.vx = 0; p.facing = -Math.sign(p.z) * Math.PI / 2;
        const anim = party ? 'celebrate' : 'sit';
        if (anim !== p.anim) { p.anim = anim; p.animT = 0; }
        continue;
      }
      // The coach paces along his sideline with the ball; reserves shuffle within a couple of yards.
      const tx = react && p.coach ? p.x : p.coach ? Math.max(-18, Math.min(18, b.x * 0.5)) + (p.coord ? 2.2 : 0) : p.hx + Math.sin(p.animT * 0.23 + p.id) * 1.2;
      const dx = tx - p.x, dist = Math.abs(dx);
      const cut = p.coord && this.coordCut?.team === p.team; // the coordinator cut: he stands and reads his sheet, turned to the camera
      const v = cut ? 0 : dist > 0.3 ? Math.min(1.6, dist) * Math.sign(dx) : 0;
      p.vx = v; p.x += v * dt;
      // EH9: a play coming out of bounds at them: the reserves near it back off the sideline, then drift back.
      if (!p.coach) {
        p.z0 ??= p.z;
        const near = Math.sign(b.z) === Math.sign(p.z0) && Math.abs(b.z) > HALF_WIDTH - 4 && Math.abs(b.x - p.x) < 5;
        p.z += ((near ? p.z0 + Math.sign(p.z0) * 2.5 : p.z0) - p.z) * Math.min(1, dt * (near ? 5 : 1.2));
      }
      const look = Math.atan2(b.z - p.z, b.x - p.x);
      p.facing = turn(p.facing, cut ? Math.atan2(-Math.sign(p.z) * 0.45, 1) : Math.abs(v) > 0.4 ? Math.atan2(0, v) : look, dt * 3);
      const party = this.cel && this.cel.team === p.team && !p.coach;
      if (p.redT > 0) p.redT -= dt;
      // A reserve takes a drink every half minute or so (players.js 'drink', 2.8 s).
      p.sipT = (p.sipT ?? (p.id * 7.3) % 30) + dt; if (p.sipT > 32) p.sipT = 0;
      const sip = !p.coach && !p.staff && p.sipT < 2.8;
      const anim = p.redT > 0 ? 'sig_flag' : cut ? 'readsheet' : react ? react : party ? 'celebrate' : Math.abs(v) > 0.4 ? (p.coach ? 'readsheet' : 'run') : p.coach ? (sim.state === 'live' ? 'idle' : 'playsheet') : sim.state === 'live' && (p.id % 3 === 0) ? 'clap' : sip ? 'drink' : 'idle';
      if (anim === 'run') p.cycle += dt * 3;
      if (anim !== p.anim) { p.anim = anim; p.animT = 0; }
      if (this.scene && (this.scene.kind || !p.coach)) this.stepAside(p); // (a coach's own shot has no kind)
    }
  }

  /** Cast `id` (sceneLibrary.js) with `team`'s sideline men, just before the camera cuts to it. */
  castScene(team, id) {
    const rows = SCENES[id].men, side = team === 0 ? -1 : 1;
    const pool = (this.bench || []).filter((p) => p.team === team && p.scene !== undefined);
    const free = (staff) => pool.filter((p) => !!p.staff === staff && !p.cast);
    for (const p of pool) p.cast = false;
    rows.forEach((m, k) => {
      const own = free(!!m.staff), p = own.find((q) => q.scene === id) || own[0];
      if (!p) return; // a very short roster
      const z = side * (HALF_WIDTH + m.z), o = rows[m.at], f = o ? Math.atan2(side * (o.z - m.z), o.x - m.x) : -side * Math.PI / 2;
      Object.assign(p, { cast: true, scene: id, star: m.star, mate: m.mate, act: m.act, seat: !!CLIPS[m.act]?.seat, cap: m.cap, qbs: m.qb ? this.qbs?.[team] || null : null,
        x: m.x, z, px: m.x, pz: z, hx: m.x, hz: z, facing: f, pfacing: f, face: f, anim: m.act, animT: k * 0.7, inT: 0, who: null });
    });
    // The others make room: whoever stood where the scene now is (or belonged to it) goes to the back.
    pool.forEach((p, k) => {
      if (p.cast || !(p.scene === id || rows.some((m) => Math.abs(m.x - p.x) < 2.2 && Math.abs(side * (HALF_WIDTH + m.z) - p.z) < 2.6))) return;
      const x = -22 + k * 2.1, z = side * (HALF_WIDTH + 6.4);
      Object.assign(p, { scene: '', act: 'idle', anim: 'idle', seat: false, mate: null, star: false, qbs: null, x, z, px: x, pz: z, hx: x, hz: z });
    });
  }

  /** A man in a sideline scene: his part over and over; on his feet when his team does something big. */
  sceneMan(p, dt) {
    if (p.mate != null) { // he walks in from a couple of yards off, in turn
      p.live = this.scene?.team === p.team && this.scene.kind === p.scene;
      p.inT = p.live ? (p.inT || 0) + dt : 0;
      const u = Math.max(0, Math.min(1, (p.inT - p.mate * 0.8) / 1.1));
      p.x = p.hx + (1 - u) * (p.mate === 1 ? 2.4 : -2.4);
      const a = u <= 0 ? 'idle' : u < 1 ? 'walk_hips' : p.act;
      p.facing = u < 1 && u > 0 ? (p.mate === 1 ? Math.PI : 0) : p.face;
      if (a !== p.anim || (u >= 1 && p.animT > 1.6)) { p.anim = a; p.animT = 0; }
      if (a === 'walk_hips') p.cycle += dt * 4;
      return;
    }
    const up = !this.scene && !p.staff && ((this.cel && this.cel.team === p.team) || this.sideReact(p) === 'celebrate');
    p.live = this.scene?.team === p.team && this.scene.kind === p.scene; // drawn every frame while the camera is on him
    const anim = up ? 'celebrate' : p.act;
    if (anim !== p.anim) { p.anim = anim; p.animT = 0; }
    if (p.animT > (anim === 'drink' ? 4 : anim === 'slap' || anim === 'hi5' || anim === 'chestbump' ? 1.6 : CLIPS[anim]?.dur ?? Infinity)) p.animT = 0; // over again
  }

  /** Nobody stands between the camera and the men in the shot: he is simply out of the way (the camera cut hides it). */
  stepAside(p) {
    const { cam, at } = this.scene, vx = at.x - cam.x, vz = at.z - cam.z, L = Math.hypot(vx, vz) || 1;
    const along = ((p.x - cam.x) * vx + (p.z - cam.z) * vz) / L, off = ((p.x - cam.x) * vz - (p.z - cam.z) * vx) / L;
    if (along < -2 || along > L + 1.5 || Math.abs(off) > 2.4) return;
    const o = (Math.sign(off) || 1) * 2.4 - off;
    p.x = p.px = p.x + (vz / L) * o; p.z = p.pz = p.z - (vx / L) * o;
  }

  /**
   * Sideline reaction to a big play (D15, render only, deterministic from ids): the pose a coach / reserve holds right now, or null.
   * The team that made it: head coach claps (a touchdown: cheers), the coordinator raises a fist, a few reserves stand and cheer;
   * the other team's head coach is frustrated, his coordinator covers his mouth with the play sheet. Each man holds 1.5-3 s.
   */
  sideReact(p) {
    const pr = this.penReact; // CI4: the head coach of the team that was flagged throws up his hands
    if (pr && p.coach && !p.coord && p.team === pr.team) return 'frustrated';
    if (this._airTeam >= 0 && !p.coach && p.team === this._airTeam && p.id % 3 === 0) return 'celebrate';
    const bp = this.bigPlay;
    if (!bp || bp.t > 3 || (!p.coach && p.team !== bp.team)) return null;
    if (bp.t > 1.5 + ((p.id * 7) % 4) * 0.4) return null;
    if (p.coach) {
      if (p.team === bp.team) return p.coord ? 'cel_first' : bp.td ? 'celebrate' : 'clap';
      return p.coord ? 'playsheet' : 'frustrated';
    }
    return (bp.td ? true : p.sit ? p.id % 3 === 0 : p.id % 2 === 0) ? 'celebrate' : null;
  }

  /** A chain crew member: beside his pole (or the down box), facing the field, walking along when it moves. */
  chainMan(p, dt) {
    const at = this.chainAt?.[p.crew];
    if (at !== undefined && at !== null) p.hx = at + (p.crew === 'box' ? -0.35 : 0.35);
    // At a measurement the front-stake man holds it from behind (the referee is downfield of it).
    if (this.measure && p.crew === 'front' && this.chainAt?.z > -(HALF_WIDTH + 1)) p.hx = this.chainAt.front - this.measure.dir * 1.0;
    // At a measurement the pole men walk out with their poles (chainAt.z: the poles' z) and hold them; back after the cut.
    const pz = p.crew !== 'box' ? this.chainAt?.z : null;
    p.hz = pz !== null && pz !== undefined && pz > -(HALF_WIDTH + 1) ? pz - 0.4 : -(HALF_WIDTH + 2.75);
    // The down box often sits where a pole is (and hidden chains leave men where they were): one stands beside the other.
    for (const q of this.bench) { if (q === p) break; if (q.crew && Math.abs(q.hx - p.hx) < 0.7) p.hx = q.hx + 0.7; }
    // On the move each man has his own lane, so they pass each other instead of through.
    if (Math.abs(p.hx - p.x) > 0.6 && p.hz === -(HALF_WIDTH + 2.75)) p.hz -= { back: 0, front: -0.5, box: -1 }[p.crew];
    if (Math.abs(p.hz - p.z) > 7) { p.z = p.pz = p.hz; p.x = p.px = p.hx; } // the camera cut hides the jump
    const dx = p.hx - p.x, dzz = p.hz - p.z, dist = Math.hypot(dx, dzz);
    // N15: keep up with a pole that is jogging to a far new spot (lines.js): follow its own speed, up to a run
    const atV = at !== undefined && at !== null && p._at !== undefined && dt > 0 ? Math.abs(at - p._at) / dt : 0;
    p._at = at ?? undefined;
    const sp = dist > 0.15 ? Math.min(Math.max(3.6, Math.min(8, atV + 0.5)), dist * 4 + atV) : 0;
    const v = dist > 0 ? (dx / dist) * sp : 0, vz = dist > 0 ? (dzz / dist) * sp : 0;
    p.vx = v; p.vz = vz; p.x += v * dt; p.z += vz * dt;
    p.facing = turn(p.facing, sp > 0.3 ? Math.atan2(vz, v) : Math.PI / 2, dt * 6);
    const anim = sp > 0.3 ? 'run' : 'idle';
    if (anim === 'run') p.cycle += dt * (2.2 + sp * 1.05);
    if (anim !== p.anim) { p.anim = anim; p.animT = 0; }
  }

  /** Session events: officials react (TD, incomplete, flags, first downs). */
  onEvent(e, session) {
    if (e.type === 'message' && (e.kind === 'timeout' || e.kind === 'twoMinute') && session.settings.style !== 'arcade') this.water = true;
    const sim = session?.sim;
    if (!sim) return;
    const nearest = (x, z, skip = -1) => {
      let best = null, bd = 1e9;
      this.refs.forEach((r, i) => { if (i === skip) return; const d = Math.hypot(r.x - x, r.z - z); if (d < bd) { bd = d; best = r; } });
      return best;
    };
    const ball = sim.ball;
    if (e.type === 'result' && e.result?.close) return; // a measurement: nobody celebrates or signals before the chains have spoken
    // Sideline reactions to big plays (D15): a stronger one (touchdown) is never cut short by a lesser one.
    if (!session.fast) {
      const big = (team, td = false) => { if (!(this.bigPlay && this.bigPlay.td && !td && this.bigPlay.t < 2)) this.bigPlay = { team, t: 0, td }; };
      if (e.type === 'touchdown' && e.team !== undefined) big(e.team, true);
      else if (e.type === 'bigHit') { const tk = sim.players.find((q) => q.id === e.tackler); if (tk) big(tk.team); this.hitSim = sim; this.hitId = e.player; this.hitBy = e.tackler; }
      else if (e.type === 'result' && e.result && !e.result.touchdown) {
        const r = e.result;
        if (r.safety) big(1 - (r.possTeam ?? r.offTeam), true); // OI4: two points: the scoring sideline goes up like a touchdown
        else if (r.sack || r.interception) big(1 - r.offTeam);
        else if (!sim.isKick && !r.turnover && (r.yards || 0) >= 20 && !(sim.fouls || []).length) big(r.offTeam);
        else if (!sim.isKick && !r.turnover && sim.down === 4 && sim.firstDownX != null && r.spotX != null && (r.spotX - sim.firstDownX) * sim.dir < 0 && !(sim.fouls || []).length) big(1 - r.offTeam); // KI2: a fourth-down stop
        else if (!sim.isKick && !r.turnover && sim.offPlay?.type === 'run' && (r.yards ?? 0) <= -2 && !(sim.fouls || []).length) big(1 - r.offTeam); // MA2: a tackle for loss on a run
      }
    }
    if (e.type === 'message' && e.kind === 'timeout') { this.signal(this.refs[0], 'sig_timeout', 2.4); return; }
    if (e.type === 'touchdown') {
      // The two officials nearest the goal line signal it.
      const a = nearest(ball.x, ball.z);
      const b = nearest(ball.x, ball.z, this.refs.indexOf(a));
      for (const r of [a, b]) this.signal(r, 'sig_td', 3);
      // The scorer celebrates (style by player, so a star keeps his own) and his teammates join him.
      const idx = ball.carrier >= 0 ? ball.carrier : -1;
      const sp = sim.players[idx];
      this.tdBall = null;
      if (sp && !session.fast) this.cel = { idx, team: sp.team, t: 0, st: 0, style: this.celPick(CEL_STYLES, sp, session, this.mates(sim, sp)), x: sp.x, z: sp.z, dir: session.match.dirOf(sp.team) };
      // UA3: a runner who scores in the clear (nobody within 4 yds, still at speed) slides in feet first about one time in four
      // and ends on his back with the ball held up (players.js 'cel_slide'; from the whistle, so the slide carries his momentum).
      if (this.cel && sp.state === 'active' && Math.hypot(sp.vx, sp.vz) > 4 && ((sp.id ?? 0) * 7 + (session.match.playLog?.length ?? 0) * 3) % 4 === 0
        && !sim.players.some((q) => q.team !== sp.team && Math.hypot(q.x - sp.x, q.z - sp.z) < 4)) this.cel.style = 'cel_slide';
    } else if (e.type === 'safety') {
      const a = nearest(ball.x, ball.z), b = nearest(ball.x, ball.z, this.refs.indexOf(a));
      for (const r of [a, b]) this.signal(r, 'sig_safety', 3);
    } else if (e.type === 'incomplete' && e.why !== 'spike') this.signal(nearest(ball.x, ball.z), 'sig_incomplete', 1.8);
    else if (e.type === 'recovery' && e.team !== undefined) {
      // A loose ball recovered: the nearest official points the way the recovering team is going (whose ball it is).
      const pl = sim.players[e.player];
      this.signal(nearest(pl ? pl.x : ball.x, pl ? pl.z : ball.z), 'sig_first', 1.8, session.match.dirOf(e.team) > 0 ? 0 : Math.PI);
    } else if (e.type === 'flag' && e.live) {
      // A flag flies on the field: the nearest official throws it.
      const pl = sim.players[e.player] || sim.players.find((p) => p.team === e.team) || null;
      const r = pl ? nearest(pl.x, pl.z) : this.refs[1];
      this.signal(r, 'sig_flag', 0.6);
      // The flag itself (render only, renderer.js flag flight): out of his hand at the top of the throw, landing near the foul.
      if (pl && r && this.refsPlaced) {
        const h = (e.foulType || '').length * 0.7 + (pl.id || 0) * 1.3;
        this.flagThrow = { r, tx: pl.x + Math.cos(h) * 0.9, tz: pl.z + Math.sin(h) * 0.9, at: 0.16 };
      }
    } else if (e.type === 'measure' && !session.fast) {
      this.measure = { x: e.x, spot: e.spot, z: e.z, made: e.made, dir: e.dir, t: 0 };
    } else if (e.type === 'flag' && e.outcome) {
      // After the play the referee announces it, facing the camera, with the signal for the foul.
      this.announce = { sig: SIGNAL[e.foul?.type] || 'sig_holding', t: 0, def: e.foul?.team !== session.match.possession && (e.pending || e.outcome.accepted !== false) && !e.outcome.offsetting };
      if (e.foul?.team !== undefined && !session.fast) this.penReact = { team: e.foul.team, t: 0 };
      // N14: the referee and the three officials nearest the spot meet there for a beat before he announces it.
      if (session.humanTeams?.length && !session.twoPlayer && !session.fast) { this.announce.pend = true; this.announce.side = -session.match.dirOf(e.foul?.team ?? 0); } // EK4
      else if (!session.fast && this.refsPlaced) {
        const ids = this.refs.map((r, k) => ({ k, d: Math.hypot(r.x - ball.x, r.z - ball.z) })).filter((o) => o.k > 0).sort((a, b) => a.d - b.d).slice(0, 3).map((o) => o.k);
        this.announce.hud = { x: ball.x, z: ball.z, ids: [0, ...ids] };
      }
      // D14: remember where the ball was and where it goes; an official walks the yardage off if it's accepted and 5+ yards.
      const m = session.match, o = e.outcome;
      this.penWalk = null;
      if (!session.fast && !e.presnap && o && !o.offsetting && !o.dead && o.newYL !== undefined && Math.abs(o.newYL - (o.fromYL ?? m.yardLine)) >= 5 && m.phase === 'scrimmage') {
        this.penWalk = { outcome: o, x: m.xOf(m.possession, o.fromYL ?? m.yardLine), z: o.z ?? (m.ballZ || 0) };
      }
    } else if (e.type === 'result' && e.result && !e.result.touchdown && !e.result.turnover && e.result.offTeam === session.match.possession && session.match.down === 1 && session.match.phase === 'scrimmage' && !sim.isKick && (e.result.yards || 0) > 0) {
      this.signal(nearest(ball.x, ball.z), 'sig_first', 1.6);
      const cp = sim.players[e.result.carrierId];
      if ((e.result.yards || 0) >= 4 && cp) this.moment = { idx: e.result.carrierId, team: cp.team, style: session.fast || this.rushed(session) ? 'cel_first' : this.celPick([...FIRSTS, 'cel_first'], cp, session), t: 0, dir: session.match.dirOf(e.result.offTeam) };
    }
    // Big defensive plays get a moment too: the sacker and the interceptor celebrate after the whistle.
    if (e.type === 'result' && e.result && !session.fast) {
      const r = e.result, hit = this.hitSim === sim && !r.touchdown && !r.turnover ? this.hitBy : null;
      const [who, list] = r.sack && r.tackler != null ? [r.tackler, SACKS] : r.interception && r.intBy != null && !r.touchdown ? [r.intBy, PICKS] : [hit ?? this.stopper(sim, r), SACKS], sp = sim.players[who];
      if (sp) this.moment = { idx: who, team: sp.team, style: this.celPick(list, sp, session, this.rushed(session) ? 0 : sim.players.filter((q) => q !== sp && q.team === sp.team && Math.hypot(q.x - sp.x, q.z - sp.z) < 12).length), t: 0 };
    }
  }

  /** Hurrying, or under two minutes: nobody takes time to celebrate a first down or gather for a team one. */
  rushed(session) { const m = session.match; return !!session.hurry || (m.clock < 120 && (m.quarter === 2 || m.quarter >= 4)); }

  /** Who made the stop on a run for a loss or a failed fourth down (not on flagged or kicking plays); null otherwise. */
  stopper(sim, r) {
    if (sim.isKick || r.touchdown != null || r.sack || r.interception || r.turnover || (sim.fouls || []).length || r.tackler == null || sim.players[r.tackler]?.team === r.offTeam) return null;
    const lost = sim.offPlay?.type === 'run' && (r.yards ?? 0) <= -2, fourth = sim.down === 4 && sim.firstDownX != null && r.spotX != null && (r.spotX - sim.firstDownX) * sim.dir < 0;
    return lost || fourth ? r.tackler : null;
  }

  /**
   * The measurement's chains for lines.js: { x (line to gain), dir, z (the ball's), k (0 = still coming in, 1 = stretched) } from
   * the camera cut until just before it cuts back; null otherwise.
   */
  measureGear() {
    const ms = this.measure;
    if (!ms || ms.t < M_CUT || ms.t > MEASURE_T - 0.45) return null;
    return { x: ms.x, dir: ms.dir, z: ms.z, k: Math.min(1, (ms.t - M_CUT) / 1.3) };
  }

  /** The measurement camera (renderer.render): { x, z, k, up } while the cut is on, else null. */
  measureView() {
    const ms = this.measure;
    if (!ms || ms.t < M_CUT || ms.t > MEASURE_T - 0.45) return null;
    return { x: ms.x, z: ms.z, up: ms.t - M_CUT > 2.3 ? 1 : 0 }; // the second framing is for the referee's signal
  }

  signal(r, sig, secs, faceAng = null) { if (r) { r.sig = sig; r.sigT = secs; r.animT = 0; r.sigFace = faceAng; } }

  /**
   * Per frame: returns { display, refs } — display[i] overrides sim player i (or null when the sim's own
   * positions should be drawn), refs are the officials.
   */
  frame(session, sim, dt, alpha = 1) {
    const m = session.match;
    if (sim !== this.lastSim) { this.lastSim = sim; this.mode = null; this.penWalk = null; }
    const scrim = m.phase === 'scrimmage' || m.phase === 'try';
    const dir = m.dirOf(m.possession);
    const losX = m.xOf(m.possession, m.yardLine);
    const ballZ = m.phase === 'scrimmage' ? m.ballZ : 0;
    let display = null;
    const st = session.state;

    // ---- players ----
    // Simulation also walks them off a kick and out to punts and field goals; a whistle at the line (timeout, two-minute
    // warning, foul) walks them back from wherever they had got to.
    const huddling = (!sim.isKick || session.settings.style !== 'arcade') && scrim && !session.fast && (st === 'post' || st === 'playcall' || st === 'penalty' || st === 'review') && (sim.state !== 'presnap' || st === 'playcall' && this.lineSim === sim);
    const lining = (!sim.isKick || session.walkKick) && scrim && !session.fast && st === 'presnap' && sim.state === 'presnap' && session.presnapT < session.lineupT && this.spots.size;
    const mode = huddling ? 'huddle' : lining ? 'lineup' : null;
    // A play with no walk to the line (kicks, the first snap after one): the men are simply there, so the camera cuts to them.
    if (sim !== this.seenSim) { if (this.seenState && this.seenState !== 'presnap' && sim.state === 'presnap' && !lining) this.cut = true; this.seenSim = sim; }
    this.seenState = sim.state;
    if (mode !== this.mode) { this.mode = mode; this.modeT = 0; if (mode === 'huddle') { this.startHuddle(sim); this.startInjury(sim, session); } }
    if (mode !== 'huddle') this.inj = null;
    if (mode === 'lineup' || sim.state === 'live') this.water = false;
    if (this.q !== m.quarter) { this.flip = this.q !== undefined; this.q = m.quarter; } // the ends changed: cut to them there
    if (mode === 'lineup') this.flip = false;
    this.modeT += dt;
    if (this.cel && mode === 'huddle') this.cel.t += dt;
    if (this.tdBall) { if (mode === 'huddle') this.stepBall(this.tdBall, dt); else this.tdBall = null; }
    if (this.cel) this.cel.st += dt; // time since the score (the slide's clock, from the whistle)
    // The close-up's clock starts once he is off the turf (it used to open on a man still lying under the tackler).
    const man = this.spot && this.disp?.[this.spot.idx], lying = man && (man.down || man.anim === 'down' || man.anim === 'getup') && this.modeT < 2.5;
    if (this.spot) { if (mode === 'huddle') { if (this.spot.t > 0 || !lying) this.spot.t += dt; } else if (this.spot.t > 0) this.spot = null; }
    if (this.moment && mode !== 'huddle') this.moment = null;
    if (this.cel && (this.cel.t > celEnd(this.cel) || (mode !== 'huddle' && sim.state === 'presnap'))) this.cel = null;
    this.hurry = !!session.hurry || (m.clock < 120 && (m.quarter === 2 || m.quarter >= 4)); // no strolling in a hurry-up
    this.noHuddle = !!session.hurry; // no-huddle / spike: no huddle break to clap, everyone hustles straight to the line
    if (this.tossT !== null && this.tossT !== undefined) display = this.tossScene(sim, this.tossT, dt);
    else if (this.introT !== null && this.introT !== undefined) display = this.runout(sim, this.introT);
    else if (mode === 'huddle') display = this.huddle(sim, m, dir, losX, ballZ, dt);
    else if (mode === 'lineup') display = this.lineup(sim, session.presnapT - (1 - alpha) * STEP, dt, session.lineupT); // between ticks too, or he steps, freezes, double steps
    else if (!mode && sim.state === 'presnap') this.spots.clear();
    else if (!mode && this.cel?.style === 'cel_slide' && sim.state === 'dead') { // UA3: the slide starts at the whistle, before the huddle proxies
      const d = (this._slideD ||= {});
      Object.assign(d, sim.players[this.cel.idx], { anim: 'cel_slide', animT: this.cel.st, slideUp: 0 });
      display = []; display[this.cel.idx] = d;
    }
    if (this.walkT !== null && this.walkT !== undefined) { this.walkT += dt; display = this.tunnelWalk(sim, this.walkT, display); }

    // Kicks have no huddle walk: the men were left where the whistle found them, several inside one another.
    const over = !display && sim.state !== 'presnap' && sim.state !== 'live'; // whistle to huddle (and all of a kick): nobody stands on the pile
    if (over) display = this.unstack(sim);
    else this.off = null;
    if (display) {
      // The push is eased in: taken whole it swung a man side to side frame by frame when he walked through a crowd.
      const pre = display.map((d) => d && [d.x, d.z]), k = 1 - Math.exp(-dt * 6);
      separate(display, this.helpers, this.drawn, over && !sim.isKick);
      display.forEach((d, i) => {
        if (!d) return;
        const o = (this.push ||= [])[i] ||= { x: 0, z: 0, mode };
        if (o.mode !== mode) { o.x = o.z = 0; o.mode = mode; }
        o.x += (d.x - pre[i][0] - o.x) * k; o.z += (d.z - pre[i][1] - o.z) * k;
        d.x = pre[i][0] + o.x; d.z = pre[i][1] + o.z;
      });
    }
    if (this.off) display.forEach((d, i) => { const p = sim.players[i]; this.off[i] = { x: d.x - p.x, z: d.z - p.z }; });
    { // TE7: officials step round players (they never move a player: the official gives way)
      const ps = display || sim.players;
      for (const r of this.refs) for (const q of ps) {
        if (!q) continue;
        const dx = r.x - q.x, dz = r.z - q.z, d = Math.hypot(dx, dz), min = q.down || LYING.has(q.anim) ? 0.45 : 0.55;
        if (d >= min) continue;
        const o = min - d; r.x += (d > 1e-4 ? dx / d : 1) * o; r.z += (d > 1e-4 ? dz / d : 0) * o;
      }
    }
    // Officials walk round a huddle, not through it (stepping off one man only pushed them into the next).
    if (mode === 'huddle' && this.modeT > 2 && !this.cel) this.refs.forEach((r, i) => {
      if (this.spotting?.i === i && this.spotting.phase === 'fetch') return; // he's after the ball, which a man may still hold
      for (const h of this.huddles || []) {
        if (!h) continue;
        const dx = r.x - h.x, dz = r.z - h.z, d = Math.hypot(dx, dz);
        if (d < 2.6) { const o = Math.min(0.12, 2.6 - d); r.x += (d > 1e-4 ? dx / d : 1) * o; r.z += (d > 1e-4 ? dz / d : 0) * o; }
      }
    });
    // ---- a measurement (session 'measure'): runs while the session holds 'post' ----
    const ms = this.measure;
    if (ms) {
      ms.t += dt;
      if (ms.t > MEASURE_T + 0.3 || (st !== 'post' && ms.t > 0.2)) this.measure = null;
      else if (ms.t >= M_CUT && this.spotting && this.spotting.phase !== 'done') {
        // The camera cuts to the spot: the ball is down already (the cut hides the jump).
        for (const r of this.refs) r.refBall = r.bend = false;
        this.spotting.phase = 'done';
      }
    }
    // Keep the players out of the measurement shot: nobody between the camera (the far side) and the stakes, nobody on the spot.
    if (ms && ms.t >= M_CUT && mode === 'huddle' && display) {
      for (const d of display) {
        if (!d) continue;
        // By the time the chains are out everyone is up (the pile's tackle / gang poses draw a man off his spot).
        if (!ms.cleared && (d.down || d.anim === 'down' || d.anim === 'getup')) { d.down = false; d.anim = 'idle'; d.animT = 0; }
        if (Math.abs(d.x - ms.x) >= 3.6 || d.z < ms.z - 2.6 || d.z > ms.z + 6.5) continue;
        const side = Math.sign(d.x - ms.x) || -ms.dir;
        d.x += side * Math.min(8 * dt, 3.6 - Math.abs(d.x - ms.x)); // he steps out of the shot while the camera flies in
      }
      ms.cleared = true;
    }
    // ---- officials, sidelines ----
    this.officials(sim, session, dir, losX, ballZ, dt);
    if (this.scene?.kind) for (const r of this.refs) this.stepAside(r); // nor an official in front of a scene
    if (this.tossT !== null && this.tossT !== undefined) this.tossRef(sim, this.tossT, dt);
    if (!this.bench) this.bench = this.makeBench(session);
    for (const p of this.bench) if (p.star) { // the man who scored last, in his own number
      const q = this.scorer?.team === p.team && session.teams[p.team].roster.find((x) => x.id === this.scorer.rid);
      if (q && p.who !== q) { p.who = q; p.number = q.number; p.skin = q.skin ?? p.skin; p.photo = q.face || null; this.benchRev = (this.benchRev || 0) + 1; }
    }
    for (const p of this.bench) if (p.qbs) { // the starter sits there only while his offense is off the field
      const off = m.possession === p.team; // the man who just gave the ball away (`blame`), else the quarterback
      if (off && this.blame) delete this.blame[p.team];
      const q = (this.blame?.[p.team] && session.teams[p.team].roster.find((x) => x.id === this.blame[p.team])) || p.qbs[off && p.qbs[1] ? 1 : 0];
      if (p.who !== q) { p.who = q; p.number = q.number; p.skin = q.skin ?? p.skin; p.photo = q.face || null; this.benchRev = (this.benchRev || 0) + 1; }
    }
    this.sidelines(sim, dt);
    this.injTick(sim, dt);
    return { display, refs: [...this.refs, ...this.bench], bench: this.bench, ballAt: this.ballShown(mode, losX, ballZ) };
  }

  /** Where the ball is drawn between plays: with the official carrying it ({ ref }), on its new spot, or (null) where the play left it. */
  ballShown(mode, losX, ballZ) {
    if (mode !== 'huddle') return null;
    if (this.measure && this.measure.t >= M_CUT) return { x: this.measure.spot, z: this.measure.z };
    if (this.tdHand?.has) return { ref: this.tdHand.i };
    if (this.tdBall) return { free: this.tdBall };
    const s = this.spotting;
    if (!s) return this.modeT > HUDDLE_DELAY + 0.5 ? { x: losX, z: ballZ } : null;
    if (s.phase === 'carry') return { ref: s.i };
    if (s.phase === 'set' || s.phase === 'done') return { x: losX, z: ballZ };
    return null;
  }

  /** Close-up camera target while a touchdown celebration runs: { x, z, dir } or null. */
  celPick(list, sp, session, mates = 9) {
    const ok = list.filter((k) => !(CLIPS[k]?.big === false && sp?.bulk > 0.6) && (CLIPS[k]?.team?.length || 0) <= mates);
    const st = pickStyle(ok, sp, session, (this.celRecent ||= []));
    this.celRecent.push(st); if (this.celRecent.length > 8) this.celRecent.shift();
    return st;
  }

  /** Teammates close enough to take part in a team celebration. */
  mates(sim, sp) { return sim.players.filter((q) => q !== sp && q.team === sp.team && Math.hypot(q.x - sp.x, q.z - sp.z) < 26).length; }

  pickCelebration(style) {
    const c = this.cel;
    if (!c || c.ball) return false; // the ball's already gone: too late to switch
    const sp = this.lastSim?.players[c.idx], ses = { match: { playLog: { length: this.celRecent?.length ?? 0 } } };
    Object.assign(c, { style: this.celPick(WHEEL[style], sp, ses, this.mates(this.lastSim, sp)), picked: true, act: null, outT: null, roles: null });
    return true;
  }

  /** Player spotlight (the user's gameplay 8 reference): after a big play the camera holds close on the player for a beat. */
  spotlight(idx, secs = 2.6, first = false) { this.spot = { idx, t: 0, dur: secs, first }; }

  /** A close-up is on (main.js keeps the play-call screen away meanwhile). */
  get closeUp() { return !this.cel && !!this.spot && this.spot.t < this.spot.dur && this.mode === 'huddle'; }

  celebration() {
    const sp = this.spot;
    if (this.closeUp && sp.t > 0) {
      const d = this.disp[sp.idx];
      if (d) {
        // From the game camera's side of him (in front of him and toward the viewer), whichever way he's walking.
        // In front of him (the way he's facing / walking), so it's his face and number, not his back.
        sp.camAt ||= { x: d.x, z: d.z, facing: d.facing };
        sp.camAt.x += (d.x - sp.camAt.x) * 0.08; sp.camAt.z += (d.z - sp.camAt.z) * 0.08; // drift with him as he walks
        // One fixed angle: the side with fewer men in the way (a referee and the sacked passer used to stand in the shot).
        const turn = sp.first ? 1.1 : 0.2;
        const inWay = (k) => { const a = sp.camAt.facing + k * turn, ux = Math.cos(a), uz = Math.sin(a);
          return [...this.disp, ...this.refs].filter((o) => { if (!o || o === d) return false; const x = o.x - d.x, z = o.z - d.z, along = x * ux + z * uz; return along > 0.4 && along < 6 && Math.abs(x * uz - z * ux) < 1.2; }).length; };
        const side = (sp.side ||= inWay(1) <= inWay(-1) ? 1 : -1);
        const wide = clipOf(this.moment?.style).team ? 0.4 : 0;
        // The camera pushes in on him while he celebrates (the owner, Dec 26).
        const k = Math.min(1, sp.t / 1.2), close = 0.4 + 0.4 * k * k * (3 - 2 * k) - wide;
        return { x: sp.camAt.x, z: sp.camAt.z, facing: sp.camAt.facing + side * turn, t: sp.t, close };
      }
    }
    const c = this.cel;
    if (!c || c.t > celEnd(c) - 0.3) return null;
    // Until the huddle phase starts (the whistle's wind-down) the display proxies are last play's: use the live player.
    const d = (this.mode === 'huddle' && this.disp[c.idx]) || this.lastSim?.players[c.idx];
    if (!d) return null;
    // One fixed angle on the scorer for the whole celebration (he turns to face the field; the camera doesn't swing).
    c.camAt ||= { x: d.x, z: d.z, facing: c.dir > 0 ? Math.PI : 0 };
    // ...but it stays on him: he's often still running through the end zone when the shot starts.
    const w = clipOf(c.style).wide || 0; // a team celebration: the middle of the group
    c.camAt.x += (d.x + Math.cos(c.face ?? 0) * w - c.camAt.x) * 0.12; c.camAt.z += (d.z + Math.sin(c.face ?? 0) * w - c.camAt.z) * 0.12;
    const k = clipOf(c.style);
    return { x: c.camAt.x, z: c.camAt.z, facing: c.camAt.facing, t: c.t, close: k.team ? (k.far ? 0 : 0.25) : 0.2 };
  }

  /** Touchdown: the scorer celebrates facing the field; teammates run over and celebrate around him. */
  celebrate(sim, i, d, dt) {
    const c = this.cel, p = sim.players[i];
    if (i === c.idx && c.style === 'cel_slide') { // on his back where the slide stopped, the ball up; he sits up and stands at the end
      d.vx = d.vz = 0;
      d.anim = 'cel_slide'; d.animT = c.st; d.slideUp = Math.max(0, Math.min(1, (c.t - (CEL_T - 0.75)) / 0.6));
      c.x = d.x; c.z = d.z;
      return true;
    }
    if (i === c.idx) {
      // The owner (Dec 15): celebrations looked bad, mostly because the scorer stayed buried in the pile and the close-up showed
      // linemen's backs. He first jogs a few yards clear (deeper into the end zone, away from the crowd round him), then celebrates.
      if (!c.out) {
        let n = 0, cz = 0;
        for (const e of this.disp) if (e && e !== d && Math.hypot(e.x - d.x, e.z - d.z) < 3.5) { n++; cz += e.z; }
        const side = n ? Math.sign(d.z - cz / n) || 1 : 0;
        const ex = c.dir > 0 ? 1 : -1;
        c.out = { x: ex * Math.min(57, Math.max(52.5, Math.abs(d.x) + 2.5)), z: Math.max(-23, Math.min(23, d.z + side * 2.2)) };
      }
      const ox = c.out.x - d.x, oz = c.out.z - d.z, od = Math.hypot(ox, oz);
      c.upT ??= c.t; // up off the turf (a goal-line pile keeps him down a beat): the jog clear counts from here
      if (od > 0.35 && c.t - c.upT < (c.upT > 0.5 ? 0.7 : 1.3) && !c.picked) {
        c.v = Math.max(3.5, (c.v ?? Math.hypot(d.vx, d.vz)) - 9 * dt); // slows from his run instead of stopping dead
        const v = Math.min(c.v, od / dt);
        d.vx = (ox / od) * v; d.vz = (oz / od) * v; d.x += d.vx * dt; d.z += d.vz * dt;
        d.facing = turn(d.facing, Math.atan2(oz, ox), dt * 8);
        if (d.anim !== 'run') { d.anim = 'run'; d.animT = 0; }
        d.cycle += dt * (2.2 + v * 1.05);
        c.x = d.x; c.z = d.z;
        return true;
      }
      const clip = clipOf(c.style), field = c.dir > 0 ? Math.PI : 0;
      if (c.outT == null) { // he's clear: the ones who play a part run to their places, then it starts
        c.outT = c.t;
        c.face = clip.side ? (d.z > 0 ? -Math.PI / 2 : Math.PI / 2) : field; // side on to the camera, or toward the field
        c.at = { x: d.x, z: d.z };
        if (clip.team) this.castRoles(sim, c, clip);
      }
      if (c.act == null && (!c.roles || c.t - c.outT > GATHER_T || (c.t - c.outT > 0.3 && [...c.roles.values()].every((r) => r.there)))) c.act = c.t;
      const k = c.act == null ? -1 : c.t - c.act, rel = relOf(c.style);
      d.vx = d.vz = 0;
      if (clip.flick) d.flickT = k;
      if (rel && k >= rel[0] && !c.ball) c.ball = this.tdBall = this.releaseBall(d, rel[1], c);
      if (c.ball) { d.noBall = true; if (c.ball.kind === 'putt' && !c.ball.hit && k >= clip.putt) this.putt(c.ball, d, c); }
      const face = c.face + (k > 0 && clip.turn ? clip.turn(k) : 0);
      d.facing = clip.turn && k > 0.3 ? face : turn(d.facing, face, dt * 7);
      if (k >= 0 && k < clip.dur) this.drift(d, clip, k, dt);
      const a = k < 0 ? 'celebrate' : k > clip.dur && !clip.team ? 'celebrate' : c.style;
      if (d.anim !== a) { d.anim = a; d.animT = 0; }
      if (a === c.style) d.animT = k;
      c.x = d.x; c.z = d.z;
      return true;
    }
    if (p.team !== c.team) {
      // One beaten defender stays in the picture (beside the scorer, a step behind), hands on hips, watching.
      if (c.outT != null) c.beaten ??= this.beaten(sim, c);
      if (i === c.beaten && !d.down) return this.watch(c, d, dt);
      // Defenders near him clear out of the close-up (it looks from the field at him): straight out sideways, a quick jog while
      // close (UB15: walking off upfield at 1.9 yd/s crossed the shot), a walk once 4+ yds off his line.
      if (d.down || c.t > celEnd(c) - 0.4 || Math.hypot(d.x - c.x, d.z - c.z) > 10) return false;
      const lz = Math.sign(d.z - c.z) || (p.id % 2 ? 1 : -1);
      const wx = 0, wz = lz, wl = 1, v = Math.abs(d.z - c.z) < 4 ? 3.4 : 1.9;
      d.vx = (wx / wl) * v; d.vz = (wz / wl) * v; d.x += d.vx * dt; d.z += d.vz * dt;
      d.facing = turn(d.facing, Math.atan2(wz, wx), dt * 5);
      if (d.anim !== 'walk_hips') { d.anim = 'walk_hips'; d.animT = 0; }
      d.cycle += dt * (2.2 + v * 1.05);
      return true;
    }
    if (c.roles?.has(i)) return this.playRole(c, c.roles.get(i), d, dt);
    if (Math.hypot(d.x - c.x, d.z - c.z) > (c.mob?.includes(i) ? 28 : 15)) return false; // far men head for the sideline / huddle
    // The four teammates nearest him mob him (Dec 2026): in tight around his back and sides, jumping, once his own
    // celebration is over; the rest make an arc behind him (toward the end line) so the camera in front sees everyone.
    if (!c.mob) {
      c.mob = sim.players.map((q, k) => ({ k, q, e: this.disp[k] }))
        .filter(({ k, q, e }) => k !== c.idx && q.team === c.team && e)
        .sort((a, b) => Math.hypot(a.e.x - c.x, a.e.z - c.z) - Math.hypot(b.e.x - c.x, b.e.z - c.z)).slice(0, 4).map(({ k }) => k);
    }
    const mi = c.mob.indexOf(i), solo = !clipOf(c.style).team, close = mi >= 0 && solo && (c.style === 'cel_slide' ? c.outT != null && c.t > c.outT + 1 : c.act != null && c.t > c.act + clipOf(c.style).dur - 0.3); // the mob waits for his own moment
    const a = (c.dir > 0 ? 0 : Math.PI) + (mi >= 0 ? (mi / 3 - 0.5) * 2.9 : ((i % 11) / 10 - 0.5) * 2.6);
    const r = close ? (c.style === 'cel_slide' ? 1.15 : 0.95) + (mi % 2) * 0.12 : (solo ? 3.4 : 4.6) + (i % 3) * 0.7; // UA3 (the rest stay back in an arc: he was buried in them, Dec 15): round a man lying down, not on him
    let tx = c.x + Math.cos(a) * r, tz = c.z + Math.sin(a) * r;
    // Coming from the field side he goes round, not through the picture.
    const front = (c.x - d.x) * (c.dir > 0 ? 1 : -1), beside = d.z - c.z;
    if (!close && front > -0.8) { const sd = Math.sign(beside) || 1, wide = Math.abs(beside) > 3.8; tx = wide ? c.x + (c.dir > 0 ? 2 : -2) : d.x; tz = c.z + sd * 5; }
    const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz);
    if (dist > 0.4) {
      const v = Math.min(7, dist * 2.5, dist / dt); // eases in over the last couple of yards
      d.vx = (dx / dist) * v; d.vz = (dz / dist) * v;
      d.x += d.vx * dt; d.z += d.vz * dt;
      d.facing = turn(d.facing, Math.atan2(dz, dx), dt * 9);
      if (d.anim !== 'run') { d.anim = 'run'; d.animT = 0; }
      d.cycle += dt * (2.2 + v * 1.05);
    } else {
      d.vx = d.vz = 0;
      d.facing = turn(d.facing, Math.atan2(c.z - d.z, c.x - d.x), dt * 6);
      const ca = close && mi % 2 === 0 ? 'cel_leap' : 'celebrate';
      if (d.anim !== ca) { d.anim = ca; d.animT = 0; }
    }
    return true;
  }

  /** The defender who stays in the touchdown shot: nearest to his spot, one on that side first (he won't cross the lens). */
  beaten(sim, c) {
    const at = this.beatenSpot(c);
    let best = -1, bd = 25;
    sim.players.forEach((q, k) => {
      const e = this.disp[k];
      if (!e || q.team === c.team || e.down) return;
      const dd = Math.hypot(e.x - at.x, e.z - at.z) + ((e.z - c.z) * (at.z - c.z) < 0 ? 8 : 0);
      if (dd < bd) { bd = dd; best = k; }
    });
    return best;
  }

  /** Beside the scorer, just ahead of his arc of teammates, on the side the lens drifts toward (the other side would hide behind him). */
  beatenSpot(c) { return { x: Math.max(-58.5, Math.min(58.5, c.x + c.dir * 0.8)), z: c.z - c.dir * 2.5 }; }

  /** Out to his side first, then back to the spot; hands on the helmet. */
  watch(c, d, dt) {
    const at = this.beatenSpot(c), tx = Math.abs(d.z - at.z) > 0.8 ? d.x : at.x;
    const dx = tx - d.x, dz = at.z - d.z, dist = Math.hypot(dx, dz), v = dist > 0.25 ? Math.min(5, dist * 3, dist / dt) : 0;
    d.vx = v ? (dx / dist) * v : 0; d.vz = v ? (dz / dist) * v : 0; d.x += d.vx * dt; d.z += d.vz * dt;
    d.facing = turn(d.facing, v ? Math.atan2(dz, dx) : Math.atan2(c.z - d.z, c.x - d.x), dt * 6);
    const a = v ? 'walk_hips' : 'frustrated';
    if (d.anim !== a) { d.anim = a; d.animT = 0; }
    if (v) d.cycle += dt * (2.2 + v * 1.05);
    return true;
  }

  /** Who plays which part: each place goes to the nearest free teammate. */
  castRoles(sim, c, clip) {
    c.roles = new Map();
    for (const [fwd, left, anim, start = 0] of clip.team) {
      let best = -1, bd = 1e9;
      const { x, z } = this.stage(c, fwd, left);
      sim.players.forEach((q, k) => {
        const e = this.disp[k];
        if (k === c.idx || q.team !== c.team || !e || c.roles.has(k)) return;
        const dd = Math.hypot(e.x - x, e.z - z) + (e.down ? 6 : 0);
        if (dd < bd) { bd = dd; best = k; }
      });
      if (best >= 0) c.roles.set(best, { fwd, left, anim, start, go: 0, there: false });
    }
  }

  /** A place in the celebration's own frame (yards ahead of / left of where he stands) on the field. */
  stage(c, fwd, left, o = c.at) { if (clipOf(c.style).side && Math.sign(Math.sin(c.face)) === c.dir * -1) left = -left; const f = Math.cos(c.face), g = Math.sin(c.face); return { x: o.x + f * fwd + g * left, z: o.z + g * fwd - f * left }; }

  /** A clip that travels (its `move`, yd/s forward / left). */
  drift(d, clip, t, dt) {
    if (!clip.move) return;
    const [f, l] = clip.move.map((v) => (typeof v === 'function' ? v(t) : v)), cs = Math.cos(d.facing), sn = Math.sin(d.facing);
    d.vx = cs * f + sn * l; d.vz = sn * f - cs * l; d.x += d.vx * dt; d.z += d.vz * dt;
  }

  /** A teammate with a part: runs to his place, turns, waits for the start and his cue. */
  playRole(c, r, d, dt) {
    const k = c.act == null ? -1 : c.t - c.act - r.start, clip = CLIPS[r.anim];
    const follow = clipOf(c.style).move; // a train follows its engine
    if (r.there && !follow && (k > 0 || clip?.feet === false)) { d.vx = d.vz = 0; if (k > 0 && clip) this.drift(d, clip, k, dt); }
    else {
      const p = this.stage(c, r.fwd, r.left, follow ? c : c.at), dx = p.x - d.x, dz = p.z - d.z, dist = Math.hypot(dx, dz);
      if (dist > (r.there ? 0.02 : 0.3)) {
        const v = Math.min(r.there ? 4 : 7.5, dist * 5 + 0.5, dist / dt);
        d.vx = (dx / dist) * v; d.vz = (dz / dist) * v; d.x += d.vx * dt; d.z += d.vz * dt;
        if (!r.there) {
          d.facing = turn(d.facing, Math.atan2(dz, dx), dt * 9);
          if (d.anim !== 'run') { d.anim = 'run'; d.animT = 0; }
          d.cycle += dt * (2.2 + v * 1.05);
          return true;
        }
      } else { r.there = true; d.vx = d.vz = 0; }
    }
    const at = clip?.face ? this.stage(c, ...clip.face) : c.at;
    d.facing = turn(d.facing, SAME_WAY.test(r.anim) ? c.face : Math.atan2(at.z - d.z, at.x - d.x), dt * 8);
    const a = k < 0 && !(clip?.start && c.act != null) ? 'idle' : r.anim;
    if (d.anim !== a) { d.anim = a; d.animT = 0; }
    if (a !== 'idle' && clip) d.animT = k;
    return true;
  }

  /** The scorer lets go of the ball (render only), from where it was drawn: it flies / bounces on its own (`stepBall`) until an official picks it up. */
  releaseBall(d, kind, c) {
    const f = d.facing, fx = Math.cos(f), fz = Math.sin(f), sd = d.ballArm === -1 ? 1 : -1, lx = -fz * sd, lz = fx * sd; // l = his ball side
    const p = this.ballPos && Math.hypot(this.ballPos.x - d.x, this.ballPos.z - d.z) < 1.5 ? this.ballPos : { x: d.x + fx * 0.4, y: 1, z: d.z + fz * 0.4 };
    const fly = (vf, vy, vl = 0) => ({ x: p.x, y: p.y, z: p.z, vx: fx * vf + lx * vl, vy, vz: fz * vf + lz * vl });
    const b = kind === 'spike' ? fly(2.6, -17, -0.7)
      : kind === 'slam' ? fly(1.5, -18)
      : kind === 'top' ? { ...fly(0, 0), y: 0.2, spinR: 24 }
      : kind === 'set' ? { ...fly(0, 0), y: BALL_R, rest: true }
      : kind === 'bowl' ? { ...fly(7.4, 0), y: Math.min(p.y, 0.3), roll: 0.6 }
      : fly(0.8, 1.6, 2.6); // flicked aside
    if (kind === 'shot') { // into his teammate's hands
      const k = [...(c.roles || [])].find(([, r]) => r.anim === 'cel_hoop')?.[0], to = k != null && this.disp[k] ? this.disp[k] : { x: d.x + fx * 5, z: d.z + fz * 5 }, T = 0.95;
      Object.assign(b, { by: k, T, vx: (to.x - p.x) / T, vz: (to.z - p.z) / T, vy: (1.75 - p.y) / T + BALL_G * T / 2 });
    }
    return { ...b, kind: kind === 'set' ? 'putt' : kind, rot: 0, yaw: f, rest: !!b.rest, gone: false, t: 0 };
  }

  /** Off the "putter": to his other side, slowing down on the grass. */
  putt(b, d, c) {
    const sd = d.ballArm === -1 ? 1 : -1, f = c.face;
    b.hit = true; b.rest = false; b.roll = 1.7; b.vx = Math.sin(f) * sd * 3; b.vz = -Math.cos(f) * sd * 3; b.vy = 0;
  }

  stepBall(b, dt) {
    b.t += dt;
    if (b.gone) return;
    if (b.kind === 'top' && b.spinR > 3) { // spinning on its point, slowing, then it tips over
      b.rot += b.spinR * dt; b.spinR -= 7 * dt; b.y = 0.19;
      return;
    }
    if (b.kind === 'top' && !b.fell) { b.fell = true; b.tipT = b.t; b.kind = 'down'; b.vx = Math.cos(b.yaw) * 0.6; b.vz = Math.sin(b.yaw) * 0.6; b.y = 0.19; }
    if (b.by != null && b.t >= b.T) { const hs = this.hands?.[b.by]; if (hs) { b.x = (hs[0].x + hs[1].x) / 2; b.y = (hs[0].y + hs[1].y) / 2; b.z = (hs[0].z + hs[1].z) / 2; b.vx = b.vy = b.vz = 0; if (!this.cel) b.by = null; } return; } // caught
    if (b.rest) return;
    if (b.roll && b.y <= BALL_R) { // rolling: slows by `roll` yd/s each second
      const v = Math.hypot(b.vx, b.vz), n = Math.max(0, v - b.roll * dt);
      if (n < 0.05) b.rest = true;
      b.vx *= n / (v || 1); b.vz *= n / (v || 1); b.x += b.vx * dt; b.z += b.vz * dt; b.rot += v * 5 * dt;
      if (Math.abs(b.x) > 61.5) b.gone = true;
      return;
    }
    b.vy -= BALL_G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.rot += Math.hypot(b.vx, b.vy, b.vz) * 2.2 * dt;
    if (Math.abs(b.x) > 61.5) { b.gone = true; return; } // into the stands
    if (b.y < BALL_R) {
      b.y = BALL_R; if (b.roll) return; b.vy = -b.vy * 0.48; b.vx *= 0.6; b.vz *= 0.6;
      if (b.vy < 0.9) { b.vy = 0; if (Math.hypot(b.vx, b.vz) < 0.25) b.rest = true; else { b.vx *= 0.9; b.vz *= 0.9; } }
    }
  }

  /** The ball carrier, up again, waits for the official coming for the ball (a couple of seconds at most), facing him. */
  handing(sim, i, d, dt) {
    const s = this.spotting;
    if (!s || s.phase !== 'fetch' || s.from !== i || d.down || this.modeT > Math.max(3.2, this.carrierUp + 1.2)) return false;
    const r = this.refs[s.i];
    d.vx = d.vz = 0;
    d.facing = turn(d.facing, Math.atan2(r.z - d.z, r.x - d.x), dt * 6);
    if (d.anim !== 'idle') { d.anim = 'idle'; d.animT = 0; }
    return true;
  }

  /** After-play reactions (startHuddle): true while player i is busy with one. */
  react(i, d, dt) {
    const r = this.reacts?.get(i);
    if (!r || d.down) return false;
    r.t += dt;
    if (r.kind === 'frustrated' || r.kind === 'slap') {
      if (r.t > r.dur) return false;
      d.vx = d.vz = 0;
      if (d.anim !== r.kind) { d.anim = r.kind; d.animT = 0; }
      return true;
    }
    // High five: walk to just short of the meeting point (each from his side), turn to his mate, slap.
    if (r.done || r.t > 2.2) return false;
    const o = this.disp[r.other];
    const ang = Math.atan2(o.z - d.z, o.x - d.x);
    const tx = r.meet.x - Math.cos(ang) * 0.42, tz = r.meet.z - Math.sin(ang) * 0.42;
    const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz);
    if (!r.slap && dist > 0.1) {
      const sp = Math.min(3, dist / dt);
      d.vx = (dx / dist) * sp; d.vz = (dz / dist) * sp; d.x += d.vx * dt; d.z += d.vz * dt;
      d.facing = turn(d.facing, Math.atan2(dz, dx), dt * 8);
      if (d.anim !== 'run') { d.anim = 'run'; d.animT = 0; }
      d.cycle += dt * (2.2 + sp * 1.05);
      return true;
    }
    if (!r.slap) { r.slap = 0; d.anim = r.an || 'hi5'; d.animT = 0; }
    d.vx = d.vz = 0;
    d.facing = turn(d.facing, ang, dt * 10);
    r.slap += dt;
    if (r.slap > 0.85) r.done = true;
    return true;
  }

  /** The helper's part of a help-up: walk to the downed teammate, reach down, pull, then go on (true while busy). */
  helpUp(sim, i, d, dt) {
    if (this.modeT < HUDDLE_DELAY * 0.5 || !this.helpers?.size) return false;
    for (const [di, h] of this.helpers) {
      if (h.by !== i) continue;
      const v = this.disp[di];
      if (!v || h.t > 1.1) return false;
      const ang = Math.atan2(d.z - v.z, d.x - v.x), tx = v.x + Math.cos(ang) * 0.85, tz = v.z + Math.sin(ang) * 0.85;
      const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz);
      if (!h.arrived && dist > 0.12) {
        const sp = Math.min(2.2, dist / dt);
        d.vx = (dx / dist) * sp; d.vz = (dz / dist) * sp; d.x += d.vx * dt; d.z += d.vz * dt;
        d.facing = turn(d.facing, Math.atan2(dz, dx), dt * 8);
        if (d.anim !== 'run') { d.anim = 'run'; d.animT = 0; }
        d.cycle += dt * (2.2 + sp * 1.05);
        if (this.modeT > HUDDLE_DELAY + 2) h.t = 9; // couldn't get there: give up
        return true;
      }
      h.arrived = true; h.t += dt;
      d.vx = d.vz = 0;
      d.facing = turn(d.facing, Math.atan2(v.z - d.z, v.x - d.x), dt * 10);
      if (d.anim !== 'helpup') { d.anim = 'helpup'; d.animT = 0; }
      // The downed player takes the hand: he starts getting up as the pull begins.
      if (h.t > 0.3 && v.anim === 'down') { v.anim = 'getup'; v.animT = 0; v.upT = 0.8; v.facing = turn(v.facing, Math.atan2(d.z - v.z, d.x - v.x), 1); }
      return true;
    }
    return false;
  }

  startHuddle(sim) {
    sim.players.forEach((p, i) => {
      const was = sim.state === 'presnap' && this.disp[i]; // called off at the line: from where he had got to
      const d = (this.disp[i] = proxyOf(p));
      if (was) Object.assign(d, { x: was.x, z: was.z, px: was.x, pz: was.z, facing: was.facing, pfacing: was.facing });
      else if (this.off?.[i]) { d.x = d.px = p.x + this.off[i].x; d.z = d.pz = p.z + this.off[i].z; } // from where he was pushed to off the pile, no pop back
      if (p.kneeling) { d.anim = 'kneel'; d.down = false; } // victory formation: he just stands back up
      else if (p.state === 'down' || p.state === 'tackled' || this.gang?.[i]?.on) { // `gang`: drawn joining the pile (players.js), so he gets up out of it like the rest
        d.anim = 'down'; d.down = true;
        // Everyone gets up in his own time (Dec 2026, the user's cut-scene list): the ball carrier first (he hands the ball
        // to the official), the rest anywhere from right away to ~2.5 s, a few linemen at the bottom of the pile last.
        const h = ((p.id * 37 + p.number * 11 + Math.round(sim.ball.x * 7)) % 23) / 22;
        d.upAt = sim.ball.carrier === i ? HUDDLE_DELAY : HUDDLE_DELAY + h * h * 0.8;
        // EB10: a fresh man who made the tackle alone pops straight up half the time.
        if (p.id === sim.stats?.tackler && sim.stats.assist == null && (p.energy ?? 1) > 0.6 && h > 0.5) d.upAt = HUDDLE_DELAY * 0.4;
        // HG5: the man who took a big hit stays down a beat longer (he hands the ball over late).
        if (this.hitSim === sim && p.id === this.hitId) d.upAt = HUDDLE_DELAY + 0.8;
        if (sim.result?.sack && p.slot === 'QB' && p.team === sim.offIdx) d.upAt = Math.max(d.upAt, HUDDLE_DELAY + 0.8); // JF6: a sacked QB takes his time
      }
    });
    // UA1: a pile on a downed ball carrier untangles top-down: the men lying on him get up one by one (the higher draw index is
    // the higher in the pile, players.js stackLift), the carrier at the bottom last, ~1.5-2.5 s after the whistle; nobody pops up.
    this.pile = null; this.carrierUp = 0;
    const ci = sim.ball.carrier, cd = ci != null && ci >= 0 ? this.disp[ci] : null;
    if (cd?.down && !sim.result?.sack) {
      const pile = [];
      sim.players.forEach((p, i) => { const d = this.disp[i]; if (i !== ci && d?.down && Math.hypot(d.x - cd.x, d.z - cd.z) < 2.2) pile.push(i); });
      if (pile.length) {
        pile.sort((a, b) => b - a);
        const td = this.cel?.idx === ci, step = (td ? 0.4 : this.hurry ? 0.4 : 0.6) / pile.length; // a scorer's pile comes off fast (Dec 15)
        pile.forEach((i, k) => { this.disp[i].upAt = HUDDLE_DELAY + k * step; });
        cd.upAt = HUDDLE_DELAY + 0.15 + (td ? 0.4 : this.hurry ? 0.4 : 0.6);
        this.pile = new Set([ci, ...pile]); this.carrierUp = cd.upAt;
      }
    }
    // A teammate helps a downed player up (about half the time, only someone standing within 4 yds, one helper each).
    this.helpers = new Map(); // down player index -> { by, t, arrived }
    const used = new Set();
    sim.players.forEach((p, i) => {
      const d = this.disp[i];
      // AE7: a downed lineman always gets a hand (the big men look after each other), the rest about half the time.
      if (!d?.down || (!BIG.has(p.slot) && (p.id * 7 + p.number) % 2) || this.moment?.idx === i || this.pile?.has(i)) return;
      let best = -1, bd = 4;
      sim.players.forEach((q, k) => {
        const e = this.disp[k];
        if (k === i || q.team !== p.team || e?.down || used.has(k) || this.helpers.has(k)) return;
        const dd = Math.hypot(e.x - d.x, e.z - d.z);
        if (dd < bd) { bd = dd; best = k; }
      });
      if (best >= 0) { used.add(best); this.helpers.set(i, { by: best, t: 0, arrived: false }); }
    });
    // Reactions: the target of an incompletion grabs his helmet; on a stop (a tackle for a yard or less) the tackler and the
    // nearest standing teammate meet for a high five.
    this.reacts = new Map(); // player index -> { kind, dur?, meet?, t }
    const res = sim.result, st = sim.stats || {};
    if (res?.incomplete && st.target !== null && st.target !== undefined && this.disp[st.target] && !this.disp[st.target].down) this.reacts.set(st.target, { kind: 'frustrated', t: 0, dur: 1.3 });
    // B11: a pick: the quarterback stands with his hands on his helmet.
    if (res?.interception && st.passer !== null && st.passer !== undefined && this.disp[st.passer] && !this.disp[st.passer].down) this.reacts.set(st.passer, { kind: 'frustrated', t: 0, dur: 1.8 });
    // A stop (a tackle for a yard or less): the two defenders standing nearest the tackle meet for a high five (the tackler
    // himself is usually on the ground; the sacker has his own celebration).
    const tk = st.tackler;
    if (res && !res.incomplete && !res.touchdown && !res.turnover && (res.yards ?? 9) <= 1 && tk !== null && tk !== undefined && sim.players[tk]) {
      const dteam = sim.players[tk].team, bx = sim.ball.x, bz = sim.ball.z;
      const near = sim.players.map((q, k) => ({ k, e: this.disp[k], q }))
        .filter(({ k, e, q }) => q.team === dteam && e && !e.down && !used.has(k) && this.moment?.idx !== k && Math.hypot(e.x - bx, e.z - bz) < 7)
        .sort((a, b) => Math.hypot(a.e.x - bx, a.e.z - bz) - Math.hypot(b.e.x - bx, b.e.z - bz));
      if (near.length >= 2) {
        const [{ k: k1, e: a }, { k: k2, e: b }] = near;
        const meet = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        const an = (k1 + k2) % 3 === 0 ? 'chestbump' : 'hi5'; // CI5: now and then a chest bump instead
        this.reacts.set(k1, { kind: 'hi5', an, t: 0, meet, other: k2 }); this.reacts.set(k2, { kind: 'hi5', an, t: 0, meet, other: k1 });
      }
      // CI3: the tackler himself (once he is up) slaps the turf after a stop for no gain or a loss
      if (!this.reacts.has(tk) && (res.yards ?? 9) <= 0) this.reacts.set(tk, { kind: 'slap', t: 0, dur: 1.2 });
    }
  }

  /**
   * Pregame run-out (intro.js): each team comes out of the tunnel at its end line — home at -x, away at +x — in a
   * stream, and jogs to its kickoff spot. t = intro time; before 3 s they wait in the tunnel (off the field).
   */
  runout(sim, t) {
    this.disp ||= sim.players.map((p) => ({ ...p }));
    const out = [];
    sim.players.forEach((p, i) => {
      const d = (this.disp[i] ||= { ...p });
      d.px = d.x; d.pz = d.z; d.pfacing = d.facing;
      const end = p.team === 0 ? -1 : 1;
      const k = sim.players.filter((q, j) => q.team === p.team && j < i).length;
      const start = 3.0 + (p.team === 0 ? 0 : 0.6) + k * 0.16;
      const run = Math.max(0, Math.min(1, (t - start) / 4.2));
      const sx = end * 69.5, sz = (k % 3 - 1) * 1.2; // out of the tunnel in the end wall (stadium.js AG1)
      const tx = p.x, tz = p.z;
      const x = sx + (tx - sx) * run, z = sz + (tz - sz) * run;
      d.vx = (x - d.x) * 60; d.vz = (z - d.z) * 60;
      const moving = run > 0 && run < 1;
      d.x = x; d.z = z;
      d.facing = moving ? Math.atan2(tz - sz, tx - sx) : p.facing;
      d.anim = moving ? 'run' : t > start ? 'idle' : 'idle';
      d.cycle = (d.cycle || 0) + (moving ? 0.25 : 0);
      d.animT = (d.animT || 0) + 1 / 60;
      d.state = 'active';
      out.push(d);
    });
    return out;
  }


  /** AF10: end of the half, both teams jog to their own tunnel (home -x, away +x); `base` = what was drawn, the start spots. */
  tunnelWalk(sim, t, base) {
    this.disp ||= sim.players.map((p) => ({ ...p }));
    if (!this.walkFrom) this.walkFrom = sim.players.map((p, i) => { const d = base?.[i] || this.disp[i] || p; return [d.x, d.z]; });
    const out = [], run = Math.min(1, t / 3.4);
    sim.players.forEach((p, i) => {
      const d = (this.disp[i] ||= { ...p }), [fx, fz] = this.walkFrom[i];
      const tx = (p.team === 0 ? -1 : 1) * 69.5, e = Math.min(1, Math.max(0, run - (i % 11) * 0.02));
      const x = fx + (tx - fx) * e, z = fz * (1 - e);
      d.px = d.x; d.pz = d.z; d.pfacing = d.facing;
      d.vx = (x - d.x) * 60; d.vz = (z - d.z) * 60;
      d.x = x; d.z = z; d.facing = Math.atan2(-fz, tx - fx); // toward the tunnel
      d.anim = e > 0 && e < 1 ? 'run' : 'idle'; d.cycle = (d.cycle || 0) + (d.anim === 'run' ? 0.2 : 0);
      d.animT = (d.animT || 0) + 1 / 60; d.state = 'active'; d.down = false;
      out.push(d);
    });
    return out;
  }

  // ---- E10: an injury between plays ----
  /**
   * An injury on the play that just ended (sim.injuries, filled at the tackle; never in fast games): the hurt player stays on the
   * turf, two trainers of his team jog out from their sideline, kneel beside him, and then help him walk to his own sideline with
   * an arm over each one's shoulders. Render only: the session already decided everything about the injury.
   */
  startInjury(sim, session) {
    this.inj = null;
    const hurt = sim.injuries?.[sim.injuries.length - 1];
    if (!hurt || !session || session.fast || session.practice || !this.bench) return;
    const i = sim.players.findIndex((q) => q.id === hurt.id);
    const d = this.disp[i];
    const tr = this.bench.filter((b) => b.trainer && b.team === hurt.team);
    if (i < 0 || !d || tr.length < 2) return;
    this.helpers?.delete(i);
    if (this.reacts) this.reacts.delete(i);
    d.down = true; d.anim = 'down'; d.animT = 0; d.vx = d.vz = 0;
    // The sideline of his own team (home team 0 on the -z side, as the benches are drawn).
    // Real trainers cross the field to him; here they come from the sideline nearest him (the scene has ~6 s) and help
    // him off that way.
    const side = Math.sign(d.z) || (hurt.team === 0 ? -1 : 1);
    tr.forEach((p, k) => { p.x = p.px = d.x + (k ? 2.5 : -2.5); p.z = p.pz = side * (HALF_WIDTH + 2.5); });
    this.inj = { i, team: hurt.team, side, tr, t: 0, phase: 'run', pt: 0, wx: 0, wz: 0 };
    this.spotlight(i, 5.5); // the camera stays on him while the trainers come out (the huddle shot used to hide it)
  }

  /** A trainer when nobody is hurt: stands a few yards off the ball's x along his sideline, back to his place after a scene. */
  trainerStep(p, dt, ball) {
    const s = this.inj;
    if (s && s.tr.includes(p) && s.phase !== 'back') return; // on duty: injTick moves him
    const hc = this.water && this.huddles?.[p.team];
    p.live = !!hc; // drawn every frame while he is out there
    if (hc) { // a break: he runs the bottles out to his team's huddle
      const side = Math.sign(p.hz), tx = hc.x + (p.tk < -5 ? -3 : 3), tz = hc.z - side * 1.6; // in front, where the shot sees him
      if (!p.out) { p.out = true; p.x = p.px = tx; p.z = p.pz = tz + side * 7; } // the camera is on the coach: he starts part of the way
      if (this.stepTo(p, tx, tz, 4.5, dt, 'run', Math.atan2(hc.z - tz, hc.x - tx)) && p.anim !== 'sc_give') { p.anim = 'sc_give'; p.animT = 0; }
      return;
    }
    p.out = false;
    const tx = Math.max(-22, Math.min(22, ball.x * 0.75)) + p.tk, tz = p.hz;
    const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz);
    if (dist > 0.35) {
      const v = Math.min(dist > 4 ? 6 : 1.8, dist / dt);
      p.vx = (dx / dist) * v; p.vz = (dz / dist) * v; p.x += p.vx * dt; p.z += p.vz * dt;
      p.facing = turn(p.facing, Math.atan2(dz, dx), dt * 7);
      p.cycle += dt * (2.2 + v * 1.05);
      const a = v > 3 ? 'run' : 'walk_hips';
      if (p.anim !== a) { p.anim = a; p.animT = 0; }
    } else {
      p.vx = p.vz = 0;
      p.facing = turn(p.facing, -Math.sign(p.z || 1) * Math.PI / 2, dt * 4);
      if (p.anim !== 'idle') { p.anim = 'idle'; p.animT = 0; }
    }
  }

  /** Walk entity e toward (tx, tz) at speed v facing along its path (or at `face`); true when it has arrived. */
  stepTo(e, tx, tz, v, dt, anim, face = null) {
    const dx = tx - e.x, dz = tz - e.z, dist = Math.hypot(dx, dz);
    if (dist < 0.12) { e.vx = e.vz = 0; return true; }
    const sp = Math.min(v, dist / dt);
    e.vx = (dx / dist) * sp; e.vz = (dz / dist) * sp; e.x += e.vx * dt; e.z += e.vz * dt;
    e.facing = turn(e.facing, face ?? Math.atan2(dz, dx), dt * 8);
    e.cycle = (e.cycle || 0) + dt * (2.2 + sp * 1.05);
    if (e.anim !== anim) { e.anim = anim; e.animT = 0; }
    return false;
  }

  injTick(sim, dt) {
    const s = this.inj;
    if (!s) return;
    const d = this.disp[s.i];
    if (!d) { this.inj = null; return; }
    s.t += dt;
    const [a, b] = s.tr;
    const spots = [{ x: d.x - 0.9, z: d.z }, { x: d.x + 0.9, z: d.z }];
    const face = (e, to) => turn(e.facing, Math.atan2(to.z - e.z, to.x - e.x), 1);
    if (s.phase === 'run') {
      // Sprint out (after a beat), the one nearer first; kneel when both are there.
      let there = 0;
      s.tr.forEach((p, k) => {
        p.pfacing = p.facing; p.px = p.x; p.pz = p.z; // (sidelines() already stored these; harmless)
        if (s.t < 0.35 + k * 0.15) return;
        if (this.stepTo(p, spots[k].x, spots[k].z, 9.5, dt, 'run', null)) { there++; p.facing = face(p, d); }
      });
      if (there === 2) { s.phase = 'tend'; s.pt = 0; for (const p of s.tr) { p.anim = 'tend'; p.animT = 0; p.vx = p.vz = 0; } }
    } else if (s.phase === 'tend') {
      s.pt += dt;
      s.tr.forEach((p, k) => { p.x = spots[k].x; p.z = spots[k].z; p.facing = face(p, d); p.vx = p.vz = 0; });
      if (s.pt > 1.2) {
        s.phase = 'lift'; s.pt = 0;
        d.anim = 'getup'; d.animT = 0; d.upT = 0.8; d.down = false;
        s.tr.forEach((p, k) => { p.anim = 'helpup'; p.animT = 0; p.facing = face(p, d); });
      }
    } else if (s.phase === 'lift') {
      s.pt += dt;
      s.tr.forEach((p, k) => { p.x = d.x + (k ? 0.8 : -0.8) * 1; p.z = d.z; p.facing = face(p, d); p.vx = p.vz = 0; });
      if (s.pt > 0.8) { s.phase = 'walk'; s.pt = 0; s.wx = d.x; s.wz = d.z; }
    } else if (s.phase === 'walk') {
      // Arm over each trainer's shoulders, walking to the sideline in front of his bench.
      const tx = Math.max(-18, Math.min(18, d.x)), tz = s.side * (HALF_WIDTH + 1.6);
      const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz) || 1, ux = dx / dist, uz = dz / dist;
      const arrived = this.stepTo(d, tx, tz, 3.1, dt, 'hobble');
      d.down = false;
      const ang = Math.atan2(uz, ux);
      s.tr.forEach((p, k) => {
        const sg = k ? 1 : -1;
        p.x = d.x - uz * 0.66 * sg * -1; p.z = d.z + ux * 0.66 * sg * -1;
        p.vx = d.vx; p.vz = d.vz; p.facing = ang; p.cycle = d.cycle + (k ? 0.25 : 0);
        p.assistSide = sg;
        if (p.anim !== 'assist') { p.anim = 'assist'; p.animT = 0; }
      });
      if (arrived) { s.phase = 'arrived'; s.pt = 0; }
    } else if (s.phase === 'arrived') {
      s.pt += dt;
      d.vx = d.vz = 0; d.anim = 'idle';
      s.tr.forEach((p) => { p.vx = p.vz = 0; p.anim = 'idle'; });
      if (s.pt > 0.8) s.phase = 'back'; // the trainers walk back to their places; he stays on the sideline
    }
  }

  // ---- E9: the coin toss ----
  /** Where each man stands for the toss: a captain per team meets the referee at midfield, the rest wait along their own sideline. */
  tossCaptains(sim) {
    return [0, 1].map((t) => {
      const mine = sim.players.map((q, i) => ({ q, i })).filter(({ q }) => q.team === t);
      return (mine.find(({ q }) => q.captain && q.pos === 'QB') || mine.find(({ q }) => q.captain) || mine.find(({ q }) => q.pos === 'QB') || mine[0]).i;
    });
  }

  tossScene(sim, t, dt) {
    this.disp ||= sim.players.map((p) => ({ ...p }));
    const caps = (this._tossCaps ||= this.tossCaptains(sim));
    const out = [];
    const marks = [{ x: -1.95, z: 0.55 }, { x: 1.95, z: 0.55 }];
    sim.players.forEach((p, i) => {
      const d = (this.disp[i] ||= { ...p });
      d.px = d.x; d.pz = d.z; d.pfacing = d.facing; d.state = 'active'; d.down = false;
      const side = p.team === 0 ? -1 : 1;
      const k = sim.players.filter((q, j) => q.team === p.team && j < i).length;
      const ci = caps.indexOf(i);
      if (this._tossInit !== sim) { d.x = d.px = (k - 5) * 1.5; d.z = d.pz = side * (HALF_WIDTH + 1.15); d.facing = -side * Math.PI / 2; d.animT = k * 0.3; }
      if (ci >= 0) {
        // captain: jogs from his sideline to his mark by ~1.1 s, then stands facing the referee
        const m = marks[ci], sx = ci === 0 ? -6 : 6, sz = side * (HALF_WIDTH + 1.15), run = Math.max(0, Math.min(1, (t - 0.1) / 1.0));
        const e = run * run * (3 - 2 * run);
        const x = sx + (m.x - sx) * e, z = sz + (m.z - sz) * e;
        d.vx = (x - d.x) * 60; d.vz = (z - d.z) * 60;
        const moving = run > 0 && run < 1;
        d.x = x; d.z = z;
        d.facing = turn(d.facing, moving ? Math.atan2(m.z - sz, m.x - sx) : Math.atan2(0.05 - m.z, -m.x * 0.15), moving ? 1 : dt * 6);
        d.anim = moving ? 'run' : 'idle'; d.cycle = (d.cycle || 0) + (moving ? dt * 12 : 0);
      } else { d.vx = d.vz = 0; d.anim = 'idle'; }
      d.animT = (d.animT || 0) + dt;
      out.push(d);
    });
    this._tossInit = sim;
    return out;
  }

  /** The referee at the toss: waits at midfield facing the camera, holds the coin out, flips it at TOSS_FLIP. */
  tossRef(sim, t, dt) {
    const r = this.refs[0];
    r.px = r.x = 0; r.pz = r.z = 0; r.pfacing = r.facing = -Math.PI / 2 + 0.25; r.vx = r.vz = 0; r.sigT = 0;
    const a = t >= TOSS_FLIP ? 'coinflip' : t > 0.9 ? 'coinwait' : 'idle';
    if (a !== r.anim) { r.anim = a; r.animT = 0; }
    // the other six stand along the far sideline, out of the shot
    this.refs.forEach((q, k) => {
      if (k === 0) return;
      q.x = q.px = (k - 3.5) * 9; q.z = q.pz = HALF_WIDTH + 1.4; q.pfacing = q.facing = -Math.PI / 2; q.vx = q.vz = 0; q.sigT = 0;
      if (q.anim !== 'idle') { q.anim = 'idle'; q.animT = 0; }
    });
  }

  /** Where player k of a team stands in its huddle (a ring facing the middle). */
  /**
   * Where player k of a side stands in the huddle (Dec 3, a TV huddle instead of a ring): the caller (offense: the QB; defense:
   * the middle linebacker) out front facing his teammates, the rest in two curved rows facing him, the front row bent over
   * (hands on knees), the back row standing. role: 'call' | 'front' | 'back'; (lx, lz) = whom he faces.
   */
  huddleSpot(off, k, dir, losX, ballZ, caller = -1, n = 11) {
    const cx = losX - dir * (off ? 8 : -7), cz = ballZ;
    const toward = off ? dir : -dir; // the caller stands on the line-of-scrimmage side of the huddle (back to the line)
    const callX = cx + toward * 1.25, callZ = cz;
    if (k === caller) return { x: callX, z: callZ, cx, cz, lx: cx - toward * 2, lz: cz, role: 'call' };
    const j = caller >= 0 && k > caller ? k - 1 : k, m = n - (caller >= 0 ? 1 : 0);
    const front = j < Math.ceil(m / 2), row = front ? j : j - Math.ceil(m / 2), rowN = front ? Math.ceil(m / 2) : m - Math.ceil(m / 2);
    const r = front ? 1.25 : 2.05, span = front ? 1.25 : 1.15;
    const a = (rowN > 1 ? row / (rowN - 1) - 0.5 : 0) * span * 2; // spread across the arc
    // the arc is centred on the caller, opening toward him
    const x = callX - toward * Math.cos(a) * r - toward * 0.25, z = callZ + Math.sin(a) * r * 1.15;
    return { x, z, cx, cz, lx: callX, lz: callZ, role: front ? 'front' : 'back' };
  }

  /** A team still on its way into the huddle: the play-call screen waits for it (the owner, Dec 24: huddle, then the screen, then the clap). */
  gathering(team) {
    return this.mode === 'huddle' && !this.noHuddle && this.modeT < HUDDLE_WAIT && !!this.out?.[team];
  }

  /** Someone is still on his way into a huddle and there is time to wait for him: main.js holds the next snap. */
  forming(session) {
    return this.mode === 'huddle' && !this.hurry && !this.noHuddle && !((session.tempoTarget ?? 40) < 20) /* null < 20 is true: a person's offense never waited */ && this.modeT < HUDDLE_FORM && !!(this.out?.[0] || this.out?.[1]);
  }

  huddle(sim, m, dir, losX, ballZ, dt) {
    const count = [0, 0]; this.out = [0, 0];
    // who calls each side's huddle: the QB, the middle linebacker (else any backer / safety)
    const callers = [0, 1].map((t) => {
      const mine = sim.players.filter((q) => q.team === t);
      const pick = t === m.possession ? mine.findIndex((q) => q.pos === 'QB')
        : [mine.findIndex((q) => q.pos === 'MLB'), mine.findIndex((q) => q.pos === 'OLB'), mine.findIndex((q) => q.pos === 'SS')].find((x) => x >= 0);
      return pick ?? -1;
    });
    sim.players.forEach((p, i) => {
      const d = this.disp[i];
      d.px = d.x; d.pz = d.z; d.pfacing = d.facing;
      const k = count[p.team]++;
      const off = p.team === m.possession;
      const s = this.huddleSpot(off, k, dir, losX, ballZ, callers[p.team], sim.players.filter((q) => q.team === p.team).length);
      d.animT += dt;
      (this.huddles ||= [])[p.team] = { x: s.cx, z: s.cz };
      if (this.flip) { d.x = d.px = s.x; d.z = d.pz = s.z; d.down = false; d.anim = 'idle'; this.cut = true; }
      if (this.water && this.modeT > 2 && k % 3 === 1 && Math.hypot(s.x - d.x, s.z - d.z) <= 0.25) { // having a drink
        d.vx = d.vz = 0; d.down = false;
        d.facing = turn(d.facing, Math.atan2(s.lz - d.z, s.lx - d.x), dt * 6);
        if (d.anim !== 'drink' || d.animT > 2.8) { d.anim = 'drink'; d.animT = 0; }
      } else if (this.inj && this.inj.i === i) {
        // the hurt player: on the turf, then walked off by the trainers (injTick moves him)
      } else if (this.cel && d.anim !== 'down' && !(d.anim === 'getup' && d.animT < (d.upT || 0.6)) && this.celebrate(sim, i, d, dt)) {
        // celebrating
      } else if (this.moment?.idx === i && this.moment.style === 'cel_first' && (this.modeT < HUDDLE_DELAY + 0.9 || this.spot?.idx === i && this.spot.t < this.spot.dur) && !(d.down && d.anim === 'down' && this.modeT < 0.5)) {
        // The runner points the first down.
        d.vx = d.vz = 0; d.down = false;
        d.facing = turn(d.facing, this.moment.dir > 0 ? 0 : Math.PI, dt * 6);
        if (d.anim !== 'cel_first') { d.anim = 'cel_first'; d.animT = 0; }
      } else if (this.moment?.idx === i && this.moment.style !== 'cel_first' && !momentOver(this.moment)) {
        // A sack, a pick, a big hit: he gets up first, then he has the field to himself.
        const mo = this.moment;
        d.vx = d.vz = 0;
        if (d.anim === 'down') { if (this.modeT > 0.25) { d.anim = 'getup'; d.animT = 0; d.upT = 0.8; } }
        else if (d.anim !== 'getup' || d.animT >= d.upT) {
          const clip = CLIPS[mo.style];
          d.down = false; mo.t += dt;
          if (mo.dir) d.facing = turn(d.facing, mo.dir > 0 ? 0 : Math.PI, dt * 6);
          if (clip.team && !mo.roles) { mo.at = { x: d.x, z: d.z }; mo.face = d.facing; this.castRoles(sim, mo, clip); }
          if (mo.act == null && (!mo.roles || mo.t > 1.3 || [...mo.roles.values()].every((r) => r.there))) mo.act = mo.t; // (his teammates are in their places)
          const a = mo.act == null ? 'celebrate' : mo.style;
          if (d.anim !== a) { d.anim = a; d.animT = 0; }
          if (mo.act != null) { d.animT = mo.t - mo.act; this.drift(d, clip, d.animT, dt); }
        }
      } else if (this.moment?.roles?.has(i) && !momentOver(this.moment) && !d.down && d.anim !== 'down' && d.anim !== 'getup') {
        this.playRole(this.moment, this.moment.roles.get(i), d, dt);
      } else if (this.react(i, d, dt)) {
        // an after-play reaction (helmet grab, high five)
      } else if (this.helpUp(sim, i, d, dt)) {
        // walking over to / pulling up a teammate who went down
      } else if (d.down && d.anim === 'down' && this.helpers.has(i) && this.modeT < HUDDLE_DELAY + 2.2) {
        // stays down until the teammate coming to help him has his hand out
      } else if (d.down && d.anim === 'down' && this.modeT < (d.upAt ?? HUDDLE_DELAY)) {
        // still down: each man gets up in his own time
      } else if (this.handing(sim, i, d, dt)) {
        // the ball carrier waits for the official and hands him the ball
      } else if (this.modeT < (d.down ? HUDDLE_DELAY : 0.15 + (p.id % 5) * 0.12) || (!d.down && (p.energy ?? 1) < 0.66 && this.modeT < HUDDLE_DELAY + 1.1)) {
        // A beat after the whistle: whoever is down stays down for a moment, the rest stand; a gassed player
        // bends over with his hands on his knees before he jogs back.
        if (!d.down) { const a = (p.energy ?? 1) < 0.66 ? 'tired' : 'idle'; if (d.anim !== a) { d.anim = a; d.animT = 0; } d.vx = d.vz = 0; }
      } else if (d.down && d.anim === 'down') { d.anim = 'getup'; d.animT = 0; d.upT = this.hurry ? 0.7 : UP_T + 0.4 * (1 - (p.energy ?? 1)); }
      else if (d.anim === 'getup' && d.animT < (d.upT || 0.6)) { /* getting up */ }
      else {
        const dx = s.x - d.x, dz = s.z - d.z, dist = Math.hypot(dx, dz);
        // Once in place he stays unless shoved well off it: walking back against the keep-apart push every frame shook him.
        const there = d.anim === 'huddle' || d.anim === 'huddle_stand' || d.anim === 'callplay' || d.anim === 'callsignal';
        if (dist > (there ? 0.6 : 0.25)) {
          // About a third walk back with their hands on their hips when the huddle is close and there's time (not hurrying).
          // (walkers only from close by and a brisker walk: the huddle used to take ~7 s to form, longer than a real one)
          // AE8: linemen walk back more often (two in three) and slower.
          const big = BIG.has(p.slot), walk = dist < 8 && ((p.id * 13 + p.number) % 3 < (big ? 2 : 1)) && !this.hurry;
          const pace = 0.8 + ((p.id * 37 + (p.number || 0) * 11) % 9) / 9 * 0.4; // BH5: each man his own pace
          // Far away (a deep receiver) or late: he runs, to be in by HUDDLE_IN.
          const need = Math.min(7.5, dist / Math.max(0.4, HUDDLE_IN - this.modeT));
          const v = Math.min(Math.max((walk ? (big ? 1.7 : 2.1) : JOG * (dist > 12 ? 1.3 : 1)) * pace, need), dist / dt);
          d.vx = (dx / dist) * v; d.vz = (dz / dist) * v;
          d.x += d.vx * dt; d.z += d.vz * dt;
          d.facing = turn(d.facing, Math.atan2(dz, dx), dt * 8);
          const ja = walk && v < 2.7 ? 'walk_hips' : 'run';
          if (d.anim !== ja) { d.anim = ja; d.animT = 0; }
          d.cycle += dt * (2.2 + v * 1.05);
        } else {
          d.vx = d.vz = 0;
          d.facing = turn(d.facing, Math.atan2(s.lz - d.z, s.lx - d.x), dt * 6);
          const ha = s.role === 'call' ? (off ? 'callplay' : 'callsignal') : s.role === 'back' ? 'huddle_stand' : 'huddle';
          if (d.anim !== ha) { d.anim = ha; d.animT = 0; }
        }
      }
      if (this.inj?.i !== i && Math.hypot(s.x - d.x, s.z - d.z) > 0.6) this.out[p.team]++;
      this.spots.set(`${p.team}:${k}`, { rid: p.rid, x: d.x, z: d.z, f: d.facing, hx: s.x, hz: s.z, hf: Math.atan2(s.lz - s.z, s.lx - s.x) });
    });
    this.flip = false;
    return this.disp;
  }

  /**
   * Break the huddle (Dec 3, the user: better cut-scenes): the clap, then each man leaves a beat apart and runs his own route to
   * his spot at a pace that fits the distance (linemen trot a few steps, receivers run out wide; nobody slides there faster
   * than a sprint), eases up, turns into the formation and settles into his stance. Everyone is set by lineT
   * (session.lineupT: a no-huddle takes as long as the run back takes).
   */
  /** Every man leaves from where HE stood, whatever his place in the new play's list; one who just came in takes the nearest place left by a man who went out. */
  ownSpots(sim) {
    const old = this.disp, spots = new Map(); this.disp = [];
    for (const t of [0, 1]) {
      const left = [...this.spots].filter(([k]) => k.startsWith(`${t}:`)).map(([, s]) => s), men = sim.players.map((p, i) => ({ p, i })).filter((m) => m.p.team === t);
      men.forEach((m, k) => { m.k = k; const j = left.findIndex((s) => s.rid === m.p.rid); if (j >= 0) [m.s] = left.splice(j, 1); });
      for (const m of men) {
        if (!m.s && left.length) { let b = 0; left.forEach((s, j) => { if (Math.hypot(s.x - m.p.x, s.z - m.p.z) < Math.hypot(left[b].x - m.p.x, left[b].z - m.p.z)) b = j; }); [m.s] = left.splice(b, 1); }
        if (!m.s) continue;
        m.s.rid = m.p.rid; spots.set(`${t}:${m.k}`, m.s);
        this.disp[m.i] = old.find((d) => d?.rid === m.p.rid) || Object.assign(proxyOf(m.p), { x: m.s.x, z: m.s.z, px: m.s.x, pz: m.s.z, facing: m.s.f, pfacing: m.s.f });
      }
    }
    this.spots = spots;
  }

  lineup(sim, t, dt, lineT = LINEUP_T) {
    const count = [0, 0];
    const END = lineT - 0.12, HV = 7.5; // HV: a man still out of the huddle hustles in at this pace
    // The owner (Dec 15): EVERYONE comes back to the huddle before it breaks. Men who hadn't got there yet when the play was called
    // run in first; the team claps once the last one is in (capped so the break still fits the line-up).
    // Nobody runs faster than a man can (Dec 24: up to 46 yd/s after a quick call): too far out to make the huddle, he goes straight to his spot; too far
    // for that as well (a new series: other men from another place) he starts a jog away from it, and if that's most of them the camera cuts.
    if (this.lineSim !== sim) {
      this.lineSim = sim; this.ownSpots(sim); const seen = [0, 0], cap = END - 1.6; let far = 0;
      for (const d of this.disp) if (d) d.ix = d.iz = null; // a new break: the paths start from where the men are
      for (const p of sim.players) {
        const sp = this.spots.get(`${p.team}:${seen[p.team]++}`); if (!sp) continue;
        const on = t > 0.1 && this.disp.find((d) => d?.rid === p.rid); // the call changed while they walked: everybody goes on from where he is now
        if (on) { sp.x = on.x; sp.z = on.z; sp.f = on.facing; sp.hx = null; sp.t1 = t; }
        const go = (x, z) => Math.hypot(p.x - x, p.z - z);
        if (sp.hx != null && !this.noHuddle && (Math.hypot(sp.hx - sp.x, sp.hz - sp.z) > cap * 9 || go(sp.hx, sp.hz) > 1.4 * 7)) sp.hx = null;
        const d = go(sp.x, sp.z);
        if ((sp.hx == null || this.noHuddle) && d > 8.5 * (END - (sp.t1 || 0) - 0.2)) { sp.x = p.x + (sp.x - p.x) * 6 / d; sp.z = p.z + (sp.z - p.z) * 6 / d; far++; }
      }
      if (far > 8) this.cut = true;
    }
    const late = (sp) => (this.noHuddle || !sp || sp.hx == null ? 0 : Math.hypot(sp.hx - sp.x, sp.hz - sp.z) / HV);
    const clapAt = [0, 0];
    if (!this.noHuddle) {
      const seen = [0, 0];
      for (const p of sim.players) clapAt[p.team] = Math.max(clapAt[p.team], late(this.spots.get(`${p.team}:${seen[p.team]++}`)));
      for (const t of [0, 1]) clapAt[t] = Math.min(clapAt[t] + (clapAt[t] > 0 ? 0.15 : 0), END - 1.6);
    }
    sim.players.forEach((p, i) => {
      const k = count[p.team]++;
      const sp = this.spots.get(`${p.team}:${k}`);
      const CLAP = this.noHuddle || sp?.hx == null ? 0 : clapAt[p.team] + 0.28;
      const arr = Math.min(late(sp), clapAt[p.team]);
      // A drill walks back before the pile has got up: a man on the ground gets up first (he used to be standing in one frame).
      const g = this.disp[i];
      if (g && sp && g.anim === 'down') { g.anim = 'getup'; g.animT = 0; g.upT = 0.8; g.down = false; Object.assign(sp, { x: g.x, z: g.z, f: g.facing, hx: null, t1: t + g.upT }); }
      if (g && g.anim === 'getup' && g.animT < g.upT) { g.px = g.x; g.pz = g.z; g.vx = g.vz = 0; g.animT += dt; return; }
      const from = sp && sp.hx != null && !this.noHuddle ? { x: sp.hx, z: sp.hz, f: sp.hf } : sp;
      if (sp && arr > 0 && t < arr) { // still coming in to the huddle
        const d = (this.disp[i] ||= proxyOf(p));
        Object.assign(d, { id: p.id, team: p.team, number: p.number, skin: p.skin, height: p.height, bulk: p.bulk, slot: p.slot, pos: p.pos });
        d.px = d.x; d.pz = d.z; d.pfacing = d.facing;
        const u = t / arr, nx = sp.x + (sp.hx - sp.x) * u, nz = sp.z + (sp.hz - sp.z) * u;
        d.vx = (nx - (d.ix ?? d.x)) / Math.max(dt, 1e-3); d.vz = (nz - (d.iz ?? d.z)) / Math.max(dt, 1e-3); d.x = d.ix = nx; d.z = d.iz = nz;
        d.facing = turn(d.facing, Math.atan2(sp.hz - sp.z, sp.hx - sp.x), dt * 10);
        if (Math.hypot(sp.hx - sp.x, sp.hz - sp.z) < 0.6) d.vx = d.vz = 0; // a few inches: no one-frame running step (the leg kicked back)
        else { if (d.anim !== 'run') { d.anim = 'run'; d.animT = 0; } d.cycle += dt * (2.2 + HV * 1.05); }
        d.animT += dt;
        return;
      }
      const d = (this.disp[i] ||= proxyOf(p));
      Object.assign(d, { id: p.id, team: p.team, number: p.number, skin: p.skin, height: p.height, bulk: p.bulk, slot: p.slot, pos: p.pos });
      d.px = d.x; d.pz = d.z; d.pfacing = d.facing;
      if (!from) { d.x = p.x; d.z = p.z; d.facing = p.facing; d.anim = p.anim; return; }
      // a beat apart: the far men go first (they have the furthest to run), the rest with a small personal delay
      const dist = Math.hypot(p.x - from.x, p.z - from.z);
      const t0 = (sp.t1 || 0) + CLAP + Math.max(0, 0.22 - dist * 0.012) + ((p.id * 37) % 7) * 0.012;
      if (t < t0) {
        d.x = from.x; d.z = from.z; d.facing = from.f; d.vx = d.vz = 0;
        if (t < CLAP - 0.28) { const ha = d.anim === 'huddle' || d.anim === 'huddle_stand' || d.anim === 'callplay' || d.anim === 'callsignal' ? d.anim : 'huddle_stand'; if (d.anim !== ha) { d.anim = ha; d.animT = 0; } } // waiting for the last man in
        else if (t < CLAP) { if (d.anim !== 'clap') { d.anim = 'clap'; d.animT = 0; } }
        else if (d.anim === 'clap') { d.anim = 'idle'; d.animT = 0; }
        d.animT += dt;
        return;
      }
      // run time: a jog (6 yd/s) when it fits, quicker when it doesn't; a short trot never under 0.5 s
      // D9: variety in the break. Close spots (under ~4.5 yds) are strolled by about a third of the men (a slower pace, hands on the
      // hips); receivers / backs / DBs fix a glove on the way (one hand to the wrist, `d.glove`); linemen clap once on arriving.
      const sty = (p.id * 7 + p.number) % 6, line = p.pos === 'T' || p.pos === 'G' || p.pos === 'C' || p.pos === 'DE' || p.pos === 'DT';
      const stroll = !line && sty <= 1 && dist < 4.5 && dist > 1.2 && !this.hurry;
      const T = Math.max(0.5, Math.min(stroll ? dist / 2.4 : dist / 6, END - t0));
      const u = Math.min(1, (t - t0) / T);
      d.glove = !line && sty >= 3 && sty <= 4 && dist > 5 && u < 1 ? Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.2) / 0.6))) : 0;
      // accelerate out of the huddle over the first quarter, cruise, ease into the spot over the last (peak 1.33x the average; the
      // sine ease peaked at 1.6x and the wide men flew out of the huddle)
      const ease = u < 0.25 ? u * u * 8 / 3 : u > 0.75 ? 1 - (1 - u) * (1 - u) * 8 / 3 : (u - 0.125) * 4 / 3;
      const nx = from.x + (p.x - from.x) * ease, nz = from.z + (p.z - from.z) * ease;
      d.vx = (nx - (d.ix ?? d.x)) / Math.max(dt, 1e-3); d.vz = (nz - (d.iz ?? d.z)) / Math.max(dt, 1e-3);
      d.x = d.ix = nx; d.z = d.iz = nz;
      if (u < 1) {
        const sp = Math.hypot(d.vx, d.vz);
        // face the way he runs, and over the last stretch turn toward the formation's facing
        const head = sp > 0.3 ? Math.atan2(d.vz, d.vx) : d.facing;
        const want = u > 0.75 ? p.facing : head;
        d.facing = turn(d.facing, want, dt * (u > 0.75 ? 7 : 10));
        const a = sp < 0.8 ? 'idle' : stroll ? 'walk_hips' : 'run';
        if (d.anim !== a) { d.anim = a; d.animT = 0; }
        d.cycle += dt * (2.2 + sp * 1.05);
      } else {
        // Set: settle into the stance the sim has him in. Offensive linemen wait at the line hands on knees and all go down
        // together on the quarterback's call, ~0.3 s before the line-up ends.
        d.facing = turn(d.facing, p.facing, dt * 10);
        d.vx = d.vz = 0;
        const OL = p.pos === 'T' || p.pos === 'G' || p.pos === 'C';
        const clapT = t - (t0 + T);
        const a = line && sty !== 0 && clapT < 0.42 && t0 + T < END - 0.55 ? 'clap' : OL && p.anim === 'stance3' && t < END - 0.3 ? 'huddle' : p.anim;
        if (d.anim !== a) { d.anim = a; d.animT = 0; }
      }
      d.animT += dt;
    });
    return this.disp;
  }

  officials(sim, session, dir, losX, ballZ, dt) {
    const ms = this.measure;
    const b = sim.ball;
    const live = sim.state === 'live';
    // Ball position the crew keys on (the dead-ball spot after the whistle).
    const bx = live || sim.state === 'dead' ? b.x : losX, bz = live || sim.state === 'dead' ? b.z : ballZ;
    const lz = (side) => (side === 'S+' ? 1 : -1) * dir * (HALF_WIDTH + 1.2);
    const place = (spec, down) => {
      const [, d0, lat] = spec;
      const x = (sim.state === 'presnap' || !live ? losX : losX) + dir * (down ?? d0);
      const z = typeof lat === 'string' ? lz(lat) : ballZ + dir * lat;
      return { x, z };
    };
    if (!this.refsPlaced || sim.state === 'presnap' && !this.placedFor) {
      this.refs.forEach((r, i) => { const p = place(CREW[i]); r.x = r.px = p.x; r.z = r.pz = p.z; });
      this.refsPlaced = true;
    }
    this.placedFor = sim.state !== 'presnap' ? null : this.placedFor;
    // N13: after a touchdown the nearest official comes in for the ball once the scorer's celebration has started.
    if (this.cel && !this.tdHand && this.cel.t > 0.05 && !session.fast) {
      let bi = -1, bd = 1e9;
      this.refs.forEach((r, k) => { const dd = Math.hypot(r.x - this.cel.x, r.z - this.cel.z); if (k > 0 && !(r.sigT > 0) && dd < bd) { bd = dd; bi = k; } });
      if (bi >= 0) this.tdHand = { i: bi, idx: this.cel.idx, has: false };
    }
    if (this.tdHand && !(this.mode === 'huddle' || this.cel)) { this.refs.forEach((r) => { r.refBall = false; }); this.tdHand = null; }
    const th = this.tdHand;
    if (this.announce) this.announce.t += dt;
    // Spotting the ball (Dec 2026, the user's cut-scene list): after the whistle the official nearest the ball runs in, takes it
    // from the ball carrier (or picks it up), jogs it to the next spot and sets it down. When the new spot is far from where the
    // play ended (a long gain, an incompletion) the official nearest the new spot brings a ball in from there. Not on touchdowns.
    if (this.mode !== 'huddle' || this.cel) { if (this.spotting) for (const r of this.refs) r.refBall = r.bend = false; this.spotting = null; }
    else if (!this.spotting && !th) {
      const c = sim.ball.carrier, from = c >= 0 && this.disp[c] ? c : -1;
      const at = from >= 0 ? this.disp[from] : sim.ball;
      const far = Math.hypot(at.x - losX, at.z - ballZ) > 12;
      const tgt = far ? { x: losX, z: ballZ } : at;
      let best = 0, bd = 1e9;
      this.refs.forEach((r, i) => {
        if (i === 0 && this.announce) return;
        const dd = Math.hypot(r.x - tgt.x, r.z - tgt.z);
        if (dd < bd) { bd = dd; best = i; }
      });
      this.spotting = { i: best, phase: far ? 'relay' : 'fetch', from: far ? -1 : from, t: 0 };
      // D14: an accepted penalty of 5+ yards: he goes to the old spot, picks the ball up and walks it to the new one.
      const pw = this.penWalk;
      if (pw) {
        this.penWalk = null;
        if (pw.outcome.accepted && !this.hurry && !session.fast && Math.abs(losX - pw.x) >= 4.5) {
          this.spotting = { i: best, phase: 'old', from: -1, t: 0, walk: true, ox: pw.x, oz: pw.z };
        }
      }
    }
    const spot = this.spotting;
    if (spot) spot.t += dt;
    // UA7: pick the wing official once a scrimmage runner (not the passer) is 20+ yds past the line.
    const cr = live ? sim.carrier?.() : null;
    if (this.longRun?.sim !== sim) this.longRun = null;
    if (cr && !this.longRun && !sim.isKick && cr.team === sim.offIdx && (cr.x - losX) * dir >= 20) {
      let wi = -1, wd = 1e9;
      CREW.forEach((c, k) => { const r = this.refs[k], dd = Math.abs(r.z - cr.z); if (typeof c[2] === 'string' && dd < wd) { wd = dd; wi = k; } });
      this.longRun = { sim, wing: wi };
    }
    const lr = live && cr ? this.longRun : null;
    this.refs.forEach((r, i) => {
      r.px = r.x; r.pz = r.z; r.pfacing = r.facing;
      r.animT += dt;
      if (r.sigT > 0) r.sigT -= dt;
      const spec = CREW[i];
      let tx, tz, face = null;
      if (live) {
        // Work the play: sideline officials stay level with the ball, deep ones stay deeper than it,
        // everyone keeps a few yards from the ball carrier.
        const ballDown = (bx - losX) * dir;
        const base = place(spec);
        // Two to a sideline: the one at the line stays level with the ball, the deep one stays deeper (both used to run to one spot).
        if (typeof spec[2] === 'string') { tx = spec[1] > 0 ? losX + dir * Math.max(spec[1], ballDown + 10) : bx - dir * 1; tz = base.z; }
        else if (spec[1] > 0) { tx = losX + dir * Math.max(spec[1], ballDown + 10); tz = bz * 0.5 + base.z * 0.5; }
        else { tx = base.x; tz = base.z; }
        const away = Math.hypot(r.x - bx, r.z - bz);
        if (away < 5) { tx = r.x + (r.x - bx) / (away || 1) * 2; tz = r.z + (r.z - bz) / (away || 1) * 2; }
        // DI4: a runner heading straight at him: sidestep out of his lane rather than backing up into it.
        const cr = sim.carrier?.(), cs = cr ? Math.hypot(cr.vx, cr.vz) : 0;
        if (cs > 3) {
          const ux = cr.vx / cs, uz = cr.vz / cs, rx = r.x - cr.x, rz = r.z - cr.z;
          const ahead = rx * ux + rz * uz, side = rx * -uz + rz * ux;
          if (ahead > 0 && ahead < 8 && Math.abs(side) < 2.5) { const k = Math.sign(side) || 1; tx = r.x - uz * k * 3; tz = r.z + ux * k * 3; }
        }
        // UA7: a 20+ yd run: the wing official on the runner's side races down his sideline trailing the runner, the back judge
        // heads for the goal line.
        if (lr && i === lr.wing) { tx = cr.x - dir * 2.5; tz = base.z; }
        else if (lr && spec[0] === 'BJ') { tx = dir * GOAL_X; tz = bz * 0.6; }
        face = { x: bx, z: bz };
      } else if (ms && ms.t >= M_CUT && i === 0) {
        // The referee at the measurement: behind the chain, facing the camera (the other sideline); he bends over the ball
        // and the front stake, then stands and signals: first down (points the offense's way) or short (hands inches apart).
        const mt = ms.t - M_CUT;
        tx = ms.x + ms.dir * 0.75; tz = ms.z - 1.75; // downfield of the stake, so his first-down point reads clear of the pole
        if (!ms.placed) { ms.placed = true; r.x = r.px = tx; r.z = r.pz = tz; r.facing = r.pfacing = Math.PI / 2; }
        face = { x: tx, z: tz + 5 };
        r.bend = mt > 1.2 && mt < 2.3;
        if (mt >= 2.4) { r.sig = ms.made ? 'sig_first' : 'sig_short'; r.sigT = 0.15; r.sigFace = ms.made ? (ms.dir > 0 ? 0 : Math.PI) : Math.PI / 2; }
      } else if (this.announce?.hud && this.announce.t < HUDDLE_T && this.announce.hud.ids.includes(i)) {
        // N14: a tight ring round the spot, facing in.
        const h = this.announce.hud, a = h.ids.indexOf(i) * 1.571 + 0.5;
        tx = h.x + Math.cos(a) * 1.0; tz = h.z + Math.sin(a) * 1.0; face = { x: h.x, z: h.z };
      } else if (i === 0 && session.state === 'review' && session.review?.phase === 'review') {
        // R7: the referee goes to the sideline monitor and bends under the hood while the review runs.
        tx = MONITOR.x; tz = MONITOR.z - 0.95; face = { x: MONITOR.x, z: MONITOR.z };
        r.bend = Math.hypot(tx - r.x, tz - r.z) < 0.5;
      } else if (th && th.i === i) {
        // N13: the nearest official takes the ball from the scorer (a short jog in, then a hand-over), then carries it out.
        const tb = this.tdBall && !this.tdBall.gone ? this.tdBall : null, sc = tb || this.disp[th.idx] || sim.players[th.idx];
        const cam = this.cel?.camAt;
        if (cam && !th.has && !(this.cel.act != null && this.cel.t > celEnd(this.cel) - 0.8)) { // the close-up is on: he waits level with the scorer, out of the picture's middle
          const fx = Math.cos(cam.facing), fz = Math.sin(cam.facing), lat = -(r.x - cam.x) * fz + (r.z - cam.z) * fx, side = th.side ||= lat < 0 ? -1 : 1;
          tx = cam.x - fz * side * 4.2 - fx * 0.5; tz = cam.z + fx * side * 4.2 - fz * 0.5; face = { x: cam.x, z: cam.z };
        } else if (!th.has && tb) { // the scorer let go of it: the official walks to the ball, bends and picks it up once it has settled
          const dd = Math.hypot(tb.x - r.x, tb.z - r.z), settled = (tb.rest && (tb.kind !== 'putt' || tb.hit)) || (tb.kind !== 'top' && tb.by == null && tb.y <= BALL_R + 0.01 && Math.hypot(tb.vx, tb.vz) < 1.2);
          tx = tb.x + (r.x - tb.x) / (dd || 1) * 0.45; tz = tb.z + (r.z - tb.z) / (dd || 1) * 0.45; face = tb;
          r.bend = dd < 0.9 && settled;
          if (dd < 0.75 && settled && (!this.cel || (this.cel.act != null && this.cel.t > this.cel.act + clipOf(this.cel.style).dur))) { th.has = true; r.refBall = true; r.bend = false; this.tdBall = null; }
        } else if (!th.has) {
          const dd = Math.hypot(sc.x - r.x, sc.z - r.z);
          tx = sc.x + (r.x - sc.x) / (dd || 1) * 0.9; tz = sc.z + (r.z - sc.z) / (dd || 1) * 0.9; face = sc;
          if (dd < 1.3 && (!this.cel || this.cel.t > celEnd(this.cel) - 0.8)) { /* not while he celebrates with it */ th.has = true; r.refBall = true; if (this.disp[th.idx]) this.disp[th.idx].noBall = true; }
        } else { const p2 = place(spec); tx = p2.x; tz = p2.z; face = { x: tx, z: tz }; }
      } else if (spot && spot.i === i && spot.phase !== 'done') {
        ({ tx, tz, face } = this.spotStep(spot, r, sim, losX, ballZ, dir));
      } else if (this.announce?.pend && i === 0) {
        // EK4: the camera cuts to him at the spot (placed there under the cut), the foul's signal, then he points at the side that
        // fouled with his right arm (turned so his right side faces that team's end).
        const an = this.announce, f = an.side * Math.PI / 2; // turned so his pointing arm (arms[1]) faces the fouling team's end (checked in a live shot)
        tx = losX - dir * 2.5; tz = ballZ;
        if (!an.placed) { an.placed = true; r.x = r.px = tx; r.z = r.pz = tz; r.facing = r.pfacing = f; }
        face = { x: tx + Math.cos(f) * 5, z: tz + Math.sin(f) * 5 };
        if (an.t < 1.7) { r.sig = an.sig; r.sigT = 0.2; r.sigFace = f; } else { r.sig = 'sig_side'; r.sigT = 0.2; r.sigFace = f; }
        if (session.state !== 'penalty' && an.t > 3.4) this.announce = null;
      } else if (this.announce && i === 0 && this.announce.t < HUDDLE_T + 4) {
        // Referee announces the penalty from the middle of the field, facing the offense's backfield (camera).
        tx = losX - dir * 6; tz = ballZ;
        face = { x: losX - dir * 30, z: ballZ };
        if (Math.hypot(tx - r.x, tz - r.z) < 1.2) {
          // OI3: a defensive foul that moved the chains: the foul's signal, then first down toward the offense's goal
          const first = this.announce.def && this.announce.t > HUDDLE_T + 2.4 && session.match.down === 1;
          r.sig = first ? 'sig_first' : this.announce.sig; r.sigT = 0.2; if (first) r.sigFace = dir > 0 ? 0 : Math.PI;
        }
      } else {
        // Between plays: walk back to the next play's spots (the nearest one spots the ball).
        const p = place(spec);
        tx = p.x; tz = p.z;
        face = { x: losX, z: ballZ };
      }
      if (!live && this.announce && !this.announce.pend && this.announce.t >= HUDDLE_T + 4) this.announce = null;
      const dx = tx - r.x, dz = tz - r.z, dist = Math.hypot(dx, dz);
      const signaling = r.sigT > 0 && r.sig !== 'sig_flag';
      if (dist > 0.3 && !signaling) {
        // Officials run at a real stride (no creeping at a few inches a second when nearly there).
        const v = Math.min(live ? (lr && (i === lr.wing || spec[0] === 'BJ') ? 9.6 : 7.5) : th?.i === i ? 6.5 : spot?.i === i && spot.phase !== 'done' ? (spot.walk && spot.phase === 'carry' ? 2.6 : 6) : 4.5, Math.max(dist * 2.5, Math.min(1.6, dist / dt)), dist / dt);
        r.vx = (dx / dist) * v; r.vz = (dz / dist) * v;
        r.x += r.vx * dt; r.z += r.vz * dt;
        const moveF = Math.atan2(r.vz, r.vx);
        const want = face ? Math.atan2(face.z - r.z, face.x - r.x) : moveF;
        // Backpedal when the target is behind the way he wants to face.
        r.facing = turn(r.facing, Math.cos(moveF - want) < -0.2 ? want : moveF, dt * 7);
        r.cycle += dt * (2.2 + v * 1.05);
      } else {
        r.vx = r.vz = 0;
        if (signaling && r.sigFace != null) r.facing = turn(r.facing, r.sigFace, dt * 8);
        else if (face) r.facing = turn(r.facing, Math.atan2(face.z - r.z, face.x - r.x), dt * 5);
      }
      const sp = Math.hypot(r.vx, r.vz);
      // Any movement gets a stride (slow drifts used to slide in the idle pose: "floating" officials); sideways
      // movement shuffles, backward backpedals.
      const rel = sp > 0.05 ? Math.cos(Math.atan2(r.vz, r.vx) - r.facing) : 1;
      let anim = r.sigT > 0 ? r.sig : r.bend ? 'huddle' : sp > 0.15 ? (rel < -0.3 ? 'backpedal' : rel < 0.45 ? 'shuffle' : 'run') : 'idle';
      if (STRIDES.has(anim) && STRIDES.has(r.anim) && r.animT < 0.4) anim = r.anim; // moving at an angle he flipped run / backpedal every few frames and a leg shot out
      if (anim !== r.anim) { r.anim = anim; r.animT = 0; }
    });
  }
}

// (Presentation.prototype.spotStep below: the spotting official's next target.)
/**
 * One step of spotting the ball for official r: fetch (run to the ball carrier / the ball, take it), relay (from where he is,
 * a beat after the whistle, with a ball from the sideline), carry (jog it to the next spot), set (bend over and put it down).
 */
Presentation.prototype.spotStep = function spotStep(s, r, sim, losX, ballZ, dir) {
  r.bend = false;
  if (s.phase === 'old') {
    // Penalty walk-off (D14): to the old spot, take the ball (it is drawn in his hands from there), then walk it off.
    if (Math.hypot(s.ox - r.x, s.oz - r.z) < 0.9 || s.t > 6) { s.phase = 'carry'; r.refBall = true; }
    else return { tx: s.ox, tz: s.oz, face: { x: s.ox, z: s.oz } };
  }
  if (s.phase === 'fetch' || s.phase === 'relay') {
    const d = s.from >= 0 ? this.disp[s.from] : null;
    // A man down is two yards of body: keep off where it lies, not the spot his feet are on.
    const lie = d && (d.down || LYING.has(d.anim)) ? this.drawn?.[s.from]?.lie : null, off = lie ? 1.5 : 0.9;
    const at = lie ? { x: lie[0], z: lie[1] } : d || (s.phase === 'relay' ? r : sim.ball);
    const dist = Math.hypot(at.x - r.x, at.z - r.z), mo = this.moment;
    if (d && mo?.idx === s.from && CLIPS[mo.style] && !momentOver(mo)) { // he's celebrating with it: wait a few yards off
      s.t = 0;
      return { tx: at.x + (r.x - at.x) / (dist || 1) * 4, tz: at.z + (r.z - at.z) / (dist || 1) * 4, face: at };
    }
    if ((s.phase === 'fetch' && dist < off + 0.2) || (s.phase === 'relay' && s.t > HUDDLE_DELAY + 0.4) || s.t > 3.4) {
      s.phase = 'carry'; r.refBall = true;
      if (d) d.noBall = true; // he has handed it over: his arm comes off the cradle
    }
    if (s.phase === 'relay') return { tx: r.x, tz: r.z, face: { x: losX, z: ballZ } };
    if (s.phase === 'fetch') {
      // Up beside him (or the ball), not on top of him.
      const k = dist > 0.01 ? off / dist : 0;
      return { tx: at.x + (r.x - at.x) * k, tz: at.z + (r.z - at.z) * k, face: at };
    }
  }
  // Stand a step off the spot on the side he comes from, so the ball goes down in front of him.
  const ox = r.x - losX, oz = r.z - ballZ, od = Math.hypot(ox, oz) || 1;
  const tx = losX + (ox / od) * 0.55, tz = ballZ + (oz / od) * 0.55;
  if (s.phase === 'carry') {
    if (od < 0.95 || s.t > (s.walk ? 16 : 9)) { s.phase = 'set'; s.setT = s.t; r.refBall = false; }
    else return { tx, tz, face: { x: losX, z: ballZ } };
  }
  // set: bend over the ball for a beat, then back to his place
  r.bend = s.t - s.setT < 0.7;
  if (!r.bend) s.phase = 'done';
  return { tx: r.x, tz: r.z, face: { x: losX, z: ballZ } };
};

function turn(a, b, max) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + Math.max(-max, Math.min(max, d));
}
