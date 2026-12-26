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
