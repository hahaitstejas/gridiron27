import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay } from '../src/data/playbook.js';
import { STEP } from '../src/core/constants.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);

describe("a phone's hot route: tap a receiver, tap a route", () => {
  it('changes only that man', () => {
    const s = new GameSession({ teams: [teams[0], teams[1]], settings: { quarterMinutes: 5, pressure: false, practice: { side: 'offense', yardLine: 25, down: 1, toGo: 10, after: 'reset' } }, humanTeam: 0, seed: 3 });
    s.humanChoose(getOffPlay('gun-doubles-back-right__z-go-h-go'));
    for (let i = 0; i < 600 && s.state !== 'presnap'; i++) s.tick(STEP, null);
    expect(s.state).toBe('presnap');
    const man = s.sim.motionCandidates()[0], slot = man.slot, frame = { down: {}, pressed: {}, released: {}, flick: {}, lx: 0, ly: 0, rx: 0, ry: 0 };
    s.hotTap = man.id;
    s.tick(STEP, frame);
    expect(s.audible).toMatchObject({ mode: 'hot', slot });
    s.hotPick = 'curl';
    s.tick(STEP, frame);
    expect(s.audible).toBeNull();
    expect(s.sim.offPlay.routes[slot]).toBe('curl');
  });
});

describe('a phone has no catch buttons', () => {
  it('the receiver picks how to catch it as the ball arrives', () => {
    const s = new GameSession({ teams: [teams[0], teams[1]], settings: { quarterMinutes: 5, phone: true, practice: { side: 'offense', yardLine: 25, down: 1, toGo: 10, after: 'reset' } }, humanTeam: 0, seed: 3 });
    const frame = (b) => ({ down: b ? { [b]: true } : {}, pressed: b ? { [b]: true } : {}, released: {}, flick: {}, lx: 0, ly: 0, rx: 0, ry: 0 });
    s.humanChoose(getOffPlay('gun-doubles-back-right__z-go-h-go'));
    for (let i = 0; i < 600 && s.state !== 'presnap'; i++) s.tick(STEP, null);
    for (let i = 0; i < 600 && s.state === 'presnap'; i++) s.tick(STEP, frame(i % 60 === 59 ? 'A' : null));
    const picked = new Set();
    for (let i = 0; i < 600 && s.state === 'live'; i++) {
      s.tick(STEP, frame(i === 45 ? 'A' : null));
      if (s.sim.ball.catchType) picked.add(s.sim.ball.catchType);
    }
    expect(picked.size).toBeGreaterThan(0);
  });
});
