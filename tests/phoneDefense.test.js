// The phone's one defense button (GO): it takes the man best placed and sends him, and the stick can stay alone.
import { describe, it, expect } from 'vitest';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { pressureOf } from '../src/data/pressure.js';
import { defenseBets } from '../src/game/audibles.js';
import { emptyFrame } from '../src/input/actions.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const pass = listOffPlays().find((p) => p.type === 'pass' && !p.trick);
const make = (seed) => {
  const sim = new PlaySim({ rng: new RNG(seed), teams, offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: pass, defPlay: listDefPlays()[0], humanTeam: 1, camDir: 1 });
  sim.snap();
  return sim;
};
const press = () => { const f = emptyFrame(); f.pressed.GO = true; return f; };

describe('phone defense button', () => {
  it('switches to a man near the ball in the air and runs him at it with the stick idle', () => {
    let tried = 0;
    for (let s = 1; s <= 40 && tried < 5; s++) {
      const sim = make(s);
      for (let i = 0; i < 600 && sim.state === 'live' && sim.ball.state !== 'air'; i++) sim.tick(STEP, emptyFrame());
      if (sim.ball.state !== 'air') continue;
      const at = sim.ball.target, far = sim.players.filter((p) => p.team === 1).sort((a, b) => Math.hypot(b.x - at.x, b.z - at.z) - Math.hypot(a.x - at.x, a.z - at.z))[0];
      sim.controlledId = far.id;
      sim.tick(STEP, press());
      const me = sim.players[sim.controlledId], d0 = Math.hypot(me.x - at.x, me.z - at.z);
      expect(me.id).not.toBe(far.id);
      expect(sim.ball.pickT.has(me.id)).toBe(true);
      for (let i = 0; i < 10 && sim.ball.state === 'air'; i++) sim.tick(STEP, emptyFrame());
      const dx = at.x - me.x, dz = at.z - me.z, d = Math.hypot(dx, dz), v = Math.hypot(me.desired.x, me.desired.z);
      if (d0 > 2 && d > 1 && me.state === 'active' && !me.engagement && sim.ball.state === 'air') { expect((dx * me.desired.x + dz * me.desired.z) / (d * v)).toBeGreaterThan(0.9); tried++; }
    }
    expect(tried).toBeGreaterThan(0);
  });

  it('keeps your man at the snap', () => {
    for (let s = 1; s <= 10; s++) {
      const sim = make(s), mine = sim.controlledId, auto = () => { const f = emptyFrame(); f.down.AUTO = true; return f; };
      for (let i = 0; i < 40 && sim.ball.state !== 'air'; i++) sim.tick(STEP, auto());
      if (sim.ball.state !== 'air') expect(sim.controlledId).toBe(mine);
    }
  });

  it('an early tap swats, it is not wasted', () => {
    for (let s = 1; s <= 40; s++) {
      const sim = make(s);
      for (let i = 0; i < 600 && sim.state === 'live' && sim.ball.state !== 'air'; i++) sim.tick(STEP, emptyFrame());
      if (sim.ball.state !== 'air' || sim.ball.T - sim.ball.t < 0.8) continue;
      sim.tick(STEP, press());
      expect(sim.ball.swatT.get(sim.controlledId)).toBeGreaterThan(sim.t);
      return;
    }
    throw new Error('no long throw found');
  });
});

describe('swat on a pad or keys', () => {
  it('does not move your man when the stick is at rest (the owner: your defender never moves by himself)', () => {
    let tried = 0;
    for (let s = 1; s <= 40 && tried < 5; s++) {
      const sim = make(s);
      for (let i = 0; i < 600 && sim.state === 'live' && sim.ball.state !== 'air'; i++) sim.tick(STEP, emptyFrame());
      const rec = sim.players[sim.ball.intended], me = sim.players[sim.controlledId];
      if (sim.ball.state !== 'air' || !rec) continue;
      Object.assign(me, { x: rec.x + 2, z: rec.z, vx: 0, vz: 0, engagement: null, state: 'active' });
      const f = emptyFrame(); f.pressed.A = true;
      sim.tick(STEP, f);
      sim.tick(STEP, emptyFrame());
      expect(Math.hypot(me.desired.x, me.desired.z)).toBe(0);
      tried++;
    }
    expect(tried).toBeGreaterThan(0);
  });
});

describe('phone defense bets', () => {
  it('always offers blitz, tight and deep, and tight is never an all-out blitz', () => {
    for (const d of listDefPlays()) {
      const bets = defenseBets(d);
      expect(bets.map((o) => o.label.split(':')[0])).toEqual(['Blitz', 'Tight', 'Deep']);
      expect(pressureOf(bets[1].play).rushers).toBeLessThanOrEqual(4);
    }
  });
});

describe('defense presses', () => {
  it('SWITCH pressed again goes on to a third man, not back', () => {
    const sim = make(1), f = () => { const x = emptyFrame(); x.pressed.B = true; return x; };
    const ids = [sim.controlledId];
    for (let i = 0; i < 3; i++) { sim.tick(STEP, f()); ids.push(sim.controlledId); }
    expect(new Set(ids).size).toBe(4);
  });
  it('one press a throw: hammering Y cannot turn an early try into a pick try', () => {
    for (let s = 1; s <= 40; s++) {
      const sim = make(s), y = () => { const x = emptyFrame(); x.pressed.Y = true; return x; };
      for (let i = 0; i < 600 && sim.state === 'live' && sim.ball.state !== 'air'; i++) sim.tick(STEP, emptyFrame());
      if (sim.ball.state !== 'air' || sim.ball.T - sim.ball.t < 0.7) continue;
      const me = sim.controlledId;
      while (sim.state === 'live' && sim.ball.state === 'air') sim.tick(STEP, y());
      expect(sim.ball.pickT.get(me)).toBe(-9);
      return;
    }
    throw new Error('no long enough throw found');
  });
});

describe('best rush move', () => {
  it('names the move with the best odds, and a different one for the counter', async () => {
    const { bestRush, RUSH_MOVES } = await import('../src/sim/blocking.js');
    const sim = make(1), d = { id: 99, ratings: {}, engagement: { b: {} } };
    sim.R = (p, k) => (p === d && k === 'blockShed' ? 99 : 70);
    expect(bestRush(sim, d)).toBe('disengage');
    sim.R = (p, k) => (p === d && k === 'agility' ? 99 : 70);
    const first = bestRush(sim, d);
    expect(Object.keys(RUSH_MOVES)).toContain(first);
    expect(bestRush(sim, d, first)).not.toBe(first);
  });
});

describe('phone: timing, not hammering', () => {
  it('RUSH before the hands are on him does not spend or win the try', () => {
    const sim = make(1), d = sim.defense().find((p) => p.pos === 'DE');
    sim.controlledId = d.id;
    for (let i = 0; i < 200 && d.engagement?.d !== d; i++) sim.tick(STEP, emptyFrame());
    d.engagement.t = 0;
    sim.tick(STEP, press());
    expect(d.engagement?.tried).toBeFalsy();
  });
  it('a thumb on the stick keeps its man, but a throw far from him hands over and waits for the thumb to lift', () => {
    for (let s = 1; s <= 60; s++) {
      const sim = make(s), hold = () => { const f = emptyFrame(); f.down.AUTO = true; f.ly = 1; return f; };
      const d = sim.defense().find((p) => p.pos === 'DE');
      sim.controlledId = d.id;
      for (let i = 0; i < 600 && sim.state === 'live' && sim.ball.state !== 'air'; i++) sim.tick(STEP, hold());
      if (sim.ball.state !== 'air' || sim.controlledId === d.id) continue;
      expect(sim._stickLock.id).toBe(sim.controlledId);
      return;
    }
    throw new Error('no throw switched the man');
  });
});

describe('phone rush: one button, two moves', () => {
  it('stick toward the passer is power, across him is speed', async () => {
    const { phoneRush } = await import('../src/sim/human.js');
    const sim = make(1), d = sim.defense().find((p) => p.pos === 'DE'), qb = sim.bySlot(0, 'QB');
    for (let i = 0; i < 200 && d.engagement?.d !== d; i++) sim.tick(STEP, emptyFrame());
    const to = Math.atan2(qb.z - d.z, qb.x - d.x), stick = (a) => ({ lx: Math.sin(a) * sim.camDir, ly: -Math.cos(a) * sim.camDir });
    expect(phoneRush(sim, d, stick(to)).kind).toBe('disengage');
    expect(phoneRush(sim, d, stick(to + Math.PI / 2)).kind).toBe('swim');
    expect(phoneRush(sim, d, { lx: 0, ly: 0 }).kind).toBe('disengage');
  });

  it('on a run the button only sheds toward the ball', async () => {
    const { phoneRush } = await import('../src/sim/human.js');
    const sim = make(1), d = sim.defense().find((p) => p.pos === 'DE'), hb = sim.offense().find((p) => p.slot !== 'QB' && ['HB', 'RB', 'WR'].includes(p.pos));
    for (let i = 0; i < 200 && d.engagement?.d !== d; i++) sim.tick(STEP, emptyFrame());
    sim.ball.carrier = hb.id; sim.ball.state = 'held';
    const across = { lx: 1, ly: 0 };
    expect(phoneRush(sim, d, across)).toEqual({ kind: 'disengage', best: false, run: true });
  });
});

describe('phone: blocked while the runner is gone', () => {
  it('hands you a free man', async () => {
    const sim = make(1), d = sim.defense().find((p) => p.pos === 'DE'), r = sim.offense().find((p) => p.slot !== 'QB' && ['HB', 'RB', 'WR'].includes(p.pos));
    for (let i = 0; i < 200 && d.engagement?.d !== d; i++) sim.tick(STEP, emptyFrame());
    const f = emptyFrame(); f.down.AUTO = true;
    sim.controlledId = d.id; sim.ball.carrier = r.id; sim.ball.state = 'held'; r.x = d.x + 8 * sim.dir; r.z = d.z; sim._ballKey = r.id; sim._had = true;
    sim.tick(STEP, f);
    expect(sim.controlledId).not.toBe(d.id);
    expect(sim.players[sim.controlledId].engagement).toBeFalsy();
  });
});
