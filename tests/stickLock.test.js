// After a throw the left stick leaves the receiver alone until he has the ball, or until A / X is pressed with the ball in the air.
import { describe, it, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';

const league = generateLeagueRosters(defaultTeams(), 2027);
/** Throw at 1.2 s; `stick(sim, i)` gives the input i ticks after the button is let go. Returns the receiver's path until the ball is down. */
function thrown(stick) {
  const sim = new PlaySim({ rng: new RNG(5), teams: [league[0], league[1]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
    offPlay: getOffPlay('gun-doubles-back-right-te-right__verticals-h-go'), defPlay: getDefPlay('4-3-over__cover-3-sky-right'), humanTeam: 0 });
  sim.snap();
  while (sim.t < 1.2) sim.tick(STEP, emptyFrame());
  const btn = Object.keys(sim.icons).find((b) => sim.players[sim.icons[b]].slot === 'X'), rec = sim.players[sim.icons[btn]], f = emptyFrame();
  f.pressed[btn] = true; f.down[btn] = true; sim.tick(STEP, f);
  while (sim.controlledId !== rec.id) sim.tick(STEP, emptyFrame());
  const path = [];
  for (let i = 0; i < 300 && (!sim.passThrown || sim.ball.state === 'air'); i++) {
    sim.tick(STEP, { ...emptyFrame(), ...stick(sim.ball.state === 'air' ? sim.ball.t : -1) });
    if (!sim.passThrown || sim.ball.state === 'air') path.push([rec.x, rec.z]); // from the tick it is caught or down the stick is his
  }
  expect(sim.passThrown).toBe(true);
  return { sim, rec, path };
}
const press = (k) => ({ ...emptyFrame().pressed, [k]: true });
const off = (a, b) => Math.max(...a.path.map(([x, z], i) => Math.hypot(x - (b.path[i] ?? [x, z])[0], z - (b.path[i] ?? [x, z])[1])));

describe('the stick after a throw', () => {
  const still = thrown(() => ({}));
  it('never moves the receiver, whether held or wiggled', () => {
    expect(off(thrown(() => ({ lx: 1, rt: 1 })), still)).toBe(0);
    expect(off(thrown((t) => ({ lx: Math.sin(t * 20), ly: Math.cos(t * 20) })), still)).toBe(0);
    expect(off(thrown((t) => ({ lx: 1, pressed: t > 0.3 && t < 0.32 ? press('Y') : {} })), still)).toBe(0);
  });
  for (const k of ['A', 'X']) it(`${k} hands him over: a new push steers him, one still held from before does not`, () => {
    let done = false;
    const once = (t) => { if (done || t < 0.2) return {}; done = true; return press(k); };
    const held = thrown((t) => ({ lx: 1, pressed: once(t) }));
    expect(done).toBe(true);
    expect(off(held, still)).toBe(0);
    done = false;
    expect(off(thrown((t) => { const pressed = once(t); return { lx: t > 0.35 ? 1 : 0, pressed }; }), still)).toBeGreaterThan(1);
  });
  it('is his again the moment he has the ball', () => {
    const { sim, rec } = thrown(() => ({ lx: 1 }));
    if (sim.ball.carrier !== rec.id) { sim.ball.state = 'held'; sim.ball.carrier = rec.id; }
    sim.tick(STEP, { ...emptyFrame(), lx: 1 });
    expect(rec.userActive).toBe(true);
  });
});
