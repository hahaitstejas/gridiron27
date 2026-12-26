import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { chooseOffense, chooseDefense } from '../src/ai/playcaller.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { emptyFrame } from '../src/input/actions.js';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
// First snap the human's offense has: one tap during the line-up, then nothing.
function earlyTap(queueSnap) {
  const s = new GameSession({ teams, humanTeam: 0, seed: 4, settings: { quarterMinutes: 5, penalties: false, queueSnap } });
  const rng = new RNG(9);
  for (let i = 0; i < 60 * 300; i++) {
    if (s.needsHumanCall) s.humanChoose(s.humanSide === 'offense' ? chooseOffense(s.match, 0, rng, 0.9) : chooseDefense(s.match, 0, rng, 0.9));
    s.tick(STEP, null); s.events.length = 0;
    if (s.state === 'presnap' && s.humanSide === 'offense' && !s.sim.kickLook) break;
  }
  const tap = emptyFrame(); tap.pressed.A = tap.down.A = true;
  s.tick(STEP, tap);
  expect(s.state).toBe('presnap');
  for (let i = 0; i < 60 * 6 && s.state === 'presnap'; i++) s.tick(STEP, emptyFrame());
  return s.state;
}

describe('a phone tap during the line-up', () => {
  it('snaps as soon as the line is set, and only where the game asks for it', () => {
    expect(earlyTap(true)).toBe('live');
    expect(earlyTap(false)).toBe('presnap');
  });
});
