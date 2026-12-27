import { describe, it, expect } from 'vitest';
import { GameSession, LINEUP_T, NO_HUDDLE_T, SPIKE_T, noHuddleSet } from '../src/game/session.js';
import { STEP } from '../src/core/constants.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);

// Game seconds burned from the play call to the snap for a human offense, the clock running (or not) after the last play.
function burned(mode, { accel = 20, running = true, qm = 15 } = {}) {
  const s = new GameSession({ teams, settings: { quarterMinutes: qm, penalties: false, accelClock: accel }, humanTeam: 0, seed: 5 });
  const m = s.match;
  m.newPossession(0, 30, 0); m.quarter = 1; m.clock = Math.min(600, qm * 60);
  s.lastOffPlay = getOffPlay('gun-doubles-back-right-te-right__mesh-z-out');
  m.clockRunning = running;
  s.enterPlaycall();
  const c0 = m.clock;
  if (mode === 'huddle') { for (let i = 0; i < 120; i++) s.tick(STEP, null); s.humanChoose(s.lastOffPlay); } else s.noHuddle();
  s.choice.def = getDefPlay('4-3-over__cover-3-sky-right');
  while (s.state === 'playcall') s.tick(STEP, null);
  if (mode === 'spike') { s.spike(); while (s.state === 'presnap') s.tick(STEP, null); }
  else { while (s.presnapT < Math.max(s.lineupT, LINEUP_T)) s.tick(STEP, null); s.snap(); }
  return c0 - m.clock;
}

describe('tempo: game clock per snap', () => {
  it('huddle > no-huddle > spike with a running clock; nothing runs off a stopped clock', () => {
    expect(burned('huddle')).toBeCloseTo(20, 1); // 40 - accelerated clock 20
    // Full quarters: a real no-huddle / spike, whatever the accelerated clock says.
    for (const o of [{}, { accel: 0 }]) { expect(burned('nohuddle', o)).toBeCloseTo(NO_HUDDLE_T, 1); expect(burned('spike', o)).toBeCloseTo(SPIKE_T, 1); }
    // Short quarters: only the time it really takes to line up.
    for (const m of ['nohuddle', 'spike']) { expect(burned(m, { qm: 2 })).toBeGreaterThan(3); expect(burned(m, { qm: 2 })).toBeLessThan(SPIKE_T + 0.1); }
    expect(burned('huddle', { accel: 0 })).toBeGreaterThanOrEqual(NO_HUDDLE_T - 0.01); // a huddle never beats the no-huddle
    expect(burned('nohuddle', { running: false })).toBe(0); // after an incompletion the clock waits for the snap
  }, 180000);

  it('no-huddle: farther, slower or tired men take longer to get set', () => {
    const man = (rid, x, o = {}) => ({ rid, team: 0, x, z: 0, energy: 1, state: 'active', speed: 80, ...o });
    const sim = (x, o) => { const p = man(1, x, o); return { dir: 1, players: [p], offense: () => [p], R: (q) => q.speed }; };
    const t = (dist, o) => noHuddleSet(sim(dist), sim(0, o));
    expect(t(5)).toBe(4.5); expect(t(30)).toBeGreaterThan(t(20)); expect(t(20)).toBeGreaterThan(4.5);
    expect(t(25, { energy: 0.2 })).toBeGreaterThan(t(25)); expect(t(25, { speed: 55 })).toBeGreaterThan(t(25)); expect(t(90)).toBe(11);
  });
});
