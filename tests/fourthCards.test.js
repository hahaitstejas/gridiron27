import { expect, test } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { specialIds, fourthChoice, coachLine } from '../src/ui/playcall.js';

const teams = generateLeagueRosters(defaultTeams(), 2027);
const at = (yl) => {
  const s = new GameSession({ teams: [teams[0], teams[1]], settings: {}, humanTeam: 0, seed: 3 });
  s.match.newPossession(0, yl, 0);
  s.match.down = 4;
  return s.match;
};

test('4th down: Space (the middle card) is the coach call, hopeless kicks are gone', () => {
  const deep = at(30); // an 87 yard field goal
  const ids = specialIds(deep, 0, fourthChoice(deep, 0));
  expect(ids[1]).toBe('st_punt');
  expect(ids).not.toContain('st_fg');
  const close = at(80);
  expect(specialIds(close, 0, fourthChoice(close, 0))[1]).toBe('st_fg');
});

test('beginner line: what happened, then what has to happen', () => {
  const m = at(30);
  m.down = 2;
  const line = coachLine(m, { offTeam: 0, incomplete: true }, 0, true);
  expect(line).toBe('Nobody caught it, so no yards. Try 2 of 4: 10 yards to the yellow line.');
  expect(coachLine(m, { interception: true }, 1, false)).toContain('They caught your pass.');
});

test('beginner line: what happened, then what has to happen', () => {
  const m = at(30);
  m.down = 2;
  expect(coachLine(m, { offTeam: 0, incomplete: true }, 0, true)).toBe('Nobody caught it, so no yards. Try 2 of 4: 10 yards to the yellow line.');
  expect(coachLine(m, { interception: true }, 1, false)).toContain('They caught your pass.');
});

test('says touchdown, not "you gained 3", after a score', () => {
  const m = { toGoShown: 3, toGoText: '3', firstYL: 100, down: 1, toGo: 3, yardLine: 97 };
  expect(coachLine(m, { offTeam: 0, touchdown: 0, yards: 3 }, 0, true)).toMatch(/^Touchdown! /);
});
