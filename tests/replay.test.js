import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays, getOffPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { ReplayRecorder, ReplayPlayer } from '../src/replay/replay.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);

describe('instant replay', () => {
  it('keeps who is hanging on or blocking whom, and the ball arm', () => {
    const sim = new PlaySim({ rng: new RNG(4), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: listOffPlays()[0], defPlay: listDefPlays()[0], humanTeam: null });
    const [c, d] = [sim.players[3], sim.players[14]];
    Object.assign(c, { ballArm: -1, protect: true, wrap: { by: d.id, t: 0.5, side: -0.4, off: { f: -0.5, s: -0.4 }, grips: [{ id: d.id, off: { f: -0.5, s: -0.4 } }] } });
    d.wrapOn = 3;
    Object.assign(sim.players[8], { toeTap: true, bodyCatch: true, oneHandArm: 0 });
    const e = { b: sim.players[5], d: sim.players[16], bal: -4, t: 0.7, mode: 'pass', helpers: [sim.players[6]] };
    for (const i of [5, 16, 6]) sim.players[i].engagement = e;
    const rec = new ReplayRecorder(); rec.capture(sim);
    const g = new ReplayPlayer(rec.take()).ghost.players;
    expect(g[14].wrapOn).toBe(3);
    expect(g[3].ballArm).toBe(-1);
    expect(g[3].protect).toBe(true);
    expect(g[8]).toMatchObject({ toeTap: true, bodyCatch: true, oneHandArm: 0 });
    expect(g[3]).toMatchObject({ toeTap: false, oneHandArm: -1 });
    expect(g[3].wrap.t).toBeCloseTo(0.5);
    expect(g[3].wrap.off.f).toBeCloseTo(-0.5);
    expect(g[3].wrap.grips[0].off.s).toBeCloseTo(-0.4);
    expect(g[5].engagement).toBe(g[16].engagement);
    expect(g[6].engagement.helpers).toEqual([g[6]]);
    expect(g[5].engagement).toMatchObject({ bal: -4, mode: 'pass' });
  });

  it('records a play and plays it back frame-exact', () => {
    const sim = new PlaySim({ rng: new RNG(4), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: listOffPlays()[0], defPlay: listDefPlays()[0], humanTeam: null });
    const rec = new ReplayRecorder();
    sim.snap();
    rec.capture(sim);
    const snapshots = [];
    let n = 0;
    while (!sim.finished && n < 4000) {
      sim.tick(STEP, null); rec.capture(sim); n++;
      if (n === 90) snapshots.push({ x: sim.players[3].x, z: sim.players[3].z, bx: sim.ball.x, anim: sim.players[3].anim });
    }
    const r = rec.take();
    expect(r.frames.length).toBe(n + 1);
    expect(r.duration).toBeCloseTo(n * STEP, 6);
    const pl = new ReplayPlayer(r);
    const alpha = pl.seek(90 * STEP - 1e-9); // frame 89 -> 90, alpha ~1
    expect(alpha).toBeGreaterThan(0.99);
    const g = pl.ghost.players[3];
    expect(g.x).toBeCloseTo(snapshots[0].x, 3);
    expect(g.z).toBeCloseTo(snapshots[0].z, 3);
    expect(g.anim).toBe(snapshots[0].anim);
    expect(pl.ghost.ball.x).toBeCloseTo(snapshots[0].bx, 3);
    pl.seek(1e9);
    expect(pl.t).toBeCloseTo(r.duration, 6);
    expect(pl.ballPath().length).toBe(Math.ceil(r.frames.length / 6));
    const ct = pl.catchTime(); expect(ct === null || (ct > 0 && ct <= r.duration)).toBe(true); // the next test checks a real catch
  });

  it('finds the moment of a catch (auto replay freeze frame)', () => {
    let found = null;
    for (let seed = 1; seed < 30 && found === null; seed++) {
      const sim = new PlaySim({ rng: new RNG(seed), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: getOffPlay('gun-doubles-back-right-te-right__mesh-z-out'), defPlay: listDefPlays()[0], humanTeam: null });
      const rec = new ReplayRecorder();
      sim.snap(); rec.capture(sim);
      for (let n = 0; !sim.finished && n < 4000; n++) { sim.tick(STEP, null); rec.capture(sim); }
      const pl = new ReplayPlayer(rec.take()), ct = pl.catchTime();
      if (ct !== null) { found = ct; pl.seek(ct); expect(pl.ghost.ball.state).toBe('held'); pl.seek(ct - 2 * STEP); expect(pl.ghost.ball.state).toBe('air'); }
    }
    expect(found).not.toBe(null);
  });

  it('the replay ghost offers every sim method the render code calls', async () => {
    const fs = await import('fs');
    const used = new Set();
    for (const f of fs.readdirSync('src/render')) {
      for (const m of fs.readFileSync(`src/render/${f}`, 'utf8').matchAll(/\bsim\.([a-zA-Z]+)\(/g)) used.add(m[1]);
    }
    const sim = new PlaySim({ rng: new RNG(1), teams: [teams[0], teams[1]], offIdx: 0, dir: -1, losX: 10, ballZ: 2, offPlay: listOffPlays()[0], defPlay: listDefPlays()[0], humanTeam: null });
    const rec = new ReplayRecorder();
    sim.snap(); rec.capture(sim); sim.tick(STEP, null); rec.capture(sim);
    const g = new ReplayPlayer(rec.take()).ghost;
    for (const name of used) expect(typeof g[name], `ghost.${name}`).toBe('function');
    expect(g.toLocal(4, 2)).toEqual(sim.toLocal(4, 2));
  });

  it('keeps the ball flight (target, intended, time to the catch) for replays', () => {
    const pass = listOffPlays().find((p) => !p.run && p.routes);
    let found = false;
    for (let seed = 1; seed < 12 && !found; seed++) {
      const sim = new PlaySim({ rng: new RNG(seed), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: pass, defPlay: listDefPlays()[0], humanTeam: null });
      const rec = new ReplayRecorder();
      sim.snap(); rec.capture(sim);
      let n = 0, at = -1, want = null;
      while (!sim.finished && n < 4000) {
        sim.tick(STEP, null); rec.capture(sim); n++;
        const b = sim.ball;
        if (at < 0 && b.state === 'air' && b.target && b.t > 0.2) { at = n; want = { tx: b.target.x, tz: b.target.z, i: b.intended, T: b.T, t: b.t, kind: b.kind }; }
      }
      if (at < 0) continue;
      const pl = new ReplayPlayer(rec.take());
      pl.seek(at * STEP - 1e-9);
      const B = pl.ghost.ball;
      expect(B.target.x).toBeCloseTo(want.tx, 3);
      expect(B.target.z).toBeCloseTo(want.tz, 3);
      expect(B.intended).toBe(want.i);
      expect(B.T).toBeCloseTo(want.T, 4);
      expect(B.t).toBeCloseTo(want.t, 4);
      expect(B.kind).toBe(want.kind);
      expect(B.resolved).toBe(false);
      found = true;
    }
    expect(found).toBe(true);
  });
});
