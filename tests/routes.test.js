import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { integrate } from '../src/sim/movement.js';
import { listDefPlays, listOffPlays, playFormation, getOffPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { emptyFrame } from '../src/input/actions.js';
import { ROUTES } from '../src/data/routes.js';
import { ZONES } from '../src/ai/zones.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const CURL_COMBO = [
  'gun-doubles-back-right-slot-off-3__curls-h-quick-out', 'gun-doubles-back-right-te-right__curls-h-quick-out',
  'gun-doubles-back-left__curls-h-quick-out', 'gun-doubles-back-right-te-right-slot-off__curls-h-quick-out',
  'gun-doubles-back-left-te-right__curls-y-drag', 'gun-doubles-wing-back-right-te-right__curls-y-quick-out',
  'gun-doubles-back-right-slot-off-4__curls-h-quick-out', 'gun-empty-trips-slots-off__curls-w-quick-out',
  'gun-empty-trips-te-right-slots-off-2__curls-y-quick-out', 'gun-doubles-wing-back-right__curls-h-quick-out',
  'gun-doubles-wing-back-left-te-right-off-slot-off__curls-y-quick-out', 'gun-twins__curls-rb-quick-out',
  'gun-doubles-back-left-slots-off-3__curls-h-stick', 'gun-doubles-stack-left-close__curls-x-quick-out',
  'gun-trips-left-back-right-te-right-slots-off__curls-h-quick-out', 'gun-trips-tight__curls-y-quick-out',
  'pistol-trips-wing-2-te__curls-u-stick', 'singleback-trips-left-wing__curls-h-quick-out',
  'singleback-trips-left__curls-s-stick', 'singleback-trips-wing-te-right__curls-y-stick',
  'singleback-trips-wing__curls-u-quick-out', 'singleback-trips-te-right-slot-off__curls-h-quick-out',
  'weak-twins-te-right__curls-y-drag',
];

describe('routes and deep coverage', () => {
  it('Curls with a quick route: the CPU looks at a quick route first (curls first made it 3.5 yards a play, Dec 24)', () => {
    const late = CURL_COMBO.map(getOffPlay).filter((p) => !/^(quick|drag|swing|stick)/.test(p.routes[p.read[0]]));
    expect(late.map((p) => p.id)).toEqual([]);
  });
  it('a receiver who sits down turns back to the QB, he never just stops at the top (a curl looked like a short go)', () => {
    const bad = [];
    for (const p of listOffPlays()) for (const q of playFormation(p).players) {
      const r = ROUTES[(p.routes?.[q.s] || '').replace(/_[lr]$/, '')];
      if (r?.end !== 'settle' || q.at[0] < -3) continue; // backs sit just past the line
      const [a, b] = [r.pts.at(-2) || [0, 0], r.pts.at(-1)], up = b[0] - a[0];
      if (b[0] >= 3 && up > 0 && Math.abs(b[1] - a[1]) <= up) bad.push(`${p.id} ${q.s}`);
    }
    expect(bad).toEqual([]);
  });
  it('a planted cut turns faster than a running step, for one tick only', () => {
    const man = (cut) => ({ x: 0, z: 0, vx: 8, vz: 0, accel: 12, maxSpeed: 10, agil: 1, bulk: 0, desired: { x: 0, z: 8 }, cut });
    const a = man(1.8), b = man(0); integrate(a, STEP); integrate(b, STEP);
    expect(a.vz).toBeGreaterThan(b.vz * 1.5);
    expect(a.cut).toBe(0);
  });
  it('hardly anybody gets behind the deep man in his own zone by 2.5 s', () => {
    const ops = listOffPlays().filter((p) => p.type === 'pass' && !p.screen), defs = listDefPlays();
    let n = 0, beat = 0;
    for (let i = 0; i < 160; i++) {
      const sim = new PlaySim({ rng: new RNG(i), teams: [teams[i % 32], teams[(i + 3) % 32]], offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: ops[(i * 101) % ops.length], defPlay: defs[(i * 9) % defs.length], humanTeam: 0 });
      sim.snap();
      const f = emptyFrame();
      while (!sim.finished && sim.t < 2.5) sim.tick(STEP, f);
      if (sim.finished || sim.ballLiveRun) continue;
      for (const d of sim.players) {
        const z = d.team === 1 && ZONES[(sim.defPlay.assign?.[d.slot] || '').slice(5)];
        if (!z?.deep || d.state === 'down') continue;
        const down = sim.toLocal(d.x, d.z).down;
        for (const r of sim.players) {
          const q = sim.toLocal(r.x, r.z);
          if (r.team || r.task?.type !== 'route' || Math.abs(q.lat - z.lat) > z.r * 0.9 || q.down < 8) continue;
          n++; if (q.down > down + 0.5) beat++;
        }
      }
    }
    expect(n).toBeGreaterThan(80);
    expect(beat / n).toBeLessThan(0.06); // 17% before Dec 24
  });
  it('coverage stays home when the QB runs straight back with the ball', () => {
    const ops = listOffPlays().filter((p) => p.type === 'pass' && !p.screen), defs = listDefPlays();
    const back = { ...emptyFrame(), ly: 1, rt: 1 };
    let deep = 0;
    for (let i = 0; i < 40; i++) {
      const sim = new PlaySim({ rng: new RNG(i), teams: [teams[i % 32], teams[(i + 3) % 32]], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay: ops[(i * 101) % ops.length], defPlay: defs[(i * 31) % defs.length], humanTeam: 0 });
      sim.snap();
      const qb = sim.bySlot(0, 'QB');
      let cover = [];
      while (!sim.finished && sim.t < 5 && sim.losX - qb.x < 17) { sim.tick(STEP, back); if (sim.losX - qb.x < 10) cover = sim.players.filter((d) => d.task?.type === 'man' || ZONES[d.task?.zone]?.deep); }
      if (sim.state !== 'live' || sim.ballLiveRun) continue; // (a fumbled snap)
      if (sim.losX - qb.x > 12) deep++;
      const left = cover.filter((d) => d.task?.type === 'pursue');
      expect(left.map((d) => d.slot), sim.defPlay.id).toEqual([]);
      expect(sim.players.filter((d) => d.task?.plaster).length).toBeLessThan(4);
    }
    expect(deep).toBeGreaterThan(20);
  });
});
