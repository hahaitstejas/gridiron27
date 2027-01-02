// The contact rules (sim/contact.js): the bodies decide the hit. Fixed two / three man scenes, no game around them.
import { rep } from '../tools/openfield.mjs';
import { describe, it, expect } from 'vitest';
import { readHit, feetAt } from '../src/sim/contact.js';
import { GOAL_X, HALF_WIDTH } from '../src/core/constants.js';
import { makeScene, SCENARIOS, DOWN_MEN } from '../tools/contact-scenes.js';
import { steerRound } from '../src/sim/movement.js';
import { rep } from '../tools/openfield.mjs';

const T = (at, speed, more) => ({ at, speed, dist: 2, bulk: 0.35, ...more });
/** One hit read at contact, aim error off. */
function hit(t, runner = {}, m = {}) {
  const { sim, c, ds: [d] } = makeScene({ tacklers: [T(t.at ?? 0, t.speed ?? 6, t)] }, 1);
  const a = ((t.at ?? 0) * Math.PI) / 180, sp = t.speed ?? 6;
  Object.assign(d, { x: Math.cos(a), z: Math.sin(a) + (t.off || 0), vx: -Math.cos(a) * sp, vz: -Math.sin(a) * sp, facing: a + Math.PI });
  Object.assign(c, { vx: 4, stride: 0 }, runner); Object.assign(d.r, t.r || {});
  sim.rng.gauss = () => 0;
  return readHit(sim, d, c, m);
}
const play = (sc, seed) => {
  const { sim, c, ds, step } = makeScene(sc, seed), log = [];
  for (let i = 0; i < 200 && sim.state === 'live'; i++) { step(); log.push(c.x, c.z, c.wrap?.grips?.length || 0); }
  return { log, c, ds, sim };
};

describe('contact rules', () => {
  it('heavier, faster and squarer each hit harder', () => {
    expect(hit({ bulk: 0.9 }).dv).toBeGreaterThan(hit({ bulk: 0.1 }).dv);
    expect(hit({ speed: 9 }).dv).toBeGreaterThan(hit({ speed: 3 }).dv);
    expect(hit({}, { bulk: 0.9 }).cost).toBeLessThan(hit({}, { bulk: 0.1 }).cost);
    const square = hit({}), glance = hit({ off: 0.8 });
    expect(square.cost).toBeGreaterThan(glance.cost); expect(square.grip).toBeGreaterThan(glance.grip);
  });
  it('left and right are mirror images', () => {
    const l = hit({ at: 60 }), r = hit({ at: -60 });
    for (const k of ['dv', 'cost', 'grip', 'solid']) expect(l[k]).toBeCloseTo(r[k], 6);
  });
  it('a foot under him and sure hands count', () => {
    expect(hit({}, { stride: 0.8 }).cost).toBeGreaterThan(hit({}, { stride: 0.1 }).cost);
    expect(hit({ r: { tackling: 95 } }).grip).toBeGreaterThan(hit({ r: { tackling: 55 } }).grip);
  });
  it('same seed, same result', () => {
    for (const n of ['head-on', 'two, both sides']) expect(play(SCENARIOS[n], 5).log).toEqual(play(SCENARIOS[n], 5).log);
  });
  it('a harder meeting is reported as a harder contact (sound, buzz, camera)', () => {
    const force = (speed) => {
      const { sim, step } = makeScene({ tacklers: [T(0, speed)] }, 3);
      for (let i = 0; i < 200 && sim.state === 'live'; i++) { step(); const e = sim.events.find((x) => x.type === 'contact'); if (e) return e.force; }
      return 0;
    };
    expect(force(3)).toBeGreaterThan(0); expect(force(9)).toBeGreaterThan(force(3)); expect(force(9)).toBeLessThanOrEqual(1.2);
  });
  it('losing one of two grips does not free him', () => {
    let seen = 0;
    for (let s = 1; s < 60 && !seen; s++) {
      const { sim, c, step } = makeScene(SCENARIOS['two, both sides'], s);
      for (let i = 0; i < 200 && sim.state === 'live'; i++) {
        step();
        if (c.wrap?.grips?.length === 2) {
          c.wrap.grips[0].grip = 0.01; c.bal = 1; c.wrap.grips[1].grip = 0.8; step(); seen = 1;
          expect(c.wrap?.grips.length).toBe(1);
          break;
        }
      }
    }
    expect(seen).toBe(1);
  });
  it('a cut beats a tackler who has committed, not one still a few yards off', () => {
    const wins = (plan) => { let w = 0; for (let k = 0; k < 150; k++) if (rep(plan, 100 + k)) w++; return w / 150; };
    const close = wins({ move: 'juke', at: 2 });
    expect(close).toBeGreaterThan(0.25); expect(close).toBeLessThan(0.6);
    expect(wins({ move: 'juke', at: 3 })).toBeLessThan(close); // he sees the plant foot and waits (this was 56% before Dec 23)
    expect(wins({ move: 'juke', at: 5 })).toBeLessThan(0.2);
    expect(wins({ move: 'turn', at: 2 })).toBeLessThan(0.35);
  });
});

describe('men on the turf', () => {
  const run = (name) => {
    const { sim, c, ds: [d], step } = makeScene(DOWN_MEN[name], 1), path = [];
    let near = 9, slow = 9;
    for (let i = 0; i < 150 && c.x < 8; i++) {
      step();
      const t = Math.max(0.45, Math.min(1.1, (c.z - d.z) * Math.sin(d.lie) + (c.x - d.x) * Math.cos(d.lie))); // his trunk
      near = Math.min(near, Math.hypot(c.x - d.x - Math.cos(d.lie) * t, c.z - d.z - Math.sin(d.lie) * t));
      slow = Math.min(slow, Math.hypot(c.vx, c.vz)); path.push(c.x, c.z);
    }
    return { near, slow, path, c, sim };
  };
  it('a runner goes round a trunk, and gets past it', () => {
    const r = run('into his trunk');
    expect(r.near).toBeGreaterThan(0.35); expect(r.c.x).toBeGreaterThan(7);
    expect(run('into his trunk').path).toEqual(r.path); // same every time
  });
  it('legs he steps over: straight on, a step slower', () => {
    const r = run('over his legs');
    expect(Math.abs(r.c.z)).toBeLessThan(0.3); expect(r.slow).toBeLessThan(6.6); expect(r.slow).toBeGreaterThan(2); expect(r.c.bal).toBeLessThan(1.01);
  });
  it('a CPU man bends his run round a body he can see', () => {
    const p = { x: 0, z: 0, desired: { x: 7, z: 0 } }, q = { state: 'down', animT: 1, x: 3, z: -0.75, lie: Math.PI / 2, vx: 0, vz: 0, facing: 0 };
    steerRound(p, [p, q]);
    expect(Math.abs(p.desired.z)).toBeGreaterThan(0.5); expect(Math.hypot(p.desired.x, p.desired.z)).toBeCloseTo(7, 6);
    const clear = { x: 0, z: 3, desired: { x: 7, z: 0 } }; steerRound(clear, [clear, q]);
    expect(clear.desired.z).toBe(0);
  });
});

describe('the sideline', () => {
  const run = (o) => ({ id: 1, x: 0, z: 0, vx: 7, vz: 0, facing: 0, stride: 0, ...o }); // facing +x: his right foot is on the -z side
  it('only a shoe that is down on the white is out', () => {
    const z = HALF_WIDTH - 0.1; // the line on his left: left foot over it, right foot inside
    expect(feetAt(run({ z, stride: 0.1 }))).toBe('out'); // even step = left foot down
    expect(feetAt(run({ z, stride: 1.1 }))).toBe('in'); // odd = right
    expect(feetAt(run({ z: z + 0.1, stride: 0.9 }))).toBe(null); // between steps, both in the air
    expect(feetAt(run({ z: -z, stride: 1.1 }))).toBe('out'); // the other sideline: the right foot
    expect(feetAt(run({ z, vx: 0, stride: 1.1 }))).toBe('out'); // standing: both are down
    expect(feetAt(run({ z: HALF_WIDTH - 0.3, stride: 0.1 }))).toBe('in');
  });
  const play1 = (o) => { // one tick of the rules with the runner put there
    const { sim, c } = makeScene({ tacklers: [T(180, 1, { dist: 30 })] }, 1);
    Object.assign(c, { x: 10, task: { type: 'carrier' }, stride: 0.1 }, o);
    sim.checkRules(); return { sim, c };
  };
  it('a tiptoeing runner plays on, a diving one is out when he lands, where the ball left the field', () => {
    expect(play1({ z: HALF_WIDTH - 0.1, stride: 1.1 }).sim.state).toBe('live');
    expect(play1({ z: HALF_WIDTH - 0.1 }).sim.result.outOfBounds).toBe(true);
    const { sim, c } = play1({ z: HALF_WIDTH + 0.5, move: { type: 'dive', t: 0.1 } });
    expect(sim.state).toBe('live');
    const spot = sim.carrierBallPos(c).x;
    c.x += 1; c.state = 'tackled'; c.move = null; sim.checkRules();
    expect(sim.result.outOfBounds).toBe(true); expect(sim.result.spotX).toBeCloseTo(spot, 6);
  });
  it('a ball that crosses the goal line outside the pylon is no touchdown', () => {
    const at = (z) => play1({ x: GOAL_X + 0.2, z, move: { type: 'dive', t: 0.1 } }).sim.result?.reason;
    expect(at(HALF_WIDTH - 0.5)).toBe('td'); expect(at(HALF_WIDTH + 0.6)).toBeUndefined();
  });
});

it('a person has to time the stiff arm and the hurdle', () => {
  const wins = (plan) => Array.from({ length: 60 }, (_, k) => rep(plan, 100 + k)).filter(Boolean).length;
  expect(wins({ move: 'stiff', at: 2 })).toBeGreaterThan(wins({ move: 'stiff', at: 6 }) + 12);
  expect(wins({ move: 'hurdle', at: 3.5, dive: true })).toBeGreaterThan(50);
  expect(wins({ move: 'hurdle', at: 1.5, dive: true })).toBeLessThan(10);
});
