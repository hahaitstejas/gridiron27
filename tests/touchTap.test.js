import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession } from '../src/game/session.js';
import { emptyFrame } from '../src/input/actions.js';
import { STEP } from '../src/core/constants.js';
import { listDefPlays } from '../src/data/playbook.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const tap = (spot) => { const f = emptyFrame(); f.pressed.A = f.down.A = true; f.aim = { x: spot.x, z: spot.z }; return f; };

describe('touch taps on defense', () => {
  it('switches to the tapped teammate before and after the snap, and never opens the hot route menu', () => {
    const s = new GameSession({ teams: [teams[1], teams[2]], settings: { quarterMinutes: 5, practice: { side: 'defense', yardLine: 25, down: 1, toGo: 10, after: 'reset' }, penalties: false }, humanTeam: 0, seed: 5 });
    for (let i = 0; i < 2000 && s.state !== 'presnap'; i++) { if (s.needsHumanCall) s.humanChoose(listDefPlays().find((p) => p.coverage === 'man')); s.tick(STEP, null); }
    expect(s.state).toBe('presnap');
    const mates = () => s.sim.players.filter((p) => p.team === s.sim.defIdx && p.id !== s.sim.controlledId);
    let want = mates()[0];
    s.tick(STEP, tap(want));
    expect(s.sim.controlledId).toBe(want.id);
    expect(s.audible).toBeFalsy();
    for (let i = 0; i < 2000 && s.sim.state !== 'live'; i++) s.tick(STEP, null);
    want = mates().find((p) => p.state === 'active');
    s.tick(STEP, tap(want));
    expect(s.sim.controlledId).toBe(want.id);
  });
  it('dives at the runner when he is tapped from close by', () => {
    const s = new GameSession({ teams: [teams[1], teams[2]], settings: { quarterMinutes: 5, practice: { side: 'defense', yardLine: 25, down: 1, toGo: 10, after: 'reset' }, penalties: false }, humanTeam: 0, seed: 5 });
    const runner = () => { const c = s.sim?.state === 'live' && s.sim.carrier(); return c && c.team === s.sim.offIdx && !(c.task?.type === 'qb_pass' && !s.sim.passThrown) ? c : null; };
    for (let i = 0; i < 20000 && !runner(); i++) { if (s.needsHumanCall) s.humanChoose(listDefPlays().find((p) => p.coverage === 'man')); s.tick(STEP, null); }
    const c = runner(), p = s.sim.players[s.sim.controlledId];
    Object.assign(p, { x: c.x + 2, z: c.z, state: 'active', engagement: null, move: null });
    s.tick(STEP, tap(c));
    expect(s.sim.players[s.sim.controlledId].move?.type).toBe('tackle_dive');
  });
});
