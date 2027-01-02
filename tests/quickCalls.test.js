import { describe, it, expect } from 'vitest';
import { GameSession, LINEUP_T } from '../src/game/session.js';
import { STEP } from '../src/core/constants.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const press = (k) => ({ pressed: { [k]: true }, down: {}, released: {}, lx: 0, ly: 0, rx: 0, ry: 0 });

// A human offense with the ball, the session sitting in 'post' (the play just ended), the clock running.
function deadBall(accel = 20) {
  const s = new GameSession({ teams, settings: { quarterMinutes: 15, penalties: false, accelClock: accel }, humanTeam: 0, seed: 5 });
  const m = s.match;
  m.newPossession(0, 30, 0); m.quarter = 1; m.clock = 600; m.clockRunning = true; m.playClock = 40;
  s.lastOffPlay = getOffPlay('gun-doubles-back-right-te-right__mesh-z-out');
  s.state = 'post'; s.wait = 0.5;
  return s;
}
const toPlaycall = (s, input = null) => { s.tick(STEP, input); while (s.state === 'post') s.tick(STEP, null); };

describe('calls while the play is dead (Y no-huddle, B spike, View timeout)', () => {
  it('Y: no-huddle, the play-call screen never opens', () => {
    const s = deadBall();
    toPlaycall(s, press('Y'));
    expect(s.choice.off).toBe(s.lastOffPlay);
    expect(s.hurry).toBe(true);
    expect(s.needsHumanCall).toBe(false);
  });
  it('B: spike, snapped once the line is set', () => {
    const s = deadBall();
    toPlaycall(s, press('B'));
    expect(s.choice.off.id).toBe('st_spike');
    for (let i = 0; i < 600 && s.state !== 'live'; i++) s.tick(STEP, null);
    expect(s.state).toBe('live');
    expect(s.sim.offPlay.id).toBe('st_spike');
  });
  it('View: timeout, clock stopped, the play call still opens', () => {
    const s = deadBall();
    const t0 = s.match.timeouts[0];
    toPlaycall(s, press('View'));
    expect(s.match.timeouts[0]).toBe(t0 - 1);
    expect(s.match.clockRunning).toBe(false);
    expect(s.needsHumanCall).toBe(true);
  });
  it('a press in the huddle, before the play screen opens, counts', () => {
    for (const [key, done] of [['View', (s) => s.match.timeouts[0] === 2], ['Y', (s) => s.choice.off === s.lastOffPlay && s.hurry === true], ['B', (s) => s.choice.off?.id === 'st_spike']]) {
      const s = deadBall();
      toPlaycall(s);
      s.tick(STEP, press(key));
      expect(done(s), key).toBe(true);
    }
    const s = deadBall();
    toPlaycall(s);
    s.humanChoose(getOffPlay('gun-doubles-back-right-te-right__mesh-z-out'));
    s.tick(STEP, press('B')); // the button that picked the card
    expect(s.choice.off?.id ?? s.sim.offPlay.id).toBe('gun-doubles-back-right-te-right__mesh-z-out');
  });
  it('accelerated clock: the play clock reads the setting as soon as the offense is at the line', () => {
    const s = deadBall(20);
    toPlaycall(s);
    s.humanChoose(getOffPlay('gun-doubles-back-right-te-right__mesh-z-out')); s.choice.def = getDefPlay('4-3-over__cover-3-sky-right');
    while (s.state === 'playcall') s.tick(STEP, null);
    s.tick(STEP, null);
    expect(s.match.playClock).toBeLessThan(24); // the jump happens on reaching the line
    while (s.presnapT < LINEUP_T) s.tick(STEP, null);
    expect(s.match.playClock).toBeCloseTo(20, 0); // :20 when they're set
  });
});
