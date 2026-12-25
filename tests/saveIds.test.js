// A reloaded franchise must never hand out an id that a free agent or a draft prospect already has.
import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters, takePlayerId, setNextPlayerId } from '../src/data/generator.js';
import { serializeLeague, deserializeLeague } from '../src/data/league.js';

describe('player ids after loading a save', () => {
  it('clears the franchise pools and repairs shared ids', () => {
    const teams = generateLeagueRosters(defaultTeams(), 3);
    const first = teams[0].roster[0];
    const data = serializeLeague(teams, { franchise: { freeAgents: [{ id: 900000, ratings: {} }, { id: first.id, ratings: {} }] } });
    const L = deserializeLeague(JSON.parse(JSON.stringify(data)));
    expect(takePlayerId()).toBeGreaterThan(900000);
    expect(L.franchise.freeAgents[1].id).not.toBe(first.id);
    expect(L.teams[0].roster[0].id).toBe(first.id);
  });

  it('two computers give a shared id the same new one, whatever each made before (online leagues)', () => {
    const data = JSON.parse(JSON.stringify(serializeLeague(generateLeagueRosters(defaultTeams(), 3))));
    const a = data.teams[0].roster[0], b = data.teams[1].roster[0];
    data.franchise = { freeAgents: [{ ...a, first: 'Other', last: 'Man' }], picks: [{ player: { ...a } }] };
    b.id = a.id;
    data.teams[1].depth = { QB: [a.id] };
    const load = () => deserializeLeague(structuredClone(data));
    const ids = (L) => [L.teams.map((t) => t.roster.map((p) => p.id)), L.franchise.freeAgents[0].id];
    const one = load();
    setNextPlayerId(5e6); // this computer also has a bigger league of its own
    const two = load();
    expect(ids(two)).toEqual(ids(one));
    expect(two.teams[1].roster[0].id).not.toBe(a.id);
    expect(two.teams[1].depth.QB).toEqual([two.teams[1].roster[0].id]); // his chart follows him
    expect(two.franchise.picks[0].player.id).toBe(a.id); // a copy of the same man keeps his id
  });
});

describe('specialist overalls', () => {
  it('trims kickers and punters, and leaves a pinned overall alone', async () => {
    const { overall } = await import('../src/data/positions.js');
    const k = { pos: 'K', ratings: { kickPower: 90, kickAccuracy: 90 } };
    expect(overall(k)).toBe(82);
    expect(overall({ ...k, ovrAdj: 0 })).toBe(90);
  });
});

describe('money grows with the cap', () => {
  it('raises asking prices and rookie deals with the franchise level', async () => {
    const { marketValue, rookieSalary, useMoney } = await import('../src/franchise/contracts.js');
    const p = { pos: 'WR', ovr: 85, age: 25, ratings: {} };
    useMoney({});
    const [ask, rookie] = [marketValue(p), rookieSalary(1)];
    useMoney({ moneyLevel: 2 });
    expect(marketValue(p)).toBeCloseTo(ask * 2.2, 0);
    expect(rookieSalary(1)).toBeCloseTo(rookie * 2.2, 0);
    useMoney(null);
  });
});
