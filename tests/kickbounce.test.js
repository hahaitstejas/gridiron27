// CK10: kicks that hit the turf hop inside a cone around the line they were kicked on (squibs used to wander 20 yds across).
import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

describe('kick bounces', () => {
  it('squib hops stay within 0.3 rad of the kick line', () => {
    const teams = generateLeagueRosters(defaultTeams(), 7);
    let hops = 0, worst = 0;
    for (let g = 0; g < 2; g++) {
      const s = new GameSession({ teams: [teams[g], teams[g + 9]], settings: { quarterMinutes: 4 }, humanTeam: null, seed: 50 + g, fast: true });
      let lastB = 0;
      for (let t = 0; t < 2e6 && s.state !== 'over'; t++) {
        const sim = s.sim, k = sim?.kick, b = sim?.ball;
        if (sim?.offPlay?.type === 'kickoff' && sim.offPlay.kick !== 'onside' && sim.offPlay.kick !== 'squib' && !k?.launched) sim.offPlay = { ...sim.offPlay, kick: 'squib' };
        s.tick(1 / 60, null);
        const b2 = s.sim?.ball;
        if (b2?.state === 'kick' && s.sim.kick?.style !== 'onside' && b2.bounces > lastB && b2.line != null && Math.hypot(b2.vx, b2.vz) > 1) {
          let d = Math.atan2(b2.vz, b2.vx) - b2.line; d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
          worst = Math.max(worst, d); hops++;
        }
        lastB = b2?.state === 'kick' ? b2.bounces : 0;
      }
    }
    expect(hops).toBeGreaterThan(3);
    expect(worst).toBeLessThanOrEqual(0.31);
  }, 600000);

  it('fumbles stay near where they came loose (DC10)', () => {
    const teams = generateLeagueRosters(defaultTeams(), 7);
    let n = 0, worst = 0;
    for (let g = 0; g < 4 || (!n && g < 12); g++) { // play on until a fumble turns up
      const s = new GameSession({ teams: [teams[g + 2], teams[g + 14]], settings: { quarterMinutes: 6 }, humanTeam: null, seed: 70 + g, fast: true });
      let from = null;
      for (let t = 0; t < 3e6 && s.state !== 'over'; t++) {
        s.tick(1 / 60, null);
        const sim = s.sim, b = sim?.ball;
        if (b?.state === 'loose' && !sim.kick && sim.stats.fumbleBy !== undefined) {
          if (!from || from.sim !== sim) { from = { sim, x: b.x, z: b.z }; n++; }
          worst = Math.max(worst, Math.hypot(b.x - from.x, b.z - from.z));
        } else from = null; // picked up: a second fumble on the same play starts a new spot
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(worst).toBeLessThan(15);
  }, 600000);

  it('a CPU man near a low loose ball with the other side on it dives for it', () => {
    const teams = generateLeagueRosters(defaultTeams(), 7);
    const s = new GameSession({ teams: [teams[2], teams[14]], settings: { quarterMinutes: 4 }, humanTeam: null, seed: 3, fast: true });
    for (let t = 0; t < 1e5 && !(s.sim && s.state === 'presnap' && s.match.phase === 'scrimmage'); t++) s.tick(1 / 60, null);
    const sim = s.sim, [a, b] = [sim.players.find((p) => p.team === 0), sim.players.find((p) => p.team === 1)];
    Object.assign(sim.ball, { state: 'loose', x: a.x + 1.4, z: a.z, y: 0.2 });
    Object.assign(b, { x: sim.ball.x + 1, z: sim.ball.z, state: 'active' });
    Object.assign(a, { state: 'active', engagement: null, move: null, moveCd: 0 });
    sim.chaseLooseBall(a);
    expect(a.move?.type).toBe('tackle_dive');
  });
});
