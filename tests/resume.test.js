import { describe, it, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession } from '../src/game/session.js';
import { snapshot, restore } from '../src/game/resume.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const make = () => new GameSession({ teams: [teams[0], teams[1]], settings: { quarterMinutes: 1 }, humanTeam: null, seed: 3, fast: true });

describe('resume a quick game', () => {
  it('carries score, clock and field position over and plays on to the end', () => {
    const a = make();
    for (let i = 0; i < 40000 && !(a.match.quarter === 2 && a.state === 'playcall'); i++) a.tick(STEP, null);
    const snap = JSON.parse(JSON.stringify(snapshot(a)));
    const b = make();
    restore(b, snap);
    for (const k of ['score', 'quarter', 'clock', 'down', 'toGo', 'yardLine', 'possession', 'phase', 'timeouts']) expect(b.match[k]).toEqual(a.match[k]);
    for (let i = 0; i < 200000 && b.state !== 'over'; i++) b.tick(STEP, null);
    expect(b.state).toBe('over');
  });
});

describe('resume a career game', () => {
  it('keeps the coach grade and the ability goals already met', () => {
    const career = () => new GameSession({ teams: [teams[0], teams[1]], settings: { quarterMinutes: 1, lockPlayer: teams[0].roster[0].id }, humanTeam: 0, seed: 3, fast: true });
    const a = career();
    a.grade.score = 91; a.grade.snaps = 12; a.goalsMet.add('0:1:x');
    const b = career();
    restore(b, JSON.parse(JSON.stringify(snapshot(a))));
    expect(b.grade).toEqual(a.grade);
    expect([...b.goalsMet]).toEqual(['0:1:x']);
    const old = snapshot(a); delete old.grade; delete old.goalsMet; // a save from before these were kept
    const c = career(), start = c.grade.score;
    restore(c, old);
    expect(c.grade.score).toBe(start);
  });
});
