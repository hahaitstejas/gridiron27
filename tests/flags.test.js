import { describe, it, expect } from 'vitest';
import { PlaySim } from '../src/sim/play.js';

/** Flags from a rusher half a yard from the QB just after the throw, moving at him at `vx`. */
function roughing(vx) {
  const qb = { team: 0, x: 0, z: 0 }, d = { id: 1, team: 1, state: 'active', x: -0.5, z: 0, vx, vz: 0 };
  const sim = { t: 1, releaseT: 0.6, offIdx: 0, players: [qb, d], bySlot: () => qb, rng: { next: () => 0 }, cfg: {}, ball: {}, passThrown: true, emit() {} };
  PlaySim.prototype.checkLateHits.call(sim, 1 / 60);
  return sim.fouls?.length || 0;
}

describe('flags need a hit', () => {
  it('roughing the passer: only a man running into him', () => {
    expect(roughing(0)).toBe(0);
    expect(roughing(5)).toBe(1);
  });
});

describe('pre-snap fouls are seen', () => {
  async function atLine(side) {
    const { GameSession } = await import('../src/game/session.js');
    const { defaultTeams } = await import('../src/data/teams.js');
    const { generateLeagueRosters } = await import('../src/data/generator.js');
    const { listOffPlays } = await import('../src/data/playbook.js');
    const teams = generateLeagueRosters(defaultTeams(), 21);
    const s = new GameSession({ teams: [teams[0], teams[1]], humanTeam: 0, seed: 3 });
    s.match.newPossession(0, 30, 0); s.enterPlaycall();
    s.humanChoose(listOffPlays()[0]);
    for (let k = 0; k < 5 && s.state === 'playcall'; k++) s.tick(1 / 60, null);
    const offense = side === 'off';
    const p = (offense ? s.sim.offense() : s.sim.defense()).find((q) => (offense ? q.slot === 'LT' : /E$|DT/.test(q.slot)));
    return { s, p, foul: { type: offense ? 'false_start' : 'offsides', team: p.team, player: p } };
  }
  const run = (s, secs) => { for (let i = 0; i < secs * 60; i++) s.tick(1 / 60, null); };

  it('false start: the lineman moves before the whistle', async () => {
    const { s, p, foul } = await atLine('off');
    const x = p.x;
    s.forceFoul = foul; s.snap();
    run(s, 0.5);
    expect(s.state).toBe('presnap'); // still at the line, flinching
    expect((p.x - x) * s.sim.dir).toBeGreaterThan(0.3);
    run(s, 0.5);
    expect(s.state).toBe('playcall');
  });

  it('offsides: he crosses, the snap comes and the flag is out', async () => {
    const { s, p, foul } = await atLine('def');
    s.events.length = 0;
    s.forceFoul = foul; s.snap();
    expect(s.events.some((e) => e.type === 'flag' && e.live && e.player === p.id)).toBe(true);
    run(s, 0.5);
    expect(s.state).toBe('live');
    expect(s.sim.fouls.some((f) => f.type === 'offsides_live')).toBe(true);
  });
});
