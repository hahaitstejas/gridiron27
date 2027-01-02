#!/usr/bin/env node
// One runner (a scripted human), one CPU tackler, nobody else: how often the runner gets by. Every rating 75, Pro.
//   node tools/openfield.mjs [--n 400]
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { difficultyConfig } from '../src/ai/difficulty.js';
import { PlaySim } from '../src/sim/play.js';
import { startMove } from '../src/sim/tackling.js';

const teams = generateLeagueRosters(defaultTeams(), 7);
const offPlay = listOffPlays().find((p) => p.type === 'run'), defPlay = listDefPlays()[0];
const input = () => ({ lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, down: {}, pressed: {}, released: {}, held: {}, flick: {} });

/** plan = { move: 'juke' | 'turn' | 'spin' | 'stiff' | 'truck' | 'hurdle' | null, at: yards away when he does it, dive: the tackler leaves his feet at 3 yd }. True = he got by. */
export function rep(plan, seed) {
  const sim = new PlaySim({ rng: new RNG(seed), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -30, ballZ: 0, offPlay, defPlay, humanTeam: 0, difficulty: difficultyConfig('pro', 0) });
  sim.snap();
  for (const p of sim.players) Object.assign(p, { state: 'down', downT: 1e9, x: -45, z: (p.id - 11) * 2, vx: 0, vz: 0, engagement: null });
  const c = sim.offense().find((p) => p.slot === 'HB' || p.slot === 'RB') || sim.offense()[0], d = sim.defense()[0], r = new RNG(seed + 5000);
  for (const p of [c, d]) { p.r = { ...p.r }; for (const k of Object.keys(p.r)) p.r[k] = 75; Object.assign(p, { bulk: 0.25, height: 2, traits: [], maxSpeed: 8.9, accel: 11.25, agil: 1.15, energy: 1, state: 'active' }); }
  Object.assign(c, { x: -20, z: 0, vx: 7.5, vz: 0, facing: 0, task: { type: 'carrier' } });
  Object.assign(d, { x: -9, z: (r.next() - 0.5) * 4, vx: -3, vz: 0, facing: Math.PI, task: { type: 'pursue', at: 0 } });
  Object.assign(sim.ball, { state: 'held', carrier: c.id }); sim.ballLiveRun = true;
  sim.controlledId = c.id; sim.humanTeams = [0]; sim.lockId = -1;
  const side = r.next() < 0.5 ? 1 : -1; let done = -1;
  let dove = false;
  for (let i = 0; i < 360; i++) {
    const inp = input(), dist = Math.hypot(d.x - c.x, d.z - c.z);
    inp.ly = -1; inp.rt = 1;
    if (plan.dive && !dove && dist < 3) { dove = true; d.facing = Math.atan2(c.z - d.z, c.x + c.vx * 0.15 - d.x); startMove(sim, d, 'tackle_dive'); }
    if (plan.move && done < 0 && dist < plan.at) {
      done = i;
      if (plan.move === 'dead') inp.flick.down = true;
      if (plan.move === 'juke') inp.flick[side > 0 ? 'right' : 'left'] = true;
      if (plan.move === 'spin') inp.flick.spinR = true;
      if (plan.move === 'truck') inp.flick.up = true;
      if (plan.move === 'stiff') inp.pressed.A = true;
      if (plan.move === 'hurdle') inp.pressed.Y = true;
    }
    if (plan.move === 'turn' && done >= 0 && i - done < 24) { inp.lx = side; inp.ly = -0.5; }
    sim.tick(STEP, inp);
    if (sim.state !== 'live' || c.state === 'down' || c.state === 'tackled') return false;
    if (c.x > d.x + 4 && !c.wrap) return true;
  }
  return !c.wrap;
}

if (process.argv[1]?.endsWith('openfield.mjs')) {
  const i = process.argv.indexOf('--n'), n = i > 0 ? +process.argv[i + 1] : 400;
  for (const [name, plan] of Object.entries({ 'runs straight at him': {}, 'plain turn at 2 yd': { move: 'turn', at: 2 }, 'juke at 1.5 yd': { move: 'juke', at: 1.5 }, 'juke at 2 yd': { move: 'juke', at: 2 },
    'juke at 3 yd': { move: 'juke', at: 3 }, 'juke at 3.5 yd': { move: 'juke', at: 3.5 }, 'juke at 5 yd': { move: 'juke', at: 5 }, 'dead leg at 2 yd': { move: 'dead', at: 2 }, 'dead leg at 3 yd': { move: 'dead', at: 3 }, 'dead leg at 4 yd': { move: 'dead', at: 4 }, 'spin at 1.5 yd': { move: 'spin', at: 1.5 }, 'truck at 1.5 yd': { move: 'truck', at: 1.5 }, 'stiff arm at 1.5 yd': { move: 'stiff', at: 1.5 },
    'stiff arm at 6 yd': { move: 'stiff', at: 6 }, 'diver, no move': { dive: true }, 'diver, hurdle at 3.5 yd': { move: 'hurdle', at: 3.5, dive: true }, 'diver, hurdle at 1.5 yd': { move: 'hurdle', at: 1.5, dive: true } })) {
    let w = 0; for (let k = 0; k < n; k++) if (rep(plan, 100 + k)) w++;
    console.log(`${name.padEnd(24)}${Math.round((100 * w) / n)}% gets by`);
  }
}
