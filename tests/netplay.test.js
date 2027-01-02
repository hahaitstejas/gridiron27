// Online games (UPDATE 6.0): two GameSessions fed through two Lockstep queues (frames and play-call commands, with
// random network delay) must stay identical tick for tick, whatever each side does.
import { describe, it, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession } from '../src/game/session.js';
import { listOffPlays, listDefPlays, mirrorOffPlay, getOffPlay } from '../src/data/playbook.js';
import { emptyFrame, BUTTONS } from '../src/input/actions.js';
import { Lockstep, encodeFrame, decodeFrame, stateHash } from '../src/online/netplay.js';
import { packLog, unpackLog } from '../src/ui/onlineGame.js';

const league = generateLeagueRosters(defaultTeams(), 2027);
const copyTeam = (t) => JSON.parse(JSON.stringify(t));

describe('online lockstep', () => {
  it('encodes and decodes controller frames', () => {
    const f = emptyFrame();
    f.down.A = true; f.pressed.A = true; f.released.X = true; f.lx = 0.734; f.ry = -1; f.rt = 0.5; f.flick.up = true;
    const g = decodeFrame(encodeFrame(f), null);
    expect(g.down.A && g.pressed.A && g.released.X && g.flick.up).toBe(true);
    expect(g.down.B).toBe(false);
    expect(g.lx).toBeCloseTo(0.73, 2); expect(g.ry).toBe(-1); expect(g.rt).toBe(0.5);
    expect(g.held.A).toBeCloseTo(STEP);
    expect(g.aim).toBe(null);
  });

  it('carries the mouse aim: the same value on both computers, also after the trip as text', () => {
    const f = emptyFrame();
    f.aim = { x: -12.3456, z: -0.01 }; f.pressed.ML = true; f.down.ML = true;
    const mine = decodeFrame(encodeFrame(f), null), theirs = decodeFrame(JSON.parse(JSON.stringify(encodeFrame(f))), null);
    expect(mine).toEqual(theirs);
    expect(Object.is(mine.aim.z, theirs.aim.z)).toBe(true);
    expect(mine.aim.x).toBeCloseTo(-12.3, 6);
    expect(mine.pressed.ML && mine.down.ML).toBe(true);
  });

  const play = ({ loss = 0, outage = null } = {}) => {
    const mk = () => new GameSession({ teams: [copyTeam(league[3]), copyTeam(league[9])], settings: { quarterMinutes: 2, penalties: true }, humanTeam: null, humanTeams: [0, 1], seed: 4242 });
    const S = [mk(), mk()];
    const net = new RNG(7);
    const wire = [[], []]; // messages in flight to side i: [deliverAtStep, msg]
    let step = 0;
    // A lossy network: `loss` of the messages vanish, and nothing at all gets through during `outage` [from, to) steps.
    const lost = (st) => (outage && st >= outage[0] && st < outage[1]) || (loss && net.chance(loss));
    const L = [0, 1].map((me) => new Lockstep({ me, clock: () => step * 1000 * STEP,
      send: (m) => { if (!lost(step)) wire[1 - me].push([step + 1 + net.int(0, 9), JSON.parse(JSON.stringify(m))]); } }));
    const pick = [new RNG(1), new RNG(2)];
    let ticks = 0, mismatches = 0, calls = 0, mouseThrows = 0;
    const hostLog = []; // what the host streams to spectators
    const blocked = (s, t) => s.needsCallFrom(t) || s.waitingForOffense(t);
    for (step = 0; step < 9000 && ticks < 6000; step++) {
      for (const me of [0, 1]) {
        // Deliver what has arrived.
        wire[me] = wire[me].filter(([at, m]) => { if (at <= step) { L[me].receive(m); return false; } return true; });
        const s = S[me], ls = L[me], r = pick[me];
        // This side's player: calls a play when asked (a command), else mashes buttons and the stick.
        if (s.state !== 'playcall') ls.called = false; // a dead-ball flag can reopen the call without a new play
        if (s.state === 'playcall' && s.needsCallFrom(me) && !ls.pendingCmds.length && !ls.called) {
          const off = me === s.offTeam;
          let play;
          if (s.match.phase === 'kickoff') play = getOffPlay('st_kickoff');
          else if (off && s.match.phase === 'scrimmage' && s.match.down === 4) play = getOffPlay('st_punt');
          else { const list = off ? listOffPlays() : listDefPlays(); play = list[r.int(0, list.length - 1)]; if (off && r.chance(0.3)) play = mirrorOffPlay(play); }
          ls.command({ c: 'call', play: { id: play.id.replace(/__flip$/, ''), flip: !!play.flipped, side: off ? 'offense' : 'defense' } });
          ls.called = true;
          calls++;
        }
        const f = emptyFrame();
        if (r.chance(0.08)) { const b = BUTTONS[r.int(0, 5)]; f.pressed[b] = true; f.down[b] = true; }
        f.lx = r.range(-1, 1); f.ly = r.range(-1, 1);
        // The mouse passer: clicks at some spot down the field while he has the ball.
        const sim = s.sim;
        if (sim?.state === 'live' && s.offTeam === me && !sim.passThrown) {
          for (const b of BUTTONS) f.pressed[b] = f.down[b] = false; // (a mashed receiver button would throw first, also during a shotgun snap)
          if (sim.ball.state === 'held') {
            f.aim = { x: sim.losX + sim.dir * r.range(2, 25), z: r.range(-24, 24) };
            if (sim.t > 0.8 && r.chance(0.1)) f.pressed.ML = true;
          }
        }
        ls.pump(f);
      }
      // Each side runs whatever ticks it can.
      for (const me of [0, 1]) {
        const s = S[me], ls = L[me];
        let n = 0;
        while (ls.ready() && n++ < 3) {
          const { tick, frames, cmds, raw } = ls.take();
          if (me === 0) hostLog.push(raw);
          for (const c of cmds) {
            if (c.c !== 'call') continue;
            let base = c.play.side === 'offense' ? listOffPlays(true).find((p) => p.id === c.play.id) : listDefPlays(true).find((p) => p.id === c.play.id);
            if (c.play.flip) base = mirrorOffPlay(base);
            s.humanChooseFor(c.team, base);
          }
          s.tick(STEP, { perTeam: true, 0: blocked(s, 0) ? null : frames[0], 1: blocked(s, 1) ? null : frames[1] });
          if (me === 0 && s.sim?.pendingThrow?.aim) mouseThrows++; // ticks of windup on a clicked throw
          s.events.length = 0;
          if (me === 0) ticks++;
          (ls.h ||= []).push(stateHash(s));
        }
      }
    }
    const n = Math.min(L[0].h.length, L[1].h.length);
    if (process.env.NETDBG) console.log({ n, calls, plays: S[0].plays, score: S[0].match.score, q: S[0].match.quarter, clock: S[0].match.clock, state: S[0].state });
    for (let i = 0; i < n; i++) if (L[0].h[i] !== L[1].h[i]) mismatches++;
    return { n, calls, mismatches, mouseThrows, S, L, hostLog, mk };
  };

  it('two computers stay in sync through play calls, snaps and live plays', () => {
    const { n, calls, mismatches, mouseThrows, S } = play();
    expect(n).toBeGreaterThan(2000);
    expect(calls).toBeGreaterThan(3); // a floor for coverage: how many fit in the window depends on how long plays run
    expect(S[0].plays).toBeGreaterThan(2);
    expect(mismatches).toBe(0);
    expect(mouseThrows).toBeGreaterThan(0);
    expect(S[0].match.score).toEqual(S[1].match.score);
  }, 600000);

  it('a spectator replays the host log (packed into messages) into the same game', () => {
    const { n, L, hostLog, mk, S } = play();
    const msgs = [];
    for (let i = 0; i < hostLog.length; i += 37) msgs.push(JSON.parse(JSON.stringify(packLog(hostLog.slice(i, i + 37)))));
    const log = new Map();
    for (const m of msgs) for (const e of unpackLog(m)) log.set(e[0], e);
    const W = mk(), prev = [null, null], h = [];
    const blocked = (t) => W.needsCallFrom(t) || W.waitingForOffense(t);
    for (let t = 0; log.has(t); t++) {
      const [, a0, c0, a1, c1] = log.get(t);
      const frames = [decodeFrame(a0, prev[0]), decodeFrame(a1, prev[1])];
      prev[0] = frames[0]; prev[1] = frames[1];
      for (const c of [...c0.map((x) => ({ ...x, team: 0 })), ...c1.map((x) => ({ ...x, team: 1 }))]) {
        if (c.c !== 'call') continue;
        let base = c.play.side === 'offense' ? listOffPlays(true).find((p) => p.id === c.play.id) : listDefPlays(true).find((p) => p.id === c.play.id);
        if (c.play.flip) base = mirrorOffPlay(base);
        W.humanChooseFor(c.team, base);
      }
      W.tick(STEP, { perTeam: true, 0: blocked(0) ? null : frames[0], 1: blocked(1) ? null : frames[1] });
      W.events.length = 0;
      h.push(stateHash(W));
    }
    expect(h.length).toBeGreaterThan(2000);
    let bad = 0;
    for (let i = 0; i < Math.min(h.length, L[0].h.length); i++) if (h[i] !== L[0].h[i]) bad++;
    expect(bad).toBe(0);
    expect(W.match.score).toEqual(S[0].match.score);
    expect(JSON.stringify(msgs).length).toBeLessThan(JSON.stringify(hostLog).length); // packing helps
  }, 600000);

  it('recovers from lost messages and a 3-second dropout (re-sends) and stays in sync', () => {
    const { n, mismatches, S, L } = play({ loss: 0.15, outage: [3000, 3180] });
    if (process.env.NETDBG) console.log({ n, resent: L.map((l) => l.resent), kept: L.map((l) => l.sent.size) });
    expect(n).toBeGreaterThan(1500); // without re-sends the first lost message stalls it for good (a few hundred ticks)
    expect(mismatches).toBe(0);
    expect(S[0].match.score).toEqual(S[1].match.score);
    expect(L[0].resent + L[1].resent).toBeGreaterThan(0);
    expect(Math.max(L[0].sent.size, L[1].sent.size)).toBeLessThan(400); // acks keep the history short
  }, 600000);
});
