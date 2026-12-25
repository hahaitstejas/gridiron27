// Keyboard + mouse: the ball goes to the spot that was clicked, to the man whose route gets him there.
import { describe, it, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { mouseTarget } from '../src/sim/human.js';
import { predictPos, flightTime, WINDUP } from '../src/sim/passing.js';
import { emptyFrame } from '../src/input/actions.js';
import { setKeymap, applyControls, keysFor, keysPref, padText, keymap, DEFAULT_KEYMAP } from '../src/input/keyboard.js';

const league = generateLeagueRosters(defaultTeams(), 2027);
/** A verticals play with the ball in the QB's hands at `t`. */
function pocket(seed, t = 1.5) {
  const sim = new PlaySim({ rng: new RNG(seed), teams: [league[0], league[1]], offIdx: 0, dir: 1, losX: -25, ballZ: 0,
    offPlay: getOffPlay('gun-doubles-back-right-te-right__verticals-h-go'), defPlay: getDefPlay('4-3-over__cover-3-sky-right'), humanTeam: 0 });
  sim.snap();
  while (sim.t < t && !sim.finished) sim.tick(STEP, emptyFrame());
  return sim;
}
const goMan = (sim) => Object.values(sim.icons).map((id) => sim.players[id]).filter((r) => r.task?.type === 'route' && r.vx > 5).sort((a, b) => Math.abs(b.z) - Math.abs(a.z))[0];
/** Where a lob thrown now meets him if he runs his route. */
function meet(sim, r) {
  const qb = sim.bySlot(0, 'QB');
  let c = r;
  for (let i = 0; i < 12; i++) c = predictPos(sim, r, WINDUP + flightTime(Math.hypot(c.x - qb.x, c.z - qb.z), 'lob', sim.R(qb, 'throwPower')));
  return c;
}
/** Click at `aim`, held for `hold` seconds, and run until the ball is in the air. */
function click(sim, aim, hold = 0.05) {
  const f = emptyFrame(); f.aim = aim;
  f.pressed.ML = true; f.down.ML = true; sim.tick(STEP, f); f.pressed.ML = false;
  for (let t = STEP; t < hold; t += STEP) sim.tick(STEP, f);
  f.down.ML = false;
  for (let i = 0; i < 40 && sim.ball.state !== 'air' && !sim.finished; i++) sim.tick(STEP, f);
  return sim.ball;
}
const live = (sim) => sim.ball.state === 'held' && !sim.finished;

describe('mouse throw', () => {
  it('leads the receiver on a go route: a click ahead of him goes there, a click on him lands behind him', () => {
    let ahead = 0, on = 0, n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const a = pocket(seed), b = pocket(seed);
      if (!live(a)) continue;
      const r = goMan(a);
      if (!r) continue;
      const spot = meet(a, r);
      const ba = click(a, spot), bb = click(b, { x: r.x, z: r.z });
      if (ba.state !== 'air' || bb.state !== 'air') continue;
      n++;
      expect(ba.intended).toBe(r.id);
      expect(ba.kind).toBe('lob');
      // How far he'd be from the ball's spot when it gets there, if he just ran his route.
      const gap = (sim, ball) => { const q = predictPos(sim, { ...sim.players[r.id], task: { ...sim.players[r.id].task, type: 'route' } }, ball.T); return Math.hypot(q.x - ball.target.x, q.z - ball.target.z); };
      ahead += gap(a, ba); on += gap(b, bb);
    }
    expect(n).toBeGreaterThan(6);
    expect(ahead / n).toBeLessThan(3.5);
    expect(on / n).toBeGreaterThan(6);
  });

  it('a held click is a bullet, out of bounds throws it away, a right click pumps', () => {
    const s = pocket(3), r = goMan(s);
    expect(click(s, predictPos(s, r, 1), 0.3).kind).toBe('bullet');
    expect(click(pocket(3), { x: 0, z: 40 }).kind).toBe('throwaway');
    const p = pocket(3), f = emptyFrame(); f.aim = { x: 0, z: 0 }; f.pressed.MR = true;
    p.tick(STEP, f);
    expect(p.events.some((e) => e.type === 'pumpFake')).toBe(true);
    expect(p.pendingThrow).toBeFalsy();
  });

  it('picks the man who gets to the spot, helps a close click and leaves a long lead alone', () => {
    const s = pocket(5), qb = s.bySlot(0, 'QB');
    for (const id of Object.values(s.icons)) {
      const r = s.players[id];
      const c = meet(s, r);
      const others = Object.values(s.icons).filter((i) => i !== id).map((i) => predictPos(s, s.players[i], 1.5));
      if (others.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 7)) continue;
      const near = mouseTarget(s, qb, { x: c.x + 0.6, z: c.z });
      expect(near.rec.id).toBe(id);
      expect(Math.hypot(near.x - c.x, near.z - c.z)).toBeLessThan(0.6);
      const far = mouseTarget(s, qb, { x: c.x + 5, z: c.z });
      expect(far.x).toBeCloseTo(c.x + 5, 5);
    }
  });

  it('same seed and inputs, same result', () => {
    const run = () => { const s = pocket(9); click(s, predictPos(s, goMan(s), 1.6)); while (!s.finished) s.tick(STEP, emptyFrame()); return JSON.stringify([s.result.yards, s.ball.target, s.players.map((p) => [p.x, p.z])]); };
    expect(run()).toBe(run());
  });
});

describe('control layouts', () => {
  it('each keeps its own bindings, and hints name the keys only with the mouse layout', () => {
    const prefs = { controls: 'mouse', keys: { KeyQ: 'A' }, mouseKeys: null };
    applyControls(prefs);
    expect(keysPref(prefs)).toBe('mouseKeys');
    expect(keysFor('A')).toEqual(['Space']);
    expect(padText('RS ↑ Bull')).toBe('R Bull');
    expect(padText('Snap with A (K)')).toBe('Snap with Space');
    prefs.controls = 'pad'; applyControls(prefs);
    expect(keymap()).toEqual({ KeyQ: 'A' });
    expect(padText('RS ↑ Bull')).toBe('RS ↑ Bull');
    setKeymap(null);
    expect(keymap()).toEqual(DEFAULT_KEYMAP);
  });
});
