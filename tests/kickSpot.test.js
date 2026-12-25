import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { kickSpot, launchKick, setupSpecialSnap } from '../src/sim/kicking.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
function lineUp(id, seed) {
  const s = new GameSession({ teams, settings: { quarterMinutes: 5, penalties: false }, humanTeam: 0, seed });
  if (id === 'st_punt') { s.match.newPossession(0, 35, 0); s.match.down = 4; } else s.match.setupKickoff(0, 35);
  s.enterPlaycall(); s.humanChoose(getOffPlay(id));
  s.choice.def ||= getDefPlay('4-3-over__cover-3-sky-right');
  for (let i = 0; i < 900 && s.state !== 'presnap'; i++) s.tick(1 / 60, null);
  return s.sim;
}
// Lands `accuracy` 0 = right on the line. Average miss (yd) from the spot over a few seeds.
function miss(id, move, params, n = 8) {
  let sum = 0;
  for (let seed = 1; seed <= n; seed++) {
    const sim = lineUp(id, seed), kicker = sim.players[sim.controlledId];
    kickSpot(sim); for (let i = 0; i < 90; i++) kickSpot(sim, move[0], move[1], 1 / 60);
    const to = { ...sim.kickSpot };
    sim.state = 'live'; if (!sim.kick) setupSpecialSnap(sim);
    if (id === 'st_punt') { sim.ball.x = kicker.x; sim.ball.z = kicker.z; }
    launchKick(sim, kicker, { type: id === 'st_punt' ? 'punt' : 'deep', power: 1, accuracy: 0, ...params, to: kickSpot(sim) });
    sum += Math.hypot(sim.ball.target.x - to.x, sim.ball.target.z - to.z);
  }
  return sum / n;
}

describe('kick landing spot', () => {
  it('moves both ways, but never past the kicker\'s leg', () => {
    const sim = lineUp('st_punt', 3), a = { ...kickSpot(sim) };
    for (let i = 0; i < 60; i++) kickSpot(sim, 1, 1, 1 / 60);
    expect(Math.abs(sim.kickSpot.z - a.z)).toBeGreaterThan(8); expect(Math.abs(sim.kickSpot.x - a.x)).toBeGreaterThan(8);
    const reach = () => Math.hypot(sim.kickSpot.x - sim.kickFrom.x, sim.kickSpot.z - sim.kickFrom.z);
    for (let i = 0; i < 600; i++) kickSpot(sim, 0, -1, 1 / 60);
    const far = reach(); for (let i = 0; i < 60; i++) kickSpot(sim, 0, -1, 1 / 60);
    expect(reach()).toBeCloseTo(far, 1);
  });
  it('well timed it lands there, badly timed it does not', () => {
    for (const id of ['st_punt', 'st_kickoff']) for (const move of [[0, 0], [1, 0.4], [-1, 0.6]]) {
      expect(miss(id, move, {})).toBeLessThan(4);
      expect(miss(id, move, { accuracy: 0.4 })).toBeGreaterThan(4.5);
      expect(miss(id, move, { power: 0.7 })).toBeGreaterThan(10);
    }
  });
});
