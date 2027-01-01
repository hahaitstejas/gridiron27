// Instant replay. The recorder stores one compact frame per sim tick (positions, facing, animation,
// ball); the player rebuilds a lightweight "ghost" sim from those frames so the normal renderer can
// draw it. Pure logic (no Three.js/DOM): the app drives it and picks the camera.
import { STEP } from '../core/constants.js';

const PF = 24; // floats per player per frame: x z facing anim animT state vx vz move moveT cycle tstyle | flags ballArm wrapOn, hold: t side off.f off.s | block: b d bal t mode
const BF = 17; // ball: x y z vx vy vz spin state carrier possTeam wobble | target x z, intended, T, t, resolved, kind

export class ReplayRecorder {
  constructor() { this.reset(); }

  reset() {
    this.frames = [];
    this.strings = [];
    this.index = new Map();
    this.meta = null;
  }

  str(s) {
    if (s === null || s === undefined) return -1;
    let i = this.index.get(s);
    if (i === undefined) { i = this.strings.length; this.strings.push(s); this.index.set(s, i); }
    return i;
  }

  /** Call every sim tick from the snap until the play is finished. */
  capture(sim) {
    if (!this.meta) {
      this.meta = {
        players: sim.players.map((p) => ({ id: p.id, rid: p.rid, team: p.team, slot: p.slot, pos: p.pos, number: p.number, name: p.name, skin: p.skin, height: p.height, bulk: p.bulk })),
        offIdx: sim.offIdx, defIdx: sim.defIdx, dir: sim.dir, losX: sim.losX, ballZ: sim.ballZ, play: sim.offPlay?.name,
      };
    }
    const n = sim.players.length;
    const f = new Float32Array(n * PF + BF);
    for (let i = 0; i < n; i++) {
      const p = sim.players[i], o = i * PF;
      f[o] = p.x; f[o + 1] = p.z; f[o + 2] = p.facing;
      f[o + 3] = this.str(p.anim); f[o + 4] = p.animT || 0; f[o + 5] = this.str(p.state);
      f[o + 6] = p.vx; f[o + 7] = p.vz;
      f[o + 8] = this.str(p.move?.type); f[o + 9] = p.move?.t || 0; f[o + 10] = p.cycle || 0; f[o + 11] = this.str(p.tstyle);
      // How the tackle looked: without these a wrap replayed as two men standing side by side.
      f[o + 12] = (p.reachOut ? 1 : 0) + (p.protect ? 2 : 0) + (p.knocked ? 4 : 0) + (p.gang ? 8 : 0)
        + (p.toeTap ? 16 : 0) + (p.bodyCatch ? 32 : 0) + 64 * ((p.oneHandArm ?? -1) + 1); // the catch: which arm (-1 = two hands)
      f[o + 13] = p.ballArm || 0; f[o + 14] = p.wrapOn ?? -1;
      const off = p.wrap?.off ?? sim.players[p.wrapOn]?.wrap?.grips?.find((g) => g.id === p.id)?.off;
      f[o + 15] = p.wrap?.t || 0; f[o + 16] = p.wrap?.side || 0; f[o + 17] = off?.f || 0; f[o + 18] = off?.s || 0;
      const e = p.engagement;
      f[o + 19] = e ? e.b.id : -1; f[o + 20] = e ? e.d.id : -1; f[o + 21] = e?.bal || 0; f[o + 22] = e?.t || 0; f[o + 23] = this.str(e?.mode);
    }
    const b = sim.ball, o = n * PF;
    f[o] = b.x; f[o + 1] = b.y; f[o + 2] = b.z; f[o + 3] = b.vx || 0; f[o + 4] = b.vy || 0; f[o + 5] = b.vz || 0;
    f[o + 6] = b.spin || 0; f[o + 7] = this.str(b.state); f[o + 8] = b.carrier ?? -1; f[o + 9] = sim.possTeam; f[o + 10] = b.state === 'air' ? b.wobble || 0 : 0;
    // The flight (Dec 2026): where the pass / kick comes down and when, so replays show reaches, jump balls and catches.
    f[o + 11] = b.target ? b.target.x : NaN; f[o + 12] = b.target ? b.target.z : NaN; f[o + 13] = b.intended ?? -1;
    f[o + 14] = b.T ?? 0; f[o + 15] = b.t ?? 0; f[o + 16] = (b.resolved ? 1 : 0) + 2 * (this.str(b.kind) + 1);
    this.frames.push(f);
  }

  /** The finished recording (or null if nothing was captured). */
  take() {
    if (!this.frames.length) return null;
    const r = { meta: this.meta, frames: this.frames, strings: this.strings, duration: (this.frames.length - 1) * STEP };
    this.reset();
    return r;
  }
}

/** Plays a recording back through a ghost sim object the renderer can draw. */
export class ReplayPlayer {
  constructor(rec) {
    this.rec = rec;
    this.t = 0;
    const m = rec.meta;
    this.ghost = {
      players: m.players.map((p) => ({ ...p, x: 0, z: 0, px: 0, pz: 0, facing: 0, pfacing: 0, vx: 0, vz: 0, anim: 'stance', animT: 0, state: 'active', move: null, cycle: 0 })),
      ball: { x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, spin: 0, state: 'held', carrier: -1 },
      humanTeam: null, controlledId: -1, offIdx: m.offIdx, defIdx: m.defIdx, possTeam: m.offIdx, dir: m.dir, losX: m.losX,
      ballZ: m.ballZ ?? 0, state: 'live', replay: true,
      // The same helpers PlaySim offers, for render code that needs them (e.g. celebration poses).
      toWorld(down, lat) { return { x: this.losX + this.dir * down, z: this.ballZ + this.dir * lat }; },
      toLocal(x, z) { return { down: (x - this.losX) * this.dir, lat: (z - this.ballZ) * this.dir }; },
      teamDir(team) { return team === this.offIdx ? this.dir : -this.dir; },
      carrier() { return this.ball.state === 'held' && this.ball.carrier >= 0 ? this.players[this.ball.carrier] : null; },
    };
    this.seek(0);
  }

  get duration() { return this.rec.duration; }

  /** Move to time t (seconds) and fill the ghost; returns the interpolation alpha for the renderer. */
  seek(t) {
    const { frames, strings } = this.rec;
    this.t = Math.max(0, Math.min(this.duration, t));
    const fi = this.t / STEP;
    const i = Math.min(frames.length - 1, Math.floor(fi));
    const j = Math.min(frames.length - 1, i + 1);
    const a = frames[i], b = frames[j];
    const s = (k) => (k < 0 ? null : strings[k]);
    const g = this.ghost;
    g.players.forEach((p, n) => {
      const o = n * PF;
      p.px = a[o]; p.pz = a[o + 1]; p.pfacing = a[o + 2];
      p.x = b[o]; p.z = b[o + 1]; p.facing = b[o + 2];
      p.anim = s(b[o + 3]); p.animT = b[o + 4]; p.state = s(b[o + 5]);
      p.vx = b[o + 6]; p.vz = b[o + 7]; p.tstyle = s(b[o + 11]);
      const mv = s(b[o + 8]);
      p.move = mv ? { type: mv, t: b[o + 9], window: 99, dur: 99 } : null;
      p.cycle = b[o + 10];
      const bits = b[o + 12], on = b[o + 14];
      p.reachOut = !!(bits & 1); p.protect = !!(bits & 2); p.knocked = !!(bits & 4); p.gang = !!(bits & 8);
      p.toeTap = !!(bits & 16); p.bodyCatch = !!(bits & 32); p.oneHandArm = (bits >> 6) - 1;
      p.ballArm = b[o + 13] || undefined; p.wrapOn = on < 0 ? null : on; p.wrap = null; p.engagement = null;
    });
    const blocks = new Map(); // one object per block, shared by the men in it, as the sim has it
    g.players.forEach((p, n) => {
      const o = n * PF, bi = b[o + 19], di = b[o + 20];
      if (bi < 0) return;
      let e = blocks.get(di);
      if (!e) blocks.set(di, e = { b: g.players[bi], d: g.players[di], bal: b[o + 21], t: b[o + 22], mode: s(b[o + 23]), helpers: [] });
      p.engagement = e;
      if (n !== bi && n !== di) e.helpers.push(p);
    });
    g.players.forEach((p, n) => { // the runner's hold, from him and the men on him
      if (p.wrapOn == null) return;
      const c = g.players[p.wrapOn], q = p.wrapOn * PF, o = n * PF;
      c.wrap ||= { by: p.id, t: b[q + 15], side: b[q + 16], off: { f: b[q + 17], s: b[q + 18] }, grips: [] };
      c.wrap.grips.push({ id: p.id, off: { f: b[o + 17], s: b[o + 18] } });
    });
    const o = g.players.length * PF;
    const B = g.ball;
    B.px = a[o]; B.py = a[o + 1]; B.pz = a[o + 2];
    B.x = b[o]; B.y = b[o + 1]; B.z = b[o + 2];
    B.vx = b[o + 3]; B.vy = b[o + 4]; B.vz = b[o + 5]; B.spin = b[o + 6];
    B.state = s(b[o + 7]); B.carrier = b[o + 8]; g.possTeam = b[o + 9]; B.wobble = b[o + 10] || 0;
    if (b.length > o + 16) {
      const tx = b[o + 11];
      if (Number.isNaN(tx)) B.target = null;
      else { B.target = B.target || { x: 0, z: 0 }; B.target.x = tx; B.target.z = b[o + 12]; }
      B.intended = b[o + 13]; B.T = b[o + 14]; B.t = b[o + 15];
      const k = b[o + 16]; B.resolved = (k % 2) === 1; B.kind = s(Math.floor(k / 2) - 1);
    }
    return fi - i;
  }

  /** The ball's whole trip, sampled every `every` ticks: [{ x, z, t }] (the telestrator line in auto replays). */
  ballPath(every = 6) {
    const { frames } = this.rec, o = this.ghost.players.length * PF, out = [];
    for (let i = 0; i < frames.length; i += every) out.push({ x: frames[i][o], z: frames[i][o + 2], t: i * STEP });
    return out;
  }

  /** Seconds into the play when a pass was caught or picked (the ball going from 'air' to 'held'), or null. */
  catchTime() {
    const { frames, strings } = this.rec, o = this.ghost.players.length * PF;
    const air = strings.indexOf('air'), held = strings.indexOf('held');
    if (air < 0 || held < 0) return null;
    for (let i = 1; i < frames.length; i++) if (frames[i - 1][o + 7] === air && frames[i][o + 7] === held) return i * STEP;
    return null;
  }

  /** The ball's (interpolated) position, for the camera. */
  focus() {
    const B = this.ghost.ball;
    if (B.state === 'held' && B.carrier >= 0) { const c = this.ghost.players[B.carrier]; return { x: c.x, y: 1, z: c.z }; }
    return { x: Math.max(-61, Math.min(61, B.x)), y: Math.max(0.5, B.y), z: B.z }; // a kick ends behind the wall: stay with the posts
  }
}
