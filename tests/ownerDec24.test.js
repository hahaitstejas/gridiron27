// The owner's play test of Dec 24: switch stick, a walked-up defender stays, the defense's call clock, a high field goal isn't a longer one.
import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { GameSession } from '../src/game/session.js';
import { PlaySim } from '../src/sim/play.js';
import { fgPreview } from '../src/sim/kicking.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
const IDLE = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, down: {}, pressed: {}, released: {}, held: {}, flick: {} };
const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
function atLine(until = 'presnap') {
  const s = new GameSession({ teams, settings: { quarterMinutes: 5, penalties: false }, humanTeam: 0, seed: 4 });
  s.match.newPossession(1, 40, 0); s.enterPlaycall();
  s.choice.off = getOffPlay('gun-doubles-back-right-te-right__mesh-z-out'); s.choice.def = getDefPlay('4-3-over__cover-3-sky-right');
  for (let i = 0; i < 2000 && s.state !== until; i++) s.tick(1 / 60, null);
  return s;
}

describe('owner play test, Dec 24', () => {
  it('switch stick: a flick takes over the coverage man that way, and only before the throw', () => {
    const s = atLine('live'), sim = s.sim;
    for (let i = 0; i < 30; i++) s.tick(1 / 60, IDLE);
    sim.controlledId = sim.bySlot(0, 'MLB').id;
    const from = sim.players[sim.controlledId];
    s.tick(1 / 60, { ...IDLE, flick: { right: true } });
    const to = sim.players[sim.controlledId];
    expect(to.id).not.toBe(from.id); expect(to.team).toBe(0);
    expect((to.z - from.z) * sim.camDir).toBeGreaterThan(0);
    sim.passThrown = true;
    s.tick(1 / 60, { ...IDLE, flick: { left: true } });
    expect(sim.controlledId).toBe(to.id);
  });
  it('a defender you walked to the line stays there when a play changes at the line', () => {
    const s = atLine(); const p = s.sim.players[s.sim.controlledId];
    for (let i = 0; i < 90; i++) s.sim.presnapMove({ ...IDLE, ly: 1, lx: 0.5 }, 1 / 60);
    const at = { x: p.x, z: p.z, rid: p.rid }; s.rebuildPresnap();
    const q = s.sim.players[s.sim.controlledId];
    expect(q.rid).toBe(at.rid); expect(q.userMoved).toBe(true);
    expect(Math.hypot(q.x - at.x, q.z - at.z)).toBeLessThan(0.01);
  });
  it('against a CPU offense the defense has to call in time, with the clock running', () => {
    const s = new GameSession({ teams, settings: { quarterMinutes: 5, penalties: false }, humanTeam: 0, seed: 4 });
    s.match.newPossession(1, 40, 0); s.enterPlaycall(); s.match.clockRunning = true; s.match.playClock = 40;
    let last = s.match.playClock, frozen = 0, t = 0;
    for (; t < 40 && s.state === 'playcall'; t += 1 / 60) { s.tick(1 / 60, null); if (s.state === 'playcall') { if (s.match.playClock >= last) frozen++; last = s.match.playClock; } }
    expect(s.state).toBe('presnap'); expect(t).toBeLessThan(21); expect(frozen).toBeLessThan(5);
  });
  it('kicking a field goal higher does not make it carry farther', () => {
    const sim = new PlaySim({ rng: new RNG(1), teams, offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: getOffPlay('st_fg'), defPlay: getDefPlay('st_fg_block'), humanTeam: 0, camDir: 1 });
    const reach = (loft) => { let x = -35; while (x < 50 && !fgPreview(sim, x, 0, 0, 1, loft).good) x += 0.5; return 60 - x; };
    expect(reach(1)).toBeLessThan(reach(0)); expect(reach(0)).toBeLessThan(75);
  });
});
