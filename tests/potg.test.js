import { describe, it, expect } from 'vitest';
import { playerOfGame, potgScore } from '../src/game/potg.js';

const blank = { passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, int: 0, rushAtt: 0, rushYds: 0, rushTD: 0, rec: 0, recYds: 0, recTD: 0,
  tackles: 0, sacks: 0, defInt: 0, ff: 0, fgMade: 0, fgAtt: 0 };
const roster = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, first: 'Al', last: `P${i + 1}`, pos: 'QB' }));
const match = (players, winner) => ({ score: winner === 0 ? [21, 14] : winner === 1 ? [14, 21] : [17, 17], teams: [{ roster: roster(5) }, { roster: roster(5) }], stats: { players } });

describe('playerOfGame', () => {
  it('a 400-yard passer beats a 3-tackle linebacker', () => {
    const m = match({
      a: { ...blank, rid: 1, team: 0, passAtt: 31, passCmp: 24, passYds: 400, passTD: 3 },
      b: { ...blank, rid: 2, team: 1, tackles: 3 },
    }, 1);
    const p = playerOfGame(m);
    expect(p.rid).toBe(1);
    expect(p.team).toBe(0);
    expect(p.line).toBe('24/31, 400 YDS, 3 TD');
  });
  it('winner bonus applies', () => {
    const players = { a: { ...blank, rid: 1, team: 0, rushYds: 100 }, b: { ...blank, rid: 2, team: 1, rushYds: 108 } };
    expect(playerOfGame(match(players, 1)).rid).toBe(2);
    expect(playerOfGame(match(players, 0)).rid).toBe(1);
    expect(playerOfGame(match(players, null)).rid).toBe(2);
  });
  it('defender line and determinism', () => {
    const m = match({ a: { ...blank, rid: 3, team: 0, tackles: 9, sacks: 2 } }, 0);
    expect(playerOfGame(m).line).toBe('9 TKL, 2 SCK');
    expect(playerOfGame(m)).toEqual(playerOfGame(m));
    expect(potgScore({ ...blank, tackles: 9, sacks: 2 })).toBe(17);
  });
  it('no stats gives null', () => {
    expect(playerOfGame(match({}, null))).toBeNull();
  });
});
