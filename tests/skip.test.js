import { describe, it, expect } from 'vitest';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession } from '../src/game/session.js';
import { startSkip, skipDone, endSkip, momentAt, momentOver, skipOptions } from '../src/game/skip.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const game = (seed, extra = {}) => new GameSession({ teams: [teams[0], teams[1]], settings: { quarterMinutes: 5, accelClock: 20, ...extra }, humanTeam: 0, seed });
function run(s, kind) {
  if (s.state === 'injury') s.tick(STEP, { pressed: { A: true } }); // handed back on an injury pick: the player answers it first
  startSkip(s, kind);
  for (let i = 0; i < 2e6 && !skipDone(s); i++) s.tick(STEP, null);
  const done = skipDone(s);
  endSkip(s);
  expect(done).toBe(true);
  expect(s.fast).toBe(false);
  expect(s.humanTeams).toEqual([0]);
}

describe('fast forward', () => {
  it('reaches each point and hands the team back', () => {
    const s = game(3);
    s.holdHuddle = true; // a pause during the huddle: nobody would ever let this snap go
    run(s, 'play'); expect(s.plays).toBe(1);
    run(s, 'offense'); expect(s.match.possession).toBe(0);
    run(s, 'defense'); expect(s.match.possession).toBe(1);
    run(s, 'half'); expect(s.match.quarter).toBe(3);
    run(s, 'quarter'); expect(s.match.quarter).toBe(4);
    run(s, 'end'); expect(s.state).toBe('over');
    const d = Object.values(s.match.stats.players);
    expect(d.some((x) => x.sacks)).toBe(true);
    for (const x of d) expect(x.tackles).toBeGreaterThanOrEqual(x.sacks); // a sack is a tackle
  }, 60000);

  it('moments: stops only on big ones, and knows when one is over', () => {
    const s = game(5);
    expect(momentOver(s)).toBe(true); // opening kickoff: nothing to play yet
    let n = 0;
    while (s.state !== 'over' && n < 30) {
      run(s, 'moment');
      if (s.state === 'over') break;
      expect(momentAt(s.match, 0)).toBeTruthy();
      expect(momentOver(s)).toBe(false);
      n++;
    }
    expect(n).toBeGreaterThan(0);
    expect(s.state).toBe('over');
  }, 60000);

  it('works in career and coach games', () => {
    const rid = teams[0].depth.QB[0];
    for (const extra of [{ lockPlayer: rid }, { coach: true }]) {
      const s = game(7, extra);
      run(s, 'offense');
      run(s, 'end');
    }
  }, 60000);

  it('offers team choices only when one team is yours', () => {
    const s = game(9);
    expect(skipOptions(s).map((o) => o[1])).toContain('moments');
    s.setHumans([]);
    expect(skipOptions(s).map((o) => o[1])).toEqual(['play', 'drive', 'half', 'quarter', 'end']);
  });
});
