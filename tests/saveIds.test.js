// A reloaded franchise must never hand out an id that a free agent or a draft prospect already has.
import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters, takePlayerId } from '../src/data/generator.js';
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
});
