// Online games (UPDATE 6.0, first playable version): deterministic lockstep. The sim is pure and seeded, so both computers
// run the same GameSession and only exchange what the players do: one compact controller frame per 60 Hz tick per team,
// plus discrete commands (a play call, a timeout, a no-huddle) stamped with the tick they take effect on. Local inputs are
// scheduled DELAY ticks ahead (~130 ms) so the other side's usually arrive in time; a tick runs only when both teams'
// frames for it are in, so the two games can never drift apart (a slow connection stalls instead).
// Transport: the game room (Supabase Realtime broadcast, online/backend.js openRoom) carries everything at first and the
// WebRTC signaling; when a direct data channel opens, frames move to it (faster, no relay limits).
import { BUTTONS, FLICKS, emptyFrame } from '../input/actions.js';
import { clean } from './clean.js';
import { STEP } from '../core/constants.js';

export const DELAY = 8; // ticks of input delay (~133 ms)
const BATCH = 2; // ticks per message over the relay (Realtime has a per-second message budget)
// Reconnects (Dec 2026): the relay doesn't promise delivery, so a dropped message used to stall the game for good. Every frame
// message now carries an ack (the next tick we still need from the other side); each side keeps what it sent until it is
// acked, and a side that is stuck waiting asks for the missing ticks again (`need`), at most every NEED_EVERY ms.
const NEED_EVERY = 400;
const RESEND_CHUNK = 60; // ticks per re-sent message
const q = (v) => Math.max(-100, Math.min(100, Math.round((v || 0) * 100)));

/** A controller frame → a small array [down, pressed, released, flicks, lx, ly, rx, ry, lt, rt], plus the mouse aim
 *  in tenths of a yard [x, z] while there is one. */
export function encodeFrame(f) {
  if (!f) return null;
  let d = 0, p = 0, r = 0;
  BUTTONS.forEach((b, i) => { if (f.down[b]) d |= 1 << i; if (f.pressed[b]) p |= 1 << i; if (f.released[b]) r |= 1 << i; });
  let fl = 0; FLICKS.forEach((k, i) => { if (f.flick[k]) fl |= 1 << i; });
  const a = [d, p, r, fl, q(f.lx), q(f.ly), q(f.rx), q(f.ry), q(f.lt), q(f.rt)];
  if (f.aim) a.push(Math.round(f.aim.x * 10) || 0, Math.round(f.aim.z * 10) || 0); // `|| 0`: no -0, JSON would turn it into 0 on the other side only
  return a;
}

/** Back to a frame. `held` (seconds each button has been down) is rebuilt per tick the same way on both computers. */
export function decodeFrame(a, prev) {
  const f = emptyFrame();
  if (!a) return f;
  const [d, p, r, fl, lx, ly, rx, ry, lt, rt, ax, az] = a;
  BUTTONS.forEach((b, i) => {
    f.down[b] = !!(d & (1 << i)); f.pressed[b] = !!(p & (1 << i)); f.released[b] = !!(r & (1 << i));
    f.held[b] = f.down[b] ? (prev?.held[b] || 0) + STEP : 0;
  });
  FLICKS.forEach((k, i) => { f.flick[k] = !!(fl & (1 << i)); });
  f.lx = lx / 100; f.ly = ly / 100; f.rx = rx / 100; f.ry = ry / 100; f.lt = lt / 100; f.rt = rt / 100;
  if (Number.isFinite(ax) && Number.isFinite(az)) f.aim = { x: ax / 10, z: az / 10 };
  return f;
}

/**
 * The lockstep queue for one game. `me` = my game team (0 home / 1 away). `send(msg)` goes to the other computer;
 * `receive(msg)` takes theirs. Each tick: `ready()` → `take()` gives { frames: [f0, f1], cmds } in the same order on both.
 */
export class Lockstep {
  constructor({ me, send, clock = () => performance.now() }) {
    this.me = me; this.send = send; this.clock = clock;
    this.sent = new Map(); // tick → [a, c]: my frames the other side hasn't acked yet
    this.theirNext = DELAY; // the first tick of theirs we don't have yet (everything before it arrived)
    this.lastNeed = -1e9;
    this.resent = 0; // ticks re-sent (stats)
    this.frames = [new Map(), new Map()]; // tick → { a: encoded frame, c: [commands] }
    this.prev = [null, null];
    this.simTick = 0;
    this.localTick = DELAY;
    this.pendingCmds = [];
    this.outbox = [];
    for (let t = 0; t < DELAY; t++) for (const team of [0, 1]) this.frames[team].set(t, { a: null, c: [] });
    this.lastHeard = performance.now();
    this.hashes = new Map(); // tick → my state hash, checked against theirs
    this.desync = null;
  }
  /** A command from this computer (it runs on both at the next scheduled tick). */
  command(c) { this.pendingCmds.push(c); }
  /** Schedule my input up to DELAY ticks ahead of the sim. Returns how many ticks were filled (edges go in the first). */
  pump(frame, consume) {
    let n = 0;
    while (this.localTick < this.simTick + DELAY) {
      const entry = { a: encodeFrame(frame), c: n === 0 ? this.pendingCmds.splice(0) : [] };
      if (n === 0) consume?.();
      this.frames[this.me].set(this.localTick, entry);
      this.sent.set(this.localTick, [entry.a, entry.c]);
      this.outbox.push([this.localTick, entry.a, entry.c]);
      this.localTick++; n++;
      if (n === 1) frame = frame && stripEdges(frame);
    }
    if (this.outbox.length >= BATCH || this.outbox.some((o) => o[2].length)) this.flush();
    this.askIfStuck();
    return n;
  }
  flush() {
    if (!this.outbox.length) return;
    this.send({ t: 'f', fr: this.outbox.splice(0), ack: this.theirNext });
  }
  /** Stuck on a tick of theirs that never came (a lost message): ask for everything from it again. */
  askIfStuck() {
    const o = 1 - this.me;
    if (this.frames[o].has(this.simTick)) return;
    const now = this.clock();
    if (now - this.lastNeed < NEED_EVERY) return;
    this.lastNeed = now;
    this.send({ t: 'need', from: this.theirNext, ack: this.theirNext });
  }
  /** Send my frames from `from` again (they asked: some got lost), in chunks. */
  resend(from) {
    const ticks = [...this.sent.keys()].filter((t) => t >= from).sort((a, b) => a - b);
    for (let i = 0; i < ticks.length; i += RESEND_CHUNK) {
      this.send({ t: 'f', fr: ticks.slice(i, i + RESEND_CHUNK).map((t) => [t, ...this.sent.get(t)]), ack: this.theirNext });
    }
    this.resent += ticks.length;
  }
  /** They have everything of mine before `n`: stop keeping it. */
  acked(n) { for (const t of this.sent.keys()) if (t < n) this.sent.delete(t); }
  receive(msg) {
    this.lastHeard = performance.now();
    if (typeof msg.ack === 'number') this.acked(msg.ack);
    if (msg.t === 'f') {
      const o = 1 - this.me;
      for (const [tick, a, c] of msg.fr) if (tick >= this.simTick && !this.frames[o].has(tick)) this.frames[o].set(tick, { a, c: c || [] });
      while (this.theirNext < this.simTick || this.frames[o].has(this.theirNext)) this.theirNext++;
    } else if (msg.t === 'need') this.resend(msg.from);
    else if (msg.t === 'desync') this.desync ||= msg.tick;
    else if (msg.t === 'h') {
      const mine = this.hashes.get(msg.tick);
      if (mine !== undefined && mine !== msg.h && !this.desync) { this.desync = msg.tick; this.send({ t: 'desync', tick: msg.tick }); }
    }
  }
  ready() { return this.frames[0].has(this.simTick) && this.frames[1].has(this.simTick); }
  take() {
    const t = this.simTick;
    const e = [this.frames[0].get(t), this.frames[1].get(t)];
    this.frames[0].delete(t); this.frames[1].delete(t);
    const frames = [0, 1].map((team) => (this.prev[team] = decodeFrame(e[team].a, this.prev[team])));
    // Commands: home's first, then away's, each in the order sent: the same on both computers.
    const cmds = [...e[0].c.map((c) => ({ ...c, team: 0 })), ...e[1].c.map((c) => ({ ...c, team: 1 }))];
    this.simTick++;
    return { tick: t, frames, cmds, raw: [t, e[0].a, e[0].c, e[1].a, e[1].c] }; // raw: the spectator log
  }
  /** Every 2 s of game, compare a fingerprint of the game state (score, clock, ball, players): a mismatch = out of sync. */
  check(tick, h) {
    if (tick % 120) return;
    this.hashes.set(tick, h);
    if (this.hashes.size > 30) this.hashes.delete(this.hashes.keys().next().value);
    this.send({ t: 'h', tick, h });
  }
  /** Seconds since the other computer was last heard from. */
  silence() { return (performance.now() - this.lastHeard) / 1000; }
}

function stripEdges(f) {
  const g = { ...f, pressed: {}, released: {}, flick: emptyFrame().flick };
  for (const b of BUTTONS) { g.pressed[b] = false; g.released[b] = false; }
  return g;
}

/** A fingerprint of the session state for the sync check (rounded so float noise in the same order can't differ). */
export function stateHash(session) {
  const m = session.match, sim = session.sim;
  let h = 2166136261;
  const mix = (v) => { h ^= (Math.round(v * 100) | 0); h = Math.imul(h, 16777619) >>> 0; };
  mix(m.score[0]); mix(m.score[1]); mix(m.quarter); mix(m.clock); mix(m.down || 0); mix(m.yardLine || 0); mix(session.plays || 0);
  if (sim) { for (const p of sim.players) { mix(p.x); mix(p.z); mix(p.bal ?? 1); } if (sim.ball) { mix(sim.ball.x || 0); mix(sim.ball.z || 0); } }
  return h;
}

/**
 * The connection for one game: the room (relay), upgraded to a WebRTC data channel when one opens. The challenger
 * (`host`) makes the offer. `onMessage(msg)` gets everything from the other side; `send` picks the best path.
 * `relay` (games against strangers) never opens the direct channel, so neither side sees the other's IP address.
 */
export function connect(room, { host, onMessage, onPeer, relay = false }) {
  let dc = null, pc = null;
  const viaRoom = (m) => room.send(m);
  const conn = {
    direct: false,
    send: (m) => { if (dc && dc.readyState === 'open') { try { dc.send(JSON.stringify(m)); return; } catch { /* fall back */ } } viaRoom(m); },
    close: () => { try { dc?.close(); pc?.close(); } catch { /* gone */ } room.close(); },
  };
  const attach = (ch) => {
    dc = ch;
    dc.onopen = () => { conn.direct = true; };
    dc.onclose = () => { conn.direct = false; };
    dc.onmessage = (e) => { try { onMessage(clean(JSON.parse(e.data))); } catch { /* bad packet */ } };
  };
  const rtcOk = !relay && typeof RTCPeerConnection !== 'undefined' && !room.local;
  const startRtc = async () => {
    if (!rtcOk || pc) return;
    try {
      pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      pc.onicecandidate = (e) => { if (e.candidate) viaRoom({ t: 'ice', c: e.candidate.toJSON() }); };
      pc.ondatachannel = (e) => attach(e.channel);
      if (host) {
        attach(pc.createDataChannel('g27', { ordered: true }));
        await pc.setLocalDescription(await pc.createOffer());
        viaRoom({ t: 'sdp', d: pc.localDescription.toJSON() });
      }
    } catch (e) { console.warn('direct connection off:', e?.message || e); pc = null; }
  };
  room.on(async (m) => {
    if (!m) return;
    if (m.t === 'peers') { onPeer?.(m.n); if (m.n > 0 && host) startRtc(); return; }
    if (m.t === 'sdp' && rtcOk) {
      try {
        if (!pc) await startRtc();
        await pc.setRemoteDescription(m.d);
        if (m.d.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); viaRoom({ t: 'sdp', d: pc.localDescription.toJSON() }); }
      } catch (e) { console.warn('direct connection:', e?.message || e); }
      return;
    }
    if (m.t === 'ice' && pc) { try { await pc.addIceCandidate(m.c); } catch { /* late candidate */ } return; }
    onMessage(m);
  });
  return conn;
}
