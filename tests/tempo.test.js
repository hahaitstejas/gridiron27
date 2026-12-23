import { describe, it, expect } from 'vitest';
import { GameSession, LINEUP_T, NO_HUDDLE_T, SPIKE_T } from '../src/game/session.js';
import { STEP } from '../src/core/constants.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);

// Game seconds burned from the play call to the snap for a human offense, the clock running (or not) after the last play.
function burned(mode, { accel = 20, running = true } = {}) {
  const s = new GameSession({ teams, settings: { quarterMinutes: 15, penalties: false, accelClock: accel }, humanTeam: 0, seed: 5 });
  const m = s.match;
  m.newPossession(0, 30, 0); m.quarter = 1; m.clock = 600;
  s.lastOffPlay = getOffPlay('gun_doubles__mesh');
  m.clockRunning = running;
  s.enterPlaycall();
  const c0 = m.clock;
  if (mode === 'huddle') { for (let i = 0; i < 120; i++) s.tick(STEP, null); s.humanChoose(s.lastOffPlay); } else s.noHuddle();
  s.choice.def = getDefPlay('4_3_over__cover_3_sky');
  while (s.state === 'playcall') s.tick(STEP, null);
  if (mode === 'spike') s.spike();
  else { while (s.presnapT < LINEUP_T) s.tick(STEP, null); s.snap(); }
  return c0 - m.clock;
}

describe('tempo: game clock per snap', () => {
  it('huddle > no-huddle > spike with a running clock; nothing runs off a stopped clock', () => {
    expect(burned('huddle')).toBeCloseTo(20, 1); // 40 - accelerated clock 20
    expect(burned('nohuddle')).toBeCloseTo(NO_HUDDLE_T, 1);
    expect(burned('spike')).toBeCloseTo(SPIKE_T, 1);
    expect(burned('nohuddle', { accel: 0 })).toBeCloseTo(NO_HUDDLE_T, 1); // accelerated clock off: no-huddle is still ~12 s
    expect(burned('huddle', { accel: 0 })).toBeGreaterThanOrEqual(NO_HUDDLE_T - 0.01); // a huddle never beats the no-huddle
    expect(burned('nohuddle', { running: false })).toBe(0); // after an incompletion the clock waits for the snap
  }, 180000);
});
